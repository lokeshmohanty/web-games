// draw-guess/draw-guess.js — Draw & Guess. An SDK v2 managed game, with a
// stream of strokes beside it.
//
// Free-for-all: everyone takes turns drawing while the rest guess. The rounds,
// the words, the guesses and the scores are draw-guess-rules.js `game()`, which
// the platform runs on the host: each phone gets its view (the drawer's has the
// word), the end card and PLAY AGAIN are the platform's, and the heir carries
// the game on — word and all — if the host leaves. Party spectators are left
// out of the drawing rotation but still see the board and the chat.
//
// The drawing is not state. The drawer streams it to everyone on channels
// (SDK v2 Layer 1), stamped with the round it belongs to, as a list of
// operations each phone keeps and paints: strokes (their points sent as they
// are drawn), fills, clears, and undoing any of them. The host replays the
// list to anyone who comes back mid-round.
//
// No bots. A bot that draws would be replaying a canned doodle, and a bot that
// guesses would be reading the word it was already told — neither is an
// opponent, and both make the round worse for the people actually playing.
//
// ## The look (Lokesh, 2026-12-07: "serious improvement in the ui")
//
// - A sheet of paper, as large as the screen leaves (4:5, the same shape on
//   every phone, since strokes are sent in its own coordinates), with a
//   faint grain from the theme's ink.
// - The drawer's toolbar: seven inks from the theme (ink and six player
//   colours), three pen sizes, an eraser, a fill bucket, undo and clear.
//   Strokes are smoothed (quadratic curves through the midpoints of the
//   points), start with a little taper, thin a little when drawn fast, and
//   follow a stylus's pressure where the pointer reports it. A soft pencil
//   scratch plays while the pen moves (only with the arcade's sound on).
// - Each round: the drawer picks one of three words; a ring counts the time
//   down; the reveal shows the word over the drawing, pinned up small, with
//   the scores and what the round gave each player.
// - The word sets are picked by the host before the first game only, and at
//   the end "Next game: … · CHANGE" (setup only the first time).
//
// The arcade's tests read: #board (the canvas), #tools, #chat-area,
// #chat-input (disabled for the drawer), #chat-send, #word-display (the
// drawer's word, letters only), #hud .timer (the seconds left), and
// arcade.debug() — phase, drawerId, word, strokes (points on the board).

const DG = drawGuessRules;
const { PHASES } = DG;

// The host's last sets and the words its phone has offered (its storage).
let lastHouse = null;
let lastSeen = [];
arcade.init.then((m) => {
	const h = m?.storage?.house;
	if (h && typeof h === "object") lastHouse = h;
	if (Array.isArray(m?.storage?.seen)) lastSeen = m.storage.seen;
});
const rules = DG.game({ isHost: (id) => id === arcade.party?.host, last: () => lastHouse, seen: () => lastSeen });
arcade.managed(rules);

const style = document.createElement("style");
style.textContent = `
	#game { position: absolute; inset: 0; display: flex; flex-direction: column; padding: 52px 8px 8px; gap: 6px; box-sizing: border-box; }
	/* The round, who draws, and the time as a ring. */
	#hud { display: flex; align-items: center; gap: 8px; min-height: 44px; font-size: 0.85rem; color: var(--ink-2); }
	#hud .round { font: 700 0.8rem var(--font-mono, monospace); color: var(--ink-3); white-space: nowrap; }
	#hud .who { flex: 1; min-width: 0; text-align: center; color: var(--ink); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	#hud .who b { color: var(--accent); }
	.dg-ring { position: relative; width: 44px; height: 44px; flex: none; }
	.dg-ring svg { position: absolute; inset: 0; transform: rotate(-90deg); }
	.dg-ring circle { fill: none; stroke-width: 4; }
	.dg-ring .track { stroke: var(--rule); }
	.dg-ring .left { stroke: var(--accent); stroke-linecap: round; transition: stroke-dashoffset 0.25s linear, stroke 0.3s; }
	.dg-ring.low .left { stroke: var(--danger); }
	.dg-ring .timer { position: absolute; inset: 0; display: grid; place-items: center; font: 700 0.9rem var(--font-mono, monospace); color: var(--ink); }
	.dg-ring.low .timer { color: var(--danger); }
	.dg-ring[hidden] { visibility: hidden; display: block; }
	#word-display { text-align: center; font: 700 clamp(1.15rem, 5vw, 1.6rem) var(--font-display); letter-spacing: 0.12em; color: var(--ink); min-height: 1.4em;
		white-space: pre; overflow: hidden; text-overflow: ellipsis; }
	#word-display.mine { color: var(--good); }
	#word-display.open { color: var(--accent); }
	#word-display small { font: 600 0.8rem var(--font-body); letter-spacing: 0; color: var(--ink-3); }
	/* The paper: as large as fits (sized by fitPaper), its own 4:5 shape. */
	#canvas-wrap { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; }
	.dg-paper { position: relative; flex: none; border-radius: 6px; overflow: hidden;
		background-color: var(--surface);
		background-image:
			radial-gradient(color-mix(in oklch, var(--ink) 5%, transparent) 0.6px, transparent 0.9px),
			radial-gradient(color-mix(in oklch, var(--ink) 4%, transparent) 0.5px, transparent 0.8px),
			linear-gradient(170deg, color-mix(in oklch, var(--surface) 90%, var(--ink)) 0%, transparent 18%, transparent 82%, color-mix(in oklch, var(--surface) 92%, var(--ink)) 100%);
		background-size: 5px 5px, 7px 7px, 100% 100%; background-position: 0 0, 2px 3px, 0 0;
		box-shadow: 0 1px 2px var(--scrim), 0 6px 18px var(--scrim), inset 0 0 0 1px var(--rule);
		transition: transform 0.35s ease-out; }
	.dg-paper.pinned { transform: rotate(-1.5deg); }
	.dg-paper.pinned::before { content: ""; position: absolute; left: 50%; top: 6px; z-index: 2; width: 12px; height: 12px; margin-left: -6px; border-radius: 50%;
		background: var(--danger); box-shadow: 0 2px 3px var(--scrim); }
	#board { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; display: block; }
	#board.can { cursor: crosshair; }
	#board.can.fill { cursor: cell; }
	/* Over the paper: the words to pick, who is picking, the word revealed. */
	.dg-over { position: absolute; inset: 0; z-index: 3; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
		padding: 16px; text-align: center; color: var(--ink); pointer-events: none; }
	.dg-over[hidden] { display: none; }
	.dg-over.dim { background: color-mix(in oklch, var(--surface) 82%, transparent); }
	.dg-over h2 { margin: 0; font: 700 1.05rem var(--font-display); color: var(--ink-2); letter-spacing: 0.06em; }
	.dg-over p { margin: 0; font-size: 0.9rem; color: var(--ink-2); }
	.dg-over .big { font: 700 clamp(1.5rem, 8vw, 2.2rem) var(--font-display); color: var(--accent); letter-spacing: 0.06em; }
	.dg-over button { pointer-events: auto; }
	.dg-over.top { justify-content: flex-start; padding-top: 22px; }
	.dg-over.top .tag { padding: 6px 14px; border-radius: 10px; background: var(--surface); box-shadow: 0 2px 8px var(--scrim); }
	.dg-choice { min-width: 200px; max-width: 100%; min-height: 52px; padding: 6px 18px; border-radius: 12px; border: 2px solid var(--accent); background: var(--surface);
		color: var(--ink); font: 700 1.15rem var(--font-display); letter-spacing: 0.04em; cursor: pointer; box-shadow: 0 2px 6px var(--scrim); }
	.dg-choice:hover, .dg-choice:focus-visible { background: var(--accent); color: var(--on-accent); outline: none; }
	/* The scores between rounds, under the pinned-up drawing. */
	.dg-board { width: min(100%, 420px); display: flex; flex-direction: column; gap: 3px; }
	.dg-board[hidden] { display: none; }
	.dg-row { display: grid; grid-template-columns: 1.6em minmax(0, 1fr) auto 4.2em; align-items: center; gap: 6px; min-height: 26px; padding: 0 8px;
		border-radius: 8px; background: var(--surface); border: 1px solid var(--rule); font-size: 0.85rem; color: var(--ink); }
	.dg-row.me { border-color: var(--accent); }
	.dg-row .rk { font: 700 0.8rem var(--font-mono, monospace); color: var(--ink-3); }
	.dg-row .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.dg-row .gain { font: 700 0.8rem var(--font-mono, monospace); color: var(--good); }
	.dg-row .tot { text-align: right; font: 700 0.9rem var(--font-mono, monospace); }
	/* The toolbar: the drawer's alone; a guesser's is a line saying who draws. */
	#tools { display: flex; flex-direction: column; gap: 4px; align-items: center; min-height: 20px; }
	#tools .line { display: flex; gap: 3px; justify-content: center; flex-wrap: nowrap; }
	#tools .says { font-size: 0.8rem; color: var(--ink-3); min-height: 1.2em; text-align: center; }
	.swatch { width: 44px; height: 44px; padding: 0; border-radius: 50%; border: 0; background: none; cursor: pointer; display: grid; place-items: center; }
	.swatch i { width: 28px; height: 28px; border-radius: 50%; background: var(--pen); box-shadow: inset 0 0 0 1.5px color-mix(in oklch, var(--ink) 25%, transparent);
		transition: transform 0.12s; }
	.swatch.active i { transform: scale(1.18); box-shadow: 0 0 0 3px var(--surface), 0 0 0 5px var(--ink); }
	.tool { width: 44px; height: 44px; padding: 0; border-radius: 12px; border: 2px solid var(--rule); background: var(--surface); color: var(--ink); cursor: pointer;
		display: grid; place-items: center; }
	.tool.active { border-color: var(--accent); background: color-mix(in oklch, var(--accent) 14%, var(--surface)); }
	.tool:disabled { opacity: 0.4; cursor: default; }
	.tool svg { width: 24px; height: 24px; }
	.tool .dot { border-radius: 50%; background: var(--ink); }
	.swatch:focus-visible, .tool:focus-visible { outline: 3px solid var(--accent); outline-offset: 1px; }
	/* The chat: guesses as they come; the drawer's is a short log. */
	#chat-area { height: 124px; flex: none; display: flex; flex-direction: column; border: 1px solid var(--rule); border-radius: 10px; background: var(--surface); overflow: hidden; }
	#chat-area.slim { height: 46px; }
	#chat-area.slim #chat-input-row { display: none; }
	#chat-log { flex: 1; overflow-y: auto; padding: 4px 10px; font-size: 0.85rem; line-height: 1.35; }
	#chat-log .line { margin: 1px 0; word-break: break-word; }
	#chat-log .line.correct { color: var(--good); font-weight: 700; }
	#chat-log .line.system { color: var(--ink-3); font-style: italic; }
	#chat-log .line .name { color: var(--accent); }
	#chat-input-row { display: flex; gap: 6px; padding: 6px; border-top: 1px solid var(--rule); }
	#chat-input { flex: 1; min-width: 0; background: var(--bg); border: 1px solid var(--rule); border-radius: 8px; color: var(--ink); padding: 8px 12px; min-height: 44px;
		box-sizing: border-box; font-size: 1rem; font-family: inherit; }
	#chat-input:focus { outline: none; border-color: var(--accent); }
	#chat-input:disabled { opacity: 0.5; }
	#chat-send { padding: 8px 16px; min-height: 44px; }
	/* The setup: the host picks the word sets (the first game only). */
	.dg-setup { position: absolute; inset: 0; z-index: 6; display: grid; place-items: center; padding: 60px 12px 12px; background: var(--scrim); box-sizing: border-box; }
	.dg-setup[hidden] { display: none; }
	.dg-panel { width: min(100%, 420px); max-height: 100%; overflow: auto; box-sizing: border-box; display: flex; flex-direction: column; gap: 10px; padding: 16px;
		border-radius: 14px; border: 2px solid var(--accent); background: var(--surface); box-shadow: 0 0 24px var(--glow); }
	.dg-panel h2 { margin: 0; text-align: center; font: 700 1.2rem var(--font-display); color: var(--accent); letter-spacing: 0.06em; }
	.dg-panel p { margin: 0; text-align: center; font-size: 0.85rem; color: var(--ink-2); }
	.dg-sets { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
	.dg-set { min-height: 52px; padding: 4px 8px; border-radius: 10px; border: 2px solid var(--rule); background: var(--surface-2); color: var(--ink); cursor: pointer;
		display: flex; flex-direction: column; align-items: center; justify-content: center; font: 700 0.9rem var(--font-display); }
	.dg-set small { font: 400 0.75rem var(--font-body); color: var(--ink-3); }
	.dg-set[aria-pressed="true"] { border-color: var(--accent); background: var(--accent); color: var(--on-accent); }
	.dg-set[aria-pressed="true"] small { color: var(--on-accent); }
	.dg-set:disabled { cursor: default; opacity: 0.9; }
	.dg-bulk { display: flex; gap: 6px; justify-content: center; }
	.dg-bulk button, .dg-next button { min-height: 44px; padding: 4px 14px; border-radius: 10px; border: 2px solid var(--rule); background: var(--surface-2); color: var(--ink);
		font: 700 0.85rem var(--font-display); cursor: pointer; }
	.dg-start { min-height: 52px; }
	/* The host's settings: drawing time and turns each, a compact row each. */
	.dg-opts { display: grid; grid-template-columns: auto 1fr; gap: 6px 8px; align-items: center; font-size: 0.8rem; color: var(--ink-2); }
	.dg-opts > span { letter-spacing: 0.06em; }
	.dg-opts > div { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
	.dg-opts button { min-height: 44px; padding: 4px 6px; border-radius: 10px; border: 2px solid var(--rule); background: var(--surface-2); color: var(--ink);
		font: 700 0.85rem var(--font-display); cursor: pointer; }
	.dg-opts button[aria-pressed="true"] { border-color: var(--accent); background: var(--accent); color: var(--on-accent); }
	.dg-opts button:disabled { cursor: default; opacity: 0.9; }
	/* The end: the scores, and the host's next game. */
	.dg-final { display: flex; flex-direction: column; gap: 4px; width: min(100%, 360px); }
	.dg-next { display: flex; flex-direction: column; gap: 8px; width: min(100%, 420px); font-size: 0.85rem; color: var(--ink-2); }
	.dg-next .line { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
	.dg-next b { color: var(--ink); }
	@media (prefers-reduced-motion: reduce) {
		.dg-paper, .dg-ring .left, .swatch i { transition: none; }
		.dg-paper.pinned { transform: none; }
	}
	/* A short phone: the paper takes what the rest leaves. */
	@media (max-height: 720px) {
		#game { gap: 4px; }
		#chat-area { height: 112px; }
		#chat-area.slim { height: 40px; }
	}
`;
document.head.append(style);

const markup = document.createElement("div");
markup.innerHTML = `<div id="game">
  <div id="hud"></div>
  <div id="word-display" aria-live="polite"></div>
  <div id="canvas-wrap">
    <div class="dg-paper">
      <canvas id="board" aria-label="The drawing"></canvas>
      <div class="dg-over" hidden></div>
    </div>
    <div class="dg-board" hidden aria-label="Scores"></div>
  </div>
  <div id="tools"></div>
  <div id="chat-area">
    <div id="chat-log" aria-live="polite"></div>
    <div id="chat-input-row">
      <input id="chat-input" type="text" placeholder="Type your guess…" autocomplete="off" maxlength="60" aria-label="Your guess" />
      <button id="chat-send" class="neon-btn">SEND</button>
    </div>
  </div>
</div>
<div id="overlay" class="overlay" hidden></div>
<div class="dg-setup" hidden></div>`;
document.body.append(...markup.children);

// ── Config ──────────────────────────────────────────────
// The paper's own coordinates, the same on every phone; its pixels are 1.5
// of those everywhere (not the phone's own density), so a fill floods the
// same region on every phone.
const LW = 600;
const LH = 750;
const PX = 1.5;
// Inks are the theme's, sent as an index so every phone draws a stroke in
// its own theme: "ink" reads on any paper, light or dark.
const PENS = ["ink", 0, 1, 2, 3, 4, 5]; // a token, or a player colour (0-based)
const penColor = (i) => {
	const t = arcade.theme;
	const k = PENS[i] ?? PENS[0];
	return (typeof k === "string" ? t?.tokens[k] : t?.players[k]) ?? "gray"; // theme-exempt: before the theme arrives
};
const SIZES = [3, 7, 14]; // fine, medium, broad
const SIZE_NAMES = ["Fine pen", "Medium pen", "Broad pen"];

// ── DOM ──────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
const hudEl = $("hud");
const wordEl = $("word-display");
const wrapEl = $("canvas-wrap");
const paperEl = document.querySelector(".dg-paper");
const overEl = document.querySelector(".dg-over");
const boardEl = document.querySelector(".dg-board");
const canvas = $("board");
const c2d = canvas.getContext("2d", { willReadFrequently: true });
const toolsEl = $("tools");
const chatArea = $("chat-area");
const chatLog = $("chat-log");
const chatInput = $("chat-input");
const chatSend = $("chat-send");
const overlayEl = $("overlay");
const setupEl = document.querySelector(".dg-setup");
canvas.width = LW * PX;
canvas.height = LH * PX;
c2d.setTransform(PX, 0, 0, PX, 0, 0);

const el = (tag, className, text) => {
	const n = document.createElement(tag);
	if (className) n.className = className;
	if (text != null) n.textContent = text;
	return n;
};
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const quiet = () => arcade.settings?.sound === false;

// ── State ────────────────────────────────────────────────
// `view` is the host's word on the game; the picture is this phone's own.
let view = { match: 0, phase: "setup", round: 0, totalRounds: 0, drawer: null, hint: "", word: null, choices: [], sets: [], guessed: [], gained: {}, scores: {}, chat: [], players: [] };
let deadline = 0; // performance.now() when this phase ends, from the view's msLeft
let phaseMs = 1; // the phase's whole length, for the ring
let timeLeft = 0;
let chatSeen = 0; // the last chat line shown
let chatMatch = 0;
let pen = 0; // index into PENS
let size = 1; // index into SIZES
let tool = "pen"; // pen | erase | fill
let canvasEpoch = -1; // which round's picture the canvas holds
// The picture: every operation since the round began, in order. A stroke is
// { t: "stroke", id, pen, size, erase, pts: [[x, y, p]…], done }; a fill
// { t: "fill", id, x, y, pen }; a clear { t: "clear", id }. Undone ones stay,
// marked, so a late undo of the same id changes nothing.
let ops = [];
let nextId = 1;
let drawingNow = null; // the drawer's stroke under the pen: { op, sent }

const self = () => arcade.party?.self ?? null;
const phase = () => view.phase;
const amDrawer = () => view.drawer === self();
const canDraw = () => phase() === "drawing" && amDrawer();
/** A round's picture: a newer round's stroke clears the old one. */
const epochOf = (v) => v.match * 1000 + v.round;

function nameOf(id) {
	const m = arcade.party?.members.find((x) => x.id === id);
	if (m?.name) return m.name;
	const i = view.players.indexOf(id);
	return i >= 0 ? `Player ${i + 1}` : String(id ?? "").slice(0, 6);
}

// ── Painting ─────────────────────────────────────────────
function wipe() {
	c2d.save();
	c2d.setTransform(1, 0, 0, 1, 0, 0);
	c2d.clearRect(0, 0, canvas.width, canvas.height);
	c2d.restore();
}
/** A segment's width: the pen's, by pressure, a taper at the start and thinner when fast. */
function widthAt(op, j) {
	const base = SIZES[op.size] ?? SIZES[1];
	if (op.erase) return base * 2.6;
	const p = op.pts[j][2] ?? 0.5;
	const press = 0.55 + p * 0.9; // a mouse (0.5) draws at the pen's size
	const taper = Math.min(1, 0.45 + j * 0.14);
	const [a, b] = [op.pts[Math.max(0, j - 1)], op.pts[j]];
	const fast = Math.hypot(b[0] - a[0], b[1] - a[1]);
	const speed = Math.max(0.7, Math.min(1.08, 1.12 - fast / 70));
	return base * press * taper * speed;
}
function inkFor(op) {
	c2d.globalCompositeOperation = op.erase ? "destination-out" : "source-over";
	c2d.strokeStyle = c2d.fillStyle = op.erase ? "black" : penColor(op.pen); // theme-exempt: an eraser's colour is only its shape
	c2d.lineCap = "round";
	c2d.lineJoin = "round";
}
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
/** Point `j` of a stroke arrived: the curve up to it (through the midpoints). */
function paintPoint(op, j) {
	const P = op.pts;
	inkFor(op);
	c2d.beginPath();
	if (j === 0) {
		// A dot, until the pen moves.
		c2d.arc(P[0][0], P[0][1], widthAt(op, 0) / 2, 0, Math.PI * 2);
		c2d.fill();
	} else if (j === 1) {
		const m = mid(P[0], P[1]);
		c2d.lineWidth = widthAt(op, 1);
		c2d.moveTo(P[0][0], P[0][1]);
		c2d.lineTo(m[0], m[1]);
		c2d.stroke();
	} else {
		const a = mid(P[j - 2], P[j - 1]);
		const b = mid(P[j - 1], P[j]);
		c2d.lineWidth = widthAt(op, j);
		c2d.moveTo(a[0], a[1]);
		c2d.quadraticCurveTo(P[j - 1][0], P[j - 1][1], b[0], b[1]);
		c2d.stroke();
	}
	c2d.globalCompositeOperation = "source-over";
}
/** A stroke is finished: its last half-segment, to the last point. */
function paintEnd(op) {
	const P = op.pts;
	if (P.length < 2) return;
	inkFor(op);
	const a = mid(P.at(-2), P.at(-1));
	c2d.beginPath();
	c2d.lineWidth = widthAt(op, P.length - 1) * 0.8;
	c2d.moveTo(a[0], a[1]);
	c2d.lineTo(P.at(-1)[0], P.at(-1)[1]);
	c2d.stroke();
	c2d.globalCompositeOperation = "source-over";
}
/** Flood the region round (x, y) that is the colour found there, in `color`. */
function flood(x, y, color) {
	const W = canvas.width;
	const H = canvas.height;
	const sx = Math.floor(x * PX);
	const sy = Math.floor(y * PX);
	if (sx < 0 || sy < 0 || sx >= W || sy >= H) return;
	const img = c2d.getImageData(0, 0, W, H);
	const d = img.data;
	const at = (sy * W + sx) * 4;
	const seed = [d[at], d[at + 1], d[at + 2], d[at + 3]];
	const TOL = 60;
	const near = (i) => Math.abs(d[i] - seed[0]) + Math.abs(d[i + 1] - seed[1]) + Math.abs(d[i + 2] - seed[2]) + Math.abs(d[i + 3] - seed[3]) * 1.5 <= TOL;
	const mask = new Uint8Array(W * H);
	const stack = [sx, sy];
	while (stack.length) {
		const py = stack.pop();
		let px = stack.pop();
		while (px >= 0 && !mask[py * W + px] && near((py * W + px) * 4)) px--;
		px++;
		let up = false;
		let down = false;
		while (px < W && !mask[py * W + px] && near((py * W + px) * 4)) {
			mask[py * W + px] = 1;
			if (py > 0) {
				const n = !mask[(py - 1) * W + px] && near(((py - 1) * W + px) * 4);
				if (n && !up) stack.push(px, py - 1);
				up = n;
			}
			if (py < H - 1) {
				const n = !mask[(py + 1) * W + px] && near(((py + 1) * W + px) * 4);
				if (n && !down) stack.push(px, py + 1);
				down = n;
			}
			px++;
		}
	}
	// The colour, as pixels: painted once on a 1x1 canvas.
	const probe = document.createElement("canvas").getContext("2d");
	probe.fillStyle = color;
	probe.fillRect(0, 0, 1, 1);
	const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
	// One pixel into the edge, so no pale fringe stays inside a line.
	for (let i = 0; i < W * H; i++) {
		const on = mask[i] || (i % W > 0 && mask[i - 1]) || (i % W < W - 1 && mask[i + 1]) || mask[i - W] || mask[i + W];
		if (!on) continue;
		const k = i * 4;
		if (!mask[i] && d[k + 3] > 200) continue; // a line's own pixels stay
		d[k] = r;
		d[k + 1] = g;
		d[k + 2] = b;
		d[k + 3] = 255;
	}
	c2d.putImageData(img, 0, 0);
}
function paintOp(op) {
	if (op.undone) return;
	if (op.t === "clear") wipe();
	else if (op.t === "fill") flood(op.x, op.y, penColor(op.pen));
	else if (op.t === "stroke") {
		op.pts.forEach((_, j) => paintPoint(op, j));
		if (op.done) paintEnd(op);
	}
}
/** The picture again from its operations (an undo, a theme change, a replay). */
function repaint() {
	wipe();
	for (const op of ops) paintOp(op);
}
/** Make the canvas round `e`'s: a fresh picture when that round is newer. */
function toEpoch(e) {
	if (e === canvasEpoch) return true;
	if (e < canvasEpoch) return false; // a straggler from a round that has gone
	canvasEpoch = e;
	ops = [];
	nextId = 1;
	drawingNow = null;
	wipe();
	return true;
}
const findOp = (id) => ops.find((o) => o.id === id);
/** Points on the board (the tests' measure of "the lines reached"). */
function pointCount() {
	const live = ops.filter((o) => !o.undone);
	const k = live.findLastIndex((o) => o.t === "clear");
	return live.slice(k + 1).reduce((n, o) => n + (o.t === "stroke" ? o.pts.length : 1), 0);
}

// ── The stream (SDK v2 Layer 1 channels) ─────────────────
// "stroke": { e, id, at, pts, pen, size, erase, done } — points from `at` on.
// "op":     { e, op: { t: "fill" | "clear", … } } or { e, undo: id }.
// "strokes": the host's replay, { e, first, ops } in chunks.
function takeStroke(m) {
	let op = findOp(m.id);
	if (!op) {
		op = { t: "stroke", id: m.id, pen: m.pen, size: m.size, erase: !!m.erase, pts: [], done: false };
		ops.push(op);
	}
	const from = Math.max(0, op.pts.length - (m.at ?? 0));
	for (const p of (m.pts ?? []).slice(from)) {
		op.pts.push(p);
		if (!op.undone) paintPoint(op, op.pts.length - 1);
	}
	if (m.done && !op.done) {
		op.done = true;
		if (!op.undone) paintEnd(op);
	}
}
function takeOp(m) {
	if (m.undo != null) {
		const op = findOp(m.undo);
		if (op && !op.undone) {
			op.undone = true;
			repaint();
		}
		return;
	}
	if (m.op && !findOp(m.op.id)) {
		ops.push(m.op);
		paintOp(m.op);
	}
}
const strokeCh = arcade.channel("stroke", (m) => {
	if (m && Number.isFinite(m.e) && toEpoch(m.e)) takeStroke(m);
});
const opCh = arcade.channel("op", (m) => {
	if (m && Number.isFinite(m.e) && toEpoch(m.e)) takeOp(m);
});
const replayCh = arcade.channel("strokes", (d, from) => {
	if (from !== arcade.party?.host || !Number.isFinite(d?.e)) return;
	if (d.first && d.e >= canvasEpoch) {
		canvasEpoch = d.e;
		ops = [];
	}
	if (d.e !== canvasEpoch) return;
	for (const op of d.ops ?? []) if (!findOp(op.id)) ops.push(op);
	repaint();
});
/** Host: the picture so far, to one player, in chunks a data channel takes. */
function replayTo(who) {
	const all = ops.slice();
	for (let i = 0; i === 0 || i < all.length; i += 40) replayCh.send({ first: i === 0, e: canvasEpoch, ops: all.slice(i, i + 40) }, who);
}

// ── Drawing ──────────────────────────────────────────────
let flushAt = 0;
function flush(force = false) {
	const d = drawingNow;
	if (!d) return;
	const now = performance.now();
	if (!force && now - flushAt < 33) return;
	flushAt = now;
	const { op } = d;
	if (d.sent >= op.pts.length && !(force && op.done)) return;
	strokeCh.send({ e: canvasEpoch, id: op.id, at: d.sent, pts: op.pts.slice(d.sent), pen: op.pen, size: op.size, erase: op.erase, done: op.done });
	d.sent = op.pts.length;
}
function pointOf(e) {
	const r = canvas.getBoundingClientRect();
	const x = Math.round(((e.clientX - r.left) / r.width) * LW * 10) / 10;
	const y = Math.round(((e.clientY - r.top) / r.height) * LH * 10) / 10;
	// A stylus's pressure; a mouse or a finger says 0.5 (or nothing).
	const p = e.pointerType === "pen" && e.pressure > 0 ? Math.round(e.pressure * 100) / 100 : 0.5;
	return [Math.max(0, Math.min(LW, x)), Math.max(0, Math.min(LH, y)), p];
}
function sendOp(op) {
	ops.push(op);
	paintOp(op);
	opCh.send({ e: canvasEpoch, op });
	updateTools();
}
function undo() {
	if (!canDraw()) return;
	const op = [...ops].reverse().find((o) => !o.undone);
	if (!op) return;
	op.undone = true;
	repaint();
	opCh.send({ e: canvasEpoch, undo: op.id });
	feel.tap();
	updateTools();
}
function clearAll() {
	if (!canDraw() || !ops.some((o) => !o.undone)) return;
	toEpoch(epochOf(view));
	sendOp({ t: "clear", id: nextId++ });
	feel.place(0.6);
}
canvas.addEventListener("pointerdown", (e) => {
	if (!canDraw() || e.button > 0) return;
	e.preventDefault();
	toEpoch(epochOf(view));
	const pt = pointOf(e);
	if (tool === "fill") {
		sendOp({ t: "fill", id: nextId++, x: pt[0], y: pt[1], pen });
		feel.place(0.7);
		return;
	}
	try {
		canvas.setPointerCapture(e.pointerId);
	} catch {}
	const op = { t: "stroke", id: nextId++, pen, size, erase: tool === "erase", pts: [pt], done: false };
	ops.push(op);
	drawingNow = { op, sent: 0, pid: e.pointerId, last: pt };
	paintPoint(op, 0);
	pencil.start();
	flush(true);
});
canvas.addEventListener("pointermove", (e) => {
	const d = drawingNow;
	if (!d || e.pointerId !== d.pid) return;
	e.preventDefault();
	// Every point the pointer had since the last event: smoother curves.
	const evs = e.getCoalescedEvents?.() ?? [];
	for (const ev of evs.length ? evs : [e]) {
		const pt = pointOf(ev);
		const last = d.op.pts.at(-1);
		const dist = Math.hypot(pt[0] - last[0], pt[1] - last[1]);
		if (dist < 1.5) continue;
		d.op.pts.push(pt);
		paintPoint(d.op, d.op.pts.length - 1);
		pencil.move(dist);
	}
	flush();
});
function penUp(e) {
	const d = drawingNow;
	if (!d || (e && e.pointerId !== d.pid)) return;
	d.op.done = true;
	paintEnd(d.op);
	flush(true);
	drawingNow = null;
	pencil.stop();
	updateTools();
}
canvas.addEventListener("pointerup", penUp);
canvas.addEventListener("pointercancel", penUp);
addEventListener("keydown", (e) => {
	if (!canDraw() || e.target === chatInput) return;
	if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
		e.preventDefault();
		undo();
	}
});

// The pencil: soft filtered noise while the pen moves, louder when faster.
const pencil = (() => {
	let src = null;
	let gain = null;
	let band = null;
	let fade = 0;
	return {
		start() {
			if (quiet() || src) return;
			const a = feel.wake?.();
			if (!a) return;
			const len = a.sampleRate;
			const buf = a.createBuffer(1, len, a.sampleRate);
			const d = buf.getChannelData(0);
			// Grainy, not hissing: noise with an uneven grain to it.
			for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin(i / (8 + (i % 13))));
			src = a.createBufferSource();
			src.buffer = buf;
			src.loop = true;
			band = a.createBiquadFilter();
			band.type = "bandpass";
			band.frequency.value = 2600 + Math.random() * 900;
			band.Q.value = 0.9;
			gain = a.createGain();
			gain.gain.value = 0.0001;
			src.connect(band).connect(gain).connect(a.destination);
			src.start();
		},
		move(dist) {
			if (!gain) return;
			const a = gain.context;
			clearTimeout(fade);
			const g = Math.min(0.07, 0.012 + dist * 0.004);
			gain.gain.setTargetAtTime(g, a.currentTime, 0.02);
			band.frequency.setTargetAtTime(2200 + Math.min(2000, dist * 120), a.currentTime, 0.05);
			// Still pen, quiet paper.
			fade = setTimeout(() => gain?.gain.setTargetAtTime(0.0001, a.currentTime, 0.04), 80);
		},
		stop() {
			if (!src) return;
			const s = src;
			const g = gain;
			g.gain.setTargetAtTime(0.0001, g.context.currentTime, 0.03);
			setTimeout(() => {
				try {
					s.stop();
				} catch {}
			}, 150);
			src = gain = band = null;
		},
	};
})();

// ── The toolbar ──────────────────────────────────────────
const ICONS = {
	erase: '<path d="M15 4l5 5-9 9H6l-3-3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 10l5 5M6 18h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
	fill: '<path d="M5 11l7-7 7 7-7 7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M5 11h14l-7 7z" fill="currentColor" opacity="0.5"/><path d="M20 15c1 1.5 1.5 2.4 1.5 3a1.5 1.5 0 0 1-3 0c0-.6.5-1.5 1.5-3z" fill="currentColor"/>',
	undo: '<path d="M9 7L4 12l5 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 12h10a6 6 0 0 1 0 12h-3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" transform="translate(0 -4)"/>',
	clear: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
};
function icon(name) {
	const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
	s.setAttribute("viewBox", "0 0 24 24");
	s.setAttribute("aria-hidden", "true");
	s.innerHTML = ICONS[name];
	return s;
}
function toolBtn(name, label, onClick) {
	const b = el("button", "tool");
	b.type = "button";
	b.dataset.tool = name;
	b.setAttribute("aria-label", label);
	b.title = label;
	b.append(icon(name));
	b.addEventListener("click", onClick);
	return b;
}
// Rebuilt only when what it shows changes: a rebuild between a finger going
// down and coming up would eat the tap.
let toolsKey = "";
function setupTools(force = false) {
	const key = JSON.stringify([phase(), amDrawer(), view.drawer, view.guessed.length, view.match, view.round]);
	if (key === toolsKey && !force) return updateTools();
	toolsKey = key;
	toolsEl.replaceChildren();
	if (!(phase() === "drawing" && amDrawer())) {
		// A guesser's: how the table is doing.
		const says = el("div", "says");
		if (phase() === "drawing") {
			const n = view.guessed.length;
			const of = Math.max(0, view.players.length - 1);
			says.textContent = view.guessed.includes(self()) ? `You have it · ${n} of ${of} guessed` : n ? `${n} of ${of} guessed it` : "Be the first to guess";
		}
		toolsEl.append(says);
		return;
	}
	const inks = el("div", "line");
	inks.setAttribute("role", "group");
	inks.setAttribute("aria-label", "Ink");
	PENS.forEach((_, i) => {
		const b = el("button", "swatch");
		b.type = "button";
		b.dataset.pen = String(i);
		b.setAttribute("aria-label", `Ink ${i + 1}`);
		const dot = el("i");
		b.style.setProperty("--pen", penColor(i));
		b.append(dot);
		b.addEventListener("click", () => {
			pen = i;
			if (tool === "erase") tool = "pen";
			feel.tap();
			updateTools();
		});
		inks.append(b);
	});
	const kit = el("div", "line");
	SIZES.forEach((s, i) => {
		const b = el("button", "tool");
		b.type = "button";
		b.dataset.size = String(i);
		b.setAttribute("aria-label", SIZE_NAMES[i]);
		const dot = el("span", "dot");
		dot.style.width = dot.style.height = `${Math.max(4, s * 1.4)}px`;
		b.append(dot);
		b.addEventListener("click", () => {
			size = i;
			if (tool === "fill") tool = "pen";
			feel.tap();
			updateTools();
		});
		kit.append(b);
	});
	kit.append(
		toolBtn("erase", "Eraser", () => {
			tool = tool === "erase" ? "pen" : "erase";
			feel.tap();
			updateTools();
		}),
		toolBtn("fill", "Fill", () => {
			tool = tool === "fill" ? "pen" : "fill";
			feel.tap();
			updateTools();
		}),
		toolBtn("undo", "Undo", undo),
		toolBtn("clear", "Clear the paper", clearAll),
	);
	// The old CLEAR's id, for anyone who presses it by name.
	kit.lastElementChild.id = "clear-btn";
	toolsEl.append(inks, kit);
	updateTools();
}
/** What is in hand, and what can be undone, said on the buttons. */
function updateTools() {
	for (const b of toolsEl.querySelectorAll(".swatch")) {
		const on = Number(b.dataset.pen) === pen && tool !== "erase";
		b.classList.toggle("active", on);
		b.setAttribute("aria-pressed", String(on));
	}
	for (const b of toolsEl.querySelectorAll("[data-size]")) {
		const on = Number(b.dataset.size) === size && tool !== "fill";
		b.classList.toggle("active", on);
		b.setAttribute("aria-pressed", String(on));
		b.querySelector(".dot").style.background = tool === "erase" ? "var(--ink-3)" : penColor(pen);
	}
	for (const name of ["erase", "fill"]) {
		const b = toolsEl.querySelector(`[data-tool="${name}"]`);
		if (!b) continue;
		b.classList.toggle("active", tool === name);
		b.setAttribute("aria-pressed", String(tool === name));
	}
	const any = ops.some((o) => !o.undone);
	const u = toolsEl.querySelector('[data-tool="undo"]');
	if (u) u.disabled = !any;
	const c = toolsEl.querySelector('[data-tool="clear"]');
	if (c) c.disabled = !any;
	canvas.classList.toggle("can", canDraw());
	canvas.classList.toggle("fill", tool === "fill");
}

// ── The paper's size ─────────────────────────────────────
/** As large as the space left, in the paper's 4:5; smaller at the reveal, with the scores under it. */
function fitPaper() {
	const r = wrapEl.getBoundingClientRect();
	const gap = 8;
	const under = boardEl.hidden ? 0 : boardEl.getBoundingClientRect().height + gap;
	const h = Math.max(80, r.height - under);
	const w = Math.max(64, r.width);
	let pw = Math.min(w, h * (LW / LH));
	if (!boardEl.hidden) pw = Math.min(pw, w * 0.62);
	paperEl.style.width = `${Math.floor(pw)}px`;
	paperEl.style.height = `${Math.floor(pw * (LH / LW))}px`;
}
new ResizeObserver(() => fitPaper()).observe(wrapEl);

// ── The screen ───────────────────────────────────────────
const RING_R = 19;
const RING_C = 2 * Math.PI * RING_R;
function renderHud() {
	hudEl.replaceChildren();
	const p = phase();
	const round = el("div", "round", p === "gameover" ? "GAME OVER" : view.totalRounds && p !== "setup" ? `ROUND ${Math.min(view.round + 1, view.totalRounds)}/${view.totalRounds}` : "");
	const who = el("div", "who");
	if (p === "choosing") who.append(amDrawer() ? "Your turn to draw" : `${nameOf(view.drawer)} is picking a word`);
	else if (p === "drawing") {
		if (amDrawer()) who.append("You are drawing");
		else who.append(el("b", null, nameOf(view.drawer)), " is drawing");
	} else if (p === "reveal") who.append("Round over");
	else if (p === "setup") who.append("Picking the words");
	const ring = el("div", "dg-ring");
	ring.innerHTML = `<svg viewBox="0 0 44 44" aria-hidden="true"><circle class="track" cx="22" cy="22" r="${RING_R}"/><circle class="left" cx="22" cy="22" r="${RING_R}" stroke-dasharray="${RING_C.toFixed(1)}"/></svg>`;
	const t = el("span", "timer");
	ring.append(t);
	ring.hidden = !(p === "drawing" || p === "choosing" || p === "reveal");
	hudEl.append(round, who, ring);
	updateRing();
}
function updateRing() {
	const ring = hudEl.querySelector(".dg-ring");
	if (!ring) return;
	const t = ring.querySelector(".timer");
	if (t.textContent !== String(timeLeft)) t.textContent = String(timeLeft);
	t.setAttribute("aria-label", `${timeLeft} seconds left`);
	const left = Math.max(0, Math.min(1, (deadline - performance.now()) / phaseMs));
	ring.querySelector(".left").style.strokeDashoffset = String((RING_C * (1 - left)).toFixed(1));
	ring.classList.toggle("low", phase() === "drawing" && timeLeft <= 10);
}

function renderWord() {
	const p = phase();
	wordEl.className = "";
	wordEl.replaceChildren();
	if (p === "drawing" && amDrawer()) {
		// The drawer's word alone (the tests read its letters).
		wordEl.textContent = (view.word ?? "").toUpperCase();
		wordEl.classList.add("mine");
	} else if (p === "drawing") {
		const parts = view.hint.split(" ");
		wordEl.append(view.hint.split("").map((c) => (c === " " ? "  " : c)).join(" "), el("small", null, `  (${parts.map((x) => x.length).join(", ")})`));
	} else if (p === "reveal") {
		// The word is on the paper; here, who draws next.
		const next = view.round + 1 < view.totalRounds ? view.players[(view.round + 1) % view.players.length] : null;
		if (next) wordEl.append(el("small", null, next === self() ? "You draw next" : `${nameOf(next)} draws next`));
	} else if (p === "gameover") {
		wordEl.textContent = view.word ? view.word.toUpperCase() : "";
		wordEl.classList.add("open");
	}
}

/** Over the paper: the three words (the drawer), who is picking, the word revealed. */
function renderOver() {
	const p = phase();
	overEl.replaceChildren();
	overEl.className = "dg-over";
	overEl.hidden = true;
	paperEl.classList.toggle("pinned", p === "reveal" && !reduced());
	if (p === "choosing") {
		overEl.hidden = false;
		overEl.classList.add("dim");
		if (amDrawer() && view.choices.length) {
			overEl.append(el("h2", null, "PICK A WORD TO DRAW"));
			view.choices.forEach((w, i) => {
				const b = el("button", "dg-choice", w.toUpperCase());
				b.type = "button";
				b.dataset.pick = String(i);
				b.addEventListener("click", () => {
					feel.place();
					arcade.act({ pick: i });
				});
				overEl.append(b);
			});
			overEl.append(el("p", null, "Or one is picked for you when the time is up."));
		} else {
			overEl.append(el("h2", null, `${nameOf(view.drawer).toUpperCase()} IS PICKING A WORD`), el("p", null, "Get ready to guess."));
		}
	} else if (p === "reveal") {
		overEl.hidden = false;
		overEl.classList.add("top");
		const tag = el("div", "tag");
		tag.append(el("p", null, "The word was"), el("div", "big", (view.word ?? "").toUpperCase()));
		overEl.append(tag);
	}
}

/** Between rounds: everyone's points, and what this round gave. */
function renderBoard() {
	const show = phase() === "reveal";
	boardEl.hidden = !show;
	boardEl.replaceChildren();
	if (show) {
		const ids = [...new Set([...view.players, ...Object.keys(view.scores)])];
		ids.sort((a, b) => (view.scores[b] ?? 0) - (view.scores[a] ?? 0));
		ids.forEach((id, k) => {
			const row = el("div", "dg-row" + (id === self() ? " me" : ""));
			row.dataset.id = id;
			const gain = view.gained[id] ?? 0;
			row.append(el("span", "rk", String(k + 1)), el("span", "nm", nameOf(id) + (id === view.drawer ? " ✎" : "")), el("span", "gain", gain ? `+${gain}` : ""), el("span", "tot", String(view.scores[id] ?? 0)));
			boardEl.append(row);
		});
	}
	fitPaper();
}

function updateInputState() {
	const guessed = view.guessed.includes(self());
	const canGuess = phase() === "drawing" && !amDrawer() && !guessed;
	chatInput.disabled = !canGuess;
	chatInput.placeholder = canGuess ? "Type your guess…" : amDrawer() ? "You are drawing!" : guessed ? "You guessed it! 🎉" : "Waiting…";
	chatSend.disabled = !canGuess;
	// The drawer's chat is a short log of the guesses: the paper gets the room.
	chatArea.classList.toggle("slim", amDrawer() && (phase() === "drawing" || phase() === "choosing"));
}

function addChatLine(name, text, kind) {
	const line = el("div", "line" + (kind ? " " + kind : ""));
	if (kind === "correct") line.textContent = `🎉 ${name} guessed it!`;
	else if (kind === "system") line.textContent = text;
	else line.append(el("span", "name", name + ": "), document.createTextNode(text));
	chatLog.append(line);
	chatLog.scrollTop = chatLog.scrollHeight;
}

// ── The setup, and the next game (the host's) ───────────
const SET_LABEL = Object.fromEntries(DG.SETS.map((s) => [s.id, s.label]));
const setWords = (sets) => sets.map((id) => SET_LABEL[id] ?? id).join(", ");
function setButtons(chosen, onPick, enabled) {
	const grid = el("div", "dg-sets");
	grid.setAttribute("role", "group");
	grid.setAttribute("aria-label", "Word sets");
	for (const s of DG.SETS) {
		const on = chosen.includes(s.id);
		const b = el("button", "dg-set");
		b.type = "button";
		b.dataset.set = s.id;
		b.setAttribute("aria-pressed", String(on));
		b.append(s.label, el("small", null, `${s.words.length} words`));
		b.disabled = !enabled;
		// The last set on stays on: a game needs words.
		b.addEventListener("click", () => {
			const next = on ? chosen.filter((x) => x !== s.id) : [...chosen, s.id];
			if (next.length) onPick(next);
		});
		grid.append(b);
	}
	return grid;
}
function bulkButtons(onPick) {
	const bulk = el("div", "dg-bulk");
	for (const [label, sets] of [["EVERYDAY", DG.SIMPLE], ["ALL", DG.SET_IDS]]) {
		const b = el("button", null, label);
		b.type = "button";
		b.addEventListener("click", () => onPick([...sets]));
		bulk.append(b);
	}
	return bulk;
}
/** "60 s to draw, 2 turns each". */
const optWords = (o) => `${o.draw / 1000} s to draw, ${o.turns} turn${o.turns === 1 ? "" : "s"} each`;
/** The drawing time and turns each, as two rows of choices. */
function optButtons(o, onPick, enabled) {
	const box = el("div", "dg-opts");
	const row = (label, items) => {
		const g = el("div");
		g.setAttribute("role", "group");
		g.setAttribute("aria-label", label);
		for (const [text, on, change, data] of items) {
			const b = el("button", null, text);
			b.type = "button";
			Object.assign(b.dataset, data);
			b.setAttribute("aria-pressed", String(on));
			b.disabled = !enabled;
			b.addEventListener("click", () => onPick(change));
			g.append(b);
		}
		box.append(el("span", null, label.toUpperCase()), g);
	};
	row("Drawing", DG.DRAW_MS.map((ms) => [`${ms / 1000} S`, o.draw === ms, { draw: ms }, { draw: String(ms) }]));
	row("Turns each", DG.TURNS.map((n) => [String(n), o.turns === n, { turns: n }, { turns: String(n) }]));
	return box;
}
let setupKey = "";
function renderSetup() {
	const show = phase() === "setup";
	setupEl.hidden = !show;
	if (!show) return void (setupKey = "");
	const host = arcade.party?.host === self();
	const key = JSON.stringify([view.sets, view.draw, view.turns, host]);
	if (key === setupKey) return;
	setupKey = key;
	const panel = el("div", "dg-panel");
	panel.append(el("h2", null, "DRAW & GUESS"));
	const opts = { draw: view.draw ?? PHASES.drawing, turns: view.turns ?? DG.ROUNDS_PER_PLAYER };
	panel.append(el("p", null, host ? "Pick the words to draw from. Each one comes up once until its set is spent." : `${arcade.party?.members?.find((m) => m.id === arcade.party?.host)?.name || "The host"} is setting up the game: ${setWords(view.sets)}; ${optWords(opts)}.`));
	const house = () => ({ sets: view.sets, ...opts });
	const pick = (sets) => {
		keepHouse({ ...house(), sets });
		arcade.act({ sets });
	};
	panel.append(setButtons(view.sets, pick, host));
	if (host) {
		panel.append(bulkButtons(pick));
		panel.append(
			optButtons(opts, (change) => {
				keepHouse({ ...house(), ...change });
				arcade.act(change);
			}, true),
		);
		const go = el("button", "neon-btn dg-start", "START");
		go.type = "button";
		go.disabled = view.players.length < 2;
		go.addEventListener("click", () => arcade.act({ start: true }));
		panel.append(go);
		if (view.players.length < 2) panel.append(el("p", null, "Waiting for a second player: invite a friend."));
	}
	setupEl.replaceChildren(panel);
}
function keepHouse(h) {
	if (JSON.stringify(h) === JSON.stringify(lastHouse)) return;
	lastHouse = { ...h };
	arcade.send("store.set", { key: "house", value: lastHouse });
}
let keptSeen = "";
/** The host's phone remembers the words offered, for the next evening. */
function keepSeen() {
	if (arcade.party?.host !== self()) return;
	const seen = rules.seenWords();
	const k = seen.length + (seen.at(-1) ?? "");
	if (k === keptSeen) return;
	keptSeen = k;
	arcade.send("store.set", { key: "seen", value: seen });
}

let choosingNext = false;
/** The final scores, under the platform's end card (SEE THE BOARD shows them); the host's next game. */
function showGameOver() {
	overlayEl.replaceChildren();
	overlayEl.append(el("h1", null, "GAME OVER"));
	const sorted = Object.entries(view.scores).sort((a, b) => b[1] - a[1]);
	if (sorted.length) overlayEl.append(el("p", null, `${nameOf(sorted[0][0])} wins with ${sorted[0][1]} points!`));
	const list = el("div", "dg-final");
	sorted.forEach(([id, sc], k) => {
		const row = el("div", "dg-row" + (id === self() ? " me" : ""));
		row.append(el("span", "rk", String(k + 1)), el("span", "nm", nameOf(id)), el("span", "gain", ""), el("span", "tot", String(sc)));
		list.append(row);
	});
	overlayEl.append(list);
	if (arcade.isHost()) {
		// "Next game: … · CHANGE": the sets PLAY AGAIN deals with.
		let next = null;
		let nextAll = null;
		try {
			nextAll = rules.nextGame();
			next = nextAll.sets;
		} catch {}
		if (next) {
			const box = el("div", "dg-next");
			const line = el("div", "line");
			const what = el("span");
			what.append("Next game: ", el("b", null, `${setWords(next)}; ${optWords(nextAll)}`));
			const change = el("button", "dg-next-change", choosingNext ? "DONE" : "CHANGE");
			change.type = "button";
			change.setAttribute("aria-label", choosingNext ? "Done choosing the next game's words" : "Change the next game's words");
			change.addEventListener("click", () => {
				choosingNext = !choosingNext;
				showGameOver();
			});
			line.append(what, change);
			box.append(line);
			if (choosingNext) {
				const pick = (change) => {
					const c = Array.isArray(change) ? { sets: change } : change;
					if (rules.setNext(c) !== undefined) return;
					keepHouse(rules.nextGame());
					showGameOver();
				};
				box.append(setButtons(next, pick, true), bulkButtons(pick), optButtons(nextAll, pick, true));
			}
			overlayEl.append(box);
		}
	} else {
		const b = el("button", "neon-btn", "HOST A NEW GAME");
		b.onclick = () => arcade.send("hostNew");
		overlayEl.append(b);
	}
	overlayEl.hidden = false;
}

function render() {
	renderHud();
	renderWord();
	renderOver();
	renderBoard();
	renderSetup();
	setupTools();
	updateInputState();
}

// ── The round clock ──────────────────────────────────────
// The host's page asks the rules to move on when a deadline passes; the rules
// refuse a move that is early or for a phase that has gone.
let clockTimer = null;
function driveClock() {
	clearTimeout(clockTimer);
	if (!arcade.isHost() || phase() === "gameover" || phase() === "setup") return;
	const key = view.clock;
	clockTimer = setTimeout(() => arcade.act({ clock: key }), Math.max(0, deadline - performance.now()) + 30);
}
arcade.on("rejected", ({ a, reason }) => {
	if (a && "clock" in a && reason === "not yet" && a.clock === view.clock) clockTimer = setTimeout(() => arcade.act({ clock: a.clock }), 100);
});
setInterval(() => {
	const left = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
	if (left !== timeLeft) {
		timeLeft = left;
		// The last five seconds of the drawing tick.
		if (phase() === "drawing" && left > 0 && left <= 5) feel.tap();
	}
	updateRing();
}, 200);

// ── The host's word ──────────────────────────────────────
function onView(next) {
	const prev = view;
	view = next;
	deadline = performance.now() + (next.msLeft ?? 0);
	phaseMs = (next.phase === "drawing" ? next.draw : PHASES[next.phase]) ?? 1;
	timeLeft = Math.max(0, Math.ceil((next.msLeft ?? 0) / 1000));
	// A new game: a clean chat and canvas.
	if (next.match !== chatMatch) {
		chatMatch = next.match;
		chatSeen = 0;
		chatLog.replaceChildren();
		overlayEl.hidden = true;
		choosingNext = false;
	}
	for (const line of next.chat) {
		if (line.n <= chatSeen) continue;
		chatSeen = line.n;
		const correct = line.kind === "correct";
		addChatLine(nameOf(line.id), line.text ?? "", correct ? "correct" : "");
		if (correct && line.id === self()) {
			feel.win();
			feel.buzz(30);
		} else if (correct) feel.pop(0.7);
	}
	// The drawing starts on a clean canvas (or the drawer's first stroke got
	// here first and already cleared it).
	if (next.phase === "drawing" || next.phase === "choosing") toEpoch(epochOf(next));
	if (next.phase === "drawing" && prev.phase !== "drawing") {
		tool = "pen";
		if (next.drawer === self()) feel.buzz(15);
	}
	if (next.phase === "gameover") showGameOver();
	else if (prev.phase === "gameover") overlayEl.hidden = true;
	if (drawingNow && !canDraw()) penUp();
	render();
	driveClock();
	keepSeen();
	if (next.phase !== "setup" && next.phase !== "gameover" && arcade.party?.host === self() && next.sets?.length) keepHouse({ sets: next.sets, draw: next.draw ?? PHASES.drawing, turns: next.turns ?? DG.ROUNDS_PER_PLAYER });
}

// ── Guessing ─────────────────────────────────────────────
const sendGuess = () => {
	const text = chatInput.value.trim();
	if (!text) return;
	chatInput.value = "";
	arcade.act({ guess: text });
};
chatSend.onclick = sendGuess;
chatInput.addEventListener("keydown", (e) => {
	if (e.key === "Enter") sendGuess();
});

// ── The party's news ─────────────────────────────────────
arcade.on("view", ({ state }) => onView(state));
arcade.on("join", ({ who, info }) => {
	if (!arcade.isHost()) return;
	// The picture so far, to someone who (re)joined mid-round.
	if (phase() === "drawing" || phase() === "reveal") replayTo(who);
	if (!info?.back) addChatLine("", `${nameOf(who)} joined`, "system");
	renderHud();
});
arcade.on("leave", ({ who }) => {
	if (arcade.isHost()) addChatLine("", `${nameOf(who)} left`, "system");
	renderHud();
});
// The crown may move here: the clock is then this page's to drive.
arcade.on("roster", () => {
	driveClock();
	renderHud();
	renderSetup();
});
// A new theme: inks, swatches and the picture so far follow it.
arcade.on("theme.set", () => {
	setupTools(true);
	repaint();
});

arcade.init.then(() => {
	wipe();
	render();
	fitPaper();
});

/** The live round, for the tests. */
arcade.debug = () => ({
	phase: view.phase,
	drawerId: view.drawer,
	scores: { ...view.scores },
	// As in v1: the host knows the word (it picked it); its live rules say so.
	word: view.word ?? (arcade.isHost() ? rules.hostWord() : null) ?? "",
	hint: view.hint,
	choices: [...(view.choices ?? [])],
	sets: [...(view.sets ?? [])],
	gained: { ...(view.gained ?? {}) },
	strokes: pointCount(),
	ops: ops.filter((o) => !o.undone).map((o) => o.t),
	tool,
	pen,
	size,
});
