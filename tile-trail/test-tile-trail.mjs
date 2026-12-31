#!/usr/bin/env node
/**
 * test-tile-trail.mjs — the free rule, the dealer, the shuffle, the bots, the race.
 *
 *   node tile-trail/test-tile-trail.mjs
 *
 * The one thing Tile Trail must never do is deal a board that cannot be
 * cleared: everyone races on the same deal, and a dead deal is a race
 * nobody can win. So every layout is dealt many times here, and each deal's
 * own way to clear it is played out move by move under the free rule. Races
 * are played through the same managed rules the platform runs on the host
 * (SDK v2).
 */
import { readFileSync } from "node:fs";

// The rules alone: no document, no platform (and the shared modes module they read).
new Function(readFileSync(new URL("./modes.js", import.meta.url), "utf8"))();
new Function(readFileSync(new URL("./tile-trail-rules.js", import.meta.url), "utf8"))();
const R = globalThis.tileTrailRules;
const { LAYOUTS, LAYOUT_IDS, SYMBOLS, SHUFFLE_MS, geometry, isFree, freeTiles, matches, canMatch, deal, dailyDeal, reshuffle, shuffleKey, standings, clock, plan } = R;

let failures = 0;
const check = (label, ok, detail = "") => {
	console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
	if (!ok) failures++;
};
const all = (g) => new Uint8Array(g.N).fill(1);
const indexOf = (g, x, y, z) => g.t.findIndex((t) => t.x === x && t.y === y && t.z === z);

/** Play `solution` on a fresh board: every pair must be free and alike when it is taken. Returns the first bad step, or -1. */
function playOut(g, faces, solution, present = all(g)) {
	const p = Uint8Array.from(present);
	for (let k = 0; k < solution.length; k++) {
		const [a, b] = solution[k];
		if (!canMatch(g, p, faces, a, b)) return k;
		p[a] = 0;
		p[b] = 0;
	}
	return p.some(Boolean) ? solution.length : -1;
}

// ---------------------------------------------------------------------------
console.log("\nthe layouts");

for (const id of LAYOUT_IDS) {
	const g = geometry(id);
	const same = g.t.some((a, i) => g.t.some((b, j) => j > i && a.z === b.z && Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2));
	const floating = g.t.some((a) => a.z > 0 && !g.t.some((b) => b.z === a.z - 1 && Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2));
	check(`${LAYOUTS[id].label}: ${g.N} tiles, an even count, no two on one spot, none floating`, g.N % 2 === 0 && !same && !floating);
	check(`${LAYOUTS[id].label}: at most 7 tiles wide and 7 tall (fits a phone whole)`, g.w2 <= 14 && g.h2 <= 14, `${g.w2 / 2}x${g.h2 / 2}`);
	check(`${LAYOUTS[id].label}: enough symbols for its pairs, four tiles each`, Math.ceil(g.N / 4) <= SYMBOLS.length);
}

// ---------------------------------------------------------------------------
console.log("\nthe free rule");

{
	const g = geometry("pond");
	const p = all(g);
	// Pond's rows of seven at y=2, 4, 6 (x = 0, 2, …, 12); layer 1 (x 3..9, y 1 and 3) lies on rows 0–4.
	const row = (y) => [0, 2, 4, 6, 8, 10, 12].map((x) => indexOf(g, x, y, 0));
	const low = row(6);
	check("an end of a row, nothing on top, is free", isFree(g, p, low[0]) && isFree(g, p, low[6]));
	check("a tile with tiles both sides is not", !isFree(g, p, low[1]) && !isFree(g, p, low[3]));
	const q2 = all(g);
	q2[low[0]] = 0;
	check("open its left side and the next one is free", isFree(g, q2, low[1]));
	check("a tile no longer on the board is not free", !isFree(g, q2, low[0]));
	const high = row(2);
	const q = all(g);
	q[high[0]] = 0;
	check("a tile under a higher one is not free, even with a side open", !isFree(g, q, high[1]) && g.above[high[1]].length > 0);
	const top = indexOf(g, 6, 2, 2);
	const l1 = indexOf(g, 5, 1, 1);
	check("the top tile is free; the four it lies across are not", isFree(g, p, top) && !isFree(g, p, l1) && [l1, indexOf(g, 7, 1, 1), indexOf(g, 5, 3, 1), indexOf(g, 7, 3, 1)].every((i) => g.above[i].includes(top)));
	check("a tile half a tile across another counts as on it", g.above[indexOf(g, 4, 2, 0)].includes(l1) && g.above[indexOf(g, 6, 2, 0)].includes(l1));
	const q3 = all(g);
	q3[top] = 0;
	check("with the top one lifted, a tile it covered is still held by its sides", !isFree(g, q3, l1));
	q3[indexOf(g, 3, 1, 1)] = 0;
	check("…until the tile on its left goes too", isFree(g, q3, l1));
	check("sides: a tile half a row up or down still blocks", g.left[indexOf(g, 2, 0, 0)].length === 0 && g.left[high[1]].includes(high[0]) && g.right[indexOf(g, 0, 2, 0)].includes(high[1]));
	const faces = Array(g.N).fill("a").join("");
	check("canMatch: two free tiles, one face", canMatch(g, p, faces, low[0], low[6]));
	check("canMatch: never a tile with itself, nor a blocked one", !canMatch(g, p, faces, low[0], low[0]) && !canMatch(g, p, faces, low[0], low[1]));
	const other = [...faces];
	other[low[0]] = "b";
	check("canMatch: never two different faces", !canMatch(g, p, other.join(""), low[0], low[6]));
	check("matches lists every free pair alike", matches(g, p, faces).length === (freeTiles(g, p).length * (freeTiles(g, p).length - 1)) / 2);
}

// ---------------------------------------------------------------------------
console.log("\nthe dealer: every deal can be cleared");

for (const id of LAYOUT_IDS) {
	const g = geometry(id);
	let bad = 0;
	let unfair = 0;
	let counts = 0;
	let t = 0;
	const SEEDS = 400;
	for (let k = 0; k < SEEDS; k++) {
		const t0 = performance.now();
		const d = deal(id, `test:${id}:${k}`, true);
		t += performance.now() - t0;
		if (!d.fair) unfair++;
		if (playOut(g, d.faces, d.solution) !== -1) bad++;
		const tally = {};
		for (const f of d.faces) tally[f] = (tally[f] ?? 0) + 1;
		if (Object.values(tally).some((n) => n % 2) || d.faces.includes(".")) counts++;
	}
	check(`${LAYOUTS[id].label}: ${SEEDS} deals, each cleared by its own solution under the free rule`, !bad && !unfair, `${bad} bad, ${unfair} unfair`);
	check(`${LAYOUTS[id].label}: every face an even number of times, every tile dealt`, !counts);
	check(`${LAYOUTS[id].label}: ${(t / SEEDS).toFixed(2)} ms a deal`, t / SEEDS < 20);
}

{
	// An independent solver (depth-first, every move) on a few deals: the claim does not rest on the dealer's own word.
	const solve = (g, faces) => {
		const seen = new Set();
		const p = all(g);
		let nodes = 0;
		const go = (left) => {
			if (!left) return true;
			if (++nodes > 200_000) return null;
			const key = Array.from(p).join("");
			if (seen.has(key)) return false;
			seen.add(key);
			for (const [a, b] of matches(g, p, faces)) {
				p[a] = 0;
				p[b] = 0;
				const r = go(left - 2);
				p[a] = 1;
				p[b] = 1;
				if (r) return r;
				if (r === null) return null;
			}
			return false;
		};
		return go(g.N);
	};
	let solved = 0;
	let gaveUp = 0;
	for (let k = 0; k < 12; k++) {
		const d = deal("pond", `solver:${k}`);
		const r = solve(geometry("pond"), d.faces);
		if (r === true) solved++;
		else if (r === null) gaveUp++;
	}
	check(`an outside solver clears Pond deals too (${solved} of 12, ${gaveUp} too long to search)`, solved + gaveUp === 12 && solved >= 6);
}

{
	const a = deal("lantern", "same-key");
	const b = deal("lantern", "same-key");
	const c = deal("lantern", "other-key");
	check("seeded: the same key deals the same board", a.faces === b.faces && a.layout === "lantern");
	check("…and another key another", a.faces !== c.faces);
	const d1 = dailyDeal("2026-12-12", "hills");
	const d2 = dailyDeal("2026-12-12", "hills");
	const d3 = dailyDeal("2026-12-13", "hills");
	check("today's deal: the same everywhere that day, another the next", d1.faces === d2.faces && d1.faces !== d3.faces && d1.faces === deal("hills", R.dailyKey("2026-12-12", "hills")).faces);
	check("the daily deal differs by layout", dailyDeal("2026-12-12", "pond").layout === "pond" && dailyDeal("2026-12-12", "pond").faces !== d1.faces);
	const faces = new Set(a.faces);
	check("a deal uses the symbols it needs, four tiles each", [...faces].every((f) => [...a.faces].filter((x) => x === f).length === 4) && faces.size === geometry("lantern").N / 4);
	const sets = new Set(Array.from({ length: 6 }, (_, k) => [...new Set(deal("pond", `vary:${k}`).faces)].sort().join("")));
	check("the symbols change from deal to deal", sets.size > 1);
	check("the wire form carries no solution", !("solution" in a));
}

// ---------------------------------------------------------------------------
console.log("\nthe shuffle");

{
	const g = geometry("hills");
	const d = deal("hills", "shuffle-test", true);
	// Play half the way with a careless player until stuck or halfway, then shuffle.
	let shuffledOk = 0;
	let same = 0;
	let tries = 0;
	for (let k = 0; k < 60; k++) {
		const rng = R.rngFrom(k + 1);
		const p = all(g);
		let faces = d.faces;
		for (;;) {
			const ms = matches(g, p, faces);
			if (!ms.length || p.reduce((x, y) => x + y, 0) <= g.N / 3) break;
			const [a, b] = ms[Math.floor(rng() * ms.length)];
			p[a] = 0;
			p[b] = 0;
		}
		tries++;
		const out = reshuffle(g, p, faces, shuffleKey(d, "me", 1), true);
		const before = [...faces].filter((_, i) => p[i]).sort().join("");
		const after = [...out.faces].filter((_, i) => p[i]).sort().join("");
		const only = [...out.faces].every((f, i) => (p[i] ? f !== "." : f === "."));
		if (before === after && only && (!out.fair || playOut(g, out.faces, out.solution, p) === -1)) shuffledOk++;
		if (out.faces === reshuffle(g, p, faces, shuffleKey(d, "me", 1))) same++;
	}
	check(`a shuffle keeps the same tiles and faces left, and can be cleared from there (${shuffledOk} of ${tries})`, shuffledOk === tries);
	check("a shuffle is the same for the same key (a reload deals it again the same)", same === tries);
	// A board that no shuffle can save: two tiles left, one on the other.
	const pond = geometry("pond");
	const top = indexOf(pond, 6, 2, 2);
	const under = pond.above.findIndex((list, i) => list.includes(top) && pond.t[i].z === 1);
	const p = new Uint8Array(pond.N);
	p[top] = 1;
	p[under] = 1;
	const dead = reshuffle(pond, p, Array(pond.N).fill("c").join(""), "dead", true);
	check("two tiles stacked one on the other: the shuffle says it cannot be cleared", dead.fair === false && matches(pond, p, dead.faces).length === 0);
	check("the shuffle costs 15 seconds", SHUFFLE_MS === 15_000);
}

{
	// The race's shuffle rules, on the bots: a stuck bot shuffles if it may, and is out if not.
	const stuckRace = (shuffles) => {
		let t = 0;
		const rules = R.race({ host: () => "host", now: () => t, random: R.rngFrom(3) });
		rules.init({ seats: [{ id: "bot_1", bot: true }], seed: 1, match: 0 });
		rules.apply({ action: { shuffles }, by: "host" });
		rules.apply({ action: { start: "new" }, by: "host" });
		// Leave the bot two tiles of different faces and none matching: stuck.
		const s = rules.snapshot();
		const g = geometry(s.deal.layout);
		const row = [0, 12].map((x) => indexOf(g, x, 2, 0));
		const present = Array(g.N).fill("0");
		row.forEach((i) => (present[i] = "1"));
		const faces = Array(g.N).fill("a");
		faces[row[0]] = "b";
		faces[row[1]] = "c";
		s.boards.bot_1 = { present: present.join(""), faces: faces.join("") };
		s.progress.bot_1 = g.N - 2;
		rules.restore({ snapshot: s });
		t = 10 ** 7;
		rules.apply({ action: { bot: 1 }, by: "bot_1" });
		return rules;
	};
	const none = stuckRace(0);
	check("shuffles NONE: a stuck bot is out, and alone that ends the race", none.view().out.bot_1 === true && none.view().phase === "over");
	const one = stuckRace(1);
	check("shuffles allowed: a stuck bot shuffles instead (used 1)", one.view().used.bot_1 === 1 && !one.view().out.bot_1);
}

{
	// A board no shuffle can save: the last pair stacked, Lantern's (4,4,1) on (4,4,0).
	const g = geometry("lantern");
	const top = indexOf(g, 4, 4, 1);
	const under = indexOf(g, 4, 4, 0);
	const p = new Uint8Array(g.N);
	p[top] = 1;
	p[under] = 1;
	check("the last pair stacked: no order clears it (canClear false, exactOrder null)", top >= 0 && under >= 0 && R.canClear(g, p) === false && R.exactOrder(g, p) === null);
	const q = new Uint8Array(g.N);
	q[indexOf(g, 0, 4, 0)] = 1;
	q[indexOf(g, 12, 4, 0)] = 1;
	check("two apart on the bottom: clearable", R.canClear(g, q) === true);
	check("a whole layout: clearable, and quickly", LAYOUT_IDS.every((id) => R.canClear(geometry(id), all(geometry(id)))));
	// The bot on that board, with any shuffles: out at once, not shuffling for ever.
	let t = 0;
	const rules = R.race({ host: () => "host", now: () => t, random: R.rngFrom(3) });
	rules.init({ seats: [{ id: "bot_1", bot: true }], seed: 1, match: 0 });
	rules.apply({ action: { layout: "lantern", shuffles: 99 }, by: "host" });
	rules.apply({ action: { start: "new" }, by: "host" });
	const snap = rules.snapshot();
	const faces = Array(g.N).fill("a");
	snap.boards.bot_1 = { present: Array.from(p).join(""), faces: faces.join("") };
	snap.progress.bot_1 = g.N - 2;
	rules.restore({ snapshot: snap });
	t = 10 ** 7;
	rules.apply({ action: { bot: 1 }, by: "bot_1" });
	check("a bot left the stacked last pair, any shuffles: out at once, no shuffle, the race over", rules.view().out.bot_1 === true && (rules.view().used.bot_1 ?? 0) === 0 && rules.view().phase === "over");
}

{
	// Bots-only races always end: 200 seeds a layout, with any shuffles and with 3.
	for (const shuffles of [99, 3]) {
		for (const layout of LAYOUT_IDS) {
			let ended = 0;
			let longest = 0;
			let worst = 0;
			const SEEDS = 200;
			for (let k = 0; k < SEEDS; k++) {
				let t = 0;
				const rules = R.race({ host: () => "host", now: () => t, random: R.rngFrom(1000 + k) });
				rules.init({ seats: [{ id: "host", bot: false }, { id: "bot_1", bot: true }, { id: "bot_2", bot: true }], seed: k, match: 0 });
				rules.apply({ action: { layout, shuffles }, by: "host" });
				rules.apply({ action: { start: "new" }, by: "host" });
				// The person is stuck at once: the bots race on alone.
				rules.apply({ action: { progress: { match: 1, cleared: 0, stuck: true } }, by: "host" });
				let polls = 0;
				while (rules.view().phase === "play" && polls < 20_000) {
					const [who] = rules.turn();
					if (!who) break;
					t += 600 + ((polls * 37) % 500);
					const a = performance.now();
					rules.apply({ action: { bot: 1 }, by: who });
					worst = Math.max(worst, performance.now() - a);
					polls++;
				}
				if (rules.view().phase === "over") ended++;
				longest = Math.max(longest, t);
			}
			check(`${LAYOUTS[layout].label}, ${shuffles === 99 ? "any" : shuffles} shuffles: ${SEEDS} bots-only races all end (longest ${clock(longest)}, worst poll ${worst.toFixed(1)} ms)`, ended === SEEDS && longest < 15 * 60_000 && worst < 20, `${ended} ended`);
		}
	}
}

// ---------------------------------------------------------------------------
console.log("\nthe race");

{
	const rules = R.race({ host: () => "me", now: () => 1_000 });
	rules.init({ seats: [{ id: "me", bot: false }], seed: 9, match: 0 });
	let v = rules.view();
	check("a first game opens on the setup, with the defaults", v.phase === "setup" && v.layout === "pond" && v.shuffles === 3);
	check("an unknown layout or shuffle count is refused", typeof rules.apply({ action: { layout: "turtle" }, by: "me" }) === "string" && typeof rules.apply({ action: { shuffles: 2 }, by: "me" }) === "string");
	rules.apply({ action: { layout: "lantern" }, by: "me" });
	rules.apply({ action: { shuffles: 99 }, by: "me" });
	rules.apply({ action: { start: "new" }, by: "me" });
	v = rules.view();
	check("START deals the layout picked", v.phase === "play" && v.deal.layout === "lantern" && v.toClear === 56 && v.deal.faces.length === 56 && v.shuffles === 99);
	check("the deal on the wire is fair and has no solution in it", v.deal.fair === true && !("solution" in v.deal));
	check("a stale race's progress is refused", typeof rules.apply({ action: { progress: { match: v.match - 1, cleared: 4 } }, by: "me" }) === "string");
	check("a deal is the host's: a second START is refused mid-race", typeof rules.apply({ action: { start: "new" }, by: "me" }) === "string");
	rules.apply({ action: { progress: { match: v.match, cleared: 56, shuffles: 1, ms: 134_000 } }, by: "me" });
	const r = rules.result();
	check("alone, the card says the time and carries no score (no time as a 'best score')", r?.kind === "coop" && !("scores" in r) && r.title === "CLEARED IN 2:14", r);
	check("…with facts for the records", r.facts.layout === "lantern" && r.facts.daily === false && r.seatFacts.me.cleared === true && r.seatFacts.me.ms === 134_000 && r.seatFacts.me.shuffled === 1);
	check("alone, cleared: the coop result says solved true, with no daily date", r.solved === true && !("dailyDate" in r.facts));
}

{
	// Alone on today's deal: the result names the date and carries what a board ranks by.
	const rules = R.race({ host: () => "me", now: () => 0 });
	rules.init({ seats: [{ id: "me", bot: false }], seed: 1, match: 0 });
	rules.apply({ action: { start: "daily" }, by: "me" });
	const v = rules.view();
	rules.apply({ action: { progress: { match: v.match, cleared: v.toClear, shuffles: 1, ms: 80_000 } }, by: "me" });
	const r = rules.result();
	check("a daily result: facts.daily true, facts.dailyDate the date, a board of cleared, time and shuffles", r.facts.daily === true && r.facts.dailyDate === R.today(new Date(0)) && r.solved === true && r.facts.board.cleared === true && r.facts.board.ms === 80_000 && r.facts.board.shuffled === 1, JSON.stringify(r.facts));
}

{
	// Alone and stuck.
	const rules = R.race({ host: () => "me", now: () => 0, last: () => ({ layout: "hills", shuffles: 0 }) });
	rules.init({ seats: [{ id: "me", bot: false }], seed: 1, match: 0 });
	check("a first game takes the host's phone's last choices", rules.view().layout === "hills" && rules.view().shuffles === 0);
	rules.apply({ action: { start: "new" }, by: "me" });
	const v = rules.view();
	rules.apply({ action: { progress: { match: v.match, cleared: 40, shuffles: 0, stuck: true } }, by: "me" });
	const r = rules.result();
	check("alone and stuck: STUCK · 40 OF 68, no score, no time", rules.view().phase === "over" && r?.title === "STUCK · 40 OF 68" && !r.scores && r.seatFacts.me.stuck === true && !("ms" in r.seatFacts.me), r);
	check("…and solved is false", r.solved === false);
}

{
	let t = 0;
	const rules = R.race({ host: () => "pA", now: () => t });
	const seats = [{ id: "pA", bot: false }, { id: "pB", bot: false }, { id: "pC", bot: false }];
	rules.init({ seats, seed: 3, match: 0 });
	check("only the host sets up", typeof rules.apply({ action: { layout: "hills" }, by: "pB" }) === "string");
	check("only the host deals", typeof rules.apply({ action: { start: "new" }, by: "pB" }) === "string");
	rules.apply({ action: { start: "daily" }, by: "pA" });
	let v = rules.view();
	check("today's deal is dealt as the daily", v.daily === R.today(new Date(0)) && v.deal.faces === dailyDeal(v.daily, "pond").faces);
	t = 5_000;
	rules.apply({ action: { progress: { match: v.match, cleared: 10, shuffles: 1 } }, by: "pB" });
	t = 6_000;
	rules.apply({ action: { progress: { match: v.match, cleared: 10, shuffles: 0 } }, by: "pC" });
	v = rules.view();
	check("progress and shuffles reported", v.progress.pB === 10 && v.used.pB === 1 && v.phase === "play");
	check("progress never goes back (a report that crossed a newer one)", rules.apply({ action: { progress: { match: v.match, cleared: 4, shuffles: 0 } }, by: "pB" }) == null && rules.view().progress.pB === 10 && rules.view().used.pB === 1);
	check("cleared is capped, and no finish without a time", rules.apply({ action: { progress: { match: v.match, cleared: 999 } }, by: "pC" }) == null && rules.view().progress.pC === 40 && rules.view().phase === "play");
	rules.apply({ action: { progress: { match: v.match, cleared: 20, stuck: true } }, by: "pB" });
	check("stuck: out of the race, the race goes on", rules.view().out.pB === true && rules.view().phase === "play");
	check("…a stuck player's progress is no longer taken", typeof rules.apply({ action: { progress: { match: v.match, cleared: 30 } }, by: "pB" }) === "string");
	t = 9_000;
	rules.apply({ action: { progress: { match: v.match, cleared: 40, ms: 9_000 } }, by: "pA" });
	const r = rules.result();
	check("the first to clear wins; the rest by tiles cleared, then by who got there first", rules.view().winner === "pA" && JSON.stringify(r.ranking) === '[["pA"],["pC"],["pB"]]', r?.ranking);
	check("…scored by the share cleared", r.scores.pA === 100 && r.scores.pB === 50 && r.scores.pC === 100, r.scores);
	check("…the result marks who got stuck", r.seatFacts.pB.stuck === true && r.seatFacts.pA.cleared === true && !r.seatFacts.pC.cleared);
	check("a race result says the winning time", r.details.some((d) => d.label === "Winning time" && d.value === "0:09"));
}

{
	// Everyone stuck: nobody wins.
	const rules = R.race({ host: () => "pA", now: () => 0 });
	rules.init({ seats: [{ id: "pA", bot: false }, { id: "pB", bot: false }], seed: 4, match: 0 });
	rules.apply({ action: { start: "new" }, by: "pA" });
	const v = rules.view();
	rules.apply({ action: { progress: { match: v.match, cleared: 8, stuck: true } }, by: "pA" });
	rules.apply({ action: { progress: { match: v.match, cleared: 12, stuck: true } }, by: "pB" });
	const r = rules.result();
	check("everyone stuck: over, nobody wins, placed by tiles cleared", rules.view().phase === "over" && r.title === "NOBODY CLEARED IT" && JSON.stringify(r.ranking) === '[["pB"],["pA"]]', r);
}

{
	// Leaving: a seat that left the party is out of the race, placed last.
	let t = 0;
	const seats = [{ id: "pA", bot: false }, { id: "pB", bot: false }, { id: "pC", bot: false }];
	const rules = R.race({ host: () => "pA", now: () => t });
	rules.init({ seats, seed: 6, match: 0 });
	rules.apply({ action: { start: "new" }, by: "pA" });
	let v = rules.view();
	t = 1000;
	rules.apply({ action: { progress: { match: v.match, cleared: 30 } }, by: "pB" });
	check("leave: an unseated id changes nothing", rules.leave({ seat: "nobody" }) === false);
	check("leave: taken once", rules.leave({ seat: "pB" }) === true && rules.leave({ seat: "pB" }) === false);
	v = rules.view();
	check("…shown as left, the race still on", v.left.pB === true && v.phase === "play");
	check("…whose progress is no longer taken", typeof rules.apply({ action: { progress: { match: v.match, cleared: 32 } }, by: "pB" }) === "string");
	rules.leave({ seat: "pC" });
	check("everyone else gone: the one left races on (a leaver never stalls it)", rules.view().phase === "play");
	t = 9000;
	rules.apply({ action: { progress: { match: v.match, cleared: 4 } }, by: "pA" });
	rules.apply({ action: { progress: { match: v.match, cleared: 40, ms: 9000 } }, by: "pA" });
	const r = rules.result();
	check("…and clearing it ends it, the leavers placed after (by tiles cleared)", rules.view().winner === "pA" && JSON.stringify(r.ranking) === '[["pA"],["pB"],["pC"]]' && r.seatFacts.pB.left === true, r?.ranking);
	// The last one in leaves: over.
	const two = R.race({ host: () => "pA", now: () => 0 });
	two.init({ seats: [{ id: "pA", bot: false }, { id: "pB", bot: false }], seed: 7, match: 0 });
	two.apply({ action: { start: "new" }, by: "pA" });
	const v2 = two.view();
	two.apply({ action: { progress: { match: v2.match, cleared: 6, stuck: true } }, by: "pA" });
	two.leave({ seat: "pB" });
	check("one stuck, the other leaves: the race ends at once", two.view().phase === "over" && two.result().title === "NOBODY CLEARED IT");
	// A bot that leaves is no longer polled.
	const b = R.race({ host: () => "me", now: () => 0 });
	b.init({ seats: [{ id: "me", bot: false }, { id: "bot_2", bot: true }], seed: 8, match: 0 });
	b.apply({ action: { start: "new" }, by: "me" });
	b.leave({ seat: "bot_2" });
	check("a bot that left is not named on turn", JSON.stringify(b.turn()) === "[]");
}

{
	// The heir's clock: the time between the copy and the takeover counts, at most ten minutes.
	let t = 0;
	const a = R.race({ host: () => "me", now: () => t });
	a.init({ seats: [{ id: "me", bot: false }, { id: "you", bot: false }], seed: 2, match: 0 });
	a.apply({ action: { start: "new" }, by: "me" });
	t = 30_000;
	const snap = a.snapshot();
	check("the copy says when it was taken, and the race's time so far", Number.isFinite(snap.takenAt) && snap.elapsed === 30_000);
	const heirAt = (lag) => {
		const t2 = 7_000_000;
		const h = R.race({ host: () => "you", now: () => t2 });
		h.restore({ snapshot: { ...JSON.parse(JSON.stringify(snap)), takenAt: Date.now() - lag } });
		return h.snapshot().elapsed;
	};
	const e3 = heirAt(3_000);
	check("a takeover 3 s after the copy: the heir's clock reads 33 s, not a jump", Math.abs(e3 - 33_000) < 200, `${e3}`);
	const eBig = heirAt(3_600_000);
	check("an hour-old copy adds at most ten minutes", Math.abs(eBig - 630_000) < 200, `${eBig}`);
	// `at` (the tie-break) keeps counting from the restored clock.
	const h = R.race({ host: () => "you", now: () => 1_000_000 });
	h.restore({ snapshot: { ...JSON.parse(JSON.stringify(snap)), takenAt: Date.now() } });
	const v = h.view();
	h.apply({ action: { progress: { match: v.match, cleared: 2 } }, by: "you" });
	check("…and a report after the takeover is timed on it", Math.abs(h.snapshot().at.you - 30_000) < 200, h.snapshot().at);
}

{
	// The race's own id: a phone's saved board is keyed by it.
	const mount = (r) => {
		const rules = R.race({ host: () => "me", now: () => 0, random: R.rngFrom(r) });
		rules.init({ seats: [{ id: "me", bot: false }], seed: 5, match: 0 });
		rules.apply({ action: { start: "daily" }, by: "me" });
		return rules;
	};
	const a = mount(1);
	const b = mount(2);
	check("each race has an id of its own, even two parties' first race on today's deal", typeof a.view().race === "string" && a.view().race.length > 4 && a.view().race !== b.view().race && a.view().match === b.view().match && a.view().deal.faces === b.view().deal.faces);
	const heir = R.race({ host: () => "me", now: () => 0 });
	heir.restore({ snapshot: JSON.parse(JSON.stringify(a.snapshot())) });
	check("…carried to the heir", heir.view().race === a.view().race);
	const v = a.view();
	a.apply({ action: { progress: { match: v.match, cleared: v.toClear, ms: 1 } }, by: "me" });
	a.init({ seats: [{ id: "me", bot: false }], seed: 6, match: 1 });
	check("…and PLAY AGAIN's race another", a.view().phase === "play" && a.view().race !== v.race);
	// A leave on the setup screen: not in the race at all.
	const s = R.race({ host: () => "pA", now: () => 0 });
	s.init({ seats: [{ id: "pA", bot: false }, { id: "pB", bot: false }, { id: "bot_3", bot: true }], seed: 2, match: 0 });
	check("a leave during the setup drops the seat from the race", s.leave({ seat: "pB" }) === true && s.leave({ seat: "bot_3" }) === true && JSON.stringify(s.view().players) === '["pA"]' && !s.view().left.pB);
	s.apply({ action: { start: "new" }, by: "pA" });
	check("…so the race is dealt to those still here, no bot polled, nobody ranked LEFT", JSON.stringify(Object.keys(s.view().progress)) === '["pA"]' && JSON.stringify(s.turn()) === "[]");
	// …and still a race (seated three), never "alone" (coop), which the Worker refuses for this ffa game.
	const sv = s.view();
	s.apply({ action: { progress: { match: sv.match, cleared: sv.toClear, ms: 5000 } }, by: "pA" });
	const sr = s.result();
	check("seated three, two gone in the setup: the result is still a race (ffa), not alone", sr?.kind === "ffa" && JSON.stringify(sr.ranking) === '[["pA"]]', JSON.stringify(sr?.kind));
	s.init({ seats: [{ id: "pA", bot: false }], seed: 2, match: 1 });
	const sv2 = s.view();
	s.apply({ action: { progress: { match: sv2.match, cleared: sv2.toClear, ms: 5000 } }, by: "pA" });
	check("…and a rematch seated alone is alone again (coop)", s.result()?.kind === "coop", JSON.stringify(s.result()?.kind));
}

{
	// Ties: the same count, the earlier one first; the same count and moment share.
	const places = standings(["a", "b", "c", "d"], { a: 6, b: 10, c: 6, d: 6 }, { a: 300, b: 100, c: 200, d: 300 }, null, {});
	check("by tiles cleared, then by who got there first; equal shares", JSON.stringify(places) === '[["b"],["c"],["a","d"]]', places);
}

// ---------------------------------------------------------------------------
console.log("\nthe bots");

/** Run a race of bots (dealt by a host who is not racing) to its end. */
function botRace({ layout = "pond", shuffles = 3, bots = 3, seed = 7, people = [], botLevel } = {}) {
	let t = 0;
	const seats = [...people.map((id) => ({ id, bot: false })), ...Array.from({ length: bots }, (_, i) => ({ id: `bot_${i + 1}`, bot: true }))];
	const rules = R.race({ host: () => "host", now: () => t, random: R.rngFrom(seed) });
	rules.init({ seats, seed, match: 0, opts: botLevel ? { botLevel } : {} });
	rules.apply({ action: { layout, shuffles }, by: "host" });
	rules.apply({ action: { start: "new" }, by: "host" });
	const v0 = rules.view();
	const g = geometry(layout);
	let polls = 0;
	let refused = 0;
	let backwards = 0;
	let illegal = 0;
	let worst = 0;
	let last = { ...v0.progress };
	let prevBoards = JSON.parse(JSON.stringify(rules.snapshot().boards));
	while (rules.view().phase === "play" && polls < 50_000) {
		t += 600 + ((polls * 37) % 500); // the platform's 0.6–1.1 s between polls
		const [who] = rules.turn();
		if (!who) break;
		const t0 = performance.now();
		const out = rules.apply({ action: rules.bot({ seat: who }), by: who });
		worst = Math.max(worst, performance.now() - t0);
		if (out !== undefined) refused++;
		const boards = rules.snapshot().boards;
		// Each pair a bot took was free and alike on its board just before.
		for (const [id, b] of Object.entries(boards)) {
			const was = prevBoards[id];
			const gone = [...b.present].flatMap((c, i) => (c === "0" && was.present[i] === "1" ? [i] : []));
			if (!gone.length) continue;
			const p = Uint8Array.from(was.present, Number);
			if (gone.length !== 2 || !canMatch(g, p, was.faces, gone[0], gone[1])) illegal++;
		}
		prevBoards = JSON.parse(JSON.stringify(boards));
		const p = rules.view().progress;
		for (const id of Object.keys(p)) if (p[id] < (last[id] ?? 0)) backwards++;
		last = { ...p };
		polls++;
	}
	return { rules, v: rules.view(), polls, refused, backwards, illegal, worst, t };
}

{
	const { v, refused, backwards, illegal, rules, worst } = botRace({ bots: 3 });
	check("bots only: the race reaches a result", v.phase === "over" && rules.result()?.ranking?.flat().length === 3, rules.result()?.ranking);
	check("a bot never makes a move the rules refuse", refused === 0, `${refused} refused`);
	check("every pair a bot takes is two free tiles alike", illegal === 0, `${illegal} illegal`);
	check("a bot's progress never goes back, nor past the board", backwards === 0 && Object.values(v.progress).every((p) => p >= 0 && p <= v.toClear));
	check(`a poll is cheap (worst ${worst.toFixed(1)} ms; under 20)`, worst < 20);
}

for (const layout of LAYOUT_IDS) {
	const times = [];
	let cleared = 0;
	let worst = 0;
	for (let k = 0; k < 6; k++) {
		const r = botRace({ layout, bots: 1, seed: 20 + k, shuffles: 99 });
		worst = Math.max(worst, r.worst);
		if (r.v.winner === "bot_1") {
			cleared++;
			times.push(r.v.times.bot_1);
		}
	}
	const avg = times.reduce((a, b) => a + b, 0) / Math.max(1, times.length);
	const pairs = geometry(layout).N / 2;
	check(`${LAYOUTS[layout].label}: with any shuffles a bot always clears it`, cleared === 6, `${cleared} of 6`);
	check(`${LAYOUTS[layout].label}: at a person's pace (${clock(avg)} on average, ${(avg / pairs / 1000).toFixed(1)} s a pair)`, avg / pairs >= 2500 && avg / pairs <= 7000, times.map(clock).join(" "));
	check(`${LAYOUTS[layout].label}: a poll under 20 ms (worst ${worst.toFixed(1)})`, worst < 20);
}

{
	// No shuffles: a bot that gets stuck is out; a race of such bots still ends.
	let ended = 0;
	let someStuck = 0;
	for (let k = 0; k < 10; k++) {
		const r = botRace({ layout: "hills", bots: 3, seed: 40 + k, shuffles: 0 });
		if (r.v.phase === "over" && r.refused === 0) ended++;
		if (Object.keys(r.v.out).length) someStuck++;
	}
	check(`shuffles NONE: every bots-only race ends (${someStuck} of 10 had a bot stuck)`, ended === 10);
}

{
	// The lookahead earns its keep: fewer dead ends than taking any open pair.
	let botStuck = 0;
	let randomStuck = 0;
	const g = geometry("lantern");
	for (let k = 0; k < 80; k++) {
		const d = deal("lantern", `look:${k}`);
		const rng = R.rngFrom(k);
		for (const smart of [true, false]) {
			const p = all(g);
			for (;;) {
				const ms = matches(g, p, d.faces);
				if (!ms.length) break;
				const [a, b] = smart ? plan(g, p, d.faces, rng) : ms[Math.floor(rng() * ms.length)];
				p[a] = 0;
				p[b] = 0;
			}
			if (p.some(Boolean)) smart ? botStuck++ : randomStuck++;
		}
	}
	check(`the bots' lookahead gets stuck less than random play (${botStuck} vs ${randomStuck} of 80)`, botStuck < randomStuck * 0.7);
}

{
	// A person and a bot: turn() names the bot; the bot wins if the person stalls.
	let t = 0;
	const rules = R.race({ host: () => "me", now: () => t, random: R.rngFrom(5) });
	rules.init({ seats: [{ id: "me", bot: false }, { id: "bot_2", bot: true }], seed: 11, match: 0 });
	rules.apply({ action: { shuffles: 99 }, by: "me" });
	rules.apply({ action: { start: "new" }, by: "me" });
	check("turn() names the bot while the race is on", JSON.stringify(rules.turn()) === '["bot_2"]');
	const v = rules.view();
	rules.apply({ action: { progress: { match: v.match, cleared: 6 } }, by: "me" });
	let polls = 0;
	while (rules.view().phase === "play" && polls < 5000) {
		t += 850;
		rules.apply({ action: { bot: 1 }, by: "bot_2" });
		polls++;
	}
	check("…and the bot finishes it", rules.view().winner === "bot_2" && JSON.stringify(rules.result().ranking) === '[["bot_2"],["me"]]');
	check("no bot moves once it is over", JSON.stringify(rules.turn()) === "[]");
	check("only bots poll", typeof rules.apply({ action: { bot: 1 }, by: "me" }) === "string");
}

{
	// A handover mid-race: the heir carries on, and so do its bots, on their own boards.
	let t = 0;
	const a = R.race({ host: () => "me", now: () => t, random: R.rngFrom(9) });
	a.init({ seats: [{ id: "me", bot: false }, { id: "bot_2", bot: true }], seed: 12, match: 0 });
	a.apply({ action: { layout: "lantern", shuffles: 99 }, by: "me" });
	a.apply({ action: { start: "new" }, by: "me" });
	for (let i = 0; i < 20; i++) {
		t += 2000;
		a.apply({ action: { bot: 1 }, by: "bot_2" });
	}
	const before = a.view().progress.bot_2;
	const snap = JSON.parse(JSON.stringify(a.snapshot()));
	let t2 = 50_000;
	const b = R.race({ host: () => "me", now: () => t2, random: R.rngFrom(10) });
	b.restore({ snapshot: snap });
	check("the heir's view is the host's", JSON.stringify(b.view()) === JSON.stringify(a.view()) && before > 0);
	check("…its bots wait a person's pause before their next pair (no burst on takeover)", (() => {
		b.apply({ action: { bot: 1 }, by: "bot_2" });
		return b.view().progress.bot_2 === before;
	})());
	let polls = 0;
	while (b.view().phase === "play" && polls < 5000) {
		t2 += 900;
		b.apply({ action: { bot: 1 }, by: "bot_2" });
		polls++;
	}
	check("…and its bot carries on to the end from where it was", b.view().winner === "bot_2");
}

// ---------------------------------------------------------------------------
console.log("\nthe setup only the first time");

{
	const seats = [{ id: "me", bot: false }, { id: "bot_2", bot: true }];
	const rules = R.race({ host: () => "me", now: () => 0 });
	rules.init({ seats, seed: 30, match: 0 });
	rules.apply({ action: { layout: "lantern" }, by: "me" });
	rules.apply({ action: { shuffles: 1 }, by: "me" });
	check("the next game cannot be picked mid-game", typeof rules.setNext({ layout: "hills" }) === "string");
	rules.apply({ action: { start: "daily" }, by: "me" });
	const first = rules.view();
	rules.apply({ action: { progress: { match: first.match, cleared: first.toClear, ms: 1000 } }, by: "me" });
	check("at the end, the next game is this one's choices and a new deal", JSON.stringify(rules.nextGame()) === JSON.stringify({ layout: "lantern", shuffles: 1, deal: "new", mode: "normal" }));
	rules.init({ seats, seed: 31, match: 1 });
	let v = rules.view();
	check("PLAY AGAIN deals at once, on the same choices, a new deal", v.phase === "play" && v.layout === "lantern" && v.shuffles === 1 && v.daily === null && v.deal.faces !== first.deal.faces && v.match === first.match + 1);
	rules.apply({ action: { progress: { match: v.match, cleared: v.toClear, ms: 1000 } }, by: "me" });
	check("CHANGE refuses what is not a choice", typeof rules.setNext({ layout: "turtle" }) === "string" && typeof rules.setNext({ deal: "old" }) === "string" && typeof rules.setNext({ shuffles: 7 }) === "string");
	rules.setNext({ layout: "hills", shuffles: 0, deal: "daily" });
	check("CHANGE picks the next game's", JSON.stringify(rules.nextGame()) === JSON.stringify({ layout: "hills", shuffles: 0, deal: "daily", mode: "normal" }));
	rules.init({ seats, seed: 32, match: 2 });
	v = rules.view();
	check("…and PLAY AGAIN deals it", v.phase === "play" && v.layout === "hills" && v.shuffles === 0 && v.daily !== null && v.deal.faces === dailyDeal(v.daily, "hills").faces);
	const fresh = R.race({ host: () => "me", now: () => 0, last: () => ({ layout: "lantern", shuffles: 99 }) });
	fresh.init({ seats, seed: 33, match: 0 });
	check("a fresh mount opens on the setup again, with the phone's last choices", fresh.view().phase === "setup" && fresh.view().layout === "lantern" && fresh.view().shuffles === 99);
}

// ---------------------------------------------------------------------------
console.log("\nthe clock");

check("seconds", clock(4_000) === "0:04");
check("minutes", clock(754_000) === "12:34");

console.log("\nbot levels (the platform's Easy / Medium / Hard)");
{
	const lv = (botLevel) => {
		const r = R.race({ host: () => "host" });
		r.init({ seats: [{ id: "me", bot: false }, { id: "bot_1", bot: true }], seed: 1, match: 0, opts: botLevel ? { botLevel } : {} });
		return r;
	};
	check("the level comes in init's opts; missing or unknown is medium", lv("hard").snapshot().botLevel === "hard" && lv("easy").snapshot().botLevel === "easy" && lv().snapshot().botLevel === "medium" && lv("x").snapshot().botLevel === "medium");
	const heir = R.race({ host: () => "host" });
	heir.restore({ snapshot: lv("hard").snapshot() });
	check("a restored race keeps its level", heir.snapshot().botLevel === "hard");
	check("depth 1 / 2 / 3; the endgame solver at medium and hard only", R.BOT.easy.depth === 1 && R.BOT.medium.depth === 2 && R.BOT.hard.depth === 3 && !R.BOT.easy.endgame && R.BOT.medium.endgame && R.BOT.hard.endgame);
	// Dead ends playing a layout alone with no shuffle, and the slowest plan, by level.
	const g = geometry("lantern");
	const stats = (level) => {
		let stuck = 0;
		let worst = 0;
		const N = 120;
		const L = R.BOT[level];
		for (let k = 0; k < N; k++) {
			const d = deal("lantern", `lv:${k}`);
			const rng = R.rngFrom(k);
			const p = all(g);
			for (;;) {
				if (!matches(g, p, d.faces).length) break;
				const t0 = performance.now();
				const [a, b] = plan(g, p, d.faces, rng, L.depth, L.endgame, L.noise, L.width);
				worst = Math.max(worst, performance.now() - t0);
				p[a] = 0;
				p[b] = 0;
			}
			if (p.some(Boolean)) stuck++;
		}
		return { stuck, N, worst };
	};
	const e = stats("easy");
	const m = stats("medium");
	const h = stats("hard");
	console.log(`  (lantern, ${e.N} deals, no shuffle: stuck easy ${e.stuck}, medium ${m.stuck}, hard ${h.stuck}; slowest plan ${Math.max(e.worst, m.worst, h.worst).toFixed(1)} ms)`);
	check("easy strands itself more often than medium, and hard no more than medium", e.stuck > m.stuck && h.stuck <= m.stuck + 2, `${e.stuck} ${m.stuck} ${h.stuck}`);
	check("no plan takes over 30 ms at any level", Math.max(e.worst, m.worst, h.worst) < 30);
	// The pace: the same deals, one bot of each level clearing with shuffles to spare.
	const mean = (level) => {
		let sum = 0;
		for (let k = 0; k < 4; k++) {
			const r = botRace({ layout: "pond", bots: 1, seed: 20 + k, shuffles: 99, botLevel: level });
			sum += r.v.times.bot_1 ?? 1e9;
		}
		return sum / 4;
	};
	const pe = mean("easy");
	const pm = mean("medium");
	const ph = mean("hard");
	console.log(`  (pond, mean clear time: easy ${clock(pe)}, medium ${clock(pm)}, hard ${clock(ph)})`);
	check("hard clears faster than medium, medium faster than easy", ph < pm && pm < pe);
}

// ---------------------------------------------------------------------------
console.log("\nmodes: zen and sprint; the daily is always normal");

{
	const AM = globalThis.arcadeModes;
	const solo = [{ id: "me", bot: false }];
	const table = [{ id: "me", bot: false }, { id: "b", bot: true }];
	const play = ({ seats = solo, setup = [], start = { start: "new" }, t0 = { t: 1000 } } = {}) => {
		const rules = R.race({ host: () => "me", now: () => t0.t, random: R.rngFrom(11) });
		rules.init({ seats, opts: {}, seed: 7, match: 0 });
		for (const a of setup) {
			const why = rules.apply({ action: a, by: "me" });
			if (why) return { rules, why };
		}
		rules.apply({ action: start, by: "me" });
		return { rules, v: rules.view({ seat: "me" }), t0 };
	};
	const clear = (rules, v, ms) => rules.apply({ action: { progress: { match: v.match, cleared: v.toClear, shuffles: 0, ms } }, by: "me" });

	// Zen.
	{
		const { rules, v } = play({ setup: [{ mode: "zen" }, { shuffles: 0 }] });
		check("zen: shuffles are free and any number, whatever the host had picked", v.mode === "zen" && v.shuffles === R.ANY);
		rules.apply({ action: { progress: { match: v.match, cleared: 6, shuffles: 5, stuck: true } }, by: "me" });
		check("zen never fails: a stuck report puts nobody out", rules.view({ seat: "me" }).phase === "play" && !rules.view({ seat: "me" }).out.me);
		check("zen: no result before the board is clear", rules.result() === null);
		clear(rules, rules.view({ seat: "me" }), 40_000);
		const r = rules.result();
		check("zen: solved on completion, facts.mode zen", r?.solved === true && r.facts.mode === "zen" && r.title === "CLEARED");
		check("zen: no time carried", !("ms" in r.seatFacts.me));
	}
	{
		const { rules } = play({ setup: [{ mode: "zen" }] });
		rules.leave({ seat: "me" });
		const r = rules.result();
		check("zen: leaving mid-way never reports solved false", r && !("solved" in r) && r.seatFacts.me.cleared === undefined);
	}
	{
		const { why } = play({ seats: table, setup: [{ mode: "zen" }] });
		check("zen is solo only: refused at a table", typeof why === "string");
		const t = play({ seats: table, setup: [{ mode: "sprint" }] });
		check("sprint is offered at a table", t.v.mode === "sprint");
		const last = R.race({ host: () => "me", last: () => ({ mode: "zen" }) });
		last.init({ seats: table, opts: {}, seed: 1, match: 0 });
		check("a remembered zen never reaches a table", last.view({ seat: "me" }).mode === "normal");
	}

	// Sprint.
	{
		const t0 = { t: 1000 };
		const { rules, v } = play({ setup: [{ mode: "sprint" }, { layout: "hills" }], t0 });
		check("sprint is the smallest layout with a two-minute limit", v.mode === "sprint" && v.layout === "pond" && v.limit === 120000);
		t0.t += 30_000;
		check("a timeout before the host's clock agrees is refused", typeof rules.apply({ action: { timeout: v.match }, by: "me" }) === "string" && rules.view({ seat: "me" }).phase === "play");
		t0.t += 95_000;
		rules.apply({ action: { timeout: v.match }, by: "me" });
		const r = rules.result();
		check("sprint times out: solved false, facts.mode sprint", rules.view({ seat: "me" }).phase === "over" && r?.solved === false && r.facts.mode === "sprint" && r.title === "TIME'S UP");
		check("the host's layout pick survives the sprint (the next game)", rules.nextGame().layout === "hills" && rules.nextGame().mode === "sprint");
	}
	{
		const { rules, v } = play({ setup: [{ mode: "sprint" }] });
		clear(rules, v, 90_000);
		const r = rules.result();
		check("sprint cleared in time: solved true, still facts.mode sprint", r?.solved === true && r.facts.mode === "sprint");
		const late = play({ setup: [{ mode: "sprint" }] });
		clear(late.rules, late.v, 130_000);
		check("a finish past the limit is a timeout", late.rules.result()?.solved === false);
	}
	{
		const t0 = { t: 0 };
		const { rules } = play({ seats: table, setup: [{ mode: "sprint" }], t0 });
		t0.t += 130_000;
		rules.apply({ action: { bot: 1 }, by: "b" });
		check("a bot's poll past the limit ends a sprint race with no winner", rules.view({ seat: "me" }).phase === "over" && rules.view({ seat: "me" }).winner === null);
		{
			// The arcade's outcome() (lib/stats.js) reads one slot holding every player as "drawn": nobody beat anybody.
			const r = rules.result();
			check("a sprint at a table with no winner: one slot with everybody, so nobody wins", r.kind === "ffa" && r.ranking.length === 1 && r.ranking[0].length === 2 && r.ranking[0].includes("me") && r.ranking[0].includes("b"), JSON.stringify(r.ranking));
		}
	}
	{
		const { rules, v } = play();
		clear(rules, v, 90_000);
		check("normal play carries no facts.mode", !("mode" in rules.result().facts) && rules.result().solved === true);
	}

	// Dailies.
	for (const mode of ["zen", "sprint"]) {
		const { rules, v } = play({ setup: [{ mode }, { layout: "lantern" }], start: { start: "daily" } });
		clear(rules, v, 90_000);
		const r = rules.result();
		check(`daily with ${mode} picked is played in normal mode`, v.mode === "normal" && v.layout === "lantern" && v.limit === null && !("mode" in r.facts) && r.facts.daily === true && r.solved === true && "ms" in r.seatFacts.me);
	}
	{
		const { rules } = play({ setup: [{ mode: "zen" }], start: { start: "daily" } });
		check("…and the pick is still kept for the next game", rules.nextGame().mode === "zen");
		const again = R.race({ host: () => "me", now: () => 0 });
		again.init({ seats: solo, opts: {}, seed: 1, match: 0, last: () => null });
		check("modeFor: not offered or daily falls back to normal", AM.modeFor("hard", { offered: R.MODES }) === "normal" && AM.modeFor("zen", { daily: true, offered: R.MODES }) === "normal");
	}
}

// ---------------------------------------------------------------------------
console.log("\nthe mastery ladder over the layouts (shared/modes.js)");

{
	const AM = globalThis.arcadeModes;
	const T = LAYOUT_IDS;
	let l = AM.readLadder(null);
	const open = () => T.map((t) => AM.isOpen(l, T, t));
	check("a new player has Pond only", JSON.stringify(open()) === "[true,false,false]");
	check("the lock says what to solve", AM.lockText(AM.status(l, T)[1], (x) => LAYOUTS[x].label) === "Solve 3 Pond to unlock Lantern");
	l = AM.recordSolve(AM.recordSolve(l, "pond"), "pond");
	check("two solves are not enough (2 of 3 shown)", !AM.isOpen(l, T, "lantern") && AM.status(l, T)[1].have === 2 && AM.lockText(AM.status(l, T)[1], (x) => LAYOUTS[x].label) === "Solve 1 more Pond to unlock Lantern");
	l = AM.recordSolve(l, "pond");
	check("the third unlocks Lantern, not Two Hills", JSON.stringify(open()) === "[true,true,false]");
	{
		const old = AM.markUsed(AM.readLadder(null), ["hills"]);
		check("a layout used before is open, and so is every one below it", T.every((t) => AM.isOpen(old, T, t)));
		const lantern = AM.markUsed(AM.readLadder(null), ["lantern"]);
		check("Lantern used before: Pond and Lantern open, Two Hills earned", JSON.stringify(T.map((t) => AM.isOpen(lantern, T, t))) === "[true,true,false]");
	}
	check("unlock all opens everything and can be undone", T.every((t) => AM.isOpen(AM.setAll(AM.readLadder(null), true), T, t)) && !AM.isOpen(AM.setAll(AM.setAll(AM.readLadder(null), true), false), T, "hills"));
	{
		const kept = AM.setAll(AM.markUsed(AM.recordSolve(l, "lantern"), ["hills"]), false);
		const back = AM.readLadder(JSON.parse(JSON.stringify(kept)));
		check("a ladder survives a storage round-trip", JSON.stringify(back) === JSON.stringify(kept) && T.every((t) => AM.isOpen(back, T, t) === AM.isOpen(kept, T, t)));
		check("a stored pick that is locked drops to the hardest open layout", AM.clampTier(AM.readLadder(null), T, "hills") === "pond" && AM.clampTier(l, T, "hills") === "lantern");
	}
}

console.log(failures ? `\n${failures} failing` : "\nall passing");
process.exit(failures ? 1 : 0);
