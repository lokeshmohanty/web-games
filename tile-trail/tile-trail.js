// tile-trail/tile-trail.js — Tile Trail, a tile-matching race. An SDK v2 managed game.
//
// Alone it is a layout against the clock: one deal, a timer, a best time per
// layout. With friends (or bots) everybody gets **the same deal** and the
// first to clear it wins, watching each other's progress fill up as they go.
//
// The rules are tile-trail-rules.js `race()`: the platform runs them on the
// host, sends every phone its view, polls the bots, reports the result and
// draws the end card, and hands the race to the heir if the host leaves.
// This file is the page: the board this phone clears, which never leaves it
// — only "this many tiles cleared, this many shuffles, stuck or not" does.
//
// The look is a stack of glazed garden tiles: an ivory face, a corner glazed
// in the suit's colour (the theme's own player colours), a thick edge that
// grows with the layer. Tiles that cannot be taken yet sit a shade darker.
//
// Input: tap a free tile to pick it up (it lifts), tap its twin to take the
// pair; or drag a tile onto its twin. The keyboard moves between free tiles
// (arrows), picks and takes (Enter / Space), and shuffles (S).

const TR = tileTrailRules;
const { LAYOUTS, LAYOUT_IDS, SYMBOLS, SHUFFLES, ANY, SHUFFLE_MS, geometry, isFree, matches, canMatch, canClear, reshuffle, shuffleKey, today, clock } = TR;

// The host's phone's last choices (layout, shuffles) open a first game's setup.
let storage = {};
const rules = TR.race({ host: () => arcade.party?.host ?? null, last: () => ({ layout: storage.layout, shuffles: storage.shuffles, mode: storage.mode }) });
const AM = arcadeModes;
arcade.managed(rules);

// ------------------------------------------------------------------ chrome

const style = document.createElement("style");
style.textContent = `
	.g-stage { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; gap: 6px;
		padding: calc(env(safe-area-inset-top) + 52px) max(8px, env(safe-area-inset-right))
			max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left)); box-sizing: border-box; overflow: hidden; }
	.tt { --tt-face: color-mix(in oklch, #fffaf0 92%, var(--ink) 8%); --tt-face-2: color-mix(in oklch, #efe3cc 88%, var(--ink) 12%);
		--tt-edge: color-mix(in oklch, #b59f7a 75%, var(--bg) 25%); --tt-edge-2: color-mix(in oklch, #7d6a4c 80%, var(--bg) 20%);
		--tt-emoji: "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif; }
	.tt-hud.idle .tt-read { visibility: hidden; }
	.tt-hud { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; width: 100%; max-width: 520px; }
	.tt-read { display: flex; flex-direction: column; gap: 1px; font-size: 0.75rem; letter-spacing: 0.12em; color: var(--ink-2); }
	.tt-read b { font-family: var(--font-mono, ui-monospace, monospace); font-size: 1.25rem; letter-spacing: 0.04em; color: var(--accent);
		font-weight: 700; line-height: 1.1; }
	.tt-read.right { text-align: right; align-items: flex-end; }
	.tt-title { text-align: center; font-size: 0.8rem; color: var(--ink-2); letter-spacing: 0.08em; }
	.tt-title strong { display: block; font-family: var(--font-display, inherit); color: var(--ink); font-size: 1rem; letter-spacing: 0.14em; }
	.tt-race { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; width: 100%; max-width: 520px; }
	.tt-race:empty, .tt-race[hidden] { display: none; }
	.tt-racer { display: flex; flex-direction: column; gap: 3px; min-width: 76px; flex: 1 1 76px; max-width: 140px; font-size: 0.75rem; color: var(--ink-2); }
	.tt-racer.me { color: var(--accent); }
	.tt-racer.out { opacity: 0.6; }
	.tt-racer span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.tt-bar { height: 5px; border-radius: 3px; background: var(--surface-2); overflow: hidden; }
	.tt-bar i { display: block; height: 100%; background: currentColor; transition: width 0.3s; }
	.tt-bay { position: relative; flex: 1 1 auto; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; }
	.tt-bay[hidden] { display: none; }
	.tt-board { position: relative; isolation: isolate; touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; outline: none; border-radius: 10px; }
	.tt-board:focus-visible { box-shadow: 0 0 0 3px var(--accent); }
	/* A tile: its box is exactly where it lies, so nothing it draws (the edge,
	   the shadow) widens or narrows what a thumb can hit. */
	.tl { position: absolute; box-sizing: border-box; border-radius: 7px; display: grid; place-items: center;
		background: linear-gradient(160deg, var(--tt-face), var(--tt-face-2));
		box-shadow: inset 0 0 0 1px color-mix(in oklch, var(--tt-edge) 60%, transparent),
			calc(1px + var(--z) * 1px) calc(2px + var(--z) * 1.5px) 0 0 var(--tt-edge),
			calc(1px + var(--z) * 1px) calc(3px + var(--z) * 1.5px) 0 0 var(--tt-edge-2),
			calc(2px + var(--z) * 2px) calc(5px + var(--z) * 3px) calc(4px + var(--z) * 3px) color-mix(in oklch, #000 35%, transparent);
		transition: transform 0.14s ease-out, filter 0.18s; }
	.tl::before { content: ""; position: absolute; left: 0; top: 0; width: 34%; height: 26%; border-radius: 7px 0 10px 0;
		background: var(--suit); opacity: 0.85; pointer-events: none; }
	.tl::after { content: ""; position: absolute; inset: 3px; border-radius: 5px; border: 1.5px solid color-mix(in oklch, var(--suit) 45%, transparent); pointer-events: none; }
	.tl.s0 { --suit: var(--p1); } .tl.s1 { --suit: var(--p2); } .tl.s2 { --suit: var(--p3); } .tl.s3 { --suit: var(--p4); }
	.tl-g { position: relative; font-family: var(--tt-emoji); font-size: max(14px, calc(var(--tw) * 0.5)); line-height: 1; pointer-events: none; }
	.tl.free { cursor: pointer; }
	.tl.blocked { filter: brightness(0.74) saturate(0.6); }
	.tl.sel { transform: translateY(-5px) scale(1.06); outline: 3px solid var(--accent); outline-offset: 1px; z-index: 900 !important; }
	.tl.target { outline: 3px solid var(--good); outline-offset: 1px; }
	.tl.cur { outline: 3px dashed var(--accent); outline-offset: 2px; }
	.tl.src { opacity: 0.3; }
	.tl.nudge { animation: tt-nudge 260ms ease-in-out; }
	@keyframes tt-nudge { 25% { transform: translateX(-3px) rotate(-2deg); } 75% { transform: translateX(3px) rotate(2deg); } }
	.tt-board.over .tl { cursor: default; }
	@media (prefers-reduced-motion: reduce) { .tl { transition: none; } .tl.nudge { animation: none; } .tl.sel { transform: none; } }
	/* The lock after a shuffle: the tiles are dealt again. */
	.tt-lock { position: absolute; inset: 0; display: grid; place-content: center; gap: 6px; text-align: center; z-index: 950; border-radius: 12px;
		background: color-mix(in oklch, var(--bg) 55%, transparent); color: var(--ink); pointer-events: none; }
	.tt-lock[hidden] { display: none; }
	.tt-lock b { font-family: var(--font-mono, ui-monospace, monospace); font-size: 3rem; color: var(--accent); }
	.tt-lock span { font-size: 0.8rem; letter-spacing: 0.14em; }
	.tt-lock i { display: block; height: 4px; width: 160px; border-radius: 2px; background: var(--accent); transform-origin: left; justify-self: center; }
	.tt-tools { display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%; max-width: 520px; }
	.tt-tools[hidden] { display: none; }
	.tt-shuffle { min-height: 46px; min-width: 150px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; }
	.tt-shuffle small { font-size: 0.75rem; opacity: 0.85; letter-spacing: 0.04em; }
	.tt-shuffle.urge { animation: tt-urge 1.2s ease-in-out infinite; }
	@keyframes tt-urge { 50% { box-shadow: 0 0 0 6px color-mix(in oklch, var(--accent) 35%, transparent); } }
	@media (prefers-reduced-motion: reduce) { .tt-shuffle.urge { animation: none; outline: 3px solid var(--accent); } }
	/* Two lines, always: a message that changes length must not move the board (a tile picked up said less than none). */
	.tt-msg { height: 2.6em; line-height: 1.3; flex: none; display: flex; align-items: center; justify-content: center; overflow: hidden;
		font-size: 0.78rem; color: var(--ink-2); text-align: center; max-width: 420px; }
	/* The setup (the host's; everyone else sees it, disabled), and the next game's line at the end. */
	.tt-setup { display: flex; flex-direction: column; gap: 12px; align-items: center; width: 100%; max-width: 380px; overflow-y: auto; max-height: 100%; }
	.tt-setup[hidden] { display: none; }
	.tt-setup h2 { margin: 0; font-family: var(--font-display, inherit); font-weight: normal; font-size: 1.7rem; letter-spacing: 0.18em; color: var(--ink); }
	.tt-hint { font-size: 0.8rem; color: var(--ink-2); text-align: center; line-height: 1.45; }
	.tt-opt { display: flex; flex-direction: column; gap: 4px; width: 100%; }
	.tt-opt > span { font-size: 0.75rem; color: var(--ink-2); letter-spacing: 0.1em; }
	.tt-opt > div { display: grid; grid-template-columns: repeat(var(--n, 2), 1fr); gap: 8px; }
	.tt-opt button { min-height: 50px; border-radius: 8px; border: 2px solid var(--rule); background: var(--surface); color: var(--ink);
		font: inherit; font-size: 0.85rem; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding: 4px; }
	.tt-opt button small { font-size: 0.75rem; color: var(--ink-2); }
	.tt-opt button.on { border-color: var(--accent); color: var(--accent); }
	.tt-opt button.locked { border-style: dashed; }
	.tt-opt button:disabled { cursor: default; opacity: 0.75; }
	.tt-go { display: flex; flex-direction: column; gap: 8px; width: 100%; }
	.tt-go .neon-btn { min-height: 48px; width: 100%; }
	.tt-next { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%; max-width: 420px; font-size: 0.85rem; color: var(--ink-2); text-align: center; }
	.tt-next[hidden] { display: none; }
	.tt-next b { color: var(--ink); font-weight: 600; }
	.tt-next-line { display: flex; align-items: center; justify-content: center; gap: 4px 10px; flex-wrap: wrap; }
	.tt-next .neon-btn { min-height: 44px; min-width: 44px; padding: 8px 14px; font-size: 0.85rem; }
	/* The end card's choices: label beside its buttons (as Pairs and Stack Up), so the panel stays above the card at 354x696. */
	.tt-next .tt-opt { flex-direction: row; align-items: center; gap: 6px; }
	.tt-next .tt-opt > span { flex: none; width: 4.6em; text-align: left; }
	.tt-next .tt-opt > div { flex: 1 1 auto; gap: 6px; min-width: 0; }
	.tt-next .tt-opt button { min-height: 44px; font-size: 0.8rem; padding: 2px 3px; line-height: 1.1; }
	/* Tiles in flight (a pair taken, a tile dragged): never caught by a tap. */
	.tt-fx { position: fixed; inset: 0; pointer-events: none; z-index: 40; overflow: hidden; }
	.tt-fx .tl { pointer-events: none; transition: none; }
`;
document.head.append(style);

const el = (tag, className, text) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text != null) node.textContent = text;
	return node;
};

const stage = el("div", "g-stage tt");
const hud = el("div", "tt-hud");
const pairsEl = el("div", "tt-read");
const titleEl = el("div", "tt-title");
const clockEl = el("div", "tt-read right");
hud.append(pairsEl, titleEl, clockEl);
hud.setAttribute("role", "status");
hud.setAttribute("aria-live", "off");
const raceEl = el("div", "tt-race");
const nextEl = el("div", "tt-next");
nextEl.hidden = true;
const bay = el("div", "tt-bay");
const boardEl = el("div", "tt-board");
boardEl.tabIndex = 0;
boardEl.setAttribute("aria-label", "The tiles. Arrow keys move between free tiles, Enter or Space picks one up and takes its twin, S shuffles.");
const lock = el("div", "tt-lock");
lock.hidden = true;
const lockNum = el("b");
const lockBar = el("i");
lock.append(el("span", null, "SHUFFLING"), lockNum, lockBar);
bay.append(boardEl, lock);
const setupEl = el("div", "tt-setup");
const tools = el("div", "tt-tools");
const shuffleBtn = el("button", "neon-btn tt-shuffle");
shuffleBtn.type = "button";
tools.append(shuffleBtn);
const msg = el("div", "tt-msg");
msg.setAttribute("aria-live", "polite");
stage.append(hud, raceEl, nextEl, setupEl, bay, tools, msg);
const fx = el("div", "tt-fx tt");
document.body.append(stage, fx);

// ------------------------------------------------------------------ state
//
// `state` is this phone's view of the race; the tiles this phone has taken
// and how its board is shuffled are its own (`board`).

let state = { match: 0, race: null, phase: "setup", layout: "pond", shuffles: 3, mode: "normal", pick: "normal", limit: null, daily: null, deal: null, toClear: 0, progress: {}, used: {}, out: {}, left: {}, times: {}, winner: null, players: [] };

const store = {
	get: (key) => storage[key],
	set(key, value) {
		storage[key] = value;
		arcade.send("store.set", { key, value });
	},
};
let ladder = AM.readLadder(null); // solves per layout on this phone, and what it has used (shared/modes.js)
let best = {}; // layout → ms
let dailyDone = {}; // "date:layout" → ms

let board = null; // { match, g, present, faces, used, stuck, startedAt, doneMs, lockUntil }
let sel = -1; // the tile picked up
let cur = -1; // the keyboard's tile
let keys = false; // the keyboard is in use: show its tile
let finishedMatch = 0;

const me = () => arcade.party?.self ?? null;
const isHost = () => arcade.isHost();
const nameOf = (id) => arcade.party?.members.find((m) => m.id === id)?.name ?? "Player";
const players = () => state.players;
const playing = () => players().includes(me());
const now = () => performance.now();
const reduced = () => feel.reduced();
const allowed = () => state.shuffles ?? 0;
const zenMode = () => state.mode === "zen";
const sprintMode = () => state.mode === "sprint" && state.limit != null;
const alone = () => players().length === 1;
const MODE_LABEL = { normal: "NORMAL", zen: "ZEN", sprint: "SPRINT" };
const MODE_HINT = { normal: "", zen: "No clock, no losing: shuffle as often as you like, free. A pair that would leave the board impossible is not taken.", sprint: "The smallest layout in 2 minutes." };
const layoutLabel = (id) => LAYOUTS[id]?.label ?? id;
const shufflesLeft = () => (board ? (allowed() === ANY ? Infinity : Math.max(0, allowed() - board.used)) : 0);

// --------------------------------------------------------------- the board

/**
 * This race's board as saved on this phone (`current`), so a reload mid-race
 * picks up where it was: the tiles taken, the faces after any shuffle, the
 * shuffles used, the clock (still running while the frame reloaded) and what
 * is left of a lock. Keyed by the race's own id (the host draws one per
 * deal, so another party's race on today's deal never matches), and
 * dropped after SAVED_MS whatever it says.
 */
const boardKey = () => `${state.race}:${state.deal?.layout}:${state.deal?.faces}`;
const SAVED_MS = 60 * 60_000;
const bits = (text, n) => (typeof text === "string" && text.length === n ? Uint8Array.from(text, (ch) => (ch === "1" ? 1 : 0)) : null);

function openBoard() {
	const g = geometry(state.deal.layout);
	// A layout played or picked anywhere (solo or at a table, host or guest) is never locked afterwards.
	const used = AM.markUsed(ladder, [state.deal.layout, state.layout].filter((l) => LAYOUTS[l]));
	if (used !== ladder) {
		ladder = used;
		store.set("ladder", ladder);
	}
	const saved = store.get("current");
	const fresh = Number.isFinite(saved?.savedAt) && Date.now() - saved.savedAt < SAVED_MS;
	const resume = state.race && saved?.key === boardKey() && fresh ? saved : null;
	if (saved && !resume) store.set("current", null);
	const away = resume ? Math.max(0, Date.now() - (resume.savedAt ?? Date.now())) : 0;
	board = {
		match: state.match,
		g,
		present: (resume && bits(resume.present, g.N)) || new Uint8Array(g.N).fill(1),
		faces: resume && typeof resume.faces === "string" && resume.faces.length === g.N ? resume.faces : state.deal.faces,
		used: resume?.used | 0,
		stuck: !!resume?.stuck,
		why: typeof resume?.why === "string" ? resume.why : null,
		startedAt: now() - (resume ? (resume.elapsed ?? 0) + away : 0),
		doneMs: Number.isFinite(resume?.doneMs) ? resume.doneMs : null,
		lockUntil: resume ? now() + Math.max(0, (resume.lockLeft ?? 0) - away) : 0,
	};
	sel = -1;
	cur = firstFree();
	build();
	fit();
}

const elapsed = () => (board ? board.doneMs ?? now() - board.startedAt : 0);
const cleared = () => (board ? board.g.N - board.present.reduce((a, b) => a + b, 0) : 0);
const locked = () => !!board && board.lockUntil > now();
const out = () => !!board && (board.stuck || !!state.out?.[me()] || !!state.left?.[me()]);
const canAct = () => !!board && playing() && state.phase === "play" && board.doneMs == null && !out() && !locked() && !board.timedOut;
const free = (i) => !!board && isFree(board.g, board.present, i);
const openPairs = () => (board ? matches(board.g, board.present, board.faces).length : 0);
const firstFree = () => {
	if (!board) return -1;
	for (let i = board.g.N - 1; i >= 0; i--) if (free(i)) return i;
	return -1;
};

/** Keep this race's board on the phone (see boardKey), on every pair and shuffle. */
function save() {
	if (!board || !playing() || state.phase !== "play") return;
	store.set("current", {
		key: boardKey(),
		present: Array.from(board.present).join(""),
		faces: board.faces,
		used: board.used,
		stuck: board.stuck,
		why: board.why ?? null,
		elapsed: Math.round(elapsed()),
		lockLeft: Math.max(0, Math.round(board.lockUntil - now())),
		doneMs: board.doneMs == null ? null : Math.round(board.doneMs),
		savedAt: Date.now(),
	});
}

let reportedAt = -Infinity;
/** Tell the host how far I have got; finishing is just "all of them". */
function report() {
	if (!board || !playing() || state.phase !== "play") return;
	const c = cleared();
	const done = c === state.toClear;
	if (done && board.doneMs == null) board.doneMs = elapsed();
	reportedAt = now();
	arcade.act({ progress: { match: state.match, cleared: c, shuffles: board.used, stuck: board.stuck && !done, ms: done ? Math.round(board.doneMs) : null } });
}
/**
 * Report again when the host's view is behind this phone (a report lost to
 * a dropped link, a new host, a reload): more cleared, more shuffles, done
 * or stuck here but not there. At most once a second while one may be in
 * flight.
 */
function catchUp() {
	if (!board || !playing() || state.phase !== "play" || now() - reportedAt < 1000) return;
	const self = me();
	if (state.left?.[self]) return;
	const behind = cleared() > (state.progress?.[self] ?? 0) || board.used > (state.used?.[self] ?? 0) || (board.stuck && !state.out?.[self]) || board.doneMs != null;
	if (behind) report();
}

/** Why what is left can never be cleared (no shuffle helps), or null. */
function deadEnd() {
	const { g, present } = board;
	if (canClear(g, present)) return null;
	const left = [];
	for (let i = 0; i < g.N; i++) if (present[i]) left.push(i);
	return left.length === 2 ? "These can't be matched: the last pair is stacked, one on the other." : "What is left is stacked so that no order can clear it.";
}

/** After a pair or a shuffle: cleared, or nothing left to take. */
function afterMove() {
	if (cleared() === state.toClear) {
		board.doneMs = elapsed();
		feel.win();
		feel.buzz(40);
		return;
	}
	if (openPairs() > 0) return;
	const dead = deadEnd();
	if (dead) {
		// No shuffle can save it: stuck at once, however many are left.
		board.stuck = true;
		board.why = dead;
		say(dead, 6000);
		feel.crash();
		feel.buzz(60);
		return;
	}
	if (shufflesLeft() > 0) {
		say("No pairs open. SHUFFLE to deal what is left again (+15 s).", 4000);
		feel.tap();
		return;
	}
	board.stuck = true;
	feel.crash();
	feel.buzz(60);
}

/** Take tiles a and b (both free, the same face). `from`: a dragged copy already in the air. */
function take(a, b, from = null) {
	if (!canAct() || !canMatch(board.g, board.present, board.faces, a, b)) return false;
	if (zenMode()) {
		// Zen never fails: a pair that would leave a board nothing can clear stays.
		const after = Uint8Array.from(board.present);
		after[a] = 0;
		after[b] = 0;
		if (!canClear(board.g, after)) {
			nudge(a);
			nudge(b);
			sel = -1;
			say("Not that pair: it would leave the board impossible. Try another.");
			render();
			return false;
		}
	}
	flyAway([a, b], from);
	board.present[a] = 0;
	board.present[b] = 0;
	sel = -1;
	if (cur === a || cur === b || !free(cur)) cur = keys ? nearestFree(cur) : cur;
	feel.place(0.7);
	setTimeout(() => feel.pop(0.8), 70);
	feel.buzz(12);
	afterMove();
	report();
	save();
	render();
	return true;
}

/** A tap (or Enter) on tile i: pick it up, put it down, or take it with the one held. */
function tapTile(i) {
	if (!canAct() || i < 0 || !board.present[i]) return;
	if (!free(i)) {
		nudge(i);
		feel.tap();
		const above = board.g.above[i].some((j) => board.present[j]);
		say(above ? "Something is on top of that one." : "Blocked on both sides: a free tile has its left or right side open.");
		return;
	}
	if (sel === i) {
		sel = -1;
		feel.tap();
		render();
		return;
	}
	if (sel >= 0 && board.faces[sel] === board.faces[i]) {
		take(sel, i);
		return;
	}
	if (sel >= 0) nudge(sel);
	sel = i;
	feel.tap();
	feel.buzz(5);
	render();
}

function doShuffle() {
	if (!canAct() || shufflesLeft() <= 0 || cleared() === state.toClear) return;
	board.faces = reshuffle(board.g, board.present, board.faces, shuffleKey(state.deal, me(), board.used + 1));
	board.used++;
	board.lockUntil = zenMode() ? 0 : now() + SHUFFLE_MS;
	sel = -1;
	feel.splash();
	feel.buzz(30);
	shuffleMotion();
	afterMove();
	report();
	save();
	render();
}
shuffleBtn.addEventListener("click", doShuffle);

/** The host deals. `how`: "daily" or "new". A solo player's layout is the hardest open one at or below the pick; a table may pick any. */
function startDeal(how) {
	if (!isHost()) return;
	if (alone()) {
		const open = AM.clampTier(ladder, LAYOUT_IDS, state.layout);
		if (open !== state.layout) arcade.act({ layout: open });
	}
	arcade.act({ start: how });
}

/** A sprint's clock: out of time, this phone says so and the host, on its own clock, agrees (said each second until it does). */
function checkClock() {
	if (!board || !sprintMode() || state.phase !== "play" || board.doneMs != null || elapsed() < state.limit) return;
	const first = !board.timedOut;
	board.timedOut = true;
	if (playing()) arcade.act({ timeout: state.match });
	if (first) render();
}

let lastMatch = 0;
/** Whatever just changed in `state`, catch the board and the screen up. */
function onState() {
	// The board waits for this phone's storage: a saved race may be in it.
	if (!storageReady) return;
	if (state.phase !== "setup" && state.deal && board?.match !== state.match) {
		openBoard();
		report();
	}
	catchUp();
	if (state.phase === "setup") board = null;
	if (state.phase === "over") finish();
	if (state.phase === "play" && isHost() && (storage.layout !== state.layout || storage.shuffles !== state.shuffles || storage.mode !== state.pick)) {
		// The choices played, remembered on the host's device for its next first game.
		// (The layout picked, not a sprint's own: a sprint plays the smallest.)
		if (state.mode !== "sprint") store.set("layout", state.layout);
		if (state.mode !== "zen") store.set("shuffles", state.shuffles);
		store.set("mode", state.pick);
	}
	if (state.match !== lastMatch) {
		lastMatch = state.match;
		choosingNext = false;
	}
	render();
	settle();
}

// ------------------------------------------------------------------ the end
//
// The platform draws the end card (the winner, the standings with the
// head-to-head line under them, PLAY AGAIN for the host). Under it, SEE THE
// BOARD shows this phone's board as it was left, and the host's "Next game:
// … · CHANGE".

function finish() {
	const self = me();
	if (finishedMatch === state.match) return;
	finishedMatch = state.match;
	sel = -1;
	// The race is over: its saved board goes (a reload now opens nothing).
	if (store.get("current")) store.set("current", null);
	const mine = state.times[self] ?? (board?.doneMs != null ? Math.round(board.doneMs) : null);
	if (state.winner === self && mine != null) {
		// Any solve, in any mode, counts towards the next layout.
		ladder = AM.recordSolve(ladder, state.layout);
		store.set("ladder", ladder);
		if (state.mode === "normal" && !(best[state.layout] <= mine)) {
			best = { ...best, [state.layout]: mine };
			store.set("best", best);
		}
		if (state.daily) {
			const key = `${state.daily}:${state.layout}`;
			// Kept to the last few weeks, so storage does not grow forever.
			const kept = Object.entries(dailyDone).sort(([a], [b]) => b.localeCompare(a)).slice(0, 59);
			dailyDone = Object.fromEntries([[key, Math.min(dailyDone[key] ?? Infinity, mine)], ...kept]);
			store.set("daily", dailyDone);
		}
	}
}

// ------------------------------------------------------------- next game
//
// Lokesh, 2026-11-23 (the setup only the first time): at the end the host's
// phone says what PLAY AGAIN will deal — "Next game: Pond · new deal · 3
// shuffles · CHANGE" — and CHANGE picks it. The pick goes to the host's own
// rules (the platform takes no moves after the end; the host's rules are the
// live ones) and to this device, for its next first game.

let choosingNext = false;
let lastNext = "";
const shuffleWords = (n) => (n === 0 ? "no shuffles" : n === ANY ? "any shuffles" : n === 1 ? "1 shuffle" : `${n} shuffles`);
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
	store.set("layout", n.layout);
	store.set("shuffles", n.shuffles);
	store.set("mode", n.mode);
	renderNext();
}
function renderNext() {
	const n = nextGame();
	if (!n) choosingNext = false;
	const key = JSON.stringify([n, choosingNext, best, ladder]);
	if (key === lastNext) return;
	lastNext = key;
	nextEl.hidden = !n;
	if (!n) return void nextEl.replaceChildren();
	const change = el("button", "neon-btn tt-next-change", choosingNext ? "DONE" : "CHANGE");
	change.type = "button";
	change.setAttribute("aria-label", choosingNext ? "Done choosing the next game" : "Change the next game's layout, shuffles or deal");
	change.onclick = () => {
		choosingNext = !choosingNext;
		renderNext();
		render();
	};
	const what = el("span");
	what.append(document.createTextNode("Next game: "), el("b", null, n.deal === "daily"
		? `${LAYOUTS[n.layout].label} · today's deal (normal) · ${shuffleWords(n.shuffles)}`
		: `${n.mode === "sprint" ? "Pond sprint" : LAYOUTS[n.layout].label} · ${n.mode === "zen" ? "zen" : "new deal"} · ${n.mode === "zen" ? "free shuffles" : shuffleWords(n.shuffles)}`));
	const line = el("div", "tt-next-line");
	line.append(what, change);
	if (!choosingNext) return void nextEl.replaceChildren(line);
	nextEl.replaceChildren(line, ...optionRows(n, pickNext, { withDeal: true }));
}

/** The choices, as rows of buttons; `pick(change)` sends one. Disabled: a guest watching the host set up. */
function optionRows(o, pick, { withDeal = false, disabled = false } = {}) {
	const row = (label, key, list, current) => {
		const box = el("div", "tt-opt");
		box.setAttribute("aria-label", label);
		const group = el("div");
		group.style.setProperty("--n", String(list.length));
		group.setAttribute("role", "group");
		group.setAttribute("aria-label", label);
		for (const [value, text, small, lock] of list) {
			const b = el("button", (value === current && !lock ? "on" : "") + (lock ? " locked" : ""));
			b.type = "button";
			b.dataset[key] = String(value);
			b.setAttribute("aria-pressed", String(value === current && !lock));
			b.disabled = disabled;
			b.append(el("span", null, `${lock ? "🔒 " : ""}${text}`));
			if (lock) {
				b.append(el("small", "am-lock", AM.lockText(lock, layoutLabel)), AM.meter(lock.have, lock.need));
				b.setAttribute("aria-disabled", "true");
			} else if (small) b.append(el("small", null, small));
			b.addEventListener("click", () => (lock ? say(AM.lockText(lock, layoutLabel)) : pick({ [key]: value })));
			group.append(b);
		}
		box.append(el("span", null, label), group);
		return box;
	};
	// A solo player climbs: a layout opens after three solves of the one before. A table may pick any.
	const locks = !disabled && alone() ? AM.status(ladder, LAYOUT_IDS) : null;
	const layouts = LAYOUT_IDS.map((id) => {
		const l = locks?.find((x) => x.tier === id);
		return [id, LAYOUTS[id].label.toUpperCase(), `${geometry(id).N} tiles${best[id] ? ` · ${clock(best[id])}` : ""}`, l && !l.open ? l : null];
	});
	const mode = o.mode ?? "normal";
	const rows = [];
	// The modifiers; zen only alone. Sprint deals the smallest layout, zen's shuffles are free: neither has the row.
	const offered = AM.offeredFor(AM.MODES.filter((m) => m !== "hard"), players().length);
	rows.push(row("MODE", "mode", offered.map((m) => [m, MODE_LABEL[m]]), mode));
	if (MODE_HINT[mode] && (mode !== "zen" || alone())) rows.push(el("div", "tt-hint", MODE_HINT[mode]));
	if (mode !== "sprint") rows.push(row("LAYOUT", "layout", layouts, o.layout));
	if (mode !== "zen") rows.push(row("SHUFFLES", "shuffles", SHUFFLES.map((n) => [n, n === 0 ? "NONE" : n === ANY ? "ANY" : String(n)]), o.shuffles));
	if (withDeal) rows.push(row("DEAL", "deal", [["new", "NEW DEAL"], ["daily", "TODAY'S"]], o.deal));
	return rows;
}

// --------------------------------------------------------------- the screens

let lastSetup = "";
function renderSetup() {
	const key = JSON.stringify([state.phase, state.layout, state.shuffles, state.mode, ladder, isHost(), arcade.party?.host, players().length, best, dailyDone]);
	if (key === lastSetup) return;
	lastSetup = key;
	setupEl.replaceChildren();
	if (state.phase !== "setup") return;
	setupEl.append(el("h2", null, "TILE TRAIL"));
	const many = players().length > 1;
	if (!isHost()) {
		const host = nameOf(arcade.party?.host);
		setupEl.append(el("div", "tt-hint", `${host} is setting up the game. Everybody gets the same deal; first to clear it wins.`));
		setupEl.append(...optionRows(state, () => {}, { disabled: true }));
		return;
	}
	setupEl.append(el("div", "tt-hint", many
		? "Everybody gets the same deal. Match free tiles in pairs; first to clear the board wins."
		: "Match free tiles in pairs until the board is clear. A free tile has nothing on top and its left or right side open."));
	setupEl.append(...optionRows(state, (change) => arcade.act(change)));
	const go = el("div", "tt-go");
	const key2 = `${today()}:${state.layout}`;
	const daily = el("button", "neon-btn neon-btn--accent", dailyDone[key2] ? `TODAY'S DEAL · DONE IN ${clock(dailyDone[key2])}` : state.mode === "normal" ? "TODAY'S DEAL" : "TODAY'S DEAL · NORMAL");
	daily.type = "button";
	daily.dataset.start = "daily";
	daily.addEventListener("click", () => startDeal("daily"));
	const fresh = el("button", "neon-btn", "NEW DEAL");
	fresh.type = "button";
	fresh.dataset.start = "new";
	fresh.addEventListener("click", () => startDeal("new"));
	go.append(daily, fresh);
	setupEl.append(go);
	// The escape hatch for the impatient: open every layout.
	if (alone() && (ladder.all || AM.status(ladder, LAYOUT_IDS).some((l) => !l.open))) {
		const all = el("button", "am-all", ladder.all ? "Lock layouts again" : "Unlock all layouts");
		all.type = "button";
		all.dataset.unlockAll = "1";
		all.addEventListener("click", () => {
			ladder = AM.setAll(ladder, !ladder.all);
			store.set("ladder", ladder);
			lastSetup = "";
			render();
		});
		setupEl.append(all);
	}
}

function renderRace() {
	const ids = players();
	if (ids.length < 2 || state.phase === "setup" || choosingNext) return void raceEl.replaceChildren();
	const self = me();
	const total = state.toClear || 1;
	raceEl.replaceChildren(
		...[self, ...ids.filter((x) => x !== self)].filter((id) => ids.includes(id)).map((id) => {
			const left = !!state.left?.[id];
			const stuck = !!state.out?.[id];
			const r = el("div", "tt-racer" + (id === self ? " me" : "") + (left || stuck ? " out" : ""));
			const done = state.progress[id] ?? 0;
			r.append(el("span", null, `${id === self ? "You" : nameOf(id)} ${left ? "LEFT" : stuck ? "STUCK" : `${Math.round((done / total) * 100)}%`}`));
			const bar = el("div", "tt-bar");
			const i = el("i");
			i.style.width = `${(done / total) * 100}%`;
			bar.append(i);
			r.append(bar);
			return r;
		}),
	);
}

let lastHud = "";
function renderHud() {
	let left = "";
	let right = "";
	let mid = "";
	hud.classList.toggle("idle", state.phase === "setup" || !board);
	if (state.phase === "setup" || !board) mid = "SETUP";
	else {
		left = String((board.g.N - cleared()) / 2).padStart(2, "0");
		// Zen shows no clock; a sprint counts down.
		right = zenMode() ? "" : sprintMode() ? clock(Math.max(0, state.limit - elapsed())) : clock(elapsed());
		mid = `${LAYOUTS[state.layout]?.label ?? ""}${state.daily ? " · DAILY" : ""}${state.mode !== "normal" ? ` · ${MODE_LABEL[state.mode]}` : ""}`;
	}
	const key = `${left}|${mid}|${right}`;
	if (key === lastHud) return;
	lastHud = key;
	pairsEl.replaceChildren(el("span", null, "PAIRS"), el("b", null, left || "--"));
	titleEl.replaceChildren(el("strong", null, "TILE TRAIL"), document.createTextNode(mid));
	clockEl.replaceChildren(el("span", null, zenMode() ? "" : sprintMode() ? "LEFT" : "TIME"), el("b", null, zenMode() && board ? "" : right || "-:--"));
}

function renderLock() {
	const left = board ? board.lockUntil - now() : 0;
	const on = left > 0 && state.phase === "play";
	if (lock.hidden === on) lock.hidden = !on;
	if (!on) return;
	const s = String(Math.ceil(left / 1000));
	if (lockNum.textContent !== s) lockNum.textContent = s;
	lockBar.style.transform = `scaleX(${Math.max(0, Math.min(1, left / SHUFFLE_MS))})`;
}

let lastTools = "";
function renderTools() {
	const show = state.phase === "play" && !!board && playing() && allowed() > 0 && board.doneMs == null && !out();
	const left = shufflesLeft();
	const urge = show && !locked() && openPairs() === 0 && left > 0;
	const key = `${show}|${left}|${urge}|${locked()}`;
	if (key === lastTools) return;
	lastTools = key;
	tools.style.visibility = show ? "visible" : "hidden";
	shuffleBtn.disabled = !show || left <= 0 || locked();
	shuffleBtn.classList.toggle("urge", urge);
	shuffleBtn.replaceChildren(el("span", null, "SHUFFLE"), el("small", null, zenMode() ? "free" : `${left === Infinity ? "any" : left} left · +15 s`));
	shuffleBtn.setAttribute("aria-label", `Shuffle the tiles left (${left === Infinity ? "any number" : left} left; the board locks 15 seconds)`);
}

function renderMsg() {
	let text = "";
	if (state.phase === "play" && board) {
		const n = openPairs();
		text = !playing() ? "Watching the race."
			: board.doneMs != null ? "Cleared!"
			: state.left?.[me()] ? "You left this race."
			: out() ? (board.why ?? (players().length > 1 ? "Stuck: no pairs and no shuffles left. The race goes on." : "Stuck: no pairs and no shuffles left."))
			: locked() ? "Shuffling: the tiles are dealt again."
			: board.timedOut ? "Time's up."
			: n === 0 ? (shufflesLeft() > 0 ? `No pairs open. SHUFFLE${zenMode() ? "" : " (+15 s)"}.` : "No pairs open.")
			: sel >= 0 ? `Now its twin: another ${SYMBOLS[TR.faceIndex(board.faces[sel])]?.name ?? "one"}.`
			: `${n} ${n === 1 ? "pair" : "pairs"} open. Tap two free tiles alike, or drag one onto its twin.`;
	} else if (state.phase === "over" && board) {
		const b = best[state.layout];
		text = `${LAYOUTS[state.layout]?.label}${state.daily ? " · today's deal" : ""}${b ? ` · your best ${clock(b)}` : ""}`;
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
	bay.hidden = setup || !board || (state.phase === "over" && choosingNext);
	setupEl.hidden = !setup;
	boardEl.classList.toggle("over", state.phase !== "play");
	renderSetup();
	renderRace();
	renderNext();
	renderHud();
	renderTiles();
	renderLock();
	renderTools();
	renderMsg();
}

// -------------------------------------------------------------- the tiles

let tiles = [];
let shown = [];
let tw = 48; // a tile's width and height, in px
let th = 56;

function build() {
	const { g } = board;
	const frag = document.createDocumentFragment();
	tiles = g.t.map((t, i) => {
		const c = el("div", "tl");
		c.dataset.i = String(i);
		c.style.setProperty("--z", String(t.z));
		c.style.zIndex = String(t.z * 100 + t.y + 1);
		c.append(el("span", "tl-g"));
		frag.append(c);
		return c;
	});
	shown = Array(g.N).fill(null);
	boardEl.replaceChildren(frag);
}

/** Size the tiles to the room there is: as wide as fits, a little taller than wide where the height allows. */
function fit() {
	if (!board || bay.hidden) return;
	const w = bay.clientWidth - 12;
	const h = bay.clientHeight - 14;
	if (w <= 0 || h <= 0) return;
	const cols = board.g.w2 / 2;
	const rows = board.g.h2 / 2;
	let nw = Math.min(w / cols, 76);
	let nh = nw * 1.2;
	if (rows * nh > h) nh = h / rows;
	if (nh < nw) nw = nh;
	tw = Math.floor(nw);
	th = Math.floor(nh);
	boardEl.style.width = `${cols * tw}px`;
	boardEl.style.height = `${rows * th}px`;
	boardEl.style.setProperty("--tw", `${tw}px`);
	board.g.t.forEach((t, i) => {
		const c = tiles[i];
		c.style.left = `${(t.x / 2) * tw}px`;
		c.style.top = `${(t.y / 2) * th}px`;
		c.style.width = `${tw}px`;
		c.style.height = `${th}px`;
	});
}

/** Every tile as it should look now; only the ones that changed are touched. */
function renderTiles() {
	if (!board || !tiles.length) return;
	const { g, present, faces } = board;
	const live = state.phase === "play" && canAct();
	for (let i = 0; i < g.N; i++) {
		const on = !!present[i];
		const isFreeNow = on && free(i);
		const sym = SYMBOLS[TR.faceIndex(faces[i])];
		let cls = `tl s${sym?.suit ?? 0}`;
		if (!on) cls += " gone";
		else if (isFreeNow && live) cls += " free";
		else if (!isFreeNow) cls += " blocked";
		if (i === sel && on) cls += " sel";
		if (i === cur && keys && on) cls += " cur";
		if (i === dragTarget) cls += " target";
		if (drag?.i === i) cls += " src";
		const c = tiles[i];
		if (c.classList.contains("nudge")) cls += " nudge";
		const label = on ? `${sym?.name ?? "tile"}, ${isFreeNow ? "free" : "blocked"}${i === sel ? ", picked up" : ""}` : "";
		const was = shown[i];
		if (was?.cls !== cls) {
			c.className = cls;
			c.style.display = on ? "" : "none";
			if (isFreeNow && live) c.setAttribute("role", "button");
			else c.removeAttribute("role");
		}
		if (was?.glyph !== sym?.glyph) c.firstChild.textContent = sym?.glyph ?? "";
		if (was?.label !== label) c.setAttribute("aria-label", label);
		shown[i] = { cls, glyph: sym?.glyph, label };
	}
}

// ------------------------------------------------------------ feel: motion
//
// Lokesh, 2026-12-06: "make all interactions feel real". A pair taken lifts
// off the board and slides away, each tile on a path of its own (a different
// direction, spin and speed every time); a dragged tile rides the finger with
// a tilt from its speed and springs back when it is let go anywhere but its
// twin; a shuffle turns every tile over at its own moment. Under
// prefers-reduced-motion nothing moves (the sound and buzz stay).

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

const rnd = (a, b) => a + Math.random() * (b - a);

/** A copy of tile i in the air, at its place on the screen. */
function copyOf(i) {
	const src = tiles[i];
	const box = src.getBoundingClientRect();
	const c = src.cloneNode(true);
	c.classList.remove("sel", "cur", "target", "src", "nudge", "free", "blocked");
	c.removeAttribute("role");
	c.removeAttribute("aria-label");
	Object.assign(c.style, { position: "fixed", left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, zIndex: "1", display: "" });
	c.style.setProperty("--tw", `${tw}px`);
	fx.append(c);
	return { c, box };
}

function flyAway(pair, from) {
	if (reduced()) {
		from?.c.remove();
		return;
	}
	const boxes = pair.map((i) => tiles[i].getBoundingClientRect());
	const mx = (boxes[0].left + boxes[1].left) / 2;
	const my = (boxes[0].top + boxes[1].top) / 2;
	// The pair heads off together, roughly away from the board's middle, each on its own curve.
	const b = boardEl.getBoundingClientRect();
	const base = Math.atan2(my - (b.top + b.height / 2), mx - (b.left + b.width / 2) || 0.01) + rnd(-0.7, 0.7);
	let longest = 0;
	pair.forEach((i, k) => {
		const { c, box } = from && from.i === i ? { c: from.c, box: from.c.getBoundingClientRect() } : copyOf(i);
		const a = base + rnd(-0.35, 0.35);
		const dist = rnd(260, 520);
		const lift = rnd(8, 16);
		const meet = (k ? -1 : 1) * Math.min(18, Math.abs(boxes[0].left - boxes[1].left) / 4);
		const spin = rnd(-70, 70);
		const dur = rnd(520, 820);
		longest = Math.max(longest, dur);
		const x0 = box.left - parseFloat(c.style.left);
		const y0 = box.top - parseFloat(c.style.top);
		c.animate(
			[
				{ transform: `translate(${x0}px, ${y0}px)`, opacity: 1 },
				{ transform: `translate(${x0 + meet}px, ${y0 - lift}px) scale(1.1) rotate(${(spin / 8).toFixed(1)}deg)`, opacity: 1, offset: 0.22 },
				{ transform: `translate(${x0 + meet + Math.cos(a) * dist}px, ${y0 - lift + Math.sin(a) * dist}px) scale(0.8) rotate(${spin}deg)`, opacity: 0 },
			],
			{ duration: dur, easing: "cubic-bezier(0.3, 0.1, 0.4, 1)", fill: "forwards" },
		).onfinish = () => c.remove();
	});
	busy(longest);
}

function nudge(i) {
	const c = tiles[i];
	if (!c || reduced()) return;
	c.classList.remove("nudge");
	void c.offsetWidth;
	c.classList.add("nudge");
	setTimeout(() => {
		c.classList.remove("nudge");
		if (shown[i]) shown[i].cls = "";
		renderTiles();
	}, 280);
}

function shuffleMotion() {
	if (reduced() || !board) return;
	let longest = 0;
	board.g.t.forEach((t, i) => {
		if (!board.present[i]) return;
		const delay = rnd(0, 380);
		const dur = rnd(420, 620);
		longest = Math.max(longest, delay + dur);
		tiles[i].animate(
			[{ transform: "none" }, { transform: `translateY(${-rnd(6, 14).toFixed(0)}px) rotateY(90deg) rotate(${rnd(-8, 8).toFixed(1)}deg)` }, { transform: "none" }],
			{ duration: dur, delay, easing: "ease-in-out" },
		);
	});
	busy(longest);
}

// ------------------------------------------------------------------ the input
//
// One pointer down on a tile: let go without moving and it is a tap; moved
// past SLOP (on a free tile) it is picked up and rides the finger, its twin
// ringed when it is under it. Let go on the twin and the pair is taken;
// anywhere else, it springs back.

const SLOP = { touch: 10, pen: 6, mouse: 5 };
let press = null; // { id, i, x0, y0, type }
let drag = null; // { i, c, box, x0, y0, lx, lt }
let dragTarget = -1;

const tileAt = (target) => {
	const c = target?.closest?.(".tl");
	return c && boardEl.contains(c) ? Number(c.dataset.i) : -1;
};

boardEl.addEventListener("contextmenu", (e) => e.preventDefault());
boardEl.addEventListener("pointerdown", (e) => {
	keys = false;
	if (press || e.button > 0) return;
	const i = tileAt(e.target);
	if (i < 0) return;
	press = { id: e.pointerId, i, x0: e.clientX, y0: e.clientY, type: e.pointerType };
	try {
		boardEl.setPointerCapture(e.pointerId);
	} catch {}
});
boardEl.addEventListener("pointermove", (e) => {
	if (!press || press.id !== e.pointerId) return;
	if (!drag) {
		if (Math.hypot(e.clientX - press.x0, e.clientY - press.y0) <= (SLOP[press.type] ?? 8)) return;
		if (!canAct() || !free(press.i)) return;
		const { c, box } = copyOf(press.i);
		c.classList.add("sel");
		drag = { i: press.i, c, box, x0: press.x0, y0: press.y0, lx: e.clientX, lt: now(), tilt: 0 };
		sel = press.i;
		feel.tap();
		render();
	}
	const dx = e.clientX - drag.x0;
	const dy = e.clientY - drag.y0;
	const v = (e.clientX - drag.lx) / Math.max(8, now() - drag.lt);
	drag.lx = e.clientX;
	drag.lt = now();
	drag.tilt = reduced() ? 0 : Math.max(-14, Math.min(14, drag.tilt * 0.6 + v * 6));
	drag.c.style.transform = `translate(${dx}px, ${dy - 6}px) rotate(${drag.tilt.toFixed(1)}deg) scale(1.08)`;
	const under = tileAt(document.elementFromPoint(e.clientX, e.clientY));
	const t = under >= 0 && under !== drag.i && canMatch(board.g, board.present, board.faces, drag.i, under) ? under : -1;
	if (t !== dragTarget) {
		dragTarget = t;
		if (t >= 0) feel.tap();
		renderTiles();
	}
});
function lift(e, cancelled) {
	if (!press || press.id !== e.pointerId) return;
	const p = press;
	press = null;
	if (!drag) {
		if (!cancelled) tapTile(p.i);
		return;
	}
	const d = drag;
	const t = dragTarget;
	drag = null;
	dragTarget = -1;
	if (!cancelled && t >= 0 && take(d.i, t, { i: d.i, c: d.c })) return;
	// Back where it came from, with a little overshoot.
	sel = -1;
	if (reduced()) d.c.remove();
	else {
		const from = d.c.style.transform;
		d.c.animate([{ transform: from }, { transform: `translate(0, 0) scale(1.02) rotate(${(-d.tilt / 3).toFixed(1)}deg)`, offset: 0.75 }, { transform: "none" }], {
			duration: rnd(220, 320),
			easing: "cubic-bezier(0.3, 1.3, 0.5, 1)",
		}).onfinish = () => d.c.remove();
	}
	feel.tap();
	render();
}
boardEl.addEventListener("pointerup", (e) => lift(e, false));
boardEl.addEventListener("pointercancel", (e) => lift(e, true));

/** The nearest free tile to tile `from` (any free one when `from` is gone). */
function nearestFree(from, dir = null) {
	if (!board) return -1;
	const { g } = board;
	const at = (i) => ({ x: g.t[i].x + 1, y: g.t[i].y + 1 });
	const o = from >= 0 ? at(from) : { x: g.w2 / 2, y: g.h2 / 2 };
	let bestI = -1;
	let bestD = Infinity;
	for (let i = 0; i < g.N; i++) {
		if (i === from || !free(i)) continue;
		const p = at(i);
		const dx = p.x - o.x;
		const dy = p.y - o.y;
		if (dir === "left" && !(dx < 0 && Math.abs(dy) <= -dx * 1.5)) continue;
		if (dir === "right" && !(dx > 0 && Math.abs(dy) <= dx * 1.5)) continue;
		if (dir === "up" && !(dy < 0 && Math.abs(dx) <= -dy * 1.5)) continue;
		if (dir === "down" && !(dy > 0 && Math.abs(dx) <= dy * 1.5)) continue;
		const dist = Math.hypot(dx, dy * 1.3) - g.t[i].z * 0.01;
		if (dist < bestD) {
			bestD = dist;
			bestI = i;
		}
	}
	return bestI < 0 ? from : bestI;
}

/** The free tiles in reading order (row by row, left to right, the higher first): ← and → walk them, so every one is in reach. */
function stepFree(from, by) {
	const { g } = board;
	const list = [];
	for (let i = 0; i < g.N; i++) if (free(i)) list.push(i);
	if (!list.length) return from;
	list.sort((a, b) => g.t[a].y - g.t[b].y || g.t[a].x - g.t[b].x || g.t[b].z - g.t[a].z);
	const at = list.indexOf(from);
	if (at < 0) return list[0];
	return list[(at + by + list.length) % list.length];
}

addEventListener("keydown", (e) => {
	if (state.phase !== "play" || !board) return;
	const move = (dir) => {
		keys = true;
		if (!free(cur)) cur = nearestFree(-1);
		else if (dir === "left" || dir === "right") cur = stepFree(cur, dir === "right" ? 1 : -1);
		else cur = nearestFree(cur, dir);
		render();
	};
	if (e.key === "ArrowUp") move("up");
	else if (e.key === "ArrowDown") move("down");
	else if (e.key === "ArrowLeft") move("left");
	else if (e.key === "ArrowRight") move("right");
	else if (e.key === "Enter" || e.key === " ") {
		keys = true;
		if (!free(cur)) cur = nearestFree(-1);
		tapTile(cur);
		if (!free(cur)) cur = nearestFree(cur);
		render();
	} else if (e.key === "s" || e.key === "S") doShuffle();
	else if (e.key === "Escape") {
		sel = -1;
		render();
	} else return;
	e.preventDefault();
});

// ----------------------------------------------------------------------- boot

arcade.on("view", ({ state: next }) => {
	state = next;
	onState();
});
// The host may change (the setup is the host's), and names with it.
arcade.on("roster", () => {
	lastSetup = "";
	// A new host may have missed the last report.
	reportedAt = -Infinity;
	catchUp();
	render();
});
arcade.on("rejected", (m) => m?.reason && say(m.reason));
addEventListener("resize", () => fit());
new ResizeObserver(() => fit()).observe(bay);
setInterval(() => {
	if (state.phase !== "play" || !board) return;
	const wasLocked = !lock.hidden;
	checkClock();
	renderHud();
	renderLock();
	catchUp();
	if (wasLocked && lock.hidden) {
		feel.tap();
		render();
	} else if (sayUntil && sayUntil <= now()) {
		sayUntil = 0;
		renderMsg();
	}
}, 200);

let storageReady = false;
arcade.init.then((init) => {
	storage = init.storage ?? {};
	best = store.get("best") ?? {};
	dailyDone = store.get("daily") ?? {};
	// Nothing a player used before layouts were locked ever locks: any history with a layout keeps it (and every one below it) open.
	ladder = AM.readLadder(store.get("ladder"));
	const was = ladder;
	ladder = AM.markUsed(ladder, [...Object.keys(best), ...Object.keys(dailyDone).map((k) => k.split(":")[1]), store.get("layout"), String(store.get("current")?.key ?? "").split(":")[1]].filter((l) => LAYOUTS[l]));
	if (ladder !== was) store.set("ladder", ladder);
	storageReady = true;
	onState();
});

/** For the tests: the race as this phone sees it, and its own board. */
arcade.debug = () => ({
	phase: state.phase,
	match: state.match,
	race: state.race,
	layout: state.layout,
	shuffles: state.shuffles,
	daily: state.daily,
	deal: state.deal,
	toClear: state.toClear,
	progress: { ...state.progress },
	used: { ...state.used },
	out: { ...state.out },
	left: { ...state.left },
	times: { ...state.times },
	winner: state.winner,
	players: [...state.players],
	you: me(),
	board: board
		? { present: Array.from(board.present).join(""), faces: board.faces, cleared: cleared(), used: board.used, stuck: board.stuck, done: board.doneMs != null, elapsed: Math.round(elapsed()), lockedMs: Math.max(0, Math.round(board.lockUntil - now())), open: openPairs() }
		: null,
	sel,
	cur,
	tw,
	th,
});
