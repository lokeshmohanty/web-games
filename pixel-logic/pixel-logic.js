// pixel-logic/pixel-logic.js — Pixel Logic, a picture-logic (nonogram) race. An SDK v2 managed game.
//
// Alone it is a puzzle against the clock: one picture, a timer, a best time
// per size. With friends (or bots) everybody gets **the same puzzle**, and
// the first to fill the whole picture wins, watching each other's progress
// fill up as they go.
//
// The rules are pixel-logic-rules.js `race()`: the platform runs them on the
// host, sends every phone its view, polls the bots, reports the result and
// draws the end card, and hands the race to the heir if the host leaves.
// This file is the page: the sheet this phone fills, which never leaves it —
// only "this many cells right, this many mistakes" does.
//
// The look is a sheet of graph paper pinned to a board: the clues typed in
// a strip along the top and the left, each filled cell a square of ink
// stamped on slightly askew, each cross a pencil mark; the corner holds the
// picture as it grows. Every colour is the theme's, so it follows light,
// dark and neon.
//
// Input (Lokesh's brief, 2026-12-12): drag along a row or a column to fill
// or cross a run, the first cell touched setting what it does (on a cell
// already filled it takes fills off); the run is shown before you let go,
// with its length. A FILL / CROSS switch picks what a tap or a drag puts
// down; a hold, or a right click, does the other. Cells under 44px take two
// taps (the first marks the cell and lights its row and column, the second
// fills it), as Defuse's plates. Two fingers pinch and pan a sheet bigger
// than the screen, as does a drag that starts on the clues; − / + zoom it.
// The keyboard does all of it.

const PR = pixelLogicRules;
const { SIZES, SIZE_IDS, PENALTY_MS, puzzleFrom, score, applyStroke, lineDone, lines, today, clock, galleryEntry, galleryAdd, galleryPack, unpackPic, ghostEntry, ghostAdd, ghostFor, ghostAt, ghostsFrom } = PR;

// The host's phone's last choices (size, mistakes) open a first game's setup.
let storage = {};
const rules = PR.race({ host: () => arcade.party?.host ?? null, last: () => ({ size: storage.size, mistakes: storage.mistakes }) });
arcade.managed(rules);

// ------------------------------------------------------------------ chrome

const style = document.createElement("style");
style.textContent = `
	.g-stage { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; gap: 6px;
		padding: calc(env(safe-area-inset-top) + 52px) max(8px, env(safe-area-inset-right))
			max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left)); box-sizing: border-box; }
	/* Graph paper on a board: the paper is the theme's surface, its rules the
	   theme's rule colour, every fifth line in its furniture ink; the ink
	   squares are the accent, the pencil crosses the secondary ink. */
	.pl { --pl-paper: var(--surface); --pl-strip: color-mix(in oklch, var(--surface-2) 75%, var(--surface));
		--pl-line: var(--rule); --pl-line-5: var(--ink-3); --pl-fill: var(--accent); --pl-cross: var(--ink-2);
		--pl-hl: color-mix(in oklch, var(--accent) 14%, var(--pl-paper)); --pl-hl-strip: color-mix(in oklch, var(--accent) 14%, var(--pl-strip));
		--pl-mono: var(--font-mono, ui-monospace, monospace); }
	.pl-hud { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; width: 100%; max-width: 520px; min-height: 40px; }
	.pl-hud.idle .pl-read { visibility: hidden; }
	.pl-read { display: flex; flex-direction: column; gap: 1px; font-size: 0.75rem; letter-spacing: 0.12em; color: var(--ink-2); }
	.pl-read b { font-family: var(--pl-mono); font-size: 1.2rem; letter-spacing: 0.04em; color: var(--ink); font-weight: 700; line-height: 1.1; }
	.pl-read.right { text-align: right; align-items: flex-end; }
	.pl-title { text-align: center; font-size: 0.8rem; color: var(--ink-2); letter-spacing: 0.08em; }
	.pl-title strong { display: block; font-family: var(--font-display, inherit); color: var(--ink); font-size: 1rem; letter-spacing: 0.14em; }
	.pl-race { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; width: 100%; max-width: 520px; }
	.pl-race:empty, .pl-race[hidden] { display: none; }
	.pl-racer { display: flex; flex-direction: column; gap: 3px; min-width: 76px; flex: 1 1 76px; max-width: 140px; font-size: 0.75rem; color: var(--ink-2); }
	.pl-racer.me { color: var(--ink); font-weight: 600; }
	.pl-racer.me .pl-bar i { background: var(--accent); }
	.pl-racer.out .pl-bar { opacity: 0.5; }
	.pl-racer span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.pl-bar { height: 5px; border-radius: 3px; background: var(--surface-2); overflow: hidden; }
	.pl-bar i { display: block; height: 100%; background: var(--ink-2); transition: width 0.3s; }
	/* The ghost: this phone's best solve of the daily, how far along it was at this time. Faint, one line. */
	.pl-ghost { display: flex; align-items: center; gap: 8px; width: 100%; max-width: 520px; min-height: 20px; font-size: 0.75rem; color: var(--ink-2); opacity: 0.85; }
	.pl-ghost[hidden] { display: none; }
	.pl-ghost span { white-space: nowrap; }
	.pl-ghost .pl-bar { flex: 1 1 auto; height: 8px; }
	.pl-ghost .pl-bar i { background: var(--ink-3); transition: none; }
	.pl-ghost b { font-weight: 600; font-variant-numeric: tabular-nums; }
	/* The sheet. */
	.pl-bay { position: relative; flex: 1 1 auto; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; }
	.pl-bay[hidden] { display: none; }
	.pl-sheet { position: relative; display: flex; max-width: 100%; max-height: 100%; min-height: 0; padding: 5px; box-sizing: border-box;
		border-radius: 4px; background: var(--pl-paper); transform: rotate(var(--tilt, -0.4deg));
		box-shadow: 0 0 0 1px var(--rule), 0 8px 22px color-mix(in oklch, var(--ink) 18%, transparent); }
	.pl-sheet::before { content: ""; position: absolute; left: 50%; top: -11px; width: 64px; height: 15px; translate: -50% 0; rotate: 2deg; z-index: 4;
		background: color-mix(in oklch, var(--warn) 30%, transparent); box-shadow: 0 1px 2px color-mix(in oklch, var(--ink) 15%, transparent); pointer-events: none; }
	.pl-scroll { overflow: auto; max-width: 100%; max-height: 100%; min-height: 0; touch-action: none; overscroll-behavior: contain;
		scrollbar-width: thin; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; outline: none; }
	.pl-scroll:focus-visible { box-shadow: 0 0 0 3px var(--accent); }
	.pl-grid { display: grid; grid-template-columns: max-content repeat(var(--n), var(--cs)); grid-template-rows: max-content repeat(var(--n), var(--cs));
		width: max-content; font-family: var(--pl-mono); font-size: var(--clue, 14px); line-height: 1.15; }
	/* The clues: a typed strip along the top and the left, kept in view as the sheet pans. */
	.pl-corner { position: sticky; left: 0; top: 0; z-index: 3; background: var(--pl-strip); box-shadow: inset -2px -2px 0 var(--pl-line-5); }
	.pl-mini { position: absolute; inset: 0; margin: auto; display: grid; grid-template-columns: repeat(var(--n), 1fr);
		background: var(--pl-paper); box-shadow: 0 0 0 1px var(--pl-line); }
	.pl-mini i.on { background: var(--pl-fill); }
	.pl-mini i.bad { background: var(--danger); }
	.pl-mini i.ghost { background: color-mix(in oklch, var(--pl-fill) 35%, var(--pl-paper)); }
	.pl-cc, .pl-rc { position: sticky; z-index: 2; background: var(--pl-strip); color: var(--ink); font-weight: 700; }
	.pl-cc { top: 0; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; padding: 4px 0 3px;
		box-shadow: inset 0 -2px 0 var(--pl-line-5), inset calc(-1 * var(--bw, 1px)) 0 0 var(--bc, var(--pl-line)); }
	.pl-rc { left: 0; display: flex; justify-content: flex-end; align-items: center; gap: var(--gap, 0.45em); padding: 0 6px 0 8px; white-space: nowrap;
		box-shadow: inset -2px 0 0 var(--pl-line-5), inset 0 calc(-1 * var(--bw, 1px)) 0 var(--bc, var(--pl-line)); }
	/* Done: dimmer, thinner and struck through, still 4.5:1 on a lit strip in every theme. */
	.pl-cc.done, .pl-rc.done { color: color-mix(in oklch, var(--ink-2) 75%, var(--ink)); font-weight: 400; }
	.pl-cc.done span, .pl-rc.done span { text-decoration: line-through; text-decoration-thickness: 1px; }
	.pl-cc.hl, .pl-rc.hl { background: var(--pl-hl-strip); }
	.pl-cc.over, .pl-rc.over { color: color-mix(in oklch, var(--danger) 65%, var(--ink)); }
	/* The cells. */
	.pl-cell { position: relative; background: var(--pl-paper); cursor: pointer;
		box-shadow: inset calc(-1 * var(--bwr, 1px)) 0 0 var(--bcr, var(--pl-line)), inset 0 calc(-1 * var(--bwb, 1px)) 0 var(--bcb, var(--pl-line)); }
	.pl-cell.c5 { --bwr: 2px; --bcr: var(--pl-line-5); }
	.pl-cell.r5 { --bwb: 2px; --bcb: var(--pl-line-5); }
	.pl-cell.hl { background: var(--pl-hl); }
	.pl-cell::before, .pl-cell::after { content: ""; position: absolute; pointer-events: none; }
	/* A filled cell: a square of ink, stamped a little askew. */
	.pl-cell.f::before { inset: calc(var(--cs) * 0.09 + 1px) calc(var(--cs) * 0.09 + 2px) calc(var(--cs) * 0.09 + 2px) calc(var(--cs) * 0.09 + 1px);
		border-radius: calc(var(--cs) * 0.08); background: var(--pl-fill); rotate: var(--rot, 0deg);
		box-shadow: inset 0 -2px 0 color-mix(in oklch, var(--pl-fill) 70%, var(--ink)); }
	/* A cross: two pencil strokes. */
	.pl-cell.x::after { inset: 28%; background: linear-gradient(45deg, transparent 43%, var(--pl-cross) 43% 57%, transparent 57%),
		linear-gradient(-45deg, transparent 43%, var(--pl-cross) 43% 57%, transparent 57%); }
	.pl-cell.f.bad::before { background: repeating-linear-gradient(-45deg, var(--danger) 0 4px, color-mix(in oklch, var(--danger) 60%, var(--pl-paper)) 4px 7px); box-shadow: none; }
	.pl-cell.x.bad::after { --pl-cross: var(--danger); inset: 22%; }
	/* Given at the start (only on a puzzle the dealer had to help): pinned. */
	.pl-cell.g, .pl-grid.over .pl-cell { cursor: default; }
	.pl-cell.g.f::before { background: var(--ink-2); box-shadow: none; }
	/* The end: the picture shown, what you missed faint. */
	.pl-cell.ghost::before { inset: calc(var(--cs) * 0.09 + 1px); border-radius: calc(var(--cs) * 0.08); background: color-mix(in oklch, var(--pl-fill) 30%, var(--pl-paper)); }
	.pl-grid.solved .pl-cell.x::after { opacity: 0.25; }
	/* A drag's run before it is let go, and a first tap's mark. */
	.pl-cell.pv::before { inset: calc(var(--cs) * 0.09 + 1px); border-radius: calc(var(--cs) * 0.08); background: color-mix(in oklch, var(--pl-fill) 45%, transparent);
		outline: 2px dashed var(--pl-fill); outline-offset: -2px; rotate: none; box-shadow: none; }
	.pl-cell.pvx::after { inset: 28%; opacity: 0.55; background: linear-gradient(45deg, transparent 40%, var(--accent) 40% 60%, transparent 60%),
		linear-gradient(-45deg, transparent 40%, var(--accent) 40% 60%, transparent 60%); }
	.pl-cell.pv0::before, .pl-cell.pv0::after { opacity: 0.3; }
	.pl-cell.mark { z-index: 1; outline: 3px solid var(--accent-2, var(--accent)); outline-offset: -2px; }
	.pl-cell.cur { z-index: 1; outline: 3px solid var(--accent); outline-offset: -3px; }
	.pl-cell.stamp::before { animation: pl-stamp 200ms cubic-bezier(0.3, 1.5, 0.5, 1) both; animation-delay: var(--d, 0ms); }
	@keyframes pl-stamp { from { scale: 1.6; opacity: 0; rotate: calc(var(--rot, 0deg) * 4); } to { scale: 1; opacity: 1; } }
	.pl-cell.scratch::after { animation: pl-scratch 160ms ease-out both; animation-delay: var(--d, 0ms); }
	@keyframes pl-scratch { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
	.pl-cell.reveal::before { animation: pl-reveal 380ms ease-out both; animation-delay: var(--d, 0ms); }
	@keyframes pl-reveal { 0% { scale: 1; } 45% { scale: 1.25; filter: brightness(1.25); } 100% { scale: 1; } }
	@media (prefers-reduced-motion: reduce) { .pl-cell.stamp::before, .pl-cell.scratch::after, .pl-cell.reveal::before { animation: none; } .pl-sheet { transform: none; } .pl-bar i { transition: none; } }
	/* The count of a run being dragged, by the finger. */
	.pl-count { position: fixed; z-index: 30; min-width: 30px; padding: 3px 7px; border-radius: 13px; text-align: center; pointer-events: none;
		font-family: var(--pl-mono); font-size: 0.95rem; font-weight: 700; background: var(--ink); color: var(--bg); translate: -50% -100%; }
	.pl-count[hidden] { display: none; }
	/* The lock after a mistake (penalty). */
	.pl-lock { position: absolute; inset: 0; display: grid; place-content: center; gap: 6px; text-align: center; z-index: 5; border-radius: 4px;
		background: color-mix(in oklch, var(--danger) 18%, color-mix(in oklch, var(--bg) 72%, transparent)); color: var(--ink); pointer-events: none; }
	.pl-lock[hidden] { display: none; }
	.pl-lock b { font-family: var(--pl-mono); font-size: 3rem; color: var(--ink); }
	.pl-lock span { font-size: 0.8rem; letter-spacing: 0.14em; font-weight: 700; }
	.pl-lock i { display: block; height: 4px; width: 160px; border-radius: 2px; background: var(--danger); transform-origin: left; justify-self: center; }
	/* The controls under the sheet. */
	.pl-tools { display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%; max-width: 520px; }
	.pl-tool { position: relative; display: grid; grid-template-columns: 1fr 1fr; min-height: 46px; width: 190px; padding: 3px; border-radius: 23px;
		border: 2px solid var(--rule); background: var(--surface); color: var(--ink); font: inherit; cursor: pointer; }
	.pl-tool span { position: relative; display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 0.78rem; letter-spacing: 0.12em; color: var(--ink-2);
		border-radius: 20px; transition: background-color 0.18s, color 0.18s, scale 0.18s cubic-bezier(0.3, 1.6, 0.5, 1); }
	.pl-tool span i { width: 12px; height: 12px; border-radius: 2px; background: currentColor; }
	.pl-tool span:last-of-type i { background: linear-gradient(45deg, transparent 40%, currentColor 40% 60%, transparent 60%), linear-gradient(-45deg, transparent 40%, currentColor 40% 60%, transparent 60%); border-radius: 0; }
	.pl-tool[aria-checked="false"] span:first-of-type { background: var(--accent); color: var(--on-accent, var(--bg)); font-weight: 700; }
	.pl-tool[aria-checked="true"] span:last-of-type { background: var(--ink-2); color: var(--bg); font-weight: 700; }
	.pl-tool:active span { scale: 0.96; }
	@media (prefers-reduced-motion: reduce) { .pl-tool span { transition: none; } }
	.pl-zoom { display: flex; gap: 6px; }
	.pl-zoom[hidden] { display: none; }
	.pl-zoom button { width: 46px; height: 46px; border-radius: 12px; border: 2px solid var(--rule); background: var(--surface); color: var(--ink); font: inherit; font-size: 1.3rem; cursor: pointer; }
	/* Two lines, always: a message that changes length never moves the sheet. */
	.pl-msg { height: 2.6em; line-height: 1.3; font-size: 0.78rem; color: var(--ink-2); text-align: center; width: 100%; max-width: 420px; overflow: hidden;
		display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; flex: none; }
	/* The setup (the host's; everyone else sees it disabled), and the next game's line at the end. */
	.pl-setup { display: flex; flex-direction: column; gap: 12px; align-items: center; width: 100%; max-width: 380px; overflow-y: auto; flex: 1 1 auto; min-height: 0; }
	.pl-setup[hidden] { display: none; }
	.pl-setup h2 { margin: 0; font-family: var(--font-display, inherit); font-weight: normal; font-size: 1.7rem; letter-spacing: 0.18em; color: var(--ink); }
	.pl-logo { display: grid; grid-template-columns: repeat(7, 10px); gap: 2px; }
	.pl-logo i { width: 10px; height: 10px; border-radius: 2px; background: var(--surface-2); }
	.pl-logo i.on { background: var(--accent); }
	/* A short phone: the name is in the bar above already, and the buttons need the room. */
	@media (max-height: 700px) { .pl-logo { display: none; } }
	.pl-hint { font-size: 0.8rem; color: var(--ink-2); text-align: center; line-height: 1.45; }
	.pl-opt { display: flex; flex-direction: column; gap: 4px; width: 100%; }
	.pl-opt > span { font-size: 0.75rem; color: var(--ink-2); letter-spacing: 0.1em; }
	.pl-opt > div { display: grid; grid-template-columns: repeat(var(--n, 2), 1fr); gap: 8px; }
	.pl-opt button { min-height: 52px; border-radius: 8px; border: 2px solid var(--rule); background: var(--surface); color: var(--ink);
		font: inherit; font-size: 0.85rem; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding: 4px; }
	.pl-opt button small { font-size: 0.75rem; color: var(--ink-2); }
	.pl-opt button.on { border-color: var(--accent); color: var(--accent); font-weight: 700; }
	.pl-opt button:disabled { cursor: default; }
	.pl-go { display: flex; flex-direction: column; gap: 8px; width: 100%; }
	.pl-go .neon-btn { min-height: 48px; width: 100%; }
	.pl-next { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%; max-width: 420px; font-size: 0.85rem; color: var(--ink-2); text-align: center; }
	.pl-next[hidden] { display: none; }
	.pl-next b { color: var(--ink); font-weight: 600; }
	.pl-next-line { display: flex; align-items: center; justify-content: center; gap: 4px 10px; flex-wrap: wrap; }
	.pl-next .neon-btn { min-height: 44px; min-width: 44px; padding: 8px 14px; font-size: 0.85rem; }
	/* The gallery: pictures this device has solved, drawn small, then one large. */
	.pl-gal { display: flex; flex-direction: column; gap: 12px; width: 100%; }
	.pl-gal-head { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 10px; }
	.pl-gal-head .neon-btn { min-height: 44px; min-width: 44px; padding: 8px 14px; font-size: 0.85rem; }
	.pl-gal-count { font-size: 0.85rem; color: var(--ink-2); letter-spacing: 0.08em; text-align: right; }
	.pl-gal-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 8px; }
	.pl-thumb { display: flex; flex-direction: column; align-items: center; gap: 2px; min-height: 84px; padding: 4px; border-radius: 8px; border: 2px solid var(--rule);
		background: var(--surface); color: var(--ink-2); font: inherit; font-size: 0.8rem; cursor: pointer; }
	.pl-thumb canvas { width: 100%; aspect-ratio: 1; image-rendering: pixelated; border-radius: 3px; }
	.pl-big { display: flex; flex-direction: column; align-items: center; gap: 8px; }
	.pl-big canvas { width: min(100%, 320px); aspect-ratio: 1; image-rendering: pixelated; border-radius: 6px; box-shadow: 0 0 0 2px var(--rule); }
	.pl-big b { font-weight: 600; color: var(--ink); }
`;
document.head.append(style);

const el = (tag, className, text) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text != null) node.textContent = text;
	return node;
};

const stage = el("div", "g-stage pl");
const hud = el("div", "pl-hud");
const doneEl = el("div", "pl-read");
const titleEl = el("div", "pl-title");
const clockEl = el("div", "pl-read right");
hud.append(doneEl, titleEl, clockEl);
hud.setAttribute("role", "status");
hud.setAttribute("aria-live", "off");
const raceEl = el("div", "pl-race");
const ghostEl = el("div", "pl-ghost");
ghostEl.hidden = true;
const nextEl = el("div", "pl-next");
nextEl.hidden = true;
const setupEl = el("div", "pl-setup");
const bay = el("div", "pl-bay");
const sheet = el("div", "pl-sheet");
const scroller = el("div", "pl-scroll");
scroller.tabIndex = 0;
scroller.setAttribute("aria-label", "The puzzle. Arrow keys move, Enter or Space puts down the tool's mark, F fills, X crosses, M switches fill and cross.");
const grid = el("div", "pl-grid");
grid.setAttribute("role", "grid");
scroller.append(grid);
const lock = el("div", "pl-lock");
lock.hidden = true;
const lockNum = el("b");
const lockBar = el("i");
lock.append(el("span", null, "MISTAKE · +10 S"), lockNum, lockBar);
sheet.append(scroller, lock);
bay.append(sheet);
const tools = el("div", "pl-tools");
const toolBtn = el("button", "pl-tool");
toolBtn.type = "button";
toolBtn.setAttribute("role", "switch");
toolBtn.setAttribute("aria-label", "Cross instead of fill");
{
	const a = el("span");
	a.append(el("i"), document.createTextNode("FILL"));
	const b = el("span");
	b.append(el("i"), document.createTextNode("CROSS"));
	toolBtn.append(a, b);
}
const zoomBox = el("div", "pl-zoom");
const zoomOut = el("button", null, "−");
zoomOut.type = "button";
zoomOut.setAttribute("aria-label", "Zoom out");
const zoomIn = el("button", null, "+");
zoomIn.type = "button";
zoomIn.setAttribute("aria-label", "Zoom in");
zoomBox.append(zoomOut, zoomIn);
tools.append(toolBtn, zoomBox);
const msg = el("div", "pl-msg");
msg.setAttribute("aria-live", "polite");
const countEl = el("div", "pl-count");
countEl.hidden = true;
stage.append(hud, raceEl, ghostEl, nextEl, setupEl, bay, tools, msg);
document.body.append(stage, countEl);

// ------------------------------------------------------------------ state
//
// `state` is this phone's view of the race; the marks this phone has put on
// its sheet are its own (`board`).

let state = { match: 0, race: null, phase: "setup", size: 5, mistakes: "unlimited", daily: null, puzzle: null, toFill: 0, progress: {}, slips: {}, left: {}, times: {}, winner: null, players: [] };

const store = {
	get: (key) => storage[key],
	set(key, value) {
		storage[key] = value;
		arcade.send("store.set", { key, value });
	},
};
let best = {}; // size → ms
let dailyDone = {}; // "date:size" → ms

let board = null; // { match, p, marks (0 / 1 fill / 2 cross), slips, startedAt, doneMs, lockUntil }
let tool = 1; // what a tap or a drag puts down: 1 fill, 2 cross
let cur = -1; // the keyboard's cell
let keys = false; // the keyboard is in use: show its cell
// Cells smaller than a fingertip take two taps (as Defuse's plates): the
// first marks the cell and lights its row and column, a second on it puts
// the mark down, and a tap on another cell moves the mark. Drags show their
// run before it goes down; holds, right clicks and the keys act at once.
const TWO_TAP_CS = 44;
let mark = -1;
let finishedMatch = 0;

const me = () => arcade.party?.self ?? null;
const isHost = () => arcade.isHost();
const nameOf = (id) => arcade.party?.members.find((m) => m.id === id)?.name ?? "Player";
const players = () => state.players;
const playing = () => players().includes(me());
const now = () => performance.now();
const reduced = () => feel.reduced();

// --------------------------------------------------------------- the board

/**
 * This race's sheet as saved on this phone (`current`), so a reload
 * mid-race picks up where it was: the marks, the mistakes, the clock (still
 * running while the frame reloaded) and what is left of a lock. Keyed by the
 * race's own id (the host draws one per deal, so another party's race on
 * today's puzzle never matches), and dropped after SAVED_MS whatever it says.
 */
const boardKey = () => `${state.race}:${state.puzzle?.n}:${state.puzzle?.pic}`;
const SAVED_MS = 60 * 60_000;

function openBoard() {
	mark = -1;
	const p = puzzleFrom(state.puzzle);
	const saved = store.get("current");
	const fresh = Number.isFinite(saved?.savedAt) && Date.now() - saved.savedAt < SAVED_MS;
	const resume = state.race && saved?.key === boardKey() && fresh ? saved : null;
	if (saved && !resume) store.set("current", null);
	const away = resume ? Math.max(0, Date.now() - saved.savedAt) : 0;
	const marks = new Uint8Array(p.N);
	if (resume && typeof resume.marks === "string" && resume.marks.length === p.N) for (let i = 0; i < p.N; i++) marks[i] = Math.min(2, Number(resume.marks[i]) || 0);
	board = {
		match: state.match,
		p,
		marks,
		slips: resume?.slips | 0,
		startedAt: now() - (resume ? (resume.elapsed ?? 0) + away : 0),
		doneMs: Number.isFinite(resume?.doneMs) ? resume.doneMs : null,
		lockUntil: resume ? now() + Math.max(0, (resume.lockLeft ?? 0) - away) : 0,
		ev: resume && Array.isArray(resume.ev) ? resume.ev.filter((e) => Array.isArray(e) && Number.isFinite(e[0]) && Number.isFinite(e[1])).slice(-400) : [], // [ms, cells] as it went: this solve's ghost
	};
	// The daily alone: this phone's best solve of it, shown beside the sheet.
	ghost = state.daily && players().length === 1 ? ghostFor(ghosts, state.puzzle) : null;
	lastGhost = "";
	cur = 0;
	tool = 1;
	build();
	fitZoom(true);
}

const elapsed = () => (board ? board.doneMs ?? now() - board.startedAt : 0);
const scored = () => (board ? score(board.p, board.marks) : { right: 0, wrong: 0, crossedWrong: 0, progress: 0, solved: false });
const locked = () => !!board && board.lockUntil > now();
const gone = () => !!state.left?.[me()];
const canAct = () => !!board && playing() && state.phase === "play" && board.doneMs == null && !gone() && !locked();

/** `list` cut to at most `max` entries, evenly, the last kept. */
const thin = (list, max) => (list.length <= max ? list : Array.from({ length: max }, (_, i) => list[Math.round((i * (list.length - 1)) / (max - 1))]));

/** Keep this race's sheet on the phone (see boardKey), on every stroke. */
function save() {
	if (!board || !playing() || state.phase !== "play") return;
	store.set("current", {
		key: boardKey(),
		marks: Array.from(board.marks).join(""),
		slips: board.slips,
		elapsed: Math.round(elapsed()),
		lockLeft: Math.max(0, Math.round(board.lockUntil - now())),
		doneMs: board.doneMs == null ? null : Math.round(board.doneMs),
		ev: thin(board.ev, 48), // the store is held to 64 KB a game: a thinned curve is enough for a ghost
		savedAt: Date.now(),
	});
}

let reportedAt = -Infinity;
let reportSeq = 0;
/** Tell the host how far I have got; finishing is just "all of them, none wrong". */
function report() {
	if (!board || !playing() || state.phase !== "play" || gone()) return;
	const sc = scored();
	if (sc.solved && board.doneMs == null) board.doneMs = elapsed();
	reportedAt = now();
	if (board.ev.at(-1)?.[1] !== sc.progress) board.ev.push([Math.round(elapsed()), sc.progress]);
	// `seq`: this phone's wall clock, rising across reloads, so the host takes
	// the newest report even when an older one arrives after it.
	reportSeq = Math.max(reportSeq + 1, Date.now());
	arcade.act({ progress: { match: state.match, cells: sc.progress, slips: board.slips, ms: sc.solved ? Math.round(board.doneMs) : null, seq: reportSeq } });
}
/**
 * Report again when the host's view differs from this phone (a report lost
 * to a dropped link, a new host, a reload): another progress, more mistakes,
 * or done here but not there. At most once a second while one may be in flight.
 */
function catchUp() {
	if (!board || !playing() || state.phase !== "play" || gone() || now() - reportedAt < 1000) return;
	const self = me();
	const behind = scored().progress !== (state.progress?.[self] ?? 0) || board.slips > (state.slips?.[self] ?? 0) || board.doneMs != null;
	if (behind) report();
}

/**
 * Put a stroke down: `cells` in the order crossed, with `which` (1 fill, 2
 * cross). The rules' applyStroke decides what each cell becomes (the first
 * sets it) and what a mistake costs.
 */
function commit(cells, which) {
	if (!canAct() || !cells.length) return;
	mark = -1;
	const r = applyStroke(board.p, board.marks, cells, which, state.mistakes);
	if (!r.changed.length && !r.slips) {
		feel.tap();
		return;
	}
	board.slips += r.slips;
	// The motion: each cell stamped or scratched in turn, from the first.
	if (!reduced()) {
		r.changed.forEach((i, k) => {
			const c = cells[0] === i ? 0 : k;
			const node = cellEls[i];
			node.style.setProperty("--d", `${c * 28 + Math.random() * 12}ms`);
			node.style.setProperty("--rot", `${(Math.random() * 6 - 3).toFixed(1)}deg`);
			if (board.marks[i]) anim.set(i, { cls: board.marks[i] === 1 ? "stamp" : "scratch", ms: c * 28 + 260 });
		});
		busy(r.changed.length * 28 + 260);
	}
	if (r.target === 1) {
		feel.place(0.45 + Math.min(0.4, r.changed.length * 0.05));
		feel.buzz(6 + Math.min(10, r.changed.length * 2));
	} else feel.tap();
	if (r.slips) {
		if (state.mistakes === "penalty") {
			board.lockUntil = Math.max(now(), board.lockUntil) + PENALTY_MS;
			feel.crash();
			feel.buzz(80);
			shake();
			say("A mistake: put right for you, and 10 seconds' wait.");
		} else {
			feel.buzz(30);
			say(r.target === 1 ? "That cell is not in the picture: it shows in red." : "That cell is in the picture: the cross shows in red.");
		}
	}
	if (scored().solved) solved();
	report();
	save();
	render();
}

/** The whole picture is filled: the crosses fade, the picture flashes in a wave. */
function solved() {
	board.doneMs = elapsed();
	feel.win();
	feel.buzz(40);
	if (reduced()) return;
	const { n, pic } = board.p;
	const c0 = (n - 1) / 2;
	let longest = 0;
	for (let i = 0; i < board.p.N; i++) {
		if (!pic[i]) continue;
		const d = Math.hypot(Math.floor(i / n) - c0, (i % n) - c0) * 45 + Math.random() * 30;
		longest = Math.max(longest, d);
		cellEls[i].style.setProperty("--d", `${Math.round(d)}ms`);
		anim.set(i, { cls: "reveal", ms: d + 420 });
	}
	busy(longest + 400);
}

/** A tap on cell i: at once, or on cells under TWO_TAP_CS the second tap on a marked cell. */
function tap(i, which = tool) {
	if (!board || i < 0 || !canAct()) return;
	if (board.p.given[i] !== -1) return;
	if (cs >= TWO_TAP_CS || i === mark) return commit([i], which);
	mark = i;
	feel.tap();
	const what = board.marks[i] === which ? "take it off" : which === 1 ? "fill it" : "cross it";
	say(`Tap it again to ${what}.`);
	render();
}

/** The host deals. `how`: "daily" or "new". */
function startPuzzle(how) {
	if (!isHost()) return;
	arcade.act({ start: how });
}

let lastMatch = 0;
/** Whatever just changed in `state`, catch the board and the screen up. */
function onState() {
	// The board waits for this phone's storage: a saved race may be in it.
	if (!storageReady) return;
	if (state.phase !== "setup" && state.puzzle && board?.match !== state.match) {
		openBoard();
		report();
	}
	catchUp();
	if (state.phase === "setup") board = null;
	if (state.phase === "over") finish();
	if (state.phase === "play" && isHost() && (storage.size !== state.size || storage.mistakes !== state.mistakes)) {
		// The choices played, remembered on the host's device for its next first game.
		store.set("size", state.size);
		store.set("mistakes", state.mistakes);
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
// BOARD shows this phone's sheet with the picture shown, and the host's
// "Next game: … · CHANGE".

function finish() {
	const self = me();
	if (finishedMatch === state.match) return;
	finishedMatch = state.match;
	mark = -1;
	sayUntil = 0; // a hint from the race ("tap it again") is no longer true
	endStroke();
	// The race is over: its saved sheet goes (a reload now opens nothing).
	if (store.get("current")) store.set("current", null);
	collect();
	collectGhost();
	const mine = state.times[self] ?? (board?.doneMs != null ? Math.round(board.doneMs) : null);
	if (state.winner === self && mine != null) {
		if (!(best[state.size] <= mine)) {
			best = { ...best, [state.size]: mine };
			store.set("best", best);
		}
		if (state.daily) {
			const key = `${state.daily}:${state.size}`;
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
// phone says what PLAY AGAIN will deal — "Next game: 10×10 · new puzzle ·
// shown in red · CHANGE" — and CHANGE picks it. The pick goes to the host's
// own rules (the platform takes no moves after the end; the host's rules are
// the live ones) and to this device, for its next first game.

let choosingNext = false;
let lastNext = "";
const mistakeWords = (m) => (m === "penalty" ? "+10 s a mistake" : "mistakes in red");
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
	store.set("size", n.size);
	store.set("mistakes", n.mistakes);
	renderNext();
}
function renderNext() {
	const n = nextGame();
	if (!n) choosingNext = false;
	const key = JSON.stringify([n, choosingNext, best]);
	if (key === lastNext) return;
	lastNext = key;
	nextEl.hidden = !n;
	if (!n) return void nextEl.replaceChildren();
	const change = el("button", "neon-btn pl-next-change", choosingNext ? "DONE" : "CHANGE");
	change.type = "button";
	change.setAttribute("aria-label", choosingNext ? "Done choosing the next game" : "Change the next game's size, mistakes or puzzle");
	change.onclick = () => {
		choosingNext = !choosingNext;
		renderNext();
		render();
	};
	const what = el("span");
	what.append(document.createTextNode("Next game: "), el("b", null, `${SIZES[n.size].label} · ${n.puzzle === "daily" ? "today's puzzle" : "new puzzle"} · ${mistakeWords(n.mistakes)}`));
	const line = el("div", "pl-next-line");
	line.append(what, change);
	if (!choosingNext) return void nextEl.replaceChildren(line);
	nextEl.replaceChildren(line, ...optionRows(n, pickNext, { withPuzzle: true }));
}

/** The choices, as rows of buttons; `pick(change)` sends one. */
function optionRows(o, pick, { withPuzzle = false, disabled = false } = {}) {
	const row = (label, key, list, current) => {
		const box = el("div", "pl-opt");
		const group = el("div");
		group.style.setProperty("--n", String(list.length));
		group.setAttribute("role", "group");
		group.setAttribute("aria-label", label);
		for (const [value, text, small] of list) {
			const b = el("button", String(value) === String(current) ? "on" : "");
			b.type = "button";
			b.dataset[key] = String(value);
			b.disabled = disabled;
			b.setAttribute("aria-pressed", String(String(value) === String(current)));
			b.append(el("span", null, text));
			if (small) b.append(el("small", null, small));
			b.addEventListener("click", () => pick({ [key]: value }));
			group.append(b);
		}
		box.append(el("span", null, label), group);
		return box;
	};
	const sizes = SIZE_IDS.map((id) => [id, SIZES[id].label, best[id] ? `best ${clock(best[id])}` : ["quick", "classic", "big"][SIZE_IDS.indexOf(id)]]);
	const rows = [
		row("SIZE", "size", sizes, o.size),
		row("MISTAKES", "mistakes", [["unlimited", "SHOWN IN RED", "keep going"], ["penalty", "+10 S", "put right, wait"]], o.mistakes),
	];
	if (withPuzzle) rows.push(row("PUZZLE", "puzzle", [["new", "NEW PUZZLE"], ["daily", "TODAY'S"]], o.puzzle));
	return rows;
}

// --------------------------------------------------------------- the screens

const LOGO = "0011100011111011010101111111011111001010001000100";
// ------------------------------------------------------------- the gallery
//
// Every picture this device has solved (its own seat's, alone or in a race),
// kept in the game's storage as data and drawn again from it.

let gallery = []; // oldest first
let ghosts = {}; // "p:<picture>" / "d:<size>" → { ms, at, s: ~20 percents }: this seat's fastest solves
let ghost = null; // the one shown now (the daily, alone)
let galleryOpen = false;
let galleryPick = null; // the entry shown large

function collect() {
	const e = galleryEntry(state, me());
	if (!e) return;
	const next = galleryAdd(gallery, e);
	if (JSON.stringify(next) === JSON.stringify(gallery)) return;
	gallery = galleryAdd(galleryPack(next), null); // what fits the store (64 KB a game) is what is kept
	store.set("gallery", galleryPack(gallery));
}
/** This seat's solve as a ghost (own seat, with the points recorded as it played). */
function collectGhost() {
	if (!board?.ev?.length) return;
	const e = ghostEntry(state, me(), board.ev);
	if (!e) return;
	ghosts = ghostAdd(ghosts, e);
	store.set("ghosts", ghosts);
}

let lastGhost = "";
/** The ghost's line: its progress at this time, and its time. Nothing when there is no ghost. */
function renderGhost() {
	const show = !!ghost && !!board && state.phase !== "setup" && !choosingNext;
	ghostEl.hidden = !show;
	if (!show) return void (lastGhost = "");
	const at = Math.round(ghostAt(ghost, elapsed()));
	const key = `${at}|${ghost.ms}|${ghost.same}`;
	if (key === lastGhost) return;
	lastGhost = key;
	const bar = el("div", "pl-bar");
	bar.setAttribute("role", "img");
	bar.setAttribute("aria-label", `${ghost.same ? "Your best solve of this picture" : "Your best daily of this size"} was ${at}% done at this time`);
	const i = el("i");
	i.style.width = `${at}%`;
	bar.append(i);
	ghostEl.replaceChildren(el("span", null, ghost.same ? "You best:" : `Your best ${ghost.n}×${ghost.n} daily:`), bar, el("b", null, clock(ghost.ms)));
}

function drawPic(canvas, e, px) {
	const n = e.n;
	const bits = unpackPic(e.hex, n);
	const css = getComputedStyle(stage);
	canvas.width = canvas.height = n * px;
	const g = canvas.getContext("2d");
	g.fillStyle = css.getPropertyValue("--surface").trim() || "#fff";
	g.fillRect(0, 0, n * px, n * px);
	g.fillStyle = css.getPropertyValue("--accent").trim() || "#000";
	for (let i = 0; i < bits.length; i++) if (bits[i]) g.fillRect((i % n) * px, Math.floor(i / n) * px, px, px);
}

const dateOf = (at) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const pictures = (k) => `${k} ${k === 1 ? "picture" : "pictures"}`;

function renderGallery() {
	const box = el("div", "pl-gal");
	const head = el("div", "pl-gal-head");
	const back = el("button", "neon-btn", "BACK");
	back.type = "button";
	back.dataset.galleryBack = "";
	back.addEventListener("click", () => {
		if (galleryPick) galleryPick = null;
		else galleryOpen = false;
		lastSetup = "";
		render();
	});
	const count = el("div", "pl-gal-count", galleryPick ? `${galleryPick.n}×${galleryPick.n}` : pictures(gallery.length));
	count.dataset.galleryCount = "";
	head.append(back, count);
	box.append(head);
	if (galleryPick) {
		const big = el("div", "pl-big");
		const c = el("canvas");
		c.setAttribute("role", "img");
		c.setAttribute("aria-label", `A ${galleryPick.n} by ${galleryPick.n} picture`);
		drawPic(c, galleryPick, Math.max(4, Math.floor(320 / galleryPick.n)));
		const info = el("div", "pl-hint");
		info.dataset.galleryInfo = "";
		info.append(document.createTextNode("Solved "), el("b", null, dateOf(galleryPick.at)), document.createTextNode(` in ${clock(galleryPick.ms)}${galleryPick.daily ? " · the daily puzzle" : ""}`));
		big.append(c, info);
		box.append(big);
	} else if (!gallery.length) {
		box.append(el("div", "pl-hint", "No pictures yet. Every picture you solve is kept here."));
	} else {
		const grid = el("div", "pl-gal-grid");
		for (const e of [...gallery].reverse()) {
			const b = el("button", "pl-thumb");
			b.type = "button";
			b.dataset.picture = e.id;
			b.setAttribute("aria-label", `${e.n} by ${e.n} picture, solved ${dateOf(e.at)}`);
			const c = el("canvas");
			drawPic(c, e, Math.max(2, Math.floor(80 / e.n)));
			b.append(c, el("span", null, clock(e.ms)));
			b.addEventListener("click", () => {
				galleryPick = e;
				lastSetup = "";
				render();
			});
			grid.append(b);
		}
		box.append(grid);
	}
	return box;
}

let lastSetup = "";
function renderSetup() {
	if (state.phase !== "setup") galleryOpen = false;
	if (!galleryOpen) galleryPick = null;
	const key = JSON.stringify([state.phase, state.size, state.mistakes, isHost(), arcade.party?.host, players().length, best, dailyDone, gallery.length, galleryOpen, galleryPick?.id]);
	if (key === lastSetup) return;
	lastSetup = key;
	setupEl.replaceChildren();
	if (state.phase !== "setup") return;
	if (galleryOpen) return void setupEl.append(renderGallery());
	const logo = el("div", "pl-logo");
	logo.setAttribute("aria-hidden", "true");
	for (const ch of LOGO) logo.append(el("i", ch === "1" ? "on" : ""));
	setupEl.append(logo, el("h2", null, "PIXEL LOGIC"));
	const host = isHost();
	setupEl.append(el("div", "pl-hint", !host
		? `${nameOf(arcade.party?.host)} is setting up the game. Everybody gets the same puzzle; the first to fill the picture wins.`
		: players().length > 1
			? "Everybody gets the same puzzle. The numbers are the runs of filled cells in each row and column. First to fill the picture wins."
			: "The numbers are the runs of filled cells in each row and column, in order. Fill them in to find the picture."));
	setupEl.append(...optionRows(state, (change) => arcade.act(change), { disabled: !host }));
	const go = el("div", "pl-go");
	const key2 = `${today()}:${state.size}`;
	const daily = el("button", "neon-btn neon-btn--accent", dailyDone[key2] ? `TODAY'S PUZZLE · DONE IN ${clock(dailyDone[key2])}` : "TODAY'S PUZZLE");
	daily.type = "button";
	daily.dataset.start = "daily";
	daily.disabled = !host;
	daily.addEventListener("click", () => startPuzzle("daily"));
	const fresh = el("button", "neon-btn", "NEW PUZZLE");
	fresh.type = "button";
	fresh.dataset.start = "new";
	fresh.disabled = !host;
	fresh.addEventListener("click", () => startPuzzle("new"));
	const gal = el("button", "neon-btn", gallery.length ? `GALLERY · ${pictures(gallery.length)}` : "GALLERY");
	gal.type = "button";
	gal.dataset.gallery = "";
	gal.addEventListener("click", () => {
		galleryOpen = true;
		lastSetup = "";
		render();
	});
	go.append(daily, fresh, gal);
	setupEl.append(go);
}

let lastRace = "";
function renderRace() {
	const ids = players();
	const show = ids.length > 1 && state.phase !== "setup" && !choosingNext;
	const key = JSON.stringify(show ? [ids, state.progress, state.left, state.slips, state.toFill, me()] : null);
	if (key === lastRace) return;
	lastRace = key;
	if (!show) return void raceEl.replaceChildren();
	const self = me();
	const total = state.toFill || 1;
	raceEl.replaceChildren(
		...[self, ...ids.filter((x) => x !== self)].filter((id) => ids.includes(id)).map((id) => {
			const left = !!state.left?.[id];
			const r = el("div", "pl-racer" + (id === self ? " me" : "") + (left ? " out" : ""));
			const done = state.progress[id] ?? 0;
			r.append(el("span", null, `${id === self ? "You" : nameOf(id)} ${left ? "LEFT" : `${Math.round((done / total) * 100)}%`}`));
			const bar = el("div", "pl-bar");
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
		left = `${Math.round((scored().progress / (board.p.toFill || 1)) * 100)}%`;
		right = clock(elapsed());
		mid = `${SIZES[state.size].label}${state.daily ? " · DAILY" : ""}`;
	}
	const key = `${left}|${mid}|${right}`;
	if (key === lastHud) return;
	lastHud = key;
	doneEl.replaceChildren(el("span", null, "DONE"), el("b", null, left || "--"));
	titleEl.replaceChildren(el("strong", null, "PIXEL LOGIC"), document.createTextNode(mid));
	clockEl.replaceChildren(el("span", null, "TIME"), el("b", null, right || "-:--"));
}

function renderLock() {
	const left = board ? board.lockUntil - now() : 0;
	const on = left > 0 && state.phase === "play";
	if (lock.hidden === on) lock.hidden = !on;
	if (!on) return;
	const s = String(Math.ceil(left / 1000));
	if (lockNum.textContent !== s) lockNum.textContent = s;
	lockBar.style.transform = `scaleX(${Math.max(0, Math.min(1, left / PENALTY_MS))})`;
}

function renderMsg() {
	let text = "";
	if (state.phase === "play" && board) {
		text = !playing() ? "Watching the race."
			: gone() ? "You left this race."
			: board.doneMs != null ? (players().length > 1 ? "Solved! Waiting for the race to end." : "Solved!")
			: locked() ? "A mistake: the sheet is locked for a moment."
			: state.puzzle?.fair === false ? "A few cells were given (grey, or crossed) so the puzzle has only one answer."
			: tool === 2 ? "CROSS: a tap or a drag crosses cells out. A hold fills."
			: cs < TWO_TAP_CS ? "Drag along a line to fill; slide off the sheet to cancel. Small cells: two taps. Hold to cross."
			: "Tap or drag along a line to fill; slide off the sheet to cancel. Hold to cross.";
	} else if (state.phase === "over" && board) {
		const b = best[state.size];
		text = `${SIZES[state.size].label}${state.daily ? " · today's puzzle" : ""}${b ? ` · your best ${clock(b)}` : ""}`;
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
	// While the next game is being picked the sheet steps aside, so the
	// choices sit high, above the tucked end card.
	bay.hidden = setup || !board || (state.phase === "over" && choosingNext);
	tools.style.visibility = setup || !board ? "hidden" : "visible";
	toolBtn.style.visibility = state.phase === "over" ? "hidden" : "";
	tools.style.display = state.phase === "over" && choosingNext ? "none" : "";
	toolBtn.setAttribute("aria-checked", String(tool === 2));
	renderSetup();
	renderRace();
	renderGhost();
	renderNext();
	renderHud();
	renderCells();
	renderLock();
	renderMsg();
}

// -------------------------------------------------------------- the sheet

let cellEls = [];
let rowClues = [];
let colClues = [];
let miniEls = [];
let shown = []; // per cell: the class last drawn
let clueShown = [];
const anim = new Map(); // cell → an animation class to add on the next draw
let clueW = 0; // the row clues' width, measured
let clueH = 0; // the column clues' height, measured

function build() {
	const { n, N, clues } = board.p;
	// Measured below: the bay must be showing, and the cells sized, first.
	bay.hidden = false;
	setupEl.hidden = true;
	grid.style.setProperty("--cs", `${cs}px`);
	grid.style.setProperty("--n", String(n));
	grid.style.setProperty("--clue", n <= 5 ? "17px" : n <= 10 ? "14px" : "13px");
	// 15 x 15's row clues run to eight numbers: closer set, so more of the sheet shows.
	grid.style.setProperty("--gap", n >= 15 ? "0.32em" : "0.45em");
	grid.setAttribute("aria-rowcount", String(n + 1));
	grid.setAttribute("aria-colcount", String(n + 1));
	const frag = document.createDocumentFragment();
	const corner = el("div", "pl-corner");
	corner.setAttribute("aria-hidden", "true");
	const mini = el("div", "pl-mini");
	mini.style.setProperty("--n", String(n));
	miniEls = Array.from({ length: N }, () => mini.appendChild(el("i")));
	corner.append(mini);
	frag.append(corner);
	const clueNode = (cls, clue, label) => {
		const c = el("div", cls);
		for (const x of clue.length ? clue : [0]) c.append(el("span", null, String(x)));
		c.setAttribute("aria-label", `${label}: ${clue.length ? clue.join(" ") : "none"}`);
		return c;
	};
	colClues = Array.from({ length: n }, (_, c) => {
		const node = clueNode("pl-cc", clues[n + c], `column ${c + 1}`);
		if ((c + 1) % 5 === 0 && c < n - 1) node.style.cssText = "--bw: 2px; --bc: var(--pl-line-5)";
		frag.append(node);
		return node;
	});
	rowClues = [];
	cellEls = [];
	for (let r = 0; r < n; r++) {
		const rc = clueNode("pl-rc", clues[r], `row ${r + 1}`);
		if ((r + 1) % 5 === 0 && r < n - 1) rc.style.cssText = "--bw: 2px; --bc: var(--pl-line-5)";
		rowClues.push(rc);
		frag.append(rc);
		for (let c = 0; c < n; c++) {
			const i = r * n + c;
			const node = el("div", "pl-cell");
			node.dataset.i = String(i);
			node.setAttribute("role", "gridcell");
			cellEls.push(node);
			frag.append(node);
		}
	}
	shown = Array(N).fill(null);
	clueShown = Array(2 * n).fill(null);
	grid.replaceChildren(frag);
	clueW = corner.offsetWidth;
	clueH = corner.offsetHeight;
	const side = Math.max(12, Math.min(clueW, clueH) - 12);
	mini.style.width = mini.style.height = `${side}px`;
	sheet.style.setProperty("--tilt", `${(Math.random() * 1.2 - 0.6).toFixed(2)}deg`);
}

/** Every cell, clue and the corner's picture as they should look now; only what changed is touched. */
function renderCells() {
	if (!board || !cellEls.length) return;
	const { n, N, pic, given } = board.p;
	const marks = board.marks;
	const over = state.phase === "over";
	const done = board.doneMs != null;
	const loud = state.mistakes === "unlimited" || over;
	// Lit lines: the marked cell's (a first tap), the keyboard's, or the run being dragged.
	const focus = stroke?.cells?.length ? stroke.cells[0] : mark >= 0 ? mark : keys ? cur : -1;
	const hlRow = stroke?.cells?.length > 1 && stroke.axis === "col" ? -1 : focus >= 0 ? Math.floor(focus / n) : -1;
	const hlCol = stroke?.cells?.length > 1 && stroke.axis === "row" ? -1 : focus >= 0 ? focus % n : -1;
	const pv = new Map();
	if (stroke?.cells?.length && stroke.preview) for (const i of stroke.preview) pv.set(i, stroke.previewTarget);
	for (let i = 0; i < N; i++) {
		const r = Math.floor(i / n);
		const c = i % n;
		let cls = "pl-cell";
		if ((c + 1) % 5 === 0 && c < n - 1) cls += " c5";
		if ((r + 1) % 5 === 0 && r < n - 1) cls += " r5";
		let label;
		if (given[i] !== -1) {
			cls += given[i] === 1 ? " g f" : " g x";
			label = given[i] === 1 ? "given, filled" : "given, empty";
		} else if (marks[i] === 1) {
			cls += " f" + (loud && !pic[i] ? " bad" : "");
			label = loud && !pic[i] ? "filled, wrong" : "filled";
		} else if (marks[i] === 2) {
			cls += " x" + (loud && pic[i] ? " bad" : "");
			label = loud && pic[i] ? "crossed, wrong" : "crossed";
		} else if (over && pic[i]) {
			cls += " ghost";
			label = "in the picture";
		} else label = "empty";
		if (pv.has(i)) cls += pv.get(i) === 1 ? " pv" : pv.get(i) === 2 ? " pvx" : " pv0";
		if (r === hlRow || c === hlCol) cls += " hl";
		if (i === mark && !over) cls += " mark";
		if (i === cur && keys && !over) cls += " cur";
		const a = anim.get(i);
		if (a) {
			anim.delete(i);
			cls += ` ${a.cls}`;
			const node = cellEls[i];
			setTimeout(() => node.classList.remove(a.cls), a.ms + 60);
		} else for (const k of ["stamp", "scratch", "reveal"]) if (cellEls[i].classList.contains(k)) cls += ` ${k}`;
		if (shown[i]?.cls !== cls) cellEls[i].className = cls;
		if (shown[i]?.label !== label) cellEls[i].setAttribute("aria-label", `row ${r + 1} column ${c + 1}, ${label}`);
		shown[i] = { cls, label };
		const m = given[i] === 1 || marks[i] === 1 ? (loud && marks[i] === 1 && !pic[i] ? "bad" : "on") : over && pic[i] ? "ghost" : "";
		if (miniEls[i].className !== m) miniEls[i].className = m;
	}
	for (let li = 0; li < 2 * n; li++) {
		const node = li < n ? rowClues[li] : colClues[li - n];
		const isDone = lineDone(board.p, marks, li);
		// Too many filled for the clue: shown when mistakes are.
		const cells = lines(n)[li];
		const filled = cells.reduce((s, i) => s + (marks[i] === 1 || given[i] === 1 ? 1 : 0), 0);
		const wants = board.p.clues[li].reduce((s, x) => s + x, 0);
		let cls = li < n ? "pl-rc" : "pl-cc";
		if (isDone) cls += " done";
		else if (loud && filled > wants) cls += " over";
		if (li < n ? li === hlRow : li - n === hlCol) cls += " hl";
		if (clueShown[li] !== cls) node.className = cls;
		clueShown[li] = cls;
	}
	grid.classList.toggle("solved", done);
	// Over: the sheet is to look at, nothing to tap.
	grid.classList.toggle("over", over);
}

// ------------------------------------------------------------ feel: motion
//
// Lokesh, 2026-12-06: "make all interactions feel real". A run dragged out
// shows before it goes down, its length by the finger, a tick for each cell
// it grows by; let go and the ink is stamped on cell by cell from where the
// drag began, each square a little askew; a cross is scratched in; a
// mistake under the penalty jolts the sheet. A solved picture flashes from
// its middle out. Under prefers-reduced-motion nothing moves (the sound and
// buzz stay, and the end card is not held).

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

function shake() {
	if (reduced()) return;
	const rnd = (a, b) => a + Math.random() * (b - a);
	const hops = [];
	const amp = rnd(4, 8);
	for (let k = 0; k < 5; k++) {
		const a = rnd(0, Math.PI * 2);
		const m = amp * (1 - k / 5);
		hops.push({ translate: `${(Math.cos(a) * m).toFixed(1)}px ${(Math.sin(a) * m).toFixed(1)}px` });
	}
	sheet.animate([{ translate: "0 0" }, ...hops, { translate: "0 0" }], { duration: rnd(300, 440), easing: "ease-out" });
	busy(460);
}

// ------------------------------------------------------------- zoom and pan
//
// A cell is sized to fit the sheet to the screen, but never under MIN_FIT
// (24 px) to start with, so 5 x 5 and 10 x 10 fit a phone whole and 15 x 15
// is bigger than one: two fingers pinch and pan it, a drag that starts on
// the clues pans it, and − / + (or Ctrl and the wheel, or the keys) zoom it,
// down to MIN_CS (20 px: a mis-aimed stroke is still easy to see and to
// slide off) or the whole sheet.

const MIN_FIT = 24;
const MIN_CS = 20;
const MAX_CS = 64;
let cs = 40;
let fitCs = 40; // the whole sheet on screen
let zoomed = false; // the player has zoomed: a resize keeps their size

function room() {
	// The bay's room, less the sheet's padding (5) each side.
	return { w: bay.clientWidth - 10, h: bay.clientHeight - 10 };
}
const lowest = () => Math.max(MIN_CS, Math.min(MIN_FIT, fitCs));
function setCs(next, anchor) {
	const v = Math.round(Math.max(lowest(), Math.min(MAX_CS, next)));
	if (v === cs && !anchor?.force) return;
	// Keep the point under `anchor` (client x, y) where it is; without one, the view's middle.
	const box = scroller.getBoundingClientRect();
	const ax = anchor?.x != null ? anchor.x - box.left : scroller.clientWidth / 2;
	const ay = anchor?.y != null ? anchor.y - box.top : scroller.clientHeight / 2;
	const was = cs || v;
	const fx0 = (scroller.scrollLeft + ax - clueW) / was;
	const fy0 = (scroller.scrollTop + ay - clueH) / was;
	cs = v;
	grid.style.setProperty("--cs", `${cs}px`);
	scroller.scrollLeft = fx0 * cs + clueW - ax;
	scroller.scrollTop = fy0 * cs + clueH - ay;
	zoomBox.hidden = fitCs >= MIN_FIT && cs <= Math.max(fitCs, MIN_FIT) && cs >= Math.min(fitCs, 56);
	renderMsg();
}
function fitZoom(reset = false) {
	if (!board || bay.hidden) return;
	const { w, h } = room();
	if (w <= 0 || h <= 0) return;
	const n = board.p.n;
	fitCs = Math.max(8, Math.floor(Math.min((w - clueW) / n, (h - clueH) / n)));
	if (reset) zoomed = false;
	const want = zoomed ? cs : Math.max(MIN_FIT, Math.min(56, fitCs));
	setCs(want, { force: true });
}
zoomIn.addEventListener("click", () => {
	zoomed = true;
	setCs(cs * 1.25);
});
zoomOut.addEventListener("click", () => {
	zoomed = true;
	setCs(cs * 0.8);
});
scroller.addEventListener(
	"wheel",
	(e) => {
		if (!e.ctrlKey) return; // a plain wheel scrolls, as the browser does
		e.preventDefault();
		zoomed = true;
		setCs(cs * Math.exp(-e.deltaY * 0.01), { x: e.clientX, y: e.clientY });
	},
	{ passive: false },
);

// ------------------------------------------------------------------ the input
//
// One pointer down on a cell: a press. Let go without moving and it is a
// tap; held still HOLD_MS it switches to the other mark (and puts it down
// if let go there); moved past SLOP it is a stroke along the row or column
// it set off in, shown until let go. A press that starts off the cells (on
// the clues) pans instead, and a second finger turns either into a pinch.

const HOLD_MS = 450;
const SLOP = { touch: 10, pen: 6, mouse: 5 };
const pointers = new Map(); // id → { x, y }
let press = null; // { id, cell, x0, y0, held, moved, timer, type, which, pan }
let stroke = null; // { cells, axis, which, preview, previewTarget }
let pinch = null;

const cellAt = (x, y) => {
	const c = document.elementFromPoint(x, y)?.closest?.(".pl-cell");
	return c && grid.contains(c) ? Number(c.dataset.i) : -1;
};
const cellOf = (target) => {
	const c = target?.closest?.(".pl-cell");
	return c ? Number(c.dataset.i) : -1;
};
const other = (which) => (which === 1 ? 2 : 1);

function endStroke() {
	if (press) {
		clearTimeout(press.timer);
		press = null;
	}
	if (stroke) {
		stroke = null;
		countEl.hidden = true;
		if (board) renderCells();
	}
}

/** The run from the press's cell to cell `to`, along the row or the column it leans to. */
function runTo(from, to) {
	const n = board.p.n;
	const r0 = Math.floor(from / n);
	const c0 = from % n;
	const r1 = Math.floor(to / n);
	const c1 = to % n;
	const axis = Math.abs(c1 - c0) >= Math.abs(r1 - r0) ? "row" : "col";
	const out = [];
	if (axis === "row") for (let c = c0; ; c += Math.sign(c1 - c0) || 1) { out.push(r0 * n + c); if (c === c1) break; }
	else for (let r = r0; ; r += Math.sign(r1 - r0) || 1) { out.push(r * n + c0); if (r === r1) break; }
	return { cells: out, axis };
}

/** Show a stroke's run before it goes down: what applyStroke would do, on a copy. */
function preview(cells, which, x, y) {
	const copy = board.marks.slice();
	const r = applyStroke(board.p, copy, cells, which, "unlimited");
	const grew = !stroke?.cells || cells.length !== stroke.cells.length;
	stroke = { ...(stroke ?? {}), cells, which, preview: r.changed, previewTarget: r.target };
	if (grew && cells.length > 1) {
		feel.tap();
		feel.buzz(3);
	}
	countEl.textContent = r.target === 0 ? `−${r.changed.length}` : String(cells.length);
	countEl.style.left = `${x}px`;
	countEl.style.top = `${y - 34}px`;
	countEl.hidden = cells.length < 2;
	renderCells();
}

scroller.addEventListener("contextmenu", (e) => e.preventDefault());
scroller.addEventListener("pointerdown", (e) => {
	keys = false;
	pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
	try {
		scroller.setPointerCapture(e.pointerId);
	} catch {}
	if (pointers.size === 2) {
		// A second finger: a pinch (and a pan with it), never a stroke.
		endStroke();
		const [a, b] = [...pointers.values()];
		const box = scroller.getBoundingClientRect();
		const ax = (a.x + b.x) / 2 - box.left;
		const ay = (a.y + b.y) / 2 - box.top;
		pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cs, sl: scroller.scrollLeft, st: scroller.scrollTop, ax, ay, k: 1, x: ax, y: ay };
		grid.style.transformOrigin = "0 0";
		grid.style.willChange = "transform";
		return;
	}
	if (pointers.size > 2) return;
	const cell = cellOf(e.target);
	if (e.button > 2 || e.button === 1) return;
	// A right click is the other mark, at once (a drag from it too).
	const right = e.pointerType === "mouse" && e.button === 2;
	press = { id: e.pointerId, cell, x0: e.clientX, y0: e.clientY, held: right, moved: false, type: e.pointerType, which: right ? other(tool) : tool, pan: cell < 0 || !canAct() };
	if (cell >= 0 && canAct() && !right) {
		const p = press;
		p.timer = setTimeout(() => {
			if (press !== p || p.moved) return;
			// Held still: this press puts down the other mark.
			p.held = true;
			p.which = other(tool);
			feel.tap();
			feel.buzz(12);
			mark = -1;
			preview([cell], p.which, p.x0, p.y0);
		}, HOLD_MS);
	}
});
scroller.addEventListener("pointermove", (e) => {
	const pt = pointers.get(e.pointerId);
	if (!pt) return;
	const dx = e.clientX - pt.x;
	const dy = e.clientY - pt.y;
	pt.x = e.clientX;
	pt.y = e.clientY;
	if (pinch && pointers.size === 2) {
		const [a, b] = [...pointers.values()];
		const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
		zoomed = true;
		const box = scroller.getBoundingClientRect();
		pinchTo(d / pinch.d, (a.x + b.x) / 2 - box.left, (a.y + b.y) / 2 - box.top);
		return;
	}
	if (!press || press.id !== e.pointerId) return;
	if (!press.moved && Math.hypot(e.clientX - press.x0, e.clientY - press.y0) > (SLOP[press.type] ?? 8)) {
		press.moved = true;
		clearTimeout(press.timer);
		if (!press.pan) mark = -1;
	}
	if (!press.moved) return;
	if (press.pan) {
		scroller.scrollLeft -= dx;
		scroller.scrollTop -= dy;
		return;
	}
	if (!canAct()) return endStroke();
	// Off the sheet: let go there and nothing goes down.
	if (offSheet(e.clientX, e.clientY)) {
		if (!stroke?.off) {
			stroke = { ...(stroke ?? {}), off: true, preview: [] };
			feel.tap();
			renderCells();
		}
		countEl.textContent = "CANCEL";
		countEl.style.left = `${e.clientX}px`;
		countEl.style.top = `${e.clientY - 34}px`;
		countEl.hidden = false;
		return;
	}
	if (stroke?.off) stroke.off = false;
	const to = cellAt(e.clientX, e.clientY);
	if (to >= 0) {
		const run = runTo(press.cell, to);
		stroke = { ...(stroke ?? {}), axis: run.axis };
		preview(run.cells, press.which, e.clientX, e.clientY);
	}
	edgeScroll(e.clientX, e.clientY);
});

/** Is (x, y) off the sheet's scroll box? A stroke let go there is cancelled. */
function offSheet(x, y) {
	const b = scroller.getBoundingClientRect();
	return x < b.left || x > b.right || y < b.top || y > b.bottom;
}

/** A run dragged to the edge of a sheet bigger than the screen scrolls it on. */
function edgeScroll(x, y) {
	const box = scroller.getBoundingClientRect();
	const m = 22;
	const sx = x > box.right - m ? 8 : x < box.left + clueW + m ? -8 : 0;
	const sy = y > box.bottom - m ? 8 : y < box.top + clueH + m ? -8 : 0;
	if (sx) scroller.scrollLeft += sx;
	if (sy) scroller.scrollTop += sy;
}

/**
 * A pinch moves no layout while the fingers move: the grid is scaled by `k`
 * with a transform, the point first under the fingers kept under their
 * midpoint (x, y in the scroller). Letting go sets the cell size once.
 */
function pinchTo(k, x, y) {
	k = Math.max(lowest() / pinch.cs, Math.min(MAX_CS / pinch.cs, k));
	Object.assign(pinch, { k, x, y });
	if (pinch.raf) return;
	pinch.raf = requestAnimationFrame(() => {
		if (!pinch) return;
		pinch.raf = 0;
		const tx = pinch.x + pinch.sl - (pinch.sl + pinch.ax) * pinch.k;
		const ty = pinch.y + pinch.st - (pinch.st + pinch.ay) * pinch.k;
		grid.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${pinch.k.toFixed(4)})`;
	});
}
function endPinch() {
	const p = pinch;
	pinch = null;
	cancelAnimationFrame(p.raf);
	grid.style.transform = "";
	grid.style.willChange = "";
	if (p.k === 1) return;
	const v = Math.round(Math.max(lowest(), Math.min(MAX_CS, p.cs * p.k)));
	const real = v / p.cs;
	cs = v;
	grid.style.setProperty("--cs", `${cs}px`);
	scroller.scrollLeft = (p.sl + p.ax) * real - p.x;
	scroller.scrollTop = (p.st + p.ay) * real - p.y;
	zoomBox.hidden = false;
	renderMsg();
}

function lift(e, cancelled) {
	pointers.delete(e.pointerId);
	if (pointers.size < 2 && pinch) endPinch();
	if (!press || press.id !== e.pointerId) return;
	const p = press;
	const run = stroke?.cells;
	const off = !!stroke?.off || offSheet(e.clientX, e.clientY);
	endStroke();
	if (cancelled || p.pan || p.cell < 0) return;
	// A stroke or a hold let go off the sheet, or a drag brought back to its
	// first cell, is cancelled: nothing goes down (a miss under +10 s costs 10 s).
	if (off) return say("Cancelled.", 1400);
	if (p.moved) {
		if (run?.length > 1) return commit(run, p.which);
		return say("Cancelled.", 1400);
	}
	// Held (or a right click): the other mark, at once. Else a tap.
	if (p.held) return commit([p.cell], p.which);
	tap(p.cell);
}
scroller.addEventListener("pointerup", (e) => lift(e, false));
scroller.addEventListener("pointercancel", (e) => lift(e, true));

toolBtn.addEventListener("click", () => {
	tool = other(tool);
	feel.tap();
	render();
});

addEventListener("keydown", (e) => {
	if (state.phase !== "play" || !board) return;
	// A focused button (the switch, the zoom), field or link takes its own keys:
	// Enter or Space presses it, never a cell.
	if (e.target?.closest?.("button, input, select, textarea, a[href], [role=button], [role=switch]")) return;
	const n = board.p.n;
	const move = (dr, dc) => {
		keys = true;
		mark = -1;
		const r = Math.max(0, Math.min(n - 1, Math.floor(cur / n) + dr));
		const c = Math.max(0, Math.min(n - 1, (cur % n) + dc));
		cur = r * n + c;
		render();
		cellEls[cur]?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
	};
	if (e.key === "ArrowUp") move(-1, 0);
	else if (e.key === "ArrowDown") move(1, 0);
	else if (e.key === "ArrowLeft") move(0, -1);
	else if (e.key === "ArrowRight") move(0, 1);
	else if (e.key === "Enter" || e.key === " ") {
		keys = true;
		commit([cur], tool);
	} else if (e.key === "f" || e.key === "F") {
		keys = true;
		commit([cur], 1);
	} else if (e.key === "x" || e.key === "X") {
		keys = true;
		commit([cur], 2);
	} else if (e.key === "m" || e.key === "M") toolBtn.click();
	else if (e.key === "+" || e.key === "=") zoomIn.click();
	else if (e.key === "-") zoomOut.click();
	else if (e.key === "0") fitZoom(true);
	else return;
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
	lastRace = "";
	// A new host may have missed the last report.
	reportedAt = -Infinity;
	catchUp();
	render();
});
arcade.on("rejected", (m) => m?.reason && say(m.reason));
addEventListener("resize", () => fitZoom());
// The refit waits a frame: fitting resizes the grid inside the bay, and a
// resize inside the observer's own callback is a "ResizeObserver loop" error.
let refit = 0;
new ResizeObserver(() => {
	cancelAnimationFrame(refit);
	refit = requestAnimationFrame(() => fitZoom());
}).observe(bay);
setInterval(() => {
	if (state.phase !== "play" || !board) return;
	// A report lost on the way (the last one above all) is sent again; catchUp throttles itself.
	catchUp();
	const wasLocked = !lock.hidden;
	renderHud();
	renderGhost();
	renderLock();
	if (wasLocked && lock.hidden) {
		feel.tap();
		renderMsg();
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
	gallery = galleryAdd(store.get("gallery"), null);
	ghosts = ghostsFrom(store.get("ghosts"));
	storageReady = true;
	onState();
});

/** For the tests: the race as this phone sees it, and its own sheet. */
arcade.debug = () => {
	const sc = scored();
	return {
		phase: state.phase,
		match: state.match,
		race: state.race,
		size: state.size,
		mistakes: state.mistakes,
		daily: state.daily,
		puzzle: state.puzzle,
		toFill: state.toFill,
		progress: { ...state.progress },
		slips: { ...state.slips },
		left: { ...state.left },
		times: { ...state.times },
		winner: state.winner,
		players: [...state.players],
		you: me(),
		cs,
		twoTap: cs < TWO_TAP_CS,
		mark,
		cur,
		tool: tool === 1 ? "fill" : "cross",
		board: board
			? { marks: Array.from(board.marks).join(""), right: sc.right, wrong: sc.wrong, progress: sc.progress, slips: board.slips, done: board.doneMs != null, elapsed: Math.round(elapsed()), lockedMs: Math.max(0, Math.round(board.lockUntil - now())) }
			: null,
	};
};
