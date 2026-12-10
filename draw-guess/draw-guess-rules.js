// draw-guess/draw-guess-rules.js — Draw & Guess's rules: rounds, words, scoring.
//
// No document here and no platform: draw-guess.js (the page) hands `game()` to
// the platform as SDK v2 managed rules. The platform runs them on the host and
// sends each phone its view — the drawer's carries the word, everyone else's
// only the blanks. The strokes themselves are not state: the drawer streams
// them straight to everyone on a channel (draw-guess.js), as before.
//
// The round clock is the rules' own: every phase has a deadline on the host's
// clock, each view says how long is left (a duration — two phones' clocks
// disagree), and the host's page asks for `{ clock }` when a deadline passes.
// A clock move that is early, or for a phase that has already gone, is refused,
// so nothing but the deadline can end a phase — apart from the drawer picking
// a word (choosing) and everybody guessing it (drawing).
//
// ## A game (Lokesh, 2026-12-07: "serious improvement in the ui")
//
//   setup     the host picks the word sets, before the first game only
//             (setup only the first time): PLAY AGAIN goes straight in on
//             the sets picked at the end ("Next game: … · CHANGE":
//             `nextGame()` / `setNext()`), else this game's.
//   choosing  the drawer is offered three words and picks one (at the
//             deadline the rules pick one of the three for them)
//   drawing   everyone else guesses
//   reveal    the word, the drawing and the scores so far, with what this
//             round gave each player
//
// The words are drawGuessWords' sets (draw-guess-words.js). Within the sets
// picked, a word offered once is not offered again until its set is spent;
// that memory runs on across PLAY AGAIN, and the host's page keeps it in the
// game's storage (`seen()` in, `seenWords()` out) for the next evening.
//
// Actions:
//   { sets: [ids…] }          the host, at the setup: the sets to play with
//   { draw: ms }              the host, at the setup: the drawing time (DRAW_MS)
//   { turns: n }              the host, at the setup: turns each to draw (TURNS)
//   { start: true }           the host, at the setup: deal
//   { pick: 0 | 1 | 2 }       the drawer, choosing
//   { guess: "text" }         a guesser, drawing
//   { clock: key }            the host's page, at a deadline

(() => {
	const SETS = globalThis.drawGuessWords ?? [];
	const SET_IDS = SETS.map((s) => s.id);
	const SIMPLE = SETS.filter((s) => s.simple).map((s) => s.id);
	/** Every word, for anyone who used the old flat list. */
	const WORDS = SETS.flatMap((s) => s.words);
	const setOf = new Map(SETS.flatMap((s) => s.words.map((w) => [w, s.id])));
	const wordsOf = (id) => SETS.find((x) => x.id === id)?.words ?? [];
	const PHASES = { choosing: 12_000, drawing: 60_000, reveal: 6000 }; // ms
	const CHOICES = 3; // words offered to the drawer
	const ROUNDS_PER_PLAYER = 2; // each player draws this many times (the default)
	// The host's settings (Lokesh, 2026-12-10): the drawing time — 60 s (the
	// default), 45 or 90 — and turns each to draw — 2 (the default), 1 or 3.
	const DRAW_MS = [45_000, 60_000, 90_000];
	const TURNS = [1, 2, 3];
	const SCORE_BASE = 100;
	const SCORE_TIME_BONUS = 2; // a point per second left, twice
	const DRAWER_BONUS = 50;
	const CHAT_KEPT = 40; // lines of chat in a view (a phone that comes back gets these)

	/** A guess and the word, as compared: letters only, any case ("Ice-cream" is "ice cream"). */
	const letters = (t) => String(t).toLowerCase().replace(/[^a-z]/g, "");
	/** The sets, cleaned: known ids only, in the list's order; none known → the everyday ones. */
	/** The settings, cleaned: { draw, turns }, anything unknown the default. */
	function cleanOpts(o) {
		return { draw: DRAW_MS.includes(o?.draw) ? o.draw : PHASES.drawing, turns: TURNS.includes(o?.turns) ? o.turns : ROUNDS_PER_PLAYER };
	}
	function cleanSets(sets) {
		const ok = Array.isArray(sets) ? SET_IDS.filter((id) => sets.includes(id)) : [];
		return ok.length ? ok : [...SIMPLE];
	}
	/** Why `sets` cannot be played with, or null. */
	function setsProblem(sets) {
		if (!Array.isArray(sets) || !sets.length) return "pick at least one set";
		if (!sets.every((id) => SET_IDS.includes(id))) return "no such set";
		return null;
	}

	/**
	 * The managed rules. `now()` is the host's clock; tests pass their own.
	 * `isHost(id)`: whether that player may pick the sets and deal. `last()`:
	 * the sets last played on the host's phone ({ sets }); `seen()`: the
	 * words it has already offered (both from its storage).
	 */
	function game({ now = () => Date.now(), random = Math.random, isHost = () => true, last = () => null, seen = () => [] } = {}) {
		let s = null;
		const key = () => `${s.match}:${s.round}:${s.phase}`;
		const secondsLeft = () => Math.max(0, Math.ceil((s.deadline - now()) / 1000));

		function say(line) {
			s.chat.push({ n: ++s.chatN, ...line });
			if (s.chat.length > CHAT_KEPT) s.chat.splice(0, s.chat.length - CHAT_KEPT);
		}

		/** Three words from the sets in play, none offered before; spent sets start over. */
		function offer() {
			const all = s.sets.flatMap(wordsOf);
			const used = new Set(s.used);
			let pool = all.filter((w) => !used.has(w));
			if (pool.length < CHOICES) {
				// Spent: those sets' words may come round again — the few left first.
				s.used = s.used.filter((w) => !s.sets.includes(setOf.get(w)));
				const left = new Set(pool);
				const out = [...pool];
				pool = all.filter((w) => !left.has(w));
				while (out.length < CHOICES && pool.length) out.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
				s.used.push(...out);
				return out;
			}
			const out = [];
			while (out.length < CHOICES && pool.length) out.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
			s.used.push(...out);
			return out;
		}

		function enter(phase) {
			s.phase = phase;
			s.deadline = now() + (phase === "drawing" ? (s.draw ?? PHASES.drawing) : (PHASES[phase] ?? 0));
			if (phase === "choosing") {
				s.guessed = [];
				s.gained = {};
				s.word = "";
				s.drawer = s.players.length ? s.players[s.round % s.players.length] : null;
				s.choices = offer();
			}
			if (phase === "drawing") {
				// The drawer let the clock run out: one of the three, picked for them.
				if (!s.word) s.word = s.choices[Math.floor(random() * s.choices.length)] ?? "";
				s.choices = [];
			}
		}

		/** The phase is over: on to the next, or the next round, or the end. */
		function advance() {
			if (s.phase === "choosing") return enter("drawing");
			if (s.phase === "drawing") return enter("reveal");
			if (s.phase === "reveal") {
				if (s.round + 1 < s.totalRounds) {
					s.round++;
					return enter("choosing");
				}
				s.phase = "gameover";
				s.deadline = 0;
			}
		}

		const guessers = () => s.players.filter((id) => id !== s.drawer);
		const score = (id, n) => {
			s.scores[id] = (s.scores[id] || 0) + n;
			s.gained[id] = (s.gained[id] || 0) + n;
		};

		return {
			init({ seats, first, match }) {
				// The platform's `first` draws first, the rotation going on from
				// them: it is the next seat on each rematch (docs/sdk-v2.md "Who
				// starts"), so the same player does not always open. With none (an
				// older shell), the rotation starts at the top.
				const sorted = seats.map((p) => p.id).sort();
				const k = Math.max(0, sorted.indexOf(first));
				const players = [...sorted.slice(k), ...sorted.slice(0, k)];
				// The sets only the first time: PLAY AGAIN deals straight away on
				// the sets picked at the end, else this game's.
				const prev = s;
				let saved = null;
				let opts = null;
				let seenBefore = [];
				try {
					// The next game's (picked at the end), else this one's, else the host's phone's last.
					const next = Array.isArray(prev?.next) ? { sets: prev.next } : prev?.next;
					const house = prev ? { sets: prev.sets, draw: prev.draw, turns: prev.turns, ...(next ?? {}) } : last();
					saved = house?.sets;
					opts = house;
					seenBefore = prev ? prev.used : seen();
				} catch {}
				const { draw, turns } = cleanOpts(opts);
				s = {
					match: (prev?.match ?? 0) + 1, // games in this run
					players, // the drawing rotation
					totalRounds: players.length * turns,
					round: 0,
					phase: "setup",
					deadline: 0,
					sets: cleanSets(saved),
					draw, // the drawing time, ms
					turns, // turns each to draw
					next: null, // { sets, draw, turns } picked at the end, for PLAY AGAIN (setNext)
					used: Array.isArray(seenBefore) ? seenBefore.filter((w) => setOf.has(w)) : [],
					drawer: null,
					choices: [],
					word: "",
					guessed: [],
					gained: {},
					scores: {},
					chat: [],
					chatN: prev?.chatN ?? 0,
				};
				if (prev && (match ?? 1) > 0) enter("choosing");
			},

			apply({ action, by }) {
				const a = action ?? {};
				if (s.phase === "setup") {
					if (a.sets === undefined && a.draw === undefined && a.turns === undefined && !a.start) return "wait for the deal";
					if (!isHost(by)) return "the host picks the words";
					if (a.draw !== undefined && !DRAW_MS.includes(a.draw)) return "no such drawing time";
					if (a.turns !== undefined && !TURNS.includes(a.turns)) return "no such number of turns";
					if (a.sets !== undefined) {
						const why = setsProblem(a.sets);
						if (why) return why;
						s.sets = cleanSets(a.sets);
					}
					if (a.draw !== undefined) s.draw = a.draw;
					if (a.turns !== undefined) s.turns = a.turns;
					s.totalRounds = s.players.length * (s.turns ?? ROUNDS_PER_PLAYER);
					if (a.start) {
						if (s.players.length < 2) return "Draw & Guess needs two players";
						enter("choosing");
					}
					return;
				}
				if ("clock" in a) {
					if (a.clock !== key()) return "stale";
					if (s.phase === "gameover") return "over";
					if (now() < s.deadline - 50) return "not yet";
					advance();
					return;
				}
				if (a.pick !== undefined) {
					if (s.phase !== "choosing") return "not now";
					if (by !== s.drawer) return "not your word to pick";
					if (!Number.isInteger(a.pick) || !s.choices[a.pick]) return "no such word";
					s.word = s.choices[a.pick];
					enter("drawing");
					return;
				}
				if (typeof a.guess === "string") {
					if (s.phase !== "drawing") return "not now";
					if (by === s.drawer) return "you are drawing";
					if (s.guessed.includes(by)) return "you have it";
					const text = a.guess.trim().slice(0, 60);
					if (!text) return "say something";
					if (letters(text) && letters(text) === letters(s.word)) {
						s.guessed.push(by);
						// Off the clock at the moment the guess arrived.
						score(by, SCORE_BASE + secondsLeft() * SCORE_TIME_BONUS);
						score(s.drawer, DRAWER_BONUS);
						say({ id: by, kind: "correct" });
						// Everybody got it, so the drawing is over now rather than
						// when its clock runs out.
						if (guessers().every((id) => s.guessed.includes(id))) advance();
					} else {
						say({ id: by, text, kind: "chat" });
					}
					return;
				}
				return "unknown move";
			},

			view({ seat }) {
				const open = s.phase === "reveal" || s.phase === "gameover";
				return {
					match: s.match,
					phase: s.phase,
					round: s.round,
					totalRounds: s.totalRounds,
					clock: key(),
					msLeft: Math.max(0, s.deadline - now()),
					drawer: s.drawer,
					// The blanks keep a phrase's spaces: "ice cream" is "___ _____".
					hint: s.phase === "drawing" ? s.word.replace(/[a-z]/gi, "_") : "",
					// The word goes to one person until the reveal. The host knows it:
					// it picked it, as it always did.
					word: open || (seat && seat === s.drawer) ? s.word : null,
					// The three to pick from: the drawer's alone.
					choices: s.phase === "choosing" && seat && seat === s.drawer ? [...s.choices] : [],
					sets: [...s.sets],
					draw: s.draw ?? PHASES.drawing,
					turns: s.turns ?? ROUNDS_PER_PLAYER,
					guessed: [...s.guessed],
					gained: { ...s.gained },
					scores: { ...s.scores },
					chat: s.chat.map((l) => ({ ...l })),
					players: [...s.players],
				};
			},

			turn: () => [],
			bot: () => null,

			/** Places by points; everyone who played is in it, at 0 if they never scored. */
			result() {
				if (s.phase !== "gameover") return null;
				const ids = [...new Set([...s.players, ...Object.keys(s.scores)])];
				const pts = (id) => s.scores[id] ?? 0;
				const levels = [...new Set(ids.map(pts))].sort((a, b) => b - a);
				return { kind: "ffa", ranking: levels.map((p) => ids.filter((id) => pts(id) === p)), scores: Object.fromEntries(ids.map((id) => [id, pts(id)])) };
			},

			/** A player left the party: out of the rotation; a drawer gone ends the round. */
			leave({ seat }) {
				if (!s.players.includes(seat) || s.phase === "gameover") return false;
				s.players = s.players.filter((id) => id !== seat);
				if (seat === s.drawer && s.phase === "choosing") enter("drawing");
				if (seat === s.drawer && s.phase === "drawing") advance();
				return true;
			},

			/** Not a rule: the word, for the host's own page (its tests). */
			hostWord: () => s?.word ?? null,
			/** Not a rule: the words offered so far, for the host's page to keep. */
			seenWords: () => [...(s?.used ?? [])],
			/** Not a rule: the next game's sets and settings, for the host's page at the end ("Next game: … · CHANGE"). */
			nextGame() {
				const next = Array.isArray(s.next) ? { sets: s.next } : (s.next ?? {});
				return { sets: [...(next.sets ?? s.sets)], draw: next.draw ?? s.draw ?? PHASES.drawing, turns: next.turns ?? s.turns ?? ROUNDS_PER_PLAYER };
			},
			/**
			 * Not a rule: change the next game once this one is over: its sets (an
			 * array), or { sets?, draw?, turns? }. Nothing when taken, else the reason.
			 */
			setNext(change) {
				if (s.phase !== "gameover") return "only once the game is over";
				const c = Array.isArray(change) ? { sets: change } : (change ?? {});
				if (c.sets !== undefined) {
					const why = setsProblem(c.sets);
					if (why) return why;
				}
				if (c.draw !== undefined && !DRAW_MS.includes(c.draw)) return "no such drawing time";
				if (c.turns !== undefined && !TURNS.includes(c.turns)) return "no such number of turns";
				const was = this.nextGame();
				s.next = { sets: c.sets !== undefined ? cleanSets(c.sets) : was.sets, draw: c.draw ?? was.draw, turns: c.turns ?? was.turns };
			},

			// Clocks differ between phones: the heir gets the time left.
			snapshot: () => ({ ...s, deadline: 0, msLeft: Math.max(0, s.deadline - now()) }),
			restore({ snapshot }) {
				const { msLeft, ...rest } = snapshot;
				s = { ...rest, deadline: now() + (msLeft ?? 0) };
			},
		};
	}

	globalThis.drawGuessRules = { SETS, SET_IDS, SIMPLE, WORDS, PHASES, CHOICES, ROUNDS_PER_PLAYER, DRAW_MS, TURNS, cleanOpts, SCORE_BASE, SCORE_TIME_BONUS, DRAWER_BONUS, letters, cleanSets, game };
})();
