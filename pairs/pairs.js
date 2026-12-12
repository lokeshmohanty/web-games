// pairs/pairs.js — Pairs, a memory game on one shared board. An SDK v2 managed game.
//
// Everybody plays the one board, in turn. On your turn you turn over two
// cards: a pair is yours and you go again; a miss is shown to everybody, the
// cards go back face down, and the turn passes. Most pairs wins.
//
// The rules are pairs-rules.js `game()`: the platform runs them on the host,
// sends every phone its view (only the faces that are up), polls the bots,
// reports the result and draws the end card, and hands the game to the heir
// if the host leaves. This file is the page: the board, the turning cards,
// the players' strip, the setup the first time and the next game at the end.

const PR = pairsRules;

// The host's phone's last settings ({ grid, deck, level }), kept in the
// game's storage on this device: a card's tap goes straight in on them.
let storage = {};
arcade.init.then((m) => {
	if (m?.storage && typeof m.storage === "object") storage = { ...m.storage, ...storage };
});
const rules = PR.game({ host: () => arcade.party?.host ?? null, last: () => storage.settings ?? null });
arcade.managed(rules);

// ------------------------------------------------------------------ the decks
//
// Its own look (2026-12-12): cards with a woven back in the theme's accent and
// two linked rings on it; animals, food or drawn shapes on the face. The shapes
// are told apart by their outline, never by colour alone.

const DECK = {
	animals: [
		["🦊", "fox"], ["🐙", "octopus"], ["🦉", "owl"], ["🐢", "turtle"], ["🦋", "butterfly"], ["🐝", "bee"],
		["🐳", "whale"], ["🦔", "hedgehog"], ["🐸", "frog"], ["🦀", "crab"], ["🐧", "penguin"], ["🦒", "giraffe"],
		["🐌", "snail"], ["🦜", "parrot"], ["🐞", "ladybird"], ["🦩", "flamingo"], ["🐨", "koala"], ["🦓", "zebra"],
	],
	food: [
		["🍋", "lemon"], ["🍉", "watermelon"], ["🍇", "grapes"], ["🍓", "strawberry"], ["🍒", "cherries"], ["🍑", "peach"],
		["🥝", "kiwi"], ["🥥", "coconut"], ["🥕", "carrot"], ["🌽", "corn"], ["🍄", "mushroom"], ["🥨", "pretzel"],
		["🧀", "cheese"], ["🍩", "doughnut"], ["🍪", "cookie"], ["🍰", "cake"], ["🍕", "pizza"], ["🌮", "taco"],
	],
};
const points = (n, r1, r2, rot = -90) =>
	Array.from({ length: n * (r2 ? 2 : 1) }, (_, k) => {
		const r = r2 && k % 2 ? r2 : r1;
		const a = ((rot + (k * 360) / (n * (r2 ? 2 : 1))) * Math.PI) / 180;
		return `${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`;
	}).join(" ");
const SHAPES = [
	["circle", '<circle cx="50" cy="50" r="36"/>'],
	["square", '<rect x="16" y="16" width="68" height="68" rx="6"/>'],
	["triangle", '<polygon points="50,10 90,84 10,84"/>'],
	["diamond", '<polygon points="50,6 90,50 50,94 10,50"/>'],
	["star", `<polygon points="${points(5, 44, 19)}"/>`],
	["hexagon", `<polygon points="${points(6, 42, 0, 0)}"/>`],
	["heart", '<path d="M50 88C22 66 8 50 14 32C20 14 44 12 50 30C56 12 80 14 86 32C92 50 78 66 50 88Z"/>'],
	["plus", '<polygon points="38,10 62,10 62,38 90,38 90,62 62,62 62,90 38,90 38,62 10,62 10,38 38,38"/>'],
	["ring", '<circle cx="50" cy="50" r="30" fill="none" stroke="currentColor" stroke-width="15"/>'],
	["moon", '<path d="M64 10A41 41 0 1 0 64 90A33 33 0 1 1 64 10Z"/>'],
	["drop", '<path d="M50 6C50 6 18 46 18 63A32 32 0 0 0 82 63C82 46 50 6 50 6Z"/>'],
	["cross", '<polygon points="38,10 62,10 62,38 90,38 90,62 62,62 62,90 38,90 38,62 10,62 10,38 38,38" transform="rotate(45 50 50)"/>'],
	["arrow", '<polygon points="50,6 90,48 64,48 64,94 36,94 36,48 10,48"/>'],
	["dome", '<path d="M8 70A42 42 0 0 1 92 70Z"/>'],
	["sparkle", `<polygon points="${points(4, 46, 11)}"/>`],
	["bolt", '<polygon points="60,4 16,56 46,56 36,96 84,40 54,40"/>'],
	["three dots", '<circle cx="50" cy="26" r="17"/><circle cx="26" cy="70" r="17"/><circle cx="74" cy="70" r="17"/>'],
	["three bars", '<rect x="12" y="16" width="76" height="16" rx="4"/><rect x="12" y="42" width="76" height="16" rx="4"/><rect x="12" y="68" width="76" height="16" rx="4"/>'],
];
const symbolName = (deck, v) => (deck === "shapes" ? SHAPES[v]?.[0] : DECK[deck]?.[v]?.[1]) ?? "a card";
/** A face's content: the emoji, or the shape in one of the theme's eight colours. */
function faceOf(deck, v) {
	const g = document.createElement("span");
	g.className = "pa-g";
	if (deck === "shapes") {
		g.classList.add("shape");
		g.style.color = `var(--p${(v % 8) + 1})`;
		g.innerHTML = `<svg viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">${SHAPES[v]?.[1] ?? ""}</svg>`;
	} else g.textContent = DECK[deck]?.[v]?.[0] ?? "?";
	return g;
}

// ------------------------------------------------------------------ chrome

const style = document.createElement("style");
style.textContent = `
	.g-stage { position: absolute; inset: 0; display: flex; flex-direction: column;
		align-items: center; gap: 8px; box-sizing: border-box;
		padding: calc(env(safe-area-inset-top) + 52px) max(12px, env(safe-area-inset-right))
			max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }
	.g-hud { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: center;
		gap: 4px 14px; min-height: 1.5em; font-size: clamp(0.9rem, 3.4vw, 1.15rem); color: var(--accent);
		text-shadow: 0 0 8px var(--accent-glow); text-align: center; }
	.g-hud .g-muted { color: var(--ink-2); text-shadow: none; }
	.g-hud .g-seat { color: var(--ink); text-shadow: none; text-decoration: underline 3px var(--c); text-underline-offset: 4px; }
	.pa { flex: 1 1 auto; min-height: 0; width: 100%; max-width: 560px; display: flex; flex-direction: column;
		align-items: center; gap: 8px; }
	/* The players: who is on turn, and everybody's pairs. */
	.pa-strip { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; width: 100%; }
	.pa-strip[hidden] { display: none; }
	.pa-seat { display: flex; align-items: center; gap: 6px; padding: 3px 10px 3px 4px; border-radius: 999px;
		background: var(--surface); border: 2px solid var(--rule); font-size: 0.8rem; color: var(--ink-2);
		max-width: 48%; font-variant-numeric: tabular-nums; transition: border-color 0.2s, transform 0.2s; }
	.pa-strip.many .pa-seat { max-width: 31.5%; padding-right: 7px; }
	.pa-seat.on { border-color: var(--accent); color: var(--ink); }
	.pa-seat.gone { opacity: 0.55; }
	.pa-seat .nm { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
	.pa-seat b { color: var(--ink); font-weight: 700; }
	.pa-pip { width: 20px; height: 20px; border-radius: 6px; flex: none; background: var(--c);
		box-shadow: inset 0 0 0 2px color-mix(in oklch, var(--c) 55%, black); }
	.pa-seat.on .pa-pip { animation: pa-turn 1.4s ease-in-out infinite; }
	@keyframes pa-turn { 50% { transform: rotate(12deg) scale(1.12); } }
	.pa-wrap { flex: 1 1 auto; min-height: 0; width: 100%; display: grid; place-items: center; }
	/* Over, the shell's end card can be tucked to the bottom (SEE THE BOARD): its
	   actions take ~270px of a phone (Stack Up measured it at 354x696 and
	   390x844), so the standings, the next game and the board keep above it.
	   With CHANGE open the board steps aside for the choices. */
	.pa.over { padding-bottom: 272px; }
	.pa.over .pa-msg, .pa.over .pa-strip { display: none; }
	.pa.choosing .pa-wrap, .pa.choosing .pa-rows, .pa.choosing .pa-best { display: none; }
	.pa-board { display: grid; gap: var(--gap); touch-action: none; user-select: none; -webkit-user-select: none; }
	.pa-board[hidden] { display: none; }
	.pa-card { position: relative; width: var(--cw); height: var(--ch); padding: 0; margin: 0; border: 0; background: none;
		perspective: calc(var(--cw) * 6); cursor: pointer; touch-action: none; -webkit-tap-highlight-color: transparent;
		border-radius: 10%; font: inherit; color: inherit; }
	.pa-card:disabled { cursor: default; }
	.pa-card:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
	.pa-in { position: absolute; inset: 0; transform-style: preserve-3d; transition: transform 0.12s ease-out; }
	.pa-card.lift .pa-in { transform: translateZ(10px) scale(1.04); }
	.pa-back, .pa-face { position: absolute; inset: 0; border-radius: 10% / 8%; backface-visibility: hidden;
		-webkit-backface-visibility: hidden; box-sizing: border-box; overflow: hidden; }
	.pa-back { border: 1px solid color-mix(in oklch, var(--accent) 50%, var(--rule));
		background:
			repeating-linear-gradient(45deg, color-mix(in oklch, var(--accent) 16%, transparent) 0 2px, transparent 2px 7px),
			repeating-linear-gradient(-45deg, color-mix(in oklch, var(--accent) 10%, transparent) 0 2px, transparent 2px 7px),
			linear-gradient(160deg, color-mix(in oklch, var(--accent) 26%, var(--surface-2)), var(--surface-2));
		box-shadow: inset 0 0 0 3px var(--surface), inset 0 0 0 4px color-mix(in oklch, var(--accent) 40%, transparent),
			0 2px 6px color-mix(in oklch, var(--bg) 70%, transparent); }
	.pa-back::before, .pa-back::after { content: ""; position: absolute; top: 50%; width: 34%; aspect-ratio: 1;
		border-radius: 50%; border: 3px solid var(--accent); transform: translate(-50%, -50%); box-sizing: border-box; }
	.pa-back::before { left: 39%; }
	.pa-back::after { left: 61%; border-color: var(--accent2, var(--accent)); }
	.pa-face { transform: rotateY(180deg); display: grid; place-items: center;
		border: 2px solid var(--rule);
		background: radial-gradient(120% 90% at 50% 25%, var(--surface), color-mix(in oklch, var(--surface-2) 70%, var(--surface)));
		box-shadow: 0 2px 6px color-mix(in oklch, var(--bg) 70%, transparent); }
	.pa-g { font-size: max(12px, calc(var(--cw) * 0.52)); line-height: 1; font-family: "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif; }
	.pa-g.shape { width: 64%; height: 64%; display: block; }
	.pa-g.shape svg { width: 100%; height: 100%; display: block; }
	.pa-card.taken .pa-face { border-color: var(--c); box-shadow: inset 0 0 0 2px var(--c), 0 0 10px color-mix(in oklch, var(--c) 45%, transparent); }
	.pa-card.taken { cursor: default; }
	.pa-msg { min-height: 1.3em; font-size: 0.85rem; color: var(--ink-2); text-align: center; }
	/* The setup, before the first game. */
	.pa-setup { display: flex; flex-direction: column; gap: 12px; align-items: center; width: 100%; max-width: 400px; margin: auto 0; }
	.pa-setup h2 { margin: 0; font-weight: 600; font-size: 1.7rem; letter-spacing: 0.04em; color: var(--ink); }
	.pa-hint { font-size: 0.82rem; color: var(--ink-2); text-align: center; line-height: 1.45; max-width: 30em; }
	.pa-opt { display: flex; flex-direction: column; gap: 4px; width: 100%; }
	.pa-opt > span { font-size: 0.75rem; color: var(--ink-2); letter-spacing: 0.08em; }
	.pa-opt > div { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 6px; }
	.pa-opt button { min-height: 44px; border-radius: 8px; border: 2px solid var(--rule); background: var(--surface);
		color: var(--ink); font: inherit; font-size: 0.85rem; cursor: pointer; padding: 2px 4px; line-height: 1.15; }
	.pa-opt button[aria-pressed="true"] { border-color: var(--accent); color: var(--accent); }
	.pa-opt button:disabled { cursor: default; opacity: 0.75; }
	.pa-opt button small { display: block; font-size: 0.75rem; color: var(--ink-3); }
	.pa-go { display: flex; flex-direction: column; gap: 8px; width: 100%; }
	.pa-go .neon-btn { min-height: 48px; width: 100%; }
	/* The end: the standings, and the next game (the host's). */
	.pa-end { display: flex; flex-direction: column; gap: 6px; align-items: center; width: 100%; font-size: 0.85rem; color: var(--ink-2); }
	.pa-end[hidden] { display: none; }
	.pa-end h3 { margin: 0; font-size: 1.15rem; color: var(--accent); letter-spacing: 0.04em; text-align: center; }
	.pa-rows { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 12px; }
	.pa-rows span b { color: var(--ink); font-weight: 600; }
	.pa-rows.many { font-size: 0.8rem; gap: 2px 10px; }
	.pa-best { text-align: center; }
	.pa-next { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%; max-width: 400px; }
	.pa-next-line { display: flex; align-items: center; justify-content: center; gap: 4px 10px; flex-wrap: wrap; text-align: center; }
	.pa-next-line b { color: var(--ink); font-weight: 600; }
	.pa-next .neon-btn { min-height: 44px; min-width: 44px; padding: 8px 14px; font-size: 0.85rem; }
	.pa-next .pa-opt { flex-direction: row; align-items: center; gap: 6px; }
	.pa-next .pa-opt > span { flex: none; width: 4.2em; text-align: left; }
	.pa-next .pa-opt > div { flex: 1 1 auto; }
	.pa-next .pa-opt button { font-size: 0.8rem; padding: 2px 3px; }
	/* Less motion: cards turn at once, nothing lifts, pulses or slides. */
	@media (prefers-reduced-motion: reduce) {
		.pa-in, .pa-seat { transition: none; }
		.pa-seat.on .pa-pip { animation: none; }
	}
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
const wrap = el("div", "pa");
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
		node.style.setProperty("--c", part.colour ?? "");
	}
	for (const [key, node] of hudCells) {
		if (seen.has(key)) continue;
		node.remove();
		hudCells.delete(key);
	}
}

// ------------------------------------------------------------------ state
//
// `view` is the game as the host sends it to this phone: only the faces that
// are up. `shown` is what each card on screen shows now, which may lag the
// view while a card turns, and a miss stays face up a moment after the rules
// have turned it back, so everybody can see it.

let view = { match: 0, phase: "setup", ...PR.DEFAULTS, cols: 4, rows: 4, you: null, players: [], bots: [], left: {}, turn: null, up: null, cards: [], miss: null, n: 0, t: 0, run: 0, scores: {}, misses: {}, turns: {}, runs: {}, end: null };
let prevView = null;
let colours = [];
let best = {}; // grid → fewest misses clearing it alone
let finishedMatch = 0;

const store = {
	get: (key) => storage[key],
	set(key, value) {
		storage[key] = value;
		arcade.send("store.set", { key, value });
	},
};
const me = () => view.you ?? arcade.party?.self ?? null;
const isHost = () => arcade.isHost();
/** One phone passed between people (sameDevice "open"): name the seat on turn, never "you". */
const shared = () => (arcade.shared?.length ?? 0) > 1;
const memberName = (id) => arcade.party?.members.find((m) => m.id === id)?.name ?? "Player";
const nameOf = (id) => (id === me() && !shared() ? "You" : memberName(id));
const colourOf = (id) => {
	const at = view.players.indexOf(id);
	return `var(--p${(colours[at] ?? Math.max(0, at) % 8) + 1})`;
};
const playing = () => view.players.includes(me()) && !view.left?.[me()];
const myTurn = () => view.phase === "play" && playing() && view.turn === me();
const reduced = () => feel.reduced();

// --------------------------------------------------------------- the board

let board = null;
let holder = null;
let strip = null;
let endBox = null;
let msg = null;
let cardEls = []; // per card: { b, inn, face, up, v, by, axis, sign }
let geo = null;
let animUntil = 0;
let missShown = 0; // the view `n` of the miss on show
let missUntil = 0; // performance.now() when it turns back
let missTimer = 0;
let missFrom = 0; // performance.now() when it went on show
const pending = new Map(); // card → its motion, sent and not yet answered
let focusAt = 0;
const sizer = typeof ResizeObserver === "function" ? new ResizeObserver(() => layout()) : null;

const rand = (a, b) => a + Math.random() * (b - a);
/** How a card turns: about which axis, which way, how fast, how much it lifts and tilts. */
const randomMotion = () => ({ axis: Math.random() < 0.72 ? "y" : "x", sign: Math.random() < 0.5 ? 1 : -1, ms: Math.round(rand(340, 470)) });

function buildPlay() {
	wrap.replaceChildren();
	strip = el("div", "pa-strip");
	endBox = el("div", "pa-end");
	endBox.hidden = true;
	holder = el("div", "pa-wrap");
	board = el("div", "pa-board");
	board.setAttribute("role", "group");
	board.addEventListener("pointerdown", onDown);
	board.addEventListener("pointerup", onUp);
	board.addEventListener("pointercancel", onCancel);
	board.addEventListener("click", onClick);
	board.addEventListener("keydown", onKey);
	holder.append(board);
	msg = el("div", "pa-msg");
	wrap.append(endBox, strip, holder, msg);
	sizer?.disconnect();
	sizer?.observe(holder);
	buildCards();
}

function buildCards() {
	board.replaceChildren();
	pending.clear();
	cardEls = [];
	const n = view.cols * view.rows;
	focusAt = Math.min(focusAt, n - 1);
	for (let i = 0; i < n; i++) {
		const b = el("button", "pa-card");
		b.type = "button";
		b.dataset.i = String(i);
		b.tabIndex = i === focusAt ? 0 : -1;
		const inn = el("span", "pa-in");
		const back = el("span", "pa-back");
		const face = el("span", "pa-face");
		inn.append(back, face);
		b.append(inn);
		board.append(b);
		cardEls.push({ b, inn, face, up: false, v: null, by: null, axis: "y", sign: 1 });
	}
	board.style.gridTemplateColumns = `repeat(${view.cols}, var(--cw))`;
	geo = null;
	missShown = view.miss?.n ?? 0; // a miss from before this board was drawn is not replayed
	missUntil = 0;
	reconcile(false);
	requestAnimationFrame(layout);
}

/** Size the cards to the room they have: as large as fits, 4:5, at most 120px wide. */
function layout() {
	if (!board || !holder) return;
	const box = holder.getBoundingClientRect();
	if (!box.width || !box.height) return; // stepped aside (CHANGE open)
	const { cols, rows } = view;
	const gap = box.width < 380 ? 6 : 8;
	const w = Math.floor(Math.min((box.width - gap * (cols - 1)) / cols, ((box.height - gap * (rows - 1)) / rows) * 0.8, 120));
	// Over, the board takes what room the standings leave above the tucked end
	// card, and steps aside when its cards would be too small to read.
	board.hidden = view.phase === "over" && w < 34;
	if (board.hidden) return;
	const next = { w: Math.max(view.phase === "over" ? 34 : 44, w), gap };
	if (geo && geo.w === next.w && geo.gap === next.gap) return;
	geo = next;
	board.style.setProperty("--cw", `${geo.w}px`);
	board.style.setProperty("--ch", `${Math.round(geo.w * 1.25)}px`);
	board.style.setProperty("--gap", `${gap}px`);
}

/** What card `i` should show now: its face (and who took it), or its back. */
function wanted(i) {
	const c = view.cards[i];
	if (c) return { up: true, v: c.v, by: c.by ?? null };
	const m = view.miss;
	if (m && m.n === view.n && m.n === missShown && performance.now() < missUntil) {
		const k = m.cards.indexOf(i);
		if (k >= 0) return { up: true, v: m.values[k], by: null };
	}
	return { up: false, v: null, by: null };
}

/** Catch every card up with the view: turn it, mark it taken, or turn it back. */
function reconcile(animated = true) {
	if (!board) return;
	const motion = animated && !reduced();
	const now = performance.now();
	const took = [];
	let flipped = 0;
	cardEls.forEach((c, i) => {
		const w = wanted(i);
		const mine = pending.get(i);
		if (w.up && !c.up) {
			const m = mine ?? randomMotion();
			pending.delete(i);
			turnUp(c, w.v, m, motion);
			flipped = Math.max(flipped, motion ? m.ms : 0);
		} else if (!w.up && c.up) turnDown(c, motion);
		// Up in the view: this phone's turn of it is answered, even when the
		// card was still drawn up (a card of the last miss turned again before
		// its back was drawn: the turn stayed pending 4 s and refused the next card).
		if (w.up) pending.delete(i);
		if (w.up && w.by && c.by !== w.by) took.push(i);
		if (!pending.has(i)) c.b.classList.remove("lift");
	});
	if (flipped) animUntil = Math.max(animUntil, now + flipped);
	if (took.length) {
		const by = view.cards[took[0]].by;
		for (const i of took) {
			const c = cardEls[i];
			c.by = view.cards[i].by;
			c.b.style.setProperty("--c", colourOf(c.by));
			c.b.classList.add("taken");
		}
		if (animated) celebrate(took, by, flipped);
	}
	describeAll();
}

function turnUp(c, v, m, motion) {
	c.up = true;
	c.v = v;
	c.axis = m.axis;
	c.sign = m.sign;
	const A = m.axis === "x" ? "X" : "Y";
	c.face.replaceChildren(faceOf(view.deck, v));
	c.face.style.transform = `rotate${A}(180deg)`;
	const end = `translateZ(0px) rotate${A}(${180 * m.sign}deg) rotateZ(0deg) scale(1)`;
	c.inn.style.transform = end;
	if (!motion) return;
	const tilt = (Math.random() * 10 - 5).toFixed(1);
	const lift = Math.round(rand(14, 30));
	c.inn.animate(
		[
			{ transform: `translateZ(0px) rotate${A}(0deg) rotateZ(0deg) scale(1)` },
			{ transform: `translateZ(${lift}px) rotate${A}(${90 * m.sign}deg) rotateZ(${tilt}deg) scale(1.07)`, offset: rand(0.42, 0.55) },
			{ transform: end },
		],
		{ duration: m.ms, easing: "cubic-bezier(0.3, 0.7, 0.4, 1)" },
	);
	setTimeout(() => feel.tap(), m.ms * 0.4);
}

function turnDown(c, motion) {
	const A = c.axis === "x" ? "X" : "Y";
	const from = 180 * c.sign;
	const to = from + 180 * (Math.random() < 0.5 ? 1 : -1); // 0 or ±360: face down either way
	c.up = false;
	c.v = null;
	c.by = null;
	c.b.classList.remove("taken");
	const end = `translateZ(0px) rotate${A}(${to}deg) rotateZ(0deg) scale(1)`;
	c.inn.style.transform = end;
	const clear = () => {
		if (!c.up) c.face.replaceChildren();
	};
	if (!motion) return clear();
	const ms = Math.round(rand(300, 420));
	const a = c.inn.animate(
		[
			{ transform: `translateZ(0px) rotate${A}(${from}deg) rotateZ(0deg) scale(1)` },
			{ transform: `translateZ(${Math.round(rand(8, 18))}px) rotate${A}(${(from + to) / 2}deg) rotateZ(${(Math.random() * 6 - 3).toFixed(1)}deg) scale(1.04)` },
			{ transform: end },
		],
		{ duration: ms, easing: "ease-in-out" },
	);
	a.onfinish = clear;
}

/** A pair taken: both cards hop and glow in the taker's colour, their chip on the strip too. */
function celebrate(list, by, after) {
	const mine = by === me();
	setTimeout(() => {
		feel.place(0.8);
		feel.pop(0.7);
		if (mine) feel.buzz(18);
	}, after);
	if (reduced()) return;
	for (const i of list) {
		const spin = (Math.random() * 8 - 4).toFixed(1);
		cardEls[i].b.animate(
			[
				{ transform: "none" },
				{ transform: `translateY(-8%) scale(1.12) rotate(${spin}deg)`, offset: 0.4 },
				{ transform: "scale(0.98)", offset: 0.75 },
				{ transform: "none" },
			],
			{ duration: Math.round(rand(380, 480)), delay: after, easing: "ease-out" },
		);
	}
	const chip = strip?.querySelector(`[data-id="${CSS.escape(by)}"]`);
	chip?.animate([{ transform: "none" }, { transform: "scale(1.12)" }, { transform: "none" }], { duration: 420, delay: after });
	animUntil = Math.max(animUntil, performance.now() + after + 480);
}

/** A miss: the second card turns up, both shake their heads a little, and back they go. */
function showMiss() {
	const m = view.miss;
	if (!m || m.n !== view.n || m.n === missShown) return;
	if (!prevView || prevView.match !== view.match) return;
	missShown = m.n;
	// Long enough to look: a bot waits about as long before its own first card.
	// The rules hold every card for PR.SHOW_MS from the miss; this phone heard of it
	// a little later, so its show ends no sooner than the host's.
	missFrom = performance.now();
	missUntil = missFrom + PR.SHOW_MS + 60;
	clearTimeout(missTimer);
	missTimer = setTimeout(() => {
		reconcile(true);
		if (!reduced()) feel.tap();
	}, missUntil - performance.now() + 20);
	if (!reduced()) {
		const d = 480;
		for (const i of m.cards) {
			const x = Math.round(rand(3, 5));
			cardEls[i]?.b.animate([{ transform: "none" }, { transform: `translateX(-${x}px)` }, { transform: `translateX(${x}px)` }, { transform: "none" }], { duration: 300, delay: d });
		}
	}
	if (m.by === me()) feel.buzz(8);
}

function describeAll() {
	cardEls.forEach((c, i) => {
		const r = Math.floor(i / view.cols) + 1;
		const col = (i % view.cols) + 1;
		const what = c.up ? `${symbolName(view.deck, c.v)}${c.by ? `, ${c.by === me() && !shared() ? "your" : `${memberName(c.by)}'s`} pair` : ""}` : "face down";
		const label = `Row ${r}, card ${col}: ${what}`;
		if (c.b.getAttribute("aria-label") !== label) c.b.setAttribute("aria-label", label);
		// Over, the cards are a picture of the board: not buttons to tap.
		c.b.disabled = view.phase !== "play";
		c.b.setAttribute("aria-disabled", String(view.phase === "play" && (!myTurn() || !!c.by)));
	});
}

// ------------------------------------------------------------------ the finger
//
// Lokesh, 2026-12-06: "make all interactions feel real". Press a card and it
// lifts; let go and it turns over. Drag across it as you let go and it turns
// the way you pushed it, faster the quicker the push. A tap turns it one way or
// the other, never quite the same; Enter or Space on a focused card the same.

let press = null;
let lastPointer = 0;
function cardAt(e) {
	const b = e.target?.closest?.(".pa-card");
	return b && board.contains(b) ? Number(b.dataset.i) : -1;
}
function onDown(e) {
	if (e.button > 0) return;
	const i = cardAt(e);
	if (i < 0) return;
	press = { i, id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
	if (canTurn(i)) cardEls[i].b.classList.add("lift");
	try {
		board.setPointerCapture(e.pointerId);
	} catch {}
}
function onCancel(e) {
	if (!press || e.pointerId !== press.id) return;
	if (!pending.has(press.i)) cardEls[press.i]?.b.classList.remove("lift");
	press = null;
}
function onUp(e) {
	if (!press || e.pointerId !== press.id) return;
	const p = press;
	press = null;
	lastPointer = performance.now();
	const dx = e.clientX - p.x;
	const dy = e.clientY - p.y;
	const d = Math.hypot(dx, dy);
	let m = randomMotion();
	if (d > 10) {
		// The push: across turns it about the upright axis, up or down about the level one.
		const v = d / Math.max(16, performance.now() - p.t);
		m = Math.abs(dx) >= Math.abs(dy) ? { axis: "y", sign: dx > 0 ? 1 : -1 } : { axis: "x", sign: dy > 0 ? -1 : 1 };
		m.ms = Math.round(Math.max(260, Math.min(520, 520 - v * 160)));
	}
	tryTurn(p.i, m);
}
function onClick(e) {
	// A pointer's tap was handled on its lift; a click with no pointer before it is a key or a script.
	if (e.detail > 0 && performance.now() - lastPointer < 800) return;
	const i = cardAt(e);
	if (i >= 0) tryTurn(i, randomMotion());
}
function onKey(e) {
	const i = cardAt(e);
	if (i < 0) return;
	const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -view.cols, ArrowDown: view.cols, Home: -i, End: cardEls.length - 1 - i }[e.key];
	if (step == null) return;
	e.preventDefault();
	focusCard(Math.max(0, Math.min(cardEls.length - 1, i + step)));
}
function focusCard(i) {
	cardEls[focusAt]?.b && (cardEls[focusAt].b.tabIndex = -1);
	focusAt = i;
	const b = cardEls[i]?.b;
	if (!b) return;
	b.tabIndex = 0;
	b.focus();
}

const showing = () => missUntil > performance.now();
function canTurn(i) {
	if (!myTurn() || showing()) return false;
	const c = view.cards[i];
	if (c || pending.has(i)) return false;
	// Two cards a turn: one up already (or on its way) leaves room for one more.
	return pending.size + (view.up != null ? 1 : 0) < 2;
}

function tryTurn(i, motion) {
	const c = cardEls[i];
	if (!c) return;
	if (!canTurn(i)) {
		c.b.classList.remove("lift");
		if (view.phase !== "play" || view.cards[i] || pending.has(i)) return;
		// Not yours to turn now: a small shake.
		if (!reduced()) c.b.animate([{ transform: "none" }, { transform: "translateX(-3px)" }, { transform: "translateX(3px)" }, { transform: "none" }], { duration: 220 });
		return;
	}
	pending.set(i, motion);
	c.b.classList.add("lift");
	arcade.act({ flip: i });
	// An answer that never comes (a dropped link): the card settles again.
	setTimeout(() => {
		if (pending.get(i) !== motion) return;
		pending.delete(i);
		c.b.classList.remove("lift");
	}, 4000);
}

arcade.on("rejected", ({ a }) => {
	if (a?.flip == null) return;
	pending.delete(a.flip);
	cardEls[a.flip]?.b.classList.remove("lift");
});

// ------------------------------------------------------------------ the screens

function optionRow(label, items, current, pick, { short = label, disabled = false } = {}) {
	const opt = el("div", "pa-opt");
	opt.setAttribute("role", "group");
	opt.setAttribute("aria-label", label);
	const row = el("div");
	for (const [value, text, small] of items) {
		const b = el("button", null, text);
		b.type = "button";
		if (small) b.append(el("small", null, small));
		b.setAttribute("aria-pressed", String(value === current));
		b.dataset.value = String(value);
		b.disabled = disabled;
		b.addEventListener("click", () => pick(value));
		row.append(b);
	}
	opt.append(el("span", null, short.toUpperCase()), row);
	return opt;
}
const GRID_ITEMS = () => PR.GRID_IDS.map((g) => [g, PR.gridLabel(g), `${PR.pairsIn(g)} pairs`]);
const DECK_ITEMS = [["animals", "ANIMALS", "🦊 🐢 🦉"], ["food", "FOOD", "🍋 🍕 🍩"], ["shapes", "SHAPES", "● ▲ ◆"]];
const LEVEL_ITEMS = PR.LEVEL_IDS.map((l) => [l, l.toUpperCase()]);
const settingsLine = (x) => `${PR.gridLabel(x.grid)} · ${PR.DECKS[x.deck].label.toLowerCase()}${view.bots.length ? ` · ${PR.LEVELS[x.level].label.toLowerCase()} bots` : ""}`;

function renderSetup() {
	board = null;
	holder = null;
	cardEls = [];
	sizer?.disconnect();
	wrap.classList.remove("over", "choosing");
	wrap.replaceChildren();
	const box = el("div", "pa-setup");
	box.append(el("h2", null, "Pairs"));
	box.append(el("div", "pa-hint", "Turn over two cards. A pair is yours and you go again; a miss goes back face down and the turn passes."));
	const host = isHost();
	if (!host) box.append(el("div", "pa-hint", `${memberName(arcade.party?.host)} is setting up the game.`));
	const set = (patch) => {
		arcade.act({ set: patch });
		store.set("settings", PR.settingsOf({ ...view, ...patch }));
	};
	box.append(optionRow("Board", GRID_ITEMS(), view.grid, (grid) => set({ grid }), { disabled: !host }));
	box.append(optionRow("Cards", DECK_ITEMS, view.deck, (deck) => set({ deck }), { disabled: !host }));
	if (view.bots.length) box.append(optionRow("Bots", LEVEL_ITEMS, view.level, (level) => set({ level }), { disabled: !host }));
	const go = el("div", "pa-go");
	const deal = el("button", "neon-btn neon-btn--accent", "DEAL");
	deal.type = "button";
	deal.disabled = !host;
	deal.addEventListener("click", () => {
		store.set("settings", PR.settingsOf(view));
		arcade.act({ start: 1 });
	});
	go.append(deal);
	box.append(go);
	wrap.append(box);
}

function renderStrip() {
	if (!strip) return;
	strip.replaceChildren();
	strip.classList.toggle("many", view.players.length > 4);
	strip.hidden = view.players.length < 2;
	if (strip.hidden) return;
	for (const id of view.players) {
		const gone = !!view.left?.[id];
		const chip = el("div", "pa-seat" + (id === view.turn && view.phase === "play" ? " on" : "") + (gone ? " gone" : ""));
		chip.dataset.id = id;
		chip.style.setProperty("--c", colourOf(id));
		chip.append(el("span", "pa-pip"), el("span", "nm", nameOf(id)), el("b", null, String(view.scores[id] ?? 0)));
		chip.setAttribute("aria-label", `${nameOf(id)}: ${view.scores[id] ?? 0} pairs${id === view.turn ? ", on turn" : ""}${gone ? ", left" : ""}`);
		strip.append(chip);
	}
}

function renderMsg() {
	if (!msg) return;
	let text = "";
	const m = view.miss;
	const last = prevView && prevView.match === view.match ? prevView : null;
	if (view.phase === "play") {
		if (m && m.n === view.n) text = `No match. ${view.turn === me() && !shared() ? "Your turn" : `${nameOf(view.turn)}'s turn`}.`;
		else if (last && view.t > last.t && view.run > 0) {
			const who = view.turn;
			text = who === me() && !shared() ? "A pair! Go again." : `${nameOf(who)} found a pair and goes again.`;
		} else if (view.n === 0) text = myTurn() ? "Tap a card to turn it over. Arrow keys and Enter work too." : "";
		else if (last && view.n === last.n) text = msg.textContent;
	}
	if (msg.textContent !== text) msg.textContent = text;
}

function renderEnd() {
	if (!endBox) return;
	if (view.phase !== "over") {
		endBox.hidden = true;
		wrap.classList.remove("choosing");
		return;
	}
	endBox.hidden = false;
	wrap.classList.toggle("choosing", choosingNext && isHost());
	const self = me();
	const gone = view.players.filter((id) => view.left?.[id]);
	const here = view.players.filter((id) => !view.left?.[id]);
	const ranking = [...PR.standings(here, view.scores), ...(gone.length ? [gone] : [])];
	const solo = view.players.length === 1;
	const nodes = [];
	if (solo) {
		const miss = view.misses[self] ?? 0;
		nodes.push(el("h3", null, `All ${PR.pairsIn(view.grid)} pairs · ${miss} ${miss === 1 ? "miss" : "misses"}`));
		const b = best[view.grid];
		nodes.push(el("div", "pa-best", `${PR.gridLabel(view.grid)} · ${view.t} turns${b != null ? ` · your best ${b} ${b === 1 ? "miss" : "misses"}` : ""}`));
	} else {
		const top = ranking[0] ?? [];
		const title = top.length > 1 ? `A tie at ${view.scores[top[0]] ?? 0} pairs` : top[0] === self && !shared() ? "You win!" : `${memberName(top[0])} wins`;
		nodes.push(el("h3", null, title));
		const rows = el("div", view.players.length > 4 ? "pa-rows many" : "pa-rows");
		ranking.forEach((slot, place) => {
			for (const id of slot) {
				const s = el("span");
				s.append(document.createTextNode(`${place + 1}. ${nameOf(id)} `), el("b", null, String(view.scores[id] ?? 0)), document.createTextNode(`${view.left?.[id] ? " · left" : ""}`));
				rows.append(s);
			}
		});
		nodes.push(rows);
	}
	const next = renderNext();
	if (next) nodes.push(next);
	endBox.replaceChildren(...nodes);
}

// Lokesh, 2026-11-23 (memory setup-only-first-time): the setup only before
// the first game; at the end the host's phone says what PLAY AGAIN will deal
// and CHANGE picks it. The pick goes to the host's own rules (the platform
// takes no moves after the end; the host's rules are the live ones) and to
// the settings kept on this device, so a card's tap starts on them too.
let choosingNext = false;
function renderNext() {
	if (view.phase !== "over" || !isHost()) return null;
	let n;
	try {
		n = rules.nextGame();
	} catch {
		return null;
	}
	const box = el("div", "pa-next");
	const line = el("div", "pa-next-line");
	const what = el("span");
	what.append(document.createTextNode("Next game: "), el("b", null, settingsLine(n)));
	const change = el("button", "neon-btn pa-next-change", choosingNext ? "DONE" : "CHANGE");
	change.type = "button";
	change.setAttribute("aria-label", choosingNext ? "Done choosing the next game" : "Change the next game's settings");
	change.addEventListener("click", () => {
		choosingNext = !choosingNext;
		renderEnd();
		requestAnimationFrame(layout);
	});
	line.append(what, change);
	box.append(line);
	if (choosingNext) {
		const pick = (patch) => {
			if (rules.setNext(patch) !== undefined) return;
			store.set("settings", PR.settingsOf(rules.nextGame()));
			renderEnd();
		};
		box.append(optionRow("Board", GRID_ITEMS().map(([v, t]) => [v, t]), n.grid, (grid) => pick({ grid })));
		box.append(optionRow("Cards", DECK_ITEMS.map(([v, t]) => [v, t]), n.deck, (deck) => pick({ deck })));
		if (view.bots.length) box.append(optionRow("Bots", LEVEL_ITEMS, n.level, (level) => pick({ level })));
	}
	return box;
}

function renderHud() {
	if (view.phase === "setup") return setHud([{ key: "s", text: isHost() ? "Set up the game" : "Waiting for the host", className: "g-muted" }]);
	const parts = [];
	if (view.phase === "play") {
		const who = view.turn;
		if (who === me() && playing() && !shared()) parts.push({ key: "t", text: view.up == null ? "Your turn · turn a card" : "Your turn · one more" });
		else if (who) parts.push({ key: "t", text: `${memberName(who)}'s turn`, className: "g-seat", colour: colourOf(who) });
		// (The name in the ink; its colour is the underline, so a light seat colour stays readable.)
		const left = view.cards.filter((c) => !c?.by).length / 2;
		parts.push({ key: "l", text: `${left} ${left === 1 ? "pair" : "pairs"} left`, className: "g-muted" });
	} else if (view.phase === "over" && view.players.length === 1) parts.push({ key: "t", text: "Cleared", className: "g-muted" });
	setHud(parts);
}

function render() {
	if (!arcade.party) return;
	if (view.phase === "setup") renderSetup();
	else {
		if (!board) buildPlay();
		wrap.classList.toggle("over", view.phase === "over");
		renderStrip();
		renderEnd();
		renderMsg();
	}
	renderHud();
}

// ------------------------------------------------------------------ the end

function finish() {
	if (finishedMatch === view.match) return;
	finishedMatch = view.match;
	choosingNext = false;
	pending.clear();
	const self = me();
	if (view.players.length === 1 && view.end === "cleared" && playing()) {
		const miss = view.misses[self] ?? 0;
		if (best[view.grid] == null || miss < best[view.grid]) {
			best = { ...best, [view.grid]: miss };
			store.set("best", best);
		}
	}
	const here = view.players.filter((id) => !view.left?.[id]);
	const top = PR.standings(here, view.scores)[0] ?? [];
	if (top.includes(self) || view.players.length === 1) setTimeout(() => feel.win(), Math.max(0, animUntil - performance.now()));
}

// ----------------------------------------------------------------------- boot

arcade.on("view", ({ state: next }) => {
	const was = view;
	prevView = was;
	view = next;
	colours = arcade.seatColors?.(view.players) ?? [];
	if (view.phase === "setup") {
		render();
		arcade.idle?.();
		return;
	}
	const fresh = !board || was.match !== view.match || was.grid !== view.grid || was.phase === "setup" || cardEls.length !== view.cols * view.rows;
	if (!board) buildPlay();
	else if (fresh) buildCards();
	if (!fresh) showMiss();
	if (!fresh) reconcile(true);
	if (view.phase === "play" && view.turn === me() && was.turn !== me() && was.phase === "play" && !fresh) feel.buzz(8);
	if (view.phase === "over") finish();
	render();
	if (view.phase === "over") requestAnimationFrame(layout);
	// The end card waits for this phone's last card to land.
	const wait = animUntil - performance.now();
	if (wait > 0) setTimeout(() => arcade.idle?.(), wait);
	else arcade.idle?.();
});
arcade.on("roster", () => render());
addEventListener("resize", () => layout());
// The arrow keys with nothing focused yet: onto the board.
addEventListener("keydown", (e) => {
	if (!board || view.phase !== "play" || board.contains(document.activeElement) || e.altKey || e.ctrlKey || e.metaKey) return;
	if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
	e.preventDefault();
	focusCard(Math.min(focusAt, cardEls.length - 1));
});

arcade.init.then((init) => {
	storage = { ...(init?.storage ?? {}), ...storage };
	best = store.get("best") ?? {};
	render();
});

/** For the tests: the game as this phone sees it, and what each card shows. */
arcade.debug = () => ({
	phase: view.phase,
	match: view.match,
	grid: view.grid,
	deck: view.deck,
	level: view.level,
	cols: view.cols,
	rows: view.rows,
	you: me(),
	players: [...view.players],
	bots: [...view.bots],
	turn: view.turn,
	up: view.up,
	n: view.n,
	t: view.t,
	scores: { ...view.scores },
	misses: { ...view.misses },
	left: { ...view.left },
	end: view.end,
	cards: view.cards.map((c) => (c ? { ...c } : null)),
	shown: cardEls.map((c) => (c.up ? c.v : null)),
	miss: view.miss ? { ...view.miss } : null,
	missOnShow: missUntil > performance.now(),
	showFor: missUntil && missFrom ? Math.round(missUntil - missFrom) : null,
	geo: geo ? { ...geo } : null,
});
