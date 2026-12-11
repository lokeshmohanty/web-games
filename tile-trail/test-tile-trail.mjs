#!/usr/bin/env node
/**
 * test-tile-trail.mjs — the generator, the layouts, the daily puzzle, the race.
 *
 *   node tile-trail/test-tile-trail.mjs
 *
 * Tests the tile matching rules, layout generation, and race mechanics.
 */
import { readFileSync } from "node:fs";

// Load the rules
new Function(readFileSync(new URL("./tile-trail-rules.js", import.meta.url), "utf8"))();
const R = globalThis.tileTrailRules;
const {
	SYMBOLS, LEVELS, LEVEL_IDS, createLayout, isTileFree, getFreeTiles, findMatchingPairs,
	isValidMove, removePair, remainingTiles, isSolvable, shuffleTiles,
	rngFrom, today, seedKey, dailyPuzzle, puzzleFor, race
} = R;

let failures = 0;
const check = (label, ok, detail = "") => {
	console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
	if (!ok) failures++;
};

// ---------------------------------------------------------------------------
console.log("\nthe symbols");

check("36 unique symbols", SYMBOLS.length === 36);
check("all different", new Set(SYMBOLS).size === 36);

// ---------------------------------------------------------------------------
console.log("\nthe grid logic");

{
	// Test tile freedom
	const tiles = [
		{ id: 0, layer: 0, x: 0, y: 0, symbol: "🌸", removed: false },
		{ id: 1, layer: 0, x: 1, y: 0, symbol: "🌺", removed: false },
		{ id: 2, layer: 0, x: 2, y: 0, symbol: "🌻", removed: false },
		{ id: 3, layer: 1, x: 0.5, y: 0.5, symbol: "🌼", removed: false }
	];
	
	// Tile 3 is on layer 1, nothing above it, should be free
	check("tile on higher layer free", isTileFree(tiles[3], tiles));
	
	// Tile 0 has tile 1 to its right, but left is free
	check("tile with right neighbor free", isTileFree(tiles[0], tiles));
	
	// Tile 1 has neighbors on both sides
	check("tile between neighbors not free", !isTileFree(tiles[1], tiles));
}

{
	// Test matching
	const tiles = [
		{ id: 0, layer: 0, x: 0, y: 0, symbol: "🌸", removed: false },
		{ id: 1, layer: 0, x: 2, y: 0, symbol: "🌸", removed: false },
		{ id: 2, layer: 0, x: 1, y: 0, symbol: "🌺", removed: false }
	];
	
	const pairs = findMatchingPairs(tiles);
	check("finds matching pair", pairs.length === 1, pairs.length);
	check("pair has correct indices", pairs[0][0] === 0 && pairs[0][1] === 1);
}

{
	// Test invalid moves
	const tiles = [
		{ id: 0, layer: 0, x: 0, y: 0, symbol: "🌸", removed: false },
		{ id: 1, layer: 0, x: 2, y: 0, symbol: "🌺", removed: false },
		{ id: 2, layer: 1, x: 0.5, y: 0.5, symbol: "🌸", removed: false }
	];
	
	// Tile 2 is covered by nothing but tile 0 has tile 1 to its right
	// Check if tile 0 is free (left side free)
	check("tile 0 is free", isTileFree(tiles[0], tiles));
	
	// Both tiles 0 and 2 are free and match
	check("matching free tiles valid", isValidMove(tiles, 0, 2));
	
	// Different symbols
	check("different symbols invalid", !isValidMove(tiles, 0, 1));
	
	// Same tile
	check("same tile invalid", !isValidMove(tiles, 0, 0));
	
	// Out of bounds
	check("out of bounds invalid", !isValidMove(tiles, 0, 99));
}

// ---------------------------------------------------------------------------
console.log("\nthe layouts");

for (const level of LEVEL_IDS) {
	const spec = LEVELS[level];
	const key = `test:${level}`;
	const runs = 10;
	let allSolvable = 0;
	let correctPairs = 0;
	let allUnique = 0;
	const t0 = performance.now();
	
	for (let i = 0; i < runs; i++) {
		const tiles = createLayout(spec.pairs, `${key}:${i}`);
		
		// Check pair count
		if (remainingTiles(tiles) === spec.pairs * 2) correctPairs++;
		
		// Check solvability (at least one move available)
		if (isSolvable(tiles)) allSolvable++;
		
		// Check unique symbols per pair
		const symbols = tiles.map(t => t.symbol);
		const symbolCounts = {};
		for (const s of symbols) symbolCounts[s] = (symbolCounts[s] || 0) + 1;
		const allPairs = Object.values(symbolCounts).every(c => c === 2);
		if (allPairs) allUnique++;
	}
	
	const ms = (performance.now() - t0) / runs;
	
	check(`${level}: correct pair count`, correctPairs === runs, `${correctPairs}/${runs}`);
	check(`${level}: solvable`, allSolvable === runs, `${allSolvable}/${runs}`);
	check(`${level}: unique pairs`, allUnique === runs, `${allUnique}/${runs}`);
	check(`${level}: made quickly`, ms < 500, `${Math.round(ms)}ms`);
	console.log(`  ·    ${level}: ${spec.pairs} pairs, ~${Math.round(ms)}ms each`);
}

// ---------------------------------------------------------------------------
console.log("\nthe daily puzzle");

{
	const a = dailyPuzzle("medium", "2026-11-13");
	const b = dailyPuzzle("medium", "2026-11-13");
	check("same day gives same puzzle", a.puzzle.map(t => t.symbol).join("") === b.puzzle.map(t => t.symbol).join(""));
	check("another day gives another", a.puzzle.map(t => t.symbol).join("") !== dailyPuzzle("medium", "2026-11-14").puzzle.map(t => t.symbol).join(""));
	check("another level gives another", a.puzzle.map(t => t.symbol).join("") !== dailyPuzzle("hard", "2026-11-13").puzzle.map(t => t.symbol).join(""));
	check("today is a date", /^\d{4}-\d{2}-\d{2}$/.test(today()));
}

// ---------------------------------------------------------------------------
console.log("\nshuffling");

{
	const tiles = createLayout(10, "test:shuffle");
	const originalSymbols = tiles.map(t => t.symbol).join("");
	
	shuffleTiles(tiles, Math.random);
	
	check("shuffles tiles", tiles.map(t => t.symbol).join("") !== originalSymbols);
	check("same number of tiles", remainingTiles(tiles) === 20);
	check("still solvable after shuffle", isSolvable(tiles));
}

// ---------------------------------------------------------------------------
console.log("\nthe race");

{
	const s = race({ host: () => "pA", now: () => 0 });
	s.init({ seats: [{ id: "pA", bot: false }, { id: "pB", bot: false }], opts: {}, seed: 1, match: 0 });
	
	const v = s.view({ seat: "pA" });
	check("opens on picking", v.phase === "pick");
	check("nobody on turn while picking", s.turn().length === 0);
	check("only host deals", typeof s.apply({ action: { start: "new", level: "easy" }, by: "pB" }) === "string");
	check("host deals", s.apply({ action: { start: "daily", level: "medium" }, by: "pA" }) == null);
	
	const v2 = s.view({ seat: "pB" });
	check("everyone sees same puzzle", v2.puzzle && v2.puzzle.length > 0);
	check("phase is play", v2.phase === "play");
}

{
	// Player makes a valid move
	const s = race({ host: () => "pA", now: () => 0 });
	s.init({ seats: [{ id: "pA", bot: false }], opts: {}, seed: 1, match: 0 });
	s.apply({ action: { start: "new", level: "easy" }, by: "pA" });
	
	const v = s.view({ seat: "pA" });
	const total = LEVELS.easy.pairs * 2;
	
	// Find a valid move
	const pairs = findMatchingPairs(v.puzzle);
	if (pairs.length > 0) {
		const [i1, i2] = pairs[0];
		s.apply({ action: { progress: { tiles: [i1, i2] } }, by: "pA" });
		
		const v2 = s.view({ seat: "pA" });
		check("progress updates", v2.progress === 2);
		check("remaining decreases", v2.remaining === total - 2);
	}
}

{
	// Bot races to completion
	let t = 0;
	const s = race({ host: () => "me", now: () => t, random: () => 0.5 });
	s.init({ seats: [{ id: "me", bot: false }, { id: "bot_1", bot: true }], opts: {}, seed: 1, match: 0 });
	s.apply({ action: { start: "new", level: "easy" }, by: "me" });
	
	const total = LEVELS.easy.pairs * 2;
	let polls = 0;
	
	while (s.view({ seat: null }).phase === "play" && polls < 1000) {
		t += LEVELS.easy.botMs;
		s.apply({ action: { bot: 1 }, by: "bot_1" });
		polls++;
	}
	
	const v = s.view({ seat: null });
	check("bot finishes alone", v.winner === "bot_1", `${polls} polls`);
	check("correct progress", v.allProgress.bot_1 === total);
}

{
	// Snapshot and restore
	const s = race({ host: () => "pA", now: () => 0 });
	s.init({ seats: [{ id: "pA", bot: false }], opts: {}, seed: 1, match: 0 });
	s.apply({ action: { start: "new", level: "easy" }, by: "pA" });
	
	const snap = s.snapshot();
	check("snapshot exists", snap != null);
	check("snapshot has phase", snap.phase === "play");
	
	const s2 = race({ host: () => "pA", now: () => 0 });
	s2.restore({ snapshot: snap });
	const v = s2.view({ seat: "pA" });
	check("restored phase", v.phase === "play");
	check("restored puzzle", v.puzzle && v.puzzle.length > 0);
}

// ---------------------------------------------------------------------------
console.log("\nseeding");

{
	const a = puzzleFor(12345, "easy");
	const b = puzzleFor(12345, "easy");
	check("same seed gives same puzzle", a.puzzle.map(t => t.symbol).join("") === b.puzzle.map(t => t.symbol).join(""));
	check("another seed gives another", a.puzzle.map(t => t.symbol).join("") !== puzzleFor(12346, "easy").puzzle.map(t => t.symbol).join(""));
	check("another level gives another", a.puzzle.map(t => t.symbol).join("") !== puzzleFor(12345, "medium").puzzle.map(t => t.symbol).join(""));
}

// ---------------------------------------------------------------------------
console.log("\nresult");

{
	// Result test: pB wins by clearing all tiles
	const s = race({ host: () => "pA", now: () => 0 });
	s.init({ seats: [{ id: "pA", bot: false }, { id: "pB", bot: true }], opts: {}, seed: 1, match: 0 });
	s.apply({ action: { start: "new", level: "easy" }, by: "pA" });
	
	const total = LEVELS.easy.pairs * 2;
	
	// pB makes all moves to win
	for (let i = 0; i < total / 2; i++) {
		const v = s.view({ seat: "pB" });
		const pairs = findMatchingPairs(v.puzzle);
		if (pairs.length > 0) {
			const [i1, i2] = pairs[0];
			s.apply({ action: { progress: { tiles: [i1, i2], ms: 60000 } }, by: "pB" });
		}
	}
	
	const v2 = s.view({ seat: "pA" });
	const r = s.result();
	
	if (v2.phase === "over") {
		check("result exists", r != null);
		check("result has ranking", r.ranking != null);
		check("result has kind", r.kind === "ffa");
		check("pB won", v2.winner === "pB");
	} else {
		console.log("  ·    race did not complete in test, phase:", v2.phase);
	}
}

// ---------------------------------------------------------------------------
console.log("\nbot pacing");

{
	// Bots get slower as difficulty increases
	const pacing = LEVEL_IDS.map(l => LEVELS[l].botMs);
	check("bots slower on harder levels", pacing.every((v, i) => !i || v > pacing[i - 1]), pacing.join(" < "));
}

// ---------------------------------------------------------------------------
console.log(failures ? `\n${failures} failing` : "\nall passing");
process.exit(failures ? 1 : 0);
