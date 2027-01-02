// bingo-night/bingo-night.js — Bingo Night: two presets, 1–25 · Take turns and the 75-ball caller. An SDK v2 managed game.
//
// The host picks the preset (and its settings) in the setup, before the first
// game only; "Next game: … · CHANGE" at the end changes them. The rules of
// both, behind one wrapper, are in bingo-night-turns-rules.js. This file is
// the page's shell (the setup, the next-game line, the keys) and the 75-ball
// caller's screen; the 1–25 screens are bingo-night-turns.js.
//
// The 75-ball caller:
//
// The caller is the host's: bingo-night-rules.js `bingo()` runs there, on
// the platform's tick, draws the balls and judges every claim against the
// balls it has called. This file is the page: the ball just called and the
// ones before it, this phone's own card, its daubs (which never leave the
// phone: they are for its player's eyes), and the BINGO button.
//
// The look is a bingo night of its own: a paper ticket with a coloured band
// per column, balls in the same five colours with a white face, and a soft
// ink dauber in the player's own seat colour that splats a little
// differently every time. Every colour is the theme's (its accent's hue
// turned round the wheel for the columns), so it follows light, dark and
// neon.
//
// Input: tap a called number to daub it (the longer the press, the bigger
// the splat; it lands where the finger did); an uncalled one shakes and
// stays clean. BINGO claims. The keyboard does all of it: arrows move over
// the card, Enter or Space daubs, B claims, C shows every ball called.

const BN = bingoNightRules;
const { LETTERS, FREE, PATTERNS, PATTERN_IDS, SPEEDS, SPEED_IDS, LOCKOUT_MS, READY_MS, colOf, callName, canDaub, patternCells } = BN;

// The host's phone's last choices (preset and both presets' settings) open a first game's setup.
const TR = bingoNightTurns;
let storage = {};
const CHOICE_KEYS = ["preset", "speed", "pattern", "target", "arrange", "call"];
const rules = TR.bingoNight({ host: () => arcade.party?.host ?? null, last: () => Object.fromEntries(CHOICE_KEYS.map((k) => [k, storage[k]])) });
arcade.managed(rules);

// ------------------------------------------------------------------ chrome

const style = document.createElement("style");
style.textContent = `
	.g-stage { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; gap: 6px;
		padding: calc(env(safe-area-inset-top) + 52px) max(8px, env(safe-area-inset-right))
			max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left)); box-sizing: border-box; }
	/* The five column colours: the theme's accent turned round the wheel, a
	   step lighter in the dark. At L 0.46 each is at least 4.5:1 against the
	   light paper, both ways: the ALL CALLS letters on it and the paper
	   letters on the headers (review of 2026-12-12: 0.56 gave 3.15–4.45). Older engines get the theme's first five
	   player colours. */
	.bn { --bn-l: 0.46; --bn-c: 0.16;
		--bn-0: var(--p1); --bn-1: var(--p2); --bn-2: var(--p3); --bn-3: var(--p4); --bn-4: var(--p5);
		--bn-0: oklch(from var(--accent) var(--bn-l) var(--bn-c) calc(h + 0));
		--bn-1: oklch(from var(--accent) var(--bn-l) var(--bn-c) calc(h + 72));
		--bn-2: oklch(from var(--accent) var(--bn-l) var(--bn-c) calc(h + 144));
		--bn-3: oklch(from var(--accent) var(--bn-l) var(--bn-c) calc(h + 216));
		--bn-4: oklch(from var(--accent) var(--bn-l) var(--bn-c) calc(h + 288));
		--bn-paper: var(--surface); --bn-paper: color-mix(in oklch, var(--surface) 88%, var(--warn) 12%); }
	:root[data-mode="dark"] .bn { --bn-l: 0.74; --bn-c: 0.14; }
	.bn [data-col="0"] { --col: var(--bn-0); } .bn [data-col="1"] { --col: var(--bn-1); } .bn [data-col="2"] { --col: var(--bn-2); }
	.bn [data-col="3"] { --col: var(--bn-3); } .bn [data-col="4"] { --col: var(--bn-4); }

	/* The caller: the ball just drawn, big, and the ones before it. */
	.bn-caller { display: grid; grid-template-columns: auto 1fr; gap: 12px; align-items: center; width: 100%; max-width: 440px; }
	.bn-caller[hidden], .bn-strip[hidden], .bn-timer[hidden], .bn-play[hidden], .bn-bay[hidden] { display: none; }
	.bn-play { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%; }
	.bn-ball { position: relative; width: 78px; height: 78px; border-radius: 50%; display: grid; place-items: center;
		background: radial-gradient(circle at 34% 28%, color-mix(in oklch, var(--col, var(--surface-2)) 55%, white) 0 8%, var(--col, var(--surface-2)) 42%, color-mix(in oklch, var(--col, var(--surface-2)) 70%, black));
		box-shadow: 0 6px 14px color-mix(in oklch, var(--ink) 25%, transparent); }
	.bn-ball .face { width: 62%; height: 62%; border-radius: 50%; background: var(--bn-paper); display: grid; place-content: center; text-align: center;
		color: var(--ink); line-height: 1; box-shadow: inset 0 1px 3px color-mix(in oklch, var(--ink) 25%, transparent); }
	.bn-ball .face small { font-size: 0.75rem; font-weight: 700; letter-spacing: 0.06em; color: var(--ink-2); }
	.bn-ball .face b { font-family: var(--font-display, inherit); font-size: 1.55rem; font-weight: 800; }
	.bn-ball.none .face b { font-size: 1.1rem; color: var(--ink-2); }
	.bn-ball.roll { animation: bn-roll var(--dur, 560ms) cubic-bezier(0.2, 0.9, 0.3, 1.15) both; }
	@keyframes bn-roll { from { transform: translateX(var(--from, 160px)) rotate(var(--spin, 300deg)); opacity: 0.3; } to { transform: none; opacity: 1; } }
	.bn-side { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
	.bn-count { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 0.8rem; color: var(--ink-2); letter-spacing: 0.06em; }
	.bn-count b { color: var(--ink); font-weight: 700; }
	.bn-recent { display: flex; gap: 5px; align-items: center; min-width: 0; overflow: hidden; }
	.bn-mini { flex: none; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; font-size: 0.8rem; font-weight: 700;
		color: var(--ink); background: radial-gradient(circle, var(--bn-paper) 0 52%, var(--col) 54%); }
	.bn-mini:nth-child(n+2) { opacity: 0.8; } .bn-mini:nth-child(n+4) { opacity: 0.6; }
	.bn-all { min-height: 44px; min-width: 44px; padding: 0 10px; margin-left: auto; flex: none; border-radius: 22px; border: 2px solid var(--rule);
		background: var(--surface); color: var(--ink); font: inherit; font-size: 0.78rem; letter-spacing: 0.08em; cursor: pointer; }
	.bn-timer { width: 100%; max-width: 440px; height: 4px; border-radius: 2px; background: var(--surface-2); overflow: hidden; }
	.bn-timer i { display: block; height: 100%; width: 100%; background: var(--accent); transform-origin: left; transform: scaleX(0); }
	.bn-timer i.run { animation: bn-fill var(--every, 5000ms) linear forwards; }
	.bn-timer.paused i { animation-play-state: paused; }
	@keyframes bn-fill { from { transform: scaleX(0); } to { transform: scaleX(1); } }

	/* Who is playing, and how they stand: a claim, a lockout, gone. */
	.bn-strip { display: flex; flex-wrap: wrap; gap: 5px; justify-content: center; width: 100%; max-width: 440px; }
	.bn-chip { display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 9px 0 5px; border-radius: 13px; max-width: 46%;
		background: var(--surface); border: 1.5px solid var(--rule); font-size: 0.75rem; color: var(--ink-2); }
	.bn-chip i { width: 14px; height: 14px; border-radius: 50%; flex: none; background: var(--seat); }
	.bn-chip span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
	.bn-chip b { font-weight: 700; letter-spacing: 0.04em; }
	.bn-chip.me { color: var(--ink); }
	.bn-chip.won { border-color: var(--good); color: var(--ink); } .bn-chip.won b { color: var(--good); }
	.bn-chip.wait b { color: var(--danger); }
	.bn-chip.gone { opacity: 0.55; }

	/* The ticket. */
	.bn-bay { position: relative; flex: 1 1 auto; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; }
	.bn-card { --cs: 56px; display: grid; grid-template-columns: repeat(5, var(--cs)); grid-template-rows: max(24px, calc(var(--cs) * 0.5)) repeat(5, var(--cs)); gap: 0;
		padding: 6px; border-radius: 14px; background: var(--bn-paper); box-sizing: content-box;
		box-shadow: 0 0 0 1px var(--rule), 0 10px 24px color-mix(in oklch, var(--ink) 18%, transparent);
		-webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
	.bn-card[hidden] { display: none; }
	.bn-head { display: grid; place-items: center; margin: 0 2px 4px;
		border-radius: 8px; background: var(--col); color: var(--bn-paper); font-family: var(--font-display, inherit); font-weight: 800;
		font-size: max(0.85rem, calc(var(--cs) * 0.32)); letter-spacing: 0.08em; }
	.bn-cell { position: relative; margin: 0; padding: 0; border: 0; border-right: 1px solid var(--rule); border-bottom: 1px solid var(--rule);
		background: none; color: var(--ink); font: inherit; font-weight: 700; font-size: max(0.8rem, calc(var(--cs) * 0.38));
		font-variant-numeric: tabular-nums; display: grid; place-items: center; cursor: pointer; touch-action: manipulation;
		-webkit-tap-highlight-color: transparent; overflow: visible; }
	.bn-cell:nth-child(5n + 5) { border-right: 0; }
	.bn-cell.last-row { border-bottom: 0; }
	.bn-cell span { position: relative; z-index: 2; text-shadow: 0 0 3px var(--bn-paper), 0 0 6px var(--bn-paper); }
	.bn-cell:focus-visible { outline: 3px solid var(--accent); outline-offset: -3px; z-index: 3; }
	.bn-cell:disabled { cursor: default; }
	.bn-cell:active:not(:disabled) span { transform: scale(0.92); }
	.bn-cell.free span { display: grid; place-items: center; gap: 1px; font-size: 0.75rem; letter-spacing: 0.08em; color: var(--ink-2); }
	.bn-cell.free svg { width: calc(var(--cs) * 0.42); height: calc(var(--cs) * 0.42); fill: var(--warn); }
	/* A daub: soft ink in this player's colour, its own shape every time. */
	.bn-cell svg.daub { position: absolute; inset: 4%; width: 92%; height: 92%; z-index: 1; overflow: visible; pointer-events: none; }
	.bn-cell svg.daub path, .bn-cell svg.daub circle { fill: var(--bn-ink, var(--accent)); fill-opacity: 0.62; }
	.bn-cell svg.daub.splat { animation: bn-splat 260ms cubic-bezier(0.2, 1.5, 0.4, 1) both; }
	@keyframes bn-splat { from { transform: scale(0.25) rotate(var(--tw, -20deg)); opacity: 0.4; } 60% { transform: scale(1.08); opacity: 1; } to { transform: none; } }
	.bn-cell.nudge span { animation: bn-nudge 260ms ease-in-out; }
	@keyframes bn-nudge { 25% { transform: translateX(-3px); } 75% { transform: translateX(3px); } }
	/* At the end: what was called and not daubed, and the winning pattern. */
	.bn-cell.missed::after { content: ""; position: absolute; inset: 18%; border-radius: 50%; border: 2px dashed var(--danger); z-index: 1; }
	.bn-cell.win { background: color-mix(in oklch, var(--good) 22%, transparent); }
	@media (prefers-reduced-motion: reduce) { .bn-ball.roll, .bn-cell svg.daub.splat, .bn-cell.nudge span, .bn-bingo.shake { animation: none; } }

	/* BINGO. */
	.bn-bingo { width: 100%; max-width: 440px; min-height: 54px; border-radius: 27px; border: 0; cursor: pointer; font: inherit;
		font-family: var(--font-display, inherit); font-size: 1.35rem; font-weight: 800; letter-spacing: 0.16em;
		background: var(--accent); color: var(--on-accent, var(--bg)); box-shadow: 0 4px 0 color-mix(in oklch, var(--accent) 60%, black); }
	.bn-bingo:active:not(:disabled) { transform: translateY(3px); box-shadow: 0 1px 0 color-mix(in oklch, var(--accent) 60%, black); }
	.bn-bingo:disabled { cursor: default; background: var(--surface-2); color: var(--ink-2); box-shadow: none; }
	.bn-bingo.good:disabled { background: var(--good); color: var(--bg); }
	.bn-bingo.locked:disabled { background: color-mix(in oklch, var(--danger) 30%, var(--surface)); color: var(--ink); }
	.bn-bingo.shake { animation: bn-shake 420ms ease-in-out; }
	@keyframes bn-shake { 15%, 55% { transform: translateX(-7px) rotate(-1deg); } 35%, 75% { transform: translateX(7px) rotate(1deg); } }
	.bn-msg { min-height: 1.3em; font-size: 0.78rem; line-height: 1.3; color: var(--ink-2); text-align: center; max-width: 440px; }

	/* Every ball called: the caller's board. */
	.bn-board { position: absolute; z-index: 5; left: 8px; right: 8px; top: calc(env(safe-area-inset-top) + 56px); max-width: 440px; margin: 0 auto;
		display: flex; flex-direction: column; gap: 6px; padding: 10px; border-radius: 14px; background: var(--bg);
		box-shadow: 0 0 0 1px var(--rule), 0 14px 30px color-mix(in oklch, var(--ink) 30%, transparent); }
	.bn-board[hidden] { display: none; }
	.bn-board h3 { margin: 0; font-size: 0.85rem; letter-spacing: 0.1em; color: var(--ink-2); font-weight: 600; text-align: center; }
	.bn-board-row { display: grid; grid-template-columns: 22px repeat(15, 1fr); gap: 2px; align-items: center; }
	.bn-board-row > b { color: var(--col); font-family: var(--font-display, inherit); font-size: 0.9rem; text-align: center; }
	.bn-board-row > span { display: grid; place-items: center; height: 26px; border-radius: 5px; font-size: 0.75rem; font-variant-numeric: tabular-nums;
		color: var(--ink-2); }
	/* Called: filled in its column's colour, bold. Not called: plain, still readable (not faded). */
	.bn-board-row > span.on { color: var(--ink); font-weight: 800; background: color-mix(in oklch, var(--col) 30%, var(--surface)); }
	.bn-board-row > span.now { box-shadow: inset 0 0 0 2px var(--col); }
	.bn-board button { align-self: center; min-height: 44px; min-width: 120px; }

	/* The setup (the host's; everyone else sees it, live and disabled). */
	.bn-setup { display: flex; flex-direction: column; gap: 12px; align-items: center; width: 100%; max-width: 380px; overflow-y: auto; max-height: 100%; }
	.bn-setup[hidden] { display: none; }
	.bn-setup h2 { margin: 0; font-family: var(--font-display, inherit); font-weight: normal; font-size: 1.7rem; letter-spacing: 0.16em; color: var(--ink); }
	.bn-balls { display: flex; gap: 6px; }
	.bn-balls .bn-mini { width: 34px; height: 34px; font-family: var(--font-display, inherit); }
	.bn-hint { font-size: 0.8rem; color: var(--ink-2); text-align: center; line-height: 1.45; }
	.bn-opt { display: flex; flex-direction: column; gap: 4px; width: 100%; }
	.bn-opt > span { font-size: 0.75rem; color: var(--ink-2); letter-spacing: 0.1em; }
	.bn-opt > div { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
	.bn-opt > div.two { grid-template-columns: repeat(2, 1fr); }
	.bn-opt button small { text-align: center; }
	.bn-opt button { min-height: 52px; border-radius: 8px; border: 2px solid var(--rule); background: var(--surface); color: var(--ink);
		font: inherit; font-size: 0.8rem; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; padding: 4px 2px; }
	.bn-opt button small { font-size: 0.75rem; color: var(--ink-2); }
	.bn-opt button.on { border-color: var(--accent); color: var(--accent); }
	.bn-opt button:disabled { cursor: default; opacity: 0.75; }
	.bn-opt svg { width: 20px; height: 20px; }
	.bn-opt svg rect { fill: var(--surface-2); } .bn-opt svg rect.on { fill: currentColor; }
	.bn-go { width: 100%; }
	.bn-go .neon-btn { min-height: 52px; width: 100%; }

	/* The end: under the platform's card (SEE THE BOARD tucks it to the
	   bottom, where its buttons take about 270px of a phone), the outcome,
	   the next game for the host, and this phone's card. With CHANGE open the
	   card steps aside for the choices. */
	.bn.over { padding-bottom: 272px; }
	.bn.over .bn-caller, .bn.over .bn-timer, .bn.over .bn-strip, .bn.over .bn-play { display: none; }
	.bn.choosing .bn-bay, .bn.choosing .tn-main { display: none; }
	/* One preset's screen at a time: the 75-ball caller's pieces, or the 1–25 ones (bingo-night-turns.js). */
	.bn[data-preset="turns"] :is(.bn-caller, .bn-timer, .bn-strip, .bn-end, .bn-bay, .bn-play, .bn-board) { display: none; }
	.bn[data-preset="caller"] .tn { display: none; }
	.bn-end { display: flex; flex-direction: column; align-items: center; gap: 2px; width: 100%; max-width: 440px; text-align: center; }
	.bn-end[hidden] { display: none; }
	.bn-end h3 { margin: 0; font-family: var(--font-display, inherit); font-size: 1.15rem; letter-spacing: 0.08em; color: var(--accent); }
	.bn-end p { margin: 0; font-size: 0.8rem; color: var(--ink-2); }
	.bn-next { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%; max-width: 400px; font-size: 0.85rem; color: var(--ink-2); text-align: center; }
	.bn-next[hidden] { display: none; }
	.bn-next b { color: var(--ink); font-weight: 600; }
	.bn-next-line { display: flex; align-items: center; justify-content: center; gap: 4px 10px; flex-wrap: wrap; }
	.bn-next .neon-btn { min-height: 44px; min-width: 44px; padding: 8px 14px; font-size: 0.85rem; }
	.bn-next .bn-opt { gap: 2px; }
	.bn-next .bn-opt > div { gap: 6px; }
	.bn-next .bn-opt button { min-height: 44px; padding: 2px; }
	.bn-next .bn-opt button small { display: none; }
	.bn-next { gap: 4px; }

	.bn-fx { position: fixed; inset: 0; pointer-events: none; z-index: 40; overflow: hidden; }
	.bn-fx i { position: absolute; left: 0; top: 0; border-radius: 50%; will-change: transform, opacity; }
`;
document.head.append(style);

const el = (tag, className, text) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text != null) node.textContent = text;
	return node;
};
const btn = (className, text) => {
	const b = el("button", className, text);
	b.type = "button";
	return b;
};

const stage = el("div", "g-stage bn");
const setupEl = el("div", "bn-setup");
const caller = el("div", "bn-caller");
const ball = el("div", "bn-ball none");
ball.setAttribute("role", "status");
ball.setAttribute("aria-live", "polite");
const side = el("div", "bn-side");
const countEl = el("div", "bn-count");
const recentRow = el("div", "bn-recent");
const recentEl = el("div", "bn-recent");
const allBtn = btn("bn-all", "ALL CALLS");
allBtn.setAttribute("aria-label", "Every ball called");
allBtn.setAttribute("aria-expanded", "false");
recentRow.append(recentEl, allBtn);
recentEl.style.flex = "1 1 auto";
side.append(countEl, recentRow);
caller.append(ball, side);
const timer = el("div", "bn-timer");
const timerBar = el("i");
timer.append(timerBar);
const strip = el("div", "bn-strip");
const endEl = el("div", "bn-end");
const nextEl = el("div", "bn-next");
nextEl.hidden = true;
const bay = el("div", "bn-bay");
const card = el("div", "bn-card");
card.setAttribute("role", "grid");
card.setAttribute("aria-label", "Your card. Arrow keys move, Enter or Space daubs a called number, B calls BINGO, C shows every ball called.");
bay.append(card);
const play = el("div", "bn-play");
const bingoBtn = btn("bn-bingo", "BINGO!");
const msg = el("div", "bn-msg");
msg.setAttribute("aria-live", "polite");
play.append(bingoBtn, msg);
const board = el("div", "bn-board");
board.hidden = true;
board.setAttribute("role", "dialog");
board.setAttribute("aria-label", "Every ball called");
const fx = el("div", "bn-fx");
document.body.append(fx);

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.8 6 6.5.7-4.9 4.4 1.4 6.5L12 16.9l-5.8 3.3 1.4-6.5-4.9-4.4 6.5-.7z"/></svg>';

// ------------------------------------------------------------------ state

let state = { match: 0, phase: "setup", preset: "turns", choices: { preset: "turns", caller: { speed: "normal", pattern: "line" }, turns: { target: 5, arrange: 60, call: 15 } }, speed: "normal", pattern: "line", interval: 5000, called: [], players: [], left: {}, fouls: {}, locked: {}, claimed: {}, closing: false, lastCall: false, you: null, card: null, seen: 0, winners: [], wins: {} };

const store = {
	get: (key) => storage[key],
	set(key, value) {
		storage[key] = value;
		arcade.send("store.set", { key, value });
	},
};

const me = () => arcade.party?.self ?? null;
const isHost = () => arcade.isHost();
const nameOf = (id) => arcade.party?.members.find((m) => m.id === id)?.name ?? "Player";
const playing = () => !!state.card && state.you === me();
const now = () => performance.now();
const reduced = () => feel.reduced();
let cols = [];
const seatColour = (id) => {
	const at = state.players.indexOf(id);
	return at < 0 ? "var(--accent)" : `var(--p${((cols[at] ?? at) % 8) + 1})`;
};

// The 1–25 preset's screens (bingo-night-turns.js), and the stage they and the caller's share.
const turnsPage = bingoNightTurnsPage({ el, btn, feel, arcade, me, nameOf, seatColour, store, busy, reduced });
stage.append(setupEl, caller, timer, strip, endEl, turnsPage.head, nextEl, bay, play, turnsPage.main, board, turnsPage.sheet);
document.body.prepend(stage);

/**
 * This phone's daubs on this game's card: one entry per cell, null or the
 * splat's shape [seed, dx, dy, size]. Kept on the phone (`current`), keyed
 * by the game (its number and the card), so a reload puts them back.
 */
let daubs = Array(25).fill(null);
let daubKey = "";
let daubsKnown = true; // these daubs are this phone's for this game (else the end shows no missed numbers)
let claimK = 0; // this phone's claims, counted (the host takes each `k` once)
let pending = null; // { k, match, sentAt, fouls }: a claim the host has not answered yet
let lockEnd = 0; // performance.now() when a false call's lockout ends here
let outcome = null; // "good" | "false": the last claim's answer, for the button
const gameKey = () => (state.card ? `${state.match}:${state.card.join(".")}` : "");

function save() {
	if (!playing() || state.phase !== "play") return;
	store.set("current", { key: daubKey, daubs, k: claimK, pending: pending?.k ?? 0, n: pending?.n ?? 0, savedAt: Date.now() });
}

/** A new game's card, or the same one after a reload: its daubs from the phone's save, or none. */
function openCard() {
	daubKey = gameKey();
	const saved = store.get("current");
	const resume = saved?.key === daubKey ? saved : null;
	daubs = Array.isArray(resume?.daubs) && resume.daubs.length === 25 ? resume.daubs.map((d) => (Array.isArray(d) ? d : null)) : Array(25).fill(null);
	// Never below what the host has taken: with the save lost, a claim numbered again from 1 would be ignored.
	claimK = Math.max(resume ? resume.k | 0 : 0, state.seen | 0);
	// Which numbers this phone failed to daub is known only from its own daubs:
	// a game that ended before this page saw it, with no save, rings none.
	daubsKnown = !!resume || state.phase === "play";
	pending = resume && resume.pending > state.seen ? { k: resume.pending, n: resume.n | 0, match: state.match, sentAt: -Infinity, fouls: state.fouls[me()] ?? 0 } : null;
	outcome = state.claimed[me()] ? "good" : null;
	lockEnd = 0;
	focusAt = -1;
	buildCard();
}

// -------------------------------------------------------------- daubing

let focusAt = -1;
const press = new Map(); // cell → { t, x, y }: where and when a finger came down

/** Daub cell i, shaped by the press that made it (the longer the press, the bigger the splat; where it landed). */
function daub(i) {
	if (!playing() || state.phase !== "play" || daubs[i] || i === FREE) return;
	const called = new Set(state.called);
	if (!canDaub(state.card, called, i)) {
		nudge(i);
		feel.tap();
		say(`${callName(state.card[i])} hasn't been called.`);
		return;
	}
	const p = press.get(i);
	press.delete(i);
	const r = cells[i].getBoundingClientRect();
	const fresh = p && now() - p.t < 2000;
	const held = fresh ? Math.max(0, p.up - p.t) : 160;
	const k = Math.max(0.82, Math.min(1.18, 0.82 + held / 900));
	const dx = fresh && r.width ? Math.max(-0.16, Math.min(0.16, (p.x - (r.left + r.width / 2)) / r.width)) : (Math.random() - 0.5) * 0.12;
	const dy = fresh && r.height ? Math.max(-0.16, Math.min(0.16, (p.y - (r.top + r.height / 2)) / r.height)) : (Math.random() - 0.5) * 0.12;
	daubs[i] = [Math.floor(Math.random() * 1e6), +dx.toFixed(3), +dy.toFixed(3), +k.toFixed(3)];
	save();
	drawCell(i, true);
	splatSound(k);
	feel.buzz(10 + 8 * k);
	if (!reduced()) droplets(i, k);
	if (patternCells(state.pattern, (j) => !!daubs[j])) say("That's the pattern — call BINGO!");
}

/** A daub's shape: a blob of 11–15 lobes and a drop or two, from its seed. */
function daubSvg(d, fresh) {
	const [seed, dx, dy, k] = d;
	const rng = BN.rngFrom(seed);
	const n = 11 + Math.floor(rng() * 5);
	const cx = 50 + dx * 100;
	const cy = 50 + dy * 100;
	const base = 34 * k;
	const pts = Array.from({ length: n }, (_, j) => {
		const a = (j / n) * Math.PI * 2 + rng() * 0.3;
		const r = base * (0.84 + rng() * 0.26);
		return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
	});
	let path = `M${((pts[0][0] + pts[n - 1][0]) / 2).toFixed(1)} ${((pts[0][1] + pts[n - 1][1]) / 2).toFixed(1)}`;
	for (let j = 0; j < n; j++) {
		const [x, y] = pts[j];
		const [x2, y2] = pts[(j + 1) % n];
		path += `Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + x2) / 2).toFixed(1)} ${((y + y2) / 2).toFixed(1)}`;
	}
	let drops = "";
	const m = Math.floor(rng() * 3);
	for (let j = 0; j < m; j++) {
		const a = rng() * Math.PI * 2;
		const r = base * (1.12 + rng() * 0.25);
		drops += `<circle cx="${(cx + Math.cos(a) * r).toFixed(1)}" cy="${(cy + Math.sin(a) * r).toFixed(1)}" r="${(2 + rng() * 3.5).toFixed(1)}"/>`;
	}
	const tw = Math.round(rng() * 50 - 25);
	return `<svg class="daub${fresh && !reduced() ? " splat" : ""}" style="--tw:${tw}deg" viewBox="0 0 100 100" aria-hidden="true"><path d="${path}Z"/>${drops}</svg>`;
}

function splatSound(k) {
	// A soft, wet press: low noise and a dull knock, a little different each time.
	feel.burst(380 + Math.random() * 160, 0.9, 70 + Math.random() * 30, 0.42 * k);
	feel.tone(150 + Math.random() * 40, 60, 0.1, { type: "triangle", to: 80 });
}

/** Ink thrown from a fresh splat (never under reduced motion). */
function droplets(i, k) {
	const r = cells[i].getBoundingClientRect();
	const x = r.left + r.width / 2;
	const y = r.top + r.height / 2;
	const n = 2 + Math.floor(Math.random() * 4);
	let longest = 0;
	for (let j = 0; j < n; j++) {
		const d = el("i");
		const s = 2 + Math.random() * 4 * k;
		Object.assign(d.style, { width: `${s}px`, height: `${s}px`, background: "var(--bn-ink, var(--accent))", opacity: "0.7" });
		fx.append(d);
		const a = Math.random() * Math.PI * 2;
		const dist = r.width * (0.35 + Math.random() * 0.3);
		const dur = 180 + Math.random() * 160;
		longest = Math.max(longest, dur);
		d.animate(
			[{ transform: `translate(${x}px, ${y}px)`, opacity: 0.8 }, { transform: `translate(${x + Math.cos(a) * dist}px, ${y + Math.sin(a) * dist}px)`, opacity: 0 }],
			{ duration: dur, easing: "cubic-bezier(0.1, 0.8, 0.3, 1)" },
		).onfinish = () => d.remove();
	}
	busy(Math.max(longest, 280));
}

function nudge(i) {
	const c = cells[i];
	if (!c || reduced()) return;
	c.classList.remove("nudge");
	void c.offsetWidth;
	c.classList.add("nudge");
	setTimeout(() => c.classList.remove("nudge"), 280);
}

// ------------------------------------------------------------------ claims

const lockedHere = () => (state.locked?.[me()] ?? false) || lockEnd > now();
const canClaim = () => playing() && state.phase === "play" && !state.claimed[me()] && !pending && !lockedHere() && !state.left?.[me()];

/** BINGO: one claim, numbered, to the host; sent again until the host has taken it. */
function claimBingo() {
	if (!canClaim()) {
		if (lockedHere()) feel.tap();
		return;
	}
	claimK += 1;
	// `n`: the balls this phone has shown; the host judges the claim on those alone.
	pending = { k: claimK, n: state.called.length, match: state.match, sentAt: now(), fouls: state.fouls[me()] ?? 0 };
	outcome = null;
	save();
	send();
	feel.place(1);
	feel.buzz(20);
	render();
}
function send() {
	if (!pending) return;
	pending.sentAt = now();
	arcade.act({ claim: { match: pending.match, k: pending.k, n: pending.n } });
}
/** The host's answer is in the view: the claim taken, good (claimed) or false (a foul). */
function settleClaim() {
	if (!pending) return;
	if (state.match !== pending.match || state.phase === "setup") {
		pending = null;
		return;
	}
	if (state.seen < pending.k && state.phase === "play") return;
	const self = me();
	if (state.claimed[self]) {
		outcome = "good";
		feel.win();
		feel.buzz(50);
	} else if ((state.fouls[self] ?? 0) > pending.fouls) {
		outcome = "false";
		lockEnd = now() + LOCKOUT_MS;
		feel.crash();
		feel.buzz(140);
		if (!reduced()) {
			bingoBtn.classList.remove("shake");
			void bingoBtn.offsetWidth;
			bingoBtn.classList.add("shake");
			busy(440);
		}
		say(`${PATTERNS[state.pattern].notYet}: ${LOCKOUT_MS / 1000} seconds out.`);
	}
	pending = null;
	save();
}

/**
 * A claim the host has not answered (lost on a dropped link, or with a host
 * who left): sent again, at most every 1.5 s. The same `k`, so the host takes
 * it once.
 */
function catchUp() {
	if (pending && state.phase === "play" && now() - pending.sentAt > 1500) send();
}

// --------------------------------------------------------------- the caller

let shownCalls = -1;
let shownMatch = -1;
const BELL = [523, 587, 659, 784, 880];

/** A new ball: it rolls in (from a new angle each time), a clack and a bell in its column's note. */
function announce(n) {
	const c = colOf(n);
	feel.burst(2600 + Math.random() * 600, 4, 18, 0.3);
	feel.tone(BELL[c], 320, 0.14, { type: "triangle", at: 40 });
	feel.tone(BELL[c] * 2, 200, 0.05, { type: "sine", at: 40 });
	if (reduced()) return;
	ball.classList.remove("roll");
	ball.style.setProperty("--from", `${140 + Math.random() * 80}px`);
	ball.style.setProperty("--spin", `${200 + Math.random() * 260}deg`);
	ball.style.setProperty("--dur", `${460 + Math.random() * 220}ms`);
	void ball.offsetWidth;
	ball.classList.add("roll");
	busy(700);
}

function renderCaller() {
	const called = state.called;
	const n = called.at(-1);
	const fresh = state.match === shownMatch && called.length > shownCalls && shownCalls >= 0;
	if (state.match !== shownMatch || called.length !== shownCalls) {
		ball.className = "bn-ball" + (n ? "" : " none");
		ball.dataset.col = n ? String(colOf(n)) : "";
		const face = el("div", "face");
		if (n) face.append(el("small", null, LETTERS[colOf(n)]), el("b", null, String(n)));
		else face.append(el("b", null, "—"));
		ball.replaceChildren(face);
		ball.setAttribute("aria-label", n ? `Called: ${callName(n)}` : "No ball yet");
		recentEl.replaceChildren(
			...called.slice(-5, -1).reverse().map((x) => {
				const m = el("span", "bn-mini", String(x));
				m.dataset.col = String(colOf(x));
				m.setAttribute("aria-label", callName(x));
				return m;
			}),
		);
		// The bar to the next ball: it fills over the caller's interval.
		timerBar.classList.remove("run");
		if (state.phase === "play" && !state.closing && called.length < 75) {
			timer.style.setProperty("--every", `${called.length ? state.interval : READY_MS}ms`);
			void timerBar.offsetWidth;
			timerBar.classList.add("run");
		}
		if (fresh && n) announce(n);
		shownCalls = called.length;
		shownMatch = state.match;
		if (!board.hidden) renderBoard();
	}
	const text = `${called.length} / 75`;
	const what = PATTERNS[state.pattern].short;
	const key = `${text}|${what}`;
	if (countEl.dataset.key !== key) {
		countEl.dataset.key = key;
		countEl.replaceChildren(el("span", null, what), el("span", null, ""));
		countEl.lastChild.append(el("b", null, String(called.length)), document.createTextNode(" of 75 called"));
	}
}

function renderBoard() {
	const called = new Set(state.called);
	const last = state.called.at(-1);
	const rows = LETTERS.map((L, c) => {
		const row = el("div", "bn-board-row");
		row.dataset.col = String(c);
		row.append(el("b", null, L));
		for (let k = 1; k <= 15; k++) {
			const n = c * 15 + k;
			row.append(el("span", (called.has(n) ? "on" : "") + (n === last ? " now" : ""), String(n)));
		}
		return row;
	});
	const close = btn("neon-btn bn-board-close", "CLOSE");
	close.addEventListener("click", () => toggleBoard(false));
	board.replaceChildren(el("h3", null, `${state.called.length} BALLS CALLED`), ...rows, close);
}
function toggleBoard(on = board.hidden) {
	board.hidden = !on;
	allBtn.setAttribute("aria-expanded", String(on));
	// A sheet over the game: what is under it takes no taps (nor the keys' focus) while it is open.
	for (const n of [caller, strip, bay, play]) n.inert = on;
	if (on) {
		renderBoard();
		board.querySelector("button")?.focus();
	} else allBtn.focus();
}
allBtn.addEventListener("click", () => {
	feel.tap();
	toggleBoard();
});

// ------------------------------------------------------------------ the card

let cells = [];
let cellSize = 56;

function buildCard() {
	const frag = document.createDocumentFragment();
	LETTERS.forEach((L, c) => {
		const h = el("div", "bn-head", L);
		h.dataset.col = String(c);
		h.setAttribute("role", "columnheader");
		frag.append(h);
	});
	cells = Array.from({ length: 25 }, (_, i) => {
		const n = state.card?.[i] ?? 0;
		const b = btn("bn-cell" + (i === FREE ? " free" : "") + (i >= 20 ? " last-row" : ""));
		b.dataset.i = String(i);
		b.dataset.n = String(n);
		b.setAttribute("role", "gridcell");
		b.tabIndex = -1;
		b.addEventListener("pointerdown", (e) => press.set(i, { t: now(), up: now(), x: e.clientX, y: e.clientY }));
		b.addEventListener("pointerup", () => {
			const p = press.get(i);
			if (p) p.up = now();
		});
		b.addEventListener("click", () => {
			focusAt = i;
			daub(i);
		});
		b.addEventListener("focus", () => (focusAt = i));
		frag.append(b);
		return b;
	});
	card.replaceChildren(frag);
	shownCell = Array(25).fill(null);
	for (let i = 0; i < 25; i++) drawCell(i, false);
	(cells[focusAt] ?? cells[0]).tabIndex = 0;
	fit();
}

let shownCell = [];
/** One cell as it should look: its number, its daub, and at the end what it missed and the winning pattern. */
function drawCell(i, fresh) {
	const c = cells[i];
	if (!c) return;
	const n = state.card?.[i] ?? 0;
	const over = state.phase === "over";
	const called = over ? new Set(state.called) : null;
	const mine = state.wins?.[me()]?.cells ?? [];
	const missed = over && daubsKnown && i !== FREE && !daubs[i] && called.has(n);
	const cls = "bn-cell" + (i === FREE ? " free" : "") + (i >= 20 ? " last-row" : "") + (missed ? " missed" : "") + (over && mine.includes(i) ? " win" : "");
	const key = JSON.stringify([n, daubs[i], cls, state.phase, playing()]);
	if (shownCell[i]?.key === key && !fresh) return;
	// The ink is redrawn only when the cell's number or daub changed: a game
	// ending (someone else's BINGO) mid-splat must not cut the splat short.
	const content = JSON.stringify([n, daubs[i]]);
	const redraw = fresh || shownCell[i]?.content !== content;
	shownCell[i] = { key, content };
	c.className = cls + (c.classList.contains("nudge") ? " nudge" : "");
	c.disabled = !playing() || state.phase !== "play";
	if (i === FREE) {
		// Not disabled, so the arrow keys can pass through it; a tap on it does nothing.
		c.innerHTML = `${STAR}<span>FREE</span>`;
		c.setAttribute("aria-label", "Free space");
		c.setAttribute("aria-disabled", "true");
		c.disabled = state.phase !== "play";
		return;
	}
	if (redraw) c.innerHTML = (daubs[i] ? daubSvg(daubs[i], fresh) : "") + `<span>${n}</span>`;
	c.setAttribute("aria-label", `${callName(n)}${daubs[i] ? ", daubed" : ""}${missed ? ", called, missed" : ""}`);
	if (fresh) busy(300);
}

/** The card as big as the room allows: never under 44px a cell while playing (a thumb), at most 72. */
function fit() {
	if (!cells.length) return;
	const w = bay.clientWidth - 12;
	const h = bay.clientHeight - 12;
	if (w <= 0 || h <= 0) return;
	const cs = Math.floor(Math.min(72, w / 5, (h - 4) / 5.5));
	// At the end the card is only to look at: smaller, or out of the way when there is no room.
	const over = state.phase === "over";
	card.hidden = over && cs < 32;
	cellSize = Math.max(over ? 32 : 44, cs);
	card.style.setProperty("--cs", `${cellSize}px`);
}

// ------------------------------------------------------------------ the strip

let lastStrip = "";
function renderStrip() {
	const ids = state.players;
	strip.hidden = ids.length < 2 || state.phase === "setup";
	if (strip.hidden) return;
	const self = me();
	const key = JSON.stringify([ids, state.claimed, state.locked, state.left, cols, self, arcade.party?.members.map((m) => m.name)]);
	if (key === lastStrip) return;
	lastStrip = key;
	strip.replaceChildren(
		...[self, ...ids.filter((x) => x !== self)].filter((id) => ids.includes(id)).map((id) => {
			const gone = !!state.left[id];
			const won = state.claimed[id] != null;
			const wait = !!state.locked[id];
			const chip = el("div", "bn-chip" + (id === self ? " me" : "") + (won ? " won" : "") + (wait ? " wait" : "") + (gone ? " gone" : ""));
			chip.style.setProperty("--seat", seatColour(id));
			const label = el("span", null, id === self ? "You" : nameOf(id));
			chip.append(el("i"), label);
			if (won || wait || gone) chip.append(el("b", null, won ? "BINGO" : gone ? "LEFT" : "WAIT"));
			return chip;
		}),
	);
}

// ------------------------------------------------------------------ the button and the line

function renderButton() {
	const self = me();
	let text = "BINGO!";
	let cls = "bn-bingo";
	let off = !canClaim();
	if (!playing()) text = "WATCHING";
	else if (state.claimed[self] != null || outcome === "good") {
		text = "BINGO ✓";
		cls += " good";
		off = true;
	} else if (pending) text = "CHECKING…";
	else if (lockedHere()) {
		const left = Math.max(1, Math.ceil((lockEnd - now()) / 1000));
		text = lockEnd > now() ? `WAIT ${left}` : "WAIT";
		cls += " locked";
	}
	if (bingoBtn.textContent !== text) bingoBtn.textContent = text;
	const want = cls + (bingoBtn.classList.contains("shake") ? " shake" : "");
	if (bingoBtn.className !== want) bingoBtn.className = want;
	bingoBtn.disabled = off;
}

function renderMsg() {
	let text = "";
	const self = me();
	if (state.phase === "play") {
		const first = state.winners?.[0] ?? Object.keys(state.claimed)[0];
		if (!playing()) text = "Watching the game.";
		else if (state.closing) text = state.claimed[self] != null ? "BINGO! Any other on this ball shares it…" : `${first ? (first === self ? "You" : nameOf(first)) : "Someone"} called BINGO! Quick, if you have it too.`;
		else if (state.lastCall) text = "That was the last ball. BINGO now, or nobody wins.";
		else if (!state.called.length) text = `Eyes down: ${PATTERNS[state.pattern].label.toLowerCase()} (${PATTERNS[state.pattern].hint}) wins.`;
		else text = "Tap a called number to daub it. BINGO when you have the pattern.";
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

// ------------------------------------------------------------------ the end

let finishedMatch = -1;
function finish() {
	if (finishedMatch === state.match) return;
	finishedMatch = state.match;
	// The saved daubs stay until the next game's replace them: a reload at
	// the end still shows this card as it was daubed.
	pending = null;
	if (!board.hidden) toggleBoard(false);
	if (state.winners.includes(me())) feel.win();
}

function renderEnd() {
	const over = state.phase === "over";
	endEl.hidden = !over;
	if (!over) return;
	const ws = state.winners;
	const self = me();
	const who = ws.map((id) => (id === self ? "You" : nameOf(id))).join(" & ");
	const first = ws[0];
	const title = ws.length ? `BINGO · ${who.toUpperCase()}` : "NO BINGO";
	let sub;
	if (first) {
		const w = state.wins[first];
		const line = w.cells.filter((i) => i !== FREE).map((i) => callName(w.card[i])).join(" ");
		// The winning ball: the pattern's number called last.
		sub = `${PATTERNS[state.pattern].label} on ${callName(w.ball)}, call ${state.called.indexOf(w.ball) + 1}${state.pattern === "line" ? ` · ${line}` : ""}`;
	} else sub = `${state.called.length} balls called and nobody called BINGO.`;
	const key = `${title}|${sub}`;
	if (endEl.dataset.key === key) return;
	endEl.dataset.key = key;
	endEl.replaceChildren(el("h3", null, title), el("p", null, sub));
}

// --------------------------------------------------------------- next game
//
// Lokesh, 2026-11-23 (the setup only the first time): at the end the host's
// phone says what PLAY AGAIN will deal — "Next game: Normal · Any line ·
// CHANGE" — and CHANGE picks it. The pick goes to the host's own rules (the
// platform takes no moves after the end; the host's rules are the live ones)
// and to this device, for its next first game.

let choosingNext = false;
let lastNext = "";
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
	for (const k of CHOICE_KEYS) store.set(k, n[k]);
	feel.tap();
	renderNext();
}
/** The next game's choices (flat, as the rules name them) as the rows take them. */
const nested = (n) => ({ preset: n.preset, caller: { speed: n.speed, pattern: n.pattern }, turns: { target: n.target, arrange: n.arrange, call: n.call } });
/** "1–25 · 5 lines · 60 s · 15 s" or "Caller · Normal · Any line". */
const describe = (n) =>
	n.preset === "turns"
		? `1–25 · ${TR.TARGETS[n.target].goal} · ${n.arrange} s · ${n.call} s`
		: `Caller · ${SPEEDS[n.speed].label} · ${PATTERNS[n.pattern].label}`;
function renderNext() {
	const n = nextGame();
	if (!n) choosingNext = false;
	stage.classList.toggle("choosing", !!n && choosingNext);
	const key = JSON.stringify([n, choosingNext]);
	if (key === lastNext) return;
	lastNext = key;
	nextEl.hidden = !n;
	if (!n) return void nextEl.replaceChildren();
	const change = btn("neon-btn bn-next-change", choosingNext ? "DONE" : "CHANGE");
	change.setAttribute("aria-label", choosingNext ? "Done choosing the next game" : "Change the next game's kind or settings");
	change.addEventListener("click", () => {
		choosingNext = !choosingNext;
		feel.tap();
		renderNext();
		requestAnimationFrame(fit);
	});
	const what = el("span");
	what.append(document.createTextNode("Next game: "), el("b", null, describe(n)));
	const line = el("div", "bn-next-line");
	line.append(what, change);
	nextEl.replaceChildren(line, ...(choosingNext ? optionRows(nested(n), pickNext, false) : []));
}

/**
 * The choices as rows of buttons: the preset, then that preset's settings.
 * `c` is { preset, caller: { speed, pattern }, turns: { target, arrange, call } };
 * `pick(change)` sends one choice, `{ preset }` or `{ speed }`…
 */
function optionRows(c, pick, off) {
	const row = (label, key, list, current, cls) => {
		const box = el("div", "bn-opt");
		const group = el("div", cls);
		group.setAttribute("role", "group");
		group.setAttribute("aria-label", label);
		for (const [value, text, small, icon] of list) {
			const b = btn(value === current ? "on" : "");
			b.dataset[key] = String(value);
			b.setAttribute("aria-pressed", String(value === current));
			b.disabled = off;
			if (icon) b.insertAdjacentHTML("beforeend", icon);
			b.append(el("span", null, text));
			if (small) b.append(el("small", null, small));
			b.addEventListener("click", () => pick({ [key]: value }));
			group.append(b);
		}
		box.append(el("span", null, label), group);
		return box;
	};
	const presetRow = row("GAME", "preset", TR.PRESET_IDS.map((id) => [id, id === "turns" ? "1–25 · TAKE TURNS" : "CALLER · 75-BALL", id === "turns" ? "write your own card" : "balls are drawn"]), c.preset, "two");
	if (c.preset === "turns") {
		const t = c.turns;
		return [
			presetRow,
			row("TARGET", "target", TR.TARGET_IDS.map((id) => [id, TR.TARGETS[id].short, id === 1 ? "first line" : id === 5 ? "BINGO" : null]), t.target),
			row("ARRANGE TIME", "arrange", TR.ARRANGES.map((x) => [x, `${x} s`]), t.arrange),
			row("CALL TIME", "call", TR.CALLS.map((x) => [x, `${x} s`]), t.call),
		];
	}
	return [
		presetRow,
		row("CALLS", "speed", SPEED_IDS.map((id) => [id, SPEEDS[id].label.toUpperCase(), `every ${SPEEDS[id].ms / 1000} s`]), c.caller.speed),
		row("PATTERN", "pattern", PATTERN_IDS.map((id) => [id, PATTERNS[id].short, null, patternIcon(id)]), c.caller.pattern),
	];
}
/** A pattern as a little 5×5 card with its cells filled. */
function patternIcon(id) {
	const on = id === "corners" ? BN.CORNERS : id === "full" ? Array.from({ length: 25 }, (_, i) => i) : [10, 11, 12, 13, 14];
	let r = "";
	for (let i = 0; i < 25; i++) r += `<rect class="${on.includes(i) ? "on" : ""}" x="${(i % 5) * 4}" y="${Math.floor(i / 5) * 4}" width="3.2" height="3.2" rx="0.6"/>`;
	return `<svg viewBox="0 0 20 20" aria-hidden="true">${r}</svg>`;
}

// --------------------------------------------------------------- the setup

let lastSetup = "";
function renderSetup() {
	const setup = state.phase === "setup";
	setupEl.hidden = !setup;
	const key = JSON.stringify([setup, state.choices, isHost(), arcade.party?.host, state.players.length]);
	if (key === lastSetup) return;
	lastSetup = key;
	if (!setup) return void setupEl.replaceChildren();
	const balls = el("div", "bn-balls");
	LETTERS.forEach((L, c) => {
		const b = el("span", "bn-mini", L);
		b.dataset.col = String(c);
		balls.append(b);
	});
	setupEl.replaceChildren(el("h2", null, "BINGO NIGHT"), balls);
	const host = isHost();
	const turnsGame = state.choices.preset === "turns";
	setupEl.append(
		el("div", "bn-hint", !host
			? `${nameOf(arcade.party?.host)} is setting up the game.`
			: turnsGame
				? "Write 1 to 25 on your own card, then take turns calling numbers and strike them. First to reach the target calls BINGO; the game plays on for places."
				: state.players.length > 1
					? "Everyone gets a card of their own. The caller draws the balls; first to call BINGO with the pattern wins."
					: "Your own card. The caller draws the balls; call BINGO when the pattern is complete."),
	);
	setupEl.append(...optionRows(state.choices, (change) => arcade.act(change), !host));
	const go = el("div", "bn-go");
	const deal = btn("neon-btn neon-btn--accent bn-deal", turnsGame ? "START THE GAME" : "DEAL THE CARDS");
	deal.disabled = !host;
	deal.addEventListener("click", () => {
		if (!isHost()) return;
		feel.place(0.8);
		arcade.act({ start: 1 });
	});
	go.append(deal);
	setupEl.append(go);
}

// ------------------------------------------------------------------ render

const isTurns = () => state.preset === "turns";
function render() {
	if (!arcade.party) return;
	const over = state.phase === "over";
	const setup = state.phase === "setup";
	stage.dataset.preset = state.preset;
	stage.classList.toggle("over", over);
	turnsPage.head.hidden = turnsPage.main.hidden = !isTurns() || setup;
	caller.hidden = setup;
	timer.hidden = setup;
	play.hidden = setup || over;
	bay.hidden = setup || !state.card;
	document.body.style.setProperty("--bn-ink", seatColour(me()));
	renderSetup();
	renderNext();
	if (isTurns()) return;
	if (!setup) renderCaller();
	renderStrip();
	renderEnd();
	renderButton();
	renderMsg();
}

let lastMatch = -1;
let lastPhase = "";
/** Whatever just changed in `state`, catch the card and the screen up. */
function onState() {
	// The card waits for this phone's storage: saved daubs may be in it.
	if (!storageReady) return;
	if (!isTurns()) {
		if (state.card && gameKey() !== daubKey) openCard();
		if (!state.card && daubKey) {
			daubKey = "";
			cells = [];
			card.replaceChildren();
		}
		settleClaim();
		catchUp();
		if (state.phase === "over") finish();
	}
	if (state.phase !== "setup" && state.phase !== "over" && isHost()) {
		// The choices played, remembered on the host's device for its next first game.
		const c = { preset: state.preset, ...state.choices.caller, ...state.choices.turns };
		for (const k of CHOICE_KEYS) if (storage[k] !== c[k]) store.set(k, c[k]);
	}
	if (state.match !== lastMatch) {
		lastMatch = state.match;
		choosingNext = false;
	}
	if (lastPhase !== state.phase) {
		lastPhase = state.phase;
		if (!isTurns()) for (let i = 0; i < cells.length; i++) drawCell(i, false);
		requestAnimationFrame(fit);
	}
	render();
	if (isTurns() && state.phase !== "setup") turnsPage.update(state);
	settle();
}

// ------------------------------------------------------------- motion's end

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

// ------------------------------------------------------------------ input

bingoBtn.addEventListener("click", claimBingo);

addEventListener("keydown", (e) => {
	if (e.altKey || e.ctrlKey || e.metaKey) return;
	if (isTurns()) return void turnsPage.keydown(e);
	if (e.key === "Escape" && !board.hidden) {
		toggleBoard(false);
		e.preventDefault();
		return;
	}
	if (state.phase !== "play") return;
	if (e.key === "b" || e.key === "B") {
		claimBingo();
		e.preventDefault();
		return;
	}
	if (e.key === "c" || e.key === "C") {
		toggleBoard();
		e.preventDefault();
		return;
	}
	const move = { ArrowUp: -5, ArrowDown: 5, ArrowLeft: -1, ArrowRight: 1 }[e.key];
	if (move == null || !cells.length) return;
	e.preventDefault();
	let i = focusAt < 0 ? 0 : focusAt;
	const r = Math.floor(i / 5);
	const c = i % 5;
	if (move === -1 && c > 0) i -= 1;
	else if (move === 1 && c < 4) i += 1;
	else if (move === -5 && r > 0) i -= 5;
	else if (move === 5 && r < 4) i += 5;
	for (const b of cells) b.tabIndex = -1;
	cells[i].tabIndex = 0;
	focusAt = i;
	cells[i].focus();
});

// ----------------------------------------------------------------------- boot

arcade.on("view", ({ state: next }) => {
	state = next;
	cols = arcade.seatColors?.(state.players) ?? [];
	onState();
});
// The host may change (the setup is the host's), and names with it; a new
// host may never have had a claim the old one lost.
arcade.on("roster", () => {
	lastSetup = "";
	lastStrip = "";
	if (pending) send();
	turnsPage.resend();
	render();
	turnsPage.refresh();
});
arcade.on("rejected", (m) => {
	if (isTurns()) return turnsPage.rejected(m);
	if (m?.a?.claim && pending && m.a.claim.k === pending.k) {
		pending = null;
		render();
	}
	if (m?.reason) say(m.reason);
});
arcade.on("paused", ({ on }) => timer.classList.toggle("paused", !!on));
new ResizeObserver(() => requestAnimationFrame(fit)).observe(bay);
addEventListener("resize", () => turnsPage.fit());
setInterval(() => {
	if (state.phase !== "play") return;
	catchUp();
	renderButton();
	if (sayUntil && sayUntil <= now()) {
		sayUntil = 0;
		renderMsg();
	}
}, 250);

let storageReady = false;
arcade.init.then((init) => {
	storage = init?.storage ?? {};
	storageReady = true;
	onState();
});

/** For the tests: the game as this phone sees it, and its own daubs. */
arcade.debug = () => ({
	preset: state.preset,
	choices: state.choices,
	turns: isTurns() ? turnsPage.debug() : null,
	phase: state.phase,
	match: state.match,
	speed: state.speed,
	pattern: state.pattern,
	called: state.called.slice(),
	players: state.players.slice(),
	you: state.you,
	card: state.card ? state.card.slice() : null,
	daubs: daubs.map((d) => (d ? 1 : 0)).join(""),
	fouls: { ...state.fouls },
	locked: { ...state.locked },
	claimed: { ...state.claimed },
	left: { ...state.left },
	winners: state.winners.slice(),
	closing: state.closing,
	seen: state.seen,
	claimK,
	pending: pending ? pending.k : 0,
	lockedHere: lockedHere(),
	button: bingoBtn.textContent,
	cs: cellSize,
	cardShown: !card.hidden && !bay.hidden,
	boardOpen: !board.hidden,
});
