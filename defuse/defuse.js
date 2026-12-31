// defuse/defuse.js — Defuse, a mine-deduction race. An SDK v2 managed game.
//
// Alone it is a field against the clock: one deal, a timer, a best time per
// size. With friends (or bots) everybody gets **the same field**, opened at
// the same safe spot, and the first to clear every safe panel wins, watching
// each other's progress fill up as they go.
//
// The rules are defuse-rules.js `race()`: the platform runs them on the host,
// sends every phone its view, polls the bots, reports the result and draws
// the end card, and hands the race to the heir if the host leaves. This file
// is the page: the field this phone clears, which never leaves it — only
// "this many cleared, this many hits" does.
//
// The look is a bomb-disposal panel: armoured plates bolted to a dark
// backplate inside a hazard-striped bezel; a probed plate comes off to show
// a lit readout; a tag is a warning triangle stamped on. Every colour is the
// theme's (relative colours of its tokens), so it follows light, dark and
// neon.
//
// Input (Lokesh's brief, 2026-12-12): tap to probe, hold to tag (the plate
// sinks and fills while held), tap a number whose tags add up to open the
// rest round it. A PROBE / TAG switch swaps what a tap does (a hold does the
// other), a right click tags, and the keyboard does all of it. One finger
// that moves pans a field bigger than the screen, two pinch it, and − / +
// zoom it.

const DR = defuseRules;
const { SIZES, SIZE_IDS, PENALTY_MS, fieldFrom, openingOf, probe, chord, today, clock } = DR;

// The host's phone's last choices (size, on a hit) open a first game's setup.
let storage = {};
const rules = DR.race({ host: () => arcade.party?.host ?? null, last: () => ({ size: storage.size, onHit: storage.onHit, mode: storage.mode }) });
arcade.managed(rules);
const AM = arcadeModes;

// ------------------------------------------------------------------ chrome

const style = document.createElement("style");
style.textContent = `
	.g-stage { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; gap: 6px;
		padding: calc(env(safe-area-inset-top) + 52px) max(8px, env(safe-area-inset-right))
			max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left)); box-sizing: border-box; }
	/* The device is dark in every theme and mode (its backplate is the theme's
	   background, darkened to at most 30% lightness); its plates are the
	   theme's raised surface with a little of its ink, lit from above. */
	.df { --df-back: color-mix(in oklch, var(--bg) 70%, var(--ink) 30%); --df-back: oklch(from var(--bg) min(calc(l * 0.72), 0.3) c h);
		--df-plate: color-mix(in oklch, var(--surface-2) 90%, var(--ink) 10%);
		--df-hi: oklch(from var(--df-plate) calc(l + 0.07) c h); --df-lo: oklch(from var(--df-plate) calc(l * 0.72) c h);
		--df-led: var(--font-mono, ui-monospace, monospace);
		--df-screen: var(--df-back); --df-screen: oklch(from var(--df-back) calc(l * 0.8) c h);
		--df-led-ink: var(--warn); --df-led-1: var(--warn); --df-led-2: var(--warn); --df-led-3: var(--warn); --df-led-4: var(--warn);
		--df-led-1: oklch(from var(--warn) 0.66 calc(c * 0.8) h); --df-led-2: oklch(from var(--warn) 0.75 c h);
		--df-led-3: oklch(from var(--warn) 0.84 calc(c * 1.1) h); --df-led-4: oklch(from var(--warn) 0.93 calc(c * 0.7) h); }
	.df-hud.idle .df-read { visibility: hidden; }
	/* The readouts: charges left, the field, the clock. */
	.df-hud { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; width: 100%; max-width: 520px; }
	.df-read { display: flex; flex-direction: column; gap: 1px; font-size: 0.75rem; letter-spacing: 0.12em; color: var(--ink-2); }
	.df-read b { font-family: var(--df-led); font-size: 1.25rem; letter-spacing: 0.04em; color: var(--danger);
		text-shadow: 0 0 8px color-mix(in oklch, var(--danger) 55%, transparent); font-weight: 700; line-height: 1.1; }
	.df-read.right { text-align: right; align-items: flex-end; }
	.df-read.right b { color: var(--accent); text-shadow: 0 0 8px var(--accent-glow, transparent); }
	.df-title { text-align: center; font-size: 0.8rem; color: var(--ink-2); letter-spacing: 0.08em; }
	.df-title strong { display: block; font-family: var(--font-display, inherit); color: var(--ink); font-size: 1rem; letter-spacing: 0.14em; }
	.df-race { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; width: 100%; max-width: 520px; }
	.df-race:empty { display: none; }
	.df-racer { display: flex; flex-direction: column; gap: 3px; min-width: 76px; flex: 1 1 76px; max-width: 140px;
		font-size: 0.75rem; color: var(--ink-2); }
	.df-racer.me { color: var(--accent); }
	.df-racer.out { opacity: 0.55; }
	.df-racer span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.df-bar { height: 5px; border-radius: 3px; background: var(--surface-2); overflow: hidden; }
	.df-bar i { display: block; height: 100%; background: currentColor; transition: width 0.3s; }
	/* The field: plates on a backplate, in a hazard-striped bezel. */
	.df-bay { position: relative; flex: 1 1 auto; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; }
	.df-bezel { position: relative; display: flex; max-width: 100%; max-height: 100%; min-height: 0; padding: 6px; box-sizing: border-box;
		border-radius: 12px; background: repeating-linear-gradient(-45deg, var(--warn) 0 9px, var(--df-back) 9px 18px);
		box-shadow: 0 0 0 1px var(--rule), 0 10px 26px color-mix(in oklch, var(--ink) 22%, transparent); }
	.df-scroll { overflow: auto; max-width: 100%; max-height: 100%; min-height: 0; border-radius: 7px; background: var(--df-back);
		touch-action: none; overscroll-behavior: contain; scrollbar-width: thin; -webkit-user-select: none; user-select: none;
		-webkit-touch-callout: none; outline: none; }
	.df-scroll:focus-visible { box-shadow: 0 0 0 3px var(--accent); }
	.df-grid { display: grid; grid-template-columns: repeat(var(--cols), var(--cs)); grid-auto-rows: var(--cs); padding: 3px;
		width: max-content; font-size: calc(var(--cs) * 0.56); }
	.c { position: relative; box-sizing: border-box; border: 1.5px solid transparent; background-clip: padding-box; border-radius: 6px;
		display: grid; place-items: center; font-family: var(--df-led); font-weight: 700; line-height: 1; cursor: pointer;
		background-color: var(--df-plate);
		background-image: radial-gradient(circle, var(--df-lo) 0 1.6px, transparent 2.2px), linear-gradient(160deg, var(--df-hi), var(--df-plate) 55%);
		box-shadow: inset 0 -2px 0 var(--df-lo), inset 0 1px 0 var(--df-hi); }
	/* An opened panel is a lit readout set into the dark backplate: every
	   number in one amber family (the theme's warn hue), brighter, bolder and
	   glowing harder as it rises, so the count reads by its digit and its
	   heat, never by a colour code. */
	.c.o, .c.x { cursor: default; border-radius: 3px; background: var(--df-screen);
		background-image: linear-gradient(180deg, color-mix(in oklch, var(--df-led-ink) 6%, transparent), transparent 60%);
		box-shadow: inset 0 1px 3px color-mix(in oklch, var(--df-back) 80%, transparent), inset 0 0 0 1px color-mix(in oklch, var(--df-led-ink) 8%, transparent); }
	.c.o.n { cursor: pointer; color: var(--df-led-ink); text-shadow: 0 0 var(--glow, 4px) color-mix(in oklch, currentColor 70%, transparent); }
	.c.n1 { color: var(--df-led-1); font-weight: 500; --glow: 2px; }
	.c.n2 { color: var(--df-led-2); font-weight: 600; --glow: 4px; }
	.c.n3 { color: var(--df-led-3); font-weight: 700; --glow: 6px; }
	.c.n4, .c.n5, .c.n6, .c.n7, .c.n8 { color: var(--df-led-4); font-weight: 800; --glow: 9px; }
	.c svg { width: 72%; height: 72%; pointer-events: none; }
	.c.t svg .tri { fill: var(--warn); stroke: var(--df-lo); }
	.c.t svg .bang { fill: var(--df-back); }
	.c.t.good svg .tri { fill: var(--good); }
	.c.x svg .body { fill: var(--df-plate); } .c.x svg .led { fill: var(--danger); }
	.c.boom { background: var(--danger); box-shadow: inset 0 0 0 2px color-mix(in oklch, var(--danger) 50%, var(--ink)); }
	.c.boom svg .body { fill: var(--bg); } .c.boom svg .led { fill: var(--warn); }
	.c.wrong::after { content: ""; position: absolute; inset: 18%; background: linear-gradient(45deg, transparent 44%, var(--danger) 44% 56%, transparent 56%),
		linear-gradient(-45deg, transparent 44%, var(--danger) 44% 56%, transparent 56%); }
	.c.cur { outline: 3px solid var(--accent); outline-offset: -3px; z-index: 1; }
	/* A plate marked by a first tap (plates under 44px): lifted, ringed and lit, waiting for the second. */
	.c.mark { outline: 3px solid var(--accent); outline-offset: -1px; z-index: 2; transform: scale(1.12);
		box-shadow: 0 0 0 5px color-mix(in oklch, var(--accent) 35%, transparent), 0 6px 14px color-mix(in oklch, var(--ink) 30%, transparent); }
	/* A plate held down: it sinks, and fills from the bottom until it is tagged. */
	.c.hold { animation: df-sink var(--hold, 330ms) ease-out forwards; overflow: hidden; }
	.c.hold::before { content: ""; position: absolute; inset: 0; border-radius: inherit; transform-origin: bottom;
		background: color-mix(in oklch, var(--warn) 55%, transparent); animation: df-fill var(--hold, 330ms) linear forwards; }
	@keyframes df-sink { to { transform: scale(0.84); box-shadow: inset 0 1px 0 var(--df-lo); } }
	@keyframes df-fill { from { transform: scaleY(0); } to { transform: scaleY(1); } }
	.c.stamp svg { animation: df-stamp 220ms cubic-bezier(0.3, 1.6, 0.5, 1) both; }
	@keyframes df-stamp { from { transform: scale(1.8) rotate(var(--tilt, 8deg)); opacity: 0; } to { transform: none; opacity: 1; } }
	.c.pop { animation: df-pop 260ms ease-out both; animation-delay: var(--d, 0ms); }
	@keyframes df-pop { from { transform: scale(0.55); opacity: 0.2; } to { transform: none; opacity: 1; } }
	.c.nudge { animation: df-nudge 240ms ease-in-out; }
	@keyframes df-nudge { 25% { transform: translateX(-2px); } 75% { transform: translateX(2px); } }
	@media (prefers-reduced-motion: reduce) { .c.hold, .c.hold::before, .c.stamp svg, .c.pop, .c.nudge { animation: none; } .c.hold { transform: scale(0.9); } .c.hold::before { transform: none; } }
	/* The lock after a hit: the panel rearms. */
	.df-lock { position: absolute; inset: 0; display: grid; place-content: center; gap: 6px; text-align: center; z-index: 3; border-radius: 12px;
		background: color-mix(in oklch, var(--danger) 22%, color-mix(in oklch, var(--bg) 70%, transparent)); color: var(--ink);
		pointer-events: none; /* a pan still works; canAct() holds probes and tags */ }
	.df-lock[hidden] { display: none; }
	.df-lock b { font-family: var(--df-led); font-size: 3rem; color: var(--danger); text-shadow: 0 0 14px color-mix(in oklch, var(--danger) 60%, transparent); }
	.df-lock span { font-size: 0.8rem; letter-spacing: 0.14em; }
	.df-lock i { display: block; height: 4px; width: 160px; border-radius: 2px; background: var(--danger); transform-origin: left; justify-self: center; }
	/* The controls under the field. */
	.df-tools { display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%; max-width: 520px; }
	.df-mode { position: relative; display: grid; grid-template-columns: 1fr 1fr; min-height: 46px; width: 190px; padding: 3px; border-radius: 23px;
		border: 2px solid var(--rule); background: var(--df-back); color: var(--ink); font: inherit; cursor: pointer; }
	.df-mode::before { content: ""; position: absolute; top: 3px; bottom: 3px; left: 3px; width: calc(50% - 3px); border-radius: 20px;
		background: var(--accent); transition: transform 0.18s cubic-bezier(0.3, 1.4, 0.5, 1); }
	.df-mode[aria-checked="true"]::before { transform: translateX(100%); background: var(--warn); }
	.df-mode span { position: relative; display: grid; place-items: center; font-size: 0.78rem; letter-spacing: 0.12em;
		color: var(--ink-2); color: oklch(from var(--ink-2) max(l, 0.78) c h); }
	.df-mode[aria-checked="false"] span:first-of-type, .df-mode[aria-checked="true"] span:last-of-type { color: var(--on-accent, var(--bg)); font-weight: 700; }
	@media (prefers-reduced-motion: reduce) { .df-mode::before { transition: none; } }
	.df-zoom { display: flex; gap: 6px; }
	.df-zoom[hidden] { display: none; }
	.df-zoom button { width: 46px; height: 46px; border-radius: 12px; border: 2px solid var(--rule); background: var(--surface);
		color: var(--ink); font: inherit; font-size: 1.3rem; cursor: pointer; }
	.df-msg { min-height: 1.2em; font-size: 0.78rem; color: var(--ink-2); text-align: center; }
	/* The setup (the host's), and the next game's line at the end. */
	.df-setup { display: flex; flex-direction: column; gap: 12px; align-items: center; width: 100%; max-width: 380px; overflow-y: auto; max-height: 100%; }
	.df-setup h2 { margin: 0; font-family: var(--font-display, inherit); font-weight: normal; font-size: 1.7rem; letter-spacing: 0.18em; color: var(--ink); }
	.df-stripe { width: 100%; height: 8px; border-radius: 4px; background: repeating-linear-gradient(-45deg, var(--warn) 0 9px, var(--df-back) 9px 18px); }
	.df-hint { font-size: 0.8rem; color: var(--ink-2); text-align: center; line-height: 1.45; }
	.df-opt { display: flex; flex-direction: column; gap: 4px; width: 100%; }
	.df-opt > span { font-size: 0.75rem; color: var(--ink-2); letter-spacing: 0.1em; }
	.df-opt > div { display: grid; grid-template-columns: repeat(var(--n, 2), 1fr); gap: 8px; }
	.df-opt button { min-height: 52px; border-radius: 8px; border: 2px solid var(--rule); background: var(--surface); color: var(--ink);
		font: inherit; font-size: 0.85rem; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding: 4px; }
	.df-opt button small { font-size: 0.75rem; color: var(--ink-3, var(--ink-2)); }
	.df-opt button.on { border-color: var(--accent); color: var(--accent); }
	.df-opt button.locked { border-style: dashed; }
	.df-go { display: flex; flex-direction: column; gap: 8px; width: 100%; }
	.df-go .neon-btn { min-height: 48px; width: 100%; }
	.df-next { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%; max-width: 420px; font-size: 0.85rem; color: var(--ink-2); text-align: center; }
	.df-next[hidden] { display: none; }
	.df-next b { color: var(--ink); font-weight: 600; }
	.df-next-line { display: flex; align-items: center; justify-content: center; gap: 4px 10px; flex-wrap: wrap; }
	.df-next .neon-btn { min-height: 44px; min-width: 44px; padding: 8px 14px; font-size: 0.85rem; }
	/* The end card's choices: label beside its buttons (as Pairs and Stack Up), so the panel stays above the card at 354x696. */
	.df-next .df-opt { flex-direction: row; align-items: center; gap: 6px; }
	.df-next .df-opt > span { flex: none; width: 4.6em; text-align: left; }
	.df-next .df-opt > div { flex: 1 1 auto; gap: 6px; min-width: 0; }
	.df-next .df-opt button { min-height: 44px; font-size: 0.8rem; padding: 2px 3px; line-height: 1.1; }
	/* The blast: a flash and shards, over everything, never caught by a tap. */
	.df-fx { position: fixed; inset: 0; pointer-events: none; z-index: 40; overflow: hidden; }
	.df-fx i { position: absolute; left: 0; top: 0; will-change: transform, opacity; }
`;
document.head.append(style);

const el = (tag, className, text) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text != null) node.textContent = text;
	return node;
};

const stage = el("div", "g-stage df");
const hud = el("div", "df-hud");
const chargesEl = el("div", "df-read");
const titleEl = el("div", "df-title");
const clockEl = el("div", "df-read right");
hud.append(chargesEl, titleEl, clockEl);
hud.setAttribute("role", "status");
hud.setAttribute("aria-live", "off");
const raceEl = el("div", "df-race");
const nextEl = el("div", "df-next");
nextEl.hidden = true;
const bay = el("div", "df-bay");
const bezel = el("div", "df-bezel");
const scroller = el("div", "df-scroll");
scroller.tabIndex = 0;
scroller.setAttribute("aria-label", "The field. Arrow keys move, Enter or Space probes (or opens round a number), F tags, M switches probe and tag.");
const grid = el("div", "df-grid");
grid.setAttribute("role", "grid");
scroller.append(grid);
const lock = el("div", "df-lock");
lock.hidden = true;
const lockNum = el("b");
const lockBar = el("i");
lock.append(el("span", null, "REARMING"), lockNum, lockBar);
bezel.append(scroller, lock);
const setupEl = el("div", "df-setup");
bay.append(bezel, setupEl);
const tools = el("div", "df-tools");
const modeBtn = el("button", "df-mode");
modeBtn.type = "button";
modeBtn.setAttribute("role", "switch");
modeBtn.setAttribute("aria-label", "Tap tags instead of probing");
modeBtn.append(el("span", null, "PROBE"), el("span", null, "TAG"));
const zoomBox = el("div", "df-zoom");
const zoomOut = el("button", null, "−");
zoomOut.type = "button";
zoomOut.setAttribute("aria-label", "Zoom out");
const zoomIn = el("button", null, "+");
zoomIn.type = "button";
zoomIn.setAttribute("aria-label", "Zoom in");
zoomBox.append(zoomOut, zoomIn);
tools.append(modeBtn, zoomBox);
const msg = el("div", "df-msg");
msg.setAttribute("aria-live", "polite");
stage.append(hud, raceEl, nextEl, bay, tools, msg);
const fx = el("div", "df-fx");
document.body.append(stage, fx);

const TAG_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="tri" stroke-width="1.5" stroke-linejoin="round" d="M12 2.5 22.5 20.5H1.5Z"/><rect class="bang" x="10.6" y="8" width="2.8" height="7" rx="1.2"/><circle class="bang" cx="12" cy="17.6" r="1.5"/></svg>';
const CHARGE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect class="body" x="3" y="7" width="18" height="12" rx="3"/><rect class="body" x="9" y="3.5" width="6" height="4" rx="1"/><circle class="led" cx="12" cy="13" r="2.6"/></svg>';

// ------------------------------------------------------------------ state
//
// `state` is this phone's view of the race; the panels this phone has
// opened and tagged are its own (`board`).

let state = { match: 0, phase: "setup", size: "small", onHit: "penalty", mode: "normal", pick: "normal", limit: null, daily: null, field: null, toClear: 0, progress: {}, hits: {}, out: {}, times: {}, winner: null, players: [] };

const store = {
	get: (key) => storage[key],
	set(key, value) {
		storage[key] = value;
		arcade.send("store.set", { key, value });
	},
};
let ladder = AM.readLadder(null); // solves per size on this phone, and what it has used (shared/modes.js)
let best = {}; // size → ms
let dailyDone = {}; // "date:size" → ms

let board = null; // { match, f, open, tags, blown, opening, hits, out, startedAt, doneMs, lockUntil }
let mode = "probe"; // what a tap does: "probe" | "tag"
let cur = -1; // the keyboard's panel
let keys = false; // the keyboard is in use: show its panel
// Plates smaller than a fingertip take two taps (Lokesh, 2026-12-12): the
// first marks the plate, a second on it does what a tap does, and a tap on
// another plate moves the mark. A miss costs a hit, so it is never one tap
// under 44px. Holds, right clicks and the keys act at once, as ever.
const TWO_TAP_CS = 44;
let mark = -1; // the plate a first tap marked
let finishedMatch = 0;

const me = () => arcade.party?.self ?? null;
const isHost = () => arcade.isHost();
const nameOf = (id) => arcade.party?.members.find((m) => m.id === id)?.name ?? "Player";
const players = () => state.players;
const playing = () => players().includes(me());
const now = () => performance.now();
const reduced = () => feel.reduced();
// Zen: a hit is counted and nothing more; sprint: a countdown (the host's clock decides).
const zenMode = () => state.mode === "zen";
const sprintMode = () => state.mode === "sprint" && state.limit != null;
const alone = () => players().length === 1;
const outOnHit = () => state.onHit === "out" && !zenMode();
const MODE_LABEL = { normal: "NORMAL", zen: "ZEN", sprint: "SPRINT" };
const MODE_SMALL = { normal: "the clock runs", zen: "no clock, no losing", sprint: "Small, 90 s" };
const sizeLabel = (id) => SIZES[id]?.label ?? id;

// --------------------------------------------------------------- the board

/**
 * This race's board as saved on this phone (`current`), so a reload mid-race
 * picks up where it was: the panels opened and tagged, the hits, the clock
 * (still running while the frame reloaded) and what is left of a lock.
 * Keyed by the race (match, field, daily); any other race's is ignored.
 */
const boardKey = () => `${state.match}:${state.daily ?? "new"}:${state.field?.start}:${state.field?.mines}`;
const bits = (text, n) => (typeof text === "string" && text.length === n ? Uint8Array.from(text, (ch) => (ch === "1" ? 1 : 0)) : null);

function openBoard() {
	mark = -1;
	const f = fieldFrom(state.field);
	const opening = openingOf(f);
	// A size played or picked anywhere (solo or at a table, host or guest) is never locked afterwards.
	const used = AM.markUsed(ladder, [state.size, state.sizePick].filter((z) => SIZES[z]));
	if (used !== ladder) {
		ladder = used;
		store.set("ladder", ladder);
	}
	const saved = store.get("current");
	const resume = saved?.key === boardKey() ? saved : null;
	const away = resume ? Math.max(0, Date.now() - (resume.savedAt ?? Date.now())) : 0;
	const open = (resume && bits(resume.open, f.N)) || opening;
	board = {
		match: state.match,
		f,
		open,
		tags: (resume && bits(resume.tags, f.N)) || new Uint8Array(f.N),
		blown: (resume && bits(resume.blown, f.N)) || new Uint8Array(f.N),
		opening: opening.reduce((a, b) => a + b, 0),
		hits: resume?.hits | 0,
		out: !!resume?.out,
		startedAt: now() - (resume ? (resume.elapsed ?? 0) + away : 0),
		doneMs: Number.isFinite(resume?.doneMs) ? resume.doneMs : null,
		lockUntil: resume ? now() + Math.max(0, (resume.lockLeft ?? 0) - away) : 0,
	};
	for (let i = 0; i < f.N; i++) if (opening[i]) board.open[i] = 1;
	cur = f.start;
	mode = "probe";
	build();
	fitZoom(true);
	// Start on the opening, in the middle of the screen.
	requestAnimationFrame(() => centreOn(f.start));
}

const elapsed = () => (board ? board.doneMs ?? now() - board.startedAt : 0);
const cleared = () => (board ? board.open.reduce((a, b) => a + b, 0) - board.opening : 0);
const locked = () => !!board && board.lockUntil > now();
const canAct = () => !!board && playing() && state.phase === "play" && board.doneMs == null && !board.out && !board.timedOut && !state.out?.[me()] && !locked();

/** A sprint's clock: out of time, this phone says so and the host, on its own clock, agrees (said again each second until it does). */
function checkClock() {
	if (!board || !sprintMode() || state.phase !== "play" || board.doneMs != null || board.out) return;
	if (elapsed() < state.limit) return;
	const first = !board.timedOut;
	board.timedOut = true;
	if (playing()) arcade.act({ timeout: state.match });
	if (first) render();
}

/** Keep this race's board on the phone (see boardKey), on every probe and tag. */
function save() {
	if (!board || !playing() || state.phase !== "play") return;
	const str = (a) => Array.from(a).join("");
	store.set("current", {
		key: boardKey(),
		open: str(board.open),
		tags: str(board.tags),
		blown: str(board.blown),
		hits: board.hits,
		out: board.out,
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
	const done = c === state.toClear && !board.out;
	if (done && board.doneMs == null) board.doneMs = elapsed();
	reportedAt = now();
	arcade.act({ progress: { match: state.match, cleared: c, hits: board.hits, ms: done ? Math.round(board.doneMs) : null } });
}
/**
 * Report again when the host's view is behind this phone (a report lost to
 * a dropped link, a new host, a reload): more cleared, more hits, done or out
 * here but not there. At most once a second while one may be in flight.
 */
function catchUp() {
	if (!board || !playing() || state.phase !== "play" || now() - reportedAt < 1000) return;
	const self = me();
	const behind = cleared() > (state.progress?.[self] ?? 0) || board.hits > (state.hits?.[self] ?? 0) || (board.out && !state.out?.[self]) || (board.doneMs != null && state.phase === "play");
	if (behind) report();
}

/** A probe's (or a chord's) outcome on this phone: panels opened, charges hit. */
function land(r, from) {
	if (!r) return;
	if (r.opened.length) {
		cascade(r.opened, from);
		if (r.opened.length > 1) feel.place(0.55);
		else feel.tap();
		feel.buzz(r.opened.length > 1 ? 8 : 4);
	}
	for (const k of r.hit) {
		board.blown[k] = 1;
		board.tags[k] = 0;
		board.hits++;
		blast(k);
	}
	if (r.hit.length && !zenMode()) {
		if (state.onHit === "out") board.out = true;
		else board.lockUntil = Math.max(now(), board.lockUntil) + PENALTY_MS * r.hit.length;
	}
	if (cleared() === state.toClear && !board.out) {
		// Cleared: every charge is tagged for you, in the all-clear colour.
		board.doneMs = elapsed();
		for (let i = 0; i < board.f.N; i++) if (board.f.mines[i] && !board.blown[i]) board.tags[i] = 1;
		feel.win();
		feel.buzz(40);
	}
	report();
	save();
	render();
}

function probeAt(i) {
	if (!canAct()) return;
	if (board.open[i]) return chordAt(i);
	if (board.tags[i] || board.blown[i]) {
		nudge(i);
		say("Tagged. Hold it (or TAG and tap) to take the tag off.");
		return;
	}
	land(probe(board.f, board.open, board.tags, i), i);
}

function chordAt(i) {
	if (!canAct() || !board.open[i]) return;
	const known = board.tags.map((t, k) => t || board.blown[k]);
	const r = chord(board.f, board.open, known, i);
	if (!r) {
		const n = board.f.counts[i];
		if (n > 0) {
			nudge(i);
			feel.tap();
			let tagged = 0;
			for (const k of board.f.nb[i]) if (!board.open[k] && known[k]) tagged++;
			say(tagged > n ? `Too many tags round this ${n}: ${tagged}. Take one off.` : `Tag ${n} round it first, then tap the ${n}.`);
		}
		return;
	}
	if (!r.opened.length && !r.hit.length) return;
	land(r, i);
}

function tagAt(i) {
	if (!canAct() || board.open[i] || board.blown[i]) return;
	board.tags[i] ^= 1;
	if (board.tags[i]) {
		feel.place(0.8);
		feel.buzz(14);
		stampLater.add(i);
	} else feel.tap();
	save();
	render();
}

/** A finger's or the mouse's tap on plate i: at once, or on plates under TWO_TAP_CS the second tap on a marked plate. */
function tap(i) {
	if (!board || i < 0) return;
	const idle = (board.open[i] && !board.f.counts[i]) || board.blown[i]; // a blank or a blown plate: a tap does nothing to mark
	if (cs >= TWO_TAP_CS || i === mark || idle) return act(i);
	mark = i;
	feel.tap();
	say(board.open[i] ? "Tap the number again to open round it." : mode === "tag" ? "Tap it again to tag it." : "Tap it again to probe it.");
	render();
}

/** What a tap does (`hold`: what a hold does, the other one). */
function act(i, hold = false) {
	if (!board || i < 0) return;
	mark = -1;
	const tag = (mode === "tag") !== hold;
	if (board.open[i]) chordAt(i);
	else if (tag) tagAt(i);
	else probeAt(i);
}

/** The host deals. `how`: "daily" or "new". */
function startField(how) {
	if (!isHost()) return;
	// A solo player's size is the hardest open one at or below the pick (a sprint is Small anyway).
	if (alone() && state.mode !== "sprint" && !sizeOpen(state.size)) arcade.act({ size: AM.clampTier(ladder, SIZE_IDS, state.size) });
	arcade.act({ start: how });
}

let lastMatch = 0;
/** Whatever just changed in `state`, catch the board and the screen up. */
function onState() {
	// The board waits for this phone's storage: a saved race may be in it.
	if (!storageReady) return;
	if (state.phase !== "setup" && state.field && board?.match !== state.match) {
		openBoard();
		report();
	}
	catchUp();
	if (state.phase === "setup") board = null;
	if (state.phase === "over") finish();
	if (state.phase === "play" && arcade.isHost() && (storage.size !== (state.sizePick ?? state.size) || storage.onHit !== state.onHit || storage.mode !== state.pick)) {
		// The choices played, remembered on the host's device for its next first game.
		// (A sprint plays Small whatever the pick: the pick is what is kept.)
		store.set("size", state.sizePick ?? state.size);
		store.set("onHit", state.onHit);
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
// BOARD shows this phone's field with every charge shown, and the host's
// "Next game: … · CHANGE".

function finish() {
	const self = me();
	if (finishedMatch === state.match) return;
	finishedMatch = state.match;
	// The race is over: its saved board goes (a reload now opens nothing).
	if (store.get("current")) store.set("current", null);
	const mine = state.times[self] ?? (board?.doneMs != null ? Math.round(board.doneMs) : null);
	if (state.winner === self && mine != null) {
		// Any solve, in any mode, counts towards the next size.
		ladder = AM.recordSolve(ladder, state.size);
		store.set("ladder", ladder);
		if (state.mode === "normal" && !(best[state.size] <= mine)) {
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
// phone says what PLAY AGAIN will deal — "Next game: Medium · new field ·
// +15 s · CHANGE" — and CHANGE picks it. The pick goes to the host's own
// rules (the platform takes no moves after the end; the host's rules are the
// live ones) and to this device, for its next first game.

let choosingNext = false;
let lastNext = "";
const hitWords = (h) => (h === "out" ? "you're out" : "+15 s");
function nextGame() {
	if (state.phase !== "over" || !isHost()) return null;
	try {
		return rules.nextGame();
	} catch {
		return null;
	}
}
function pickNext(change) {
	if (change.size && !sizeOpen(change.size)) return;
	if (rules.setNext(change) !== undefined) return;
	const n = rules.nextGame();
	store.set("size", n.size);
	store.set("onHit", n.onHit);
	store.set("mode", n.mode);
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
	const change = el("button", "neon-btn df-next-change", choosingNext ? "DONE" : "CHANGE");
	change.type = "button";
	change.setAttribute("aria-label", choosingNext ? "Done choosing the next game" : "Change the next game's size, what a hit costs, or the field");
	change.onclick = () => {
		choosingNext = !choosingNext;
		renderNext();
	};
	const what = el("span");
	what.append(document.createTextNode("Next game: "), el("b", null, n.field === "daily"
		? `${SIZES[n.size].label} · today's field (normal) · ${hitWords(n.onHit)}`
		: `${n.mode === "sprint" ? "Small sprint" : SIZES[n.size].label}${n.mode === "zen" ? " · zen" : ""} · new field · ${n.mode === "zen" ? "no losing" : hitWords(n.onHit)}`));
	const line = el("div", "df-next-line");
	line.append(what, change);
	if (!choosingNext) return void nextEl.replaceChildren(line);
	nextEl.replaceChildren(line, ...optionRows(n, pickNext, true));
}

/** A size a solo player may pick: a ladder (shared/modes.js) opens each after three solves of the one before. A table may pick any. */
const sizeOpen = (id) => !alone() || AM.isOpen(ladder, SIZE_IDS, id);

/** The choices, as rows of buttons; `pick(change)` sends one. */
function optionRows(o, pick, withField = false) {
	const row = (label, key, list, current, n) => {
		const box = el("div", "df-opt");
		const group = el("div");
		group.style.setProperty("--n", String(n ?? list.length));
		group.setAttribute("role", "group");
		group.setAttribute("aria-label", label);
		for (const [value, text, small, lock] of list) {
			const b = el("button", (value === current && !lock ? "on" : "") + (lock ? " locked" : ""));
			b.type = "button";
			b.dataset[key] = value;
			b.setAttribute("aria-pressed", String(value === current && !lock));
			b.append(el("span", null, lock ? `🔒 ${text}` : text));
			if (lock) {
				b.append(el("small", "am-lock", AM.lockText(lock, sizeLabel)), AM.meter(lock.have, lock.need));
				b.setAttribute("aria-disabled", "true");
			} else if (small) b.append(el("small", null, small));
			b.addEventListener("click", () => (lock ? arcade.toast(AM.lockText(lock, sizeLabel)) : pick({ [key]: value })));
			group.append(b);
		}
		box.append(el("span", null, label), group);
		return box;
	};
	const locks = alone() ? AM.status(ladder, SIZE_IDS) : null;
	const sizes = SIZE_IDS.map((id) => {
		const z = SIZES[id];
		const lock = locks?.find((l) => l.tier === id);
		return [id, z.label.toUpperCase(), `${z.cols}×${z.rows} · ${z.mines}${best[id] ? ` · ${clock(best[id])}` : ""}`, lock && !lock.open ? lock : null];
	});
	const modes = AM.offeredFor(["normal", "zen", "sprint"], players().length);
	const rows = [
		row("MODE", "mode", modes.map((id) => [id, MODE_LABEL[id], MODE_SMALL[id]]), o.mode ?? "normal"),
		// A sprint is the Small field; zen has no hits to punish.
		...(o.mode === "sprint" ? [] : [row("SIZE", "size", sizes, o.size)]),
		...(o.mode === "zen" ? [] : [row("ON A HIT", "onHit", [["penalty", "+15 S", "keep going"], ["out", "YOU'RE OUT", "one and done"]], o.onHit)]),
	];
	if (withField) rows.push(row("FIELD", "field", [["new", "NEW FIELD"], ["daily", "TODAY'S FIELD"]], o.field));
	return rows;
}

// --------------------------------------------------------------- the screens

let lastSetup = "";
function renderSetup() {
	const key = JSON.stringify([state.phase, state.size, state.onHit, state.mode, isHost(), arcade.party?.host, players().length, best, dailyDone, ladder]);
	if (key === lastSetup) return;
	lastSetup = key;
	setupEl.replaceChildren();
	if (state.phase !== "setup") return;
	setupEl.append(el("h2", null, "DEFUSE"), el("div", "df-stripe"));
	if (!isHost()) {
		const host = nameOf(arcade.party?.host);
		setupEl.append(el("div", "df-hint", `${host} is setting up. Everybody gets the same field, opened at the same spot. First to clear it wins.`));
		setupEl.append(el("div", "df-hint", `${state.mode === "sprint" ? "Small sprint" : SIZES[state.size].label}${state.mode === "zen" ? " · zen" : ` · on a hit: ${hitWords(state.onHit)}`}`));
		return;
	}
	setupEl.append(el("div", "df-hint", players().length > 1
		? "Everybody gets the same field, opened at the same spot. First to clear every safe panel wins."
		: "Clear every safe panel. A number counts the charges touching it."));
	setupEl.append(...optionRows(state, (change) => {
		if (change.mode) store.set("mode", change.mode);
		arcade.act(change);
	}));
	const go = el("div", "df-go");
	const key2 = `${today()}:${state.size}`;
	const daily = el("button", "neon-btn neon-btn--accent", dailyDone[key2] ? `TODAY'S FIELD · DONE IN ${clock(dailyDone[key2])}` : state.mode === "normal" ? "TODAY'S FIELD" : "TODAY'S FIELD · NORMAL");
	daily.type = "button";
	daily.dataset.start = "daily";
	daily.addEventListener("click", () => startField("daily"));
	const fresh = el("button", "neon-btn", "NEW FIELD");
	fresh.type = "button";
	fresh.dataset.start = "new";
	fresh.addEventListener("click", () => startField("new"));
	go.append(daily, fresh);
	setupEl.append(go);
	// The escape hatch for the impatient: open every size.
	const locks = alone() ? AM.status(ladder, SIZE_IDS) : null;
	if (locks && (ladder.all || locks.some((l) => !l.open))) {
		const all = el("button", "am-all", ladder.all ? "Lock sizes again" : "Unlock all sizes");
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
	if (ids.length < 2 || state.phase === "setup") return void raceEl.replaceChildren();
	const self = me();
	const total = state.toClear || 1;
	raceEl.replaceChildren(
		...[self, ...ids.filter((x) => x !== self)].filter((id) => ids.includes(id)).map((id) => {
			const left = !!state.left?.[id];
			const out = left || !!state.out?.[id];
			const r = el("div", "df-racer" + (id === self ? " me" : "") + (out ? " out" : ""));
			const done = state.progress[id] ?? 0;
			const hits = state.hits?.[id] ?? 0;
			r.append(el("span", null, `${id === self ? "You" : nameOf(id)} ${left ? "LEFT" : out ? "OUT" : `${Math.round((done / total) * 100)}%`}${hits && !out ? ` · ${hits}✶` : ""}`));
			const bar = el("div", "df-bar");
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
	if (state.phase === "setup" || !board) {
		mid = "SETUP";
	} else {
		const tagged = board.tags.reduce((a, b) => a + b, 0) + board.blown.reduce((a, b) => a + b, 0);
		left = String(board.f.total - tagged).padStart(2, "0");
		right = zenMode() ? "" : sprintMode() ? clock(Math.max(0, state.limit - elapsed())) : clock(elapsed());
		mid = `${SIZES[state.size].label}${state.daily ? " · DAILY" : ""}${state.mode !== "normal" ? ` · ${state.mode.toUpperCase()}` : ""}`;
	}
	const key = `${left}|${mid}|${right}|${state.mode}`;
	if (key === lastHud) return;
	lastHud = key;
	chargesEl.replaceChildren(el("span", null, "CHARGES"), el("b", null, left || "--"));
	titleEl.replaceChildren(el("strong", null, "DEFUSE"), document.createTextNode(mid));
	clockEl.replaceChildren(el("span", null, zenMode() && board ? "ZEN" : sprintMode() ? "LEFT" : "TIME"), el("b", null, right || "-:--"));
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
		const out = board.out || state.out?.[me()];
		text = !playing() ? "Watching the race."
			: board.timedOut ? "Time's up."
			: out ? (players().length > 1 ? "Blown. You're out; the race goes on." : "Blown.")
			: board.doneMs != null ? "All clear."
			: locked() ? "A hit: the panel is rearming."
			: zenMode() && board.hits ? `Hits so far: ${board.hits} (zen: just counted).`
			: mode === "tag" ? "TAG: a tap tags a plate, a hold probes it."
			// The dealer's fallback (no deal it tried cleared without a guess): say so.
			: state.field?.fair === false ? "This field may need a guess somewhere."
			: "Tap to probe, hold to tag. Tap a number to open round it.";
	} else if (state.phase === "over" && board) {
		const b = state.mode === "normal" ? best[state.size] : null;
		text = `${SIZES[state.size].label}${state.daily ? " · today's field" : ""}${state.mode !== "normal" ? ` · ${state.mode}` : ""}${b ? ` · your best ${clock(b)}` : ""}`;
	}
	if (sayUntil > now()) text = sayText;
	if (msg.textContent !== text) msg.textContent = text;
}
let sayText = "";
let sayUntil = 0;
function say(text) {
	sayText = text;
	sayUntil = now() + 2600;
	renderMsg();
}

function render() {
	if (!arcade.party) return;
	const setup = state.phase === "setup";
	bezel.hidden = setup || !board;
	bezel.style.display = bezel.hidden ? "none" : "";
	setupEl.style.display = setup ? "" : "none";
	tools.style.visibility = setup || !board ? "hidden" : "visible";
	modeBtn.setAttribute("aria-checked", String(mode === "tag"));
	renderSetup();
	renderRace();
	renderNext();
	renderHud();
	renderCells();
	renderLock();
	renderMsg();
}

// -------------------------------------------------------------- the plates

let cells = [];
let shown = []; // per cell: the class and content last drawn
const stampLater = new Set();

function build() {
	const { cols, rows, N } = board.f;
	grid.style.setProperty("--cols", String(cols));
	grid.setAttribute("aria-rowcount", String(rows));
	grid.setAttribute("aria-colcount", String(cols));
	const frag = document.createDocumentFragment();
	cells = Array.from({ length: N }, (_, i) => {
		const c = el("div", "c");
		c.dataset.i = String(i);
		c.setAttribute("role", "gridcell");
		frag.append(c);
		return c;
	});
	shown = Array(N).fill(null);
	grid.replaceChildren(frag);
}

/** Every plate as it should look now; only the ones that changed are touched. */
function renderCells() {
	if (!board || !cells.length) return;
	const { f, open, tags, blown } = board;
	const over = state.phase === "over" || board.out || state.out?.[me()];
	const clear = board.doneMs != null;
	for (let i = 0; i < f.N; i++) {
		let cls = "c";
		let body = "";
		let label;
		if (blown[i]) {
			cls += " boom";
			body = "charge";
			label = "blown charge";
		} else if (open[i]) {
			const n = f.counts[i];
			cls += n ? ` o n n${n}` : " o";
			body = n ? String(n) : "";
			label = n ? String(n) : "clear";
		} else if (tags[i]) {
			cls += " t" + (clear ? " good" : "") + (over && !f.mines[i] ? " wrong" : "");
			body = "tag";
			label = over && !f.mines[i] ? "tagged, no charge" : "tagged";
		} else if (over && f.mines[i]) {
			cls += " x";
			body = "charge";
			label = "charge";
		} else label = "shut";
		if (i === cur && keys) cls += " cur";
		if (i === mark && !over) cls += " mark";
		const c = cells[i];
		// A plate mid-animation keeps its animation class through a redraw.
		for (const k of ["hold", "pop", "nudge"]) if (c.classList.contains(k)) cls += ` ${k}`;
		if (stampLater.has(i)) {
			stampLater.delete(i);
			if (!reduced()) {
				cls += " stamp";
				c.style.setProperty("--tilt", `${(Math.random() * 24 - 12).toFixed(0)}deg`);
				setTimeout(() => c.classList.remove("stamp"), 260);
			}
		} else if (c.classList.contains("stamp")) cls += " stamp";
		const was = shown[i];
		if (was?.cls !== cls) c.className = cls;
		if (was?.body !== body) {
			if (body === "tag") c.innerHTML = TAG_SVG;
			else if (body === "charge") c.innerHTML = CHARGE_SVG;
			else c.textContent = body;
		}
		if (was?.label !== label) c.setAttribute("aria-label", `row ${Math.floor(i / f.cols) + 1} column ${(i % f.cols) + 1}, ${label}`);
		shown[i] = { cls, body, label };
	}
}

// ------------------------------------------------------------ feel: motion
//
// Lokesh, 2026-12-06: "make all interactions feel real". Panels opened by a
// probe come up in a wave from the plate probed, each a little late or early;
// a tag is stamped on at a tilt of its own; a hit blows: a flash, shards
// thrown at random, the panel shaken a different way each time, a boom and
// a buzz. Under prefers-reduced-motion nothing moves (the sound and buzz
// stay, and the end card is not held).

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

function cascade(opened, from) {
	if (reduced() || opened.length < 2) return;
	const cols = board.f.cols;
	const r0 = Math.floor(from / cols);
	const c0 = from % cols;
	let longest = 0;
	for (const k of opened) {
		const d = Math.min(420, Math.hypot(Math.floor(k / cols) - r0, (k % cols) - c0) * 26 + Math.random() * 40);
		longest = Math.max(longest, d);
		const c = cells[k];
		c.style.setProperty("--d", `${Math.round(d)}ms`);
		c.classList.add("pop");
		setTimeout(() => c.classList.remove("pop"), d + 300);
	}
	busy(longest + 300);
}

function nudge(i) {
	const c = cells[i];
	if (!c || reduced()) return;
	c.classList.remove("nudge");
	void c.offsetWidth;
	c.classList.add("nudge");
	setTimeout(() => c.classList.remove("nudge"), 260);
}

function blast(i) {
	feel.boom();
	feel.buzz(70 + Math.random() * 90);
	if (reduced()) return;
	const box = cells[i]?.getBoundingClientRect();
	if (!box) return;
	const x = box.left + box.width / 2;
	const y = box.top + box.height / 2;
	const rnd = (a, b) => a + Math.random() * (b - a);
	const colours = ["var(--danger)", "var(--warn)", "var(--ink)", "var(--danger)"];
	const flash = el("i");
	const r = box.width * rnd(0.5, 0.8);
	Object.assign(flash.style, { width: `${2 * r}px`, height: `${2 * r}px`, borderRadius: "50%", background: `radial-gradient(circle, var(--warn), color-mix(in oklch, var(--danger) 70%, transparent) 55%, transparent 70%)` });
	fx.append(flash);
	const fd = rnd(320, 520);
	flash.animate([{ transform: `translate(${x - r}px, ${y - r}px) scale(0.2)`, opacity: 1 }, { transform: `translate(${x - r}px, ${y - r}px) scale(${rnd(2.4, 3.6)})`, opacity: 0 }], { duration: fd, easing: "cubic-bezier(0.1, 0.7, 0.3, 1)" }).onfinish = () => flash.remove();
	const n = 7 + Math.floor(Math.random() * 7);
	let longest = fd;
	for (let k = 0; k < n; k++) {
		const s = el("i");
		const w = rnd(3, 8);
		const h = rnd(2, 6);
		Object.assign(s.style, { width: `${w}px`, height: `${h}px`, background: colours[k % colours.length], borderRadius: k % 3 ? "1px" : "50%" });
		fx.append(s);
		const a = rnd(0, Math.PI * 2);
		const dist = rnd(30, 120);
		const dur = rnd(420, 820);
		longest = Math.max(longest, dur);
		const spin = rnd(-540, 540);
		s.animate(
			[
				{ transform: `translate(${x}px, ${y}px) rotate(0deg)`, opacity: 1 },
				{ transform: `translate(${x + Math.cos(a) * dist}px, ${y + Math.sin(a) * dist + rnd(10, 40)}px) rotate(${spin}deg)`, opacity: 0 },
			],
			{ duration: dur, easing: "cubic-bezier(0.15, 0.8, 0.4, 1)" },
		).onfinish = () => s.remove();
	}
	// The panel jolts: a few hops in directions of their own, dying away.
	const hops = [];
	const amp = rnd(4, 9);
	for (let k = 0; k < 5; k++) {
		const a = rnd(0, Math.PI * 2);
		const m = amp * (1 - k / 5);
		hops.push({ transform: `translate(${(Math.cos(a) * m).toFixed(1)}px, ${(Math.sin(a) * m).toFixed(1)}px) rotate(${rnd(-1.2, 1.2).toFixed(2)}deg)` });
	}
	bezel.animate([{ transform: "none" }, ...hops, { transform: "none" }], { duration: rnd(320, 460), easing: "ease-out" });
	busy(longest);
}

// ------------------------------------------------------------- zoom and pan
//
// A panel is sized to fit the field to the screen, but never under MIN_CS
// (32 px: a thumb), so Small and Medium fit a 390 px phone whole and Large
// is bigger than the screen: one finger that moves pans it, two pinch, and
// − / + (or Ctrl and the wheel, or the keys) zoom it, down to the whole field.

const MIN_CS = 32;
const MAX_CS = 64;
let cs = 40;
let fitCs = 40; // the whole field on screen
let zoomed = false; // the player has zoomed: a resize keeps their size

function room() {
	// The bay's room, less the bezel's padding (6) and the grid's (3), each side.
	return { w: bay.clientWidth - 18, h: bay.clientHeight - 18 };
}
function setCs(next, anchor) {
	const lo = Math.min(MIN_CS, fitCs);
	const v = Math.round(Math.max(lo, Math.min(MAX_CS, next)));
	if (v === cs && !anchor?.force) return;
	// Keep the point under `anchor` (client x, y) where it is; without one, the view's middle.
	const box = scroller.getBoundingClientRect();
	const ax = anchor?.x != null ? anchor.x - box.left : scroller.clientWidth / 2;
	const ay = anchor?.y != null ? anchor.y - box.top : scroller.clientHeight / 2;
	const was = cs || v;
	const fx0 = (scroller.scrollLeft + ax - 3) / was;
	const fy0 = (scroller.scrollTop + ay - 3) / was;
	cs = v;
	grid.style.setProperty("--cs", `${cs}px`);
	scroller.scrollLeft = fx0 * cs + 3 - ax;
	scroller.scrollTop = fy0 * cs + 3 - ay;
	zoomBox.hidden = fitCs >= MIN_CS && cs <= Math.max(fitCs, MIN_CS);
}
function fitZoom(reset = false) {
	if (!board) return;
	const { w, h } = room();
	if (w <= 0 || h <= 0) return;
	fitCs = Math.max(12, Math.floor(Math.min(w / board.f.cols, h / board.f.rows)));
	if (reset) zoomed = false;
	const want = zoomed ? cs : Math.max(MIN_CS, Math.min(48, fitCs));
	// The view keeps its middle (2026-12-12: an anchor without a point and a
	// zero size made every refit scroll the field back to its corner).
	setCs(want, { force: true });
}
function centreOn(i) {
	if (!board) return;
	const x = (i % board.f.cols) * cs + 3 + cs / 2;
	const y = Math.floor(i / board.f.cols) * cs + 3 + cs / 2;
	scroller.scrollLeft = x - scroller.clientWidth / 2;
	scroller.scrollTop = y - scroller.clientHeight / 2;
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
// One pointer down on a plate: a press. Let go without moving and it is a
// tap; held still HOLD_MS it is a hold (the plate sinks and fills while it
// waits, from HOLD_SHOW_MS so a quick tap never flickers); moved past SLOP it
// is a pan, and nothing is probed. A second finger turns it into a pinch.

const HOLD_MS = 420;
const HOLD_SHOW_MS = 90;
const SLOP = { touch: 10, pen: 6, mouse: 5 };
const pointers = new Map(); // id → { x, y }
let press = null; // { id, cell, x0, y0, held, moved, timer, show, type }
let pinch = null; // { d, cs, sl, st, ax, ay, k, x, y }: see pinchTo

const cellOf = (target) => {
	const c = target?.closest?.(".c");
	return c ? Number(c.dataset.i) : -1;
};
function endPress() {
	if (!press) return;
	clearTimeout(press.timer);
	clearTimeout(press.show);
	cells[press.cell]?.classList.remove("hold");
	press = null;
}

scroller.addEventListener("contextmenu", (e) => e.preventDefault());
scroller.addEventListener("pointerdown", (e) => {
	keys = false;
	pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
	try {
		scroller.setPointerCapture(e.pointerId);
	} catch {}
	if (pointers.size === 2) {
		// A second finger: a pinch, never a probe.
		endPress();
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
	if (e.pointerType === "mouse" && e.button === 2) {
		// Desktop: a right click tags (or opens round a number, as a tap would).
		if (cell >= 0) act(cell, mode === "probe");
		return;
	}
	if (e.button > 0) return;
	press = { id: e.pointerId, cell, x0: e.clientX, y0: e.clientY, held: false, moved: false, type: e.pointerType };
	if (cell >= 0 && canAct() && !board.open[cell] && !board.blown[cell]) {
		const p = press;
		p.show = setTimeout(() => {
			// Under reduced motion the plate shows pressed, without the fill.
			if (press !== p) return;
			cells[cell].style.setProperty("--hold", `${HOLD_MS - HOLD_SHOW_MS}ms`);
			cells[cell].classList.add("hold");
		}, HOLD_SHOW_MS);
		p.timer = setTimeout(() => {
			if (press !== p) return;
			p.held = true;
			cells[cell].classList.remove("hold");
			act(cell, true);
		}, HOLD_MS);
	}
});
scroller.addEventListener("pointermove", (e) => {
	const p = pointers.get(e.pointerId);
	if (!p) return;
	const dx = e.clientX - p.x;
	const dy = e.clientY - p.y;
	p.x = e.clientX;
	p.y = e.clientY;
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
		clearTimeout(press.show);
		cells[press.cell]?.classList.remove("hold");
	}
	if (press.moved) {
		scroller.scrollLeft -= dx;
		scroller.scrollTop -= dy;
	}
});
/**
 * A pinch moves no layout while the fingers move (a relayout of 384 panels
 * per move stuttered on a slow phone): the grid is scaled by `k` with a
 * transform, the point first under the fingers kept under their midpoint
 * (x, y in the scroller). Letting go sets the panel size once (endPinch).
 */
function pinchTo(k, x, y) {
	const lo = Math.min(MIN_CS, fitCs);
	k = Math.max(lo / pinch.cs, Math.min(MAX_CS / pinch.cs, k));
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
	const v = Math.round(Math.max(Math.min(MIN_CS, fitCs), Math.min(MAX_CS, p.cs * p.k)));
	const real = v / p.cs;
	cs = v;
	grid.style.setProperty("--cs", `${cs}px`);
	scroller.scrollLeft = (p.sl + p.ax) * real - p.x;
	scroller.scrollTop = (p.st + p.ay) * real - p.y;
	zoomBox.hidden = fitCs >= MIN_CS && cs <= Math.max(fitCs, MIN_CS);
}

function lift(e, cancelled) {
	pointers.delete(e.pointerId);
	if (pointers.size < 2 && pinch) endPinch();
	if (!press || press.id !== e.pointerId) return;
	const p = press;
	endPress();
	if (cancelled || p.moved || p.held || p.cell < 0) return;
	tap(p.cell);
}
scroller.addEventListener("pointerup", (e) => lift(e, false));
scroller.addEventListener("pointercancel", (e) => lift(e, true));

modeBtn.addEventListener("click", () => {
	mode = mode === "tag" ? "probe" : "tag";
	feel.tap();
	render();
});

addEventListener("keydown", (e) => {
	if (state.phase !== "play" || !board) return;
	const { cols, rows } = board.f;
	const move = (dr, dc) => {
		keys = true;
		const r = Math.max(0, Math.min(rows - 1, Math.floor(cur / cols) + dr));
		const c = Math.max(0, Math.min(cols - 1, (cur % cols) + dc));
		cur = r * cols + c;
		render();
		cells[cur]?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
	};
	if (e.key === "ArrowUp") move(-1, 0);
	else if (e.key === "ArrowDown") move(1, 0);
	else if (e.key === "ArrowLeft") move(0, -1);
	else if (e.key === "ArrowRight") move(0, 1);
	else if (e.key === "Enter" || e.key === " ") {
		keys = true;
		act(cur);
	} else if (e.key === "f" || e.key === "F" || e.key === "t" || e.key === "T") {
		keys = true;
		if (board.open[cur]) chordAt(cur);
		else tagAt(cur);
	} else if (e.key === "m" || e.key === "M") modeBtn.click();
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
	// A new host may have missed the last report.
	reportedAt = -Infinity;
	catchUp();
	render();
});
arcade.on("rejected", (m) => m?.reason && say(m.reason));
addEventListener("resize", () => fitZoom());
// The refit waits a frame: fitting resizes the grid inside the bay, and a
// resize inside the observer's own callback is a "ResizeObserver loop"
// error (WebKit reports it as a page error; test-taps, 2026-12-12).
let refit = 0;
new ResizeObserver(() => {
	cancelAnimationFrame(refit);
	refit = requestAnimationFrame(() => fitZoom());
}).observe(bay);
setInterval(() => {
	if (state.phase !== "play" || !board) return;
	checkClock();
	const wasLocked = !lock.hidden;
	renderHud();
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
	// Nothing a player used before sizes were locked ever locks: any history with a size keeps it (and every one below it) open.
	ladder = AM.readLadder(store.get("ladder"));
	const was = ladder;
	ladder = AM.markUsed(ladder, [...Object.keys(best), ...Object.keys(dailyDone).map((k) => k.split(":")[1]), store.get("size")].filter((z) => SIZES[z]));
	if (ladder !== was) store.set("ladder", ladder);
	storageReady = true;
	onState();
});

/** For the tests: the race as this phone sees it, and its own board. */
arcade.debug = () => ({
	phase: state.phase,
	match: state.match,
	size: state.size,
	onHit: state.onHit,
	gameMode: state.mode,
	ladder,
	daily: state.daily,
	field: state.field,
	toClear: state.toClear,
	progress: { ...state.progress },
	hits: { ...state.hits },
	out: { ...state.out },
	winner: state.winner,
	players: [...state.players],
	board: board
		? { open: Array.from(board.open).join(""), tags: Array.from(board.tags).join(""), blown: Array.from(board.blown).join(""), cleared: cleared(), hits: board.hits, out: board.out, done: board.doneMs != null, lockedMs: Math.max(0, Math.round(board.lockUntil - now())) }
		: null,
	mode,
	cs,
	fitCs,
	cur,
	mark,
	twoTap: cs < TWO_TAP_CS,
});
