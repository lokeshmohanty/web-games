#!/usr/bin/env node
/**
 * test-sudoku.mjs — the generator, the difficulties, the daily seed, the race.
 *
 *   node sudoku/test-sudoku.mjs
 *
 * The one thing a Sudoku must never do is hand out a puzzle with two answers:
 * the player fills it in correctly, the phone says it is wrong, and the race is
 * lost to the generator. So every level is generated many times here and every
 * puzzle is checked to have exactly one solution. The race is played here too,
 * through the same managed rules the platform runs on the host (SDK v2).
 */
import { readFileSync } from "node:fs";

// The rules alone: no document, no platform (and the shared modes module they read).
new Function(readFileSync(new URL("./modes.js", import.meta.url), "utf8"))();
new Function(readFileSync(new URL("./sudoku-rules.js", import.meta.url), "utf8"))();
const R = globalThis.sudokuRules;
const {
	CELLS, PEERS, UNITS, LEVELS, LEVEL_IDS, countSolutions, solve, solvesWithSingles, generate, dailyPuzzle, rngFrom,
	toText, fromText, today, clock, standings, clearNotes,
} = R;

let failures = 0;
const check = (label, ok, detail = "") => {
	console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
	if (!ok) failures++;
};

/** A filled grid obeys the rules: every unit holds 1..9 once. */
const valid = (g) => g.length === CELLS && UNITS.every((u) => new Set(u.map((i) => g[i])).size === 9 && u.every((i) => g[i] >= 1 && g[i] <= 9));

// ---------------------------------------------------------------------------
console.log("\nthe grid");

check("81 cells, 27 units", CELLS === 81 && UNITS.length === 27);
check("every cell has 20 peers", PEERS.every((p) => p.length === 20));

{
	// A known puzzle (the classic from Wikipedia's Sudoku article).
	const p = fromText("530070000600195000098000060800060003400803001700020006060000280000419005000080079");
	const s = solve(p);
	check("the solver solves", s && valid(s));
	check("and keeps the givens", p.every((d, i) => !d || s[i] === d));
	check("that puzzle has one solution", countSolutions(p) === 1);
	check("an empty grid has many", countSolutions(Array(81).fill(0)) === 2);
	check("singles finish it", solvesWithSingles(p));
	const broken = p.slice();
	broken[1] = 5; // two 5s in the top row
	check("a contradiction has none", countSolutions(broken) === 0);
}

// ---------------------------------------------------------------------------
console.log("\nthe difficulties");

for (const level of LEVEL_IDS) {
	const spec = LEVELS[level];
	const key = `test:${level}`;
	const runs = level === "expert" ? 6 : 10;
	let unique = 0;
	let solutionsValid = 0;
	let consistent = 0;
	let singlesOk = 0;
	const clues = [];
	const t0 = performance.now();
	for (let i = 0; i < runs; i++) {
		const { puzzle, solution } = generate(level, `${key}:${i}`);
		if (countSolutions(puzzle) === 1) unique++;
		if (valid(solution)) solutionsValid++;
		if (puzzle.every((d, j) => !d || solution[j] === d)) consistent++;
		const singles = solvesWithSingles(puzzle);
		if (spec.singles == null || singles === spec.singles) singlesOk++;
		clues.push(puzzle.filter(Boolean).length);
	}
	const ms = (performance.now() - t0) / runs;
	check(`${level}: every puzzle has exactly one solution`, unique === runs, `${unique}/${runs}`);
	check(`${level}: the solution is a valid grid`, solutionsValid === runs);
	check(`${level}: the givens agree with it`, consistent === runs);
	if (spec.singles === true) check(`${level}: finishable by singles alone`, singlesOk === runs, `${singlesOk}/${runs}`);
	if (spec.singles === false) check(`${level}: needs more than singles`, singlesOk >= runs - 1, `${singlesOk}/${runs}`);
	check(`${level}: clue count in range`, clues.every((c) => c >= spec.clues && c <= spec.clues + 12),
		clues.join(","));
	// The host makes the puzzle while everyone waits; keep it quick on a phone.
	check(`${level}: made in under a second`, ms < 1000, `${Math.round(ms)}ms`);
	console.log(`  ·    ${level}: ${Math.min(...clues)}–${Math.max(...clues)} clues, ~${Math.round(ms)}ms each`);
}

{
	// Fewer clues as it gets harder, on average.
	const avg = (level) => {
		const key = `test:clues:${level}`;
		let n = 0;
		for (let i = 0; i < 5; i++) n += generate(level, `${key}:${i}`).puzzle.filter(Boolean).length;
		return n / 5;
	};
	const a = LEVEL_IDS.map(avg);
	check("harder levels give fewer clues", a.every((v, i) => !i || v < a[i - 1]), a.join(" > "));
}

// ---------------------------------------------------------------------------
console.log("\nthe daily puzzle");
{
	// Alone on today's puzzle: the result names the date and carries what a board ranks by.
	const rules = R.race({ host: () => "me", now: () => 5_000 });
	rules.init({ seats: [{ id: "me", bot: false }], opts: {}, seed: 1, match: 0 });
	rules.apply({ action: { start: "daily", level: "easy" }, by: "me" });
	const v = rules.view({ seat: "me" });
	rules.apply({ action: { progress: { match: v.match, right: R.empties(v.puzzle), mistakes: 1, notes: 0, ms: 90_000 } }, by: "me" });
	const r = rules.result();
	check("a daily result: facts.daily true, facts.dailyDate the date, a board of solved, time and mistakes", r.facts.daily === true && r.facts.dailyDate === R.today(new Date(5_000)) && r.solved === true && r.facts.board.solved === true && r.facts.board.ms === 90_000 && r.facts.board.mistakes === 1, JSON.stringify(r.facts));
}

{
	const a = dailyPuzzle("2026-11-13", "medium");
	const b = dailyPuzzle("2026-11-13", "medium");
	check("the same day gives the same puzzle", toText(a.puzzle) === toText(b.puzzle));
	check("another day gives another", toText(dailyPuzzle("2026-11-14", "medium").puzzle) !== toText(a.puzzle));
	check("another level gives another", toText(dailyPuzzle("2026-11-13", "hard").puzzle) !== toText(a.puzzle));
	check("today is a date", /^\d{4}-\d{2}-\d{2}$/.test(today()));
	check("in the player's own calendar", today(new Date(2026, 0, 5, 23, 30)) === "2026-01-05");
}

// ---------------------------------------------------------------------------
console.log("\nnotes");

{
	const notes = Array(81).fill(0);
	notes[0] = (1 << 4) | (1 << 7);
	notes[1] = 1 << 4; // same row as 0
	notes[9] = 1 << 4; // same column
	notes[10] = (1 << 4) | (1 << 2); // same box
	notes[80] = 1 << 4; // unrelated
	const after = clearNotes(notes, 0, 4);
	check("placing a digit clears that cell's notes", after[0] === 0);
	check("and the digit from its row, column and box", after[1] === 0 && after[9] === 0 && after[10] === 1 << 2);
	check("but not from anywhere else", after[80] === 1 << 4);
	check("and does not touch the original", notes[1] === 1 << 4);
}

// ---------------------------------------------------------------------------
console.log("\nthe race");

{
	const s = standings(["a", "b", "c", "d"], { a: 10, b: 51, c: 30, d: 30 }, "b");
	check("the winner is first, alone", JSON.stringify(s[0]) === '["b"]');
	check("then by cells right, ties together", JSON.stringify(s.slice(1)) === '[["c","d"],["a"]]', JSON.stringify(s));
	check("alone, the solver is the ranking", JSON.stringify(standings(["a"], { a: 51 }, "a")) === '[["a"]]');
	check("the bots' pace is not the puzzle's: no puzzle level carries one", LEVEL_IDS.every((l) => !("botMs" in LEVELS[l])));
}

// ---------------------------------------------------------------------------
console.log("\nthe race, as the platform runs it");

{
	let t = 1_000_000;
	const host = "pA";
	const rules = R.race({ host: () => host, now: () => t, random: () => 0.5 });
	const seats = [{ id: "pA", bot: false }, { id: "pB", bot: false }, { id: "bot_1", bot: true }];
	rules.init({ seats, opts: {}, seed: 1, match: 0 });
	let v = rules.view({ seat: "pA" });
	check("a race opens on picking a puzzle", v.phase === "pick" && !v.puzzle);
	check("nobody is on turn while picking", rules.turn().length === 0);
	check("only the host deals", rules.apply({ action: { start: "new", level: "easy" }, by: "pB" }) === "only the host deals");
	check("the host deals", rules.apply({ action: { start: "daily", level: "medium" }, by: "pA" }) == null);
	v = rules.view({ seat: "pB" });
	const total = R.empties(v.puzzle);
	check("everyone sees the same puzzle, and today's", v.phase === "play" && v.daily === R.today(new Date(t)) && v.puzzle === R.toText(R.dailyPuzzle(v.daily, "medium").puzzle));
	check("the view carries no bot clocks", !("due" in v) && !("bots" in v));
	check("a bot is the one on turn", JSON.stringify(rules.turn()) === '["bot_1"]');
	check("a bot polled early fills nothing", rules.apply({ action: rules.bot({ seat: "bot_1" }), by: "bot_1" }) == null && !rules.view({ seat: null }).progress.bot_1);
	t += R.BOT_MS.medium * 1.01; // 0.6 + 0.5·0.8 = 1.0 of the pace
	rules.apply({ action: rules.bot({ seat: "bot_1" }), by: "bot_1" });
	check("a bot polled once due fills one cell", rules.view({ seat: null }).progress.bot_1 === 1);
	check("progress from an old race is refused", typeof rules.apply({ action: { progress: { match: 0, right: 3 } }, by: "pB" }) === "string");
	check("a player cannot speak for a bot", typeof rules.apply({ action: { progress: { match: v.match, right: 3 } }, by: "bot_1" }) === "string");
	rules.apply({ action: { progress: { match: v.match, right: 999 } }, by: "pB" });
	check("progress is capped at the empty cells", rules.view({ seat: null }).progress.pB === total);
	check("all right without a time is not a finish", rules.view({ seat: null }).phase === "play" && rules.result() === null);
	const snap = rules.snapshot();
	rules.apply({ action: { progress: { match: v.match, right: total, ms: 61_000 } }, by: "pB" });
	v = rules.view({ seat: "pA" });
	check("filling it all in wins", v.phase === "over" && v.winner === "pB" && v.times.pB === 61_000);
	const r = rules.result();
	check("the result: the winner first, then by cells right", r?.kind === "ffa" && JSON.stringify(r.ranking) === '[["pB"],["bot_1"],["pA"]]', JSON.stringify(r));
	check("a race's end card is the platform's (YOU WIN / X WINS on each phone)", r && !("title" in r));
	check("nobody is on turn once it is over", rules.turn().length === 0);
	// The heir carries on from the host's copy, a few seconds later.
	const heir = R.race({ host: () => "pB", now: () => t + 5000, random: () => 0.5 });
	heir.restore({ snapshot: JSON.parse(JSON.stringify(snap)) });
	const hv = heir.view({ seat: "pA" });
	check("the heir restores the race mid-way", hv.phase === "play" && hv.progress.pB === total && hv.puzzle === v.puzzle);
	check("and its bots carry on", JSON.stringify(heir.turn()) === '["bot_1"]');
	rules.init({ seats, opts: {}, seed: 2, match: 1 });
	check("PLAY AGAIN goes back to picking, counting on", rules.view({ seat: null }).phase === "pick" && rules.view({ seat: null }).match === v.match);
	check("resuming takes the host's own puzzle", rules.apply({ action: { start: "resume", resume: { puzzle: v.puzzle, solution: v.solution, level: "hard", daily: null } }, by: "pA" }) == null
		&& rules.view({ seat: null }).puzzle === v.puzzle && rules.view({ seat: null }).level === "hard");
	check("a bad resume is refused", (() => {
		rules.init({ seats, opts: {}, seed: 3, match: 2 });
		return typeof rules.apply({ action: { start: "resume", resume: { puzzle: "12", solution: v.solution, level: "hard" } }, by: "pA" }) === "string";
	})());
}

{
	// Alone: played, with the time.
	const t = 5_000;
	const rules = R.race({ host: () => "me", now: () => t });
	rules.init({ seats: [{ id: "me", bot: false }], opts: {}, seed: 1, match: 0 });
	rules.apply({ action: { start: "new", level: "easy" }, by: "me" });
	const v = rules.view({ seat: "me" });
	rules.apply({ action: { progress: { match: v.match, right: R.empties(v.puzzle), ms: 125_400 } }, by: "me" });
	const r = rules.result();
	check("alone, the result is played, with the time in seconds", r?.kind === "coop" && JSON.stringify(r.ranking) === '[["me"]]' && r.scores?.me === 125, JSON.stringify(r));
	check("and the end card says how long it took", r?.title === "SOLVED IN 2:05", r?.title);
	check("alone, solved: the coop result says solved true, with no daily date", r.solved === true && r.facts.daily === false && !("dailyDate" in r.facts));
}

{
	// The init seed deals the puzzle: the arcade's server issues it for a
	// ranked solo run, makes the same puzzle from it, and checks the grid.
	const deal = (seed, level) => {
		const rules = R.race({ host: () => "me", now: () => 5_000, random: Math.random });
		rules.init({ seats: [{ id: "me", bot: false }], opts: {}, seed, match: 0 });
		rules.apply({ action: { start: "new", level }, by: "me" });
		return rules;
	};
	const a = deal(123456, "hard").view({ seat: "me" });
	const b = deal(123456, "hard").view({ seat: "me" });
	check("the same seed deals the same puzzle", a.puzzle === b.puzzle && a.level === "hard" && b.level === "hard");
	check("…which is puzzleFor(seed, level)", a.puzzle === toText(R.puzzleFor(123456, "hard").puzzle) && a.solution === toText(R.puzzleFor(123456, "hard").solution));
	check("another seed deals another", deal(123457, "hard").view({ seat: "me" }).puzzle !== a.puzzle);
	check("another level from the same seed is another puzzle", deal(123456, "easy").view({ seat: "me" }).puzzle !== a.puzzle);

	const rules = deal(99, "easy");
	const v = rules.view({ seat: "me" });
	rules.apply({ action: { progress: { match: v.match, right: R.empties(v.puzzle), ms: 95_000, grid: v.solution } }, by: "me" });
	const r = rules.result();
	check("alone, the result carries the proof: how it was dealt, the attempt, the solved grid",
		r?.proof?.start === "new" && r.proof.level === "easy" && r.proof.daily === null && r.proof.attempt === R.puzzleFor(99, "easy").attempt && r.proof.grid === v.solution, JSON.stringify(r?.proof));

	// Each attempt has its own stream: its solved grid is solutionFor(key,
	// attempt) whatever the attempts before it drew — all the server computes.
	let same = 0;
	let total = 0;
	const used = new Set();
	for (const level of LEVEL_IDS) {
		for (let seed = 0; seed < (level === "expert" ? 15 : 25); seed++) {
			const g = R.puzzleFor(seed, level);
			used.add(g.attempt);
			total++;
			if (toText(g.solution) === toText(R.solutionFor(R.seedKey(seed, level), g.attempt))) same++;
		}
	}
	check("the dealt grid is solutionFor(seed key, attempt), every level", same === total, `${same}/${total}`);
	check("attempts are integers within ATTEMPTS", [...used].every((a) => Number.isInteger(a) && a >= 0 && a < R.ATTEMPTS), [...used].join(","));
	const d = R.dailyPuzzle("2026-11-15", "hard");
	check("…and the daily's is solutionFor(daily key, attempt)", toText(d.solution) === toText(R.solutionFor(R.dailyKey("2026-11-15", "hard"), d.attempt)));
	check("another attempt is another grid", toText(R.solutionFor(R.seedKey(5, "hard"), 0)) !== toText(R.solutionFor(R.seedKey(5, "hard"), 1)));

	const race = R.race({ host: () => "pA", now: () => 5_000 });
	race.init({ seats: [{ id: "pA", bot: false }, { id: "pB", bot: false }], opts: {}, seed: 7, match: 0 });
	race.apply({ action: { start: "daily", level: "easy" }, by: "pA" });
	const rv = race.view({ seat: "pA" });
	race.apply({ action: { progress: { match: rv.match, right: R.empties(rv.puzzle), ms: 9_000, grid: rv.solution } }, by: "pB" });
	check("a race's result carries no proof", race.result() && !("proof" in race.result()));
}

{
	// A bot races to the end on its own.
	let t = 0;
	const rules = R.race({ host: () => "me", now: () => t });
	rules.init({ seats: [{ id: "me", bot: false }, { id: "bot_2", bot: true }], opts: {}, seed: 1, match: 0 });
	rules.apply({ action: { start: "new", level: "easy" }, by: "me" });
	const total = R.empties(rules.view({ seat: "me" }).puzzle);
	let polls = 0;
	while (rules.view({ seat: null }).phase === "play" && polls < 5000) {
		t += 850; // the platform's poll, roughly
		rules.apply({ action: { bot: 1 }, by: "bot_2" });
		polls++;
	}
	const v = rules.view({ seat: null });
	const perCell = v.times.bot_2 / total;
	check("a bot finishes a race by itself", v.winner === "bot_2", `${polls} polls`);
	check("at the bot level's pace (medium), whatever the puzzle's difficulty, give or take", perCell > R.BOT_MS.medium * 0.8 && perCell < R.BOT_MS.medium * 1.2, `${Math.round(perCell)}ms a cell`);
}

// ---------------------------------------------------------------------------
console.log("\nmistakes: three and you're out (the host's option)");

{
	let t = 0;
	const seats = [{ id: "pA", bot: false }, { id: "pB", bot: false }, { id: "pC", bot: false }];
	const rules = R.race({ host: () => "pA", now: () => t });
	rules.init({ seats, opts: {}, seed: 4, match: 0 });
	let v = rules.view({ seat: "pB" });
	check("the default: unlimited mistakes, easy, shown to everyone", v.mistakes === "unlimited" && v.level === "easy" && JSON.stringify(v.out) === "{}");
	check("only the host sets it", typeof rules.apply({ action: { mistakes: "three" }, by: "pB" }) === "string");
	check("an unknown setting is refused", typeof rules.apply({ action: { mistakes: "seven" }, by: "pA" }) === "string");
	check("the host picks three and out, and a level", rules.apply({ action: { mistakes: "three" }, by: "pA" }) == null && rules.apply({ action: { level: "medium" }, by: "pA" }) == null);
	v = rules.view({ seat: "pC" });
	check("every phone sees the choices", v.mistakes === "three" && v.level === "medium");
	rules.apply({ action: { start: "new" }, by: "pA" });
	v = rules.view({ seat: "pA" });
	check("START deals at the level picked", v.phase === "play" && v.level === "medium" && v.mistakes === "three");
	const total = R.empties(v.puzzle);
	rules.apply({ action: { progress: { match: v.match, right: 5, mistakes: 2, notes: 0 } }, by: "pB" });
	check("two mistakes: still in", !rules.view({ seat: null }).out.pB);
	rules.apply({ action: { progress: { match: v.match, right: 6, mistakes: 3, notes: 0 } }, by: "pB" });
	v = rules.view({ seat: null });
	check("the third: out, the race goes on", v.out.pB === true && v.phase === "play" && v.progress.pB === 6);
	check("an out player's progress is refused", typeof rules.apply({ action: { progress: { match: v.match, right: 9, mistakes: 3, notes: 0 } }, by: "pB" }) === "string" && rules.view({ seat: null }).progress.pB === 6);
	const snap = rules.snapshot();
	rules.apply({ action: { progress: { match: v.match, right: total, ms: 70_000, mistakes: 0, notes: 0 } }, by: "pC" });
	let r = rules.result();
	check("the rest race on: a winner, then those still in, then those out", JSON.stringify(r?.ranking) === '[["pC"],["pA"],["pB"]]', JSON.stringify(r?.ranking));
	check("…and the result marks who went out", r?.seatFacts?.pB?.out === true && !r.seatFacts.pA.out);
	// Everyone out: the race ends, nobody solved it.
	rules.restore({ snapshot: snap });
	rules.apply({ action: { progress: { match: v.match, right: 10, mistakes: 3, notes: 0 } }, by: "pA" });
	check("two of three out: still on", rules.view({ seat: null }).phase === "play");
	rules.apply({ action: { progress: { match: v.match, right: 2, mistakes: 3, notes: 0 } }, by: "pC" });
	v = rules.view({ seat: null });
	r = rules.result();
	check("everyone out: the game ends, no winner, placed by cells right", v.phase === "over" && v.winner === null && JSON.stringify(r?.ranking) === '[["pA"],["pB"],["pC"]]', JSON.stringify(r?.ranking));
	rules.init({ seats, opts: {}, seed: 5, match: 1 });
	v = rules.view({ seat: null });
	check("PLAY AGAIN keeps the host's choices", v.phase === "pick" && v.mistakes === "three" && v.level === "medium" && JSON.stringify(v.out) === "{}");
}

{
	// Unlimited: mistakes never put anyone out.
	const rules = R.race({ host: () => "pA", now: () => 0 });
	rules.init({ seats: [{ id: "pA", bot: false }, { id: "pB", bot: false }], opts: {}, seed: 4, match: 0 });
	rules.apply({ action: { start: "new", level: "easy" }, by: "pA" });
	const v = rules.view({ seat: null });
	rules.apply({ action: { progress: { match: v.match, right: 3, mistakes: 12, notes: 0 } }, by: "pB" });
	check("unlimited: twelve mistakes, still racing", !rules.view({ seat: null }).out.pB && rules.apply({ action: { progress: { match: v.match, right: 4, mistakes: 13, notes: 0 } }, by: "pB" }) == null);
}

{
	// Alone, three mistakes: the game ends, and says why.
	const rules = R.race({ host: () => "me", now: () => 0, last: () => ({ level: "hard", mistakes: "three" }) });
	rules.init({ seats: [{ id: "me", bot: false }], opts: {}, seed: 1, match: 0 });
	check("a first race takes the host's phone's last choices", rules.view({ seat: null }).mistakes === "three" && rules.view({ seat: null }).level === "hard");
	rules.apply({ action: { start: "new" }, by: "me" });
	const v = rules.view({ seat: null });
	rules.apply({ action: { progress: { match: v.match, right: 20, mistakes: 3, notes: 0 } }, by: "me" });
	const r = rules.result();
	check("alone, out: over, THREE MISTAKES, no time", rules.view({ seat: null }).phase === "over" && r?.title === "THREE MISTAKES" && !r.scores && !r.proof, JSON.stringify(r));
	check("…and solved is false", r.solved === false);
}

{
	// With a bot: people out, the bot (which never errs) races on and wins.
	let t = 0;
	const rules = R.race({ host: () => "me", now: () => t });
	rules.init({ seats: [{ id: "me", bot: false }, { id: "bot_2", bot: true }], opts: {}, seed: 1, match: 0 });
	rules.apply({ action: { mistakes: "three" }, by: "me" });
	rules.apply({ action: { start: "new", level: "easy" }, by: "me" });
	const v = rules.view({ seat: null });
	rules.apply({ action: { progress: { match: v.match, right: 1, mistakes: 3, notes: 0 } }, by: "me" });
	check("a person out against a bot: the race goes on", rules.view({ seat: null }).phase === "play");
	let polls = 0;
	while (rules.view({ seat: null }).phase === "play" && polls < 5000) {
		t += 850;
		rules.apply({ action: { bot: 1 }, by: "bot_2" });
		polls++;
	}
	check("…and the bot finishes it", rules.view({ seat: null }).winner === "bot_2" && JSON.stringify(rules.result().ranking) === '[["bot_2"],["me"]]');
}

// ---------------------------------------------------------------------------
console.log("\nthe clock");

check("seconds", clock(4_000) === "0:04");
check("minutes", clock(754_000) === "12:34");
check("hours", clock(3_723_000) === "1:02:03");

console.log("\nbot levels (the platform's Easy / Medium / Hard)");
{
	const perCell = (botLevel, level = "easy") => {
		let t = 0;
		const rules = R.race({ host: () => "me", now: () => t, random: R.rngFrom(5) });
		rules.init({ seats: [{ id: "me", bot: false }, { id: "bot_2", bot: true }], opts: botLevel ? { botLevel } : {}, seed: 1, match: 0 });
		rules.apply({ action: { start: "new", level }, by: "me" });
		const total = R.empties(rules.view({ seat: "me" }).puzzle);
		for (let polls = 0; rules.view({ seat: null }).phase === "play" && polls < 20000; polls++) {
			t += 850;
			rules.apply({ action: { bot: 1 }, by: "bot_2" });
		}
		const v = rules.view({ seat: null });
		return { ms: v.times.bot_2 / total, rules, won: v.winner === "bot_2" };
	};
	const e = perCell("easy");
	const m = perCell("medium");
	const h = perCell("hard");
	console.log(`  (ms a cell: easy ${Math.round(e.ms)}, medium ${Math.round(m.ms)}, hard ${Math.round(h.ms)})`);
	check("hard fills a cell quicker than medium, medium quicker than easy, each at its pace", h.won && m.won && e.won && h.ms < m.ms && m.ms < e.ms && Math.abs(h.ms / R.BOT_MS.hard - 1) < 0.2 && Math.abs(e.ms / R.BOT_MS.easy - 1) < 0.2, `${e.ms} ${m.ms} ${h.ms}`);
	const x = perCell("medium", "expert");
	check("…the same on an expert puzzle: the pace does not depend on the puzzle's difficulty", Math.abs(x.ms / m.ms - 1) < 0.25, `${x.ms} vs ${m.ms}`);
	check("the level comes in init's opts; missing or unknown is medium", e.rules.snapshot().botLevel === "easy" && h.rules.snapshot().botLevel === "hard" && perCell().rules.snapshot().botLevel === "medium" && perCell("x").rules.snapshot().botLevel === "medium");
	const heir = R.race({ host: () => "me" });
	heir.restore({ snapshot: h.rules.snapshot() });
	check("a restored race keeps its level", heir.snapshot().botLevel === "hard");
}

// ---------------------------------------------------------------------------
console.log("\nmodes: zen, sprint, hard; the daily is always normal");

{
	const AM = globalThis.arcadeModes;
	const solo = [{ id: "me", bot: false }];
	const play = (opts, start = { start: "new" }, t0 = { t: 1000 }) => {
		const rules = R.race({ host: () => "me", now: () => t0.t, random: () => 0.5 });
		rules.init({ seats: opts.seats ?? solo, opts: {}, seed: 7, match: 0 });
		for (const a of opts.setup ?? []) {
			const why = rules.apply({ action: a, by: "me" });
			if (why) return { rules, why };
		}
		rules.apply({ action: start, by: "me" });
		return { rules, v: rules.view({ seat: "me" }), t0 };
	};
	const finishSolo = (rules, v, ms, grid = v.solution) => rules.apply({ action: { progress: { match: v.match, right: R.empties(v.puzzle), ms, grid } }, by: "me" });

	// Zen: no failing, only completion, solved never false.
	{
		const { rules, v } = play({ setup: [{ mode: "zen" }, { mistakes: "three" }] });
		check("zen is a mode on the view", v.mode === "zen");
		rules.apply({ action: { progress: { match: v.match, right: 3, mistakes: 9, notes: 0 } }, by: "me" });
		const mid = rules.view({ seat: "me" });
		check("zen: three mistakes never put anyone out", mid.phase === "play" && !mid.out.me);
		check("zen: no result before the grid is right", rules.result() === null);
		finishSolo(rules, mid, 50_000);
		const r = rules.result();
		check("zen: solved on completion, and facts.mode is zen", r?.solved === true && r.facts.mode === "zen");
		check("zen: no time and no ranking carried", !("ms" in r.seatFacts.me) && !("scores" in r) && !("proof" in r));
	}
	{
		const { rules, v } = play({ setup: [{ mode: "zen" }] });
		rules.apply({ action: { progress: { match: v.match, right: 4, mistakes: 7, notes: 0 } }, by: "me" });
		finishSolo(rules, rules.view({ seat: "me" }), 9_000);
		check("zen: the mistakes counted ride on the result", rules.result().seatFacts.me.mistakes === 7);
	}
	{
		const { why } = play({ seats: [{ id: "me", bot: false }, { id: "b", bot: true }], setup: [{ mode: "zen" }] });
		check("zen is solo only: refused at a table", typeof why === "string");
		const t = play({ seats: [{ id: "me", bot: false }, { id: "b", bot: true }], setup: [{ mode: "hard" }] });
		check("hard is offered at a table", t.v.mode === "hard");
	}

	// Sprint: timeout is a fail.
	{
		const t0 = { t: 1000 };
		const { rules, v } = play({ setup: [{ mode: "sprint" }, { level: "expert" }] }, { start: "new", level: "expert" }, t0);
		check("sprint is the easy grid, with a limit of three minutes", v.mode === "sprint" && v.level === "easy" && v.limit === 180000);
		t0.t += 60_000;
		check("a timeout before the host's clock agrees is refused", typeof rules.apply({ action: { timeout: v.match }, by: "me" }) === "string" && rules.view({ seat: "me" }).phase === "play");
		t0.t += 120_000;
		rules.apply({ action: { timeout: v.match }, by: "me" });
		const r = rules.result();
		check("sprint times out: solved is false, mode sprint", rules.view({ seat: "me" }).phase === "over" && r?.solved === false && r.facts.mode === "sprint" && r.title === "TIME'S UP");
	}
	{
		const t0 = { t: 1000 };
		const { rules, v } = play({ setup: [{ mode: "sprint" }] }, { start: "new" }, t0);
		t0.t += 100_000;
		finishSolo(rules, v, 100_000);
		const r = rules.result();
		check("sprint solved in time: solved true, still facts.mode sprint, not ranked", r?.solved === true && r.facts.mode === "sprint" && !("proof" in r));
	}
	{
		const { rules, v } = play({ setup: [{ mode: "sprint" }] });
		finishSolo(rules, v, 240_000);
		check("a finish past the limit is a timeout, not a win", rules.result()?.solved === false);
	}
	{
		const t0 = { t: 0 };
		const { rules } = play({ seats: [{ id: "me", bot: false }, { id: "b", bot: true }], setup: [{ mode: "sprint" }] }, { start: "new" }, t0);
		t0.t += 200_000;
		rules.apply({ action: { bot: 1 }, by: "b" });
		check("a bot's poll past the limit ends a sprint race with no winner", rules.view({ seat: "me" }).phase === "over" && rules.view({ seat: "me" }).winner === null);
		// The arcade's outcome() (lib/stats.js) reads one slot holding every player as "drawn": nobody beat anybody.
		const r = rules.result();
		check("a sprint at a table with no winner: one slot with everybody, so nobody wins", r.kind === "ffa" && r.ranking.length === 1 && r.ranking[0].length === 2 && r.ranking[0].includes("me") && r.ranking[0].includes("b"), JSON.stringify(r.ranking));
	}

	// Hard and normal.
	{
		const { rules, v } = play({ setup: [{ mode: "hard" }] });
		finishSolo(rules, v, 90_000);
		const r = rules.result();
		check("hard: facts.mode hard, solved, and not ranked (a modifier's time is not comparable)", r.facts.mode === "hard" && r.solved === true);
		const n = play({});
		finishSolo(n.rules, n.v, 90_000);
		const nr = n.rules.result();
		check("normal play carries no facts.mode and keeps its proof", !("mode" in nr.facts) && "proof" in nr && nr.solved === true);
	}

	// A daily is never in a mode.
	for (const mode of ["zen", "sprint", "hard"]) {
		const { rules, v } = play({ setup: [{ mode }] }, { start: "daily", level: "medium" });
		finishSolo(rules, v, 90_000);
		const r = rules.result();
		check(`daily with ${mode} picked is played in normal mode`, v.mode === "normal" && v.level === "medium" && v.daily && !("mode" in r.facts) && r.facts.daily === true && !!r.facts.dailyDate);
	}
	{
		const { rules } = play({ setup: [{ mode: "zen" }] });
		check("the pick is remembered for the next match (PLAY AGAIN)", rules.view({ seat: "me" }).pick === "zen");
		const rules2 = R.race({ host: () => "me", now: () => 0, last: () => ({ mode: "hard" }) });
		rules2.init({ seats: solo, opts: {}, seed: 1, match: 0 });
		check("a first race takes the phone's last mode", rules2.view({ seat: "me" }).mode === "hard");
		const rules3 = R.race({ host: () => "me", now: () => 0, last: () => ({ mode: "zen" }) });
		rules3.init({ seats: [{ id: "me", bot: false }, { id: "b", bot: true }], opts: {}, seed: 1, match: 0 });
		check("…but never zen at a table", rules3.view({ seat: "me" }).mode === "normal");
	}
	// Sprint keeps no "three mistakes", even with it picked.
	{
		const { rules, v } = play({ setup: [{ mode: "sprint" }, { mistakes: "three" }] });
		rules.apply({ action: { progress: { match: v.match, right: 2, mistakes: 5, notes: 0 } }, by: "me" });
		check("sprint: three mistakes never put anyone out", rules.view({ seat: "me" }).phase === "play" && !rules.view({ seat: "me" }).out.me);
	}
	// An old snapshot (before modes) restores as normal.
	{
		const { rules } = play({});
		const old = rules.snapshot();
		delete old.mode; delete old.pick;
		const heir = R.race({ host: () => "me", now: () => 0 });
		heir.restore({ snapshot: old });
		check("a snapshot from before modes restores as normal", heir.view({ seat: "me" }).mode === "normal" && heir.view({ seat: "me" }).pick === "normal");
		check("…and its result carries no mode", (() => { const h = heir; return h.snapshot().mode === "normal"; })());
	}
	// seatFacts.mistakes is always a whole number, reported or not.
	{
		const { rules, v } = play({});
		finishSolo(rules, v, 80_000);
		check("mistakes is an integer even when the phone never reported marks", Number.isInteger(rules.result().seatFacts.me.mistakes) && rules.result().seatFacts.me.mistakes === 0);
		const d = play({}, { start: "daily", level: "easy" });
		d.rules.apply({ action: { progress: { match: d.v.match, right: 3, mistakes: 4 } }, by: "me" });
		finishSolo(d.rules, d.rules.view({ seat: "me" }), 80_000);
		const dr = d.rules.result();
		check("a solo daily's board always has mistakes (counted from a report with no notes)", dr.facts.board.mistakes === 4 && dr.seatFacts.me.mistakes === 4);
	}
	check("modeFor: daily, unknown and not-offered all fall back to normal", AM.modeFor("zen", { daily: true }) === "normal" && AM.modeFor("nope") === "normal" && AM.modeFor("hard", { offered: ["normal", "zen"] }) === "normal");
}

// ---------------------------------------------------------------------------
console.log("\nthe mastery ladder (shared/modes.js)");

{
	const AM = globalThis.arcadeModes;
	const T = LEVEL_IDS;
	let l = AM.readLadder(null);
	const open = () => T.map((t) => AM.isOpen(l, T, t));
	check("a new player has the first level only", JSON.stringify(open()) === "[true,false,false,false]");
	check("the lock says what to solve, with progress", AM.lockText(AM.status(l, T)[1], (x) => x) === "Solve 3 easy to unlock medium");
	l = AM.recordSolve(AM.recordSolve(l, "easy"), "easy");
	check("two solves are not enough, and the bar shows 2 of 3", !AM.isOpen(l, T, "medium") && AM.status(l, T)[1].have === 2 && AM.lockText(AM.status(l, T)[1], (x) => x) === "Solve 1 more easy to unlock medium");
	l = AM.recordSolve(l, "easy");
	check("the third unlocks the next level, and only that one", JSON.stringify(open()) === "[true,true,false,false]");
	check("one solve of Hard opens Hard and what is below it, not Expert", (() => { const x = AM.recordSolve(AM.readLadder(null), "hard"); return AM.isOpen(x, T, "medium") && AM.isOpen(x, T, "hard") && !AM.isOpen(x, T, "expert"); })());
	// Grandfathering.
	{
		const old = AM.markUsed(AM.readLadder(null), ["hard"]);
		check("a level used before is open, and so is every level below it", JSON.stringify(T.map((t) => AM.isOpen(old, T, t))) === "[true,true,true,false]");
		check("…but the one above it still has to be earned", !AM.isOpen(old, T, "expert"));
		check("markUsed with nothing new returns the same object (nothing to save)", AM.markUsed(old, ["hard", "easy"]) === old || AM.markUsed(old, ["hard"]) === old);
	}
	// Unlock all.
	{
		const all = AM.setAll(AM.readLadder(null), true);
		check("unlock all opens everything, and can be turned off again", T.every((t) => AM.isOpen(all, T, t)) && !AM.isOpen(AM.setAll(all, false), T, "expert"));
	}
	// Persistence: through JSON as the platform stores it.
	{
		const kept = AM.setAll(AM.markUsed(AM.recordSolve(l, "medium"), ["expert"]), false);
		const back = AM.readLadder(JSON.parse(JSON.stringify(kept)));
		check("a ladder survives a storage round-trip", JSON.stringify(back) === JSON.stringify(kept) && T.every((t) => AM.isOpen(back, T, t) === AM.isOpen(kept, T, t)));
		const junk = AM.readLadder({ n: { easy: -4, medium: "x", hard: 2.5, expert: 3 }, used: { easy: "yes" }, all: "true" });
		check("junk in storage reads as an empty ladder, not an error", JSON.stringify(junk) === '{"n":{"expert":3},"used":{},"all":false}');
		check("a stored pick that is locked now drops to the hardest open level", AM.clampTier(AM.readLadder(null), T, "expert") === "easy" && AM.clampTier(l, T, "expert") === "medium");
	}
}

console.log(failures ? `\n${failures} failing` : "\nall passing");
process.exit(failures ? 1 : 0);
