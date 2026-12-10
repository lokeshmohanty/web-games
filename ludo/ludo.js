// ludo/ludo.js — Ludo. An SDK v2 managed game.
//
// The rules are ludo-rules.js `game()`: the platform runs them on the host
// (the die is rolled there), sends each phone its view, rolls and moves for
// bot seats, shows the turn-wait banner, reports the result, draws the end
// card with PLAY AGAIN and hands the game to the heir if the host leaves.
// This file is the table: the setup, the board, the tokens and the die.
//
// ## Never a long wait
//
// The die is a 3D cube (die.js, a copy of shared/die.js). A tap on it starts
// it spinning at once, before the host has answered; the host's roll lands it,
// a few turns more and a small bounce onto the face rolled (ROLL_MS). The move
// then plays out — the token hops square by square (HOP_MS each) and anyone it
// lands on flies back to their yard (CAPTURE_MS) — about a second and a half
// for most moves. Moves that arrive while one is playing wait their turn, at
// double speed (the die lands in half the time too). With one move possible the rules make it; with a choice, each token
// that can move gets a ring to tap, 44px however small the squares are:
// rings that would overlap are pushed apart, with a line back to their token.
// Under reduced motion nothing animates: the die shows the face rolled at once.
//
// ## Telling players apart
//
// Colour alone: every seat's tokens are discs in its colour, the same colour
// as on the seat's chip, and no marks on them (Lokesh, 2026-12-08: "colours
// only, no shapes"). Tokens of one player on one square stand as a little
// stack with a count; several players' on a safe square stand side by side.
//
// The art is drawn here from the theme: squares from the surfaces, each arm's
// start, home column and yard in its seat's colour — its player's pick (the
// platform's seat colours, as on the end card; seat order on an older shell),
// safe stars in the ink, and nothing in a colour of its own.

const LR = ludoRules;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
// A bot takes its whole turn in one move (ludo-rules.js). It moves once the
// host's own board has shown everything before it (at most BOT_WAIT_MS on top
// of the platform's 0.6–1.1 s pause, inside the platform's 5 s for a call), so
// a table of bots plays at the pace of its animation rather than racing ahead
// of it; under reduced motion nothing is waited for. A bot's move may be a
// promise (docs/sdk-v2.md "Managed state").
const BOT_WAIT_MS = 3500;
// The host's last table ({ n, board, mode }), kept in the game's storage on
// this device: a card's tap at the same table goes straight in on it.
let lastTable = null;
arcade.init.then((m) => {
	const t = m?.storage?.table;
	if (t && typeof t === "object") lastTable = t;
});
const rules = LR.game({ isHost: (id) => id === arcade.party?.host, last: () => lastTable });
arcade.managed({
	...rules,
	bot(call) {
		const action = rules.bot(call);
		// A hidden host tab draws nothing (no animation frames): never wait on it.
		if (!action || reduced.matches || document.hidden || !busy()) return action;
		const until = performance.now() + BOT_WAIT_MS;
		return new Promise((done) => {
			const check = () => (!busy() || performance.now() > until ? done(action) : setTimeout(check, 50));
			check();
		});
	},
});

const style = document.createElement("style");
style.textContent = `
	.g-stage { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
		padding: calc(env(safe-area-inset-top) + 52px) max(8px, env(safe-area-inset-right))
			max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left)); box-sizing: border-box; }
	.lu-status { font-size: clamp(0.9rem, 3.4vw, 1.15rem); color: var(--accent); text-shadow: 0 0 8px var(--accent-glow);
		min-height: 1.4em; text-align: center; font-family: var(--font-display); letter-spacing: 0.02em; }
	.lu-players { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 12px; font-size: 0.8rem; color: var(--muted); max-width: 560px; }
	.lu-player { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
	.lu-player svg { width: 16px; height: 16px; flex: none; }
	.lu-player b { color: var(--ink); font-weight: 600; font-variant-numeric: tabular-nums; }
	.lu-player i { font-style: normal; font-size: 0.75rem; padding: 2px 8px; border-radius: 4px; border: 1px solid var(--rule); color: var(--ink-2); }
	.lu-player.on { color: var(--ink); }
	.lu-player.on svg { outline: 2px solid var(--accent); outline-offset: 1px; border-radius: 50%; }
	.lu-player.out { opacity: 0.55; text-decoration: line-through; }
	.lu-fill { position: relative; flex: 1 1 auto; min-height: 0; display: flex; align-items: center; justify-content: center; width: 100%; }
	.lu-wrap { position: relative; flex: none; }
	.lu-board { display: block; touch-action: manipulation; }
	.lu-picks { position: absolute; inset: 0; pointer-events: none; }
	.lu-pick { position: absolute; width: 44px; height: 44px; margin: -22px 0 0 -22px; padding: 0; border-radius: 50%;
		border: 2px dashed var(--accent); background: transparent; cursor: pointer; pointer-events: auto;
		display: flex; align-items: center; justify-content: center; box-shadow: 0 0 12px var(--accent-glow);
		animation: lu-pulse 1.1s ease-in-out infinite; -webkit-tap-highlight-color: transparent; }
	/* A ring pushed off its token: see-through, so the board under it still reads. */
	.lu-pick.away { border-style: solid; }
	.lu-pick { touch-action: none; }
	/* A token picked up (grabToken): it follows the finger; where it may go is ringed. */
	.lu-held { position: absolute; width: 34px; height: 34px; margin: -17px 0 0 -17px; border-radius: 50%; pointer-events: none; z-index: 5;
		display: grid; place-items: center; background: var(--surface); border: 3px solid var(--seat); color: var(--seat);
		box-shadow: 0 8px 14px rgb(0 0 0 / 0.3); scale: 1.15; } /* theme-exempt: a shadow is dark in every theme */
	.lu-held svg { width: 18px; height: 18px; }
	.lu-dest { position: absolute; width: 40px; height: 40px; margin: -20px 0 0 -20px; border-radius: 50%; pointer-events: none;
		border: 3px dashed var(--seat); box-shadow: 0 0 12px var(--accent-glow); animation: lu-ready 1.2s ease-in-out infinite; }
	.lu-dest.near { border-style: solid; background: color-mix(in oklch, var(--seat) 25%, transparent); }
	.lu-pick svg { width: 20px; height: 20px; pointer-events: none; }
	.lu-pick b { position: absolute; min-width: 18px; height: 18px; padding: 0 3px; box-sizing: border-box;
		border-radius: 9px; background: var(--ink); color: var(--bg); font: 700 12px/18px var(--font-mono); text-align: center; pointer-events: none; }
	.lu-pick:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
	@keyframes lu-pulse { 50% { transform: scale(1.08); box-shadow: 0 0 20px var(--accent-glow), 0 0 0 2px var(--accent-glow); } }
	.lu-bar { display: flex; align-items: center; justify-content: center; gap: 14px; width: 100%; max-width: 520px; min-height: 72px; }
	/* The button is the die's box; the cube in it (die.js) draws the die, its edge in --die-edge (dieColour). */
	.lu-die { width: 64px; height: 64px; flex: none; padding: 0; border: 0; border-radius: 14px; background: transparent;
		display: grid; place-items: center; cursor: pointer; box-sizing: border-box; transition: transform 0.12s;
		--die-border: 3px; --die-radius: 14px; }
	.lu-die.mine { box-shadow: 0 0 16px var(--accent-glow); animation: lu-ready 1.2s ease-in-out infinite; }
	.lu-die:disabled { cursor: default; opacity: 0.9; }
	.lu-die:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
	@keyframes lu-ready { 50% { box-shadow: 0 0 26px var(--accent-glow), 0 0 0 3px var(--accent-glow); transform: scale(1.04); } }
	@media (prefers-reduced-motion: reduce) { .lu-die.mine, .lu-pick { animation: none; } }
	.lu-said { flex: 1 1 auto; min-width: 0; font-size: 0.85rem; color: var(--ink); line-height: 1.35; }
	.lu-said small { display: block; color: var(--muted); font-size: 0.8rem; }
	.lu-setup { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
		gap: 10px; padding: 12px; box-sizing: border-box; text-align: center; border-radius: 12px;
		background: color-mix(in oklch, var(--bg) 84%, transparent); overflow-y: auto; }
	.lu-setup[hidden] { display: none; }
	.lu-setup h2 { margin: 0; font-family: var(--font-display); font-size: 1.5rem; letter-spacing: 0.06em; color: var(--accent); }
	.lu-setup p { margin: 0; max-width: 26em; color: var(--ink-2); line-height: 1.35; font-size: 0.85rem; }
	.lu-choice { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
	.lu-setup .neon-btn { min-height: 44px; min-width: 44px; padding: 8px 12px; font-size: 0.85rem; }
	.lu-choice .neon-btn { border: 2px solid var(--accent); }
	.lu-choice .neon-btn[aria-pressed="false"]:not(:disabled) { background: transparent; color: var(--accent); }
	.lu-choice .neon-btn:disabled { border-color: var(--rule); }
	.lu-teams { display: flex; flex-wrap: wrap; gap: 4px 14px; justify-content: center; font-size: 0.8rem; color: var(--ink-2); }
	.lu-teams span { display: inline-flex; align-items: center; gap: 4px; }
	.lu-teams svg { width: 14px; height: 14px; }
	.lu-teams b { color: var(--ink); }
	/* The end: what the next game will be, and CHANGE (the host's). */
	.lu-next { display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 0.85rem; color: var(--ink-2); text-align: center; }
	.lu-next[hidden] { display: none; }
	.lu-next-line { display: flex; align-items: center; justify-content: center; gap: 4px 10px; flex-wrap: wrap; }
	.lu-next .lu-choice .neon-btn { border: 2px solid var(--accent); }
	.lu-next .lu-choice .neon-btn[aria-pressed="false"]:not(:disabled) { background: transparent; color: var(--accent); }
	.lu-next .lu-choice .neon-btn:disabled { border-color: var(--rule); }
	.lu-next b { color: var(--ink); font-weight: 600; }
	/* House rules: one line of what is on, MORE OPTIONS opens a row per rule. */
	.lu-house { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%; max-width: 26em; }
	.lu-house-line { display: flex; align-items: center; justify-content: center; gap: 4px 8px; flex-wrap: wrap; font-size: 0.8rem; color: var(--ink-2); }
	.lu-house-line b { color: var(--ink); font-weight: 600; }
	.lu-house .lu-more { min-height: 44px; padding: 6px 10px; font-size: 0.8rem; background: transparent; color: var(--accent); border: 1px solid var(--rule); }
	.lu-rule { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; }
	.lu-rule > span { font-size: 0.8rem; color: var(--ink-2); text-align: left; }
	.lu-rule .lu-choice { flex-wrap: nowrap; gap: 4px; }
	.lu-rule .neon-btn { min-height: 44px; padding: 6px 8px; font-size: 0.75rem; }
	.lu-next .neon-btn { min-height: 44px; min-width: 44px; padding: 8px 14px; font-size: 0.85rem; }
`;
document.head.append(style);

const el = (tag, className, text) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text != null) node.textContent = text;
	return node;
};

const stage = el("div", "g-stage");
const statusEl = el("div", "lu-status");
statusEl.setAttribute("role", "status");
const playersEl = el("div", "lu-players");
const fill = el("div", "lu-fill");
const wrap = el("div", "lu-wrap");
const canvas = el("canvas", "lu-board");
canvas.setAttribute("role", "img");
const picks = el("div", "lu-picks");
const setup = el("div", "lu-setup");
setup.hidden = true;
setup.setAttribute("role", "dialog");
setup.setAttribute("aria-label", "Ludo: set up the game");
wrap.append(canvas, picks);
fill.append(wrap, setup);
const bar = el("div", "lu-bar");
const die = el("button", "lu-die");
die.type = "button";
// Flicked across the board (die.js grab), or tapped.
const cube = createDie({ size: 64, arena: () => wrap });
die.append(cube.el);
const said = el("div", "lu-said");
said.setAttribute("aria-live", "polite");
bar.append(die, said, dieSound.button());
const nextEl = el("div", "lu-next");
nextEl.hidden = true;
stage.append(statusEl, playersEl, nextEl, fill, bar);
document.body.append(stage);
const c2d = canvas.getContext("2d");

// ------------------------------------------------------------------ state

const ROLL_MS = 800; // the die lands (half that at double speed)
const HOP_MS = 85; // one square
const EXIT_MS = 240; // out of the yard onto the start
const CAPTURE_MS = 340; // a token sent back flies to its yard
const HOLD_MS = 450; // a roll with nothing to move (or a third 6) stays on show
const LOST_MS = 4000; // a tap with no answer: the die (or the rings) come back
const QUEUE_MAX = 8; // events waiting to be shown, past which the board jumps to the view
const TEAM_NAMES = ["A", "B", "C"];

let view = null;
let shown = []; // each seat's tokens as drawn (lags the view while moves play)
let shownN = 0; // the last event drawn (view.last.n)
let queue = []; // events waiting to be drawn: { ev, after }
let anim = null; // { ev, after, t0, speed, settled } while one plays
let tumbling = false; // our roll is on its way to the host
let picking = false; // our pick is on its way to the host
let face = 1;
let geo = null;
let rot = 0; // the board turned so this phone's yard is bottom left
let box = { minX: 0, minY: 0, w: 15, h: 15 };
let cellPx = 20;
let dpr = 1;
let layer = null; // the board without tokens
let layerKey = "";
let raf = 0;
let targets = []; // the rings on show: { x, y, tx, ty, move }
let moves = 0; // events drawn, for the tests
let drawn = []; // the tokens last drawn, for the tests: { seat, x, y, r, count, square, shared, marks }

const theme = () => arcade.theme;
// Each seat's colour, an index into the theme's players: its player's pick,
// no two alike (sdk/v2/runtime.js seatColors), set on every view.
let seatCols = [];
const seatIdx = (seat) => seatCols[seat] ?? seat % 8;
const colourOf = (seat) => theme()?.players[seatIdx(seat)] ?? "gray"; // theme-exempt: before the theme arrives
const glows = () => !/,\s*0\)$/.test(theme()?.tokens.glow ?? ", 0)");
const alpha = (rgba, a) => String(rgba).replace(/,\s*[\d.]+\)$/, `, ${a})`);
const nameOf = (seat) => {
	const id = view?.seats[seat];
	return arcade.party?.members?.find((p) => p.id === id)?.name || `Player ${seat + 1}`;
};
// One phone passed between people (the quick table's PERSON seats, manifest
// "sameDevice": "open"): the platform shows the view of the seat on turn
// here, so "you" changes hands with the phone. Every line names the seat
// then, in its colour, and the board keeps the host's corner at the bottom.
const shared = () => (arcade.shared?.length ?? 0) > 1;
/** "You", or on a shared phone the seat's name. */
const isYou = (seat) => seat === view?.you && !shared();
const who = (seat) => (isYou(seat) ? "You" : nameOf(seat));
const teamsOn = () => view && view.mode !== "ffa";
const playing = () => view?.phase === "play" && !view.over;
const myTurn = () => playing() && view.you >= 0 && view.turn === view.you && !view.out[view.you];
const busy = () => !!anim || queue.length > 0;
/** Whose turn the board is showing: the playing event's seat while it plays out, else the view's. */
const shownTurn = () => (anim ? anim.ev.seat : queue.length ? queue[0].ev.seat : view.turn);
const clone = (x) => JSON.parse(JSON.stringify(x));
const ordinal = (n) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
const armOf = (seat) => view.arms[seat];
const seatOfArm = (arm) => (view ? view.arms.indexOf(arm) : -1);

// ---------------------------------------------------------- the tokens

/** A seat's token as a small SVG disc in its colour: its chip, its ring when pushed away from it. */
function tokenIcon(seat) {
	const ns = "http://www.w3.org/2000/svg";
	const svg = document.createElementNS(ns, "svg");
	svg.setAttribute("viewBox", "0 0 16 16");
	svg.setAttribute("aria-hidden", "true");
	const disc = document.createElementNS(ns, "circle");
	disc.setAttribute("cx", "8");
	disc.setAttribute("cy", "8");
	disc.setAttribute("r", "7.5");
	disc.setAttribute("fill", colourOf(seat));
	svg.append(disc);
	return svg;
}

// ------------------------------------------------------------- the board

/** Board units (the middle at 0, 0) to canvas CSS px, turned by `rot`. */
function px([x, y]) {
	const c = Math.cos(rot);
	const s = Math.sin(rot);
	return [(x * c - y * s - box.minX) * cellPx, (x * s + y * c - box.minY) * cellPx];
}
/** A square's four corners, in board units. */
function corners(arm, b, i) {
	const [cx, cy] = geo.cell(arm, b, i);
	const { u, v } = geo.axes(arm);
	return [
		[cx + (u[0] + v[0]) / 2, cy + (u[1] + v[1]) / 2],
		[cx + (u[0] - v[0]) / 2, cy + (u[1] - v[1]) / 2],
		[cx - (u[0] + v[0]) / 2, cy - (u[1] + v[1]) / 2],
		[cx - (u[0] - v[0]) / 2, cy - (u[1] - v[1]) / 2],
	];
}
/** Every square of the board: { arm, b, i, kind } — kind "track", "start", "star" or "lane" (a home column). */
function squares() {
	const out = geo.track.map((t, g) => ({ ...t, kind: geo.starts.includes(g) ? "start" : geo.stars.includes(g) ? "star" : "track" }));
	for (let arm = 0; arm < geo.n; arm++) for (let i = 1; i < geo.L; i++) out.push({ arm, b: 0, i, kind: "lane" });
	return out;
}

/** The turn that puts this phone's yard (a watcher: the first) bottom left. */
function turnFor() {
	if (!view) return 0;
	// A shared phone keeps the host's yard there whoever holds it.
	const own = shared() ? view.seats.indexOf(arcade.party?.self) : view.you;
	const seat = own >= 0 ? own : 0;
	const arm = view.arms[seat] ?? 0;
	const step = 360 / geo.n;
	const yardAngle = geo.theta0 + arm * step + step / 2;
	const want = geo.n === 4 ? 135 : 120;
	return ((want - yardAngle) * Math.PI) / 180;
}

function layout() {
	if (!view) return;
	geo = LR.geometry(view.board);
	rot = turnFor();
	const cs = getComputedStyle(stage);
	const room = (k) => parseFloat(cs[k]) || 0;
	const w = stage.clientWidth - room("paddingLeft") - room("paddingRight");
	const h = stage.clientHeight - room("paddingTop") - room("paddingBottom") - statusEl.offsetHeight - playersEl.offsetHeight - nextEl.offsetHeight - bar.offsetHeight - (nextEl.hidden ? 3 : 4) * 6;
	// The board's extent, turned (each turn is one of its symmetries, so only its corner moves).
	const c = Math.cos(rot);
	const s = Math.sin(rot);
	const pts = [];
	for (const q of squares()) pts.push(...corners(q.arm, q.b, q.i));
	for (let arm = 0; arm < geo.n; arm++) pts.push(...geo.yard(arm).corners);
	const xs = pts.map(([x, y]) => x * c - y * s);
	const ys = pts.map(([x, y]) => x * s + y * c);
	const pad = 0.15;
	box = { minX: Math.min(...xs) - pad, minY: Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + 2 * pad, h: Math.max(...ys) - Math.min(...ys) + 2 * pad };
	cellPx = Math.max(12, Math.min(w / box.w, h / box.h, 40));
	const [cw, ch] = [Math.floor(box.w * cellPx), Math.floor(box.h * cellPx)];
	dpr = Math.min(window.devicePixelRatio || 1, 3);
	canvas.style.width = `${cw}px`;
	canvas.style.height = `${ch}px`;
	wrap.style.width = `${cw}px`;
	wrap.style.height = `${ch}px`;
	canvas.width = Math.round(cw * dpr);
	canvas.height = Math.round(ch * dpr);
	layerKey = "";
	placeTargets();
	paint();
}

function polygon(g, pts) {
	g.beginPath();
	pts.forEach((p, k) => {
		const [x, y] = px(p);
		g[k ? "lineTo" : "moveTo"](x, y);
	});
	g.closePath();
}

/** A five-pointed star, the safe squares' mark. */
function star(g, x, y, r) {
	g.beginPath();
	for (let k = 0; k < 10; k++) {
		const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
		const q = k % 2 ? r * 0.45 : r;
		g[k ? "lineTo" : "moveTo"](x + Math.cos(a) * q, y + Math.sin(a) * q);
	}
	g.closePath();
}

/** The board without tokens: yards, squares, starts, stars, home columns and the middle. */
function drawLayer() {
	const t = theme();
	const key = `${canvas.width}:${view.board}:${view.arms.join()}:${tokensEach()}:${rot}:${t.name}:${t.mode}:${t.tokens.surface}:${t.players.join()}:${view.seats.map((_, i) => seatIdx(i)).join()}`;
	if (layer && key === layerKey) return layer;
	layerKey = key;
	layer = layer ?? document.createElement("canvas");
	layer.width = canvas.width;
	layer.height = canvas.height;
	const g = layer.getContext("2d");
	g.setTransform(dpr, 0, 0, dpr, 0, 0);
	g.clearRect(0, 0, layer.width, layer.height);
	const { tokens } = t;
	const glow = glows();
	const line = Math.max(1, cellPx * 0.05);
	// Yards: each seated arm's in its colour, an empty one plain.
	for (let arm = 0; arm < geo.n; arm++) {
		const seat = seatOfArm(arm);
		const y = geo.yard(arm);
		polygon(g, y.corners);
		g.fillStyle = seat >= 0 ? alpha(colourOf(seat), 0.16) : tokens.surface2;
		g.fill();
		g.lineWidth = line * 1.4;
		g.strokeStyle = seat >= 0 ? colourOf(seat) : tokens.rule;
		g.shadowColor = g.strokeStyle;
		g.shadowBlur = glow && seat >= 0 ? 10 * dpr : 0;
		g.lineJoin = "round";
		g.stroke();
		g.shadowBlur = 0;
		// The spots the tokens rest on: four, or two across the yard in a quick game.
		for (const p of yardSpots(arm)) {
			const [x0, y0] = px(p);
			g.beginPath();
			g.arc(x0, y0, cellPx * 0.42, 0, Math.PI * 2);
			g.fillStyle = tokens.bg;
			g.fill();
			g.lineWidth = line;
			g.strokeStyle = seat >= 0 ? alpha(colourOf(seat), 0.7) : tokens.rule;
			g.stroke();
		}
	}
	// The middle: a triangle for each arm, its colour where a seat is home.
	const ring = Array.from({ length: geo.n }, (_, arm) => {
		const { u, v } = geo.axes(arm);
		return [geo.h * u[0] + 1.5 * v[0], geo.h * u[1] + 1.5 * v[1]];
	});
	for (let arm = 0; arm < geo.n; arm++) {
		const seat = seatOfArm(arm);
		const { u, v } = geo.axes(arm);
		const back = [geo.h * u[0] - 1.5 * v[0], geo.h * u[1] - 1.5 * v[1]];
		polygon(g, [[0, 0], back, ring[arm]]);
		g.fillStyle = seat >= 0 ? alpha(colourOf(seat), 0.5) : tokens.surface2;
		g.fill();
		g.lineWidth = line;
		g.strokeStyle = tokens.rule;
		g.stroke();
	}
	// The squares.
	for (const q of squares()) {
		const seat = seatOfArm(q.arm);
		const mine = seat >= 0 && (q.kind === "start" || q.kind === "lane");
		polygon(g, corners(q.arm, q.b, q.i));
		g.fillStyle = mine ? alpha(colourOf(seat), q.kind === "start" ? 0.55 : 0.32) : q.kind === "lane" ? tokens.surface2 : tokens.surface;
		g.fill();
		g.lineWidth = line;
		g.strokeStyle = tokens.rule;
		g.stroke();
		if (q.kind === "star" || q.kind === "start") {
			const [x0, y0] = px(geo.cell(q.arm, q.b, q.i));
			star(g, x0, y0, cellPx * 0.34);
			g.lineWidth = Math.max(1.2, cellPx * 0.06);
			g.lineJoin = "round";
			g.strokeStyle = q.kind === "start" && seat >= 0 ? tokens.bg : tokens.ink3;
			g.stroke();
		}
	}
	// An arrow on each tip, pointing up its home column.
	for (let arm = 0; arm < geo.n; arm++) {
		const seat = seatOfArm(arm);
		if (seat < 0) continue;
		const [a0, a1] = [px(geo.cell(arm, 0, 0.75)), px(geo.cell(arm, 0, 1.25))];
		g.strokeStyle = colourOf(seat);
		g.lineWidth = Math.max(1.5, cellPx * 0.08);
		g.lineCap = "round";
		const [dx, dy] = [a1[0] - a0[0], a1[1] - a0[1]];
		g.beginPath();
		g.moveTo(...a0);
		g.lineTo(...a1);
		g.moveTo(a1[0] - dx * 0.6 + dy * 0.5, a1[1] - dy * 0.6 - dx * 0.5);
		g.lineTo(...a1);
		g.lineTo(a1[0] - dx * 0.6 - dy * 0.5, a1[1] - dy * 0.6 + dx * 0.5);
		g.stroke();
	}
	return layer;
}

function paint() {
	if (!raf) raf = requestAnimationFrame(frame);
}

/** Tokens each (house rules): four, or two in a quick game. */
const tokensEach = () => view?.house?.tokens ?? 4;
/** A yard's spot for token k: two tokens rest across the yard from each other. */
const spotK = (k) => (tokensEach() === 2 ? [0, 3][k] ?? k : k);
const yardSpots = (arm) => {
	const all = geo.yard(arm).spots;
	return tokensEach() === 2 ? [all[0], all[3]] : all;
};
/** Where a token at progress p is drawn, in board units. */
const spotOf = (seat, p, k) => geo.spot(armOf(seat), p, spotK(k));

/** Every token to draw now: { seat, k, at: [x, y] board units, moving } — the playing event's tokens between squares. */
function tokenSpots(now) {
	const list = [];
	shown.forEach((ts, seat) => {
		if (view.out[seat] && view.mode === "ffa") return;
		ts.forEach((p, k) => list.push({ seat, k, p, at: spotOf(seat, p, k) }));
	});
	if (!anim) return list;
	const { ev } = anim;
	const at = (now - anim.t0) * anim.speed + (ev.picked ? ROLL_MS : 0);
	const m = ev.move;
	if (!m) return list;
	const mover = list.find((x) => x.seat === m.owner && x.k === m.token);
	const walk = walkMs(m);
	if (mover && at >= ROLL_MS) {
		const u = at - ROLL_MS;
		mover.moving = true;
		if (m.from < 0) {
			const e = Math.min(1, u / EXIT_MS);
			const [a, b] = [spotOf(m.owner, -1, m.token), spotOf(m.owner, 0, m.token)];
			mover.at = [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e];
		} else if (u < walk) {
			const kf = u / HOP_MS;
			const i = Math.floor(kf);
			const [a, b] = [spotOf(m.owner, m.from + i, m.token), spotOf(m.owner, Math.min(m.to, m.from + i + 1), m.token)];
			const f = kf - i;
			// A little hop between squares: lifted toward the top of the screen.
			const lift = (Math.sin(f * Math.PI) * 0.3) / 1;
			const [lx, ly] = unturn([0, -lift]);
			mover.at = [a[0] + (b[0] - a[0]) * f + lx, a[1] + (b[1] - a[1]) * f + ly];
		} else mover.at = spotOf(m.owner, m.to, m.token);
		if (u >= walk)
			for (const [seat, k, from] of m.caps ?? []) {
				const v = list.find((x) => x.seat === seat && x.k === k);
				if (!v) continue;
				const e = Math.min(1, (u - walk) / CAPTURE_MS);
				const [a, b] = [spotOf(seat, from, k), spotOf(seat, -1, k)];
				v.at = [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e];
				v.moving = true;
			}
	}
	return list;
}
/** A screen direction back into board units (undoing the turn). */
function unturn([x, y]) {
	const c = Math.cos(-rot);
	const s = Math.sin(-rot);
	return [x * c - y * s, x * s + y * c];
}
const walkMs = (m) => (m.from < 0 ? EXIT_MS : (m.to - m.from) * HOP_MS);

/**
 * Tokens grouped where they stand: one player's on one square make a stack
 * (drawn once, with a count); several players' on a square stand side by side.
 * Returns [{ x, y, r, seat, count, members }] in CSS px.
 */
function groups(list) {
	const r = cellPx * 0.36;
	const bySquare = new Map();
	for (const t of list) {
		if (t.moving || t.p < 0) continue;
		const key = `${t.at[0].toFixed(2)},${t.at[1].toFixed(2)}`;
		bySquare.set(key, [...(bySquare.get(key) ?? []), t]);
	}
	const out = [];
	for (const t of list) {
		if (t.moving || t.p < 0) {
			const [x, y] = px(t.at);
			out.push({ x, y, r, seat: t.seat, count: 1, members: [t], cx: x, cy: y, shared: false });
		}
	}
	const crowded = [];
	for (const here of bySquare.values()) {
		const seats = [...new Set(here.map((t) => t.seat))];
		const [cx, cy] = px(here[0].at);
		if (seats.length === 1) out.push({ x: cx, y: cy, r, seat: seats[0], count: here.length, members: here, cx, cy, shared: false });
		else crowded.push({ cx, cy, home: here[0].p === view.home, seats: seats.map((seat) => ({ seat, members: here.filter((t) => t.seat === seat) })) });
	}
	// What a crowded square must keep clear of: every other token standing
	// still, and the yards' spots (a spot's ring is the yard's art).
	const still = out.filter((g) => !g.members.some((m) => m.moving));
	const spots = [];
	for (let arm = 0; arm < geo.n; arm++) for (const s of yardSpots(arm)) spots.push({ x: px(s)[0], y: px(s)[1], r: cellPx * 0.42, count: 1 });
	const W = parseFloat(canvas.style.width) || 0;
	const H = parseFloat(canvas.style.height) || 0;
	for (const sq of crowded) {
		const placed = layoutCrowd(sq, [...still, ...spots], W, H);
		out.push(...placed);
		still.push(...placed);
	}
	return out;
}

/**
 * Several players on one square (a safe square): each stands at least
 * SHARED_R across, 4px from the next. Six of those cannot fit in a 22px
 * square, so they spill — never onto another token, its count, a yard's
 * spot or off the board (review, 2026-11-23). First a ring round the square,
 * turned until it is clear; failing that, each token takes the nearest
 * clear point of a lattice round the square, tethered back to it (frame).
 */
function layoutCrowd({ cx, cy, home, seats }, others, W, H) {
	const n = seats.length;
	const size = Math.max(SHARED_R, cellPx * 0.3);
	const notched = (g) => g.count > 1 && g.shared !== false;
	/** Room two discs need: their halos apart, and a count's notch (5.5px out) clear of the other's rim. */
	const need = (a, b) => a.r + b.r + 3 + (notched(a) ? 4 : 0) + (notched(b) ? 4 : 0);
	const free = (g, against) => g.x >= g.r + 1 && g.y >= g.r + 1 && g.x <= W - g.r - 1 && g.y <= H - g.r - 1 && against.every((o) => Math.hypot(g.x - o.x, g.y - o.y) >= need(g, o));
	const make = (s, x, y) => ({ x, y, r: size, seat: s.seat, count: s.members.length, members: s.members, cx, cy, shared: true });
	const ring = (n > 1 ? size + 2 : 0) / Math.sin(Math.PI / n);
	const base = -Math.PI / 2 + (home ? 0 : Math.PI / 4);
	for (let k = 0; k < 24; k++) {
		const turn = base + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * (Math.PI / 12);
		const try1 = seats.map((s, i) => make(s, cx + Math.cos(turn + (i / n) * Math.PI * 2) * ring, cy + Math.sin(turn + (i / n) * Math.PI * 2) * ring));
		if (try1.every((g) => free(g, others))) return try1;
	}
	// The lattice: hexagonal, spaced for notched neighbours, nearest first.
	const step = 2 * size + 7;
	const points = [];
	for (let row = -6; row <= 6; row++)
		for (let col = -6; col <= 6; col++) {
			const x = cx + (col + (row % 2 ? 0.5 : 0)) * step;
			const y = cy + row * step * 0.866;
			points.push([x, y, Math.hypot(x - cx, y - cy)]);
		}
	points.sort((a, b) => a[2] - b[2]);
	const placed = [];
	for (const s of seats) {
		let g = null;
		for (const [x, y] of points) {
			const c = make(s, x, y);
			if (free(c, [...others, ...placed])) {
				g = c;
				break;
			}
		}
		// Nowhere clear at all (never on these boards): on the square, over whatever is there.
		placed.push(g ?? make(s, cx, cy));
	}
	return placed;
}
const SHARED_R = 7; // px: the smallest a token is drawn beside others

function frame(now) {
	raf = 0;
	const t = theme();
	if (!t || !view || !geo) return;
	stepAnim(now);
	c2d.setTransform(1, 0, 0, 1, 0, 0);
	c2d.clearRect(0, 0, canvas.width, canvas.height);
	c2d.drawImage(drawLayer(), 0, 0);
	c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
	if (view.phase === "play") {
		const list = tokenSpots(now);
		// Where each choice would land: a ring in the owner's colour.
		if (targets.length) {
			for (const tg of targets) {
				const [x, y] = px(spotOf(tg.move.owner, tg.move.to, tg.move.token));
				c2d.beginPath();
				c2d.arc(x, y, cellPx * 0.3, 0, Math.PI * 2);
				c2d.setLineDash([3, 3]);
				c2d.lineWidth = 2;
				c2d.strokeStyle = colourOf(tg.move.owner);
				c2d.stroke();
				c2d.setLineDash([]);
			}
		}
		const gs = groups(list);
		// The moving token last, over the others.
		gs.sort((a, b) => Number(a.members.some((m) => m.moving)) - Number(b.members.some((m) => m.moving)));
		// A ring pushed off its token: a line back to it, under the tokens.
		for (const tg of targets) {
			const d = Math.hypot(tg.x - tg.tx, tg.y - tg.ty);
			if (d < 6) continue;
			const [ux, uy] = [(tg.x - tg.tx) / d, (tg.y - tg.ty) / d];
			const from = Math.min(d, cellPx * 0.36);
			c2d.beginPath();
			c2d.moveTo(tg.tx + ux * from, tg.ty + uy * from);
			c2d.lineTo(tg.x, tg.y);
			c2d.lineWidth = 2;
			c2d.strokeStyle = t.tokens.accent;
			c2d.stroke();
		}
		// A crowded square's tokens pushed off it: a thread back to the square they stand on.
		for (const gr of gs) {
			if (!gr.shared || Math.hypot(gr.x - gr.cx, gr.y - gr.cy) < cellPx * 0.75) continue;
			c2d.beginPath();
			c2d.moveTo(gr.cx, gr.cy);
			c2d.lineTo(gr.x, gr.y);
			c2d.lineWidth = 1.5;
			c2d.strokeStyle = colourOf(gr.seat);
			c2d.stroke();
		}
		drawn = gs.map((gr) => ({ seat: gr.seat, x: gr.x, y: gr.y, r: gr.r, count: gr.count, square: `${gr.cx.toFixed(1)},${gr.cy.toFixed(1)}`, shared: gr.shared, marks: drawToken(gr, t, gs) }));
	}
	if (anim || tumbling) paint();
}

/**
 * A token: a dark halo, so it stands off any square; the disc in its colour;
 * a rim (ink for this phone's own).
 * A stack alone on its square shows the discs below it, offset, and its
 * count on a plate; a stack beside other players' shows its count as notches
 * on its rim, pointing away from the others, so nothing covers a neighbour.
 * Returns where the notches are drawn (for the tests).
 */
function drawToken({ seat, x, y, r, count = 1, cx = x, cy = y, shared = false }, t, all = []) {
	const { tokens } = t;
	const layers = shared ? 1 : Math.min(count, 3);
	for (let k = layers - 1; k >= 0; k--) {
		const [ox, oy] = [x + k * r * 0.22, y - k * r * 0.22];
		c2d.fillStyle = tokens.bg;
		c2d.beginPath();
		c2d.arc(ox, oy, r + Math.max(1.5, r * 0.2), 0, Math.PI * 2);
		c2d.fill();
		c2d.fillStyle = colourOf(seat);
		c2d.shadowColor = colourOf(seat);
		c2d.shadowBlur = glows() && k === 0 ? 8 * dpr : 0;
		c2d.beginPath();
		c2d.arc(ox, oy, r, 0, Math.PI * 2);
		c2d.fill();
		c2d.shadowBlur = 0;
		c2d.lineWidth = Math.max(1.2, r * 0.16);
		c2d.strokeStyle = seat === view.you ? tokens.ink : tokens.bg;
		c2d.stroke();
	}
	const marks = [];
	if (count > 1 && shared) {
		// One notch per token, fanned round the direction most clear of the
		// other tokens (out of its ring, as a rule).
		let out = Math.atan2(y - cy, x - cx);
		let best = -1;
		for (let k = 0; k < 16; k++) {
			const a = out + (k * Math.PI) / 8;
			const [tx, ty] = [x + Math.cos(a) * (r + 5.5), y + Math.sin(a) * (r + 5.5)];
			const room = Math.min(Infinity, ...all.filter((o) => o.x !== x || o.y !== y).map((o) => Math.hypot(tx - o.x, ty - o.y) - o.r));
			if (room > best + 0.5) [best, out] = [room, a];
			if (k === 0 && room > 4) break; // straight out is clear: keep it
		}
		c2d.lineCap = "round";
		for (let k = 0; k < count; k++) {
			const a = out + (k - (count - 1) / 2) * 0.45;
			const [ux, uy] = [Math.cos(a), Math.sin(a)];
			const [x0, y0, x1, y1] = [x + ux * (r + 1.5), y + uy * (r + 1.5), x + ux * (r + 5.5), y + uy * (r + 5.5)];
			for (const [w, colour] of [
				[4.5, tokens.bg],
				[2.2, tokens.ink],
			]) {
				c2d.lineWidth = w;
				c2d.strokeStyle = colour;
				c2d.beginPath();
				c2d.moveTo(x0, y0);
				c2d.lineTo(x1, y1);
				c2d.stroke();
			}
			marks.push([x1, y1]);
		}
	} else if (count > 1) {
		// The count, at 12px: a plate up and to the right, with room round the
		// digit and a rim of the surface to part it from the token (Lokesh,
		// 2026-12-08: more padding round the numbers).
		const bx = x + r * 0.95;
		const by = y - r * 0.95;
		c2d.beginPath();
		c2d.arc(bx, by, 10.5, 0, Math.PI * 2);
		c2d.fillStyle = tokens.ink;
		c2d.fill();
		c2d.lineWidth = 1.5;
		c2d.strokeStyle = tokens.bg;
		c2d.stroke();
		c2d.font = `700 12px ${t.fonts?.mono || "monospace"}`;
		c2d.textAlign = "center";
		c2d.textBaseline = "middle";
		c2d.fillStyle = tokens.bg;
		c2d.fillText(String(count), bx, by + 0.5);
		marks.push([bx, by]);
	}
	return marks;
}

// --------------------------------------------------------------- the moves

/** The die at rest on face n. */
function showFace(n) {
	face = n;
	cube.showFace(n);
}

/** Advance the playing event; start the next one queued. */
function stepAnim(now) {
	if (!anim && queue.length) {
		const next = queue.shift();
		// A phone that has fallen behind (a backgrounded tab, a slow link) catches up at double speed.
		anim = { ...next, t0: now, speed: queue.length > 2 ? 2 : 1 };
		if (next.ev.seat === view?.you) stopTumbling();
		// The roll lands from wherever the die is (spinning, if it is ours): down at ROLL_MS.
		if (!next.ev.picked) cube.land(next.ev.roll, ROLL_MS / anim.speed);
		dieColour(next.ev.seat);
		renderStatus();
		renderPlayers();
		renderDie();
	}
	if (!anim) return;
	const { ev } = anim;
	const at = (now - anim.t0) * anim.speed + (ev.picked ? ROLL_MS : 0); // a picked move: the die has already landed
	if (at < ROLL_MS) return; // the die is landing
	if (!anim.settled) {
		anim.settled = true;
		face = ev.roll;
		if (cube.face !== face) cube.showFace(face); // landed already, or a picked move's die
		tell(ev, true);
	}
	const m = ev.move;
	const length = m ? walkMs(m) + (m.caps?.length ? CAPTURE_MS : 0) : ev.pass || ev.lost ? HOLD_MS : 0;
	if (at >= ROLL_MS + length) finish();
}

function finish() {
	const { ev, after } = anim;
	shown = clone(after);
	anim = null;
	moves++;
	tell(ev);
	if (!queue.length) {
		render();
		arcade.idle?.();
	} else paint();
}

/** The event in words, under the die. `early`: the roll alone, as the die lands. */
function tell(ev, early = false) {
	const name = who(ev.seat);
	const main = `${name} rolled ${ev.roll}.`;
	let more = "";
	const m = ev.move;
	if (ev.lost) more = "Three 6s in a row: the turn is lost.";
	else if (ev.pass) more = ev.roll === 6 ? "Nothing can move — but a 6 rolls again." : `Nothing can move with a ${ev.roll}.`;
	else if (ev.choose) more = ev.seat === view?.you ? "Tap a token to move." : `${name === "You" ? "You are" : `${name} is`} choosing a token.`;
	else if (m && !early) {
		const tok = m.owner === ev.seat ? "a token" : isYou(m.owner) ? "your token" : `${nameOf(m.owner)}'s token`;
		if (m.from < 0) more = `Brought ${tok} out of the yard.`;
		else if (m.to === view?.home) more = `Took ${tok} home!`;
		else more = `Moved ${tok} ${m.to - m.from}.`;
		if (m.caps?.length) more += ` Sent ${m.caps.map(([s]) => (isYou(s) ? "your" : `${nameOf(s)}'s`)).join(" and ")} token${m.caps.length > 1 ? "s" : ""} home!`;
		if (!view?.over) {
			if (ev.roll === 6) more += " A 6: roll again.";
			else if (m.caps?.length && view?.house?.capture !== false) more += " A capture: roll again.";
		}
	}
	said.replaceChildren(document.createTextNode(main), el("small", "", more || " "));
}

function dieColour(seat) {
	if (seat >= 0) die.style.setProperty("--die-edge", `var(--p${seatIdx(seat) + 1})`);
	else die.style.removeProperty("--die-edge");
}

function renderDie() {
	// Your roll once the board has caught up: never while the moves before it still play.
	const roll = myTurn() && view.stage === "roll" && !busy();
	die.disabled = !roll || tumbling;
	die.classList.toggle("mine", roll && !tumbling && !busy());
	if (!busy() && view && playing()) dieColour(view.turn);
	die.setAttribute("aria-label", roll ? (tumbling ? "Rolling…" : "Roll the die") : `The die: ${face}`);
}

/** The status line: whose turn, and what for. */
function renderStatus() {
	let text = "";
	if (!view) text = "";
	else if (view.phase === "setup") text = "LUDO — setting up";
	else if (busy()) {
		// The status follows the board, not the host: the moves before still playing.
		const seat = shownTurn();
		text = isYou(seat) ? "YOUR ROLL" : `${nameOf(seat)} to roll`;
	} else if (view.over) {
		if (teamsOn()) {
			const mine = view.you >= 0 && view.teams[view.you] === view.winners && !shared();
			text = mine ? "YOUR TEAM WINS!" : view.winners != null ? `TEAM ${TEAM_NAMES[view.winners]} WINS` : "GAME OVER";
		} else text = isYou(view.winner) ? "YOU WIN!" : view.winner != null ? `${nameOf(view.winner)} WINS` : "GAME OVER";
	} else if (myTurn() && shared()) {
		// Passed round one phone: whose roll it is, by name.
		const name = nameOf(view.you).toUpperCase();
		const forMate = view.tokens[view.you].every((p) => p === view.home);
		if (view.stage === "move") text = `${name} ROLLED ${view.roll} — tap a token`;
		else text = forMate ? `${name}'S ROLL — for the partner` : `${name}'S ROLL — tap the die`;
	} else if (myTurn()) {
		const forMate = view.tokens[view.you].every((p) => p === view.home);
		if (view.stage === "move") text = `YOU ROLLED ${view.roll} — tap a token`;
		else text = forMate ? "YOUR ROLL — for your partner" : "YOUR ROLL — tap the die";
	} else {
		const place = view.done.indexOf(view.you);
		if (!teamsOn() && place >= 0 && !shared()) text = `You came ${ordinal(place + 1)} — the rest play on`;
		else text = view.stage === "move" ? `${nameOf(view.turn)} is choosing a token` : `${nameOf(view.turn)} to roll`;
	}
	if (statusEl.textContent !== text) statusEl.textContent = text;
	// A shared phone: the line in the colour of the seat it names.
	const tint = shared() && view && playing() ? colourOf(busy() ? shownTurn() : view.turn) : "";
	if (statusEl.style.color !== tint) statusEl.style.color = tint;
}

function renderPlayers() {
	if (!view) return;
	const order = view.seats.map((_, i) => i).sort((a, b) => (teamsOn() ? view.teams[a] - view.teams[b] : 0) || view.arms[a] - view.arms[b]);
	playersEl.replaceChildren(
		...order.map((seat) => {
			const chip = el("span", `lu-player${view.phase === "play" && (busy() || !view.over) && seat === shownTurn() ? " on" : ""}${view.out[seat] ? " out" : ""}`);
			const toks = shown[seat] ?? view.tokens[seat];
			const home = toks.filter((p) => p === view.home).length;
			const place = view.done.indexOf(seat);
			chip.append(tokenIcon(seat), document.createTextNode(who(seat)));
			if (teamsOn()) chip.append(el("i", "", TEAM_NAMES[view.teams[seat]]));
			if (view.phase === "play") chip.append(el("b", "", !teamsOn() && place >= 0 ? ordinal(place + 1) : `${home}/4`));
			return chip;
		}),
	);
	if (view.phase === "play" && geo)
		canvas.setAttribute(
			"aria-label",
			`Ludo board. ${view.seats.map((_, s) => `${who(s)}: ${(shown[s] ?? []).filter((p) => p === view.home).length} home, ${(shown[s] ?? []).filter((p) => p < 0).length} in the yard`).join("; ")}.`,
		);
	else canvas.setAttribute("aria-label", "Ludo board");
}

// ------------------------------------------------------------ the choices

/** The rings to tap: one per move on offer, over its token, pushed apart where they would overlap. */
function placeTargets() {
	targets = [];
	picks.replaceChildren();
	if (!view || !geo || !myTurn() || view.stage !== "move" || busy() || picking) return paint();
	const W = parseFloat(canvas.style.width) || 0;
	const H = parseFloat(canvas.style.height) || 0;
	const list = view.moves.map((move) => {
		const [x, y] = px(spotOf(move.owner, move.from, move.token));
		return { x, y, tx: x, ty: y, move };
	});
	// Stacks and side-by-side tokens are drawn off the square's centre: aim at the drawn token.
	const drawnNow = groups(tokenSpots(performance.now()));
	for (const tg of list) {
		const gr = drawnNow.find((d) => d.members.some((m) => m.seat === tg.move.owner && m.k === tg.move.token));
		if (gr) [tg.x, tg.y, tg.tx, tg.ty] = [gr.x, gr.y, gr.x, gr.y];
	}
	const MIN = 47;
	const clamp = (t) => {
		t.x = Math.max(23, Math.min(W - 23, t.x));
		t.y = Math.max(23, Math.min(H - 23, t.y));
	};
	list.forEach(clamp);
	for (let iter = 0; iter < 80; iter++) {
		let moved = false;
		for (let i = 0; i < list.length; i++)
			for (let j = i + 1; j < list.length; j++) {
				const [a, b] = [list[i], list[j]];
				let dx = b.x - a.x;
				let dy = b.y - a.y;
				let d = Math.hypot(dx, dy);
				if (d >= MIN) continue;
				if (d < 0.01) {
					const ang = (j * 2.4) % (Math.PI * 2);
					[dx, dy, d] = [Math.cos(ang), Math.sin(ang), 1];
				}
				const push = (MIN - d) / 2 + 0.5;
				a.x -= (dx / d) * push;
				a.y -= (dy / d) * push;
				b.x += (dx / d) * push;
				b.y += (dy / d) * push;
				clamp(a);
				clamp(b);
				moved = true;
			}
		if (!moved) break;
	}
	targets = list;
	list.forEach((tg, k) => {
		const btn = el("button", "lu-pick");
		btn.type = "button";
		btn.style.left = `${tg.x}px`;
		btn.style.top = `${tg.y}px`;
		btn.dataset.owner = String(tg.move.owner);
		btn.dataset.token = String(tg.move.token);
		const whose = isYou(tg.move.owner) ? "your" : `${nameOf(tg.move.owner)}'s`;
		const many = tg.move.from >= 0 && view.tokens[tg.move.owner].filter((p) => p === tg.move.from).length > 1 ? " (one of a stack)" : "";
		const what = tg.move.from < 0 ? `Bring ${whose} token out of the yard` : tg.move.to === view.home ? `Move ${whose} token home` : `Move ${whose} token ${view.roll}, to square ${tg.move.to + 1}`;
		btn.setAttribute("aria-label", `${what}${many} (${k + 1})`);
		const off = Math.hypot(tg.x - tg.tx, tg.y - tg.ty);
		if (off >= 6) btn.classList.add("away");
		/** How far a circle at (x, y), radius rad, keeps from every token drawn (negative: over one). */
		const clear = (x, y, rad) => Math.min(Infinity, ...drawnNow.map((d) => Math.hypot(x - d.x, y - d.y) - d.r - rad));
		// Far enough that the ring no longer sits over its token, and its middle
		// over no other token: the token's colour in it.
		if (off >= 22 && clear(tg.x, tg.y, 10) >= 1) btn.append(tokenIcon(tg.move.owner));
		// A stack: how many tokens stand there (any one of them moves), on the
		// ring's rim where it covers no token (top right if it can).
		const stack = tg.move.from >= 0 ? view.tokens[tg.move.owner].filter((p) => p === tg.move.from).length : 1;
		if (stack > 1) {
			const badge = el("b", null, String(stack));
			let best = null;
			for (const rad of [24, 32])
				for (let k = 0; k < 8; k++) {
					const a = -Math.PI / 4 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 4);
					const [dx, dy] = [Math.cos(a) * rad, Math.sin(a) * rad];
					const inside = tg.x + dx >= 9 && tg.y + dy >= 9 && tg.x + dx <= W - 9 && tg.y + dy <= H - 9;
					const room = inside ? clear(tg.x + dx, tg.y + dy, 9) : -Infinity;
					if (!best || (best.room < 1 && room > best.room)) best = { dx, dy, room };
				}
			badge.style.left = `${22 + best.dx - 9}px`;
			badge.style.top = `${22 + best.dy - 9}px`;
			btn.append(badge);
			btn.dataset.stack = String(stack);
		}
		btn.addEventListener("click", () => {
			if (dragged) return void (dragged = false);
			pick(tg.move);
		});
		grabToken(btn, tg);
		picks.append(btn);
	});
	paint();
}

// ------------------------------------------------------------ in hand
//
// Lokesh, 2026-12-06 ("make all interactions feel real"): a token can be
// picked up off its ring and carried to its square. While it is held, the
// square the roll takes it to is ringed; let go on or near it and the token
// moves there (the same pick as a tap), anywhere else and it springs back.
const NEAR_PX = 36; // let go this close to the square, and it goes there
let dragged = false; // the click a carry ends in is not a tap
function grabToken(btn, tg) {
	let held = null;
	btn.addEventListener("pointerdown", (e) => {
		if (e.button > 0 || picking) return;
		held = { id: e.pointerId, x0: e.clientX, y0: e.clientY, up: false };
	});
	btn.addEventListener("pointermove", (e) => {
		if (!held || e.pointerId !== held.id) return;
		const box = picks.getBoundingClientRect();
		if (!held.up) {
			if (Math.hypot(e.clientX - held.x0, e.clientY - held.y0) < 8) return;
			try {
				btn.setPointerCapture(e.pointerId);
			} catch {}
			held.up = true;
			const colour = `var(--p${seatIdx(tg.move.owner) + 1})`;
			held.token = el("div", "lu-held");
			held.token.style.setProperty("--seat", colour);
			held.token.append(tokenIcon(tg.move.owner));
			const [dx, dy] = px(spotOf(tg.move.owner, tg.move.to, tg.move.token));
			held.to = [dx, dy];
			held.dest = el("div", "lu-dest");
			held.dest.style.setProperty("--seat", colour);
			held.dest.style.left = `${dx}px`;
			held.dest.style.top = `${dy}px`;
			picks.append(held.dest, held.token);
			btn.style.opacity = "0.35";
			arcade.haptic?.(6);
		}
		const [x, y] = [e.clientX - box.left, e.clientY - box.top];
		held.token.style.left = `${x}px`;
		held.token.style.top = `${y}px`;
		held.near = Math.hypot(x - held.to[0], y - held.to[1]) <= NEAR_PX;
		held.dest.classList.toggle("near", held.near);
	});
	const done = (e, ok) => {
		if (!held || e.pointerId !== held.id) return;
		const h = held;
		held = null;
		if (!h.up) return; // a tap: the click picks
		dragged = true;
		setTimeout(() => (dragged = false), 0);
		const go = ok && h.near;
		const [ex, ey] = go ? h.to : [tg.x, tg.y];
		const from = [parseFloat(h.token.style.left), parseFloat(h.token.style.top)];
		const end = () => {
			h.token.remove();
			h.dest.remove();
			btn.style.opacity = "";
		};
		if (reduced.matches) end();
		else h.token.animate([{ left: `${from[0]}px`, top: `${from[1]}px` }, { left: `${ex}px`, top: `${ey}px` }], { duration: go ? 120 : 200, easing: "ease-out" }).onfinish = end;
		if (go) {
			arcade.haptic?.(12);
			pick(tg.move);
		}
	};
	btn.addEventListener("pointerup", (e) => done(e, true));
	btn.addEventListener("pointercancel", (e) => done(e, false));
}

let lostTimer = 0;
function stopTumbling() {
	clearTimeout(lostTimer);
	tumbling = false;
	picking = false;
}
/** A tap with no answer (a dropped link, a host changing hands) must not leave the table dead. */
function watchLost(n) {
	clearTimeout(lostTimer);
	lostTimer = setTimeout(() => {
		if ((!tumbling && !picking) || shownN !== n) return;
		stopTumbling();
		showFace(face);
		said.replaceChildren(document.createTextNode("That did not go through."), el("small", "", "Tap again."));
		render();
	}, LOST_MS);
}
function roll() {
	if (!myTurn() || view.stage !== "roll" || tumbling || busy()) return;
	tumbling = true;
	cube.startTumble();
	dieColour(view.you);
	renderDie();
	arcade.act({ roll: true });
	watchLost(shownN);
	paint();
}
function pick(move) {
	if (!myTurn() || view.stage !== "move" || picking) return;
	picking = true;
	arcade.act({ owner: move.owner, token: move.token });
	placeTargets();
	watchLost(shownN);
}
die.addEventListener("click", roll);
cube.grab(die, { can: () => myTurn() && view.stage === "roll" && !tumbling && !busy(), onThrow: roll });
addEventListener("keydown", (e) => {
	if (e.target instanceof Element && e.target.closest("button") && (e.key === " " || e.key === "Enter")) return;
	if ((e.key === "r" || e.key === "R" || e.key === " " || e.key === "Enter") && myTurn() && view.stage === "roll") {
		e.preventDefault();
		roll();
	} else if (/^[1-9]$/.test(e.key) && targets[Number(e.key) - 1]) {
		e.preventDefault();
		pick(targets[Number(e.key) - 1].move);
	}
});

// ---------------------------------------------------------- house rules
//
// Lokesh, 2026-12-10: the classic by default, the others the host's pick.
// One line says what is on; MORE OPTIONS opens a row per rule, at the setup
// and in the next game's CHANGE.

const HOUSE_ROWS = [
	["capture", "A capture", [[true, "ROLLS AGAIN"], [false, "DOESN'T"]]],
	["leave", "Out of the yard on", [[6, "A 6"], [1, "A 1 OR 6"]]],
	["three", "Three 6s in a row", [[true, "LOSE THE TURN"], [false, "PLAY ON"]]],
	["tokens", "Tokens each", [[4, "4"], [2, "2 · QUICK"]]],
];
const houseOf = (h) => ({ ...LR.HOUSE, ...(h ?? {}) });
/** The house rules in a few words. */
function houseWords(h) {
	h = houseOf(h);
	return [h.capture ? "capture rolls again" : "no roll for a capture", h.leave === 1 ? "out on 1 or 6" : "out on 6", h.three ? "three 6s lose" : "6s roll on", `${h.tokens} tokens`].join(" · ");
}
let houseOpen = false;
/** The line, and (open, the host's) a row per rule; `pick(change)` sends a choice. */
function houseBlock(h, pick) {
	h = houseOf(h);
	const box = el("div", "lu-house");
	const line = el("div", "lu-house-line");
	const same = JSON.stringify(h) === JSON.stringify(LR.HOUSE);
	line.append(el("span", null, same ? "Classic rules: " : "House rules: "), el("b", null, houseWords(h)));
	box.append(line);
	if (!pick) return box;
	const more = el("button", "neon-btn lu-more", houseOpen ? "FEWER OPTIONS" : "MORE OPTIONS");
	more.type = "button";
	more.setAttribute("aria-expanded", String(houseOpen));
	more.onclick = () => {
		houseOpen = !houseOpen;
		lastSetup = "";
		lastNext = "";
		render();
	};
	line.append(more);
	if (!houseOpen) return box;
	for (const [key, label, choices] of HOUSE_ROWS) {
		const row = el("div", "lu-rule");
		const group = el("div", "lu-choice");
		group.setAttribute("role", "group");
		group.setAttribute("aria-label", label);
		for (const [value, text] of choices) {
			const btn = el("button", "neon-btn", text);
			btn.type = "button";
			btn.dataset.house = `${key}:${value}`;
			btn.setAttribute("aria-pressed", String(h[key] === value));
			btn.onclick = () => pick({ [key]: value });
			group.append(btn);
		}
		row.append(el("span", null, label), group);
		box.append(row);
	}
	return box;
}

// ---------------------------------------------------------------- setup

let lastSetup = "";
function renderSetup() {
	const on = view?.phase === "setup";
	setup.hidden = !on;
	if (!on) {
		lastSetup = "";
		return;
	}
	const host = arcade.isHost();
	const names = view.seats.map((_, i) => who(i));
	// The seats' colours too: a pick while the setup is up redraws it.
	const key = JSON.stringify([view.board, view.mode, view.house, houseOpen, view.arms, view.teams, host, arcade.party?.host, names, view.seats.map((_, i) => seatIdx(i))]);
	if (key === lastSetup) return;
	lastSetup = key;
	const parts = [el("h2", null, "LUDO")];
	const boardLabel = `${view.board}-player board`;
	const modeLabel = { ffa: "free-for-all", pairs: view.board === 4 ? "2 v 2" : "3 teams of 2", trios: "2 teams of 3" }[view.mode];
	if (host) {
		parts.push(el("p", null, "Race your tokens home. Land on a token to send it to its yard; stars are safe."));
		const boards = el("div", "lu-choice");
		boards.setAttribute("role", "group");
		boards.setAttribute("aria-label", "Board");
		for (const b of [4, 6]) {
			const btn = el("button", "neon-btn", `${b}-PLAYER BOARD`);
			btn.type = "button";
			btn.dataset.board = String(b);
			btn.setAttribute("aria-pressed", String(view.board === b));
			btn.disabled = !view.boards.includes(b);
			btn.onclick = () => arcade.act({ board: b });
			boards.append(btn);
		}
		const modes = el("div", "lu-choice");
		modes.setAttribute("role", "group");
		modes.setAttribute("aria-label", "Mode");
		const offered = [["ffa", "FREE-FOR-ALL"], ["pairs", view.board === 4 ? "2 V 2" : "TEAMS OF 2"], ...(view.board === 6 ? [["trios", "TEAMS OF 3"]] : [])];
		for (const [mode, label] of offered) {
			const btn = el("button", "neon-btn", label);
			btn.type = "button";
			btn.dataset.mode = mode;
			btn.setAttribute("aria-pressed", String(view.mode === mode));
			btn.disabled = !view.modes.includes(mode);
			btn.onclick = () => arcade.act({ mode });
			modes.append(btn);
		}
		parts.push(boards, modes);
		if (view.modes.length === 1) parts.push(el("p", null, view.board === 4 ? "Teams: four players on the 4-player board." : "Teams: six players on the 6-player board."));
		parts.push(houseBlock(view.house, (house) => arcade.act({ house })));
	} else {
		const hostName = arcade.party?.members?.find((p) => p.id === arcade.party?.host)?.name || "The host";
		parts.push(el("p", null, `${hostName} is setting up: the ${boardLabel}, ${modeLabel}.`), houseBlock(view.house, null));
	}
	if (teamsOn()) {
		const list = el("div", "lu-teams");
		const ts = [...new Set(view.teams)].sort();
		for (const t of ts) {
			const row = el("span");
			row.append(el("b", null, `TEAM ${TEAM_NAMES[t]}:`));
			view.seats.forEach((_, i) => {
				if (view.teams[i] !== t) return;
				row.append(tokenIcon(i), document.createTextNode(who(i)));
			});
			list.append(row);
		}
		parts.push(list);
	}
	if (host) {
		const go = el("div", "lu-choice");
		if (teamsOn()) {
			const mix = el("button", "neon-btn lu-mix", "MIX TEAMS");
			mix.type = "button";
			mix.onclick = () => arcade.act({ mix: true });
			go.append(mix);
		}
		const start = el("button", "neon-btn neon-btn--accent lu-start", "START");
		start.type = "button";
		start.onclick = () => arcade.act({ start: true });
		go.append(start);
		parts.push(go);
	}
	setup.replaceChildren(...parts);
}

// ------------------------------------------------------------------ views

function render() {
	renderStatus();
	renderPlayers();
	renderDie();
	renderNext();
	renderSetup();
	placeTargets();
}

// ------------------------------------------------------------ next game
//
// Lokesh, 2026-11-23: "A 'Next game' line". At the end the host's phone
// says what PLAY AGAIN will start — "Next game: 4-player board,
// free-for-all · CHANGE" — and CHANGE picks the board and mode for the next
// game only (what fits the table: teams need every seat filled). The pick
// goes to the host's own rules (the platform takes no moves after the end;
// the host's rules are the live ones) and to the table kept on this device,
// so a card's tap starts on it too. The shell's end card sits over the game:
// SEE THE BOARD tucks it to the bottom, and the line, with its choices under
// it, is at the top, clear of it.

let choosingNext = false;
const modeName = (board, mode) => ({ ffa: "free-for-all", pairs: board === 4 ? "2 v 2" : "teams of 2", trios: "teams of 3" })[mode];
/** The next game, as the host's rules have it; null where there is none to change. */
function nextGame() {
	if (!view || view.phase !== "play" || !view.over || !arcade.isHost()) return null;
	try {
		return rules.nextGame();
	} catch {
		return null;
	}
}
function pickNext(change) {
	if (rules.setNext(change) !== undefined) return;
	const n = rules.nextGame();
	lastTable = { n: view.seats.length, board: n.board, mode: n.mode, house: n.house };
	arcade.send("store.set", { key: "table", value: lastTable });
	render();
}
let lastNext = "";
function renderNext() {
	const n = busy() ? null : nextGame();
	if (!n) choosingNext = false;
	const key = JSON.stringify([n, choosingNext, houseOpen]);
	if (key === lastNext) return;
	lastNext = key;
	nextEl.hidden = !n;
	if (!n) return void nextEl.replaceChildren();
	const change = el("button", "neon-btn lu-next-change", choosingNext ? "DONE" : "CHANGE");
	change.type = "button";
	change.setAttribute("aria-label", choosingNext ? "Done choosing the next game" : "Change the next game's board or mode");
	change.onclick = () => {
		choosingNext = !choosingNext;
		lastSetup = "";
		render();
	};
	const what = el("span");
	const changed = JSON.stringify(houseOf(n.house)) !== JSON.stringify(LR.HOUSE);
	what.append(document.createTextNode("Next game: "), el("b", null, `${n.board}-player board, ${modeName(n.board, n.mode)}${changed ? ", house rules" : ""}`));
	const line = el("div", "lu-next-line");
	line.append(what, change);
	if (!choosingNext) return void nextEl.replaceChildren(line);
	const boards = el("div", "lu-choice");
	boards.setAttribute("role", "group");
	boards.setAttribute("aria-label", "Next game's board");
	for (const b of [4, 6]) {
		const btn = el("button", "neon-btn", `${b}-PLAYER BOARD`);
		btn.type = "button";
		btn.dataset.board = String(b);
		btn.setAttribute("aria-pressed", String(n.board === b));
		btn.disabled = !n.boards.includes(b);
		btn.onclick = () => pickNext({ board: b });
		boards.append(btn);
	}
	const modes = el("div", "lu-choice");
	modes.setAttribute("role", "group");
	modes.setAttribute("aria-label", "Next game's mode");
	for (const mode of ["ffa", "pairs", ...(n.board === 6 ? ["trios"] : [])]) {
		const btn = el("button", "neon-btn", modeName(n.board, mode).toUpperCase());
		btn.type = "button";
		btn.dataset.mode = mode;
		btn.setAttribute("aria-pressed", String(n.mode === mode));
		btn.disabled = !n.modes.includes(mode);
		if (btn.disabled) btn.title = "Teams need every seat on the board filled";
		btn.onclick = () => pickNext({ mode });
		modes.append(btn);
	}
	nextEl.replaceChildren(line, boards, modes, houseBlock(n.house, (house) => pickNext({ house })));
}

arcade.on("view", ({ state }) => {
	const before = view;
	view = state;
	seatCols = arcade.seatColors?.(state.seats ?? []) ?? [];
	// The table played, remembered on the host's device for its next card tap.
	if (state.phase === "play" && arcade.isHost()) {
		const table = { n: state.seats.length, board: state.board, mode: state.mode, house: state.house };
		if (JSON.stringify(table) !== JSON.stringify(lastTable)) {
			lastTable = table;
			arcade.send("store.set", { key: "table", value: table });
		}
	}
	const reshaped = !before || before.board !== state.board || before.arms.join() !== state.arms.join() || before.you !== state.you;
	if (!before || before.match !== state.match || state.phase !== "play" || before.phase !== "play" || !state.last || state.last.n < shownN) {
		// A new match, a first view, the setup or a jump back: draw it as it stands.
		queue = [];
		anim = null;
		stopTumbling();
		shown = clone(state.tokens);
		shownN = state.last?.n ?? 0;
		showFace(state.last?.roll || face);
		if (state.phase === "play" && (!before || before.phase !== "play" || before.match !== state.match)) said.replaceChildren(document.createTextNode(state.last ? "" : state.house?.leave === 1 ? "A 1 or a 6 brings a token out." : "A 6 brings a token out."), el("small", "", "Land on a token to send it home. Stars are safe."));
	} else if (state.last.n > shownN) {
		if (state.last.seat === state.you) {
			clearTimeout(lostTimer); // ours arrived
			picking = false;
		}
		// Every event since the last one drawn, in order (a bot's turn is several).
		const fresh = (state.log ?? [state.last]).filter((e) => e.n > shownN);
		if (fresh[0]?.n !== shownN + 1 || reduced.matches || document.hidden || queue.length + fresh.length > QUEUE_MAX) {
			// Further behind than the log reaches (a reconnect), no motion
			// wanted, a hidden tab (it draws nothing), or far behind: jump.
			queue = [];
			anim = null;
			shown = clone(state.tokens);
			stopTumbling();
			showFace(state.last.roll);
			tell(state.last);
			moves += fresh.length || 1;
		} else {
			// Each event's board after it, from the one before: the last is the view's own.
			let board = clone(queue.length ? queue[queue.length - 1].after : anim ? anim.after : shown);
			for (const ev of fresh) {
				board = clone(board);
				if (ev.move) {
					for (const [seat, k] of ev.move.caps ?? []) board[seat][k] = -1;
					board[ev.move.owner][ev.move.token] = ev.move.to;
				}
				queue.push({ ev: clone(ev), after: ev.n === state.last.n ? clone(state.tokens) : board });
			}
		}
		shownN = state.last.n;
	} else if (!busy()) shown = clone(state.tokens);
	if (shown.length !== state.tokens.length) shown = clone(state.tokens);
	if (!busy()) {
		// The turn moved on with our roll unanswered (lost, then skipped or a leave): no event will land the die.
		if (tumbling && !(state.turn === state.you && state.stage === "roll")) {
			tumbling = false;
			cube.stop();
		}
		arcade.idle?.();
	}
	if (reshaped) layout();
	render();
	paint();
});
// Back from hidden with moves still waiting (a tab switched away mid-move): show where things are.
document.addEventListener("visibilitychange", () => {
	if (document.hidden || !view || !busy()) return;
	queue = [];
	anim = null;
	shown = clone(view.tokens);
	stopTumbling();
	cube.stop();
	if (view.last) {
		showFace(view.last.roll);
		tell(view.last);
	}
	arcade.idle?.();
	render();
	paint();
});
arcade.on("rejected", (m) => {
	stopTumbling();
	cube.stop();
	said.replaceChildren(document.createTextNode(m.reason));
	render();
});
arcade.on("roster", () => {
	lastSetup = "";
	render();
});
arcade.on("theme.set", () => {
	layerKey = "";
	lastSetup = "";
	render();
	paint();
});
addEventListener("resize", layout);
const ro = new ResizeObserver(layout);
ro.observe(stage);
ro.observe(playersEl);
ro.observe(nextEl);
arcade.init.then(layout);

/**
 * For the tests: the view, what is drawn (`shown`, `moves`), whether an event
 * is playing, the rings on show in the frame's CSS px, the square size.
 */
arcade.debug = () => {
	const r = canvas.getBoundingClientRect();
	return {
		...(view ?? { seats: [], tokens: [], phase: null, over: false }),
		colors: (view?.seats ?? []).map((_, i) => seatIdx(i)),
		shown: clone(shown),
		shownN,
		moves,
		busy: busy(),
		tumbling,
		picking,
		myTurn: myTurn(),
		cell: cellPx,
		rot,
		drawn: clone(drawn),
		targets: targets.map((t) => ({ x: r.left + t.x, y: r.top + t.y, owner: t.move.owner, token: t.move.token, away: Math.hypot(t.x - t.tx, t.y - t.ty) >= 6 })),
		setupOpen: !setup.hidden,
	};
};
