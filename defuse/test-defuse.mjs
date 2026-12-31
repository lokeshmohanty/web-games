#!/usr/bin/env node
/**
 * test-defuse.mjs — the field, the solver, the generator, the race.
 *
 *   node defuse/test-defuse.mjs
 *
 * The one thing Defuse must never do is deal a race that comes down to a
 * guess: two players read the same numbers and one of them is blown up by a
 * coin toss. So every size is dealt many times here and each field is
 * cleared by the solver from its opening, every step of the solver is
 * checked against the charges it cannot see, and races are played through
 * the same managed rules the platform runs on the host (SDK v2).
 */
import { readFileSync } from "node:fs";

// The rules alone: no document, no platform (and the shared modes module they read).
new Function(readFileSync(new URL("./modes.js", import.meta.url), "utf8"))();
new Function(readFileSync(new URL("./defuse-rules.js", import.meta.url), "utf8"))();
const R = globalThis.defuseRules;
const { SIZES, SIZE_IDS, PENALTY_MS, makeField, fieldFrom, wireOf, flood, openingOf, toClearOf, probe, chord, deduce, solveFrom, deal, dailyField, seedKey, standings, clock } = R;

let failures = 0;
const check = (label, ok, detail = "") => {
	console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
	if (!ok) failures++;
};

/** A field from a picture: `*` a charge, anything else safe; `S` marks the start. */
function draw(rows) {
	const cols = rows[0].length;
	const flat = rows.join("");
	const mines = Uint8Array.from(flat, (ch) => (ch === "*" ? 1 : 0));
	return makeField(cols, rows.length, mines, Math.max(0, flat.indexOf("S")));
}
const sum = (a) => a.reduce((x, y) => x + y, 0);

// ---------------------------------------------------------------------------
console.log("\nthe field");

{
	const f = draw([
		"*..",
		"...",
		".*S",
	]);
	// Row by row: * 1 0 / 2 2 1 / 1 * 1 (a charge's own count is never shown).
	check("numbers count the charges around each panel", Array.from(f.counts).join("") === "010221101", Array.from(f.counts).join(""));
	check("eight neighbours in the middle, three in a corner, five on an edge", f.nb[4].length === 8 && f.nb[0].length === 3 && f.nb[1].length === 5);
	check("the total is the charges dealt", f.total === 2);
	const wire = wireOf(f);
	const back = fieldFrom(wire);
	check("the wire form comes back the same", back.cols === 3 && back.rows === 3 && back.start === f.start && Array.from(back.mines).join("") === Array.from(f.mines).join(""));
}

{
	// A zero region: probing it opens everything round it, and stops at numbers.
	const f = draw([
		"S....",
		".....",
		"...11",
		"...1*",
	]);
	const open = new Uint8Array(f.N);
	const opened = flood(f, open, 0);
	check("the flood opens every safe panel joined through zeros", opened.length === f.N - 1 && !open[f.N - 1], `${opened.length} of ${f.N - 1}`);
	const tags = new Uint8Array(f.N);
	tags[3] = 1;
	const open2 = new Uint8Array(f.N);
	flood(f, open2, 0, tags);
	check("…but leaves a tagged panel shut", !open2[3] && open2[2] && open2[4]);
	const open3 = new Uint8Array(f.N);
	check("a number opens only itself", flood(f, open3, 13).length === 1);
	check("probing a charge is a hit, and opens nothing", JSON.stringify(probe(f, new Uint8Array(f.N), null, f.N - 1)) === JSON.stringify({ hit: [f.N - 1], opened: [] }));
	check("probing an open or tagged panel does nothing", probe(f, open, null, 0) === null && probe(f, new Uint8Array(f.N), tags, 3) === null);
}

{
	// Chording: a number whose tags add up opens the rest of its neighbours.
	const f = draw([
		"*.S",
		"...",
		"...",
	]);
	// Panel 4 (the centre) shows 1.
	const open = new Uint8Array(f.N);
	open[4] = 1;
	const tags = new Uint8Array(f.N);
	check("a number with too few tags does not chord", chord(f, open, tags, 4) === null);
	tags[0] = 1;
	const r = chord(f, open, tags, 4);
	check("tagged right, it opens all the rest", r && !r.hit.length && sum(open) === 8 && !open[0], JSON.stringify(r));
	const open2 = new Uint8Array(f.N);
	open2[4] = 1;
	const wrong = new Uint8Array(f.N);
	wrong[1] = 1; // the wrong panel tagged
	const w = chord(f, open2, wrong, 4);
	check("tagged wrong, the chord hits the charge", w && JSON.stringify(w.hit) === "[0]", JSON.stringify(w));
	check("a shut panel or a zero does not chord", chord(f, new Uint8Array(f.N), tags, 4) === null && chord(f, Uint8Array.from([0, 0, 1, 0, 0, 0, 0, 0, 0]), tags, 2) === null);
}

// ---------------------------------------------------------------------------
console.log("\nthe solver");

{
	// One number: a 1 with one shut neighbour is that charge.
	const f = draw([
		"S.",
		"*.",
	]);
	const open = Uint8Array.from([1, 1, 0, 1]);
	const d = deduce(f, open, new Uint8Array(4));
	check("level 1: a number with as many shut panels as charges", d.level === 1 && JSON.stringify(d.mines) === "[2]", JSON.stringify(d));
}

{
	// The 1-2-1 along a wall: row 0 shut, row 1 open showing 1 2 1. No one
	// number settles anything; two together find the charges, then the 1s
	// make the middle safe.
	const f = draw([
		"*.*",
		"...",
		"..S",
	]);
	const open = Uint8Array.from([0, 0, 0, 1, 1, 1, 1, 1, 1]);
	const known = new Uint8Array(f.N);
	const d1 = deduce(f, open, known);
	check("1-2-1: two numbers together find both charges", d1.level === 2 && JSON.stringify(d1.mines.sort()) === "[0,2]", JSON.stringify(d1));
	for (const i of d1.mines) known[i] = 1;
	const d2 = deduce(f, open, known);
	check("…and then the middle is safe", JSON.stringify(d2.safe) === "[1]", JSON.stringify(d2));
}

{
	// Soundness: from random part-open states of real deals, every safe panel
	// the solver names is safe and every charge it names is a charge.
	let steps = 0;
	let wrong = 0;
	for (const size of SIZE_IDS) {
		for (let k = 0; k < 12; k++) {
			const f = deal(size, `sound:${size}:${k}`);
			const open = openingOf(f);
			const known = new Uint8Array(f.N);
			for (;;) {
				const d = deduce(f, open, known);
				if (!d.safe.length && !d.mines.length) break;
				steps++;
				if (d.safe.some((i) => f.mines[i]) || d.mines.some((i) => !f.mines[i])) wrong++;
				for (const i of d.mines) known[i] = 1;
				// Open only some of what it found, so it sees many in-between states.
				for (const i of d.safe.slice(0, 2)) if (!f.mines[i]) flood(f, open, i);
			}
		}
	}
	check("the solver never names a charge safe, or a safe panel a charge", wrong === 0 && steps > 500, `${wrong} wrong of ${steps}`);
}

// ---------------------------------------------------------------------------
console.log("\nthe generator");

for (const size of SIZE_IDS) {
	const spec = SIZES[size];
	const runs = size === "large" ? 25 : 40;
	let fair = 0;
	let solved = 0;
	let openingSafe = 0;
	let startZero = 0;
	let counted = 0;
	let inMiddle = 0;
	const t0 = performance.now();
	for (let i = 0; i < runs; i++) {
		const f = deal(size, `gen:${size}:${i}`);
		if (f.fair) fair++;
		if (solveFrom(f).solved) solved++;
		const open = openingOf(f);
		if (open.every((o, j) => !o || !f.mines[j])) openingSafe++;
		if (!f.mines[f.start] && f.counts[f.start] === 0) startZero++;
		if (f.total === spec.mines && f.cols === spec.cols && f.rows === spec.rows) counted++;
		const r = Math.floor(f.start / f.cols);
		const c = f.start % f.cols;
		if (r >= Math.floor(f.rows / 3) && r < Math.ceil((2 * f.rows) / 3) && c >= Math.floor(f.cols / 3) && c < Math.ceil((2 * f.cols) / 3)) inMiddle++;
	}
	const ms = (performance.now() - t0) / runs;
	check(`${size}: ${spec.cols}×${spec.rows}, ${spec.mines} charges, every deal`, counted === runs);
	check(`${size}: the opening is charge-free`, openingSafe === runs);
	check(`${size}: the start is a zero (so it opens a region)`, startZero === runs);
	check(`${size}: the start is in the middle third`, inMiddle === runs, `${inMiddle}/${runs}`);
	check(`${size}: every field clears without a guess (the no-guess check)`, fair === runs && solved === runs, `${fair} fair, ${solved} solved of ${runs}`);
	check(`${size}: dealing is quick (${ms.toFixed(1)} ms)`, ms < 100);
}

{
	// The fallback: a field the solver cannot clear is still dealt, marked.
	const save = R.SIZES.small.mines;
	R.SIZES.small.mines = 60; // more than half the field: no attempt clears
	const f = deal("small", "too-dense");
	R.SIZES.small.mines = save;
	check("when no attempt clears, the best one is dealt anyway, marked unfair", f && f.fair === false && f.total === 60 && !f.mines[f.start]);
}

{
	const a = deal("medium", seedKey(42, 1, "medium"));
	const b = deal("medium", seedKey(42, 1, "medium"));
	check("the same seed deals the same field", wireOf(a).mines === wireOf(b).mines && a.start === b.start && a.attempt === b.attempt);
	check("another seed deals another", wireOf(deal("medium", seedKey(43, 1, "medium"))).mines !== wireOf(a).mines);
	check("…and so does the next match from the same seed", wireOf(deal("medium", seedKey(42, 2, "medium"))).mines !== wireOf(a).mines);
	const d1 = dailyField("2026-12-12", "small");
	const d2 = dailyField("2026-12-12", "small");
	check("today's field is the same on every phone", wireOf(d1).mines === wireOf(d2).mines && d1.start === d2.start);
	check("…and another tomorrow", wireOf(dailyField("2026-12-13", "small")).mines !== wireOf(d1).mines);
	check("…and another at another size", wireOf(dailyField("2026-12-12", "medium")).mines !== wireOf(d1).mines);
}

// ---------------------------------------------------------------------------
console.log("\nthe race");

/** Clear a field the way a careful phone would: the solver's probes, counted. */
function playOut(field) {
	const f = fieldFrom(field);
	const open = openingOf(f);
	const known = new Uint8Array(f.N);
	let cleared = 0;
	for (;;) {
		const d = deduce(f, open, known);
		if (!d.safe.length && !d.mines.length) break;
		for (const i of d.mines) known[i] = 1;
		for (const i of d.safe) cleared += flood(f, open, i).length;
	}
	return cleared;
}

{
	const rules = R.race({ host: () => "me", now: () => 1_000 });
	rules.init({ seats: [{ id: "me", bot: false }], seed: 9, match: 0 });
	let v = rules.view();
	check("a first game opens on the setup, with the defaults", v.phase === "setup" && v.size === "small" && v.onHit === "penalty");
	check("an unknown size is refused", typeof rules.apply({ action: { size: "huge" }, by: "me" }) === "string");
	rules.apply({ action: { size: "medium" }, by: "me" });
	rules.apply({ action: { start: "new" }, by: "me" });
	v = rules.view();
	const f = fieldFrom(v.field);
	check("START deals at the size picked", v.phase === "play" && f.cols === 10 && f.rows === 16 && f.total === 30);
	check("the view carries the panels to clear", v.toClear === toClearOf(f) && v.toClear > 0);
	check("the field dealt is fair", v.field.fair === true);
	check("a stale race's progress is refused", typeof rules.apply({ action: { progress: { match: v.match - 1, cleared: 3, hits: 0 } }, by: "me" }) === "string");
	const cleared = playOut(v.field);
	check("playing it out clears every panel", cleared === v.toClear, `${cleared} of ${v.toClear}`);
	rules.apply({ action: { progress: { match: v.match, cleared, hits: 0, ms: 125_400 } }, by: "me" });
	const r = rules.result();
	check("alone, the card says the time, and carries no score (the time record reads facts.ms)", r?.kind === "coop" && !("scores" in r) && r.title === "DEFUSED IN 2:05", JSON.stringify(r));
	check("…with facts for the records", r.facts.size === "medium" && r.facts.daily === false && r.seatFacts.me.cleared === true && r.seatFacts.me.hits === 0 && r.seatFacts.me.ms === 125_400);
	check("alone, defused: solved true, and no daily date on a new field", r.solved === true && !("dailyDate" in r.facts));
}

{
	// Penalty (the default): a hit is counted, and you go on.
	let t = 0;
	const rules = R.race({ host: () => "pA", now: () => t });
	rules.init({ seats: [{ id: "pA", bot: false }, { id: "pB", bot: false }], seed: 3, match: 0 });
	check("only the host sets up", typeof rules.apply({ action: { onHit: "out" }, by: "pB" }) === "string");
	check("only the host deals", typeof rules.apply({ action: { start: "new" }, by: "pB" }) === "string");
	rules.apply({ action: { start: "daily" }, by: "pA" });
	let v = rules.view();
	check("today's field is dealt as the daily", v.daily === R.today(new Date(0)) && wireOf(dailyField(v.daily, "small")).mines === v.field.mines);
	t = 5_000;
	rules.apply({ action: { progress: { match: v.match, cleared: 10, hits: 2 } }, by: "pB" });
	v = rules.view();
	check("penalty: two hits, still racing", !v.out.pB && v.hits.pB === 2 && v.progress.pB === 10 && v.phase === "play");
	check("a phone's hit count never goes down", rules.apply({ action: { progress: { match: v.match, cleared: 11, hits: 0 } }, by: "pB" }) == null && rules.view().hits.pB === 2);
	check("progress never goes back (a reloaded phone starts again from the opening)", rules.apply({ action: { progress: { match: v.match, cleared: 3, hits: 2 } }, by: "pB" }) == null && rules.view().progress.pB === 11);
	rules.apply({ action: { progress: { match: v.match, cleared: 12, hits: 2 } }, by: "pB" });
	{
		const capped = R.race({ host: () => "pA", now: () => 0 });
		capped.init({ seats: [{ id: "pA", bot: false }, { id: "pB", bot: false }], seed: 3, match: 0 });
		capped.apply({ action: { start: "new" }, by: "pA" });
		const cv = capped.view();
		check("cleared is capped at the panels to clear, and is no finish without a time", capped.apply({ action: { progress: { match: cv.match, cleared: 9999, hits: 0 } }, by: "pB" }) == null && capped.view().progress.pB === cv.toClear && capped.view().phase === "play");
	}
	t = 9_000;
	rules.apply({ action: { progress: { match: v.match, cleared: v.toClear, hits: 0, ms: 9_000 } }, by: "pA" });
	const r = rules.result();
	check("the first to clear wins", rules.view().winner === "pA" && JSON.stringify(r.ranking) === '[["pA"],["pB"]]', JSON.stringify(r?.ranking));
	check("…scored by the share cleared", r.scores.pA === 100 && r.scores.pB === Math.round((12 / v.toClear) * 100), JSON.stringify(r.scores));
}

{
	// You're out: the first hit ends your race; everyone out ends it for all.
	let t = 0;
	const seats = [{ id: "pA", bot: false }, { id: "pB", bot: false }, { id: "pC", bot: false }];
	const rules = R.race({ host: () => "pA", now: () => t });
	rules.init({ seats, seed: 4, match: 0 });
	rules.apply({ action: { onHit: "out" }, by: "pA" });
	rules.apply({ action: { start: "new" }, by: "pA" });
	let v = rules.view();
	check("every phone sees the host's choice", v.onHit === "out");
	t = 1_000;
	rules.apply({ action: { progress: { match: v.match, cleared: 6, hits: 0 } }, by: "pB" });
	t = 2_000;
	rules.apply({ action: { progress: { match: v.match, cleared: 6, hits: 1 } }, by: "pB" });
	v = rules.view();
	check("out: one hit and you're out, the race goes on", v.out.pB === true && v.phase === "play");
	check("an out player's progress is refused", typeof rules.apply({ action: { progress: { match: v.match, cleared: 9, hits: 1 } }, by: "pB" }) === "string");
	const snap = rules.snapshot();
	t = 3_000;
	rules.apply({ action: { progress: { match: v.match, cleared: 4, hits: 0 } }, by: "pA" });
	rules.apply({ action: { progress: { match: v.match, cleared: v.toClear, hits: 0, ms: 3_000 } }, by: "pC" });
	let r = rules.result();
	check("a winner, then those still in, then those out", JSON.stringify(r?.ranking) === '[["pC"],["pA"],["pB"]]', JSON.stringify(r?.ranking));
	check("…and the result marks who went out", r.seatFacts.pB.out === true && !r.seatFacts.pA.out);
	rules.restore({ snapshot: snap });
	rules.apply({ action: { progress: { match: v.match, cleared: 8, hits: 1 } }, by: "pA" });
	check("two of three out: still on", rules.view().phase === "play");
	rules.apply({ action: { progress: { match: v.match, cleared: 2, hits: 1 } }, by: "pC" });
	r = rules.result();
	check("everyone out: over, nobody wins, placed by panels cleared", rules.view().phase === "over" && rules.view().winner === null && JSON.stringify(r?.ranking) === '[["pA"],["pB"],["pC"]]' && r.title === "NOBODY DEFUSED IT", JSON.stringify(r));
}

{
	// Alone and out: BOOM.
	const rules = R.race({ host: () => "me", now: () => 0, last: () => ({ size: "large", onHit: "out" }) });
	rules.init({ seats: [{ id: "me", bot: false }], seed: 1, match: 0 });
	check("a first game takes the host's phone's last choices", rules.view().size === "large" && rules.view().onHit === "out");
	rules.apply({ action: { start: "new" }, by: "me" });
	const v = rules.view();
	rules.apply({ action: { progress: { match: v.match, cleared: 20, hits: 1 } }, by: "me" });
	const r = rules.result();
	check("alone, a hit with you're out: BOOM, no time", r?.title === "BOOM" && !r.scores && r.seatFacts.me.out === true, JSON.stringify(r));
	check("…and solved is false", r.solved === false);
}

{
	// Alone on today's field: the result names the date, besides facts.daily.
	const rules = R.race({ host: () => "me", now: () => 0 });
	rules.init({ seats: [{ id: "me", bot: false }], seed: 1, match: 0 });
	rules.apply({ action: { start: "daily" }, by: "me" });
	const v = rules.view();
	rules.apply({ action: { progress: { match: v.match, cleared: v.toClear, hits: 0, ms: 61_000 } }, by: "me" });
	const r = rules.result();
	check("a daily result: facts.daily true, facts.dailyDate the date, solved, time and hits", r.facts.daily === true && r.facts.dailyDate === R.today(new Date(0)) && r.solved === true && r.seatFacts.me.ms === 61_000 && r.seatFacts.me.hits === 0, JSON.stringify(r.facts));
}

{
	// Leaving: a seat that left the party is out of the race.
	let t = 0;
	const seats = [{ id: "pA", bot: false }, { id: "pB", bot: false }];
	const out = R.race({ host: () => "pB", now: () => t });
	out.init({ seats, seed: 6, match: 0 });
	out.apply({ action: { onHit: "out" }, by: "pB" });
	out.apply({ action: { start: "new" }, by: "pB" });
	let v = out.view();
	out.apply({ action: { progress: { match: v.match, cleared: 7, hits: 0 } }, by: "pA" });
	check("leave: an unseated id or a second leave changes nothing", out.leave({ seat: "nobody" }) === false);
	check("leave: the host's leaving is taken", out.leave({ seat: "pA" }) === true && out.leave({ seat: "pA" }) === false);
	v = out.view();
	check("…shown as left, the race still on for the one left", v.left.pA === true && v.phase === "play");
	check("…whose progress is no longer taken", typeof out.apply({ action: { progress: { match: v.match, cleared: 9, hits: 0 } }, by: "pA" }) === "string");
	out.apply({ action: { progress: { match: v.match, cleared: 2, hits: 1 } }, by: "pB" });
	let r = out.result();
	check("you're out: the last one in hits, and with the other gone the race ends", out.view().phase === "over" && r?.title === "NOBODY DEFUSED IT", JSON.stringify(out.view()).slice(0, 200));
	check("…the one who left placed with those out, by panels cleared", JSON.stringify(r.ranking) === '[["pA"],["pB"]]' && r.seatFacts.pA.left === true, JSON.stringify(r));

	const pen = R.race({ host: () => "pA", now: () => t });
	pen.init({ seats: [...seats, { id: "pC", bot: false }], seed: 6, match: 0 });
	pen.apply({ action: { start: "new" }, by: "pA" });
	v = pen.view();
	t = 1000;
	pen.apply({ action: { progress: { match: v.match, cleared: 5, hits: 0 } }, by: "pB" });
	pen.leave({ seat: "pB" });
	pen.leave({ seat: "pC" });
	check("+15 s: everyone else gone, the one left races on", pen.view().phase === "play");
	pen.apply({ action: { progress: { match: v.match, cleared: 3, hits: 4 } }, by: "pA" });
	check("…hits only lock them, still on", pen.view().phase === "play");
	t = 9000;
	pen.apply({ action: { progress: { match: v.match, cleared: v.toClear, hits: 4, ms: 9000 } }, by: "pA" });
	r = pen.result();
	check("…and clearing it ends it, the leavers placed after", pen.view().winner === "pA" && JSON.stringify(r.ranking) === '[["pA"],["pB"],["pC"]]', JSON.stringify(r?.ranking));

	// A bot that leaves (a seat taken away) is no longer polled.
	const b = R.race({ host: () => "me", now: () => t });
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
	check("the copy says when it was taken", Number.isFinite(snap.takenAt));
	const heirAt = (lag) => {
		let t2 = 7_000_000;
		const h = R.race({ host: () => "you", now: () => t2 });
		h.restore({ snapshot: { ...JSON.parse(JSON.stringify(snap)), takenAt: Date.now() - lag } });
		const v = h.view();
		h.apply({ action: { progress: { match: v.match, cleared: v.toClear, hits: 0, ms: 1 } }, by: "you" });
		// A bot-free race: the winner's time is the phone's, so read the clock through `at`.
		return h.snapshot().elapsed;
	};
	const e3 = heirAt(3_000);
	check("a takeover 3 s after the copy: the clock reads 33 s", Math.abs(e3 - 33_000) < 200, `${e3}`);
	const eBig = heirAt(3_600_000);
	check("an hour-old copy adds at most ten minutes", Math.abs(eBig - 630_000) < 200, `${eBig}`);
}

{
	// Ties: the same count, the earlier one first; the same count and moment share.
	const places = standings(["a", "b", "c", "d"], { a: 5, b: 9, c: 5, d: 5 }, { a: 300, b: 100, c: 200, d: 300 }, null, {});
	check("by panels cleared, then by who got there first; equal shares", JSON.stringify(places) === '[["b"],["c"],["a","d"]]', JSON.stringify(places));
}

// ---------------------------------------------------------------------------
console.log("\nthe bots");

/** Run a race of bots (dealt by a host who is not racing) to its end. */
function botRace({ size = "small", onHit = "penalty", bots = 3, seed = 7, people = [], botLevel } = {}) {
	let t = 0;
	const seats = [...people.map((id) => ({ id, bot: false })), ...Array.from({ length: bots }, (_, i) => ({ id: `bot_${i + 1}`, bot: true }))];
	const rules = R.race({ host: () => "host", now: () => t, random: R.rngFrom(seed) });
	rules.init({ seats, seed, match: 0, opts: botLevel ? { botLevel } : {} });
	rules.apply({ action: { size, onHit }, by: "host" });
	rules.apply({ action: { start: "new" }, by: "host" });
	const v0 = rules.view();
	const f = fieldFrom(v0.field);
	let polls = 0;
	let refused = 0;
	let backwards = 0;
	let last = { ...v0.progress };
	while (rules.view().phase === "play" && polls < 50_000) {
		t += 600 + ((polls * 37) % 500); // the platform's 0.6–1.1 s between polls
		const [who] = rules.turn();
		if (!who) break;
		const out = rules.apply({ action: rules.bot({ seat: who }), by: who });
		if (out !== undefined) refused++;
		const p = rules.view().progress;
		for (const id of Object.keys(p)) if (p[id] < (last[id] ?? 0)) backwards++;
		last = { ...p };
		polls++;
	}
	return { rules, v: rules.view(), f, polls, refused, backwards, t };
}

{
	const { v, f, refused, backwards, rules } = botRace({ bots: 3 });
	check("bots only: the race reaches a result", v.phase === "over" && v.winner?.startsWith("bot_") && rules.result()?.ranking?.length === 3, JSON.stringify(rules.result()?.ranking));
	check("a bot never makes a move the rules refuse", refused === 0, `${refused} refused`);
	check("a bot's progress never goes back, nor past the field", backwards === 0 && Object.values(v.progress).every((p) => p >= 0 && p <= v.toClear));
	check("on a fair field a bot never hits a charge", Object.values(v.hits).every((h) => h === 0), JSON.stringify(v.hits));
	// Every bot probe opened a shut, safe panel: its board agrees with the field.
	const snap = rules.snapshot();
	const boardsOk = Object.values(snap.boards).every((b) => b.open.every((o, i) => !o || !f.mines[i]) && b.known.every((k, i) => !k || f.mines[i]));
	check("a bot's board opens only safe panels and marks only charges", boardsOk);
}

for (const size of SIZE_IDS) {
	const times = [];
	for (let k = 0; k < 4; k++) times.push(botRace({ size, bots: 1, seed: 20 + k }).v.times.bot_1);
	const avg = times.reduce((a, b) => a + b, 0) / times.length;
	const want = { small: [30_000, 120_000], medium: [80_000, 300_000], large: [200_000, 700_000] }[size];
	check(`${size}: a bot clears at a person's pace (${clock(avg)} on average)`, avg >= want[0] && avg <= want[1], times.map(clock).join(" "));
}

{
	// On a field that needs a guess a bot may hit; penalty locks it, out ends it.
	const save = R.SIZES.small.mines;
	R.SIZES.small.mines = 34;
	const pen = botRace({ bots: 2, seed: 5, onHit: "penalty" });
	const out = botRace({ bots: 2, seed: 5, onHit: "out" });
	R.SIZES.small.mines = save;
	const hits = Object.values(pen.v.hits).reduce((a, b) => a + b, 0);
	check("a stuck bot guesses, and a hit costs it the penalty", pen.v.phase === "over" && pen.refused === 0, `hits ${hits}, field fair ${pen.v.field.fair}`);
	check("…or puts it out, and all bots out ends the race", out.v.phase === "over" && out.refused === 0 && (out.v.winner || Object.values(out.v.out).length === 2), JSON.stringify(out.v.out));
}

{
	// A person and a bot: the person leads, then the bot wins.
	let t = 0;
	const rules = R.race({ host: () => "me", now: () => t });
	rules.init({ seats: [{ id: "me", bot: false }, { id: "bot_2", bot: true }], seed: 11, match: 0 });
	rules.apply({ action: { start: "new" }, by: "me" });
	check("turn() names the bot while the race is on", JSON.stringify(rules.turn()) === '["bot_2"]');
	const v = rules.view();
	rules.apply({ action: { progress: { match: v.match, cleared: 5, hits: 0 } }, by: "me" });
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
	// A handover mid-race: the heir carries on, and so do its bots.
	let t = 0;
	const a = R.race({ host: () => "me", now: () => t });
	a.init({ seats: [{ id: "me", bot: false }, { id: "bot_2", bot: true }], seed: 12, match: 0 });
	a.apply({ action: { size: "medium" }, by: "me" });
	a.apply({ action: { start: "new" }, by: "me" });
	for (let i = 0; i < 20; i++) {
		t += 900;
		a.apply({ action: { bot: 1 }, by: "bot_2" });
	}
	const snap = JSON.parse(JSON.stringify(a.snapshot()));
	let t2 = 50_000;
	const b = R.race({ host: () => "me", now: () => t2 });
	b.restore({ snapshot: snap });
	check("the heir's view is the host's", JSON.stringify(b.view()) === JSON.stringify(a.view()));
	let polls = 0;
	while (b.view().phase === "play" && polls < 5000) {
		t2 += 900;
		b.apply({ action: { bot: 1 }, by: "bot_2" });
		polls++;
	}
	check("…and its bot carries on to the end", b.view().winner === "bot_2");
}

// ---------------------------------------------------------------------------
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
	// The same eight fields, one bot of each level: how long it takes, how often it hits, the slowest move.
	const stats = (botLevel) => {
		let time = 0;
		let hits = 0;
		for (let k = 0; k < 8; k++) {
			const { v } = botRace({ size: "small", bots: 1, seed: 40 + k, botLevel });
			time += v.times.bot_1 ?? 600_000;
			hits += v.hits.bot_1 ?? 0;
		}
		return { time: time / 8, hits: hits / 8 };
	};
	const e = stats("easy");
	const m = stats("medium");
	const h = stats("hard");
	console.log(`  (small field, mean clear time and hits: easy ${clock(e.time)} / ${e.hits}, medium ${clock(m.time)} / ${m.hits}, hard ${clock(h.time)} / ${h.hits})`);
	check("hard clears faster than medium, medium faster than easy", h.time < m.time && m.time < e.time);
	check("hard never needs a guess on a fair field; easy seldom does (under one hit a race)", h.hits === 0 && e.hits < 1);
	// "You're out" on a large field: an Easy bot is beatable, not suicidal: it hits a charge in a minority of races.
	let outEasy = 0;
	const RACES = 16;
	for (let k = 0; k < RACES; k++) if (botRace({ size: "large", onHit: "out", bots: 1, seed: 300 + k, botLevel: "easy" }).v.hits.bot_1 > 0) outEasy++;
	console.log(`  (large, YOU'RE OUT: an easy bot hit a charge in ${outEasy} of ${RACES} races)`);
	check("an easy bot hits a charge in at most 30% of large 'you're out' races", outEasy <= RACES * 0.3, `${outEasy}`);
	// The solver stops at the depth it is given: the 1-2-1 needs two numbers together.
	const pic = draw(["*.*", "...", "..S"]);
	const shown = Uint8Array.from([0, 0, 0, 1, 1, 1, 1, 1, 1]);
	check("deduce with max 1 finds nothing in a 1-2-1, with max 2 finds both charges", deduce(pic, shown, new Uint8Array(pic.N), 1).mines.length === 0 && deduce(pic, shown, new Uint8Array(pic.N), 2).mines.length === 2);
	// The slowest bot move, on the largest field, the hard bot (the one that reads the most).
	const big = botRace({ size: "large", bots: 1, seed: 5, botLevel: "hard" });
	check("the hard bot clears a large field", big.v.phase === "over" && big.v.winner === "bot_1");
	let slowest = 0;
	let nowT = 0;
	const clockedRules = R.race({ host: () => "host", now: () => nowT, random: R.rngFrom(3) });
	clockedRules.init({ seats: [{ id: "bot_1", bot: true }], seed: 3, match: 0, opts: { botLevel: "hard" } });
	clockedRules.apply({ action: { size: "large" }, by: "host" });
	clockedRules.apply({ action: { start: "new" }, by: "host" });
	for (let n = 0; n < 4000 && clockedRules.view().phase === "play"; n++) {
		nowT += 5000;
		const t0 = performance.now();
		clockedRules.apply({ action: { bot: 1 }, by: "bot_1" });
		slowest = Math.max(slowest, performance.now() - t0);
	}
	check(`the slowest move of the hard bot on a large field is ${slowest.toFixed(1)} ms (under 30)`, slowest < 30);
}

console.log("\nthe setup only the first time");

{
	let t = 0;
	const seats = [{ id: "me", bot: false }, { id: "bot_2", bot: true }];
	const rules = R.race({ host: () => "me", now: () => t });
	rules.init({ seats, seed: 30, match: 0 });
	rules.apply({ action: { size: "medium" }, by: "me" });
	rules.apply({ action: { onHit: "out" }, by: "me" });
	check("the next game cannot be picked mid-game", typeof rules.setNext({ size: "large" }) === "string");
	rules.apply({ action: { start: "daily" }, by: "me" });
	const first = rules.view();
	rules.apply({ action: { progress: { match: first.match, cleared: first.toClear, hits: 0, ms: 1000 } }, by: "me" });
	check("at the end, the next game is this one's choices and a new field", JSON.stringify(rules.nextGame()) === JSON.stringify({ size: "medium", onHit: "out", field: "new", mode: "normal" }));
	rules.init({ seats, seed: 31, match: 1 });
	let v = rules.view();
	check("PLAY AGAIN deals at once, on the same choices, a new field", v.phase === "play" && v.size === "medium" && v.onHit === "out" && v.daily === null && v.field.mines !== first.field.mines && v.match === first.match + 1);
	rules.apply({ action: { progress: { match: v.match, cleared: v.toClear, hits: 0, ms: 1000 } }, by: "me" });
	check("CHANGE refuses what is not a choice", typeof rules.setNext({ size: "huge" }) === "string" && typeof rules.setNext({ field: "old" }) === "string");
	rules.setNext({ size: "large", onHit: "penalty", field: "daily" });
	check("CHANGE picks the next game's", JSON.stringify(rules.nextGame()) === JSON.stringify({ size: "large", onHit: "penalty", field: "daily", mode: "normal" }));
	rules.init({ seats, seed: 32, match: 2 });
	v = rules.view();
	check("…and PLAY AGAIN deals it", v.phase === "play" && v.size === "large" && v.onHit === "penalty" && v.daily !== null && v.field.mines === wireOf(dailyField(v.daily, "large")).mines);
	const fresh = R.race({ host: () => "me", now: () => t, last: () => ({ size: "medium", onHit: "out" }) });
	fresh.init({ seats, seed: 33, match: 0 });
	check("a fresh mount opens on the setup again, with the phone's last choices", fresh.view().phase === "setup" && fresh.view().size === "medium" && fresh.view().onHit === "out");
}

// ---------------------------------------------------------------------------
console.log("\nthe clock");

check("seconds", clock(4_000) === "0:04");
check("minutes", clock(754_000) === "12:34");
check("the penalty is fifteen seconds", PENALTY_MS === 15_000);

// ---------------------------------------------------------------------------
console.log("\nmodes: zen, sprint; the daily is always normal");

{
	const AM = globalThis.arcadeModes;
	const solo = [{ id: "me", bot: false }];
	const two = [{ id: "me", bot: false }, { id: "b", bot: true }];
	const play = ({ seats = solo, setup = [], start = { start: "new" }, t0 = { t: 1000 } } = {}) => {
		const rules = R.race({ host: () => "me", now: () => t0.t, random: () => 0.5 });
		rules.init({ seats, opts: {}, seed: 11, match: 0 });
		for (const a of setup) {
			const why = rules.apply({ action: a, by: "me" });
			if (why) return { rules, why };
		}
		rules.apply({ action: start, by: "me" });
		return { rules, v: rules.view(), t0 };
	};
	const clear = (rules, v, ms, extra = {}) => rules.apply({ action: { progress: { match: v.match, cleared: v.toClear, hits: 0, ms, ...extra } }, by: "me" });

	// Zen.
	{
		const { rules, v } = play({ setup: [{ mode: "zen" }, { onHit: "out" }] });
		check("zen is on the view, whatever a hit would cost", v.mode === "zen" && v.onHit === "out");
		rules.apply({ action: { progress: { match: v.match, cleared: 5, hits: 4 } }, by: "me" });
		check("zen: hits never knock you out, even with YOU'RE OUT picked", rules.view().phase === "play" && !rules.view().out.me && rules.result() === null);
		clear(rules, v, 70_000, { hits: 4 });
		const r = rules.result();
		check("zen: solved on completion, facts.mode zen, hits counted", r.solved === true && r.facts.mode === "zen" && r.seatFacts.me.hits === 4 && r.seatFacts.me.cleared === true);
		check("zen: no time kept", !("ms" in r.seatFacts.me) && r.title === "DEFUSED");
	}
	{
		const t = play({ seats: two, setup: [{ mode: "zen" }] });
		check("zen is solo only: refused at a table", typeof t.why === "string");
		const s = play({ seats: two, setup: [{ mode: "sprint" }] });
		check("sprint is offered at a table", s.v.mode === "sprint");
		check("setNext refuses zen at a table", (() => { clear(s.rules, s.v, 5000); return typeof s.rules.setNext({ mode: "zen" }) === "string"; })());
	}

	// Sprint.
	{
		const t0 = { t: 1000 };
		const { rules, v } = play({ setup: [{ mode: "sprint" }, { size: "large" }], t0 });
		check("sprint is the Small field with a 90 s limit, the pick of a size kept aside", v.mode === "sprint" && v.size === "small" && v.limit === 90_000 && v.sizePick === "large");
		t0.t += 30_000;
		check("a timeout before the host's clock agrees is refused", typeof rules.apply({ action: { timeout: v.match }, by: "me" }) === "string" && rules.view().phase === "play");
		t0.t += 70_000;
		rules.apply({ action: { timeout: v.match }, by: "me" });
		const r = rules.result();
		check("sprint times out: solved false, mode sprint", rules.view().phase === "over" && r?.solved === false && r.facts.mode === "sprint" && r.title === "TIME'S UP");
		rules.init({ seats: solo, opts: {}, seed: 12, match: 1 });
		check("PLAY AGAIN keeps the sprint and the size picked before it", rules.view().mode === "sprint" && rules.view().sizePick === "large" && rules.nextGame().size === "large");
	}
	{
		const { rules, v } = play({ setup: [{ mode: "sprint" }] });
		clear(rules, v, 60_000);
		const r = rules.result();
		check("sprint cleared in time: solved true, facts.mode sprint", r.solved === true && r.facts.mode === "sprint");
		const late = play({ setup: [{ mode: "sprint" }] });
		clear(late.rules, late.v, 120_000);
		check("a clear past the limit is a timeout", late.rules.result()?.solved === false);
	}
	{
		const t0 = { t: 0 };
		const { rules } = play({ seats: two, setup: [{ mode: "sprint" }], t0 });
		t0.t += 100_000;
		rules.apply({ action: { bot: 1 }, by: "b" });
		check("a bot's poll past the limit ends a sprint race", rules.view().phase === "over" && rules.view().winner === null);
		{
			// The arcade's outcome() (lib/stats.js) reads one slot holding every player as "drawn": nobody beat anybody.
			const r = rules.result();
			check("a sprint at a table with no winner: one slot with everybody, so nobody wins", r.kind === "ffa" && r.ranking.length === 1 && r.ranking[0].length === 2 && r.ranking[0].includes("me") && r.ranking[0].includes("b"), JSON.stringify(r.ranking));
		}
	}
	{
		const { rules, v } = play();
		clear(rules, v, 70_000);
		const r = rules.result();
		check("normal play adds no facts.mode", !("mode" in r.facts) && r.solved === true && r.seatFacts.me.ms === 70_000);
	}

	// Dailies are never in a mode.
	for (const mode of ["zen", "sprint"]) {
		const { rules, v } = play({ setup: [{ mode }, { size: "medium" }], start: { start: "daily" } });
		clear(rules, v, 70_000);
		const r = rules.result();
		check(`daily with ${mode} picked is played in normal mode at the size picked`, v.mode === "normal" && v.size === "medium" && v.daily && !("mode" in r.facts) && r.facts.daily === true && r.seatFacts.me.ms === 70_000);
	}
	{
		const fresh = R.race({ host: () => "me", now: () => 0, last: () => ({ size: "medium", onHit: "out", mode: "sprint" }) });
		fresh.init({ seats: solo, seed: 3, match: 0 });
		check("a first game takes the phone's last mode", fresh.view().mode === "sprint" && fresh.view().size === "medium");
		const tbl = R.race({ host: () => "me", now: () => 0, last: () => ({ mode: "zen" }) });
		tbl.init({ seats: two, seed: 3, match: 0 });
		check("…but never zen at a table", tbl.view().mode === "normal");
		const heir = R.race({ host: () => "me" });
		heir.restore({ snapshot: { ...fresh.snapshot() } });
		check("a restored game keeps its mode", heir.view().pick === "sprint");
		const old = fresh.snapshot();
		delete old.pick; delete old.mode; delete old.sizePick;
		const heir2 = R.race({ host: () => "me" });
		heir2.restore({ snapshot: old });
		check("a snapshot from before modes restores as normal", heir2.view().mode === "normal");
	}
}

// ---------------------------------------------------------------------------
console.log("\nthe mastery ladder (shared/modes.js)");

{
	const AM = globalThis.arcadeModes;
	const T = SIZE_IDS;
	let l = AM.readLadder(null);
	const open = (x = l) => JSON.stringify(T.map((t) => AM.isOpen(x, T, t)));
	check("a new player has Small only", open() === "[true,false,false]");
	check("the lock says what to solve", AM.lockText(AM.status(l, T)[1], (x) => SIZES[x].label) === "Solve 3 Small to unlock Medium");
	l = AM.recordSolve(AM.recordSolve(l, "small"), "small");
	check("two Small solves are not enough (2 of 3)", !AM.isOpen(l, T, "medium") && AM.status(l, T)[1].have === 2);
	l = AM.recordSolve(l, "small");
	check("the third opens Medium, and only Medium", open() === "[true,true,false]");
	l = AM.recordSolve(AM.recordSolve(AM.recordSolve(l, "medium"), "medium"), "medium");
	check("three Medium open Large", open() === "[true,true,true]");
	check("used-before: Large played earlier keeps Large and everything below open", open(AM.markUsed(AM.readLadder(null), ["large"])) === "[true,true,true]");
	check("used-before: Medium played earlier opens Medium, not Large", open(AM.markUsed(AM.readLadder(null), ["medium"])) === "[true,true,false]");
	check("unlock all opens every size and can be undone", open(AM.setAll(AM.readLadder(null), true)) === "[true,true,true]" && open(AM.setAll(AM.setAll(AM.readLadder(null), true), false)) === "[true,false,false]");
	const kept = AM.markUsed(AM.recordSolve(AM.readLadder(null), "small"), ["medium"]);
	const back = AM.readLadder(JSON.parse(JSON.stringify(kept)));
	check("a ladder survives a storage round-trip", JSON.stringify(back) === JSON.stringify(kept) && open(back) === open(kept));
	check("junk in storage reads as an empty ladder", JSON.stringify(AM.readLadder("nope")) === '{"n":{},"used":{},"all":false}');
}

console.log(failures ? `\n${failures} failing` : "\nall passing");
process.exit(failures ? 1 : 0);
