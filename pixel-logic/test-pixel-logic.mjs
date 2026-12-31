#!/usr/bin/env node
/**
 * test-pixel-logic.mjs — the line solver, the dealer, strokes, the race, the bots.
 *
 *   node pixel-logic/test-pixel-logic.mjs
 *
 * The one thing Pixel Logic must never do is deal a puzzle with two
 * answers: two players read the same clues, both fill a picture that fits,
 * and one of them is told it is wrong. So the line solver is checked against
 * trying every filling of a line, every puzzle the dealer keeps is checked to
 * be settled whole by that solver, and on 5 x 5 the answer is checked to be
 * the only one by trying every grid the row clues allow. Races are played
 * through the same managed rules the platform runs on the host (SDK v2).
 */
import { readFileSync } from "node:fs";

// The rules alone: no document, no platform.
new Function(readFileSync(new URL("./pixel-logic-rules.js", import.meta.url), "utf8"))();
const R = globalThis.pixelLogicRules;
const { SIZES, SIZE_IDS, PENALTY_MS, lines, clueOf, cluesOf, solveLine, propagate, deal, dailyPuzzle, puzzleFrom, score, applyStroke, lineDone, standings, clock, botBoard, botStep } = R;

let failures = 0;
const check = (label, ok, detail = "") => {
	console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
	if (!ok) failures++;
};
const pic = (rows) => Uint8Array.from(rows.join(""), (ch) => (ch === "#" ? 1 : 0));
const str = (a) => Array.from(a, (v) => (v === -1 ? "." : String(v))).join("");

// ---------------------------------------------------------------------------
console.log("\nthe line solver");

{
	const line = (s) => Int8Array.from(s, (ch) => (ch === "." ? -1 : Number(ch)));
	check("clues are the runs, in order", JSON.stringify(clueOf([1, 1, 0, 1, 0, 0, 1, 1, 1])) === "[2,1,3]" && JSON.stringify(clueOf([0, 0])) === "[]");
	check("a run longer than half the line fills its middle", str(solveLine(line("....."), [4])) === ".111.");
	check("a clue that fills the line fills it", str(solveLine(line("....."), [2, 2])) === "11011");
	check("an empty clue empties the line", str(solveLine(line("...."), [])) === "0000");
	check("a known fill at the edge settles the run", str(solveLine(line("1...."), [2])) === "11000");
	check("a known empty splits the space", str(solveLine(line("..0...."), [3])) === "000.11.");
	check("nothing to learn: everything stays open", str(solveLine(line("......"), [1, 1])) === "......");
	check("a contradiction is null", solveLine(line("1.1.1"), [1, 1]) === null && solveLine(line("00000"), [1]) === null && solveLine(line("1"), []) === null);
}

{
	// Against every filling of the line: for random lines, clues and partial knowledge.
	const rng = R.rngFrom(7);
	let cases = 0;
	let bad = null;
	for (let t = 0; t < 4000 && !bad; t++) {
		const n = 1 + Math.floor(rng() * 10);
		const truth = Array.from({ length: n }, () => (rng() < 0.55 ? 1 : 0));
		const clue = clueOf(truth);
		// Known cells copied from the truth, or (a fifth of the time) from noise, which may contradict.
		const noise = rng() < 0.2;
		const known = Int8Array.from({ length: n }, (_, i) => (rng() < 0.35 ? (noise ? (rng() < 0.5 ? 1 : 0) : truth[i]) : -1));
		const fits = [];
		for (let m = 0; m < 1 << n; m++) {
			const cells = Array.from({ length: n }, (_, i) => (m >> i) & 1);
			if (known.some((v, i) => v !== -1 && v !== cells[i])) continue;
			if (JSON.stringify(clueOf(cells)) !== JSON.stringify(clue)) continue;
			fits.push(cells);
		}
		const want = fits.length ? str(Array.from({ length: n }, (_, i) => (fits.every((f) => f[i]) ? 1 : fits.every((f) => !f[i]) ? 0 : -1))) : null;
		const got = solveLine(known, clue);
		cases++;
		if ((got ? str(got) : null) !== want) bad = { n, clue, known: str(known), want, got: got && str(got) };
	}
	check(`exact on every line tried, against every filling (${cases} lines up to 10 long)`, !bad, JSON.stringify(bad));
}

{
	// The grid: a picture's clues, the solver run over every line.
	const p = pic([
		"#####",
		"#...#",
		"#.#.#",
		"#...#",
		"#####",
	]);
	const r = propagate(5, cluesOf(5, p));
	check("propagate settles a picture whose lines settle it", r.solved && str(r.grid) === str(p));
	// Two diagonals: the clues allow both, so no line settles anything.
	const x = propagate(2, cluesOf(2, pic(["#.", ".#"])));
	check("…and leaves open what the clues cannot settle (two answers)", !x.solved && !x.contradiction && str(x.grid) === "....");
	const budget = propagate(15, cluesOf(15, R.drawPicture(15, R.rngFrom(3)).pic), null, { budget: 4 });
	check("a budget stops it after that many lines, with the rest still to look at", budget.work === 4 && budget.queue.length >= 26);
}

/** Every answer to a 5 x 5 puzzle's clues, by trying each row's every filling against the columns. */
function answers(n, clues, limit = Infinity) {
	const rowsOk = clues.slice(0, n).map((clue) => {
		const out = [];
		for (let m = 0; m < 1 << n; m++) {
			const cells = Array.from({ length: n }, (_, i) => (m >> i) & 1);
			if (JSON.stringify(clueOf(cells)) === JSON.stringify(clue)) out.push(cells);
		}
		return out;
	});
	const found = [];
	const grid = [];
	(function row(r) {
		if (found.length >= limit) return;
		if (r === n) {
			for (let c = 0; c < n; c++) if (JSON.stringify(clueOf(grid.map((g) => g[c]))) !== JSON.stringify(clues[n + c])) return;
			found.push(grid.flat().join(""));
			return;
		}
		for (const cells of rowsOk[r]) {
			grid.push(cells);
			row(r + 1);
			grid.pop();
		}
	})(0);
	return found;
}

{
	// The solver's proof of uniqueness, cross-checked by brute force on random 5 x 5 pictures.
	const rng = R.rngFrom(11);
	let settled = 0;
	let open = 0;
	let wrong = null;
	for (let t = 0; t < 400 && !wrong; t++) {
		const p = Uint8Array.from({ length: 25 }, () => (rng() < 0.5 ? 1 : 0));
		const clues = cluesOf(5, p);
		const r = propagate(5, clues);
		const all = answers(5, clues);
		if (r.contradiction || r.grid.some((v, i) => v !== -1 && v !== p[i])) wrong = { why: "the solver settled a cell against the picture", p: str(p) };
		else if (r.solved) {
			settled++;
			if (all.length !== 1 || all[0] !== str(p)) wrong = { why: "settled whole, but brute force found other answers", p: str(p), all };
		} else open++;
	}
	check(`a picture the solver settles whole has exactly one answer, by brute force (${settled} settled, ${open} left open, of 400)`, !wrong && settled > 50 && open > 0, JSON.stringify(wrong));
}

// ---------------------------------------------------------------------------
console.log("\nthe dealer");

const BUDGET_MS = { 5: 40, 10: 120, 15: 400 };
for (const size of SIZE_IDS) {
	const { n } = SIZES[size];
	let fair = 0;
	let slowest = 0;
	let unsettled = 0;
	let badFill = 0;
	let easy = 0;
	for (let k = 0; k < 120; k++) {
		const t0 = performance.now();
		const d = deal(size, `test:${size}:${k}`);
		slowest = Math.max(slowest, performance.now() - t0);
		if (d.fair) fair++;
		const p = puzzleFrom(d);
		if (!propagate(n, p.clues, p.given).solved) unsettled++;
		const f = [...d.pic].filter((c) => c === "1").length / (n * n);
		if (f < 0.3 || f > 0.75) badFill++;
		if (d.fair && R.giveaway(n, p.clues) > R.EASY[n]) easy++;
	}
	check(`${SIZES[size].label}: 120 deals, every one settled whole by the line solver (${fair} without a cell given)`, unsettled === 0 && fair >= 115, `${unsettled} unsettled`);
	check(`${SIZES[size].label}: each dealt within ${BUDGET_MS[size]} ms (the slowest ${slowest.toFixed(1)} ms)`, slowest < BUDGET_MS[size]);
	check(`${SIZES[size].label}: every picture between 30% and 75% filled`, badFill === 0, `${badFill}`);
	check(`${SIZES[size].label}: none gives away more than ${R.EASY[n] * 100}% of its cells line by line from blank (no big solid shape)`, easy === 0, `${easy}`);
}

{
	let one = 0;
	let wrong = null;
	for (let k = 0; k < 150 && !wrong; k++) {
		const d = deal(5, `brute:${k}`);
		const all = answers(5, cluesOf(5, puzzleFrom(d).pic));
		if (d.given === "" && (all.length !== 1 || all[0] !== d.pic)) wrong = { pic: d.pic, all };
		else one++;
	}
	check(`5×5: every puzzle dealt has exactly one answer, by brute force (${one} of 150)`, !wrong, JSON.stringify(wrong));
}

{
	const a = deal(10, "same:key");
	const b = deal(10, "same:key");
	const c = deal(10, "other:key");
	check("the same key deals the same puzzle", JSON.stringify(a) === JSON.stringify(b));
	check("another key deals another", a.pic !== c.pic);
	const d1 = dailyPuzzle("2026-12-12", 15);
	check("today's puzzle is the same on every phone (by date and size)", JSON.stringify(d1) === JSON.stringify(dailyPuzzle("2026-12-12", 15)) && d1.n === 15);
	check("…and another the next day, or at another size", d1.pic !== dailyPuzzle("2026-12-13", 15).pic && dailyPuzzle("2026-12-12", 10).n === 10);
	const s1 = deal(5, R.seedKey(42, 1, 5));
	check("a race's puzzle comes from its seed and match", JSON.stringify(s1) === JSON.stringify(deal(5, R.seedKey(42, 1, 5))) && s1.pic !== deal(5, R.seedKey(42, 2, 5)).pic);
}

{
	// Pictures that look like something: every style dealt at 10 and 15, none most of the time.
	for (const size of [10, 15]) {
		const mix = { sprite: 0, shape: 0, blobs: 0 };
		let chunky = 0;
		for (let k = 0; k < 300; k++) {
			const d = deal(size, `mix:${size}:${k}`);
			mix[d.style]++;
			if (d.style === "sprite") {
				// Drawn at half size and doubled: rows come in pairs (the last alone on 15).
				const n = d.n;
				// The dealer's repairs flip a few single cells; the rest stays in 2 x 2 blocks.
				let same = 0;
				let all = 0;
				for (let r = 0; r + 1 < n; r += 2) for (let c = 0; c < n; c++) {
					all++;
					if (d.pic[r * n + c] === d.pic[(r + 1) * n + c]) same++;
				}
				if (same / all >= 0.85) chunky++;
			}
		}
		check(`${SIZES[size].label}: the styles dealt are mixed — ${JSON.stringify(mix)} of 300 — each 20–50%`, Object.values(mix).every((x) => x >= 60 && x <= 150));
		check(`${SIZES[size].label}: a sprite is chunky pixels (doubled), not noise: rows pair up in ${chunky} of ${mix.sprite}`, chunky >= mix.sprite * 0.95);
	}
}

{
	// The fallback with nothing even passing the filters still deals a picture, never an empty one.
	const save = SIZES[10].attempts;
	SIZES[10].attempts = 0;
	const fills = [];
	for (let k = 0; k < 20; k++) fills.push([...deal(10, `fb:${k}`).pic].filter((c) => c === "1").length);
	SIZES[10].attempts = save;
	check(`the fallback's pictures are pictures: 30–75% filled (${Math.min(...fills)}–${Math.max(...fills)} of 100)`, fills.every((f) => f >= 30 && f <= 75));
}

{
	// The fallback: no attempt allowed, so the closest picture is dealt with cells given.
	const save = SIZES[10].attempts;
	SIZES[10].attempts = 0;
	const d = deal(10, "fallback:1");
	SIZES[10].attempts = save;
	const p = puzzleFrom(d);
	const givenCount = [...d.given].filter((c) => c !== ".").length;
	const settled = propagate(10, p.clues, p.given);
	check(`with no attempt to spare, a puzzle is still dealt: not fair, ${givenCount} cells given, settled whole from them`, d.fair === false && d.given.length === 100 && settled.solved && str(settled.grid) === d.pic);
	check("…its given cells agree with the picture and are not counted to fill", [...d.given].every((c, i) => c === "." || c === d.pic[i]) && p.toFill === [...d.pic].filter((c, i) => c === "1" && d.given[i] !== "1").length);
}

// ---------------------------------------------------------------------------
console.log("\nstrokes and progress");

{
	const p = puzzleFrom({ n: 5, pic: str(pic(["###..", ".....", "#.#.#", ".....", "....."])), given: "" });
	const marks = new Uint8Array(25);
	let r = applyStroke(p, marks, [0, 1, 2, 3], 1);
	check("a fill stroke from an empty cell fills every empty cell it crosses", r.target === 1 && marks.slice(0, 4).join("") === "1111" && r.slips === 1);
	let sc = score(p, marks);
	check("unlimited: a wrong fill is counted, and progress is right less wrong", sc.right === 3 && sc.wrong === 1 && sc.progress === 2 && !sc.solved);
	r = applyStroke(p, marks, [3], 1);
	check("a fill on a filled cell takes the fill off", r.target === 0 && marks[3] === 0);
	marks[5] = 2;
	r = applyStroke(p, marks, [4, 5, 6], 1);
	check("a stroke skips cells that hold the other mark, after the first", marks[4] === 1 && marks[5] === 2 && marks[6] === 1);
	r = applyStroke(p, marks, [5, 6], 2);
	check("a cross stroke from a crossed cell takes crosses off only", r.target === 0 && marks[5] === 0 && marks[6] === 1);
	r = applyStroke(p, marks, [6], 2);
	check("in unlimited, a cross replaces a fill on the cell first touched", marks[6] === 2);
	{
		const m = new Uint8Array(25);
		m[0] = m[1] = 1;
		const before = lineDone(p, m, 0);
		m[2] = 1;
		m[4] = 2;
		check("a line's clue reads done once its fills match it (crosses or not), an empty line's at once", !before && lineDone(p, m, 0) && lineDone(p, m, 1) && !lineDone(p, m, 2));
	}
	marks.fill(0);
	for (const i of [0, 1, 2, 10, 12, 14]) marks[i] = 1;
	sc = score(p, marks);
	check("solved: every cell of the picture filled, none off it (crosses not needed)", sc.solved && sc.progress === p.toFill);
}

{
	const p = puzzleFrom({ n: 5, pic: str(pic(["###..", ".....", "#.#.#", ".....", "....."])), given: "" });
	const marks = new Uint8Array(25);
	const r = applyStroke(p, marks, [0, 1, 2, 3, 4], 1, "penalty");
	check("penalty: a stroke stops at its first wrong cell, put right (crossed), a slip", r.slips === 1 && r.stoppedAt === 3 && marks.slice(0, 5).join("") === "11120");
	const r2 = applyStroke(p, marks, [10, 11], 2, "penalty");
	check("…a cross on the picture is put right (filled), a slip", r2.slips === 1 && r2.stoppedAt === 10 && marks[10] === 1 && marks[11] === 0);
	const r3 = applyStroke(p, marks, [3], 1, "penalty");
	check("…and the other mark on the cell first touched is left alone (every mark is right): no slip", r3.slips === 0 && marks[3] === 2 && r3.changed.length === 0);
	check("the penalty is ten seconds", PENALTY_MS === 10_000);
}

{
	// Given cells never change, and a stroke starts at the first cell that is not given.
	const p = puzzleFrom({ n: 5, pic: str(pic(["###..", ".....", "#.#.#", ".....", "....."])), given: "1" + ".".repeat(24) });
	const marks = new Uint8Array(25);
	applyStroke(p, marks, [0, 1, 2], 1);
	check("given cells are not touched, nor counted", marks[0] === 0 && marks[1] === 1 && p.toFill === 5 && score(p, marks).right === 2);
}

// ---------------------------------------------------------------------------
console.log("\nthe race");

/** The cells a careful phone fills: the picture's, not given. */
const fills = (v) => {
	const p = puzzleFrom(v.puzzle);
	return p.toFill;
};

{
	const rules = R.race({ host: () => "me", now: () => 1_000 });
	rules.init({ seats: [{ id: "me", bot: false }], seed: 9, match: 0 });
	let v = rules.view();
	check("a first game opens on the setup, with the defaults", v.phase === "setup" && v.size === 5 && v.mistakes === "unlimited");
	check("an unknown size is refused", typeof rules.apply({ action: { size: 7 }, by: "me" }) === "string");
	rules.apply({ action: { size: "10" }, by: "me" });
	rules.apply({ action: { start: "new" }, by: "me" });
	v = rules.view();
	check("START deals at the size picked, with a race id", v.phase === "play" && v.puzzle.n === 10 && v.puzzle.pic.length === 100 && typeof v.race === "string" && v.race.length > 6);
	check("the view carries the cells to fill", v.toFill === fills(v) && v.toFill > 0);
	check("a stale race's progress is refused", typeof rules.apply({ action: { progress: { match: v.match - 1, cells: 3, slips: 0 } }, by: "me" }) === "string");
	rules.apply({ action: { progress: { match: v.match, cells: v.toFill, slips: 0, ms: 125_400 } }, by: "me" });
	const r = rules.result();
	check("alone, the card says the time, and carries no score", r?.kind === "coop" && !("scores" in r) && r.title === "SOLVED IN 2:05", JSON.stringify(r));
	check("…with facts for the records", r.facts.size === 10 && r.facts.daily === false && r.seatFacts.me.solved === true && r.seatFacts.me.slips === 0 && r.seatFacts.me.ms === 125_400);
	check("alone, solved: the coop result says solved true, with no daily date", r.solved === true && !("dailyDate" in r.facts));
}

{
	// Alone and gone before the picture is done: failed, with how far it got; and on today's puzzle, the daily date and board.
	const rules = R.race({ host: () => "me", now: () => 0 });
	rules.init({ seats: [{ id: "me", bot: false }], seed: 1, match: 0 });
	rules.apply({ action: { start: "new" }, by: "me" });
	const v = rules.view();
	rules.apply({ action: { progress: { match: v.match, cells: 3, slips: 1 } }, by: "me" });
	rules.leave({ seat: "me" });
	const r = rules.result();
	check("alone and out before the end: coop, solved false, N% SOLVED", r?.kind === "coop" && r.solved === false && /% SOLVED$/.test(r.title), JSON.stringify(r));
	const d = R.race({ host: () => "me", now: () => 0 });
	d.init({ seats: [{ id: "me", bot: false }], seed: 1, match: 0 });
	d.apply({ action: { start: "daily" }, by: "me" });
	const dv = d.view();
	d.apply({ action: { progress: { match: dv.match, cells: dv.toFill, slips: 2, ms: 70_000 } }, by: "me" });
	const dr = d.result();
	check("a daily result: facts.daily true, facts.dailyDate the date, a board of solved, time and slips", dr.facts.daily === true && dr.facts.dailyDate === R.today(new Date(0)) && dr.solved === true && dr.facts.board.solved === true && dr.facts.board.ms === 70_000 && dr.facts.board.slips === 2, JSON.stringify(dr.facts));
}

{
	let t = 0;
	const rules = R.race({ host: () => "pA", now: () => t });
	rules.init({ seats: [{ id: "pA", bot: false }, { id: "pB", bot: false }, { id: "pC", bot: false }], seed: 3, match: 0 });
	check("only the host sets up", typeof rules.apply({ action: { mistakes: "penalty" }, by: "pB" }) === "string");
	check("only the host deals", typeof rules.apply({ action: { start: "new" }, by: "pB" }) === "string");
	rules.apply({ action: { mistakes: "penalty" }, by: "pA" });
	rules.apply({ action: { start: "daily" }, by: "pA" });
	let v = rules.view();
	check("today's puzzle is dealt as the daily, with the host's setting", v.daily === R.today(new Date(0)) && v.puzzle.pic === dailyPuzzle(v.daily, 5).pic && v.mistakes === "penalty");
	t = 5_000;
	rules.apply({ action: { progress: { match: v.match, cells: 4, slips: 2 } }, by: "pB" });
	v = rules.view();
	check("progress and slips reach the host", v.progress.pB === 4 && v.slips.pB === 2 && v.phase === "play");
	check("a phone's slips never go down", rules.apply({ action: { progress: { match: v.match, cells: 5, slips: 0 } }, by: "pB" }) == null && rules.view().slips.pB === 2);
	rules.apply({ action: { progress: { match: v.match, cells: 5, slips: 2, seq: 100 } }, by: "pB" });
	check("a report older than one taken (its seq) changes nothing", rules.apply({ action: { progress: { match: v.match, cells: 1, slips: 2, seq: 99 } }, by: "pB" }) == null && rules.view().progress.pB === 5);
	const atWas = rules.snapshot().at.pB;
	t = 5_200;
	rules.apply({ action: { progress: { match: v.match, cells: 3, slips: 3, seq: 101 } }, by: "pB" });
	check("the latest report is taken: wrong fills made later count against progress (RULES.md)", rules.view().progress.pB === 3 && rules.view().slips.pB === 3);
	check("…and a drop does not move when it got there", rules.snapshot().at.pB === atWas);
	t = 5_500;
	rules.apply({ action: { progress: { match: v.match, cells: 5, slips: 3, seq: 102 } }, by: "pB" });
	check("…a rise does", rules.view().progress.pB === 5 && rules.snapshot().at.pB === 5_500);
	t = 6_000;
	rules.apply({ action: { progress: { match: v.match, cells: 5, slips: 0 } }, by: "pC" });
	check("cells are capped at the cells to fill, and are no finish without a time", rules.apply({ action: { progress: { match: v.match, cells: 9999, slips: 0 } }, by: "pA" }) == null && rules.view().progress.pA === v.toFill && rules.view().phase === "play");
	t = 9_000;
	rules.apply({ action: { progress: { match: v.match, cells: v.toFill, slips: 0, ms: 9_000 } }, by: "pA" });
	const r = rules.result();
	check("the first to finish wins; the rest by progress, then by who got there first", rules.view().winner === "pA" && JSON.stringify(r.ranking) === '[["pA"],["pB"],["pC"]]', JSON.stringify(r?.ranking));
	check("…scored by the share solved, a free-for-all the Worker takes (kind ffa)", r.kind === "ffa" && r.scores.pA === 100 && r.scores.pB === Math.round((5 / v.toFill) * 100), JSON.stringify(r.scores));
	check("…with the slips in the facts", r.seatFacts.pB.slips === 3 && r.facts.mistakes === "penalty");
}

{
	// A friend who leaves during the setup: still a race (seated two), never "alone" (coop),
	// which the Worker refuses for this ffa game.
	const rules = R.race({ host: () => "pA", now: () => 0 });
	rules.init({ seats: [{ id: "pA", bot: false }, { id: "pB", bot: false }], seed: 5, match: 0 });
	rules.leave({ seat: "pB" });
	rules.apply({ action: { start: "new" }, by: "pA" });
	const v = rules.view();
	rules.apply({ action: { progress: { match: v.match, cells: v.toFill, slips: 0, ms: 5000 } }, by: "pA" });
	const r = rules.result();
	check("seated two, one left in the setup: the result is still a race (ffa, scored), not alone", r.kind === "ffa" && v.players.length === 1 && JSON.stringify(r.ranking) === '[["pA"]]', JSON.stringify(r));
	rules.init({ seats: [{ id: "pA", bot: false }], seed: 5, match: 1 });
	const v2 = rules.view();
	rules.apply({ action: { progress: { match: v2.match, cells: v2.toFill, slips: 0, ms: 5000 } }, by: "pA" });
	check("…and a rematch seated alone is alone again (coop, no score)", rules.result().kind === "coop" && !("scores" in rules.result()));
}

{
	// Leaving: a seat that left the party is out of the race, placed after those who stayed.
	let t = 0;
	const seats = [{ id: "pA", bot: false }, { id: "pB", bot: false }, { id: "pC", bot: false }];
	const rules = R.race({ host: () => "pA", now: () => t });
	rules.init({ seats, seed: 6, match: 0 });
	check("leave before the first deal: not in this race at all", rules.leave({ seat: "pC" }) === true && rules.view().players.join() === "pA,pB");
	rules.apply({ action: { start: "new" }, by: "pA" });
	let v = rules.view();
	t = 1000;
	rules.apply({ action: { progress: { match: v.match, cells: 7, slips: 0 } }, by: "pB" });
	check("leave: an unseated id or a second leave changes nothing", rules.leave({ seat: "nobody" }) === false);
	check("leave mid-race is taken once", rules.leave({ seat: "pB" }) === true && rules.leave({ seat: "pB" }) === false);
	v = rules.view();
	check("…shown as left, the race still on for the one left", v.left.pB === true && v.phase === "play");
	check("…whose progress is no longer taken", typeof rules.apply({ action: { progress: { match: v.match, cells: 9, slips: 0 } }, by: "pB" }) === "string");
	t = 2000;
	rules.apply({ action: { progress: { match: v.match, cells: 2, slips: 0 } }, by: "pA" });
	t = 3000;
	rules.apply({ action: { progress: { match: v.match, cells: v.toFill, slips: 0, ms: 3000 } }, by: "pA" });
	const r = rules.result();
	check("…and the leaver is placed after, though further on", JSON.stringify(r.ranking) === '[["pA"],["pB"]]' && r.seatFacts.pB.left === true, JSON.stringify(r));

	const all = R.race({ host: () => "pA", now: () => t });
	all.init({ seats, seed: 6, match: 0 });
	all.apply({ action: { start: "new" }, by: "pA" });
	for (const s of seats) all.leave({ seat: s.id });
	check("everyone gone: the race ends, nobody solved it", all.view().phase === "over" && all.result().title === "NOBODY SOLVED IT");

	const b = R.race({ host: () => "me", now: () => t });
	b.init({ seats: [{ id: "me", bot: false }, { id: "bot_2", bot: true }], seed: 8, match: 0 });
	b.apply({ action: { start: "new" }, by: "me" });
	b.leave({ seat: "bot_2" });
	check("a bot that left is not named on turn", JSON.stringify(b.turn()) === "[]");
	b.leave({ seat: "me" });
	check("…and the person leaving too ends the race, no one stalled on", b.view().phase === "over");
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
		const h = R.race({ host: () => "you", now: () => 7_000_000 });
		h.restore({ snapshot: { ...JSON.parse(JSON.stringify(snap)), takenAt: Date.now() - lag } });
		return h.snapshot().elapsed;
	};
	const e3 = heirAt(3_000);
	check("a takeover 3 s after the copy: the clock reads 33 s", Math.abs(e3 - 33_000) < 200, `${e3}`);
	const eBig = heirAt(3_600_000);
	check("an hour-old copy adds at most ten minutes", Math.abs(eBig - 630_000) < 200, `${eBig}`);
	const h = R.race({ host: () => "you", now: () => 100 });
	h.restore({ snapshot: JSON.parse(JSON.stringify(snap)) });
	check("the heir's view is the host's (the race id too)", JSON.stringify(h.view()) === JSON.stringify(a.view()));
	const v = h.view();
	h.apply({ action: { progress: { match: v.match, cells: v.toFill, slips: 0, ms: 40_000 } }, by: "you" });
	check("…and a finish reported to the heir ends it", h.view().winner === "you");
}

{
	const places = standings(["a", "b", "c", "d"], { a: 5, b: 9, c: 5, d: 5 }, { a: 300, b: 100, c: 200, d: 300 }, null, {});
	check("ties: by progress, then by who got there first; equal on both share", JSON.stringify(places) === '[["b"],["c"],["a","d"]]', JSON.stringify(places));
}

// ---------------------------------------------------------------------------
console.log("\nthe bots");

/** Run a race of bots (dealt by a host who is not racing) to its end. */
function botRace({ size = 5, bots = 3, seed = 7, people = [], botLevel } = {}) {
	let t = 0;
	const seats = [...people.map((id) => ({ id, bot: false })), ...Array.from({ length: bots }, (_, i) => ({ id: `bot_${i + 1}`, bot: true }))];
	const rules = R.race({ host: () => "host", now: () => t, random: R.rngFrom(seed) });
	rules.init({ seats, seed, match: 0, opts: botLevel ? { botLevel } : {} });
	rules.apply({ action: { size }, by: "host" });
	rules.apply({ action: { start: "new" }, by: "host" });
	const v0 = rules.view();
	const p = puzzleFrom(v0.puzzle);
	let polls = 0;
	let refused = 0;
	let backwards = 0;
	let slowest = 0;
	let badCell = 0;
	let last = { ...v0.progress };
	while (rules.view().phase === "play" && polls < 50_000) {
		t += 600 + ((polls * 37) % 500); // the platform's 0.6–1.1 s between polls
		const [who] = rules.turn();
		if (!who) break;
		const t0 = performance.now();
		const out = rules.apply({ action: rules.bot({ seat: who }), by: who });
		slowest = Math.max(slowest, performance.now() - t0);
		if (out !== undefined) refused++;
		const p2 = rules.view().progress;
		for (const id of Object.keys(p2)) if (p2[id] < (last[id] ?? 0)) backwards++;
		last = { ...p2 };
		polls++;
	}
	for (const b of Object.values(rules.snapshot().boards)) for (let i = 0; i < p.N; i++) if (b.filled[i] === "1" && !p.pic[i]) badCell++;
	return { rules, v: rules.view(), p, polls, refused, backwards, slowest, badCell, t };
}

{
	const { v, refused, backwards, rules, badCell } = botRace({ bots: 3 });
	check("bots only: the race reaches a result", v.phase === "over" && v.winner?.startsWith("bot_") && rules.result()?.ranking?.flat().length === 3, JSON.stringify(rules.result()?.ranking));
	check("a bot never makes a move the rules refuse", refused === 0, `${refused} refused`);
	check("a bot's progress never goes back, nor past the puzzle", backwards === 0 && Object.values(v.progress).every((x) => x >= 0 && x <= v.toFill));
	check("a bot only ever fills cells of the picture", badCell === 0, `${badCell} wrong`);
}

{
	// Every bot move, on many puzzles of every size: only picture cells, never one twice.
	let bad = 0;
	let moves = 0;
	for (const size of SIZE_IDS) {
		for (let k = 0; k < 12; k++) {
			const p = puzzleFrom(deal(size, `bot-cells:${size}:${k}`));
			const b = botBoard(p);
			const seen = new Set();
			for (let step = 0; step < 4000; step++) {
				const r = botStep(p, b);
				if (r.cells) {
					moves++;
					for (const i of r.at) {
						if (!p.pic[i] || seen.has(i) || p.given[i] === 1) bad++;
						seen.add(i);
					}
				}
				if (seen.size === p.toFill) break;
			}
			if (seen.size !== p.toFill) bad++;
		}
	}
	check(`a bot plays only the picture's cells, each once, to the whole picture (${moves} moves on 36 puzzles)`, bad === 0, `${bad} bad`);
}

{
	const want = { 5: [30_000, 120_000], 10: [100_000, 360_000], 15: [240_000, 900_000] };
	for (const size of SIZE_IDS) {
		const times = [];
		let slowest = 0;
		for (let k = 0; k < 4; k++) {
			const r = botRace({ size, bots: 1, seed: 20 + k });
			times.push(r.v.times.bot_1);
			slowest = Math.max(slowest, r.slowest);
		}
		const avg = times.reduce((a, b) => a + b, 0) / times.length;
		check(`${SIZES[size].label}: a bot solves at a person's pace (${clock(avg)} on average)`, avg >= want[size][0] && avg <= want[size][1], times.map(clock).join(" "));
		check(`${SIZES[size].label}: no bot poll takes over 20 ms on the host (the slowest ${slowest.toFixed(2)} ms)`, slowest < 20);
	}
}

{
	// A person and a bot: the bot finishes it.
	let t = 0;
	const rules = R.race({ host: () => "me", now: () => t });
	rules.init({ seats: [{ id: "me", bot: false }, { id: "bot_2", bot: true }], seed: 11, match: 0 });
	rules.apply({ action: { start: "new" }, by: "me" });
	check("turn() names the bot while the race is on", JSON.stringify(rules.turn()) === '["bot_2"]');
	const v = rules.view();
	rules.apply({ action: { progress: { match: v.match, cells: 2, slips: 0 } }, by: "me" });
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
	// A handover mid-race: the heir carries on, and so do its bots, from what they had worked out.
	let t = 0;
	const a = R.race({ host: () => "me", now: () => t });
	a.init({ seats: [{ id: "me", bot: false }, { id: "bot_2", bot: true }], seed: 12, match: 0 });
	a.apply({ action: { size: 10 }, by: "me" });
	a.apply({ action: { start: "new" }, by: "me" });
	for (let i = 0; i < 30; i++) {
		t += 900;
		a.apply({ action: { bot: 1 }, by: "bot_2" });
	}
	const was = a.view().progress.bot_2;
	const snap = JSON.parse(JSON.stringify(a.snapshot()));
	let t2 = 50_000;
	const b = R.race({ host: () => "me", now: () => t2 });
	b.restore({ snapshot: snap });
	check(`the heir's view is the host's (the bot ${was} cells in)`, JSON.stringify(b.view()) === JSON.stringify(a.view()) && was > 0);
	let polls = 0;
	while (b.view().phase === "play" && polls < 5000) {
		t2 += 900;
		b.apply({ action: { bot: 1 }, by: "bot_2" });
		polls++;
	}
	check("…and its bot carries on to the end", b.view().winner === "bot_2");
}

// ---------------------------------------------------------------------------
console.log("\nthe setup only the first time");

{
	const seats = [{ id: "me", bot: false }, { id: "bot_2", bot: true }];
	const rules = R.race({ host: () => "me", now: () => 0 });
	rules.init({ seats, seed: 30, match: 0 });
	rules.apply({ action: { size: 10 }, by: "me" });
	rules.apply({ action: { mistakes: "penalty" }, by: "me" });
	check("the next game cannot be picked mid-game", typeof rules.setNext({ size: 15 }) === "string");
	rules.apply({ action: { start: "daily" }, by: "me" });
	const first = rules.view();
	rules.apply({ action: { progress: { match: first.match, cells: first.toFill, slips: 0, ms: 1000 } }, by: "me" });
	check("at the end, the next game is this one's choices and a new puzzle", JSON.stringify(rules.nextGame()) === JSON.stringify({ size: 10, mistakes: "penalty", puzzle: "new" }));
	rules.init({ seats, seed: 31, match: 1 });
	let v = rules.view();
	check("PLAY AGAIN deals at once, on the same choices, a new puzzle and race", v.phase === "play" && v.size === 10 && v.mistakes === "penalty" && v.daily === null && v.puzzle.pic !== first.puzzle.pic && v.match === first.match + 1 && v.race !== first.race);
	rules.apply({ action: { progress: { match: v.match, cells: v.toFill, slips: 0, ms: 1000 } }, by: "me" });
	check("CHANGE refuses what is not a choice", typeof rules.setNext({ size: 7 }) === "string" && typeof rules.setNext({ puzzle: "old" }) === "string" && typeof rules.setNext({ mistakes: "some" }) === "string");
	rules.setNext({ size: 15, mistakes: "unlimited", puzzle: "daily" });
	check("CHANGE picks the next game's", JSON.stringify(rules.nextGame()) === JSON.stringify({ size: 15, mistakes: "unlimited", puzzle: "daily" }));
	rules.init({ seats, seed: 32, match: 2 });
	v = rules.view();
	check("…and PLAY AGAIN deals it", v.phase === "play" && v.size === 15 && v.mistakes === "unlimited" && v.daily !== null && v.puzzle.pic === dailyPuzzle(v.daily, 15).pic);
	const fresh = R.race({ host: () => "me", now: () => 0, last: () => ({ size: 15, mistakes: "penalty" }) });
	fresh.init({ seats, seed: 33, match: 0 });
	check("a fresh mount opens on the setup again, with the phone's last choices", fresh.view().phase === "setup" && fresh.view().size === 15 && fresh.view().mistakes === "penalty");
}

// ---------------------------------------------------------------------------
console.log("\nthe clock");
check("seconds", clock(4_000) === "0:04");
check("minutes", clock(754_000) === "12:34");
check("lines: rows first, then columns", JSON.stringify(lines(3)[1]) === "[3,4,5]" && JSON.stringify(lines(3)[4]) === "[1,4,7]");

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
	// The same six puzzles, one bot of each level.
	const stats = (botLevel) => {
		let time = 0;
		let slowest = 0;
		for (let k = 0; k < 6; k++) {
			const r = botRace({ size: 10, bots: 1, seed: 60 + k, botLevel });
			time += r.v.times.bot_1;
			slowest = Math.max(slowest, r.slowest);
			if (r.badCell || r.refused) time = Infinity;
		}
		return { time: time / 6, slowest };
	};
	const e = stats("easy");
	const m = stats("medium");
	const h = stats("hard");
	console.log(`  (10 x 10, mean solve time: easy ${clock(e.time)}, medium ${clock(m.time)}, hard ${clock(h.time)})`);
	check("hard solves faster than medium, medium faster than easy, none by a wrong cell", h.time < m.time && m.time < e.time && Number.isFinite(e.time));
	check(`no bot poll takes over 20 ms at any level (the slowest ${Math.max(e.slowest, m.slowest, h.slowest).toFixed(2)} ms)`, Math.max(e.slowest, m.slowest, h.slowest) < 20);
}

// ---------------------------------------------------------------------------
console.log("\nthe gallery");

{
	const { galleryEntry, galleryAdd, unpackPic, GALLERY_MAX } = R;
	const wire = deal(5, "gallery-1");
	const view = (over = {}) => ({ puzzle: { n: wire.n, pic: wire.pic, given: wire.given }, players: ["me", "bot_1"], left: {}, times: { me: 61234 }, daily: null, ...over });
	const mine = galleryEntry(view(), "me", 1_700_000_000_000);
	check("a picture the seat solved makes an entry: size, id, date, time", mine?.n === 5 && mine.ms === 61234 && mine.at === 1_700_000_000_000 && mine.id === `5:${mine.hex}`);
	check("the picture comes back from its data, cell for cell", Array.from(unpackPic(mine.hex, 5)).join("") === wire.pic);
	const big = deal(15, "gallery-2");
	const bigE = galleryEntry({ ...view(), puzzle: { n: 15, pic: big.pic, given: big.given } }, "me");
	check("a 15 x 15 (225 cells, not a multiple of 4) comes back whole too", Array.from(unpackPic(bigE.hex, 15)).join("") === big.pic);
	check("a rival's solve makes no entry for this seat", galleryEntry(view({ times: { bot_1: 5000 } }), "me") === null);
	check("a seat that is not in the race makes none", galleryEntry(view({ players: ["bot_1"] }), "me") === null && galleryEntry(view(), null) === null);
	check("a seat that left makes none, nor one that never finished", galleryEntry(view({ left: { me: true } }), "me") === null && galleryEntry(view({ times: {} }), "me") === null);
	check("a daily puzzle's entry says so", galleryEntry(view({ daily: "2026-12-31" }), "me")?.daily === "2026-12-31");
	check("a damaged puzzle makes none", galleryEntry(view({ puzzle: { n: 5, pic: "101" } }), "me") === null && galleryEntry(view({ puzzle: null }), "me") === null);

	let list = galleryAdd(undefined, mine);
	check("the first picture is the whole gallery", list.length === 1);
	check("the same picture solved again is not added twice", galleryAdd(list, { ...mine, at: mine.at + 1000 }).length === 1);
	const again = galleryAdd(list, { ...mine, at: mine.at + 1000, ms: 50000 });
	check("…it keeps its first date and its best time", again.length === 1 && again[0].at === mine.at && again[0].ms === 50000);
	check("…and a slower solve does not replace the time", galleryAdd(again, { ...mine, ms: 99999 })[0].ms === 50000);
	list = galleryAdd(list, bigE);
	check("another picture is added", list.length === 2);
	const kept = JSON.parse(JSON.stringify(list));
	check("the list survives storage (JSON round trip) and reads back the same", JSON.stringify(galleryAdd(kept, null)) === JSON.stringify(list));
	check("an entry from storage that is damaged is dropped", galleryAdd([{ nope: 1 }, null, mine], null).length === 1 && galleryAdd("junk", null).length === 0);
	let many = [];
	for (let i = 0; i < GALLERY_MAX + 5; i++) many = galleryAdd(many, { id: `5:${i}`, n: 5, hex: "0000000", at: i, ms: 1000 });
	check(`past ${GALLERY_MAX} pictures the oldest go`, many.length === GALLERY_MAX && many[0].at === 5);

	// Through the real rules: the human seat solves a race beside a bot, and the bot also solves one.
	const rules = R.race({ host: () => "me", now: () => 1_000 });
	rules.init({ seats: [{ id: "me", bot: false }, { id: "bot_1", bot: true }], seed: 7, match: 0 });
	rules.apply({ action: { start: "new" }, by: "me" });
	let rv = rules.view();
	rules.apply({ action: { progress: { match: rv.match, cells: rv.toFill, slips: 0, ms: 12345 } }, by: "me" });
	rv = rules.view();
	const e = galleryEntry(rv, "me");
	check("a race the seat solved through the rules makes its entry (and the bot's seat makes none)", e?.ms === 12345 && e.n === 5 && galleryEntry(rv, "bot_1") === null, JSON.stringify([rv.times, rv.phase]));
	const rival = R.race({ host: () => "me", now: () => 1_000 });
	rival.init({ seats: [{ id: "me", bot: false }, { id: "bot_1", bot: true }], seed: 8, match: 0 });
	rival.apply({ action: { start: "new" }, by: "me" });
	const m2 = rival.view().match;
	rival.apply({ action: { progress: { match: m2, cells: rival.view().toFill, slips: 0, ms: 9000 } }, by: "bot_1" });
	check("…and a rival that solves first leaves this seat's gallery alone", galleryEntry(rival.view(), "me") === null);
}

// ---------------------------------------------------------------------------
console.log("\nthe ghost (your best solve, raced on the daily)");

{
	const { ghostSamples, ghostAt, ghostEntry, ghostAdd, ghostFor, ghostsFrom, GHOST_SAMPLES, GHOST_MAX } = R;
	const wire = deal(5, "ghost-1");
	const view = (over = {}) => ({ puzzle: { n: wire.n, pic: wire.pic, given: wire.given }, toFill: 12, players: ["me", "bot_1"], left: {}, times: { me: 100_000 }, daily: "2026-12-31", ...over });
	// 12 cells, one every 8 s, the last at 96 s; solved at 100 s.
	const events = Array.from({ length: 12 }, (_, i) => [(i + 1) * 8000, i + 1]);
	const s = ghostSamples(events, 100_000, 12);
	check(`a solve is kept as ${GHOST_SAMPLES} samples, rising, ending at 100%`, s.length === GHOST_SAMPLES && s.at(-1) === 100 && s.every((x, i) => x >= (s[i - 1] ?? 0)) && s[0] === 0 && s[9] === 50, s.join());
	const e = ghostEntry(view(), "me", events, 5);
	check("its entry: picture id, size, daily, time, date, samples", e.n === 5 && e.daily === true && e.ms === 100_000 && e.at === 5 && e.s.length === GHOST_SAMPLES && e.id.startsWith("5:"));
	check("the whole entry is compact (under 300 bytes of JSON)", JSON.stringify(e).length < 300, JSON.stringify(e).length);
	check("for this seat only: a rival's time, a seat not racing, one that left, no recording: no ghost", ghostEntry(view({ times: { bot_1: 9000 } }), "me", events) === null && ghostEntry(view({ players: ["bot_1"] }), "me", events) === null && ghostEntry(view({ left: { me: true } }), "me", events) === null && ghostEntry(view(), "me", null) === null && ghostEntry(view(), null, events) === null);
	check("half the time in, the ghost is about where it was (interpolated), and done at its time", ghostAt({ ms: 100_000, s }, 50_000) === s[9] && ghostAt({ ms: 100_000, s }, 52_500) === (s[9] + s[10]) / 2 && ghostAt({ ms: 100_000, s }, 100_000) === 100 && ghostAt({ ms: 100_000, s }, 250_000) === 100 && ghostAt({ ms: 100_000, s }, 0) === 0 && ghostAt(null, 5) === 0);
	let map = ghostAdd(undefined, e);
	check("a daily's ghost is kept for its picture and for its size's daily", Object.keys(map).sort().join() === `d:5,p:${e.id}`);
	check("a faster solve replaces it, a slower one does not", ghostAdd(map, { ...e, ms: 80_000, at: 9 })[`d:5`].ms === 80_000 && ghostAdd(map, { ...e, ms: 120_000, at: 9 })[`d:5`].ms === 100_000);
	const solo = ghostAdd(undefined, { ...e, daily: false });
	check("a solve that was not the daily keeps its picture's ghost only", Object.keys(solo).join() === `p:${e.id}`);
	const back = ghostsFrom(JSON.parse(JSON.stringify(map)));
	check("the ghosts survive storage (JSON round trip) as they were", JSON.stringify(back) === JSON.stringify(map));
	check("damaged ghosts are dropped", Object.keys(ghostsFrom({ "d:5": { ms: 1, s: [1, 2] }, "x:1": e, "p:5:0": { ms: -1, s: e.s }, "d:10": { ms: 5, at: 1, s: e.s } })).join() === "d:10" && Object.keys(ghostsFrom("junk")).length === 0);
	const picture = { n: 5, pic: wire.pic };
	check("the daily's ghost: this picture's if played before, else this size's best", ghostFor(map, picture).ms === 100_000 && ghostFor(ghostAdd(undefined, { ...e, id: "5:0000000", at: 3 }), picture).ms === 100_000 && ghostFor(solo, picture).ms === 100_000);
	check("none with no history, none on another size", ghostFor({}, picture) === null && ghostFor(undefined, picture) === null && ghostFor(map, { n: 10, pic: "0".repeat(100) }) === null);
	let many = {};
	for (let i = 0; i < GHOST_MAX + 10; i++) many = ghostAdd(many, { ...e, id: `5:${i.toString(16).padStart(7, "0")}`, daily: false, at: i });
	check(`past ${GHOST_MAX} ghosts the oldest go`, Object.keys(many).length === GHOST_MAX);
	// A real race through the rules: the recorded solve makes a ghost for the human seat, not for the bot.
	const rules = R.race({ host: () => "me", now: () => 1_000 });
	rules.init({ seats: [{ id: "me", bot: false }, { id: "bot_1", bot: true }], seed: 7, match: 0 });
	rules.apply({ action: { start: "daily" }, by: "me" });
	let rv = rules.view();
	rules.apply({ action: { progress: { match: rv.match, cells: rv.toFill, slips: 0, ms: 64_000 } }, by: "me" });
	rv = rules.view();
	const ev = [[20_000, Math.floor(rv.toFill / 2)], [64_000, rv.toFill]];
	const ge = ghostEntry(rv, "me", ev);
	check("a daily solved through the rules makes the human seat's ghost (and not the bot's)", ge?.daily === true && ge.ms === 64_000 && ghostEntry(rv, "bot_1", ev) === null && ge.s[GHOST_SAMPLES - 1] === 100 && ge.s[8] === 50, JSON.stringify(ge));
}

// ---------------------------------------------------------------------------
console.log("\nwhat is stored (the arcade keeps 64 KB a game, the whole store, and drops a write over it)");

{
	const { galleryEntry, galleryAdd, galleryPack, validEntry, GALLERY_BYTES, GALLERY_MAX, ghostAdd, ghostFor, ghostEntry } = R;
	const wire = deal(5, "store-1");
	const e = galleryEntry({ puzzle: wire, players: ["me"], left: {}, times: { me: 61234 }, daily: "2026-12-31" }, "me", Date.UTC(2026, 11, 31, 15, 0));
	const rows = galleryPack([e]);
	check("a stored picture is a short row: [size, cells, day, ms, daily], no id, no second copy of the picture", Array.isArray(rows[0]) && rows[0].length === 5 && rows[0][0] === 5 && rows[0][1] === e.hex && rows[0][3] === 61234 && JSON.stringify(rows[0]).length < 50, JSON.stringify(rows[0]));
	const back = galleryAdd(JSON.parse(JSON.stringify(rows)), null);
	check("it reads back: the id from size and cells, the date to the day, the daily flag", back.length === 1 && back[0].id === e.id && back[0].ms === 61234 && Math.floor(back[0].at / 86_400_000) === Math.floor(e.at / 86_400_000) && !!back[0].daily);
	const big = Array.from({ length: GALLERY_MAX }, (_, i) => ({ id: "", n: 15, hex: i.toString(16).padStart(57, "a").slice(-57), at: Date.UTC(2026, 0, 1) + i * 86_400_000, ms: 1_234_567, daily: true }));
	const full = galleryPack(galleryAdd(big, null));
	check(`400 pictures of 15 x 15, the largest, take ${JSON.stringify(full).length} bytes: under the ${GALLERY_BYTES} the gallery may hold`, full.length === GALLERY_MAX && JSON.stringify(full).length <= GALLERY_BYTES, JSON.stringify(full).length);
	const heavy = Array.from({ length: GALLERY_MAX }, (_, i) => ({ n: 15, hex: i.toString(16).padStart(57, "b").slice(-57), at: Date.UTC(2026, 0, 1) + i * 86_400_000, ms: 9_999_999, daily: true }));
	check("…even with the longest times and dates (the byte trim is a guard that never has to drop at 400)", (() => { const p = galleryPack(galleryAdd(heavy, null)); return p.length === GALLERY_MAX && JSON.stringify(p).length <= GALLERY_BYTES && p.at(-1)[1] === heavy.at(-1).hex; })());
	// Damaged entries never reach the page.
	const good = { n: 5, hex: "1234567", at: Date.UTC(2026, 5, 1), ms: 5000 };
	const bad = [
		{ ...good, n: 7 }, { ...good, n: "5" }, { ...good, hex: "123456" }, { ...good, hex: "12345678" }, { ...good, hex: "123456g" }, { ...good, hex: "ABCDEFA" }, { ...good, hex: 1234567 },
		{ ...good, at: NaN }, { ...good, at: "x" }, { ...good, ms: Infinity }, { ...good, ms: undefined }, { ...good, ms: -5 },
		[5, "1234567", NaN, 5000], [5, "zz", 1, 5], [3, "0", 1, 5], [], "junk", 7, null, undefined,
	];
	check(`${bad.length} kinds of damaged entry are dropped, the good one stays`, galleryAdd([good, ...bad], null).length === 1 && galleryAdd([good, ...bad], null)[0].hex === "1234567" && bad.every((b) => !validEntry(b)), String(bad.findIndex((b) => validEntry(b))));
	check("a damaged entry cannot be added either", galleryAdd([], { ...good, hex: "zz" }).length === 0 && galleryAdd([], { ...good, n: 6 }).length === 0 && galleryAdd([], good).length === 1);
	check("every 15 x 15 / 10 x 10 / 5 x 5 entry is valid at its size", [[5, 7], [10, 25], [15, 57]].every(([n, len]) => validEntry({ n, hex: "f".repeat(len), at: 1, ms: 1 }) && !validEntry({ n, hex: "f".repeat(len + 1), at: 1, ms: 1 })));

	// The whole store, full: gallery, the sheet in progress, bests, dailies, ghosts.
	const ghosts = {};
	for (let i = 0; i < R.GHOST_MAX; i++) {
		const pic = deal([5, 10, 15][i % 3], `ghost-store-${i}`);
		const ge = ghostEntry({ puzzle: pic, toFill: 50, players: ["me"], left: {}, times: { me: 100_000 + i }, daily: "2026-12-31" }, "me", Array.from({ length: 48 }, (_, k) => [k * 2000, k]), Date.UTC(2026, 11, 1) + i * 86_400_000);
		Object.assign(ghosts, ghostAdd(ghosts, { ...ge, daily: i % 2 === 0 }));
	}
	const store = {
		gallery: full,
		current: { key: "abcdefghijklmabcdefghijklm:15:" + "1".repeat(8), marks: "2".repeat(225), slips: 3, elapsed: 600000, lockLeft: 0, doneMs: null, ev: Array.from({ length: 48 }, (_, k) => [k * 12345, k * 4]), savedAt: Date.now() },
		best: { 5: 12345, 10: 123456, 15: 1234567 },
		daily: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`2026-12-${String(i).padStart(2, "0")}:15`, 1234567])),
		ghosts,
		size: 15,
		mistakes: "penalty",
	};
	const bytes = JSON.stringify(store).length;
	check(`a full store (400 pictures, the sheet, bests, 60 dailies, ${Object.keys(ghosts).length} ghosts) is ${(bytes / 1024).toFixed(1)} KB: under 60 KB`, bytes < 60_000, `${bytes} bytes: ${Object.entries(store).map(([k, v]) => `${k} ${JSON.stringify(v).length}`).join(", ")}`);
	// The ghost for the daily: this picture's, else the size's, named as such.
	const here = deal(5, "ghost-same");
	const ge = ghostEntry({ puzzle: here, toFill: 12, players: ["me"], left: {}, times: { me: 90_000 }, daily: "2026-12-30" }, "me", [[10_000, 6], [90_000, 12]], 5);
	const gm = ghostAdd(undefined, ge);
	const same = ghostFor(gm, here);
	const elsewhere = ghostFor(gm, deal(5, "ghost-other"));
	check("the daily's ghost on the same picture is that picture's best, said so", same?.same === true && same.ms === 90_000);
	check("on another picture of the size it is the size's daily best, and says it is not this picture", elsewhere?.same === false && elsewhere.n === 5 && elsewhere.ms === 90_000);
	check("a non-daily solve leaves no size ghost to stand in for a picture", ghostFor(ghostAdd(undefined, { ...ge, daily: false }), deal(5, "ghost-other")) === null);
}

console.log(failures ? `\n${failures} failing` : "\nall passing");
process.exit(failures ? 1 : 0);
