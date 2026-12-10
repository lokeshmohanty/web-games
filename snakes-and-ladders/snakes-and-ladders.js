// snakes-and-ladders/snakes-and-ladders.js — Snakes & Ladders. An SDK v2
// managed game.
//
// The rules are snakes-and-ladders-rules.js `game()`: the platform runs them
// on the host (the die is rolled there), sends each phone its view, rolls
// for bot seats, shows the turn-wait banner, reports the result, draws the
// end card with PLAY AGAIN and hands the game to the heir if the host leaves.
// This file is the board and the die.
//
// ## Never a long wait
//
// The die is a 3D cube (die.js, a copy of shared/die.js). Your tap on it
// starts it spinning at once, before the host has answered; the host's roll
// lands it, a few turns more and a small bounce onto the face rolled
// (ROLL_MS). The move then plays out — the token hops square by square
// (HOP_MS each), and slides up a ladder or down a snake (SLIDE_MS) — about a
// second and a half for an ordinary move. Moves that arrive while one is
// playing wait their turn, at double speed (the die lands in half the time
// too), so the board never falls behind. There is nothing to choose
// once the die is rolled (one token, one move), so the move is made for you.
// Under reduced motion nothing animates: the die shows the face rolled at once.
//
// The art is drawn here from the theme: squares from the surfaces, ladders in
// the theme's "good", snakes in its "danger", "warn" and second accent, tokens
// in the player colours, each its player's pick (the platform's seat colours,
// as on the end card; seat order on an older shell).

const SL = snakesAndLaddersRules;
// A bot rolls once the last move has had time to play: the platform's own
// pause (0.6–1.1 s) plus BOT_PACE_MS, so a table of bots moves at the pace
// of its animation rather than racing ahead of it (a bot's move may be a
// promise: docs/sdk-v2.md "Managed state").
const BOT_PACE_MS = 1280; // 900 when the die took 420 ms; it grows with ROLL_MS
// The host's last options ({ finish, board }), kept in the game's storage on
// this device: a card's tap goes straight in on them.
let lastOpts = null;
arcade.init.then((m) => {
	const o = m?.storage?.opts;
	if (o && typeof o === "object") lastOpts = o;
});
const rules = SL.game({ isHost: (id) => id === arcade.party?.host, last: () => lastOpts });
arcade.managed({ ...rules, bot: (call) => new Promise((done) => setTimeout(() => done(rules.bot(call)), BOT_PACE_MS)) });

const style = document.createElement("style");
style.textContent = `
	.g-stage { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
		padding: calc(env(safe-area-inset-top) + 52px) max(8px, env(safe-area-inset-right))
			max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left)); box-sizing: border-box; }
	.sl-status { font-size: clamp(0.9rem, 3.4vw, 1.15rem); color: var(--accent); text-shadow: 0 0 8px var(--accent-glow);
		min-height: 1.4em; text-align: center; }
	.sl-players { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 12px; font-size: 0.8rem; color: var(--muted); }
	.sl-player { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
	.sl-player svg { width: 16px; height: 16px; flex: none; }
	.sl-player b { color: var(--ink); font-weight: 600; font-variant-numeric: tabular-nums; }
	.sl-player.on { color: var(--ink); }
	.sl-player.on svg { outline: 2px solid var(--accent); outline-offset: 1px; border-radius: 50%; }
	.sl-player.out { opacity: 0.55; text-decoration: line-through; }
	.sl-fill { flex: none; display: flex; align-items: center; justify-content: center; }
	.sl-board { display: block; border: 2px solid var(--rule); border-radius: 10px; box-shadow: 0 0 24px var(--glow); }
	.sl-bar { display: flex; align-items: center; justify-content: center; gap: 14px; width: 100%; max-width: 520px; min-height: 76px; }
	/* The button is the die's box; the cube in it (die.js) draws the die, its edge in --die-edge. */
	.sl-die { width: 68px; height: 68px; flex: none; padding: 0; border: 0; border-radius: 14px; background: transparent;
		display: grid; place-items: center; cursor: pointer; box-sizing: border-box; transition: transform 0.12s;
		--die-border: 2px; --die-radius: 14px; }
	.sl-die.mine { --die-edge: var(--accent); box-shadow: 0 0 16px var(--accent-glow); animation: sl-ready 1.2s ease-in-out infinite; }
	.sl-die:disabled { cursor: default; opacity: 0.85; }
	.sl-die:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
	@keyframes sl-ready { 50% { box-shadow: 0 0 26px var(--accent-glow), 0 0 0 3px var(--accent-glow); } }
	@media (prefers-reduced-motion: reduce) { .sl-die.mine { animation: none; } }
	.sl-said { flex: 1 1 auto; min-width: 0; font-size: 0.85rem; color: var(--ink); line-height: 1.35; }
	.sl-said small { display: block; color: var(--muted); font-size: 0.8rem; }
	/* The setup (the host's options, Lokesh 2026-12-10) over the board, and the next game's line at the end. */
	.sl-fill { position: relative; }
	.sl-setup { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
		gap: 10px; padding: 12px; box-sizing: border-box; text-align: center; border-radius: 10px;
		background: color-mix(in oklch, var(--bg) 84%, transparent); overflow-y: auto; }
	.sl-setup[hidden], .sl-next[hidden] { display: none; }
	.sl-setup h2 { margin: 0; font-family: var(--font-display); font-size: 1.4rem; letter-spacing: 0.06em; color: var(--accent); }
	.sl-setup p { margin: 0; max-width: 26em; color: var(--ink-2); line-height: 1.35; font-size: 0.85rem; }
	.sl-setup p b, .sl-next b { color: var(--ink); font-weight: 600; }
	.sl-opt { display: flex; flex-direction: column; align-items: center; gap: 4px; }
	.sl-opt > span { font-size: 0.8rem; color: var(--ink-2); }
	.sl-choice { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
	.sl-setup .neon-btn, .sl-next .neon-btn { min-height: 44px; min-width: 44px; padding: 8px 12px; font-size: 0.8rem; }
	.sl-choice .neon-btn { border: 2px solid var(--accent); }
	.sl-choice .neon-btn[aria-pressed="false"] { background: transparent; color: var(--accent); }
	.sl-next { display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 0.85rem; color: var(--ink-2); text-align: center; }
	.sl-next-line { display: flex; align-items: center; justify-content: center; gap: 4px 10px; flex-wrap: wrap; }
`;
document.head.append(style);

const el = (tag, className, text) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text != null) node.textContent = text;
	return node;
};

const stage = el("div", "g-stage");
const statusEl = el("div", "sl-status");
statusEl.setAttribute("role", "status");
const playersEl = el("div", "sl-players");
const fill = el("div", "sl-fill");
const canvas = el("canvas", "sl-board");
canvas.setAttribute("role", "img");
const setup = el("div", "sl-setup");
setup.hidden = true;
setup.setAttribute("role", "dialog");
setup.setAttribute("aria-label", "Snakes & Ladders: set up the game");
fill.append(canvas, setup);
const nextEl = el("div", "sl-next");
nextEl.hidden = true;
const bar = el("div", "sl-bar");
const die = el("button", "sl-die");
die.type = "button";
// Flicked across the board (die.js grab), or tapped.
const cube = createDie({ size: 68, arena: () => canvas });
die.append(cube.el);
const said = el("div", "sl-said");
said.setAttribute("aria-live", "polite");
bar.append(die, said, dieSound.button());
stage.append(statusEl, playersEl, nextEl, fill, bar);
document.body.append(stage);
const c2d = canvas.getContext("2d");

// ------------------------------------------------------------------ state

const ROLL_MS = 800; // the die lands (half that at double speed)
const HOP_MS = 105; // one square
const SLIDE_MS = 480; // up a ladder, down a snake
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

let view = null;
let shown = []; // each seat's square as drawn (lags the view while moves play)
let shownN = 0; // the last roll drawn (view.last.n)
let queue = []; // moves waiting to be drawn
let anim = null; // { move, t0, speed, phase } while one plays
let tumbling = false; // our tap is on its way to the host
let face = 1;
let cell = 30;
let dpr = 1;
let layer = null; // the board without tokens, drawn once per board, size and theme
let layerKey = "";
let raf = 0;
let moves = 0; // moves drawn, for the tests

const theme = () => arcade.theme;
// Each seat's colour, an index into the theme's players: its player's pick,
// no two alike (sdk/v2/runtime.js seatColors), set on every view.
let seatCols = [];
const colourOf = (seat) => theme()?.players[seatCols[seat] ?? seat % 8] ?? "gray"; // theme-exempt: before the theme arrives
const glows = () => !/,\s*0\)$/.test(theme()?.tokens.glow ?? ", 0)");
const alpha = (rgba, a) => String(rgba).replace(/,\s*[\d.]+\)$/, `, ${a})`);
const nameOf = (seat) => {
	const id = view?.seats[seat];
	return arcade.party?.members?.find((p) => p.id === id)?.name || `Player ${seat + 1}`;
};
const myTurn = () => !!view && view.phase !== "setup" && !view.over && view.you >= 0 && view.turn === view.you && !view.out[view.you];
// One phone passed between people (the quick table's PERSON seats, manifest
// "sameDevice": "open"): the platform shows the view of the seat on turn
// here, so "you" changes hands with the phone. Every line names the seat
// then, in its colour.
const shared = () => (arcade.shared?.length ?? 0) > 1;
/** "You", or on a shared phone the seat's name. */
const isYou = (seat) => seat === view?.you && !shared();
const whoIs = (seat) => (isYou(seat) ? "You" : nameOf(seat));
const ordinal = (n) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;

// Each seat's token is a disc in its colour, the same colour beside its name,
// and no marks on it (Lokesh, 2026-12-08: "colours only, no shapes"); its
// halo keeps it apart from a snake of its own hue.
/** A seat's token as a small SVG, for its chip. */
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
const busy = () => !!anim || queue.length > 0;

// ------------------------------------------------------------- the board

/** A square's centre in CSS px; 0 (not on the board yet) waits on square 1. */
function centre(sq) {
	if (sq <= 0) sq = 1;
	return [(SL.colOf(sq) + 0.5) * cell, (9 - SL.rowOf(sq) + 0.5) * cell];
}

/** A snake's body, head to tail: points in CSS px along a wave. */
function snakePath(head, tail) {
	const [x0, y0] = centre(head);
	const [x1, y1] = centre(tail);
	const len = Math.hypot(x1 - x0, y1 - y0) || 1;
	const [nx, ny] = [-(y1 - y0) / len, (x1 - x0) / len];
	const waves = Math.max(1, Math.round(len / (cell * 2.2)));
	const amp = Math.min(cell * 0.38, len * 0.14);
	const pts = [];
	const N = Math.max(16, Math.round(len / 4));
	for (let i = 0; i <= N; i++) {
		const u = i / N;
		const o = Math.sin(u * waves * Math.PI) * amp * (1 - 0.25 * u);
		pts.push([x0 + (x1 - x0) * u + nx * o, y0 + (y1 - y0) * u + ny * o]);
	}
	return pts;
}

function layout() {
	// The board takes what the stage has left, square, the rest centred round it.
	const cs = getComputedStyle(stage);
	const room = (k) => parseFloat(cs[k]) || 0;
	const w = stage.clientWidth - room("paddingLeft") - room("paddingRight");
	const h = stage.clientHeight - room("paddingTop") - room("paddingBottom") - statusEl.offsetHeight - playersEl.offsetHeight - nextEl.offsetHeight - bar.offsetHeight - (nextEl.hidden ? 3 : 4) * 6;
	const side = Math.max(200, Math.floor(Math.min(w, h, 640) - 4));
	cell = side / 10;
	dpr = Math.min(window.devicePixelRatio || 1, 3);
	canvas.style.width = `${side}px`;
	canvas.style.height = `${side}px`;
	canvas.width = Math.round(side * dpr);
	canvas.height = Math.round(side * dpr);
	layerKey = "";
	paint();
}

/** The board without tokens: squares, numbers, ladders, snakes. */
function drawLayer() {
	const t = theme();
	const key = `${canvas.width}:${JSON.stringify(view?.board)}:${t?.name}:${t?.mode}:${t?.tokens.surface}`;
	if (layer && key === layerKey) return layer;
	layerKey = key;
	layer = layer ?? document.createElement("canvas");
	layer.width = canvas.width;
	layer.height = canvas.height;
	const g = layer.getContext("2d");
	g.setTransform(dpr, 0, 0, dpr, 0, 0);
	const { tokens } = t;
	const side = cell * 10;
	g.fillStyle = tokens.surface;
	g.fillRect(0, 0, side, side);
	// Squares: a quiet checker, so rows read; 100 lit.
	for (let sq = 1; sq <= 100; sq++) {
		const x = SL.colOf(sq) * cell;
		const y = (9 - SL.rowOf(sq)) * cell;
		if ((SL.colOf(sq) + SL.rowOf(sq)) % 2) {
			g.fillStyle = tokens.surface2;
			g.fillRect(x, y, cell, cell);
		}
		if (sq === 100) {
			g.fillStyle = alpha(tokens.accent, 0.2);
			g.fillRect(x, y, cell, cell);
		}
	}
	g.strokeStyle = tokens.rule;
	g.lineWidth = 1;
	for (let i = 1; i < 10; i++) {
		g.beginPath();
		g.moveTo(Math.round(i * cell) + 0.5, 0);
		g.lineTo(Math.round(i * cell) + 0.5, side);
		g.moveTo(0, Math.round(i * cell) + 0.5);
		g.lineTo(side, Math.round(i * cell) + 0.5);
		g.stroke();
	}
	if (!view) return numbers(g, t);
	const glow = glows();
	// Ladders: two rails and their rungs.
	for (const [foot, top] of view.board.ladders) {
		const [x0, y0] = centre(foot);
		const [x1, y1] = centre(top);
		const len = Math.hypot(x1 - x0, y1 - y0) || 1;
		const [ux, uy] = [(x1 - x0) / len, (y1 - y0) / len];
		const [nx, ny] = [-uy * cell * 0.2, ux * cell * 0.2];
		g.strokeStyle = tokens.good;
		g.shadowColor = tokens.good;
		g.shadowBlur = glow ? 8 * dpr : 0;
		g.lineCap = "round";
		g.lineWidth = Math.max(2, cell * 0.08);
		g.beginPath();
		g.moveTo(x0 + nx - ux * cell * 0.2, y0 + ny - uy * cell * 0.2);
		g.lineTo(x1 + nx + ux * cell * 0.2, y1 + ny + uy * cell * 0.2);
		g.moveTo(x0 - nx - ux * cell * 0.2, y0 - ny - uy * cell * 0.2);
		g.lineTo(x1 - nx + ux * cell * 0.2, y1 - ny + uy * cell * 0.2);
		g.stroke();
		g.lineWidth = Math.max(1.5, cell * 0.055);
		const rungs = Math.max(2, Math.round(len / (cell * 0.42)));
		g.beginPath();
		for (let i = 0; i <= rungs; i++) {
			const u = i / rungs;
			const [px, py] = [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u];
			g.moveTo(px + nx, py + ny);
			g.lineTo(px - nx, py - ny);
		}
		g.stroke();
		g.shadowBlur = 0;
	}
	// Snakes: a tapering body, a head with eyes and a tongue.
	const hues = [tokens.danger, tokens.warn, tokens.accent2];
	view.board.snakes.forEach(([head, tail], k) => {
		const colour = hues[k % hues.length];
		const pts = snakePath(head, tail);
		g.lineCap = "round";
		g.lineJoin = "round";
		g.shadowColor = colour;
		g.shadowBlur = glow ? 10 * dpr : 0;
		for (let i = 1; i < pts.length; i++) {
			const u = i / pts.length;
			g.strokeStyle = colour;
			g.lineWidth = Math.max(2, cell * (0.26 - 0.19 * u));
			g.beginPath();
			g.moveTo(...pts[i - 1]);
			g.lineTo(...pts[i]);
			g.stroke();
		}
		g.shadowBlur = 0;
		// A darker stripe down the back.
		g.strokeStyle = alpha(tokens.bg, 0.45);
		g.lineWidth = Math.max(1, cell * 0.05);
		g.setLineDash([cell * 0.12, cell * 0.16]);
		g.beginPath();
		pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
		g.stroke();
		g.setLineDash([]);
		const [hx, hy] = pts[0];
		const [ax, ay] = pts[Math.min(3, pts.length - 1)];
		const ang = Math.atan2(hy - ay, hx - ax);
		g.save();
		g.translate(hx, hy);
		g.rotate(ang);
		g.fillStyle = colour;
		g.beginPath();
		g.ellipse(0, 0, cell * 0.24, cell * 0.19, 0, 0, Math.PI * 2);
		g.fill();
		g.strokeStyle = tokens.danger;
		g.lineWidth = Math.max(1, cell * 0.035);
		g.beginPath();
		g.moveTo(cell * 0.22, 0);
		g.lineTo(cell * 0.36, 0);
		g.lineTo(cell * 0.42, -cell * 0.05);
		g.moveTo(cell * 0.36, 0);
		g.lineTo(cell * 0.42, cell * 0.05);
		g.stroke();
		g.fillStyle = tokens.bg;
		for (const s of [-1, 1]) {
			g.beginPath();
			g.arc(cell * 0.07, s * cell * 0.08, Math.max(1.2, cell * 0.04), 0, Math.PI * 2);
			g.fill();
		}
		g.restore();
	});
	return numbers(g, t);
}

/** The square numbers, over the art, each on a plate of its square's colour so a snake never hides one. */
function numbers(g, t) {
	const { tokens } = t;
	const fontPx = Math.max(12, Math.round(cell * 0.3));
	g.font = `600 ${fontPx}px ${t.fonts?.mono || "monospace"}`;
	g.textBaseline = "top";
	g.textAlign = "left";
	for (let sq = 1; sq <= 100; sq++) {
		// The plate keeps a little room round the number (2026-12-08).
		const pad = Math.max(2, Math.round(fontPx * 0.2));
		const [x, y] = [SL.colOf(sq) * cell + 1 + pad, (9 - SL.rowOf(sq)) * cell + 1 + pad];
		g.fillStyle = alpha((SL.colOf(sq) + SL.rowOf(sq)) % 2 ? tokens.surface2 : tokens.surface, 0.8);
		const w = g.measureText(String(sq)).width + pad * 2;
		g.beginPath();
		if (g.roundRect) g.roundRect(x - pad, y - pad, w, fontPx + pad * 2, 3);
		else g.rect(x - pad, y - pad, w, fontPx + pad * 2);
		g.fill();
		g.fillStyle = sq === 100 ? tokens.accent : tokens.ink3;
		g.fillText(String(sq), x, y);
	}
	return layer;
}

function paint() {
	if (!raf) raf = requestAnimationFrame(frame);
}

/** Where each seat's token is drawn now: shown[], with the moving one between squares. */
function tokenSpots(now) {
	const spots = shown.map((sq) => centre(sq));
	if (!anim) return spots;
	const { move } = anim;
	const at = (now - anim.t0) * anim.speed;
	const hops = move.via === "over" ? 0 : move.land - move.from;
	const hopEnd = ROLL_MS + hops * HOP_MS;
	if (at < ROLL_MS) spots[move.seat] = centre(move.from);
	else if (at < hopEnd) {
		const k = (at - ROLL_MS) / HOP_MS;
		const i = Math.floor(k);
		const [a, b] = [centre(move.from + i), centre(move.from + i + 1)];
		const u = k - i;
		// A little hop between squares.
		spots[move.seat] = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - Math.sin(u * Math.PI) * cell * 0.25];
	} else if (move.via === "ladder" || move.via === "snake") {
		const u = Math.min(1, (at - hopEnd) / SLIDE_MS);
		const e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
		if (move.via === "ladder") {
			const [a, b] = [centre(move.land), centre(move.to)];
			spots[move.seat] = [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e];
		} else {
			const pts = snakePath(move.land, move.to);
			spots[move.seat] = pts[Math.min(pts.length - 1, Math.round(e * (pts.length - 1)))];
		}
	} else spots[move.seat] = centre(move.land);
	return spots;
}

function frame(now) {
	raf = 0;
	const t = theme();
	if (!t) return;
	stepAnim(now);
	c2d.setTransform(1, 0, 0, 1, 0, 0);
	c2d.drawImage(drawLayer(), 0, 0);
	c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
	if (view) {
		const spots = tokenSpots(now);
		// Tokens sharing a square stand in a little ring.
		const groups = new Map();
		spots.forEach((p, seat) => {
			if (view.out[seat]) return;
			const k = `${Math.round(p[0])},${Math.round(p[1])}`;
			groups.set(k, [...(groups.get(k) ?? []), seat]);
		});
		const r = cell * (view.seats.length > 4 ? 0.22 : 0.26);
		for (const seats of groups.values()) {
			const n = seats.length;
			// Two to four sharing stand in a small ring; five or six in a wider
			// one, smaller, so none hides another.
			const off = n > 4 ? cell * 0.3 : n > 1 ? cell * 0.21 : 0;
			const size = n > 4 ? r * 0.74 : n > 1 ? r * 0.8 : r;
			// Every halo first, then every token, so no halo covers a neighbour;
			// each kept inside the board (square 1's bottom token sat on the edge).
			const edge = size + Math.max(2, size * 0.22) + 1;
			const at = seats.map((seat, k) => {
				const [x, y] = spots[seat];
				const a = (k / n) * Math.PI * 2 - Math.PI / 2;
				const keep = (v) => Math.min(cell * 10 - edge, Math.max(edge, v));
				return [seat, keep(x + Math.cos(a) * off), keep(y + Math.sin(a) * off)];
			});
			for (const [, x, y] of at) halo(x, y, size, t);
			for (const [seat, x, y] of at) drawToken(seat, x, y, size, t);
		}
	}
	if (anim || tumbling) paint();
}

/**
 * A token (after its `halo` of the background colour, so it stands off a
 * snake of its own hue): the disc in its colour and a rim (ink for this
 * phone's own token).
 */
function halo(x, y, r, t) {
	c2d.fillStyle = t.tokens.bg;
	c2d.beginPath();
	c2d.arc(x, y, r + Math.max(2, r * 0.22), 0, Math.PI * 2);
	c2d.fill();
}
function drawToken(seat, x, y, r, t) {
	const { tokens } = t;
	c2d.fillStyle = colourOf(seat);
	c2d.shadowColor = colourOf(seat);
	c2d.shadowBlur = glows() ? 10 * dpr : 0;
	c2d.beginPath();
	c2d.arc(x, y, r, 0, Math.PI * 2);
	c2d.fill();
	c2d.shadowBlur = 0;
	c2d.lineWidth = Math.max(1.5, cell * 0.045);
	c2d.strokeStyle = seat === view.you ? tokens.ink : tokens.bg;
	c2d.stroke();
}

// --------------------------------------------------------------- the moves

/** The die at rest on face n. */
function showFace(n) {
	face = n;
	cube.showFace(n);
}

/** Advance the playing move; start the next one queued. */
function stepAnim(now) {
	if (!anim && queue.length) {
		anim = { move: queue.shift(), t0: now, speed: queue.length ? 2 : 1 };
		if (anim.move.seat === view?.you) stopTumbling();
		// The roll lands from wherever the die is (spinning, if it is ours): down at ROLL_MS.
		cube.land(anim.move.roll, ROLL_MS / anim.speed);
	}
	if (!anim) return;
	const { move } = anim;
	const at = (now - anim.t0) * anim.speed;
	if (at < ROLL_MS) return; // the die is landing
	if (!anim.settled) {
		anim.settled = true;
		face = move.roll;
		if (cube.face !== face) cube.showFace(face);
	}
	const hops = move.via === "over" ? 0 : move.land - move.from;
	const slide = move.via === "ladder" || move.via === "snake" ? SLIDE_MS : 0;
	if (at >= ROLL_MS + hops * HOP_MS + slide + (move.via === "over" ? 250 : 0)) finish();
}

function finish() {
	const { move } = anim;
	shown[move.seat] = move.to;
	anim = null;
	moves++;
	tell(move);
	if (!queue.length) {
		renderPlayers();
		renderDie();
		renderNext();
		arcade.idle?.();
	} else paint();
}

/** The move in words, under the die. */
function tell(move) {
	const who = whoIs(move.seat);
	const main = `${who} rolled ${move.roll}.`;
	let more = "";
	if (move.via === "ladder") more = `Up the ladder from ${move.land} to ${move.to}!`;
	else if (move.via === "snake") more = `Down the snake from ${move.land} to ${move.to}.`;
	else if (move.via === "over") more = `${100 - move.from} needed exactly to finish: stays on ${move.from}.`;
	else if (move.bounce) more = `Bounced back from 100 to ${move.land}${move.via === "snake" ? `, then down the snake to ${move.to}` : move.via === "ladder" ? `, then up the ladder to ${move.to}` : ""}.`;
	else more = move.to === 100 ? `Home on 100: ${ordinal(move.place ?? 1)} place!` : `On to ${move.to}.`;
	said.replaceChildren(document.createTextNode(main), el("small", "", more));
}

function renderDie() {
	// Your roll once the board has caught up: never while the move before it still plays
	// (a tap then would cancel that move's landing).
	const roll = myTurn() && !busy();
	die.disabled = !roll || tumbling;
	die.classList.toggle("mine", roll && !tumbling);
	die.setAttribute("aria-label", roll ? (tumbling ? "Rolling…" : "Roll the die") : `The die: ${face}`);
}

function renderPlayers() {
	if (!view) return;
	playersEl.replaceChildren(
		...view.seats.map((_, seat) => {
			const chip = el("span", `sl-player${seat === view.turn && !view.over ? " on" : ""}${view.out[seat] ? " out" : ""}`);
			const sq = shown[seat] ?? 0;
			const place = view.home.indexOf(seat);
			const where = place >= 0 && sq === 100 ? ordinal(place + 1) : sq ? String(sq) : "start";
			chip.append(tokenIcon(seat), document.createTextNode(whoIs(seat)), el("b", "", where));
			return chip;
		}),
	);
	let text;
	const mine = view.home.indexOf(view.you);
	if (view.phase === "setup") text = "SNAKES & LADDERS — setting up";
	else if (view.over) text = isYou(view.winner) ? "YOU WIN!" : view.winner != null ? `${nameOf(view.winner)} WINS` : "GAME OVER";
	else if (mine >= 0 && !shared()) text = `You came ${ordinal(mine + 1)} — the rest play on`;
	else if (myTurn() && shared()) text = `${nameOf(view.you).toUpperCase()}'S ROLL — ${busy() ? "in a moment" : "tap the die"}`;
	else if (myTurn()) text = busy() ? "YOUR ROLL — in a moment" : "YOUR ROLL — tap the die";
	else text = `${nameOf(view.turn)} to roll`;
	if (statusEl.textContent !== text) statusEl.textContent = text;
	// A shared phone: the line in the colour of the seat whose turn it is.
	const tint = shared() && !view.over ? colourOf(view.turn) : "";
	if (statusEl.style.color !== tint) statusEl.style.color = tint;
	canvas.setAttribute("aria-label", `Snakes and ladders board. ${view.seats.map((_, s) => `${whoIs(s)} on ${shown[s] || "start"}`).join(", ")}.`);
}

// A roll lost on its way (a dropped link, a host changing hands) would leave
// the die tumbling and disabled for good: after LOST_MS with no new roll it
// stops, and can be tapped again.
const LOST_MS = 4000;
let lostTimer = 0;
function stopTumbling() {
	clearTimeout(lostTimer);
	tumbling = false;
}
function roll() {
	if (!myTurn() || tumbling || busy()) return;
	tumbling = true;
	cube.startTumble();
	renderDie();
	arcade.act({ roll: true });
	const n = shownN;
	clearTimeout(lostTimer);
	lostTimer = setTimeout(() => {
		if (!tumbling || shownN !== n) return;
		stopTumbling();
		showFace(face);
		renderDie();
		said.replaceChildren(document.createTextNode("The roll did not go through."), el("small", "", "Tap the die again."));
	}, LOST_MS);
	paint();
}
die.addEventListener("click", roll);
cube.grab(die, { can: () => myTurn() && !tumbling && !busy(), onThrow: roll });
addEventListener("keydown", (e) => {
	if ((e.key === "r" || e.key === "R" || ((e.key === " " || e.key === "Enter") && e.target === document.body)) && myTurn()) {
		e.preventDefault();
		roll();
	}
});

arcade.on("view", ({ state }) => {
	const before = view;
	view = state;
	seatCols = arcade.seatColors?.(state.seats ?? []) ?? [];
	if (!before || before.match !== state.match || !state.last || state.last.n < shownN) {
		// A new match, a first view or a jump back: draw it as it stands.
		queue = [];
		anim = null;
		stopTumbling();
		shown = [...state.pos];
		shownN = state.last?.n ?? 0;
		showFace(state.last?.roll ?? 1);
		if (!before || before.match !== state.match || before.phase !== state.phase) said.replaceChildren(document.createTextNode(state.last ? "" : state.opts?.finish === "bounce" ? "Past 100 bounces back." : "Land on 100 exactly to finish."), el("small", "", "Ladders climb, snakes slide; the rest play on for places."));
	} else if (state.last.n > shownN) {
		if (state.last.seat === state.you) clearTimeout(lostTimer); // ours arrived
		if (state.last.n > shownN + 1 || reduced.matches) {
			// More than one move behind (a reconnect), or no motion wanted: jump.
			queue = [];
			anim = null;
			shown = [...state.pos];
			stopTumbling();
			showFace(state.last.roll);
			tell(state.last);
		} else queue.push({ ...state.last });
		shownN = state.last.n;
	}
	if (shown.length !== state.pos.length) shown = [...state.pos];
	if (state.out.some(Boolean)) state.out.forEach((o, i) => o && (shown[i] = state.pos[i]));
	if (!busy()) {
		// The turn moved on with our roll unanswered (lost, then skipped or a leave): no event will land the die.
		if (tumbling && state.turn !== state.you) {
			tumbling = false;
			cube.stop();
		}
		arcade.idle?.();
	}
	// The options played, remembered on the host's device for its next card tap.
	if (state.phase === "play" && arcade.isHost() && JSON.stringify(state.opts) !== JSON.stringify(lastOpts)) {
		lastOpts = { ...state.opts };
		arcade.send("store.set", { key: "opts", value: lastOpts });
	}
	renderPlayers();
	renderDie();
	renderSetup();
	renderNext();
	paint();
});
arcade.on("rejected", (m) => {
	stopTumbling();
	cube.stop();
	renderDie();
	said.replaceChildren(document.createTextNode(m.reason));
});
arcade.on("roster", () => {
	lastSetup = "";
	renderPlayers();
	renderSetup();
});
arcade.on("theme.set", () => {
	layerKey = "";
	renderPlayers();
	paint();
});
addEventListener("resize", layout);
const ro = new ResizeObserver(layout);
ro.observe(stage);
ro.observe(playersEl);
arcade.init.then(layout);

// ------------------------------------------------- the host's options
//
// Lokesh, 2026-12-10: finishing (exactly 100, or bounce back) and the board
// (balanced, more snakes, more ladders), the classic the default. The host
// picks them at the setup — before a party's first game with friends — and at
// the end ("Next game: … · CHANGE"); every phone shows the host's choices.

const FINISH_LABELS = [
	["exact", "EXACTLY 100"],
	["bounce", "BOUNCE BACK"],
];
const BOARD_LABELS = [
	["balanced", "BALANCED"],
	["snakes", "MORE SNAKES"],
	["ladders", "MORE LADDERS"],
];
const optsWords = (o) => `${o.finish === "bounce" ? "bounce back from 100" : "exactly 100 to finish"}, ${{ balanced: "a balanced board", snakes: "more snakes", ladders: "more ladders" }[o.board]}`;
/** A labelled row of choices; `pick(value)` sends one (none: shown, not offered). */
function choices(label, key, list, current, pick) {
	const box = el("div", "sl-opt");
	const group = el("div", "sl-choice");
	group.setAttribute("role", "group");
	group.setAttribute("aria-label", label);
	for (const [value, text] of list) {
		const btn = el("button", "neon-btn", text);
		btn.type = "button";
		btn.dataset[key] = value;
		btn.setAttribute("aria-pressed", String(current === value));
		btn.onclick = () => pick(value);
		group.append(btn);
	}
	box.append(el("span", null, label), group);
	return box;
}

let lastSetup = "";
function renderSetup() {
	const on = view?.phase === "setup";
	setup.hidden = !on;
	if (!on) {
		lastSetup = "";
		return;
	}
	const host = arcade.isHost();
	const key = JSON.stringify([view.opts, host, arcade.party?.host]);
	if (key === lastSetup) return;
	lastSetup = key;
	const parts = [el("h2", null, "SNAKES & LADDERS")];
	if (host) {
		parts.push(
			choices("Finishing", "finish", FINISH_LABELS, view.opts.finish, (finish) => arcade.act({ finish })),
			choices("Board (new every game)", "board", BOARD_LABELS, view.opts.board, (board) => arcade.act({ board })),
		);
		const start = el("button", "neon-btn neon-btn--accent sl-start", "START");
		start.type = "button";
		start.onclick = () => arcade.act({ start: true });
		parts.push(start);
	} else {
		const hostName = arcade.party?.members?.find((p) => p.id === arcade.party?.host)?.name || "The host";
		const line = el("p");
		line.append(document.createTextNode(`${hostName} is setting up: `), el("b", null, optsWords(view.opts)), document.createTextNode("."));
		parts.push(line);
	}
	setup.replaceChildren(...parts);
}

let choosingNext = false;
let lastNext = "";
/** The next game's options, as the host's rules have them; null where there is none to change. */
function nextGame() {
	if (!view || view.phase !== "play" || !view.over || !arcade.isHost() || busy()) return null;
	try {
		return rules.nextGame();
	} catch {
		return null;
	}
}
function pickNext(change) {
	if (rules.setNext(change) !== undefined) return;
	lastOpts = rules.nextGame();
	arcade.send("store.set", { key: "opts", value: lastOpts });
	renderNext();
}
function renderNext() {
	const n = nextGame();
	if (!n) choosingNext = false;
	const key = JSON.stringify([n, choosingNext]);
	if (key === lastNext) return;
	lastNext = key;
	const was = nextEl.hidden;
	nextEl.hidden = !n;
	if (!n) {
		nextEl.replaceChildren();
		if (!was) layout();
		return;
	}
	const change = el("button", "neon-btn sl-next-change", choosingNext ? "DONE" : "CHANGE");
	change.type = "button";
	change.setAttribute("aria-label", choosingNext ? "Done choosing the next game" : "Change the next game's finishing or board");
	change.onclick = () => {
		choosingNext = !choosingNext;
		renderNext();
	};
	const what = el("span");
	what.append(document.createTextNode("Next game: "), el("b", null, optsWords(n)));
	const line = el("div", "sl-next-line");
	line.append(what, change);
	if (!choosingNext) nextEl.replaceChildren(line);
	else
		nextEl.replaceChildren(
			line,
			choices("Finishing", "finish", FINISH_LABELS, n.finish, (finish) => pickNext({ finish })),
			choices("Board", "board", BOARD_LABELS, n.board, (board) => pickNext({ board })),
		);
	layout();
}

/** For the tests: the view, what is drawn (`shown`, `moves`), whether a move is playing, the board's cell in CSS px. */
arcade.debug = () => ({
	...(view ?? { seats: [], pos: [], winner: null }),
	colors: (view?.seats ?? []).map((_, i) => seatCols[i] ?? i % 8),
	shown: [...shown],
	shownN,
	moves,
	busy: busy(),
	tumbling,
	myTurn: myTurn(),
	cell,
	setupOpen: !setup.hidden,
});
