#!/usr/bin/env node
/**
 * shared/sync.mjs — copy shared/die.js into each game that rolls a die.
 *
 *   node shared/sync.mjs           write the copies
 *   node shared/sync.mjs --check   exit 1 if any copy differs from shared/die.js
 *
 * The arcade copies only a game's own folder, so a game cannot load
 * ../shared/die.js: each carries a copy, checked in, with a first line saying
 * where it comes from. Edit shared/die.js, then run this.
 */
import { readFileSync, writeFileSync } from "node:fs";

const GAMES = ["ludo", "snakes-and-ladders", "liars-dice"];
const HEADER = "// generated from shared/die.js — edit there, then: node shared/sync.mjs\n";

const source = HEADER + readFileSync(new URL("./die.js", import.meta.url), "utf8");
const check = process.argv.includes("--check");
let drift = 0;
for (const game of GAMES) {
	const file = new URL(`../${game}/die.js`, import.meta.url);
	let now = null;
	try {
		now = readFileSync(file, "utf8");
	} catch {}
	if (now === source) continue;
	if (check) {
		console.error(`${game}/die.js ${now == null ? "is missing" : "differs from shared/die.js"} — run: node shared/sync.mjs`);
		drift++;
	} else {
		writeFileSync(file, source);
		console.log(`wrote ${game}/die.js`);
	}
}
if (check && !drift) console.log(`die.js: ${GAMES.length} copies match shared/die.js`);
process.exit(drift ? 1 : 0);
