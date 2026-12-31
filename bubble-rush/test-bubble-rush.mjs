#!/usr/bin/env node
/**
 * test-bubble-rush.mjs — the flight of a bubble, scoring, a tap judged on the
 * tapping phone and taken by the host, the round as the platform runs it, and
 * bots, with no field drawn.
 *
 *   node bubble-rush/test-bubble-rush.mjs
 *
 * Every phone draws every bubble from the round clock, so a bubble must be
 * fixed when it spawns, and the same seed must spawn the same field. A tap is
 * judged on the phone that made it (Lokesh, 2026-11-21) and the host takes its
 * word, so the two must come to the same score for every tap: pops, denials,
 * bombs, misses, streaks broken by a pause, two phones on one bubble. And the
 * whole round is plain JSON, so the heir's copy must carry on exactly as the
 * host would have.
 */
import { readFileSync } from "node:fs";

// The rules alone: no document, no platform.
new Function(readFileSync(new URL("./bubble-rush-rules.js", import.meta.url), "utf8"))();
const R = globalThis.bubbleRushRules;
const {
	ROUND_MS, COUNT_MS, FRENZY_MS, HZ, STUN_MS, STREAK_MS, KEEP_MS, LEAD_MS, BOT_EVERY_MS,
	rngFrom, riseMs, bombChance, spawnInterval, makeBubble, pack, unpack, progress, position, alive, multiplier, popPoints,
	hitTest, judgeTap, tapTime, teamScores, ranking, teamRanking, botPick, game,
} = R;

let failures = 0;
const check = (label, ok, detail = "") => {
	console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
	if (!ok) failures++;
};
const clone = (v) => JSON.parse(JSON.stringify(v));
const dt = 1 / HZ;

/** A whole round's spawns, as the host makes them. */
function field(seed, mode, players = 2) {
	const rng = rngFrom(seed);
	const out = [];
	for (let t = 0, id = 1; t < ROUND_MS; t += spawnInterval(t, players)) out.push(makeBubble(rng, id++, t, mode));
	return out;
}

// ---------------------------------------------------------------------------
console.log("\nthe seed");

{
	const a = field(7, "ffa");
	check("the same seed spawns the same round", JSON.stringify(a) === JSON.stringify(field(7, "ffa")));
	check("another seed spawns another", JSON.stringify(a) !== JSON.stringify(field(8, "ffa")));
	const back = a.map((b) => unpack(pack(b)));
	check("a bubble survives the wire's packing unchanged", JSON.stringify(back) === JSON.stringify(a));
}

// ---------------------------------------------------------------------------
console.log("\na bubble's flight");

{
	const b = { id: 1, k: "n", s: 1, team: null, r: 0.05, pts: 20, born: 1000, dur: 4000, x0: 0.5, amp: 0.04, freq: 2, ph: 0 };
	check("not yet there before it is born", !alive(b, 999));
	check("there from birth to the top", alive(b, 1000) && alive(b, 3000) && alive(b, 5000));
	check("gone after", !alive(b, 5001));
	check("starts below the field", position(b, 1000).y > 1);
	check("ends above it", position(b, 5000).y < 0);
	check("rises steadily", position(b, 2000).y > position(b, 3000).y && position(b, 3000).y > position(b, 4000).y);
	const xs = Array.from({ length: 41 }, (_, i) => position(b, 1000 + i * 100).x);
	check("wobbles within its amplitude", xs.every((x) => Math.abs(x - 0.5) <= 0.04 + 1e-9) && Math.max(...xs) - Math.min(...xs) > 0.06);
	check("progress runs 0 → 1", progress(b, 1000) === 0 && progress(b, 5000) === 1);
}

{
	const all = field(3, "ffa", 4);
	check("every bubble starts on the field", all.every((b) => b.x0 - b.amp >= 0 && b.x0 + b.amp <= 1));
	const golden = all.filter((b) => b.k === "g");
	const plain = all.filter((b) => b.k === "n");
	check("golden ones rise faster than plain ones born alongside", golden.every((g) => g.dur < riseMs(g.born) * 0.7));
	check("small ones are quicker than big ones", plain.filter((b) => b.pts === 30).every((b) => b.dur < riseMs(b.born)));
}

// ---------------------------------------------------------------------------
console.log("\nthe ramp");

check("bubbles rise faster as the round goes on", riseMs(0) === 5200 && riseMs(ROUND_MS) === 3200);
check("bombs grow commoner", bombChance(0) === 0.08 && Math.abs(bombChance(ROUND_MS) - 0.16) < 1e-9);
check("spawns quicken", spawnInterval(40_000, 2) < spawnInterval(0, 2));
check("…with more players", spawnInterval(0, 8) < spawnInterval(0, 2));
check("…and again in the frenzy", spawnInterval(ROUND_MS - FRENZY_MS, 2) < spawnInterval(ROUND_MS - FRENZY_MS - 1, 2) * 0.75);
check("…but never past the floor", spawnInterval(ROUND_MS - 1, 8) >= 90);

{
	// Mixes over many rounds, so one unlucky seed cannot fail it.
	const all = Array.from({ length: 30 }, (_, i) => field(100 + i, "ffa")).flat();
	const share = (k) => all.filter((b) => b.k === k).length / all.length;
	check("about 5% golden", share("g") > 0.03 && share("g") < 0.07, share("g").toFixed(3));
	check("about 12% bombs", share("x") > 0.09 && share("x") < 0.15, share("x").toFixed(3));
	check("free-for-all colours nothing", all.every((b) => b.team === null));
	const teams = Array.from({ length: 10 }, (_, i) => field(200 + i, "teams")).flat();
	const plain = teams.filter((b) => b.k === "n");
	const a = plain.filter((b) => b.team === "A").length / plain.length;
	check("TEAMS colours plain bubbles about half and half", a > 0.45 && a < 0.55, a.toFixed(3));
	check("…and leaves golden and bombs neutral", teams.filter((b) => b.k !== "n").every((b) => b.team === null));
}

// ---------------------------------------------------------------------------
console.log("\npoints and places");

{
	check("the multiplier steps up every four pops", [0, 3, 4, 7, 8, 12].map(multiplier).join() === "1,1,2,2,3,4");
	check("…and stops at ×5", multiplier(16) === 5 && multiplier(400) === 5);
	const small = { k: "n", team: null, pts: 30 };
	const bomb = { k: "x", team: null, pts: -25 };
	check("a pop is its points times the multiplier", popPoints(small, "ffa", "A", 8).pts === 90);
	check("a bomb is −25, never multiplied", popPoints(bomb, "ffa", "A", 20).pts === -25 && popPoints(bomb, "ffa", "A", 20).kind === "bomb");
	const theirs = { k: "n", team: "B", pts: 30 };
	check("the other side's colour is denied for nothing", popPoints(theirs, "teams", "A", 8).pts === 0 && popPoints(theirs, "teams", "A", 8).kind === "deny");
	check("your own colour scores", popPoints(theirs, "teams", "B", 0).pts === 30);
	const scores = { a: 120, b: 80, c: 120, d: 0 };
	check("best first; equal scores share a place", JSON.stringify(ranking(scores, ["a", "b", "c", "d"])) === '[["a","c"],["b"],["d"]]');
	const ts = teamScores({ a: 90, b: 30, c: 70 }, ["a", "b"], ["c"]);
	check("a team scores its players' average", ts.A === 60 && ts.B === 70);
	check("an empty side scores nothing, not NaN", teamScores({ a: 5 }, ["a"], []).B === 0);
	check("the higher average wins", JSON.stringify(teamRanking({ a: 90, b: 30, c: 70 }, ["a", "b"], ["c"])) === '[["c"],["a","b"]]');
	check("a team tie is one place", teamRanking({ a: 50, c: 50 }, ["a"], ["c"]).length === 1);
}

// ---------------------------------------------------------------------------
// The round, as the platform runs it. The host is "host"; `start` opens a
// round in `mode` with `seats` and plays the countdown out. `place` swaps the
// field for hand-made bubbles (through restore, as an heir would get them)
// and stops spawning, so a test knows exactly what is under a finger.

const person = (id, team = "A") => ({ id, name: id, team, bot: false });
const robot = (id, team = "A") => ({ id, name: id, team, bot: true });

function start(seats, mode = null, seed = 1) {
	const g = game({ isHost: (id) => id === "host" });
	g.init({ seats, opts: {}, seed, match: 0 });
	g.apply({ action: { mode: mode ?? "ffa" }, by: "host" });
	g.apply({ action: { start: true }, by: "host" });
	for (let i = 0; i < 200 && g.view({ seat: null }).phase !== "play"; i++) g.tick({ inputs: {}, dt });
	return g;
}
/** A still bubble (no wobble) centred at x, at height y, at the round's time now. */
function still(g, id, x, y, kind = "n", team = null) {
	const t = g.snapshot().t;
	const size = kind === "g" ? R.GOLDEN : kind === "x" ? R.BOMB : R.SIZES[0];
	const dur = 4000;
	const p = (1.08 - y) / 1.16; // where in its flight it is at height y
	return { id, k: kind, s: kind === "n" ? 0 : null, team, r: size.r, pts: size.pts, born: Math.round(t - p * dur), dur, x0: x, amp: 0, freq: 1, ph: 0 };
}
/** The bell and the grace after it (GRACE_MS): tick until the round is over. */
function bell(g) {
	for (let i = 0; i < 20 && g.view({ seat: null }).phase !== "over"; i++) g.tick({ inputs: {}, dt });
}
function place(g, bubbles) {
	const s = clone(g.snapshot());
	s.bubbles = bubbles;
	s.spawnAt = ROUND_MS; // nothing else comes
	g.restore({ snapshot: s });
}
/** A pop of bubble `b`, judged on a phone drawing round time `t`, as bubble-rush.js sends it. */
function tapOn(g, b, t = g.snapshot().t) {
	const p = position(b, t);
	return { tap: { b: b.id, x: p.x, y: p.y, t: tapTime(t) } };
}
/** A tap on empty field at (x, y): a miss, as the phone judged it. */
const tapAt = (x, y, t) => ({ tap: { b: null, x, y, t: tapTime(t) } });

console.log("\nscoring, the streak and what breaks it");

{
	const g = start([person("host"), person("p2")]);
	let v = g.view({ seat: "host" });
	check("START plays a 3-2-1 and the round is on", v.phase === "play" && v.t >= 0 && v.t < 200, JSON.stringify({ phase: v.phase, t: v.t }));
	const row = Array.from({ length: 10 }, (_, i) => still(g, 100 + i, 0.1 + i * 0.08, 0.5));
	place(g, row);
	const got = [];
	for (let i = 0; i < 9; i++) {
		const before = g.view({ seat: null }).scores.host ?? 0;
		check(`pop ${i + 1} is accepted`, g.apply({ action: tapOn(g, row[i]), by: "host" }) == null);
		got.push((g.view({ seat: null }).scores.host ?? 0) - before);
		g.tick({ inputs: {}, dt });
	}
	check("small bubbles score 30, ×2 from the 5th pop, ×3 from the 9th", got.join() === "30,30,30,30,60,60,60,60,90", got.join());
	const s = g.snapshot();
	check("the streak counts the pops", s.streaks.host === 9);
	check("…and the event says what it was worth", s.events.at(-1).pts === 90 && s.events.at(-1).mult === 3 && s.events.at(-1).by === "host");

	// A miss breaks it.
	check("a tap on empty field is no refusal: it is a miss", g.apply({ action: tapAt(0.5, 0.05, s.t), by: "host" }) == null);
	check("…it scores nothing and breaks the streak", g.snapshot().streaks.host === 0 && g.view({ seat: null }).scores.host === 450);
	const before = g.view({ seat: null }).scores.host;
	g.apply({ action: tapOn(g, row[9]), by: "host" });
	check("the next pop starts again at ×1", g.view({ seat: null }).scores.host - before === 30);
}

{
	// A pause between pops breaks it too.
	const g = start([person("host")]);
	const a = still(g, 1, 0.3, 0.5);
	const b = still(g, 2, 0.6, 0.5);
	place(g, [a, b]);
	for (let i = 0; i < 4; i++) {
		const s = clone(g.snapshot());
		s.bubbles.push(still(g, 10 + i, 0.2 + i * 0.1, 0.3));
		g.restore({ snapshot: s });
		g.apply({ action: tapOn(g, g.snapshot().bubbles.at(-1)), by: "host" });
	}
	check("four pops: the streak is 4", g.snapshot().streaks.host === 4);
	for (let i = 0; i < Math.ceil(STREAK_MS / 100) + 1; i++) g.tick({ inputs: {}, dt });
	const s = g.snapshot();
	place(g, [still(g, 3, 0.5, 0.5)]);
	const was = g.view({ seat: null }).scores.host;
	g.apply({ action: tapOn(g, g.snapshot().bubbles[0]), by: "host" });
	check(`a pop after more than ${STREAK_MS} ms is back at ×1`, g.view({ seat: null }).scores.host - was === 30 && g.snapshot().streaks.host === 1, `${g.view({ seat: null }).scores.host - was}`);
	check("the view's streak is a live one: the phone works out the break itself", Array.isArray(g.view({ seat: "host" }).st.host) && s.lastPop.host < s.t - STREAK_MS);
}

console.log("\nbombs and the stun");

{
	const g = start([person("host"), robot("bot_1")]);
	const bomb = still(g, 1, 0.5, 0.5, "x");
	const target = still(g, 2, 0.2, 0.9);
	const others = [3, 4, 5, 6].map((id, i) => still(g, id, 0.15 + i * 0.2, 0.7));
	place(g, [bomb, target, ...others]);
	for (const b of others.slice(0, 3)) {
		g.apply({ action: tapOn(g, b), by: "host" });
		g.tick({ inputs: {}, dt });
	}
	const before = g.view({ seat: null }).scores.host;
	check("a bomb is popped like anything else", g.apply({ action: tapOn(g, bomb), by: "host" }) == null);
	check("…it costs 25", g.view({ seat: null }).scores.host - before === -25, `${g.view({ seat: null }).scores.host - before}`);
	check("…it breaks the streak", g.snapshot().streaks.host === 0);
	const v = g.view({ seat: "host" });
	check(`…and stuns for ${STUN_MS} ms (the view says how long is left)`, v.stun.host === STUN_MS, JSON.stringify(v.stun));
	check("a stunned player's tap is refused", g.apply({ action: tapOn(g, target), by: "host" }) === "stunned");
	check("…and the bubble is still there", g.snapshot().bubbles.some((b) => b.id === target.id));
	for (let i = 0; i < STUN_MS / 100; i++) g.tick({ inputs: {}, dt });
	const woke = g.apply({ action: tapOn(g, target), by: "host" });
	check("the stun wears off on the round clock", woke == null && !("host" in g.view({ seat: null }).stun), `${woke} ${JSON.stringify(g.view({ seat: null }).stun)}`);
	// A stunned bot does not tap either.
	const s = clone(g.snapshot());
	s.stun.bot_1 = s.t + STUN_MS;
	s.botDue.bot_1 = 0;
	g.restore({ snapshot: s });
	check("a stunned bot holds its tap", g.bot({ seat: "bot_1" }) === null);
}

console.log("\nteams: your colour scores, theirs is denied");

{
	const seats = [person("host", "A"), person("a2", "A"), person("b1", "B")];
	const g = start(seats, "teams");
	check("TEAMS was picked", g.view({ seat: null }).mode === "teams");
	const mineA = still(g, 1, 0.2, 0.5, "n", "A");
	const theirsB = still(g, 2, 0.5, 0.5, "n", "B");
	const gold = still(g, 3, 0.8, 0.5, "g");
	place(g, [mineA, theirsB, gold]);
	g.apply({ action: tapOn(g, mineA), by: "host" });
	check("your side's colour scores", g.view({ seat: null }).scores.host === 30);
	g.apply({ action: tapOn(g, theirsB), by: "host" });
	check("theirs scores nothing for you…", g.view({ seat: null }).scores.host === 30);
	check("…but it is gone, so they cannot have it", !g.snapshot().bubbles.some((b) => b.id === theirsB.id));
	check("…and it says DENIED (kind deny) on every phone", g.snapshot().events.at(-1).kind === "deny");
	check("…and a denial keeps your streak going", g.snapshot().streaks.host === 2);
	g.apply({ action: tapOn(g, gold), by: "b1" });
	check("golden belongs to nobody: anyone scores it", g.view({ seat: null }).scores.b1 === 50);
	// A's average is (30 + 0) / 2 = 15; B's is 50: B wins.
	const s = clone(g.snapshot());
	s.t = ROUND_MS - 50;
	s.spawnAt = ROUND_MS;
	g.restore({ snapshot: s });
	bell(g);
	const r = g.result();
	check("teams: kind 'teams', the higher average first, each side one place", r?.kind === "teams" && JSON.stringify(r.ranking) === '[["b1"],["host","a2"]]', JSON.stringify(r));
	check("…with each player's own score", r.scores.host === 30 && r.scores.a2 === 0 && r.scores.b1 === 50);
	check("…and the averages behind DETAILS", r.details.some((d) => d.label === "Team A average" && d.value === "15 (2)") && r.details.some((d) => d.label === "Team B average" && d.value === "50 (1)"), JSON.stringify(r.details));
	check("a winning side gets the derived title (YOU WIN / X & Y WIN)", !("title" in r));
}

{
	// The mode: the host's, and only possible with both sides.
	const g = game({ isHost: (id) => id === "host" });
	g.init({ seats: [person("host", "A"), person("p2", "A")], opts: {}, seed: 1, match: 0 });
	check("one side only: free-for-all", g.view({ seat: null }).mode === "ffa" && !g.view({ seat: null }).teamsOk);
	check("…and TEAMS is refused", typeof g.apply({ action: { mode: "teams" }, by: "host" }) === "string");
	g.init({ seats: [person("host", "A"), person("p2", "B")], opts: {}, seed: 1, match: 1 });
	check("both sides: no mode until the host picks (the game asks every round)", g.view({ seat: null }).mode === null && g.view({ seat: null }).teamsOk);
	check("…and START waits for the pick", g.apply({ action: { start: true }, by: "host" }) === "pick FREE-FOR-ALL or TEAMS first" && g.view({ seat: null }).phase === "setup");
	check("a guest cannot pick the mode", g.apply({ action: { mode: "ffa" }, by: "p2" }) === "the host picks");
	check("…nor start", g.apply({ action: { start: true }, by: "p2" }) === "the host picks" && g.view({ seat: null }).phase === "setup");
	g.apply({ action: { mode: "ffa" }, by: "host" });
	check("the host's pick is the round's mode", g.view({ seat: null }).mode === "ffa");
	g.init({ seats: [person("host", "A"), person("p2", "B")], opts: {}, seed: 1, match: 2 });
	check("…and the next round asks again", g.view({ seat: null }).mode === null);
	// Sides moved in the party while the host sets up: TEAMS follows at once.
	const sides = { host: "A", p2: "A" };
	const live = game({ isHost: (id) => id === "host", sideOf: (id) => sides[id] });
	live.init({ seats: [person("host", "A"), person("p2", "A")], opts: {}, seed: 1, match: 0 });
	check("moving a player to Team B during setup…", live.view({ seat: null }).mode === "ffa");
	sides.p2 = "B";
	live.tick({ inputs: {}, dt });
	check("…makes TEAMS possible, and the host is asked to pick", live.view({ seat: null }).teamsOk && live.view({ seat: null }).mode === null);
	live.apply({ action: { mode: "teams" }, by: "host" });
	sides.p2 = "A";
	live.tick({ inputs: {}, dt });
	check("a side emptied after TEAMS was picked: FREE-FOR-ALL, as nothing else can be played", live.view({ seat: null }).mode === "ffa");
	sides.p2 = "B";
	live.tick({ inputs: {}, dt });
	check("…and filled again: back to the host's TEAMS", live.view({ seat: null }).mode === "teams");
	live.apply({ action: { start: true }, by: "host" });
	sides.p2 = "A";
	live.tick({ inputs: {}, dt });
	check("…but once started, the sides are fixed for the round", live.view({ seat: null }).mode === "teams" && live.snapshot().seats[1].team === "B");
	check("taps before START are refused", typeof g.apply({ action: tapAt(0.5, 0.5, 0), by: "host" }) === "string");
	check("no time passes while the host sets up", (g.tick({ inputs: {}, dt }), g.view({ seat: null }).t === -COUNT_MS));
}

{
	// A snapshot from a host on the old rules (a default of TEAMS, `chosen`):
	// nothing picked there means the heir asks, rather than starting TEAMS.
	const g = game({ isHost: (id) => id === "host" });
	g.init({ seats: [person("host", "A"), person("p2", "B")], opts: {}, seed: 1, match: 0 });
	const old = { ...clone(g.snapshot()), mode: "teams", want: "teams", chosen: false };
	g.restore({ snapshot: old });
	check("an old host's unpicked setup, restored: no mode, START waits", g.view({ seat: null }).mode === null && typeof g.apply({ action: { start: true }, by: "host" }) === "string");
	g.restore({ snapshot: { ...old, mode: "ffa", want: "ffa", chosen: true } });
	check("…and an old host's pick is kept", g.view({ seat: null }).mode === "ffa" && !("chosen" in g.snapshot()));
}

console.log("\nthe phone judges its tap, the host takes its word (Lokesh, 2026-11-21)");

{
	// judgeTap, on its own: what the phone shows the moment the finger lands.
	const b = { id: 1, k: "n", s: 0, team: null, r: R.SIZES[0].r, pts: 30, born: 0, dur: 4000, x0: 0.5, amp: 0, freq: 1, ph: 0 };
	const gold = { ...b, id: 2, k: "g", s: null, pts: 50 };
	const bomb = { ...b, id: 3, k: "x", s: null, pts: -25 };
	const theirs = { ...b, id: 4, team: "B" };
	let me = { streak: 0, lastPop: null, stun: null };
	const got = judgeTap(me, b, 1000, "ffa", "A");
	check("a pop: its points, the streak up, the pop's time kept", got.kind === "pop" && got.pts === 30 && got.me.streak === 1 && got.me.lastPop === 1000, JSON.stringify(got));
	me = { streak: 7, lastPop: 1000, stun: null };
	check("…×2 from the fifth pop on (a streak of 4 before it)", judgeTap({ streak: 4, lastPop: 1000, stun: null }, gold, 1500, "ffa", "A").pts === 100);
	check(`…a pause of more than ${STREAK_MS} ms is back at ×1`, judgeTap(me, b, 1000 + STREAK_MS + 1, "ffa", "A").pts === 30 && judgeTap(me, b, 1000 + STREAK_MS, "ffa", "A").pts === 60);
	check("a miss scores nothing and breaks the streak", (() => { const m = judgeTap(me, null, 1200, "ffa", "A"); return m.kind === "miss" && m.pts === 0 && m.me.streak === 0; })());
	check("a bomb costs 25, breaks the streak and stuns", (() => { const x = judgeTap(me, bomb, 1200, "ffa", "A"); return x.kind === "bomb" && x.pts === -25 && x.me.streak === 0 && x.me.stun === 1200 + STUN_MS; })());
	check("stunned, a tap does nothing at all (null)", judgeTap({ streak: 0, lastPop: null, stun: 2000 }, b, 1999, "ffa", "A") === null && judgeTap({ streak: 0, lastPop: null, stun: 2000 }, b, 2000, "ffa", "A") !== null);
	check("in TEAMS the other side's colour is DENIED: nothing, but the streak goes on", (() => { const d = judgeTap(me, theirs, 1200, "teams", "A"); return d.kind === "deny" && d.pts === 0 && d.me.streak === 8; })());
}

{
	// The phone and the host, tap for tap: a phone keeps its own ledger and
	// score from judgeTap, the host scores what it is sent, and after every
	// tap the host's view must say what the phone already showed. Random
	// pops, misses, bombs and denials, at the phone's own times, its taps
	// reaching the host up to a second late.
	const seats = [person("host", "A"), person("p2", "B"), person("p3", "A")];
	const g = start(seats, "teams", 5);
	for (let i = 0; i < 30; i++) g.tick({ inputs: {}, dt });
	const rng = rngFrom(31);
	let me = { streak: 0, lastPop: null, stun: null };
	let shown = 0;
	let taps = 0;
	let differ = null;
	let lastT = g.snapshot().t;
	for (let i = 0; i < 400 && g.view({ seat: null }).phase === "play" && !differ; i++) {
		g.tick({ inputs: {}, dt });
		if (rng() < 0.5) continue;
		const s = g.snapshot();
		// The phone draws a little behind the host; its taps go forward in time.
		const t = tapTime(Math.max(lastT, s.t - rng() * 400));
		lastT = t;
		const live = s.bubbles.filter((b) => alive(b, t) && R.surfaced(b, t));
		const b = rng() < 0.15 || !live.length ? null : live[Math.floor(rng() * live.length)];
		const got = judgeTap(me, b, t, "teams", "B");
		if (!got) continue; // stunned: the phone sends nothing
		me = got.me;
		shown += got.pts;
		taps++;
		const said = g.apply({ action: { tap: { b: b ? b.id : null, t, n: taps } }, by: "p2" });
		const v = g.view({ seat: "p2" });
		const host = { streak: v.mine.streak, lastPop: v.mine.lastPop, stun: v.mine.stun };
		if (said != null || (v.scores.p2 ?? 0) !== shown || JSON.stringify(host) !== JSON.stringify({ streak: me.streak, lastPop: me.lastPop, stun: me.stun }))
			differ = { tap: taps, said, host: v.scores.p2, shown, hostLedger: host, phone: me };
	}
	check(`after every tap the host's score and ledger are the phone's (${taps} taps)`, !differ && taps > 60, JSON.stringify(differ));
	check("…pops, misses and bombs among them", (g.snapshot().stats.popped.p2 ?? 0) > 20 && (g.snapshot().stats.misses.p2 ?? 0) > 3, JSON.stringify(g.snapshot().stats));
}

{
	const g = start([person("host"), person("p2"), person("p3"), person("watcher")]);
	for (let i = 0; i < 30; i++) g.tick({ inputs: {}, dt });
	const b = still(g, 7, 0.5, 0.5);
	const far = still(g, 8, 0.15, 0.15);
	place(g, [b, far]);
	const t = g.snapshot().t;
	// No window, no hit-test on the host: the phone's word is taken.
	check("a pop names its bubble and the host takes it, wherever the finger was said to be", g.apply({ action: { tap: { b: 8, x: 0.9, y: 0.9, t } }, by: "p2" }) == null && !g.snapshot().bubbles.some((x) => x.id === 8) && g.view({ seat: null }).scores.p2 === 30);
	check("…and whenever the phone saw it: 2 s behind the host's clock still counts", g.apply({ action: { tap: { b: 7, t: t - 2000 } }, by: "p3" }) == null && g.view({ seat: null }).scores.p3 === 30);
	check("…the pop shows on every phone: the event, at the bubble's place at that time", g.snapshot().events.at(-1).by === "p3" && g.snapshot().events.at(-1).x === 0.5);
	// Two phones on one bubble: both keep the pop (the host chose it so:
	// nothing is ever taken back from a phone that showed it).
	check("a second phone's pop of a bubble just popped scores for it too: both keep the pop", g.apply({ action: { tap: { b: 7, t } }, by: "host" }) == null && g.view({ seat: null }).scores.host === 30 && g.view({ seat: null }).scores.p3 === 30);
	check("…the bubble left the field once, and every phone sees both pops", !g.snapshot().bubbles.some((x) => x.id === 7) && g.snapshot().events.filter((e) => e.k === "n").length === 3);
	check("the same phone twice on one bubble: refused, scored once", g.apply({ action: { tap: { b: 7, t } }, by: "p3" }) === "that bubble is gone" && g.view({ seat: null }).scores.p3 === 30);
	// Long gone: nothing to place, and the phone's score settles on the host's.
	for (let i = 0; i < KEEP_MS / 100 + 2; i++) g.tick({ inputs: {}, dt });
	check(`a pop of a bubble the host let go of (${KEEP_MS} ms after it went) is refused, scoring nothing`, g.apply({ action: { tap: { b: 7, t } }, by: "p2" }) === "that bubble is gone" && g.view({ seat: null }).scores.p2 === 30);
	check("a bubble that never was: refused", g.apply({ action: { tap: { b: 999, t } }, by: "p2" }) === "that bubble is gone");
	check("a watcher's tap counts for nothing", g.apply({ action: { tap: { b: null, t } }, by: "spectator" }) === "you are watching");
	const said = [{ t: NaN }, { t: Infinity }, { t: null }, { t: "1000" }, {}].map((tap) => g.apply({ action: { tap: { b: null, ...tap } }, by: "p2" }));
	check("a tap with no usable time is not a tap, and counts nothing, not a miss", said.every((r) => r === "not a tap") && !g.snapshot().stats.misses.p2, JSON.stringify(said));
}

{
	// The streak runs on the phone's clock: two pops 1.4 s apart on the phone
	// keep it, however late the second reaches the host.
	const g = start([person("host"), person("p2")]);
	place(g, [still(g, 1, 0.3, 0.5), still(g, 2, 0.6, 0.5)]);
	const t = g.snapshot().t;
	g.apply({ action: { tap: { b: 1, t } }, by: "p2" });
	for (let i = 0; i < 25; i++) g.tick({ inputs: {}, dt }); // 2.5 s on the host
	g.apply({ action: { tap: { b: 2, t: t + 1400 } }, by: "p2" });
	check("pops 1.4 s apart by the phone, 2.5 s apart on the host: the streak holds (2)", g.snapshot().streaks.p2 === 2, JSON.stringify(g.snapshot().streaks));
}

{
	// A stunned phone sends nothing; if a tap does come, the host's judgement
	// is the phone's: nothing happens.
	const g = start([person("host"), person("p2")]);
	place(g, [still(g, 1, 0.3, 0.5, "x"), still(g, 2, 0.6, 0.5)]);
	const t = g.snapshot().t;
	g.apply({ action: { tap: { b: 1, t } }, by: "p2" });
	check("a bomb, then a tap within the stun: refused, the bubble stays", g.apply({ action: { tap: { b: 2, t: t + 500 } }, by: "p2" }) === "stunned" && g.snapshot().bubbles.some((x) => x.id === 2));
	check("…and once it wears off (the phone's time), the pop counts", g.apply({ action: { tap: { b: 2, t: t + STUN_MS } }, by: "p2" }) == null && g.view({ seat: null }).scores.p2 === -25 + 30);
}

{
	// A phone on the old rules sends only where the finger landed and when:
	// the host hit-tests it at that time (a party mid-update keeps playing).
	const g = start([person("host"), person("p2")]);
	place(g, [still(g, 1, 0.5, 0.5)]);
	const t = g.snapshot().t;
	g.apply({ action: { tap: { x: 0.9, y: 0.1, t } }, by: "p2" });
	check("an old phone's tap on empty field: a miss", g.snapshot().stats.misses.p2 === 1 && g.snapshot().bubbles.length === 1);
	check("…and on the bubble: a pop", g.apply({ action: { tap: { x: 0.5, y: 0.5, t } }, by: "p2" }) == null && g.view({ seat: null }).scores.p2 === 30);
}

{
	// hitTest is the phone's own judge of where the finger landed: the
	// bubble's radius and a fingertip's slack, the same across as down, in
	// field widths (the field is 1 : 2 on every phone).
	const reach = R.SIZES[0].r + R.SLACK;
	const b = { id: 1, k: "n", s: 0, team: null, r: R.SIZES[0].r, pts: 30, born: 0, dur: 4000, x0: 0.5, amp: 0, freq: 1, ph: 0 };
	const c = position(b, 2000);
	const d = reach - 0.002;
	check("a finger within the bubble and its slack hits it, across as down; just past it misses", !!hitTest([b], c.x + d, c.y, 2000) && !!hitTest([b], c.x, c.y + d * R.FIELD_ASPECT, 2000) && !hitTest([b], c.x, c.y + (reach + 0.002) * R.FIELD_ASPECT, 2000));
	const low = { ...b, k: "g", r: R.GOLDEN.r, born: 1960, dur: 3000 };
	check("…a bubble still below the field, or not yet born, is not there to hit", !hitTest([low], 0.5, 1, 2000) && !hitTest([{ ...b, born: 2500 }], c.x, c.y, 2000));
}

{
	// Each tap is acknowledged to its phone, with that player's ledger: the
	// phone shows the host's score plus its own taps not yet taken, and
	// carries its ledger on from the host's once all are.
	const g = start([person("host"), person("p2")]);
	place(g, [still(g, 1, 0.5, 0.5)]);
	const t = g.snapshot().t;
	g.apply({ action: { tap: { b: null, t, n: 5 } }, by: "p2" });
	g.apply({ action: { tap: { b: 1, t: t + 100, n: 6 } }, by: "p2" });
	const v = g.view({ seat: "p2" });
	check("the tap's number comes back in that phone's view, with its ledger and counts", v.ack === 6 && v.mine?.misses === 1 && v.mine.popped === 1 && v.mine.streak === 1 && v.mine.lastPop === tapTime(t + 100) && g.view({ seat: "host" }).ack === 0, JSON.stringify({ ack: v.ack, mine: v.mine }));
}

console.log("\nthe review of 2026-11-22");

{
	// The round's last moment: a phone pops a bubble in its last frame, but
	// the host's last tick ends the round before the tap lands. The round is
	// held open a moment (GRACE_MS, the field frozen at the bell) for taps
	// made by then, so the end card counts what the phone showed.
	const g = start([person("host"), person("p2")], null, 1);
	while (g.snapshot().t < ROUND_MS - 100) g.tick({ inputs: {}, dt });
	const v = g.view({ seat: "p2" });
	const t = tapTime(v.t + 60);
	const b = v.bubbles.map(unpack).find((x) => alive(x, t) && R.surfaced(x, t) && x.k !== "x");
	const shown = judgeTap({ streak: v.mine.streak, lastPop: v.mine.lastPop, stun: v.mine.stun }, b, t, v.mode, "A").pts;
	g.tick({ inputs: {}, dt }); // the bell, on the host
	check("at the bell the round is held open, the field frozen at 60 s", g.view({ seat: null }).phase === "play" && g.view({ seat: null }).t === ROUND_MS && typeof R.GRACE_MS === "number" && R.GRACE_MS >= 300 && R.GRACE_MS <= 500);
	const said = g.apply({ action: { tap: { b: b.id, born: b.born, k: b.k, t, n: 7 } }, by: "p2" });
	check("a pop the phone made before the bell, landing after it, counts", said == null && g.view({ seat: "p2" }).scores.p2 === shown && g.view({ seat: "p2" }).ack === 7, JSON.stringify({ said, host: g.view({ seat: null }).scores, shown }));
	const before = clone(g.snapshot().bubbles);
	for (let i = 0; i < R.GRACE_MS / 100 - 1; i++) g.tick({ inputs: {}, dt });
	check("…nothing new rises during the grace, and the clock stays at the bell", g.view({ seat: null }).phase === "play" && g.snapshot().t === ROUND_MS && g.snapshot().bubbles.length <= before.length);
	g.tick({ inputs: {}, dt });
	check(`…then, ${R.GRACE_MS} ms on, the round ends, the end card holding that pop`, g.view({ seat: null }).phase === "over" && g.result()?.scores.p2 === shown, JSON.stringify(g.result()?.scores));
	// Too late even for the grace: refused, but acknowledged, so the phone
	// settles on the host's score instead of keeping its own for good.
	const late = g.apply({ action: { tap: { b: null, t: ROUND_MS, n: 8 } }, by: "p2" });
	check("a tap after the round is over is refused, and still acknowledged", late === "the round is not on" && g.view({ seat: "p2" }).ack === 8);
	check("…as is a watcher's", typeof g.apply({ action: { tap: { b: null, t: 1, n: 3 } }, by: "spectator" }) === "string" && g.view({ seat: "spectator" }).ack === 3);
	const mid = start([person("host"), person("p2")]);
	check("…and, mid-round, a watcher's and one with no usable time", mid.apply({ action: { tap: { b: null, t: 1, n: 4 } }, by: "spectator" }) === "you are watching" && mid.apply({ action: { tap: { t: null, n: 5 } }, by: "p2" }) === "not a tap" && mid.view({ seat: "spectator" }).ack === 4 && mid.view({ seat: "p2" }).ack === 5);
}

{
	// The grace is for taps made before the bell, still on their way. After
	// it the field shows 0 s and stands still: a touch then pops nothing.
	const g = start([person("host"), person("p2")]);
	while (g.snapshot().t < ROUND_MS) g.tick({ inputs: {}, dt });
	const live = () => g.view({ seat: "p2" }).bubbles.map(unpack).filter((x) => alive(x, ROUND_MS) && R.surfaced(x, ROUND_MS) && x.k !== "x");
	const after = live()[0];
	const said = g.apply({ action: { tap: { b: after.id, born: after.born, k: after.k, x0: after.x0, t: ROUND_MS, n: 1 } }, by: "p2" });
	check("a tap made at the bell, on the frozen field, is refused (and acknowledged)", typeof said === "string" && !g.view({ seat: null }).scores.p2 && g.view({ seat: "p2" }).ack === 1, JSON.stringify({ said, scores: g.view({ seat: null }).scores }));
	const before = live()[0];
	check("…while one made a moment before the bell, arriving now, counts", g.apply({ action: { tap: { b: before.id, born: before.born, k: before.k, x0: before.x0, t: ROUND_MS - 1, n: 2 } }, by: "p2" }) == null && g.view({ seat: null }).scores.p2 > 0);
	check("…and a time just short of the bell stays short of it on the wire", tapTime(ROUND_MS - 0.4) < ROUND_MS);
}

{
	// No bot taps in the grace either.
	const g = start([person("host"), robot("bot_1")]);
	while (g.snapshot().t < ROUND_MS) g.tick({ inputs: {}, dt });
	check("bots stop at the bell, though the round is held open", g.view({ seat: null }).phase === "play" && g.bot({ seat: "bot_1" }) === null);
}

{
	// After a handover the heir's field is its own: it carries on from a copy
	// up to a second old, and its random stream drifts from the old host's
	// (a bot's draws land elsewhere), so bubble N on the heir is born when it
	// was on the old host (spawn times draw nothing) but is another bubble:
	// another size, colour, place. A pop carries the bubble's birth, kind and
	// starting place (x0, drawn from the stream), and when the named bubble
	// is not that one, the heir finds what was under the finger instead.
	const host = start([person("host"), person("p2"), person("p3")], null, 21);
	for (let i = 0; i < 20; i++) host.tick({ inputs: {}, dt });
	const copy = clone(host.snapshot());
	const heir = game({ isHost: (id) => id === "p2" });
	// The heir's stream a few draws on from the host's: where real drift comes from.
	heir.restore({ snapshot: { ...copy, rng: (copy.rng + 3 * 0x6d2b79f5) >>> 0 } });
	let pair = null;
	for (let i = 0; i < 80 && !pair; i++) {
		host.tick({ inputs: {}, dt });
		heir.tick({ inputs: {}, dt });
		const t = host.snapshot().t;
		for (const a of host.snapshot().bubbles) {
			const b = heir.snapshot().bubbles.find((x) => x.id === a.id);
			if (b && b.born === a.born && b.k === a.k && Math.abs(b.x0 - a.x0) > 0.25 && alive(a, t) && R.surfaced(a, t) && alive(b, t) && R.surfaced(b, t)) pair = { a, b, t };
		}
	}
	check("drift: an id the heir and the old host both have, born at once, of one kind, in two places", !!pair);
	if (pair) {
		const { a, t } = pair;
		const p = position(a, t); // where the old host's view drew it, and the finger landed
		const drawn = unpack(pack(a)); // as the phone had it, off the wire
		heir.apply({ action: { tap: { b: a.id, born: drawn.born, k: drawn.k, x0: drawn.x0, x: p.x, y: p.y, t: tapTime(t) } }, by: "p3" });
		const under = hitTest(heir.snapshot().bubbles.concat(heir.snapshot().gone.map((g) => g.b)), p.x, p.y, tapTime(t));
		check("a pop naming a drifted id does not pop the heir's bubble of that id, far from the finger", heir.snapshot().bubbles.some((x) => x.id === a.id), JSON.stringify({ id: a.id, left: heir.snapshot().bubbles.map((x) => x.id) }));
		check("…it scores what was under the finger on the heir's field, or nothing", (heir.view({ seat: null }).scores.p3 ?? 0) === 0 || !!under);
	}
	const g = start([person("host"), person("p2")]);
	const bomb = still(g, 5, 0.2, 0.3, "x");
	const there = still(g, 9, 0.6, 0.6);
	place(g, [bomb, there]);
	const t = g.snapshot().t;
	const p = position(there, t);
	g.apply({ action: { tap: { b: 5, born: bomb.born, k: "n", x0: there.x0, x: p.x, y: p.y, t } }, by: "p2" });
	check("a pop whose named bubble here is of another kind scores the one under the finger, not the bomb", g.view({ seat: null }).scores.p2 === 30 && g.snapshot().bubbles.some((x) => x.id === 5) && !g.snapshot().bubbles.some((x) => x.id === 9), JSON.stringify({ scores: g.view({ seat: null }).scores, left: g.snapshot().bubbles.map((x) => x.id) }));
	place(g, [still(g, 11, 0.5, 0.5)]);
	const one = g.snapshot().bubbles[0];
	g.apply({ action: { tap: { b: 11, born: one.born, k: "n", x0: one.x0, x: 0.01, y: 0.01, t } }, by: "p2" });
	check("…a pop whose bubble matches is taken by its id, wherever the finger was said to be", !g.snapshot().bubbles.length && g.view({ seat: null }).scores.p2 === 60);
}

{
	// Two phones on one bubble: both score, but the end card's counts are of bubbles.
	const g = start([person("host"), person("p2")]);
	place(g, [still(g, 1, 0.3, 0.5, "g"), still(g, 2, 0.7, 0.5)]);
	const t = g.snapshot().t;
	for (const by of ["host", "p2"]) g.apply({ action: { tap: { b: 1, t } }, by });
	check("a golden bubble both phones popped: both score it, but it is one bubble popped, one golden caught", g.view({ seat: null }).scores.host === 50 && g.view({ seat: null }).scores.p2 === 50 && g.snapshot().pops === 1 && g.snapshot().stats.golden === 1, JSON.stringify({ pops: g.snapshot().pops, golden: g.snapshot().stats.golden }));
}

console.log("\nresults: alone, leavers, emptied sides");

{
	// Alone, one bomb: the arcade's server refuses a negative score.
	const g = start([person("host")]);
	place(g, [still(g, 1, 0.5, 0.5, "x")]);
	g.apply({ action: tapOn(g, g.snapshot().bubbles[0]), by: "host" });
	const s = clone(g.snapshot());
	s.t = ROUND_MS;
	g.restore({ snapshot: s });
	bell(g);
	const r = g.result();
	check("alone and below zero: the score reported is 0, the title says what it was", r?.kind === "coop" && r.scores.host === 0 && r.title === "-25 POINTS", JSON.stringify(r && { scores: r.scores, title: r.title }));
}

{
	// Begun with someone else: never a solo run, whoever is left.
	const g = start([person("host"), person("p2")]);
	g.leave({ seat: "p2" });
	const s = clone(g.snapshot());
	s.t = ROUND_MS;
	g.restore({ snapshot: s });
	bell(g);
	const r = g.result();
	check("a round begun by two is free-for-all even when one leaves (not a solo run)", r?.kind === "ffa" && JSON.stringify(r.ranking) === '[["host"]]', JSON.stringify(r && { kind: r.kind, ranking: r.ranking }));
}

{
	// Teams: a leaver's score still counts for their side, so quitting cannot
	// raise a side's average; they are out of the places.
	const g = start([person("host", "A"), person("a2", "A"), person("b1", "B"), person("b2", "B")], "teams");
	const bubbles = [1, 2, 3, 4, 5, 6, 7].map((id, i) => still(g, id, 0.08 + i * 0.13, 0.5));
	place(g, bubbles);
	for (const b of bubbles.slice(0, 4)) {
		g.apply({ action: tapOn(g, b), by: "a2" });
		g.tick({ inputs: {}, dt });
	}
	g.apply({ action: tapOn(g, bubbles[4]), by: "b1" });
	g.apply({ action: tapOn(g, bubbles[5]), by: "b2" });
	check("a2 scored 120 for A, b1 and b2 30 each for B", g.view({ seat: null }).scores.a2 === 120 && g.view({ seat: null }).scores.b1 === 30);
	g.leave({ seat: "a2" });
	check("a2 leaves: A's average stays (0 + 120) / 2 = 60", g.view({ seat: null }).avg?.A === 60, JSON.stringify(g.view({ seat: null }).avg));
	const s = clone(g.snapshot());
	s.t = ROUND_MS;
	g.restore({ snapshot: s });
	bell(g);
	const r = g.result();
	check("…A still wins, 60 to 30; the leaver is out of the places", r?.kind === "teams" && JSON.stringify(r.ranking) === '[["host"],["b1","b2"]]', JSON.stringify(r && r.ranking));
}

{
	// A whole side gone: still a teams result, and the title says who won.
	const g = start([person("host", "A"), person("b1", "B")], "teams");
	place(g, [still(g, 1, 0.5, 0.5)]);
	g.apply({ action: tapOn(g, g.snapshot().bubbles[0]), by: "b1" });
	g.leave({ seat: "b1" });
	const s = clone(g.snapshot());
	s.t = ROUND_MS;
	g.restore({ snapshot: s });
	bell(g);
	const r = g.result();
	check("Team B emptied but ahead: kind 'teams', titled TEAM B WINS, B's place kept empty first", r?.kind === "teams" && r.title === "TEAM B WINS" && JSON.stringify(r.ranking) === '[[],["host"]]' && r.details[0].value === "Teams", JSON.stringify(r && { kind: r.kind, title: r.title, ranking: r.ranking }));
}

{
	// And the other way: the side that empties was behind.
	const g = start([person("host", "A"), person("b1", "B")], "teams");
	place(g, [still(g, 1, 0.5, 0.5)]);
	g.apply({ action: tapOn(g, g.snapshot().bubbles[0]), by: "host" });
	g.leave({ seat: "b1" });
	const s = clone(g.snapshot());
	s.t = ROUND_MS;
	g.restore({ snapshot: s });
	bell(g);
	const r = g.result();
	check("Team B emptied and behind: TEAM A WINS, B's place kept empty last", r?.kind === "teams" && r.title === "TEAM A WINS" && JSON.stringify(r.ranking) === '[["host"],[]]', JSON.stringify(r && { title: r.title, ranking: r.ranking }));
}

{
	// An exact tie in a 1-against-1 where one of them left: a draw, not a win
	// for the one still here (the leaver stays in the shared place).
	const g = start([person("host", "A"), person("b1", "B")], "teams");
	place(g, [still(g, 1, 0.3, 0.5), still(g, 2, 0.7, 0.5)]);
	g.apply({ action: tapOn(g, g.snapshot().bubbles[0]), by: "host" });
	g.apply({ action: tapOn(g, g.snapshot().bubbles[0]), by: "b1" });
	g.leave({ seat: "b1" });
	const s = clone(g.snapshot());
	s.t = ROUND_MS;
	g.restore({ snapshot: s });
	bell(g);
	const r = g.result();
	check("a teams tie with a leaver: one shared place, the leaver in it (a draw)", r?.kind === "teams" && r.title === "A TIE" && JSON.stringify(r.ranking) === '[["host","b1"]]' && r.scores.b1 === 30, JSON.stringify(r && { title: r.title, ranking: r.ranking, scores: r.scores }));
}

{
	const show = (a, b) => (typeof R.averages === "function" ? R.averages(a, b).join(" ") : "none");
	check("team averages: whole numbers, one decimal when they would look equal but are not", show(15, 15.4) === "15.0 15.4" && show(15, 16) === "15 16" && show(20, 20) === "20 20", `${show(15, 15.4)} | ${show(15, 16)} | ${show(20, 20)}`);
}

console.log("\nthe round ends");

{
	const g = start([person("host"), robot("bot_1"), robot("bot_2")]);
	const inputs = {};
	let ticks = 0;
	while (g.view({ seat: null }).phase === "play" && ticks < 2000) {
		for (const id of ["bot_1", "bot_2"]) {
			const b = g.bot({ seat: id });
			if (b) inputs[id] = b;
		}
		g.tick({ inputs: { ...inputs }, dt });
		ticks++;
	}
	const v = g.view({ seat: "host" });
	check(`a round is ${ROUND_MS / 1000} s of ticks, and the ${R.GRACE_MS} ms grace after the bell`, v.phase === "over" && ticks === (ROUND_MS + R.GRACE_MS) / 100, `${ticks} ticks`);
	check("the bots scored", (v.scores.bot_1 ?? 0) > 0 && (v.scores.bot_2 ?? 0) > 0, JSON.stringify(v.scores));
	const r = g.result();
	check("free-for-all: kind 'ffa', best first, everyone placed", r?.kind === "ffa" && r.ranking.flat().length === 3 && (r.scores[r.ranking[0][0]] ?? 0) >= (r.scores[r.ranking.at(-1)[0]] ?? 0), JSON.stringify(r?.ranking));
	check("the end card's details: best streak and bubbles popped", r.details.some((d) => d.label === "Best streak") && r.details.find((d) => d.label === "Bubbles popped")?.value === g.snapshot().pops, JSON.stringify(r.details));
	check("at most 8 detail rows, short ones", r.details.length <= 8 && r.details.every((d) => d.label.length <= 32 && String(d.value).length <= 40));
	check("a tap after the bell is refused", typeof g.apply({ action: tapAt(0.5, 0.5, ROUND_MS), by: "host" }) === "string");
	check("bots stop with the bell", g.bot({ seat: "bot_1" }) === null);
	check("ticks after the bell change nothing", (g.tick({ inputs: {}, dt }), g.view({ seat: "host" }).t === ROUND_MS));
	g.init({ seats: [person("host"), robot("bot_1"), robot("bot_2")], opts: {}, seed: 2, match: 1 });
	check("PLAY AGAIN: the next round opens on the mode choice, scores cleared", g.view({ seat: null }).phase === "setup" && Object.keys(g.view({ seat: null }).scores).length === 0 && g.result() === null);
}

{
	// Alone: played, with the score as the title.
	const g = start([person("host")]);
	place(g, [still(g, 1, 0.5, 0.5, "g")]);
	g.apply({ action: tapOn(g, g.snapshot().bubbles[0]), by: "host" });
	const s = clone(g.snapshot());
	s.t = ROUND_MS;
	g.restore({ snapshot: s });
	bell(g);
	const r = g.result();
	check("alone: kind 'coop' with the score, titled in points", r?.kind === "coop" && r.scores.host === 50 && r.title === "50 POINTS", JSON.stringify(r));
}

{
	// A player who leaves is out: their score no longer counts.
	const g = start([person("host"), person("p2")]);
	place(g, [still(g, 1, 0.5, 0.5)]);
	g.apply({ action: tapOn(g, g.snapshot().bubbles[0]), by: "p2" });
	check("a player who left the party is out of the round", g.leave({ seat: "p2" }) === true && g.view({ seat: "p2" }).you === null);
	check("…their taps are refused", g.apply({ action: tapAt(0.5, 0.5, g.snapshot().t), by: "p2" }) === "you are watching");
	const s = clone(g.snapshot());
	s.t = ROUND_MS;
	g.restore({ snapshot: s });
	bell(g);
	check("…and they are left out of the places", JSON.stringify(g.result().ranking) === '[["host"]]', JSON.stringify(g.result()));
}

console.log("\nthe host's settings: the round's length and bombs (Lokesh, 2026-12-10)");

{
	/** A round set up with `set` (actions before START), played out with its bots. */
	const playOut = (set, seats = [person("host"), robot("bot_1")], opts = {}) => {
		const g = game({ isHost: (id) => id === "host", ...opts });
		g.init({ seats, opts: {}, seed: 3, match: 0 });
		const said = set.map((a) => g.apply({ action: a, by: "host" }));
		g.apply({ action: { mode: "ffa" }, by: "host" });
		g.apply({ action: { start: true }, by: "host" });
		const inputs = {};
		let ticks = 0;
		let bombs = 0;
		const seen = new Set();
		while (g.view({ seat: null }).phase !== "over" && ticks < 3000) {
			for (const p of seats) {
				if (!p.bot) continue;
				const b = g.bot({ seat: p.id });
				if (b) inputs[p.id] = b;
			}
			g.tick({ inputs: { ...inputs }, dt });
			ticks++;
			for (const b of g.snapshot().bubbles) {
				if (seen.has(b.id)) continue;
				seen.add(b.id);
				if (b.k === "x") bombs++;
			}
		}
		return { g, said, ticks, bombs, v: g.view({ seat: "host" }) };
	};
	const def = game({ isHost: (id) => id === "host" });
	def.init({ seats: [person("host"), person("p2")], opts: {}, seed: 1, match: 0 });
	check("the defaults: a 60 s round, bombs on, in the view", def.view({ seat: "p2" }).len === 60_000 && def.view({ seat: "p2" }).bombs === true);
	check("only the host sets them", typeof def.apply({ action: { len: 30_000 }, by: "p2" }) === "string");
	check("an odd length is refused", typeof def.apply({ action: { len: 45_000 }, by: "host" }) === "string" && typeof def.apply({ action: { bombs: "no" }, by: "host" }) === "string");

	const short = playOut([{ len: 30_000 }]);
	check("30 s: the host's pick is taken", short.said[0] === undefined && short.v.len === 30_000);
	check("…the round is the countdown, 30 s of ticks and the grace", short.v.phase === "over" && short.ticks === (COUNT_MS + 30_000 + R.GRACE_MS) / 100 && short.v.t === 30_000, `${short.ticks} ticks`);
	check("…the frenzy is its last 10 s", spawnInterval(20_000, 2, 30_000) < spawnInterval(19_999, 2, 30_000) * 0.75 && spawnInterval(19_999, 2, 30_000) >= spawnInterval(19_998, 2, 30_000) * 0.99);
	check("…the pace runs over the 30 s: rising as fast at its end as a 60 s round's", riseMs(30_000, 30_000) === riseMs(ROUND_MS) && riseMs(15_000, 30_000) === riseMs(30_000));
	check("…the bot scored", (short.v.scores.bot_1 ?? 0) > 0);
	check("…a tap after its bell is refused", typeof short.g.apply({ action: { tap: { b: null, t: 30_000, n: 99 } }, by: "host" }) === "string");
	check("…and the end card says it", short.g.result().details.some((d) => d.label === "Round" && d.value === "30 s"));
	check("…its bests are the 30 s round's (game.json records by facts.round)", short.g.result().facts.round === "30 s round" && short.g.result().facts.len === 30, JSON.stringify(short.g.result().facts));

	const long = playOut([{ len: 90_000 }]);
	check("90 s: 90 s of ticks and the grace, the frenzy the last 10", long.v.phase === "over" && long.ticks === (COUNT_MS + 90_000 + R.GRACE_MS) / 100 && spawnInterval(80_000, 2, 90_000) < spawnInterval(79_999, 2, 90_000) * 0.75, `${long.ticks} ticks`);

	const withBombs = playOut([]);
	check("a default round's bests are the 60 s round's, where the ones from before the option are kept (game.json ungrouped)", withBombs.g.result().facts.round === "60 s round");
	const none = playOut([{ bombs: false }]);
	check("bombs on: bombs rise", withBombs.bombs > 5, `${withBombs.bombs}`);
	check("bombs off: not one bomb all round", none.v.bombs === false && none.bombs === 0 && none.g.snapshot().stats.golden + Object.values(none.g.snapshot().stats.popped).reduce((a, b) => a + b, 0) > 0);
	check("…the bot plays on and scores", (none.v.scores.bot_1 ?? 0) > 0);
	check("…and no 'Bombs hit' on the end card", !none.g.result().details.some((d) => d.label === "Bombs hit"));
	const rng = rngFrom(5);
	check("makeBubble with bombs off never makes one, late in the round too", Array.from({ length: 2000 }, (_, i) => makeBubble(rng, i, 55_000, "ffa", { bombs: false })).every((b) => b.k !== "x"));

	// Kept: PLAY AGAIN keeps the settings; a first round opens on the phone's last.
	none.g.init({ seats: [person("host"), robot("bot_1")], opts: {}, seed: 4, match: 1 });
	check("PLAY AGAIN keeps the settings", none.g.view({ seat: null }).bombs === false && none.g.view({ seat: null }).len === 60_000);
	const kept = game({ isHost: (id) => id === "host", last: () => ({ len: 90_000, bombs: false }) });
	kept.init({ seats: [person("host")], opts: {}, seed: 1, match: 0 });
	check("a first round opens on the host's phone's last settings", kept.view({ seat: null }).len === 90_000 && kept.view({ seat: null }).bombs === false);
	const junk = game({ isHost: () => true, last: () => ({ len: 7, bombs: "x" }) });
	junk.init({ seats: [person("host")], opts: {}, seed: 1, match: 0 });
	check("…and anything odd kept there falls back to the defaults", junk.view({ seat: null }).len === 60_000 && junk.view({ seat: null }).bombs === true);
	// An heir carries the settings.
	const heir = game({ isHost: () => true });
	heir.restore({ snapshot: clone(short.g.snapshot()) });
	check("the heir carries the round's length", heir.view({ seat: null }).len === 30_000);
}

console.log("\nsnapshot and restore");

{
	// The heir restores the copy and carries on: exactly what the host would
	// have done, tick for tick, bot for bot, tap for tap.
	const seats = [person("host", "A"), robot("bot_1", "B"), robot("bot_2", "A"), person("p2", "B")];
	const host = start(seats, "teams", 99);
	const step = (g, inputs) => {
		for (const id of ["bot_1", "bot_2"]) {
			const b = g.bot({ seat: id });
			if (b) inputs[id] = b;
		}
		g.tick({ inputs: { ...inputs }, dt });
	};
	const hi = {};
	for (let i = 0; i < 150; i++) step(host, hi);
	const copy = clone(host.snapshot());
	const heir = game({ isHost: (id) => id === "p2" });
	heir.restore({ snapshot: copy });
	check("the copy is plain JSON and restores to the same view", JSON.stringify(heir.view({ seat: "p2" })) === JSON.stringify(host.view({ seat: "p2" })));
	const ei = {}; // the platform clears inputs when the heir starts
	let same = true;
	let firstDiff = -1;
	for (let i = 0; i < 300; i++) {
		// A person taps the same thing on both.
		if (i % 7 === 0) {
			const b = host.snapshot().bubbles.find((x) => alive(x, host.snapshot().t));
			if (b) {
				const a = tapOn(host, b);
				const r1 = host.apply({ action: a, by: "p2" });
				const r2 = heir.apply({ action: clone(a), by: "p2" });
				if (r1 !== r2) same = false;
			}
		}
		step(host, hi);
		step(heir, ei);
		if (same && JSON.stringify(host.view({ seat: "host" })) !== JSON.stringify(heir.view({ seat: "host" }))) {
			same = false;
			firstDiff = i;
		}
	}
	check("…and carries on tick for tick, bot for bot, tap for tap", same, `first difference at tick ${firstDiff}`);
	check("…mid-round, not restarted", heir.view({ seat: null }).phase === "play" && heir.view({ seat: null }).t > 30_000);
	check("…with the scores so far", Object.values(heir.view({ seat: null }).scores).some((v) => v > 0));
	check("the heir's own host picks the next mode", (heir.init({ seats, opts: {}, seed: 3, match: 1 }), heir.apply({ action: { mode: "ffa" }, by: "p2" }) == null));
	// A finished round's copy is finished.
	const done = start([person("host"), robot("bot_1")]);
	const s = clone(done.snapshot());
	s.t = ROUND_MS;
	done.restore({ snapshot: s });
	bell(done);
	const after = game();
	after.restore({ snapshot: clone(done.snapshot()) });
	check("a decided round restores decided, with the same result", JSON.stringify(after.result()) === JSON.stringify(done.result()) && after.result() !== null);
}

{
	// The heir's copy is up to a second old: the host ran on, a pop happened
	// after it, and the old host's last view was ahead of the copy. The heir
	// carries on from the copy (that pop is lost, as docs say), its bots
	// start from empty inputs, and a phone still drawing the old host's later
	// time has its pop taken, as it judged it.
	const seats = [person("host"), robot("bot_1"), person("p2")];
	const host = start(seats, null, 7);
	const hi = {};
	const step = (g, inputs) => {
		const b = g.bot({ seat: "bot_1" });
		if (b) inputs.bot_1 = b;
		g.tick({ inputs: { ...inputs }, dt });
	};
	for (let i = 0; i < 100; i++) step(host, hi);
	const copy = clone(host.snapshot());
	for (let i = 0; i < 8; i++) step(host, hi);
	const ahead = host.snapshot().t;
	const heir = game({ isHost: (id) => id === "p2" });
	heir.restore({ snapshot: copy });
	check("an older copy restores at its own time, mid-round", heir.view({ seat: null }).t === Math.round(copy.t) && heir.view({ seat: null }).phase === "play" && ahead - copy.t === 800);
	const s = clone(heir.snapshot());
	const b = still({ snapshot: () => s }, 999, 0.5, 0.6);
	s.bubbles.push(b);
	heir.restore({ snapshot: s });
	const drawn = position(b, ahead);
	heir.apply({ action: { tap: { b: 999, x: drawn.x, y: drawn.y, t: tapTime(ahead) } }, by: "host" }); // the old host is a guest now
	check("a phone drawing the old host's later time: its pop is taken by the heir, as it judged it", !heir.snapshot().bubbles.some((x) => x.id === 999) && (heir.snapshot().stats.popped.host ?? 0) === (copy.stats.popped.host ?? 0) + 1);
	const ei = {};
	for (let i = 0; i < 700 && heir.result() === null; i++) step(heir, ei);
	check("…and the heir plays the round out from empty inputs, its bot still popping", heir.result() !== null && (heir.snapshot().stats.popped.bot_1 ?? 0) > (copy.stats.popped.bot_1 ?? 0) + 20);
}

console.log("\nbots");

{
	const at = (k, team, pts, born = 0) => ({ id: `${k}${team}${pts}${born}`, k, team, r: 0.05, pts, born, dur: 4000, x0: 0.5, amp: 0, freq: 1, ph: 0 });
	const many = (n, pick) => Array.from({ length: n }, (_, i) => pick(rngFrom(i + 1)));
	check("sees nothing it has not had time to react to", botPick([at("n", null, 30, 900)], 1000, "A", "ffa", rngFrom(1)) === null);
	const field1 = [at("n", null, 10), at("n", null, 30), at("x", null, -25), at("n", null, 20)];
	const picks = many(500, (rng) => botPick(field1, 1000, "A", "ffa", rng));
	const bombs = picks.filter((p) => p?.id === field1[2].id).length / picks.length;
	const misses = picks.filter((p) => p?.miss).length / picks.length;
	check("mostly leaves bombs alone", bombs < 0.1, bombs.toFixed(3));
	check("…but not always", bombs > 0);
	check("misses now and then, but seldom", misses > 0.005 && misses < 0.05, misses.toFixed(3));
	check("otherwise goes for the most valuable bubble", picks.filter((p) => p?.id === field1[1].id).length / picks.length > 0.75);
	const withGold = [...field1, at("g", null, 50)];
	check("golden first", many(200, (rng) => botPick(withGold, 1000, "A", "ffa", rng)).filter((p) => p?.id === withGold[4].id).length > 150);
	const teamField = [at("n", "A", 10), at("n", "B", 30)];
	const tp = many(500, (rng) => botPick(teamField, 1000, "A", "teams", rng));
	const own = tp.filter((p) => p?.id === teamField[0].id).length / tp.length;
	const deny = tp.filter((p) => p?.id === teamField[1].id).length / tp.length;
	check("in TEAMS, takes its own colour over a richer one of theirs", own > 0.5, own.toFixed(3));
	check("…and sometimes takes theirs away", deny > 0.15 && deny < 0.45, deny.toFixed(3));
	// Supply against demand: two players see more bubbles than a bot can take.
	const supply = field(9, "ffa", 2).filter((b) => b.k !== "x").length / (ROUND_MS / 1000);
	const botRate = 1000 / ((BOT_EVERY_MS[0] + BOT_EVERY_MS[1]) / 2);
	check("a bot takes well under half of what two players are offered", botRate < supply / 2, `bot ${botRate.toFixed(2)}/s of ${supply.toFixed(2)}/s`);
	check(`bubbles are spawned ${LEAD_MS} ms before they are born, so every phone has them before they surface`, (() => {
		const g = start([person("host"), robot("bot_1"), robot("bot_2"), robot("bot_3")]);
		return g.snapshot().bubbles.some((b) => b.born > g.snapshot().t) && !g.view({ seat: null }).bubbles.every((b) => b[3] <= g.snapshot().t);
	})());
}

/**
 * A competent player, scripted: 500 ms to react to a bubble, a tap every
 * 0.65–1 s, the richest bubble on the field (golden first), and a person's
 * slips — 6% of taps on empty field, 2% on a bomb. The yardstick the bots
 * are tuned against (Lokesh, 2026-11-15: a competent player should win
 * about half the time against one).
 */
function competentRound(seed, botLevel) {
	const g = game({ isHost: (id) => id === "host" });
	g.init({ seats: [person("host"), robot("bot_1")], opts: botLevel ? { botLevel } : {}, seed: seed * 7919, match: 0 });
	g.apply({ action: { start: true }, by: "host" });
	const rng = rngFrom(seed);
	const inputs = {};
	let due = 0;
	while (g.result() === null) {
		const s = g.snapshot();
		if (s.phase === "play" && s.t >= due) {
			const all = s.bubbles.filter((b) => b.born <= s.t && s.t - b.born >= 500 && alive(b, s.t) && (R.surfaced ?? (() => true))(b, s.t) && progress(b, s.t) < 0.95);
			const fine = all.filter((b) => b.k !== "x").sort((a, b) => (b.k === "g") - (a.k === "g") || b.pts - a.pts || progress(b, s.t) - progress(a, s.t));
			const roll = rng();
			const target = roll < 0.02 ? all.find((b) => b.k === "x") : fine[0];
			if (roll >= 0.02 && roll < 0.08) g.apply({ action: tapAt(0.5, 0.02, s.t), by: "host" });
			else if (target) g.apply({ action: tapOn(g, target), by: "host" });
			if (target) due = s.t + 650 + rng() * 350;
		}
		const b = g.bot({ seat: "bot_1" });
		if (b) inputs.bot_1 = b;
		g.tick({ inputs: { ...inputs }, dt });
	}
	return g.snapshot().scores;
}

{
	const N = 120;
	let wins = 0;
	for (let seed = 1; seed <= N; seed++) {
		const sc = competentRound(seed);
		if ((sc.host ?? 0) > (sc.bot_1 ?? 0)) wins++;
	}
	check(`a competent player beats one bot about half the time (${wins} of ${N})`, wins >= 0.35 * N && wins <= 0.65 * N);
}

{
	// The levels, against the same scripted player and the same seeds: the
	// player's wins fall from Easy to Medium to Hard, and the bots' pace and scores follow.
	const N = 120;
	const run = (level) => {
		let wins = 0;
		let bot = 0;
		for (let seed = 1; seed <= N; seed++) {
			const sc = competentRound(seed, level);
			if ((sc.host ?? 0) > (sc.bot_1 ?? 0)) wins++;
			bot += sc.bot_1 ?? 0;
		}
		return { wins, bot: Math.round(bot / N) };
	};
	const e = run("easy");
	const m = run("medium");
	const h = run("hard");
	console.log(`  (the scripted player wins: easy ${e.wins}, medium ${m.wins}, hard ${h.wins} of ${N}; the bot averages ${e.bot} / ${m.bot} / ${h.bot} points)`);
	check("easy loses to the competent player almost always (80% or more)", e.wins >= 0.8 * N);
	check("hard beats the competent player most of the time (the player wins 20% or less)", h.wins <= 0.2 * N);
	check("hard scores more than medium, medium more than easy", h.bot > m.bot && m.bot > e.bot);
	const lv = (botLevel) => {
		const g = game();
		g.init({ seats: [person("host"), robot("bot_1")], opts: botLevel ? { botLevel } : {}, seed: 1, match: 0 });
		return g.snapshot().botLevel;
	};
	check("the level comes in init's opts; missing or unknown is medium", lv("hard") === "hard" && lv("easy") === "easy" && lv() === "medium" && lv("x") === "medium");
	const g = game();
	g.init({ seats: [person("host"), robot("bot_1")], opts: { botLevel: "hard" }, seed: 1, match: 0 });
	const heir = game();
	heir.restore({ snapshot: g.snapshot() });
	check("a restored round keeps its level", heir.snapshot().botLevel === "hard");
}

{
	// The bot lapses: gaps between its taps longer than a streak lasts, and
	// streaks broken by them, not only by misses and bombs.
	const g = game();
	g.init({ seats: [robot("bot_1")], opts: {}, seed: 4242, match: 0 });
	g.apply({ action: { start: true }, by: "host" });
	const inputs = {};
	let last = null;
	let lapses = 0;
	let taps = 0;
	while (g.result() === null) {
		const b = g.bot({ seat: "bot_1" });
		if (b) {
			inputs.bot_1 = b;
			const t = g.snapshot().t;
			if (last !== null && t - last > STREAK_MS) lapses++;
			last = t;
			taps++;
		}
		g.tick({ inputs: { ...inputs }, dt });
	}
	check(`a bot now and then pauses longer than a streak lasts (${lapses} lapses in ${taps} taps)`, lapses >= 2 && lapses / taps < 0.2);
}

{
	// Bots on every seat, 1 to 8 of them, many rounds: every round ends, the
	// bots really play (and seldom touch a bomb), and the result is sound.
	let rounds = 0;
	let ended = 0;
	let played = 0;
	let bombRate = 0;
	let taps = 0;
	const t0 = Date.now();
	for (let n = 1; n <= 8; n++) {
		for (let rep = 0; rep < 4; rep++) {
			const teams = rep % 2 === 1 && n >= 2;
			const seats = Array.from({ length: n }, (_, i) => robot(`bot_${i + 1}`, teams && i % 2 ? "B" : "A"));
			const g = game();
			g.init({ seats, opts: {}, seed: 1000 * n + rep, match: rep });
			if (teams) g.apply({ action: { mode: "teams" }, by: "host" });
			g.apply({ action: { start: true }, by: "host" });
			const inputs = {};
			let ticks = 0;
			while (g.result() === null && ticks < 1000) {
				for (const p of seats) {
					const b = g.bot({ seat: p.id });
					if (b) inputs[p.id] = b;
				}
				g.tick({ inputs: { ...inputs }, dt });
				ticks++;
			}
			rounds++;
			const r = g.result();
			if (r && r.ranking.flat().length === n && r.kind === (teams ? "teams" : "ffa")) ended++;
			const st = g.snapshot().stats;
			const pops = Object.values(st.popped).reduce((a, b) => a + b, 0);
			const bombs = Object.values(st.bombs).reduce((a, b) => a + b, 0);
			if (seats.every((p) => (st.popped[p.id] ?? 0) > 20)) played++;
			taps += pops + bombs;
			bombRate += bombs;
		}
	}
	check(`bots-only rounds at 1–8 seats all end with a sound result (${ended}/${rounds})`, ended === rounds);
	check(`…every bot popped plenty in every round (${played}/${rounds})`, played === rounds);
	check("…and bombs are a slip, not a habit", bombRate / taps < 0.1, (bombRate / taps).toFixed(3));
	check("…and 32 whole rounds take under 5 s to simulate", Date.now() - t0 < 5000, `${Date.now() - t0} ms`);
}

console.log(failures ? `\n${failures} failing\n` : "\nall passing\n");
process.exit(failures ? 1 : 0);
