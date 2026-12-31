// defuse/defuse-rules.js — Defuse's rules: the field, the deduction solver, the race.
//
// No document here and no platform: defuse.js (the page) hands `race()` to the
// platform as SDK v2 managed rules, and test-defuse.mjs loads this file alone
// to check the generator and the solver and to play races in Node.
//
// A field is a grid of panels, `cols` wide and `rows` tall, some of them
// hiding a charge. Opening a safe panel shows how many of its (up to eight)
// neighbours hide one. Every field is dealt with a safe opening already open:
// a panel with no charge around it, and everything that opens with it. From
// there it can be cleared by deduction alone — the generator deals, runs its
// own solver from the opening, and deals again when the solver has to guess.

(() => {
	// ------------------------------------------------------------ the sizes
	//
	// Lokesh's brief (2026-12-12): Small, Medium and Large, all playable at
	// 390 px. The page sizes a panel to fit the screen but never under 32 px,
	// so Small (9 wide: 40 px a panel) and Medium (10 wide: 36 px) fit a 390 px
	// phone whole, and Large (16 x 24) is panned and zoomed. Densities rise
	// with size (16.7%, 18.75%, 20.8%). Measured 2026-12-12 over 40 deals a
	// size: every one cleared without a guess, in 1.4, 2 and 5.4 attempts on
	// average, under 10 ms each in Node; the opening is about 35 panels.

	const SIZES = {
		small: { label: "Small", cols: 9, rows: 12, mines: 18, botMs: 2000 },
		medium: { label: "Medium", cols: 10, rows: 16, mines: 30, botMs: 2400 },
		large: { label: "Large", cols: 16, rows: 24, mines: 80, botMs: 2300 },
	};
	const SIZE_IDS = Object.keys(SIZES);

	/**
	 * The host's setting (Lokesh, 2026-12-12): a hit costs time (the default:
	 * the panel locks for PENALTY_MS, then you go on) or puts you out.
	 */
	const ON_HIT = ["penalty", "out"];
	const PENALTY_MS = 15_000;
	/** The most a takeover adds to the race's clock for the time since the heir's copy was taken. */
	const TAKEOVER_MAX_MS = 10 * 60_000;

	/** Deals tried for a field the solver clears without a guess, before the best of them is dealt anyway. */
	const ATTEMPTS = 60;

	// ------------------------------------------------------------ geometry

	const geoCache = new Map();
	/** Each panel's neighbours, for a `cols` x `rows` field (cached). */
	function geometry(cols, rows) {
		const k = `${cols}x${rows}`;
		let g = geoCache.get(k);
		if (g) return g;
		const N = cols * rows;
		const nb = Array.from({ length: N }, (_, i) => {
			const r = Math.floor(i / cols);
			const c = i % cols;
			const out = [];
			for (let dr = -1; dr <= 1; dr++) {
				for (let dc = -1; dc <= 1; dc++) {
					if (!dr && !dc) continue;
					const rr = r + dr;
					const cc = c + dc;
					if (rr >= 0 && rr < rows && cc >= 0 && cc < cols) out.push(rr * cols + cc);
				}
			}
			return out;
		});
		g = { cols, rows, N, nb };
		geoCache.set(k, g);
		return g;
	}

	// ------------------------------------------------------------ seeding

	/** A seeded generator (mulberry32), so the daily field is the same everywhere. */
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

	/** One stream per field key and attempt: an attempt's deal depends on (key, attempt) alone. */
	const streamOf = (key, attempt) => rngFrom(hashString(`${key}:${attempt}`));

	// ------------------------------------------------------------ a field
	//
	// { cols, rows, N, nb, mines: Uint8Array (1: a charge), counts: Int8Array
	// (charges around each panel), total, start }. On the wire it is
	// { cols, rows, mines: "0010…", start, fair, attempt }.

	function makeField(cols, rows, mines, start) {
		const g = geometry(cols, rows);
		const counts = new Int8Array(g.N);
		let total = 0;
		for (let i = 0; i < g.N; i++) {
			if (!mines[i]) continue;
			total++;
			for (const k of g.nb[i]) counts[k]++;
		}
		return { ...g, mines, counts, total, start };
	}

	const fieldCache = new Map();
	/** A field from its wire form (cached: the bots read it on every move). */
	function fieldFrom(wire) {
		if (!wire || typeof wire.mines !== "string") return null;
		const k = `${wire.cols}x${wire.rows}:${wire.start}:${wire.mines}`;
		let f = fieldCache.get(k);
		if (f) return f;
		if (fieldCache.size > 8) fieldCache.clear();
		f = makeField(wire.cols, wire.rows, Uint8Array.from(wire.mines, (ch) => (ch === "1" ? 1 : 0)), wire.start);
		fieldCache.set(k, f);
		return f;
	}
	const wireOf = (f, extra = {}) => ({ cols: f.cols, rows: f.rows, mines: Array.from(f.mines).join(""), start: f.start, ...extra });

	/**
	 * Open panel `i` and, where it shows 0, everything around it, spreading
	 * through the zeros. Panels in `skip` (tags) stay shut. Returns the panels
	 * opened. Never opens a charge (the caller checks `i` first).
	 */
	function flood(f, open, i, skip = null) {
		const opened = [];
		if (open[i] || f.mines[i] || skip?.[i]) return opened;
		const stack = [i];
		while (stack.length) {
			const j = stack.pop();
			if (open[j] || f.mines[j] || skip?.[j]) continue;
			open[j] = 1;
			opened.push(j);
			if (f.counts[j] === 0) for (const k of f.nb[j]) if (!open[k]) stack.push(k);
		}
		return opened;
	}

	/** The opening every racer starts from: the start panel's flood. */
	function openingOf(f) {
		const open = new Uint8Array(f.N);
		flood(f, open, f.start);
		return open;
	}

	/** Safe panels left to clear once the opening is open. */
	const toClearOf = (f) => f.N - f.total - openingOf(f).reduce((a, b) => a + b, 0);

	/**
	 * Probe panel `i`. A charge is a hit; a safe panel opens (with its flood).
	 * Returns { hit, opened } or null where there is nothing to probe.
	 */
	function probe(f, open, tags, i) {
		if (i < 0 || i >= f.N || open[i] || tags?.[i]) return null;
		if (f.mines[i]) return { hit: [i], opened: [] };
		return { hit: [], opened: flood(f, open, i, tags) };
	}

	/**
	 * A tap on an open number whose tags match it: probe every untagged shut
	 * neighbour (a wrong tag means one of them is a charge). Returns
	 * { hit: [...], opened: [...] }, or null when the tags around it do not
	 * add up to its number.
	 */
	function chord(f, open, tags, i) {
		if (i < 0 || i >= f.N || !open[i] || f.mines[i] || f.counts[i] === 0) return null;
		let tagged = 0;
		for (const k of f.nb[i]) if (!open[k] && tags[k]) tagged++;
		if (tagged !== f.counts[i]) return null;
		const hit = [];
		const opened = [];
		for (const k of f.nb[i]) {
			if (open[k] || tags[k]) continue;
			if (f.mines[k]) hit.push(k);
			else opened.push(...flood(f, open, k, tags));
		}
		return { hit, opened };
	}

	// ------------------------------------------------------------ the solver
	//
	// What a careful player can work out from the numbers showing, and nothing
	// more. `known` holds the charges already worked out. `max` stops it at a
	// level (a bot of a lower level reads fewer numbers at once). Three levels, each
	// tried only when the one before finds nothing:
	//   1. one number: all its charges already known (the rest are safe), or
	//      as many shut panels as charges left (all charges);
	//   2. two numbers that share panels: one's charges outside the other
	//      leave exactly the other's count for the shared ones;
	//   3. the charges left on the whole field, and every way a group of
	//      touching shut panels can hold its charges (up to ENUM_MAX panels).
	// It never opens a charge: test-defuse.mjs checks every step it takes.

	const ENUM_MAX = 22;
	const ENUM_NODES = 200_000;

	function deduce(f, open, known, max = 3) {
		const { N, nb, counts } = f;
		const safe = new Set();
		const mines = new Set();
		const cons = [];
		for (let i = 0; i < N; i++) {
			if (!open[i] || counts[i] === 0) continue;
			let need = counts[i];
			const cells = [];
			for (const k of nb[i]) {
				if (open[k]) continue;
				if (known[k]) need--;
				else cells.push(k);
			}
			if (cells.length) cons.push({ cells, need });
		}
		const done = (level) => ({ safe: [...safe], mines: [...mines], level });

		// 1. One number at a time.
		for (const c of cons) {
			if (c.need === 0) for (const k of c.cells) safe.add(k);
			else if (c.need === c.cells.length) for (const k of c.cells) mines.add(k);
		}
		if (safe.size || mines.size) return done(1);
		if (max < 2) return done(0);

		// 2. Two numbers sharing panels. With A's own panels (not B's) all
		// charges, A still needs A.need − |A only| in the shared ones; if that
		// is all of B's, then A's own are all charges and B's own are all safe.
		// (A inside B is the case where A has no panels of its own.)
		const byCell = new Map();
		cons.forEach((c, ci) => {
			for (const k of c.cells) {
				let list = byCell.get(k);
				if (!list) byCell.set(k, (list = []));
				list.push(ci);
			}
		});
		const sets = cons.map((c) => new Set(c.cells));
		for (let a = 0; a < cons.length; a++) {
			const A = cons[a];
			const seen = new Set();
			for (const k of A.cells) {
				for (const b of byCell.get(k)) {
					if (b === a || seen.has(b)) continue;
					seen.add(b);
					const B = cons[b];
					const aOnly = A.cells.filter((x) => !sets[b].has(x));
					if (A.need - aOnly.length !== B.need) continue;
					const bOnly = B.cells.filter((x) => !sets[a].has(x));
					for (const x of aOnly) mines.add(x);
					for (const x of bOnly) safe.add(x);
				}
			}
		}
		if (safe.size || mines.size) return done(2);
		if (max < 3) return done(0);

		// 3. The whole field: the charges left, and each group's arrangements.
		const unknown = [];
		let knownCount = 0;
		for (let i = 0; i < N; i++) {
			if (open[i]) continue;
			if (known[i]) knownCount++;
			else unknown.push(i);
		}
		const left = f.total - knownCount;
		if (left === 0) return { safe: unknown, mines: [], level: 3 };
		if (left === unknown.length) return { safe: [], mines: unknown, level: 3 };

		// The frontier's groups: shut panels joined by a number they share.
		const parent = new Map();
		const find = (x) => {
			while (parent.get(x) !== x) {
				parent.set(x, parent.get(parent.get(x)));
				x = parent.get(x);
			}
			return x;
		};
		for (const k of byCell.keys()) parent.set(k, k);
		for (const c of cons) for (let j = 1; j < c.cells.length; j++) parent.set(find(c.cells[j]), find(c.cells[0]));
		const groups = new Map();
		for (const k of byCell.keys()) {
			const r = find(k);
			let g = groups.get(r);
			if (!g) groups.set(r, (g = []));
			g.push(k);
		}
		const interior = unknown.filter((k) => !byCell.has(k));
		const single = groups.size === 1;
		for (const cells of groups.values()) {
			if (cells.length > ENUM_MAX) continue;
			const r = enumerate(cells, cons, byCell, single ? { left, interior: interior.length } : null);
			if (!r) continue;
			cells.forEach((k, j) => {
				if (r.counts[j] === 0) safe.add(k);
				else if (r.counts[j] === r.solutions) mines.add(k);
			});
			if (single && interior.length && r.solutions) {
				// Every arrangement leaves the interior none, or all, of the rest.
				if (r.maxLeft === 0) for (const k of interior) safe.add(k);
				else if (r.minLeft === interior.length) for (const k of interior) mines.add(k);
			}
		}
		return done(safe.size || mines.size ? 3 : 0);
	}

	/**
	 * Every way `cells` can hold charges that every number touching them
	 * allows. With `global` ({ left, interior }) an arrangement must also
	 * leave 0..interior charges for the panels no number touches. Returns
	 * { solutions, counts (per cell, how many arrangements hold a charge
	 * there), minLeft, maxLeft }, or null past ENUM_NODES steps.
	 */
	function enumerate(cells, cons, byCell, global) {
		const mine = cons.map(() => 0);
		const free = cons.map((c) => c.cells.length);
		const cellCons = cells.map((k) => byCell.get(k));
		const assign = new Int8Array(cells.length);
		const counts = new Array(cells.length).fill(0);
		let solutions = 0;
		let minLeft = Infinity;
		let maxLeft = -Infinity;
		let nodes = 0;
		let placed = 0;
		const ok = (list) => list.every((ci) => mine[ci] <= cons[ci].need && mine[ci] + free[ci] >= cons[ci].need);
		const step = (j) => {
			if (++nodes > ENUM_NODES) return false;
			if (j === cells.length) {
				if (global) {
					const rest = global.left - placed;
					if (rest < 0 || rest > global.interior) return true;
					minLeft = Math.min(minLeft, rest);
					maxLeft = Math.max(maxLeft, rest);
				}
				solutions++;
				for (let x = 0; x < cells.length; x++) if (assign[x]) counts[x]++;
				return true;
			}
			const list = cellCons[j];
			for (const v of [0, 1]) {
				for (const ci of list) {
					free[ci]--;
					mine[ci] += v;
				}
				assign[j] = v;
				placed += v;
				const fine = ok(list);
				if (fine && !step(j + 1)) return false;
				placed -= v;
				for (const ci of list) {
					free[ci]++;
					mine[ci] -= v;
				}
			}
			assign[j] = 0;
			return true;
		};
		if (!step(0)) return null;
		return { solutions, counts, minLeft, maxLeft };
	}

	/**
	 * Clear a field from its opening by deduction alone. Returns { solved,
	 * opened, level (the hardest step it needed), steps }.
	 */
	function solveFrom(f) {
		const open = openingOf(f);
		const known = new Uint8Array(f.N);
		const safeTotal = f.N - f.total;
		let opened = open.reduce((a, b) => a + b, 0);
		let level = 0;
		let steps = 0;
		while (opened < safeTotal) {
			const d = deduce(f, open, known);
			if (!d.safe.length && !d.mines.length) break;
			level = Math.max(level, d.level);
			steps++;
			for (const k of d.mines) known[k] = 1;
			for (const k of d.safe) {
				if (f.mines[k]) throw new Error("the solver opened a charge");
				opened += flood(f, open, k).length;
			}
		}
		return { solved: opened === safeTotal, opened, level, steps };
	}

	// ------------------------------------------------------------ dealing

	const shuffleInto = (list, rng, n) => {
		const out = list.slice();
		for (let i = 0; i < Math.min(n, out.length - 1); i++) {
			const j = i + Math.floor(rng() * (out.length - i));
			[out[i], out[j]] = [out[j], out[i]];
		}
		return out.slice(0, n);
	};

	/**
	 * Deal a field of `size` for `key`: the start panel somewhere in the
	 * middle third, no charge on it or around it (so it opens a region), and
	 * the charges anywhere else. Each attempt draws from its own stream; the
	 * first the solver clears from the opening is dealt (`fair: true`). If
	 * none of ATTEMPTS is, the one it got furthest on is (`fair: false`).
	 * Returns a field with { attempt, fair }.
	 */
	function deal(size, key) {
		const { cols, rows, mines } = SIZES[size] ?? SIZES.small;
		const g = geometry(cols, rows);
		let best = null;
		for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
			const rng = streamOf(key, attempt);
			const r = Math.floor(rows / 3 + rng() * (rows / 3));
			const c = Math.floor(cols / 3 + rng() * (cols / 3));
			const start = r * cols + c;
			const clear = new Set([start, ...g.nb[start]]);
			const pool = [];
			for (let i = 0; i < g.N; i++) if (!clear.has(i)) pool.push(i);
			const m = new Uint8Array(g.N);
			for (const i of shuffleInto(pool, rng, mines)) m[i] = 1;
			const f = makeField(cols, rows, m, start);
			const s = solveFrom(f);
			if (s.solved && toClearOf(f) > 0) return Object.assign(f, { attempt, fair: true });
			if (!best || s.opened > best.opened) best = { f, attempt, opened: s.opened };
		}
		return Object.assign(best.f, { attempt: best.attempt, fair: false });
	}

	const seedKey = (seed, match, size) => `defuse:seed:${seed >>> 0}:${match}:${size}`;
	const dailyKey = (date, size) => `defuse:${date}:${size}`;
	/** Today's field at this size: the same on every phone that day. */
	const dailyField = (date, size) => deal(size, dailyKey(date, size));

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
	 * Places at the end of a race: the winner alone first, then those still
	 * racing, then those out, each group by panels cleared and, at the same
	 * count, by who got there first (`at`: ms into the race). Equal on both
	 * share a place.
	 */
	function standings(players, progress, at, winner, out = {}) {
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
		const places = [...group(rest.filter((id) => !out[id])), ...group(rest.filter((id) => out[id]))];
		return winner ? [[winner], ...places] : places;
	}

	// ------------------------------------------------------------ the race
	//
	// SDK v2 managed state, as Sudoku's race: the platform calls these on the
	// host and sends every phone its view. The host deals one field and every
	// phone clears it on its own; the only traffic in a race is "I have
	// cleared this many, and hit this many" going to the host, and the
	// standings coming back.
	//
	// Bots race too, and a bot really plays: it is the solver above, on its
	// own copy of the field, one probe per move at a person's pace (longer
	// when the step needs two numbers or the whole field). The platform
	// moves a bot when `turn()` names it, so `turn()` names the bot due next
	// and `apply` moves every bot whose time has come.

	/**
	 * The bot level (the platform's Easy / Medium / Hard, one for the race):
	 * `depth` is how many of the solver's levels it reads (one number; two
	 * numbers together; the whole field), `pace` stretches or trims the time
	 * of its moves, `guess` the chance it guesses (rather than works on) when its depth
	 * finds nothing, and `slip` is the share of its guesses (when its depth finds
	 * nothing) that are blind, a panel anywhere, rather than the safest one it can
	 * see. It never sees a charge: it reads the same numbers a person does.
	 */
	const BOT_LEVELS = ["easy", "medium", "hard"];
	const botLevelOf = (l) => (BOT_LEVELS.includes(l) ? l : "medium");
	const BOT = {
		easy: { depth: 1, pace: 1.5, slip: 0.1, guess: 0.08 },
		medium: { depth: 2, pace: 1, slip: 0.1, guess: 1 },
		hard: { depth: 3, pace: 0.65, slip: 0, guess: 1 },
	};

	/**
	 * The shut panel least likely to be a charge, from the numbers showing:
	 * each number says how likely its shut neighbours are (its charges
	 * left over the panels left), a panel under several takes the worst, and a
	 * panel no number touches the field's overall rate. Ties go nearest `last`.
	 */
	function safestGuess(f, open, known, last) {
		const risk = new Map();
		let knownCount = 0;
		let shutCount = 0;
		for (let i = 0; i < f.N; i++) {
			if (open[i]) continue;
			if (known[i]) knownCount++;
			else shutCount++;
		}
		for (let i = 0; i < f.N; i++) {
			if (!open[i] || f.counts[i] === 0) continue;
			let need = f.counts[i];
			const cells = [];
			for (const k of f.nb[i]) {
				if (open[k]) continue;
				if (known[k]) need--;
				else cells.push(k);
			}
			for (const k of cells) risk.set(k, Math.max(risk.get(k) ?? 0, need / cells.length));
		}
		const rate = shutCount ? (f.total - knownCount) / shutCount : 0;
		const lr = Math.floor(last / f.cols);
		const lc = last % f.cols;
		let best = -1;
		let bestRisk = Infinity;
		let bestDist = Infinity;
		for (let i = 0; i < f.N; i++) {
			if (open[i] || known[i]) continue;
			const r = risk.get(i) ?? rate;
			const d = Math.hypot(Math.floor(i / f.cols) - lr, (i % f.cols) - lc);
			if (r < bestRisk - 1e-9 || (Math.abs(r - bestRisk) <= 1e-9 && d < bestDist)) {
				best = i;
				bestRisk = r;
				bestDist = d;
			}
		}
		return best;
	}

	function race({ host = () => null, now = () => Date.now(), random = Math.random, last = () => null } = {}) {
		let s = null;
		const spec = () => SIZES[s.size] ?? SIZES.small;
		const nextDue = (from, level) => from + spec().botMs * BOT[botLevelOf(s.botLevel)].pace * (0.6 + random() * 0.8) * (level >= 2 ? 1.8 : 1) * (level >= 3 ? 1.5 : 1);
		const optsOf = (o) => ({
			size: SIZES[o?.size] ? o.size : "small",
			onHit: ON_HIT.includes(o?.onHit) ? o.onHit : "penalty",
			field: o?.field === "daily" ? "daily" : "new",
		});

		/** Deal the field: "daily" (today's, at this size) or "new" (from the run's seed). */
		function start(how) {
			const date = today(new Date(now()));
			const daily = how === "daily";
			const f = daily ? dailyField(date, s.size)
				: s.seed != null ? deal(s.size, seedKey(s.seed, s.match + 1, s.size))
				: deal(s.size, `defuse:random:${(random() * 2 ** 32) >>> 0}:${s.size}`);
			const opening = openingOf(f);
			Object.assign(s, {
				match: s.match + 1,
				phase: "play",
				start: daily ? "daily" : "new",
				daily: daily ? date : null,
				field: wireOf(f, { fair: f.fair, attempt: f.attempt }),
				toClear: toClearOf(f),
				progress: Object.fromEntries(s.players.map((id) => [id, 0])),
				hits: Object.fromEntries(s.players.map((id) => [id, 0])),
				at: {},
				times: {},
				out: {},
				winner: null,
				next: null,
				startedAt: now(),
				boards: Object.fromEntries(s.bots.map((id) => [id, { open: Array.from(opening), known: Array(f.N).fill(0), last: f.start }])),
			});
			s.due = Object.fromEntries(s.bots.map((id) => [id, nextDue(s.startedAt, 1)]));
		}

		/** One bot's probe: the solver's next safe panel, nearest the last one; a guess only when it is stuck. */
		function botMove(id, t) {
			const f = fieldFrom(s.field);
			const b = s.boards[id];
			const L = BOT[botLevelOf(s.botLevel)];
			const solve = (depth) => {
				let r = deduce(f, b.open, b.known, depth);
				while (!r.safe.length && r.mines.length) {
					for (const k of r.mines) b.known[k] = 1;
					r = deduce(f, b.open, b.known, depth);
				}
				return r;
			};
			let d = solve(L.depth);
			// Stuck at its depth, a bot that is wary of a guess (`guess` < 1) most times works the
			// numbers through instead, which takes it longer (level 3 is a slower step), and guesses the rest.
			if (!d.safe.length && L.guess < 1 && random() >= L.guess) d = solve(3);
			for (const k of d.mines) b.known[k] = 1;
			let cell;
			let level = d.level;
			if (d.safe.length) {
				const lr = Math.floor(b.last / f.cols);
				const lc = b.last % f.cols;
				const dist = (k) => Math.hypot(Math.floor(k / f.cols) - lr, (k % f.cols) - lc);
				cell = d.safe.reduce((a, k) => (dist(k) < dist(a) ? k : a));
			} else {
				// Stuck (at this level's depth): a guess, the safest panel it can see, or now and then a blind one.
				const shut = [];
				for (let i = 0; i < f.N; i++) if (!b.open[i] && !b.known[i]) shut.push(i);
				if (!shut.length) return { level: 1, hit: false };
				cell = random() < L.slip ? shut[Math.floor(random() * shut.length)] : safestGuess(f, b.open, b.known, b.last);
				level = 3;
			}
			b.last = cell;
			if (f.mines[cell]) {
				b.known[cell] = 1;
				s.hits[id] = (s.hits[id] ?? 0) + 1;
				if (s.onHit === "out") s.out = { ...s.out, [id]: true };
				return { level, hit: true };
			}
			const opened = flood(f, b.open, cell).length;
			s.progress[id] = Math.min(s.toClear, (s.progress[id] ?? 0) + opened);
			s.at[id] = Math.round(t - s.startedAt);
			return { level, hit: false };
		}

		/** Out of this race: a hit with YOU'RE OUT, or gone from the party. */
		const gone = (id) => !!(s.out[id] || s.left?.[id]);
		const allOut = () => s.players.every(gone);
		const outOrLeft = () => ({ ...s.out, ...(s.left ?? {}) });

		return {
			init({ seats, seed, match, opts }) {
				// The host's choices: the last race's (or the next game's, picked at
				// the end), else the host's phone's last (`last()`).
				const prev = s;
				let saved = null;
				try {
					saved = prev ? (prev.next ?? { size: prev.size, onHit: prev.onHit, field: "new" }) : last();
				} catch {}
				const o = optsOf(saved);
				s = {
					match: prev?.match ?? 0, // fields dealt in this run
					phase: "setup", // "setup" | "play" | "over"
					seed: Number.isInteger(seed) ? seed >>> 0 : null,
					size: o.size,
					onHit: o.onHit,
					botLevel: botLevelOf(opts?.botLevel), // the platform's Easy / Medium / Hard, for every bot
					next: null, // the next game's choices, picked at the end
					start: null,
					daily: null,
					field: null,
					toClear: 0,
					progress: {},
					hits: {},
					at: {},
					times: {},
					out: {},
					left: {}, // id → true: left the party (counted as out)
					winner: null,
					players: seats.map((p) => p.id),
					bots: seats.filter((p) => p.bot && !p.local).map((p) => p.id),
					boards: {},
					startedAt: 0,
					due: {},
				};
				// The setup only the first time (Lokesh, 2026-11-23): PLAY AGAIN
				// deals at once, on the same choices or the next game's.
				if (prev && (match ?? 0) > 0) start(o.field);
			},

			apply({ action, by }) {
				const a = action ?? {};
				if (s.phase === "setup" && !a.start && ("size" in a || "onHit" in a)) {
					if (by !== host()) return "only the host sets up";
					if ("size" in a) {
						if (!SIZES[a.size]) return "no such size";
						s.size = a.size;
					}
					if ("onHit" in a) {
						if (!ON_HIT.includes(a.onHit)) return "no such setting";
						s.onHit = a.onHit;
					}
					return;
				}
				if (a.start) {
					if (by !== host()) return "only the host deals";
					if (s.phase !== "setup") return "a race is on";
					if (a.start !== "daily" && a.start !== "new") return "deal today's field or a new one";
					start(a.start);
					return;
				}
				if (a.progress) {
					const { match, cleared, hits, ms } = a.progress;
					if (s.phase !== "play" || match !== s.match) return "that race is over";
					if (!s.players.includes(by) || s.bots.includes(by)) return "not racing";
					if (gone(by)) return "out of the race";
					const c = Math.max(0, Math.min(s.toClear, cleared | 0));
					// Never back down: a phone reloaded mid-race starts again from
					// the opening, and its standing should not drop with it.
					if (c > (s.progress[by] ?? 0)) {
						s.at[by] = Math.round(now() - s.startedAt);
						s.progress[by] = c;
					}
					s.hits[by] = Math.max(s.hits[by] ?? 0, Math.max(0, hits | 0));
					if (s.onHit === "out" && s.hits[by] > 0) {
						s.out = { ...s.out, [by]: true };
						if (allOut()) s.phase = "over";
						return;
					}
					if (ms != null && c === s.toClear) {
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
					for (const id of s.bots) {
						if (gone(id) || !(s.due[id] <= t)) continue;
						const { level, hit } = botMove(id, t);
						// From when it was due, not from now: the poll's lag must not slow
						// it. A hit locks the bot's panel for PENALTY_MS, as a person's.
						s.due[id] = Math.max(hit ? s.due[id] + PENALTY_MS : nextDue(s.due[id], level), t);
						if (s.progress[id] === s.toClear) {
							s.times[id] = Math.round(t - s.startedAt);
							s.winner = id;
							s.phase = "over";
							return;
						}
						if (allOut()) {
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
				phase: s.phase,
				size: s.size,
				onHit: s.onHit,
				daily: s.daily,
				field: s.field,
				toClear: s.toClear,
				progress: { ...s.progress },
				hits: { ...s.hits },
				out: { ...s.out },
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
			 * Places at the end: the winner, then the rest by panels cleared
			 * (the card derives "YOU WIN" / "X WINS" on each phone). Alone, it is
			 * the time it took, or BOOM; `solved` says which (true: defused,
			 * false: BOOM or out). A race carries none.
			 */
			result() {
				if (s.phase !== "over") return null;
				const ranking = standings(s.players, s.progress, s.at, s.winner, outOrLeft());
				// What game.json's achievements and records read (the arcade's docs/platform.md).
				// `daily` stays a boolean for the achievements; `dailyDate` is the date, for a daily board.
				const facts = { size: s.size, daily: !!s.daily, ...(s.daily ? { dailyDate: s.daily } : {}), onHit: s.onHit };
				const seatFacts = Object.fromEntries(
					s.players.map((id) => [id, { cleared: id === s.winner, hits: s.hits[id] ?? 0, ...(s.out[id] ? { out: true } : {}), ...(s.left?.[id] ? { left: true } : {}), ...(s.times[id] != null ? { ms: s.times[id] } : {}) }]),
				);
				const pct = (id) => (s.toClear ? Math.round(((s.progress[id] ?? 0) / s.toClear) * 100) : 0);
				const details = [{ label: "Field", value: `${SIZES[s.size].label} · ${s.field.cols}×${s.field.rows} · ${SIZES[s.size].mines} charges` }];
				if (s.daily) details.push({ label: "Today's field", value: s.daily });
				details.push({ label: "On a hit", value: s.onHit === "out" ? "you're out" : "+15 s" });
				if (s.winner && s.times[s.winner] != null) details.push({ label: "Winning time", value: clock(s.times[s.winner]) });
				if (s.players.length === 1) {
					const id = s.players[0];
					const ms = s.times[id];
					if (s.daily) facts.board = { ...seatFacts[id] };
					return { kind: "coop", solved: ms != null, ranking, facts, seatFacts, details, ...(ms != null ? { title: `DEFUSED IN ${clock(ms)}` } : { title: "BOOM" }) };
				}
				return { kind: "ffa", ranking, scores: Object.fromEntries(s.players.map((id) => [id, pct(id)])), facts, seatFacts, details, ...(s.winner ? {} : { title: "NOBODY DEFUSED IT" }) };
			},

			// Clocks differ between phones, so the heir gets durations: the race's
			// time so far, and when the copy was taken (wall clock, which phones
			// share well enough), so the seconds between the copy and the takeover
			// count too (at most TAKEOVER_MAX_MS: a stale copy must not jump ahead).
			snapshot: () => JSON.parse(JSON.stringify({ ...s, due: {}, startedAt: 0, elapsed: now() - s.startedAt, takenAt: Date.now() })),
			restore({ snapshot }) {
				const t = now();
				const since = Number.isFinite(snapshot.takenAt) ? Math.max(0, Math.min(TAKEOVER_MAX_MS, Date.now() - snapshot.takenAt)) : 0;
				s = { ...JSON.parse(JSON.stringify(snapshot)), startedAt: t - (snapshot.elapsed ?? 0) - since };
				delete s.elapsed;
				delete s.takenAt;
				s.left ??= {};
				// The bots start their next probe afresh, as a new host's would.
				s.due = s.phase === "play" ? Object.fromEntries(s.bots.map((id) => [id, nextDue(t, 1)])) : {};
			},

			/**
			 * A player left the party for good: out of this race (placed with
			 * those out), a bot no longer polled. Everyone left or out ends it.
			 */
			leave({ seat }) {
				if (!s.players.includes(seat) || s.left?.[seat]) return false;
				s.left = { ...(s.left ?? {}), [seat]: true };
				if (s.phase === "play" && allOut()) s.phase = "over";
				return true;
			},

			/** Not a rule: the next game's choices, for the host's page to offer at the end ("Next game: … · CHANGE"). */
			nextGame: () => optsOf(s.next ?? { size: s.size, onHit: s.onHit, field: "new" }),
			/** Not a rule: pick the next game's choices once this one is over (the host's page, on its own live rules); PLAY AGAIN deals with them. */
			setNext({ size, onHit, field } = {}) {
				if (s.phase !== "over") return "only once the game is over";
				if (size != null && !SIZES[size]) return "no such size";
				if (onHit != null && !ON_HIT.includes(onHit)) return "no such setting";
				if (field != null && field !== "daily" && field !== "new") return "today's field or a new one";
				const n = optsOf(s.next ?? { size: s.size, onHit: s.onHit, field: "new" });
				s.next = optsOf({ ...n, ...(size != null ? { size } : {}), ...(onHit != null ? { onHit } : {}), ...(field != null ? { field } : {}) });
			},
		};
	}

	globalThis.defuseRules = {
		SIZES, SIZE_IDS, ON_HIT, PENALTY_MS, ATTEMPTS, geometry, rngFrom, hashString, streamOf, makeField, fieldFrom, wireOf,
		flood, openingOf, toClearOf, probe, chord, deduce, solveFrom, deal, seedKey, dailyKey, dailyField, today, clock, standings, race,
	};
})();
