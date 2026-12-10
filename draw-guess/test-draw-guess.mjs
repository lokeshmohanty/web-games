#!/usr/bin/env node
/**
 * test-draw-guess.mjs — the rounds, the word, the guesses and the scoring.
 *
 *   node draw-guess/test-draw-guess.mjs
 *
 * Plays the managed rules the platform runs on the host (SDK v2), with a
 * clock the test moves by hand. What must hold: only the drawer is told the
 * word before the reveal, a phase ends at its deadline and at nothing else
 * (bar everybody guessing), and the scores and the ranking add up.
 */
import { readFileSync } from "node:fs";

for (const f of ["./draw-guess-words.js", "./draw-guess-rules.js"]) new Function(readFileSync(new URL(f, import.meta.url), "utf8"))();
const { PHASES, SCORE_BASE, SCORE_TIME_BONUS, DRAWER_BONUS, ROUNDS_PER_PLAYER, SETS, SIMPLE, CHOICES, game } = globalThis.drawGuessRules;

let failures = 0;
const check = (label, ok, detail = "") => {
	console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
	if (!ok) failures++;
};

let t = 1_000_000;
const rules = game({ now: () => t, random: () => 0 });
const seats = ["pC", "pA", "pB"].map((id) => ({ id, bot: false }));
const clock = () => rules.apply({ action: { clock: rules.view({ seat: null }).clock }, by: "pA" });
const pass = (ms) => {
	t += ms;
	return clock();
};

console.log("\nthe words");
{
	const seen = new Map();
	const dup = [];
	for (const set of SETS) for (const w of set.words) (seen.has(w) ? dup.push(`${w} (${seen.get(w)}, ${set.id})`) : seen.set(w, set.id));
	check(`no word is in two sets (${seen.size} words)`, !dup.length, dup.join(", "));
	check("seven sets, each a long list (60 words or more)", SETS.length === 7 && SETS.every((x) => x.words.length >= 60), SETS.map((x) => `${x.id} ${x.words.length}`).join(", "));
	check("every word is plain letters and spaces or hyphens, lower case", SETS.every((x) => x.words.every((w) => /^[a-z]+([ -][a-z]+)*$/.test(w))));
	check("the everyday sets are a first game's", SIMPLE.join() === "animals,food,home");
}

console.log("\nthe setup (the first game only)");
rules.init({ seats, opts: {}, seed: 1, match: 0 });
let v = rules.view({ seat: "pA" });
check("a first game opens on the setup, the everyday sets picked", v.phase === "setup" && v.sets.join() === SIMPLE.join());
check("only the host picks", game({ isHost: (id) => id === "pB" }) && rules.apply({ action: { sets: ["animals"] }, by: "pA" }) == null);
{
	const hosted = game({ now: () => t, random: () => 0, isHost: (id) => id === "pB" });
	hosted.init({ seats, opts: {}, seed: 1, match: 0 });
	check("…a guest's pick is refused", hosted.apply({ action: { sets: ["food"] }, by: "pA" }) === "the host picks the words");
	check("…no sets, or a set that is not there, is refused", hosted.apply({ action: { sets: [] }, by: "pB" }) === "pick at least one set" && hosted.apply({ action: { sets: ["nope"] }, by: "pB" }) === "no such set");
	const kept = game({ last: () => ({ sets: ["fantasy", "nope"] }) });
	kept.init({ seats, opts: {}, seed: 1, match: 0 });
	check("…the host's phone's last sets come back, cleaned", kept.view({ seat: null }).sets.join() === "fantasy");
}
check("moves wait for the deal", rules.apply({ action: { guess: "x" }, by: "pB" }) === "wait for the deal");
rules.apply({ action: { sets: ["animals"] }, by: "pA" });
rules.apply({ action: { start: true }, by: "pA" });

console.log("\na round");
v = rules.view({ seat: "pA" });
check("START opens on choosing, round 1 of two per player", v.phase === "choosing" && v.round === 0 && v.totalRounds === 3 * ROUNDS_PER_PLAYER);
check("the rotation is the players in order", JSON.stringify(v.players) === '["pA","pB","pC"]' && v.drawer === "pA");
check(`the drawer is offered ${CHOICES} words from the set picked`, v.choices.length === CHOICES && v.choices.every((w) => SETS[0].words.includes(w)), v.choices.join());
check("nobody else sees them, nor any word", rules.view({ seat: "pB" }).choices.length === 0 && rules.view({ seat: "pB" }).word === null && rules.view({ seat: null }).word === null);
check("no bots: nobody is on turn", rules.turn().length === 0);
check("an early clock is refused", clock() === "not yet");
check("a clock for another phase is refused", rules.apply({ action: { clock: "1:0:drawing" }, by: "pA" }) === "stale");
check("only the drawer picks", rules.apply({ action: { pick: 0 }, by: "pB" }) === "not your word to pick" && rules.apply({ action: { pick: 7 }, by: "pA" }) === "no such word");
check("the drawer's pick starts the drawing", rules.apply({ action: { pick: 0 }, by: "pA" }) == null && rules.view({ seat: null }).phase === "drawing");
check("the drawer is told the word picked", rules.view({ seat: "pA" }).word === "cat");
v = rules.view({ seat: "pB" });
check("guessers see blanks", v.hint === "___" && v.word === null);
check("the time left travels as a duration", v.msLeft === PHASES.drawing);
check("the drawer cannot guess", rules.apply({ action: { guess: "cat" }, by: "pA" }) === "you are drawing");
rules.apply({ action: { guess: "dog" }, by: "pB" });
v = rules.view({ seat: "pC" });
check("a wrong guess is said in the chat", v.chat.at(-1)?.text === "dog" && v.chat.at(-1).kind === "chat");
t += 10_500; // 49.5 s left: 50 counted
rules.apply({ action: { guess: " CAT " }, by: "pB" });
v = rules.view({ seat: "pC" });
check("a right guess scores, with the time left", v.scores.pB === SCORE_BASE + 50 * SCORE_TIME_BONUS, JSON.stringify(v.scores));
check("and the drawer gets a bonus", v.scores.pA === DRAWER_BONUS);
check("and the word is not said", v.chat.at(-1).kind === "correct" && !v.chat.at(-1).text);
check("guessing twice is refused", rules.apply({ action: { guess: "cat" }, by: "pB" }) === "you have it");
rules.apply({ action: { guess: "cat" }, by: "pC" });
v = rules.view({ seat: "pC" });
check("everybody guessing ends the drawing at once", v.phase === "reveal" && v.word === "cat");

console.log("\nthe game");
pass(PHASES.reveal);
v = rules.view({ seat: "pB" });
check("the next round, the next drawer", v.phase === "choosing" && v.round === 1 && v.drawer === "pB" && v.word === "");
check("the words offered before are not offered again", !v.choices.some((w) => ["cat", "dog", "fish"].includes(w)), rules.view({ seat: "pB" }).choices.join());
check("the round's points (the reveal's) start again at nothing", Object.keys(v.gained).length === 0);
const snap = JSON.parse(JSON.stringify(rules.snapshot()));
const heir = game({ now: () => t + 30_000, random: () => 0 });
heir.restore({ snapshot: snap });
check("the heir carries on, the choices and all, with the time it had", heir.view({ seat: "pB" }).choices.join() === rules.view({ seat: "pB" }).choices.join() && heir.view({ seat: null }).msLeft === PHASES.choosing);
// Nobody picks: one of the three is picked at the deadline.
pass(PHASES.choosing);
check("the deadline picks one of the three for the drawer", snap.choices.includes(rules.view({ seat: "pB" }).word) && rules.view({ seat: null }).phase === "drawing");
// The drawer leaves mid-drawing: the drawing ends.
check("a drawer who left ends the drawing", rules.leave({ seat: "pB" }) === true && rules.view({ seat: null }).phase === "reveal");
check("…and is out of the rotation", !rules.view({ seat: null }).players.includes("pB"));
for (let i = 0; i < 40 && rules.view({ seat: null }).phase !== "gameover"; i++) pass(60_000);
v = rules.view({ seat: null });
check("the game ends after the last round", v.phase === "gameover" && rules.apply({ action: { clock: v.clock }, by: "pA" }) === "over");
const r = rules.result();
// pB and pC both guessed with 50 s left (200 each); pA drew it (2 × 50).
check("the ranking is by points, ties together, a leaver still in it", r?.kind === "ffa" && JSON.stringify(r.ranking) === '[["pC","pB"],["pA"]]', JSON.stringify(r));
check("with the scores", JSON.stringify(r.scores) === '{"pA":100,"pC":200,"pB":200}', JSON.stringify(r.scores));
check("the next game's sets: this game's, until changed at the end", rules.nextGame().sets.join() === "animals" && rules.setNext(["food", "play"]) == null && rules.nextGame().sets.join() === "food,play");
const offered = rules.seenWords();
rules.init({ seats, opts: {}, seed: 2, match: 1 });
v = rules.view({ seat: null });
check("PLAY AGAIN goes straight in (no setup), counting on", v.match === 2 && v.round === 0 && Object.keys(v.scores).length === 0 && v.phase === "choosing");
check("…on the sets picked at the end", v.sets.join() === "food,play");
check("…and the words offered so far are still remembered", offered.every((w) => rules.seenWords().includes(w)));

console.log("\nthe host's settings: drawing time and turns each (Lokesh, 2026-12-10)");
{
	let now = 5_000_000;
	const g = game({ now: () => now, random: () => 0, isHost: (id) => id === "pA" });
	g.init({ seats, opts: {}, seed: 1, match: 0 });
	let w = g.view({ seat: "pB" });
	check("the defaults: 60 s to draw, two turns each, in every view", w.draw === 60_000 && w.turns === 2 && w.totalRounds === 6);
	check("only the host sets them", g.apply({ action: { draw: 90_000 }, by: "pB" }) === "the host picks the words");
	check("odd ones are refused", g.apply({ action: { draw: 30_000 }, by: "pA" }) === "no such drawing time" && g.apply({ action: { turns: 4 }, by: "pA" }) === "no such number of turns");
	check("the host picks 45 s and one turn each", g.apply({ action: { draw: 45_000 }, by: "pA" }) == null && g.apply({ action: { turns: 1 }, by: "pA" }) == null);
	w = g.view({ seat: "pC" });
	check("…every phone sees it, and the rounds it makes", w.draw === 45_000 && w.turns === 1 && w.totalRounds === 3);
	g.apply({ action: { start: true }, by: "pA" });
	g.apply({ action: { pick: 0 }, by: "pA" });
	w = g.view({ seat: "pB" });
	check("the drawing has 45 s", w.phase === "drawing" && w.msLeft === 45_000);
	now += 44_000;
	check("…not over at 44 s", g.apply({ action: { clock: w.clock }, by: "pA" }) === "not yet");
	now += 1_000;
	check("…over at 45", g.apply({ action: { clock: w.clock }, by: "pA" }) == null && g.view({ seat: null }).phase === "reveal");
	let drawers = ["pA"];
	for (let i = 0; i < 40 && g.view({ seat: null }).phase !== "gameover"; i++) {
		now += 90_000;
		g.apply({ action: { clock: g.view({ seat: null }).clock }, by: "pA" });
		const d = g.view({ seat: null });
		if (d.phase === "choosing") drawers.push(d.drawer);
	}
	check("one turn each: three rounds, everyone draws once, then the end", g.view({ seat: null }).phase === "gameover" && drawers.join() === "pA,pB,pC", drawers.join());
	g.init({ seats, opts: {}, seed: 2, match: 1 });
	w = g.view({ seat: null });
	check("PLAY AGAIN keeps them", w.phase === "choosing" && w.draw === 45_000 && w.turns === 1 && w.totalRounds === 3);
	// Changed at the end for the next game.
	for (let i = 0; i < 40 && g.view({ seat: null }).phase !== "gameover"; i++) {
		now += 90_000;
		g.apply({ action: { clock: g.view({ seat: null }).clock }, by: "pA" });
	}
	check("at the end: the next game's settings, changeable", g.nextGame().draw === 45_000 && g.setNext({ draw: 90_000, turns: 3 }) == null && g.nextGame().turns === 3 && g.nextGame().sets.join() === SIMPLE.join());
	check("…an odd one refused", g.setNext({ turns: 0 }) === "no such number of turns");
	g.init({ seats, opts: {}, seed: 3, match: 2 });
	w = g.view({ seat: null });
	check("…PLAY AGAIN starts on them: 90 s, three turns each", w.draw === 90_000 && w.turns === 3 && w.totalRounds === 9);
	g.apply({ action: { pick: 0 }, by: w.drawer });
	check("…the drawing has 90 s", g.view({ seat: null }).msLeft === 90_000);
	let rounds = 1;
	for (let i = 0; i < 60 && g.view({ seat: null }).phase !== "gameover"; i++) {
		now += 90_000;
		g.apply({ action: { clock: g.view({ seat: null }).clock }, by: "pA" });
		if (g.view({ seat: null }).phase === "choosing") rounds++;
	}
	check("three turns each: nine rounds", rounds === 9, String(rounds));
	const kept = game({ last: () => ({ sets: ["food"], draw: 90_000, turns: 1 }) });
	kept.init({ seats, opts: {}, seed: 1, match: 0 });
	check("a first game opens on the host's phone's last settings", kept.view({ seat: null }).draw === 90_000 && kept.view({ seat: null }).turns === 1 && kept.view({ seat: null }).totalRounds === 3);
	const junk = game({ last: () => ({ sets: ["food"], draw: 5, turns: "x" }) });
	junk.init({ seats, opts: {}, seed: 1, match: 0 });
	check("…anything odd there: the defaults", junk.view({ seat: null }).draw === 60_000 && junk.view({ seat: null }).turns === 2);
	const heir = game({ now: () => now });
	heir.restore({ snapshot: JSON.parse(JSON.stringify(g.snapshot())) });
	check("the heir carries them", heir.view({ seat: null }).draw === 90_000 && heir.view({ seat: null }).turns === 3);
}

console.log("\nno word again until its set is spent");
{
	const g = game({ now: () => t, random: Math.random });
	g.init({ seats, opts: {}, seed: 1, match: 0 });
	g.apply({ action: { sets: ["fantasy"] }, by: "pA" });
	g.apply({ action: { start: true }, by: "pA" });
	const size = SETS.find((x) => x.id === "fantasy").words.length;
	const seenW = [];
	const offers = Math.floor(size / CHOICES);
	// Many games' worth of rounds: each a new offer.
	for (let i = 0; i < offers; i++) {
		const d = g.view({ seat: g.view({ seat: null }).drawer });
		seenW.push(...d.choices);
		g.init({ seats, opts: {}, seed: i, match: i + 1 });
	}
	check(`${offers} offers in a row, ${seenW.length} words: none twice`, new Set(seenW).size === seenW.length);
	const after = g.view({ seat: g.view({ seat: null }).drawer }).choices;
	check("the set spent, it starts over (three words still offered)", after.length === CHOICES, after.join());
	const kept = game({ seen: () => ["cat", "not a word"] });
	kept.init({ seats, opts: {}, seed: 1, match: 0 });
	check("the host phone's memory of words offered comes back, cleaned", kept.seenWords().join() === "cat");
}

console.log("\nguesses match on letters");
{
	const g = game({ now: () => t, random: () => 0 });
	g.init({ seats, opts: {}, seed: 1, match: 0 });
	g.apply({ action: { sets: ["food"] }, by: "pA" });
	g.apply({ action: { start: true }, by: "pA" });
	// "ice cream" is in food: offer it by hand through the snapshot.
	const sn = g.snapshot();
	g.restore({ snapshot: { ...sn, choices: ["ice cream", "pizza", "cake"], msLeft: PHASES.choosing } });
	g.apply({ action: { pick: 0 }, by: "pA" });
	check("the blanks keep a phrase's space", g.view({ seat: "pB" }).hint === "___ _____");
	g.apply({ action: { guess: "Ice-Cream!" }, by: "pB" });
	g.apply({ action: { guess: "icecream" }, by: "pC" });
	check("\"Ice-Cream!\" and \"icecream\" both guess \"ice cream\"", g.view({ seat: null }).phase === "reveal", JSON.stringify(g.view({ seat: null }).chat));
	check("the reveal says what the round gave", g.view({ seat: null }).gained.pA === 2 * DRAWER_BONUS && g.view({ seat: null }).gained.pB > SCORE_BASE);
}

console.log("\nwho draws first (docs/sdk-v2.md \"Who starts\")");
{
	// The platform names a seat in init: random for the first match, then the
	// next seat (party order) on each PLAY AGAIN. That seat draws first and
	// the rotation goes on from it. Mid-series the host leaves: the heir
	// restores the copy mid-match and runs the next rematch.
	const party = ["pC", "pA", "pB"]; // party order: the order `first` goes round in
	const seated = party.map((id) => ({ id, bot: false }));
	const host = game({ now: () => t, random: () => 0 });
	const heir2 = game({ now: () => t, random: () => 0 });
	const firsts = ["pA", "pB", "pC", "pA"]; // drawn pA, then the next seat each time
	const drew = [];
	for (let m = 0; m < 4; m++) {
		const g = m < 2 ? host : heir2;
		if (m === 2) heir2.restore({ snapshot: JSON.parse(JSON.stringify(host.snapshot())) });
		g.init({ seats: seated, opts: {}, seed: m, match: m, first: firsts[m] });
		if (g.view({ seat: null }).phase === "setup") g.apply({ action: { start: true }, by: "pA" });
		const w = g.view({ seat: null });
		drew.push(w.drawer);
		if (m === 1) check("…the rotation goes on from the first drawer", JSON.stringify(w.players) === '["pB","pC","pA"]', JSON.stringify(w.players));
	}
	check(`the seat the platform names draws first, three rematches running, the heir's too (${drew.join(", ")})`, JSON.stringify(drew) === JSON.stringify(firsts));
	host.init({ seats: seated, opts: {}, seed: 9, match: 0 });
	host.apply({ action: { start: true }, by: "pA" });
	check("no `first` (an older shell): the rotation starts at the top", host.view({ seat: null }).drawer === "pA");
}

console.log(failures ? `\n${failures} failing` : "\nall passing");
process.exit(failures ? 1 : 0);
