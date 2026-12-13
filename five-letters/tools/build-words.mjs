#!/usr/bin/env node
/**
 * five-letters/tools/build-words.mjs — build Five Letters' word lists.
 *
 *   node five-letters/tools/build-words.mjs <cache-dir>
 *
 * Downloads the three sources below into <cache-dir> (each into a folder of
 * its own; a file already there is reused), checks every one against its
 * SHA-256, and writes five-letters/five-letters-words.js. Only that file
 * ships; the sources stay out of the repository. The sources are only ever
 * read as text (the SCOWL archive is unpacked in memory, never to disk).
 *
 * The lists (README.md "Five Letters' words", RULES.md "The words"):
 *
 *   allowed  every five-letter word in ENABLE (public domain): any of them
 *            is a guess.
 *   answers  the common ones, chosen by two permissive sources, never by
 *            hand-copying anyone's list:
 *              - SCOWL's size levels (how common a word is, 10 the most
 *                common … 95 the rarest): level 35 or less, or 40–50 when
 *                Wikipedia uses the word often (WIKI_RARER);
 *              - English Wikipedia's word counts (MIT): level-35 words used
 *                fewer than WIKI_COMMON times are left out (odd inflections:
 *                "cawed", "duded");
 *            then no plurals in -s (a word whose stem is a word: "cards",
 *            "boxes", "flies", "elves"), nothing SCOWL knows better as a
 *            name ("Japan", "Roger"), and none of the words in SKIP below:
 *            offensive, crude, obscure or archaic — a judgement, written
 *            down here so it can be read and argued with.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const SOURCES = {
	enable: {
		what: "ENABLE (Enhanced North American Benchmark LEXicon), enable1.txt — public domain",
		url: "https://raw.githubusercontent.com/dolph/dictionary/694bf9529e986f9175dcbf5fe5875d111941b708/enable1.txt",
		sha256: "3f16130220645692ed49c7134e24a18504c2ca55b3c012f7290e3e77c63b1a89",
		file: "enable1.txt",
	},
	wiki: {
		what: "English Wikipedia word counts (2023-04-13), github.com/IlyaSemenov/wikipedia-word-frequency — MIT licence",
		url: "https://raw.githubusercontent.com/IlyaSemenov/wikipedia-word-frequency/798ea9062d6e5aed1fa87deeeda1cd99d5b37903/results/enwiki-2023-04-13.txt",
		sha256: "e2071140a49a6c40c732bd68c36836ef13c0978233fb3d5e1b2a3c2d34faef59",
		file: "enwiki-2023-04-13.txt",
	},
	scowl: {
		what: "SCOWL 2020.12.07 (Spell Checker Oriented Word Lists), Kevin Atkinson — a permissive notice (README.md)",
		url: "https://downloads.sourceforge.net/project/wordlist/SCOWL/2020.12.07/scowl-2020.12.07.tar.gz",
		sha256: "5587667caa20c4891390c2d42dbb4d5c4c3f41bee77af1457ece3ba23fb859cc",
		file: "scowl-2020.12.07.tar.gz",
	},
};

/** A level-35 word is an answer when Wikipedia uses it at least this often. */
const WIKI_COMMON = 20;
/** A level-40 or 50 word needs this many uses. */
const WIKI_RARER = 200;

/**
 * Left out of the answers (still guesses). Each group is a judgement:
 * offensive or crude words and slurs (some of them innocent too, "chink",
 * "paddy": never an answer); words that are mostly names or archaic forms;
 * Latin plurals; and words most players would not know, odd inflections
 * among them ("abler", "guyed").
 */
const SKIP = {
	offensive: "bimbo bitch boner booby booty chink enema fagot fecal feces gonad gulag horny jihad kinky labia lynch nappy paddy pansy penis porno prick pubic puked pussy queer raped semen sexed sissy slave snafu spank sperm squaw vulva whore",
	names: "harry maria pasha peter roman sahib sally",
	archaic: "abaft abeam avast begat beget begot neath saith shalt spake swain thine trice troth wench wroth",
	plurals: "carpi genii novae oases phyla pupae radii septa uteri",
	obscure:
		"abler aerie anion apter arced argot ashed aspic attar awing baize banns barer baser biddy bight blued boded bogie borer bower bract bruin busby calyx capon cavil cheep cilia civet clime cocci coked comer copra covey coyer creel cress cubit cuing dacha davit deism dhoti dicta diked dimer dowse doyen dryad ducal ducat edger eider fakir fiche finis flied fount furze gnarl grebe gunny guyed haled haler hewer hived hokum huger infix inter jabot joyed junco kapok ketch kited krone lamed lamer largo laxer lemma letup licit liker limed lisle llano lobed lucre maced meted miked milch miler minim moire mufti muter nabob nacre naiad newel nodal noddy nonce nuder oared oaten octal odium offed ovoid ovule owlet paean pewee phlox piked pipit poled pupal quire quoit rawer reeve riven rosin ruing sager schwa scrip scull senna sepal serer serge shyer sizer skeet skein slake slier soled sower spoor squab staph stile strep sumac sward sylph synod tansy telex tenon thrum toddy toque torus treed tress tromp tubed tunny twill umbel unman unsay unset uvula venal vetch viler vireo voile wheal whorl wight wined wrack xylem zonal",
};

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

async function source(cache, name) {
	const s = SOURCES[name];
	const dir = `${cache}/${name}`;
	const path = `${dir}/${s.file}`;
	if (!existsSync(path)) {
		mkdirSync(dir, { recursive: true });
		console.log(`fetching ${s.url}`);
		const res = await fetch(s.url, { redirect: "follow" });
		if (!res.ok) throw new Error(`${s.url}: HTTP ${res.status}`);
		writeFileSync(path, Buffer.from(await res.arrayBuffer()));
	}
	const buf = readFileSync(path);
	const got = sha256(buf);
	if (got !== s.sha256) throw new Error(`${path}: SHA-256 ${got}, expected ${s.sha256} — not the file this list was built from`);
	return buf;
}

/** The text files of a .tar.gz whose names match `want`, read in memory: { name: text }. */
function untar(gz, want) {
	const tar = gunzipSync(gz);
	const out = {};
	for (let at = 0; at + 512 <= tar.length; ) {
		const head = tar.subarray(at, at + 512);
		if (head.every((b) => b === 0)) break;
		const str = (a, b) => head.subarray(a, b).toString("latin1").replace(/\0.*$/s, "");
		const name = (str(345, 500) ? `${str(345, 500)}/` : "") + str(0, 100);
		const size = parseInt(str(124, 136).trim() || "0", 8);
		const type = str(156, 157) || "0";
		if (type === "0" && want.test(name)) out[name] = tar.subarray(at + 512, at + 512 + size).toString("latin1");
		at += 512 + Math.ceil(size / 512) * 512;
	}
	return out;
}

const cache = process.argv[2];
if (!cache) {
	console.error("usage: node five-letters/tools/build-words.mjs <cache-dir>   (the downloads go there, not into the repository)");
	process.exit(2);
}

const enable = (await source(cache, "enable")).toString("utf8").split(/\r?\n/).filter(Boolean);
const E = new Set(enable);
const allowed = enable.filter((w) => /^[a-z]{5}$/.test(w)).sort();

const wiki = new Map();
for (const line of (await source(cache, "wiki")).toString("utf8").split("\n")) {
	const m = /^([a-z]{5}) (\d+)$/.exec(line);
	if (m) wiki.set(m[1], Number(m[2]));
}

// SCOWL's final lists: a word's level is the smallest it appears at; a
// name's ("Japan") likewise, from the upper-case and proper-name lists.
const level = new Map();
const nameLevel = new Map();
const files = untar(await source(cache, "scowl"), /\/final\/(english|american)-(words|upper|proper-names)\.\d+$/);
if (Object.keys(files).length < 20) throw new Error("SCOWL: its final word lists were not found in the archive");
for (const [file, text] of Object.entries(files)) {
	const [, kind, n] = /-(words|upper|proper-names)\.(\d+)$/.exec(file);
	for (const w of text.split(/\r?\n/)) {
		if (kind === "words" && /^[a-z]{5}$/.test(w)) level.set(w, Math.min(level.get(w) ?? 99, Number(n)));
		else if (kind !== "words" && /^[A-Z][a-z]{4}$/.test(w)) {
			const l = w.toLowerCase();
			nameLevel.set(l, Math.min(nameLevel.get(l) ?? 99, Number(n)));
		}
	}
}

const skip = new Set(Object.values(SKIP).join(" ").split(/\s+/));
/** A plural (or a verb's -s) whose stem is a word: cards, boxes, flies, elves. Not -ss (class, glass). */
const plural = (w) =>
	w.endsWith("s") &&
	!w.endsWith("ss") &&
	(E.has(w.slice(0, -1)) ||
		(w.endsWith("es") && E.has(w.slice(0, -2))) ||
		(w.endsWith("ies") && E.has(`${w.slice(0, -3)}y`)) ||
		(w.endsWith("ves") && (E.has(`${w.slice(0, -3)}f`) || E.has(`${w.slice(0, -3)}fe`))));
const why = { plural: 0, name: 0, rare: 0, skipped: 0 };
const answers = allowed.filter((w) => {
	const L = level.get(w) ?? 99;
	const N = nameLevel.get(w) ?? 99;
	const f = wiki.get(w) ?? 0;
	if (L > 50 || (L <= 35 ? f < WIKI_COMMON : f < WIKI_RARER)) return void why.rare++;
	if (plural(w)) return void why.plural++;
	if (N < L || (L > 35 && N <= 50)) return void why.name++;
	if (skip.has(w)) return void why.skipped++;
	return true;
});
const unknown = [...skip].filter((w) => !E.has(w));
if (unknown.length) throw new Error(`SKIP names words that are not in ENABLE: ${unknown.join(" ")}`);

const id = sha256(`${allowed.join("")}|${answers.join("")}`).slice(0, 12);
const out = new URL("../five-letters-words.js", import.meta.url);
writeFileSync(
	out,
	`// five-letters/five-letters-words.js — generated by tools/build-words.mjs; do not edit.
//
// allowed: every five-letter word in ENABLE (public domain), ${allowed.length} words.
// answers: ${answers.length} common ones of them, chosen by SCOWL's levels (Kevin Atkinson's
// notice, README.md) and English Wikipedia's word counts (IlyaSemenov/wikipedia-word-frequency,
// MIT), less plurals, names and a written-down skip list. README.md "Five Letters' words".
globalThis.fiveLettersWords = {
	id: "${id}",
	answers: "${answers.join(" ")}",
	allowed: "${allowed.join(" ")}",
};
`,
);
console.log(`allowed ${allowed.length}, answers ${answers.length} (left out: ${why.rare} rare, ${why.plural} plurals, ${why.name} names, ${why.skipped} skipped), id ${id}`);
console.log(`wrote ${out.pathname}`);
