// five-letters/five-letters.js — Guess the Word, a five-letter word race. An SDK v2 managed game.
//
// Alone it is a word to find in six guesses. With friends (or bots)
// everybody hunts the same word at once: who gets it in the fewest guesses
// wins, the quicker at the same count, and you watch the others' rows of
// marks fill in — never their letters.
//
// The rules are five-letters-rules.js `race()`: the platform runs them on the
// host, sends every phone its view, polls the bots, reports the result and
// draws the end card, and hands the race to the heir if the host leaves.
// The word stays on the host: this page sends a guess, the host marks it,
// and the marks come back in this phone's view (RULES.md "Who sees what").
// The page checks a guess against the word list itself first, so a word
// that is not one is refused at once, with no round trip.
//
// The look is a tray of letterpress blocks: a letter typed is set in the
// row a little askew; ENTER turns each block over in turn (each a little
// differently), and what is under it is the mark — an inked block (in its
// place), a ringed one (in the word, elsewhere), a plain one (not in it).
// Shapes as well as colours, so the marks read without colour too. Every
// colour is the theme's, so it follows light, dark and neon.

const FL = fiveLettersRules;
const { LEN, ROWS, ANSWERS, isWord, strictMiss, today, clock, deckFrom, deckTo, bookFrom, bookPack, bookEntry, bookAdd, usualOf } = FL;

// ------------------------------------------------------------------ storage
//
// This phone's: the host's last choice (strict), its deck of dealt words
// (seen: no word dealt here again until every one has been), the typing in
// progress (draft, keyed by the race's id, an hour at most), when it saw the
// race start (clock), its bests and today's word done.

let storage = {};
const store = {
	get: (key) => storage[key],
	set(key, value) {
		storage[key] = value;
		arcade.send("store.set", { key, value });
	},
};
/** This device's dealt words (the rules deal from it on the host; every phone adds the word it saw at the end). */
const deck = {
	seen: () => deckFrom(storage.seen),
	/** `pool`: a themed deal's; spent, only that pool's words are forgotten, not the rest of the deck. */
	mark(index, fresh = false, pool = null) {
		const seen = fresh && !pool ? new Set() : deckFrom(storage.seen);
		if (fresh && pool) for (const i of pool) seen.delete(i);
		if (seen.has(index) && !fresh) return;
		seen.add(index);
		store.set("seen", deckTo(seen));
	},
};
const rules = FL.race({ host: () => arcade.party?.host ?? null, deck, last: () => ({ strict: storage.strict === true, timer: storage.timer, themed: storage.themed === true }) });
arcade.managed(rules);

// ------------------------------------------------------------------ chrome

const style = document.createElement("style");
style.textContent = `
	.g-stage { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; gap: 6px;
		padding: calc(env(safe-area-inset-top) + 52px) max(8px, env(safe-area-inset-right))
			max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left)); box-sizing: border-box; }
	/* Letterpress blocks on a tray: the block is the surface, set type the
	   ink; in place, the block inked in the accent; in the word elsewhere,
	   ringed in the second accent; not in it, a plain block with its letter
	   faint. */
	.fl { --fl-block: var(--surface); --fl-edge: color-mix(in oklch, var(--ink) 22%, var(--surface));
		--fl-home: var(--accent); --fl-on-home: var(--on-accent, var(--bg)); --fl-near: var(--accent-2);
		--fl-near-bg: color-mix(in oklch, var(--accent-2) 16%, var(--surface)); --fl-out: var(--surface-2); --fl-on-out: var(--ink-2);
		--fl-mono: var(--font-mono, ui-monospace, monospace); }
	.fl-hud { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; width: 100%; max-width: 520px; min-height: 40px; flex: none; }
	.fl-hud.idle .fl-read { visibility: hidden; }
	.fl-read { display: flex; flex-direction: column; gap: 1px; font-size: 0.75rem; letter-spacing: 0.12em; color: var(--ink-2); }
	.fl-read b { font-family: var(--fl-mono); font-size: 1.2rem; letter-spacing: 0.04em; color: var(--ink); font-weight: 700; line-height: 1.1; }
	.fl-read.right { text-align: right; align-items: flex-end; }
	.fl-title { text-align: center; font-size: 0.8rem; color: var(--ink-2); letter-spacing: 0.08em; }
	.fl-title strong { display: block; font-family: var(--font-display, inherit); color: var(--ink); font-size: 1rem; letter-spacing: 0.14em; }
	/* The others: each a small tray of marks, never letters. */
	.fl-race { display: flex; flex-wrap: wrap; gap: 4px 6px; justify-content: center; width: 100%; max-width: 520px; flex: none; }
	.fl-race:empty, .fl-race[hidden] { display: none; }
	.fl-racer { display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 40px; max-width: 64px; font-size: 0.75rem; color: var(--ink-2); }
	.fl-who { display: flex; gap: 3px; max-width: 100%; }
	.fl-who span { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.fl-who b { flex: none; font-weight: 700; color: var(--ink); }
	.fl-racer.out { opacity: 0.6; }
	.fl-racer.won span { color: var(--ink); }
	.fl-mini { display: grid; grid-template-columns: repeat(5, var(--ms, 6px)); grid-auto-rows: var(--ms, 6px); gap: 2px; }
	.fl-mini i { border-radius: 1px; background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--rule); }
	.fl-mini i.home { background: var(--fl-home); box-shadow: none; }
	/* The rings are borders, not inset shadows: Firefox drew a small inset ring with a cross in it. */
	.fl-mini i.near { background: transparent; box-shadow: none; border: 2px solid var(--fl-near); box-sizing: border-box; border-radius: 50%; }
	.fl-mini i.out { background: var(--ink-3); box-shadow: none; transform: scale(0.45); border-radius: 50%; }
	.fl-mini i.pop { animation: fl-pop 260ms cubic-bezier(0.3, 1.6, 0.5, 1) both; animation-delay: var(--d, 0ms); }
	@keyframes fl-pop { from { transform: scale(0.2); opacity: 0; } }
	/* The tray. */
	.fl-bay { position: relative; flex: 1 1 auto; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; }
	.fl-bay[hidden] { display: none; }
	.fl-board { display: grid; grid-template-columns: repeat(5, var(--ts, 52px)); grid-auto-rows: var(--ts, 52px); gap: var(--tg, 6px);
		padding: var(--tg, 6px); border-radius: 10px; background: color-mix(in oklch, var(--ink) 6%, var(--bg));
		box-shadow: inset 0 2px 6px color-mix(in oklch, var(--ink) 14%, transparent); }
	.fl-t { position: relative; display: grid; place-items: center; border-radius: 6px; box-sizing: border-box;
		font-family: var(--fl-mono); font-weight: 800; font-size: calc(var(--ts, 52px) * 0.52); line-height: 1; text-transform: uppercase;
		color: var(--ink); background: transparent; border: 2px dashed var(--rule); transform: rotate(var(--rot, 0deg)); }
	.fl-t.typed, .fl-t.sent { border: 2px solid var(--fl-edge); background: var(--fl-block); box-shadow: 0 3px 0 var(--fl-edge); }
	.fl-t.sent { color: var(--ink-2); }
	.fl-t.cur { border-color: var(--ink-2); }
	.fl-t.home { border: 2px solid var(--fl-home); background: var(--fl-home); color: var(--fl-on-home); box-shadow: 0 3px 0 color-mix(in oklch, var(--fl-home) 60%, var(--ink)); }
	.fl-t.near { border: 3px solid var(--fl-near); background: var(--fl-near-bg); color: var(--ink); box-shadow: 0 3px 0 color-mix(in oklch, var(--fl-near) 50%, var(--surface)); }
	/* Not in the word: the block sinks into the tray, its letter faint. */
	.fl-t.out { border: 2px solid var(--fl-out); background: var(--fl-out); color: var(--fl-on-out); box-shadow: inset 0 2px 4px color-mix(in oklch, var(--ink) 16%, transparent); }
	/* The marks' shapes, in the corner: a square inked in (in place), a ring (in the word), nothing (not in it). */
	.fl-t.home::after, .fl-t.near::after { content: ""; position: absolute; top: 9%; right: 9%; width: 18%; height: 18%; }
	.fl-t.home::after { background: var(--fl-on-home); border-radius: 1px; }
	.fl-t.near::after { border-radius: 50%; border: 2px solid var(--fl-near); box-sizing: border-box; }
	.fl-board.hint .fl-t:not(.typed):not(.sent):not(.home):not(.near):not(.out) { border-color: color-mix(in oklch, var(--rule) 60%, var(--ink-3)); }
	@media (prefers-reduced-motion: reduce) { .fl-t { transform: none; } .fl-mini i.pop { animation: none; } }
	/* Two lines, always: a message that changes length never moves the tray. */
	.fl-msg { height: 2.6em; line-height: 1.3; font-size: 0.8rem; color: var(--ink-2); text-align: center; width: 100%; max-width: 420px; overflow: hidden;
		display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; flex: none; }
	.fl-msg b { color: var(--ink); }
	/* The keyboard: as wide as the phone allows, never under 44 px tall. Each
	   key's button takes half the gap around it, so a tap between two keys
	   is always one of them; what shows is its cap. */
	.fl-keys { display: flex; flex-direction: column; width: 100%; max-width: 520px; flex: none; touch-action: manipulation; }
	.fl-keys[hidden] { display: none; }
	.fl-krow { display: flex; justify-content: center; }
	.fl-k { flex: 1 1 0; min-width: 0; height: calc(var(--kh, 50px) + var(--kg, 6px)); padding: calc(var(--kg, 6px) / 2); border: 0; background: none;
		cursor: pointer; font: inherit; font-family: var(--fl-mono); font-weight: 700; font-size: 1.05rem; text-transform: uppercase; color: var(--ink);
		-webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent; }
	/* ENTER keeps to its key at a phone's larger text too (Firefox for Android scales the text alone): no letter-spacing. */
	.fl-k.wide { flex: 1.55 1 0; font-size: 0.75rem; letter-spacing: 0; }
	.fl-cap { position: relative; display: grid; place-items: center; height: 100%; border-radius: 7px; pointer-events: none;
		background: var(--surface-2); box-shadow: 0 3px 0 var(--fl-edge); transition: transform 70ms ease-out, box-shadow 70ms ease-out; }
	.fl-k.down .fl-cap { transform: translateY(3px) rotate(var(--kr, 0deg)); box-shadow: 0 0 0 var(--fl-edge); }
	.fl-k.home .fl-cap { background: var(--fl-home); color: var(--fl-on-home); box-shadow: 0 3px 0 color-mix(in oklch, var(--fl-home) 60%, var(--ink)); }
	.fl-k.near .fl-cap { background: var(--fl-near-bg); color: var(--ink); box-shadow: inset 0 0 0 2px var(--fl-near), 0 3px 0 color-mix(in oklch, var(--fl-near) 50%, var(--surface)); }
	/* A letter not in the word: the key sinks flat, its letter struck through. */
	.fl-k.out .fl-cap { background: var(--bg); color: var(--fl-on-out); box-shadow: inset 0 0 0 1px var(--rule); text-decoration: line-through; text-decoration-thickness: 2px; }
	.fl-k.home .fl-cap::after, .fl-k.near .fl-cap::after { content: ""; position: absolute; top: 5px; right: 5px; width: 6px; height: 6px; }
	.fl-k.home .fl-cap::after { background: var(--fl-on-home); border-radius: 1px; }
	.fl-k.near .fl-cap::after { border-radius: 50%; border: 1.5px solid var(--fl-near); box-sizing: border-box; }
	@media (prefers-reduced-motion: reduce) { .fl-cap { transition: none; } }
	/* A row the guess timer took: sunk, with a stroke across each block. */
	.fl-t.late::before { content: ""; position: absolute; left: 22%; right: 22%; top: 50%; height: 2px; background: var(--ink-3); transform: rotate(-24deg); }
	.fl-read.hurry b { color: var(--danger); }
	/* The word, at the end. */
	.fl-answer { display: flex; flex-direction: column; align-items: center; gap: 6px; flex: none; }
	.fl-answer[hidden] { display: none; }
	.fl-answer span { font-size: 0.75rem; letter-spacing: 0.16em; color: var(--ink-2); }
	.fl-answer .fl-board { --ts: 40px; --tg: 4px; grid-auto-rows: 40px; }
	/* The setup (the host's; everyone else sees it disabled), and the next game's line at the end. */
	.fl-setup { display: flex; flex-direction: column; gap: 12px; align-items: center; width: 100%; max-width: 380px; overflow-y: auto; flex: 1 1 auto; min-height: 0; }
	.fl-setup[hidden] { display: none; }
	.fl-setup h2 { margin: 0; font-family: var(--font-display, inherit); font-weight: normal; font-size: 1.7rem; letter-spacing: 0.18em; color: var(--ink); }
	/* A short phone: the name is in the bar above already, and the start buttons need the room. */
	@media (max-height: 700px) { .fl-setup h2 { display: none; } }
	.fl-logo { --ts: 34px; --tg: 4px; grid-auto-rows: 34px; }
	.fl-theme { font-size: 0.8rem; color: var(--ink-2); text-align: center; line-height: 1.4; }
	.fl-theme b { color: var(--accent); letter-spacing: 0.08em; text-transform: uppercase; }
	.fl-ghost { width: 100%; max-width: 520px; min-height: 20px; flex: none; font-size: 0.8rem; color: var(--ink-2); text-align: center; opacity: 0.85; }
	.fl-ghost[hidden] { display: none; }
	.fl-hint { font-size: 0.8rem; color: var(--ink-2); text-align: center; line-height: 1.45; }
	.fl-opt { display: flex; flex-direction: column; gap: 4px; width: 100%; }
	.fl-opt > span { font-size: 0.75rem; color: var(--ink-2); letter-spacing: 0.1em; }
	.fl-opt > div { display: grid; grid-template-columns: repeat(var(--n, 2), 1fr); gap: 8px; }
	.fl-opt button { min-height: 52px; border-radius: 8px; border: 2px solid var(--rule); background: var(--surface); color: var(--ink);
		font: inherit; font-size: 0.85rem; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding: 4px; }
	.fl-opt button small { font-size: 0.75rem; color: var(--ink-2); }
	.fl-opt button.on { border-color: var(--accent); color: var(--accent); font-weight: 700; }
	.fl-opt button.on small { color: var(--ink-2); font-weight: 400; }
	.fl-opt button:disabled { cursor: default; }
	/* The next game's choices: a row each, the label beside its buttons, so all of them sit above the tucked end card. */
	.fl-opt.compact { display: grid; grid-template-columns: 56px 1fr; align-items: center; gap: 6px; }
	.fl-opt.compact > span { text-align: left; }
	.fl-opt.compact button { min-height: 44px; padding: 2px; font-size: 0.8rem; }
	.fl-go { display: flex; flex-direction: column; gap: 8px; width: 100%; }
	.fl-go .neon-btn { min-height: 48px; width: 100%; }
	/* The second choice, outlined (the shell's --accent button is under 4.5:1 in neon). */
	.fl-go .neon-btn.fl-plain { background: var(--surface); color: var(--ink); box-shadow: inset 0 0 0 2px var(--accent); }
	.fl-next { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%; max-width: 420px; font-size: 0.85rem; color: var(--ink-2); text-align: center; flex: none; }
	.fl-next[hidden] { display: none; }
	.fl-next b { color: var(--ink); font-weight: 600; }
	.fl-next-line { display: flex; align-items: center; justify-content: center; gap: 4px 10px; flex-wrap: wrap; }
	.fl-next .neon-btn { min-height: 44px; min-width: 44px; padding: 8px 14px; font-size: 0.85rem; }
	/* The word book: the guess histogram, then every word found, by first letter. */
	.fl-book { display: flex; flex-direction: column; gap: 12px; width: 100%; }
	.fl-book-head { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 10px; }
	.fl-book-head .neon-btn { min-height: 44px; min-width: 44px; padding: 8px 14px; font-size: 0.85rem; }
	.fl-book-count { font-size: 0.85rem; color: var(--ink-2); letter-spacing: 0.08em; text-align: right; }
	.fl-hist { display: grid; grid-template-columns: 28px 1fr 32px; align-items: center; gap: 4px 8px; font-size: 0.8rem; color: var(--ink-2); }
	.fl-hist > i { display: block; height: 18px; min-width: 2px; border-radius: 3px; background: var(--accent); }
	.fl-hist > i.fail { background: var(--ink-3); }
	.fl-hist > b { font-weight: 600; color: var(--ink); text-align: right; }
	.fl-letter { margin: 6px 0 0; font-size: 0.8rem; letter-spacing: 0.18em; color: var(--ink-2); border-bottom: 2px solid var(--rule); font-weight: 400; }
	.fl-entry { display: grid; grid-template-columns: 1fr auto; gap: 0 10px; padding: 6px 0; border-bottom: 1px solid var(--rule); font-size: 0.8rem; color: var(--ink-2); }
	.fl-entry b { font-size: 0.95rem; letter-spacing: 0.14em; color: var(--ink); text-transform: uppercase; }
	.fl-entry span { text-align: right; }
	.fl-entry p { grid-column: 1 / -1; margin: 2px 0 0; line-height: 1.35; overflow-wrap: anywhere; }
`;
document.head.append(style);

const el = (tag, className, text) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text != null) node.textContent = text;
	return node;
};

const stage = el("div", "g-stage fl");
const hud = el("div", "fl-hud");
const rowEl = el("div", "fl-read");
const titleEl = el("div", "fl-title");
const clockEl = el("div", "fl-read right");
hud.append(rowEl, titleEl, clockEl);
hud.setAttribute("aria-live", "off");
const raceEl = el("div", "fl-race");
const ghostEl = el("div", "fl-ghost");
ghostEl.hidden = true;
const nextEl = el("div", "fl-next");
nextEl.hidden = true;
const setupEl = el("div", "fl-setup");
const bay = el("div", "fl-bay");
const board = el("div", "fl-board");
board.setAttribute("role", "grid");
board.setAttribute("aria-label", "Your guesses");
bay.append(board);
const msg = el("div", "fl-msg");
msg.setAttribute("aria-live", "polite");
const answerEl = el("div", "fl-answer");
answerEl.hidden = true;
const keysEl = el("div", "fl-keys");
keysEl.setAttribute("aria-label", "Keyboard");
stage.append(hud, raceEl, ghostEl, nextEl, setupEl, bay, msg, answerEl, keysEl);
document.body.append(stage);

/** The tiles: ROWS x LEN, built once. */
const tiles = [];
for (let r = 0; r < ROWS; r++) {
	const row = [];
	for (let c = 0; c < LEN; c++) {
		const t = el("div", "fl-t");
		t.dataset.r = String(r);
		t.dataset.c = String(c);
		t.setAttribute("role", "gridcell");
		board.append(t);
		row.push(t);
	}
	tiles.push(row);
}

/** The keyboard: QWERTY, ENTER and ⌫ either side of the last row. */
const KEY_ROWS = ["qwertyuiop", "asdfghjkl", "<zxcvbnm>"];
const keyEls = {};
for (const line of KEY_ROWS) {
	const row = el("div", "fl-krow");
	for (const ch of line) {
		const k = ch === "<" ? "enter" : ch === ">" ? "back" : ch;
		const b = el("button", `fl-k${k.length > 1 ? " wide" : ""}`);
		b.append(el("span", "fl-cap", k === "enter" ? "ENTER" : k === "back" ? "⌫" : ch));
		b.type = "button";
		b.tabIndex = -1; // a key never takes the focus: the physical keyboard always types into the row
		b.dataset.key = k;
		b.setAttribute("aria-label", k === "enter" ? "Enter" : k === "back" ? "Delete a letter" : ch.toUpperCase());
		row.append(b);
		keyEls[k] = b;
	}
	keysEl.append(row);
}

// ------------------------------------------------------------------ state

let state = { match: 0, race: null, phase: "setup", strict: false, daily: null, players: [], left: {}, you: null, boards: {}, answer: null };

let typed = ""; // the letters in the row being typed
let sent = null; // { n, word, match, at }: a guess sent, its marks not back yet
let shownRows = 0; // my rows whose marks are showing (the newest may be turning over)
let shownMatch = -1;
let finishedMatch = 0;
let best = {}; // { fewest, fastest }
let dailyDone = {}; // date → { n, ms }
let book = bookFrom(null); // the word book (see five-letters-rules.js): words found, guess histogram

const me = () => arcade.party?.self ?? null;
const isHost = () => arcade.isHost();
const nameOf = (id) => arcade.party?.members.find((m) => m.id === id)?.name ?? "Player";
const playing = () => state.players.includes(me());
const gone = () => !!state.left?.[me()];
const myRows = () => state.you?.rows ?? [];
const myDone = () => state.you?.done ?? null;
const now = () => performance.now();
const reduced = () => feel.reduced();
const canType = () => state.phase === "play" && playing() && !gone() && !myDone() && !sent && !!storageReady;

// The typing in progress and the clock, kept on this phone (a reload picks
// them up), keyed by the race's own id: another race never matches, and an
// hour-old one is dropped whatever it says.
const SAVED_MS = 60 * 60_000;
const fresh = (x) => Number.isFinite(x?.savedAt) && Date.now() - x.savedAt < SAVED_MS;
function saveDraft() {
	if (state.phase !== "play" || !state.race) return;
	store.set("draft", { race: state.race, n: myRows().length, letters: typed, savedAt: Date.now() });
}
function loadDraft() {
	const d = store.get("draft");
	if (d && d.race === state.race && d.n === myRows().length && fresh(d) && /^[a-z]{0,5}$/.test(d.letters ?? "")) return d.letters;
	if (d) store.set("draft", null);
	return "";
}
let raceStart = 0; // Date.now() when this phone saw the race start
function startClock() {
	const c = store.get("clock");
	if (c && c.race === state.race && fresh(c)) raceStart = c.at;
	else {
		raceStart = Date.now();
		store.set("clock", { race: state.race, at: raceStart, savedAt: raceStart });
	}
}
const elapsed = () => myDone()?.ms ?? (raceStart ? Date.now() - raceStart : 0);
/** What is left of this row's guess timer (ms), or null with no timer running for me. The host settles it on its own clock. */
function timeLeft() {
	if (state.phase !== "play" || !state.timer || !playing() || gone() || myDone() || !raceStart) return null;
	return state.timer * 1000 - (Date.now() - raceStart - (state.boards?.[me()]?.rowAt ?? 0));
}

// --------------------------------------------------------------- typing

/** A letter into the row: set a little askew, with a tick. */
function addLetter(ch) {
	if (!canType() || typed.length >= LEN) return;
	typed += ch;
	const t = tiles[myRows().length]?.[typed.length - 1];
	if (t) {
		t.style.setProperty("--rot", `${(Math.random() * 3 - 1.5).toFixed(2)}deg`);
		if (!reduced()) {
			t.animate([{ scale: 1.16 }, { scale: 1 }], { duration: 90 + Math.random() * 60, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" });
			busy(150);
		}
	}
	feel.tap();
	saveDraft();
	render();
}
function backspace() {
	if (!canType() || !typed) return;
	typed = typed.slice(0, -1);
	feel.tap();
	saveDraft();
	render();
}

/** ENTER: checked here against the word list (and the strict rule) first, then sent to the host to be marked. */
function enter() {
	if (!canType()) return;
	const rows = myRows();
	let why = null;
	if (typed.length < LEN) why = "Five letters, please.";
	else if (!isWord(typed)) why = `${typed.toUpperCase()} is not in the word list.`;
	else if (state.strict) why = strictMiss(rows, typed);
	if (why) {
		refuse(why);
		return;
	}
	sent = { n: rows.length, word: typed, match: state.match, at: now() };
	arcade.act({ guess: { match: state.match, n: rows.length, word: typed } });
	feel.place(0.5);
	render();
}

/** A guess not taken: the row shakes (a different shake each time), and says why. */
function refuse(why) {
	say(why.endsWith(".") ? why : `${why}.`);
	feel.buzz(30);
	feel.tap();
	if (reduced()) return;
	const row = tiles[myRows().length];
	if (!row) return;
	const rnd = (a, b) => a + Math.random() * (b - a);
	const amp = rnd(6, 11);
	const hops = Array.from({ length: 5 }, (_, k) => ({ translate: `${((k % 2 ? -1 : 1) * amp * (1 - k / 5)).toFixed(1)}px ${rnd(-1.5, 1.5).toFixed(1)}px` }));
	const ms = rnd(320, 440);
	for (const t of row) t.animate([{ translate: "0 0" }, ...hops, { translate: "0 0" }], { duration: ms, easing: "ease-out" });
	busy(ms);
}

/** Resend a guess whose marks have not come back (lost on the way, a new host): the host takes a row once. */
let lastSend = 0;
function catchUp() {
	if (!sent || state.phase !== "play" || sent.match !== state.match) return;
	if (myRows().length > sent.n) return;
	if (now() - Math.max(sent.at, lastSend) < 1500) return;
	lastSend = now();
	arcade.act({ guess: { match: sent.match, n: sent.n, word: sent.word } });
}

// --------------------------------------------------------------- turning the blocks
//
// A new row of marks turns over block by block, each block's turn a little
// different (its pace, its lean, the gap to the next); the knock of each
// landing rises with what it shows. Under reduced motion the marks are
// simply there.

let animUntil = 0;
function busy(ms) {
	animUntil = Math.max(animUntil, now() + ms);
	settle();
}
let idleTimer = 0;
/** Tell the platform this phone has shown the newest view once its animation is over (the end card waits for it). */
function settle() {
	clearTimeout(idleTimer);
	idleTimer = setTimeout(() => arcade.idle?.(), Math.max(0, animUntil - now()));
}

let turning = -1; // the row turning over
function reveal(r) {
	const row = myRows()[r];
	if (!row) return;
	const solved = row.m === "22222";
	if (reduced()) {
		shownRows = r + 1;
		feel.place(solved ? 0.9 : 0.5);
		if (solved) won();
		return;
	}
	turning = r;
	let at = 0;
	const lean = Math.random() < 0.5 ? -1 : 1;
	row.m.split("").forEach((d, c) => {
		const t = tiles[r][c];
		const half = 150 + Math.random() * 70;
		const tilt = (lean * (2 + Math.random() * 4)).toFixed(1);
		const start = at;
		setTimeout(() => {
			t.animate([{ transform: "rotateX(0deg)" }, { transform: `rotateX(90deg) rotate(${tilt}deg)` }], { duration: half, easing: "ease-in", fill: "forwards" }).finished.then(() => {
				t.className = `fl-t ${d === "2" ? "home" : d === "1" ? "near" : "out"}`;
				t.getAnimations().forEach((a) => a.cancel());
				t.animate([{ transform: `rotateX(-90deg) rotate(${-tilt}deg)` }, { transform: "rotateX(0deg)" }], { duration: half * 1.1, easing: "cubic-bezier(0.3, 1.4, 0.5, 1)" });
				if (d === "2") feel.place(0.75);
				else if (d === "1") feel.place(0.5);
				else feel.tap();
			});
		}, start);
		at += 190 + Math.random() * 110;
	});
	const total = at + 420;
	busy(total);
	setTimeout(() => {
		if (turning !== r) return;
		turning = -1;
		shownRows = Math.max(shownRows, r + 1);
		feel.buzz(solved ? 40 : 8);
		if (solved) won();
		// Two rows back at once (a link that dropped and came back): the next turns over now.
		if (myRows().length > shownRows && shownMatch === state.match) reveal(shownRows);
		render();
	}, total);
}

/** Got it: the row hops, block by block, and three notes rise. */
function won() {
	feel.win();
	const r = myRows().length - 1;
	if (reduced() || !tiles[r]) return;
	tiles[r].forEach((t, c) => {
		const h = 10 + Math.random() * 10;
		t.animate([{ translate: "0 0" }, { translate: `0 ${-h}px` }, { translate: "0 0" }], { duration: 300 + Math.random() * 80, delay: c * (70 + Math.random() * 30), easing: "ease-out" });
	});
	busy(5 * 100 + 420);
}

// ------------------------------------------------------------------ the race

let lastMatch = 0;
/** Whatever just changed in `state`, catch the screen up. */
function onState() {
	// The typing waits for this phone's storage: a saved row may be in it.
	if (!storageReady) return;
	if (state.match !== shownMatch && state.phase !== "setup") {
		// A new race: nothing typed, nothing turning, every row as it stands (a remount shows them at once).
		shownMatch = state.match;
		// The daily alone: what is usual for this player, held from the start (this game is not in it yet).
		usual = state.daily && state.players.length === 1 ? usualOf(book, best) : null;
		shownRows = myRows().length;
		turning = -1;
		sent = null;
		typed = state.phase === "play" ? loadDraft() : "";
		typedFor = myRows().length;
		if (state.phase === "play") {
			startClock();
			// The host has just dealt it: PLAY AGAIN is the shell's button, and the shell keeps the
			// focus, so the keyboard comes back here. Never on another phone: a sheet open there (its
			// field being typed in) would lose its keys to the frame behind it.
			if (isHost()) takeKeys();
		}
	}
	if (sent && (sent.match !== state.match || myRows().length > sent.n)) {
		// The guess's row came back. A row the timer took first (the guess reached the host a
		// moment too late): the letters stay, for the next row, and the player is told.
		const lost = sent.match === state.match && myRows()[sent.n]?.late && !myDone() ? sent.word : "";
		sent = null;
		typed = lost;
		typedFor = lost ? myRows().length : typedFor;
		if (lost) say("Time's up: that row is gone. Your word is still here.");
		saveDraft();
	}
	if (!sent && state.phase === "play" && typedFor !== myRows().length) {
		// A row the guess timer took: what was typed for it goes.
		if (typed && typedFor >= 0 && myRows().at(-1)?.late) say("Time's up: that row is gone.");
		if (typedFor >= 0) typed = "";
		typedFor = myRows().length;
	}
	sendDeck();
	if (myRows().length > shownRows && turning < 0) reveal(shownRows);
	if (state.phase === "setup") {
		typed = "";
		sent = null;
	}
	if (state.phase === "over") finish();
	if (state.phase === "play" && isHost()) {
		// The choices played, remembered on the host's device for its next first game.
		if (storage.strict !== state.strict) store.set("strict", state.strict);
		if (storage.themed !== state.themed && (state.themed || storage.themed != null)) store.set("themed", state.themed);
		if (state.players.length > 1 && storage.timer !== state.timer) store.set("timer", state.timer);
	}
	if (state.match !== lastMatch) {
		lastMatch = state.match;
		choosingNext = false;
		miniOf.clear();
	}
	render();
	settle();
}

/** This phone's dealt words, to the host (once a mount): the host deals none of them to the table. */
let deckSent = false;
function sendDeck() {
	if (deckSent || isHost() || !playing() || !storage.seen) return;
	deckSent = true;
	arcade.act({ deck: storage.seen });
}
let typedFor = -1; // the row the typing is for

/** The race is over here: the word joins this phone's deck, the typing goes, a best is kept. */
function finish() {
	if (finishedMatch === state.match) return;
	finishedMatch = state.match;
	sayUntil = 0;
	typed = "";
	sent = null;
	if (store.get("draft")) store.set("draft", null);
	const i = state.answer ? ANSWERS.indexOf(state.answer) : -1;
	if (i >= 0) deck.mark(i);
	const d = myDone();
	if (d?.solved) {
		const b = { ...best };
		if (!(b.fewest <= d.n)) b.fewest = d.n;
		if (!(b.fastest <= d.ms)) b.fastest = d.ms;
		if (b.fewest !== best.fewest || b.fastest !== best.fastest) {
			best = b;
			store.set("best", best);
		}
	}
	collect();
	if (state.daily && d) {
		const kept = Object.entries(dailyDone).sort(([a], [b]) => b.localeCompare(a)).slice(0, 59);
		dailyDone = Object.fromEntries([[state.daily, { solved: !!d.solved, n: d.n, ms: d.ms }], ...kept]);
		store.set("daily", dailyDone);
	}
}

// ------------------------------------------------------------- next game
//
// Lokesh, 2026-11-23 (the setup only the first time): at the end the host's
// phone says what PLAY AGAIN will deal — "Next game: a new word · any word ·
// CHANGE" — and CHANGE picks it. The pick goes to the host's own rules (the
// platform takes no moves after the end; the host's rules are the live
// ones) and to this device, for its next first game.

let choosingNext = false;
let lastNext = "";
const ruleWords = (strict) => (strict ? "use your hints" : "any word");
const timerWords = (t) => (t ? `${t} s a guess` : "no timer");
function nextGame() {
	if (state.phase !== "over" || !isHost()) return null;
	try {
		return rules.nextGame();
	} catch {
		return null;
	}
}
function pickNext(change) {
	if (rules.setNext(change) !== undefined) return;
	const n = rules.nextGame();
	store.set("strict", n.strict);
	store.set("themed", n.themed);
	if (state.players.length > 1) store.set("timer", n.timer);
	renderNext();
}
function renderNext() {
	const n = nextGame();
	if (!n) choosingNext = false;
	const key = JSON.stringify([n, choosingNext]);
	if (key === lastNext) return;
	lastNext = key;
	nextEl.hidden = !n;
	if (!n) return void nextEl.replaceChildren();
	const change = el("button", "neon-btn fl-next-change", choosingNext ? "DONE" : "CHANGE");
	change.type = "button";
	change.setAttribute("aria-label", choosingNext ? "Done choosing the next game" : "Change the next game's word or rule");
	change.onclick = () => {
		choosingNext = !choosingNext;
		renderNext();
		render();
	};
	const what = el("span");
	const extra = [state.players.length > 1 ? timerWords(n.timer) : null].filter(Boolean);
	what.append(document.createTextNode("Next game: "), el("b", null, [n.word === "daily" ? "today's word" : n.themed && n.weekTheme ? "a new word from the week's theme" : "a new word", ruleWords(n.strict), ...extra].join(" · ")));
	const line = el("div", "fl-next-line");
	line.append(what, change);
	if (!choosingNext) return void nextEl.replaceChildren(line);
	nextEl.replaceChildren(line, ...optionRows(n, pickNext, { withWord: true, compact: true, dailyPlayed: n.dailyPlayed }));
}

/** The choices, as rows of buttons; `pick(change)` sends one. */
function optionRows(o, pick, { withWord = false, disabled = false, compact = false, dailyPlayed = false } = {}) {
	const row = (label, key, list, current) => {
		const box = el("div", `fl-opt${compact ? " compact" : ""}`);
		const group = el("div");
		group.style.setProperty("--n", String(list.length));
		group.setAttribute("role", "group");
		group.setAttribute("aria-label", label);
		for (const [value, text, small] of list) {
			const b = el("button", String(value) === String(current) ? "on" : "");
			b.type = "button";
			b.dataset[key] = String(value);
			b.disabled = disabled || (key === "word" && value === "daily" && dailyPlayed);
			b.setAttribute("aria-pressed", String(String(value) === String(current)));
			b.append(el("span", null, text));
			if (small && !compact) b.append(el("small", null, small));
			b.addEventListener("click", () => pick({ [key]: value }));
			group.append(b);
		}
		box.append(el("span", null, label), group);
		return box;
	};
	const rows = [row("HINTS", "strict", [[false, "ANY WORD", "guess freely"], [true, "USE THEM", "keep what you found"]], o.strict)];
	// This week's theme, when the themes loaded: free play from its pool (the daily is always the week's).
	if (o.weekTheme) rows.push(row("WORDS", "themed", [[false, "ANY WORD"], [true, o.weekTheme.toUpperCase(), "this week's theme"]], o.themed));
	// The guess timer, with others only (the bots' level is the platform's picker).
	if (state.players.length > 1) rows.push(row("TIMER", "timer", [[0, "OFF"], [60, "60 S"], [120, "120 S"]], o.timer));
	if (withWord) rows.push(row("WORD", "word", [["new", "A NEW WORD"], ["daily", dailyPlayed ? "TODAY'S · PLAYED" : "TODAY'S"]], o.word));
	return rows;
}

// --------------------------------------------------------------- the screens

// ----------------------------------------------------------------- the word book
//
// Every answer this device's player has found, with its date and the guesses
// it took, and the histogram of how every game ended. Meanings come from
// five-letters-meanings.json (WordNet, README.md), fetched the first time the
// book is opened and never with the game.

let bookOpen = false;
let meanings = null; // word → text, once fetched ({} when it could not be)
function collect() {
	const e = bookEntry(state, me());
	if (!e) return;
	const next = bookAdd(book, e);
	if (JSON.stringify(next) === JSON.stringify(book)) return;
	book = next;
	store.set("book", bookPack(book));
}
function loadMeanings() {
	if (meanings) return;
	meanings = {};
	arcade
		.request("asset", { path: "five-letters-meanings.json", as: "text" })
		.then((r) => {
			meanings = JSON.parse(r.text);
			if (bookOpen) {
				lastSetup = "";
				render();
			}
		})
		.catch(() => {}); // no meanings: the book is the same without them
}
const dateOf = (at) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

function renderBook() {
	const found = Object.entries(book.words).sort(([a], [b]) => a.localeCompare(b));
	const box = el("div", "fl-book");
	const head = el("div", "fl-book-head");
	const back = el("button", "neon-btn", "BACK");
	back.type = "button";
	back.dataset.bookBack = "";
	back.addEventListener("click", () => {
		bookOpen = false;
		lastSetup = "";
		render();
	});
	const count = el("div", "fl-book-count", `${found.length} ${found.length === 1 ? "word" : "words"} found`);
	count.dataset.bookCount = "";
	head.append(back, count);
	box.append(head);
	const hist = el("div", "fl-hist");
	hist.dataset.hist = "";
	const top = Math.max(1, ...book.hist, book.fails);
	const bar = (label, n, cls = "") => {
		const i = el("i", cls);
		i.style.width = `${(n / top) * 100}%`;
		hist.append(el("span", null, label), i, el("b", null, String(n)));
	};
	book.hist.forEach((n, k) => bar(String(k + 1), n));
	bar("✗", book.fails, "fail");
	box.append(hist);
	if (!found.length) box.append(el("div", "fl-hint", "No words yet. Every word you find is kept here."));
	let letter = "";
	for (const [w, x] of found) {
		if (w[0] !== letter) {
			letter = w[0];
			const h = el("h3", "fl-letter", letter.toUpperCase());
			h.dataset.letter = letter;
			box.append(h);
		}
		const row = el("div", "fl-entry");
		row.dataset.word = w;
		row.append(el("b", null, w), el("span", null, `${x.n} ${x.n === 1 ? "guess" : "guesses"} · ${dateOf(x.at)}`));
		if (meanings?.[w]) row.append(el("p", null, meanings[w]));
		box.append(row);
	}
	return box;
}

let lastSetup = "";
function renderSetup() {
	if (state.phase !== "setup") bookOpen = false;
	const key = JSON.stringify([state.phase, state.strict, isHost(), arcade.party?.host, state.players.length, dailyDone[today()] ?? null, state.weekTheme, state.themed, bookOpen, Object.keys(book.words).length, book.hist, book.fails, meanings ? Object.keys(meanings).length : -1]);
	if (key === lastSetup) return;
	lastSetup = key;
	setupEl.replaceChildren();
	if (state.phase !== "setup") return;
	if (bookOpen) return void setupEl.append(renderBook());
	const logo = el("div", "fl-board fl-logo");
	logo.setAttribute("aria-hidden", "true");
	[..."words"].forEach((ch, i) => {
		const t = el("div", `fl-t ${["home", "near", "out", "home", "near"][i]}`, ch);
		t.style.setProperty("--rot", `${(i % 2 ? 1.2 : -1.2) * (i + 1) * 0.4}deg`);
		logo.append(t);
	});
	setupEl.append(logo, el("h2", null, "GUESS THE WORD"));
	if (state.weekTheme) {
		const t = el("div", "fl-theme");
		t.dataset.week = "";
		t.append(el("b", null, `${state.weekTheme} week`), document.createTextNode(" · free play can draw from it"));
		setupEl.append(t);
	}
	const host = isHost();
	setupEl.append(el("div", "fl-hint", !host
		? `${nameOf(arcade.party?.host)} is setting up the game. Everybody hunts the same word; the fewest guesses win.`
		: state.players.length > 1
			? "Everybody hunts the same word, six guesses each. The fewest guesses win; the quicker at the same count. You see the others' marks, never their letters."
			: "Find the five-letter word in six guesses. Each guess marks its letters: in place, in the word elsewhere, or not in it."));
	setupEl.append(...optionRows(state, (change) => arcade.act(change), { disabled: !host }));
	const go = el("div", "fl-go");
	const done = dailyDone[today()];
	const daily = el("button", "neon-btn", done ? `TODAY'S WORD · ${done.solved ? `GOT IN ${done.n}` : "PLAYED"}` : "TODAY'S WORD");
	daily.type = "button";
	daily.dataset.start = "daily";
	daily.disabled = !host;
	daily.addEventListener("click", () => host && arcade.act({ start: "daily" }));
	const fresh = el("button", "neon-btn fl-plain", "A NEW WORD");
	fresh.type = "button";
	fresh.dataset.start = "new";
	fresh.disabled = !host;
	fresh.addEventListener("click", () => host && arcade.act({ start: "new" }));
	const words = el("button", "neon-btn fl-plain", Object.keys(book.words).length ? `WORDS · ${Object.keys(book.words).length}` : "WORDS");
	words.type = "button";
	words.dataset.words = "";
	words.addEventListener("click", () => {
		bookOpen = true;
		loadMeanings();
		lastSetup = "";
		render();
	});
	go.append(daily, fresh, words);
	setupEl.append(go);
}

let lastRace = "";
const miniOf = new Map(); // id → rows of marks drawn, to pop only the new
function renderRace() {
	const self = me();
	const ids = state.players.filter((id) => id !== self);
	const show = state.players.length > 1 && state.phase !== "setup" && !choosingNext;
	const key = JSON.stringify(show ? [ids, state.boards, state.left, ids.map(nameOf)] : null);
	if (key === lastRace) return;
	lastRace = key;
	if (!show) {
		miniOf.clear();
		return void raceEl.replaceChildren();
	}
	raceEl.replaceChildren(
		...ids.map((id) => {
			const b = state.boards[id] ?? { marks: [] };
			const left = !!state.left?.[id];
			const r = el("div", `fl-racer${left ? " out" : ""}${b.solved ? " won" : ""}`);
			const mini = el("div", "fl-mini");
			mini.setAttribute("aria-hidden", "true");
			const had = miniOf.get(id) ?? 0;
			for (let row = 0; row < ROWS; row++) {
				const m = b.marks[row];
				for (let c = 0; c < LEN; c++) {
					const i = el("i", m ? (m[c] === "2" ? "home" : m[c] === "1" ? "near" : "out") : "");
					if (m && row >= had && !reduced()) {
						i.classList.add("pop");
						i.style.setProperty("--d", `${c * 40 + Math.random() * 30}ms`);
					}
					mini.append(i);
				}
			}
			miniOf.set(id, b.marks.length);
			const status = left ? "left" : b.solved ? `✓${b.marks.length}` : b.done ? "✗" : "";
			const name = el("div", "fl-who");
			name.append(el("span", null, nameOf(id)));
			if (status) name.append(el("b", null, status));
			r.setAttribute("aria-label", `${nameOf(id)}: ${left ? "left" : b.solved ? `got it in ${b.marks.length}` : b.done ? "out of guesses" : `${b.marks.length} guesses`}`);
			r.append(mini, name);
			return r;
		}),
	);
}

let usual = null; // { games, avg, ms }: this player's usual, shown on the daily alone
/** "Your usual: 3.8 guesses · best 0:42", nothing without a history. */
function renderGhost() {
	const show = !!usual && state.phase !== "setup" && !choosingNext;
	ghostEl.hidden = !show;
	if (!show) return;
	const text = `Your usual: ${usual.avg.toFixed(1)} guesses${usual.ms ? ` · best ${clock(usual.ms)}` : ""}`;
	if (ghostEl.textContent !== text) ghostEl.textContent = text;
}

let lastHud = "";
function renderHud() {
	const idle = state.phase === "setup";
	hud.classList.toggle("idle", idle);
	const rows = myRows().length;
	const left = idle ? "" : myDone() ? (myDone().solved ? `✓ ${myDone().n}` : "✗") : `${Math.min(ROWS, rows + 1)}/${ROWS}`;
	const left_ = timeLeft();
	const hurry = left_ != null && left_ < 15_000;
	const right = idle ? "" : hurry ? `0:${String(Math.max(0, Math.ceil(left_ / 1000))).padStart(2, "0")}` : clock(elapsed());
	const mid = idle ? "SETUP" : `${state.daily ? "TODAY'S WORD" : "A NEW WORD"}${state.theme ? ` · ${state.theme.toUpperCase()}` : ""}${state.strict ? " · HINTS" : ""}`;
	const key = `${left}|${mid}|${right}|${hurry}`;
	if (key === lastHud) return;
	lastHud = key;
	clockEl.classList.toggle("hurry", hurry);
	rowEl.replaceChildren(el("span", null, "GUESS"), el("b", null, left || "--"));
	titleEl.replaceChildren(el("strong", null, "GUESS THE WORD"), document.createTextNode(mid));
	clockEl.replaceChildren(el("span", null, hurry ? "GUESS IN" : "TIME"), el("b", null, right || "-:--"));
	clockEl.setAttribute("aria-label", hurry ? `${Math.max(0, Math.ceil(left_ / 1000))} seconds to guess` : "");
}

function renderBoard() {
	const rows = myRows();
	const next = rows.length;
	for (let r = 0; r < ROWS; r++) {
		for (let c = 0; c < LEN; c++) {
			const t = tiles[r][c];
			if (r === turning) continue; // the reveal owns it
			let cls = "fl-t";
			let ch = "";
			if (r < rows.length) {
				ch = rows[r].w[c] ?? "";
				if (r < shownRows || rows[r].late) {
					const d = rows[r].m[c];
					cls += d === "2" ? " home" : d === "1" ? " near" : " out";
					if (rows[r].late) cls += " late";
				} else cls += " sent";
			} else if (r === next && state.phase === "play" && playing()) {
				const word = sent ? sent.word : typed;
				ch = word[c] ?? "";
				if (ch) cls += sent ? " sent" : " typed";
				else if (c === typed.length && canType()) cls += " cur";
			}
			if (t.className !== cls) t.className = cls;
			if (t.textContent !== ch) t.textContent = ch;
			const mark = cls.includes("late") ? "timed out" : cls.includes("home") ? "in its place" : cls.includes("near") ? "in the word, elsewhere" : cls.includes("out") ? "not in the word" : "";
			const label = ch ? `${ch.toUpperCase()}${mark ? `, ${mark}` : ""}` : mark || "empty";
			if (t.getAttribute("aria-label") !== label) t.setAttribute("aria-label", label);
		}
	}
}

/** Each key shows the best mark its letter has had in a row that has turned over. */
function renderKeys() {
	const got = {};
	myRows().slice(0, shownRows).forEach(({ w, m }) => {
		for (let c = 0; c < LEN; c++) got[w[c]] = Math.max(got[w[c]] ?? -1, Number(m[c]));
	});
	for (const [k, b] of Object.entries(keyEls)) {
		if (k.length > 1) continue;
		const v = got[k];
		const cls = `fl-k${v === 2 ? " home" : v === 1 ? " near" : v === 0 ? " out" : ""}${b.classList.contains("down") ? " down" : ""}`;
		if (b.className !== cls) b.className = cls;
		b.setAttribute("aria-label", `${k.toUpperCase()}${v === 2 ? ", in its place" : v === 1 ? ", in the word" : v === 0 ? ", not in the word" : ""}`);
	}
	const off = !canType();
	for (const b of Object.values(keyEls)) b.setAttribute("aria-disabled", String(off));
}

let lastAnswer = "";
function renderAnswer() {
	const show = state.phase === "over" && !!state.answer && !choosingNext;
	answerEl.hidden = !show;
	const key = show ? state.answer : "";
	if (key === lastAnswer) return;
	lastAnswer = key;
	if (!show) return void answerEl.replaceChildren();
	const tray = el("div", "fl-board");
	tray.setAttribute("aria-label", `The word was ${state.answer.toUpperCase()}`);
	for (const ch of state.answer) tray.append(el("div", "fl-t home", ch));
	answerEl.replaceChildren(el("span", null, "THE WORD"), tray);
}

function renderMsg() {
	let text = "";
	const d = myDone();
	if (state.phase === "play") {
		text = !playing() ? "Watching the race: their marks, never their letters."
			: gone() ? "You left this race."
			: d ? (d.solved ? `Got it in ${d.n}! ${state.players.length > 1 ? "Waiting for the others." : ""}` : "Out of guesses. Waiting for the others.")
			: sent ? "Marking…"
			: myRows().length === 0 ? (state.strict ? "Type a word and press ENTER. Every hint you find must be used again." : "Type a five-letter word and press ENTER.")
			: "Inked: in its place. Ringed: in the word, elsewhere. Plain: not in it.";
	} else if (state.phase === "over") {
		text = d?.solved ? `Got it in ${d.n}, in ${clock(d.ms)}.` : playing() ? "Not this time." : "";
		if (best.fewest) text += ` Your best: ${best.fewest} guesses${best.fastest ? `, ${clock(best.fastest)}` : ""}.`;
	}
	if (sayUntil > now()) text = sayText;
	if (msg.textContent !== text) msg.textContent = text;
}
let sayText = "";
let sayUntil = 0;
function say(text, ms = 2600) {
	sayText = text;
	sayUntil = now() + ms;
	renderMsg();
}

function render() {
	if (!arcade.party) return;
	const setup = state.phase === "setup";
	setupEl.hidden = !setup;
	// While the next game is being picked the tray steps aside, so the
	// choices sit high, above the tucked end card.
	bay.hidden = setup || (state.phase === "over" && choosingNext);
	keysEl.hidden = setup || state.phase === "over" || !playing();
	// The setup has no message line: its room goes to the choices and the start buttons (a short phone).
	msg.style.display = setup || (state.phase === "over" && choosingNext) ? "none" : "";
	board.classList.toggle("hint", canType());
	renderSetup();
	renderRace();
	renderNext();
	renderHud();
	renderGhost();
	renderBoard();
	renderKeys();
	renderAnswer();
	renderMsg();
	fit();
}

// ------------------------------------------------------------- sizes
//
// The tray's blocks are as big as the room under the others' marks allows
// (at most 62 px); the keys as wide as the phone allows, 10 to a row, and
// 44 px tall at the least.

let fitKey = "";
function fit() {
	const W = keysEl.clientWidth || stage.clientWidth - 16;
	const H = stage.clientHeight;
	const kg = W < 380 ? 5 : 6;
	const kh = H < 720 ? 46 : H < 800 ? 50 : 54;
	const bw = bay.clientWidth;
	const bh = bay.clientHeight;
	const key = `${W}|${H}|${bw}|${bh}`;
	if (key === fitKey) return;
	fitKey = key;
	keysEl.style.setProperty("--kg", `${kg}px`);
	keysEl.style.setProperty("--kh", `${kh}px`);
	if (!bw || !bh) return;
	const tg = bh < 300 ? 4 : 6;
	const ts = Math.floor(Math.max(24, Math.min(62, (bw - 6 * tg - 8) / LEN, (bh - 7 * tg - 4) / ROWS)));
	board.style.setProperty("--tg", `${tg}px`);
	board.style.setProperty("--ts", `${ts}px`);
	const ms = state.players.length > 5 ? 5 : 6;
	raceEl.style.setProperty("--ms", `${ms}px`);
}
addEventListener("resize", () => {
	fitKey = "";
	fit();
});
new ResizeObserver(() => {
	requestAnimationFrame(() => fit());
}).observe(bay);

// ------------------------------------------------------------- input

/** A key's press, seen: it sinks (a little askew), then comes back up. */
function press(k, ms = 110) {
	const b = keyEls[k];
	if (!b) return;
	b.style.setProperty("--kr", `${(Math.random() * 2.4 - 1.2).toFixed(2)}deg`);
	b.classList.add("down");
	clearTimeout(b._up);
	b._up = setTimeout(() => b.classList.remove("down"), reduced() ? 0 : ms);
}
function act(k) {
	if (k === "enter") enter();
	else if (k === "back") backspace();
	else if (/^[a-z]$/.test(k)) addLetter(k);
}
/**
 * The frame takes the keyboard back. The shell keeps the focus after its
 * own buttons (PLAY AGAIN, ?, the chat), and a key's press takes no focus
 * (below), so without this a click on the keys never gave the keyboard
 * back: letters typed after one went to the shell, and Enter pressed its
 * button again (the rules reopened) — the next guess never came.
 */
function takeKeys() {
	try {
		window.focus();
	} catch {}
}
for (const [k, b] of Object.entries(keyEls)) {
	// No focus on the key from a tap or a click (the keyboard types into the row, never into a key);
	// the frame itself takes it.
	b.addEventListener("mousedown", (e) => e.preventDefault());
	b.addEventListener("pointerdown", () => {
		b.style.setProperty("--kr", `${(Math.random() * 2.4 - 1.2).toFixed(2)}deg`);
		b.classList.add("down");
	});
	for (const t of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(t, () => setTimeout(() => b.classList.remove("down"), 40));
	b.addEventListener("click", () => {
		takeKeys();
		act(k);
	});
}

addEventListener("keydown", (e) => {
	if (state.phase !== "play") return;
	// A focused button, field or link takes its own keys: Enter or Space presses it, never the row.
	if (e.target?.closest?.("button, input, select, textarea, a[href], [role=button], [role=switch]")) return;
	if (e.ctrlKey || e.metaKey || e.altKey) return;
	const k = e.key === "Enter" ? "enter" : e.key === "Backspace" ? "back" : /^[a-zA-Z]$/.test(e.key) ? e.key.toLowerCase() : null;
	if (!k) return;
	e.preventDefault();
	press(k);
	act(k);
});

// ----------------------------------------------------------------------- boot

arcade.on("view", ({ state: next }) => {
	state = next;
	onState();
});
// The host may change (the setup is the host's), and names with it.
arcade.on("roster", () => {
	lastSetup = "";
	lastRace = "";
	// A new host may have missed the guess in flight.
	lastSend = 0;
	if (sent) sent.at = -Infinity;
	catchUp();
	render();
});
arcade.on("rejected", (m) => {
	if (m?.a?.deck || m?.a?.lapse) return;
	if (m?.a?.guess && sent) {
		// The host refused the guess: the letters come back to be changed.
		typed = sent.word;
		sent = null;
		saveDraft();
		refuse(m.reason ?? "That guess was refused");
		render();
	} else if (m?.reason) say(m.reason);
});
setInterval(() => {
	if (state.phase !== "play") return;
	// A guess lost on the way is sent again; catchUp throttles itself.
	catchUp();
	// The guess timer: the host settles a lapse on any act; its page prompts it each second
	// (and a phone whose own time is up prompts it too).
	if (state.timer && now() - lapsedAt > 1000 && (isHost() || (timeLeft() ?? 1) < -FL.TIMER_GRACE_MS)) {
		lapsedAt = now();
		arcade.act({ lapse: 1 });
	}
	renderHud();
	if (sayUntil && sayUntil <= now()) {
		sayUntil = 0;
		renderMsg();
	}
}, 200);

let lapsedAt = 0;
let storageReady = false;
arcade.init.then((init) => {
	storage = init.storage ?? {};
	best = store.get("best") ?? {};
	dailyDone = store.get("daily") ?? {};
	book = bookFrom(store.get("book"));
	storageReady = true;
	onState();
});

/** For the tests: the race as this phone sees it, and its own row in progress. */
arcade.debug = () => ({
	phase: state.phase,
	match: state.match,
	race: state.race,
	strict: state.strict,
	daily: state.daily,
	players: [...state.players],
	left: { ...state.left },
	you: me(),
	rows: myRows().map((r) => ({ ...r })),
	done: myDone(),
	boards: JSON.parse(JSON.stringify(state.boards)),
	answer: state.answer,
	typed,
	sent: sent ? { ...sent } : null,
	shownRows,
	turning,
	seen: deckFrom(storage.seen).size,
	ts: parseFloat(board.style.getPropertyValue("--ts")) || null,
	elapsed: Math.round(elapsed()),
});
