#!/usr/bin/env node
/**
 * shared/sync.mjs — copy the shared scripts into the games that use them:
 * shared/die.js (the thrown die) and shared/feel.js (sounds and buzzes).
 *
 *   node shared/sync.mjs           write the copies
 *   node shared/sync.mjs --check   exit 1 if any copy differs from its source
 *
 * The arcade copies only a game's own folder, so a game cannot load
 * ../shared/*.js: each carries a copy, checked in, with a first line saying
 * where it comes from. Edit the file in shared/, then run this.
 */
import { readFileSync, writeFileSync } from "node:fs";

const SHARED = {
	"die.js": ["ludo", "snakes-and-ladders"],
	"modes.js": ["sudoku", "tile-trail", "defuse", "stack-up"],
	"feel.js": ["sudoku", "five-in-a-row", "bubble-rush", "draw-guess", "stack-up", "defuse", "pairs", "tile-trail", "bingo-night", "pixel-logic", "five-letters"],
};

const check = process.argv.includes("--check");
let drift = 0;
let copies = 0;
for (const [name, games] of Object.entries(SHARED)) {
	const source = `// generated from shared/${name} — edit there, then: node shared/sync.mjs\n` + readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
	for (const game of games) {
		copies++;
		const file = new URL(`../${game}/${name}`, import.meta.url);
		let now = null;
		try {
			now = readFileSync(file, "utf8");
		} catch {}
		if (now === source) continue;
		if (check) {
			console.error(`${game}/${name} ${now == null ? "is missing" : `differs from shared/${name}`} — run: node shared/sync.mjs`);
			drift++;
		} else {
			writeFileSync(file, source);
			console.log(`wrote ${game}/${name}`);
		}
	}
}
if (check && !drift) console.log(`${copies} copies match shared/`);
process.exit(drift ? 1 : 0);
