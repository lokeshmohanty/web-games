#!/usr/bin/env node
/**
 * five-letters/tools/build-meanings.mjs — build Guess the Word's short meanings.
 *
 *   node five-letters/tools/build-meanings.mjs <cache-dir>
 *
 * Downloads the WordNet database (the `wordnet-db` npm package, WordNet's
 * own dict/ files, Princeton's permissive licence, README.md "Guess the
 * Word's meanings") into <cache-dir>, checks it against its SHA-256, and
 * writes five-letters/five-letters-meanings.json: one short definition for
 * each answer WordNet knows, and WordNet's notice in `_notice`, which its
 * licence asks every copy to carry. Only that file ships. It is not loaded
 * with the game: the word book fetches it the first time it is opened.
 *
 * A word's meaning is the first definition of its most used sense (WordNet
 * counts them in `index.<pos>`: the part of speech with the most tagged
 * uses, nouns first on a tie). An answer WordNet has only as an inflection
 * ("baked", "chairs") shows its base word's meaning as "(bake) …". The
 * answers only: a guess that is not an answer has none.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const SOURCE = {
	url: "https://registry.npmjs.org/wordnet-db/-/wordnet-db-3.1.14.tgz",
	sha256: "9b93831ae01771d02f360c1ebf3fe415ed2426a31f2201cb0943025c7403e79a",
	file: "wordnet-db-3.1.14.tgz",
};
const MAX = 90;

const cache = process.argv[2];
if (!cache) {
	console.error("usage: node five-letters/tools/build-meanings.mjs <cache-dir>   (the download goes there, not into the repository)");
	process.exit(2);
}
const path = `${cache}/${SOURCE.file}`;
if (!existsSync(path)) {
	mkdirSync(cache, { recursive: true });
	console.log(`fetching ${SOURCE.url}`);
	const res = await fetch(SOURCE.url, { redirect: "follow" });
	if (!res.ok) throw new Error(`${SOURCE.url}: HTTP ${res.status}`);
	writeFileSync(path, Buffer.from(await res.arrayBuffer()));
}
const gz = readFileSync(path);
const got = createHash("sha256").update(gz).digest("hex");
if (got !== SOURCE.sha256) throw new Error(`${path}: SHA-256 ${got}, expected ${SOURCE.sha256}`);

/** The files of a .tar.gz under package/dict/, read in memory: { "data.noun": text }. */
const files = {};
{
	const tar = gunzipSync(gz);
	for (let at = 0; at + 512 <= tar.length; ) {
		const head = tar.subarray(at, at + 512);
		if (head.every((b) => b === 0)) break;
		const str = (a, b) => head.subarray(a, b).toString("latin1").replace(/\0.*$/s, "");
		const name = (str(345, 500) ? `${str(345, 500)}/` : "") + str(0, 100);
		const size = parseInt(str(124, 136).trim() || "0", 8);
		const m = /^package\/dict\/((?:data|index)\.(?:noun|verb|adj|adv))$/.exec(name);
		if (m && (str(156, 157) || "0") === "0") files[m[1]] = tar.subarray(at + 512, at + 512 + size).toString("utf8");
		at += 512 + Math.ceil(size / 512) * 512;
	}
}
const POS = ["noun", "verb", "adj", "adv"];
for (const p of POS) if (!files[`index.${p}`] || !files[`data.${p}`]) throw new Error(`WordNet: dict/*.${p} not found in the package`);

// WordNet's notice: the licence header of its data files, lines 1–29 ("  1 This software…").
const notice = files["data.noun"]
	.split("\n")
	.slice(0, 29)
	.map((l) => l.replace(/^ {0,2}\d+ {1,2}/, "").trimEnd())
	.join("\n")
	.trim();
if (!/Princeton University/.test(notice) || !/WordNet 3\.1 Copyright/.test(notice)) throw new Error("WordNet: its notice was not found at the top of data.noun");

// lemma → pos → { tagged, offset }, the first (most used) sense.
const index = Object.fromEntries(POS.map((p) => [p, new Map()]));
for (const p of POS) {
	for (const line of files[`index.${p}`].split("\n")) {
		if (!line || line.startsWith(" ")) continue;
		const f = line.trim().split(" ");
		const nPtr = Number(f[3]);
		const senses = Number(f[4 + nPtr]);
		const tagged = Number(f[5 + nPtr]);
		index[p].set(f[0], { tagged, offset: f[6 + nPtr], senses });
	}
}
// WordNet's lexicographer files (lexnames(5WN)): the field after the offset in data.<pos>.
const LEXNAMES = "adj.all adj.pert adv.all noun.Tops noun.act noun.animal noun.artifact noun.attribute noun.body noun.cognition noun.communication noun.event noun.feeling noun.food noun.group noun.location noun.motive noun.object noun.person noun.phenomenon noun.plant noun.possession noun.process noun.quantity noun.relation noun.shape noun.state noun.substance noun.time verb.body verb.change verb.cognition verb.communication verb.competition verb.consumption verb.contact verb.creation verb.emotion verb.motion verb.perception verb.possession verb.social verb.stative verb.weather adj.ppl".split(" ");
const glossAt = {};
const lexAt = Object.fromEntries(POS.map((p) => [p, new Map()]));
for (const p of POS) {
	const at = new Map();
	for (const line of files[`data.${p}`].split("\n")) {
		if (!/^\d{8} /.test(line)) continue;
		at.set(line.slice(0, 8), line.slice(line.indexOf(" | ") + 3).trim());
		lexAt[p].set(line.slice(0, 8), LEXNAMES[Number(line.slice(9, 11))]);
	}
	glossAt[p] = at;
}

/** A lemma's most used sense: { gloss, lex (its lexicographer file) }; null when WordNet lacks the lemma. */
function sense(lemma) {
	let best = null;
	for (const p of POS) {
		const e = index[p].get(lemma);
		if (e && (!best || e.tagged > best.e.tagged)) best = { p, e };
	}
	if (!best) return null;
	const g = glossAt[best.p].get(best.e.offset);
	if (!g) return null;
	return { gloss: g, lex: lexAt[best.p].get(best.e.offset) };
}
/** The first definition of a lemma's most used sense, short; null when WordNet lacks the lemma. */
function meaning(lemma) {
	let g = sense(lemma)?.gloss;
	if (!g) return null;
	g = g.split(/;\s*"/)[0].split(";")[0].trim();
	if (g.length > MAX) g = `${g.slice(0, MAX).replace(/\s+\S*$/, "")}…`;
	return g;
}

/** The base words an inflection could come from, plainest first. */
function bases(w) {
	const out = [];
	const add = (b) => b.length >= 2 && out.push(b);
	if (w.endsWith("ies")) add(`${w.slice(0, -3)}y`);
	if (w.endsWith("ves")) add(`${w.slice(0, -3)}f`), add(`${w.slice(0, -3)}fe`);
	if (w.endsWith("es")) add(w.slice(0, -2));
	if (w.endsWith("s")) add(w.slice(0, -1));
	if (w.endsWith("ied")) add(`${w.slice(0, -3)}y`);
	if (w.endsWith("ed")) add(w.slice(0, -2)), add(w.slice(0, -1)), /(.)\1$/.test(w.slice(0, -2)) && add(w.slice(0, -3));
	if (w.endsWith("ing")) add(w.slice(0, -3)), add(`${w.slice(0, -3)}e`), /(.)\1$/.test(w.slice(0, -3)) && add(w.slice(0, -4));
	if (w.endsWith("er")) add(w.slice(0, -2)), add(w.slice(0, -1)), /(.)\1$/.test(w.slice(0, -2)) && add(w.slice(0, -3));
	if (w.endsWith("est")) add(w.slice(0, -3)), add(w.slice(0, -2));
	if (w.endsWith("ier")) add(`${w.slice(0, -3)}y`);
	if (w.endsWith("iest")) add(`${w.slice(0, -4)}y`);
	if (w.endsWith("ly")) add(w.slice(0, -2)), w.endsWith("ily") && add(`${w.slice(0, -3)}y`);
	return out;
}

// The answers, from the word lists' own file.
new Function(readFileSync(new URL("../five-letters-words.js", import.meta.url), "utf8"))();
const answers = globalThis.fiveLettersWords.answers.split(" ");

const out = {};
let direct = 0;
let inflected = 0;
for (const w of answers) {
	let m = meaning(w);
	if (m) direct++;
	else {
		for (const b of bases(w)) {
			const bm = meaning(b);
			if (bm) {
				m = `(${b}) ${bm}`;
				inflected++;
				break;
			}
		}
	}
	if (m) out[w] = m;
}
const file = new URL("../five-letters-meanings.json", import.meta.url);
writeFileSync(file, `${JSON.stringify({ _notice: `Meanings: WordNet 3.1 (wordnet-db 3.1.14), Princeton University.\n\n${notice}`, ...out }, null, 0).replace(/","/g, '",\n"').replace(/^\{/, "{\n").replace(/\}$/, "\n}")}\n`);
console.log(`${Object.keys(out).length} of ${answers.length} answers have a meaning (${direct} direct, ${inflected} from a base word)`);

// ---- the themes: answers by the lexicographer file of their (own) main sense ----
//
// A theme is one or more of WordNet's lexicographer files (noun.animal, verb.motion …),
// each answer in the one its first-listed meaning belongs to; only a word WordNet has
// as itself ("baked" is not "bake") is placed. A theme with fewer than MIN_THEME
// answers is dropped: a week of dailies and a pool to play from.
const MIN_THEME = 40;
const THEMES = [
	{ id: "animals", name: "Animals", lex: ["noun.animal"] },
	{ id: "food", name: "Food & drink", lex: ["noun.food"] },
	{ id: "body", name: "Body", lex: ["noun.body"] },
	{ id: "nature", name: "Nature", lex: ["noun.plant", "noun.phenomenon", "verb.weather"] },
	{ id: "feelings", name: "Feelings", lex: ["noun.feeling", "verb.emotion"] },
	{ id: "motion", name: "Motion", lex: ["verb.motion"] },
	{ id: "people", name: "People", lex: ["noun.person"] },
	{ id: "things", name: "Things we make", lex: ["noun.artifact"] },
];
const lexOf = new Map(answers.map((w) => [w, sense(w)?.lex]));
const themes = [];
for (const t of THEMES) {
	const words = answers.filter((w) => t.lex.includes(lexOf.get(w)));
	console.log(`  ${t.name}: ${words.length} answers${words.length < MIN_THEME ? " (too few, dropped)" : ""}`);
	if (words.length >= MIN_THEME) themes.push({ id: t.id, name: t.name, words: words.join(" ") });
}
writeFileSync(
	new URL("../five-letters-themes.js", import.meta.url),
	`// five-letters/five-letters-themes.js — generated by tools/build-meanings.mjs; do not edit.
//
// The answers grouped into themes for the themed weeks, by the lexicographer file
// (noun.animal, verb.motion …) of each word's first meaning in WordNet 3.1 (wordnet-db 3.1.14).
// README.md "Guess the Word's meanings and themes".
//
${notice.split("\n").map((l) => `// ${l}`.trimEnd()).join("\n")}

globalThis.fiveLettersThemes = ${JSON.stringify({ list: themes })};
`,
);
console.log(`${themes.length} themes written`);
