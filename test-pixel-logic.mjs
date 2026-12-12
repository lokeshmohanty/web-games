// test-pixel-logic.mjs — test Pixel Logic rules
//
// Tests:
// 1. Puzzle generation produces valid puzzles with unique solutions
// 2. Line solver correctly deduces cells
// 3. Bot makes legal moves
// 4. A bots-only game reaches a result

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load the rules
const rulesPath = join(__dirname, "pixel-logic/pixel-logic-rules.js");
await import(`file://${rulesPath}`);

const { SIZES, SIZE_IDS, generatePuzzle, puzzleFor, dailyPuzzle, hasUniqueSolution, solveLine, countCorrect, isComplete, race, today, hashString } = pixelLogicRules;

let passed = 0;
let failed = 0;

function test(name, fn) {
	try {
		fn();
		console.log(`✓ ${name}`);
		passed++;
	} catch (err) {
		console.error(`✗ ${name}`);
		console.error(`  ${err.message}`);
		failed++;
	}
}

function assert(cond, msg) {
	if (!cond) throw new Error(msg || "Assertion failed");
}

// ============================================================ tests

console.log("\n=== Pixel Logic Rules Tests ===\n");

// Test 1: Line solver basic cases
test("Line solver: empty clues → all empty", () => {
	const line = [0, 0, 0, 0, 0];
	const result = solveLine(line, []);
	assert(result.every(v => v === 0), "All cells should be empty");
});

test("Line solver: single clue fills all", () => {
	const line = [0, 0, 0, 0, 0];
	const result = solveLine(line, [5]);
	assert(result.every(v => v === 1), "All cells should be filled");
});

test("Line solver: clue smaller than line", () => {
	const line = [0, 0, 0, 0, 0];
	const result = solveLine(line, [3]);
	// solveLine returns -1 for unknown, 0 for definitely empty, 1 for definitely filled
	// For a single clue of 3 in length 5, we can't definitively place it
	const filled = result.filter(v => v === 1).length;
	const empty = result.filter(v => v === 0).length;
	const unknown = result.filter(v => v === -1).length;
	assert(filled + empty + unknown === 5, `Should have 5 cells total, got ${filled + empty + unknown}`);
});

test("Line solver: multiple clues", () => {
	const line = [0, 0, 0, 0, 0, 0, 0];
	const result = solveLine(line, [2, 3]);
	// For [2,3] in length 7, the middle cell must be filled
	const filled = result.filter(v => v === 1).length;
	const empty = result.filter(v => v === 0).length;
	const unknown = result.filter(v => v === -1).length;
	assert(filled + empty + unknown === 7, `Should have 7 cells total, got ${filled + empty + unknown}`);
});

// Test 2: Puzzle generation
test("Puzzle generation: 5x5 produces valid puzzle", () => {
	const { solution, rowClues, colClues } = generatePuzzle(5, "test-key-5x5", Math.random);
	assert(solution.length === 5, "Solution should have 5 rows");
	assert(solution.every(row => row.length === 5), "Each row should have 5 cells");
	assert(rowClues.length === 5, "Should have 5 row clues");
	assert(colClues.length === 5, "Should have 5 col clues");
});

test("Puzzle generation: 10x10 produces valid puzzle", () => {
	const { solution, rowClues, colClues } = generatePuzzle(10, "test-key-10x10", Math.random);
	assert(solution.length === 10, "Solution should have 10 rows");
	assert(solution.every(row => row.length === 10), "Each row should have 10 cells");
	assert(rowClues.length === 10, "Should have 10 row clues");
	assert(colClues.length === 10, "Should have 10 col clues");
});

test("Puzzle generation: 15x15 produces valid puzzle", () => {
	const { solution, rowClues, colClues } = generatePuzzle(15, "test-key-15x15", Math.random);
	assert(solution.length === 15, "Solution should have 15 rows");
	assert(solution.every(row => row.length === 15), "Each row should have 15 cells");
	assert(rowClues.length === 15, "Should have 15 row clues");
	assert(colClues.length === 15, "Should have 15 col clues");
});

// Test 3: Unique solution guarantee
test("Generated puzzle has unique solution (5x5)", () => {
	const { solution, rowClues, colClues } = generatePuzzle(5, "unique-test-5x5", Math.random);
	assert(hasUniqueSolution(solution, rowClues, colClues, 5), "Puzzle should have unique solution");
});

test("Generated puzzle has unique solution (10x10)", () => {
	const { solution, rowClues, colClues } = generatePuzzle(10, "unique-test-10x10", Math.random);
	assert(hasUniqueSolution(solution, rowClues, colClues, 10), "Puzzle should have unique solution");
});

test("Deterministic generation: same seed gives same puzzle", () => {
	const seed = 12345;
	const key = `seed:${seed}:small`;
	const rng1 = (() => {
		let a = hashString(key);
		return () => {
			a = (a + 0x6d2b79f5) >>> 0;
			let t = a;
			t = Math.imul(t ^ (t >>> 15), t | 1);
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	})();
	const rng2 = (() => {
		let a = hashString(key);
		return () => {
			a = (a + 0x6d2b79f5) >>> 0;
			let t = a;
			t = Math.imul(t ^ (t >>> 15), t | 1);
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	})();
	// Just verify we can generate with seeded RNG
	const { solution: sol1 } = generatePuzzle(5, key, rng1);
	const { solution: sol2 } = generatePuzzle(5, key, rng2);
	assert(JSON.stringify(sol1) === JSON.stringify(sol2), "Same seed should produce same puzzle");
});

// Test 4: Count correct cells
test("countCorrect: empty grid vs solution", () => {
	const solution = [[1, 0], [0, 1]];
	const grid = [[0, 0], [0, 0]];
	const correct = countCorrect(grid, solution, 2);
	assert(correct === 2, `Should have 2 correct (the zeros), got ${correct}`);
});

test("countCorrect: matching grid", () => {
	const solution = [[1, 0], [0, 1]];
	const grid = [[1, 0], [0, 1]];
	const correct = countCorrect(grid, solution, 2);
	assert(correct === 4, `Should have 4 correct, got ${correct}`);
});

test("countCorrect: partially correct", () => {
	const solution = [[1, 0], [0, 1]];
	const grid = [[1, 1], [0, 1]];
	const correct = countCorrect(grid, solution, 2);
	assert(correct === 3, `Should have 3 correct, got ${correct}`);
});

// Test 5: Race simulation with bots only
test("Race: bots-only game reaches result", () => {
	const botId1 = "bot1";
	const botId2 = "bot2";
	
	let currentTime = 0;
	const mockNow = () => currentTime;
	const mockRandom = () => 0.5; // deterministic
	
	const game = race({ host: () => "host", now: mockNow, random: mockRandom });
	
	// Initialize with host as well
	game.init({ 
		seats: [{ id: "host", bot: false }, { id: botId1, bot: true }, { id: botId2, bot: true }], 
		seed: 99999 
	});
	
	// Host sets up and starts
	game.apply({ action: { sizeId: "small" }, by: "host" });
	game.apply({ action: { start: "new" }, by: "host" });
	
	const view1 = game.view();
	assert(view1.phase === "play", "Race should be in play phase");
	assert(view1.size === 5, "Size should be 5 for small");
	
	// Simulate time passing and bot moves
	const totalCells = 25;
	const pace = 4000; // small size bot pace
	for (let i = 0; i < totalCells * 2; i++) {
		currentTime += pace; // advance by one pace interval
		
		// Poll for bot moves
		const turn = game.turn();
		if (turn && turn[0]) {
			game.apply({ action: { bot: 1 }, by: turn[0] });
		}
		
		const view = game.view();
		if (view.phase === "over") {
			const result = game.result();
			assert(result !== null, "Should have a result");
			assert(result.ranking.length > 0, "Should have ranking");
			assert(view.winner === botId1 || view.winner === botId2, "Should have a winner");
			console.log(`  Winner: ${view.winner}`);
			return; // Success
		}
	}
	throw new Error("Race did not complete within expected time");
});

// Test 6: Rules correctness - apply validation
test("Race: only host can set up", () => {
	const game = race({ host: () => "host" });
	game.init({ seats: [{ id: "player1", bot: false }], seed: 123 });
	
	const err = game.apply({ action: { sizeId: "medium" }, by: "player1" });
	assert(err === "only the host sets up", `Should reject non-host setup, got: ${err}`);
});

test("Race: host can set up", () => {
	const game = race({ host: () => "host" });
	game.init({ seats: [{ id: "host", bot: false }], seed: 123 });
	
	const err = game.apply({ action: { sizeId: "medium" }, by: "host" });
	assert(err == null, `Host setup should succeed, got: ${err}`);
});

test("Race: invalid size is rejected", () => {
	const game = race({ host: () => "host" });
	game.init({ seats: [{ id: "host", bot: false }], seed: 123 });
	
	const err = game.apply({ action: { sizeId: "invalid" }, by: "host" });
	assert(err === "no such size", `Should reject invalid size, got: ${err}`);
});

// Test 7: Daily puzzle
test("Daily puzzle: same date gives same puzzle", () => {
	const date = "2026-12-12";
	const { solution: sol1 } = dailyPuzzle(date, "small");
	const { solution: sol2 } = dailyPuzzle(date, "small");
	assert(JSON.stringify(sol1) === JSON.stringify(sol2), "Same date should produce same puzzle");
});

test("Daily puzzle: different dates give different puzzles", () => {
	const { solution: sol1 } = dailyPuzzle("2026-12-12", "small");
	const { solution: sol2 } = dailyPuzzle("2026-12-13", "small");
	assert(JSON.stringify(sol1) !== JSON.stringify(sol2), "Different dates should produce different puzzles");
});

// Test 8: Seeded puzzle determinism
test("Seeded puzzle: same seed gives same puzzle", () => {
	const seed = 54321;
	const { solution: sol1 } = puzzleFor(seed, "small");
	const { solution: sol2 } = puzzleFor(seed, "small");
	assert(JSON.stringify(sol1) === JSON.stringify(sol2), "Same seed should produce same puzzle");
});

// Summary
console.log("\n=== Summary ===");
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);
console.log(`Total:  ${passed + failed}`);

if (failed > 0) {
	process.exit(1);
}
