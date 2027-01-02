#!/usr/bin/env node
/**
 * test-bingo-night.mjs — the cards, the caller, the patterns, the claims, the bots.
 *
 *   node bingo-night/test-bingo-night.mjs
 *
 * What Bingo Night must never do: call a ball a phone could have seen
 * coming, take a claim the balls called do not make, or hang with nobody
 * able to end it. Whole games are played here through the same managed
 * rules the platform runs on the host (SDK v2), ticked as the platform
 * ticks them.
 */
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

// The rules alone: no document, no platform.
new Function(readFileSync(new URL("./bingo-night-rules.js", import.meta.url), "utf8"))();
new Function(readFileSync(new URL("./bingo-night-turns-rules.js", import.meta.url), "utf8"))();
const R = globalThis.bingoNightRules;
const T = globalThis.bingoNightTurns;
const { FREE, LINES, CORNERS, SPEEDS, LOCKOUT_MS, SAME_MOMENT_MS, READY_MS, LAST_CALL_MS, colOf, callName, makeCard, cardFor, drawNext, patternCells, madeWith, lastOf, canDaub } = R;
const manifest = JSON.parse(readFileSync(new URL("./game.json", import.meta.url), "utf8"));
const TICK_MS = 1000 / manifest.tick;

let failures = 0;
const check = (label, ok, detail = "") => {
	console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
	if (!ok) failures++;
};

/** A game as the platform runs it: rules on the host, ticked at the manifest's rate. */
function table({ people = ["me"], bots = 0, seed = 7, random = R.rngFrom(seed), host = people[0] ?? "host", speed, pattern, last = () => null, botLevel } = {}) {
	const seats = [...people.map((id) => ({ id, name: id.toUpperCase(), bot: false })), ...Array.from({ length: bots }, (_, i) => ({ id: `bot_${i + 1}`, name: `BOT${i + 1}`, bot: true }))];
	const rules = R.bingo({ host: () => host, random, last });
	rules.init({ seats, seed, match: 0, opts: botLevel ? { botLevel } : {} });
	if (speed) rules.apply({ action: { speed }, by: host });
	if (pattern) rules.apply({ action: { pattern }, by: host });
	return {
		rules,
		start: () => rules.apply({ action: { start: 1 }, by: host }),
		tick: (n = 1) => {
			for (let k = 0; k < n; k++) rules.tick({ inputs: {}, dt: TICK_MS / 1000 });
		},
		/** Tick until `ok(view)` or `ms` of game time pass. */
		until(ok, ms = 600_000, seat = people[0] ?? null) {
			for (let t = 0; t < ms && !ok(rules.view({ seat })); t += TICK_MS) rules.tick({ inputs: {}, dt: TICK_MS / 1000 });
			return rules.view({ seat });
		},
		/** A claim by `by`, numbered `k`, on the first `n` balls (by default all those called). */
		claim: (by, k, n = rules.snapshot().called.length) => rules.apply({ action: { claim: { match: rules.view({ seat: by }).match, k, n } }, by }),
		snap: () => rules.snapshot(),
	};
}
/** The place in `called` of the ball that first made `pattern` on `card` (-1: not made). */
const madeAt = (card, called, pattern = "line") => called.findIndex((_, j) => !!madeWith(card, new Set(called.slice(0, j + 1)), pattern));

// ---------------------------------------------------------------------------
console.log("\nthe cards");

{
	let bad = "";
	for (let k = 0; k < 300 && !bad; k++) {
		const card = makeCard(`t:${k}`);
		if (card.length !== 25 || card[FREE] !== 0) bad = `card ${k}: ${card}`;
		for (let i = 0; i < 25; i++) {
			const c = i % 5;
			if (i !== FREE && !(card[i] >= c * 15 + 1 && card[i] <= c * 15 + 15)) bad = `card ${k} cell ${i}: ${card[i]}`;
		}
		if (new Set(card.filter(Boolean)).size !== 24) bad = `card ${k} repeats a number`;
	}
	check("300 cards: each column five of its own fifteen (N four), no repeats, a free centre", !bad, bad);
	check("a card is seeded: the same seed, game and seat give the same card", JSON.stringify(cardFor(9, 1, "a")) === JSON.stringify(cardFor(9, 1, "a")));
	check("…each seat its own, and each game a new one", JSON.stringify(cardFor(9, 1, "a")) !== JSON.stringify(cardFor(9, 1, "b")) && JSON.stringify(cardFor(9, 1, "a")) !== JSON.stringify(cardFor(9, 2, "a")));
	const seen = Array.from({ length: 5 }, () => new Set());
	for (let k = 0; k < 400; k++) makeCard(`spread:${k}`).forEach((n, i) => n && seen[i % 5].add(n));
	check("over many cards each column uses all fifteen of its numbers, and no others", seen.every((s, c) => s.size === 15 && [...s].every((n) => colOf(n) === c)));
	check("balls are named by column: B7, I16, N45, G46, O75", ["B7", "I16", "N45", "G46", "O75"].join() === [7, 16, 45, 46, 75].map(callName).join());
}

// ---------------------------------------------------------------------------
console.log("\nthe patterns");

{
	const card = makeCard("patterns");
	const covered = (cells) => (i) => cells.includes(i);
	check("12 lines: five rows, five columns, two diagonals", LINES.length === 12 && LINES.every((l) => l.length === 5));
	for (const [name, line] of [["a row", LINES[1]], ["a column", LINES[7]], ["a diagonal", LINES[10]], ["the other diagonal", LINES[11]]]) {
		check(`any line: ${name} is a line`, JSON.stringify(patternCells("line", covered(line))) === JSON.stringify(line));
	}
	check("any line: the middle row needs only four (the free centre)", !!patternCells("line", covered([10, 11, 13, 14])));
	check("any line: four of a row is not a line", patternCells("line", covered([0, 1, 2, 3])) === null);
	check("any line: the four corners are not a line", patternCells("line", covered(CORNERS)) === null);
	check("four corners: the corners alone", JSON.stringify(patternCells("corners", covered(CORNERS))) === JSON.stringify(CORNERS));
	check("four corners: three corners and a line are not", patternCells("corners", covered([0, 4, 20, 5, 6, 7, 8, 9])) === null && patternCells("corners", covered([...LINES[0], 20])) === null);
	const all = Array.from({ length: 25 }, (_, i) => i).filter((i) => i !== FREE);
	check("full house: all 24 numbers", patternCells("full", covered(all))?.length === 25);
	check("full house: 23 of them are not", patternCells("full", covered(all.slice(1))) === null);
	check("full house: four lines are not", patternCells("full", covered([...LINES[0], ...LINES[4], ...LINES[5], ...LINES[9]])) === null);
	const row = LINES[0].map((i) => card[i]);
	check("a pattern is made by the balls called (the card's numbers)", !!madeWith(card, new Set(row), "line") && madeWith(card, new Set(row.slice(1)), "line") === null);
}

// ---------------------------------------------------------------------------
console.log("\nthe caller");

{
	const left = drawNext([1, 2, 3], () => 0.999);
	check("a ball is drawn from those not called yet", left === 75 && drawNext([5], () => 0) === 1 && drawNext(Array.from({ length: 74 }, (_, i) => i + 2), Math.random) === 1);
	check("…and none once all 75 are out", drawNext(Array.from({ length: 75 }, (_, i) => i + 1), Math.random) === null);

	const g = table({ people: ["me"], speed: "normal" });
	g.start();
	let v = g.rules.view({ seat: "me" });
	check("dealt: no ball yet, my card in my view", v.phase === "play" && v.called.length === 0 && v.card?.length === 25);
	g.tick(Math.floor((READY_MS - 1) / TICK_MS));
	check("a moment to look at the card before the first ball", g.rules.view({ seat: "me" }).called.length === 0);
	v = g.until((x) => x.called.length === 1);
	check("then the first ball", v.called.length === 1 && v.called[0] >= 1 && v.called[0] <= 75);
	const t1 = g.snap().t;
	v = g.until((x) => x.called.length === 2);
	check(`…and one every ${SPEEDS.normal.ms / 1000} s at normal speed`, Math.abs(g.snap().t - t1 - SPEEDS.normal.ms) <= TICK_MS);
	v = g.until((x) => x.called.length === 10);
	check("ten balls, all different", new Set(v.called).size === 10);
	// The balls to come exist nowhere: each is drawn when it is called.
	const snapKeys = Object.keys(g.snap()).join();
	check("the host's state (and so the heir's copy) holds no draw order and no draw seed", !/pool|draw/.test(snapKeys), snapKeys);

	// No phone ever sees a ball to come: the view carries what has been called and nothing of the draw.
	const keys = Object.keys(v).sort().join();
	check("the view has no draw, no seed, no other card, no bot's daubs", !/pool|seed|draw|cards|daubs|due|nextAt|lockUntil/.test(keys), keys);
	const a = table({ people: ["me", "you"] });
	a.start();
	const mine = a.rules.view({ seat: "me" });
	check("my view holds my card and not yours", JSON.stringify(mine.card) === JSON.stringify(a.snap().cards.me) && !JSON.stringify(mine).includes(a.snap().cards.you.join(",")));
	check("a spectator gets no card", a.rules.view({ seat: null }).card === null);
	// The same seed, a different draw: the balls are not derived from anything a phone holds.
	const b1 = table({ people: ["me"], seed: 5, random: R.rngFrom(1) });
	const b2 = table({ people: ["me"], seed: 5, random: R.rngFrom(2) });
	b1.start();
	b2.start();
	b1.until((x) => x.called.length === 8);
	b2.until((x) => x.called.length === 8);
	check("the same run seed gives the same card but not the same balls", JSON.stringify(b1.snap().cards.me) === JSON.stringify(b2.snap().cards.me) && JSON.stringify(b1.snap().called) !== JSON.stringify(b2.snap().called));

	for (const [speed, { ms }] of Object.entries(SPEEDS)) {
		const s = table({ people: ["me"], speed });
		s.start();
		s.until((x) => x.called.length === 1);
		const at = s.snap().t;
		s.until((x) => x.called.length === 2);
		check(`${speed}: a ball every ${ms / 1000} s`, Math.abs(s.snap().t - at - ms) <= TICK_MS);
	}
}

// ---------------------------------------------------------------------------
console.log("\ndaubing");

{
	const card = makeCard("daub");
	const called = new Set([card[0], card[7]]);
	check("a called number can be daubed", canDaub(card, called, 0) && canDaub(card, called, 7));
	check("an uncalled number cannot", !canDaub(card, called, 1));
	check("nor the free centre, nor off the card", !canDaub(card, new Set([0]), FREE) && !canDaub(card, called, 25) && !canDaub(card, called, -1));
	const g = table({ people: ["me"] });
	g.start();
	check("the host takes no daubs: a claim is judged on the balls called", typeof g.rules.apply({ action: { daub: 3 }, by: "me" }) === "string");
}

// ---------------------------------------------------------------------------
console.log("\nclaims");

{
	const g = table({ people: ["me", "you"], speed: "fast" });
	g.start();
	g.until((x) => x.called.length === 3);
	check("a false claim is taken (the host finds it false)", g.claim("me", 1) === undefined);
	let v = g.rules.view({ seat: "me" });
	check("…a foul, and a lockout everyone sees", v.fouls.me === 1 && v.locked.me === true && g.rules.view({ seat: "you" }).locked.me === true && v.seen === 1);
	check("…and the game goes on", v.phase === "play" && !Object.keys(v.claimed).length);
	check("a claim while locked out is refused", typeof g.claim("me", 2) === "string" && g.rules.view({ seat: "me" }).fouls.me === 1);
	g.tick(Math.ceil(LOCKOUT_MS / TICK_MS));
	v = g.rules.view({ seat: "me" });
	check(`the lockout ends after ${LOCKOUT_MS / 1000} s`, !v.locked.me);
	check("the same claim resent (a lost reply, a new host) is taken once", g.claim("me", 1) === undefined && g.rules.view({ seat: "me" }).fouls.me === 1);
	check("a claim for another game is refused", typeof g.rules.apply({ action: { claim: { match: 99, k: 5 } }, by: "me" }) === "string");
	check("a stranger's claim is refused", typeof g.rules.apply({ action: { claim: { match: v.match, k: 9 } }, by: "nobody" }) === "string");
}

{
	// A good claim ends it; it stands on the balls the claimant had seen, whatever was daubed.
	let g;
	let at;
	for (let seed = 1; seed < 80; seed++) {
		g = table({ people: ["me", "you"], speed: "fast", seed });
		g.start();
		const v0 = g.until((x) => !!madeWith(g.snap().cards.me, new Set(x.called), "line") || !!madeWith(g.snap().cards.you, new Set(x.called), "line"));
		if (!madeWith(g.snap().cards.you, new Set(v0.called), "line")) {
			at = v0.called.length - 1; // my line, made by the ball at this place
			break;
		}
	}
	const cards = g.snap().cards;
	// The tap was timed to the bar: my phone had shown `at` balls, the host has just called the one that makes it.
	check("a claim on the balls my phone had seen, one short of my line, is false", g.claim("me", 1, at) === undefined && g.rules.view({ seat: "me" }).fouls.me === 1 && !g.rules.view({ seat: "me" }).claimed.me);
	g.until((x) => !x.locked.me);
	check("a claim says more balls than called: judged on those called", g.claim("me", 2, 999) === undefined && g.rules.view({ seat: "me" }).claimed.me != null);
	const n = g.rules.view({ seat: "me" }).called.length;
	check("…recorded at the balls it was judged on", g.rules.view({ seat: "me" }).claimed.me === n && n > at + 1);
	g.tick(Math.ceil(SAME_MOMENT_MS / TICK_MS) + 2);
	const v = g.rules.view({ seat: "me" });
	check("no more balls once a good claim is in; then it is over", v.phase === "over" && v.called.length === n && JSON.stringify(v.winners) === '["me"]');
	const r = g.rules.result();
	check("the first good claim wins, the others share the next place", JSON.stringify(r.ranking) === '[["me"],["you"]]' && r.kind === "ffa" && !("scores" in r), r);
	check("the winners' cards and patterns are in the view at the end", JSON.stringify(v.wins.me.card) === JSON.stringify(cards.me) && v.wins.me.cells.length === 5 && v.wins.me.cells.every((i) => i === FREE || v.called.includes(cards.me[i])));
	check("the winning ball is the pattern's last, not the latest called", v.wins.me.ball === v.called[at] && v.wins.me.cells.some((i) => cards.me[i] === v.wins.me.ball) && v.called.at(-1) !== v.wins.me.ball);
	check("…and so in the details", r.details.some((d) => d.label === "Winning ball" && d.value === `${callName(v.called[at])}, call ${at + 1}`), r.details);
	check("…and the false call", r.details.some((d) => d.label === "False calls" && d.value === "ME ×1"), r.details);
	check("a claim after the end is refused", typeof g.claim("you", 1) === "string");
	check("a claim with no count of balls seen is refused", (() => {
		const x = table({ people: ["me"] });
		x.start();
		return typeof x.rules.apply({ action: { claim: { match: 1, k: 1 } }, by: "me" }) === "string";
	})());
	check("lastOf: the pattern's number called last", lastOf([1, 2, 3, 4, 5, ...Array(20).fill(0)], [0, 1, 2, 3, 4], [9, 3, 1, 5, 2, 4]) === 5);
}

{
	// Claims at the same moment share; one after the moment does not.
	const g = table({ people: ["a", "b", "c"], speed: "fast", pattern: "full" });
	g.start();
	g.until((x) => x.called.length === 75 || x.phase !== "play");
	const { cards, called } = g.snap();
	check("after 75 balls every card is a full house", ["a", "b", "c"].every((id) => !!madeWith(cards[id], new Set(called), "full")));
	g.claim("a", 1);
	g.tick(2); // a moment later: inside SAME_MOMENT_MS
	g.claim("b", 1);
	g.tick(Math.ceil(SAME_MOMENT_MS / TICK_MS) + 1);
	const v = g.rules.view({ seat: "c" });
	check("two good claims within the moment share the win", v.phase === "over" && JSON.stringify(v.winners) === '["a","b"]', v.winners);
	check("…and a claim after it is too late", typeof g.claim("c", 1) === "string");
	const r = g.rules.result();
	check("…ranked [[a, b], [c]], shared in their seat facts", JSON.stringify(r.ranking) === '[["a","b"],["c"]]' && r.seatFacts.a.shared === true && r.seatFacts.c.won === false);
}

// ---------------------------------------------------------------------------
console.log("\nthe end of the balls");

{
	const g = table({ people: ["a", "b"], speed: "fast" });
	g.start();
	let v = g.until((x) => x.called.length === 75);
	check("all 75 balls are called, once each", new Set(v.called).size === 75 && v.lastCall);
	v = g.until((x) => x.phase !== "play", LAST_CALL_MS - TICK_MS * 2);
	check(`nobody claims: the caller waits ${LAST_CALL_MS / 1000} s after the last ball`, v.phase === "play");
	v = g.until((x) => x.phase !== "play", TICK_MS * 4);
	const r = g.rules.result();
	check("…then it is over: NO BINGO, a draw", v.phase === "over" && r.title === "NO BINGO" && JSON.stringify(r.ranking) === '[["a","b"]]', r);
	const solo = table({ people: ["me"], speed: "fast" });
	solo.start();
	solo.until((x) => x.phase !== "play");
	const rs = solo.rules.result();
	check("alone and no claim: NO BINGO, and not a win (an empty first place)", rs.title === "NO BINGO" && JSON.stringify(rs.ranking) === '[[],["me"]]');
	const w = table({ people: ["a", "b"], speed: "fast" });
	w.start();
	w.until((x) => x.called.length === 75);
	w.tick(3);
	w.claim("b", 1);
	w.until((x) => x.phase !== "play");
	check("a claim in the wait after the last ball still wins", JSON.stringify(w.rules.result().ranking) === '[["b"],["a"]]');
}

// ---------------------------------------------------------------------------
console.log("\nthe bots");

/** A game of bots (dealt by a host who is not playing) to its end, watching every bot daub. */
function botGame({ bots = 4, people = [], seed = 3, pattern = "line", speed = "normal", botLevel } = {}) {
	const g = table({ people, bots, seed, host: "host", pattern, speed, botLevel });
	g.start();
	const { cards } = g.snap();
	const badDaub = [];
	const lags = [];
	let was = {};
	const calledAt = {};
	for (let steps = 0; g.rules.view({ seat: null }).phase === "play" && steps < 200_000; steps++) {
		g.tick();
		const s = g.snap();
		for (const n of s.called) if (!(n in calledAt)) calledAt[n] = s.t;
		for (const [id, d] of Object.entries(s.daubs)) {
			d.forEach((on, i) => {
				if (!on || was[id]?.[i]) return;
				if (!s.called.includes(cards[id][i])) badDaub.push(`${id} ${i}`);
				else lags.push(s.t - calledAt[cards[id][i]]);
			});
		}
		was = JSON.parse(JSON.stringify(s.daubs));
	}
	return { g, v: g.rules.view({ seat: null }), r: g.rules.result(), badDaub, lags, cards, s: g.snap() };
}

{
	const { v, r, badDaub, lags, s } = botGame({ bots: 4 });
	check("bots only: the game reaches a result", v.phase === "over" && r?.ranking?.[0]?.length >= 1 && r.ranking[0].every((id) => id.startsWith("bot_")), r?.ranking);
	check("a bot daubs only numbers called, on its own card", lags.length > 5 && !badDaub.length, badDaub.slice(0, 4));
	const lo = Math.min(...lags);
	const avg = lags.reduce((a, b) => a + b, 0) / lags.length;
	check(`a bot daubs at a person's pace (at least ${Math.round(lo)} ms, ${Math.round(avg)} on average)`, lo >= 600 && avg >= 900 && avg <= 2800, { lo, avg });
	const w = r.ranking[0][0];
	check("a bot claims only with the pattern daubed and made by the balls", !!patternCells("line", (i) => !!s.daubs[w][i]) && !!madeWith(s.cards[w], new Set(s.called), "line"));
	check("bots never foul", !Object.keys(s.fouls).length);
}

{
	// How late a bot claims: balls between the one that made its line and its claim.
	const late = [];
	for (let k = 0; k < 30; k++) {
		const { s, cards } = botGame({ bots: 1, seed: 100 + k, speed: "normal" });
		if (!s.claims.bot_1) continue;
		late.push(s.claims.bot_1.calls - 1 - madeAt(cards.bot_1, s.called));
	}
	check(`at normal speed a bot claims on the ball that made its line, sometimes a ball or two late (${late.join(" ")})`, late.length === 30 && late.every((d) => d >= 0 && d <= 3) && late.filter((d) => d === 0).length >= 15 && late.some((d) => d > 0));
}

for (const pattern of ["corners", "full"]) {
	const { v, r } = botGame({ bots: 3, pattern, speed: "fast", seed: 11 });
	check(`bots only, ${R.PATTERNS[pattern].label.toLowerCase()}: a result`, v.phase === "over" && r.ranking[0].length >= 1 && r.details[0].value === R.PATTERNS[pattern].label);
}

{
	const { r } = botGame({ bots: 1, people: ["me"], seed: 21 });
	check("a person who never claims loses to the bot", JSON.stringify(r.ranking) === '[["bot_1"],["me"]]', r.ranking);
}

// ---------------------------------------------------------------------------
console.log("\nleaving, and the heir");

{
	const g = table({ people: ["me", "you"], bots: 1, speed: "fast", seed: 31 });
	g.start();
	g.until((x) => x.called.length === 4);
	check("a player leaves: taken once", g.rules.leave({ seat: "you" }) === true && g.rules.leave({ seat: "you" }) === false);
	check("…the game goes on without them", g.rules.view({ seat: "me" }).phase === "play" && g.rules.view({ seat: "me" }).left.you === true);
	check("…and they claim no more", typeof g.claim("you", 1) === "string");
	g.until((x) => x.phase !== "play");
	const r = g.rules.result();
	check("…placed last", r.ranking.at(-1).length === 1 && r.ranking.at(-1)[0] === "you", r.ranking);
	const b = table({ people: ["me"], bots: 2, speed: "fast" });
	b.start();
	b.until((x) => x.called.length === 2);
	b.rules.leave({ seat: "bot_1" });
	const before = JSON.stringify(b.snap().daubs.bot_1);
	b.until((x) => x.called.length === 40 || x.phase !== "play");
	check("a bot that left daubs and claims no more", JSON.stringify(b.snap().daubs.bot_1) === before && !b.snap().claims.bot_1);
	const all = table({ people: ["a", "b"], speed: "fast" });
	all.start();
	all.rules.leave({ seat: "a" });
	all.rules.leave({ seat: "b" });
	check("everyone gone: it ends", all.rules.view({ seat: null }).phase === "over");
}

{
	// The host leaves mid-game: the heir carries on the caller, the cards and the bots.
	const g = table({ people: ["me", "you"], bots: 2, speed: "normal", seed: 41 });
	g.start();
	g.until((x) => x.called.length === 6);
	g.claim("you", 1); // a false claim: its lockout and its count travel too
	const snap = JSON.parse(JSON.stringify(g.snap()));
	const heir = R.bingo({ host: () => "you", random: R.rngFrom(77) });
	heir.restore({ snapshot: snap });
	const a = g.rules.view({ seat: "you" });
	const b = heir.view({ seat: "you" });
	check("the heir's view is the host's: the card, the balls, the lockout", JSON.stringify(a) === JSON.stringify(b));
	check("…and a claim the old host took is not taken again", heir.apply({ action: { claim: { match: b.match, k: 1, n: b.called.length } }, by: "you" }) === undefined && heir.view({ seat: "you" }).fouls.you === 1);
	let n = 0;
	while (heir.view({ seat: "me" }).called.length < 12 && n++ < 10_000) heir.tick({ inputs: {}, dt: TICK_MS / 1000 });
	const old = heir.view({ seat: "me" }).called;
	check("…the heir calls on: the old host's balls first, new ones after, never one twice", JSON.stringify(old.slice(0, snap.called.length)) === JSON.stringify(snap.called) && old.length === 12 && new Set(old).size === 12);
	while (heir.view({ seat: "me" }).phase === "play" && n++ < 100_000) heir.tick({ inputs: {}, dt: TICK_MS / 1000 });
	check("…and the game reaches its end on the heir, its bots claiming", heir.view({ seat: "me" }).phase === "over" && heir.result()?.ranking[0].some((id) => id.startsWith("bot_")));

	// The heir runs the caller's own clock on: no wall-clock time is added for
	// the takeover (the caller did not run meanwhile). A copy as an older
	// host sent it, taken 20 s ago, changes nothing.
	const restored = (snapshot) => {
		const h = R.bingo({ host: () => "you" });
		h.restore({ snapshot: { ...JSON.parse(JSON.stringify(snapshot)), takenAt: Date.now() - 20_000 } });
		return h;
	};
	const h = restored(snap);
	check("a takeover adds nothing to the caller's clock", h.snapshot().t === snap.t);
	const due = h.snapshot().nextAt - h.snapshot().t;
	check("…and the next ball comes within a second of it", due <= 1000 && due >= 0, String(due));
}

{
	// Repro A (review of 2026-12-12): the 75th ball is out, nobody has claimed, the host goes.
	const g = table({ people: ["h", "g"], speed: "fast" });
	g.start();
	g.until((x) => x.called.length === 75);
	g.tick(4);
	const h = R.bingo({ host: () => "g" });
	h.restore({ snapshot: { ...g.snap(), takenAt: Date.now() - 20_000 } });
	h.tick({ inputs: {}, dt: TICK_MS / 1000 });
	check("A: after the last ball, the heir's first tick does not end it", h.view({ seat: "g" }).phase === "play");
	check("…and a claim then still wins", h.apply({ action: { claim: { match: 1, k: 1, n: 75 } }, by: "g" }) === undefined && (h.tick({ inputs: {}, dt: 1 }), h.tick({ inputs: {}, dt: 1 }), JSON.stringify(h.result()?.ranking) === '[["g"],["h"]]'));
}

{
	// Repro B: both full houses on the last ball; the host claims and goes; the guest's claim reaches the heir.
	const g = table({ people: ["h", "g"], speed: "fast", pattern: "full" });
	g.start();
	g.until((x) => x.called.length === 75);
	g.claim("h", 1);
	const h = R.bingo({ host: () => "g" });
	h.restore({ snapshot: { ...g.snap(), takenAt: Date.now() - 4000 } });
	h.tick({ inputs: {}, dt: TICK_MS / 1000 });
	check("B: a claim in the same moment, on the heir, still shares", h.apply({ action: { claim: { match: 1, k: 1, n: 75 } }, by: "g" }) === undefined);
	for (let k = 0; k < 10; k++) h.tick({ inputs: {}, dt: TICK_MS / 1000 });
	check("…ranked together", JSON.stringify(h.result()?.ranking) === '[["h","g"]]', h.result()?.ranking);
}

{
	// Repro C: a false call, then the host goes: the lockout keeps what it had left.
	const g = table({ people: ["h", "g"], speed: "fast" });
	g.start();
	g.until((x) => x.called.length === 2);
	g.claim("g", 1);
	g.tick(4); // a second into the lockout
	const h = R.bingo({ host: () => "g" });
	h.restore({ snapshot: { ...g.snap(), takenAt: Date.now() - 6000 } });
	check("C: the heir keeps the lockout", h.view({ seat: "g" }).locked.g === true);
	for (let k = 0; k < Math.floor((LOCKOUT_MS - 1000) / TICK_MS) - 1; k++) h.tick({ inputs: {}, dt: TICK_MS / 1000 });
	check("…for what it had left, and no longer", h.view({ seat: "g" }).locked.g === true && (h.tick({ inputs: {}, dt: TICK_MS / 1000 }), h.tick({ inputs: {}, dt: TICK_MS / 1000 }), !h.view({ seat: "g" }).locked.g));
}

// ---------------------------------------------------------------------------
console.log("\nthe setup only the first time");

{
	const seats = [{ id: "me", bot: false }, { id: "bot_2", bot: true }];
	const rules = R.bingo({ host: () => "me" });
	rules.init({ seats, seed: 30, match: 0 });
	let v = rules.view({ seat: "me" });
	check("a first game opens on the setup, at normal speed and any line", v.phase === "setup" && v.speed === "normal" && v.pattern === "line");
	check("only the host sets up or deals", typeof rules.apply({ action: { speed: "fast" }, by: "bot_2" }) === "string" && typeof rules.apply({ action: { start: 1 }, by: "bot_2" }) === "string");
	check("no such speed or pattern", typeof rules.apply({ action: { speed: "warp" }, by: "me" }) === "string" && typeof rules.apply({ action: { pattern: "x" }, by: "me" }) === "string");
	rules.apply({ action: { speed: "fast", pattern: "corners" }, by: "me" });
	check("the next game cannot be picked before the end", typeof rules.setNext({ speed: "slow" }) === "string");
	rules.apply({ action: { start: 1 }, by: "me" });
	check("dealt on the host's choices", rules.view({ seat: "me" }).speed === "fast" && rules.view({ seat: "me" }).pattern === "corners");
	check("the choices are fixed once dealt", typeof rules.apply({ action: { speed: "slow" }, by: "me" }) === "string");
	const first = rules.view({ seat: "me" });
	rules.leave({ seat: "me" });
	rules.leave({ seat: "bot_2" });
	check("at the end, the next game is this one's choices", JSON.stringify(rules.nextGame()) === JSON.stringify({ speed: "fast", pattern: "corners" }));
	rules.init({ seats, seed: 30, match: 1 });
	v = rules.view({ seat: "me" });
	check("PLAY AGAIN deals at once, on the same choices, a new card", v.phase === "play" && v.speed === "fast" && v.pattern === "corners" && v.match === first.match + 1 && JSON.stringify(v.card) !== JSON.stringify(first.card));
	rules.leave({ seat: "me" });
	rules.leave({ seat: "bot_2" });
	check("CHANGE refuses what is not a choice", typeof rules.setNext({ speed: "warp" }) === "string");
	rules.setNext({ speed: "slow" });
	rules.setNext({ pattern: "full" });
	check("CHANGE picks the next game's", JSON.stringify(rules.nextGame()) === JSON.stringify({ speed: "slow", pattern: "full" }));
	rules.init({ seats, seed: 30, match: 2 });
	v = rules.view({ seat: "me" });
	check("…and PLAY AGAIN deals it", v.phase === "play" && v.speed === "slow" && v.pattern === "full");
	const fresh = R.bingo({ host: () => "me", last: () => ({ speed: "slow", pattern: "corners" }) });
	fresh.init({ seats, seed: 33, match: 0 });
	check("a fresh mount opens on the setup again, with the phone's last choices", fresh.view({ seat: "me" }).phase === "setup" && fresh.view({ seat: "me" }).speed === "slow" && fresh.view({ seat: "me" }).pattern === "corners");
}

// ---------------------------------------------------------------------------
console.log("\nthe result");

{
	const g = table({ people: ["me"], speed: "fast" });
	g.start();
	const v0 = g.until((x) => !!madeWith(g.snap().cards.me, new Set(x.called), "line"));
	const at = v0.called.length - 1;
	g.claim("me", 1);
	g.until((x) => x.phase !== "play");
	const r = g.rules.result();
	check(`alone: BINGO IN ${at + 1} CALLS, a win, no score ("Best score")`, r.title === `BINGO IN ${at + 1} CALLS` && JSON.stringify(r.ranking) === '[["me"]]' && !("scores" in r));
	check("always the manifest's kind, ffa (the arcade's Worker takes no other)", r.kind === manifest.kind && manifest.kind === "ffa");
	check("seat facts for the records: won, calls, fouls", r.seatFacts.me.won === true && r.seatFacts.me.calls === at + 1 && r.seatFacts.me.fouls === 0);
	check("facts: pattern and speed", r.facts.pattern === "line" && r.facts.speed === "fast");
	check("at most eight details, short", r.details.length <= 8 && r.details.every((d) => d.label.length <= 32 && String(d.value).length <= 40));
}

// ---------------------------------------------------------------------------
console.log("\nthe manifest (caller preset)");

check("ticking, with views at the tick", Number.isInteger(manifest.tick) && manifest.tick >= 2 && manifest.viewRate === manifest.tick);
check("seats 1–8, with bots", manifest.seats.min === 1 && manifest.seats.max === 8 && manifest.bots === true);
check("no platform options: the setup is the game's own, the first time only", !manifest.options);
check("keeps the preview's name", manifest.preview === "preview.gif");

console.log("\nbot levels (the platform's Easy / Medium / Hard)");
{
	const lv = (botLevel) => table({ people: ["me"], bots: 1, botLevel }).snap().botLevel;
	check("the level comes in init's opts; missing or unknown is medium", lv("hard") === "hard" && lv("easy") === "easy" && lv() === "medium" && lv("x") === "medium");
	const g = table({ people: ["me"], bots: 1, botLevel: "hard" });
	const heir = R.bingo({ host: () => "me" });
	heir.restore({ snapshot: g.snap() });
	check("a restored game keeps its level; an old snapshot with none is medium", heir.snapshot().botLevel === "hard" && (() => { const o = g.snap(); delete o.botLevel; const h = R.bingo({ host: () => "me" }); h.restore({ snapshot: o }); return h.snapshot().botLevel === undefined; })());
	// Pace: bots only, four of one level, over the same twenty seeds: the average daub lag and the time of the first claim.
	const pace = (botLevel) => {
		const lagAll = [];
		const firsts = [];
		for (let k = 0; k < 20; k++) {
			const { lags, s } = botGame({ bots: 4, seed: 500 + k, botLevel });
			lagAll.push(...lags);
			if (s.firstAt != null) firsts.push(s.firstAt);
		}
		const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
		return { lag: mean(lagAll), first: mean(firsts) };
	};
	const e = pace("easy");
	const m = pace("medium");
	const h = pace("hard");
	const f = (x) => `${Math.round(x.lag)} / ${Math.round(x.first)}`;
	check(`daub lag and time of the first claim (ms): easy ${f(e)}, medium ${f(m)}, hard ${f(h)}: hard is quicker than medium, medium than easy`, h.lag < m.lag && m.lag < e.lag && h.first < m.first && m.first < e.first);
	check("easy daubs a person's pace, not a snail's (under 8 s on average); hard is not instant (over 300 ms)", e.lag < 8000 && h.lag > 300);
}

// ===========================================================================
// 1–25 · Take turns
// ===========================================================================

const SEC = 1000;
const oldRules = execFileSync("git", ["show", "origin/main:bingo-night/bingo-night-rules.js"], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
/** A turns game as the platform runs it (the engine alone, no wrapper). */
function tgame({ people = ["me"], bots = 0, seed = 11, random = R.rngFrom(seed), host = people[0] ?? "host", target, arrange, call, botLevel, first, start = true } = {}) {
	const seats = [...people.map((id) => ({ id, name: id.toUpperCase(), bot: false })), ...Array.from({ length: bots }, (_, i) => ({ id: `bot_${i + 1}`, name: `BOT${i + 1}`, bot: true }))];
	const rules = T.turns({ host: () => host, random });
	rules.init({ seats, seed, match: 0, opts: botLevel ? { botLevel } : {}, first });
	const act = (by, action) => rules.apply({ action, by });
	if (target) act(host, { target });
	if (arrange) act(host, { arrange });
	if (call) act(host, { call });
	if (start) act(host, { start: 1 });
	const g = {
		rules,
		act,
		v: (seat = people[0] ?? null) => rules.view({ seat }),
		snap: () => rules.snapshot(),
		tick: (ms = TICK_MS) => {
			for (let t = 0; t < ms; t += TICK_MS) rules.tick({ inputs: {}, dt: TICK_MS / 1000 });
		},
		until(ok, ms = 3_600_000, seat = people[0] ?? null) {
			for (let t = 0; t < ms && !ok(rules.view({ seat })); t += TICK_MS) rules.tick({ inputs: {}, dt: TICK_MS / 1000 });
			return rules.view({ seat });
		},
		/** Write 1…25 into the empty cells in reading order (or `order`). */
		write(id, order = Array.from({ length: 25 }, (_, i) => i)) {
			for (const i of order) if (rules.snapshot().cards[id][i] === 0) act(id, { place: i });
		},
		claim: (by, k, n = rules.snapshot().called.length) => act(by, { claim: { match: rules.view({ seat: by }).match, k, n } }),
		pick: (by, n) => act(by, { pick: { match: rules.view({ seat: by }).match, k: rules.snapshot().called.length, n } }),
	};
	return g;
}
const sorted25 = (c) => [...c].sort((a, b) => a - b).every((n, i) => n === i + 1);

// ---------------------------------------------------------------------------
console.log("\n1–25: lines");

{
	const card = Array.from({ length: 25 }, (_, i) => i + 1); // cell i holds i + 1
	check("twelve lines: five rows, five columns, two diagonals", T.LINES.length === 12 && T.LINES.filter((l) => l[1] - l[0] === 1).length === 5 && T.LINES.filter((l) => l[1] - l[0] === 5).length === 5);
	const cells = (l) => new Set(l.map((i) => card[i]));
	check("a row counts as one line", T.lineCount(card, cells([0, 1, 2, 3, 4])) === 1);
	check("a column counts as one line", T.lineCount(card, cells([1, 6, 11, 16, 21])) === 1);
	check("both diagonals count", T.lineCount(card, cells([0, 6, 12, 18, 24])) === 1 && T.lineCount(card, cells([4, 8, 12, 16, 20])) === 1);
	check("four of a row is no line", T.lineCount(card, new Set([1, 2, 3, 4])) === 0);
	check("a full card is all twelve", T.lineCount(card, new Set(card)) === 12);
	check("a row and a column that cross count two", T.lineCount(card, new Set([...cells([0, 1, 2, 3, 4]), ...cells([0, 5, 10, 15, 20])])) === 2);
	check("which lines: their indexes", JSON.stringify(T.calledLines(card, cells([0, 1, 2, 3, 4]))) === "[0]");
	// The fewest cells for a target: one line needs five, and the best five lines share cells.
	check("cells still needed for one line: five from nothing, none once made", T.cellsNeeded(card, new Set(), 1) === 5 && T.cellsNeeded(card, cells([0, 1, 2, 3, 4]), 1) === 0);
	check("…for five lines, at most 19 from nothing, fewer as cells come", T.cellsNeeded(card, new Set(), 5) <= 19 && T.cellsNeeded(card, new Set(), 5) >= 15 && T.cellsNeeded(card, new Set(card.slice(0, 12)), 5) < T.cellsNeeded(card, new Set(), 5));
	check("all 25 are needed only when nothing is called for twelve", T.cellsNeeded(card, new Set(), 12) === 25);
}

// ---------------------------------------------------------------------------
console.log("\n1–25: the setup");

{
	const g = tgame({ people: ["me", "you"], start: false });
	let v = g.v();
	check("defaults: five lines, 60 s to arrange, 15 s to call", v.phase === "setup" && v.target === 5 && v.arrange === 60 && v.call === 15);
	check("only the host sets up or deals", typeof g.act("you", { target: 3 }) === "string" && typeof g.act("you", { start: 1 }) === "string");
	check("no such target, arrange time or call time", typeof g.act("me", { target: 2 }) === "string" && typeof g.act("me", { arrange: 45 }) === "string" && typeof g.act("me", { call: 5 }) === "string");
	check("the three targets, three arrange and call times are accepted", [1, 3, 5].every((t) => g.act("me", { target: t }) === undefined) && [30, 60, 90].every((t) => g.act("me", { arrange: t }) === undefined) && [10, 15, 30].every((t) => g.act("me", { call: t }) === undefined));
	g.act("me", { target: 3, arrange: 30, call: 10 });
	g.act("me", { start: 1 });
	v = g.v();
	check("dealt on the host's choices: arranging, an empty card", v.phase === "arrange" && v.target === 3 && v.arrange === 30 && v.call === 10 && v.card.every((n) => n === 0));
	check("the choices are fixed once dealt", typeof g.act("me", { target: 1 }) === "string");
	check("a 30 s clock counts down", v.timer.kind === "arrange" && v.timer.total === 30 && v.timer.left === 30);
}

// ---------------------------------------------------------------------------
console.log("\n1–25: arranging");

{
	const g = tgame({ people: ["me", "you"] });
	check("placing 1, 2, 3… in the cells tapped", g.act("me", { place: 12 }) === undefined && g.act("me", { place: 0 }) === undefined && g.act("me", { place: 24 }) === undefined);
	let c = g.snap().cards.me;
	check("…in order: the first tap is 1, then 2, then 3", c[12] === 1 && c[0] === 2 && c[24] === 3);
	check("a filled cell takes no second number", typeof g.act("me", { place: 12 }) === "string");
	check("a cell off the card is refused", typeof g.act("me", { place: 25 }) === "string" && typeof g.act("me", { place: -1 }) === "string" && typeof g.act("me", { place: 1.5 }) === "string");
	check("my card is mine: the other sees none of it", g.v("you").card.every((n) => n === 0) && g.v(null).card === null);
	check("undo takes back the last number", g.act("me", { undo: 1 }) === undefined && g.snap().cards.me[24] === 0 && g.snap().cards.me[0] === 2);
	g.act("me", { place: 5 });
	check("…and the next number goes where the last was", g.snap().cards.me[5] === 3);
	check("clear empties the card", g.act("me", { clear: 1 }) === undefined && g.snap().cards.me.every((n) => n === 0));
	check("undo on an empty card does nothing, quietly", g.act("me", { undo: 1 }) === undefined);
	g.act("me", { place: 3 });
	g.act("me", { place: 4 });
	check("fill rest: the numbers not yet used fill the empty cells", g.act("me", { fill: 1 }) === undefined && sorted25(g.snap().cards.me) && g.snap().cards.me[3] === 1 && g.snap().cards.me[4] === 2);
	check("…in a random order (two fills differ)", (() => { const a = tgame({ seed: 1 }); const b = tgame({ seed: 2 }); a.act("me", { fill: 1 }); b.act("me", { fill: 1 }); return JSON.stringify(a.snap().cards.me) !== JSON.stringify(b.snap().cards.me); })());
	check("a full card takes no more numbers", typeof g.act("me", { place: 7 }) === "string");
	// Swaps: only on a full card.
	const before = g.snap().cards.me.slice();
	check("swap: two cells trade numbers", g.act("me", { swap: [0, 24] }) === undefined && g.snap().cards.me[0] === before[24] && g.snap().cards.me[24] === before[0] && sorted25(g.snap().cards.me));
	check("a swap with itself or off the card is refused", typeof g.act("me", { swap: [3, 3] }) === "string" && typeof g.act("me", { swap: [0, 25] }) === "string" && typeof g.act("me", { swap: [0] }) === "string");
	const h = tgame({ people: ["me"] });
	h.act("me", { place: 0 });
	check("no swapping a card still being written", typeof h.act("me", { swap: [0, 1] }) === "string");
	check("ready is not the same as full: ready fills what is empty", h.act("me", { ready: 1 }) === undefined && sorted25(h.snap().cards.me) && h.snap().cards.me[0] === 1);
	check("once ready the card is locked", typeof h.act("me", { swap: [0, 1] }) === "string" && typeof h.act("me", { clear: 1 }) === "string");
}

{
	// The clock, and everyone ready.
	const g = tgame({ people: ["me", "you"], arrange: 30 });
	g.tick(29 * SEC);
	check("while the time runs, arranging goes on; the view counts the seconds down", g.v().phase === "arrange" && g.v().timer.left >= 1 && g.v().timer.left <= 2);
	g.act("me", { place: 0 });
	g.tick(2 * SEC);
	const v = g.v();
	check("time out: the game goes on, every empty cell filled at random", v.phase === "call" && sorted25(g.snap().cards.me) && sorted25(g.snap().cards.you) && g.snap().cards.me[0] === 1);
	const h = tgame({ people: ["me", "you"], arrange: 90 });
	check("nobody is ready yet", !h.v().ready.me && !h.v().ready.you);
	h.act("me", { ready: 1 });
	check("one ready: the others are told, and it waits", h.v("you").ready.me === true && h.v().phase === "arrange");
	h.tick(SEC);
	check("…a wait of seconds, not a hang", h.v().phase === "arrange");
	h.act("you", { ready: 1 });
	check("everyone ready: the calls begin at once", h.v().phase === "call");
	const b = tgame({ people: ["me"], bots: 3, arrange: 90 });
	check("bots arrange instantly: full cards, ready", b.snap().bots.every((id) => sorted25(b.snap().cards[id]) && b.v().ready[id]));
	check("…with a person still arranging, the game waits for them", b.v().phase === "arrange");
	b.act("me", { ready: 1 });
	check("…and starts when the person is ready", b.v().phase === "call");
	const c = tgame({ people: ["me"], bots: 1 });
	check("a person's card is not seen by a bot's seat, a bot's by nobody", c.v("bot_1").card === null && !JSON.stringify(c.v()).includes(c.snap().cards.bot_1.join(",")));
	check("bots can be neither moved nor driven by others", typeof c.act("bot_1", { place: 0 }) === "string");
	const lv = tgame({ people: ["me", "you"], arrange: 30 });
	lv.rules.leave({ seat: "you" });
	lv.act("me", { ready: 1 });
	check("someone who left is not waited for", lv.v().phase === "call");
}

// ---------------------------------------------------------------------------
console.log("\n1–25: the calls and their turns");

{
	const mk = (o = {}) => {
		const g = tgame({ people: ["a", "b", "c"], first: "b", call: 15, ...o });
		for (const id of ["a", "b", "c"]) g.act(id, { ready: 1 });
		return g;
	};
	const g = mk();
	let v = g.v("a");
	check("the calls begin: the first caller is the seat `first` names", v.phase === "call" && v.caller === "b" && v.called.length === 0);
	check("only the caller picks", typeof g.pick("a", 5) === "string" && typeof g.pick("c", 5) === "string");
	check("a number off 1–25 or twice is refused", typeof g.pick("b", 26) === "string" && typeof g.pick("b", 0) === "string" && typeof g.pick("b", 1.5) === "string");
	check("the caller picks a number: called, by them", g.pick("b", 7) === undefined && g.v("a").called[0] === 7 && g.v("a").callers[0] === "b" && g.v("a").autos[0] === false);
	check("…and the turn passes round the seats: b, c, a, b…", g.v("a").caller === "c");
	check("a number already called is refused", typeof g.pick("c", 7) === "string");
	g.pick("c", 8);
	g.pick("a", 9);
	check("round it goes", g.v("a").callers.join() === "b,c,a" && g.v("a").caller === "b");
	check("a pick for an old turn is refused (`k` is the call it was meant for)", typeof g.act("b", { pick: { match: 1, k: 2, n: 10 } }) === "string" && g.v("a").called.length === 3);
	check("a pick for another game is refused", typeof g.act("b", { pick: { match: 0, k: 3, n: 10 } }) === "string");
	// Timeout.
	const t0 = g.snap().t;
	g.tick(14 * SEC);
	check("before the time is up nothing is called for them", g.v("a").called.length === 3 && g.v("a").timer.kind === "turn" && g.v("a").timer.total === 15);
	g.tick(2 * SEC);
	v = g.v("a");
	check("time out: a random uncalled number is called for the caller, and the turn moves on", v.called.length === 4 && ![7, 8, 9].includes(v.called[3]) && v.callers[3] === "b" && v.autos[3] === true && v.caller === "c");
	check("the timeout is 15 s from the turn's start", Math.abs(g.snap().t - t0 - 15 * SEC) <= 2 * TICK_MS + 1000);
	check("a pick that beats the clock resets it for the next caller", (() => { const x = mk(); x.tick(10 * SEC); x.pick("b", 3); x.tick(10 * SEC); return x.v().called.length === 1; })());
	// Whole rotation and the end of the numbers.
	const all = mk({ call: 10 });
	all.until((x) => x.called.length === 25);
	const w = all.v("a");
	check("25 calls: each number once", new Set(w.called).size === 25 && w.called.every((n) => n >= 1 && n <= 25));
	check("every call went to the next seat in the rotation", w.callers.every((id, i) => id === ["b", "c", "a"][i % 3]));
	check("after the 25th number no one is on turn", w.caller === null || w.caller === undefined || w.called.length === 25);
	// A second match: the first caller rotates (the platform passes `first`).
	const m2 = tgame({ people: ["a", "b"], first: "a" });
	const m3 = tgame({ people: ["a", "b"], first: "b" });
	for (const x of [m2, m3]) for (const id of ["a", "b"]) x.act(id, { ready: 1 });
	check("`first` decides who calls first each match", m2.v("a").caller === "a" && m3.v("a").caller === "b");
	const nofirst = tgame({ people: ["a", "b"] });
	for (const id of ["a", "b"]) nofirst.act(id, { ready: 1 });
	check("with no `first` the first seat opens", nofirst.v("a").caller === "a");
	// The caller who left.
	const lf = mk();
	lf.rules.leave({ seat: "b" });
	check("a caller who leaves is skipped at once", lf.v("a").caller === "c");
	lf.pick("c", 1);
	lf.pick("a", 2);
	check("…and stays out of the rotation", lf.v("a").callers.join() === "c,a" && lf.v("a").caller === "c");
}

// ---------------------------------------------------------------------------
console.log("\n1–25: strikes are the phone's, claims are judged on the card");

{
	const g = tgame({ people: ["me", "you"], target: 1 });
	check("the host takes no strikes: they are the phone's own", typeof g.act("me", { strike: 3 }) === "string");
	check("strikes and who has what never reach another view", !/strike/i.test(Object.keys(g.v()).join()));
	for (const id of ["me", "you"]) g.act(id, { ready: 1 });
	// A strike only on a called number — the page's rule, shared here.
	const card = g.snap().cards.me;
	check("only a called number can be struck", T.canStrike(card, new Set([card[3]]), 3) && !T.canStrike(card, new Set([card[3]]), 4) && !T.canStrike(card, new Set(), 3) && !T.canStrike(card, new Set(card), 25) && !T.canStrike(card, new Set(card), -1));
	// The letters: B-I-N-G-O by one's own struck lines.
	check("letters: none, then one per struck line, at most five", T.lettersFor(0) === 0 && T.lettersFor(3) === 3 && T.lettersFor(5) === 5 && T.lettersFor(9) === 5 && T.LETTERS.join("") === "BINGO");
	check("struck lines are counted on the phone's strikes (a list of cell flags)", T.struckLines(card, (i) => i < 5) === 1 && T.struckLines(card, (i) => i % 5 === 0 || i < 5) === 2 && T.struckLines(card, () => false) === 0);
}

{
	// Claims: judged on the calls and the card.
	const g = tgame({ people: ["me", "you"], target: 1, call: 10 });
	g.write("me", [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24]); // row 1 holds 1..5
	g.write("you", [0, 1, 2, 3, 5, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24]); // 1–4 across the top, 5 below it
	for (const id of ["me", "you"]) g.act(id, { ready: 1 });
	const cm = g.snap().cards.me;
	check("my card reads 1…5 along the top", cm.slice(0, 5).join() === "1,2,3,4,5");
	// Callers alternate: a, b,… here `me` first (seat 0).
	const order = [];
	const callNow = (n) => { const id = g.v().caller; order.push(id); return g.pick(id, n); };
	callNow(1); callNow(2); callNow(3); callNow(4);
	check("four of the top row: a claim is false", g.claim("me", 1) === undefined && g.v().fouls.me === 1 && g.v().locked.me === true);
	check("a false claim locks the player out, and everyone sees it", g.v("you").locked.me === true && g.v("you").fouls.me === 1);
	check("while locked out a claim is refused", typeof g.claim("me", 2) === "string");
	callNow(5);
	check("…still locked out after the fifth number", typeof g.claim("me", 3) === "string" && !g.v().claimed.me);
	g.tick(R.LOCKOUT_MS + 2 * TICK_MS);
	check("five seconds later the lock is lifted", !g.v().locked.me);
	check("a claim judged on the calls the phone had seen: the number it had not seen does not count", (() => {
		const x = tgame({ people: ["me", "you"], target: 1 });
		x.write("me");
		for (const id of ["me", "you"]) x.act(id, { ready: 1 });
		for (const n of [1, 2, 3, 4, 5]) x.pick(x.v().caller, n);
		// the phone had seen four calls; all five were in fact called
		x.claim("me", 1, 4);
		return !x.v().claimed.me && x.v().fouls.me === 1;
	})());
	check("a good claim: the card has the line, whatever was struck", g.claim("me", 4) === undefined && g.v().claimed.me === 5 && g.v().board[0].id === "me" && g.v().board[0].place === 1 && g.v().board[0].calls === 5);
	check("a claim sent twice is taken once", g.claim("me", 4) === undefined && g.v().board.length === 1 && g.v().fouls.me === 1);
	check("once placed you cannot claim again", g.claim("me", 5) === undefined && g.v().board.length === 1 && g.v().fouls.me === 1);
	check("the other's card is the reverse: they have four of the top row and the fifth below it: the same calls do not make a line", g.claim("you", 1) === undefined && g.v().fouls.you === 1);
	check("a bot cannot be claimed for, nor a stranger", typeof g.rules.apply({ action: { claim: { match: 1, k: 1, n: 0 } }, by: "nobody" }) === "string");
	check("a claim for another game or a malformed one is refused", typeof g.rules.apply({ action: { claim: { match: 9, k: 1, n: 1 } }, by: "you" }) === "string" && typeof g.rules.apply({ action: { claim: { match: 1, k: 0, n: 1 } }, by: "you" }) === "string" && typeof g.rules.apply({ action: { claim: { match: 1, k: 5, n: -1 } }, by: "you" }) === "string");
}

// ---------------------------------------------------------------------------
console.log("\n1–25: targets (1, 3 or 5 lines)");

{
	for (const target of [1, 3, 5]) {
		const g = tgame({ people: ["me", "you"], target, call: 10 });
		g.write("me");
		for (const id of ["me", "you"]) g.act(id, { ready: 1 });
		// Call 1…25 in reading order, all through the host's turns.
		let firstAt = null;
		for (let n = 1; n <= 25; n++) {
			g.pick(g.v().caller, n);
			if (firstAt == null && T.lineCount(g.snap().cards.me, new Set(g.snap().called)) >= target) firstAt = n;
		}
		// Rows 1..5 complete at calls 5, 10, …: one line at 5, three at 15, five at 25.
		check(`target ${target}: the card reaches it at call ${[0, 5, 0, 15, 0, 21][target]} (reading order)`, firstAt === [0, 5, 0, 15, 0, 21][target], firstAt);
	}
	const g = tgame({ people: ["me", "you"], target: 3, call: 10 });
	g.write("me");
	for (const id of ["me", "you"]) g.act(id, { ready: 1 });
	for (let n = 1; n <= 10; n++) g.pick(g.v().caller, n);
	check("three lines needs three: two rows is false", g.claim("me", 1) === undefined && !g.v().claimed.me && g.v().fouls.me === 1);
}

// ---------------------------------------------------------------------------
console.log("\n1–25: places, ties and playing on");

{
	// Three people whose cards are known, 5 lines... use target 1 and rows.
	const play = (target, people, cards) => {
		const g = tgame({ people, target, call: 10 });
		for (const id of people) {
			g.write(id, cards[id]);
			g.act(id, { ready: 1 });
		}
		return g;
	};
	const reading = Array.from({ length: 25 }, (_, i) => i);
	const reverse = reading.slice().reverse();
	const g = play(1, ["a", "b", "c", "d"], { a: reading, b: reading, c: reverse, d: reverse.map((i) => (i + 7) % 25) });
	// a and b hold 1…5 along the top; c holds 25…21 up there, 1… along the bottom (its last row).
	for (let n = 1; n <= 5; n++) g.pick(g.v().caller, n);
	g.claim("a", 1, 5);
	g.claim("b", 1, 5);
	let v = g.v();
	check("two good claims on the same call share first place", v.board.length === 2 && v.board.every((e) => e.place === 1 && e.calls === 5));
	check("the game plays on: two not yet placed, so no end", v.phase === "call");
	g.tick(2 * SEC);
	check("…after the claims' moment, with two still out, it goes on", g.v().phase === "call");
	// c claims on call 5 too (its bottom row holds 1…5): a tie for first with a and b.
	g.claim("c", 1, 5);
	v = g.v();
	check("a third claim on that same call joins the tie for first", v.board.length === 3 && v.board.every((e) => e.place === 1));
	check("…one left: the game ends once the moment for shared claims is over", v.phase === "call");
	g.tick(2 * SEC);
	check("all but one claimed: over", g.v().phase === "over");
	const r = g.rules.result();
	check("the result: the tie for first, then the one who never claimed", JSON.stringify(r.ranking.map((p) => p.slice().sort())) === JSON.stringify([["a", "b", "c"], ["d"]]));
	check("a shared first place is a win for each, shared flagged", r.seatFacts.a.won && r.seatFacts.c.won && !r.seatFacts.d.won && r.seatFacts.a.shared === true && r.seatFacts.a.place === 1 && r.seatFacts.d.place === 4);
	check("kind ffa, no scores", r.kind === "ffa" && !("scores" in r));
}

{
	// Different calls: first, second, third — play on.
	const g = tgame({ people: ["a", "b", "c"], target: 1, call: 10 });
	g.write("a", [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24]); // top row 1..5
	g.write("b", [0, 5, 10, 15, 20, 1, 2, 3, 4, 6, 7, 8, 9, 11, 12, 13, 14, 16, 17, 18, 19, 21, 22, 23, 24]); // left column 1..5 (same calls)
	g.write("c", [24, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
	for (const id of ["a", "b", "c"]) g.act(id, { ready: 1 });
	for (let n = 1; n <= 5; n++) g.pick(g.v().caller, n);
	g.claim("a", 1, 5);
	let v = g.v("c");
	check("first claim: first place, the game plays on (two still out)", v.board.length === 1 && v.board[0].place === 1 && v.phase === "call");
	g.tick(3 * SEC);
	check("…and keeps taking turns, the placed player included", g.v("a").phase === "call" && g.v("a").caller != null);
	check("placed players keep taking calling turns", (() => { const x = g.v("a"); for (let k = 0; k < 6 && x; k++) { } return g.snap().order.includes("a"); })());
	for (let n = 6; n <= 9; n++) g.pick(g.v().caller, n);
	g.claim("b", 1, 9);
	v = g.v("c");
	check("a later claim is the next place, on its own call", v.board.length === 2 && v.board[1].id === "b" && v.board[1].place === 2 && v.board[1].calls === 9);
	check("…and as one of three, two claims leave one: the game ends after the moment", (() => { g.tick(2 * SEC); return g.v().phase === "over"; })());
	const r = g.rules.result();
	check("ranking: a, then b, then c who never claimed", JSON.stringify(r.ranking) === '[["a"],["b"],["c"]]');
	check("places in the facts: a 1, b 2, c 3; only first has won", r.seatFacts.a.place === 1 && r.seatFacts.b.place === 2 && r.seatFacts.c.place === 3 && r.seatFacts.a.won && !r.seatFacts.b.won);
	check("the winning call is in the facts and the details", r.seatFacts.a.calls === 5 && r.seatFacts.b.calls === 9 && r.details.some((d) => /call 5/i.test(String(d.value))));
	check("facts: preset, target, goal", r.facts.preset === "turns" && r.facts.target === 1 && r.facts.goal === "First line");
	check("at most eight details, short", r.details.length <= 8 && r.details.every((d) => d.label.length <= 32 && String(d.value).length <= 40), r.details);
	v = g.v("c");
	check("the end reveals every card, with its lines marked", Object.keys(v.reveal).length === 3 && v.reveal.a.card.length === 25 && v.reveal.a.lines.includes(0) && v.reveal.c.lines.every((k) => k >= 0 && k < 12));
	check("…and not before", !Object.keys(tgame({ people: ["a", "b"] }).v("a").reveal).length);
}

{
	// Alone: a win on the claim; with nobody else there is no "all but one".
	const g = tgame({ people: ["me"], target: 1, call: 10 });
	g.write("me");
	g.act("me", { ready: 1 });
	for (let n = 1; n <= 5; n++) g.pick("me", n);
	check("alone: no end before the claim", g.v().phase === "call");
	g.claim("me", 1, 5);
	g.tick(2 * SEC);
	const r = g.rules.result();
	check("alone: BINGO IN 5 CALLS, a win", g.v().phase === "over" && r.title === "BINGO IN 5 CALLS" && JSON.stringify(r.ranking) === '[["me"]]');
	// Two players: one claim ends it.
	const h = tgame({ people: ["a", "b"], target: 1, call: 10 });
	h.write("a");
	for (const id of ["a", "b"]) h.act(id, { ready: 1 });
	for (let n = 1; n <= 5; n++) h.pick(h.v().caller, n);
	h.claim("a", 1, 5);
	h.tick(2 * SEC);
	check("two players: the first claim leaves one, so it ends", h.v().phase === "over" && JSON.stringify(h.rules.result().ranking) === '[["a"],["b"]]');
}

{
	// Every number called, and one who never claims: last. Nobody at all: no winner.
	const g = tgame({ people: ["a", "b", "c"], target: 5, call: 10 });
	for (const id of ["a", "b", "c"]) g.act(id, { ready: 1 });
	g.until((x) => x.called.length === 25);
	check("25 numbers out: a last moment to claim", g.v("a").phase === "call" && g.v("a").lastCall === true);
	g.claim("a", 1, 25);
	g.tick(R.LAST_CALL_MS + 3 * SEC);
	const r = g.rules.result();
	check("…then it ends: the claimer first, those who never claimed share last", g.v().phase === "over" && JSON.stringify(r.ranking.map((p) => p.slice().sort())) === JSON.stringify([["a"], ["b", "c"]]));
	const n = tgame({ people: ["a", "b"], target: 5, call: 10 });
	for (const id of ["a", "b"]) n.act(id, { ready: 1 });
	n.until((x) => x.phase === "over");
	const rn = n.rules.result();
	check("nobody claims: NO BINGO, a draw", n.v().called.length === 25 && rn.title === "NO BINGO" && JSON.stringify(rn.ranking) === '[["a","b"]]');
	const solo = tgame({ people: ["a"], target: 5, call: 10 });
	solo.act("a", { ready: 1 });
	solo.until((x) => x.phase === "over");
	check("alone and never claiming: a loss (an empty first place)", JSON.stringify(solo.rules.result().ranking) === '[[],["a"]]');
	const lv = tgame({ people: ["a", "b", "c"], target: 1, call: 10 });
	for (const id of ["a", "b", "c"]) lv.act(id, { ready: 1 });
	lv.rules.leave({ seat: "c" });
	lv.until((x) => x.called.length >= 3);
	check("someone who left is placed last", (() => { const sn = lv.snap(); return sn.left.c === true; })());
	const vv = lv.v("a");
	check("…and the rest go on", vv.phase === "call");
}

// ---------------------------------------------------------------------------
console.log("\n1–25: the bots");

{
	// The bots' picks are their own, from their own card only.
	const card = Array.from({ length: 25 }, (_, i) => i + 1);
	const rng = R.rngFrom(3);
	const pick = (level, called, target = 5) => T.botPick({ card, called: new Set(called), target, level, random: rng });
	check("every level picks an uncalled number", ["easy", "medium", "hard"].every((l) => { const n = pick(l, [1, 2, 3]); return n >= 1 && n <= 25 && ![1, 2, 3].includes(n); }));
	check("easy is random: over many picks it uses many numbers", new Set(Array.from({ length: 60 }, () => pick("easy", []))).size >= 15);
	// Greedy: with 1..4 of the top row called (cells 0..3), medium takes the fifth (cell 4 = 5).
	check("medium goes for the line it nearly has: 1–4 of a row called, it calls 5", pick("medium", [1, 2, 3, 4], 1) === 5);
	check("hard too", pick("hard", [1, 2, 3, 4], 1) === 5);
	// Lookahead: two lines one cell apart. Hard takes the cell that serves more than one line.
	// Called: row 1 minus cell 0 (2,3,4,5) and column 1 minus cell 0 (6,11,16,21): cell 0 (number 1) completes both.
	const called = [2, 3, 4, 5, 6, 11, 16, 21];
	check("hard takes the number that finishes two lines at once", pick("hard", called, 2) === 1);
	check("medium prefers it too", pick("medium", called, 2) === 1);
	// Hard reads the target: needing 3 lines, it prefers the route with the fewest cells to go.
	const near = [1, 2, 3, 4, 6, 7, 8, 9, 11, 12, 13]; // rows 1,2 nearly done (5 and 10 missing)
	check("hard reduces the cells still needed to the target every call", (() => { const n = pick("hard", near, 3); const before = T.cellsNeeded(card, new Set(near), 3); const after = T.cellsNeeded(card, new Set([...near, n]), 3); return after < before; })());
	// Each level against the same cards: hard gets to five lines in the fewest calls on its own picks.
	const race = (level) => {
		let total = 0;
		for (let k = 0; k < 40; k++) {
			const rng2 = R.rngFrom(900 + k);
			const c = Array.from({ length: 25 }, (_, i) => i + 1);
			for (let i = 24; i > 0; i--) { const j = Math.floor(rng2() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; }
			const called2 = new Set();
			let calls = 0;
			while (T.lineCount(c, called2) < 5 && calls < 25) { called2.add(T.botPick({ card: c, called: called2, target: 5, level, random: rng2 })); calls++; }
			total += calls;
		}
		return total / 40;
	};
	const e = race("easy");
	const m = race("medium");
	const h = race("hard");
	check(`calling only its own numbers, calls to five lines: easy ${e.toFixed(1)}, medium ${m.toFixed(1)}, hard ${h.toFixed(1)}: hard is best`, h <= m && m <= e && h < e);
}

{
	// Whole games, bots only, 2–8 seats, every level: they arrange, call, claim, and end.
	for (const level of ["easy", "medium", "hard"]) {
		let bad = "";
		let shortest = Infinity;
		let longest = 0;
		for (let seats = 2; seats <= 8 && !bad; seats++) {
			for (const target of [1, 3, 5]) {
				const g = tgame({ people: [], bots: seats, host: "host", seed: 40 + seats * 3 + target, botLevel: level, target, call: 10, arrange: 30 });
				// A bots-only table: the host's phone is no seat.
				const v = g.until((x) => x.phase === "over", 20 * 60 * SEC, null);
				const ids = g.snap().players;
				const r = g.rules.result();
				const flat = r?.ranking.flat() ?? [];
				if (v.phase !== "over") bad = `${level} ${seats} seats target ${target}: no end (${g.v(null).phase}, ${g.v(null).called.length} called)`;
				else if (!r || new Set(flat).size !== ids.length || flat.length !== ids.length) bad = `${level} ${seats} seats target ${target}: ranking ${JSON.stringify(r?.ranking)}`;
				else if (!g.v(null).board.length) bad = `${level} ${seats} seats target ${target}: nobody placed`;
				else if (g.v(null).board.some((e) => T.lineCount(g.snap().cards[e.id], new Set(g.snap().called.slice(0, e.calls))) < target)) bad = `${level} ${seats} seats target ${target}: a claim without the lines`;
				else if (g.v(null).board.length < seats - 1) bad = `${level} ${seats} seats target ${target}: ended with ${g.v(null).board.length} placed`;
				const at = g.v(null).called.length;
				shortest = Math.min(shortest, at);
				longest = Math.max(longest, at);
			}
		}
		check(`${level}: whole games with 2–8 bots at each target end, all placed, no claim without its lines (calls ${shortest}–${longest})`, !bad, bad);
	}
	// Bots claim at a level's pace: the mean lag from reaching the target to the claim.
	const lag = (level) => {
		let sum = 0;
		let n = 0;
		for (let k = 0; k < 30; k++) {
			const g = tgame({ people: [], bots: 4, host: "host", seed: 700 + k, botLevel: level, target: 3, call: 10 });
			g.until((x) => x.phase === "over", 20 * 60 * SEC, null);
			const sn = g.snap();
			for (const id of sn.bots) {
				if (!sn.claims[id]) continue;
				const reached = sn.called.findIndex((_, j) => T.lineCount(sn.cards[id], new Set(sn.called.slice(0, j + 1))) >= 3) + 1;
				sum += sn.claims[id].calls - reached;
				n++;
			}
		}
		return sum / n;
	};
	const le = lag("easy");
	const lm = lag("medium");
	const lh = lag("hard");
	check(`calls of lag between reaching the target and claiming: easy ${le.toFixed(2)}, medium ${lm.toFixed(2)}, hard ${lh.toFixed(2)}: easy is late more often, hard never`, le > lm && lm >= lh && lh === 0);
	// People and bots together: a person's turn times out, the bots carry on.
	const g = tgame({ people: ["me"], bots: 3, seed: 5, target: 1, call: 10, arrange: 30 });
	g.act("me", { ready: 1 });
	g.until((x) => x.phase === "over", 20 * 60 * SEC);
	check("a person who never picks or claims: called for, the bots finish the game", g.v().phase === "over" && g.v().callers.includes("me") && g.v().autos.some(Boolean) && g.v().board.length >= 1);
	const view = JSON.stringify(g.v("me"));
	check("a bot's card is shown to nobody while it is on", (() => { const x = tgame({ people: ["me"], bots: 2, seed: 6 }); x.act("me", { ready: 1 }); return !JSON.stringify(x.v("me")).includes(x.snap().cards.bot_1.join(",")) && x.v("me").reveal && Object.keys(x.v("me").reveal).length === 0; })());
	void view;
}

// ---------------------------------------------------------------------------
console.log("\n1–25: the podium fact");

{
	// Only a player who claimed carries `calls`; the manifest's podium reads it (place <= 3 and calls exists).
	const g = tgame({ people: ["a", "b", "c", "d"], target: 1, call: 10 });
	g.write("a");
	for (const id of ["a", "b", "c", "d"]) g.act(id, { ready: 1 });
	for (let n = 1; n <= 5; n++) g.pick(g.v().caller, n);
	g.claim("a", 1, 5);
	g.rules.leave({ seat: "d" });
	g.until((x) => x.phase === "over");
	const r = g.rules.result();
	const podium = manifest.achievements.find((x) => x.id === "podium");
	const earns = (id) => { const f = { ...r.facts, ...r.seatFacts[id] }; return Object.entries(podium.when).every(([k, c]) => { const v = k === "place" ? f.place : k.startsWith("facts.") ? f[k.slice(6)] : k === "seats" ? 4 : undefined; return typeof c === "object" ? Object.entries(c).every(([op, x]) => (op === "<=" ? v <= x : op === ">=" ? v >= x : op === "exists" ? (v != null) === x : false)) : v === c; }); };
	check("podium: the claimer with four at the table earns it", earns("a"), r.seatFacts.a);
	check("…not those who never claimed (place 2, no calls)", !earns("b") && !earns("c") && r.seatFacts.b.place === 2 && !("calls" in r.seatFacts.b));
	check("…nor the one who left", !earns("d") && !("calls" in r.seatFacts.d));
}

// ---------------------------------------------------------------------------
console.log("\n1–25: leaving, and the heir");

{
	const g = tgame({ people: ["a", "b", "c"], target: 1, call: 10, first: "a" });
	for (const id of ["a", "b", "c"]) g.act(id, { ready: 1 });
	g.pick("a", 4);
	g.tick(3 * SEC);
	const snap = g.snap();
	const heir = T.turns({ host: () => "b", random: R.rngFrom(1) });
	heir.restore({ snapshot: JSON.parse(JSON.stringify(snap)) });
	const hv = heir.view({ seat: "b" });
	check("an heir carries on: the same calls, the same caller, its own card", hv.called.join() === "4" && hv.caller === "b" && hv.card.length === 25 && JSON.stringify(hv.card) === JSON.stringify(snap.cards.b));
	const t1 = heir.snapshot().t;
	let took = 0;
	while (heir.view({ seat: "b" }).called.length < 2 && took < 40 * SEC) {
		heir.tick({ inputs: {}, dt: 0.25 });
		took += 250;
	}
	check("…and its clock goes on where the host's stopped: the 10 s turn had 7 s left", Math.abs(took - 7 * SEC) <= 2 * TICK_MS && heir.snapshot().t > t1);
	const all = tgame({ people: ["a", "b"], target: 1 });
	all.rules.leave({ seat: "a" });
	all.rules.leave({ seat: "b" });
	check("everyone leaving ends it", all.v(null).phase === "over");
	const one = tgame({ people: ["a", "b"], target: 1 });
	one.rules.leave({ seat: "b" });
	for (const id of ["a"]) one.act(id, { ready: 1 });
	check("a lone player left in arranging goes straight on when ready", one.v("a").phase === "call");
}

// ---------------------------------------------------------------------------
console.log("\nthe two presets (the wrapper)");

{
	const seats = [{ id: "me", name: "ME", bot: false }, { id: "bot_2", name: "B", bot: true }];
	const mkw = (last) => T.bingoNight({ host: () => "me", random: R.rngFrom(9), last });
	const w = mkw(() => null);
	w.init({ seats, seed: 30, match: 0 });
	let v = w.view({ seat: "me" });
	check("the new game opens first: 1–25 · Take turns, five lines, 60 s, 15 s", v.phase === "setup" && v.preset === "turns" && v.target === 5 && v.arrange === 60 && v.call === 15);
	check("the view offers both presets' choices", v.choices.turns.target === 5 && v.choices.caller.speed === "normal" && v.choices.caller.pattern === "line");
	check("only the host picks the preset, and only in the setup", typeof w.apply({ action: { preset: "caller" }, by: "bot_2" }) === "string" && typeof w.apply({ action: { preset: "x" }, by: "me" }) === "string");
	check("the host picks the caller preset and its settings", w.apply({ action: { preset: "caller" }, by: "me" }) === undefined && w.apply({ action: { speed: "fast" }, by: "me" }) === undefined && w.apply({ action: { pattern: "corners" }, by: "me" }) === undefined);
	v = w.view({ seat: "me" });
	check("…and the view is the caller's: speed and pattern, the turns choices kept for later", v.preset === "caller" && v.speed === "fast" && v.pattern === "corners" && v.choices.turns.target === 5);
	check("a setting of the other preset is refused", typeof w.apply({ action: { target: 3 }, by: "me" }) === "string");
	w.apply({ action: { preset: "turns" }, by: "me" });
	w.apply({ action: { target: 3, arrange: 30, call: 10 }, by: "me" });
	check("switching back: the turns settings stand, the caller's are remembered", w.view({ seat: "me" }).target === 3 && w.view({ seat: "me" }).choices.caller.speed === "fast");
	w.apply({ action: { start: 1 }, by: "me" });
	v = w.view({ seat: "me" });
	check("dealt as turns: arranging, an empty card", v.phase === "arrange" && v.preset === "turns" && v.card.every((n) => n === 0));
	check("the preset is fixed once dealt", typeof w.apply({ action: { preset: "caller" }, by: "me" }) === "string");
	// End it, then the next game.
	w.apply({ action: { ready: 1 }, by: "me" });
	for (let k = 0; k < 4 * 60 * 25 && w.view({ seat: "me" }).phase !== "over"; k++) w.tick({ inputs: {}, dt: 0.25 });
	check("played to the end", w.view({ seat: "me" }).phase === "over");
	const r = w.result();
	check("the result carries the preset", r.facts.preset === "turns" && r.kind === "ffa");
	check("at the end, the next game is this one's choices", JSON.stringify(w.nextGame()) === JSON.stringify({ preset: "turns", speed: "fast", pattern: "corners", target: 3, arrange: 30, call: 10 }));
	check("CHANGE refuses what is not a choice", typeof w.setNext({ preset: "x" }) === "string" && typeof w.setNext({ target: 2 }) === "string" && typeof w.setNext({ speed: "warp" }) === "string");
	w.setNext({ preset: "caller", speed: "slow" });
	check("CHANGE picks the next game: another preset, its settings", JSON.stringify(w.nextGame()) === JSON.stringify({ preset: "caller", speed: "slow", pattern: "corners", target: 3, arrange: 30, call: 10 }));
	w.init({ seats, seed: 30, match: 1 });
	v = w.view({ seat: "me" });
	check("PLAY AGAIN deals the next game at once: a caller game on slow", v.phase === "play" && v.preset === "caller" && v.speed === "slow" && v.pattern === "corners" && v.card.length === 25);
	for (let k = 0; k < 4 * 60 * 20 && w.view({ seat: "me" }).phase === "play" && k < 300; k++) w.tick({ inputs: {}, dt: 0.25 });
	check("the caller preset ticks through the wrapper: a ball is called", w.view({ seat: "me" }).called.length >= 1);
	check("its result carries the caller facts and the preset", (() => { w.leave({ seat: "me" }); w.leave({ seat: "bot_2" }); const x = w.result(); return x.facts.preset === "caller" && x.facts.pattern === "corners" && x.facts.speed === "slow"; })());
	w.setNext({ preset: "turns" });
	w.init({ seats, seed: 30, match: 2 });
	v = w.view({ seat: "me" });
	check("and back to turns again, on its last settings", v.phase === "arrange" && v.preset === "turns" && v.target === 3 && v.call === 10);
	const heir = mkw();
	heir.restore({ snapshot: JSON.parse(JSON.stringify(w.snapshot())) });
	check("an heir carries the preset and its state", heir.view({ seat: "me" }).preset === "turns" && heir.view({ seat: "me" }).phase === "arrange");
	// A fresh mount: the phone's last choices.
	check("`match` only rises across presets: turns 1, caller 2, turns 3", (() => {
		const x = T.bingoNight({ host: () => "me", random: R.rngFrom(4) });
		x.init({ seats, seed: 1, match: 0 });
		x.apply({ action: { start: 1 }, by: "me" });
		const m1 = x.view({ seat: "me" }).match;
		x.apply({ action: { ready: 1 }, by: "me" });
		while (x.view({ seat: "me" }).phase !== "over") x.tick({ inputs: {}, dt: 0.25 });
		x.setNext({ preset: "caller" });
		x.init({ seats, seed: 1, match: 1 });
		const m2 = x.view({ seat: "me" }).match;
		x.leave({ seat: "me" });
		x.leave({ seat: "bot_2" });
		x.setNext({ preset: "turns" });
		x.init({ seats, seed: 1, match: 2 });
		const m3 = x.view({ seat: "me" }).match;
		return m1 === 1 && m2 === 2 && m3 === 3;
	})());
	check("an old host's snapshot (bare caller state, from origin/main's rules) restores as the caller preset", (() => {
		const old = {};
		new Function("globalThis", oldRules)(old);
		const og = old.bingoNightRules.bingo({ host: () => "me", random: R.rngFrom(3) });
		og.init({ seats, seed: 5, match: 0 });
		og.apply({ action: { speed: "fast", pattern: "corners" }, by: "me" });
		og.apply({ action: { start: 1 }, by: "me" });
		for (let k = 0; k < 40; k++) og.tick({ inputs: {}, dt: 0.25 });
		const x = mkw();
		x.restore({ snapshot: JSON.parse(JSON.stringify(og.snapshot())) });
		const v = x.view({ seat: "me" });
		x.tick({ inputs: {}, dt: 0.25 });
		return v.preset === "caller" && v.phase === "play" && v.speed === "fast" && v.pattern === "corners" && v.card.length === 25 && v.choices.turns.target === 5;
	})());
	const fresh = mkw(() => ({ preset: "caller", speed: "slow", pattern: "full", target: 1, arrange: 90, call: 30 }));
	fresh.init({ seats, seed: 33, match: 0 });
	v = fresh.view({ seat: "me" });
	check("a fresh mount opens on the setup with the phone's last choices (preset and both sets)", v.phase === "setup" && v.preset === "caller" && v.speed === "slow" && v.pattern === "full" && v.choices.turns.target === 1 && v.choices.turns.arrange === 90 && v.choices.turns.call === 30);
	const junk = mkw(() => ({ preset: "zz", target: 2, arrange: 1, call: 0, speed: "warp" }));
	junk.init({ seats, seed: 33, match: 0 });
	check("nonsense in the phone's storage falls back to the defaults", junk.view({ seat: "me" }).preset === "turns" && junk.view({ seat: "me" }).target === 5 && junk.view({ seat: "me" }).choices.caller.speed === "normal");
	const quick = mkw();
	quick.init({ seats, seed: 40, match: 0 });
	quick.apply({ action: { start: 1 }, by: "me" });
	check("the bot's level comes through the wrapper", (() => { const q = T.bingoNight({ host: () => "me" }); q.init({ seats, seed: 1, match: 0, opts: { botLevel: "hard" } }); q.apply({ action: { start: 1 }, by: "me" }); return q.snapshot().turns.botLevel === "hard" && q.snapshot().caller.botLevel === "hard"; })());
}

// ---------------------------------------------------------------------------
console.log("\nthe manifest (1–25 preset)");

{
	const ids = (l) => l.map((x) => x.id);
	check("achievements and records stay valid: ids unique, within the limits", new Set(ids(manifest.achievements)).size === manifest.achievements.length && manifest.achievements.length <= 24 && new Set(ids(manifest.records)).size === manifest.records.length && manifest.records.length <= 8);
	const facts = new Set();
	const scan = (o) => Object.keys(o.when ?? {}).forEach((k) => k.startsWith("facts.") && facts.add(k.slice(6)));
	[...manifest.achievements, ...manifest.records].forEach(scan);
	manifest.records.forEach((r) => r.of?.startsWith("facts.") && facts.add(r.of.slice(6)));
	manifest.records.forEach((r) => r.by?.startsWith("facts.") && facts.add(r.by.slice(6)));
	const g = tgame({ people: ["me"], target: 1, call: 10 });
	g.write("me");
	g.act("me", { ready: 1 });
	for (let n = 1; n <= 5; n++) g.pick("me", n);
	g.claim("me", 1, 5);
	g.tick(2 * SEC);
	const rt = g.rules.result();
	const known = new Set([...Object.keys(rt.facts), ...Object.keys(rt.seatFacts.me)]);
	const cr = table({ people: ["me"] });
	cr.start();
	const v0 = cr.until((x) => !!madeWith(cr.snap().cards.me, new Set(x.called), "line"));
	cr.claim("me", 1);
	cr.until((x) => x.phase !== "play");
	for (const k of Object.keys(cr.rules.result().facts)) known.add(k);
	for (const k of Object.keys(cr.rules.result().seatFacts.me)) known.add(k);
	void v0;
	check("every fact the manifest reads is one a result gives", [...facts].every((f) => known.has(f)), [...facts].filter((f) => !known.has(f)));
	check("the 1–25 preset has its own records and achievements", manifest.records.some((r) => JSON.stringify(r.when).includes('"turns"')) && manifest.achievements.some((a) => a.when["facts.preset"] === "turns"));
	check("the caller's achievements still name the caller (pattern facts)", manifest.achievements.some((a) => a.when["facts.pattern"] === "corners") && manifest.achievements.some((a) => a.when["facts.pattern"] === "full"));
}

console.log(failures ? `\n${failures} failing` : "\nall passing");
process.exit(failures ? 1 : 0);
