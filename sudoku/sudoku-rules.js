// sudoku/sudoku-rules.js — Sudoku's rules: the grid, the generator, the race.
//
// No document here and no platform: sudoku.js (the page) hands `race()` to the
// platform as SDK v2 managed rules, and test-sudoku.mjs loads this file alone
// to check the generator and to play races in Node.

(() => {
	// ------------------------------------------------------------ the grid
	//
	// A grid is an array of 81 numbers, row by row, 0 for empty.

	const CELLS = 81;
	const rowOf = (i) => Math.floor(i / 9);
	const colOf = (i) => i % 9;
	const boxOf = (i) => Math.floor(rowOf(i) / 3) * 3 + Math.floor(colOf(i) / 3);

	/** For each cell, the 20 others that share its row, column or box. */
	const PEERS = Array.from({ length: CELLS }, (_, i) => {
		const out = [];
		for (let j = 0; j < CELLS; j++) {
			if (j !== i && (rowOf(j) === rowOf(i) || colOf(j) === colOf(i) || boxOf(j) === boxOf(i))) out.push(j);
		}
		return out;
	});

	/** The 27 units: nine rows, nine columns, nine boxes. */
	const UNITS = [
		...Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (_, c) => r * 9 + c)),
		...Array.from({ length: 9 }, (_, c) => Array.from({ length: 9 }, (_, r) => r * 9 + c)),
		...Array.from({ length: 9 }, (_, b) => Array.from({ length: CELLS }, (_, i) => i).filter((i) => boxOf(i) === b)),
	];

	const ALL = 0b1111111110; // bits 1..9

	/** Digits still possible in cell `i`, as a bitmask over bits 1..9. */
	function candidates(grid, i) {
		let used = 0;
		for (const j of PEERS[i]) used |= 1 << grid[j];
		return ALL & ~used;
	}

	const bitCount = (m) => {
		let n = 0;
		for (; m; m &= m - 1) n++;
		return n;
	};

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

	const shuffle = (list, rng) => {
		const out = [...list];
		for (let i = out.length - 1; i > 0; i--) {
			const j = Math.floor(rng() * (i + 1));
			[out[i], out[j]] = [out[j], out[i]];
		}
		return out;
	};

	/**
	 * Count solutions, stopping at `limit`. Backtracking on the most
	 * constrained cell first, which keeps it to milliseconds for any real
	 * puzzle. Passing `rng` makes it try digits in random order — that is also
	 * how a full grid is made from an empty one.
	 */
	function search(grid, { limit = 2, rng = null, onSolution = null } = {}) {
		const g = grid.slice();
		let count = 0;
		const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];
		const step = () => {
			let best = -1;
			let bestMask = 0;
			let bestN = 10;
			for (let i = 0; i < CELLS; i++) {
				if (g[i]) continue;
				const m = candidates(g, i);
				const n = bitCount(m);
				if (n === 0) return;
				if (n < bestN) {
					best = i;
					bestMask = m;
					bestN = n;
					if (n === 1) break;
				}
			}
			if (best < 0) {
				count++;
				onSolution?.(g.slice());
				return;
			}
			for (const d of rng ? shuffle(digits, rng) : digits) {
				if (!(bestMask & (1 << d))) continue;
				g[best] = d;
				step();
				if (count >= limit) break;
			}
			g[best] = 0;
		};
		step();
		return count;
	}

	/**
	 * A generator's random stream: one per puzzle key and attempt, so what an
	 * attempt deals depends on (key, attempt) alone — never on how many draws
	 * the attempts before it took.
	 */
	const streamOf = (key, attempt) => rngFrom(hashString(`${key}:${attempt}`));

	/** A full grid: the first draws of `rng`, an empty grid searched in random order. */
	function fullGrid(rng) {
		let solution = null;
		search(Array(CELLS).fill(0), { limit: 1, rng, onSolution: (g) => (solution = g) });
		return solution;
	}

	/** The key of a run's puzzle (the platform's init seed), and of a day's. */
	const seedKey = (seed, level) => `sudoku:seed:${seed >>> 0}:${level}`;
	const dailyKey = (date, level) => `sudoku:${date}:${level}`;

	/**
	 * The solved grid of attempt `attempt` of the puzzle `key`: what generate()
	 * starts that attempt from, and — the puzzle having one solution — the only
	 * grid that solves it. The arcade's server checks a ranked solo grid with
	 * this alone (a copy of this file from CELLS to here: games:
	 * worker/api/sudoku.js),
	 * never running the removal; keep the copy in step.
	 */
	const solutionFor = (key, attempt) => fullGrid(streamOf(key, attempt));

	const countSolutions = (grid, limit = 2) => search(grid, { limit });

	function solve(grid) {
		let found = null;
		search(grid, { limit: 1, onSolution: (g) => (found = g) });
		return found;
	}

	/**
	 * Can this be finished with singles alone — a cell with one candidate left,
	 * or a digit with one place left in a unit? That is the line between the
	 * puzzles anyone can finish by looking and the ones that need real
	 * deduction, so it is what separates the difficulties.
	 */
	function solvesWithSingles(grid) {
		const g = grid.slice();
		for (let progress = true; progress;) {
			progress = false;
			for (let i = 0; i < CELLS; i++) {
				if (g[i]) continue;
				const m = candidates(g, i);
				if (!m) return false;
				if (bitCount(m) === 1) {
					g[i] = Math.log2(m);
					progress = true;
				}
			}
			for (const unit of UNITS) {
				for (let d = 1; d <= 9; d++) {
					if (unit.some((i) => g[i] === d)) continue;
					const spots = unit.filter((i) => !g[i] && candidates(g, i) & (1 << d));
					if (spots.length === 1) {
						g[spots[0]] = d;
						progress = true;
					}
				}
			}
		}
		return g.every(Boolean);
	}

	/**
	 * The difficulties. `clues` is where removing stops; `singles` says the
	 * result must (true) or must not (false) be finishable by singles alone.
	 * Hard and Expert both need more than singles; Expert also takes away as
	 * many clues as the grid allows.
	 */
	const LEVELS = {
		easy: { label: "Easy", clues: 38, singles: true },
		medium: { label: "Medium", clues: 31, singles: true },
		hard: { label: "Hard", clues: 27, singles: false },
		expert: { label: "Expert", clues: 17, singles: false },
	};
	const LEVEL_IDS = Object.keys(LEVELS);

	/**
	 * The bots' level (the platform's Easy / Medium / Hard, one for the race) is
	 * not the puzzle's: the puzzle's difficulty above is the host's pick, and
	 * the bot's pace is its own: ms a cell, on average, whatever the puzzle.
	 * A bot never errs, at any level; the level is how fast it works.
	 */
	const BOT_LEVELS = ["easy", "medium", "hard"];
	const botLevelOf = (l) => (BOT_LEVELS.includes(l) ? l : "medium");
	const BOT_MS = { easy: 15000, medium: 10000, hard: 6000 };

	const ATTEMPTS = 12;

	/**
	 * Make a puzzle with exactly one solution. Returns `{ puzzle, solution,
	 * attempt }`: both grids as arrays of 81, and which attempt dealt it.
	 * Deterministic for a given `key`; each attempt draws from its own stream
	 * (streamOf), for its full grid first and then for the cells it removes.
	 */
	function generate(level, key) {
		const spec = LEVELS[level];
		let fallback = null;
		// Hard and Expert want a puzzle singles cannot finish. At 27 clues about
		// two in three can be (measured: 26 in 40), so it takes a few tries —
		// twelve find one all but always; the rare run that does not deals the last try rather than stall.
		for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
			const rng = streamOf(key, attempt);
			const solution = fullGrid(rng);
			const puzzle = solution.slice();
			let clues = CELLS;
			for (const i of shuffle([...Array(CELLS).keys()], rng)) {
				if (clues <= spec.clues) break;
				const keep = puzzle[i];
				puzzle[i] = 0;
				if (countSolutions(puzzle) !== 1 || (spec.singles === true && !solvesWithSingles(puzzle))) {
					puzzle[i] = keep;
				} else {
					clues--;
				}
			}
			fallback = { puzzle, solution, attempt };
			if (spec.singles !== false || !solvesWithSingles(puzzle)) return fallback;
		}
		return fallback;
	}

	/** Today's puzzle for this difficulty: the same on every phone that day. */
	const dailyPuzzle = (date, level) => generate(level, dailyKey(date, level));

	/**
	 * The puzzle a run's seed deals at this difficulty (the platform's init
	 * `seed`). The arcade's server issues the seed of a ranked solo run and
	 * checks the solved grid against solutionFor(seedKey(seed, level),
	 * attempt) — the proof names the attempt.
	 */
	const puzzleFor = (seed, level) => generate(level, seedKey(seed, level));

	const toText = (grid) => grid.join("");
	const fromText = (text) => [...text].map(Number);

	/** "2026-11-13", in the player's own time zone. */
	const today = (now = new Date()) =>
		`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

	const clock = (ms) => {
		const s = Math.floor(ms / 1000);
		const h = Math.floor(s / 3600);
		const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, "0");
		return `${h ? h + ":" : ""}${mm}:${String(s % 60).padStart(2, "0")}`;
	};

	/**
	 * Places at the end of a race: the winner alone first, then everybody else
	 * by how many cells they had right, ties sharing a place.
	 */
	function standings(players, progress, winner, out = {}) {
		const rest = players.filter((id) => id !== winner);
		const by = (ids) => {
			const scores = [...new Set(ids.map((id) => progress[id] ?? 0))].sort((a, b) => b - a);
			return scores.map((s) => ids.filter((id) => (progress[id] ?? 0) === s));
		};
		// Three mistakes and out: those still in the race above those out.
		const places = [...by(rest.filter((id) => !out[id])), ...by(rest.filter((id) => out[id]))];
		return winner ? [[winner], ...places] : places;
	}

	/**
	 * Notes cleared when a digit is placed: that cell's own, and the digit from
	 * every cell that can no longer hold it.
	 */
	function clearNotes(notes, i, digit) {
		const out = notes.slice();
		out[i] = 0;
		for (const j of PEERS[i]) out[j] &= ~(1 << digit);
		return out;
	}


	// ------------------------------------------------------------ the race
	//
	// SDK v2 managed state: the platform calls these on the host and sends
	// every phone its view. The host deals one puzzle — the givens and the
	// solution, as two 81-character strings — and every phone then solves on
	// its own. The only traffic during a race is "I have this many cells right"
	// going to the host and the standings coming back. Nobody's digits leave
	// their phone, so there is nothing to copy.
	//
	// Bots race too. A bot does not solve anything: it fills one cell every few
	// seconds, at a pace set by the difficulty, which is all an opponent in a
	// race needs to be. The platform moves a bot when `turn()` names it, so
	// `turn()` names the bot due next and `apply` fills every bot whose time
	// has come — one poll a second at most, however many bots there are.

	/**
	 * The host's setting (Lokesh, 2026-12-10): mistakes "unlimited" (the
	 * default: wrong digits are not marked) or "three" (a wrong digit shows,
	 * and the third puts that player out of the race).
	 */
	const MISTAKES = ["unlimited", "three"];
	const MISTAKES_OUT = 3;

	/**
	 * Modes (shared/modes.js): zen has no clock and no failing (alone only),
	 * sprint is the Easy grid in three minutes, hard takes the notes and the
	 * highlights away. A daily is always normal. `GRACE` is what a phone's
	 * clock may differ from the host's before a timeout is refused.
	 */
	const MODES = ["normal", "zen", "sprint", "hard"];
	const SPRINT_MS = 180000;
	const SPRINT_LEVEL = "easy";
	const GRACE = 3000;
	/** shared/modes.js, loaded ahead of this file by the page (and by the tests). */
	const arcadeModes = () => globalThis.arcadeModes;

	const empties = (puzzle) => (puzzle ? [...puzzle].filter((ch) => ch === "0").length : 0);
	const isGrid = (text) => typeof text === "string" && /^[0-9]{81}$/.test(text);

	/**
	 * The race as managed rules. `host()` names the party's host (the only one
	 * who deals), `now()` is the host's clock in ms; tests pass their own.
	 */
	function race({ host = () => null, now = () => Date.now(), random = Math.random, last = () => null } = {}) {
		let s = null;
		const pace = () => BOT_MS[botLevelOf(s.botLevel)];
		const nextDue = (from) => from + pace() * (0.6 + random() * 0.8);

		return {
			init({ seats, seed, opts }) {
				// The host's choices: the last race's, else the host's phone's last (`last()`).
				let saved = null;
				try {
					saved = s ? { level: s.level, mistakes: s.mistakes, mode: s.pick } : last();
				} catch {}
				s = {
					match: s?.match ?? 0, // puzzles started in this run
					phase: "pick", // "pick" | "play" | "over"
					// A new puzzle is dealt from it (puzzleFor): the server's, in a ranked solo run.
					seed: Number.isInteger(seed) ? seed >>> 0 : null,
					start: null, // how the puzzle was dealt: "daily" | "new" | "resume"
					level: LEVELS[saved?.level] ? saved.level : "easy", // the host's pick, shown to everyone while picking
					mistakes: MISTAKES.includes(saved?.mistakes) ? saved.mistakes : "unlimited",
					pick: MODES.includes(saved?.mode) && !(saved.mode === "zen" && seats.length > 1) ? saved.mode : "normal", // the host's pick of a mode
					mode: "normal", // the mode this match runs in (a daily is always normal)
					botLevel: botLevelOf(opts?.botLevel), // the platform's Easy / Medium / Hard, for every bot
					out: {}, // id → true: three mistakes, out of this race
					daily: null, // the date, when it is the daily puzzle
					puzzle: null, // 81 characters, 0 for empty
					solution: null,
					progress: {}, // id → cells right
					times: {}, // id → ms, once finished
					marks: {}, // id → { mistakes, notes }: what the player's phone counted, for achievements
					attempt: null, // generate()'s attempt that dealt the puzzle (null: resumed)
					grid: null, // the winner's filled grid (81 characters): a solo run's proof
					winner: null,
					players: seats.map((p) => p.id),
					bots: seats.filter((p) => p.bot).map((p) => p.id),
					startedAt: 0, // the host's clock
					due: {}, // bot → when it fills its next cell (the host's clock)
				};
			},

			apply({ action, by }) {
				const a = action ?? {};
				if (!a.start && ("level" in a || "mistakes" in a || "mode" in a)) {
					if (by !== host()) return "only the host sets up";
					if (s.phase !== "pick") return "a race is on";
					if ("level" in a) {
						if (!LEVELS[a.level]) return "no such level";
						s.level = a.level;
					}
					if ("mistakes" in a) {
						if (!MISTAKES.includes(a.mistakes)) return "no such setting";
						s.mistakes = a.mistakes;
					}
					if ("mode" in a) {
						if (!MODES.includes(a.mode)) return "no such mode";
						if (a.mode === "zen" && s.players.length > 1) return "zen is for one player";
						s.pick = a.mode;
					}
					return;
				}
				if (a.start) {
					// `start`: "daily", "new", or "resume" (the unfinished one on the
					// host's phone, which it sends: it is in the host's storage).
					if (by !== host()) return "only the host deals";
					if (s.phase !== "pick") return "a race is on";
					let level = LEVELS[a.level] ? a.level : LEVELS[s.level] ? s.level : "easy";
					let made;
					let daily = null;
					if (a.start === "resume") {
						const r = a.resume ?? {};
						if (!isGrid(r.puzzle) || !isGrid(r.solution) || !LEVELS[r.level]) return "nothing to resume";
						made = { puzzle: r.puzzle, solution: r.solution, attempt: null };
						daily = typeof r.daily === "string" ? r.daily.slice(0, 10) : null;
						s.level = r.level;
						// A puzzle comes back in the mode it was begun in (a sprint is never kept).
						s.mode = daily ? "normal" : MODES.includes(r.mode) && r.mode !== "sprint" && !(r.mode === "zen" && s.players.length > 1) ? r.mode : "normal";
					} else {
						const mode = arcadeModes().modeFor(s.pick, { daily: a.start === "daily", seats: s.players.length, offered: MODES });
						s.mode = mode;
						if (mode === "sprint") level = SPRINT_LEVEL;
						const date = today(new Date(now()));
						const grid =
							a.start === "daily" ? dailyPuzzle(date, level)
							: s.seed != null ? puzzleFor(s.seed, level)
							: generate(level, `sudoku:random:${(random() * 2 ** 32) >>> 0}:${level}`);
						made = { puzzle: toText(grid.puzzle), solution: toText(grid.solution), attempt: grid.attempt };
						daily = a.start === "daily" ? date : null;
						s.level = level;
					}
					Object.assign(s, {
						match: s.match + 1,
						phase: "play",
						start: a.start === "resume" || a.start === "daily" ? a.start : "new",
						daily,
						puzzle: made.puzzle,
						solution: made.solution,
						attempt: made.attempt, // which of generate()'s attempts dealt it: the proof names it
						progress: Object.fromEntries(s.players.map((id) => [id, 0])),
						times: {},
						marks: {},
						out: {},
						grid: null,
						winner: null,
						startedAt: now(),
					});
					s.due = Object.fromEntries(s.bots.map((id) => [id, nextDue(s.startedAt)]));
					return;
				}
				if (a.timeout != null) {
					// A phone's clock ran out: the host's own clock must agree (give or take a moment).
					if (s.phase !== "play" || a.timeout !== s.match) return;
					if (s.mode !== "sprint") return "no clock";
					if (now() - s.startedAt < SPRINT_MS - GRACE) return "not yet";
					s.phase = "over";
					return;
				}
				if (a.progress) {
					const { match, right, ms, grid, mistakes, notes } = a.progress;
					if (s.phase !== "play" || match !== s.match) return "that race is over";
					if (!s.players.includes(by) || s.bots.includes(by)) return "not racing";
					if (s.out?.[by]) return "out of the race";
					const total = empties(s.puzzle);
					s.progress[by] = Math.max(0, Math.min(total, right | 0));
					// The phone's own count (an older phone sends none): taken as said.
					// Each count on its own: a report with one of them still counts that one.
					{
						const was = s.marks?.[by] ?? {};
						const mark = { ...was };
						if (Number.isInteger(mistakes)) mark.mistakes = Math.max(0, mistakes);
						if (Number.isInteger(notes)) mark.notes = Math.max(0, notes);
						s.marks = { ...(s.marks ?? {}), [by]: mark };
					}
					// A finish past the sprint's limit is a timeout, not a win.
					if (s.mode === "sprint" && ms != null && ms > SPRINT_MS + GRACE) {
						s.phase = "over";
						return;
					}
					if (ms != null && s.progress[by] === total) {
						s.times[by] = Math.max(0, ms | 0);
						s.grid = isGrid(grid) ? grid : null;
						s.winner = by;
						s.phase = "over";
						return;
					}
					if (s.mistakes === "three" && s.mode !== "zen" && s.mode !== "sprint" && (mistakes | 0) >= MISTAKES_OUT) {
						s.out = { ...(s.out ?? {}), [by]: true };
						// Everyone out (bots never err, so a table with bots races on): the race ends, nobody solved it.
						if (s.players.every((id) => s.out[id])) s.phase = "over";
					}
					return;
				}
				if (a.bot) {
					// A bot's poll: every bot whose cell is due fills it.
					if (!s.bots.includes(by)) return "not a bot";
					if (s.phase !== "play") return;
					const t = now();
					const total = empties(s.puzzle);
					if (s.mode === "sprint" && t - s.startedAt >= SPRINT_MS) {
						s.phase = "over";
						return;
					}
					for (const id of s.bots) {
						if (!(s.due[id] <= t)) continue;
						// From when it was due, not from now: the poll's lag must not
						// slow the bot down.
						s.due[id] = Math.max(nextDue(s.due[id]), t);
						s.progress[id] = Math.min(total, (s.progress[id] ?? 0) + 1);
						if (s.progress[id] === total) {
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
				phase: s.phase,
				level: s.level,
				mistakes: s.mistakes ?? "unlimited",
				pick: s.pick ?? "normal",
				mode: s.phase === "pick" ? s.pick ?? "normal" : s.mode ?? "normal",
				limit: s.mode === "sprint" && s.phase !== "pick" ? SPRINT_MS : null,
				out: { ...(s.out ?? {}) },
				daily: s.daily,
				puzzle: s.puzzle,
				solution: s.solution,
				progress: { ...s.progress },
				times: { ...s.times },
				winner: s.winner,
				players: [...s.players],
			}),

			/** The bot due soonest, while a race is on: the platform polls it. */
			turn() {
				if (s.phase !== "play" || !s.bots.length) return [];
				const next = s.bots.reduce((a, b) => ((s.due[b] ?? 0) < (s.due[a] ?? 0) ? b : a));
				return [next];
			},
			bot: () => ({ bot: 1 }),

			/**
			 * Places at the end of a race: the winner alone first, then everybody
			 * else by how many cells they had right (the card derives "YOU WIN" /
			 * "X WINS" on each phone). Alone, `solved` says whether it was (false:
			 * three mistakes), and it is played, with the time it took,
			 * and the proof the arcade's server checks before it ranks the time:
			 * how the puzzle was dealt and the solved grid.
			 */
			result() {
				if (s.phase !== "over") return null;
				const ranking = standings(s.players, s.progress, s.winner, s.out ?? {});
				// What game.json's achievements and records read (the arcade's
				// docs/platform.md): the puzzle's level and whether it was the
				// daily one; each player's own solve, time, mistakes and notes.
				// `daily` stays a boolean for the achievements; `dailyDate` is the date, and `board` (a solo daily's own seatFacts: solved, time, errors) what a daily board ranks by.
				// A modifier adds `facts.mode`; normal play adds nothing. Zen keeps no
				// time and never fails: `solved` is there only once the grid is right.
				const zen = s.mode === "zen";
				const facts = { level: s.level, daily: !!s.daily, ...(s.daily ? { dailyDate: s.daily } : {}), ...arcadeModes().modeFacts(s.mode) };
				const seatFacts = Object.fromEntries(
					s.players.map((id) => [id, {
						...(zen && id !== s.winner ? {} : { solved: id === s.winner }),
						...(s.out?.[id] ? { out: true } : {}),
						...(s.times[id] != null && !zen ? { ms: s.times[id] } : {}),
						...(s.marks?.[id] ?? {}),
						// Always a whole number: what the phone reported, else nothing known (0; bots never err).
						mistakes: s.marks?.[id]?.mistakes ?? 0,
					}]),
				);
				if (s.players.length === 1) {
					if (s.daily) facts.board = { ...seatFacts[s.players[0]] };
					const ms = s.times[s.winner];
					// The end card's heading, as v1's own said it (the derived one is "GAME OVER").
					// Only a normal solve is ranked: a modifier's time is not comparable.
					const proof = { start: s.start, level: s.level, daily: s.daily, attempt: s.attempt ?? null, grid: s.grid };
					const solved = s.winner != null;
					const title = zen ? (solved ? { title: "SOLVED" } : {}) : ms != null ? { title: `SOLVED IN ${clock(ms)}` } : s.mode === "sprint" ? { title: "TIME'S UP" } : s.out?.[s.players[0]] ? { title: "THREE MISTAKES" } : {};
					const ranked = ms != null && s.mode === "normal" ? { scores: { [s.winner]: Math.round(ms / 1000) }, proof } : {};
					return { kind: "coop", ...(zen && !solved ? {} : { solved }), ranking, facts, seatFacts, ...title, ...ranked };
				}
				// A sprint at a table that ran out with no winner: one slot holding everybody, so nobody wins (scores stay informational).
				const none = s.mode === "sprint" && s.winner == null;
				return { kind: "ffa", ranking: none ? [[...s.players]] : ranking, scores: { ...s.progress }, facts, seatFacts };
			},

			// Clocks differ between phones, so the heir gets durations.
			snapshot: () => ({ ...s, due: {}, startedAt: 0, elapsed: now() - s.startedAt }),
			restore({ snapshot }) {
				const t = now();
				s = { ...snapshot, startedAt: t - (snapshot.elapsed ?? 0) };
				delete s.elapsed;
				s.mode ??= "normal"; // a snapshot from before modes
				s.pick ??= "normal";
				// The bots start their next cell afresh, as a new host's would.
				s.due = s.phase === "play" ? Object.fromEntries(s.bots.map((id) => [id, nextDue(t)])) : {};
			},
		};
	}

	globalThis.sudokuRules = {
		CELLS, PEERS, UNITS, MISTAKES, MISTAKES_OUT, MODES, SPRINT_MS, SPRINT_LEVEL, LEVELS, LEVEL_IDS, BOT_LEVELS, BOT_MS, ATTEMPTS, candidates, countSolutions, solve, solvesWithSingles, generate, streamOf, fullGrid,
		seedKey, dailyKey, solutionFor,
		dailyPuzzle, puzzleFor, rngFrom, hashString, toText, fromText, today, clock, standings, clearNotes, empties, race,
	};
})();
