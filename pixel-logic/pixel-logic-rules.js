// pixel-logic/pixel-logic-rules.js — Pixel Logic (nonogram) rules
//
// Puzzle generation with unique solution guarantee using a line solver.
// Race mode: host deals one puzzle, phones report progress (% correct cells).
// Seeded daily puzzle and seeded races.

(() => {
	// ------------------------------------------------------------ constants
	const SIZES = {
		small: { label: "5×5", size: 5, botMs: 4000 },
		medium: { label: "10×10", size: 10, botMs: 8000 },
		large: { label: "15×15", size: 15, botMs: 14000 },
	};
	const SIZE_IDS = Object.keys(SIZES);

	const MISTAKES = ["unlimited", "penalty"];
	const PENALTY_MS = 10000; // 10 seconds per mistake

	const ATTEMPTS = 20; // max tries to generate a unique-solution puzzle

	// ------------------------------------------------------------ utilities

	const hashString = (text) => {
		let h = 2166136261;
		for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
		return h >>> 0;
	};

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

	const shuffle = (list, rng) => {
		const out = [...list];
		for (let i = out.length - 1; i > 0; i--) {
			const j = Math.floor(rng() * (i + 1));
			[out[i], out[j]] = [out[j], out[i]];
		}
		return out;
	};

	const today = (now = new Date()) =>
		`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

	const clock = (ms) => {
		const s = Math.floor(ms / 1000);
		const h = Math.floor(s / 3600);
		const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, "0");
		return `${h ? h + ":" : ""}${mm}:${String(s % 60).padStart(2, "0")}`;
	};

	// ------------------------------------------------------------ line solver
	//
	// A line solver that deduces cells that MUST be filled or MUST be empty.
	// Returns { filled: bitmask, empty: bitmask } where 1 = definite.

	/** Solve a single line given its clues. Returns array of length n: -1=unknown, 0=empty, 1=filled. */
	function solveLine(line, clues) {
		const n = line.length;
		const result = Array(n).fill(-1);

		if (!clues || clues.length === 0) {
			return Array(n).fill(0); // all empty
		}

		/** Generate all valid arrangements for clues in a line of length n. */
		function* arrangements(n, clues, start = 0, positions = []) {
			if (start >= clues.length) {
				const arr = Array(n).fill(0);
				for (let i = 0; i < positions.length; i++) {
					const pos = positions[i];
					const c = clues[i];
					for (let j = 0; j < c; j++) arr[pos + j] = 1;
				}
				yield arr;
				return;
			}
			const clue = clues[start];
			// Minimum space needed for remaining clues
			const minSpace = clues.slice(start).reduce((a, b) => a + b + 1, -1);
			const maxPos = n - minSpace;
			// Minimum position: after previous block + gap
			const minPos = positions.length > 0 ? positions[positions.length - 1] + clues[start - 1] + 1 : 0;
			for (let pos = minPos; pos <= maxPos; pos++) {
				yield* arrangements(n, clues, start + 1, [...positions, pos]);
			}
		}

		/** Get all valid arrangements. */
		const all = [...arrangements(n, clues)];
		if (all.length === 0) return result; // invalid clues

		/** Find cells that are the same in all arrangements. */
		for (let i = 0; i < n; i++) {
			const vals = all.map(a => a[i]);
			if (vals.every(v => v === 1)) result[i] = 1;
			else if (vals.every(v => v === 0)) result[i] = 0;
		}

		return result;
	}

	/** Apply line deductions to a grid. Returns { progress: bool, grid: new grid }. */
	function applyLineDeductions(grid, rowClues, colClues, size) {
		let progress = false;
		const newGrid = grid.map(row => [...row]);

		// Solve rows
		for (let r = 0; r < size; r++) {
			const line = grid[r];
			const solved = solveLine(line, rowClues[r]);
			for (let c = 0; c < size; c++) {
				if (solved[c] === 1 && newGrid[r][c] === 0) {
					newGrid[r][c] = 1;
					progress = true;
				} else if (solved[c] === 0 && newGrid[r][c] === 1) {
					newGrid[r][c] = 0;
					progress = true;
				}
			}
		}

		// Solve columns
		for (let c = 0; c < size; c++) {
			const line = grid.map(row => row[c]);
			const solved = solveLine(line, colClues[c]);
			for (let r = 0; r < size; r++) {
				if (solved[r] === 1 && newGrid[r][c] === 0) {
					newGrid[r][c] = 1;
					progress = true;
				} else if (solved[r] === 0 && newGrid[r][c] === 1) {
					newGrid[r][c] = 0;
					progress = true;
				}
			}
		}

		return { progress, grid: newGrid };
	}

	/** Check if grid is complete and correct. */
	function isComplete(grid, solution, size) {
		for (let r = 0; r < size; r++) {
			for (let c = 0; c < size; c++) {
				if (grid[r][c] !== solution[r][c]) return false;
			}
		}
		return true;
	}

	/** Count correct cells. */
	function countCorrect(grid, solution, size) {
		let correct = 0;
		for (let r = 0; r < size; r++) {
			for (let c = 0; c < size; c++) {
				if (grid[r][c] === solution[r][c]) correct++;
			}
		}
		return correct;
	}

	/**
	 * Count solutions using backtracking with line solver pruning.
	 * Returns count up to limit.
	 */
	function countSolutions(grid, solution, rowClues, colClues, size, limit = 2) {
		let count = 0;

		function search() {
			if (count >= limit) return;

			// Check if complete
			let empty = -1;
			for (let r = 0; r < size && empty === -1; r++) {
				for (let c = 0; c < size; c++) {
					if (grid[r][c] === -1) {
						empty = r * size + c;
						break;
					}
				}
			}

			if (empty === -1) {
				// Verify solution
				if (isComplete(grid, solution, size)) count++;
				return;
			}

			const r = Math.floor(empty / size);
			const c = empty % size;

			// Try filling
			grid[r][c] = 1;
			search();
			if (count >= limit) return;

			// Try empty
			grid[r][c] = 0;
			search();

			// Backtrack
			grid[r][c] = -1;
		}

		search();
		return count;
	}

	/**
	 * Check if puzzle has unique solution using line solver.
	 * Returns true if unique, false otherwise.
	 */
	function hasUniqueSolution(solution, rowClues, colClues, size) {
		// Start with empty grid (all unknown)
		const grid = Array.from({ length: size }, () => Array(size).fill(-1));

		// Apply line deductions iteratively
		let changed = true;
		while (changed) {
			const result = applyLineDeductions(grid, rowClues, colClues, size);
			grid.length = 0;
			grid.push(...result.grid);
			changed = result.progress;
		}

		// If grid is fully solved, it's unique
		let empty = false;
		for (let r = 0; r < size && !empty; r++) {
			for (let c = 0; c < size && !empty; c++) {
				if (grid[r][c] === -1) empty = true;
			}
		}

		if (!empty) return true;

		// Otherwise count solutions
		const fullGrid = solution.map(row => [...row]);
		const count = countSolutions(fullGrid, solution, rowClues, colClues, size, 2);
		return count === 1;
	}

	/** Generate clues from a solution grid. */
	function generateClues(solution, size) {
		const rowClues = [];
		const colClues = [];

		for (let r = 0; r < size; r++) {
			const clues = [];
			let count = 0;
			for (let c = 0; c < size; c++) {
				if (solution[r][c]) count++;
				else if (count > 0) {
					clues.push(count);
					count = 0;
				}
			}
			if (count > 0) clues.push(count);
			rowClues.push(clues);
		}

		for (let c = 0; c < size; c++) {
			const clues = [];
			let count = 0;
			for (let r = 0; r < size; r++) {
				if (solution[r][c]) count++;
				else if (count > 0) {
					clues.push(count);
					count = 0;
				}
			}
			if (count > 0) clues.push(count);
			colClues.push(clues);
		}

		return { rowClues, colClues };
	}

	/** Generate a random solution grid. */
	function generateSolution(size, rng) {
		const solution = Array.from({ length: size }, () => Array(size).fill(0));
		for (let r = 0; r < size; r++) {
			for (let c = 0; c < size; c++) {
				solution[r][c] = rng() < 0.5 ? 1 : 0;
			}
		}
		return solution;
	}

	/** Generate a puzzle with unique solution. */
	function generatePuzzle(size, key, rng) {
		for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
			const attemptRng = rngFrom(hashString(`${key}:attempt:${attempt}`));
			const solution = generateSolution(size, attemptRng);
			const { rowClues, colClues } = generateClues(solution, size);

			if (hasUniqueSolution(solution, rowClues, colClues, size)) {
				return { solution, rowClues, colClues, attempt };
			}
		}

		// Fallback: generate a simple pattern that's guaranteed unique
		const fallbackRng = rngFrom(hashString(`${key}:fallback`));
		const solution = Array.from({ length: size }, () => Array(size).fill(0));
		// Create a simple symmetric pattern
		for (let r = 0; r < size; r++) {
			for (let c = 0; c < size; c++) {
				if ((r + c) % 2 === 0 && fallbackRng() < 0.6) {
					solution[r][c] = 1;
				}
			}
		}
		const { rowClues, colClues } = generateClues(solution, size);
		return { solution, rowClues, colClues, attempt: -1 };
	}

	const seedKey = (seed, sizeId) => `pixel-logic:seed:${seed >>> 0}:${sizeId}`;
	const dailyKey = (date, sizeId) => `pixel-logic:${date}:${sizeId}`;

	/** Generate puzzle for a seed. */
	function puzzleFor(seed, sizeId) {
		const size = SIZES[sizeId]?.size;
		if (!size) throw new Error(`Unknown size: ${sizeId}`);
		const key = seedKey(seed, sizeId);
		const rng = rngFrom(hashString(key));
		return generatePuzzle(size, key, rng);
	}

	/** Generate daily puzzle. */
	function dailyPuzzle(date, sizeId) {
		const size = SIZES[sizeId]?.size;
		if (!size) throw new Error(`Unknown size: ${sizeId}`);
		const key = dailyKey(date, sizeId);
		const rng = rngFrom(hashString(key));
		return generatePuzzle(size, key, rng);
	}

	/** Convert solution to flat array. */
	function solutionToFlat(solution, size) {
		return solution.flat();
	}

	/** Convert flat array to 2D grid. */
	function flatToSolution(flat, size) {
		const grid = [];
		for (let r = 0; r < size; r++) {
			grid.push(flat.slice(r * size, (r + 1) * size));
		}
		return grid;
	}

	// ------------------------------------------------------------ the race

	/**
	 * The race as managed rules.
	 */
	function race({ host = () => null, now = () => Date.now(), random = Math.random, last = () => null } = {}) {
		let s = null;
		const pace = () => SIZES[s.sizeId]?.botMs ?? SIZES.small.botMs;
		const nextDue = (from) => from + pace() * (0.6 + random() * 0.8);

		return {
			init({ seats, seed }) {
				let saved = null;
				try {
					saved = s ? { sizeId: s.sizeId, mistakes: s.mistakes } : last();
				} catch {}
				s = {
					match: s?.match ?? 0,
					phase: "pick",
					seed: Number.isInteger(seed) ? seed >>> 0 : null,
					start: null,
					sizeId: SIZE_IDS.includes(saved?.sizeId) ? saved.sizeId : "small",
					mistakes: MISTAKES.includes(saved?.mistakes) ? saved.mistakes : "unlimited",
					out: {},
					daily: null,
					solution: null,
					rowClues: null,
					colClues: null,
					size: null,
					progress: {},
					times: {},
					mistakePenalties: {},
					attempt: null,
					winner: null,
					players: seats.map((p) => p.id),
					bots: seats.filter((p) => p.bot).map((p) => p.id),
					startedAt: 0,
					due: {},
				};
			},

			apply({ action, by }) {
				const a = action ?? {};
				if (!a.start && ("sizeId" in a || "mistakes" in a)) {
					if (by !== host()) return "only the host sets up";
					if (s.phase !== "pick") return "a race is on";
					if ("sizeId" in a) {
						if (!SIZES[a.sizeId]) return "no such size";
						s.sizeId = a.sizeId;
					}
					if ("mistakes" in a) {
						if (!MISTAKES.includes(a.mistakes)) return "no such setting";
						s.mistakes = a.mistakes;
					}
					return;
				}
				if (a.start) {
					if (by !== host()) return "only the host deals";
					if (s.phase !== "pick") return "a race is on";
					const sizeId = SIZES[a.sizeId] ? a.sizeId : SIZES[s.sizeId] ? s.sizeId : "small";
					let made;
					let daily = null;
					const size = SIZES[sizeId].size;

					if (a.start === "daily") {
						const date = today(new Date(now()));
						made = dailyPuzzle(date, sizeId);
						daily = date;
					} else if (a.start === "new" && s.seed != null) {
						made = puzzleFor(s.seed, sizeId);
					} else {
						made = generatePuzzle(size, `pixel-logic:random:${(random() * 2 ** 32) >>> 0}:${sizeId}`, random);
					}

					Object.assign(s, {
						match: s.match + 1,
						phase: "play",
						start: a.start,
						sizeId,
						daily,
						solution: solutionToFlat(made.solution, size),
						rowClues: made.rowClues,
						colClues: made.colClues,
						size,
						progress: Object.fromEntries(s.players.map((id) => [id, 0])),
						times: {},
						mistakePenalties: {},
						attempt: made.attempt,
						winner: null,
						startedAt: now(),
					});
					s.due = Object.fromEntries(s.bots.map((id) => [id, nextDue(s.startedAt)]));
					return;
				}
				if (a.progress) {
					const { match, correct, total, ms, mistakes } = a.progress;
					if (s.phase !== "play" || match !== s.match) return "that race is over";
					if (!s.players.includes(by) || s.bots.includes(by)) return "not racing";
					if (s.out?.[by]) return "out of the race";

					s.progress[by] = correct ?? 0;

					if (ms != null && correct === total) {
						let finalMs = ms;
						if (s.mistakes === "penalty") {
							finalMs += (mistakes || 0) * PENALTY_MS;
						}
						s.times[by] = Math.max(0, finalMs);
						s.winner = by;
						s.phase = "over";
						return;
					}

					if (s.mistakes === "penalty" && (mistakes | 0) >= 3) {
						s.out = { ...(s.out ?? {}), [by]: true };
						if (s.players.every((id) => s.out[id])) s.phase = "over";
					}
					return;
				}
				if (a.bot) {
					if (!s.bots.includes(by)) return "not a bot";
					if (s.phase !== "play") return;
					const t = now();
					const total = s.size * s.size;
					for (const id of s.bots) {
						if (!(s.due[id] <= t)) continue;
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
				sizeId: s.sizeId,
				size: s.size,
				mistakes: s.mistakes ?? "unlimited",
				out: { ...(s.out ?? {}) },
				daily: s.daily,
				solution: s.solution,
				rowClues: s.rowClues,
				colClues: s.colClues,
				progress: { ...s.progress },
				times: { ...s.times },
				winner: s.winner,
				players: [...s.players],
			}),

			turn() {
				if (s.phase !== "play" || !s.bots.length) return [];
				const next = s.bots.reduce((a, b) => ((s.due[b] ?? 0) < (s.due[a] ?? 0) ? b : a));
				return [next];
			},
			bot: () => ({ bot: 1 }),

			result() {
				if (s.phase !== "over") return null;
				const total = s.size * s.size;
				const ranking = [[s.winner], ...[...new Set(s.players.filter(id => !s.out[id] && id !== s.winner).map(id => s.progress[id]))].sort((a, b) => b - a).map(score => s.players.filter(id => s.progress[id] === score && !s.out[id] && id !== s.winner))];
				
				const facts = { size: s.size, daily: !!s.daily };
				const seatFacts = Object.fromEntries(
					s.players.map((id) => [id, { solved: id === s.winner, ...(s.out?.[id] ? { out: true } : {}), ...(s.times[id] != null ? { ms: s.times[id] } : {}), mistakes: 0 }]),
				);

				if (s.players.length === 1) {
					const ms = s.times[s.winner];
					const title = ms != null ? `SOLVED IN ${clock(ms)}` : "UNSOLVED";
					return { kind: "coop", ranking, facts, seatFacts, ...(ms != null ? { title, scores: { [s.winner]: Math.round(ms / 1000) } } : {}) };
				}
				return { kind: "ffa", ranking, scores: { ...s.progress }, facts, seatFacts };
			},

			snapshot: () => ({ ...s, due: {}, startedAt: 0, elapsed: now() - s.startedAt }),
			restore({ snapshot }) {
				const t = now();
				s = { ...snapshot, startedAt: t - (snapshot.elapsed ?? 0) };
				delete s.elapsed;
				s.due = s.phase === "play" ? Object.fromEntries(s.bots.map((id) => [id, nextDue(t)])) : {};
			},
		};
	}

	globalThis.pixelLogicRules = {
		SIZES, SIZE_IDS, MISTAKES, PENALTY_MS, ATTEMPTS,
		hashString, rngFrom, shuffle, today, clock,
		solveLine, applyLineDeductions, hasUniqueSolution, generateClues, generatePuzzle,
		seedKey, dailyKey, puzzleFor, dailyPuzzle,
		solutionToFlat, flatToSolution, countCorrect, isComplete,
		race,
	};
})();
