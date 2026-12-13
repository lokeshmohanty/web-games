#!/usr/bin/env node
/**
 * test-stack-up.mjs — the slide, the seeded spawns, the bot, the race.
 *
 *   node stack-up/test-stack-up.mjs
 *
 * A sliding puzzle lives or dies by its slide: a stack that merges twice in
 * one swipe, or a swipe that "moves" nothing and still spawns, and every
 * player notices. The race is fair only if every phone's k-th stack lands
 * the same way, so the spawns are checked from the seed alone. The race
 * itself is played here through the same managed rules the platform runs on
 * the host (SDK v2), bots included.
 */
import { readFileSync } from "node:fs";

// The rules alone: no document, no platform.
new Function(readFileSync(new URL("./stack-up-rules.js", import.meta.url), "utf8"))();
const R = globalThis.stackUpRules;
const { DIRS, slide, canMove, spawnFor, newGame, play, chooseMove, legalMoves, standings, rngFrom } = R;

let failures = 0;
const check = (label, ok, detail = "") => {
	console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
	if (!ok) failures++;
};
const row = (cells, dir) => slide([...cells, ...Array(12).fill(0)], 4, dir).board.slice(0, 4).join(",");
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------------------
console.log("\nthe slide");

check("stacks slide to the wall", row([0, 1, 0, 2], "left") === "1,2,0,0");
check("two equal stacks merge into one a chip taller", row([1, 1, 0, 0], "left") === "2,0,0,0");
check("four equal: two merges, not one tower", row([1, 1, 1, 1], "left") === "2,2,0,0", row([1, 1, 1, 1], "left"));
check("no double merge: 1,1,2 makes 2,2, not 3", row([1, 1, 2, 0], "left") === "2,2,0,0", row([1, 1, 2, 0], "left"));
check("no double merge the other way: 2,1,1 makes 2,2", row([2, 1, 1, 0], "left") === "2,2,0,0", row([2, 1, 1, 0], "left"));
check("three equal: the pair nearest the wall merges", row([3, 3, 3, 0], "left") === "4,3,0,0" && row([3, 3, 3, 0], "right") === "0,0,3,4");
check("a gap between equals still merges", row([2, 0, 0, 2], "right") === "0,0,0,3");
check("different heights never merge", row([1, 2, 1, 2], "left") === "1,2,1,2");
{
	const b = [1, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0];
	const up = slide(b, 4, "up");
	check("up slides columns", up.board.slice(0, 8).join(",") === "2,0,0,0,3,0,0,0", up.board.join(","));
	check("points: a merge into height h scores 2^h", up.gained === 2 ** 2 + 2 ** 3, String(up.gained));
	const down = slide(b, 4, "down");
	check("down slides columns the other way", down.board.slice(8).join(",") === "2,0,0,0,3,0,0,0", down.board.join(","));
	check("the steps say where every stack went", up.steps.length === 4 && up.steps.filter((s) => s.merged).length === 4 && up.merges.length === 2);
	const blocked = slide([1, 2, 0, 0, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4, "left");
	check("a swipe that moves nothing is no move", !blocked.moved && blocked.gained === 0);
	const b5 = Array(25).fill(0);
	b5[4] = 3;
	b5[3] = 3;
	check("5×5 boards slide too", slide(b5, 5, "left").board[0] === 4);
}

// ---------------------------------------------------------------------------
console.log("\nthe end of a game");

{
	const full = [1, 2, 1, 2, 2, 1, 2, 1, 1, 2, 1, 2, 2, 1, 2, 1];
	check("a full board with no equal neighbours is stuck", !canMove(full, 4) && legalMoves(full, 4).length === 0);
	const pair = full.slice();
	pair[1] = 1; // 1,1 side by side
	check("one equal pair is a move", canMove(pair, 4));
	const vertical = full.slice();
	vertical[4] = 1; // under the 1 in the corner
	check("an equal pair in a column is a move", canMove(vertical, 4));
	const gap = full.slice();
	gap[15] = 0;
	check("one empty spot is a move", canMove(gap, 4));
	check("a stuck game says so after its last swipe", (() => {
		// Play random swipes until stuck: the flag agrees with canMove.
		let g = newGame(42, 4);
		const rng = rngFrom(7);
		for (let n = 0; n < 5000 && !g.stuck; n++) {
			const moves = legalMoves(g.board, 4);
			g = play(g, moves[Math.floor(rng() * moves.length)]).game;
		}
		return g.stuck && !canMove(g.board, 4) && play(g, "left") === null;
	})());
}

// ---------------------------------------------------------------------------
console.log("\nthe seeded spawns");

{
	const a = newGame(12345, 4);
	const b = newGame(12345, 4);
	check("the same seed starts the same board", same(a.board, b.board) && a.board.filter(Boolean).length === 2);
	check("another seed starts another", !same(newGame(12346, 4).board, a.board) || !same(newGame(12347, 4).board, a.board));
	// The same swipes give the same boards, move for move.
	const swipes = ["left", "up", "right", "down", "left", "left", "up", "right", "down", "down", "left", "up"];
	let x = a;
	let y = b;
	let agree = true;
	for (const d of swipes) {
		const nx = play(x, d);
		const ny = play(y, d);
		if (!nx !== !ny || (nx && (!same(nx.game.board, ny.game.board) || !same(nx.spawn, ny.spawn)))) agree = false;
		if (nx) x = nx.game;
		if (ny) y = ny.game;
	}
	check("the same swipes give the same boards", agree && same(x.board, y.board) && x.score === y.score);
	// Different boards, same draws: the k-th stack's height is the seed's alone,
	// and its spot is the same draw over each board's own empty spots.
	const heights = (board) => Array.from({ length: 200 }, (_, k) => spawnFor(999, k, board).height).join("");
	const emptyA = Array(16).fill(0);
	const emptyB = Array(16).fill(0);
	emptyB[0] = 3;
	emptyB[5] = 1;
	check("the k-th stack's height does not depend on the board", heights(emptyA) === heights(emptyB));
	const k = 17;
	const sA = spawnFor(999, k, emptyA);
	const sB = spawnFor(999, k, emptyB);
	const emptiesB = emptyB.map((h, i) => (h ? -1 : i)).filter((i) => i >= 0);
	const draw = rngFrom(R.hashString(`stack-up:999:${k}`));
	draw(); // the height
	const spot = draw();
	check("its spot is the same draw over each board's empty spots",
		sA.at === Math.floor(spot * 16) && sB.at === emptiesB[Math.floor(spot * emptiesB.length)], `${sA.at} ${sB.at}`);
	check("spawns are spots that were empty", Array.from({ length: 50 }, (_, k) => !emptyB[spawnFor(3, k, emptyB).at]).every(Boolean));
	check("a full board spawns nothing", spawnFor(1, 0, Array(16).fill(1)) === null);
	const twos = Array.from({ length: 4000 }, (_, k) => spawnFor(5, k, emptyA).height === 2).filter(Boolean).length;
	check("about one spawn in ten is a stack of two", twos > 300 && twos < 500, String(twos));
	check("a swipe that moves nothing spawns nothing", (() => {
		const g = { ...newGame(1, 4), board: [1, 2, 0, 0, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
		return play(g, "left") === null;
	})());
	check("today's race is the same seed all day, per board", R.dailySeed("2026-12-12", 4) === R.dailySeed("2026-12-12", 4)
		&& R.dailySeed("2026-12-12", 4) !== R.dailySeed("2026-12-13", 4) && R.dailySeed("2026-12-12", 4) !== R.dailySeed("2026-12-12", 5));
}

// ---------------------------------------------------------------------------
console.log("\nthe bot");

{
	const rng = rngFrom(11);
	let legal = 0;
	let tried = 0;
	let nulls = 0;
	// Random boards, crowded and open: the bot's pick must always move something.
	for (let n = 0; n < 400; n++) {
		const size = n % 2 ? 5 : 4;
		const board = Array.from({ length: size * size }, () => (rng() < 0.75 ? 1 + Math.floor(rng() * 7) : 0));
		const moves = legalMoves(board, size);
		const pick = chooseMove(board, size, rng);
		if (!moves.length) {
			if (pick === null) nulls++;
			continue;
		}
		tried++;
		if (moves.includes(pick)) legal++;
	}
	check("the bot always picks a swipe that moves something", legal === tried, `${legal}/${tried}`);
	check("and none when there is none", nulls >= 0 && chooseMove([1, 2, 1, 2, 2, 1, 2, 1, 1, 2, 1, 2, 2, 1, 2, 1], 4) === null);
	// A bot plays a whole game: it should do clearly better than swiping at random.
	const playOut = (seed, pick) => {
		let g = newGame(seed, 4);
		for (let n = 0; n < 20000 && !g.stuck; n++) g = play(g, pick(g)).game;
		return g;
	};
	const t0 = performance.now();
	const bots = [1, 2, 3].map((seed) => playOut(seed, (g) => chooseMove(g.board, 4, rng)));
	const ms = (performance.now() - t0) / bots.reduce((n, g) => n + g.moves, 0);
	const randoms = [1, 2, 3].map((seed) => playOut(seed, (g) => {
		const m = legalMoves(g.board, 4);
		return m[Math.floor(rng() * m.length)];
	}));
	const avg = (gs, f) => gs.reduce((n, g) => n + f(g), 0) / gs.length;
	check("a bot game ends stuck", bots.every((g) => g.stuck));
	check("the bot beats random swiping", avg(bots, (g) => g.score) > 2 * avg(randoms, (g) => g.score),
		`${avg(bots, (g) => g.score)} vs ${avg(randoms, (g) => g.score)}`);
	check("the bot's swipe is quick (under 5 ms)", ms < 5, `${ms.toFixed(2)} ms`);
	console.log(`  ·    bot: tallest ${bots.map((g) => g.best).join(", ")}; ${bots.map((g) => g.moves).join(", ")} swipes; ~${ms.toFixed(2)} ms a swipe; random tallest ${randoms.map((g) => g.best).join(", ")}`);
}

// ---------------------------------------------------------------------------
console.log("\nstandings");

{
	const p = { a: { score: 100 }, b: { score: 300 }, c: { score: 300 }, d: { score: 50 } };
	check("by score, ties together", same(standings(["a", "b", "c", "d"], p, null), [["b", "c"], ["a"], ["d"]]));
	check("the target's builder first, alone", same(standings(["a", "b", "c", "d"], p, "d"), [["d"], ["b", "c"], ["a"]]));
}

// ---------------------------------------------------------------------------
console.log("\nthe race, as the platform runs it");

{
	let t = 1_000_000;
	const rules = R.race({ host: () => "pA", now: () => t, random: () => 0.5 });
	const seats = [{ id: "pA", bot: false }, { id: "pB", bot: false }, { id: "bot_1", bot: true }];
	rules.init({ seats, opts: {}, seed: 1, match: 0 });
	let v = rules.view({ seat: "pA" });
	check("friends' first race opens on the setup", v.phase === "setup" && v.seed == null);
	check("with the defaults: 4×4, 3 minutes, a stack of 9", v.size === 4 && v.length === "3" && v.target === 9);
	check("nobody is on turn while setting up", rules.turn().length === 0);
	check("only the host sets up", typeof rules.apply({ action: { set: { size: 5 } }, by: "pB" }) === "string");
	check("a bad setting is refused", typeof rules.apply({ action: { set: { size: 6 } }, by: "pA" }) === "string"
		&& typeof rules.apply({ action: { set: { target: 13 } }, by: "pA" }) === "string");
	check("the host's pick is everyone's", rules.apply({ action: { set: { size: 5, length: "5", target: 0 } }, by: "pA" }) == null
		&& (v = rules.view({ seat: "pB" })).size === 5 && v.length === "5" && v.target === 0);
	check("only the host starts", typeof rules.apply({ action: { start: "new" }, by: "pB" }) === "string");
	check("the host starts today's race", rules.apply({ action: { start: "daily", size: 4, length: "3", target: 9 }, by: "pA" }) == null);
	v = rules.view({ seat: "pB" });
	check("everyone gets the same seed: today's, for that board", v.phase === "play" && v.daily === R.today(new Date(t)) && v.seed === R.dailySeed(v.daily, 4));
	check("the view carries no bot boards or clocks", !("games" in v) && !("due" in v) && v.elapsed === 0 && v.ms === 180_000);
	check("a bot is the one on turn", same(rules.turn(), ["bot_1"]));
	rules.apply({ action: rules.bot({ seat: "bot_1" }), by: "bot_1" });
	check("a bot polled early does not swipe", rules.view({ seat: null }).progress.bot_1.moves === 0);
	t += 1000;
	rules.apply({ action: rules.bot({ seat: "bot_1" }), by: "bot_1" });
	check("a bot polled once due swipes once", rules.view({ seat: null }).progress.bot_1.moves === 1);
	check("progress from an old race is refused", typeof rules.apply({ action: { progress: { match: 0, score: 3 } }, by: "pB" }) === "string");
	check("a player cannot speak for a bot", typeof rules.apply({ action: { progress: { match: v.match, score: 3 } }, by: "bot_1" }) === "string");
	rules.apply({ action: { progress: { match: v.match, score: 120, best: 6, moves: 40, stuck: false } }, by: "pB" });
	check("a phone's progress is everyone's", rules.view({ seat: "pA" }).progress.pB.score === 120);
	check("time's up early is refused", rules.apply({ action: { timeup: v.match }, by: "pA" }) === "not yet");
	const snap = rules.snapshot();
	rules.apply({ action: { progress: { match: v.match, score: 900, best: 9, moves: 140, stuck: false } }, by: "pA" });
	v = rules.view({ seat: "pB" });
	check("building the target wins at once", v.phase === "over" && v.winner === "pA" && v.end === "target");
	const r = rules.result();
	check("the result: the builder first, then by score", r?.kind === "ffa" && same(r.ranking[0], ["pA"]) && r.ranking.length === 3 && r.scores.pA === 900, JSON.stringify(r?.ranking));
	check("a race's end card is the platform's (YOU WIN / X WINS on each phone)", r && !("title" in r));
	check("facts for the records", r.facts.board === "4×4 board" && r.seatFacts.pA.stack === 9 && r.seatFacts.pA.reached === true && r.seatFacts.pB.score === 120);
	check("nobody is on turn once it is over", rules.turn().length === 0);
	// The heir carries on from the host's copy, a few seconds later.
	const heir = R.race({ host: () => "pB", now: () => t + 5000, random: () => 0.5 });
	heir.restore({ snapshot: JSON.parse(JSON.stringify(snap)) });
	const hv = heir.view({ seat: "pA" });
	check("the heir restores the race mid-way", hv.phase === "play" && hv.progress.pB.score === 120 && hv.seed === snap.seed && hv.elapsed >= 1000);
	check("and its bots carry on", same(heir.turn(), ["bot_1"]));
	// The end: the next game, then PLAY AGAIN straight in.
	check("the next game starts as this one", same(rules.nextGame(), { daily: false, size: 4, length: "3", target: 9 }));
	check("CHANGE picks the next game's settings", rules.setNext({ size: 5, target: 10 }) == null && rules.nextGame().size === 5);
	check("a bad pick is refused", typeof rules.setNext({ length: "7" }) === "string");
	const seed1 = v.seed;
	rules.init({ seats, opts: {}, seed: 2, match: 1 });
	v = rules.view({ seat: null });
	check("PLAY AGAIN goes straight in, with the next game's settings", v.phase === "play" && v.size === 5 && v.target === 10 && v.length === "3", JSON.stringify(v));
	check("on a new seed, not today's", v.seed !== seed1 && v.daily === null && v.match === 2);
	check("setup during a race is refused", typeof rules.apply({ action: { set: { size: 4 } }, by: "pA" }) === "string");
}

{
	// The clock: phones say time's up; the host's clock decides.
	let t = 0;
	const rules = R.race({ host: () => "a", now: () => t });
	rules.init({ seats: [{ id: "a", bot: false }, { id: "b", bot: false }], opts: {}, seed: 3, match: 0 });
	rules.apply({ action: { start: "new" }, by: "a" });
	const m = rules.view({ seat: null }).match;
	rules.apply({ action: { progress: { match: m, score: 40, best: 4, moves: 20 } }, by: "a" });
	rules.apply({ action: { progress: { match: m, score: 64, best: 5, moves: 24 } }, by: "b" });
	t = 180_000 - R.GRACE_MS + 10;
	check("time's up a moment early (a phone's clock) is taken", rules.apply({ action: { timeup: m }, by: "b" }) == null);
	const r = rules.result();
	check("when time runs out, the highest score wins", rules.view({ seat: null }).end === "time" && same(r?.ranking, [["b"], ["a"]]), JSON.stringify(r));
	check("time's up twice is refused", typeof rules.apply({ action: { timeup: m }, by: "a" }) === "string");
}

{
	// Until stuck: the race ends when everyone is stuck.
	const rules = R.race({ host: () => "a", now: () => 0 });
	rules.init({ seats: [{ id: "a", bot: false }, { id: "b", bot: false }], opts: {}, seed: 3, match: 0 });
	rules.apply({ action: { start: "new", length: "stuck", target: 0 }, by: "a" });
	const m = rules.view({ seat: null }).match;
	check("a race until stuck has no clock", rules.view({ seat: null }).ms === 0 && typeof rules.apply({ action: { timeup: m }, by: "a" }) === "string");
	rules.apply({ action: { progress: { match: m, score: 500, best: 7, moves: 200, stuck: true } }, by: "a" });
	check("one stuck, the race goes on", rules.view({ seat: null }).phase === "play");
	rules.apply({ action: { progress: { match: m, score: 300, best: 7, moves: 150, stuck: true } }, by: "b" });
	check("everyone stuck ends it", rules.view({ seat: null }).phase === "over" && rules.view({ seat: null }).end === "stuck" && same(rules.result().ranking, [["a"], ["b"]]));
}

{
	// Someone leaves: ranked last, and the race no longer waits for them.
	const rules = R.race({ host: () => "a", now: () => 0 });
	rules.init({ seats: [{ id: "a", bot: false }, { id: "b", bot: false }], opts: {}, seed: 3, match: 0 });
	rules.apply({ action: { start: "new", length: "stuck" }, by: "a" });
	const m = rules.view({ seat: null }).match;
	rules.apply({ action: { progress: { match: m, score: 10, best: 3, moves: 5, stuck: true } }, by: "a" });
	check("a leave is taken", rules.leave({ seat: "b" }) === true);
	check("and the stuck rest ends the race without them", rules.view({ seat: null }).phase === "over" && same(rules.result().ranking, [["a"], ["b"]]));
}

{
	// Two people race, one leaves (review of 2026-12-12): still a race, which the
	// one who stayed wins — never "alone" ("coop"), which the arcade's server
	// refuses for this game, losing the head-to-head and the leaver's loss.
	let t = 0;
	const rules = R.race({ host: () => "a", now: () => t });
	rules.init({ seats: [{ id: "a", bot: false }, { id: "b", bot: false }], opts: {}, seed: 1, match: 0 });
	rules.apply({ action: { start: "new" }, by: "a" });
	const m = rules.view({ seat: null }).match;
	rules.apply({ action: { progress: { match: m, score: 100, best: 5, moves: 30 } }, by: "b" });
	rules.leave({ seat: "b" });
	t = 181_000;
	rules.apply({ action: { timeup: m }, by: "a" });
	const r = rules.result();
	check("one of two leaves: the result stays ffa", r?.kind === "ffa" && !("title" in r), JSON.stringify(r?.kind));
	check("the one who stayed is first, the leaver last (whatever their score)", same(r?.ranking, [["a"], ["b"]]) && r.scores.b === 100, JSON.stringify(r?.ranking));
}

{
	// A friend who leaves during the setup: still a race (seated two), never "alone"
	// (coop), which the Worker refuses for this ffa game.
	const rules = R.race({ host: () => "a", now: () => 0 });
	rules.init({ seats: [{ id: "a", bot: false }, { id: "b", bot: false }], opts: {}, seed: 3, match: 0 });
	rules.leave({ seat: "b" });
	rules.apply({ action: { start: "new", length: "stuck" }, by: "a" });
	const m = rules.view({ seat: null }).match;
	rules.apply({ action: { progress: { match: m, score: 10, best: 3, moves: 5, stuck: true } }, by: "a" });
	const r = rules.result();
	check("seated two, one left in the setup: the result is still a race (ffa), not alone", r?.kind === "ffa" && same(rules.view({ seat: null }).players, ["a"]) && same(r.ranking, [["a"]]), JSON.stringify(r?.kind));
	const heir = R.race({ host: () => "a", now: () => 0 });
	heir.restore({ snapshot: JSON.parse(JSON.stringify(rules.snapshot())) });
	check("…and so it is for an heir", heir.result()?.kind === "ffa");
	rules.init({ seats: [{ id: "a", bot: false }], opts: {}, seed: 3, match: 1 });
	const m2 = rules.view({ seat: null }).match;
	rules.apply({ action: { progress: { match: m2, score: 10, best: 3, moves: 5, stuck: true } }, by: "a" });
	check("…and a rematch seated alone is alone again (coop)", rules.view({ seat: null }).phase === "over" && rules.result()?.kind === "coop", JSON.stringify(rules.result()?.kind));
}

{
	// Alone: a first game opens on the setup; a phone that has played before goes straight in.
	const fresh = R.race({ host: () => "me", now: () => 0, last: () => null });
	fresh.init({ seats: [{ id: "me", bot: false }], opts: {}, seed: 1, match: 0 });
	check("a first ever game opens on the setup", fresh.view({ seat: "me" }).phase === "setup");
	const back = R.race({ host: () => "me", now: () => 0, last: () => ({ size: 5, length: "stuck", target: 11 }) });
	back.init({ seats: [{ id: "me", bot: false }], opts: {}, seed: 1, match: 0 });
	let v = back.view({ seat: "me" });
	check("a card's tap, set up before, goes straight in with the last settings", v.phase === "play" && v.size === 5 && v.length === "stuck" && v.target === 11);
	const odd = R.race({ host: () => "me", now: () => 0, last: () => ({ size: 9 }) });
	odd.init({ seats: [{ id: "me", bot: false }], opts: {}, seed: 1, match: 0 });
	check("settings that no longer fit fall back to the setup", odd.view({ seat: "me" }).phase === "setup" && odd.view({ seat: "me" }).size === 4);
	back.apply({ action: { progress: { match: v.match, score: 4321, best: 9, moves: 300, stuck: true } }, by: "me" });
	const r = back.result();
	check("alone, the result is played, with a title that says how it ended", r?.kind === "coop" && same(r.ranking, [["me"]]) && r.scores.me === 4321 && r.title === "NO MOVES · 4321 POINTS", JSON.stringify(r));
	check("the title fits the end card (40 characters)", r.title.length <= 40);
	const goal = R.race({ host: () => "me", now: () => 0, last: () => ({ size: 4, length: "3", target: 8 }) });
	goal.init({ seats: [{ id: "me", bot: false }], opts: {}, seed: 1, match: 0 });
	goal.apply({ action: { progress: { match: goal.view({ seat: null }).match, score: 800, best: 8, moves: 120 } }, by: "me" });
	check("alone, building the target ends it: STACK OF 8!", goal.result()?.title === "STACK OF 8!");
}

{
	// Bots only (the host watching, every seat a bot), as the platform drives it:
	// poll whoever turn() names, roughly every 0.85 s, until there is a result.
	const playBots = (settings, seed) => {
		let t = 0;
		const rules = R.race({ host: () => "host", now: () => t, random: rngFrom(seed) });
		const seats = [{ id: "bot_1", bot: true }, { id: "bot_2", bot: true }, { id: "bot_3", bot: true }];
		rules.init({ seats, opts: {}, seed, match: 0 });
		rules.apply({ action: { start: "new", ...settings }, by: "host" });
		let polls = 0;
		while (!rules.result() && polls < 20000) {
			t += 850;
			const [who] = rules.turn();
			if (!who) break;
			rules.apply({ action: rules.bot({ seat: who }), by: who });
			polls++;
		}
		return { rules, polls, t, r: rules.result() };
	};
	const timed = playBots({ size: 4, length: "3", target: 0 }, 5);
	check("bots alone, 3 minutes: the race reaches a result", !!timed.r && timed.rules.view({ seat: null }).end === "time", JSON.stringify(timed.rules.view({ seat: null }).end));
	check("…in about 3 minutes", timed.t >= 180_000 && timed.t < 182_000, String(timed.t));
	check("…with every bot ranked, by score", timed.r.ranking.flat().length === 3 && timed.r.ranking.every((slot, i) => !i || timed.r.scores[slot[0]] < timed.r.scores[timed.r.ranking[i - 1][0]]));
	const swipes = Object.values(timed.rules.view({ seat: null }).progress).map((p) => p.moves);
	check("bots swipe at a person's pace (one every 0.55–1.25 s)", swipes.every((n) => n >= 120 && n <= 220), swipes.join(","));
	console.log(`  ·    3 min: swipes ${swipes.join(", ")}; tallest ${Object.values(timed.rules.view({ seat: null }).progress).map((p) => p.best).join(", ")}; scores ${Object.values(timed.r.scores).join(", ")}`);
	const target = playBots({ size: 4, length: "stuck", target: 8 }, 6);
	check("bots alone, to a stack of 8: one of them builds it and wins", !!target.r && target.rules.view({ seat: null }).end === "target" && target.r.ranking[0].length === 1 && target.r.seatFacts[target.r.ranking[0][0]].stack >= 8);
	const stuck = playBots({ size: 4, length: "stuck", target: 0 }, 7);
	check("bots alone, until stuck: the race ends when all are stuck", !!stuck.r && stuck.rules.view({ seat: null }).end === "stuck");
}

{
	// One person and bots: the person gets stuck early, and the bots hurry
	// through the time they had left rather than keep them waiting.
	let t = 0;
	const rules = R.race({ host: () => "me", now: () => t, random: rngFrom(9) });
	rules.init({ seats: [{ id: "me", bot: false }, { id: "bot_1", bot: true }], opts: {}, seed: 9, match: 0 });
	rules.apply({ action: { start: "new", length: "3", target: 0 }, by: "me" });
	const m = rules.view({ seat: null }).match;
	t = 20_000;
	rules.apply({ action: { bot: 1 }, by: "bot_1" });
	rules.apply({ action: { progress: { match: m, score: 50, best: 5, moves: 30, stuck: true } }, by: "me" });
	check("the person stuck, the bots hurry", rules.view({ seat: null }).hurry === true);
	let polls = 0;
	while (!rules.result() && polls < 200) {
		t += 850;
		rules.apply({ action: { bot: 1 }, by: "bot_1" });
		polls++;
	}
	const moves = rules.view({ seat: null }).progress.bot_1.moves;
	check("they finish the race in a few seconds, not minutes", !!rules.result() && polls <= 5, String(polls));
	check("having played about the time they had", moves >= 120 && moves <= 220, String(moves));
}

{
	// The worst case for hurrying (review of 2026-12-12): 5×5 until stuck, no
	// target, seven bots — thousands of swipes each. Each poll keeps to its
	// budget, and the race ends at most HURRY_CAP_MS after the person got stuck.
	for (const [length, target] of [["stuck", 0], ["5", 0], ["stuck", 11]]) {
		let t = 0;
		const rules = R.race({ host: () => "me", now: () => t, random: rngFrom(3) });
		const seats = [{ id: "me", bot: false }, ...Array.from({ length: 7 }, (_, i) => ({ id: `bot_${i}`, bot: true }))];
		rules.init({ seats, opts: {}, seed: 7, match: 0 });
		rules.apply({ action: { start: "new", size: 5, length, target }, by: "me" });
		const m = rules.view({ seat: null }).match;
		t = 1000;
		rules.apply({ action: { progress: { match: m, score: 0, best: 1, moves: 0, stuck: true } }, by: "me" });
		let polls = 0;
		let worst = 0;
		while (rules.view({ seat: null }).phase === "play" && polls < 500) {
			t += 850;
			const [who] = rules.turn();
			if (!who) break;
			const t0 = performance.now();
			rules.apply({ action: { bot: 1 }, by: who });
			worst = Math.max(worst, performance.now() - t0);
			polls++;
		}
		const v = rules.view({ seat: null });
		const label = `5×5, 7 bots, ${R.lengthLabel(length)}, ${R.targetLabel(target)}`;
		check(`${label}: over within ${R.HURRY_CAP_MS / 1000} s of the person getting stuck`, v.phase === "over" && t - 1000 <= R.HURRY_CAP_MS + 850, `${v.phase} after ${(t - 1000) / 1000} s`);
		check(`${label}: no poll over 30 ms (budget ${R.HURRY_BUDGET_MS} ms)`, worst < 30, `${worst.toFixed(1)} ms`);
		check(`${label}: every bot ranked, as it stood`, rules.result()?.ranking.flat().length === 8);
		console.log(`  ·    ${label}: ${v.end} after ${polls} polls, worst ${worst.toFixed(1)} ms`);
	}
	check("a hurried bot's quick swipe always moves something", (() => {
		const rng = rngFrom(5);
		for (let n = 0; n < 300; n++) {
			const b = Array.from({ length: 25 }, () => (rng() < 0.8 ? 1 + Math.floor(rng() * 6) : 0));
			const moves = legalMoves(b, 5);
			const pick = R.quickMove(b, 5, rng);
			if (moves.length ? !moves.includes(pick) : pick !== null) return false;
		}
		return true;
	})());
}

{
	// The heir's clock (review of 2026-12-12): the snapshot is the last change,
	// and the room may be quiet a while before the host leaves. The heir adds the
	// wall-clock time since it was taken (clamped), on its own uptime clock.
	let tHost = 0;
	let wall = 1_700_000_000_000;
	const host = R.race({ host: () => "a", now: () => tHost, wall: () => wall });
	host.init({ seats: [{ id: "a", bot: false }, { id: "b", bot: false }], opts: {}, seed: 1, match: 0 });
	host.apply({ action: { start: "new" }, by: "a" });
	tHost = 120_000;
	wall += 120_000;
	host.apply({ action: { progress: { match: 1, score: 40, best: 3, moves: 10 } }, by: "a" });
	const snap = JSON.parse(JSON.stringify(host.snapshot()));
	wall += 50_000; // 50 s of quiet, then the host leaves
	const heir = R.race({ host: () => "b", now: () => 9_000_000, wall: () => wall });
	heir.restore({ snapshot: snap });
	check("the heir's clock counts the quiet spell before the handover", heir.view({ seat: null }).elapsed === 170_000, String(heir.view({ seat: null }).elapsed));
	const skewed = R.race({ host: () => "b", now: () => 5_000, wall: () => wall - 3_600_000 });
	skewed.restore({ snapshot: snap });
	check("a wall clock behind the snapshot's adds nothing", skewed.view({ seat: null }).elapsed === 120_000, String(skewed.view({ seat: null }).elapsed));
	const far = R.race({ host: () => "b", now: () => 5_000, wall: () => wall + 86_400_000 });
	far.restore({ snapshot: snap });
	check("and a wildly ahead one adds at most QUIET_MAX_MS", far.view({ seat: null }).elapsed === 120_000 + R.QUIET_MAX_MS, String(far.view({ seat: null }).elapsed));
}

{
	// Each race has its own nonce, so a phone's saved board from one race never resumes in another on the same seed.
	const rules = R.race({ host: () => "a", now: () => 0 });
	rules.init({ seats: [{ id: "a", bot: false }], opts: {}, seed: 1, match: 0 });
	rules.apply({ action: { start: "daily" }, by: "a" });
	const one = rules.view({ seat: null });
	rules.init({ seats: [{ id: "a", bot: false }], opts: {}, seed: 2, match: 1 });
	rules.setNext?.({});
	const again = R.race({ host: () => "a", now: () => 0 });
	again.init({ seats: [{ id: "a", bot: false }], opts: {}, seed: 1, match: 0 });
	again.apply({ action: { start: "daily" }, by: "a" });
	const two = again.view({ seat: null });
	check("today's race twice: the same seed, a different race", one.seed === two.seed && Number.isInteger(one.race) && one.race !== two.race, `${one.race} ${two.race}`);
}

console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);
