#!/usr/bin/env node
/**
 * test-pairs.mjs — the deal, the turn, the end, the bots' memory, leaving,
 * the heir.
 *
 *   node pairs/test-pairs.mjs
 *
 * A memory game lives or dies by its turn: a pair that does not keep the
 * turn, a miss that does not pass it, a card's face leaking to a phone
 * before anybody turned it over, or a bot that knows a card nobody has seen,
 * and every player notices. Whole games are played here through the same
 * managed rules the platform runs on the host (SDK v2), bots included, on a
 * clock the tests move.
 */
import { readFileSync } from "node:fs";

// The rules alone: no document, no platform.
new Function(readFileSync(new URL("./pairs-rules.js", import.meta.url), "utf8"))();
const R = globalThis.pairsRules;
const { GRIDS, GRID_IDS, DECKS, LEVELS, PACE, SHOW_MS, deal, standings, botPick, rngFrom, game, pairsIn, settingsOf, validSettings } = R;

let failures = 0;
const check = (label, ok, detail = "") => {
	console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
	if (!ok) failures++;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** A table: rules on a clock the test moves. `seats`: [[id, bot?], …]; the first person is the host. */
function table(seats, { settings = null, seed = 1, first, opts = {} } = {}) {
	const clock = { t: 1_000_000, wall: 1_700_000_000_000 };
	const random = rngFrom(seed);
	const list = seats.map(([id, bot, local]) => ({ id, name: id, bot: !!bot, ...(local ? { local: true } : {}) }));
	const host = list.find((p) => !p.bot || p.local)?.id ?? list[0].id;
	// The bots' level is the platform's picker, not a setting: `settings.level` (the game's own names) goes in as init's botLevel.
	const { level, ...saved } = settings ?? {};
	const botLevel = { easy: "easy", normal: "medium", sharp: "hard" }[level];
	const rules = game({ host: () => host, now: () => clock.t, random, last: () => (settings ? saved : null), wall: () => clock.wall, ...opts });
	rules.init({ seats: list, seed, match: 0, first, opts: botLevel ? { botLevel } : {} });
	return { rules, clock, host, random, list };
}
const view = (t, seat = null) => t.rules.view({ seat });
/** Where each value lies, from the rules' own state (the test peeks; no phone can). */
const layout = (t) => JSON.parse(JSON.stringify(t.rules.snapshot())).cards;
/** Two face-down cards that match, and two that do not. */
function pairOf(t) {
	const s = t.rules.snapshot();
	const free = s.cards.map((v, i) => (s.owner[i] == null ? i : -1)).filter((i) => i >= 0);
	for (const i of free) for (const j of free) if (i < j && s.cards[i] === s.cards[j]) return [i, j];
	return null;
}
function missOf(t) {
	const s = t.rules.snapshot();
	const free = s.cards.map((v, i) => (s.owner[i] == null ? i : -1)).filter((i) => i >= 0);
	for (const i of free) for (const j of free) if (i !== j && s.cards[i] !== s.cards[j]) return [i, j];
	return null;
}
/**
 * Play on: bots by their own bot() (moving the clock when they wait), people
 * by `person(view)` (default: two random face-down cards). Returns the
 * result, or null if it went on too long.
 */
function playOut(t, { person, limit = 4000, onStep } = {}) {
	const rnd = rngFrom(99);
	for (let k = 0; k < limit; k++) {
		const r = t.rules.result();
		if (r) return r;
		const [who] = t.rules.turn();
		if (!who) return null;
		const isBot = t.rules.view({ seat: null }).bots.includes(who);
		let a;
		if (isBot) {
			a = t.rules.bot({ seat: who });
			if (a?.wait) {
				t.clock.t += 700;
				t.clock.wall += 700;
			}
		} else if (person) a = person(t.rules.view({ seat: who }), who);
		else {
			const v = t.rules.view({ seat: who });
			const free = v.cards.map((c, i) => (c ? -1 : i)).filter((i) => i >= 0);
			a = { flip: free[Math.floor(rnd() * free.length)] };
		}
		const out = t.rules.apply({ action: a, by: who });
		if (out === "the miss is still on show") {
			// A person quicker than the show: they look a moment longer.
			t.clock.t += 300;
			t.clock.wall += 300;
			continue;
		}
		if (out !== undefined && !a?.wait) throw new Error(`${who}'s ${JSON.stringify(a)} refused: ${out}`);
		onStep?.(who, a);
	}
	return null;
}

// ---------------------------------------------------------------------------
console.log("\nthe deal");

for (const g of GRID_IDS) {
	const { cards } = deal(pairsIn(g), 18, [], rngFrom(3));
	const counts = new Map();
	for (const v of cards) counts.set(v, (counts.get(v) ?? 0) + 1);
	check(`${g}: ${GRIDS[g].cols * GRIDS[g].rows} cards, ${pairsIn(g)} values, each on exactly two`, cards.length === GRIDS[g].cols * GRIDS[g].rows && counts.size === pairsIn(g) && [...counts.values()].every((n) => n === 2));
}
{
	// A run of 4×4 boards shows the whole deck before a symbol comes back.
	let pool = [];
	const seen = [];
	const random = rngFrom(5);
	for (let k = 0; k < 2; k++) {
		const d = deal(8, 18, pool, random);
		pool = d.pool;
		seen.push(...new Set(d.cards));
	}
	const third = deal(8, 18, pool, random);
	const firstTwo = new Set(seen);
	const fresh = [...new Set(third.cards)].filter((v) => !firstTwo.has(v));
	check("two 4×4 boards show 16 different symbols; the third shows the last 2 before any comes back", firstTwo.size === 16 && fresh.length === 2, { firstTwo: firstTwo.size, fresh });
	const d = deal(8, 18, [4], rngFrom(1));
	check("no symbol twice on one board, even when the pool runs out mid-deal", new Set(d.cards).size === 8);
}
{
	const t = table([["me"], ["b1", true]], { settings: { grid: "6x6", deck: "shapes", level: "sharp" } });
	const v = view(t, "me");
	check("a 6×6 board stands 6 by 6 and its first view shows no face", v.cols === 6 && v.rows === 6 && v.cards.length === 36 && v.cards.every((c) => c === null));
}

// ---------------------------------------------------------------------------
console.log("\nsetup only the first time");

{
	const t = table([["me"], ["b1", true]]);
	check("a first game ever opens on the setup, at the defaults", view(t).phase === "setup" && same(settingsOf(view(t)), R.DEFAULTS));
	check("a guest cannot set up", t.rules.apply({ action: { set: { grid: "6x6" } }, by: "b1" }) === "only the host sets up");
	check("the host sets the grid and the cards", t.rules.apply({ action: { set: { grid: "4x6", deck: "food" } }, by: "me" }) === undefined && same(settingsOf(view(t)), { grid: "4x6", deck: "food" }));
	check("…and nothing that is not offered (the bots' level is the platform's, not a setting here)", t.rules.apply({ action: { set: { grid: "8x8" } }, by: "me" }) === "no such grid" && same(settingsOf(view(t)), { grid: "4x6", deck: "food" }) && view(t).level === "normal");
	check("only the host starts", t.rules.apply({ action: { start: 1 }, by: "b1" }) === "only the host starts");
	t.rules.apply({ action: { start: 1 }, by: "me" });
	check("START deals a 4×6 board of food", view(t).phase === "play" && view(t).cards.length === 24 && view(t).deck === "food");
	check("settings are refused once a game is on", t.rules.apply({ action: { set: { grid: "4x4" } }, by: "me" }) === "a game is on");
	playOut(t);
	check("CHANGE is refused before the end, taken after it", t.rules.setNext({ grid: "6x6" }) === undefined && t.rules.nextGame().grid === "6x6");
	t.rules.init({ seats: t.list, seed: 2, match: 1, first: "b1" });
	check("PLAY AGAIN goes straight in, on the next game's settings", view(t).phase === "play" && view(t).grid === "6x6" && view(t).deck === "food" && view(t).match === 2);
	check("…opened by the seat the arcade names (first)", view(t).turn === "b1");
	const solo = table([["me"], ["b1", true]], { settings: { grid: "4x6", deck: "shapes", level: "sharp" } });
	check("one person at a table set up before goes straight in on the saved settings", view(solo).phase === "play" && view(solo).grid === "4x6" && view(solo).level === "sharp");
	const friends = table([["me"], ["you"]], { settings: { grid: "4x6", deck: "shapes", level: "sharp" } });
	check("friends' first game shows the setup, from the saved settings", view(friends).phase === "setup" && view(friends).grid === "4x6");
	check("validSettings refuses half a setting", !validSettings({ grid: "4x4" }) && validSettings(R.DEFAULTS));
}

// ---------------------------------------------------------------------------
console.log("\nthe turn");

{
	const t = table([["ana"], ["bo"], ["cy"]], { settings: R.DEFAULTS, first: "ana" });
	t.rules.apply({ action: { start: 1 }, by: "ana" });
	check("the opener is on turn", same(t.rules.turn(), ["ana"]));
	check("nobody else may turn a card", t.rules.apply({ action: { flip: 0 }, by: "bo" }) === "not your turn");
	const [p, q] = pairOf(t);
	t.rules.apply({ action: { flip: p }, by: "ana" });
	let v = view(t, "bo");
	check("the first card shows on every phone, and only it", v.up === p && v.cards[p]?.v === layout(t)[p] && v.cards.filter(Boolean).length === 1);
	check("still Ana's turn after one card", same(t.rules.turn(), ["ana"]));
	check("the same card twice is refused", t.rules.apply({ action: { flip: p }, by: "ana" }) === "that card is face up");
	check("a card off the board is refused", t.rules.apply({ action: { flip: 99 }, by: "ana" }) === "no such card" && t.rules.apply({ action: { flip: "1" }, by: "ana" }) === "no such card");
	t.rules.apply({ action: { flip: q }, by: "ana" });
	v = view(t, "cy");
	check("a pair: Ana scores", v.scores.ana === 1 && v.cards[p]?.by === "ana" && v.cards[q]?.by === "ana");
	check("…and goes again", same(t.rules.turn(), ["ana"]) && v.up === null);
	check("a taken card cannot be turned", t.rules.apply({ action: { flip: p }, by: "ana" }) === "that pair is taken");
	const [a, b] = missOf(t);
	t.rules.apply({ action: { flip: a }, by: "ana" });
	t.rules.apply({ action: { flip: b }, by: "ana" });
	v = view(t, "bo");
	check("a miss: the turn passes to the next seat", same(t.rules.turn(), ["bo"]));
	check("…both cards back face down in the view", v.cards[a] === null && v.cards[b] === null && v.up === null);
	check("…and the miss itself on show to everybody: its cards and faces", same(v.miss?.cards, [a, b]) && same(v.miss?.values, [layout(t)[a], layout(t)[b]]) && v.miss.by === "ana");
	check("…Ana's miss counted, her score kept", v.misses.ana === 1 && v.scores.ana === 1 && v.turns.ana === 2);
	const [c] = missOf(t);
	t.clock.t += 100;
	check("while the miss is on show no card turns: Bo's at once is refused", t.rules.apply({ action: { flip: c }, by: "bo" }) === "the miss is still on show" && same(view(t).miss?.cards, [a, b]));
	t.clock.t += SHOW_MS - 200;
	check(`…still refused just before ${SHOW_MS} ms`, t.rules.apply({ action: { flip: c }, by: "bo" }) === "the miss is still on show");
	t.clock.t += 100;
	check("…taken once the show is over", t.rules.apply({ action: { flip: c }, by: "bo" }) === undefined);
	check("the next card turned clears the miss", view(t).miss === null);
	// Round the table: Bo misses, Cy is next, then Ana again.
	const s = t.rules.snapshot();
	const d = s.cards.findIndex((v, i) => s.owner[i] == null && i !== c && v !== s.cards[c]);
	t.rules.apply({ action: { flip: d }, by: "bo" });
	check("round the table in seat order", same(t.rules.turn(), ["cy"]));
	t.clock.t += SHOW_MS;
	check("a move nobody knows is refused", t.rules.apply({ action: { dance: 1 }, by: "cy" }) === "unknown move");
	check("a person cannot ask to wait", t.rules.apply({ action: { wait: 1 }, by: "cy" }) === "not a bot");
}
{
	// No face leaks: across a whole game, a view never shows a card that is not up, taken or the last miss.
	const t = table([["me"], ["b1", true], ["b2", true]], { settings: { grid: "4x6", deck: "animals", level: "normal" } });
	let leaks = 0;
	let views = 0;
	playOut(t, {
		onStep() {
			const s = t.rules.snapshot();
			const v = view(t, "me");
			views++;
			v.cards.forEach((c, i) => {
				if (c && !(s.owner[i] != null || s.up === i)) leaks++;
				if (c && c.v !== s.cards[i]) leaks++;
			});
		},
	});
	check(`no face on any phone before it is turned (${views} views)`, views > 20 && leaks === 0, String(leaks));
}

// ---------------------------------------------------------------------------
console.log("\nthe end, and ties");

{
	const t = table([["ana"], ["bo"]], { settings: R.DEFAULTS, first: "ana" });
	t.rules.apply({ action: { start: 1 }, by: "ana" });
	// Ana takes four pairs, misses; Bo takes the last four: a tie.
	for (let k = 0; k < 4; k++) {
		const [p, q] = pairOf(t);
		t.rules.apply({ action: { flip: p }, by: "ana" });
		t.rules.apply({ action: { flip: q }, by: "ana" });
	}
	const [a, b] = missOf(t);
	t.rules.apply({ action: { flip: a }, by: "ana" });
	t.rules.apply({ action: { flip: b }, by: "ana" });
	t.clock.t += SHOW_MS;
	for (let k = 0; k < 3; k++) {
		const [p, q] = pairOf(t);
		t.rules.apply({ action: { flip: p }, by: "bo" });
		t.rules.apply({ action: { flip: q }, by: "bo" });
	}
	check("no result while a pair is left", t.rules.result() === null);
	const [p, q] = pairOf(t);
	t.rules.apply({ action: { flip: p }, by: "bo" });
	t.rules.apply({ action: { flip: q }, by: "bo" });
	const r = t.rules.result();
	check("the last pair ends it", view(t).phase === "over" && view(t).end === "cleared" && same(t.rules.turn(), []));
	check("4–4 is a tie: one shared place", r?.kind === "ffa" && same(r.ranking, [["ana", "bo"]]) && same(r.scores, { ana: 4, bo: 4 }), r);
	check("…facts and each seat's own (pairs, misses, turns, longest run)", r.facts.grid === "4×4 board" && r.facts.cleared && same(r.seatFacts.ana, { pairs: 4, misses: 1, turns: 5, run: 4 }) && r.seatFacts.bo.run === 4, r.seatFacts);
	check("…details for the card, at most 8 short rows", r.details.length <= 8 && r.details.every((d) => d.label.length <= 32 && String(d.value).length <= 40));
	check("a race carries no solved", !("solved" in r));
	check("no card turns once it is over", t.rules.apply({ action: { flip: 0 }, by: "ana" }) === "the game is not on");
	check("standings: most pairs first, equal pairs share", same(standings(["a", "b", "c", "d"], { a: 2, b: 5, c: 2, d: 0 }), [["b"], ["a", "c"], ["d"]]));
}
{
	const t = table([["me"]], { settings: R.DEFAULTS });
	const r = playOut(t);
	check("alone: no scores in the result (the card and portal would call the pairs a best score)", r && !("scores" in r) && typeof r.seatFacts.me.misses === "number");
	check("alone: played (coop), titled with the pairs and the misses", r?.kind === "coop" && same(r.ranking, [["me"]]) && r.title === `ALL 8 PAIRS · ${r.seatFacts.me.misses} MISSES` && r.title.length <= 40 && r.facts.solo === true, r?.title);
	check("alone, every pair found: solved is true", r.solved === true);
}

// ---------------------------------------------------------------------------
console.log("\nbots");

{
	// Legal every time, never a card it has not seen as a known match, and at a person's pace.
	const t = table([["me"], ["b1", true], ["b2", true], ["b3", true]], { settings: { grid: "6x6", deck: "shapes", level: "normal" }, first: "b1" });
	let illegal = 0;
	let flips = 0;
	let waits = 0;
	let tooQuick = 0;
	let last = t.clock.t;
	const r = playOut(t, {
		onStep(who, a) {
			if (!t.rules.view({ seat: null }).bots.includes(who)) return;
			if (a?.wait) waits++;
			else if (a?.flip != null) {
				flips++;
				if (t.clock.t - last < 500) tooQuick++;
				last = t.clock.t;
			} else illegal++;
		},
	});
	check(`a 6×6 game with three bots and a person reaches a result (${flips} bot cards)`, !!r && r.kind === "ffa" && Object.values(r.scores).reduce((a, b) => a + b, 0) === 18);
	check("every bot move was a card or a wait (none refused: playOut throws on a refusal)", illegal === 0);
	check("bots wait their moment: never two cards within half a second on the host's clock", waits > 0 && tooQuick === 0, { waits, tooQuick });
}
{
	// botPick on hand-made boards.
	const cards = [0, 1, 2, 3, 0, 1, 2, 3];
	const owner = Array(8).fill(null);
	const random = rngFrom(4);
	check("a remembered pair is taken first", [0, 4].includes(botPick({ cards, owner, up: null, memory: [[0, 0], [5, 1], [4, 0]], random })));
	check("the second card: the match it remembers", botPick({ cards, owner, up: 1, memory: [[2, 2], [5, 1]], random }) === 5);
	let peeks = 0;
	for (let k = 0; k < 200; k++) {
		const i = botPick({ cards, owner, up: 1, memory: [[2, 2]], random });
		if (i === 2) peeks++;
	}
	check("…else a card it has not seen: never the one it knows is wrong", peeks === 0);
	let lucky = 0;
	for (let k = 0; k < 400; k++) if (botPick({ cards, owner, up: 1, memory: [], random }) === 5) lucky++;
	check("with nothing remembered it does not know the match (about 1 in 7, not always)", lucky > 20 && lucky < 120, String(lucky));
	const taken = [0, 0, 0, 0, 0, 0, 0, 0].map((_, i) => (i === 3 || i === 7 ? null : "x"));
	check("taken cards are never picked", [3, 7].includes(botPick({ cards, owner: taken, up: null, memory: [], random })));
	check("nothing left: no pick", botPick({ cards, owner: Array(8).fill("x"), up: null, memory: [], random }) === null);
}
{
	// Each bot's memory, by the level: what it holds, and how a game goes.
	const t = table([["me"], ["b1", true]], { settings: { grid: "6x6", deck: "animals", level: "easy" }, first: "me" });
	const lay = layout(t);
	// Ten cards turned, five misses: an easy bot holds at most 4.
	for (let k = 0; k < 5; k++) {
		const s = t.rules.snapshot();
		const free = s.cards.map((v, i) => (s.owner[i] == null ? i : -1)).filter((i) => i >= 0);
		const i = free[k * 2];
		const j = free.find((x) => x !== i && lay[x] !== lay[i]);
		t.rules.apply({ action: { flip: i }, by: "me" });
		t.rules.apply({ action: { flip: j }, by: "me" });
		// The bot's turn: it passes straight back (a miss of its own), keeping our test simple.
		const [x, y] = missOf(t);
		t.clock.t += 5000;
		t.rules.apply({ action: { flip: x }, by: "b1" });
		t.rules.apply({ action: { flip: y }, by: "b1" });
		t.clock.t += SHOW_MS;
	}
	const mem = t.rules.snapshot().mem.b1;
	check("an easy bot remembers at most its 4 cards", mem.length <= LEVELS.easy.keep, String(mem.length));
	check("…and only what it saw, as it was", mem.every(([i, v]) => lay[i] === v));
}
{
	// Over many games a sharper bot needs fewer turns to clear a board alone.
	const turns = {};
	for (const level of R.LEVEL_IDS) {
		let total = 0;
		const n = 40;
		for (let g = 0; g < n; g++) {
			const t = table([["b1", true]], { settings: { grid: "4x6", deck: "food", level }, seed: 1000 + g });
			t.rules.apply({ action: { start: 1 }, by: "b1" });
			const r = playOut(t);
			total += r.facts.turns;
		}
		turns[level] = total / n;
	}
	console.log(`  ·    turns to clear 4×6 alone, mean of 40: easy ${turns.easy.toFixed(1)}, normal ${turns.normal.toFixed(1)}, sharp ${turns.sharp.toFixed(1)}`);
	check("bots' memory by level: easy needs the most turns, sharp the fewest", turns.easy > turns.normal + 1 && turns.normal > turns.sharp + 1, turns);
	check("…and even sharp is no machine: more turns than perfect play (about 1.6 a pair: ~19 on 4×6)", turns.sharp > 21, turns);
}
{
	// Head to head against a person who never forgets: a sharp bot wins some, an easy one hardly any.
	const wins = { easy: 0, sharp: 0 };
	for (let g = 0; g < 60; g++) {
		for (const level of ["easy", "sharp"]) {
			const t = table([["me"], ["b1", true]], { settings: { grid: "4x6", deck: "animals", level }, seed: 500 + g, first: g % 2 ? "me" : "b1" });
			const seen = new Map();
			const look = () => {
				const v = t.rules.view({ seat: "me" });
				v.cards.forEach((c, i) => c && seen.set(i, c.v));
				if (v.miss) v.miss.cards.forEach((i, k) => seen.set(i, v.miss.values[k]));
			};
			const person = (v) => {
				look();
				const free = v.cards.map((c, i) => (c ? -1 : i)).filter((i) => i >= 0);
				if (v.up != null) return { flip: free.find((i) => seen.get(i) === v.cards[v.up].v) ?? free.find((i) => !seen.has(i)) ?? free[0] };
				for (const i of free) for (const j of free) if (i !== j && seen.has(i) && seen.get(i) === seen.get(j)) return { flip: i };
				return { flip: free.find((i) => !seen.has(i)) ?? free[0] };
			};
			const r = playOut(t, { person, onStep: look });
			if (r.scores.b1 > r.scores.me) wins[level]++;
		}
	}
	console.log(`  ·    against a person who never forgets, 60 games of 4×6 each: easy bot won ${wins.easy}, sharp bot won ${wins.sharp}`);
	check("a sharp bot beats a perfect memory more often than an easy one, and an easy one now and then is beaten soundly", wins.sharp > wins.easy && wins.easy < 15 && wins.sharp >= 8, wins);
}
{
	// A bots-only table plays to a result on its own.
	const t = table([["b1", true], ["b2", true], ["b3", true]], { settings: { grid: "4x4", deck: "shapes", level: "normal" } });
	t.rules.apply({ action: { start: 1 }, by: "b1" });
	const r = playOut(t);
	check("bots alone reach a result, every pair taken", !!r && Object.values(r.scores).reduce((a, b) => a + b, 0) === 8 && r.ranking.flat().length === 3);
}

// ---------------------------------------------------------------------------
console.log("\nskip, and leaving");

{
	const t = table([["ana"], ["bo"], ["b1", true]], { settings: R.DEFAULTS, first: "ana" });
	t.rules.apply({ action: { start: 1 }, by: "ana" });
	const [p] = pairOf(t);
	t.rules.apply({ action: { flip: p }, by: "ana" });
	check("SKIP on someone not on turn does nothing", t.rules.skip({ seat: "bo" }) === false);
	check("SKIP TURN: the card left up goes down, the turn passes", t.rules.skip({ seat: "ana" }) === true && view(t).up === null && view(t).cards.every((c) => c === null) && same(t.rules.turn(), ["bo"]));
	// Bo leaves on his turn, one card up.
	const [q] = pairOf(t);
	t.rules.apply({ action: { flip: q }, by: "bo" });
	check("a leave on your turn returns true (the platform then refreshes)", t.rules.leave({ seat: "bo" }) === true);
	check("…the turn passes on, the card he left up goes down", same(t.rules.turn(), ["b1"]) && view(t).up === null && view(t).left.bo === true);
	check("…a second leave of the same seat is nothing", t.rules.leave({ seat: "bo" }) === false);
	const r = playOut(t);
	check("…and the game plays on to a result without him", !!r);
	check("…he is ranked last", same(r.ranking.at(-1), ["bo"]), r.ranking);
	// The round skips him.
	const t2 = table([["ana"], ["bo"], ["cy"]], { settings: R.DEFAULTS, first: "ana" });
	t2.rules.apply({ action: { start: 1 }, by: "ana" });
	t2.rules.leave({ seat: "bo" });
	const [a, b] = missOf(t2);
	t2.rules.apply({ action: { flip: a }, by: "ana" });
	t2.rules.apply({ action: { flip: b }, by: "ana" });
	check("a seat that left is skipped round the table", same(t2.rules.turn(), ["cy"]));
	// A bot on turn leaves (removed by the host).
	const t3 = table([["me"], ["b1", true], ["b2", true]], { settings: R.DEFAULTS, first: "b1" });
	t3.rules.leave({ seat: "b1" });
	check("a bot removed on its turn: the next seat plays", same(t3.rules.turn(), ["b2"]) && !("b1" in t3.rules.snapshot().mem));
	check("…and that seat plays on to a result", !!playOut(t3));
	// Everybody gone.
	const t4 = table([["ana"], ["bo"]], { settings: R.DEFAULTS, first: "ana" });
	t4.rules.apply({ action: { start: 1 }, by: "ana" });
	t4.rules.leave({ seat: "bo" });
	t4.rules.leave({ seat: "ana" });
	check("everybody gone: it ends rather than waiting on nobody", view(t4).phase === "over" && same(t4.rules.turn(), []));
	// In the setup: off the table.
	const t5 = table([["ana"], ["bo"]], {});
	t5.rules.leave({ seat: "bo" });
	check("a leave during the setup takes the seat off the table", same(view(t5).players, ["ana"]));
	// …and it is still a game of two (seated two), never "alone" (coop), which the
	// Worker refuses for this ffa game.
	t5.rules.apply({ action: { start: 1 }, by: "ana" });
	const r5 = playOut(t5);
	check("seated two, one left in the setup: the result is still ffa, not alone", r5?.kind === "ffa" && same(r5.ranking, [["ana"]]) && r5.facts.solo === false, JSON.stringify(r5?.kind));
	const t6 = table([["ana"]], {});
	t6.rules.apply({ action: { start: 1 }, by: "ana" });
	check("…while one seat from the start is alone (coop)", playOut(t6)?.kind === "coop");
}

// ---------------------------------------------------------------------------
console.log("\nthe heir");

{
	const t = table([["me"], ["b1", true], ["b2", true]], { settings: { grid: "4x6", deck: "food", level: "sharp" }, first: "me" });
	const [p, q] = pairOf(t);
	t.rules.apply({ action: { flip: p }, by: "me" });
	t.rules.apply({ action: { flip: q }, by: "me" });
	const [a, b] = missOf(t);
	t.rules.apply({ action: { flip: a }, by: "me" });
	t.rules.apply({ action: { flip: b }, by: "me" });
	const snap = JSON.parse(JSON.stringify(t.rules.snapshot())); // it crosses the wire as JSON
	check("the snapshot is plain JSON, stamped with when it was taken", typeof snap.takenAt === "number" && same(JSON.parse(JSON.stringify(snap)), snap));
	check("…carrying the bots' memories", Array.isArray(snap.mem.b1) && snap.mem.b1.length > 0);
	// The heir's phone: another clock entirely, and 1 s of quiet since the snapshot.
	const heirClock = { t: 42, wall: t.clock.wall + 1000 };
	const heir = game({ host: () => "me", now: () => heirClock.t, random: rngFrom(8), wall: () => heirClock.wall });
	heir.restore({ snapshot: snap });
	const hv = heir.view({ seat: "b2" });
	const ov = t.rules.view({ seat: "b2" });
	check("the heir's view is the host's view", same(hv, ov));
	check("…its turn is the host's", same(heir.turn(), t.rules.turn()) && same(heir.turn(), ["b1"]));
	const due = heir.snapshot().due;
	const shown = heir.snapshot().showUntil;
	check("…the miss on show carried as a duration, less the quiet spell", shown === SHOW_MS - 1000, String(shown));
	const [hx] = missOf({ rules: heir });
	check("…and the heir refuses a card while it lasts", heir.apply({ action: { flip: hx }, by: "b1" }) === "the miss is still on show");
	check("bots never reach for a card during a show: their pause after a miss is longer", PACE.miss[0] >= SHOW_MS + 100);
	check("…the bot's pause carried as a duration, less the quiet spell", due >= PACE.miss[0] - 1000 && due <= PACE.miss[1] - 1000, String(due));
	// The heir plays on to the end.
	const ht = { rules: heir, clock: heirClock };
	const r = playOut(ht);
	check("…and plays on to a result", !!r && Object.values(r.scores).reduce((x, y) => x + y, 0) === 12 && r.scores.me >= 1);
	check("…PLAY AGAIN on the heir goes straight in", (heir.init({ seats: t.list, seed: 3, match: 2, first: "b2" }), heir.view({ seat: null }).phase === "play" && heir.view({ seat: null }).turn === "b2"));
	// A heir that restores during the setup keeps the setup.
	const st = table([["ana"], ["bo"]], {});
	st.rules.apply({ action: { set: { grid: "6x6" } }, by: "ana" });
	const h2 = game({ host: () => "ana" });
	h2.restore({ snapshot: JSON.parse(JSON.stringify(st.rules.snapshot())) });
	check("a handover during the setup keeps the host's picks", h2.view({ seat: null }).phase === "setup" && h2.view({ seat: null }).grid === "6x6");
}

// ---------------------------------------------------------------------------
console.log("\npeople beside you (sameDevice)");

{
	// A PERSON seat on the host's phone is a bot id marked local: a person to the rules.
	const t = table([["me"], ["bot-1", true, true], ["b2", true]], { settings: R.DEFAULTS, first: "bot-1" });
	check("a local seat is a person: not in the bots, not asked to move", same(view(t).bots, ["b2"]) && t.rules.bot({ seat: "bot-1" }) === null);
	t.rules.apply({ action: { start: 1 }, by: "me" });
	check("…and it plays its own turn", same(t.rules.turn(), ["bot-1"]) && t.rules.apply({ action: { flip: 0 }, by: "bot-1" }) === undefined);
	check("…a one-person table rule counts it: the setup shows (two people here)", table([["me"], ["bot-1", true, true]], { settings: R.DEFAULTS }).rules.view({}).phase === "setup");
}

// ---------------------------------------------------------------------------
console.log("\nbot levels (the platform's Easy / Medium / Hard)");
{
	const lv = (botLevel) => {
		const t = table([["me"], ["b1", true]]);
		t.rules.init({ seats: t.list, seed: 1, match: 0, opts: botLevel ? { botLevel } : {} });
		return view(t).level;
	};
	check("easy is easy, medium is normal, hard is sharp; missing or unknown is normal", lv("easy") === "easy" && lv("medium") === "normal" && lv("hard") === "sharp" && lv() === "normal" && lv("constructor") === "normal");
	const t = table([["me"], ["b1", true]], { settings: { grid: "4x4", deck: "food", level: "sharp" } });
	const heir = game({ host: () => "me", now: () => t.clock.t, random: rngFrom(2), wall: () => t.clock.wall });
	heir.restore({ snapshot: t.rules.snapshot() });
	check("a restored game keeps its level; an old snapshot with none is normal", heir.view({ seat: null }).level === "sharp" && (() => { const o = t.rules.snapshot(); delete o.level; const h = game({ host: () => "me", now: () => t.clock.t, random: rngFrom(2), wall: () => t.clock.wall }); h.restore({ snapshot: o }); return h.view({ seat: null }).level === "normal"; })());
	check("the win facts still say the level in the game's names (the 'Sharper Still' achievement reads \"sharp\")", (() => { const g = table([["b1", true]], { settings: { grid: "4x4", deck: "food", level: "sharp" } }); g.rules.apply({ action: { start: 1 }, by: "b1" }); return playOut(g)?.facts.level === "sharp"; })());
}

console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);
