// bingo-night/bingo-night-rules.js — Bingo Night's rules: the cards, the caller, the claims, the bots.
//
// No document here and no platform: bingo-night.js (the page) hands
// `bingo()` to the platform as SDK v2 managed rules, and test-bingo-night.mjs
// loads this file alone to check the cards, the patterns and whole games in
// Node.
//
// Classic 75-ball bingo. Each player has a 5×5 card: column B holds five of
// 1–15, I five of 16–30, N four of 31–45 round a free centre, G five of
// 46–60, O five of 61–75. The host's caller draws the balls one at a time on
// a clock; players daub the called numbers on their own card, and the first
// to claim BINGO with the game's pattern complete wins.
//
// What decides a claim is the card and the balls called, never the daubs: a
// phone's daubs are its own (they help its player see), and the host checks
// a claim against the numbers it has called. A wrong claim locks that player
// out for LOCKOUT_MS.

(() => {
	// ------------------------------------------------------------ the card

	const LETTERS = ["B", "I", "N", "G", "O"];
	/** Column k holds 15k+1 … 15k+15. */
	const colOf = (n) => Math.floor((n - 1) / 15);
	/** "B7", "N38": a ball as it is called. */
	const callName = (n) => (n >= 1 && n <= 75 ? `${LETTERS[colOf(n)]}${n}` : "");
	/** The free centre: row 3, column N. */
	const FREE = 12;

	/** A seeded generator (mulberry32). */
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

	function shuffle(list, rng) {
		const out = list.slice();
		for (let i = out.length - 1; i > 0; i--) {
			const j = Math.floor(rng() * (i + 1));
			[out[i], out[j]] = [out[j], out[i]];
		}
		return out;
	}

	/**
	 * A card from a key: 25 numbers, row by row, 0 at the free centre. Each
	 * column is five different numbers of its own fifteen (four in N), in a
	 * random order. The same key always gives the same card.
	 */
	function makeCard(key) {
		const rng = rngFrom(hashString(`bingo-card:${key}`));
		const card = Array(25).fill(0);
		for (let c = 0; c < 5; c++) {
			const pick = shuffle(Array.from({ length: 15 }, (_, i) => c * 15 + i + 1), rng);
			let k = 0;
			for (let r = 0; r < 5; r++) {
				const i = r * 5 + c;
				card[i] = i === FREE ? 0 : pick[k++];
			}
		}
		return card;
	}
	/** Seat `id`'s card in game `match` of a run seeded `seed`. */
	const cardFor = (seed, match, id) => makeCard(`${seed >>> 0}:${match}:${id}`);

	/**
	 * The next ball: one of those not called yet, drawn when it is called
	 * with the host's own `random()`. No order exists ahead of time, so no
	 * view, no snapshot (the heir's copy) and no card can tell a ball to come.
	 */
	function drawNext(called, random) {
		const out = new Set(called);
		const left = [];
		for (let n = 1; n <= 75; n++) if (!out.has(n)) left.push(n);
		return left.length ? left[Math.min(left.length - 1, Math.floor(random() * left.length))] : null;
	}

	// ------------------------------------------------------------ the patterns

	const LINES = [
		...[0, 1, 2, 3, 4].map((r) => [0, 1, 2, 3, 4].map((c) => r * 5 + c)),
		...[0, 1, 2, 3, 4].map((c) => [0, 1, 2, 3, 4].map((r) => r * 5 + c)),
		[0, 6, 12, 18, 24],
		[4, 8, 12, 16, 20],
	];
	const CORNERS = [0, 4, 20, 24];
	const ALL = Array.from({ length: 25 }, (_, i) => i);

	/** The host's patterns (the agreed spec, 2026-12-12). */
	const PATTERNS = {
		line: { label: "Any line", short: "ANY LINE", hint: "row, column or diagonal", notYet: "No line yet" },
		corners: { label: "Four corners", short: "4 CORNERS", hint: "the four corners", notYet: "Not all four corners yet" },
		full: { label: "Full house", short: "FULL HOUSE", hint: "all 24 numbers", notYet: "Not a full house yet" },
	};
	const PATTERN_IDS = Object.keys(PATTERNS);

	/** The time between calls, by the host's speed. */
	const SPEEDS = {
		slow: { label: "Slow", ms: 7000 },
		normal: { label: "Normal", ms: 5000 },
		fast: { label: "Fast", ms: 3000 },
	};
	const SPEED_IDS = Object.keys(SPEEDS);

	/**
	 * The cells that make `pattern` on a card where `has(i)` says which are
	 * covered (the free centre always is): the first complete line (any line),
	 * the corners, or all of them. null when the pattern is not there.
	 */
	function patternCells(pattern, has) {
		const on = (i) => i === FREE || has(i);
		if (pattern === "corners") return CORNERS.every(on) ? CORNERS.slice() : null;
		if (pattern === "full") return ALL.every(on) ? ALL.slice() : null;
		return LINES.find((l) => l.every(on))?.slice() ?? null;
	}
	/** The pattern's cells on `card` from the balls in `called` (a Set), or null. */
	const madeWith = (card, called, pattern) => patternCells(pattern, (i) => called.has(card[i]));
	/**
	 * The ball that completed `cells` on `card`: of the pattern's numbers, the
	 * one called last (`called`, in order). The free centre is never it.
	 */
	const lastOf = (card, cells, called) => cells.reduce((best, i) => (i === FREE ? best : Math.max(best, called.indexOf(card[i]))), -1);
	/** Whether cell `i` of `card` may be daubed: a number (not the free centre) that has been called (`called`, a Set). */
	const canDaub = (card, called, i) => Number.isInteger(i) && i >= 0 && i < 25 && i !== FREE && called.has(card[i]);

	// ------------------------------------------------------------ timing

	/** A false claim locks its player out this long. */
	const LOCKOUT_MS = 5000;
	/** After the first good claim, others on the same ball still count this long ("at the same moment": a phone's claim crosses a network). */
	const SAME_MOMENT_MS = 1500;
	/** Before the first ball: a moment to look at the card. */
	const READY_MS = 2000;
	/** After the 75th ball, the longest the caller waits for a claim before the game ends with nobody. */
	const LAST_CALL_MS = 10_000;
	/**
	 * A bot's reactions by level (the platform's Easy / Medium / Hard, one for
	 * the table): `daub` and `claim` are how long (ms) it takes to daub a
	 * called number and to claim once its card is made; `slow` is the chance
	 * of the slower range (`daubSlow`, `claimSlow`) instead, a moment's
	 * distraction; `miss` (Easy) the chance a number goes unnoticed for a long
	 * while (`missFor`). Medium is the classic bot.
	 */
	const BOT_LEVELS = ["easy", "medium", "hard"];
	const botLevelOf = (l) => (BOT_LEVELS.includes(l) ? l : "medium");
	const BOT = {
		easy: { daub: [1200, 3600], daubSlow: [3600, 6500], slow: 0.3, miss: 0.06, missFor: [9000, 15000], claim: [1000, 2800], claimSlow: [3000, 6000], claimSlowP: 0.4 },
		medium: { daub: [700, 2400], daubSlow: [2400, 4200], slow: 0.12, miss: 0, missFor: [0, 0], claim: [500, 1700], claimSlow: [1800, 4000], claimSlowP: 0.2 },
		hard: { daub: [350, 1100], daubSlow: [1100, 1900], slow: 0.04, miss: 0, missFor: [0, 0], claim: [200, 800], claimSlow: [800, 1500], claimSlowP: 0.05 },
	};
	/** A takeover: the next ball at most this long after the heir's first tick. */
	const TAKEOVER_NEXT_MS = 1000;

	// ------------------------------------------------------------ the game
	//
	// SDK v2 managed state with a fixed tick (manifest "tick"): the platform
	// steps `tick({ dt })` a few times a second on the host. Time is the
	// ticks' `dt`, never a clock: while the host is out of the app the
	// platform stops ticking and pauses everyone, and the caller pauses with
	// it. The bots live in `tick` too (their daubs and claims are the host's
	// own, on cards only the host sees); `bot()` gives no input.
	//
	// A person's claim is an action, `{ claim: { match, k, n } }`: `k` counts
	// that phone's claims, so a claim sent twice (resent after a lost link or
	// a new host) is taken once; `n` is how many balls that phone had been
	// shown, and the claim is judged on those alone: a tap timed to the
	// caller's bar cannot win on a ball its player never saw.

	function bingo({ host = () => null, random = Math.random, last = () => null } = {}) {
		let s = null;
		const between = ([a, b]) => a + random() * (b - a);
		const optsOf = (o) => ({
			speed: SPEEDS[o?.speed] ? o.speed : "normal",
			pattern: PATTERNS[o?.pattern] ? o.pattern : "line",
		});
		const interval = () => SPEEDS[s.speed].ms;
		const live = (id) => s.players.includes(id) && !s.left[id];

		/** Deal: every player's card, the balls in their order, the caller's clock. */
		function start() {
			s.match += 1;
			const seed = s.seed ?? (random() * 2 ** 32) >>> 0;
			Object.assign(s, {
				phase: "play",
				cards: Object.fromEntries(s.players.map((id) => [id, cardFor(seed, s.match, id)])),
				called: [],
				t: 0,
				nextAt: READY_MS,
				endAt: null,
				lockUntil: {},
				fouls: {},
				seen: {},
				claims: {},
				firstAt: null,
				winners: [],
				lines: {},
				next: null,
				daubs: Object.fromEntries(s.bots.map((id) => [id, []])),
				due: Object.fromEntries(s.bots.map((id) => [id, []])),
				claimAt: {},
			});
		}

		/** Call the next ball; each bot that has it on its card will daub it, in its own time. */
		function call() {
			const n = drawNext(s.called, random);
			s.called.push(n);
			s.nextAt = s.t + interval();
			for (const id of s.bots) {
				if (!live(id)) continue;
				const i = s.cards[id].indexOf(n);
				if (i < 0) continue;
				const L = BOT[botLevelOf(s.botLevel)];
				// One draw: the first `miss` of it is a number unnoticed, then `slow` of what is left a slow daub.
				const r = random();
				const range = r < L.miss ? L.missFor : (r - L.miss) / (1 - L.miss) < L.slow ? L.daubSlow : L.daub;
				s.due[id].push({ i, at: s.t + Math.round(between(range)) });
			}
			if (s.called.length === 75) s.endAt = s.t + Math.max(LAST_CALL_MS, 2 * interval());
		}

		/**
		 * A claim by `id`, checked against the first `n` balls called (those its
		 * player had seen; all of them by default). Returns a refusal, or nothing.
		 */
		function claim(id, n = s.called.length) {
			if ((s.lockUntil[id] ?? -Infinity) > s.t) return "wait for the lockout to end";
			if (s.claims[id]) return;
			const seen = s.called.slice(0, Math.min(n, s.called.length));
			const cells = madeWith(s.cards[id], new Set(seen), s.pattern);
			if (!cells) {
				s.fouls[id] = (s.fouls[id] ?? 0) + 1;
				s.lockUntil[id] = s.t + LOCKOUT_MS;
				return;
			}
			s.claims[id] = { at: s.t, calls: seen.length, ball: s.called[lastOf(s.cards[id], cells, seen)] };
			s.lines[id] = cells;
			s.winners.push(id);
			if (s.firstAt == null) s.firstAt = s.t;
		}

		/** A bot: daub what is due, and claim once its daubs make the pattern (on every ball called: it has seen them all). */
		function botStep(id) {
			const due = s.due[id] ?? [];
			if (due.some((d) => d.at <= s.t)) {
				for (const d of due) if (d.at <= s.t) s.daubs[id][d.i] = 1;
				s.due[id] = due.filter((d) => d.at > s.t);
				if (s.claimAt[id] == null && !s.claims[id] && patternCells(s.pattern, (i) => !!s.daubs[id][i])) {
					const L = BOT[botLevelOf(s.botLevel)];
					s.claimAt[id] = s.t + Math.round(between(random() < L.claimSlowP ? L.claimSlow : L.claim));
				}
			}
			if (s.claimAt[id] != null && s.claimAt[id] <= s.t) {
				delete s.claimAt[id];
				claim(id);
			}
		}

		function end() {
			s.phase = "over";
			s.due = {};
			s.claimAt = {};
		}

		return {
			init({ seats, seed, match, opts, choices, count }) {
				// The host's choices: the last game's (or the next game's, picked
				// at the end), else the host's phone's last (`last()`). `choices`
				// (the two-preset wrapper's, bingo-night-turns-rules.js) outranks
				// all of them.
				const prev = s;
				let saved = null;
				try {
					saved = choices ?? (prev ? (prev.next ?? { speed: prev.speed, pattern: prev.pattern }) : last());
				} catch {}
				const o = optsOf(saved);
				s = {
					match: count ?? prev?.match ?? 0, // games dealt in this run (`count`: the wrapper's, across both presets)
					phase: "setup", // "setup" | "play" | "over"
					seed: Number.isInteger(seed) ? seed >>> 0 : null,
					speed: o.speed,
					pattern: o.pattern,
					botLevel: botLevelOf(opts?.botLevel), // the platform's Easy / Medium / Hard, for every bot
					next: null, // the next game's choices, picked at the end
					players: seats.map((p) => p.id),
					names: Object.fromEntries(seats.map((p) => [p.id, String(p.name ?? "").slice(0, 16)])),
					bots: seats.filter((p) => p.bot && !p.local).map((p) => p.id),
					left: {}, // id → true: left the party
					cards: {}, // id → 25 numbers (0: the free centre)
					called: [],
					t: 0, // the caller's clock: ms of ticks since the deal
					nextAt: 0, // when the next ball is due
					endAt: null, // after the 75th ball: when the game ends with nobody
					lockUntil: {}, // id → t: locked out after a false claim
					fouls: {}, // id → false claims
					seen: {}, // id → the last claim `k` taken from that phone
					claims: {}, // id → { at, calls }: a good claim
					firstAt: null, // t of the first good claim
					winners: [],
					lines: {}, // id → the cells of the winning pattern
					daubs: {}, // bot → its daubs
					due: {}, // bot → [{ i, at }]: daubs to come
					claimAt: {}, // bot → when it will claim
				};
				// The setup only the first time (Lokesh, 2026-11-23): PLAY AGAIN
				// deals at once, on the same choices or the next game's.
				if (prev && (match ?? 0) > 0) start();
			},

			apply({ action, by }) {
				const a = action ?? {};
				if ("speed" in a || "pattern" in a) {
					if (s.phase !== "setup") return "the game has started";
					if (by !== host()) return "only the host sets up";
					if ("speed" in a && !SPEEDS[a.speed]) return "no such speed";
					if ("pattern" in a && !PATTERNS[a.pattern]) return "no such pattern";
					if ("speed" in a) s.speed = a.speed;
					if ("pattern" in a) s.pattern = a.pattern;
					return;
				}
				if (a.start) {
					if (by !== host()) return "only the host deals";
					if (s.phase !== "setup") return "a game is on";
					start();
					return;
				}
				if (a.claim) {
					const { match, k, n } = a.claim;
					if (s.phase !== "play" || match !== s.match) return "that game is over";
					if (!s.players.includes(by) || s.bots.includes(by)) return "not playing";
					if (s.left[by]) return "you left this game";
					if (!Number.isInteger(k) || k < 1) return "no such claim";
					if (!Number.isInteger(n) || n < 0) return "no such claim";
					// Already taken (a claim resent after a lost link): nothing more.
					if (k <= (s.seen[by] ?? 0)) return;
					s.seen[by] = k;
					return claim(by, n);
				}
				return "unknown move";
			},

			tick({ dt }) {
				if (s.phase !== "play") return;
				s.t += Math.max(0, Math.min(1, Number(dt) || 0)) * 1000;
				if (s.firstAt != null) {
					// A good claim is in: no more balls; others on this one still count for a moment.
					if (s.t >= s.firstAt + SAME_MOMENT_MS) return end();
					for (const id of s.bots) if (live(id)) botStep(id);
					return;
				}
				if (s.called.length < 75 && s.t >= s.nextAt) call();
				for (const id of s.bots) if (live(id)) botStep(id);
				if (s.firstAt == null && s.endAt != null && s.t >= s.endAt) end();
			},

			/**
			 * What `seat` sees: the balls called so far (never the ones to come),
			 * its own card, and who has claimed, fouled or left. Other cards only
			 * once the game is over: the winners', with their patterns.
			 */
			view({ seat }) {
				const mine = seat != null && s.players.includes(seat) && !s.bots.includes(seat);
				const locked = {};
				for (const [id, until] of Object.entries(s.lockUntil)) if (until > s.t) locked[id] = true;
				const over = s.phase === "over";
				return {
					match: s.match,
					phase: s.phase,
					speed: s.speed,
					pattern: s.pattern,
					interval: SPEEDS[s.speed].ms,
					called: s.called.slice(),
					players: s.players.slice(),
					left: { ...s.left },
					fouls: { ...s.fouls },
					locked,
					claimed: Object.fromEntries(Object.entries(s.claims).map(([id, c]) => [id, c.calls])),
					closing: s.phase === "play" && s.firstAt != null,
					lastCall: s.phase === "play" && s.called.length === 75,
					you: mine ? seat : null,
					card: mine && s.cards[seat] ? s.cards[seat].slice() : null,
					// This seat's last claim the host has taken (the page resends until it is).
					seen: mine ? (s.seen[seat] ?? 0) : 0,
					winners: over ? s.winners.slice() : [],
					wins: over ? Object.fromEntries(s.winners.map((id) => [id, { card: s.cards[id].slice(), cells: s.lines[id].slice(), calls: s.claims[id].calls, ball: s.claims[id].ball }])) : {},
				};
			},

			// Nobody waits on a turn: the caller runs on its clock.
			turn: () => [],
			bot: () => null,

			/**
			 * The first good claim wins; good claims at the same moment share
			 * first place. Everyone else shares the next place, and those who
			 * left come last. Always "ffa" (the arcade's record of the game's
			 * kind), never with scores: there is no score in bingo.
			 */
			result() {
				if (s.phase !== "over") return null;
				const rest = s.players.filter((id) => !s.winners.includes(id) && !s.left[id]);
				const gone = s.players.filter((id) => !s.winners.includes(id) && s.left[id]);
				let ranking;
				if (s.winners.length) ranking = [s.winners.slice(), rest, gone].filter((p) => p.length);
				// Nobody claimed: alone, a loss (an empty first place: the caller won);
				// with others, a draw, those who left behind.
				else if (s.players.length === 1) ranking = [[], s.players.slice()];
				else if (rest.length && gone.length) ranking = [rest, gone];
				else ranking = [s.players.slice()];
				const calls = s.winners.length ? s.claims[s.winners[0]].calls : s.called.length;
				// What game.json's achievements and records read (the arcade's docs/platform.md).
				const facts = { pattern: s.pattern, speed: s.speed };
				const seatFacts = Object.fromEntries(
					s.players.map((id) => [id, { won: s.winners.includes(id), fouls: s.fouls[id] ?? 0, ...(s.claims[id] ? { calls: s.claims[id].calls, shared: s.winners.length > 1 } : {}) }]),
				);
				const details = [
					{ label: "Pattern", value: PATTERNS[s.pattern].label },
					{ label: "Calls", value: `${SPEEDS[s.speed].label}, every ${SPEEDS[s.speed].ms / 1000} s` },
					{ label: "Balls called", value: `${s.called.length} of 75` },
				];
				if (s.winners.length) {
					const c = s.claims[s.winners[0]];
					details.push({ label: "Winning ball", value: `${callName(c.ball)}, call ${s.called.indexOf(c.ball) + 1}` });
				}
				const fouled = s.players.filter((id) => s.fouls[id]).map((id) => `${s.names[id] || "Player"} ×${s.fouls[id]}`);
				if (fouled.length) details.push({ label: "False calls", value: fouled.join(", ").slice(0, 40) });
				const title = !s.winners.length ? "NO BINGO" : s.players.length === 1 ? `BINGO IN ${calls} CALLS` : null;
				return { kind: "ffa", ranking, facts, seatFacts, details, ...(title ? { title } : {}) };
			},

			// The heir carries on the caller's own clock (`t`, the ticks run so
			// far), never adding the wall-clock time since its copy was taken: the
			// caller did not run while the host was gone (a takeover comes some
			// 8–11 s after the host vanishes), so a lockout, the moment others may
			// share a claim and the wait after the last ball all keep what they
			// had left (review of 2026-12-12: adding the gap ended a game as NO
			// BINGO on the heir's first tick). Only the next ball is not held back
			// for long: at most TAKEOVER_NEXT_MS.
			snapshot: () => JSON.parse(JSON.stringify(s)),
			restore({ snapshot }) {
				s = JSON.parse(JSON.stringify(snapshot));
				delete s.takenAt;
				delete s.pool;
				if (s.phase === "play" && s.firstAt == null) s.nextAt = Math.min(s.nextAt, s.t + TAKEOVER_NEXT_MS);
				s.left ??= {};
			},

			/**
			 * A player left the party for good: their card is out of play (a bot
			 * no longer daubs), and they are placed last. Nobody left ends it.
			 */
			leave({ seat }) {
				if (!s.players.includes(seat) || s.left[seat]) return false;
				s.left = { ...s.left, [seat]: true };
				if (s.phase === "play" && s.players.every((id) => s.left[id])) end();
				return true;
			},

			/** Not a rule: this game's choices as they stand (for the wrapper). */
			choices: () => ({ speed: s.speed, pattern: s.pattern }),

			/** Not a rule: the next game's choices, for the host's page to offer at the end ("Next game: … · CHANGE"). */
			nextGame: () => optsOf(s.next ?? { speed: s.speed, pattern: s.pattern }),
			/** Not a rule: pick the next game's choices once this one is over (the host's page, on its own live rules); PLAY AGAIN deals with them. */
			setNext({ speed, pattern } = {}) {
				if (s.phase !== "over") return "only once the game is over";
				if (speed != null && !SPEEDS[speed]) return "no such speed";
				if (pattern != null && !PATTERNS[pattern]) return "no such pattern";
				const n = optsOf(s.next ?? { speed: s.speed, pattern: s.pattern });
				s.next = optsOf({ ...n, ...(speed != null ? { speed } : {}), ...(pattern != null ? { pattern } : {}) });
			},
		};
	}

	globalThis.bingoNightRules = {
		LETTERS, FREE, LINES, CORNERS, PATTERNS, PATTERN_IDS, SPEEDS, SPEED_IDS, LOCKOUT_MS, SAME_MOMENT_MS, READY_MS, LAST_CALL_MS,
		colOf, callName, rngFrom, hashString, makeCard, cardFor, drawNext, patternCells, madeWith, lastOf, canDaub, bingo,
	};
})();
