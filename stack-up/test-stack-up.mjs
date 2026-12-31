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
new Function(readFileSync(new URL("./modes.js", import.meta.url), "utf8"))();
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
	check("the host starts today's race", rules.apply({ action: { start: "daily", size: 4, length: "3", target: 9, mode: "race" }, by: "pA" }) == null);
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
	check("the next game starts as this one", same(rules.nextGame(), { daily: false, size: 4, length: "3", target: 9, mode: "race", twist: "normal" }));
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
	rules.apply({ action: { start: "new", mode: "race" }, by: "a" });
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
	rules.apply({ action: { start: "new", length: "none", target: 0, mode: "race" }, by: "a" });
	const m = rules.view({ seat: null }).match;
	check("a race with no limit has no clock", rules.view({ seat: null }).ms === 0 && typeof rules.apply({ action: { timeup: m }, by: "a" }) === "string");
	rules.apply({ action: { progress: { match: m, score: 500, best: 7, moves: 200, stuck: true } }, by: "a" });
	check("one stuck, the race goes on", rules.view({ seat: null }).phase === "play");
	rules.apply({ action: { progress: { match: m, score: 300, best: 7, moves: 150, stuck: true } }, by: "b" });
	check("everyone stuck ends it", rules.view({ seat: null }).phase === "over" && rules.view({ seat: null }).end === "stuck" && same(rules.result().ranking, [["a"], ["b"]]));
}

{
	// Someone leaves: ranked last, and the race no longer waits for them.
	const rules = R.race({ host: () => "a", now: () => 0 });
	rules.init({ seats: [{ id: "a", bot: false }, { id: "b", bot: false }], opts: {}, seed: 3, match: 0 });
	rules.apply({ action: { start: "new", length: "none", mode: "race" }, by: "a" });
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
	rules.apply({ action: { start: "new", mode: "race" }, by: "a" });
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
	rules.apply({ action: { start: "new", length: "none", mode: "race" }, by: "a" });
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
	const back = R.race({ host: () => "me", now: () => 0, last: () => ({ size: 5, length: "stuck", target: 11 }) }); // kept before 2026-12-13: "until stuck" is no limit now
	back.init({ seats: [{ id: "me", bot: false }], opts: {}, seed: 1, match: 0 });
	let v = back.view({ seat: "me" });
	check("a card's tap, set up before, goes straight in with the last settings (an old \"until stuck\" is no limit)", v.phase === "play" && v.size === 5 && v.length === "none" && v.ms === 0 && v.target === 11 && v.how === "alone");
	const odd = R.race({ host: () => "me", now: () => 0, last: () => ({ size: 9 }) });
	odd.init({ seats: [{ id: "me", bot: false }], opts: {}, seed: 1, match: 0 });
	check("settings that no longer fit fall back to the setup", odd.view({ seat: "me" }).phase === "setup" && odd.view({ seat: "me" }).size === 4);
	back.apply({ action: { progress: { match: v.match, score: 4321, best: 9, moves: 300, stuck: true } }, by: "me" });
	const r = back.result();
	check("alone, the result is played, with a title that says how it ended", r?.kind === "coop" && same(r.ranking, [["me"]]) && r.scores.me === 4321 && r.title === "NO SPACE LEFT · 4321 POINTS", JSON.stringify(r));
	check("the title fits the end card (40 characters)", r.title.length <= 40);
	check("alone, stuck short of the target: solved is false", r.solved === false);
	const goal = R.race({ host: () => "me", now: () => 0, last: () => ({ size: 4, length: "3", target: 8 }) });
	goal.init({ seats: [{ id: "me", bot: false }], opts: {}, seed: 1, match: 0 });
	goal.apply({ action: { progress: { match: goal.view({ seat: null }).match, score: 800, best: 8, moves: 120 } }, by: "me" });
	check("alone, building the target ends it: STACK OF 8!", goal.result()?.title === "STACK OF 8!");
	check("…and solved is true", goal.result().solved === true);
	const free = R.race({ host: () => "me", now: () => 0, last: () => ({ size: 4, length: "3", target: 0 }) });
	free.init({ seats: [{ id: "me", bot: false }], opts: {}, seed: 1, match: 0 });
	free.apply({ action: { progress: { match: free.view({ seat: null }).match, score: 900, best: 6, moves: 150, stuck: true } }, by: "me" });
	check("alone with no target: the score decides, so no solved either way", free.result()?.kind === "coop" && !("solved" in free.result()));
}

{
	// Bots only (the host watching, every seat a bot), as the platform drives it:
	// poll whoever turn() names, roughly every 0.85 s, until there is a result.
	const playBots = (settings, seed) => {
		let t = 0;
		const rules = R.race({ host: () => "host", now: () => t, random: rngFrom(seed) });
		const seats = [{ id: "bot_1", bot: true }, { id: "bot_2", bot: true }, { id: "bot_3", bot: true }];
		rules.init({ seats, opts: {}, seed, match: 0 });
		rules.apply({ action: { start: "new", mode: "race", ...settings }, by: "host" });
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
	rules.apply({ action: { start: "new", length: "3", target: 0, mode: "race" }, by: "me" });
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
	for (const [length, target] of [["none", 0], ["5", 0], ["none", 11]]) {
		let t = 0;
		const rules = R.race({ host: () => "me", now: () => t, random: rngFrom(3) });
		const seats = [{ id: "me", bot: false }, ...Array.from({ length: 7 }, (_, i) => ({ id: `bot_${i}`, bot: true }))];
		rules.init({ seats, opts: {}, seed: 7, match: 0 });
		rules.apply({ action: { start: "new", size: 5, length, target, mode: "race" }, by: "me" });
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
	host.apply({ action: { start: "new", mode: "race" }, by: "a" });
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


// ---------------------------------------------------------------------------
console.log("\ngame lengths");

{
	check("1, 3, 5, 10 minutes or no limit", same(R.LENGTH_IDS, ["1", "3", "5", "10", "none"]) && R.LENGTHS["1"] === 60_000 && R.LENGTHS["10"] === 600_000 && R.LENGTHS.none === 0);
	check("labels: \"1 min\" … \"no limit\"", R.lengthLabel("1") === "1 min" && R.lengthLabel("10") === "10 min" && R.lengthLabel("none") === "no limit");
	const rules = R.race({ host: () => "a", now: () => 0 });
	rules.init({ seats: [{ id: "a", bot: false }, { id: "b", bot: false }], opts: {}, seed: 1, match: 0 });
	check("the host can pick each of them", R.LENGTH_IDS.every((length) => rules.apply({ action: { set: { length } }, by: "a" }) == null && rules.view({ seat: null }).length === length));
	check("…and nothing else (the old \"stuck\" id is not a choice any more)", typeof rules.apply({ action: { set: { length: "stuck" } }, by: "a" }) === "string" && typeof rules.apply({ action: { set: { length: "2" } }, by: "a" }) === "string");
	rules.apply({ action: { set: { length: "1" } }, by: "a" });
	rules.apply({ action: { start: "new" }, by: "a" });
	check("a 1 minute game has a one minute clock", rules.view({ seat: null }).ms === 60_000);
}

// ---------------------------------------------------------------------------
console.log("\nturns: one shared board, swiped in turn");

/** A table in turns: the host "a", then the seats given; started, clock at `t.now`. */
function turnsTable(seats, settings = {}, t = { now: 0 }, random = rngFrom(4)) {
	const rules = R.race({ host: () => "a", now: () => t.now, random });
	rules.init({ seats, opts: {}, seed: 5, match: 0 });
	rules.apply({ action: { start: "new", ...settings }, by: "a" });
	return rules;
}
/** A legal swipe for the shared board, and one that moves nothing (if there is one). */
const ways = (v) => {
	const moves = legalMoves(v.board, v.size);
	return { ok: moves[0], none: DIRS.find((d) => !moves.includes(d)) ?? null };
};

{
	const t = { now: 0 };
	const seats = [{ id: "a", bot: false }, { id: "b", bot: false }, { id: "bot_1", bot: true }];
	const rules = R.race({ host: () => "a", now: () => t.now, random: rngFrom(4) });
	rules.init({ seats, opts: {}, seed: 5, match: 0, first: "b" });
	let v = rules.view({ seat: "a" });
	check("with two or more players the mode is turns by default", v.phase === "setup" && v.mode === "turns");
	check("the host can pick race, or turns again", rules.apply({ action: { set: { mode: "race" } }, by: "a" }) == null && rules.view({ seat: null }).mode === "race"
		&& rules.apply({ action: { set: { mode: "turns" } }, by: "a" }) == null && typeof rules.apply({ action: { set: { mode: "relay" } }, by: "a" }) === "string");
	rules.apply({ action: { start: "new" }, by: "a" });
	v = rules.view({ seat: "b" });
	check("one shared board, in the view, and the host swipes first (not the platform's random opener)", v.how === "turns" && v.board?.length === 16 && v.board.filter(Boolean).length === 2 && v.turn === "a" && same(rules.turn(), ["a"]));
	check("no bot boards, no bot clocks", !("games" in v) && !("due" in v));
	const w = ways(v);
	check("only the player on turn may swipe", typeof rules.apply({ action: { swipe: w.ok, match: v.match }, by: "b" }) === "string" && rules.view({ seat: null }).n === 0);
	check("a bot cannot swipe out of turn either", rules.bot({ seat: "bot_1" }) === null);
	if (w.none) {
		check("a swipe that moves nothing is refused, and it is still their turn", typeof rules.apply({ action: { swipe: w.none, match: v.match }, by: "a" }) === "string" && rules.view({ seat: null }).turn === "a" && rules.view({ seat: null }).k === v.k);
	} else check("a swipe that moves nothing is refused, and it is still their turn (crafted below)", true);
	check("a swipe from an old game is refused", typeof rules.apply({ action: { swipe: w.ok, match: v.match - 1 }, by: "a" }) === "string");
	// Play the swipes ourselves, by the seat on turn, and check each one.
	const order = [];
	let credited = true;
	let landed = true;
	for (let n = 0; n < 12; n++) {
		const before = rules.view({ seat: null });
		const who = before.turn;
		order.push(who);
		const dir = who === "bot_1" ? rules.bot({ seat: who }).swipe : ways(before).ok;
		const slid = slide(before.board, before.size, dir);
		const err = rules.apply({ action: { swipe: dir, match: before.match }, by: who });
		const after = rules.view({ seat: null });
		if (err || after.phase !== "play") break;
		// The swiper's score grows by exactly what their swipe merged; nobody else's moves.
		for (const id of before.players) {
			const want = (before.progress[id].score ?? 0) + (id === who ? slid.gained : 0);
			if (after.progress[id].score !== want) credited = false;
		}
		// The board is the slide plus one new stack, the seeded k-th.
		const spawn = spawnFor(before.seed, before.k, slid.board);
		const want = slid.board.slice();
		want[spawn.at] = spawn.height;
		if (!same(after.board, want) || after.k !== before.k + 1 || after.n !== before.n + 1) landed = false;
		if (!(after.last?.by === who && after.last.dir === dir && after.last.gained === slid.gained)) landed = false;
	}
	check("turns go round in seat order: a, b, bot_1, a, …", same(order.slice(0, 6), ["a", "b", "bot_1", "a", "b", "bot_1"]), order.join(","));
	check("each swipe's points go to the swiper alone", credited);
	check("each swipe lands one new stack from the seed, and says who swiped which way for how much", landed);
	// Someone leaves: skipped from then on, placed last.
	t.now = 5000;
	const turnNow = rules.view({ seat: null }).turn;
	rules.leave({ seat: "b" });
	let seen = [];
	for (let n = 0; n < 6; n++) {
		const before = rules.view({ seat: null });
		seen.push(before.turn);
		const dir = ways(before).ok;
		rules.apply({ action: { swipe: dir, match: before.match }, by: before.turn });
	}
	check("a player who leaves is skipped", !seen.includes("b") && (turnNow !== "b" || seen[0] !== "b"), seen.join(","));
	// The clock: the game's length is the whole game.
	t.now = 180_000 + 1;
	const v2 = rules.view({ seat: null });
	rules.apply({ action: { swipe: ways(v2).ok, match: v2.match }, by: v2.turn });
	v = rules.view({ seat: null });
	check("when the clock runs out the game ends (a swipe then does not land)", v.phase === "over" && v.end === "time" && v.n === v2.n);
	const r = rules.result();
	check("the result: by score, the leaver last, a race-like ffa with the mode in its facts", r.kind === "ffa" && same(r.ranking.at(-1), ["b"]) && r.facts.how === "turns" && !("title" in r), JSON.stringify(r.ranking));
	check("…the details say turns and how many swipes", r.details.some((d) => d.label === "Mode" && d.value === "Turns") && r.details.some((d) => d.label === "Swipes" && d.value === v.n));
	// PLAY AGAIN: the next player starts.
	rules.init({ seats, opts: {}, seed: 6, match: 1 });
	v = rules.view({ seat: null });
	check("PLAY AGAIN goes straight in, still turns, and the next player round the table swipes first", v.phase === "play" && v.how === "turns" && v.turn === "b", v.turn);
	rules.init({ seats, opts: {}, seed: 7, match: 2 });
	check("…and the one after that the time after", rules.view({ seat: null }).turn === "bot_1");
	rules.init({ seats, opts: {}, seed: 8, match: 3 });
	check("…round to the host again", rules.view({ seat: null }).turn === "a");
	// The turn-wait banner's SKIP TURN.
	check("SKIP TURN passes the turn, the board as it was", rules.skip({ seat: "a" }) === true && rules.view({ seat: null }).turn === "b" && rules.view({ seat: null }).n === 0);
	check("…only for the seat on turn", rules.skip({ seat: "a" }) === false);
}

{
	// Crafted boards: a swipe that moves nothing; the target built.
	const t = { now: 0 };
	const rules = turnsTable([{ id: "a", bot: false }, { id: "b", bot: false }], { target: 9 }, t);
	const snap = JSON.parse(JSON.stringify(rules.snapshot()));
	snap.board.board = [8, 8, 0, 0, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
	rules.restore({ snapshot: snap });
	const v = rules.view({ seat: null });
	check("crafted: a swipe that moves nothing (up) is refused, and it stays a's turn", typeof rules.apply({ action: { swipe: "up", match: v.match }, by: "a" }) === "string" && rules.view({ seat: null }).turn === "a" && rules.view({ seat: null }).n === 0);
	rules.apply({ action: { swipe: "left", match: v.match }, by: "a" });
	const end = rules.view({ seat: null });
	check("building the target stack wins at once, for the one who swiped it", end.phase === "over" && end.end === "target" && end.winner === "a" && end.progress.a.score === 2 ** 9 && end.progress.a.best === 9);
	const r = rules.result();
	check("…first in the result, alone at the top", same(r.ranking[0], ["a"]) && r.seatFacts.a.reached === true && r.seatFacts.b.reached === false);
}

{
	// Bots only, in turns: the board is played out until no space is left for new chips.
	const t = { now: 0 };
	const rules = turnsTable([{ id: "bot_1", bot: true }, { id: "bot_2", bot: true }, { id: "bot_3", bot: true }], { target: 0, length: "none" }, t, rngFrom(12));
	let polls = 0;
	const order = [];
	while (!rules.result() && polls < 20000) {
		const [who] = rules.turn();
		if (!who) break;
		if (order.length < 9) order.push(who);
		const err = rules.apply({ action: rules.bot({ seat: who }), by: who });
		if (err) break;
		polls++;
	}
	const v = rules.view({ seat: null });
	check("bots take their turns in seat order", same(order, ["bot_1", "bot_2", "bot_3", "bot_1", "bot_2", "bot_3", "bot_1", "bot_2", "bot_3"]), order.join(","));
	check("the game ends when the board is out of moves", v.phase === "over" && v.end === "stuck" && !canMove(v.board, v.size), `${v.phase} ${v.end}`);
	const r = rules.result();
	const total = Object.values(v.progress).reduce((n, p) => n + p.score, 0);
	check("…the highest score wins; every swipe's points went to someone", r.ranking.flat().length === 3 && r.scores[r.ranking[0][0]] === Math.max(...Object.values(r.scores)) && total > 0);
	console.log(`  ·    3 bots in turns: ${v.n} swipes, scores ${Object.values(r.scores).join(", ")}`);
	// Equal scores share a place.
	check("equal scores share a place", same(standings(["x", "y", "z"], { x: { score: 8 }, y: { score: 8 }, z: { score: 4 } }, null), [["x", "y"], ["z"]]));
}

{
	// Phones' clocks: time's up in turns, with nobody swiping.
	const t = { now: 0 };
	const rules = turnsTable([{ id: "a", bot: false }, { id: "b", bot: false }], { length: "1" }, t);
	const m = rules.view({ seat: null }).match;
	check("turns: time's up early is refused", rules.apply({ action: { timeup: m }, by: "b" }) === "not yet");
	t.now = 60_000;
	check("turns: time's up at the end of the clock ends the game", rules.apply({ action: { timeup: m }, by: "b" }) == null && rules.view({ seat: null }).end === "time");
	check("turns: a phone's own progress is not taken (one board)", (() => {
		const x = turnsTable([{ id: "a", bot: false }, { id: "b", bot: false }]);
		return typeof x.apply({ action: { progress: { match: x.view({ seat: null }).match, score: 999, best: 9 } }, by: "b" }) === "string";
	})());
}

{
	// People beside the host on one phone (sameDevice): they can only take turns.
	const rules = R.race({ host: () => "a", now: () => 0, last: () => ({ size: 4, length: "3", target: 9, mode: "race" }) });
	rules.init({ seats: [{ id: "a", bot: false }, { id: "bot_1", bot: true, local: true }, { id: "bot_2", bot: true }], opts: {}, seed: 1, match: 0 });
	let v = rules.view({ seat: "a" });
	check("a person beside you is a person: friends' first game opens on the setup", v.phase === "setup" && same(v.bots, ["bot_2"]));
	rules.apply({ action: { start: "new", mode: "race" }, by: "a" });
	v = rules.view({ seat: "a" });
	check("…and the game is turns, even with race picked", v.how === "turns" && v.turn === "a");
	rules.apply({ action: { swipe: ways(v).ok, match: v.match }, by: "a" });
	check("…the person beside you swipes next (the platform hands them the phone; no bot plays them)", same(rules.turn(), ["bot_1"]) && rules.bot({ seat: "bot_1" }) === null);
	v = rules.view({ seat: "bot_1" });
	check("…and their swipe counts for them", rules.apply({ action: { swipe: ways(v).ok, match: v.match }, by: "bot_1" }) == null && rules.view({ seat: null }).progress.bot_1.moves === 1);
	check("…nobody here is kept for RESUME (other people)", rules.view({ seat: null }).keep === false);
}

{
	// Records: turns scores are a share of one board; the facts say which mode it was.
	const alone = R.race({ host: () => "me", now: () => 0, last: () => ({ size: 4, length: "3", target: 8 }) });
	alone.init({ seats: [{ id: "me", bot: false }], opts: {}, seed: 1, match: 0 });
	alone.apply({ action: { progress: { match: alone.view({ seat: null }).match, score: 80, best: 4, moves: 9, stuck: true } }, by: "me" });
	const race = R.race({ host: () => "a", now: () => 0 });
	race.init({ seats: [{ id: "a", bot: false }, { id: "b", bot: false }], opts: {}, seed: 1, match: 0 });
	race.apply({ action: { start: "new", mode: "race", target: 0, length: "none" }, by: "a" });
	race.leave({ seat: "b" });
	race.apply({ action: { progress: { match: race.view({ seat: null }).match, score: 8, best: 3, moves: 2, stuck: true } }, by: "a" });
	check("facts.how: alone, race or turns", alone.result()?.facts.how === "alone" && race.result()?.facts.how === "race");
	const manifest = JSON.parse(readFileSync(new URL("./game.json", import.meta.url), "utf8"));
	const rec = (id) => manifest.records.find((r) => r.id === id);
	check("game.json: Best score and Tallest stack only from alone and race, in normal play", ["score", "stack"].every((id) => same(rec(id)?.when, { "facts.how": { in: ["alone", "race"] }, "facts.mode": null })));
}

// ---------------------------------------------------------------------------
console.log("\nresume: a game left alone, kept on the phone");

{
	// Alone with two bots, in turns: put away mid-game, then opened again in a new tab (new ids).
	let t = 50_000;
	let wall = 1_700_000_000_000;
	let kept = null;
	const seats1 = [{ id: "me-1", bot: false }, { id: "bot_a", bot: true }, { id: "bot_b", bot: true }];
	const one = R.race({ host: () => "me-1", now: () => t, wall: () => wall, random: rngFrom(3), last: () => ({ size: 4, length: "3", target: 0, mode: "turns" }), kept: () => kept });
	one.init({ seats: seats1, opts: {}, seed: 1, match: 0 });
	let v = one.view({ seat: "me-1" });
	check("alone with bots, set up before: straight in, kept on this phone", v.phase === "play" && v.how === "turns" && v.keep === true);
	for (let n = 0; n < 7; n++) {
		const before = one.view({ seat: null });
		const who = before.turn;
		one.apply({ action: who === "me-1" ? { swipe: ways(before).ok, match: before.match } : one.bot({ seat: who }), by: who });
	}
	t += 40_000;
	const was = one.view({ seat: null });
	kept = { snap: JSON.parse(JSON.stringify(one.snapshot())) }; // what the page stores
	// Hours later, a new tab: other ids, the clock far on.
	t = 9_000;
	wall += 3 * 3600_000;
	const seats2 = [{ id: "me-2", bot: false }, { id: "bot_x", bot: true }, { id: "bot_y", bot: true }];
	const two = R.race({ host: () => "me-2", now: () => t, wall: () => wall, random: rngFrom(9), last: () => ({ size: 4, length: "3", target: 0, mode: "turns" }), kept: () => kept });
	two.init({ seats: seats2, opts: {}, seed: 2, match: 0 });
	v = two.view({ seat: "me-2" });
	check("opened again: RESUME is offered first, not a new game", v.phase === "resume" && v.resume?.how === "turns" && v.resume.bots === 2 && v.resume.score === was.progress["me-1"].score, JSON.stringify(v.resume));
	check("…saying the time it had left", v.resume.left === 180_000 - was.elapsed, `${v.resume.left} vs ${180_000 - was.elapsed}`);
	check("…nobody on turn meanwhile", two.turn().length === 0);
	check("only the host answers it", typeof two.apply({ action: { resume: true }, by: "bot_x" }) === "string");
	two.apply({ action: { resume: true }, by: "me-2" });
	v = two.view({ seat: "me-2" });
	check("RESUME: the same board, scores and swipes", v.phase === "play" && same(v.board, was.board) && v.n === was.n && v.k === was.k && v.match === was.match);
	check("…on today's seats: me-1 → me-2, bot_a → bot_x, bot_b → bot_y", same(v.players, ["me-2", "bot_x", "bot_y"]) && v.progress["me-2"].score === was.progress["me-1"].score && v.progress.bot_y.score === was.progress.bot_b.score
		&& v.turn === { "me-1": "me-2", bot_a: "bot_x", bot_b: "bot_y" }[was.turn], JSON.stringify(v.progress));
	check("…and the clock where it stood (the time away is not counted)", v.elapsed === was.elapsed, `${v.elapsed} vs ${was.elapsed}`);
	const who = v.turn;
	check("…and play goes on", two.apply({ action: who === "me-2" ? { swipe: ways(v).ok, match: v.match } : two.bot({ seat: who }), by: who }) == null && two.view({ seat: null }).n === was.n + 1);
	// NEW GAME instead.
	const three = R.race({ host: () => "me-3", now: () => 0, last: () => ({ size: 5, length: "1", target: 0, mode: "turns" }), kept: () => kept });
	three.init({ seats: [{ id: "me-3", bot: false }, { id: "bot_1", bot: true }, { id: "bot_2", bot: true }], opts: {}, seed: 3, match: 0 });
	three.apply({ action: { resume: false }, by: "me-3" });
	v = three.view({ seat: null });
	check("NEW GAME instead: a fresh game on the last settings", v.phase === "play" && v.n === 0 && v.size === 5 && v.length === "1" && v.board.filter(Boolean).length === 2);
	// Not offered: another table, or friends.
	const other = R.race({ host: () => "me", now: () => 0, last: () => null, kept: () => kept });
	other.init({ seats: [{ id: "me", bot: false }, { id: "bot_1", bot: true }], opts: {}, seed: 3, match: 0 });
	check("not offered at a table of another shape (one bot, not two): the setup as before", other.view({ seat: null }).phase === "setup");
	const friends = R.race({ host: () => "me", now: () => 0, last: () => null, kept: () => kept });
	friends.init({ seats: [{ id: "me", bot: false }, { id: "pal", bot: false }, { id: "bot_1", bot: true }], opts: {}, seed: 3, match: 0 });
	check("…nor with a friend at the table", friends.view({ seat: null }).phase === "setup" && friends.view({ seat: null }).keep === false);
	const over = R.race({ host: () => "me", now: () => 0, last: () => null, kept: () => ({ snap: { ...kept.snap, phase: "over" } }) });
	over.init({ seats: [{ id: "me", bot: false }, { id: "bot_1", bot: true }, { id: "bot_2", bot: true }], opts: {}, seed: 3, match: 0 });
	check("…nor for a game that was over", over.view({ seat: null }).phase === "setup");
	const junk = R.race({ host: () => "me", now: () => 0, last: () => null, kept: () => ({ snap: { phase: "play", players: "x" } }) });
	junk.init({ seats: [{ id: "me", bot: false }], opts: {}, seed: 3, match: 0 });
	check("…nor for something that is not a game", junk.view({ seat: null }).phase === "setup");
	// PLAY AGAIN after a resumed game: never offered again in the same run.
	two.init({ seats: seats2, opts: {}, seed: 4, match: 1 });
	check("PLAY AGAIN after a resumed game goes straight into a new one", two.view({ seat: null }).phase === "play" && two.view({ seat: null }).n === 0);
}

{
	// Alone, no bots, a race board on the phone: the rules keep the clock; the page keeps the board (its own `current`).
	let t = 0;
	let kept = null;
	const one = R.race({ host: () => "p1", now: () => t, last: () => ({ size: 4, length: "5", target: 9 }), kept: () => kept });
	one.init({ seats: [{ id: "p1", bot: false }], opts: {}, seed: 1, match: 0 });
	const m = one.view({ seat: null }).match;
	t = 70_000;
	one.apply({ action: { progress: { match: m, score: 120, best: 5, moves: 30 } }, by: "p1" });
	kept = { snap: JSON.parse(JSON.stringify(one.snapshot())) };
	const was = one.view({ seat: null });
	const two = R.race({ host: () => "p2", now: () => 5, last: () => ({ size: 4, length: "5", target: 9 }), kept: () => kept });
	two.init({ seats: [{ id: "p2", bot: false }], opts: {}, seed: 2, match: 0 });
	check("alone: RESUME offered", two.view({ seat: null }).phase === "resume" && two.view({ seat: null }).resume.how === "alone" && two.view({ seat: null }).resume.left === 230_000);
	two.apply({ action: { resume: true }, by: "p2" });
	const v = two.view({ seat: "p2" });
	check("alone: the same race (seed and race nonce: the page's saved board matches), score and clock", v.phase === "play" && v.seed === was.seed && v.race === was.race && v.progress.p2.score === 120 && v.elapsed === 70_000);
	two.apply({ action: { progress: { match: v.match, score: 140, best: 5, moves: 31, stuck: true } }, by: "p2" });
	check("alone: and it ends as it would have", two.result()?.kind === "coop" && two.result().title === "NO SPACE LEFT · 140 POINTS");
}

{
	// Alone with a bot in a race: the bot's own board comes back too.
	let t = 0;
	let kept = null;
	const one = R.race({ host: () => "p1", now: () => t, random: rngFrom(2), last: () => ({ size: 4, length: "3", target: 0, mode: "race" }), kept: () => kept });
	one.init({ seats: [{ id: "p1", bot: false }, { id: "bot_1", bot: true }], opts: {}, seed: 1, match: 0 });
	for (let k = 0; k < 10; k++) {
		t += 900;
		one.apply({ action: { bot: 1 }, by: "bot_1" });
	}
	kept = { snap: JSON.parse(JSON.stringify(one.snapshot())) };
	const was = one.view({ seat: null }).progress.bot_1;
	const two = R.race({ host: () => "p9", now: () => 0, random: rngFrom(2), last: () => null, kept: () => kept });
	two.init({ seats: [{ id: "p9", bot: false }, { id: "bot_7", bot: true }], opts: {}, seed: 2, match: 0 });
	two.apply({ action: { resume: true }, by: "p9" });
	const v = two.view({ seat: null });
	check("race with a bot: resumed, the bot's score and swipes as they were, and it swipes on", v.how === "race" && v.progress.bot_7.moves === was.moves && v.progress.bot_7.score === was.score && same(two.turn(), ["bot_7"]));
}

console.log("\nbot levels (the platform's Easy / Medium / Hard)");
{
	const lv = (botLevel) => {
		const r = R.race({ host: () => "me" });
		r.init({ seats: [{ id: "me", bot: false }, { id: "bot_1", bot: true }], seed: 1, match: 0, opts: botLevel ? { botLevel } : {} });
		return r;
	};
	check("the level comes in init's opts; missing or unknown is medium", lv("hard").snapshot().botLevel === "hard" && lv("easy").snapshot().botLevel === "easy" && lv().snapshot().botLevel === "medium" && lv("x").snapshot().botLevel === "medium");
	const heir = R.race({ host: () => "me" });
	heir.restore({ snapshot: lv("hard").snapshot() });
	check("a restored game keeps its level", heir.snapshot().botLevel === "hard");
	// The same seeded boards, a bot of each level playing 4x4 to the end (or 400 swipes): the score it reaches and the slowest swipe.
	const rng = R.rngFrom(77);
	const stats = (level) => {
		let score = 0;
		let best = 0;
		let slowest = 0;
		const N = 12;
		for (let seed = 1; seed <= N; seed++) {
			let g = newGame(seed, 4);
			const L = R.BOT[level];
			for (let n = 0; n < 3000 && !g.stuck; n++) {
				const t0 = performance.now();
				const dir = chooseMove(g.board, 4, rng, L.noise, L.sample);
				slowest = Math.max(slowest, performance.now() - t0);
				g = play(g, dir).game;
			}
			score += g.score;
			best += g.best;
		}
		return { score: score / N, best: best / N, slowest };
	};
	const e = stats("easy");
	const m = stats("medium");
	const h = stats("hard");
	console.log(`  (12 boards, up to 3000 swipes: score easy ${e.score.toFixed(0)}, medium ${m.score.toFixed(0)}, hard ${h.score.toFixed(0)}; tallest ${e.best.toFixed(1)} / ${m.best.toFixed(1)} / ${h.best.toFixed(1)}; slowest swipe ${Math.max(e.slowest, m.slowest, h.slowest).toFixed(1)} ms)`);
	check("hard scores more than medium, medium more than easy", h.score > m.score && m.score > e.score);
	check("no swipe takes over 30 ms at any level", Math.max(e.slowest, m.slowest, h.slowest) < 30);
	check("the pace: hard swipes quicker than medium, medium quicker than easy", R.BOT.hard.pace < R.BOT.medium.pace && R.BOT.medium.pace < R.BOT.easy.pace);
}

// ---------------------------------------------------------------------------
console.log("\nchallenges: zen, sprint (shared/modes.js); a day's chips are always normal");

{
	let t = 1_000;
	const solo = [{ id: "me", bot: false }];
	const table = [{ id: "a", bot: false }, { id: "b", bot: false }];
	const open = (seats, setup, start = { start: "new" }, last = null) => {
		const rules = R.race({ host: () => seats[0].id, now: () => t, random: () => 0.5, last: () => last });
		rules.init({ seats, opts: {}, seed: 3, match: 0 });
		let why = null;
		if (rules.view({ seat: null }).phase === "setup") {
			why = rules.apply({ action: { set: setup }, by: seats[0].id });
			if (!why) rules.apply({ action: start, by: seats[0].id });
		}
		return { rules, why, v: rules.view({ seat: seats[0].id }) };
	};
	const report = (rules, by, over) => rules.apply({ action: { progress: { match: rules.view({ seat: null }).match, score: 40, best: 3, moves: 20, stuck: false, ...over } }, by });

	// Zen: no clock, no failing, solved only on completion.
	{
		t = 1_000;
		const { rules, v } = open(solo, { twist: "zen", length: "1", target: 8 });
		check("zen has no clock, whatever length was picked, and keeps the target", v.run === "zen" && v.ms === 0 && v.length === "none" && v.target === 8);
		t += 10 * 60_000;
		rules.apply({ action: { tick: 1 }, by: "me" });
		check("zen: ten minutes on, still playing", rules.view({ seat: null }).phase === "play");
		report(rules, "me", { stuck: true, best: 5 });
		const r = rules.result();
		check("zen: a full board ends it without a fail: solved is absent, never false", r && !("solved" in r) && r.facts.mode === "zen");
		const z = open(solo, { twist: "zen", length: "3", target: 8 });
		report(z.rules, "me", { best: 8, score: 900 });
		const zr = z.rules.result();
		check("zen: the target built is solved: true, facts.mode zen", zr?.solved === true && zr.facts.mode === "zen" && zr.facts.how === "alone");
		const none = open(solo, { twist: "zen", target: 0 });
		report(none.rules, "me", { stuck: true });
		check("zen with no target never reaches solved", !("solved" in none.rules.result()));
		check("zen's own picks survive in the next game (PLAY AGAIN)", same(rules.nextGame(), { daily: false, size: 4, length: "1", target: 8, mode: "turns", twist: "zen" }), JSON.stringify(rules.nextGame()));
	}
	{
		const { why } = open(table, { twist: "zen" });
		check("zen is solo only: the host cannot pick it at a table", typeof why === "string");
		const loc = R.race({ host: () => "a", now: () => 0, last: () => ({ size: 4, length: "3", target: 9, twist: "zen" }) });
		loc.init({ seats: table, opts: {}, seed: 1, match: 0 });
		loc.apply({ action: { set: {} }, by: "a" });
		loc.apply({ action: { start: "new" }, by: "a" });
		check("…and a kept zen setting runs normal at a table", loc.view({ seat: null }).run === "normal" && loc.view({ seat: null }).ms === 180_000);
	}

	// Sprint: a stack of six in a minute.
	{
		t = 1_000;
		const { rules, v } = open(solo, { twist: "sprint", length: "10", target: 11 });
		check("sprint: one minute, a stack of 6, whatever was picked", v.run === "sprint" && v.ms === 60_000 && v.length === "1" && v.target === 6);
		check("sprint's picks are kept for the next game", rules.nextGame().length === "10" && rules.nextGame().target === 11 && rules.nextGame().twist === "sprint");
		t += 61_000;
		rules.apply({ action: { timeup: v.match }, by: "me" });
		const r = rules.result();
		check("sprint times out: solved is false, facts.mode sprint", r?.solved === false && r.facts.mode === "sprint" && r.facts.how === "alone", JSON.stringify(r));
		const w = open(solo, { twist: "sprint" });
		report(w.rules, "me", { best: 6, score: 300 });
		check("sprint solved in time: solved true, facts.mode sprint", w.rules.result()?.solved === true && w.rules.result().facts.mode === "sprint");
	}
	{
		t = 1_000;
		const { rules, v } = open(table, { twist: "sprint", mode: "race" });
		check("sprint is offered at a table: a race to a stack of 6", v.run === "sprint" && v.how === "race" && v.target === 6 && v.ms === 60_000);
		report(rules, "a", { best: 6 });
		const r = rules.result();
		check("…first to the stack wins, the result an ffa with facts.mode sprint", r.kind === "ffa" && same(r.ranking[0], ["a"]) && r.facts.mode === "sprint" && !("solved" in r));
	}

	// A day's chips are always normal.
	for (const twist of ["zen", "sprint"]) {
		t = 1_000;
		const { rules, v } = open(solo, { twist, length: "5", target: 10 }, { start: "daily" });
		report(rules, "me", { stuck: true, best: 4 });
		const r = rules.result();
		check(`today's chips with ${twist} picked run normal: own length and target, no facts.mode`, v.run === "normal" && v.daily != null && v.length === "5" && v.target === 10 && !("mode" in r.facts) && r.facts.daily === true);
	}
	{
		const { rules } = open(solo, { twist: "zen" }, { start: "daily" });
		check("…and the pick is still zen for the next (not a day's) game", rules.nextGame().twist === "zen");
	}

	// Persistence: the pick comes back from the phone's kept settings, and through a snapshot.
	{
		t = 1_000;
		const kept = JSON.parse(JSON.stringify(R.settingsOf({ size: 5, length: "10", target: 11, mode: "race", twist: "sprint" })));
		check("settings round-trip through storage with the challenge", same(R.settingsOf(kept), kept) && kept.twist === "sprint" && R.validSettings(kept));
		check("an old kept setting (no challenge) reads as normal", R.settingsOf({ size: 4, length: "3", target: 9 }).twist === "normal");
		const first = open(solo, {}, { start: "new" }, kept);
		check("a first game on a phone with a kept sprint opens straight in as a sprint", first.v.run === "sprint" && first.v.size === 5 && first.v.ms === 60_000);
		const snap = JSON.parse(JSON.stringify(first.rules.snapshot()));
		const heir = R.race({ host: () => "me", now: () => t, random: () => 0.5 });
		heir.restore({ snapshot: snap });
		check("a snapshot (RESUME, an heir) keeps the challenge and the picks", heir.view({ seat: null }).run === "sprint" && heir.nextGame().twist === "sprint" && heir.nextGame().length === "10" && heir.nextGame().target === 11);
	}
}

console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);
