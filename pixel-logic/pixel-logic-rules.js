// pixel-logic/pixel-logic-rules.js — Pixel Logic's rules: the clues, the line
// solver, the dealer, the bots, the race.
//
// No document here and no platform: pixel-logic.js (the page) hands `race()`
// to the platform as SDK v2 managed rules, and test-pixel-logic.mjs loads this
// file alone to check the solver and the dealer and to play races in Node.
//
// A puzzle is an n x n picture, some cells filled. Each row and column has a
// clue: the lengths of its runs of filled cells, in order. The dealer draws a
// picture from the seed and keeps it only if the line solver below, reading
// one row or column at a time, works out every cell — which proves the
// picture is the clues' only solution, so a race never comes down to a guess.

(() => {
	// ------------------------------------------------------------ the sizes
	//
	// Lokesh's brief (2026-12-12): 5 x 5, 10 x 10 and 15 x 15. A bot thinks
	// `botMs` (± 40%) before each run of cells it fills, and takes CELL_MS a
	// cell to fill it: measured 2026-12-12, about 0:50, 3:00 and 7:50 a
	// puzzle (test-pixel-logic.mjs holds each size's pace).

	const SIZES = {
		5: { label: "5×5", n: 5, botMs: 5600, attempts: 60 },
		10: { label: "10×10", n: 10, botMs: 10500, attempts: 40 },
		15: { label: "15×15", n: 15, botMs: 9800, attempts: 30 },
	};
	const SIZE_IDS = [5, 10, 15];
	const CELL_MS = 600;

	/**
	 * The host's setting (Lokesh, 2026-12-12): a wrong cell is shown in red
	 * and you go on ("unlimited", the default), or it is put right for you
	 * and your board locks for PENALTY_MS ("penalty").
	 */
	const MISTAKES = ["unlimited", "penalty"];
	const PENALTY_MS = 10_000;
	/** The most a takeover adds to the race's clock for the time since the heir's copy was taken. */
	const TAKEOVER_MAX_MS = 10 * 60_000;
	/** Repairs tried on one drawn picture (a cell the solver could not settle, flipped) before the next draw. */
	const REPAIRS = 24;

	// ------------------------------------------------------------ seeding

	/** A seeded generator (mulberry32), so the daily puzzle is the same everywhere. */
	function rngFrom(seed) {
		let a = seed >>> 0;
		return () => {
			a = (a + 0x6d2b79f5) >>> 0;
			let t = a;
			t = Math.imul(t ^ (t >>> 15), t | 1);
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}

	/** A 32-bit hash of a string, for seeding. */
	function hashString(text) {
		let h = 2166136261;
		for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
		return h >>> 0;
	}

	/** One stream per puzzle key and attempt: an attempt's picture depends on (key, attempt) alone. */
	const streamOf = (key, attempt) => rngFrom(hashString(`${key}:${attempt}`));

	// ------------------------------------------------------------ lines and clues
	//
	// Cells are 0..n*n-1, row by row. Lines are 0..2n-1: rows first, then
	// columns. A cell's state while solving: -1 unknown, 0 empty, 1 filled.

	const linesCache = new Map();
	/** Every line's cells, for an n x n grid (cached). */
	function lines(n) {
		let l = linesCache.get(n);
		if (!l) {
			l = Array.from({ length: 2 * n }, (_, line) => Array.from({ length: n }, (_, k) => (line < n ? line * n + k : k * n + (line - n))));
			linesCache.set(n, l);
		}
		return l;
	}

	/** A line's clue: the lengths of its runs of filled cells ([] for none). */
	function clueOf(values) {
		const out = [];
		let run = 0;
		for (const v of values) {
			if (v === 1) run++;
			else if (run) {
				out.push(run);
				run = 0;
			}
		}
		if (run) out.push(run);
		return out;
	}

	/** Every line's clue for a picture (1 filled): rows, then columns. */
	function cluesOf(n, pic) {
		return lines(n).map((cells) => clueOf(cells.map((i) => pic[i])));
	}

	// ------------------------------------------------------------ the line solver
	//
	// One line at a time, the way a person reads it: which cells every
	// arrangement of the clue that agrees with what is known fills, and which
	// every one leaves empty. Exact for the line (test-pixel-logic.mjs checks
	// it against trying every filling), in O(clue x length) by two sweeps:
	//   fwd[j][i]: the first j runs fit in cells [0, i), and nothing else there is filled;
	//   bwd[j][i]: runs j.. fit in cells [i, n), and nothing else there is filled.

	/**
	 * Solve one line. `known`: -1 / 0 / 1 per cell; `clue`: run lengths.
	 * Returns a new Int8Array (-1 where it is still open), or null when no
	 * arrangement agrees with `known` (a contradiction).
	 */
	function solveLine(known, clue) {
		const n = known.length;
		const k = clue.length;
		// zeros[i] / ones[i]: known empties / fills in [0, i).
		const zeros = new Int32Array(n + 1);
		const ones = new Int32Array(n + 1);
		for (let i = 0; i < n; i++) {
			zeros[i + 1] = zeros[i] + (known[i] === 0 ? 1 : 0);
			ones[i + 1] = ones[i] + (known[i] === 1 ? 1 : 0);
		}
		const noOnes = (a, b) => ones[b] - ones[a] === 0;
		const canRun = (s, len) => s >= 0 && s + len <= n && zeros[s + len] - zeros[s] === 0;
		const W = n + 2;
		const fwd = new Uint8Array((k + 1) * W);
		const bwd = new Uint8Array((k + 2) * W);
		for (let i = 0; i <= n; i++) fwd[i] = noOnes(0, i) ? 1 : 0;
		for (let j = 1; j <= k; j++) {
			const len = clue[j - 1];
			for (let i = 0; i <= n; i++) {
				let ok = i >= 1 && known[i - 1] !== 1 && fwd[j * W + i - 1] === 1;
				if (!ok) {
					const s = i - len;
					if (canRun(s, len)) ok = j === 1 ? fwd[s] === 1 : s >= 1 && known[s - 1] !== 1 && fwd[(j - 1) * W + s - 1] === 1;
				}
				fwd[j * W + i] = ok ? 1 : 0;
			}
		}
		if (!fwd[k * W + n]) return null;
		for (let i = 0; i <= n; i++) bwd[k * W + i] = noOnes(i, n) ? 1 : 0;
		for (let j = k - 1; j >= 0; j--) {
			const len = clue[j];
			for (let i = n; i >= 0; i--) {
				let ok = i < n && known[i] !== 1 && bwd[j * W + i + 1] === 1;
				if (!ok && canRun(i, len)) {
					const e = i + len;
					ok = j === k - 1 ? bwd[k * W + e] === 1 : e < n && known[e] !== 1 && bwd[(j + 1) * W + e + 1] === 1;
				}
				bwd[j * W + i] = ok ? 1 : 0;
			}
		}
		const canZero = new Uint8Array(n);
		for (let i = 0; i < n; i++) {
			if (known[i] === 1) continue;
			for (let j = 0; j <= k; j++) {
				if (fwd[j * W + i] && bwd[j * W + i + 1]) {
					canZero[i] = 1;
					break;
				}
			}
		}
		// Every place each run can sit, marked as a range (a difference array).
		const cover = new Int32Array(n + 1);
		for (let j = 0; j < k; j++) {
			const len = clue[j];
			for (let s = 0; s + len <= n; s++) {
				if (!canRun(s, len)) continue;
				const before = j === 0 ? fwd[s] === 1 : s >= 1 && known[s - 1] !== 1 && fwd[j * W + s - 1] === 1;
				if (!before) continue;
				const e = s + len;
				const after = j === k - 1 ? bwd[k * W + e] === 1 : e < n && known[e] !== 1 && bwd[(j + 1) * W + e + 1] === 1;
				if (!after) continue;
				cover[s]++;
				cover[e]--;
			}
		}
		const out = new Int8Array(n);
		let run = 0;
		for (let i = 0; i < n; i++) {
			run += cover[i];
			const one = run > 0;
			const zero = canZero[i] === 1;
			if (one && zero) out[i] = -1;
			else if (one) out[i] = 1;
			else if (zero) out[i] = 0;
			else return null;
		}
		return out;
	}

	/**
	 * Run the line solver over the grid until nothing more follows. `clues`:
	 * every line's (cluesOf); `known`: a starting grid (copied), or all
	 * unknown. `queue`: the lines to look at first (all of them by default);
	 * a line is looked at again whenever a cell on it is settled. `budget`:
	 * the most lines to solve before stopping (the bots' slices).
	 * Returns { grid, solved, contradiction, queue (lines still to look at), work }.
	 */
	function propagate(n, clues, known = null, { queue = null, budget = Infinity } = {}) {
		const L = lines(n);
		const grid = known ? Int8Array.from(known) : new Int8Array(n * n).fill(-1);
		const q = queue ? queue.slice() : L.map((_, i) => i);
		const queued = new Uint8Array(2 * n);
		for (const x of q) queued[x] = 1;
		let work = 0;
		const line = new Int8Array(n);
		while (q.length && work < budget) {
			const li = q.shift();
			queued[li] = 0;
			work++;
			const cells = L[li];
			for (let k = 0; k < n; k++) line[k] = grid[cells[k]];
			const out = solveLine(line, clues[li]);
			if (!out) return { grid, solved: false, contradiction: true, queue: q, work };
			for (let k = 0; k < n; k++) {
				if (line[k] !== -1 || out[k] === -1) continue;
				grid[cells[k]] = out[k];
				// The crossing line: a row's cell k is on column k, a column's cell k on row k.
				const other = li < n ? n + k : k;
				if (!queued[other]) {
					queued[other] = 1;
					q.push(other);
				}
			}
		}
		let solved = true;
		for (let i = 0; i < grid.length; i++) if (grid[i] === -1) solved = false;
		return { grid, solved, contradiction: false, queue: q, work };
	}

	// ------------------------------------------------------------ dealing
	//
	// Pictures that look like something: a sprite mirrored down its middle
	// (an invader, a mask, a bug), or blobs grown from noise and smoothed,
	// mostly mirrored too. Each attempt draws one from its own stream and runs
	// the line solver; a cell it cannot settle is flipped (with its mirror
	// twin) and the solver run again, up to REPAIRS times. The first picture
	// the solver settles whole is dealt (`fair`). If none of the size's
	// attempts is, the closest is dealt with the cells it could not settle
	// given on the board (`given`, the same for everyone), so it is still
	// unique and still needs no guess.

	/** The styles a picture is drawn in, and how often each is picked at a size (Lokesh's brief: "look like something"). */
	const STYLES = {
		5: { sprite: 0.6, shape: 0.2, blobs: 0.2 },
		// A shape passes the dealer's filters least often (its solid parts give
		// lines away), so it is drawn most: dealt, the three come out near even.
		10: { sprite: 0.2, shape: 0.6, blobs: 0.2 },
		15: { sprite: 0.2, shape: 0.6, blobs: 0.2 },
	};

	/**
	 * Draw a picture: `style` "sprite" (random cells mirrored down the middle:
	 * an invader, a mask; at 10 and 15 drawn at half the size and doubled, so
	 * it reads as chunky pixels, not noise), "shape" (ovals and bars laid
	 * over each other, one or two cut out: eyes, a mouth; mostly mirrored) or
	 * "blobs" (noise smoothed into clumps; mostly mirrored). Without `style`,
	 * one is picked by the size's STYLES.
	 */
	function drawPicture(n, rng, style = null) {
		const N = n * n;
		const g = new Uint8Array(N);
		if (!style) {
			const mix = STYLES[n] ?? STYLES[10];
			let x = rng();
			style = "blobs";
			for (const [k, w] of Object.entries(mix)) {
				if (x < w) {
					style = k;
					break;
				}
				x -= w;
			}
		}
		const mirror = style === "sprite" || rng() < 0.8;
		const half = Math.ceil(n / 2);
		if (style === "sprite") {
			// Cells of `k` x `k` (doubled past 7 across), the left half at random.
			const k = n > 7 ? 2 : 1;
			const p = 0.5 + rng() * 0.14;
			const cols = Math.ceil(half / k);
			const rows = Math.ceil(n / k);
			for (let r = 0; r < rows; r++) {
				for (let c = 0; c < cols; c++) {
					if (rng() >= p) continue;
					for (let dr = 0; dr < k; dr++) for (let dc = 0; dc < k; dc++) {
						const rr = r * k + dr;
						const cc = c * k + dc;
						if (rr < n && cc < half) g[rr * n + cc] = 1;
					}
				}
			}
		} else if (style === "shape") {
			const blot = (on) => {
				const cx = (0.08 + rng() * 0.84) * (n - 1);
				const cy = (0.08 + rng() * 0.84) * (n - 1);
				const rx = (on ? 0.12 + rng() * 0.16 : 0.06 + rng() * 0.1) * n;
				const ry = (on ? 0.12 + rng() * 0.16 : 0.06 + rng() * 0.1) * n;
				const square = rng() < 0.3;
				for (let r = 0; r < n; r++) {
					for (let c = 0; c < n; c++) {
						const dx = (c - cx) / rx;
						const dy = (r - cy) / ry;
						if (square ? Math.max(Math.abs(dx), Math.abs(dy)) <= 1 : dx * dx + dy * dy <= 1) g[r * n + c] = on ? 1 : 0;
					}
				}
			};
			const blots = 4 + Math.floor(rng() * 4);
			for (let k = 0; k < blots; k++) blot(true);
			const holes = 1 + Math.floor(rng() * 3);
			for (let k = 0; k < holes; k++) blot(false);
		} else {
			// Noise, then smoothed (a cell takes its 3 x 3 neighbourhood's majority).
			const p = 0.44 + rng() * 0.12;
			for (let i = 0; i < N; i++) g[i] = rng() < p ? 1 : 0;
			const passes = n >= 15 ? 2 : 1;
			for (let k = 0; k < passes; k++) {
				const was = g.slice();
				for (let r = 0; r < n; r++) {
					for (let c = 0; c < n; c++) {
						let on = 0;
						let all = 0;
						for (let dr = -1; dr <= 1; dr++) {
							for (let dc = -1; dc <= 1; dc++) {
								const rr = r + dr;
								const cc = c + dc;
								if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
								all++;
								on += was[rr * n + cc];
							}
						}
						if (2 * on > all) g[r * n + c] = 1;
						else if (2 * on < all) g[r * n + c] = 0;
					}
				}
			}
		}
		if (mirror) for (let r = 0; r < n; r++) for (let c = half; c < n; c++) g[r * n + c] = g[r * n + (n - 1 - c)];
		return { pic: g, mirror, style };
	}

	const filledOf = (pic) => pic.reduce((a, b) => a + b, 0);

	/**
	 * Not mostly lines with nothing to work out: at most n/5 lines all filled
	 * and 0.4 n all empty (a shape's margins are fine; stripes are not).
	 */
	function linesFit(n, pic) {
		let full = 0;
		let empty = 0;
		for (const cells of lines(n)) {
			if (cells.every((i) => pic[i])) full++;
			else if (cells.every((i) => !pic[i])) empty++;
		}
		return full <= Math.floor(n / 5) && empty <= Math.floor(0.4 * n);
	}

	/**
	 * How much of a picture its lines give away read alone, each from blank
	 * (a full row, a run longer than half its line): a share of the cells.
	 * A picture past its size's EASY share is drawn again — a big solid shape
	 * is a picture, but not a puzzle.
	 */
	const EASY = { 5: 0.85, 10: 0.5, 15: 0.48 };
	function giveaway(n, clues) {
		const seen = new Uint8Array(n * n);
		const blank = new Int8Array(n).fill(-1);
		lines(n).forEach((cells, li) => {
			const out = solveLine(blank, clues[li]);
			cells.forEach((i, k) => {
				if (out[k] !== -1) seen[i] = 1;
			});
		});
		return filledOf(seen) / (n * n);
	}

	/**
	 * Deal a puzzle of size `size` for `key`. Returns { n, pic ("0110…", row
	 * by row), given ("" or one of '.', '0', '1' a cell), fair, attempt }.
	 */
	function deal(size, key) {
		const { n, attempts } = SIZES[size] ?? SIZES[5];
		const N = n * n;
		let best = null;
		for (let attempt = 0; attempt < attempts; attempt++) {
			const rng = streamOf(key, attempt);
			const { pic, mirror, style } = drawPicture(n, rng);
			for (let fix = 0; fix <= REPAIRS; fix++) {
				const fill = filledOf(pic);
				// Not a picture: (nearly) empty or (nearly) full, or mostly lines
				// with nothing to work out (all filled or all empty).
				if (fill < N * 0.3 || fill > N * 0.75) break;
				if (n > 5 && !linesFit(n, pic)) break;
				const clues = cluesOf(n, pic);
				if (giveaway(n, clues) > (EASY[n] ?? 1)) break;
				const r = propagate(n, clues);
				if (r.solved) return { n, pic: Array.from(pic).join(""), given: "", fair: true, attempt, style };
				const open = [];
				for (let i = 0; i < N; i++) if (r.grid[i] === -1) open.push(i);
				if (!best || open.length < best.open) best = { pic: pic.slice(), open: open.length, attempt };
				// Flip one cell the solver could not settle (and its mirror twin).
				const i = open[Math.floor(rng() * open.length)];
				pic[i] ^= 1;
				const c = i % n;
				if (mirror && c !== n - 1 - c) pic[i - c + (n - 1 - c)] = pic[i];
			}
		}
		// The fallback: give the cells the solver cannot settle, one at a time, until it can.
		if (!best) {
			// No draw even passed the filters: draw on (bounded) for one that is a
			// picture at least, else a fixed one (two cells in three, no line
			// all filled or all empty).
			for (let k = 0; k < 200 && !best; k++) {
				const { pic } = drawPicture(n, streamOf(key, attempts + k));
				const fill = filledOf(pic);
				if (fill >= N * 0.3 && fill <= N * 0.75 && (n <= 5 || linesFit(n, pic))) best = { pic, attempt: attempts + k };
			}
			best ??= { pic: Uint8Array.from({ length: N }, (_, i) => ((Math.floor(i / n) + (i % n)) % 3 ? 1 : 0)), attempt: -1 };
		}
		const pic = best.pic;
		const clues = cluesOf(n, pic);
		const given = new Int8Array(N).fill(-1);
		for (let k = 0; k < N; k++) {
			const r = propagate(n, clues, given);
			if (r.solved) break;
			const i = r.grid.findIndex((v) => v === -1);
			given[i] = pic[i];
		}
		return { n, pic: Array.from(pic).join(""), given: Array.from(given, (v) => (v === -1 ? "." : String(v))).join(""), fair: false, attempt: best.attempt };
	}

	const seedKey = (seed, match, size) => `pixel-logic:seed:${seed >>> 0}:${match}:${size}`;
	const dailyKey = (date, size) => `pixel-logic:${date}:${size}`;
	/** Today's puzzle at this size: the same on every phone that day. */
	const dailyPuzzle = (date, size) => deal(size, dailyKey(date, size));

	const puzzleCache = new Map();
	/**
	 * A puzzle from its wire form, ready to play (cached: the bots read it on
	 * every move): { n, N, pic (Uint8Array), clues, given (Int8Array, -1
	 * where not given), toFill (filled cells not given) }.
	 */
	function puzzleFrom(wire) {
		if (!wire || typeof wire.pic !== "string") return null;
		const k = `${wire.n}:${wire.pic}:${wire.given ?? ""}`;
		let p = puzzleCache.get(k);
		if (p) return p;
		if (puzzleCache.size > 8) puzzleCache.clear();
		const n = wire.n;
		const N = n * n;
		const pic = Uint8Array.from(wire.pic, (ch) => (ch === "1" ? 1 : 0));
		const given = new Int8Array(N).fill(-1);
		if (wire.given && wire.given.length === N) for (let i = 0; i < N; i++) if (wire.given[i] !== ".") given[i] = wire.given[i] === "1" ? 1 : 0;
		let toFill = 0;
		for (let i = 0; i < N; i++) if (pic[i] && given[i] !== 1) toFill++;
		p = { n, N, pic, clues: cluesOf(n, pic), given, toFill };
		puzzleCache.set(k, p);
		return p;
	}

	/**
	 * How a board stands against its puzzle. `marks`: per cell 0 empty, 1
	 * filled, 2 crossed. Returns { right (fills on the picture, not given),
	 * wrong (fills off it), crossedWrong (crosses on it), progress (right −
	 * wrong, at least 0), solved }.
	 */
	function score(p, marks) {
		let right = 0;
		let wrong = 0;
		let crossedWrong = 0;
		for (let i = 0; i < p.N; i++) {
			if (p.given[i] !== -1) continue;
			if (marks[i] === 1) {
				if (p.pic[i]) right++;
				else wrong++;
			} else if (marks[i] === 2 && p.pic[i]) crossedWrong++;
		}
		return { right, wrong, crossedWrong, progress: Math.max(0, right - wrong), solved: right === p.toFill && wrong === 0 };
	}

	/**
	 * A stroke on a board (`marks`, changed in place): a tap is a stroke of
	 * one cell, a drag the cells it crossed, in order. `tool`: 1 fill, 2
	 * cross. The first cell sets what it does (Lokesh's brief, 2026-12-12):
	 * on a cell already showing the tool's mark it takes that mark off every
	 * cell that has it; otherwise it puts the mark on the first cell and on
	 * every empty cell after. Given cells never change.
	 *
	 * `mistakes`: "unlimited" — every mark goes down, and each wrong one (a
	 * fill off the picture, a cross on it) is a slip, shown in red;
	 * "penalty" — a wrong mark is put right instead (the cell shows what it
	 * really is), it is a slip, and the stroke stops there (the page locks
	 * the board for PENALTY_MS).
	 * Returns { target, changed: [cells], slips, stoppedAt (the corrected cell, or -1) }.
	 */
	function applyStroke(p, marks, cells, tool, mistakes = "unlimited") {
		const out = { target: 0, changed: [], slips: 0, stoppedAt: -1 };
		const first = cells.find((i) => p.given[i] === -1);
		if (first == null) return out;
		// Under the penalty every mark on the board is right (a wrong one was put
		// right), so the other mark on the first cell is never swapped: nothing.
		if (mistakes === "penalty" && marks[first] !== 0 && marks[first] !== tool) return out;
		const target = marks[first] === tool ? 0 : tool;
		out.target = target;
		for (const i of cells) {
			if (p.given[i] !== -1) continue;
			if (target === 0) {
				if (marks[i] === tool) {
					marks[i] = 0;
					out.changed.push(i);
				}
				continue;
			}
			if (marks[i] === target || (i !== first && marks[i] !== 0)) continue;
			const wrong = target === 1 ? !p.pic[i] : !!p.pic[i];
			if (wrong) out.slips++;
			if (wrong && mistakes === "penalty") {
				const truth = p.pic[i] ? 1 : 2;
				if (marks[i] !== truth) {
					marks[i] = truth;
					out.changed.push(i);
				}
				out.stoppedAt = i;
				return out;
			}
			marks[i] = target;
			out.changed.push(i);
		}
		return out;
	}

	/** Does line `li` of a board show its clue exactly (its fills' runs, given ones too)? */
	function lineDone(p, marks, li) {
		const got = clueOf(lines(p.n)[li].map((i) => (marks[i] === 1 || p.given[i] === 1 ? 1 : 0)));
		const want = p.clues[li];
		return got.length === want.length && got.every((x, j) => x === want[j]);
	}

	/** "2026-12-12", in the player's own time zone. */
	const today = (now = new Date()) =>
		`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

	const clock = (ms) => {
		const s = Math.floor(ms / 1000);
		const h = Math.floor(s / 3600);
		const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, "0");
		return `${h ? h + ":" : ""}${mm}:${String(s % 60).padStart(2, "0")}`;
	};

	/**
	 * Places at the end of a race: the winner alone first, then everyone who
	 * stayed, then those who left, each group by progress and, at the same
	 * progress, by who got there first (`at`: ms into the race). Equal on
	 * both share a place.
	 */
	function standings(players, progress, at, winner, left = {}) {
		const rest = players.filter((id) => id !== winner);
		const group = (ids) => {
			const sorted = ids.slice().sort((a, b) => (progress[b] ?? 0) - (progress[a] ?? 0) || (at[a] ?? 0) - (at[b] ?? 0));
			const places = [];
			for (const id of sorted) {
				const last = places[places.length - 1];
				const was = last?.[0];
				if (last && (progress[was] ?? 0) === (progress[id] ?? 0) && (at[was] ?? 0) === (at[id] ?? 0)) last.push(id);
				else places.push([id]);
			}
			return places;
		};
		const places = [...group(rest.filter((id) => !left[id])), ...group(rest.filter((id) => left[id]))];
		return winner ? [[winner], ...places] : places;
	}

	// ------------------------------------------------------------ the bots
	//
	// A bot is the line solver on its own board: never a guess and never a
	// cell it has not worked out, so it only ever fills cells of the picture.
	// Its board ({ know, filled, queue, line }) keeps what it has worked out
	// between moves, so each move is a slice: fill the next run it knows, or,
	// knowing none, read up to BOT_LINES more lines (one 15 x 15 sweep, well
	// under a millisecond; test-pixel-logic.mjs times the slowest poll).

	const BOT_LINES = 30;
	/**
	 * The bot level (the platform's Easy / Medium / Hard, one for the race):
	 * `lines` is how many lines it reads when it has nothing worked out
	 * (Medium BOT_LINES), `pace` how long it takes over a move and a cell,
	 * against the size's botMs. It never guesses at any level.
	 */
	const BOT_LEVELS = ["easy", "medium", "hard"];
	const botLevelOf = (l) => (BOT_LEVELS.includes(l) ? l : "medium");
	const BOT = {
		easy: { lines: 12, pace: 1.6 },
		medium: { lines: BOT_LINES, pace: 1 },
		hard: { lines: 60, pace: 0.6 },
	};

	function botBoard(p) {
		return { know: Array.from(p.given, (v) => (v === -1 ? "." : String(v))).join(""), filled: "0".repeat(p.N), queue: Array.from({ length: 2 * p.n }, (_, i) => i), line: -1 };
	}

	/** One bot move on board `b` (changed in place): { cells, at } filled, or { thought: true }. */
	function botStep(p, b, budget = BOT_LINES) {
		const know = Int8Array.from(b.know, (ch) => (ch === "." ? -1 : ch === "1" ? 1 : 0));
		const filled = Uint8Array.from(b.filled, Number);
		const todo = (i) => know[i] === 1 && !filled[i] && p.given[i] !== 1;
		const L = lines(p.n);
		const count = (li) => L[li].reduce((a, i) => a + (todo(i) ? 1 : 0), 0);
		let li = b.line >= 0 && count(b.line) ? b.line : -1;
		if (li < 0) {
			// The line with the most it knows to fill, as a person works the line they just read.
			let most = 0;
			for (let x = 0; x < L.length; x++) {
				const c = count(x);
				if (c > most) {
					most = c;
					li = x;
				}
			}
		}
		if (li < 0) {
			// Nothing worked out to fill: read on.
			const r = propagate(p.n, p.clues, know, { queue: b.queue, budget });
			if (r.contradiction) throw new Error("a bot read a contradiction");
			b.know = Array.from(r.grid, (v) => (v === -1 ? "." : String(v))).join("");
			b.queue = r.queue;
			return { thought: true };
		}
		// The first run of cells it knows and has not filled, along that line.
		const cells = L[li];
		const a = cells.findIndex(todo);
		let e = a;
		while (e + 1 < cells.length && todo(cells[e + 1])) e++;
		for (let k = a; k <= e; k++) filled[cells[k]] = 1;
		b.filled = Array.from(filled).join("");
		b.line = li;
		return { cells: e - a + 1, at: cells.slice(a, e + 1) };
	}

	// ------------------------------------------------------------ the race
	//
	// SDK v2 managed state, as Defuse's race: the platform calls these on the
	// host and sends every phone its view. The host deals one puzzle and every
	// phone solves its own copy; the only traffic in a race is "this many
	// cells right, this many mistakes" going to the host, and the standings
	// coming back. Bots race too, on the host: `turn()` names the bot due
	// next and `apply` moves every bot whose time has come.

	function race({ host = () => null, now = () => Date.now(), random = Math.random, last = () => null } = {}) {
		let s = null;
		const spec = () => SIZES[s.size] ?? SIZES[5];
		const pace = () => BOT[botLevelOf(s.botLevel)].pace;
		const think = (from) => from + spec().botMs * pace() * (0.6 + random() * 0.8);
		const optsOf = (o) => ({
			size: SIZES[o?.size] ? Number(o.size) : 5,
			mistakes: MISTAKES.includes(o?.mistakes) ? o.mistakes : "unlimited",
			puzzle: o?.puzzle === "daily" ? "daily" : "new",
		});

		/** Deal the puzzle: "daily" (today's, at this size) or "new" (from the run's seed). */
		function start(how) {
			const date = today(new Date(now()));
			const daily = how === "daily";
			const d = daily ? dailyPuzzle(date, s.size)
				: s.seed != null ? deal(s.size, seedKey(s.seed, s.match + 1, s.size))
				: deal(s.size, `pixel-logic:random:${(random() * 2 ** 32) >>> 0}:${s.size}`);
			const p = puzzleFrom(d);
			Object.assign(s, {
				match: s.match + 1,
				// This race and no other: a phone's saved board is keyed by it, so a
				// board saved in another party's race on today's puzzle never comes back.
				race: `${((random() * 2 ** 32) >>> 0).toString(36)}${((random() * 2 ** 32) >>> 0).toString(36)}`,
				phase: "play",
				daily: daily ? date : null,
				puzzle: d,
				toFill: p.toFill,
				progress: Object.fromEntries(s.players.map((id) => [id, 0])),
				slips: Object.fromEntries(s.players.map((id) => [id, 0])),
				seq: {},
				at: {},
				times: {},
				winner: null,
				next: null,
				startedAt: now(),
				boards: Object.fromEntries(s.bots.map((id) => [id, botBoard(p)])),
			});
			s.due = Object.fromEntries(s.bots.map((id) => [id, think(s.startedAt)]));
		}

		const gone = (id) => !!s.left?.[id];
		const allGone = () => s.players.every(gone);

		return {
			init({ seats, seed, match, opts }) {
				// The host's choices: the last race's (or the next game's, picked at
				// the end), else the host's phone's last (`last()`).
				const prev = s;
				let saved = null;
				try {
					saved = prev ? (prev.next ?? { size: prev.size, mistakes: prev.mistakes, puzzle: "new" }) : last();
				} catch {}
				const o = optsOf(saved);
				s = {
					match: prev?.match ?? 0, // puzzles dealt in this run
					race: null, // this race's id (start)
					phase: "setup", // "setup" | "play" | "over"
					seed: Number.isInteger(seed) ? seed >>> 0 : null,
					size: o.size,
					mistakes: o.mistakes,
					botLevel: botLevelOf(opts?.botLevel), // the platform's Easy / Medium / Hard, for every bot
					next: null, // the next game's choices, picked at the end
					daily: null,
					puzzle: null,
					toFill: 0,
					progress: {}, // right cells less wrong ones
					slips: {}, // mistakes made
					at: {},
					times: {},
					left: {}, // id → true: left the party
					winner: null,
					players: seats.map((p) => p.id),
					// Seated at the start: alone is one seat, even if a friend leaves
					// during the setup (the Worker takes only an ffa result for a race).
					seated: seats.length,
					bots: seats.filter((p) => p.bot && !p.local).map((p) => p.id),
					boards: {},
					startedAt: 0,
					due: {},
				};
				// The setup only the first time (Lokesh, 2026-11-23): PLAY AGAIN
				// deals at once, on the same choices or the next game's.
				if (prev && (match ?? 0) > 0) start(o.puzzle);
			},

			apply({ action, by }) {
				const a = action ?? {};
				if (s.phase === "setup" && !a.start && ("size" in a || "mistakes" in a)) {
					if (by !== host()) return "only the host sets up";
					if ("size" in a) {
						if (!SIZES[a.size]) return "no such size";
						s.size = Number(a.size);
					}
					if ("mistakes" in a) {
						if (!MISTAKES.includes(a.mistakes)) return "no such setting";
						s.mistakes = a.mistakes;
					}
					return;
				}
				if (a.start) {
					if (by !== host()) return "only the host deals";
					if (s.phase !== "setup") return "a race is on";
					if (a.start !== "daily" && a.start !== "new") return "deal today's puzzle or a new one";
					start(a.start);
					return;
				}
				if (a.progress) {
					const { match, cells, slips, ms, seq } = a.progress;
					if (s.phase !== "play" || match !== s.match) return "that race is over";
					if (!s.players.includes(by) || s.bots.includes(by)) return "not racing";
					if (gone(by)) return "out of the race";
					// The phone's latest word, wrong fills taken off too (RULES.md): a
					// report older than one already taken (`seq`, rising on the phone,
					// across a reload) is not.
					s.seq ??= {};
					if (Number.isFinite(seq) && seq <= (s.seq[by] ?? -Infinity)) return;
					if (Number.isFinite(seq)) s.seq[by] = seq;
					const c = Math.max(0, Math.min(s.toFill, cells | 0));
					// `at`: when it got this far, so only a rise moves it.
					if (c > (s.progress[by] ?? 0)) s.at[by] = Math.round(now() - s.startedAt);
					s.progress[by] = c;
					s.slips[by] = Math.max(s.slips[by] ?? 0, Math.max(0, slips | 0));
					if (ms != null && c === s.toFill) {
						s.times[by] = Math.max(0, ms | 0);
						s.winner = by;
						s.phase = "over";
					}
					return;
				}
				if (a.bot) {
					if (!s.bots.includes(by)) return "not a bot";
					if (s.phase !== "play") return;
					const t = now();
					const p = puzzleFrom(s.puzzle);
					for (const id of s.bots) {
						if (gone(id) || !(s.due[id] <= t)) continue;
						const r = botStep(p, s.boards[id], BOT[botLevelOf(s.botLevel)].lines);
						if (r.cells) {
							s.progress[id] = Math.min(s.toFill, (s.progress[id] ?? 0) + r.cells);
							s.at[id] = Math.round(t - s.startedAt);
						}
						// From when it was due, not from now: the poll's lag must not slow it.
						const from = s.due[id] + (r.cells ?? 0) * CELL_MS * pace();
						s.due[id] = Math.max(r.thought ? from + spec().botMs * pace() * 0.4 * (0.6 + random() * 0.8) : think(from), t);
						if (s.progress[id] === s.toFill) {
							s.times[id] = Math.round(t - s.startedAt);
							s.winner = id;
							s.phase = "over";
							return;
						}
					}
					return;
				}
				return "unknown move";
			},

			view: () => ({
				match: s.match,
				race: s.race,
				phase: s.phase,
				size: s.size,
				mistakes: s.mistakes,
				daily: s.daily,
				puzzle: s.puzzle,
				toFill: s.toFill,
				progress: { ...s.progress },
				slips: { ...s.slips },
				left: { ...(s.left ?? {}) },
				times: { ...s.times },
				winner: s.winner,
				players: [...s.players],
			}),

			/** The bot due soonest, while a race is on: the platform polls it. */
			turn() {
				if (s.phase !== "play") return [];
				const live = s.bots.filter((id) => !gone(id));
				if (!live.length) return [];
				return [live.reduce((a, b) => ((s.due[b] ?? 0) < (s.due[a] ?? 0) ? b : a))];
			},
			bot: () => ({ bot: 1 }),

			/**
			 * Places at the end: the winner, then the rest by progress, then by
			 * who got there first (the card derives "YOU WIN" / "X WINS" on each
			 * phone). Alone, it is the time it took — never a score, so no time
			 * shows as a "best score" — and `solved` says whether it was.
			 */
			result() {
				if (s.phase !== "over") return null;
				const ranking = standings(s.players, s.progress, s.at, s.winner, s.left ?? {});
				// What game.json's achievements and records read (the arcade's docs/platform.md).
				// `daily` stays a boolean for the achievements; `dailyDate` is the date, and `board` (a solo daily's own seatFacts: solved, time, errors) what a daily board ranks by.
				const facts = { size: s.size, daily: !!s.daily, ...(s.daily ? { dailyDate: s.daily } : {}), mistakes: s.mistakes };
				const seatFacts = Object.fromEntries(
					s.players.map((id) => [
						id,
						{
							solved: id === s.winner,
							slips: s.slips[id] ?? 0,
							...(s.left?.[id] ? { left: true } : {}),
							...(s.times[id] != null ? { ms: s.times[id] } : {}),
						},
					]),
				);
				const pct = (id) => (s.toFill ? Math.round(((s.progress[id] ?? 0) / s.toFill) * 100) : 0);
				const details = [{ label: "Puzzle", value: `${SIZES[s.size].label} · ${s.toFill} cells to fill` }];
				if (s.daily) details.push({ label: "Today's puzzle", value: s.daily });
				details.push({ label: "Mistakes", value: s.mistakes === "penalty" ? "+10 s each" : "shown in red" });
				if (s.winner && s.times[s.winner] != null) details.push({ label: "Winning time", value: clock(s.times[s.winner]) });
				if ((s.seated ?? s.players.length) === 1) {
					const id = s.players[0];
					const ms = s.times[id];
					if (s.daily) facts.board = { ...seatFacts[id] };
					return { kind: "coop", solved: ms != null, ranking, facts, seatFacts, details, title: ms != null ? `SOLVED IN ${clock(ms)}` : `${pct(id)}% SOLVED` };
				}
				return { kind: "ffa", ranking, scores: Object.fromEntries(s.players.map((id) => [id, pct(id)])), facts, seatFacts, details, ...(s.winner ? {} : { title: "NOBODY SOLVED IT" }) };
			},

			// Clocks differ between phones, so the heir gets durations: the race's
			// time so far, and when the copy was taken (wall clock, which phones
			// share well enough), so the seconds between the copy and the takeover
			// count too (at most TAKEOVER_MAX_MS: a stale copy must not jump ahead).
			// The race's clock is wall time (no ticks), so adding that gap is right.
			snapshot: () => JSON.parse(JSON.stringify({ ...s, due: {}, startedAt: 0, elapsed: now() - s.startedAt, takenAt: Date.now() })),
			restore({ snapshot }) {
				const t = now();
				const since = Number.isFinite(snapshot.takenAt) ? Math.max(0, Math.min(TAKEOVER_MAX_MS, Date.now() - snapshot.takenAt)) : 0;
				s = { ...JSON.parse(JSON.stringify(snapshot)), startedAt: t - (snapshot.elapsed ?? 0) - since };
				delete s.elapsed;
				delete s.takenAt;
				s.left ??= {};
				// The bots start their next move afresh, as a new host's would.
				s.due = s.phase === "play" ? Object.fromEntries(s.bots.map((id) => [id, think(t)])) : {};
			},

			/**
			 * A player left the party for good: out of this race (placed after
			 * everyone who stayed), a bot no longer polled. Everyone gone ends it.
			 */
			leave({ seat }) {
				if (!s.players.includes(seat) || s.left?.[seat]) return false;
				// Gone before the first deal: not in this race at all (never ranked LEFT).
				if (s.phase === "setup") {
					s.players = s.players.filter((id) => id !== seat);
					s.bots = s.bots.filter((id) => id !== seat);
					return true;
				}
				s.left = { ...(s.left ?? {}), [seat]: true };
				if (s.phase === "play" && allGone()) s.phase = "over";
				return true;
			},

			/** Not a rule: the next game's choices, for the host's page to offer at the end ("Next game: … · CHANGE"). */
			nextGame: () => optsOf(s.next ?? { size: s.size, mistakes: s.mistakes, puzzle: "new" }),
			/** Not a rule: pick the next game's choices once this one is over (the host's page, on its own live rules); PLAY AGAIN deals with them. */
			setNext({ size, mistakes, puzzle } = {}) {
				if (s.phase !== "over") return "only once the game is over";
				if (size != null && !SIZES[size]) return "no such size";
				if (mistakes != null && !MISTAKES.includes(mistakes)) return "no such setting";
				if (puzzle != null && puzzle !== "daily" && puzzle !== "new") return "today's puzzle or a new one";
				const n = optsOf(s.next ?? { size: s.size, mistakes: s.mistakes, puzzle: "new" });
				s.next = optsOf({ ...n, ...(size != null ? { size } : {}), ...(mistakes != null ? { mistakes } : {}), ...(puzzle != null ? { puzzle } : {}) });
			},
		};
	}

	// ---- the gallery: pictures this device has solved ------------------------
	//
	// Kept as data, never as images: the size, the picture's cells packed four
	// to a hex digit, the date and the time. The page draws them from that.
	// An entry is made for the page's own seat only: a rival's solve, a race
	// this seat left, or one it never filled, makes none.
	const GALLERY_MAX = 400;
	/** The arcade keeps 64 KB a game, for the whole store; the gallery's share, in bytes of its stored form. */
	const GALLERY_BYTES = 36_000;
	const DAY_MS = 86_400_000;
	const packPic = (pic) => {
		let out = "";
		for (let i = 0; i < pic.length; i += 4) out += ((pic[i] ? 8 : 0) | (pic[i + 1] ? 4 : 0) | (pic[i + 2] ? 2 : 0) | (pic[i + 3] ? 1 : 0)).toString(16);
		return out;
	};
	const unpackPic = (hex, n) => Uint8Array.from({ length: n * n }, (_, i) => (parseInt(hex[i >> 2], 16) >> (3 - (i & 3))) & 1);
	/** Whether `e` is an entry the page can draw: a size the game deals, its cells in the right number of hex digits, a date and a time. */
	const validEntry = (e) =>
		!!e && (e.n === 5 || e.n === 10 || e.n === 15) && typeof e.hex === "string" && e.hex.length === Math.ceil((e.n * e.n) / 4) && /^[0-9a-f]+$/.test(e.hex) && Number.isFinite(e.at) && Number.isFinite(e.ms) && e.ms > 0;
	/** { id, n, hex, at, ms, daily? } for `self`'s solved picture in `v` (a race's view), or null. */
	function galleryEntry(v, self, at = Date.now()) {
		const ms = v?.times?.[self];
		const p = v?.puzzle;
		if (self == null || !Number.isFinite(ms) || !v.players?.includes(self) || v.left?.[self]) return null;
		if (!p || !Number.isInteger(p.n) || p.n < 1 || typeof p.pic !== "string" || p.pic.length !== p.n * p.n || /[^01]/.test(p.pic)) return null;
		const hex = packPic(Array.from(p.pic, Number));
		const e = { id: `${p.n}:${hex}`, n: p.n, hex, at, ms: Math.round(ms), ...(v.daily ? { daily: v.daily } : {}) };
		return validEntry(e) ? e : null;
	}
	/**
	 * The gallery as the page stores it: [n, hex, day, ms, daily?] a picture
	 * (the id is n and hex; the date kept to the day), about 80 bytes of a
	 * 15 x 15. Past GALLERY_MAX pictures or GALLERY_BYTES the oldest go.
	 */
	function galleryPack(list) {
		let rows = galleryAdd(list, null).map((e) => [e.n, e.hex, Math.floor(e.at / DAY_MS), e.ms, ...(e.daily ? [1] : [])]);
		while (rows.length > 1 && JSON.stringify(rows).length > GALLERY_BYTES) rows = rows.slice(1);
		return rows;
	}
	/** The list (oldest first, objects) from stored rows, or from the plain objects this branch first used; whatever is not a drawable picture is dropped. */
	function galleryAdd(list, e) {
		const old = [];
		for (const x of Array.isArray(list) ? list : []) {
			const o = Array.isArray(x) ? { n: x[0], hex: x[1], at: x[2] * DAY_MS, ms: x[3], ...(x[4] ? { daily: true } : {}) } : x && typeof x === "object" ? x : null;
			if (o && validEntry(o)) old.push({ ...o, id: `${o.n}:${o.hex}` });
		}
		if (e && validEntry(e)) {
			const i = old.findIndex((x) => x.id === e.id);
			if (i < 0) old.push({ ...e, id: `${e.n}:${e.hex}` });
			else if (e.ms < old[i].ms) old[i] = { ...old[i], ms: e.ms };
		}
		return old.sort((a, b) => a.at - b.at).slice(-GALLERY_MAX);
	}

	// ---- ghosts: this seat's best solves, to race when playing the daily alone ----
	//
	// Each solve keeps ~20 samples of how far along it was (percent of the
	// cells to fill) at every twentieth of its time, taken from the
	// (ms, cells) points the page recorded as it played. A ghost is kept per
	// picture ("p:<id>") and per size's daily ("d:<n>"): the fastest solve of
	// each. For this page's own seat only, as with the gallery.
	const GHOST_SAMPLES = 20;
	const GHOST_MAX = 40;
	/** `events` ([[ms, cells], …], ascending) → GHOST_SAMPLES percents: how far along at k/20 of `totalMs`, the last 100. */
	function ghostSamples(events, totalMs, toFill) {
		const out = [];
		let at = 0;
		let cells = 0;
		for (let k = 1; k <= GHOST_SAMPLES; k++) {
			const t = (totalMs * k) / GHOST_SAMPLES;
			while (at < events.length && events[at][0] <= t) cells = events[at++][1];
			out.push(k === GHOST_SAMPLES ? 100 : Math.max(0, Math.min(99, Math.round((cells / Math.max(1, toFill)) * 100))));
		}
		return out;
	}
	/** How far along (0–100) a ghost was `ms` into its solve, between its samples. */
	function ghostAt(g, ms) {
		if (!g || !Array.isArray(g.s) || !(g.ms > 0) || !(ms > 0)) return 0;
		if (ms >= g.ms) return 100;
		const x = (ms / g.ms) * GHOST_SAMPLES; // sample k is at x = k + 1
		const k = Math.floor(x) - 1;
		const a = k < 0 ? 0 : g.s[k];
		const b = g.s[Math.min(GHOST_SAMPLES - 1, k + 1)];
		return a + (b - a) * (x - Math.floor(x));
	}
	/** A ghost to keep for `self`'s solve in race view `v` — { id, n, daily, ms, at, s } — or null (galleryEntry's conditions: own seat, solved, not left). */
	function ghostEntry(v, self, events, at = Date.now()) {
		const g = galleryEntry(v, self, at);
		if (!g || !Array.isArray(events)) return null;
		const pts = events.filter((e) => Array.isArray(e) && Number.isFinite(e[0]) && Number.isFinite(e[1])).sort((a, b) => a[0] - b[0]);
		const toFill = Number(v.toFill) > 0 ? Number(v.toFill) : 1;
		return { id: g.id, n: g.n, daily: !!v.daily, ms: g.ms, at, s: ghostSamples(pts, g.ms, toFill) };
	}
	const ghostsFrom = (m) => {
		const out = {};
		for (const [k, g] of Object.entries(m && typeof m === "object" ? m : {}))
			if (/^[pd]:/.test(k) && g && g.ms > 0 && Array.isArray(g.s) && g.s.length === GHOST_SAMPLES && g.s.every((x) => Number.isFinite(x))) out[k] = { ms: g.ms, at: g.at, s: g.s };
		return out;
	};
	/** The ghosts with `e` in: its picture's, and (a daily) its size's, each kept when the faster. The oldest go past GHOST_MAX. */
	function ghostAdd(map, e) {
		const out = ghostsFrom(map);
		if (e) {
			for (const k of [`p:${e.id}`, ...(e.daily ? [`d:${e.n}`] : [])]) if (!(out[k]?.ms <= e.ms)) out[k] = { ms: e.ms, at: e.at, s: e.s };
		}
		return Object.fromEntries(Object.entries(out).sort(([, a], [, b]) => a.at - b.at).slice(-GHOST_MAX));
	}
	/**
	 * The ghost to race on the daily alone: this picture's best ({ ms, at, s,
	 * same: true }) when it has been played before; else this size's daily best
	 * ({ …, same: false, n }), which the page names as such, not as a race on
	 * this picture; null for none.
	 */
	function ghostFor(map, puzzle) {
		if (!puzzle || !Number.isInteger(puzzle.n) || typeof puzzle.pic !== "string") return null;
		const m = ghostsFrom(map);
		const id = `${puzzle.n}:${packPic(Array.from(puzzle.pic, Number))}`;
		if (m[`p:${id}`]) return { ...m[`p:${id}`], same: true, n: puzzle.n };
		return m[`d:${puzzle.n}`] ? { ...m[`d:${puzzle.n}`], same: false, n: puzzle.n } : null;
	}

	globalThis.pixelLogicRules = {
		SIZES, SIZE_IDS, CELL_MS, MISTAKES, PENALTY_MS, REPAIRS, BOT_LINES, BOT_LEVELS, BOT, rngFrom, hashString, streamOf, lines, clueOf, cluesOf, solveLine, propagate,
		EASY, giveaway, linesFit, STYLES, galleryEntry, galleryAdd, galleryPack, unpackPic, GALLERY_MAX, GALLERY_BYTES, validEntry, GHOST_SAMPLES, GHOST_MAX, ghostSamples, ghostAt, ghostEntry, ghostAdd, ghostFor, ghostsFrom, drawPicture, deal, seedKey, dailyKey, dailyPuzzle, puzzleFrom, score, applyStroke, lineDone, today, clock, standings, botBoard, botStep, race,
	};
})();
