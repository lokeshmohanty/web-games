// bingo-night/bingo-night-turns-rules.js — Bingo Night's second preset, "1–25 · Take turns": the pencil-and-paper bingo.
//
// Loaded after bingo-night-rules.js (the caller preset). It holds the 1–25
// rules, `turns()`, and `bingoNight()`, the wrapper the page hands to the
// platform: the host picks a preset in the setup ("turns", the default, or
// "caller", the 75-ball game) and the wrapper runs that preset's rules.
//
// 1–25 bingo, as on paper. Every player's card is 5×5, empty. In the
// ARRANGE phase (all at once, on a clock) each writes 1, 2, 3 … into the
// cells they tap, in order, and may swap two numbers once the card is full;
// what is still empty when they are READY or the time is up is filled at
// random. In the CALL phase the players take turns to call: the caller picks
// a number not called yet (their own card has all twenty-five), and if they
// do not within the call time, the host calls one at random for them. Each
// player strikes the called numbers on their own card by hand (strikes live
// on the phone and only help their player see). A line is any of the twelve:
// five rows, five columns, two diagonals. A player who believes they have
// reached the target (one line, three or five) claims BINGO; the host checks
// the claim against the calls and the player's card, never the strikes, and a
// false claim locks that player out for LOCKOUT_MS.
//
// The game plays on for places: a good claim is placed by the call it was
// made on (claims on the same call share a place; a place is 1 + the players
// placed before it, so 1st, 1st, 3rd), and the game ends when all but one
// player has claimed, or after the 25th number.
//
// What a player may see: their own card (and, at the end, every card). The
// card is private to its player through the SDK's per-seat view; the host's
// state holds them all (casual game: the host's phone is trusted).

(() => {
	const R = globalThis.bingoNightRules;
	const { LINES, LOCKOUT_MS, SAME_MOMENT_MS, rngFrom, hashString } = R;

	const LETTERS = ["B", "I", "N", "G", "O"];

	// ------------------------------------------------------------ settings

	/** The target: how many of the twelve lines make a claim good. */
	const TARGETS = {
		1: { label: "First line", short: "1 LINE", goal: "First line" },
		3: { label: "3 lines", short: "3 LINES", goal: "3 lines" },
		5: { label: "5 lines (BINGO)", short: "5 LINES", goal: "5 lines" },
	};
	const TARGET_IDS = [1, 3, 5];
	const ARRANGES = [30, 60, 90];
	const CALLS = [10, 15, 30];
	const DEFAULTS = { target: 5, arrange: 60, call: 15 };
	const optsOf = (o) => ({
		target: TARGETS[o?.target] ? Number(o.target) : DEFAULTS.target,
		arrange: ARRANGES.includes(o?.arrange) ? o.arrange : DEFAULTS.arrange,
		call: CALLS.includes(o?.call) ? o.call : DEFAULTS.call,
	});

	// ------------------------------------------------------------ the card and its lines

	/** The lines (by index into LINES) a card completes with the numbers in `called` (a Set). */
	const calledLines = (card, called) => LINES.flatMap((l, k) => (l.every((i) => called.has(card[i])) ? [k] : []));
	const lineCount = (card, called) => calledLines(card, called).length;
	/** Lines a phone has struck: `struck(i)` says whether cell i is. */
	const struckLines = (card, struck) => LINES.filter((l) => l.every((i) => struck(i))).length;
	/** B-I-N-G-O letters crossed off for that many struck lines. */
	const lettersFor = (lines) => Math.max(0, Math.min(5, lines));
	/** Whether cell `i` of `card` may be struck: a number that has been called. */
	const canStrike = (card, called, i) => Number.isInteger(i) && i >= 0 && i < 25 && card[i] > 0 && called.has(card[i]);

	const comboCache = {};
	/** Every way to choose `k` of the twelve lines. */
	function combos(k) {
		if (comboCache[k]) return comboCache[k];
		const out = [];
		const go = (from, left, acc) => {
			if (!left) return void out.push(acc.slice());
			for (let i = from; i <= LINES.length - left; i++) {
				acc.push(i);
				go(i + 1, left - 1, acc);
				acc.pop();
			}
		};
		go(0, k, []);
		return (comboCache[k] = out);
	}
	/** The fewest cells still to be called for `target` lines on `card`, the best choice of lines. */
	function cellsNeeded(card, called, target) {
		let best = 25;
		for (const combo of combos(target)) {
			const cells = new Set();
			for (const k of combo) for (const i of LINES[k]) if (!called.has(card[i])) cells.add(i);
			if (cells.size < best) best = cells.size;
		}
		return best;
	}

	function shuffle(list, random) {
		const out = list.slice();
		for (let i = out.length - 1; i > 0; i--) {
			const j = Math.floor(random() * (i + 1));
			[out[i], out[j]] = [out[j], out[i]];
		}
		return out;
	}
	/** `card` with its empty cells (0) filled at random by the numbers not on it. */
	function fillRest(card, random) {
		const used = new Set(card);
		const left = shuffle(Array.from({ length: 25 }, (_, i) => i + 1).filter((n) => !used.has(n)), random);
		let k = 0;
		return card.map((n) => n || left[k++]);
	}

	// ------------------------------------------------------------ the bots

	const BOT_LEVELS = ["easy", "medium", "hard"];
	const botLevelOf = (l) => (BOT_LEVELS.includes(l) ? l : "medium");
	/**
	 * A bot's reactions by level. `pick` is how long (ms) it takes to pick a
	 * number on its turn. Each call a bot that has the target on its card
	 * notices with chance 1 − `miss` (else at the next call), and claims after
	 * `claim` ms (`claimSlow` with chance `claimSlowP`: a moment's distraction).
	 * Its claim is on the call it noticed, so a slow claim does not lose a
	 * place by itself; missing a call does.
	 */
	const BOT = {
		easy: { pick: [1500, 3500], miss: 0.3, claim: [1500, 4000], claimSlow: [4000, 9000], claimSlowP: 0.4 },
		medium: { pick: [900, 2200], miss: 0.08, claim: [800, 2500], claimSlow: [3000, 6000], claimSlowP: 0.15 },
		hard: { pick: [600, 1500], miss: 0, claim: [300, 1200], claimSlow: [1200, 2500], claimSlowP: 0.03 },
	};

	/**
	 * A bot's number to call, from its own card alone (no peeking at anyone's):
	 * Easy, any uncalled number; Medium, the one that serves its lines best
	 * now (each line the cell is on counts for the cells already called in
	 * it); Hard, the one that leaves the fewest cells to go to its target,
	 * then the same score with the squares, which weigh a line one cell short
	 * far above two half-done ones.
	 */
	function botPick({ card, called, target, level, random }) {
		const left = Array.from({ length: 25 }, (_, i) => i + 1).filter((n) => !called.has(n));
		if (!left.length) return null;
		if (level === "easy") return left[Math.min(left.length - 1, Math.floor(random() * left.length))];
		const have = LINES.map((l) => l.filter((i) => called.has(card[i])).length);
		const greedy = (n) => {
			const i = card.indexOf(n);
			return LINES.reduce((sum, l, k) => (l.includes(i) ? sum + (level === "hard" ? (have[k] + 1) ** 2 : have[k] + 1) : sum), 0);
		};
		const scored = left.map((n) => {
			const primary = level === "hard" ? -cellsNeeded(card, new Set([...called, n]), target) : 0;
			return { n, primary, greedy: greedy(n), tie: random() };
		});
		scored.sort((a, b) => b.primary - a.primary || b.greedy - a.greedy || a.tie - b.tie);
		return scored[0].n;
	}

	// ------------------------------------------------------------ timing

	/** After the 25th number, the longest the game waits for claims. */
	const LAST_CALL_MS = 10_000;

	// ------------------------------------------------------------ the game
	//
	// SDK v2 managed state with a fixed tick (manifest "tick"): time is the
	// ticks' `dt`, so the platform pausing the host pauses the clocks. Bots
	// act inside `tick` (their picks and claims are the host's own); `bot()`
	// gives no input.
	//
	// A person's claim is an action, `{ claim: { match, k, n } }`, as in the
	// caller preset: `k` counts that phone's claims (a resend is taken once),
	// `n` is how many numbers that phone had been shown, and the claim is
	// judged on those alone. A pick is `{ pick: { match, k, n } }`: `k` is the
	// number of calls made when the caller tapped, so a tap meant for a turn
	// that has since timed out is refused, not taken for the next turn.

	function turns({ host = () => null, random = Math.random, last = () => null } = {}) {
		let s = null;
		const between = ([a, b]) => a + random() * (b - a);
		const live = (id) => s.players.includes(id) && !s.left[id];
		const human = (id) => s.players.includes(id) && !s.bots.includes(id);
		const level = () => BOT[botLevelOf(s.botLevel)];
		const calledSet = (n = s.called.length) => new Set(s.called.slice(0, n));
		const secs = (ms) => Math.max(0, Math.ceil(ms / 1000));
		const uncalled = () => Array.from({ length: 25 }, (_, i) => i + 1).filter((n) => !s.called.includes(n));

		/** The claims as places: groups by the call each was made on, the earliest first; a place is 1 + those placed before. */
		function groups() {
			const by = new Map();
			for (const [id, c] of Object.entries(s.claims)) by.set(c.calls, [...(by.get(c.calls) ?? []), id]);
			let before = 0;
			return [...by.keys()]
				.sort((a, b) => a - b)
				.map((calls) => {
					const ids = by.get(calls).sort((a, b) => s.claims[a].at - s.claims[b].at);
					const g = { place: before + 1, calls, ids };
					before += ids.length;
					return g;
				});
		}
		const unplaced = () => s.players.filter((id) => live(id) && !s.claims[id]);

		function start() {
			s.match += 1;
			const seed = s.seed ?? (random() * 2 ** 32) >>> 0;
			const at = Math.max(0, s.players.indexOf(s.first));
			Object.assign(s, {
				phase: "arrange",
				t: 0,
				arriveEnd: s.arrangeSec * 1000,
				cards: Object.fromEntries(
					s.players.map((id) => [id, s.bots.includes(id) ? shuffle(Array.from({ length: 25 }, (_, i) => i + 1), rngFrom(hashString(`turns-card:${seed >>> 0}:${s.match}:${id}`))) : Array(25).fill(0)]),
				),
				ready: Object.fromEntries(s.bots.map((id) => [id, true])),
				order: [...s.players.slice(at), ...s.players.slice(0, at)],
				ti: -1,
				turn: null,
				turnEnd: 0,
				botPickAt: null,
				called: [],
				callers: [],
				autos: [],
				lockUntil: {},
				fouls: {},
				seen: {},
				claims: {},
				lastClaimAt: null,
				botClaim: {},
				endAt: null,
			});
			maybeGo();
		}

		/** Everyone (who is still here) ready, or the time up: on to the calls. */
		function maybeGo() {
			if (s.phase !== "arrange") return;
			if (s.players.every((id) => s.left[id] || s.ready[id]) || s.t >= s.arriveEnd) toCall();
		}
		function toCall() {
			for (const id of s.players) if (s.cards[id].includes(0)) s.cards[id] = fillRest(s.cards[id], random);
			s.phase = "call";
			nextTurn();
		}

		/** The next live seat in the rotation calls. */
		function nextTurn() {
			for (let k = 0; k < s.order.length; k++) {
				s.ti = (s.ti + 1) % s.order.length;
				if (live(s.order[s.ti])) break;
			}
			const id = s.order[s.ti];
			if (!live(id)) return end();
			s.turn = id;
			s.turnEnd = s.t + s.callSec * 1000;
			s.botPickAt = s.bots.includes(id) ? s.t + between(level().pick) : null;
		}

		function doCall(n, by, auto) {
			s.called.push(n);
			s.callers.push(by);
			s.autos.push(!!auto);
			const all = s.called.length === 25;
			// Bots strike at once, so what they have is what is called; those with the target notice it (or miss it until the next call).
			for (const id of s.bots) {
				if (!live(id) || s.claims[id] || s.botClaim[id]) continue;
				if (lineCount(s.cards[id], calledSet()) < s.target) continue;
				if (!all && random() < level().miss) continue;
				const L = level();
				s.botClaim[id] = { at: s.t + Math.round(between(random() < L.claimSlowP ? L.claimSlow : L.claim)), n: s.called.length };
			}
			if (all) {
				s.turn = null;
				s.botPickAt = null;
				s.endAt = s.t + LAST_CALL_MS;
			} else nextTurn();
		}

		/** A claim by `id`, checked against the first `n` numbers called (those its player had seen). Returns a refusal, or nothing. */
		function claim(id, n = s.called.length) {
			if ((s.lockUntil[id] ?? -Infinity) > s.t) return "wait for the lockout to end";
			if (s.claims[id]) return;
			const seen = Math.min(n, s.called.length);
			const lines = lineCount(s.cards[id], calledSet(seen));
			if (lines < s.target) {
				s.fouls[id] = (s.fouls[id] ?? 0) + 1;
				s.lockUntil[id] = s.t + LOCKOUT_MS;
				return;
			}
			s.claims[id] = { at: s.t, calls: seen, lines };
			s.lastClaimAt = s.t;
		}

		/** Whether the game is done: all but one placed and the moment for shared claims over (a bot's claim on that call still to come counts). */
		function closable() {
			if (!Object.keys(s.claims).length || unplaced().length > 1) return false;
			if (s.t < s.lastClaimAt + SAME_MOMENT_MS) return false;
			const top = Math.max(...Object.values(s.claims).map((c) => c.calls));
			return !Object.values(s.botClaim).some((b) => b.n <= top);
		}

		function end() {
			s.phase = "over";
			s.turn = null;
			s.botClaim = {};
			s.botPickAt = null;
		}

		return {
			init({ seats, seed, match, opts, first, choices, count }) {
				const prev = s;
				let saved = null;
				try {
					saved = choices ?? (prev ? (prev.next ?? { target: prev.target, arrange: prev.arrangeSec, call: prev.callSec }) : last());
				} catch {}
				const o = optsOf(saved);
				const ids = seats.map((p) => p.id);
				s = {
					match: count ?? prev?.match ?? 0, // games dealt in this run (`count`: the wrapper's, across both presets)
					phase: "setup", // "setup" | "arrange" | "call" | "over"
					seed: Number.isInteger(seed) ? seed >>> 0 : null,
					target: o.target,
					arrangeSec: o.arrange,
					callSec: o.call,
					botLevel: botLevelOf(opts?.botLevel),
					next: null,
					players: ids,
					names: Object.fromEntries(seats.map((p) => [p.id, String(p.name ?? "").slice(0, 16)])),
					bots: seats.filter((p) => p.bot && !p.local).map((p) => p.id),
					first: ids.includes(first) ? first : ids[0],
					left: {},
					cards: {}, // id → 25 numbers, 0 where still empty
					ready: {},
					t: 0,
					arriveEnd: 0,
					order: [],
					ti: -1,
					turn: null,
					turnEnd: 0,
					botPickAt: null,
					called: [],
					callers: [],
					autos: [],
					lockUntil: {},
					fouls: {},
					seen: {},
					claims: {}, // id → { at, calls, lines }
					lastClaimAt: null,
					botClaim: {}, // bot → { at, n }
					endAt: null,
				};
				if (prev && (match ?? 0) > 0) start();
			},

			apply({ action, by }) {
				const a = action ?? {};
				if ("target" in a || "arrange" in a || "call" in a) {
					if (s.phase !== "setup") return "the game has started";
					if (by !== host()) return "only the host sets up";
					if ("target" in a && !TARGETS[a.target]) return "no such target";
					if ("arrange" in a && !ARRANGES.includes(a.arrange)) return "no such arrange time";
					if ("call" in a && !CALLS.includes(a.call)) return "no such call time";
					if ("target" in a) s.target = Number(a.target);
					if ("arrange" in a) s.arrangeSec = a.arrange;
					if ("call" in a) s.callSec = a.call;
					return;
				}
				if (a.start) {
					if (by !== host()) return "only the host deals";
					if (s.phase !== "setup") return "a game is on";
					start();
					return;
				}
				if ("place" in a || a.undo || a.clear || a.fill || "swap" in a || a.ready) {
					if (s.phase !== "arrange") return "not arranging";
					if (!human(by)) return "not playing";
					if (s.left[by]) return "you left this game";
					if (s.ready[by]) return "you are ready";
					const card = s.cards[by];
					const filled = card.filter(Boolean).length;
					if ("place" in a) {
						if (!Number.isInteger(a.place) || a.place < 0 || a.place > 24) return "no such cell";
						if (card[a.place]) return "that cell has a number";
						if (filled >= 25) return "the card is full";
						card[a.place] = filled + 1;
					} else if (a.undo) {
						if (filled) card[card.indexOf(filled)] = 0;
					} else if (a.clear) {
						s.cards[by] = Array(25).fill(0);
					} else if (a.fill) {
						s.cards[by] = fillRest(card, random);
					} else if ("swap" in a) {
						const [i, j] = Array.isArray(a.swap) ? a.swap : [];
						if (filled < 25) return "fill the card first";
						if (![i, j].every((x) => Number.isInteger(x) && x >= 0 && x < 25) || i === j) return "no such cells";
						[card[i], card[j]] = [card[j], card[i]];
					} else {
						s.cards[by] = fillRest(card, random);
						s.ready[by] = true;
						maybeGo();
					}
					return;
				}
				if (a.pick) {
					const { match, k, n } = a.pick;
					if (s.phase !== "call" || match !== s.match) return "that game is over";
					if (by !== s.turn || !human(by) || s.left[by]) return "not your call";
					if (k !== s.called.length) return "that turn is over";
					if (!Number.isInteger(n) || n < 1 || n > 25 || s.called.includes(n)) return "pick a number not yet called";
					doCall(n, by, false);
					return;
				}
				if (a.claim) {
					const { match, k, n } = a.claim;
					if (s.phase !== "call" || match !== s.match) return "that game is over";
					if (!human(by)) return "not playing";
					if (s.left[by]) return "you left this game";
					if (!Number.isInteger(k) || k < 1) return "no such claim";
					if (!Number.isInteger(n) || n < 0) return "no such claim";
					if (k <= (s.seen[by] ?? 0)) return;
					s.seen[by] = k;
					return claim(by, n);
				}
				return "unknown move";
			},

			tick({ dt }) {
				if (s.phase !== "arrange" && s.phase !== "call") return;
				s.t += Math.max(0, Math.min(1, Number(dt) || 0)) * 1000;
				if (s.phase === "arrange") return maybeGo();
				for (const id of s.bots) {
					const b = s.botClaim[id];
					if (!b) continue;
					if (!live(id)) delete s.botClaim[id];
					else if (b.at <= s.t) {
						delete s.botClaim[id];
						claim(id, b.n);
					}
				}
				if (closable()) return end();
				if (s.called.length < 25) {
					if (s.t >= s.turnEnd) {
						const left = uncalled();
						doCall(left[Math.min(left.length - 1, Math.floor(random() * left.length))], s.turn, true);
					} else if (s.botPickAt != null && s.t >= s.botPickAt && live(s.turn)) {
						doCall(botPick({ card: s.cards[s.turn], called: calledSet(), target: s.target, level: botLevelOf(s.botLevel), random }), s.turn, false);
					}
				} else if (s.endAt != null && s.t >= s.endAt) end();
			},

			/**
			 * What `seat` sees: its own card, the numbers called and by whom, who
			 * is ready, who has claimed (the winners' board), who is locked out
			 * or gone. Other cards only once the game is over, with their lines.
			 */
			view({ seat }) {
				const mine = seat != null && human(seat);
				const over = s.phase === "over";
				const locked = {};
				for (const [id, until] of Object.entries(s.lockUntil)) if (until > s.t) locked[id] = true;
				const gs = groups();
				const timer =
					s.phase === "arrange" ? { kind: "arrange", total: s.arrangeSec, left: secs(s.arriveEnd - s.t) }
					: s.phase === "call" && s.turn ? { kind: "turn", total: s.callSec, left: secs(Math.min(s.callSec * 1000, s.turnEnd - s.t)) }
					: { kind: null, total: 0, left: 0 };
				return {
					match: s.match,
					phase: s.phase,
					target: s.target,
					arrange: s.arrangeSec,
					call: s.callSec,
					timer,
					players: s.players.slice(),
					left: { ...s.left },
					ready: { ...s.ready },
					fouls: { ...s.fouls },
					locked,
					called: s.called.slice(),
					callers: s.callers.slice(),
					autos: s.autos.slice(),
					caller: s.phase === "call" ? s.turn : null,
					board: gs.flatMap((g) => g.ids.map((id) => ({ id, place: g.place, calls: g.calls }))),
					claimed: Object.fromEntries(Object.entries(s.claims).map(([id, c]) => [id, c.calls])),
					closing: s.phase === "call" && Object.keys(s.claims).length > 0 && unplaced().length <= 1,
					lastCall: s.phase === "call" && s.called.length === 25,
					you: mine ? seat : null,
					card: mine && s.cards[seat] ? s.cards[seat].slice() : null,
					seen: mine ? (s.seen[seat] ?? 0) : 0,
					winners: over ? (gs[0]?.ids.slice() ?? []) : [],
					reveal: over ? Object.fromEntries(s.players.map((id) => [id, { card: s.cards[id].slice(), lines: calledLines(s.cards[id], calledSet()) }])) : {},
				};
			},

			turn: () => [],
			bot: () => null,

			/**
			 * Ranked by the call each good claim was made on (claims on one call
			 * share a place), then those who never claimed (sharing last place),
			 * then those who left. Always "ffa", never with scores.
			 */
			result() {
				if (s.phase !== "over") return null;
				const gs = groups();
				const claimed = gs.flatMap((g) => g.ids);
				const rest = s.players.filter((id) => !claimed.includes(id) && !s.left[id]);
				const gone = s.players.filter((id) => !claimed.includes(id) && s.left[id]);
				let ranking;
				if (gs.length) ranking = [...gs.map((g) => g.ids.slice()), rest, gone].filter((p) => p.length);
				else if (s.players.length === 1) ranking = [[], s.players.slice()];
				else if (rest.length && gone.length) ranking = [rest, gone];
				else ranking = [s.players.slice()];
				const placeOf = Object.fromEntries(gs.flatMap((g) => g.ids.map((id) => [id, g.place])));
				const lastPlace = claimed.length + 1;
				const first = gs[0];
				const facts = { preset: "turns", target: s.target, goal: TARGETS[s.target].goal, arrange: s.arrangeSec, call: s.callSec };
				const seatFacts = Object.fromEntries(
					s.players.map((id) => [
						id,
						{
							won: placeOf[id] === 1,
							place: placeOf[id] ?? lastPlace,
							fouls: s.fouls[id] ?? 0,
							...(s.claims[id] ? { calls: s.claims[id].calls, shared: gs.find((g) => g.ids.includes(id)).ids.length > 1 } : {}),
						},
					]),
				);
				const nm = (id) => s.names[id] || "Player";
				const details = [
					{ label: "Target", value: TARGETS[s.target].label },
					{ label: "Times", value: `${s.arrangeSec} s to arrange, ${s.callSec} s a call` },
					{ label: "Numbers called", value: `${s.called.length} of 25` },
				];
				if (first) details.push({ label: "First", value: `${first.ids.map(nm).join(" & ")}, call ${first.calls}`.slice(0, 40) });
				for (const g of gs.slice(1, 3)) details.push({ label: `Place ${g.place}`, value: `${g.ids.map(nm).join(" & ")}, call ${g.calls}`.slice(0, 40) });
				const fouled = s.players.filter((id) => s.fouls[id]).map((id) => `${nm(id)} ×${s.fouls[id]}`);
				if (fouled.length) details.push({ label: "False calls", value: fouled.join(", ").slice(0, 40) });
				const title = !gs.length ? "NO BINGO" : s.players.length === 1 ? `BINGO IN ${first.calls} CALLS` : null;
				return { kind: "ffa", ranking, facts, seatFacts, details, ...(title ? { title } : {}) };
			},

			// The clocks run on the host's ticks only, so an heir carries on with
			// what the turn had left (the host did not tick while it was gone).
			snapshot: () => JSON.parse(JSON.stringify(s)),
			restore({ snapshot }) {
				s = JSON.parse(JSON.stringify(snapshot));
				s.left ??= {};
			},

			/** A player left for good: its card is out of play and its turns are skipped; it is placed last. Nobody left ends it. */
			leave({ seat }) {
				if (!s.players.includes(seat) || s.left[seat]) return false;
				s.left = { ...s.left, [seat]: true };
				if (s.phase === "arrange" || s.phase === "call") {
					if (s.players.every((id) => s.left[id])) end();
					else if (s.phase === "arrange") maybeGo();
					else if (s.turn === seat && s.called.length < 25) nextTurn();
				}
				return true;
			},

			/** Not a rule: this game's choices as they stand (for the wrapper). */
			choices: () => ({ target: s.target, arrange: s.arrangeSec, call: s.callSec }),
		};
	}

	// ------------------------------------------------------------ the two presets

	const PRESETS = {
		turns: { label: "1–25 · Take turns", short: "1–25", hint: "Write 1 to 25 on your card, take turns calling, strike by hand" },
		caller: { label: "Caller · 75-ball", short: "75-BALL", hint: "The caller draws balls, you daub your card" },
	};
	const PRESET_IDS = Object.keys(PRESETS);
	const DEFAULT_PRESET = "turns";

	/**
	 * What the platform runs: the host picks a preset in the setup, then that
	 * preset's settings; the wrapper runs the chosen preset's rules and keeps
	 * both presets' settings (the other's come back if the host switches). The
	 * setup shows only before the first game: PLAY AGAIN deals at once on the
	 * same choices, or those picked at the end ("Next game: … · CHANGE").
	 */
	function bingoNight({ host = () => null, random = Math.random, last = () => null } = {}) {
		const caller = R.bingo({ host, random });
		const turn = turns({ host, random });
		let w = null; // { preset, now: { caller, turns }, next }
		const engine = () => (w.preset === "caller" ? caller : turn);
		const phase = () => engine().view({ seat: null }).phase;

		/** Choices (flat, as the phone stores them, or nested) as the wrapper holds them; anything unknown is the default. */
		function normal(o) {
			const c = o?.caller ?? o ?? {};
			const t = o?.turns ?? o ?? {};
			return {
				preset: PRESETS[o?.preset] ? o.preset : DEFAULT_PRESET,
				caller: { speed: R.SPEEDS[c.speed] ? c.speed : "normal", pattern: R.PATTERNS[c.pattern] ? c.pattern : "line" },
				turns: optsOf(t),
			};
		}
		const flat = (c) => ({ preset: c.preset, ...c.caller, ...c.turns });

		return {
			init({ seats, seed, match, opts, first }) {
				const prev = w;
				let saved = null;
				try {
					saved = prev ? (prev.next ?? { preset: prev.preset, ...prev.now }) : last();
				} catch {}
				const c = normal(saved);
				// One count of games dealt across both presets, so a view's `match` only ever rises.
				const base = prev?.count ?? 0;
				w = { preset: c.preset, count: base + (prev && (match ?? 0) > 0 ? 1 : 0), now: { caller: c.caller, turns: c.turns }, next: null };
				// Only the chosen preset deals on a PLAY AGAIN; the other waits in its setup.
				const go = (name, eng, choices) => eng.init({ seats, seed, match: w.preset === name ? match : 0, opts, first, choices, count: w.preset === name ? base : w.count });
				go("caller", caller, c.caller);
				go("turns", turn, c.turns);
			},

			apply({ action, by }) {
				const a = action ?? {};
				if ("preset" in a) {
					if (phase() !== "setup") return "the game has started";
					if (by !== host()) return "only the host sets up";
					if (!PRESETS[a.preset]) return "no such game";
					w.preset = a.preset;
					return;
				}
				const out = engine().apply({ action, by });
				if (out === undefined && phase() === "setup") w.now = { caller: caller.choices(), turns: turn.choices() };
				// The first game of a run is dealt by `start`, not by an init: count it.
				if (out === undefined && a.start) w.count += 1;
				return out;
			},

			tick: (o) => engine().tick(o),

			view({ seat }) {
				const v = engine().view({ seat });
				return { ...v, preset: w.preset, choices: { preset: w.preset, caller: { ...w.now.caller }, turns: { ...w.now.turns } } };
			},

			turn: () => [],
			bot: () => null,

			result() {
				const r = engine().result();
				return r ? { ...r, facts: { preset: w.preset, ...r.facts } } : null;
			},

			snapshot: () => JSON.parse(JSON.stringify({ w, caller: caller.snapshot(), turns: turn.snapshot() })),
			restore({ snapshot }) {
				const o = JSON.parse(JSON.stringify(snapshot));
				if (!o.w) {
					// A host from before the presets (mixed-version deploy): its snapshot is the bare caller state.
					caller.restore({ snapshot: o });
					w = { preset: "caller", count: o.match ?? 0, now: { caller: caller.choices(), turns: { ...DEFAULTS } }, next: null };
					turn.init({ seats: o.players.map((id) => ({ id, name: o.names?.[id], bot: o.bots.includes(id) })), seed: o.seed, match: 0, opts: { botLevel: o.botLevel }, count: w.count, choices: w.now.turns });
					return;
				}
				w = o.w;
				caller.restore({ snapshot: o.caller });
				turn.restore({ snapshot: o.turns });
			},

			leave: (o) => {
				const a = caller.leave(o);
				const b = turn.leave(o);
				return a || b;
			},

			/** Not a rule: the next game's choices (preset and both presets' settings) for the host's page ("Next game: … · CHANGE"). */
			nextGame: () => flat(normal(w.next ?? { preset: w.preset, ...w.now })),
			/** Not a rule: pick the next game's choices once this one is over; PLAY AGAIN deals with them. */
			setNext(change = {}) {
				if (phase() !== "over") return "only once the game is over";
				const { preset, speed, pattern, target, arrange, call } = change;
				if (preset != null && !PRESETS[preset]) return "no such game";
				if (speed != null && !R.SPEEDS[speed]) return "no such speed";
				if (pattern != null && !R.PATTERNS[pattern]) return "no such pattern";
				if (target != null && !TARGETS[target]) return "no such target";
				if (arrange != null && !ARRANGES.includes(arrange)) return "no such arrange time";
				if (call != null && !CALLS.includes(call)) return "no such call time";
				const n = flat(normal(w.next ?? { preset: w.preset, ...w.now }));
				const picked = Object.fromEntries(Object.entries({ preset, speed, pattern, target, arrange, call }).filter(([, x]) => x != null));
				w.next = normal({ ...n, ...picked });
			},
		};
	}

	globalThis.bingoNightTurns = {
		LETTERS, LINES, TARGETS, TARGET_IDS, ARRANGES, CALLS, DEFAULTS, PRESETS, PRESET_IDS, LAST_CALL_MS,
		calledLines, lineCount, struckLines, lettersFor, canStrike, cellsNeeded, fillRest, botPick, turns, bingoNight,
	};
})();
