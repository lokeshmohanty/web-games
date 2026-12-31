// pairs/pairs-rules.js — Pairs' rules: the deal, the turn, the bots' memory.
//
// No document here and no platform: pairs.js (the page) hands `game()` to the
// platform as SDK v2 managed rules, and test-pairs.mjs loads this file alone
// to check the rules and to play whole games in Node.
//
// One board for everybody, turn-based. On your turn you turn over two cards.
// Two the same are a pair: yours, they stay face up, and you go again. Two
// different are a miss: everybody sees them, they turn back face down, and
// the turn passes. Most pairs when the board is cleared wins; a tie shares.

(() => {
	// ------------------------------------------------------------ the board
	//
	// A board is `cols × rows` cards, row by row. Each card's value is a
	// symbol's index in its deck (0–17); every value is on exactly two cards.

	/** Grids, narrow side first: they stand upright on a phone. */
	const GRIDS = {
		"4x4": { cols: 4, rows: 4 },
		"4x6": { cols: 4, rows: 6 },
		"6x6": { cols: 6, rows: 6 },
	};
	const GRID_IDS = Object.keys(GRIDS);
	const pairsIn = (grid) => (GRIDS[grid].cols * GRIDS[grid].rows) / 2;
	const gridLabel = (grid) => grid.replace("x", "×");

	/** The decks: 18 symbols each (a 6×6 board needs them all). The page draws them. */
	const DECKS = {
		animals: { label: "Animals", size: 18 },
		food: { label: "Food", size: 18 },
		shapes: { label: "Shapes", size: 18 },
	};
	const DECK_IDS = Object.keys(DECKS);

	/**
	 * How a bot remembers, by the bots' level (the platform's picker: easy,
	 * medium = normal, hard = sharp). Every card turned over (by anybody) goes into each bot's memory; it holds at most `keep` cards (the
	 * oldest go first), and at the end of every turn that misses, each card it
	 * holds slips away with chance `forget`. Bots never see a card nobody has
	 * turned over.
	 */
	const LEVELS = {
		easy: { label: "Easy", keep: 4, forget: 0.32 },
		normal: { label: "Normal", keep: 6, forget: 0.18 },
		sharp: { label: "Sharp", keep: 10, forget: 0.1 },
	};
	const LEVEL_IDS = Object.keys(LEVELS);

	/** The bots' level is not a setting of the game's: it is the platform's picker (Easy / Medium / Hard), on LEVELS' own names, set per match from init's opts. */
	const levelOf = (l) => (l === "easy" ? "easy" : l === "hard" ? "sharp" : "normal");
	const DEFAULTS = { grid: "4x4", deck: "animals" };
	const settingsOf = (x) => ({
		grid: GRID_IDS.includes(x?.grid) ? x.grid : DEFAULTS.grid,
		deck: DECK_IDS.includes(x?.deck) ? x.deck : DEFAULTS.deck,
	});
	const validSettings = (x) => !!x && GRID_IDS.includes(x.grid) && DECK_IDS.includes(x.deck);

	// The pace, on the host's clock (ms). The platform asks a bot on turn every
	// 0.6–1.1 s; a bot whose moment has not come answers { wait } and is asked
	// again. So a bot turns its first card a moment after its turn starts, its
	// second after a think, and after a miss it waits while everybody looks.
	const PACE = {
		start: [900, 1300], // the first card of a match
		think: { easy: [1000, 1600], normal: [800, 1300], sharp: [600, 1000] }, // first card → second
		pair: [1000, 1500], // after its own pair, before it goes again
		miss: [2000, 2400], // after anybody's miss: the two cards are on show (SHOW_MS), then a moment
		skip: [700, 1000], // after a skipped or abandoned turn
	};
	/**
	 * A miss stays face up this long for everybody (review of 2026-12-12: the
	 * next player could turn a card at once and cut it short). No card turns
	 * until it is over; every phone shows it at least this long.
	 */
	const SHOW_MS = 1800;
	/** A heir's clock may be off by a quiet spell before the handover; never by more than this. */
	const QUIET_MAX_MS = 10 * 60_000;

	/** A seeded generator (mulberry32), for the tests' bots and dealers. */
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

	function shuffle(list, random) {
		const out = list.slice();
		for (let i = out.length - 1; i > 0; i--) {
			const j = Math.floor(random() * (i + 1));
			[out[i], out[j]] = [out[j], out[i]];
		}
		return out;
	}

	/**
	 * Deal `pairs` pairs from a deck, drawing symbols from `pool` (the deck's
	 * symbols not shown yet this run) so a run of small boards shows the
	 * whole deck before any symbol comes back (memory long-play-variety).
	 * Returns { cards, pool }: the shuffled board and what is left of the pool.
	 */
	function deal(pairs, deckSize, pool, random) {
		let left = Array.isArray(pool) ? pool.filter((v) => Number.isInteger(v) && v >= 0 && v < deckSize) : [];
		const chosen = [];
		while (chosen.length < pairs) {
			if (!left.length) left = shuffle([...Array(deckSize).keys()].filter((v) => !chosen.includes(v)), random);
			chosen.push(left.shift());
		}
		return { cards: shuffle([...chosen, ...chosen], random), pool: left };
	}

	/** Places at the end: by pairs, most first; equal pairs share a place. */
	function standings(players, scores) {
		const score = (id) => scores[id] ?? 0;
		const values = [...new Set(players.map(score))].sort((a, b) => b - a);
		return values.map((v) => players.filter((id) => score(id) === v));
	}

	// ------------------------------------------------------------ the bot
	//
	// What it knows is only its memory: [[card, value], …], the newest last.
	// With a first card to turn: a pair it remembers, else a card it has not
	// seen (else any). With a second: the match of the first, if it remembers
	// one, else a card it has not seen (else any face-down one).

	function botPick({ cards, owner, up, memory, random }) {
		const hidden = [];
		for (let i = 0; i < cards.length; i++) if (owner[i] == null && i !== up) hidden.push(i);
		if (!hidden.length) return null;
		const known = new Map();
		for (const [i, v] of memory) if (owner[i] == null && i !== up) known.set(i, v);
		const unseen = hidden.filter((i) => !known.has(i));
		const any = (list) => list[Math.floor(random() * list.length)];
		if (up == null) {
			const byValue = new Map();
			for (const [i, v] of known) byValue.set(v, [...(byValue.get(v) ?? []), i]);
			const pairs = [...byValue.values()].filter((l) => l.length >= 2);
			if (pairs.length) return any(any(pairs).slice(0, 2));
			return any(unseen.length ? unseen : hidden);
		}
		const want = cards[up];
		for (const [i, v] of known) if (v === want) return i;
		return any(unseen.length ? unseen : hidden);
	}

	// ------------------------------------------------------------ the game
	//
	// SDK v2 managed state: the platform calls these on the host, sends every
	// phone its view, polls the bot on turn, reports the result and draws the
	// end card, and hands the game to the heir if the host leaves.

	/**
	 * Pairs as managed rules. `host()` names the party's host (the only one
	 * who sets up), `now()` is the host's clock in ms, `random()` its dice,
	 * `last()` the host's phone's last settings, `wall()` the wall clock a
	 * snapshot is stamped with (the heir takes off the quiet spell since:
	 * phones' wall clocks agree where their uptime clocks do not); tests pass
	 * their own.
	 */
	function game({ host = () => null, now = () => Date.now(), random = Math.random, last = () => null, wall = () => Date.now() } = {}) {
		let s = null;
		const pick = ([lo, hi]) => lo + random() * (hi - lo);
		const active = () => s.players.filter((id) => !s.left[id]);
		const botsIn = () => s.bots.filter((id) => !s.left[id]);

		function finish(end) {
			s.phase = "over";
			s.end = end;
			s.up = null;
			s.due = 0;
		}

		/** The next player round the table after `id` who is still here. */
		function nextAfter(id) {
			const n = s.players.length;
			const at = s.players.indexOf(id);
			for (let k = 1; k <= n; k++) {
				const next = s.players[(at + k) % n];
				if (!s.left[next]) return next;
			}
			return null;
		}

		/** The turn passes (a miss, a skip, a leave): a card left face up goes back down. */
		function pass(pause) {
			s.up = null;
			s.run = 0;
			s.turn = nextAfter(s.turn);
			s.due = now() + pick(pause);
			if (!s.turn) finish("empty");
		}

		/** Every bot sees the card: newest last, at most its level's `keep`. */
		function see(i) {
			const keep = LEVELS[s.level].keep;
			for (const id of botsIn()) {
				const mem = (s.mem[id] ?? []).filter(([j]) => j !== i);
				mem.push([i, s.cards[i]]);
				s.mem[id] = mem.slice(-keep);
			}
		}

		/** A missed turn's end: each bot's memory slips a little. */
		function slip() {
			const forget = LEVELS[s.level].forget;
			for (const id of botsIn()) s.mem[id] = (s.mem[id] ?? []).filter(() => random() >= forget);
		}

		function start() {
			const { cards, pool } = deal(pairsIn(s.grid), DECKS[s.deck].size, s.pools[s.deck], random);
			s.pools = { ...s.pools, [s.deck]: pool };
			Object.assign(s, {
				match: s.match + 1,
				phase: "play",
				cards,
				owner: cards.map(() => null),
				up: null,
				miss: null,
				turn: s.opener,
				run: 0,
				n: 0, // cards turned over
				t: 0, // turns played (each two cards)
				scores: Object.fromEntries(s.players.map((id) => [id, 0])),
				misses: Object.fromEntries(s.players.map((id) => [id, 0])),
				turns: Object.fromEntries(s.players.map((id) => [id, 0])),
				runs: Object.fromEntries(s.players.map((id) => [id, 0])),
				mem: Object.fromEntries(s.bots.map((id) => [id, []])),
				end: null,
				next: null,
				startedAt: now(),
				showUntil: 0,
				due: now() + pick(PACE.start),
			});
			if (s.left[s.turn]) s.turn = nextAfter(s.turn);
		}

		/** One card turned over by the player on turn: refused with a reason, else nothing. */
		function flip(i, by) {
			if (s.phase !== "play") return "the game is not on";
			if (by !== s.turn) return "not your turn";
			if (!Number.isInteger(i) || i < 0 || i >= s.cards.length) return "no such card";
			if (s.owner[i] != null) return "that pair is taken";
			if (i === s.up) return "that card is face up";
			if (now() < s.showUntil) return "the miss is still on show";
			s.miss = null; // the last miss is face down for good now
			s.n += 1;
			see(i);
			if (s.up == null) {
				s.up = i;
				s.due = now() + pick(PACE.think[s.level]);
				return;
			}
			const j = s.up;
			s.up = null;
			s.t += 1;
			s.turns[by] = (s.turns[by] ?? 0) + 1;
			if (s.cards[i] === s.cards[j]) {
				s.owner[i] = s.owner[j] = by;
				s.scores[by] = (s.scores[by] ?? 0) + 1;
				s.run += 1;
				s.runs[by] = Math.max(s.runs[by] ?? 0, s.run);
				for (const id of Object.keys(s.mem)) s.mem[id] = s.mem[id].filter(([k]) => k !== i && k !== j);
				if (s.owner.every((o) => o != null)) return finish("cleared");
				s.due = now() + pick(PACE.pair);
				return;
			}
			s.misses[by] = (s.misses[by] ?? 0) + 1;
			s.miss = { cards: [j, i], values: [s.cards[j], s.cards[i]], by, n: s.n };
			s.showUntil = now() + SHOW_MS;
			slip();
			pass(PACE.miss);
		}

		return {
			init({ seats, seed, first, opts }) {
				// The setup only the first time (memory setup-only-first-time; as
				// Stack Up and Ludo): PLAY AGAIN goes straight in with the last
				// settings (or the next game's, from CHANGE at the end), and so
				// does one person at a table they have set up before. Friends at a
				// party's first game, or a first game ever, see the setup.
				const prev = s;
				let saved = null;
				try {
					saved = prev ? { ...settingsOf(prev), ...(prev.next ?? {}) } : last();
				} catch {}
				const ids = seats.map((p) => p.id);
				// People beside the host (sameDevice) are bot ids marked local: they are people.
				const bots = seats.filter((p) => p.bot && !p.local).map((p) => p.id);
				const persons = seats.length - bots.length;
				const straight = prev ? prev.match > 0 : persons === 1 && validSettings(saved);
				s = {
					match: prev?.match ?? 0, // matches dealt in this run
					phase: "setup", // "setup" | "play" | "over"
					...settingsOf(saved),
					level: levelOf(opts?.botLevel), // the bots' (LEVELS), from the platform's picker
					players: ids,
					// Seated at the start: alone is one seat, even if a friend leaves
					// during the setup (the Worker takes only an ffa result for a race).
					seated: seats.length,
					bots,
					left: {},
					opener: ids.includes(first) ? first : (ids[0] ?? null), // the arcade's "who starts"
					pools: prev?.pools ?? {}, // deck → symbols not shown yet this run
					cards: [],
					owner: [],
					up: null,
					miss: null,
					turn: null,
					run: 0,
					n: 0,
					t: 0,
					scores: {},
					misses: {},
					turns: {},
					runs: {},
					mem: {},
					end: null, // "cleared" | "empty"
					next: null, // the next game's settings, picked at the end (CHANGE)
					startedAt: 0,
					due: 0,
					showUntil: 0, // the host's clock when the miss on show may be cut (SHOW_MS)
					seed: Number.isInteger(seed) ? seed >>> 0 : 0,
				};
				if (straight) start();
			},

			apply({ action, by }) {
				const a = action ?? {};
				if (a.set) {
					// A setting, picked on the setup screen: everyone sees it.
					if (by !== host()) return "only the host sets up";
					if (s.phase !== "setup") return "a game is on";
					const x = a.set;
					if ("grid" in x && !GRID_IDS.includes(x.grid)) return "no such grid";
					if ("deck" in x && !DECK_IDS.includes(x.deck)) return "no such deck";
					for (const k of ["grid", "deck"]) if (k in x) s[k] = x[k];
					return;
				}
				if (a.start) {
					if (by !== host()) return "only the host starts";
					if (s.phase !== "setup") return "a game is on";
					start();
					return;
				}
				if (a.flip != null) return flip(a.flip, by);
				if (a.wait) {
					// A bot asked before its moment: nothing happens, and it is asked again.
					if (!s.bots.includes(by)) return "not a bot";
					return;
				}
				return "unknown move";
			},

			view: ({ seat } = {}) => ({
				match: s.match,
				phase: s.phase,
				grid: s.grid,
				deck: s.deck,
				level: s.level,
				cols: GRIDS[s.grid].cols,
				rows: GRIDS[s.grid].rows,
				you: seat ?? null,
				players: [...s.players],
				bots: [...s.bots],
				left: { ...s.left },
				turn: s.turn,
				up: s.up,
				// Only what is face up: a card nobody has turned over is null on every phone.
				cards: s.cards.map((v, i) => (s.owner[i] != null ? { v, by: s.owner[i] } : i === s.up ? { v } : null)),
				miss: s.miss ? { cards: [...s.miss.cards], values: [...s.miss.values], by: s.miss.by, n: s.miss.n } : null,
				n: s.n,
				t: s.t,
				run: s.run,
				scores: { ...s.scores },
				misses: { ...s.misses },
				turns: { ...s.turns },
				runs: { ...s.runs },
				end: s.end,
			}),

			/** Whose move: the one player on turn while a game is on. */
			turn: () => (s.phase === "play" && s.turn && !s.left[s.turn] ? [s.turn] : []),

			/** A bot's card, once its moment has come; before, { wait }. */
			bot({ seat }) {
				if (s.phase !== "play" || seat !== s.turn || !s.bots.includes(seat)) return null;
				if (now() < s.due) return { wait: 1 };
				const i = botPick({ cards: s.cards, owner: s.owner, up: s.up, memory: s.mem[seat] ?? [], random });
				return i == null ? null : { flip: i };
			},

			/**
			 * Places at the end (the card derives YOU WIN / X WINS / DRAW on
			 * each phone), with everybody's pairs; those who left, last (as
			 * Ludo and Stack Up). Alone — one seat from the start — it is played,
			 * with a title that says how it went.
			 */
			result() {
				if (s.phase !== "over") return null;
				const ids = s.players;
				const gone = ids.filter((id) => s.left[id]);
				const ranking = [...standings(ids.filter((id) => !s.left[id]), s.scores), ...(gone.length ? [gone] : [])];
				const scores = Object.fromEntries(ids.map((id) => [id, s.scores[id] ?? 0]));
				const solo = (s.seated ?? ids.length) === 1;
				// What game.json's achievements and records read (the arcade's docs/platform.md).
				const facts = { grid: `${gridLabel(s.grid)} board`, deck: s.deck, level: s.level, solo, cleared: s.end === "cleared", turns: s.t };
				const seatFacts = Object.fromEntries(
					ids.map((id) => [id, { pairs: s.scores[id] ?? 0, misses: s.misses[id] ?? 0, turns: s.turns[id] ?? 0, run: s.runs[id] ?? 0 }]),
				);
				const details = [
					{ label: "Board", value: gridLabel(s.grid) },
					{ label: "Cards", value: DECKS[s.deck].label },
					...(s.bots.length ? [{ label: "Bots", value: LEVELS[s.level].label }] : []),
					{ label: "Turns", value: s.t },
					{ label: "Longest run", value: `${Math.max(0, ...Object.values(s.runs))} pairs` },
				];
				if (solo) {
					const id = ids[0];
					const title = s.end === "cleared" ? `ALL ${pairsIn(s.grid)} PAIRS · ${s.misses[id] ?? 0} MISSES` : "GAME OVER";
					// No `scores`: the card and the portal would show the pairs as a "best score"
					// (alone every game clears all of them); misses are the measure, in seatFacts.
					// `solved`: true once every pair is found. There is no way to lose (no clock,
					// no mistakes limit), so a game that ends any other way (the player left)
					// carries none: it is only played, and leaving is the platform's to count.
					return { kind: "coop", ranking: [[id]], title, ...(s.end === "cleared" ? { solved: true } : {}), facts, seatFacts, details };
				}
				return { kind: "ffa", ranking, scores, facts, seatFacts, details };
			},

			/** The host's SKIP TURN (or the turn timer): a card left up goes down, the turn passes. */
			skip({ seat }) {
				if (s.phase !== "play" || seat !== s.turn) return false;
				pass(PACE.skip);
				return true;
			},

			/** A player left for good: out of the turn (it passes on if it was theirs), ranked last. */
			leave({ seat }) {
				if (!s.players.includes(seat) || s.left[seat]) return false;
				if (s.phase === "setup") {
					s.players = s.players.filter((id) => id !== seat);
					s.bots = s.bots.filter((id) => id !== seat);
					if (s.opener === seat) s.opener = s.players[0] ?? null;
					return true;
				}
				s.left[seat] = true;
				delete s.mem[seat];
				if (s.phase === "play") {
					if (!active().length) finish("empty");
					else if (s.turn === seat) pass(PACE.skip);
				}
				return true;
			},

			/** Not a rule: the next game's settings, for the host's page at the end ("Next game: … · CHANGE"). */
			nextGame() {
				return { ...settingsOf(s), ...(s.next ?? {}) };
			},
			/**
			 * Not a rule: pick the next game's settings once this one is over
			 * (the platform takes no moves after the end, so the host's page
			 * calls this on its own rules, the live ones). PLAY AGAIN starts it.
			 */
			setNext(change = {}) {
				if (s.phase !== "over") return "only once the game is over";
				if ("grid" in change && !GRID_IDS.includes(change.grid)) return "no such grid";
				if ("deck" in change && !DECK_IDS.includes(change.deck)) return "no such deck";
				const next = { ...settingsOf(s), ...(s.next ?? {}) };
				for (const k of ["grid", "deck"]) if (k in change) next[k] = change[k];
				s.next = next;
			},

			// Clocks differ between phones, so the heir gets durations, as of the
			// snapshot, and the wall-clock time it was taken, to take off the
			// quiet spell since (as Stack Up).
			snapshot: () => ({
				...JSON.parse(JSON.stringify(s)),
				startedAt: 0,
				elapsed: s.phase === "setup" ? 0 : now() - s.startedAt,
				due: s.due ? s.due - now() : 0,
				showUntil: s.showUntil ? Math.max(0, s.showUntil - now()) : 0,
				takenAt: wall(),
			}),
			restore({ snapshot }) {
				const t = now();
				const quiet = Number.isFinite(snapshot.takenAt) ? Math.max(0, Math.min(QUIET_MAX_MS, wall() - snapshot.takenAt)) : 0;
				s = JSON.parse(JSON.stringify(snapshot));
				s.startedAt = t - (snapshot.elapsed ?? 0) - quiet;
				s.due = t + Math.max(0, (snapshot.due ?? 0) - quiet);
				s.showUntil = t + Math.max(0, (snapshot.showUntil ?? 0) - quiet);
				if (!LEVEL_IDS.includes(s.level)) s.level = "normal"; // a snapshot from before the level was kept
				delete s.elapsed;
				delete s.takenAt;
			},
		};
	}

	globalThis.pairsRules = {
		GRIDS, GRID_IDS, DECKS, DECK_IDS, LEVELS, LEVEL_IDS, DEFAULTS, PACE, SHOW_MS, QUIET_MAX_MS,
		pairsIn, gridLabel, settingsOf, validSettings, rngFrom, shuffle, deal, standings, botPick, game,
	};
})();
