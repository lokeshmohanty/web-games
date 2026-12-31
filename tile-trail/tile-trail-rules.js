// tile-trail/tile-trail-rules.js — Tile Trail's rules: the layouts, the free
// rule, the dealer, the bots' solver, the race.
//
// No document here and no platform: tile-trail.js (the page) hands `race()`
// to the platform as SDK v2 managed rules, and test-tile-trail.mjs loads this
// file alone to check the dealer and play races in Node.
//
// A layout is a stack of tiles in layers. Coordinates are in half a tile, so
// a tile on a higher layer can sit across two (or four) below it. A tile is
// FREE when nothing on a higher layer overlaps it and its left or its right
// side is open on its own layer. Two free tiles with the same symbol match
// and leave the board; clear it to win.
//
// Every deal can be cleared: the dealer plays the layout through with blank
// tiles. It takes two tiles that are free on the layout as it stands, lifts
// them off, and goes on until none is left; then it paints each pair it
// lifted with one symbol, so its own order is a way to clear the board. A
// shuffle deals what is left the same way.

(() => {
	// ------------------------------------------------------------ the layouts
	//
	// Three of the game's own (Lokesh's brief, 2026-12-12: "2–3 original
	// layouts sized for phones"). Each is at most 7 tiles wide and 7 tall, so
	// a free tile is at least 44 px on a 354 px phone and the board never pans.
	// A layer is rows of '#', one per tile, each character half a tile; `y` is
	// where its first row starts, in half tiles.

	const LAYOUTS = {
		pond: {
			label: "Pond",
			botMs: 3800,
			layers: [
				{ y: 0, rows: ["  # # # # #  ", "# # # # # # #", "# # # # # # #", "# # # # # # #", "  # # # # #  "] },
				{ y: 1, rows: ["   # # # #   ", "   # # # #   "] },
				{ y: 2, rows: ["      #      "] },
			],
		},
		lantern: {
			label: "Lantern",
			botMs: 3900,
			layers: [
				{ y: 0, rows: ["    # # #    ", "  # # # # #  ", "# # # # # # #", "# # # # # # #", "# # # # # # #", "  # # # # #  ", "    # # #    "] },
				{ y: 2, rows: ["   # # # #   ", "  # # # # #  ", "   # # # #   "] },
				{ y: 3, rows: ["    # # #    ", "    # # #    "] },
			],
		},
		hills: {
			label: "Two Hills",
			botMs: 4000,
			layers: [
				{ y: 0, rows: ["# # #   # # #", "# # # # # # #", "# # # # # # #", "# # # # # # #", "# # # # # # #", "# # # # # # #", "# # #   # # #"] },
				{ y: 3, rows: [" # #     # # ", " # # # # # # ", " # #     # # "] },
				{ y: 4, rows: ["  #       #  ", "  #   #   #  "] },
				{ y: 5, rows: ["  #       #  "] },
			],
		},
	};
	const LAYOUT_IDS = Object.keys(LAYOUTS);

	// ------------------------------------------------------------ the tiles
	//
	// The game's own set (no mahjong suits): four suits of five, each suit its
	// own colour on the page. A deal uses as many symbols as it needs, each
	// four times (two pairs), picked afresh every deal.

	const SUITS = [
		{ id: "garden", label: "Garden", symbols: [["🌷", "tulip"], ["🌻", "sunflower"], ["🍀", "clover"], ["🍄", "mushroom"], ["🌵", "cactus"]] },
		{ id: "sea", label: "Sea", symbols: [["🐚", "shell"], ["🐠", "fish"], ["🦀", "crab"], ["🐙", "octopus"], ["🐳", "whale"]] },
		{ id: "sky", label: "Sky", symbols: [["🌙", "moon"], ["⭐", "star"], ["🌈", "rainbow"], ["⚡", "bolt"], ["🪐", "planet"]] },
		{ id: "orchard", label: "Orchard", symbols: [["🍎", "apple"], ["🍋", "lemon"], ["🍇", "grapes"], ["🍐", "pear"], ["🍒", "cherries"]] },
	];
	/** Every symbol, by its face code (a letter on the wire: "a" is SYMBOLS[0]). */
	const SYMBOLS = SUITS.flatMap((s, k) => s.symbols.map(([glyph, name]) => ({ glyph, name, suit: k })));
	const faceCode = (k) => String.fromCharCode(97 + k);
	const faceIndex = (ch) => ch.charCodeAt(0) - 97;

	/**
	 * Shuffles the host allows each player (Lokesh's brief: "a shuffle costs a
	 * time penalty, and is needed when stuck"). 99 is "any number". A shuffle
	 * locks the board for SHUFFLE_MS while the tiles are dealt again.
	 */
	const SHUFFLES = [0, 1, 3, 99];
	const ANY = 99;
	const SHUFFLE_MS = 15_000;

	/**
	 * Modes (shared/modes.js; no "hard": nothing here is a helper to take
	 * away). Zen has free shuffles when stuck, no clock and no failing (alone
	 * only); sprint is the smallest layout in two minutes. A daily is always
	 * normal. `GRACE`: how far a phone's clock may differ from the host's
	 * before a timeout is refused.
	 */
	const MODES = ["normal", "zen", "sprint"];
	const SPRINT_MS = 120_000;
	const SPRINT_LAYOUT = "pond";
	const GRACE = 3000;
	/** shared/modes.js, loaded ahead of this file by the page (and by the tests). */
	const arcadeModes = () => globalThis.arcadeModes;
	/** The most a takeover adds to the race's clock for the time since the heir's copy was taken. */
	const TAKEOVER_MAX_MS = 10 * 60_000;
	/** Tries at a lifting order before it gives up (it has never needed a second on these layouts). */
	const ATTEMPTS = 40;

	// ------------------------------------------------------------ geometry

	const geoCache = new Map();
	/**
	 * A layout's tiles and who blocks whom (cached): `t[i]` = { x, y, z } in
	 * half tiles; `above[i]` the tiles on higher layers that overlap tile i,
	 * `left[i]` / `right[i]` the tiles touching its sides on its own layer.
	 * `w2`, `h2`: the layout's size in half tiles.
	 */
	function geometry(id) {
		let g = geoCache.get(id);
		if (g) return g;
		const spec = LAYOUTS[id] ?? LAYOUTS.pond;
		const t = [];
		spec.layers.forEach((layer, z) => layer.rows.forEach((row, r) => [...row].forEach((ch, x) => ch === "#" && t.push({ x, y: layer.y + 2 * r, z }))));
		// Bottom to top, then row by row: the order the page draws them in.
		t.sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x);
		const over = (a, b) => Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2;
		const list = (test) => t.map((a) => t.flatMap((b, j) => (test(a, b) ? [j] : [])));
		g = {
			id,
			t,
			N: t.length,
			above: list((a, b) => b.z > a.z && over(a, b)),
			left: list((a, b) => b.z === a.z && b.x === a.x - 2 && Math.abs(b.y - a.y) < 2),
			right: list((a, b) => b.z === a.z && b.x === a.x + 2 && Math.abs(b.y - a.y) < 2),
			w2: Math.max(...t.map((a) => a.x)) + 2,
			h2: Math.max(...t.map((a) => a.y)) + 2,
			layers: spec.layers.length,
		};
		geoCache.set(id, g);
		return g;
	}

	/** Is tile i free on this board (`present[i]`: still on it)? */
	function isFree(g, present, i) {
		if (!present[i]) return false;
		for (const j of g.above[i]) if (present[j]) return false;
		let leftOpen = true;
		for (const j of g.left[i]) if (present[j]) leftOpen = false;
		if (leftOpen) return true;
		for (const j of g.right[i]) if (present[j]) return false;
		return true;
	}
	/** Every free tile. */
	function freeTiles(g, present) {
		const out = [];
		for (let i = 0; i < g.N; i++) if (isFree(g, present, i)) out.push(i);
		return out;
	}
	/** Every pair that can be taken now: two free tiles, one face. */
	function matches(g, present, faces) {
		const by = new Map();
		for (const i of freeTiles(g, present)) {
			const f = faces[i];
			let list = by.get(f);
			if (!list) by.set(f, (list = []));
			list.push(i);
		}
		const out = [];
		for (const list of by.values()) for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) out.push([list[a], list[b]]);
		return out;
	}
	/** Can tiles i and j be taken together on this board? */
	const canMatch = (g, present, faces, i, j) => i !== j && i >= 0 && j >= 0 && i < g.N && j < g.N && faces[i] === faces[j] && isFree(g, present, i) && isFree(g, present, j);

	// ------------------------------------------------------------ seeding

	/** A seeded generator (mulberry32), so the daily deal is the same everywhere. */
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
	/** One stream per key and attempt: an attempt's deal depends on (key, attempt) alone. */
	const streamOf = (key, attempt) => rngFrom(hashString(`${key}:${attempt}`));
	const shuffled = (list, rng) => {
		const out = list.slice();
		for (let i = out.length - 1; i > 0; i--) {
			const j = Math.floor(rng() * (i + 1));
			[out[i], out[j]] = [out[j], out[i]];
		}
		return out;
	};

	// ------------------------------------------------------------ dealing

	/**
	 * The game played through with blank tiles from `present`: two tiles free
	 * at once, lifted off, until none is left. Higher tiles are picked more often, so tall
	 * stacks come down early and the deal never ends on two tiles stacked one
	 * on the other. Returns the pairs in the order lifted, or null when it got
	 * stuck (fewer than two free with tiles left).
	 */
	function liftOrder(g, present, rng) {
		const p = Uint8Array.from(present);
		let left = p.reduce((a, b) => a + b, 0);
		const steps = [];
		const weight = (i) => 1 + 2 * g.t[i].z;
		const pick = (free) => {
			let total = 0;
			for (const i of free) total += weight(i);
			let r = rng() * total;
			for (let k = 0; k < free.length; k++) {
				r -= weight(free[k]);
				if (r <= 0) return free.splice(k, 1)[0];
			}
			return free.pop();
		};
		while (left > 0) {
			const free = freeTiles(g, p);
			if (free.length < 2) return null;
			const a = pick(free);
			const b = pick(free);
			p[a] = 0;
			p[b] = 0;
			steps.push([a, b]);
			left -= 2;
		}
		return steps;
	}

	/**
	 * An order that lifts every tile in `present` off two at a time, both free
	 * together, found by trying them all (each board seen once): null when
	 * there is none — the board can never be cleared, whatever its faces (the
	 * last pair stacked one on the other, say) — or undefined past `cap` steps
	 * (never at these sizes: a board that big has orders liftOrder finds).
	 */
	function exactOrder(g, present, cap = 100_000) {
		const p = Uint8Array.from(present);
		let left = p.reduce((a, b) => a + b, 0);
		const seen = new Set();
		const steps = [];
		let nodes = 0;
		const go = () => {
			if (!left) return true;
			if (++nodes > cap) return undefined;
			const key = p.join("");
			if (seen.has(key)) return false;
			const free = freeTiles(g, p);
			for (let x = 0; x < free.length; x++) {
				for (let y = x + 1; y < free.length; y++) {
					const [a, b] = [free[x], free[y]];
					p[a] = 0;
					p[b] = 0;
					left -= 2;
					steps.push([a, b]);
					const r = go();
					if (r !== false) return r;
					steps.pop();
					left += 2;
					p[a] = 1;
					p[b] = 1;
				}
			}
			seen.add(key);
			return false;
		};
		const r = go();
		return r === true ? steps : r === undefined ? undefined : null;
	}

	/**
	 * Can the tiles in `present` still be cleared by some faces (so a shuffle
	 * can save the board)? A few quick lifting orders first, then all of them.
	 */
	function canClear(g, present) {
		const rng = rngFrom(hashString(Array.from(present).join("")));
		for (let k = 0; k < 8; k++) if (liftOrder(g, present, rng)) return true;
		return exactOrder(g, present) !== null;
	}

	/**
	 * Faces for the tiles in `present` from `pairs` (a list of face codes, one
	 * per pair to place), painted on the pairs liftOrder lifts, so the board
	 * can be cleared. Returns
	 * { faces (a string, "." for a tile not on the board), attempt, fair,
	 * solution (the pairs in an order that clears it) },
	 * `fair: false` when no such order was found (then the pairs are laid
	 * at random: only a shuffle of a board left as two tiles stacked one on
	 * the other, say, which no deal can clear).
	 */
	function dealInto(g, present, pairs, key) {
		for (let attempt = 0; attempt <= ATTEMPTS; attempt++) {
			const rng = streamOf(key, attempt);
			// The last try is the exhaustive search: only a board no order can clear gets past it.
			const steps = attempt < ATTEMPTS ? liftOrder(g, present, rng) : exactOrder(g, present);
			if (!steps) continue;
			const order = shuffled(pairs, rng);
			const faces = Array(g.N).fill(".");
			steps.forEach(([a, b], k) => {
				faces[a] = order[k];
				faces[b] = order[k];
			});
			// The lifting order is a way to clear it: every pair was free together when lifted.
			return { faces: faces.join(""), attempt, fair: true, solution: steps };
		}
		const rng = streamOf(key, "random");
		const spots = shuffled(Array.from(present).flatMap((p, i) => (p ? [i] : [])), rng);
		const faces = Array(g.N).fill(".");
		shuffled(pairs, rng).forEach((f, k) => {
			faces[spots[2 * k]] = f;
			faces[spots[2 * k + 1]] = f;
		});
		return { faces: faces.join(""), attempt: ATTEMPTS, fair: false, solution: null };
	}

	/**
	 * Deal `layout` for `key`: the symbols it needs (each twice as a pair),
	 * picked from the whole set, painted on a lifting order. Returns the deal on the
	 * wire: { layout, faces, attempt, fair } (with `withSolution`, the way to
	 * clear it too: the tests check it).
	 */
	function deal(layout, key, withSolution = false) {
		const id = LAYOUTS[layout] ? layout : "pond";
		const g = geometry(id);
		const rng = streamOf(key, "symbols");
		const npairs = g.N / 2;
		const symbols = shuffled(SYMBOLS.map((_, k) => k), rng).slice(0, Math.ceil(npairs / 2));
		const pairs = [];
		for (let k = 0; pairs.length < npairs; k++) pairs.push(faceCode(symbols[Math.floor(k / 2)]));
		const { solution, ...wire } = dealInto(g, Array(g.N).fill(1), pairs, key);
		return { layout: id, ...wire, ...(withSolution ? { solution } : {}) };
	}

	/**
	 * A shuffle: the faces still on the board, dealt again over the tiles
	 * still on it the same way, so it can be cleared from there whenever the
	 * tiles left allow it at all. `key` makes it the same on a reload.
	 * Returns the new faces (with `full`, dealInto's whole answer).
	 */
	function reshuffle(g, present, faces, key, full = false) {
		const count = new Map();
		for (let i = 0; i < g.N; i++) if (present[i]) count.set(faces[i], (count.get(faces[i]) ?? 0) + 1);
		const pairs = [];
		for (const [f, n] of [...count].sort()) for (let k = 0; k < n / 2; k++) pairs.push(f);
		const out = dealInto(g, present, pairs, key);
		return full ? out : out.faces;
	}

	const seedKey = (seed, match, layout) => `tile-trail:seed:${seed >>> 0}:${match}:${layout}`;
	const dailyKey = (date, layout) => `tile-trail:${date}:${layout}`;
	/** Today's deal on this layout: the same on every phone that day. */
	const dailyDeal = (date, layout) => deal(layout, dailyKey(date, layout));
	/** The key a board's k-th shuffle is dealt from (the same on a reload). */
	const shuffleKey = (dealt, who, k) => `tile-trail:shuffle:${dealt.layout}:${dealt.faces}:${who}:${k}`;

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
	 * stayed, then those who left, each group by tiles cleared and, at the
	 * same count, by who got there first (`at`: ms into the race). Equal on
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

	// ------------------------------------------------------------ the bots' solver
	//
	// Greedy with a look ahead: every pair it could take is tried, and the
	// board after it is scored by the best it can reach in `depth` more moves
	// (cleared outright beats everything; a dead end, nothing free to match,
	// is the worst). At the end of the look ahead a board scores by the pairs
	// open on it, then the tiles free, then how low what is left stands.

	const LOOK_WIDTH = 14; // the most moves tried at each step past the first

	/**
	 * Is the board doomed by a face whose last two tiles lie one on the other?
	 * The lower can't come free while the upper is there, and nothing else
	 * matches the upper: the usual way to get stuck for good, cheap to see.
	 */
	function lockedPair(g, present, faces) {
		const last = new Map();
		for (let i = 0; i < g.N; i++) if (present[i]) last.set(faces[i], [...(last.get(faces[i]) ?? []), i]);
		for (const list of last.values()) if (list.length === 2 && (g.above[list[0]].includes(list[1]) || g.above[list[1]].includes(list[0]))) return true;
		return false;
	}

	function score(g, present, faces, depth, width = LOOK_WIDTH) {
		let left = 0;
		for (let i = 0; i < g.N; i++) left += present[i];
		if (!left) return 10_000;
		if (lockedPair(g, present, faces)) return -2000 + (g.N - left);
		const ms = matches(g, present, faces);
		if (!ms.length) return -1000 + (g.N - left);
		if (depth <= 0) {
			let height = 0;
			for (let i = 0; i < g.N; i++) if (present[i]) height += g.t[i].z;
			return ms.length * 4 + freeTiles(g, present).length - height * 0.5 + (g.N - left) * 0.2;
		}
		let best = -Infinity;
		for (const [a, b] of ms.slice(0, width)) {
			present[a] = 0;
			present[b] = 0;
			best = Math.max(best, score(g, present, faces, depth - 1, width));
			present[a] = 1;
			present[b] = 1;
			if (best >= 10_000) break;
		}
		return best;
	}

	const ENDGAME = 16; // tiles left from which a bot reads the board through to the end

	/** Can this board be cleared as its faces lie (every order tried, each board once)? undefined past `cap`. */
	function solvable(g, present, faces, cap = 20_000) {
		const p = Uint8Array.from(present);
		const seen = new Set();
		let nodes = 0;
		const go = (left) => {
			if (!left) return true;
			if (++nodes > cap) return undefined;
			const key = p.join("");
			if (seen.has(key)) return false;
			for (const [a, b] of matches(g, p, faces)) {
				p[a] = 0;
				p[b] = 0;
				const r = go(left - 2);
				p[a] = 1;
				p[b] = 1;
				if (r !== false) return r;
			}
			seen.add(key);
			return false;
		};
		return go(p.reduce((x, y) => x + y, 0));
	}

	/**
	 * The bot level (the platform's Easy / Medium / Hard, one for the race):
	 * how many moves it looks ahead (`depth`), whether it reads the last
	 * ENDGAME tiles through to the end, how much it shakes its choice, and
	 * `pace` on the layout's botMs. Easy looks one move ahead and plays the
	 * end by eye, so it now and then strands a pair; Hard looks three.
	 */
	const BOT_LEVELS = ["easy", "medium", "hard"];
	const botLevelOf = (l) => (BOT_LEVELS.includes(l) ? l : "medium");
	const BOT = {
		easy: { depth: 1, endgame: false, noise: 2, pace: 1.5, width: LOOK_WIDTH },
		medium: { depth: 2, endgame: true, noise: 0.5, pace: 1, width: LOOK_WIDTH },
		hard: { depth: 3, endgame: true, noise: 0.2, pace: 0.65, width: 8 },
	};

	/** The pair a bot takes on this board (looking `depth` moves ahead), or null when none can be taken. */
	function plan(g, present, faces, random = Math.random, depth = 2, endgame = true, noise = 0.5, width = LOOK_WIDTH) {
		const ms = matches(g, present, faces);
		if (!ms.length) return null;
		const p = Uint8Array.from(present);
		let best = null;
		let bestV = -Infinity;
		let left = p.reduce((x, y) => x + y, 0) - 2;
		for (const [a, b] of ms) {
			p[a] = 0;
			p[b] = 0;
			// Near the end it reads the board through: never a pair that leaves it
			// unclearable (worst, the last two stacked one on the other, which no
			// shuffle saves), when another pair does not.
			const dead = endgame && left > 0 && left <= ENDGAME && solvable(g, p, faces) === false;
			const v = score(g, p, faces, depth - 1, width) + random() * noise - (dead ? 50_000 : 0);
			p[a] = 1;
			p[b] = 1;
			if (v > bestV) {
				bestV = v;
				best = [a, b];
			}
		}
		return best;
	}

	// ------------------------------------------------------------ the race
	//
	// SDK v2 managed state, as Defuse's race: the platform calls these on the
	// host and sends every phone its view. The host deals one layout and every
	// phone clears its own copy; the only traffic in a race is "I have cleared
	// this many tiles, used this many shuffles, and am (or am not) stuck"
	// going to the host, and the standings coming back.
	//
	// Bots race too, and a bot really plays: the solver above on its own copy,
	// one pair per move at a person's pace (slower when few pairs are open,
	// as a person searches), shuffling when it is stuck if it may. The
	// platform moves a bot when `turn()` names it, so `turn()` names the bot
	// due next and `apply` moves every bot whose time has come.

	function race({ host = () => null, now = () => Date.now(), random = Math.random, last = () => null } = {}) {
		let s = null;
		const spec = () => LAYOUTS[s.layout] ?? LAYOUTS.pond;
		const nextDue = (from, open) => from + spec().botMs * BOT[botLevelOf(s.botLevel)].pace * (0.6 + random() * 0.8) * (open <= 1 ? 1.5 : open <= 3 ? 1.15 : 1);
		const optsOf = (o) => ({
			layout: LAYOUTS[o?.layout] ? o.layout : "pond",
			shuffles: SHUFFLES.includes(o?.shuffles) ? o.shuffles : 3,
			deal: o?.deal === "daily" ? "daily" : "new",
			mode: MODES.includes(o?.mode) ? o.mode : "normal",
		});

		/** Deal the layout: "daily" (today's) or "new" (from the run's seed). */
		function start(how) {
			const date = today(new Date(now()));
			const daily = how === "daily";
			// This match's mode: a daily is always normal, zen is for one person.
			s.mode = arcadeModes().modeFor(s.pick, { daily, seats: s.players.length, offered: MODES });
			// A sprint is the smallest layout; the host's own pick is kept for the next game.
			s.layout = s.mode === "sprint" ? SPRINT_LAYOUT : s.layoutPick;
			const d = daily ? dailyDeal(date, s.layout)
				: s.seed != null ? deal(s.layout, seedKey(s.seed, s.match + 1, s.layout))
				: deal(s.layout, `tile-trail:random:${(random() * 2 ** 32) >>> 0}:${s.layout}`);
			const g = geometry(d.layout);
			Object.assign(s, {
				match: s.match + 1,
				// This race and no other: a phone's saved board is keyed by it, so a
				// board saved in another party's race on today's deal never comes back.
				race: `${((random() * 2 ** 32) >>> 0).toString(36)}${((random() * 2 ** 32) >>> 0).toString(36)}`,
				phase: "play",
				daily: daily ? date : null,
				deal: d,
				toClear: g.N,
				progress: Object.fromEntries(s.players.map((id) => [id, 0])),
				used: Object.fromEntries(s.players.map((id) => [id, 0])),
				at: {},
				times: {},
				out: {},
				winner: null,
				next: null,
				startedAt: now(),
				boards: Object.fromEntries(s.bots.map((id) => [id, { present: "1".repeat(g.N), faces: d.faces }])),
			});
			s.due = Object.fromEntries(s.bots.map((id) => [id, nextDue(s.startedAt, 9)]));
		}

		const gone = (id) => !!(s.out[id] || s.left?.[id]);
		const allGone = () => s.players.every(gone);

		/** One bot's move: a pair, a shuffle when stuck, or out of moves. Returns what it did. */
		function botMove(id, t) {
			const g = geometry(s.deal.layout);
			const b = s.boards[id];
			const present = Uint8Array.from(b.present, Number);
			const L = BOT[botLevelOf(s.botLevel)];
			const next = b.plan?.find(([a, c]) => present[a] && present[c]);
			const pair = next && canMatch(g, present, b.faces, next[0], next[1]) ? next : plan(g, present, b.faces, random, L.depth, L.endgame, L.noise, L.width);
			if (!pair) {
				const used = s.used[id] ?? 0;
				// A shuffle only when one can save the board: what is left stacked so
				// that no order clears it (the last pair one on the other) is out at once.
				if (used < s.shuffles && canClear(g, present)) {
					const r = reshuffle(g, present, b.faces, shuffleKey(s.deal, id, used + 1), true);
					b.faces = r.faces;
					// After a shuffle the bot follows the way the shuffle was dealt, so it
					// needs one at most: a race of bots with any shuffles always ends.
					b.plan = r.solution;
					s.used[id] = used + 1;
					return { shuffled: true, open: matches(g, present, b.faces).length };
				}
				s.out = { ...s.out, [id]: true };
				return { stuck: true };
			}
			present[pair[0]] = 0;
			present[pair[1]] = 0;
			b.present = Array.from(present).join("");
			s.progress[id] = Math.min(s.toClear, (s.progress[id] ?? 0) + 2);
			s.at[id] = Math.round(t - s.startedAt);
			return { open: matches(g, present, b.faces).length };
		}

		return {
			init({ seats, seed, match, opts }) {
				// The host's choices: the last race's (or the next game's, picked at
				// the end), else the host's phone's last (`last()`).
				const prev = s;
				let saved = null;
				try {
					saved = prev ? (prev.next ?? { layout: prev.layoutPick, shuffles: prev.shuffles, deal: "new", mode: prev.pick }) : last();
				} catch {}
				const o = optsOf(saved);
				s = {
					match: prev?.match ?? 0, // deals dealt in this run
					race: null, // this race's id (start)
					phase: "setup", // "setup" | "play" | "over"
					seed: Number.isInteger(seed) ? seed >>> 0 : null,
					layout: o.layout, // this match's (a sprint's is the smallest)
					layoutPick: o.layout, // the host's pick
					pick: o.mode === "zen" && seats.length > 1 ? "normal" : o.mode, // the host's pick of a mode
					mode: "normal", // the mode this match runs in
					shuffles: o.shuffles, // allowed each
					botLevel: botLevelOf(opts?.botLevel), // the platform's Easy / Medium / Hard, for every bot
					next: null, // the next game's choices, picked at the end
					daily: null,
					deal: null,
					toClear: 0,
					progress: {},
					used: {}, // shuffles used
					at: {},
					times: {},
					out: {}, // id → true: stuck with no shuffle left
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
				if (prev && (match ?? 0) > 0) start(o.deal);
			},

			apply({ action, by }) {
				const a = action ?? {};
				if (s.phase === "setup" && !a.start && ("layout" in a || "shuffles" in a || "mode" in a)) {
					if (by !== host()) return "only the host sets up";
					if ("layout" in a) {
						if (!LAYOUTS[a.layout]) return "no such layout";
						s.layout = a.layout;
						s.layoutPick = a.layout;
					}
					if ("mode" in a) {
						if (!MODES.includes(a.mode)) return "no such mode";
						if (a.mode === "zen" && s.players.length > 1) return "zen is for one player";
						s.pick = a.mode;
					}
					if ("shuffles" in a) {
						if (!SHUFFLES.includes(a.shuffles)) return "no such setting";
						s.shuffles = a.shuffles;
					}
					return;
				}
				if (a.start) {
					if (by !== host()) return "only the host deals";
					if (s.phase !== "setup") return "a race is on";
					if (a.start !== "daily" && a.start !== "new") return "deal today's layout or a new one";
					start(a.start);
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
					const { match, cleared, shuffles, stuck, ms } = a.progress;
					if (s.phase !== "play" || match !== s.match) return "that race is over";
					if (!s.players.includes(by) || s.bots.includes(by)) return "not racing";
					if (gone(by)) return "out of the race";
					const c = Math.max(0, Math.min(s.toClear, cleared | 0));
					// Never back down: a report that crossed a newer one must not drop it.
					if (c > (s.progress[by] ?? 0)) {
						s.at[by] = Math.round(now() - s.startedAt);
						s.progress[by] = c;
					}
					s.used[by] = Math.max(s.used[by] ?? 0, Math.max(0, shuffles | 0));
					// A finish past the sprint's limit is a timeout, not a win.
					if (s.mode === "sprint" && ms != null && ms > SPRINT_MS + GRACE) {
						s.phase = "over";
						return;
					}
					if (ms != null && s.progress[by] === s.toClear) {
						s.times[by] = Math.max(0, ms | 0);
						s.winner = by;
						s.phase = "over";
						return;
					}
					if (stuck && s.mode !== "zen") {
						s.out = { ...s.out, [by]: true };
						if (allGone()) s.phase = "over";
					}
					return;
				}
				if (a.bot) {
					if (!s.bots.includes(by)) return "not a bot";
					if (s.phase !== "play") return;
					const t = now();
					if (s.mode === "sprint" && t - s.startedAt >= SPRINT_MS) {
						s.phase = "over";
						return;
					}
					for (const id of s.bots) {
						if (gone(id) || !(s.due[id] <= t)) continue;
						const r = botMove(id, t);
						// From when it was due, not from now: the poll's lag must not slow
						// it. A shuffle locks the bot's board for SHUFFLE_MS, as a person's.
						s.due[id] = Math.max(nextDue(s.due[id] + (r.shuffled ? SHUFFLE_MS : 0), r.open ?? 9), t);
						if (s.progress[id] === s.toClear) {
							s.times[id] = Math.round(t - s.startedAt);
							s.winner = id;
							s.phase = "over";
							return;
						}
						if (allGone()) {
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
				layout: s.layout,
				shuffles: s.mode === "zen" ? ANY : s.shuffles, // zen: as many as it takes, free
				pick: s.pick,
				mode: s.phase === "setup" ? s.pick : s.mode,
				limit: s.mode === "sprint" && s.phase !== "setup" ? SPRINT_MS : null,
				daily: s.daily,
				deal: s.deal,
				toClear: s.toClear,
				progress: { ...s.progress },
				used: { ...s.used },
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
			 * Places at the end: the winner, then the rest by tiles cleared (the
			 * card derives "YOU WIN" / "X WINS" on each phone). Alone, it is the
			 * time it took, or how far it got before it was stuck (`solved` says
			 * which) — never a score, so no time shows as a "best score".
			 */
			result() {
				if (s.phase !== "over") return null;
				const ranking = standings(s.players, s.progress, s.at, s.winner, s.left ?? {});
				// What game.json's achievements and records read (the arcade's docs/platform.md).
				// `daily` stays a boolean for the achievements; `dailyDate` is the date, and `board` (a solo daily's own seatFacts: solved, time, errors) what a daily board ranks by.
				// A modifier adds `facts.mode`; normal play adds nothing. Zen keeps no
				// time and never fails: `solved` and `cleared` are there only once the board is clear.
				const zen = s.mode === "zen";
				const facts = { layout: s.layout, daily: !!s.daily, ...(s.daily ? { dailyDate: s.daily } : {}), shuffles: zen ? ANY : s.shuffles, ...arcadeModes().modeFacts(s.mode) };
				const seatFacts = Object.fromEntries(
					s.players.map((id) => [
						id,
						{
							...(zen && id !== s.winner ? {} : { cleared: id === s.winner }),
							shuffled: s.used[id] ?? 0,
							...(s.out[id] ? { stuck: true } : {}),
							...(s.left?.[id] ? { left: true } : {}),
							...(s.times[id] != null && !zen ? { ms: s.times[id] } : {}),
						},
					]),
				);
				const pct = (id) => (s.toClear ? Math.round(((s.progress[id] ?? 0) / s.toClear) * 100) : 0);
				const allowed = s.shuffles === ANY ? "any" : String(s.shuffles);
				const details = [{ label: "Layout", value: `${LAYOUTS[s.layout].label} · ${s.toClear} tiles` }];
				if (s.mode !== "normal") details.push({ label: "Mode", value: s.mode === "zen" ? "Zen" : "Sprint · 2 minutes" });
				if (s.daily) details.push({ label: "Today's layout", value: s.daily });
				details.push({ label: "Shuffles", value: zen ? "free, any number" : s.shuffles ? `${allowed} each, +15 s` : "none" });
				if (s.winner && s.times[s.winner] != null) details.push({ label: "Winning time", value: clock(s.times[s.winner]) });
				if ((s.seated ?? s.players.length) === 1) {
					const id = s.players[0];
					const ms = s.times[id];
					if (s.daily) facts.board = { ...seatFacts[id] };
					const solved = s.winner === id;
					const title = zen ? (solved ? "CLEARED" : null) : ms != null ? `CLEARED IN ${clock(ms)}` : s.mode === "sprint" && !s.out[id] ? "TIME'S UP" : `STUCK · ${s.progress[id] ?? 0} OF ${s.toClear}`;
					return { kind: "coop", ...(zen && !solved ? {} : { solved: ms != null }), ranking, facts, seatFacts, details, ...(title ? { title } : {}) };
				}
				// A sprint that ran out with no winner: one slot holding everybody, so nobody wins (scores stay informational).
				const none = s.mode === "sprint" && !s.winner;
				return { kind: "ffa", ranking: none ? [[...s.players]] : ranking, scores: Object.fromEntries(s.players.map((id) => [id, pct(id)])), facts, seatFacts, details, ...(s.winner ? {} : { title: "NOBODY CLEARED IT" }) };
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
				// A snapshot from before modes has none.
				s.mode ??= "normal";
				s.pick ??= "normal";
				s.layoutPick ??= s.layout;
				// The bots start their next pair afresh, as a new host's would.
				s.due = s.phase === "play" ? Object.fromEntries(s.bots.map((id) => [id, nextDue(t, 9)])) : {};
			},

			/**
			 * A player left the party for good: out of this race (placed after
			 * everyone who stayed), a bot no longer polled. Everyone gone or stuck
			 * ends it.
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
			nextGame: () => optsOf(s.next ?? { layout: s.layoutPick, shuffles: s.shuffles, deal: "new", mode: s.pick }),
			/** Not a rule: pick the next game's choices once this one is over (the host's page, on its own live rules); PLAY AGAIN deals with them. */
			setNext({ layout, shuffles, deal: how, mode } = {}) {
				if (s.phase !== "over") return "only once the game is over";
				if (layout != null && !LAYOUTS[layout]) return "no such layout";
				if (shuffles != null && !SHUFFLES.includes(shuffles)) return "no such setting";
				if (how != null && how !== "daily" && how !== "new") return "today's layout or a new one";
				if (mode != null && !MODES.includes(mode)) return "no such mode";
				if (mode === "zen" && s.players.length > 1) return "zen is for one player";
				const n = optsOf(s.next ?? { layout: s.layoutPick, shuffles: s.shuffles, deal: "new", mode: s.pick });
				s.next = optsOf({ ...n, ...(layout != null ? { layout } : {}), ...(shuffles != null ? { shuffles } : {}), ...(how != null ? { deal: how } : {}), ...(mode != null ? { mode } : {}) });
			},
		};
	}

	globalThis.tileTrailRules = {
		MODES, SPRINT_MS, SPRINT_LAYOUT, LAYOUTS, LAYOUT_IDS, SUITS, SYMBOLS, SHUFFLES, ANY, SHUFFLE_MS, ATTEMPTS, faceCode, faceIndex,
		geometry, isFree, freeTiles, matches, canMatch, rngFrom, hashString, streamOf, liftOrder, exactOrder, canClear, solvable, lockedPair, dealInto, deal, reshuffle,
		seedKey, dailyKey, dailyDeal, shuffleKey, today, clock, standings, BOT_LEVELS, BOT, plan, race,
	};
})();
