// stack-up/stack-up.js — Stack Up, alone or as a race. An SDK v2 managed game.
//
// Swipe and every stack of chips slides; two stacks of the same height that
// meet become one stack a chip taller. Alone it is a puzzle with a clock (or
// none). With friends or bots everybody plays the same seed — the k-th stack
// lands the same way on every phone — and the highest score when time runs
// out wins, unless someone builds the target stack first.
//
// The rules are stack-up-rules.js `race()`: the platform runs them on the
// host, sends every phone its view, polls the bots, reports the result and
// draws the end card, and hands the race to the heir if the host leaves. This
// file is the page: the board this phone plays on, which never leaves it —
// only its score and tallest stack do.

const SU = stackUpRules;

// The host's phone's last settings ({ size, length, target }), kept in the
// game's storage on this device: a card's tap goes straight in on them.
let storage = {};
arcade.init.then((m) => {
	if (m?.storage && typeof m.storage === "object") storage = { ...m.storage, ...storage };
});
const rules = SU.race({ host: () => arcade.party?.host ?? null, last: () => storage.settings ?? null });
arcade.managed(rules);

// ------------------------------------------------------------------ chrome
//
// The look (2026-12-12): a felt table in the arcade's own theme, with a
// landing ring per spot, and every stack a tower of poker chips — one chip
// per height, each chip in the colour of the stack it once was, so a tall
// stack shows how it was built. The top chip carries the height on its inlay.

const style = document.createElement("style");
style.textContent = `
	.g-stage { position: absolute; inset: 0; display: flex; flex-direction: column;
		align-items: center; gap: 8px; box-sizing: border-box;
		padding: calc(env(safe-area-inset-top) + 52px) max(12px, env(safe-area-inset-right))
			max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }
	.g-hud { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: center;
		gap: 4px 16px; min-height: 1.5em; font-size: clamp(0.9rem, 3.4vw, 1.15rem); color: var(--accent);
		text-shadow: 0 0 8px var(--accent-glow); text-align: center; font-variant-numeric: tabular-nums; }
	.g-hud .g-muted { color: var(--ink-2); text-shadow: none; }
	.g-hud .g-warn { color: var(--warn); }
	.st { flex: 1 1 auto; min-height: 0; width: 100%; max-width: 560px; display: flex; flex-direction: column;
		align-items: center; gap: 8px; }
	.st-race { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; width: 100%; }
	.st-racer { display: flex; align-items: center; gap: 6px; padding: 3px 8px 3px 4px; border-radius: 999px;
		background: var(--surface); border: 1px solid var(--rule); font-size: 0.78rem; color: var(--ink-2);
		max-width: 48%; font-variant-numeric: tabular-nums; }
	.st-racer.me { border-color: var(--accent); color: var(--ink); }
	.st-racer.stuck { opacity: 0.6; }
	.st-racer .nm { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 7em; }
	.st-racer b { color: var(--ink); font-weight: 600; }
	.st-mini { display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; flex: none;
		background: var(--c); color: var(--ink); font-size: 0.75rem; font-weight: 700;
		box-shadow: inset 0 0 0 3px var(--c), inset 0 0 0 11px var(--surface); }
	.st-wrap { flex: 1 1 auto; min-height: 0; width: 100%; display: grid; place-items: center; }
	/* Over: the board right under the standings, clear of the end card tucked at the bottom. */
	.st.over .st-wrap { place-items: start center; }
	/* Over, the shell's end card can be tucked to the bottom (SEE THE BOARD): its
	   actions take ~270px of a phone (measured at 354x696 and 390x844), so the
	   standings, the next game's choices and the board keep above it
	   (docs/index.md: "its choices above the tucked end card"). With CHANGE
	   open the board steps aside for the choices. */
	.st.over { padding-bottom: 272px; }
	.st.over .st-msg { display: none; }
	.st.choosing .st-wrap, .st.choosing .st-rows, .st.choosing .st-best { display: none; }
	.st-board { position: relative; border-radius: 16px; touch-action: none; user-select: none; -webkit-user-select: none;
		background: radial-gradient(120% 90% at 50% 30%, color-mix(in oklch, var(--accent) 9%, var(--surface)) 0%, var(--surface) 65%, var(--surface-2) 100%);
		border: 1px solid var(--rule); box-shadow: inset 0 2px 14px color-mix(in oklch, var(--bg) 60%, transparent);
		cursor: grab; outline: none; }
	.st-board:focus-visible { box-shadow: 0 0 0 3px var(--accent); }
	.st-spot { position: absolute; border-radius: 50%; border: 2px dashed color-mix(in oklch, var(--rule) 80%, var(--ink-3));
		opacity: 0.55; pointer-events: none; }
	.st-layer { position: absolute; inset: 0; pointer-events: none; }
	.st-tile { position: absolute; left: 0; top: 0; will-change: transform; }
	.st-chip { position: absolute; box-sizing: border-box;
		background:
			linear-gradient(90deg, rgb(0 0 0 / 0.32), transparent 28%, transparent 66%, rgb(0 0 0 / 0.38)),
			repeating-linear-gradient(90deg, var(--c) 0 12%, color-mix(in oklch, var(--c) 40%, white) 12% 16%);
		box-shadow: inset 0 -1px 0 rgb(0 0 0 / 0.35); }
	.st-face { position: absolute; left: 0; top: 0; width: 100%; border-radius: 50%; display: grid; place-items: center;
		background:
			radial-gradient(closest-side, var(--surface) 0 52%, transparent 54%),
			radial-gradient(closest-side, var(--c) 0 70%, transparent 71%),
			repeating-conic-gradient(var(--c) 0 22deg, color-mix(in oklch, var(--c) 40%, white) 22deg 30deg);
		box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.2); }
	.st-face span { font-family: var(--font-display); font-weight: 700; color: var(--ink); line-height: 1;
		font-variant-numeric: tabular-nums; }
	.st-tile.tall .st-face { box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.2), 0 0 12px var(--c); }
	.st-edge { position: absolute; width: 0; height: 0; border: 7px solid transparent; opacity: 0.28; pointer-events: none;
		transition: opacity 0.25s; }
	.st-edge.up { left: 50%; top: 4px; transform: translateX(-50%); border-bottom-color: var(--ink-2); border-top: 0; }
	.st-edge.down { left: 50%; bottom: 4px; transform: translateX(-50%); border-top-color: var(--ink-2); border-bottom: 0; }
	.st-edge.left { top: 50%; left: 4px; transform: translateY(-50%); border-right-color: var(--ink-2); border-left: 0; }
	.st-edge.right { top: 50%; right: 4px; transform: translateY(-50%); border-left-color: var(--ink-2); border-right: 0; }
	.st-edge.lit { opacity: 0.9; transition: none; }
	.st-msg { min-height: 1.3em; font-size: 0.82rem; color: var(--ink-2); text-align: center; }
	.st-msg.big { font-size: 1rem; color: var(--accent); }
	/* The setup, before the first race. */
	.st-setup { display: flex; flex-direction: column; gap: 12px; align-items: center; width: 100%; max-width: 400px;
		margin: auto 0; }
	.st-setup h2 { margin: 0; font-weight: 600; font-size: 1.7rem; letter-spacing: 0.04em; color: var(--ink); }
	.st-hint { font-size: 0.8rem; color: var(--ink-2); text-align: center; line-height: 1.45; max-width: 30em; }
	.st-opt { display: flex; flex-direction: column; gap: 4px; width: 100%; }
	.st-opt > span { font-size: 0.75rem; color: var(--ink-2); letter-spacing: 0.08em; }
	.st-opt > div { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 6px; }
	.st-opt button { min-height: 44px; border-radius: 8px; border: 2px solid var(--rule); background: var(--surface);
		color: var(--ink); font: inherit; font-size: 0.85rem; cursor: pointer; padding: 0 4px; }
	.st-opt button[aria-pressed="true"] { border-color: var(--accent); color: var(--accent); }
	.st-opt button small { display: block; font-size: 0.75rem; color: var(--ink-3); }
	.st-go { display: flex; flex-direction: column; gap: 8px; width: 100%; }
	.st-go .neon-btn { min-height: 48px; width: 100%; }
	/* The end: the standings, and the next game (the host's). */
	.st-end { display: flex; flex-direction: column; gap: 6px; align-items: center; width: 100%; font-size: 0.85rem; color: var(--ink-2); }
	.st-end h3 { margin: 0; font-size: 1.15rem; color: var(--accent); letter-spacing: 0.04em; }
	.st-rows { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 12px; }
	.st-rows span b { color: var(--ink); font-weight: 600; }
	.st-rows.many { font-size: 0.78rem; gap: 2px 10px; }
	.st-next { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%; max-width: 400px; }
	.st-next-line { display: flex; align-items: center; justify-content: center; gap: 4px 10px; flex-wrap: wrap; text-align: center; }
	.st-next-line b { color: var(--ink); font-weight: 600; }
	.st-next .neon-btn { min-height: 44px; min-width: 44px; padding: 8px 14px; font-size: 0.85rem; }
	/* The next game's choices, one line each: the label beside its buttons. */
	.st-next .st-opt { flex-direction: row; align-items: center; gap: 6px; }
	.st-next .st-opt > span { flex: none; width: 4.6em; text-align: left; }
	.st-next .st-opt > div { flex: 1 1 auto; }
	.st-next .st-opt button { font-size: 0.78rem; line-height: 1.1; padding: 2px 3px; }
`;
document.head.append(style);

const el = (tag, className, text) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text != null) node.textContent = text;
	return node;
};

const stage = el("div", "g-stage");
const hud = el("div", "g-hud");
hud.setAttribute("role", "status");
hud.setAttribute("aria-live", "polite");
const wrap = el("div", "st");
stage.append(hud, wrap);
document.body.append(stage);

/** The status line: text nodes updated in place, so a screen reader is not interrupted. */
const hudCells = new Map();
function setHud(parts) {
	const seen = new Set();
	for (const part of parts) {
		seen.add(part.key);
		let node = hudCells.get(part.key);
		if (!node) {
			node = el("span");
			hudCells.set(part.key, node);
			hud.append(node);
		}
		if (node.textContent !== String(part.text)) node.textContent = String(part.text);
		if (node.className !== (part.className ?? "")) node.className = part.className ?? "";
	}
	for (const [key, node] of hudCells) {
		if (seen.has(key)) continue;
		node.remove();
		hudCells.delete(key);
	}
}

/** Each height's colour: the theme's eight, in an order where neighbours differ. */
const ORDER = [3, 5, 2, 6, 1, 4, 7, 8];
const colourOf = (h) => `var(--p${ORDER[(h - 1) % ORDER.length]})`;
const fmt = (n) => (n ?? 0).toLocaleString("en-US");

// ------------------------------------------------------------------ state
//
// `state` is this phone's view of the race; `game` is this phone's own board.

let state = { match: 0, phase: "setup", size: 4, length: "3", target: 9, daily: null, seed: null, players: [], left: {}, progress: {}, winner: null, end: null, ms: 0, elapsed: null };
let game = null; // stack-up-rules.js newGame(), plus { match }
let ids = []; // a tile id per spot, for the chips' wobble (0: empty)
let nextId = 1;
let raceStart = 0; // performance.now() when this phone's race clock started
let clockMatch = 0;
let finishedMatch = 0;
let best = {}; // "4" | "5" → { score, stack }
let timeupTimer = 0;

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
const playing = () => state.players.includes(me()) && !state.left?.[me()];
const timeLeft = () => (state.ms ? state.ms - (performance.now() - raceStart) : Infinity);
const canSwipe = () => !!game && state.phase === "play" && playing() && game.match === state.match && !game.stuck && timeLeft() > 0;

// --------------------------------------------------------------- the board

let board = null; // the .st-board element
let layer = null;
let geo = null; // { side, gap, cell }
let edges = {};
let msg = null;
let raceBox = null;
let endBox = null;
let animUntil = 0;
/** Sizes the board whenever its room changes (the end panel coming and going, a rotation). */
const sizer = typeof ResizeObserver === "function" ? new ResizeObserver(() => layout()) : null;

function openGame() {
	const saved = store.get("current");
	// Only this race's board: today's race played again the same day is another race on the same seed.
	const resume = saved?.seed === state.seed && saved?.race === state.race && saved?.size === state.size && Array.isArray(saved.board) && saved.board.length === state.size ** 2;
	game = resume
		? { ...SU.newGame(state.seed, state.size), board: saved.board.slice(), k: saved.k, score: saved.score, moves: saved.moves, best: saved.best, stuck: !!saved.stuck }
		: SU.newGame(state.seed, state.size);
	game.match = state.match;
	ids = game.board.map((h) => (h ? nextId++ : 0));
	report();
}

function save() {
	if (!game) return;
	const { seed, size, board: b, k, score, moves, best: top, stuck } = game;
	store.set("current", { seed, race: state.race, size, board: b, k, score, moves, best: top, stuck });
}

/** Tell the host how I am doing: score, tallest stack, swipes, stuck. */
function report() {
	if (!game || !playing() || state.phase !== "play" || game.match !== state.match) return;
	arcade.act({ progress: { match: state.match, score: game.score, best: game.best, moves: game.moves, stuck: game.stuck } });
}

/** Where spot i's tile sits (its top-left), in the board's pixels. */
const spotXY = (i) => {
	const n = state.size;
	return [geo.gap + (i % n) * (geo.cell + geo.gap), geo.gap + Math.floor(i / n) * (geo.cell + geo.gap)];
};
const at = (i, extra = "") => {
	const [x, y] = spotXY(i);
	return `translate(${x}px, ${y}px)${extra}`;
};

/** A little sideways wobble per chip, the same for a stack every time it is drawn. */
const wobble = (id, j) => {
	let h = Math.imul(id * 2654435761 + j * 40503, 2246822519) >>> 0;
	h ^= h >>> 13;
	return ((h % 1000) / 1000 - 0.5) * 2;
};

/** The number on a stack's top chip, in px, in a cell of `cell` px (tileEl's chip face). */
const labelPx = (cell) => Math.round(cell * 0.8 * 0.46 * 0.56);

/** A stack of `height` chips, as a tile element. */
function tileEl(height, id) {
	const c = geo.cell;
	const w = c * 0.8;
	const fh = w * 0.46;
	const base = c * 0.08;
	const t = Math.max(1.6, Math.min(c * 0.11, (c * 0.9 - base - fh) / height));
	const tile = el("div", "st-tile" + (height >= 9 ? " tall" : ""));
	tile.style.width = tile.style.height = `${c}px`;
	for (let j = 0; j < height; j++) {
		const chip = el("div", "st-chip");
		const top = j === height - 1;
		chip.style.setProperty("--c", colourOf(j + 1));
		chip.style.width = `${w}px`;
		chip.style.height = `${fh + t}px`;
		chip.style.left = `${(c - w) / 2 + wobble(id, j) * c * 0.018}px`;
		chip.style.bottom = `${base + j * t}px`;
		chip.style.borderRadius = `${w / 2}px / ${fh / 2}px`;
		if (top) {
			const face = el("div", "st-face");
			face.style.height = `${fh}px`;
			const n = el("span", null, String(height));
			n.style.fontSize = `${labelPx(c)}px`;
			face.append(n);
			chip.append(face);
		}
		tile.append(chip);
	}
	tile.setAttribute("aria-hidden", "true");
	return tile;
}

/** The board as it stands, no motion. */
function drawStatic() {
	if (!layer || !geo) return;
	layer.replaceChildren();
	if (!game) return;
	game.board.forEach((h, i) => {
		if (!h) return;
		const t = tileEl(h, ids[i] || (ids[i] = nextId++));
		t.style.transform = at(i);
		layer.append(t);
	});
	board.setAttribute("aria-label", describe());
}

function describe() {
	if (!game) return "The board";
	const n = state.size;
	const rows = [];
	for (let r = 0; r < n; r++) rows.push(game.board.slice(r * n, r * n + n).map((h) => h || "empty").join(", "));
	return `Board, ${n} by ${n}. Swipe, use the arrow keys, or tap near an edge. ${rows.map((t, r) => `Row ${r + 1}: ${t}.`).join(" ")}`;
}

/** Size the board to the room it has: square, as large as fits. */
function layout() {
	if (!board) return;
	const box = board.parentElement.getBoundingClientRect();
	if (!box.width || !box.height) return; // stepped aside (CHANGE open)
	// Over, the board takes what room the standings leave above the tucked end
	// card, and steps aside when its stacks' numbers would read under 12px
	// (Lokesh, 2026-12-12: a small phone's end showed them at 8px); the
	// standings and the next game's choices stay.
	const room = Math.floor(Math.min(box.width, box.height, 560));
	const over = state.phase === "over";
	const side = over ? room : Math.max(200, room);
	const n = state.size;
	const gap = Math.round(side * (n === 4 ? 0.028 : 0.022));
	const cell = (side - gap * (n + 1)) / n;
	board.hidden = over && labelPx(cell) < 12;
	if (board.hidden) return;
	const changed = !geo || geo.side !== side || geo.n !== n;
	geo = { side, gap, cell, n };
	board.style.width = board.style.height = `${side}px`;
	if (!changed) return;
	for (const s of board.querySelectorAll(".st-spot")) s.remove();
	for (let i = 0; i < n * n; i++) {
		const spot = el("div", "st-spot");
		const [x, y] = spotXY(i);
		const w = cell * 0.8;
		const fh = w * 0.46;
		spot.style.width = `${w}px`;
		spot.style.height = `${fh}px`;
		spot.style.left = `${x + (cell - w) / 2}px`;
		spot.style.top = `${y + cell - cell * 0.08 - fh}px`;
		board.insertBefore(spot, layer);
	}
	drawStatic();
}

// ------------------------------------------------------------------ a swipe
//
// Lokesh, 2026-12-06: "make all interactions feel real". A swipe slides the
// stacks as far as the finger flung them: a quick flick slides fast, a slow
// push slower, and no two slides take quite the same time. Stacks that meet
// drop one onto the other and the new top chip pops; the next stack falls
// onto its spot with a small tilt. Tap and keys do the same, at a middling
// pace; prefers-reduced-motion draws each board at once.

function swipe(dir, speed = 1) {
	if (!canSwipe()) return;
	const before = game;
	const beforeIds = ids;
	const out = SU.play(before, dir);
	flashEdge(dir);
	if (!out) {
		// Nothing moves that way: a small bump, so the swipe was felt.
		feel.tap();
		if (!feel.reduced() && board) board.animate([{ transform: "none" }, { transform: nudge(dir, 4) }, { transform: "none" }], { duration: 160, easing: "ease-out" });
		return;
	}
	game = { ...out.game, match: before.match };
	// The tiles' ids follow the steps: a slid stack keeps its id, a merged one gets a new one.
	const nextIds = Array(game.board.length).fill(0);
	for (const st of out.slide.steps) if (!st.merged) nextIds[st.to] = beforeIds[st.from];
	for (const m of out.slide.merges) nextIds[m.at] = nextId++;
	if (out.spawn) nextIds[out.spawn.at] = nextId++;
	ids = nextIds;
	save();
	report();
	animate(out, beforeIds, speed);
	afterSwipe(out);
	render();
}

const nudge = (dir, px) => ({ up: `translateY(${-px}px)`, down: `translateY(${px}px)`, left: `translateX(${-px}px)`, right: `translateX(${px}px)` })[dir];

function animate(out, beforeIds, speed) {
	if (!layer || !geo) return;
	if (feel.reduced()) {
		drawStatic();
		animUntil = 0;
		return;
	}
	layer.replaceChildren();
	const n = state.size;
	const dist = (a, b) => Math.abs((a % n) - (b % n)) + Math.abs(Math.floor(a / n) - Math.floor(b / n));
	// One feel for the whole swipe: how long a spot takes and how much it overshoots.
	const perSpot = (34 + Math.random() * 14) / speed;
	const over = 1.04 + Math.random() * 0.1;
	let longest = 0;
	for (const st of out.slide.steps) {
		const d = dist(st.from, st.to);
		const ms = d ? Math.round(70 + d * perSpot * (0.9 + Math.random() * 0.2)) : 0;
		longest = Math.max(longest, ms);
		const tile = tileEl(st.height, beforeIds[st.from] || nextId++);
		tile.style.transform = at(st.to);
		layer.append(tile);
		if (ms) tile.animate([{ transform: at(st.from) }, { transform: at(st.to) }], { duration: ms, easing: `cubic-bezier(0.25, 0.8, 0.3, ${over.toFixed(2)})` });
		// A stack that merges is gone once the one on top has landed.
		if (st.merged) setTimeout(() => tile.remove(), ms + 10);
	}
	const land = longest + 10;
	for (const m of out.slide.merges) {
		const tile = tileEl(m.height, ids[m.at]);
		const tilt = (Math.random() * 8 - 4).toFixed(1);
		const squash = (0.86 + Math.random() * 0.06).toFixed(2);
		tile.style.transform = at(m.at);
		tile.style.transformOrigin = "50% 92%";
		layer.append(tile);
		tile.animate(
			[
				{ transform: at(m.at), opacity: 0 },
				{ transform: at(m.at, ` translateY(-6%) scale(1.08, 1.12) rotate(${tilt}deg)`), opacity: 1, offset: 0.01 },
				{ transform: at(m.at, ` scale(1.06, ${squash})`), offset: 0.45 },
				{ transform: at(m.at, " scale(0.98, 1.03)"), offset: 0.75 },
				{ transform: at(m.at) },
			],
			{ duration: 260 + Math.round(Math.random() * 60), delay: land, fill: "backwards", easing: "ease-out" },
		);
	}
	if (out.spawn) {
		const s = out.spawn;
		const tile = tileEl(s.height, ids[s.at]);
		const from = (12 + Math.random() * 14).toFixed(0);
		const tilt = (Math.random() * 16 - 8).toFixed(1);
		tile.style.transform = at(s.at);
		tile.style.transformOrigin = "50% 92%";
		layer.append(tile);
		tile.animate(
			[
				{ transform: at(s.at, ` translateY(-${from}%) rotate(${tilt}deg) scale(0.9)`), opacity: 0 },
				{ transform: at(s.at, ` translateY(2%) scale(1.04, 0.94)`), opacity: 1, offset: 0.7 },
				{ transform: at(s.at) },
			],
			{ duration: 200 + Math.round(Math.random() * 60), delay: land + 40, fill: "backwards", easing: "cubic-bezier(0.3, 0, 0.6, 1)" },
		);
	}
	animUntil = performance.now() + land + 340;
	// The sounds land with the chips.
	const merges = out.slide.merges;
	setTimeout(() => {
		if (merges.length) {
			const top = Math.max(...merges.map((m) => m.height));
			feel.place(Math.min(1, 0.5 + top * 0.06));
			if (top >= 6) feel.pop(Math.min(1, 0.3 + (top - 6) * 0.15));
			feel.buzz(Math.min(30, 6 + top * 2));
		} else feel.tap();
	}, land);
	board.setAttribute("aria-label", describe());
}

/** After a swipe: the target, stuck, the end. */
function afterSwipe(out) {
	const top = Math.max(0, ...out.slide.merges.map((m) => m.height));
	if (state.target && top >= state.target) setTimeout(() => feel.win(), 200);
	if (game.stuck) {
		// The stuck board stays saved until the race ends (finish): a reload shows it, never a fresh one.
		setTimeout(() => {
			feel.crash();
			feel.buzz(40);
		}, 250);
	}
}

function flashEdge(dir) {
	const e = edges[dir];
	if (!e) return;
	e.classList.add("lit");
	setTimeout(() => e.classList.remove("lit"), 120);
}

// The finger: a drag that travels far enough is a swipe at once (no waiting
// for the lift); a touch that barely moves is a tap, which slides toward the
// edge it was nearest.
let press = null;
function onDown(e) {
	if (e.button > 0 || !board) return;
	press = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), done: false };
	try {
		board.setPointerCapture(e.pointerId);
	} catch {}
	e.preventDefault();
}
function onMove(e) {
	if (!press || e.pointerId !== press.id || press.done) return;
	const dx = e.clientX - press.x;
	const dy = e.clientY - press.y;
	const d = Math.hypot(dx, dy);
	if (d < 26) return;
	press.done = true;
	const v = d / Math.max(16, performance.now() - press.t); // px per ms
	swipe(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up", Math.max(0.75, Math.min(1.6, v * 1.4)));
}
function onUp(e) {
	if (!press || e.pointerId !== press.id) return;
	const p = press;
	press = null;
	if (p.done || e.type === "pointercancel") return;
	if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 12) return;
	const b = board.getBoundingClientRect();
	const dx = e.clientX - (b.left + b.width / 2);
	const dy = e.clientY - (b.top + b.height / 2);
	swipe(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up", 0.9);
}

// ------------------------------------------------------------------ the screens

function buildPlay() {
	wrap.replaceChildren();
	raceBox = el("div", "st-race");
	endBox = el("div", "st-end");
	endBox.hidden = true;
	const holder = el("div", "st-wrap");
	board = el("div", "st-board");
	board.tabIndex = 0;
	board.setAttribute("role", "application");
	layer = el("div", "st-layer");
	board.append(layer);
	edges = {};
	for (const d of SU.DIRS) {
		edges[d] = el("div", `st-edge ${d}`);
		board.append(edges[d]);
	}
	board.addEventListener("pointerdown", onDown);
	board.addEventListener("pointermove", onMove);
	board.addEventListener("pointerup", onUp);
	board.addEventListener("pointercancel", onUp);
	holder.append(board);
	sizer?.disconnect();
	sizer?.observe(holder);
	msg = el("div", "st-msg");
	wrap.append(endBox, raceBox, holder, msg);
	geo = null;
	requestAnimationFrame(layout);
}

function optionRow(label, items, current, pick, short = label) {
	const opt = el("div", "st-opt");
	opt.setAttribute("role", "group");
	opt.setAttribute("aria-label", label);
	const row = el("div");
	for (const [value, text, small] of items) {
		const b = el("button", null, text);
		b.type = "button";
		if (small) b.append(el("small", null, small));
		b.setAttribute("aria-pressed", String(value === current));
		b.dataset.value = String(value);
		b.addEventListener("click", () => pick(value));
		row.append(b);
	}
	opt.append(el("span", null, short.toUpperCase()), row);
	return opt;
}
const SIZE_ITEMS = () => SU.SIZES.map((n) => [n, `${n} × ${n}`, best[n]?.score ? `best ${fmt(best[n].score)}` : null]);
const LENGTH_ITEMS = [["3", "3 MIN"], ["5", "5 MIN"], ["stuck", "UNTIL STUCK"]];
const TARGET_ITEMS = SU.TARGETS.map((t) => [t, t ? String(t) : "NONE"]);

function renderSetup() {
	board = null;
	layer = null;
	wrap.classList.remove("over", "choosing");
	wrap.replaceChildren();
	const box = el("div", "st-setup");
	box.append(el("h2", null, "Stack Up"));
	const many = state.players.length > 1;
	box.append(el("div", "st-hint", "Swipe and every stack slides. Two stacks the same height make one a chip taller."));
	if (!isHost()) {
		box.append(el("div", "st-hint", "The host is setting up the race. Everybody gets the same chips; the highest score wins."));
		box.append(el("div", "st-hint", `${state.size} × ${state.size} · ${SU.lengthLabel(state.length)} · ${SU.targetLabel(state.target)}`));
		wrap.append(box);
		return;
	}
	box.append(el("div", "st-hint", many
		? "Everybody gets the same chips in the same order. Highest score when time runs out wins, or build the target stack first."
		: "Build as high a score as you can before the time runs out, or build the target stack."));
	const set = (patch) => {
		arcade.act({ set: patch });
		store.set("settings", SU.settingsOf({ ...state, ...patch }));
	};
	box.append(optionRow("Board", SIZE_ITEMS(), state.size, (size) => set({ size })));
	box.append(optionRow("Race", LENGTH_ITEMS, state.length, (length) => set({ length })));
	box.append(optionRow("Target stack", TARGET_ITEMS, state.target, (target) => set({ target })));
	const go = el("div", "st-go");
	const fresh = el("button", "neon-btn", "NEW RACE");
	fresh.type = "button";
	fresh.addEventListener("click", () => arcade.act({ start: "new" }));
	const daily = el("button", "neon-btn neon-btn--accent", "TODAY'S RACE");
	daily.type = "button";
	daily.addEventListener("click", () => arcade.act({ start: "daily" }));
	go.append(fresh, daily);
	box.append(go);
	wrap.append(box);
}

function renderRace() {
	raceBox.replaceChildren();
	const all = state.players.filter((id) => !state.left?.[id]);
	raceBox.hidden = all.length < 2 || state.phase === "over";
	if (raceBox.hidden) return;
	const self = me();
	for (const id of [self, ...all.filter((x) => x !== self)]) {
		if (!all.includes(id)) continue;
		const p = state.progress[id] ?? {};
		const r = el("div", "st-racer" + (id === self ? " me" : "") + (p.stuck ? " stuck" : ""));
		const mini = el("span", "st-mini", String(p.best || 1));
		mini.style.setProperty("--c", colourOf(p.best || 1));
		r.append(mini, el("span", "nm", id === self ? "You" : nameOf(id)), el("b", null, fmt(p.score)));
		if (p.stuck) r.append(el("span", null, "stuck"));
		r.setAttribute("aria-label", `${id === self ? "You" : nameOf(id)}: ${p.score ?? 0} points, tallest stack ${p.best ?? 0}${p.stuck ? ", stuck" : ""}`);
		raceBox.append(r);
	}
}

function renderMsg() {
	if (!msg) return;
	let text = "";
	let big = false;
	if (!playing()) text = state.phase === "play" ? "Watching the race." : "";
	else if (state.phase === "play" && game) {
		if (game.stuck) {
			text = state.players.length > 1 ? "No moves left. The race goes on — your score stands." : "No moves left.";
			big = true;
		} else if (timeLeft() <= 0) {
			text = "Time!";
			big = true;
		} else if (state.hurry) text = "";
		else if (game.moves === 0) text = "Swipe the board, use the arrow keys, or tap near an edge.";
		else if (state.target) text = `Build a stack of ${state.target} to win.`;
	}
	if (msg.textContent !== text) msg.textContent = text;
	msg.classList.toggle("big", big);
}

function renderEnd() {
	if (state.phase !== "over") {
		endBox.hidden = true;
		wrap.classList.remove("choosing");
		return;
	}
	endBox.hidden = false;
	wrap.classList.toggle("choosing", choosingNext && isHost());
	const self = me();
	// As the rules rank it: those who left last; alone is one seat from the start.
	const gone = state.players.filter((id) => state.left?.[id]);
	const all = state.players.filter((id) => !state.left?.[id]);
	const ranking = [...SU.standings(all, state.progress, state.winner), ...(gone.length ? [gone] : [])];
	const solo = state.players.length === 1;
	const mine = state.progress[self] ?? {};
	const winnerName = state.winner === self ? "You" : nameOf(state.winner);
	const why = state.end === "target" ? `${winnerName === "You" ? "You" : winnerName} built a stack of ${state.target}` : state.end === "time" ? "Time's up" : state.end === "called" ? "Race called" : "No moves left";
	const title = solo ? (state.winner ? `Stack of ${state.target}!` : `${why} · ${fmt(mine.score)} points`) : state.winner ? `${why}!` : ranking[0]?.includes(self) ? `${why} — you win!` : `${why} — ${nameOf(ranking[0]?.[0])} wins`;
	const nodes = [el("h3", null, title)];
	if (!solo) {
		const rows = el("div", state.players.length > 4 ? "st-rows many" : "st-rows");
		ranking.forEach((slot, place) => {
			for (const id of slot) {
				const s = el("span");
				s.append(document.createTextNode(`${place + 1}. ${id === self ? "You" : nameOf(id)} `), el("b", null, fmt(state.progress[id]?.score)), document.createTextNode(` · stack ${state.progress[id]?.best ?? 0}${state.left?.[id] ? " · left" : ""}`));
				rows.append(s);
			}
		});
		nodes.push(rows);
	}
	const b = best[state.size];
	nodes.push(el("div", "st-best", `${state.size} × ${state.size}${state.daily ? " · today's race" : ""}${b ? ` · your best ${fmt(b.score)}, a stack of ${b.stack}` : ""}`));
	const next = renderNext();
	if (next) nodes.push(next);
	endBox.replaceChildren(...nodes);
}

// Lokesh, 2026-11-23 (memory setup-only-first-time): the setup only before
// the first race; at the end the host's phone says what PLAY AGAIN will start
// and CHANGE picks it. The pick goes to the host's own rules (the platform
// takes no moves after the end; the host's rules are the live ones) and to
// the settings kept on this device, so a card's tap starts on them too.
let choosingNext = false;
function renderNext() {
	if (state.phase !== "over" || !isHost()) return null;
	let n;
	try {
		n = rules.nextGame();
	} catch {
		return null;
	}
	const box = el("div", "st-next");
	const line = el("div", "st-next-line");
	const what = el("span");
	what.append(document.createTextNode("Next game: "), el("b", null, `${n.size} × ${n.size} · ${SU.lengthLabel(n.length)} · ${SU.targetLabel(n.target)}${n.daily ? " · today's" : ""}`));
	const change = el("button", "neon-btn st-next-change", choosingNext ? "DONE" : "CHANGE");
	change.type = "button";
	change.setAttribute("aria-label", choosingNext ? "Done choosing the next game" : "Change the next game's settings");
	change.addEventListener("click", () => {
		choosingNext = !choosingNext;
		renderEnd();
	});
	line.append(what, change);
	box.append(line);
	if (choosingNext) {
		const pick = (patch) => {
			if (rules.setNext(patch) !== undefined) return;
			store.set("settings", SU.settingsOf(rules.nextGame()));
			renderEnd();
		};
		box.append(optionRow("Board", SIZE_ITEMS(), n.size, (size) => pick({ size })));
		box.append(optionRow("Race", LENGTH_ITEMS, n.length, (length) => pick({ length })));
		box.append(optionRow("Target stack", TARGET_ITEMS, n.target, (target) => pick({ target }), "Target"));
		box.append(optionRow("Chips", [[false, "NEW"], [true, "TODAY'S"]], n.daily, (daily) => pick({ daily })));
	}
	return box;
}

function renderHud() {
	if (state.phase === "setup") return setHud([{ key: "s", text: isHost() ? "Set up the race" : "Waiting for the host", className: "g-muted" }]);
	const parts = [];
	if (game && playing()) {
		parts.push({ key: "p", text: `${fmt(game.score)} points` });
		parts.push({ key: "b", text: `stack ${game.best}`, className: "g-muted" });
	}
	if (state.phase === "play" && state.ms) {
		const left = timeLeft();
		parts.push({ key: "t", text: SU.clock(Math.max(0, left)), className: left < 15_000 ? "g-warn" : "g-muted" });
	} else if (state.phase === "play") parts.push({ key: "t", text: "until stuck", className: "g-muted" });
	setHud(parts);
}

function render() {
	if (!arcade.party) return;
	if (state.phase === "setup") {
		renderSetup();
	} else {
		if (!board) buildPlay();
		wrap.classList.toggle("over", state.phase === "over");
		renderRace();
		renderEnd();
		renderMsg();
	}
	renderHud();
}

// ------------------------------------------------------------------ the end

function finish() {
	if (finishedMatch === state.match) return;
	finishedMatch = state.match;
	choosingNext = false;
	clearInterval(timeupTimer);
	timeupTimer = 0;
	const p = state.progress[me()];
	if (playing() && p) {
		const b = best[state.size] ?? { score: 0, stack: 0 };
		if (p.score > b.score || p.best > b.stack) {
			best = { ...best, [state.size]: { score: Math.max(b.score, p.score), stack: Math.max(b.stack, p.best) } };
			store.set("best", best);
		}
	}
	store.set("current", null);
	if (state.winner === me()) feel.win();
}

/** The phone's clock ran out: say so until the host agrees (its clock decides). */
function timeUp() {
	if (timeupTimer || state.phase !== "play" || !state.ms) return;
	const match = state.match;
	const send = () => {
		if (state.phase !== "play" || state.match !== match) {
			clearInterval(timeupTimer);
			timeupTimer = 0;
			return;
		}
		arcade.act({ timeup: match });
	};
	send();
	timeupTimer = setInterval(send, 1000);
	feel.boom();
	feel.buzz(30);
}

// ----------------------------------------------------------------------- boot

/** Whatever just changed in `state`, catch the board and the screen up. */
function onState() {
	if (state.phase === "setup") {
		game = null;
		board = null;
	} else if (state.seed != null && playing() && game?.match !== state.match) {
		openGame();
		geo = null; // a new board: drawn afresh once the screen around it is (below)
	}
	if (state.phase === "play") {
		// The race clock: from the host's, as this view says it, once per race.
		const start = performance.now() - (state.elapsed ?? 0);
		if (clockMatch !== state.match || Math.abs(start - raceStart) > 1500) raceStart = start;
		clockMatch = state.match;
		if (state.ms && isHost()) {
			const settings = { size: state.size, length: state.length, target: state.target };
			if (JSON.stringify(settings) !== JSON.stringify(store.get("settings"))) store.set("settings", settings);
		}
	}
	if (state.phase === "over") finish();
	render();
	if (board && !geo) layout();
}

arcade.on("view", ({ state: next }) => {
	const was = state;
	state = next;
	if (was.size !== next.size) geo = null;
	onState();
	// The end card waits for this phone's last slide to land.
	const wait = animUntil - performance.now();
	if (wait > 0) setTimeout(() => arcade.idle?.(), wait);
	else arcade.idle?.();
});
arcade.on("roster", () => render());

addEventListener("keydown", (e) => {
	const dir = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right", W: "up", S: "down", A: "left", D: "right" }[e.key];
	if (!dir || state.phase !== "play" || e.altKey || e.ctrlKey || e.metaKey) return;
	e.preventDefault();
	if (!e.repeat) swipe(dir, 1);
});
addEventListener("resize", () => layout());

setInterval(() => {
	if (state.phase !== "play") return;
	renderHud();
	if (state.ms && timeLeft() <= 0 && playing()) {
		timeUp();
		renderMsg();
	}
}, 250);

arcade.init.then((init) => {
	storage = { ...(init?.storage ?? {}), ...storage };
	best = store.get("best") ?? {};
	render();
});

/** For the tests: the race as this phone sees it, and its own board. */
arcade.debug = () => ({
	phase: state.phase,
	match: state.match,
	size: state.size,
	length: state.length,
	target: state.target,
	daily: state.daily,
	seed: state.seed,
	progress: JSON.parse(JSON.stringify(state.progress)),
	winner: state.winner,
	end: state.end,
	board: game ? game.board.slice() : null,
	score: game?.score ?? null,
	best: game?.best ?? null,
	moves: game?.moves ?? null,
	stuck: game?.stuck ?? null,
	left: state.ms ? Math.round(timeLeft()) : null,
	geo: geo ? { ...geo } : null,
});
