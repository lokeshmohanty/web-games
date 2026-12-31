// stack-up/stack-up-rules.js — Stack Up's rules: the slide, the seeded
// spawns, the bot, the race.
//
// No document here and no platform: stack-up.js (the page) hands `race()` to
// the platform as SDK v2 managed rules, and test-stack-up.mjs loads this file
// alone to check the slide and to play races in Node.

(() => {
	// ------------------------------------------------------------ the board
	//
	// A board is an array of size × size numbers, row by row: 0 for an empty
	// spot, else the height of the stack of chips there (1, 2, 3 …). Swipe and
	// every stack slides that way as far as it goes; two stacks of the same
	// height that meet become one stack a chip taller. A stack made by a merge
	// does not merge again in the same swipe. Then one new stack lands on an
	// empty spot.

	const DIRS = ["up", "down", "left", "right"];
	const SIZES = [4, 5];

	/** A seeded generator (mulberry32): the same spawns on every phone. */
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

	/** Each line's cells toward `dir`, the cell against the wall first. */
	const LINES = {};
	function lines(size, dir) {
		const key = `${size}:${dir}`;
		if (LINES[key]) return LINES[key];
		const out = [];
		for (let a = 0; a < size; a++) {
			const line = [];
			for (let b = 0; b < size; b++) {
				if (dir === "left") line.push(a * size + b);
				else if (dir === "right") line.push(a * size + (size - 1 - b));
				else if (dir === "up") line.push(b * size + a);
				else line.push((size - 1 - b) * size + a);
			}
			out.push(line);
		}
		return (LINES[key] = out);
	}

	/** Points for a merge that makes a stack of `height`: it doubles with every chip. */
	const pointsFor = (height) => 2 ** height;

	/**
	 * Slide every stack toward `dir`. Returns the new board, whether anything
	 * moved, the points gained, and `steps`: where each stack went
	 * ({ from, to, height, merged }), for the page to animate — two steps with
	 * the same `to` and `merged` became one stack of height + 1 there.
	 */
	function slide(board, size, dir) {
		const out = Array(board.length).fill(0);
		const steps = [];
		const merges = [];
		let gained = 0;
		let moved = false;
		for (const line of lines(size, dir)) {
			let w = 0; // the next free cell in this line
			let open = null; // the step that put the last stack down, while it may still merge
			for (const from of line) {
				const h = board[from];
				if (!h) continue;
				if (open && out[open.to] === h) {
					// It lands on a stack of its own height: one stack a chip taller.
					out[open.to] = h + 1;
					open.merged = true;
					steps.push({ from, to: open.to, height: h, merged: true });
					merges.push({ at: open.to, height: h + 1 });
					gained += pointsFor(h + 1);
					moved = true;
					open = null; // made this swipe: it merges no more
				} else {
					const to = line[w++];
					out[to] = h;
					open = { from, to, height: h, merged: false };
					steps.push(open);
					if (to !== from) moved = true;
				}
			}
		}
		return { board: out, moved, gained, steps, merges };
	}

	/** Can any swipe move anything? */
	function canMove(board, size) {
		for (let i = 0; i < board.length; i++) {
			if (!board[i]) return true;
			const c = i % size;
			if (c + 1 < size && board[i + 1] === board[i]) return true;
			if (i + size < board.length && board[i + size] === board[i]) return true;
		}
		return false;
	}

	const tallest = (board) => board.reduce((m, h) => (h > m ? h : m), 0);

	/** One spawn in ten is a stack of two; the rest are single chips. */
	const TWO = 0.1;

	/**
	 * The k-th stack to land, from the race's seed alone: its height, and a
	 * draw that picks one of the board's empty spots (in reading order). The
	 * draws are the same on every phone whatever its board, so the race is
	 * fair even though the boards differ.
	 */
	function spawnFor(seed, k, board) {
		const empty = [];
		for (let i = 0; i < board.length; i++) if (!board[i]) empty.push(i);
		if (!empty.length) return null;
		const rng = rngFrom(hashString(`stack-up:${seed >>> 0}:${k}`));
		const height = rng() < TWO ? 2 : 1;
		return { at: empty[Math.floor(rng() * empty.length)], height };
	}

	/** A fresh board for this seed: two stacks, spawns 0 and 1. */
	function newGame(seed, size) {
		const board = Array(size * size).fill(0);
		let k = 0;
		for (; k < 2; k++) {
			const s = spawnFor(seed, k, board);
			board[s.at] = s.height;
		}
		return { seed: seed >>> 0, size, board, k, score: 0, moves: 0, best: tallest(board), stuck: false };
	}

	/**
	 * Swipe `dir` on `game`. Null when nothing would move (not a move: no
	 * spawn, nothing counted). Otherwise the game after it, the slide and
	 * the spawn — a new object; `game` is left as it was.
	 */
	function play(game, dir) {
		const s = slide(game.board, game.size, dir);
		if (!s.moved) return null;
		const board = s.board.slice();
		const spawn = spawnFor(game.seed, game.k, board);
		if (spawn) board[spawn.at] = spawn.height;
		const next = {
			...game,
			board,
			k: game.k + 1,
			score: game.score + s.gained,
			moves: game.moves + 1,
			best: Math.max(game.best, tallest(board)),
		};
		next.stuck = !canMove(board, game.size);
		return { game: next, slide: s, spawn };
	}

	const legalMoves = (board, size) => DIRS.filter((d) => slide(board, size, d).moved);

	// ------------------------------------------------------------ the bot
	//
	// A cheap two-ply search: each legal swipe, then the average over where a
	// single chip could land of the best swipe after it, scored by a board
	// heuristic (empty spots, rows and columns that rise toward a corner,
	// neighbours of close height, the tallest stack in a corner). A little
	// noise keeps two bots on one seed apart and keeps them beatable.

	function evaluate(board, size) {
		let empty = 0;
		let smooth = 0;
		let mono = 0;
		let max = 0;
		for (let i = 0; i < board.length; i++) {
			const h = board[i];
			if (!h) {
				empty++;
				continue;
			}
			if (h > max) max = h;
			const c = i % size;
			if (c + 1 < size && board[i + 1]) smooth -= Math.abs(h - board[i + 1]);
			if (i + size < board.length && board[i + size]) smooth -= Math.abs(h - board[i + size]);
		}
		for (const dir of ["left", "up"]) {
			for (const line of lines(size, dir)) {
				let up = 0;
				let down = 0;
				for (let j = 1; j < line.length; j++) {
					const a = board[line[j - 1]];
					const b = board[line[j]];
					if (a > b) down += a - b;
					else up += b - a;
				}
				mono -= Math.min(up, down);
			}
		}
		const n = size - 1;
		const corners = [0, n, n * size, n * size + n];
		const cornered = corners.some((i) => board[i] === max) ? max : 0;
		return empty * 2.7 + mono * 1.0 + smooth * 0.1 + cornered * 1.0;
	}

	/**
	 * The bot's swipe for this board (null only when no swipe moves anything).
	 * `noise` shakes each choice (a slip, when the best two are close) and
	 * `sample` is how many spots a chip might land on it weighs per swipe:
	 * the bot level's dials (BOT, below).
	 */
	function chooseMove(board, size, random = Math.random, noise = 0.6, sample = 6) {
		let best = null;
		let bestScore = -Infinity;
		for (const dir of DIRS) {
			const s = slide(board, size, dir);
			if (!s.moved) continue;
			const after = s.board;
			const empty = [];
			for (let i = 0; i < after.length; i++) if (!after[i]) empty.push(i);
			// Where a chip could land: every spot on a crowded board, a sample on an open one.
			const spots = empty.length <= sample ? empty : empty.filter((_, j) => j % Math.ceil(empty.length / sample) === 0);
			let total = 0;
			for (const at of spots) {
				const b = after.slice();
				b[at] = 1;
				let reply = -Infinity;
				for (const d2 of DIRS) {
					const s2 = slide(b, size, d2);
					if (s2.moved) reply = Math.max(reply, evaluate(s2.board, size) + s2.gained * 0.002);
				}
				total += reply === -Infinity ? -50 : reply;
			}
			const score = (spots.length ? total / spots.length : evaluate(after, size)) + s.gained * 0.002 + random() * noise;
			if (score > bestScore) {
				bestScore = score;
				best = dir;
			}
		}
		return best;
	}

	/**
	 * A hurried bot's swipe: one ply, greedy on the same heuristic, a few
	 * microseconds. Used only once every person is stuck (race() below),
	 * when thousands of swipes must fit in a poll.
	 */
	function quickMove(board, size, random = Math.random, noise = 0.3) {
		let best = null;
		let bestScore = -Infinity;
		for (const dir of DIRS) {
			const s = slide(board, size, dir);
			if (!s.moved) continue;
			const score = evaluate(s.board, size) + s.gained * 0.002 + random() * noise;
			if (score > bestScore) {
				bestScore = score;
				best = dir;
			}
		}
		return best;
	}

	// ------------------------------------------------------------ the race
	//
	// SDK v2 managed state. The host deals a seed and every phone plays its
	// own board from it: the k-th stack to land is the same for everyone.
	// The only traffic during a race is each phone's score and tallest stack
	// going to the host, and the standings coming back. Nobody's board
	// leaves their phone.
	//
	// Bots play real boards from the same seed, on the host, at a person's
	// pace: the platform polls the bot `turn()` names, and `apply` moves every
	// bot whose swipe is due. Once every person at the table is stuck the
	// bots hurry: they play out the time they had left (or, until stuck, the
	// rest of their game) with a quick greedy swipe, round-robin, at most
	// HURRY_BUDGET_MS of the host's time per poll (a task over 50 ms freezes
	// a phone), and the race ends at most HURRY_CAP_MS after the last person
	// got stuck, the bots ranked as they stand (review of 2026-12-12: a 5×5
	// race until stuck took 7k–20k swipes, minutes of waiting).

	/**
	 * Game lengths (Lokesh, 2026-12-13): 1, 3, 5 or 10 minutes, or no limit —
	 * play ends only when the boards are out of moves. "stuck" was the old id
	 * of no limit ("until everyone is stuck"): a phone's kept settings may say it.
	 */
	const LENGTHS = { 1: 60_000, 3: 180_000, 5: 300_000, 10: 600_000, none: 0 };
	const LENGTH_IDS = ["1", "3", "5", "10", "none"];
	const lengthId = (x) => (x === "stuck" ? "none" : x);
	/**
	 * The modes (Lokesh, 2026-12-13), picked by the host before the first game:
	 * TURNS, one shared board swiped in turn, the default with two or more
	 * players; RACE, a board each on the same chips. Alone it is neither: one
	 * board, one player. People sharing one phone can only take turns.
	 */
	const MODES = ["turns", "race"];
	/**
	 * The challenges (shared/modes.js), a second pick beside turns / race:
	 * normal; zen, one person and no bots, no clock and no failing (it is solved
	 * on the target stack and never "failed"); sprint, a stack of SPRINT_TARGET
	 * in one minute, alone or at a table. A day's chips are always normal.
	 * Named `twist` here because `mode` already means turns / race, and `facts.mode`
	 * is the challenge (`facts.how` says alone, race or turns).
	 */
	const TWISTS = ["normal", "zen", "sprint"];
	const SPRINT_LENGTH = "1";
	const SPRINT_TARGET = 6;
	/** shared/modes.js, loaded ahead of this file by the page (and by the tests). */
	const arcadeModes = () => globalThis.arcadeModes;
	/** The target stack: the first to build one wins at once. 0: none, the score decides. */
	const TARGETS = [8, 9, 10, 11, 0];
	const DEFAULTS = { size: 4, length: "3", target: 9, mode: "turns" };
	/** A bot swipes every 0.55–1.25 s, a quick person's pace. */
	const BOT_MS = [550, 1250];
	/**
	 * The bot level (the platform's Easy / Medium / Hard, one for the game):
	 * `noise` shakes each choice, so Easy now and then swipes a worse way
	 * (a person's slip, never a blunder into a stuck corner on purpose),
	 * `sample` is how many landing spots its lookahead weighs, `pace` times its
	 * swipe, and `quick` is the noise of the hurried one-ply swipe.
	 */
	const BOT_LEVELS = ["easy", "medium", "hard"];
	const botLevelOf = (l) => (BOT_LEVELS.includes(l) ? l : "medium");
	const BOT = {
		easy: { noise: 4, sample: 2, pace: 1.5, quick: 2 },
		medium: { noise: 0.6, sample: 6, pace: 1, quick: 0.3 },
		hard: { noise: 0.05, sample: 10, pace: 0.7, quick: 0.05 },
	};
	/** Once every person is stuck: the host's time a poll may spend on bot swipes, and the longest the race goes on. */
	const HURRY_BUDGET_MS = 20;
	const HURRY_CAP_MS = 10_000;
	/** A heir's clock may be off by a quiet spell before the handover; never by more than this. */
	const QUIET_MAX_MS = 10 * 60_000;
	const perf = () => (globalThis.performance?.now ? globalThis.performance.now() : Date.now());
	/** A phone's clock may run a little ahead of the host's: its "time's up" is taken this early. */
	const GRACE_MS = 1500;

	const lengthLabel = (id) => (lengthId(id) === "none" ? "no limit" : `${id} min`);
	const targetLabel = (t) => (t ? `stack of ${t}` : "no target");
	const modeLabel = (m) => (m === "race" ? "race" : m === "alone" ? "alone" : "turns");
	// A challenge runs on its own length and target (`picked` keeps the host's, which the next game starts from).
	const settingsOf = (x) => {
		const length = x?.picked?.length ?? x?.length;
		const target = x?.picked?.target ?? x?.target;
		return {
			size: SIZES.includes(x?.size) ? x.size : DEFAULTS.size,
			length: LENGTH_IDS.includes(lengthId(length)) ? lengthId(length) : DEFAULTS.length,
			target: TARGETS.includes(target) ? target : DEFAULTS.target,
			mode: MODES.includes(x?.mode) ? x.mode : DEFAULTS.mode,
			twist: TWISTS.includes(x?.twist) ? x.twist : "normal",
		};
	};
	/** Kept settings a card's tap can go straight in on (a mode is optional: settings kept before modes had none). */
	const validSettings = (x) =>
		!!x && SIZES.includes(x.size) && LENGTH_IDS.includes(lengthId(x.length)) && TARGETS.includes(x.target) && (x.mode == null || MODES.includes(x.mode));

	/** "2026-12-12", in the player's own time zone. */
	const today = (now = new Date()) =>
		`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
	/** Today's race: the same spawns for everyone that day on that board. */
	const dailySeed = (date, size) => hashString(`stack-up:daily:${date}:${size}`);

	const clock = (ms) => {
		const s = Math.max(0, Math.ceil(ms / 1000));
		return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
	};

	/**
	 * Places at the end: whoever built the target first alone at the top,
	 * then everybody by score, ties sharing a place.
	 */
	function standings(players, progress, winner) {
		const rest = players.filter((id) => id !== winner);
		const score = (id) => progress[id]?.score ?? 0;
		const scores = [...new Set(rest.map(score))].sort((a, b) => b - a);
		const places = scores.map((v) => rest.filter((id) => score(id) === v));
		return winner ? [[winner], ...places] : places;
	}

	/** Every seat id in `x` (keys and values, however deep) through `map`: a kept game's seats onto today's. */
	function remap(x, map) {
		if (typeof x === "string") return map.has(x) ? map.get(x) : x;
		if (Array.isArray(x)) return x.map((v) => remap(v, map));
		if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([k, v]) => [map.has(k) ? map.get(k) : k, remap(v, map)]));
		return x;
	}

	/**
	 * The game as managed rules: a race, a game of turns, or one board alone.
	 * `host()` names the party's host (the only one who sets up), `now()` is
	 * the host's clock in ms, `last()` the host's phone's last settings,
	 * `kept()` the game this phone was playing alone when it was left
	 * (`{ snap }`, a snapshot; null for none), `wall()` the wall clock a
	 * snapshot is stamped with (the heir adds the time since: phones' wall
	 * clocks agree where their uptime clocks do not); tests pass their own.
	 */
	function race({ host = () => null, now = () => Date.now(), random = Math.random, last = () => null, kept = () => null, wall = () => Date.now() } = {}) {
		let s = null;
		const nextDue = (from) => from + (BOT_MS[0] + random() * (BOT_MS[1] - BOT_MS[0])) * BOT[botLevelOf(s.botLevel)].pace;
		const people = () => s.players.filter((id) => !s.bots.includes(id));
		const done = (id) => !!(s.progress[id]?.stuck || s.left[id]);
		const endAt = () => (s.ms ? s.startedAt + s.ms : Infinity);
		const turns = () => s.how === "turns";

		function finish(end) {
			s.phase = "over";
			s.end = end;
			s.hurry = false;
			s.hurrySince = null;
			s.turn = null;
		}

		/** The next player round the table after `id` who is still here (turns). */
		function nextAfter(id, list = s.players, gone = s.left) {
			const n = list.length;
			const at = list.indexOf(id);
			for (let k = 1; k <= n; k++) {
				const next = list[(at + k) % n];
				if (!gone[next]) return next;
			}
			return null;
		}

		/** Has the race ended: the clock, or everyone stuck? Else, should the bots hurry? */
		function settle() {
			if (s.phase !== "play") return;
			if (now() >= endAt()) return finish("time");
			if (turns()) return;
			if (s.players.every(done)) return finish("stuck");
			const ppl = people();
			s.hurry = ppl.length > 0 && ppl.every(done) && s.bots.some((id) => !done(id));
			if (!s.hurry) s.hurrySince = null;
			else if (s.hurrySince == null) s.hurrySince = now();
		}

		function reached(id) {
			const p = s.progress[id];
			if (s.target && !s.winner && p.best >= s.target) {
				s.winner = id;
				finish("target");
				return true;
			}
			return false;
		}

		function deal(how) {
			// The challenge this game runs in: a day's chips are normal; zen only for one person alone.
			if (s.picked) Object.assign(s, s.picked);
			const run = arcadeModes().modeFor(s.twist, { daily: how === "daily", seats: s.seated === 1 && !s.locals.length ? 1 : 2, offered: TWISTS });
			s.picked = run === "normal" ? null : { length: s.length, target: s.target };
			s.run = run;
			if (run === "zen") s.length = "none";
			if (run === "sprint") Object.assign(s, { length: SPRINT_LENGTH, target: SPRINT_TARGET });
			const date = today(new Date(now()));
			s.daily = how === "daily" ? date : null;
			s.seed = how === "daily" ? dailySeed(date, s.size) : hashString(`stack-up:${s.baseSeed}:${s.match}:${(random() * 2 ** 32) >>> 0}`);
			const fresh = newGame(s.seed, s.size);
			// Alone is one seat from the start (a friend who left during the setup keeps it a race).
			// People sharing a phone can only take turns.
			const mode = s.seated === 1 ? "alone" : s.locals.length || s.mode === "turns" ? "turns" : "race";
			Object.assign(s, {
				match: s.match + 1,
				phase: "play",
				how: mode,
				winner: null,
				end: null,
				hurry: false,
				hurrySince: null, // the host's clock when the last person got stuck
				rr: 0, // the bot a hurried poll starts with (round-robin)
				race: (random() * 2 ** 32) >>> 0, // this race, apart from any other on the same seed (a phone's saved board)
				next: null,
				// Turns: each player's own score and the tallest stack their own swipes built.
				progress: Object.fromEntries(s.players.map((id) => [id, { score: 0, best: mode === "turns" ? 0 : fresh.best, moves: 0, stuck: false }])),
				games: mode === "turns" ? {} : Object.fromEntries(s.bots.map((id) => [id, newGame(s.seed, s.size)])),
				board: mode === "turns" ? fresh : null, // the one shared board (turns)
				n: 0, // swipes on it
				last: null, // the last swipe on it: { by, dir, gained, top, n }
				turn: null,
				ms: LENGTHS[s.length],
				startedAt: now(),
			});
			s.due = mode === "turns" ? {} : Object.fromEntries(s.bots.map((id) => [id, nextDue(s.startedAt)]));
			if (mode === "turns") s.turn = s.left[s.opener] ? nextAfter(s.opener) : s.opener;
		}

		/** One bot swipe: its own board, from the same seed. */
		function botSwipe(id, quick = false) {
			const g = s.games[id];
			const L = BOT[botLevelOf(s.botLevel)];
			const dir = quick ? quickMove(g.board, g.size, random, L.quick) : chooseMove(g.board, g.size, random, L.noise, L.sample);
			const out = dir && play(g, dir);
			if (!out) {
				s.progress[id] = { ...s.progress[id], stuck: true };
				g.stuck = true;
				return;
			}
			s.games[id] = out.game;
			s.progress[id] = { score: out.game.score, best: out.game.best, moves: out.game.moves, stuck: out.game.stuck };
		}

		/**
		 * A swipe on the shared board by the player on turn (turns). A swipe that
		 * moves nothing is refused: no new stack, and it is still their turn.
		 */
		function swipeShared(dir, by) {
			if (by !== s.turn) return "not your turn";
			if (!DIRS.includes(dir)) return "no such way";
			if (now() >= endAt()) return finish("time");
			const out = play(s.board, dir);
			if (!out) return "nothing moves that way";
			const top = Math.max(0, ...out.slide.merges.map((m) => m.height));
			const p = s.progress[by] ?? { score: 0, best: 0, moves: 0, stuck: false };
			s.board = out.game;
			s.n += 1;
			s.progress[by] = { ...p, score: p.score + out.slide.gained, best: Math.max(p.best, top), moves: p.moves + 1 };
			s.last = { by, dir, gained: out.slide.gained, top, n: s.n };
			if (reached(by)) return;
			if (out.game.stuck) return finish("stuck");
			s.turn = nextAfter(by);
			if (!s.turn) finish("empty");
		}

		/** The clock from durations (a snapshot's): `quiet` is time to add for a spell nobody played. */
		function load(snapshot, quiet) {
			const t = now();
			s = JSON.parse(JSON.stringify(snapshot));
			s.startedAt = t - (snapshot.elapsed ?? 0) - quiet;
			s.hurrySince = snapshot.hurryFor == null ? null : t - snapshot.hurryFor - quiet;
			s.due = Object.fromEntries(Object.entries(snapshot.due ?? {}).map(([id, d]) => [id, t + Math.max(0, d - quiet)]));
			delete s.elapsed;
			delete s.hurryFor;
			delete s.takenAt;
			// Kept before modes: a race, or alone.
			s.how ??= (s.seated ?? s.players.length) === 1 ? "alone" : "race";
			s.mode ??= DEFAULTS.mode;
			s.twist ??= "normal";
			s.run ??= "normal";
			s.locals ??= [];
			s.botLevel = botLevelOf(s.botLevel); // kept before bot levels: medium
		}

		/**
		 * The game this phone was playing alone when it was left, onto today's
		 * table: the same one person and as many bots (any ids: the person's is
		 * new in a new tab, and the bots are seated afresh). Null if there is
		 * none, it is over, or the table is not the same shape.
		 */
		function keptFor(seats) {
			let k = null;
			try {
				k = kept();
			} catch {}
			const snap = k?.snap;
			if (!snap || snap.phase !== "play" || !Array.isArray(snap.players) || !Array.isArray(snap.bots) || !validSettings(snap)) return null;
			if (!Number.isInteger(snap.seed) || !snap.progress) return null;
			const persons = seats.filter((p) => !p.bot);
			const bots = seats.filter((p) => p.bot && !p.local).map((p) => p.id);
			if (persons.length !== 1 || seats.some((p) => p.local)) return null;
			const was = snap.players.filter((id) => !snap.bots.includes(id));
			if (was.length !== 1 || snap.bots.length !== bots.length || snap.players.length !== seats.length) return null;
			// Everyone is back at the table: nobody has left.
			return remap({ ...snap, left: {} }, new Map([[was[0], persons[0].id], ...snap.bots.map((id, i) => [id, bots[i]])]));
		}

		function snapshot() {
			return {
				...JSON.parse(JSON.stringify(s)),
				startedAt: 0,
				elapsed: now() - s.startedAt,
				hurryFor: s.hurrySince == null ? null : now() - s.hurrySince,
				hurrySince: null,
				due: Object.fromEntries(Object.entries(s.due).map(([id, t]) => [id, t - now()])),
				takenAt: wall(),
			};
		}

		return {
			init({ seats, seed, opts }) {
				// The setup only the first time (memory setup-only-first-time;
				// ludo-rules.js the same): PLAY AGAIN goes straight in with the
				// last settings (or the next game's, from CHANGE at the end), and
				// so does one person at a table they have set up before (a card's
				// tap). Friends at a party's first game, or a first ever game, see
				// the setup. A game left unfinished alone is offered first (RESUME).
				const prev = s;
				let saved = null;
				try {
					saved = prev ? { ...settingsOf(prev), daily: false, ...(prev.next ?? {}) } : last();
				} catch {}
				const ids = seats.map((p) => p.id);
				// People beside the host (sameDevice) are bot ids marked local: they are people.
				const locals = seats.filter((p) => p.bot && p.local).map((p) => p.id);
				const persons = seats.filter((p) => !p.bot).length + locals.length;
				const straight = prev ? prev.match > 0 : persons === 1 && validSettings(saved);
				// Who swipes first in turns (Lokesh, 2026-12-13): the host, then on
				// each rematch the next player round the table.
				let opener = ids.includes(host()) ? host() : (ids[0] ?? null);
				if (prev?.opener && prev.match > 0) {
					const after = nextAfter(prev.opener, prev.players, {});
					const order = [...prev.players.slice(prev.players.indexOf(after)), ...prev.players.slice(0, prev.players.indexOf(after))];
					opener = order.find((id) => ids.includes(id)) ?? opener;
				}
				s = {
					match: prev?.match ?? 0, // games dealt in this run
					phase: "setup", // "setup" | "resume" | "play" | "over"
					...settingsOf(saved),
					botLevel: botLevelOf(opts?.botLevel), // the platform's Easy / Medium / Hard, for every bot
					how: null, // as dealt: "alone" | "race" | "turns"
					baseSeed: Number.isInteger(seed) ? seed >>> 0 : 0,
					seed: null,
					daily: null, // the date, for today's race
					players: ids,
					// Seated at the start: alone is one seat, even if a friend leaves
					// during the setup (the Worker takes only an ffa result for a race).
					seated: seats.length,
					bots: seats.filter((p) => p.bot && !p.local).map((p) => p.id),
					locals,
					// One person and no one beside them: a game left unfinished is kept on this phone.
					lone: persons === 1 && !locals.length,
					left: {},
					progress: {}, // id → { score, best, moves, stuck }
					games: {}, // bot → its board (the host's only; race)
					due: {}, // bot → when it swipes next (the host's clock; race)
					board: null, // the shared board (turns)
					n: 0,
					last: null,
					turn: null, // whose swipe (turns)
					opener,
					winner: null, // who built the target first
					end: null, // "target" | "time" | "stuck" | "called" | "empty"
					hurry: false,
					ms: 0,
					startedAt: 0,
					straight, // a NEW GAME on the RESUME screen goes straight in
					held: null, // the kept game, while RESUME is offered
					next: null, // the next game's settings, picked at the end (CHANGE)
				};
				if (!prev) {
					const held = keptFor(seats);
					if (held) {
						s.held = held;
						s.phase = "resume";
						return;
					}
				}
				if (straight) deal(saved?.daily ? "daily" : "new");
			},

			apply({ action, by }) {
				const a = action ?? {};
				if (a.resume != null) {
					// RESUME, or NEW GAME instead: only offered alone, before anything else.
					if (by !== host()) return "only the host";
					if (s.phase !== "resume" || !s.held) return "nothing to resume";
					if (a.resume === true) {
						const { straight, opener } = s;
						load(s.held, 0); // the clock stood still while it was put away
						s.straight = straight;
						s.opener ??= opener;
						s.held = null;
						if (s.ms && now() >= endAt()) finish("time");
						return;
					}
					s.held = null;
					s.phase = "setup";
					if (s.straight) deal("new");
					return;
				}
				if (a.set) {
					// A setting, picked on the setup screen: everyone sees it.
					if (by !== host()) return "only the host sets up";
					if (s.phase !== "setup") return "a race is on";
					const x = a.set;
					if ("size" in x && !SIZES.includes(x.size)) return "no such board";
					if ("length" in x && !LENGTH_IDS.includes(x.length)) return "no such length";
					if ("target" in x && !TARGETS.includes(x.target)) return "no such target";
					if ("mode" in x && !MODES.includes(x.mode)) return "no such mode";
					if ("twist" in x && !TWISTS.includes(x.twist)) return "no such challenge";
					if (x.twist === "zen" && (s.seated > 1 || s.locals.length)) return "zen is for one player";
					for (const k of ["size", "length", "target", "mode", "twist"]) if (k in x) s[k] = x[k];
					return;
				}
				if (a.start) {
					if (by !== host()) return "only the host starts";
					if (s.phase !== "setup") return "a race is on";
					Object.assign(s, settingsOf({ ...s, ...a }));
					deal(a.start === "daily" ? "daily" : "new");
					return;
				}
				if (a.swipe != null) {
					if (s.phase !== "play" || (a.match != null && a.match !== s.match)) return "that game is over";
					if (!turns()) return "everyone swipes their own board";
					return swipeShared(a.swipe, by);
				}
				if (a.progress) {
					const { match, score, best, moves, stuck } = a.progress;
					if (s.phase !== "play" || match !== s.match) return "that race is over";
					if (turns()) return "one board, swiped in turn";
					if (!s.players.includes(by) || s.bots.includes(by)) return "not racing";
					// The phone's word is taken (memory casual-not-competitive).
					s.progress[by] = {
						score: Math.max(0, score | 0),
						best: Math.max(0, Math.min(40, best | 0)),
						moves: Math.max(0, moves | 0),
						stuck: !!stuck,
					};
					if (reached(by)) return;
					settle();
					return;
				}
				if (a.timeup != null) {
					// A phone's clock ran out. Without bots no other move would
					// come, so the phones say so; the host's clock decides.
					if (s.phase !== "play" || a.timeup !== s.match) return "that race is over";
					if (!s.ms) return "this race has no clock";
					if (now() < endAt() - GRACE_MS) return "not yet";
					finish("time");
					return;
				}
				if (a.bot) {
					// A bot's poll: every bot whose swipe is due makes it.
					if (!s.bots.includes(by)) return "not a bot";
					if (s.phase !== "play" || turns()) return;
					settle();
					if (s.phase !== "play") return;
					const t = now();
					if (s.hurry) {
						// Every person is stuck. Past the cap the race ends, the bots ranked as they stand.
						if (t - s.hurrySince >= HURRY_CAP_MS) return finish(s.ms ? "time" : "called");
						// Else they play out the time they had (or the rest of their games):
						// round-robin, a few quick swipes each in turn, until the poll's budget is spent.
						const live = () => s.bots.filter((id) => !done(id) && s.due[id] < endAt());
						const until = perf() + HURRY_BUDGET_MS;
						let ids = live();
						while (ids.length && perf() < until) {
							const id = ids[s.rr % ids.length];
							s.rr = (s.rr + 1) % 1_000_000;
							for (let n = 0; n < 8 && !done(id) && s.due[id] < endAt(); n++) {
								botSwipe(id, true);
								s.due[id] = nextDue(s.due[id]);
								if (reached(id)) return;
							}
							ids = live();
						}
						// Their time spent (or all stuck): the race ends as the clock would have ended it.
						if (!ids.length) finish(s.ms ? "time" : "stuck");
						return;
					}
					for (const id of s.bots) {
						if (done(id) || !(s.due[id] <= t)) continue;
						botSwipe(id);
						// From when it was due, not from now: the poll's lag must not slow it.
						s.due[id] = Math.max(nextDue(s.due[id]), t);
						if (reached(id)) return;
					}
					settle();
					return;
				}
				return "unknown move";
			},

			view: ({ seat = null } = {}) => {
				const held = s.phase === "resume" && s.held ? s.held : null;
				const mine = held ? held.players.find((id) => !held.bots.includes(id)) : null;
				return {
					match: s.match,
					phase: s.phase,
					size: s.size,
					length: s.length,
					target: s.target,
					mode: s.mode,
					twist: s.twist ?? "normal", // the host's pick
					run: s.run ?? "normal", // what this game runs in
					picked: s.picked ?? null, // the length and target picked, while a challenge sets its own
					how: s.how,
					daily: s.daily,
					seed: s.seed,
					race: s.race ?? null,
					you: seat,
					players: [...s.players],
					bots: [...s.bots],
					locals: [...(s.locals ?? [])], // people sharing the host's phone: turns only
					left: { ...s.left },
					progress: Object.fromEntries(Object.entries(s.progress).map(([id, p]) => [id, { ...p }])),
					winner: s.winner,
					end: s.end,
					hurry: s.hurry,
					ms: s.ms,
					// Turns: the shared board, the swipe count, whose turn, and the last swipe (to animate it).
					board: s.board ? s.board.board.slice() : null,
					k: s.board ? s.board.k : null,
					n: s.n ?? 0,
					turn: s.turn ?? null,
					last: s.last ? { ...s.last } : null,
					// Alone: keep the game on this phone while it is on (the page saves the snapshot).
					keep: !!s.lone,
					// The game kept from last time, while RESUME is offered: what it was.
					resume: held
						? {
								how: held.how,
								size: held.size,
								length: held.length,
								target: held.target,
								daily: held.daily,
								bots: held.bots.length,
								left: held.ms ? Math.max(0, held.ms - (held.elapsed ?? 0)) : null,
								score: held.progress?.[mine]?.score ?? 0,
							}
						: null,
					// How far into the race, by the host's clock, when this view was made: a phone that
					// joins (or reloads) mid-race sets its countdown from it.
					elapsed: s.phase === "play" ? Math.max(0, now() - s.startedAt) : null,
				};
			},

			/** Turns: the player on turn. A race: the bot due soonest (the platform polls it). */
			turn() {
				if (s.phase !== "play") return [];
				if (turns()) return s.turn && !s.left[s.turn] ? [s.turn] : [];
				const live = s.bots.filter((id) => !done(id));
				if (!live.length) return [];
				return [live.reduce((a, b) => ((s.due[b] ?? 0) < (s.due[a] ?? 0) ? b : a))];
			},
			/** A bot's move: in turns its swipe on the shared board (the platform's pause is its beat); in a race a poll. */
			bot({ seat } = {}) {
				if (!turns()) return { bot: 1 };
				if (s.phase !== "play" || seat !== s.turn || !s.bots.includes(seat)) return null;
				const L = BOT[botLevelOf(s.botLevel)];
				const dir = chooseMove(s.board.board, s.size, random, L.noise, L.sample);
				return dir ? { swipe: dir, match: s.match } : null;
			},

			/**
			 * Places at the end (the card derives YOU WIN / X WINS on each
			 * phone), with everybody's score; those who left, last (as Ludo).
			 * Alone — one seat from the start, as Sudoku decides it — it is
			 * played, with a title that says how it ended. A race that someone
			 * left stays a race ("ffa"): the arcade's server takes only the
			 * manifest's kind for this game, and the one who stayed has won.
			 */
			result() {
				if (s.phase !== "over") return null;
				const ids = s.players;
				const gone = ids.filter((id) => s.left[id]);
				const ranking = [...standings(ids.filter((id) => !s.left[id]), s.progress, s.winner), ...(gone.length ? [gone] : [])];
				const scores = Object.fromEntries(ids.map((id) => [id, s.progress[id]?.score ?? 0]));
				// What game.json's achievements and records read (the arcade's docs/platform.md).
				// `mode`: turns scores are a share of one board, not comparable with a board of one's own.
				// No `dailyDate` and no board object: Stack Up has no public daily board. `facts.board` is
				// the size's label here (a string, which game.json's achievements read), not the
				// per-seat result object the dailies of Sudoku, Defuse and the others carry.
				// `how` is alone, race or turns; `mode` appears only for a challenge (zen, sprint).
				const facts = { board: `${s.size}×${s.size} board`, how: s.how, ...arcadeModes().modeFacts(s.run), race: lengthLabel(s.length), target: s.target, daily: !!s.daily, end: s.end };
				const seatFacts = Object.fromEntries(
					ids.map((id) => {
						const p = s.progress[id] ?? {};
						return [id, { score: p.score ?? 0, stack: p.best ?? 0, moves: p.moves ?? 0, reached: id === s.winner }];
					}),
				);
				const details = [
					...(s.how === "alone" ? [] : [{ label: "Mode", value: s.how === "turns" ? "Turns" : "Race" }]),
					...(s.run && s.run !== "normal" ? [{ label: "Challenge", value: s.run === "zen" ? "Zen" : "Sprint" }] : []),
					{ label: "Board", value: `${s.size}×${s.size}` },
					{ label: "Length", value: lengthLabel(s.length) },
					{ label: "Target", value: targetLabel(s.target) },
					...(s.how === "turns" ? [{ label: "Swipes", value: s.n }] : []),
					...(s.daily ? [{ label: "Today's chips", value: s.daily }] : []),
				];
				if ((s.seated ?? s.players.length) === 1) {
					const id = ids[0];
					const p = s.progress[id] ?? {};
					const title = s.winner ? `STACK OF ${s.target}!` : s.end === "stuck" ? `NO SPACE LEFT · ${p.score ?? 0} POINTS` : `TIME · ${p.score ?? 0} POINTS`;
					// `solved`: the target stack, built (true) or the time / space ran out first
					// (false). With no target the score decides, so there is nothing to solve, and a
					// player who left ended nothing: neither carries `solved`.
					// Zen never fails: `solved` is there only once the target is built.
					const solved = s.winner ? true : s.run === "zen" ? null : s.target && (s.end === "time" || s.end === "stuck" || s.end === "called") ? false : null;
					return { kind: "coop", ranking: [[id]], scores, title, ...(solved != null ? { solved } : {}), facts, seatFacts, details };
				}
				return { kind: "ffa", ranking, scores, facts, seatFacts, details };
			},

			/** The host's SKIP TURN (turns): the turn passes, the board as it was. */
			skip({ seat } = {}) {
				if (s.phase !== "play" || !turns() || seat !== s.turn) return false;
				s.turn = nextAfter(seat);
				if (!s.turn) finish("empty");
				return true;
			},

			/** A person left for good: out of the game, ranked last; the rest play on (their turn is skipped). */
			leave({ seat }) {
				if (!s.players.includes(seat) || s.left[seat]) return false;
				if (s.phase === "setup" || s.phase === "resume") {
					s.players = s.players.filter((id) => id !== seat);
					s.bots = s.bots.filter((id) => id !== seat);
					s.locals = s.locals.filter((id) => id !== seat);
					if (s.opener === seat) s.opener = s.players[0] ?? null;
					return true;
				}
				s.left[seat] = true;
				if (s.phase === "play" && turns()) {
					if (!s.players.some((id) => !s.left[id])) finish("empty");
					else if (s.turn === seat) s.turn = nextAfter(seat);
					return true;
				}
				settle();
				return true;
			},

			/** Not a rule: the next game's settings, for the host's page at the end ("Next game: … · CHANGE"). */
			nextGame() {
				return { daily: false, ...settingsOf(s), ...(s.next ?? {}) };
			},
			/**
			 * Not a rule: pick the next game's settings once this race is over
			 * (the platform takes no moves after the end, so the host's page
			 * calls this on its own rules, the live ones). PLAY AGAIN starts it.
			 */
			setNext(change = {}) {
				if (s.phase !== "over") return "only once the race is over";
				if ("size" in change && !SIZES.includes(change.size)) return "no such board";
				if ("length" in change && !LENGTH_IDS.includes(change.length)) return "no such length";
				if ("target" in change && !TARGETS.includes(change.target)) return "no such target";
				if ("mode" in change && !MODES.includes(change.mode)) return "no such mode";
				if ("twist" in change && !TWISTS.includes(change.twist)) return "no such challenge";
				if (change.twist === "zen" && (s.seated > 1 || s.locals.length)) return "zen is for one player";
				if ("daily" in change && typeof change.daily !== "boolean") return "daily is yes or no";
				const next = { daily: false, ...settingsOf(s), ...(s.next ?? {}) };
				for (const k of ["size", "length", "target", "mode", "twist", "daily"]) if (k in change) next[k] = change[k];
				s.next = next;
			},

			// Clocks differ between phones, so the heir gets durations, as of
			// the snapshot — the last change, which may be a while before the
			// handover — and the wall-clock time it was taken, to add the quiet
			// spell since (review of 2026-12-12: without it the heir's race ran
			// that much longer). The same snapshot is what a phone alone keeps
			// to RESUME, where the clock stands still while it is put away.
			snapshot,
			restore({ snapshot: snap }) {
				const quiet = Number.isFinite(snap.takenAt) ? Math.max(0, Math.min(QUIET_MAX_MS, wall() - snap.takenAt)) : 0;
				load(snap, quiet);
			},
		};
	}

	globalThis.stackUpRules = {
		DIRS, SIZES, LENGTHS, LENGTH_IDS, MODES, TWISTS, SPRINT_LENGTH, SPRINT_TARGET, TARGETS, DEFAULTS, BOT_MS, BOT_LEVELS, BOT, HURRY_BUDGET_MS, HURRY_CAP_MS, QUIET_MAX_MS, GRACE_MS, TWO,
		rngFrom, hashString, lines, slide, canMove, tallest, pointsFor, spawnFor, newGame, play, legalMoves,
		evaluate, chooseMove, quickMove, today, dailySeed, clock, standings, lengthLabel, targetLabel, modeLabel, lengthId, settingsOf, validSettings, remap, race,
	};
})();
