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

// The rules alone: no document, no platform.
new Function(readFileSync(new URL("./bingo-night-rules.js", import.meta.url), "utf8"))();
const R = globalThis.bingoNightRules;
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
console.log("\nthe manifest");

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

console.log(failures ? `\n${failures} failing` : "\nall passing");
process.exit(failures ? 1 : 0);
