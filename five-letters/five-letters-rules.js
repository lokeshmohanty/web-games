// five-letters/five-letters-rules.js — Five Letters' rules: the words, the
// marks, the dealer, the bots, the race.
//
// No document here and no platform: five-letters.js (the page) hands `race()`
// to the platform as SDK v2 managed rules, and test-five-letters.mjs loads
// this file (after five-letters-words.js, the lists) to check the marks and
// the dealer and to play races in Node.
//
// The secret stays on the host. Only the host's rules know the word: a
// guess goes to the host, which marks it and sends back the marks, so a
// phone's view holds its own rows (letters and marks), everyone else's
// marks (never their letters), and the word only once the race is over.
// The trade-off (RULES.md "Who sees what", README.md): a guess waits one
// round trip for its marks, and the host's phone — and the heir's copy,
// which takes over if the host goes — hold everything, as in every game
// here (the trusted host). Marking on each phone would need the word, or
// something that gives it away: with 2,511 answers a hash of the word is
// found by trying them all.

(() => {
	const W = globalThis.fiveLettersWords;
	const ANSWERS = W.answers.split(" ");
	const ALLOWED_LIST = W.allowed.split(" ");
	const ALLOWED = new Set(ALLOWED_LIST);
	const LIST_ID = W.id;
	const LEN = 5;
	const ROWS = 6;

	// ------------------------------------------------------------ the marks
	//
	// A row's marks are five digits, one a letter: 2 "home" (that letter, in
	// that place), 1 "near" (in the word, in another place), 0 "out". A
	// letter guessed more often than the word has it is marked near only as
	// often as the word has it spare: the homes first, then the nears from
	// the left, the rest out.

	/** The marks of `guess` against `answer`, as "20100". */
	function marksOf(guess, answer) {
		const m = [0, 0, 0, 0, 0];
		const spare = {};
		for (let i = 0; i < LEN; i++) {
			if (guess[i] === answer[i]) m[i] = 2;
			else spare[answer[i]] = (spare[answer[i]] ?? 0) + 1;
		}
		for (let i = 0; i < LEN; i++) {
			if (m[i] === 2) continue;
			const c = guess[i];
			if (spare[c] > 0) {
				m[i] = 1;
				spare[c]--;
			}
		}
		return m.join("");
	}

	// The same as a number (0..242), on letter codes: the bots' search.
	const codesOf = (w) => Uint8Array.from(w, (ch) => ch.charCodeAt(0) - 97);
	const SPARE = new Uint8Array(26);
	/** Letter i's mark is digit i (3^i): the same marks as marksOf. */
	function patternOf(g, a) {
		let homes = 0;
		for (let i = 0; i < LEN; i++) {
			if (g[i] === a[i]) homes |= 1 << i;
			else SPARE[a[i]]++;
		}
		let p = 0;
		let pow = 1;
		for (let i = 0; i < LEN; i++, pow *= 3) {
			if (homes & (1 << i)) p += 2 * pow;
			else if (SPARE[g[i]] > 0) {
				SPARE[g[i]]--;
				p += pow;
			}
		}
		for (let i = 0; i < LEN; i++) SPARE[a[i]] = 0;
		return p;
	}
	/** "20100" from a pattern number. */
	const patternText = (p) => {
		let s = "";
		for (let i = 0; i < LEN; i++, p = Math.floor(p / 3)) s += p % 3;
		return s;
	};

	/** Is `word` a guess at all (five letters, in the list)? */
	const isWord = (word) => typeof word === "string" && word.length === LEN && ALLOWED.has(word);

	/**
	 * The strict rule ("use your hints"): every home letter stays where it
	 * was found, and every near letter is used again (as many as were found).
	 * Returns why `word` breaks it, or null. `rows`: [{ w, m }].
	 */
	function strictMiss(rows, word) {
		const nth = ["1st", "2nd", "3rd", "4th", "5th"];
		for (const { w, m } of rows) {
			for (let i = 0; i < LEN; i++) if (m[i] === "2" && word[i] !== w[i]) return `Keep ${w[i].toUpperCase()} in the ${nth[i]} place`;
			const need = {};
			for (let i = 0; i < LEN; i++) if (m[i] !== "0") need[w[i]] = (need[w[i]] ?? 0) + 1;
			for (const [c, k] of Object.entries(need)) {
				let have = 0;
				for (const ch of word) if (ch === c) have++;
				if (have < k) return k > 1 ? `Use the ${k} ${c.toUpperCase()}s you found` : `Use the ${c.toUpperCase()} you found`;
			}
		}
		return null;
	}

	// ------------------------------------------------------------ seeding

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

	/** "2026-12-13", in the player's own time zone. */
	const today = (now = new Date()) =>
		`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

	const clock = (ms) => {
		const s = Math.floor(ms / 1000);
		const h = Math.floor(s / 3600);
		const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, "0");
		return `${h ? h + ":" : ""}${mm}:${String(s % 60).padStart(2, "0")}`;
	};

	// ------------------------------------------------------------ dealing
	//
	// Today's word: one fixed shuffle of the answers, a day a word, so no
	// word comes back as a daily for as many days as there are answers
	// (about seven years). A new word: drawn from the run's seed among the
	// answers this device has not been dealt yet (its deck, kept by the
	// page: long-play variety), so nothing repeats until every one has been
	// dealt; then the deck starts again (never with the word just played).

	let dailyOrder = null;
	/** The answers in today's-word order (a fixed shuffle of this list). */
	function dailyShuffle() {
		if (dailyOrder) return dailyOrder;
		const rng = rngFrom(hashString(`five-letters:daily:${LIST_ID}`));
		const o = Array.from(ANSWERS, (_, i) => i);
		for (let i = o.length - 1; i > 0; i--) {
			const j = Math.floor(rng() * (i + 1));
			[o[i], o[j]] = [o[j], o[i]];
		}
		return (dailyOrder = o);
	}
	/** Days from 2026-01-01 to `date` ("YYYY-MM-DD"), by the calendar alone. */
	const dayNumber = (date) => {
		const [y, m, d] = date.split("-").map(Number);
		return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(2026, 0, 1)) / 86_400_000);
	};
	/** Today's word, as an index into ANSWERS: the same on every phone that day. */
	function dailyIndex(date) {
		const o = dailyShuffle();
		const n = dayNumber(date);
		return o[((n % o.length) + o.length) % o.length];
	}

	/**
	 * A new word for a run's `seed` and `match`, as an index into ANSWERS,
	 * from those `seen` (a Set of indices) does not hold. `last`: the word
	 * just played, never dealt again at once even when the deck starts over.
	 * Returns { index, fresh } — `fresh`: the deck was spent and started again.
	 */
	function drawNew(key, seen, last = -1) {
		const rng = rngFrom(hashString(key));
		let open = [];
		for (let i = 0; i < ANSWERS.length; i++) if (!seen.has(i)) open.push(i);
		let fresh = false;
		if (!open.length) {
			fresh = true;
			open = Array.from(ANSWERS, (_, i) => i).filter((i) => i !== last);
		}
		return { index: open[Math.floor(rng() * open.length)], fresh };
	}
	const seedKey = (seed, match) => `five-letters:seed:${seed >>> 0}:${match}`;

	/**
	 * A device's deck of dealt words, as the page keeps it (storage):
	 * { id (the list's, so a new list starts a new deck), bits } — one bit
	 * an answer, base64. These turn it to and from a Set.
	 */
	function deckFrom(saved) {
		const seen = new Set();
		if (!saved || saved.id !== LIST_ID || typeof saved.bits !== "string") return seen;
		let bytes;
		try {
			bytes = Uint8Array.from(atob(saved.bits), (c) => c.charCodeAt(0));
		} catch {
			return seen;
		}
		for (let i = 0; i < ANSWERS.length; i++) if (bytes[i >> 3] & (1 << (i & 7))) seen.add(i);
		return seen;
	}
	function deckTo(seen) {
		const bytes = new Uint8Array(Math.ceil(ANSWERS.length / 8));
		for (const i of seen) if (i >= 0 && i < ANSWERS.length) bytes[i >> 3] |= 1 << (i & 7);
		let s = "";
		for (const b of bytes) s += String.fromCharCode(b);
		return { id: LIST_ID, bits: btoa(s) };
	}

	// ------------------------------------------------------------ the bots
	//
	// A bot keeps the answers that fit every mark it has seen (its
	// candidates), and guesses one of them: most often the one that would
	// split the rest into the most, and the smallest, groups by the marks it
	// would get back (entropy), measured on a sample so one guess costs a
	// few milliseconds; sometimes the second or third best; a third of the
	// time a hunch, any candidate at all; and early on, two guesses in five a
	// slip, as if it forgot its near marks — so it is good, and beatable.
	// Its first guess is one of the answers with the most common letters, a
	// different one each race. test-five-letters.mjs holds its numbers: in
	// six nearly always, near four on average.

	const PROBES = 36; // candidates weighed per guess, at most
	const AGAINST = 240; // candidates each is weighed against, at most
	const HUNCH = 0.35;
	const SLIP = 0.4;
	let openers = null;
	/** The 120 answers whose letters (each once) are commonest in the answers, in their places too. */
	function openersOf() {
		if (openers) return openers;
		const at = Array.from({ length: LEN }, () => new Float64Array(26));
		const any = new Float64Array(26);
		for (const w of ANSWERS) {
			const seen = new Set();
			for (let i = 0; i < LEN; i++) {
				const c = w.charCodeAt(i) - 97;
				at[i][c]++;
				if (!seen.has(c)) any[c]++;
				seen.add(c);
			}
		}
		const worth = (w) => {
			const seen = new Set(w);
			if (seen.size < LEN) return 0;
			let v = 0;
			for (let i = 0; i < LEN; i++) {
				const c = w.charCodeAt(i) - 97;
				v += any[c] + 0.5 * at[i][c];
			}
			return v;
		};
		openers = ANSWERS.map((w, i) => [i, worth(w)]).sort((a, b) => b[1] - a[1]).slice(0, 120).map(([i]) => i);
		return openers;
	}

	let codes = null;
	const answerCodes = () => (codes ??= ANSWERS.map(codesOf));
	const COUNTS = new Uint16Array(243);

	/** The candidates left after `rows` ([{ w, m }]): indices into ANSWERS. `from`: a list already filtered by some of them. */
	function candidatesOf(rows, from = null, skip = 0) {
		const A = answerCodes();
		let list = from ?? Array.from(ANSWERS, (_, i) => i);
		for (let r = skip; r < rows.length; r++) {
			const g = codesOf(rows[r].w);
			const want = rows[r].m;
			let p = 0;
			for (let i = LEN - 1; i >= 0; i--) p = p * 3 + Number(want[i]);
			list = list.filter((i) => patternOf(g, A[i]) === p);
		}
		return list;
	}

	/**
	 * The answers a player who forgot every near mark would still try: the
	 * homes in their places, no letter that was out (and not found elsewhere
	 * in its row). A bot's slip.
	 */
	function looseOf(rows) {
		return ANSWERS.filter((w) =>
			rows.every(({ w: g, m }) => {
				for (let i = 0; i < LEN; i++) {
					if (m[i] === "2" && w[i] !== g[i]) return false;
					if (m[i] === "0" && w.includes(g[i]) && ![...g].some((c, j) => c === g[i] && m[j] !== "0")) return false;
				}
				return true;
			}),
		);
	}

	/** How evenly guess `g` splits `against` by its marks (bits). */
	function entropyOf(g, against) {
		const A = answerCodes();
		COUNTS.fill(0);
		for (const i of against) COUNTS[patternOf(g, A[i])]++;
		const n = against.length;
		let h = 0;
		for (let p = 0; p < 243; p++) {
			const k = COUNTS[p];
			if (k) h -= (k / n) * Math.log2(k / n);
		}
		return h;
	}

	/** `k` items of `list` drawn without replacement (all of it when shorter). */
	function sample(list, k, random) {
		if (list.length <= k) return list;
		const a = list.slice();
		for (let i = 0; i < k; i++) {
			const j = i + Math.floor(random() * (a.length - i));
			[a[i], a[j]] = [a[j], a[i]];
		}
		return a.slice(0, k);
	}

	/**
	 * A bot's next guess, given its rows so far: a word. `cache`: { k, list }
	 * (its candidates after k rows), kept between calls and updated here.
	 */
	function botGuess(rows, random = Math.random, cache = {}) {
		if (!rows.length) {
			const o = openersOf();
			return ANSWERS[o[Math.floor(random() * o.length)]];
		}
		const list = cache.list && cache.k <= rows.length ? candidatesOf(rows, cache.list, cache.k) : candidatesOf(rows);
		cache.list = list;
		cache.k = rows.length;
		if (!list.length) return ANSWERS[0]; // cannot happen: the answer always fits its own marks
		if (rows.length <= 3 && list.length > 2 && random() < SLIP) {
			const loose = looseOf(rows);
			return loose[Math.floor(random() * loose.length)];
		}
		if (list.length <= 2 || random() < HUNCH) return ANSWERS[list[Math.floor(random() * list.length)]];
		const A = answerCodes();
		const against = sample(list, AGAINST, random);
		const scored = sample(list, PROBES, random)
			.map((i) => [i, entropyOf(A[i], against) + (random() * 0.15)])
			.sort((a, b) => b[1] - a[1]);
		const r = random();
		const pick = r < 0.5 ? 0 : r < 0.8 ? 1 : 2;
		return ANSWERS[scored[Math.min(pick, scored.length - 1)][0]];
	}

	// ------------------------------------------------------------ the race

	/** Bots think this long before a guess (ms, a range): read the marks, think, type. */
	const BOT_FIRST = [7000, 14000];
	const BOT_NEXT = [12000, 26000];
	/** The most bots one poll plays, so a poll stays short whatever the table. */
	const BOTS_A_POLL = 3;
	/** The most a takeover adds to the race's clock for the time since the heir's copy was taken. */
	const TAKEOVER_MAX_MS = 10 * 60_000;
	const WORDS = ["new", "daily"];

	/** A row's worth, for the places of those who did not get the word: homes count 2, nears 1; their best row. */
	const best = (rows) => rows.reduce((b, { m }) => Math.max(b, [...m].reduce((a, d) => a + Number(d), 0)), 0);

	/**
	 * Places at the end: those who got the word, by fewer guesses, then by
	 * time; then those who did not, by their best row, then by time; then
	 * those who left. Equal on all of it share a place.
	 * `done`: id → { solved, n, ms }; `rows`: id → [{ w, m }].
	 */
	function standings(players, done, rows, left = {}) {
		const key = (id) => {
			const d = done[id];
			if (left[id]) return [2, 0, 0];
			if (d?.solved) return [0, d.n, d.ms];
			return [1, -best(rows[id] ?? []), d?.ms ?? Infinity];
		};
		const sorted = players.slice().sort((a, b) => {
			const x = key(a);
			const y = key(b);
			return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
		});
		const places = [];
		for (const id of sorted) {
			const last = places[places.length - 1];
			const k = key(id);
			const was = last && key(last[0]);
			if (was && was[0] === k[0] && (k[0] === 2 || (was[1] === k[1] && was[2] === k[2]))) last.push(id);
			else places.push([id]);
		}
		return places;
	}

	/**
	 * The managed rules. `host()`: the host's id (the setup is theirs).
	 * `deck`: this device's dealt words — { seen() → Set of indices,
	 * mark(index, fresh) } (the page keeps it in storage). `last()`: the
	 * host's last choices, for a first game's setup.
	 */
	function race({ host = () => null, now = () => Date.now(), random = Math.random, deck = null, last = () => null } = {}) {
		let s = null;
		const caches = new Map(); // bot id → its candidates (botGuess), not in the snapshot
		const think = (from, first) => {
			const [a, b] = first ? BOT_FIRST : BOT_NEXT;
			return from + a + random() * (b - a);
		};
		const optsOf = (o) => ({ strict: o?.strict === true, word: o?.word === "daily" ? "daily" : "new" });
		const word = () => ANSWERS[s.answer];

		/** Deal the word: "daily" (today's) or "new" (from the run's seed and this device's deck). */
		function start(how) {
			const date = today(new Date(now()));
			const daily = how === "daily";
			let index;
			let fresh = false;
			if (daily) index = dailyIndex(date);
			else {
				const key = s.seed != null ? seedKey(s.seed, s.match + 1) : `five-letters:random:${(random() * 2 ** 32) >>> 0}`;
				let seen = new Set();
				try {
					seen = deck?.seen() ?? seen;
				} catch {}
				({ index, fresh } = drawNew(key, seen, s.answer ?? -1));
			}
			// Dealt on this device: not dealt here again until the deck is spent (today's word too).
			try {
				deck?.mark(index, fresh);
			} catch {}
			caches.clear();
			Object.assign(s, {
				match: s.match + 1,
				race: `${((random() * 2 ** 32) >>> 0).toString(36)}${((random() * 2 ** 32) >>> 0).toString(36)}`,
				phase: "play",
				daily: daily ? date : null,
				answer: index,
				rows: Object.fromEntries(s.players.map((id) => [id, []])),
				done: {},
				next: null,
				startedAt: now(),
			});
			s.due = Object.fromEntries(s.bots.map((id) => [id, think(s.startedAt, true)]));
		}

		const gone = (id) => !!s.left?.[id];
		/** Everyone has the word, is out of rows, or has left: the race is over. */
		const settle = () => {
			if (s.phase === "play" && s.players.every((id) => gone(id) || s.done[id])) s.phase = "over";
		};

		/** Put a guess down for `id` (checked already): marked, and done on the word or the last row. */
		function put(id, w) {
			const m = marksOf(w, word());
			const rows = s.rows[id];
			rows.push({ w, m });
			const ms = Math.max(0, Math.round(now() - s.startedAt));
			if (m === "22222") s.done[id] = { solved: true, n: rows.length, ms };
			else if (rows.length >= ROWS) s.done[id] = { solved: false, n: rows.length, ms };
			settle();
			return m;
		}

		return {
			init({ seats, seed, match }) {
				const prev = s;
				let saved = null;
				try {
					saved = prev ? (prev.next ?? { strict: prev.strict, word: "new" }) : last();
				} catch {}
				const o = optsOf(saved);
				s = {
					match: prev?.match ?? 0, // words dealt in this run
					race: null, // this race's id (start): a phone's saved typing is keyed by it
					phase: "setup", // "setup" | "play" | "over"
					seed: Number.isInteger(seed) ? seed >>> 0 : null,
					strict: o.strict,
					next: null, // the next game's choices, picked at the end
					daily: null,
					answer: prev?.answer ?? null, // an index into ANSWERS: never in a view before the end
					rows: {}, // id → [{ w, m }]
					done: {}, // id → { solved, n, ms }
					left: {}, // id → true: left the party
					players: seats.map((p) => p.id),
					names: Object.fromEntries(seats.map((p) => [p.id, String(p.name ?? "").slice(0, 24)])),
					seated: seats.length, // at the start: a friend leaving during setup keeps it a race
					bots: seats.filter((p) => p.bot && !p.local).map((p) => p.id),
					startedAt: 0,
					due: {},
				};
				if (prev && (match ?? 0) > 0) start(o.word);
			},

			apply({ action, by }) {
				const a = action ?? {};
				if (s.phase === "setup" && !a.start && "strict" in a) {
					if (by !== host()) return "only the host sets up";
					if (typeof a.strict !== "boolean") return "no such setting";
					s.strict = a.strict;
					return;
				}
				if (a.start) {
					if (by !== host()) return "only the host deals";
					if (s.phase !== "setup") return "a race is on";
					if (!WORDS.includes(a.start)) return "deal today's word or a new one";
					start(a.start);
					return;
				}
				if (a.guess) {
					const { match, n, word: w } = a.guess;
					if (s.phase !== "play" || match !== s.match) return "that race is over";
					if (!s.players.includes(by) || s.bots.includes(by)) return "not racing";
					if (gone(by)) return "out of the race";
					const rows = s.rows[by];
					// A guess carries the row it is for: one sent twice (a lost reply, a new host) is taken once.
					if (Number.isInteger(n) && n < rows.length) return;
					if (s.done[by]) return "your race is done";
					if (n !== rows.length) return "that row is not next";
					if (typeof w !== "string" || w.length !== LEN) return "five letters, please";
					const g = w.toLowerCase();
					if (!isWord(g)) return "not in the word list";
					if (s.strict) {
						const miss = strictMiss(rows, g);
						if (miss) return miss;
					}
					put(by, g);
					return;
				}
				if (a.bot) {
					if (!s.bots.includes(by)) return "not a bot";
					if (s.phase !== "play") return;
					const t = now();
					let played = 0;
					const due = s.bots.filter((id) => !gone(id) && !s.done[id] && s.due[id] <= t).sort((x, y) => s.due[x] - s.due[y]);
					for (const id of due) {
						if (played >= BOTS_A_POLL || s.phase !== "play") break;
						const cache = caches.get(id) ?? {};
						caches.set(id, cache);
						put(id, botGuess(s.rows[id], random, cache));
						played++;
						s.due[id] = think(t, false);
					}
					return;
				}
				return "unknown move";
			},

			/**
			 * What `seat` sees: its own rows, letters and marks; everyone's
			 * marks, never their letters; the word only once the race is over.
			 */
			view({ seat }) {
				const mine = s.players.includes(seat) ? s.rows[seat] ?? [] : null;
				const over = s.phase === "over";
				return {
					match: s.match,
					race: s.race,
					phase: s.phase,
					strict: s.strict,
					daily: s.daily,
					players: [...s.players],
					left: { ...s.left },
					you: mine ? { rows: mine.map(({ w, m }) => ({ w, m })), done: s.done[seat] ?? null } : null,
					boards: Object.fromEntries(
						s.players.map((id) => [id, { marks: (s.rows[id] ?? []).map((r) => r.m), solved: !!s.done[id]?.solved, done: !!s.done[id], ...(over && s.done[id] ? { ms: s.done[id].ms } : {}) }]),
					),
					answer: over && s.answer != null ? word() : null,
				};
			},

			/** The bot due soonest, while a race is on: the platform polls it. */
			turn() {
				if (s.phase !== "play") return [];
				const live = s.bots.filter((id) => !gone(id) && !s.done[id]);
				if (!live.length) return [];
				return [live.reduce((a, b) => ((s.due[b] ?? 0) < (s.due[a] ?? 0) ? b : a))];
			},
			bot: () => ({ bot: 1 }),

			/**
			 * Places at the end (the card says "YOU WIN" / "X WINS" on each
			 * phone). Never `scores`: guesses and times are not points, so
			 * nothing shows as a "best score"; they are in the details, and
			 * in seatFacts for the records. Alone, the title says it.
			 */
			result() {
				if (s.phase !== "over") return null;
				const ranking = standings(s.players, s.done, s.rows, s.left ?? {});
				const W = word().toUpperCase();
				const facts = { daily: !!s.daily, strict: s.strict };
				const seatFacts = Object.fromEntries(
					s.players.map((id) => {
						const d = s.done[id];
						return [id, { solved: !!d?.solved, guesses: (s.rows[id] ?? []).length, ...(d?.solved ? { ms: d.ms } : {}), ...(s.left?.[id] ? { left: true } : {}) }];
					}),
				);
				const line = (id) => {
					const d = s.done[id];
					if (s.left?.[id]) return "left";
					if (d?.solved) return `${d.n} of ${ROWS} · ${clock(d.ms)}`;
					return "not this time";
				};
				const details = [{ label: "The word", value: W }];
				if (s.daily) details.push({ label: "Today's word", value: s.daily });
				if (s.strict) details.push({ label: "Rule", value: "use your hints" });
				for (const id of ranking.flat()) if (details.length < 8) details.push({ label: (s.names?.[id] || "Player").slice(0, 32), value: line(id) });
				if ((s.seated ?? s.players.length) === 1) {
					const d = s.done[s.players[0]];
					return { kind: "coop", ranking, facts, seatFacts, details, title: d?.solved ? `GOT IT IN ${d.n} · ${clock(d.ms)}` : `IT WAS ${W}` };
				}
				return { kind: "ffa", ranking, facts, seatFacts, details, ...(ranking.flat().some((id) => s.done[id]?.solved) ? {} : { title: `NOBODY GOT ${W}` }) };
			},

			snapshot: () => JSON.parse(JSON.stringify({ ...s, due: {}, startedAt: 0, elapsed: now() - s.startedAt, takenAt: Date.now() })),
			restore({ snapshot }) {
				const t = now();
				// Race times are the wall clock's: the time since the copy was taken counts too (capped).
				const since = Number.isFinite(snapshot.takenAt) ? Math.max(0, Math.min(TAKEOVER_MAX_MS, Date.now() - snapshot.takenAt)) : 0;
				s = { ...JSON.parse(JSON.stringify(snapshot)), startedAt: t - (snapshot.elapsed ?? 0) - since };
				delete s.elapsed;
				delete s.takenAt;
				s.left ??= {};
				caches.clear();
				s.due = s.phase === "play" ? Object.fromEntries(s.bots.map((id) => [id, think(t, false)])) : {};
			},

			/**
			 * A player left the party for good: out of this race (placed after
			 * everyone who stayed), a bot no longer polled; nobody waits on them.
			 */
			leave({ seat }) {
				if (!s.players.includes(seat) || s.left?.[seat]) return false;
				if (s.phase === "setup") {
					s.players = s.players.filter((id) => id !== seat);
					s.bots = s.bots.filter((id) => id !== seat);
					return true;
				}
				s.left = { ...(s.left ?? {}), [seat]: true };
				settle();
				return true;
			},

			/** Not a rule: the next game's choices, for the host's page to offer at the end ("Next game: … · CHANGE"). */
			nextGame: () => optsOf(s.next ?? { strict: s.strict, word: "new" }),
			/** Not a rule: pick the next game's choices once this one is over (the host's page, on its own live rules). */
			setNext({ strict, word: w } = {}) {
				if (s.phase !== "over") return "only once the game is over";
				if (strict != null && typeof strict !== "boolean") return "no such setting";
				if (w != null && !WORDS.includes(w)) return "today's word or a new one";
				const n = optsOf(s.next ?? { strict: s.strict, word: "new" });
				s.next = optsOf({ ...n, ...(strict != null ? { strict } : {}), ...(w != null ? { word: w } : {}) });
			},
		};
	}

	globalThis.fiveLettersRules = {
		ANSWERS, ALLOWED, ALLOWED_LIST, LIST_ID, LEN, ROWS, BOT_FIRST, BOT_NEXT, BOTS_A_POLL, PROBES, AGAINST, HUNCH, TAKEOVER_MAX_MS,
		marksOf, codesOf, patternOf, patternText, isWord, strictMiss, rngFrom, hashString, today, clock,
		dailyIndex, dayNumber, drawNew, seedKey, deckFrom, deckTo, openersOf, candidatesOf, entropyOf, botGuess, standings, race,
	};
})();
