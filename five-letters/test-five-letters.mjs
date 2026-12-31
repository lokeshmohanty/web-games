#!/usr/bin/env node
/**
 * test-five-letters.mjs — the words, the marks, the dealer, the bots, the race.
 *
 *   node five-letters/test-five-letters.mjs
 *
 * The two things Guess the Word must never do: mark a guess wrongly (repeated
 * letters above all), and let a phone see what it should not — the word
 * before the end, or another player's letters. Both are checked here, with
 * the race played through the same managed rules the platform runs on the
 * host (SDK v2), every view of every seat read.
 */
import { readFileSync } from "node:fs";

// The lists and the rules alone: no document, no platform.
new Function(readFileSync(new URL("./five-letters-words.js", import.meta.url), "utf8"))();
new Function(readFileSync(new URL("./five-letters-themes.js", import.meta.url), "utf8"))();
new Function(readFileSync(new URL("./five-letters-rules.js", import.meta.url), "utf8"))();
const R = globalThis.fiveLettersRules;
const { ANSWERS, ALLOWED, ALLOWED_LIST, LIST_ID, ROWS, marksOf, codesOf, patternOf, patternText, isWord, strictMiss, rngFrom, dailyIndex, drawNew, seedKey, deckFrom, deckTo, openersOf, candidatesOf, botGuess, standings, clock, today } = R;

let failures = 0;
const check = (label, ok, detail = "") => {
	console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
	if (!ok) failures++;
};

// ---------------------------------------------------------------------------
console.log("\nthe words");

check(`every five-letter ENABLE word is a guess (${ALLOWED_LIST.length})`, ALLOWED_LIST.length === 8636 && ALLOWED.size === 8636);
check(`a large set of answers (${ANSWERS.length}), about 2,500 (2,400–3,500)`, ANSWERS.length >= 2400 && ANSWERS.length <= 3500);
check("every answer is five lower-case letters, once, and a guess too", new Set(ANSWERS).size === ANSWERS.length && ANSWERS.every((w) => /^[a-z]{5}$/.test(w) && ALLOWED.has(w)));
check("the lists carry an id (a deck from another list is not used)", /^[0-9a-f]{12}$/.test(LIST_ID));
{
	// Plurals in -s are left out: a word ending in s (not ss) whose stem is a four-letter guess is never an answer.
	const sEnd = ANSWERS.filter((w) => w.endsWith("s") && !w.endsWith("ss"));
	check(`answers ending in a single s are few (${sEnd.length}: ${sEnd.slice(0, 12).join(" ")}…), none of them -es or -ies plurals`, sEnd.length < 60 && !sEnd.some((w) => /ies$/.test(w)));
	const offensive = ["bitch", "whore", "pussy", "penis", "slave", "raped", "chink", "squaw"].filter((w) => ANSWERS.includes(w));
	check("no offensive answer (the skip list)", !offensive.length, offensive.join(" "));
	check("words most players know are answers", ["crane", "house", "light", "water", "plant", "smile", "sugar", "track"].every((w) => ANSWERS.includes(w)));
	check("guesses that are not answers are still guesses", ["aahed", "cards", "zymes"].every((w) => ALLOWED.has(w) && !ANSWERS.includes(w)));
}

// ---------------------------------------------------------------------------
console.log("\nthe marks");

const cases = [
	["crane", "crane", "22222", "the word itself"],
	["trace", "crane", "12202", "the C in the word, elsewhere; R, A, E in place"],
	["abbey", "babes", "11220", "two Bs guessed, one in place: the other near (the word has two)"],
	["abide", "speed", "00101", "two Es guessed, the word has one: the first near, the second out"],
	["there", "eerie", "10102", "three Es guessed, the word has two: the last in place, the first near, the middle out"],
	["hello", "lolly", "01220", "three Ls guessed, the word has two, both in place: the first L out"],
	["skill", "lolly", "10020", "three Ls guessed, the word has two: one in place, the first near, the middle out"],
	["array", "rarer", "11200", "an R in place, the spare R near, the third R out; the A near"],
	["fluff", "fifty", "20100", "three Fs in the word, two guessed: one in place, one near"],
	["eerie", "geese", "02102", "repeated letters on both sides: two in place, the spare E near"],
];
for (const [answer, guess, want, why] of cases) {
	const got = marksOf(guess, answer);
	check(`${guess.toUpperCase()} against ${answer.toUpperCase()}: ${want} — ${why}`, got === want, got);
}
{
	// The bots' fast marks are the same marks, on any pair.
	const rng = rngFrom(5);
	let differ = 0;
	for (let k = 0; k < 20_000; k++) {
		const g = ALLOWED_LIST[Math.floor(rng() * ALLOWED_LIST.length)];
		const a = ANSWERS[Math.floor(rng() * ANSWERS.length)];
		if (patternText(patternOf(codesOf(g), codesOf(a))) !== marksOf(g, a)) differ++;
	}
	check("the fast marks (numbers) equal the marks on 20,000 pairs", differ === 0, `${differ} differ`);
}

console.log("\nchecking a guess");
check("a word in the list is a guess", isWord("crane") && isWord("aahed"));
check("not five letters, upper case or not a word: not a guess", !isWord("cran") && !isWord("cranes") && !isWord("CRANE") && !isWord("xxxxx") && !isWord(null));
{
	const rows = [{ w: "crane", m: marksOf("crane", "trace") }];
	check("the strict rule: a home letter must stay", strictMiss(rows, "brace") === null && /Keep R in the 2nd place/.test(strictMiss(rows, "rocks") ?? ""));
	const near = [{ w: "speed", m: marksOf("speed", "abide") }];
	check("…and a near letter must be used", /Use the E you found/.test(strictMiss(near, "dolly") ?? "") && strictMiss(near, "ended") === null);
	const two = [{ w: "babes", m: marksOf("babes", "abbey") }];
	check("…as many as were found", /Use the 2 Bs you found/.test(strictMiss(two, "orbed") ?? "") && strictMiss(two, "abbey") === null, strictMiss(two, "orbed"));
}

// ---------------------------------------------------------------------------
console.log("\ndealing");

{
	const d = "2026-12-13";
	check("today's word is the same for everyone that day", dailyIndex(d) === dailyIndex(d));
	const days = new Set();
	const start = Date.UTC(2026, 0, 1);
	for (let k = 0; k < ANSWERS.length; k++) {
		const t = new Date(start + k * 86_400_000);
		days.add(dailyIndex(`${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`));
	}
	check(`no word is today's twice in ${ANSWERS.length} days (about seven years)`, days.size === ANSWERS.length);
	check("today in the player's time zone", /^\d{4}-\d\d-\d\d$/.test(today()));
}
{
	const a = drawNew(seedKey(42, 1), new Set());
	const b = drawNew(seedKey(42, 1), new Set());
	const c = drawNew(seedKey(42, 2), new Set());
	check("a run's seed deals the same word on the same deck (seeded)", a.index === b.index && !a.fresh);
	check("…and the next match another", a.index !== c.index);
	const seen = new Set([a.index]);
	check("a word this device was dealt is not dealt again", drawNew(seedKey(42, 1), seen).index !== a.index);
}
{
	// The deck: nothing twice until every answer has been dealt, then it starts again.
	const seen = new Set();
	let dup = 0;
	let last = -1;
	for (let k = 0; k < ANSWERS.length; k++) {
		const d = drawNew(seedKey(7, k + 1), seen, last);
		if (seen.has(d.index) || d.fresh) dup++;
		seen.add(d.index);
		last = d.index;
	}
	check(`${ANSWERS.length} words dealt one by one: every one different`, dup === 0 && seen.size === ANSWERS.length);
	const again = drawNew(seedKey(7, 99999), seen, last);
	check("…then the deck starts again, never with the word just played", again.fresh && again.index !== last);
	const saved = deckTo(new Set([0, 5, 2400, 77]));
	const back = deckFrom(saved);
	check(`a deck kept in storage comes back whole (${JSON.stringify(saved).length} bytes for the whole list)`, back.size === 4 && [0, 5, 2400, 77].every((i) => back.has(i)));
	check("a deck from another list, or broken, is an empty one", deckFrom({ ...saved, id: "other" }).size === 0 && deckFrom({ id: LIST_ID, bits: "!!" }).size === 0 && deckFrom(null).size === 0);
	const big = deckTo(new Set(ANSWERS.map((_, i) => i)));
	check(`the whole deck fits storage easily (${JSON.stringify(big).length} bytes)`, JSON.stringify(big).length < 1000 && deckFrom(big).size === ANSWERS.length);
}

// ---------------------------------------------------------------------------
console.log("\nthe race");

/** A device's deck, kept in memory (the page keeps it in storage). */
function memDeck(start = []) {
	let seen = new Set(start);
	return {
		seen: () => new Set(seen),
		mark(i, fresh) {
			if (fresh) seen = new Set();
			seen.add(i);
		},
		get size() {
			return seen.size;
		},
	};
}
const word = (rules) => ANSWERS[rules.snapshot().answer];
/** A wrong guess for a word: a guess that is not it. */
const other = (w, k = 0) => ALLOWED_LIST.filter((g) => g !== w)[k * 97];

{
	// Who sees what: every seat's view, every step.
	let t = 0;
	const seats = [{ id: "host", name: "Asha", bot: false }, { id: "guest", name: "Ben", bot: false }, { id: "bot_1", name: "Bot", bot: true }];
	const rules = R.race({ host: () => "host", now: () => t, random: rngFrom(3), deck: memDeck() });
	rules.init({ seats, seed: 77, match: 0 });
	check("a first game opens on the setup", rules.view({ seat: "host" }).phase === "setup");
	check("…with the guess timer at 60 s and normal bots (the defaults with others)", rules.view({ seat: "host" }).timer === 60 && rules.view({ seat: "host" }).level === "normal");
	rules.apply({ action: { timer: 0 }, by: "host" }); // this test moves the clock in big steps
	check("only the host sets up and deals", typeof rules.apply({ action: { strict: true }, by: "guest" }) === "string" && typeof rules.apply({ action: { start: "new" }, by: "guest" }) === "string");
	rules.apply({ action: { start: "new" }, by: "host" });
	const W = word(rules);
	const said = [];
	const leaks = [];
	const looks = () => {
		for (const seat of ["host", "guest", "bot_1", null, "late"]) {
			const v = rules.view({ seat });
			const text = JSON.stringify(v);
			const own = new Set((v.you?.rows ?? []).map((r) => r.w));
			if (v.phase !== "over" && v.answer !== null) leaks.push(`${seat}: the answer field`);
			if (v.phase !== "over" && text.includes(`"${W}"`) && !own.has(W)) leaks.push(`${seat}: the word`);
			for (const id of ["host", "guest", "bot_1"]) {
				if (id === seat) continue;
				for (const r of rules.snapshot().rows[id] ?? []) if (text.includes(`"${r.w}"`) && !own.has(r.w) && !(v.phase === "over" && r.w === W)) leaks.push(`${seat}: ${id}'s ${r.w}`);
			}
			if (/"answer":\d/.test(text) || /"index"/.test(text)) leaks.push(`${seat}: an index`);
		}
	};
	looks();
	let v = rules.view({ seat: "guest" });
	check("a phone's view at the start: no word, no rows", v.answer === null && v.you.rows.length === 0 && v.boards.host.marks.length === 0);
	// Guesses: two each, the guest's first not a word.
	said.push(rules.apply({ action: { guess: { match: v.match, n: 0, word: "qzxvy" } }, by: "guest" }));
	check("a word not in the list is refused, and says so", said[0] === "not in the word list");
	check("…as is the wrong row, the wrong match, five letters too few", rules.apply({ action: { guess: { match: v.match, n: 1, word: "crane" } }, by: "guest" }) === "that row is not next"
		&& rules.apply({ action: { guess: { match: v.match - 1, n: 0, word: "crane" } }, by: "guest" }) === "that race is over"
		&& rules.apply({ action: { guess: { match: v.match, n: 0, word: "cran" } }, by: "guest" }) === "five letters, please");
	for (const [by, g] of [["guest", other(W, 1)], ["host", other(W, 2)], ["guest", other(W, 3)], ["host", other(W, 4)]]) {
		t += 4000;
		const n = rules.view({ seat: by }).you.rows.length;
		said.push(rules.apply({ action: { guess: { match: v.match, n, word: g.toUpperCase() } }, by }));
		looks();
	}
	check("guesses in capitals are taken (as lower case)", said.slice(1).every((x) => x === undefined));
	const before = rules.view({ seat: "guest" }).you.rows.length;
	check("a guess sent twice (the same row) is taken once", rules.apply({ action: { guess: { match: v.match, n: 0, word: other(W, 9) } }, by: "guest" }) === undefined && rules.view({ seat: "guest" }).you.rows.length === before);
	for (let k = 0; k < 120 && rules.view({ seat: "host" }).boards.bot_1.marks.length < 2; k++) {
		t += 1000;
		rules.apply({ action: { bot: 1 }, by: "bot_1" });
	}
	looks();
	v = rules.view({ seat: "guest" });
	check("the guest's view: its own rows with letters and marks", v.you.rows.length === 2 && v.you.rows.every((r) => /^[a-z]{5}$/.test(r.w) && /^[012]{5}$/.test(r.m)));
	check("…everyone's marks, and no one else's letters", v.boards.host.marks.length === 2 && v.boards.bot_1.marks.length >= 2 && !("rows" in v.boards.host) && Object.values(v.boards).every((b) => b.marks.every((m) => /^[012]{5}$/.test(m)) && Object.keys(b).every((k) => ["marks", "late", "rowAt", "solved", "done", "ms"].includes(k))));
	check("a spectator's view: marks only, no rows of its own", rules.view({ seat: null }).you === null);
	check("the rules' refusals never name the word", said.every((x) => x === undefined || !String(x).includes(W)));
	// The guest gets it; the host runs out; the bot finishes.
	t += 5000;
	rules.apply({ action: { guess: { match: v.match, n: 2, word: W } }, by: "guest" });
	looks();
	v = rules.view({ seat: "guest" });
	check("the word guessed: all in place, done, and the race goes on for the rest", v.you.done?.solved === true && v.you.done.n === 3 && v.you.rows[2].m === "22222" && v.phase === "play");
	check("…the others see that row as marks only", rules.view({ seat: "host" }).boards.guest.marks[2] === "22222" && !JSON.stringify(rules.view({ seat: "host" })).includes(`"${W}"`));
	check("…and the guest can guess no more", rules.apply({ action: { guess: { match: v.match, n: 3, word: other(W, 5) } }, by: "guest" }) === "your race is done");
	for (let n = 2; n < ROWS; n++) {
		t += 3000;
		rules.apply({ action: { guess: { match: v.match, n, word: other(W, 10 + n) } }, by: "host" });
		looks();
	}
	check("six rows without it: done, not solved", rules.view({ seat: "host" }).you.done?.solved === false && rules.view({ seat: "host" }).you.rows.length === ROWS);
	for (let k = 0; k < 400 && rules.view({ seat: "host" }).phase === "play"; k++) {
		t += 1000;
		rules.apply({ action: { bot: 1 }, by: "bot_1" });
		looks();
	}
	check(`no view ever held the word before the end, or another's letters (${leaks.length} leaks)`, !leaks.length, leaks.slice(0, 4).join("; "));
	v = rules.view({ seat: "guest" });
	check("over once everyone is done; now every view shows the word", v.phase === "over" && ["host", "guest", "bot_1", null].every((seat) => rules.view({ seat }).answer === W));
	check("…but still no one else's letters", Object.values(rules.view({ seat: "host" }).boards).every((b) => Object.keys(b).every((k) => ["marks", "late", "rowAt", "solved", "done", "ms"].includes(k))));
	const r = rules.result();
	check("a race's result is free-for-all (kindFits ffa), no scores", r.kind === "ffa" && !("scores" in r), JSON.stringify(r));
	check("the details say the word and each player", r.details[0].value === W.toUpperCase() && r.details.some((d) => d.label === "Ben" && /^3 of 6 · /.test(d.value)), JSON.stringify(r.details));
	check("seatFacts carry solved, guesses and time for the records", r.seatFacts.guest.solved === true && r.seatFacts.guest.guesses === 3 && Number.isFinite(r.seatFacts.guest.ms) && r.seatFacts.host.solved === false && !("ms" in r.seatFacts.host));
}

{
	// The ranking: got it first, then fewer guesses, then time; then the best row; then who left.
	const done = { a: { solved: true, n: 3, ms: 30_000 }, b: { solved: true, n: 3, ms: 20_000 }, c: { solved: true, n: 2, ms: 90_000 }, d: { solved: false, n: 6, ms: 50_000 }, e: { solved: false, n: 6, ms: 40_000 }, g: { solved: true, n: 3, ms: 20_000 } };
	const rows = { d: [{ w: "xxxxx", m: "22200" }], e: [{ w: "xxxxx", m: "21000" }], f: [] };
	const places = standings(["a", "b", "c", "d", "e", "f", "g"], done, rows, { f: true });
	check("fewer guesses beat a quicker time; equal guesses and time share a place; the best row orders the rest; a leaver last", JSON.stringify(places) === '[["c"],["b","g"],["a"],["d"],["e"],["f"]]', JSON.stringify(places));
}

/** A race of people (who never guess unless told) and bots, with a clock the test moves. */
function table(people, bots, { seed = 9, host = people[0] ?? "host", strict = false, random = rngFrom(11), timer = 0, level = null } = {}) {
	// `level`: one of LEVELS' own names; the platform's picker sends easy / medium / hard.
	const botLevel = { easy: "easy", normal: "medium", sharp: "hard" }[level];
	const clock = { t: 0 };
	const seats = [...people.map((id) => ({ id, name: id, bot: false })), ...Array.from({ length: bots }, (_, i) => ({ id: `bot_${i + 1}`, name: `Bot ${i + 1}`, bot: true }))];
	const rules = R.race({ host: () => host, now: () => clock.t, random, deck: memDeck() });
	rules.init({ seats, seed, match: 0, opts: botLevel ? { botLevel } : {} });
	if (strict) rules.apply({ action: { strict: true }, by: host });
	rules.apply({ action: { timer }, by: host });
	return { rules, clock, seats };
}
/** Poll the bots as the platform does (0.6–1.1 s apart) until the race ends or `until` says. */
function runBots(rules, clock, { until = () => false, limit = 20_000 } = {}) {
	let polls = 0;
	let slowest = 0;
	let refused = 0;
	while (rules.view({ seat: null }).phase === "play" && !until() && polls < limit) {
		clock.t += 600 + ((polls * 37) % 500);
		const [who] = rules.turn();
		if (!who) break;
		const t0 = performance.now();
		const out = rules.apply({ action: rules.bot({ seat: who }), by: who });
		slowest = Math.max(slowest, performance.now() - t0);
		if (out !== undefined) refused++;
		polls++;
	}
	return { polls, slowest, refused };
}

{
	// Alone: a co-op result, its title says it, never a score.
	const { rules } = table(["me"], 0);
	rules.apply({ action: { start: "new" }, by: "me" });
	const W = word(rules);
	rules.apply({ action: { guess: { match: 1, n: 0, word: other(W) } }, by: "me" });
	rules.apply({ action: { guess: { match: 1, n: 1, word: W } }, by: "me" });
	const r = rules.result();
	check("alone: a co-op result titled GOT IT IN 2, no scores", r?.kind === "coop" && /^GOT IT IN 2 · \d+:\d\d$/.test(r.title) && !("scores" in r), JSON.stringify(r));
	const lost = table(["me"], 0, { seed: 10 }).rules;
	lost.apply({ action: { start: "new" }, by: "me" });
	const W2 = word(lost);
	for (let n = 0; n < ROWS; n++) lost.apply({ action: { guess: { match: 1, n, word: other(W2, n) } }, by: "me" });
	check("alone, out of guesses: IT WAS <WORD>", lost.result()?.title === `IT WAS ${W2.toUpperCase()}`);
	check("alone: solved is true on a got word, false on a lost one", r.solved === true && lost.result().solved === false);
	check("a new word carries no daily date", r.facts.daily === false && !("dailyDate" in r.facts));
}

{
	// The strict rule, on the host.
	const { rules } = table(["me", "you"], 0, { strict: true });
	rules.apply({ action: { start: "new" }, by: "me" });
	const W = word(rules);
	let n = 0;
	let g = null;
	// A first guess with a letter in place.
	for (const w of ALLOWED_LIST) if (marksOf(w, W).includes("2") && w !== W) {
		g = w;
		break;
	}
	rules.apply({ action: { guess: { match: 1, n: n++, word: g } }, by: "me" });
	const i = marksOf(g, W).indexOf("2");
	const breaks = ALLOWED_LIST.find((w) => w[i] !== g[i]);
	const out = rules.apply({ action: { guess: { match: 1, n, word: breaks } }, by: "me" });
	check(`the strict rule refuses a guess that drops a letter in place (${out})`, typeof out === "string" && out.startsWith("Keep "));
	check("…and not when it is off", (() => {
		const o = table(["me", "you"], 0).rules;
		o.apply({ action: { start: "new" }, by: "me" });
		o.apply({ action: { guess: { match: 1, n: 0, word: g } }, by: "me" });
		return o.apply({ action: { guess: { match: 1, n: 1, word: breaks } }, by: "me" }) === undefined;
	})());
}

console.log("\nleaving");
{
	// A friend leaving during the setup: still a race (seated at the start), never a co-op.
	const { rules } = table(["me", "you"], 0);
	check("leave in the setup is taken", rules.leave({ seat: "you" }) === true);
	rules.apply({ action: { start: "new" }, by: "me" });
	const W = word(rules);
	rules.apply({ action: { guess: { match: 1, n: 0, word: W } }, by: "me" });
	const r = rules.result();
	check("…the race is the one player's, and its result still ffa (not co-op), titled THE OTHERS LEFT (not YOU WIN)", r?.kind === "ffa" && JSON.stringify(r.ranking) === '[["me"]]' && r.title === "THE OTHERS LEFT", JSON.stringify(r));
}
{
	// Leaving mid-race: nobody waits on the leaver.
	const { rules, clock } = table(["me", "you"], 1);
	rules.apply({ action: { start: "new" }, by: "me" });
	const W = word(rules);
	clock.t = 5000;
	rules.apply({ action: { guess: { match: 1, n: 0, word: W } }, by: "me" });
	runBots(rules, clock);
	check("one player still out: the race waits", rules.view({ seat: "me" }).phase === "play");
	check("leave mid-race is taken once", rules.leave({ seat: "you" }) === true && rules.leave({ seat: "you" }) === false && rules.leave({ seat: "nobody" }) === false);
	check("…and the race ends, nobody stalled on the leaver", rules.view({ seat: "me" }).phase === "over");
	const r = rules.result();
	check("…who is placed last, shown as left", r.ranking.at(-1).includes("you") && r.seatFacts.you.left === true && rules.view({ seat: "me" }).left.you === true);
	check("…and whose guesses are no longer taken", typeof rules.apply({ action: { guess: { match: 1, n: 0, word: "crane" } }, by: "you" }) === "string");
	const all = table(["a", "b"], 1).rules;
	all.apply({ action: { start: "new" }, by: "a" });
	for (const id of ["a", "b", "bot_1"]) all.leave({ seat: id });
	check("everyone gone: the race ends, NOBODY GOT it", all.view({ seat: null }).phase === "over" && /^NOBODY GOT [A-Z]{5}$/.test(all.result().title));
	check("leave once it is over changes nothing", all.leave({ seat: "a" }) === false);
	const b = table(["me"], 1).rules;
	b.apply({ action: { start: "new" }, by: "me" });
	b.leave({ seat: "bot_1" });
	check("a bot that left is not named on turn", JSON.stringify(b.turn()) === "[]");
}

console.log("\nthe heir");
{
	// The heir's clock: the time between the copy and the takeover counts, at most two minutes (two phones' clocks).
	const { rules: a, clock } = table(["me", "you"], 1);
	a.apply({ action: { start: "new" }, by: "me" });
	clock.t = 30_000;
	const W = word(a);
	a.apply({ action: { guess: { match: 1, n: 0, word: other(W) } }, by: "you" });
	const snap = a.snapshot();
	check("the copy says when it was taken", Number.isFinite(snap.takenAt));
	const heir = (lag) => {
		const h = R.race({ host: () => "you", now: () => snap.takenAt + lag, deck: memDeck() });
		h.restore({ snapshot: JSON.parse(JSON.stringify(snap)) });
		return h;
	};
	check("the copy is taken on the injected clock", snap.takenAt === 30_000);
	const e3 = heir(3000).snapshot().elapsed;
	check(`a takeover 3 s after the copy: the clock reads 33 s (${e3})`, e3 === 33_000);
	const eBig = heir(3_600_000).snapshot().elapsed;
	check(`an hour-old copy adds at most two minutes (${eBig})`, eBig === 150_000);
	const h = heir(0);
	check("the heir's views are the host's (the word, the rows, the race id)", ["me", "you", null].every((seat) => JSON.stringify(h.view({ seat })) === JSON.stringify(a.view({ seat }))) && ANSWERS[h.snapshot().answer] === W);
	h.apply({ action: { guess: { match: 1, n: 1, word: W } }, by: "you" });
	check("…a guess to the heir is marked against the same word", h.view({ seat: "you" }).you.done?.solved === true && h.view({ seat: "you" }).you.done.n === 2);
	const hc = { t: 30_000 };
	const h2 = R.race({ host: () => "you", now: () => hc.t, deck: memDeck() });
	h2.restore({ snapshot: JSON.parse(JSON.stringify(h.snapshot())) });
	h2.apply({ action: { guess: { match: 1, n: 0, word: W } }, by: "me" });
	runBots(h2, hc);
	check("…and its bot carries on to the end", h2.view({ seat: null }).phase === "over" && h2.result().ranking.flat().length === 3);
}

// ---------------------------------------------------------------------------
console.log("\nthe bots");
{
	const rng = rngFrom(2026);
	const hist = Array(ROWS + 2).fill(0);
	let slowest = 0;
	const N = 600;
	for (let k = 0; k < N; k++) {
		const W = ANSWERS[Math.floor(rng() * ANSWERS.length)];
		const rows = [];
		const cache = {};
		while (rows.length < ROWS) {
			const t0 = performance.now();
			const g = botGuess(rows, rng, cache, "sharp");
			slowest = Math.max(slowest, performance.now() - t0);
			if (!isWord(g)) {
				hist[ROWS + 1]++;
				break;
			}
			rows.push({ w: g, m: marksOf(g, W) });
			if (rows.at(-1).m === "22222") break;
		}
		hist[rows.at(-1)?.m === "22222" ? rows.length : 0]++;
	}
	const solved = N - hist[0];
	const mean = hist.slice(1, ROWS + 1).reduce((a, c, i) => a + c * (i + 1), 0) / solved;
	check(`a sharp bot finds the word within six ${((100 * solved) / N).toFixed(1)}% of the time (${N} words)`, solved / N >= 0.95);
	check(`…in ${mean.toFixed(2)} guesses on average: good, not perfect`, mean >= 3.6 && mean <= 4.4);
	const slow = hist.slice(5, ROWS + 1).reduce((a, b) => a + b, 0) + hist[0];
	check(`…and beatable: ${slow} of ${N} take five guesses or more, or miss (${hist.slice(1, ROWS + 1).join(" / ")})`, slow / N >= 0.1);
	check("a bot only ever guesses words", hist[ROWS + 1] === 0);
	check(`one bot guess is quick (the slowest ${slowest.toFixed(2)} ms)`, slowest < 20);
	const firsts = new Set(Array.from({ length: 40 }, (_, k) => botGuess([], rngFrom(k), {}, "sharp")));
	check(`its first guess varies (${firsts.size} different in 40 races), from words with common letters`, firsts.size >= 15 && [...firsts].every((w) => openersOf().map((i) => ANSWERS[i]).includes(w)));
	const c = candidatesOf([{ w: "crane", m: marksOf("crane", "plant") }]);
	check(`its candidates fit every mark (${c.length} after CRANE on PLANT, PLANT among them)`, c.includes(ANSWERS.indexOf("plant")) && c.every((i) => marksOf("crane", ANSWERS[i]) === marksOf("crane", "plant")));
}
{
	const { rules, clock } = table([], 3, { host: "host" });
	rules.apply({ action: { start: "new" }, by: "host" });
	const r = runBots(rules, clock);
	const res = rules.result();
	check(`bots only: the race reaches a result (${r.polls} polls)`, rules.view({ seat: null }).phase === "over" && res?.ranking?.flat().length === 3 && res.kind === "ffa", JSON.stringify(res?.ranking));
	check("a bot never makes a move the rules refuse", r.refused === 0, `${r.refused}`);
}
{
	// The bots' pace, by level, while a person races them; once every person is done they hurry.
	for (const level of R.LEVEL_IDS) {
		const { rules, clock } = table(["me"], 3, { level, seed: 50 });
		rules.apply({ action: { start: "new" }, by: "me" });
		const gaps = [];
		const was = {};
		let last = { ...rules.snapshot().rowAt };
		runBots(rules, clock, {
			until: () => {
				const at = rules.snapshot().rowAt;
				for (const id of Object.keys(at)) if (at[id] !== last[id]) gaps.push(at[id] - (last[id] ?? 0));
				last = { ...at };
				return Object.keys(rules.snapshot().done).length === 3;
			},
		});
		void was;
		const [lo, hi] = R.LEVELS[level].think[1];
		const slowest = Math.max(...gaps);
		const quickest = Math.min(...gaps);
		check(`${level} bots think ${(quickest / 1000).toFixed(0)}–${(slowest / 1000).toFixed(0)} s a guess while a person races (their pace ${lo / 1000}–${hi / 1000} s)`, quickest >= Math.min(lo, R.LEVELS[level].think[0][0]) - 1 && slowest <= hi + 1200, gaps);
	}
	const { rules, clock } = table(["me"], 2, { seed: 51 });
	rules.apply({ action: { start: "new" }, by: "me" });
	clock.t = 3000;
	rules.apply({ action: { guess: { match: 1, n: 0, word: word(rules) } }, by: "me" });
	const due = rules.snapshot();
	const t0 = clock.t;
	runBots(rules, clock);
	const end = Math.max(...Object.values(rules.snapshot().done).map((d) => d.ms));
	const rows = Math.max(...Object.values(rules.snapshot().rows).map((r) => r.length));
	check(`once every person is done the bots hurry: their last ${rows} rows in ${((end - t0) / 1000).toFixed(1)} s, not ${rows * 20}+`, rules.view({ seat: "me" }).phase === "over" && end - t0 <= rows * (R.HURRY[1] + 1200), { end, t0 });
	void due;
}
{
	// Bot levels: easy about 4.8 guesses, normal about 4.3, sharp about 3.9 (a miss counts 7).
	const want = { easy: [4.55, 5.15], normal: [4.05, 4.55], sharp: [3.75, 4.15] };
	for (const level of R.LEVEL_IDS) {
		const rng = rngFrom(99);
		let solved = 0;
		let sum = 0;
		const N = 800;
		for (let k = 0; k < N; k++) {
			const W = ANSWERS[Math.floor(rng() * ANSWERS.length)];
			const rows = [];
			const cache = {};
			while (rows.length < ROWS) {
				const g = botGuess(rows, rng, cache, level);
				rows.push({ w: g, m: marksOf(g, W) });
				if (rows.at(-1).m === "22222") break;
			}
			if (rows.at(-1).m === "22222") {
				solved++;
				sum += rows.length;
			}
		}
		const avg = (sum + 7 * (N - solved)) / N;
		check(`${level}: ${avg.toFixed(2)} guesses on average (a miss counts 7), ${((100 * solved) / N).toFixed(1)}% found within six (${N} words)`, avg >= want[level][0] && avg <= want[level][1] && solved / N >= 0.8);
	}
}
{
	// The worst poll: eight bots, all due at once, on every row.
	let worst = 0;
	for (let k = 0; k < 6; k++) {
		const { rules, clock } = table([], 8, { host: "host", seed: 100 + k, random: rngFrom(100 + k) });
		rules.apply({ action: { start: "new" }, by: "host" });
		while (rules.view({ seat: null }).phase === "play") {
			clock.t += 20_000; // every bot due at every poll
			const t0 = performance.now();
			rules.apply({ action: { bot: 1 }, by: "bot_1" });
			worst = Math.max(worst, performance.now() - t0);
		}
	}
	check(`no bot poll takes 20 ms on the host, eight bots due at once (the slowest ${worst.toFixed(2)} ms)`, worst < 20);
}
{
	// A person and a bot: turn() names the bot, only bots poll, none once it is over.
	const { rules, clock } = table(["me"], 1);
	rules.apply({ action: { start: "new" }, by: "me" });
	check("turn() names the bot while the race is on", JSON.stringify(rules.turn()) === '["bot_1"]');
	check("only bots poll", typeof rules.apply({ action: { bot: 1 }, by: "me" }) === "string");
	runBots(rules, clock);
	check("a bot done is not named: the person plays on alone", JSON.stringify(rules.turn()) === "[]" && rules.view({ seat: "me" }).phase === "play");
	const W = word(rules);
	rules.apply({ action: { guess: { match: 1, n: 0, word: W } }, by: "me" });
	check("…and in one guess beats the bot", rules.view({ seat: "me" }).phase === "over" && rules.result().ranking[0][0] === "me");
}

// ---------------------------------------------------------------------------
console.log("\nthe setup only the first time, the deck");
{
	const deck = memDeck();
	const seats = [{ id: "me", bot: false }, { id: "bot_1", bot: true }];
	const rules = R.race({ host: () => "me", now: () => 0, deck });
	rules.init({ seats, seed: 30, match: 0 });
	rules.apply({ action: { strict: true }, by: "me" });
	check("the next game cannot be picked mid-game", typeof rules.setNext({ strict: false }) === "string");
	rules.apply({ action: { start: "daily" }, by: "me" });
	const first = rules.view({ seat: "me" });
	check("TODAY'S WORD deals today's word", ANSWERS[rules.snapshot().answer] === ANSWERS[dailyIndex(first.daily)] && first.daily === today(new Date(0)));
	check("…and it joins this device's deck", deck.size === 1 && deck.seen().has(rules.snapshot().answer));
	rules.apply({ action: { guess: { match: first.match, n: 0, word: word(rules) } }, by: "me" });
	rules.leave({ seat: "bot_1" });
	check("the daily's result says so: facts.daily true and facts.dailyDate the date", rules.result()?.facts.daily === true && rules.result().facts.dailyDate === first.daily, JSON.stringify(rules.result()?.facts));
	check("at the end, the next game is this one's rule and a new word; today's word already played", JSON.stringify(rules.nextGame()) === JSON.stringify({ strict: true, word: "new", timer: 60, themed: false, weekTheme: R.weekTheme(today(new Date(0)))?.name ?? null, dailyPlayed: true }), JSON.stringify(rules.nextGame()));
	check("…so CHANGE does not offer today's word again", typeof rules.setNext({ word: "daily" }) === "string");
	rules.init({ seats, seed: 31, match: 1 });
	let v = rules.view({ seat: "me" });
	check("PLAY AGAIN deals at once, the same rule, a new word and race", v.phase === "play" && v.strict === true && v.daily === null && v.match === first.match + 1 && v.race !== first.race && deck.size === 2);
	rules.apply({ action: { guess: { match: v.match, n: 0, word: word(rules) } }, by: "me" });
	rules.leave({ seat: "bot_1" });
	check("CHANGE refuses what is not a choice", typeof rules.setNext({ strict: "yes" }) === "string" && typeof rules.setNext({ word: "old" }) === "string" && typeof rules.setNext({ timer: 30 }) === "string");
	rules.setNext({ strict: false, timer: 120 });
	check("CHANGE picks the next game's", JSON.stringify(rules.nextGame()) === JSON.stringify({ strict: false, word: "new", timer: 120, themed: false, weekTheme: R.weekTheme(today(new Date(0)))?.name ?? null, dailyPlayed: true }));
	rules.init({ seats, seed: 32, match: 2 });
	v = rules.view({ seat: "me" });
	check("…and PLAY AGAIN deals it", v.phase === "play" && v.strict === false && v.daily === null && v.timer === 120);
	const other2 = R.race({ host: () => "me", now: () => 0, deck: memDeck() });
	other2.init({ seats, seed: 34, match: 0 });
	other2.apply({ action: { start: "new" }, by: "me" });
	other2.apply({ action: { guess: { match: 1, n: 0, word: word(other2) } }, by: "me" });
	other2.leave({ seat: "bot_1" });
	check("a run that has not played today's word may pick it next", other2.nextGame().dailyPlayed === false && other2.setNext({ word: "daily" }) === undefined);
	const fresh = R.race({ host: () => "me", now: () => 0, last: () => ({ strict: true }) });
	fresh.init({ seats, seed: 33, match: 0 });
	check("a fresh mount opens on the setup again, with the phone's last choice", fresh.view({ seat: "me" }).phase === "setup" && fresh.view({ seat: "me" }).strict === true);
}
{
	// The same seed, the same deck: the same word on any host (a race's word is the host's to deal).
	const deal = (seed, seen) => {
		const rules = R.race({ host: () => "me", now: () => 0, deck: memDeck(seen) });
		rules.init({ seats: [{ id: "me", bot: false }], seed, match: 0 });
		rules.apply({ action: { start: "new" }, by: "me" });
		return rules.snapshot().answer;
	};
	check("seeded: the same seed and deck deal the same word", deal(5, []) === deal(5, []) && deal(5, [1, 2, 3]) === deal(5, [1, 2, 3]));
	const a = deal(5, []);
	check("…and a word the deck holds is not dealt", deal(5, [a]) !== a);
	// A device plays the deck through: no word twice until all are dealt.
	const deck = memDeck();
	const rules = R.race({ host: () => "me", now: () => 0, deck });
	const seats = [{ id: "me", bot: false }];
	rules.init({ seats, seed: 40, match: 0 });
	rules.apply({ action: { start: "new" }, by: "me" });
	const dealt = new Set();
	let twice = 0;
	for (let k = 1; k <= ANSWERS.length; k++) {
		const i = rules.snapshot().answer;
		if (dealt.has(i)) twice++;
		dealt.add(i);
		rules.leave({ seat: "me" });
		rules.init({ seats, seed: 40, match: k });
		if (rules.view({ seat: "me" }).phase !== "play") break;
	}
	check(`PLAY AGAIN ${ANSWERS.length} times on one device: every word once before any repeats`, twice === 0 && dealt.size === ANSWERS.length, `${twice} twice, ${dealt.size}`);
	check("…then the deck starts again", deck.size === 1);
}

// ---------------------------------------------------------------------------
console.log("\nthe guess timer");
{
	const { rules, clock } = table(["me", "you"], 1, { timer: 60, seed: 60 });
	rules.apply({ action: { start: "new" }, by: "me" });
	const W = word(rules);
	clock.t = 30_000;
	rules.apply({ action: { guess: { match: 1, n: 0, word: other(W) } }, by: "me" });
	clock.t = 60_500;
	rules.apply({ action: { lapse: 1 }, by: "me" });
	check("60 s per guess: at 60.5 s (inside the grace) nobody has lost a row yet", rules.view({ seat: "you" }).you.rows.length === 0);
	clock.t = 61_200;
	rules.apply({ action: { lapse: 1 }, by: "me" });
	let v = rules.view({ seat: "you" });
	check("…past it, the one who has not guessed loses a row: blank, every mark out, shown as timed out", v.you.rows.length === 1 && v.you.rows[0].w === "" && v.you.rows[0].m === "00000" && v.you.rows[0].late === true && JSON.stringify(rules.view({ seat: "me" }).boards.you.late) === "[0]");
	check("…its time is the deadline, and the next row's time starts there", rules.view({ seat: "me" }).boards.you.rowAt === 60_000);
	check("…the one who guessed at 30 s has until 90 s", rules.view({ seat: "me" }).you.rows.length === 1);
	check("a guess for the lost row is taken as sent already (nothing changes)", rules.apply({ action: { guess: { match: 1, n: 0, word: "crane" } }, by: "you" }) === undefined && rules.view({ seat: "you" }).you.rows.length === 1);
	rules.apply({ action: { guess: { match: 1, n: 1, word: other(W, 3) } }, by: "you" });
	check("…and the next row is guessed as usual", rules.view({ seat: "you" }).you.rows.length === 2 && rules.view({ seat: "you" }).you.rows[1].w !== "");
	// A guess sent in time on its phone that reaches the host just after the grace, before any lapse
	// prompt: the same apply settles the lapse first. The row is the timer's; the guess is not put
	// down anywhere (the page keeps its letters for the next row and says so: five-letters.js onState).
	{
		const late = table(["me", "you"], 1, { timer: 60, seed: 62 });
		late.rules.apply({ action: { start: "new" }, by: "me" });
		const W2 = word(late.rules);
		late.clock.t = 61_100;
		const g = other(W2, 5);
		const out = late.rules.apply({ action: { guess: { match: 1, n: 0, word: g } }, by: "you" });
		const rows = late.rules.view({ seat: "you" }).you.rows;
		check("a guess that reaches the host after its row lapsed: no refusal, the row is the timer's, the word nowhere", out === undefined && rows.length === 1 && rows[0].late === true && rows[0].w === "");
		late.rules.apply({ action: { guess: { match: 1, n: 1, word: g } }, by: "you" });
		const again = late.rules.view({ seat: "you" }).you.rows;
		check("…sent again for the next row, it is taken there, its time the next row's", again.length === 2 && again[1].w === g && late.rules.view({ seat: "me" }).boards.you.rowAt === 61_100);
	}
	clock.t = 10 * 60_000;
	rules.apply({ action: { lapse: 1 }, by: "you" });
	v = rules.view({ seat: "me" });
	check("a wanderer: every row used up by the timer, done, and the race does not wait on them", v.you.done?.solved === false && v.you.rows.length === ROWS && rules.view({ seat: "you" }).you.done?.solved === false);
	check("…a strict guess ignores a timed-out row", R.strictMiss([{ w: "", m: "00000", late: true }], "crane") === null);
	runBots(rules, clock);
	check("…the bot, never timed, hurries and the race ends", rules.view({ seat: "me" }).phase === "over");
	const alone = table(["me"], 0, { timer: 60 }).rules;
	alone.apply({ action: { start: "new" }, by: "me" });
	check("alone the timer is never in force", alone.view({ seat: "me" }).timer === 0);
	const off = table(["me", "you"], 0, { timer: 0 });
	off.rules.apply({ action: { start: "new" }, by: "me" });
	off.clock.t = 3_600_000;
	off.rules.apply({ action: { lapse: 1 }, by: "me" });
	check("OFF: an hour without a guess loses nothing", off.rules.view({ seat: "me" }).you.rows.length === 0);
	// The heir keeps the timer: rowAt is race time, the clock restored with the gap.
	const t2 = table(["me", "you"], 0, { timer: 60, seed: 61 });
	t2.rules.apply({ action: { start: "new" }, by: "me" });
	t2.clock.t = 50_000;
	const snap = t2.rules.snapshot();
	const hc = { t: snap.takenAt + 5000 };
	const h = R.race({ host: () => "you", now: () => hc.t, deck: memDeck() });
	h.restore({ snapshot: snap });
	h.apply({ action: { lapse: 1 }, by: "you" });
	check("the heir: 55 s into the race, nobody has lost a row", h.view({ seat: "me" }).you.rows.length === 0);
	hc.t += 7000;
	h.apply({ action: { lapse: 1 }, by: "you" });
	check("…at 62 s both have", h.view({ seat: "me" }).you.rows.length === 1 && h.view({ seat: "you" }).you.rows.length === 1);
}

console.log("\nevery phone's deck");
{
	// The host skips the words any seat's phone has been dealt.
	const hostDeck = memDeck();
	const guestSeen = new Set(ANSWERS.map((_, i) => i).filter((i) => i % 2 === 0)); // the guest has had every other word
	const rules = R.race({ host: () => "me", now: () => 0, deck: hostDeck });
	const seats = [{ id: "me", bot: false }, { id: "you", bot: false }];
	rules.init({ seats, seed: 70, match: 0 });
	check("a phone sends its deck (any phase)", rules.apply({ action: { deck: deckTo(guestSeen) }, by: "you" }) === undefined);
	check("…a deck from another list, or too big, is refused", typeof rules.apply({ action: { deck: { id: "x", bits: "" } }, by: "you" }) === "string" && typeof rules.apply({ action: { deck: { id: LIST_ID, bits: "A".repeat(5000) } }, by: "you" }) === "string");
	let bad = 0;
	for (let k = 1; k <= 30; k++) {
		if (k > 1) rules.init({ seats, seed: 70, match: k - 1 });
		else rules.apply({ action: { start: "new" }, by: "me" });
		const i = rules.snapshot().answer;
		if (guestSeen.has(i)) bad++;
		guestSeen.add(i); // the guest's phone keeps it too, at the end
		rules.apply({ action: { guess: { match: k, n: 0, word: ANSWERS[i] } }, by: "me" });
		rules.apply({ action: { guess: { match: k, n: 0, word: ANSWERS[i] } }, by: "you" });
	}
	check("30 new words: none the guest's phone was dealt before", bad === 0, `${bad}`);
	// When the table has had every word, the host's own deck decides.
	const full = deckTo(new Set(ANSWERS.map((_, i) => i)));
	const r2 = R.race({ host: () => "me", now: () => 0, deck: memDeck([3, 4, 5]) });
	r2.init({ seats, seed: 71, match: 0 });
	r2.apply({ action: { deck: full }, by: "you" });
	r2.apply({ action: { start: "new" }, by: "me" });
	check("a guest who has had them all: the host's deck deals (one the host has not had)", ![3, 4, 5].includes(r2.snapshot().answer));
}

console.log("\nthe clock");
check("seconds", clock(4_000) === "0:04");
check("minutes", clock(754_000) === "12:34");

console.log("\nbot levels (the platform's Easy / Medium / Hard)");
{
	const lv = (botLevel) => table(["me"], 1, botLevel ? { level: { easy: "easy", medium: "normal", hard: "sharp" }[botLevel] } : {}).rules.view({ seat: "me" }).level;
	check("the platform's level maps onto the game's: easy, medium (normal), hard (sharp); missing or unknown is normal", lv("easy") === "easy" && lv("medium") === "normal" && lv("hard") === "sharp" && lv() === "normal");
	const odd = R.race({ host: () => "me", now: () => 0, deck: memDeck() });
	odd.init({ seats: [{ id: "me", name: "me", bot: false }, { id: "bot_1", name: "b", bot: true }], seed: 1, match: 0, opts: { botLevel: "constructor" } });
	check("an unknown level is normal", odd.view({ seat: "me" }).level === "normal");
	const { rules } = table(["me"], 1, { level: "sharp" });
	check("the game has no setup choice of its own for it: a `level` action is refused", typeof rules.apply({ action: { level: "easy" }, by: "me" }) === "string" && rules.view({ seat: "me" }).level === "sharp");
	const heir = R.race({ host: () => "me", now: () => 0, deck: memDeck() });
	heir.restore({ snapshot: rules.snapshot() });
	check("a restored race keeps its level", heir.view({ seat: "me" }).level === "sharp");
}

console.log("\nthe word book");
{
	const { bookFrom, bookPack, bookEntry, bookAdd } = R;
	/** A race `me` plays alone against a bot: `wrong` misses, then the word (or nothing, for a fail). Returns me's view at the end. */
	const play = (wrong, { solve = true, seed = 9, who = "me" } = {}) => {
		const { rules, clock } = table([who], 1, { seed, random: rngFrom(seed * 31) });
		rules.apply({ action: { start: "new" }, by: who });
		const W = word(rules);
		for (let k = 0; k < wrong; k++) {
			clock.t += 1000;
			rules.apply({ action: { guess: { match: 1, n: k, word: other(W, k) } }, by: who });
		}
		if (solve) {
			clock.t += 1000;
			rules.apply({ action: { guess: { match: 1, n: wrong, word: W } }, by: who });
		}
		runBots(rules, clock);
		return { v: rules.view({ seat: who }), W, rules };
	};
	const won = play(2);
	const e = bookEntry(won.v, "me", 1_700_000_000_000);
	check("a word found makes an entry: the word, the guesses, the date", e?.word === won.W && e.solved && e.n === 3 && e.at === 1_700_000_000_000 && typeof e.race === "string");
	check("the word is not in a view until the end, so no entry before it", bookEntry({ ...won.v, answer: null }, "me") === null);

	let book = bookAdd(bookFrom(undefined), e);
	check("the book has the word once, and the histogram has its row", Object.keys(book.words).length === 1 && book.words[won.W].n === 3 && book.hist.join() === "0,0,1,0,0,0" && book.fails === 0);
	check("the same race counted again changes nothing (a reload at the end)", JSON.stringify(bookAdd(book, e)) === JSON.stringify(book));
	const again = { ...e, race: "another", n: 2, at: e.at + 86_400_000 };
	const twice = bookAdd(book, again);
	check("the same word found in another game stays one entry: its first date, its fewest guesses", Object.keys(twice.words).length === 1 && twice.words[won.W].at === e.at && twice.words[won.W].n === 2);
	check("…and both games are in the histogram", twice.hist.join() === "0,1,1,0,0,0");
	check("a slower find does not lose the better count", bookAdd(twice, { ...again, race: "third", n: 5 }).words[won.W].n === 2);

	const lost = play(6, { solve: false, seed: 10 });
	const le = bookEntry(lost.v, "me");
	check("a lost game is a fail in the histogram and puts no word in the book", le && !le.solved && bookAdd(book, le).fails === 1 && Object.keys(bookAdd(book, le).words).length === 1);

	// Own seat only: the rival's find, a seat that is not in the race, one that left, one not done.
	const duo = table(["me", "you"], 0);
	duo.rules.apply({ action: { start: "new" }, by: "me" });
	const DW = word(duo.rules);
	duo.clock.t = 4000;
	duo.rules.apply({ action: { guess: { match: 1, n: 0, word: DW } }, by: "you" });
	duo.rules.apply({ action: { guess: { match: 1, n: 0, word: other(DW) } }, by: "me" });
	const mid = duo.rules.view({ seat: "me" });
	check("a rival who found it makes nothing for this seat while it is still going", mid.phase === "play" && bookEntry(mid, "me") === null);
	duo.rules.leave({ seat: "me" });
	const gone = duo.rules.view({ seat: "me" });
	check("a seat that left (the race over, the word shown) makes no entry", gone.phase === "over" && bookEntry(gone, "me") === null);
	check("…and the rival's own view makes its own entry only", bookEntry(duo.rules.view({ seat: "you" }), "you")?.word === DW && bookEntry(duo.rules.view({ seat: "you" }), "me") === null);
	check("a seat that is not in the race, or none, makes none", bookEntry(won.v, "stranger") === null && bookEntry(won.v, null) === null);

	// Persistence: through storage and back, and a damaged book is made safe.
	const full = bookAdd(bookAdd(twice, { ...le, race: "x" }), { race: "y", word: ANSWERS[5], solved: true, n: 6, at: 42 });
	const back = bookFrom(JSON.parse(JSON.stringify(full)));
	const day = (at) => Math.floor(at / 86_400_000);
	const packed = bookPack(full);
	const round = bookFrom(JSON.parse(JSON.stringify(packed)));
	check("the book survives storage (packed, JSON round trip): its words, guesses, days, histogram and fails", JSON.stringify(Object.keys(round.words).sort()) === JSON.stringify(Object.keys(full.words).sort()) && Object.entries(full.words).every(([w, x]) => round.words[w].n === x.n && day(round.words[w].at) === day(x.at)) && round.hist.join() === full.hist.join() && round.fails === full.fails && round.last === full.last);
	check("…and the old plain form (never shipped) is still read", JSON.stringify(Object.keys(back.words).sort()) === JSON.stringify(Object.keys(full.words).sort()));
	check("histogram counts: one in 2, one in 3, one in 6, one fail", back.hist.join() === "0,1,1,0,0,1" && back.fails === 1, back.hist.join());
	const bad = bookFrom({ words: { zzzzz: { at: 1, n: 2 }, [won.W]: { at: 5, n: 9 }, [ANSWERS[1]]: { at: 7, n: 4 } }, hist: [1, "x", -3], fails: "no" });
	check("a damaged book keeps what is sound: unknown words, bad counts and junk are dropped", Object.keys(bad.words).join() === ANSWERS[1] && bad.hist.join() === "1,0,0,0,0,0" && bad.fails === 0);
	check("no book at all is an empty one", bookFrom(null).hist.length === 6 && Object.keys(bookFrom("junk").words).length === 0);

	// The arcade keeps 64 KB a game, for the whole store (an over-cap write is dropped silently).
	{
		const all = { words: {}, hist: [40, 300, 700, 600, 300, 100], fails: 45, last: "abcdefghijklm" };
		ANSWERS.forEach((w, i) => (all.words[w] = { at: Date.UTC(2026, 0, 1) + (i % 700) * 86_400_000, n: 1 + (i % 6) }));
		const stored = bookPack(all);
		const store = {
			book: stored,
			seen: R.deckTo(new Set(ANSWERS.map((_, i) => i))),
			draft: { race: "abcdefghijklm", n: 5, letters: "cran", savedAt: Date.now() },
			clock: { race: "abcdefghijklm", at: Date.now(), savedAt: Date.now() },
			best: { fewest: 1, fastest: 12345 },
			daily: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`2026-12-${String(i).padStart(2, "0")}`, { solved: true, n: 3, ms: 123456 }])),
			strict: true,
			themed: true,
			timer: 120,
		};
		const bytes = JSON.stringify(store).length;
		check(`a book with all ${ANSWERS.length} words, and the deck, draft, daily and the rest of the store, is ${(bytes / 1024).toFixed(1)} KB: under the 60 KB the arcade allows`, bytes < 60_000 && JSON.stringify(stored).length < 24_000, `${bytes} bytes, the book ${JSON.stringify(stored).length}`);
		const back = bookFrom(JSON.parse(JSON.stringify(stored)));
		check("…and it reads back whole", Object.keys(back.words).length === ANSWERS.length && back.words[ANSWERS[1234]].n === 1 + (1234 % 6) && back.hist.join() === all.hist.join());
		check("a book string that is cut short or garbled keeps what is sound", Object.keys(bookFrom({ w: stored.w.slice(0, 7 * 10 + 3), h: [], f: 0 }).words).length === 10 && Object.keys(bookFrom({ w: "zzzzzzz!!!!!!!", h: [] }).words).length === 0);
	}
}

console.log("\nthe meanings");
{
	const m = JSON.parse(readFileSync(new URL("./five-letters-meanings.json", import.meta.url), "utf8"));
	const have = ANSWERS.filter((w) => m[w]);
	check(`most answers have a short meaning (${have.length} of ${ANSWERS.length})`, have.length / ANSWERS.length > 0.95);
	check("only answers, each a short plain line", Object.keys(m).every((w) => w === "_notice" || ANSWERS.includes(w)) && have.every((w) => typeof m[w] === "string" && m[w].length > 2 && m[w].length <= 100 && !m[w].includes("\n")));
	check("WordNet's notice travels with the file", /WordNet 3\.1 Copyright 2011 by Princeton University/.test(m._notice) && /AS IS/.test(m._notice));
}

console.log("\nthe daily is unchanged");
{
	// The owner's rule: the daily keeps the full pool, one fixed shuffle, no repeats until it is spent. These
	// words were dealt by the first version of the game; no change may move any of them.
	const fixed = { "2026-01-01": "cocky", "2026-06-15": "happy", "2026-12-31": "smash", "2027-01-04": "cheek", "2027-12-25": "lodge", "2028-02-29": "shook", "2025-12-31": "knelt", "2030-07-04": "lobby" };
	check("dailyIndex gives the same word on fixed dates (2026-12-31 smash, 2027-01-04 cheek …)", Object.entries(fixed).every(([d, w]) => ANSWERS[dailyIndex(d)] === w), Object.entries(fixed).filter(([d, w]) => ANSWERS[dailyIndex(d)] !== w).join());
	// And the themes do not touch it: loaded with and without the themes data, every date's word is the same.
	const keep = globalThis.fiveLettersRules;
	const savedThemes = globalThis.fiveLettersThemes;
	delete globalThis.fiveLettersThemes;
	new Function(readFileSync(new URL("./five-letters-rules.js", import.meta.url), "utf8"))();
	const bare = globalThis.fiveLettersRules;
	globalThis.fiveLettersRules = keep;
	globalThis.fiveLettersThemes = savedThemes;
	let same = true;
	for (let k = 0; k < 1500; k++) {
		const t = new Date(Date.UTC(2026, 0, 1 + k));
		const d = `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
		if (dailyIndex(d) !== bare.dailyIndex(d)) same = false;
	}
	check("the daily is the same with the themes data and without it, for 1,500 days", same);
	const days = new Set();
	for (let k = 0; k < ANSWERS.length; k++) days.add(dailyIndex(`${new Date(Date.UTC(2026, 0, 1 + k)).toISOString().slice(0, 10)}`));
	check("…and every answer is a daily once before any comes back (the full pool)", days.size === ANSWERS.length);
}

console.log("\nthemed weeks");
{
	const { THEMES, weekTheme, usualOf } = R;
	const ids = THEMES.map((t) => t.id);
	check(`the themes data loaded: ${THEMES.length} themes, each with at least 40 answers (${THEMES.map((t) => `${t.name} ${t.pool.length}`).join(", ")})`, THEMES.length >= 5 && THEMES.every((t) => t.pool.length >= 40 && new Set(t.pool).size === t.pool.length && t.pool.every((i) => i >= 0 && i < ANSWERS.length)));
	check("no answer is in two themes", new Set(THEMES.flatMap((t) => t.pool)).size === THEMES.reduce((a, t) => a + t.pool.length, 0));
	const dayStr = (k) => {
		const t = new Date(Date.UTC(2026, 0, 5 + k)); // 2026-01-05 is a Monday
		return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
	};
	// Another device: the same code loaded again, on its own.
	const keep = globalThis.fiveLettersRules;
	new Function(readFileSync(new URL("./five-letters-rules.js", import.meta.url), "utf8"))();
	const other2 = globalThis.fiveLettersRules;
	globalThis.fiveLettersRules = keep;
	let same = true;
	for (let k = 0; k < 800; k++) {
		if (weekTheme(dayStr(k)).id !== other2.weekTheme(dayStr(k)).id) same = false;
	}
	check("the week's theme is identical on another device, for 800 days", same);
	check("a week has one theme, Monday to Sunday, and the next week is another", [0, 1, 2, 3, 4, 5, 6].every((d) => weekTheme(dayStr(d)).id === weekTheme(dayStr(0)).id) && weekTheme(dayStr(7)).id !== weekTheme(dayStr(0)).id);
	// Rounds of weeks, as the rules count them (absolute week numbers, T to a round): every theme once a round.
	const byRound = new Map();
	for (let k = 0; k < 7 * ids.length * 6; k++) {
		const d = dayStr(k);
		const { week } = R.weekOf(d);
		const r = Math.floor(week / ids.length);
		byRound.set(r, byRound.get(r) ?? new Map());
		byRound.get(r).set(week, weekTheme(d).id);
	}
	const full = [...byRound.values()].filter((m) => m.size === ids.length);
	check(`every whole round of weeks visits each theme once (${full.length} rounds checked)`, full.length >= 4 && full.every((m) => new Set(m.values()).size === ids.length));
	// Free play from the theme, with a deck, through the race rules: no word twice until the pool is spent.
	const poolDeck = () => {
		let seen = new Set();
		return { seen: () => new Set(seen), mark(i, fresh, pool) { if (fresh) { if (pool) for (const x of pool) seen.delete(x); else seen = new Set(); } seen.add(i); }, get size() { return seen.size; } };
	};
	const deck = poolDeck();
	const themed = new Date(0);
	const t0 = weekTheme(today(themed));
	const rules = R.race({ host: () => "me", now: () => 0, random: rngFrom(5), deck });
	rules.init({ seats: [{ id: "me", name: "me", bot: false }], seed: 3, match: 0 });
	check("the setup can choose the week's theme, and says what it is", rules.apply({ action: { themed: true }, by: "me" }) === undefined && rules.view({ seat: "me" }).themed === true && rules.view({ seat: "me" }).weekTheme === t0.name);
	check("only the host sets it, and only a boolean", typeof rules.apply({ action: { themed: true }, by: "you" }) === "string" && typeof rules.apply({ action: { themed: "yes" }, by: "me" }) === "string");
	const dealt = [];
	for (let k = 0; k < t0.pool.length; k++) {
		if (k) rules.init({ seats: [{ id: "me", name: "me", bot: false }], seed: 3, match: k });
		rules.apply({ action: { start: "new" }, by: "me" });
		dealt.push(rules.snapshot().answer);
		if (k === 0) check("a themed race says its theme in the view", rules.view({ seat: "me" }).theme === t0.name);
	}
	check(`free play from the theme deals all ${t0.pool.length} words of the pool, none twice`, new Set(dealt).size === t0.pool.length && dealt.every((i) => t0.pool.includes(i)), `${new Set(dealt).size} distinct of ${dealt.length}`);
	rules.init({ seats: [{ id: "me", name: "me", bot: false }], seed: 3, match: 99 });
	rules.apply({ action: { start: "new" }, by: "me" });
	const again = rules.snapshot().answer;
	check("the spent pool starts over, never with the word just played, and forgets only the pool", t0.pool.includes(again) && again !== dealt.at(-1));
	// The daily in a themed week comes from the theme; free play "any word" is unchanged.
	const dr = R.race({ host: () => "me", now: () => 0, deck: poolDeck() });
	dr.init({ seats: [{ id: "me", name: "me", bot: false }], seed: 4, match: 0 });
	dr.apply({ action: { start: "daily" }, by: "me" });
	check("TODAY'S WORD is the plain daily whatever the theme, and says so only when the word is of the week's theme", dr.snapshot().answer === dailyIndex(today(new Date(0))) && dr.view({ seat: "me" }).theme === null && (dr.view({ seat: "me" }).dailyOf === (t0.pool.includes(dr.snapshot().answer) ? t0.name : null)));
	// Without the themes data the game is as before.
	const savedThemes = globalThis.fiveLettersThemes;
	delete globalThis.fiveLettersThemes;
	new Function(readFileSync(new URL("./five-letters-rules.js", import.meta.url), "utf8"))();
	const bare = globalThis.fiveLettersRules;
	globalThis.fiveLettersRules = keep;
	globalThis.fiveLettersThemes = savedThemes;
	check("with no themes data there are no themed weeks", bare.THEMES.length === 0 && bare.weekTheme("2026-06-01") === null && true);
	const br = bare.race({ host: () => "me", now: () => 0 });
	br.init({ seats: [{ id: "me", name: "me", bot: false }], seed: 1, match: 0 });
	check("…and the themed choice is refused", typeof br.apply({ action: { themed: true }, by: "me" }) === "string" && br.view({ seat: "me" }).weekTheme === null);
}

console.log("\nthe ghost (your usual)");
{
	const { usualOf, bookFrom, bookAdd } = R;
	check("no history, no ghost", usualOf(bookFrom(null), {}) === null && usualOf(null, null) === null);
	let b = bookFrom(null);
	b = bookAdd(b, { race: "a", word: ANSWERS[1], solved: true, n: 3, at: 1 });
	b = bookAdd(b, { race: "b", word: ANSWERS[2], solved: true, n: 4, at: 2 });
	b = bookAdd(b, { race: "c", word: ANSWERS[3], solved: true, n: 4, at: 3 });
	b = bookAdd(b, { race: "d", word: ANSWERS[4], solved: false, n: 6, at: 4 });
	const u = usualOf(JSON.parse(JSON.stringify(b)), { fastest: 41_000 });
	check("your usual is your average guesses over the games you won (3.7), and your best time", u.games === 3 && u.avg === 3.7 && u.ms === 41_000, JSON.stringify(u));
	check("without a best time, just the guesses", usualOf(b, {}).ms === null);
}

console.log(failures ? `\n${failures} failing` : "\nall passing");
process.exit(failures ? 1 : 0);
