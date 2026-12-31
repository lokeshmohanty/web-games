#!/usr/bin/env node
/**
 * test-five-in-a-row.mjs — the centre, the adjacency rule, lines of five in
 * every direction, three and four players, who opens, and the bot.
 *
 *   node five-in-a-row/test-five-in-a-row.mjs
 *
 * Plays the managed rules the platform runs on the host (SDK v2).
 */
import { readFileSync } from "node:fs";

new Function(readFileSync(new URL("./five-in-a-row-rules.js", import.meta.url), "utf8"))();
const { WIN, OPTS, MAX_MARKS, PATTERNS, boardOf, legal, legalCells, botCell, winningLine, lineWorth, game: rules } = globalThis.fiveInARowRules;
/** The rules, with friends' setup passed (the host's `opts`, then START): most checks are about play; "the host's options" tests the setup. */
const game = (o, opts = null) => {
	const g = rules(o);
	const init = g.init;
	g.init = (a) => {
		init(a);
		const v = g.view({ seat: null });
		if (v.phase !== "setup") return;
		if (opts) g.apply({ action: opts, by: v.seats[0] });
		g.apply({ action: { start: true }, by: v.seats[0] });
	};
	return g;
};

let failures = 0;
const check = (label, ok, detail = "") => {
	console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
	if (!ok) failures++;
};
const seatsOf = (...ids) => ids.map((id) => ({ id, bot: id.startsWith("bot") }));

/** A fresh two-player game where pA opens. */
function fresh(ids = ["pA", "pB"], first = ids[0], opts = null) {
	const g = game(undefined, opts);
	g.init({ seats: seatsOf(...ids), opts: {}, seed: 1, match: 0, first });
	return g;
}
/** Play the moves [[x, y], …] in turn order; returns each apply's answer. */
const play = (g, moves) => moves.map(([x, y]) => g.apply({ action: { x, y }, by: g.turn()[0] }));
const v = (g, seat = null) => g.view({ seat });

console.log("\nthe centre, then next to a mark");
{
	const g = fresh();
	check("A opens: on turn, the board empty", g.turn()[0] === "pA" && v(g).marks.length === 0);
	check("the first mark anywhere but the centre is refused", g.apply({ action: { x: 1, y: 0 }, by: "pA" }) === "the first mark goes in the centre");
	check("…and out of turn", g.apply({ action: { x: 0, y: 0 }, by: "pB" }) === "not your turn");
	check("…and nonsense", g.apply({ action: { x: "0", y: 0 }, by: "pA" }) === "no such cell" && g.apply({ action: null, by: "pA" }) === "no such cell" && g.apply({ action: { x: 0.5, y: 0 }, by: "pA" }) === "no such cell");
	check("…and from someone not seated", g.apply({ action: { x: 0, y: 0 }, by: "pZ" }) === "you are not playing");
	check("the centre is taken", g.apply({ action: { x: 0, y: 0 }, by: "pA" }) === undefined && v(g).marks.length === 1 && g.turn()[0] === "pB");
	check("a taken cell is refused", g.apply({ action: { x: 0, y: 0 }, by: "pB" }) === "that cell is taken");
	check("a cell two away is refused", g.apply({ action: { x: 2, y: 0 }, by: "pB" }) === "place it next to a mark");
	check("…and one far off", g.apply({ action: { x: 40, y: -40 }, by: "pB" }) === "place it next to a mark");
	for (const [x, y] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) {
		check(`(${x}, ${y}) touches the centre: legal`, legal(boardOf(v(g).marks), x, y));
	}
	check("a diagonal neighbour is taken", g.apply({ action: { x: 1, y: 1 }, by: "pB" }) === undefined);
	check("…and now (2, 2) touches it", g.apply({ action: { x: 2, y: 2 }, by: "pA" }) === undefined);
	check("the legal cells are the empty neighbours of the marks", legalCells(boardOf(v(g).marks)).length === 16, legalCells(boardOf(v(g).marks)).length);
	check("an empty board's only legal cell is the centre", JSON.stringify(legalCells(new Map())) === "[[0,0]]");
	check("the view says the last mark and the count", JSON.stringify(v(g).last) === "[2,2]" && v(g).moves === 3);
}

console.log("\nfive in a row, every way");
const lines = {
	across: (i) => [i, 0],
	down: (i) => [0, i],
	diagonal: (i) => [i, i],
	"the other diagonal": (i) => [i, -i],
};
for (const [name, at] of Object.entries(lines)) {
	const g = fresh();
	// A builds its line from the centre outward; B plays a parallel row a
	// step off, never in the way.
	const off = name === "across" ? [0, 1] : name === "down" ? [1, 0] : name === "diagonal" ? [1, 0] : [1, 0];
	const moves = [];
	for (let i = 0; i < WIN; i++) {
		moves.push(at(i));
		if (i < WIN - 1) moves.push([at(i)[0] + off[0] * (i % 2 ? -1 : 1), at(i)[1] + off[1] * (i % 2 ? -1 : 1)]);
	}
	const answers = play(g, moves);
	const r = g.result();
	check(`${name}: every move legal`, answers.every((a) => a === undefined), JSON.stringify(answers));
	check(`${name}: A wins with five`, v(g).winner === 0 && v(g).line.length === 5 && r?.ranking?.[0]?.[0] === "pA" && r.ranking[1][0] === "pB", JSON.stringify(v(g)));
	check(`${name}: nobody is on turn after`, g.turn().length === 0 && g.apply({ action: { x: 9, y: 9 }, by: "pB" }) === "the game is over");
}
{
	// Four in a row is not a win; a gap filled into six is.
	const g = fresh();
	const a = play(g, [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1], [3, 0], [3, 1]]);
	check("four in a row each: legal, and nobody has won", a.every((x) => x === undefined) && v(g).winner === null, JSON.stringify(a));
	play(g, [[4, -1], [4, 1]]);
	check("…B's fifth across row 1 wins", v(g).winner === 1 && v(g).line.length === 5);
}
{
	const g = fresh();
	// A: 0, 1, 2 and 4, 5 across row 0; B elsewhere. Then A fills 3: six.
	const a = play(g, [[0, 0], [0, 1], [1, 0], [1, -1], [2, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, -1]]);
	check("five marks with a hole is not a line", a.every((x) => x === undefined) && v(g).winner === null, JSON.stringify(a));
	play(g, [[3, 0]]);
	check("filling the hole makes six, which wins (five or more)", v(g).winner === 0 && v(g).line.length === 6, JSON.stringify(v(g).line));
	const r = g.result();
	check("the end card says how long", r.details.some((d) => d.label === "Winning line" && d.value === "6 in a row"), JSON.stringify(r.details));
}

console.log("\nthe host's options: four, five or six; a longer line counts or not");
{
	// The bot's reading of lines, made for any length: for five with longer lines counting, exactly the patterns it always had.
	let same = 0;
	let all = 0;
	for (let k = 0; k < 3 ** 8; k++) {
		let t = k;
		let side = "";
		for (let i = 0; i < 8; i++, t = Math.floor(t / 3)) side += "012"[t % 3];
		const line = `0${side.slice(0, 4)}1${side.slice(4)}0`;
		const old = PATTERNS.find(([re]) => re.test(line.slice(1, 10)))?.[1] ?? 1;
		all++;
		if (lineWorth(line, 5, true) === old) same++;
	}
	check(`five, longer counting: every one of ${all} lines scores as the old patterns did`, same === all, `${all - same} differ`);
	check("the default: five, a longer line counts", JSON.stringify(OPTS) === JSON.stringify({ win: 5, longer: true }));

	const g = rules({ isHost: (id) => id === "pA" });
	g.init({ seats: seatsOf("pA", "pB"), opts: {}, seed: 1, match: 0, first: "pA" });
	check("friends: the setup first, five and longer counting picked, nobody on turn", v(g).phase === "setup" && v(g).opts.win === 5 && v(g).opts.longer === true && !g.turn().length && g.bot({ seat: "pA" }) === null);
	check("…a guest cannot pick", g.apply({ action: { win: 4 }, by: "pB" }) === "the host sets up the game");
	check("…nor place", g.apply({ action: { x: 0, y: 0 }, by: "pA" }) === "the game has not started");
	check("…nonsense is refused", g.apply({ action: { win: 7 }, by: "pA" }) === "four, five or six in a row" && g.apply({ action: { longer: "no" }, by: "pA" }) !== undefined);
	check("the host picks four, exactly: every phone's view says so", g.apply({ action: { win: 4 }, by: "pA" }) === undefined && g.apply({ action: { longer: false }, by: "pA" }) === undefined && v(g, "pB").opts.win === 4 && v(g, "pB").opts.longer === false);
	g.apply({ action: { start: true }, by: "pA" });
	check("START: play, pA on turn", v(g).phase === "play" && g.turn()[0] === "pA");

	// Four to win.
	const four = fresh(["pA", "pB"], "pA", { win: 4 });
	play(four, [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1]]);
	check("four to win: three in a row is not yet", v(four).winner === null);
	play(four, [[3, 0]]);
	check("…the fourth wins", v(four).winner === 0 && v(four).line.length === 4 && four.result()?.details.some((d) => d.value === "4 in a row"));
	// Six to win.
	const six = fresh(["pA", "pB"], "pA", { win: 6 });
	play(six, [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1], [3, 0], [3, 1], [4, 0], [-1, 1]]);
	check("six to win: five in a row is not a win", v(six).winner === null);
	play(six, [[5, 0]]);
	check("…the sixth is", v(six).winner === 0 && v(six).line.length === 6);
	// Exactly five: six in a row does not win.
	const exact = fresh(["pA", "pB"], "pA", { longer: false });
	const a = play(exact, [[0, 0], [0, 1], [1, 0], [1, -1], [2, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, -1]]);
	check("exactly five: A has 0-2 and 4-5 across, a hole at 3", a.every((x) => x === undefined) && v(exact).winner === null);
	play(exact, [[3, 0]]);
	check("…filling the hole makes six: no win, the game goes on", v(exact).winner === null && exact.turn()[0] === "pB");
	const ex5 = fresh(["pA", "pB"], "pA", { longer: false });
	play(ex5, [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1], [3, 0], [3, 1], [4, 0]]);
	check("…but exactly five does", v(ex5).winner === 0 && v(ex5).line.length === 5);

	// The bot under the options: it reads the line it needs.
	check("four to win: the bot completes its four", JSON.stringify(botCell([[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 1, 1], [1, 1, 1], [5, 5, 1]].slice(0, 5), 0, [0, 1], 0, { win: 4, longer: true })).match(/^\[(3|-1),0\]$/) !== null);
	check("four to win: the bot blocks an open three (a four next)", JSON.stringify(botCell([[0, 0, 1], [1, 0, 1], [2, 0, 1], [0, 1, 0], [1, 1, 0]], 0, [0, 1], 0, { win: 4, longer: true })).match(/^\[(3|-1),0\]$/) !== null);
	const ex = botCell([[0, 0, 0], [1, 0, 0], [3, 0, 0], [4, 0, 0], [5, 0, 0], [0, 2, 1], [1, 2, 1], [2, 2, 1], [9, 9, 1]].slice(0, 8), 0, [0, 1], 0, { win: 5, longer: false });
	check(`exactly five: the bot does not fill a hole that makes six (it plays ${ex})`, !(ex[0] === 2 && ex[1] === 0));
	const ex2 = botCell([[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0], [0, 2, 1], [1, 2, 1], [2, 2, 1]], 0, [0, 1], 0, { win: 5, longer: false });
	check(`exactly five: …and still takes a clean five (${ex2})`, (ex2[0] === 4 || ex2[0] === -1) && ex2[1] === 0);

	// Kept: PLAY AGAIN, the phone's last options, the next game.
	g.init({ seats: seatsOf("pA", "pB"), opts: {}, seed: 2, match: 1, first: "pB" });
	check("PLAY AGAIN: straight in on the same options", v(g).phase === "play" && v(g).opts.win === 4 && v(g).opts.longer === false);
	const solo = rules({ last: () => ({ win: 6, longer: false }) });
	solo.init({ seats: seatsOf("pA", "botB"), opts: {}, seed: 1, match: 0 });
	check("one person with bots: straight in, on the options kept on the phone", v(solo).phase === "play" && v(solo).opts.win === 6 && v(solo).opts.longer === false);
	const junk = rules({ last: () => ({ win: 9, longer: 1 }) });
	junk.init({ seats: seatsOf("pA", "botB"), opts: {}, seed: 1, match: 0 });
	check("…kept options that make no sense: the classic", JSON.stringify(v(junk).opts) === JSON.stringify(OPTS));
	check("…at the end: six, exactly", four.setNext({ win: 6 }) === undefined && four.setNext({ longer: false }) === undefined && JSON.stringify(four.nextGame()) === JSON.stringify({ win: 6, longer: false }) && four.setNext({ win: 3 }) === "four, five or six in a row");
	four.init({ seats: seatsOf("pA", "pB"), opts: {}, seed: 5, match: 1 });
	check("…and PLAY AGAIN starts on it", v(four).phase === "play" && v(four).opts.win === 6 && v(four).opts.longer === false);
	check("…not while a game is on", four.setNext({ win: 4 }) === "only once the game is over");
	const l = rules();
	l.init({ seats: seatsOf("pA", "pB", "pC"), opts: {}, seed: 1, match: 0, first: "pB" });
	l.leave({ seat: "pB" });
	l.apply({ action: { start: true }, by: "pA" });
	check("a guest who leaves at the setup leaves the table", v(l).seats.join() === "pA,pC" && l.turn().length === 1);
}

console.log("\nthree and four players");
{
	const g = fresh(["pA", "pB", "pC"], "pB");
	check("three seats: the opener named by the platform is on turn", g.turn()[0] === "pB");
	play(g, [[0, 0]]);
	check("…then the next seat", g.turn()[0] === "pC");
	play(g, [[1, 0]]);
	check("…then round to the first", g.turn()[0] === "pA");
	check("each seat's marks are its own", JSON.stringify(v(g).marks) === "[[0,0,1],[1,0,2]]");
	check("everyone sees which seat they are", v(g, "pA").you === 0 && v(g, "pC").you === 2 && v(g).you === -1);
	check("a skip passes the turn", g.skip() && g.turn()[0] === "pB");
	check("A leaving takes them out of the rotation, their mark-less seat kept", g.leave({ seat: "pA" }) && v(g).out[0] === true);
	play(g, [[2, 0]]);
	check("…so the turn goes B, C, B", g.turn()[0] === "pC");
	play(g, [[3, 0]]);
	check("…B again", g.turn()[0] === "pB");
	check("C leaving too leaves B the winner", g.leave({ seat: "pC" }) && v(g).winner === 1 && g.result().ranking[0][0] === "pB");
}
{
	const g = fresh(["pA", "pB", "pC", "pD"], "pD");
	const answers = play(g, [[0, 0], [0, 1], [1, 1], [2, 2], [-1, 0], [0, -1], [1, -1], [1, 0], [-1, 1], [-1, -1], [2, 0], [-2, 0]]);
	check("four seats: twelve moves, all legal, in seat order D A B C …", answers.every((a) => a === undefined) && v(g).marks.map((m) => m[2]).join("") === "301230123012", v(g).marks.map((m) => m[2]).join(""));
	check("a four-player result ranks the winner over the other three", (() => {
		const h = fresh(["pA", "pB", "pC", "pD"], "pA");
		// A builds across row 0; B, C, D each play row 1, 2, 3 underneath.
		const ms = [];
		for (let i = 0; i < 5; i++) {
			ms.push([i, 0]);
			if (i < 4) ms.push([i, 1], [i, 2], [i, 3]);
		}
		play(h, ms);
		const r = h.result();
		return v(h).winner === 0 && r.ranking.length === 2 && r.ranking[0][0] === "pA" && r.ranking[1].length === 3;
	})());
}
{
	check("the draw cap is far past any real game", MAX_MARKS >= 400);
}

console.log("\nwho opens, between rematches");
{
	const g = game();
	const seats = seatsOf("pA", "pB", "pC");
	g.init({ seats, opts: {}, seed: 7, match: 0, first: "pC" });
	check("the platform's `first` opens", g.turn()[0] === "pC");
	g.init({ seats, opts: {}, seed: 7, match: 1, first: "pA" });
	check("…on every match it names", g.turn()[0] === "pA");
	// An older shell sends no `first`: the rules rotate on their own.
	const h = game();
	h.init({ seats, opts: {}, seed: 4, match: 0 });
	const firstOpener = h.turn()[0];
	check("without `first`: the first match's opener is drawn from the seed", firstOpener === "pB", firstOpener); // 4 % 3 = 1
	const openers = [firstOpener];
	for (let m = 1; m < 4; m++) {
		h.init({ seats, opts: {}, seed: 99, match: m });
		openers.push(h.turn()[0]);
	}
	check("…then each rematch the next seat opens, round the table", openers.join() === "pB,pC,pA,pB", openers.join());
	// A handover: the heir's rules restore the snapshot, and its rematch goes on round.
	const heir = game();
	heir.restore({ snapshot: h.snapshot() });
	heir.init({ seats, opts: {}, seed: 99, match: 4 });
	check("…and an heir's rematch carries the rotation on", heir.turn()[0] === "pC", heir.turn()[0]);
	// The last opener left: the seat that was next opens.
	heir.init({ seats: seatsOf("pA", "pB"), opts: {}, seed: 99, match: 5 });
	check("…and if the last opener left, whoever took their place", heir.turn()[0] === "pA", heir.turn()[0]);
	const seeds = new Set();
	for (let seed = 0; seed < 12; seed++) {
		const k = game();
		k.init({ seats, opts: {}, seed, match: 0 });
		seeds.add(k.turn()[0]);
	}
	check("…and every seat can be drawn first", seeds.size === 3);
}

console.log("\nthe bot");
{
	// It takes a win.
	const marks = [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0], [0, 1, 1], [1, 1, 1], [2, 1, 1]];
	const at = botCell(marks, 0, [0, 1]);
	check("it completes its own five", (at[0] === 4 || at[0] === -1) && at[1] === 0, JSON.stringify(at));
	// It blocks a five.
	const block = botCell([[0, 0, 1], [1, 0, 1], [2, 0, 1], [3, 0, 1], [0, 1, 0], [5, 5, 0], [1, 2, 0]].filter((m) => m[0] < 5), 0, [0, 1]);
	check("it blocks the other's four", (block[0] === 4 || block[0] === -1) && block[1] === 0, JSON.stringify(block));
	// It blocks an open three.
	const three = botCell([[0, 0, 1], [1, 0, 1], [2, 0, 1], [0, 1, 0], [1, -1, 0]], 0, [0, 1]);
	check("it blocks an open three at one of its ends", (three[0] === 3 || three[0] === -1) && three[1] === 0, JSON.stringify(three));
	// Given the choice, it makes its own open four rather than block a three.
	const four = botCell([[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 2, 1], [1, 2, 1], [2, 2, 1]], 0, [0, 1]);
	check("it makes its own open four before blocking a three", (four[0] === 3 || four[0] === -1) && four[1] === 0, JSON.stringify(four));
	// Three players: the one who moves before a threat is the one to stop it.
	const four3 = [[0, 0, 2], [0, 1, 2], [0, 2, 2], [0, 3, 2], [3, 3, 1], [1, 1, 0]];
	const next = botCell(four3, 1, [1, 2, 0]);
	check("three players: the seat before a four blocks it", next[0] === 0 && (next[1] === 4 || next[1] === -1), JSON.stringify(next));
	const early = botCell(four3, 0, [0, 1, 2]);
	check("…a seat earlier leaves it to them (with every four blocked by everyone, three-player games never end)", !(early[0] === 0 && (early[1] === 4 || early[1] === -1)), JSON.stringify(early));
	check("on an empty board it plays the centre", JSON.stringify(botCell([], 0, [0, 1])) === "[0,0]");

	// Bots finish games, at two, three and four seats.
	for (const [n, opts] of [
		[2, null],
		[3, null],
		[4, null],
		[2, { win: 4 }],
		[3, { win: 4 }],
		[2, { win: 6 }],
		[3, { win: 6 }],
		[4, { win: 6 }],
		[2, { longer: false }],
		[3, { win: 4, longer: false }],
		[4, { win: 6, longer: false }],
	]) {
		const ids = ["botA", "botB", "botC", "botD"].slice(0, n);
		let done = 0;
		let longest = 0;
		let refused = 0;
		let won = 0;
		let wrong = 0;
		const games = 6;
		for (let m = 0; m < games; m++) {
			const g = game({ last: () => opts });
			g.init({ seats: seatsOf(...ids), opts: {}, seed: m, match: m });
			for (let i = 0; i < MAX_MARKS + 5 && g.turn().length; i++) {
				const who = g.turn()[0];
				if (g.apply({ action: g.bot({ seat: who }), by: who }) !== undefined) refused++;
			}
			if (g.result()) done++;
			longest = Math.max(longest, v(g).moves);
			const want = { ...OPTS, ...(opts ?? {}) };
			if (v(g).winner >= 0) {
				won++;
				if (want.longer ? v(g).line.length < want.win : v(g).line.length !== want.win) wrong++;
			}
		}
		check(`${n} bots${opts ? ` (${JSON.stringify(opts)})` : ""} finish every game (${games}), every move legal, every winning line the length asked; ${won} won, the longest took ${longest} marks`, done === games && refused === 0 && wrong === 0 && longest < MAX_MARKS, `${done}/${games}, ${refused} refused, ${wrong} wrong lines`);
	}
	// The bot beats a player who only ever plays the first legal cell.
	let wins = 0;
	for (let m = 0; m < 6; m++) {
		const g = game();
		g.init({ seats: seatsOf("pA", "botB"), opts: {}, seed: m, match: m, first: m % 2 ? "pA" : "botB" });
		for (let i = 0; i < 400 && g.turn().length; i++) {
			const who = g.turn()[0];
			const action = who === "botB" ? g.bot({ seat: who }) : (([x, y]) => ({ x, y }))(legalCells(boardOf(v(g).marks))[0]);
			g.apply({ action, by: who });
		}
		if (v(g).winner === 1) wins++;
	}
	check("the bot beats a careless player every time (6 games)", wins === 6, `${wins}/6`);
	// Its move is quick enough for a phone: well under a frame budget on a busy board.
	const g = game();
	g.init({ seats: seatsOf("botA", "botB", "botC", "botD"), opts: {}, seed: 3, match: 0 });
	for (let i = 0; i < 60 && g.turn().length; i++) g.apply({ action: g.bot({ seat: g.turn()[0] }), by: g.turn()[0] });
	const t0 = performance.now();
	for (let i = 0; i < 20; i++) g.bot({ seat: g.turn()[0] ?? "botA" });
	const ms = (performance.now() - t0) / 20;
	check(`a move on a board of ${v(g).moves} marks takes ${ms.toFixed(1)} ms (under 25)`, ms < 25);
}

console.log("\nsnapshot and restore");
{
	const g = fresh();
	play(g, [[0, 0], [1, 0], [0, 1]]);
	const heir = game();
	heir.restore({ snapshot: g.snapshot() });
	check("the heir has the same board and turn", JSON.stringify(heir.view({ seat: "pA" })) === JSON.stringify(g.view({ seat: "pA" })) && heir.turn()[0] === "pB");
	play(heir, [[1, 1]]);
	check("…and the snapshot is a copy, not the host's state", v(g).marks.length === 3 && v(heir).marks.length === 4);
}

console.log("\nfacts for the arcade's achievements");
{
	const g = game();
	g.init({ seats: [{ id: "pA" }, { id: "pB" }], seed: 1, match: 0, first: "pA" });
	g.leave({ seat: "pB" });
	check("won because the other left: no line (facts.line 0), so line-gated achievements stay locked", g.result()?.facts?.line === 0 && g.result().ranking[0][0] === "pA", JSON.stringify(g.result()));
}

console.log("\nbot levels (the platform's Easy / Medium / Hard)");
{
	const lv = (opts) => {
		const g = game();
		g.init({ seats: seatsOf("pA", "botB"), opts, seed: 1, match: 0 });
		return g.snapshot().botLevel;
	};
	check("the level comes in init's opts; missing or unknown is medium", lv({ botLevel: "hard" }) === "hard" && lv({ botLevel: "easy" }) === "easy" && lv({}) === "medium" && lv({ botLevel: "nope" }) === "medium");
	const old = game();
	old.init({ seats: seatsOf("pA", "botB"), opts: {}, seed: 1, match: 0, first: "pA" });
	const snap = old.snapshot();
	delete snap.botLevel;
	const heir = game();
	heir.restore({ snapshot: snap });
	check("an old snapshot with no level still plays (medium)", heir.turn()[0] === "pA" && play(heir, [[0, 0]])[0] === undefined);
	const hard = game();
	hard.init({ seats: seatsOf("pA", "botB"), opts: { botLevel: "hard" }, seed: 1, match: 0 });
	const restored = game();
	restored.restore({ snapshot: hard.snapshot() });
	{
		// The reply to an opening, off the centre or not: only a cell next to a mark.
		let bad = 0;
		for (let seed = 0; seed < 60; seed++) for (const level of ["easy", "medium", "hard"]) for (const open of [[0, 0], [3, -2]]) {
			const [x, y] = botCell([[open[0], open[1], 0]], 1, [1, 0], seed, undefined, level);
			if (!legal(boardOf([[open[0], open[1], 0]]), x, y)) bad++;
		}
		check("the reply to a lone opening mark is next to it, at every level (120 seeds x 2 openings)", bad === 0, `${bad}`);
		// Three and four players, hard bots, through the rules.
		let refused = 0;
		let played = 0;
		for (const ids of [["botA", "botB", "botC"], ["botA", "botB", "botC", "botD"]]) {
			const g = game();
			g.init({ seats: seatsOf(...ids), opts: { botLevel: "hard" }, seed: 4, match: 0 });
			for (let i = 0; i < 80 && g.turn().length; i++) {
				const seat = g.turn()[0];
				const a = g.bot({ seat });
				if (!legal(boardOf(v(g).marks), a.x, a.y)) refused++;
				if (g.apply({ action: a, by: seat }) !== undefined) refused++;
				played++;
			}
		}
		check(`hard bots at 3 and 4 seats play only legal cells (${played} moves, ${refused} refused)`, refused === 0 && played >= 100);
	}
	check("a restored game keeps its level", restored.snapshot().botLevel === "hard");

	/**
	 * One two-player game through the real rules, seat 0 and 1 at the given
	 * levels: the winner (-1 a draw), the hard bot's move times, and every move
	 * the rules refused or `legal()` would (there must be none).
	 */
	let illegal = 0;
	const duel = (levels, seed, first) => {
		const g = game();
		g.init({ seats: seatsOf("pA", "pB"), opts: {}, seed, match: 0, first: first ? "pB" : "pA" });
		const times = [];
		for (let n = 0; n < 300 && g.turn().length; n++) {
			const seat = g.turn()[0];
			const i = seat === "pA" ? 0 : 1;
			const marks = v(g).marks;
			const t0 = performance.now();
			const [x, y] = botCell(marks, i, [i, 1 - i], n * 31 + seed, undefined, levels[i]);
			if (levels[i] === "hard") times.push(performance.now() - t0);
			if (!legal(boardOf(marks), x, y)) illegal++;
			if (g.apply({ action: { x, y }, by: seat }) !== undefined) illegal++;
		}
		const w = v(g).winner;
		return { winner: w === null || w < 0 ? -1 : w, times };
	};
	const series = (a, b, N) => {
		let wins = 0;
		const times = [];
		for (let i = 0; i < N; i++) {
			const first = i % 2;
			const r = duel([a, b], 100 + i, first);
			if (r.winner === 0) wins++;
			times.push(...r.times);
		}
		times.sort((x, y) => x - y);
		return { wins, N, p95: times[Math.floor(times.length * 0.95)], slowest: times[times.length - 1] };
	};
	const he = series("hard", "easy", 40);
	const hm = series("hard", "medium", 60);
	const me = series("medium", "easy", 40);
	check(`hard beats easy over ${he.N} seeded games, seats alternating (${he.wins}-${he.N - he.wins})`, he.wins >= he.N * 0.8, `${he.wins}`);
	check(`hard beats medium clearly over ${hm.N} seeded games, seats alternating (${hm.wins}-${hm.N - hm.wins}; at least 65%)`, hm.wins >= hm.N * 0.65, `${hm.wins}`);
	check(`no bot, at any level, played a cell the rules refuse or legal() rejects (${illegal} of them)`, illegal === 0);
	check(`medium beats easy (${me.wins}-${me.N - me.wins})`, me.wins > me.N * 0.55, `${me.wins}`);
	check(`hard's moves: 95% under ${he.p95?.toFixed(0)}/${hm.p95?.toFixed(0)} ms (limit 40), the slowest ${Math.max(he.slowest, hm.slowest).toFixed(0)} ms (limit 150 for a slow runner)`, Math.max(he.p95, hm.p95) < 40 && Math.max(he.slowest, hm.slowest) < 150);
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nall five-in-a-row checks passed");
process.exit(failures ? 1 : 0);
