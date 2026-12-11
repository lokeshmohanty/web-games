// pairs/pairs-rules.js — Pairs: a shared memory board, turn-based.
//
// No document here and no platform: pairs.js (the page) hands `game()` to the
// platform as SDK v2 managed rules, and test-pairs.mjs loads this file alone
// to check the rules and play games in Node.
//
// One board, all players. On your turn, flip two cards. A match scores and you
// go again; a miss flips back and passes the turn. Bots have imperfect memory.

(() => {
	// ------------------------------------------------------------ the grid
	//
	// Grid sizes: rows × cols, total cells must be even.
	const GRID_IDS = ["4x4", "4x6", "6x6"];
	const GRID_SPEC = {
		"4x4": { rows: 4, cols: 4, pairs: 8 },
		"4x6": { rows: 4, cols: 6, pairs: 12 },
		"6x6": { rows: 6, cols: 6, pairs: 18 },
	};

	// Card themes: emoji and shapes.
	const THEMES = {
		emoji: ["🍎", "🍌", "🍇", "🍊", "🍓", "🍒", "🍑", "🥝", "🥑", "🍆", "🥕", "🌽", "🥦", "🍄", "🥜", "🥐", "🥨", "🍞"],
		shapes: ["●", "■", "▲", "★", "◆", "⬢", "⬣", "⬟", "⬠", "⯃", "⯀", "⯂", "⯁", "⬮", "⬬", "⬪", "⬩", "⬧"],
	};

	// Bot difficulty: probability of forgetting a seen card.
	const DIFFICULTIES = {
		easy: { forget: 0.4, thinkMs: [1200, 2000] },
		normal: { forget: 0.2, thinkMs: [800, 1500] },
		sharp: { forget: 0.08, thinkMs: [600, 1200] },
	};

	const isGridId = (g) => GRID_IDS.includes(g);
	const isTheme = (t) => THEMES[t];
	const isDifficulty = (d) => DIFFICULTIES[d];

	/** Shuffle an array in place with a seeded RNG. */
	const shuffle = (arr, rng) => {
		const out = [...arr];
		for (let i = out.length - 1; i > 0; i--) {
			const j = Math.floor(rng() * (i + 1));
			[out[i], out[j]] = [out[j], out[i]];
		}
		return out;
	};

	/** Seeded RNG (mulberry32). */
	const rngFrom = (seed) => {
		let a = seed >>> 0;
		return () => {
			a = (a + 0x6d2b79f5) >>> 0;
			let t = a;
			t = Math.imul(t ^ (t >>> 15), t | 1);
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	};

	/** Hash a string to a 32-bit number. */
	const hashString = (text) => {
		let h = 2166136261;
		for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
		return h >>> 0;
	};

	/** Build a deck: pairs of card values, shuffled. */
	function makeDeck(pairs, theme, rng) {
		const symbols = THEMES[theme].slice(0, pairs);
		const deck = [...symbols, ...symbols];
		return shuffle(deck, rng);
	}

	// ----------------------------------------------------------- the game
	//
	// SDK v2 managed state: the platform calls these on the host and sends
	// every phone its view. The host deals the board and turns, bots play
	// with imperfect memory, and the result is reported when all pairs match.

	/** The host's options: grid, theme, difficulty. */
	const OPTS = { grid: "4x4", theme: "emoji", difficulty: "normal" };
	const optsOf = (o) => ({
		grid: isGridId(o?.grid) ? o.grid : OPTS.grid,
		theme: isTheme(o?.theme) ? o.theme : OPTS.theme,
		difficulty: isDifficulty(o?.difficulty) ? o.difficulty : OPTS.difficulty,
	});

	/**
	 * Pairs as managed rules. Returns the rules object for arcade.managed().
	 * Tests pass their own host, now, random.
	 */
	function game({ host = () => null, now = () => Date.now(), random = Math.random } = {}) {
		let s = null;

		return {
			init({ seats, opts, seed }) {
				const opts_ = optsOf(opts);
				const spec = GRID_SPEC[opts_.grid];
				// Seed from the platform or a random one.
				const rng = rngFrom(seed != null ? (typeof seed === "number" ? seed >>> 0 : hashString(String(seed))) : (random() * 2 ** 32) >>> 0);
				const deck = makeDeck(spec.pairs, opts_.theme, rng);

				s = {
					match: s?.match ?? 0,
					phase: "setup", // "setup" | "play" | "over"
					grid: opts_.grid,
					theme: opts_.theme,
					difficulty: opts_.difficulty,
					cards: deck, // array of card values, index = cell index
					flipped: [], // indices of currently flipped cards (0, 1, or 2)
					memory: {}, // seatId → Map<cardValue, count> (how many times each card seen)
					scores: {}, // seatId → pairs matched
					turn: seats[0]?.id ?? null, // seatId on turn (first player)
					pending: null, // { seatId, card1, card2 } waiting to flip back
					moves: 0, // total flips made
					matches: 0, // total pairs matched
					winner: null,
					players: seats.map((p) => p.id),
					bots: seats.filter((p) => p.bot).map((p) => p.id),
					startedAt: 0,
					first: null, // who starts (seat id)
					remaining: spec.pairs, // pairs left to match
				};

				// Set up memory for each player.
				for (const id of s.players) s.memory[id] = new Map();
				s.scores = Object.fromEntries(s.players.map((id) => [id, 0]));
			},

			apply({ action, by }) {
				const a = action ?? {};

				// Setup actions: only host, before play starts.
				if (a.grid != null || a.theme != null || a.difficulty != null) {
					if (by !== host()) return "only the host sets up";
					if (s.phase !== "setup") return "a game is on";
					if (a.grid != null && isGridId(a.grid)) {
						s.grid = a.grid;
						// Regenerate deck with new grid size.
						const spec = GRID_SPEC[s.grid];
						const rng = rngFrom(hashString(`${s.grid}:${s.theme}:${s.difficulty}:${s.match}`));
						s.cards = makeDeck(spec.pairs, s.theme, rng);
					}
					if (a.theme != null && isTheme(a.theme)) {
						s.theme = a.theme;
						// Regenerate deck with new theme.
						const spec = GRID_SPEC[s.grid];
						const rng = rngFrom(hashString(`${s.grid}:${s.theme}:${s.difficulty}:${s.match}`));
						s.cards = makeDeck(spec.pairs, s.theme, rng);
					}
					if (a.difficulty != null && isDifficulty(a.difficulty)) s.difficulty = a.difficulty;
					return;
				}

				// Start the game.
				if (a.start) {
					if (by !== host()) return "only the host starts";
					if (s.phase !== "setup") return "already started";
					const spec = GRID_SPEC[s.grid];
					s.phase = "play";
					s.flipped = [];
					s.pending = null;
					s.moves = 0;
					s.matches = 0;
					s.remaining = spec.pairs;
					s.scores = Object.fromEntries(s.players.map((id) => [id, 0]));
					for (const id of s.players) s.memory[id] = new Map();
					s.startedAt = now();
					return;
				}

				// Flip a card: only during play, only by the player on turn.
				if (a.flip != null) {
					if (s.phase !== "play") return "game not in play";
					if (by !== s.turn) return "not your turn";
					if (s.pending) return "wait for cards to flip back";
					const idx = a.flip;
					if (!Number.isInteger(idx) || idx < 0 || idx >= s.cards.length) return "invalid card";
					if (s.flipped.includes(idx)) return "already flipped";
					// Flip the card.
					s.flipped.push(idx);
					s.moves++;
					// Update memory for this player.
					const cardVal = s.cards[idx];
					const mem = s.memory[by];
					mem.set(cardVal, (mem.get(cardVal) ?? 0) + 1);

					if (s.flipped.length === 2) {
						// Check for match.
						const [c1, c2] = s.flipped;
						if (s.cards[c1] === s.cards[c2]) {
							// Match! Score and go again.
							s.scores[by]++;
							s.matches++;
							s.remaining--;
							s.flipped = [];
							if (s.remaining === 0) {
								s.phase = "over";
								// Determine winner(s).
								const maxScore = Math.max(...Object.values(s.scores));
								const winners = s.players.filter((id) => s.scores[id] === maxScore);
								s.winner = winners.length === 1 ? winners[0] : null; // null = tie
							}
							// Memory fades after a match (the cards are gone).
							const mem_ = s.memory[by];
							for (const [card, count] of mem_.entries()) {
								if (card === s.cards[c1]) mem_.delete(card);
								else mem_.set(card, Math.max(0, count - 1));
							}
						} else {
							// No match: set pending to flip back and pass turn.
							s.pending = { seatId: by, card1: c1, card2: c2 };
						}
					}
					return;
				}

				// Pass turn (called after pending flips back).
				if (a.pass) {
					if (s.pending) {
						const { seatId, card1, card2 } = s.pending;
						s.pending = null;
						s.flipped = [card1, card2];
						// Fade memory for all players.
						for (const pid of s.players) {
							const mem = s.memory[pid];
							for (const [card, count] of mem.entries()) {
								if (card === s.cards[card1] || card === s.cards[card2]) mem.delete(card);
								else mem.set(card, Math.max(0, count - 1));
							}
						}
						// Pass turn to next player.
						const idx = s.players.indexOf(seatId);
						s.turn = s.players[(idx + 1) % s.players.length];
						s.flipped = [];
					}
					return;
				}

				return "unknown action";
			},

			turn() {
				if (s.phase !== "play") return [];
				// If there's pending, we wait for the host to call pass.
				if (s.pending) return [];
				return [s.turn];
			},

			bot({ seat }) {
				if (s.phase !== "play") return null;
				if (s.pending) return null; // wait for flip back
				if (s.turn !== seat) return null;

				const diff = DIFFICULTIES[s.difficulty];
				const rng = rngFrom(hashString(`${seat}:${s.moves}:${s.matches}`));

				// Bot's memory: cards it has seen and their counts.
				const mem = s.memory[seat];

				// Find all face-down cards.
				const faceDown = s.cards.map((_, i) => i).filter((i) => !s.flipped.includes(i));

				// If no cards left (shouldn't happen), pass.
				if (faceDown.length === 0) return { pass: true };

				// If one card flipped, try to match it.
				if (s.flipped.length === 1) {
					const target = s.cards[s.flipped[0]];
					// Check memory for this card.
					const count = mem.get(target) ?? 0;
					// Forget with probability.
					const remember = count > 0 && rng() > diff.forget;
					if (remember) {
						// Find a face-down card with this value.
						const matchIdx = faceDown.find((i) => s.cards[i] === target);
						if (matchIdx != null) return { flip: matchIdx };
					}
					// Otherwise, pick a random face-down card.
					const pick = faceDown[Math.floor(rng() * faceDown.length)];
					return { flip: pick };
				}

				// No cards flipped: pick based on memory or random.
				// Try to find a pair in memory.
				const cardCounts = new Map();
				for (const [card, count] of mem.entries()) {
					if (count > 0) {
						const actual = faceDown.filter((i) => s.cards[i] === card).length;
						if (actual >= 2) cardCounts.set(card, count);
					}
				}

				if (cardCounts.size > 0 && rng() > diff.forget) {
					// Pick a card that has a potential pair.
					const cards = [...cardCounts.keys()];
					const pickCard = cards[Math.floor(rng() * cards.length)];
					const pickIdx = faceDown.filter((i) => s.cards[i] === pickCard)[0];
					return { flip: pickIdx };
				}

				// Otherwise, pick a random face-down card.
				const randomPick = faceDown[Math.floor(rng() * faceDown.length)];
				return { flip: randomPick };
			},

			view({ seat }) {
				// Build the view for this seat.
				const spec = GRID_SPEC[s.grid];
				return {
					match: s.match,
					phase: s.phase,
					grid: s.grid,
					theme: s.theme,
					difficulty: s.difficulty,
					cols: spec.cols,
					rows: spec.rows,
					cards: s.cards.map((val, i) => ({
						value: val,
						flipped: s.flipped.includes(i),
						matched: false, // matched cards stay flipped
					})),
					flipped: s.flipped.slice(),
					pending: s.pending,
					turn: s.turn,
					scores: { ...s.scores },
					moves: s.moves,
					remaining: s.remaining,
					winner: s.winner,
					me: seat,
					players: s.players,
					bots: s.bots,
				};
			},

			result() {
				if (s.phase !== "over") return null;
				const spec = GRID_SPEC[s.grid];
				const ranking = [];
				const scores = Object.entries(s.scores).sort((a, b) => b[1] - a[1]);
				const maxScore = scores[0]?.[1] ?? 0;

				// Group by score.
				let i = 0;
				let place = 1;
				while (i < scores.length) {
					const score = scores[i][1];
					const group = [];
					while (i < scores.length && scores[i][1] === score) {
						group.push({ id: scores[i][0], score: scores[i][1] });
						i++;
					}
					ranking.push({ place, group });
					place += group.length;
				}

				return {
					kind: s.winner ? "duel" : "tie",
					title: s.winner ? `${nameOf(s.winner)} WINS` : "TIE",
					ranking,
					scores: Object.fromEntries(scores),
					facts: {
						pairs: maxScore,
						moves: s.moves,
						misses: Math.floor((s.moves - 2 * s.matches) / 2),
						grid: s.grid,
						theme: s.theme,
					},
					seatFacts: Object.fromEntries(
						s.players.map((id) => [
							id,
							{
								pairs: s.scores[id],
								moves: null, // not tracked per seat
								misses: null,
							},
						])
					),
				};
			},

			snapshot() {
				// Deep copy the state for the heir.
				return {
					...s,
					memory: Object.fromEntries(
						Object.entries(s.memory).map(([id, map]) => [id, new Map(map)])
					),
				};
			},

			restore({ snapshot }) {
				s = {
					...snapshot,
					memory: Object.fromEntries(
						Object.entries(snapshot.memory).map(([id, map]) => [id, new Map(map)])
					),
				};
			},

			skip({ seat }) {
				// Allow skipping a bot's turn.
				return s.bots.includes(seat);
			},
		};
	}

	// Helper for result title.
	function nameOf(id) {
		// This will be provided by the page; for now, return the id.
		return id;
	}

	// Export for testing.
	globalThis.pairsRules = { game, GRID_IDS, GRID_SPEC, THEMES, DIFFICULTIES, makeDeck, rngFrom, hashString, shuffle };
})();
