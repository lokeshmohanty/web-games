// test-bingo-night.mjs — Bingo Night rules tests
//
// Tests: card generation, pattern checking, seeded determinism, call formatting.
// Run: node test-bingo-night.mjs

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load rules
const rulesCode = readFileSync(join(__dirname, 'bingo-night-rules.js'), 'utf8');
eval(rulesCode);

const {
	COLUMNS,
	COL_RANGES,
	FREE_CELL,
	PATTERNS,
	SPEEDS,
	generateCard,
	colForNumber,
	formatCall,
	isCorner,
	hasPattern,
	getWinningLines,
	isCalled,
	rngFrom,
} = globalThis.bingoNightRules;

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
	if (!cond) throw new Error(msg || 'Assertion failed');
}

function assertEq(a, b, msg) {
	if (a !== b) throw new Error(msg || `Expected ${b} but got ${a}`);
}

function assertDeepEq(a, b, msg) {
	if (JSON.stringify(a) !== JSON.stringify(b)) {
		throw new Error(msg || `Expected ${JSON.stringify(b)} but got ${JSON.stringify(a)}`);
	}
}

// ============================================================= tests

console.log('\n=== Bingo Night Tests ===\n');

// Column ranges
test('B column is 1-15', () => {
	assertEq(COL_RANGES[0].min, 1);
	assertEq(COL_RANGES[0].max, 15);
});

test('I column is 16-30', () => {
	assertEq(COL_RANGES[1].min, 16);
	assertEq(COL_RANGES[1].max, 30);
});

test('N column is 31-45', () => {
	assertEq(COL_RANGES[2].min, 31);
	assertEq(COL_RANGES[2].max, 45);
});

test('G column is 46-60', () => {
	assertEq(COL_RANGES[3].min, 46);
	assertEq(COL_RANGES[3].max, 60);
});

test('O column is 61-75', () => {
	assertEq(COL_RANGES[4].min, 61);
	assertEq(COL_RANGES[4].max, 75);
});

// Column for number
test('colForNumber(7) = B', () => {
	assertEq(colForNumber(7), 'B');
});

test('colForNumber(22) = I', () => {
	assertEq(colForNumber(22), 'I');
});

test('colForNumber(38) = N', () => {
	assertEq(colForNumber(38), 'N');
});

test('colForNumber(52) = G', () => {
	assertEq(colForNumber(52), 'G');
});

test('colForNumber(70) = O', () => {
	assertEq(colForNumber(70), 'O');
});

// Format call
test('formatCall(7) = B7', () => {
	assertEq(formatCall(7), 'B7');
});

test('formatCall(22) = I22', () => {
	assertEq(formatCall(22), 'I22');
});

test('formatCall(75) = O75', () => {
	assertEq(formatCall(75), 'O75');
});

// Card generation
test('generateCard returns 25 numbers', () => {
	const card = generateCard(12345);
	assertEq(card.length, 25);
});

test('center cell is 0 (free)', () => {
	const card = generateCard(12345);
	assertEq(card[FREE_CELL], 0);
});

test('B column numbers are 1-15', () => {
	const card = generateCard(12345);
	for (let row = 0; row < 5; row++) {
		const num = card[row * 5 + 0]; // B column
		if (num !== 0) {
			assert(num >= 1 && num <= 15, `B column number ${num} out of range`);
		}
	}
});

test('I column numbers are 16-30', () => {
	const card = generateCard(12345);
	for (let row = 0; row < 5; row++) {
		const num = card[row * 5 + 1]; // I column
		if (num !== 0) {
			assert(num >= 16 && num <= 30, `I column number ${num} out of range`);
		}
	}
});

test('N column numbers are 31-45 (excluding center)', () => {
	const card = generateCard(12345);
	for (let row = 0; row < 5; row++) {
		const idx = row * 5 + 2; // N column
		if (idx !== FREE_CELL) {
			const num = card[idx];
			assert(num >= 31 && num <= 45, `N column number ${num} out of range`);
		}
	}
});

test('G column numbers are 46-60', () => {
	const card = generateCard(12345);
	for (let row = 0; row < 5; row++) {
		const num = card[row * 5 + 3]; // G column
		if (num !== 0) {
			assert(num >= 46 && num <= 60, `G column number ${num} out of range`);
		}
	}
});

test('O column numbers are 61-75', () => {
	const card = generateCard(12345);
	for (let row = 0; row < 5; row++) {
		const num = card[row * 5 + 4]; // O column
		if (num !== 0) {
			assert(num >= 61 && num <= 75, `O column number ${num} out of range`);
		}
	}
});

test('no duplicates in columns', () => {
	for (let col = 0; col < 5; col++) {
		const nums = [];
		for (let row = 0; row < 5; row++) {
			const idx = row * 5 + col;
			if (idx !== FREE_CELL) {
				nums.push(generateCard(12345)[idx]);
			}
		}
		const unique = new Set(nums);
		assertEq(unique.size, nums.length, `Duplicate in column ${col}`);
	}
});

// Seeded determinism
test('same seed produces same card', () => {
	const card1 = generateCard(99999);
	const card2 = generateCard(99999);
	assertDeepEq(card1, card2);
});

test('different seeds produce different cards', () => {
	const card1 = generateCard(11111);
	const card2 = generateCard(22222);
	assert(card1.some((n, i) => n !== card2[i]), 'Cards should differ');
});

// Corner detection
test('isCorner(0) = true', () => {
	assert(isCorner(0));
});

test('isCorner(4) = true', () => {
	assert(isCorner(4));
});

test('isCorner(20) = true', () => {
	assert(isCorner(20));
});

test('isCorner(24) = true', () => {
	assert(isCorner(24));
});

test('isCorner(12) = false', () => {
	assert(!isCorner(12));
});

test('isCorner(1) = false', () => {
	assert(!isCorner(1));
});

// Pattern: four-corners
test('four-corners: all corners daubed = win', () => {
	const daubed = new Array(25).fill(false);
	daubed[0] = true;
	daubed[4] = true;
	daubed[20] = true;
	daubed[24] = true;
	assert(hasPattern(null, daubed, 'four-corners'));
});

test('four-corners: one corner missing = no win', () => {
	const daubed = new Array(25).fill(false);
	daubed[0] = true;
	daubed[4] = true;
	daubed[20] = true;
	// Missing 24
	assert(!hasPattern(null, daubed, 'four-corners'));
});

// Pattern: full-house
test('full-house: all daubed = win', () => {
	const daubed = new Array(25).fill(true);
	assert(hasPattern(null, daubed, 'full-house'));
});

test('full-house: one non-free cell missing = no win', () => {
	const daubed = new Array(25).fill(true);
	daubed[0] = false;
	assert(!hasPattern(null, daubed, 'full-house'));
});

test('full-house: free cell not required', () => {
	const daubed = new Array(25).fill(true);
	daubed[FREE_CELL] = false; // Should still count as daubed
	assert(hasPattern(null, daubed, 'full-house'));
});

// Pattern: any-line
test('any-line: top row daubed = win', () => {
	const daubed = new Array(25).fill(false);
	for (let i = 0; i < 5; i++) daubed[i] = true;
	assert(hasPattern(null, daubed, 'any-line'));
});

test('any-line: middle column daubed = win', () => {
	const daubed = new Array(25).fill(false);
	for (let row = 0; row < 5; row++) daubed[row * 5 + 2] = true;
	assert(hasPattern(null, daubed, 'any-line'));
});

test('any-line: main diagonal daubed = win', () => {
	const daubed = new Array(25).fill(false);
	daubed[0] = true;
	daubed[6] = true;
	daubed[12] = true; // free
	daubed[18] = true;
	daubed[24] = true;
	assert(hasPattern(null, daubed, 'any-line'));
});

test('any-line: anti-diagonal daubed = win', () => {
	const daubed = new Array(25).fill(false);
	daubed[4] = true;
	daubed[8] = true;
	daubed[12] = true; // free
	daubed[16] = true;
	daubed[20] = true;
	assert(hasPattern(null, daubed, 'any-line'));
});

test('any-line: not enough = no win', () => {
	const daubed = new Array(25).fill(false);
	for (let i = 0; i < 4; i++) daubed[i] = true; // Only 4 in row
	assert(!hasPattern(null, daubed, 'any-line'));
});

// Winning lines
test('getWinningLines returns correct lines for full row', () => {
	const daubed = new Array(25).fill(false);
	for (let i = 0; i < 5; i++) daubed[i] = true;
	const lines = getWinningLines(null, daubed, 'any-line');
	assert(lines.some(l => l[0] === 0 && l[1] === 1 && l[2] === 2 && l[3] === 3 && l[4] === 4));
});

test('getWinningLines returns corner line for four-corners', () => {
	const daubed = new Array(25).fill(false);
	daubed[0] = daubed[4] = daubed[20] = daubed[24] = true;
	const lines = getWinningLines(null, daubed, 'four-corners');
	assert(lines.length >= 1);
	assert(lines[0].includes(0) && lines[0].includes(4) && lines[0].includes(20) && lines[0].includes(24));
});

// isCalled
test('isCalled finds called number', () => {
	const calledSet = new Set([7, 22, 38]);
	assert(isCalled(7, calledSet));
	assert(isCalled(22, calledSet));
	assert(isCalled(38, calledSet));
});

test('isCalled rejects uncalled number', () => {
	const calledSet = new Set([7, 22, 38]);
	assert(!isCalled(1, calledSet));
	assert(!isCalled(50, calledSet));
});

// Speeds
test('SPEEDS has slow, normal, fast', () => {
	assert(SPEEDS.slow != null);
	assert(SPEEDS.normal != null);
	assert(SPEEDS.fast != null);
});

// ============================================================= summary

console.log('\n=== Summary ===\n');
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);

if (failed > 0) {
	console.log('\n❌ Some tests failed');
	process.exit(1);
} else {
	console.log('\n✅ All tests passed!');
	process.exit(0);
}
