// stack-up/stack-up.js — Stack Up, alone, in turns or as a race. An SDK v2 managed game.
//
// Swipe and every stack of chips slides; two stacks of the same height that
// meet become one stack a chip taller. Alone it is a puzzle with a clock (or
// none). With friends or bots it is TURNS — one shared board, swiped in turn,
// each swipe's points the swiper's — or a RACE, where everybody plays the same
// seed on a board of their own (the k-th stack lands the same way on every
// phone). The highest score wins, unless someone builds the target stack first.
//
// The rules are stack-up-rules.js `race()`: the platform runs them on the
// host, sends every phone its view, polls the bots, reports the result and
// draws the end card, and hands the game to the heir if the host leaves. This
// file is the page: in a race the board this phone plays on, which never
// leaves it — only its score and tallest stack do; in turns the shared board,
// as the host sends it, with every swipe animated as it lands.

const SU = stackUpRules;

// The host's phone's last settings ({ size, length, target, mode }), kept in
// the game's storage on this device: a card's tap goes straight in on them.
// And a game played alone (bots allowed) while it is on: `resume`, the rules'
// snapshot, offered back as RESUME when Stack Up is opened again (Lokesh,
// 2026-12-13). The platform starts a reload played alone as a fresh game
// (the arcade's docs/index.md "A reload mid-game is a fresh bots game"), so
// the game keeps its own.
let storage = {};
arcade.init.then((m) => {
	if (m?.storage && typeof m.storage === "object") storage = { ...m.storage, ...storage };
});
const rules = SU.race({ host: () => arcade.party?.host ?? null, last: () => storage.settings ?? null, kept: () => storage.resume ?? null });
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
	.g-hud .g-turn { color: var(--ink); text-shadow: none; }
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
	/* Turns: every player's score, the one on turn lit; up to four a row (eight fit two rows). */
	.st-race.turns { display: grid; grid-template-columns: repeat(var(--cols, 4), minmax(0, 1fr)); gap: 6px; max-width: 480px; }
	.st-race.turns .st-racer { position: relative; flex-direction: column; align-items: stretch; gap: 0; max-width: none; min-width: 0;
		padding: 3px 8px; border-radius: 10px; text-align: center; font-size: 0.75rem; line-height: 1.25; }
	.st-race.turns .st-racer b { font-size: 0.9rem; }
	.st-race.turns .st-racer.on { border: 2px solid var(--accent); padding: 2px 7px; color: var(--ink);
		background: color-mix(in oklch, var(--accent) 14%, var(--surface)); box-shadow: 0 0 10px var(--accent-glow); }
	.st-race.turns .st-racer.gone { opacity: 0.5; }
	.st-racer .nm { min-width: 0; }
	.st-gain { position: absolute; right: 4px; top: -10px; font-size: 0.85rem; font-weight: 700; color: var(--accent);
		text-shadow: 0 0 6px var(--accent-glow); pointer-events: none; animation: st-gain 1.4s ease-out forwards; }
	@keyframes st-gain { 0% { transform: translateY(6px); opacity: 0; } 15% { transform: none; opacity: 1; }
		70% { opacity: 1; } 100% { transform: translateY(-8px); opacity: 0; } }
	@media (prefers-reduced-motion: reduce) { .st-gain { animation: none; } }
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
	/* With CHANGE open the title steps aside too (the shell's card says it): five rows of
	   choices — mode, board, length, target, chips — fit above the tucked card at 354x696. */
	.st.choosing .st-wrap, .st.choosing .st-rows, .st.choosing .st-best, .st.choosing .st-end h3 { display: none; }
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
	.st-next { display: flex; flex-direction: column; align-items: center; gap: 4px; width: 100%; max-width: 400px; }
	.st-next-line { display: flex; align-items: center; justify-content: center; gap: 4px 10px; flex-wrap: wrap; text-align: center; }
	.st-next-line b { color: var(--ink); font-weight: 600; }
	.st-next .neon-btn { min-height: 44px; min-width: 44px; padding: 8px 14px; font-size: 0.85rem; }
	/* The next game's choices, one line each: the label beside its buttons. */
	.st-next .st-opt { flex-direction: row; align-items: center; gap: 6px; }
	.st-next .st-opt > span { flex: none; width: 6.6em; text-align: left; }
	/* Choosing: the line's words wrap beside DONE instead of above it, one row less on a short phone. */
	.st-next.choosing .st-next-line { flex-wrap: nowrap; }
	.st-next.choosing .st-next-line > span { min-width: 0; }
	.st-next .st-opt > div { flex: 1 1 auto; gap: 4px; }
	/* 44.5px each way and no shrinking: Firefox measured the target row's buttons at 43.9px. */
	.st-next .st-opt { flex-shrink: 0; }
	.st-next .st-opt button { min-height: 44.5px; min-width: 44.5px; font-size: 0.78rem; line-height: 1.1; padding: 2px 3px; }
	/* A button's note (a best) is left out here: every row is 44px, so the panel stays above the end card at 354x696. The setup screen has it. */
	.st-next .st-opt button small { display: none; }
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

let state = { match: 0, phase: "setup", size: 4, length: "3", target: 9, mode: "turns", how: null, daily: null, seed: null, you: null, players: [], bots: [], locals: [], left: {}, progress: {}, winner: null, end: null, ms: 0, elapsed: null, board: null, k: null, n: 0, turn: null, last: null, keep: false, resume: null };
let game = null; // stack-up-rules.js newGame(), plus { match }: this phone's board, or in turns the shared one as shown
let shownN = 0; // turns: the swipes the board on screen has had
let sent = null; // turns: our own swipe, shown at once and sent to the host: { n, dir } until its view comes back
let nudgeMsg = 0; // turns: until when "nothing moves that way" shows (performance.now())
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
/** The seat this phone shows: its own, or on a phone passed round (sameDevice), the one on turn. */
const me = () => state.you ?? arcade.party?.self ?? null;
const isHost = () => arcade.isHost();
/** One phone passed between people: name the seat on turn, never "you" (as Pairs). */
const shared = () => (arcade.shared?.length ?? 0) > 1;
const memberName = (id) => arcade.party?.members.find((m) => m.id === id)?.name ?? "Player";
const nameOf = (id) => (id === me() && !shared() ? "You" : memberName(id));
const playing = () => state.players.includes(me()) && !state.left?.[me()];
const timeLeft = () => (state.ms ? state.ms - (performance.now() - raceStart) : Infinity);
/** Turns: one shared board, swiped in turn (the host's, in the view). */
const turnsMode = () => state.how === "turns";
const myTurn = () => turnsMode() && state.phase === "play" && playing() && state.turn === me() && sent == null;
const canSwipe = () =>
	!!game && state.phase === "play" && playing() && game.match === state.match && !game.stuck && timeLeft() > 0 && (!turnsMode() || myTurn());
const same = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);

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

/**
 * Turns: catch the board on screen up with the host's. One swipe on from what
 * is shown is animated (the slide and the seeded spawn are the same here as
 * on the host, so the page replays it); our own swipe, shown already, is only
 * confirmed; anything else — a new game, a rejoin, a missed view — is drawn
 * as it stands.
 */
function syncShared() {
	if (!state.board || state.seed == null) return;
	const target = () => ({
		...SU.newGame(state.seed, state.size),
		board: state.board.slice(),
		k: state.k,
		moves: state.n,
		best: SU.tallest(state.board),
		stuck: !SU.canMove(state.board, state.size),
		match: state.match,
	});
	const jump = () => {
		game = target();
		shownN = state.n;
		sent = null;
		ids = game.board.map((h) => (h ? nextId++ : 0));
		drawStatic();
	};
	if (!game || game.match !== state.match || game.seed !== state.seed || game.size !== state.size) {
		jump();
		geo = null; // a new board: drawn afresh once the screen around it is
		return;
	}
	if (sent && state.n === sent.n - 1 && same(state.board, boardBefore(sent))) return; // still on its way
	if (state.n === shownN) {
		// Our own swipe came back (or nothing moved): keep what is shown if it agrees.
		sent = null;
		if (!same(game.board, state.board) || game.k !== state.k) jump();
		return;
	}
	const last = state.last;
	if (state.n === shownN + 1 && last?.n === state.n && sent == null) {
		const out = SU.play(game, last.dir);
		if (out && same(out.game.board, state.board)) {
			const beforeIds = ids;
			landed(out);
			shownN = state.n;
			animate(out, beforeIds, 1);
			afterSwipe(out);
			if (last.gained) gain(last.by, last.gained);
			return;
		}
	}
	jump();
}

/** The board our sent swipe was made on (the host's view until it lands). */
const boardBefore = (x) => x.board;

/** A swipe that moved something: the board, and the tiles' ids following its steps. */
function landed(out) {
	const before = game;
	const beforeIds = ids;
	game = { ...out.game, match: before.match };
	// The tiles' ids follow the steps: a slid stack keeps its id, a merged one gets a new one.
	const nextIds = Array(game.board.length).fill(0);
	for (const st of out.slide.steps) if (!st.merged) nextIds[st.to] = beforeIds[st.from];
	for (const m of out.slide.merges) nextIds[m.at] = nextId++;
	if (out.spawn) nextIds[out.spawn.at] = nextId++;
	ids = nextIds;
}

function save() {
	if (!game || turnsMode()) return;
	const { seed, size, board: b, k, score, moves, best: top, stuck } = game;
	store.set("current", { seed, race: state.race, size, board: b, k, score, moves, best: top, stuck });
}

/** Tell the host how I am doing: score, tallest stack, swipes, stuck. */
function report() {
	if (!game || turnsMode() || !playing() || state.phase !== "play" || game.match !== state.match) return;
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
	const beforeIds = ids;
	const out = SU.play(game, dir);
	flashEdge(dir);
	if (!out) {
		// Nothing moves that way: a small bump, so the swipe was felt. It does not
		// count: no new stack, and in turns it is still this player's turn.
		feel.tap();
		if (!feel.reduced() && board) board.animate([{ transform: "none" }, { transform: nudge(dir, 4) }, { transform: "none" }], { duration: 160, easing: "ease-out" });
		if (turnsMode()) {
			nudgeMsg = performance.now() + 1800;
			renderMsg();
			setTimeout(renderMsg, 1850);
		}
		return;
	}
	landed(out);
	if (turnsMode()) {
		// Shown at once, sent to the host, which takes it from the player on turn only.
		shownN = state.n + 1;
		sent = { n: shownN, dir, board: state.board.slice() };
		arcade.act({ swipe: dir, match: state.match });
		if (out.slide.gained) gain(me(), out.slide.gained);
	} else {
		save();
		report();
	}
	animate(out, beforeIds, speed);
	afterSwipe(out);
	render();
}

/** Turns: our swipe was refused (the turn had moved on, the clock ran out): back to the host's board. */
arcade.on("rejected", () => {
	if (!turnsMode() || sent == null) return;
	sent = null;
	shownN = -2; // drawn again as the host has it
	syncShared();
	render();
});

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
const LENGTH_ITEMS = SU.LENGTH_IDS.map((id) => [id, id === "none" ? "NO LIMIT" : `${id} MIN`]);
const TARGET_ITEMS = SU.TARGETS.map((t) => [t, t ? String(t) : "NONE"]);
const MODE_ITEMS = [["turns", "TURNS"], ["race", "RACE"]];
/** The challenges (shared/modes.js): zen only for one person alone. */
const TWIST_ITEMS = () => [["normal", "NORMAL"], ...(state.players.length < 2 && !sharing() ? [["zen", "ZEN"]] : []), ["sprint", "SPRINT"]];
const TWIST_HINT = {
	normal: "",
	zen: "No clock and no losing: play until you build the target stack, or the board is full.",
	sprint: `A stack of ${SU.SPRINT_TARGET} in one minute.`,
};
/** People sharing this phone (sameDevice): they can only take turns. */
const sharing = () => (state.locals?.length ?? 0) > 0;
/** How the next game will be played, from the settings and the table. */
const howOf = (mode) => (state.players.length < 2 ? "alone" : sharing() ? "turns" : mode);
const modeHint = (how) =>
	how === "turns"
		? "One board for everybody, swiped in turn. The points your swipe makes are yours. Highest score when time is up or the board is full wins, or build the target stack first."
		: how === "race"
			? "Everybody gets the same chips in the same order. Highest score when time runs out wins, or build the target stack first."
			: "Build as high a score as you can before the time runs out, or build the target stack.";
const settingsLine = (n, how = howOf(n.mode)) =>
	`${how === "alone" ? "" : `${how === "turns" ? "Turns" : "Race"} · `}${n.twist === "zen" ? "Zen · " : n.twist === "sprint" ? "Sprint · " : ""}${n.size} × ${n.size}${n.twist === "zen" ? ` · ${SU.targetLabel(n.target)}` : n.twist === "sprint" ? ` · 1 min · stack of ${SU.SPRINT_TARGET}` : ` · ${SU.lengthLabel(n.length)} · ${SU.targetLabel(n.target)}`}`;

function renderSetup() {
	board = null;
	layer = null;
	wrap.classList.remove("over", "choosing");
	wrap.replaceChildren();
	const box = el("div", "st-setup");
	box.append(el("h2", null, "Stack Up"));
	const how = howOf(state.mode);
	if (!isHost()) {
		box.append(el("div", "st-hint", "Swipe and every stack slides. Two stacks the same height make one a chip taller."));
		box.append(el("div", "st-hint", `${memberName(arcade.party?.host)} is setting up the game.`));
		box.append(el("div", "st-hint", settingsLine(state, how)));
		wrap.append(box);
		return;
	}
	box.append(el("div", "st-hint", modeHint(how)));
	const set = (patch) => {
		arcade.act({ set: patch });
		store.set("settings", SU.settingsOf({ ...state, ...patch }));
	};
	if (state.players.length > 1 && !sharing()) box.append(optionRow("Mode", MODE_ITEMS, state.mode, (mode) => set({ mode })));
	else if (sharing()) box.append(el("div", "st-hint", "One phone: you take turns, passing it round."));
	box.append(optionRow("Challenge", TWIST_ITEMS(), state.twist, (twist) => set({ twist })));
	if (TWIST_HINT[state.twist]) box.append(el("div", "st-hint", TWIST_HINT[state.twist]));
	box.append(optionRow("Board", SIZE_ITEMS(), state.size, (size) => set({ size })));
	if (state.twist === "normal") box.append(optionRow("Game length", LENGTH_ITEMS, state.length, (length) => set({ length }), "Length"));
	if (state.twist !== "sprint") box.append(optionRow("Target stack", TARGET_ITEMS, state.target, (target) => set({ target })));
	const go = el("div", "st-go");
	const turns = how === "turns";
	const fresh = el("button", "neon-btn", turns ? "NEW GAME" : "NEW RACE");
	fresh.type = "button";
	fresh.dataset.start = "new";
	fresh.addEventListener("click", () => arcade.act({ start: "new" }));
	const daily = el("button", "neon-btn neon-btn--accent", turns ? "TODAY'S CHIPS" : "TODAY'S RACE");
	daily.type = "button";
	daily.dataset.start = "daily";
	if (state.twist !== "normal") daily.textContent += " · NORMAL";
	daily.addEventListener("click", () => arcade.act({ start: "daily" }));
	go.append(fresh, daily);
	box.append(go);
	wrap.append(box);
}

/** A game left unfinished alone: RESUME it, or a NEW GAME instead (Lokesh, 2026-12-13). */
function renderResume() {
	board = null;
	layer = null;
	wrap.classList.remove("over", "choosing");
	wrap.replaceChildren();
	const r = state.resume ?? {};
	const box = el("div", "st-setup st-resume");
	box.append(el("h2", null, "Stack Up"));
	box.append(el("div", "st-hint", "Your last game is where you left it."));
	const what = [
		r.how === "turns" ? `Turns with ${r.bots} ${r.bots === 1 ? "bot" : "bots"}` : r.how === "race" ? `Race with ${r.bots} ${r.bots === 1 ? "bot" : "bots"}` : "Alone",
		`${r.size} × ${r.size}`,
		r.left == null ? "no limit" : `${SU.clock(r.left)} left`,
		`${fmt(r.score)} points`,
	].join(" · ");
	box.append(el("div", "st-hint st-what", what));
	const go = el("div", "st-go");
	const back = el("button", "neon-btn neon-btn--accent", "RESUME");
	back.type = "button";
	back.dataset.resume = "yes";
	back.disabled = !isHost();
	back.addEventListener("click", () => arcade.act({ resume: true }));
	const fresh = el("button", "neon-btn", "NEW GAME");
	fresh.type = "button";
	fresh.dataset.resume = "no";
	fresh.disabled = !isHost();
	fresh.addEventListener("click", () => {
		store.set("resume", null);
		arcade.act({ resume: false });
	});
	go.append(back, fresh);
	box.append(go);
	wrap.append(box);
}

/**
 * The players' strip. A race: each racer's score and tallest stack. Turns:
 * everybody's score, the player on turn lit, and "+N" by the swiper's name
 * for each swipe that scores. Kept in place between views, so a "+N" lasts
 * its moment whatever comes next.
 */
const stripEls = new Map(); // id → { r, nm, b, sub }
function renderRace() {
	const turns = turnsMode();
	raceBox.classList.toggle("turns", turns);
	const all = turns ? state.players : state.players.filter((id) => !state.left?.[id]);
	raceBox.hidden = all.length < 2 || state.phase === "over";
	if (raceBox.hidden) return;
	const self = me();
	const order = turns ? all : [self, ...all.filter((x) => x !== self)].filter((id) => all.includes(id));
	if (turns) raceBox.style.setProperty("--cols", String(Math.min(4, order.length)));
	const key = `${turns}:${order.join(",")}`;
	if (raceBox.dataset.key !== key) {
		raceBox.dataset.key = key;
		raceBox.replaceChildren();
		stripEls.clear();
		for (const id of order) {
			const r = el("div", "st-racer");
			r.dataset.id = id;
			const nm = el("span", "nm");
			const b = el("b");
			const mini = turns ? null : el("span", "st-mini");
			const sub = turns ? null : el("span");
			r.append(...[mini, nm, b, sub].filter(Boolean));
			raceBox.append(r);
			stripEls.set(id, { r, nm, b, mini, sub });
		}
	}
	for (const id of order) {
		const x = stripEls.get(id);
		const p = state.progress[id] ?? {};
		const gone = !!state.left?.[id];
		const on = turns && state.phase === "play" && id === state.turn;
		x.r.classList.toggle("me", id === self && !shared());
		x.r.classList.toggle("on", on);
		x.r.classList.toggle("gone", turns && gone);
		x.r.classList.toggle("stuck", !turns && !!p.stuck);
		const name = nameOf(id);
		if (x.nm.textContent !== name) x.nm.textContent = name;
		x.b.textContent = fmt(p.score);
		if (x.mini) {
			x.mini.textContent = String(p.best || 1);
			x.mini.style.setProperty("--c", colourOf(p.best || 1));
			x.sub.textContent = p.stuck ? "full" : "";
		}
		x.r.setAttribute(
			"aria-label",
			turns
				? `${name}: ${p.score ?? 0} points${on ? ", on turn" : ""}${gone ? ", left" : ""}`
				: `${name}: ${p.score ?? 0} points, tallest stack ${p.best ?? 0}${p.stuck ? ", no space left" : ""}`,
		);
	}
}

/** Turns: "+N" by the swiper's name, for a moment. */
function gain(id, points) {
	const x = stripEls.get(id);
	if (!x || !points) return;
	x.r.querySelector(".st-gain")?.remove();
	const g = el("span", "st-gain", `+${fmt(points)}`);
	g.setAttribute("aria-hidden", "true");
	x.r.append(g);
	setTimeout(() => g.remove(), 1500);
}

function renderMsg() {
	if (!msg) return;
	let text = "";
	let big = false;
	if (turnsMode() && state.phase === "play" && game) {
		const who = state.turn;
		if (game.stuck) {
			text = "No space left for new chips.";
			big = true;
		} else if (timeLeft() <= 0) {
			text = "Time!";
			big = true;
		} else if (myTurn() && performance.now() < nudgeMsg) text = "Nothing moves that way. Still your turn.";
		else if (myTurn() && state.n < 2) text = "Your turn: swipe the board, use the arrow keys, or tap near an edge.";
		else if (!playing()) text = who ? `Watching: ${memberName(who)}'s turn.` : "Watching.";
		else if (state.target) text = `Build a stack of ${state.target} to win.`;
	} else if (!playing()) text = state.phase === "play" ? "Watching the race." : "";
	else if (state.phase === "play" && game) {
		if (game.stuck) {
			text = state.players.length > 1 ? "No space left for new chips. The race goes on — your score stands." : "No space left for new chips.";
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
	const winnerName = nameOf(state.winner);
	const why =
		state.end === "target"
			? `${winnerName} built a stack of ${state.target}`
			: state.end === "time"
				? "Time's up"
				: state.end === "called"
					? "Race called"
					: state.end === "empty"
						? "Everyone left"
						: "No space left for new chips";
	const top = ranking[0] ?? [];
	const title = solo
		? state.winner
			? `Stack of ${state.target}!`
			: `${why} · ${fmt(mine.score)} points`
		: state.winner
			? `${why}!`
			: top.length > 1
				? `${why} — a tie at ${fmt(state.progress[top[0]]?.score)}`
				: top.includes(self) && !shared()
					? `${why} — you win!`
					: `${why} — ${memberName(top[0])} wins`;
	const nodes = [el("h3", null, title)];
	if (!solo) {
		const rows = el("div", state.players.length > 4 ? "st-rows many" : "st-rows");
		ranking.forEach((slot, place) => {
			for (const id of slot) {
				const s = el("span");
				s.append(document.createTextNode(`${place + 1}. ${nameOf(id)} `), el("b", null, fmt(state.progress[id]?.score)), document.createTextNode(` · stack ${state.progress[id]?.best ?? 0}${state.left?.[id] ? " · left" : ""}`));
				rows.append(s);
			}
		});
		nodes.push(rows);
	}
	const b = best[state.size];
	const kept = state.how !== "turns"; // turns scores are a share of one board: not a best
	nodes.push(
		el(
			"div",
			"st-best",
			`${state.how === "turns" ? `Turns · ${state.n} swipes · ` : ""}${state.size} × ${state.size}${state.daily ? " · today's chips" : ""}${kept && b ? ` · your best ${fmt(b.score)}, a stack of ${b.stack}` : ""}`,
		),
	);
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
	const box = el("div", choosingNext ? "st-next choosing" : "st-next");
	const line = el("div", "st-next-line");
	const what = el("span");
	what.append(document.createTextNode("Next game: "), el("b", null, n.daily ? `${settingsLine({ ...n, twist: "normal" })} · today's chips (normal)` : settingsLine(n)));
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
		if (state.players.length > 1 && !sharing()) box.append(optionRow("Mode", MODE_ITEMS, n.mode, (mode) => pick({ mode })));
		box.append(optionRow("Challenge", TWIST_ITEMS(), n.twist, (twist) => pick({ twist })));
		box.append(optionRow("Board", SIZE_ITEMS(), n.size, (size) => pick({ size })));
		if (n.twist === "normal") box.append(optionRow("Game length", LENGTH_ITEMS, n.length, (length) => pick({ length }), "Length"));
		if (n.twist !== "sprint") box.append(optionRow("Target stack", TARGET_ITEMS, n.target, (target) => pick({ target }), "Target"));
		box.append(optionRow("Chips", [[false, "NEW"], [true, n.twist === "normal" ? "TODAY'S" : "TODAY'S (NORMAL)"]], n.daily, (daily) => pick({ daily })));
	}
	return box;
}

function renderHud() {
	if (state.phase === "setup") return setHud([{ key: "s", text: isHost() ? "Set up the game" : "Waiting for the host", className: "g-muted" }]);
	if (state.phase === "resume") return setHud([{ key: "s", text: "Your last game", className: "g-muted" }]);
	const parts = [];
	if (turnsMode()) {
		if (state.phase === "play" && state.turn) {
			const mine = state.turn === me() && playing() && !shared();
			parts.push({ key: "w", text: mine ? "Your turn" : `${memberName(state.turn)}'s turn`, className: mine ? "" : "g-turn" });
		}
	} else if (game && playing()) {
		parts.push({ key: "p", text: `${fmt(game.score)} points` });
		parts.push({ key: "b", text: `stack ${game.best}`, className: "g-muted" });
	}
	if (state.phase === "play" && state.ms) {
		const left = timeLeft();
		parts.push({ key: "t", text: SU.clock(Math.max(0, left)), className: left < 15_000 ? "g-warn" : "g-muted" });
	} else if (state.phase === "play") parts.push({ key: "t", text: "no limit", className: "g-muted" });
	setHud(parts);
}

function render() {
	if (!arcade.party) return;
	if (state.phase === "setup") {
		renderSetup();
	} else if (state.phase === "resume") {
		renderResume();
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
	// Turns scores are a share of one board, not comparable with a board of one's own: no best from them.
	if (playing() && p && state.how !== "turns" && !shared()) {
		const b = best[state.size] ?? { score: 0, stack: 0 };
		if (p.score > b.score || p.best > b.stack) {
			best = { ...best, [state.size]: { score: Math.max(b.score, p.score), stack: Math.max(b.stack, p.best) } };
			store.set("best", best);
		}
	}
	store.set("current", null);
	// A finished game is not offered again.
	if (isHost() && storage.resume) store.set("resume", null);
	if (state.winner && state.winner === me()) feel.win();
}

/**
 * Alone (bots allowed), the host's phone keeps the game while it is on: the
 * rules' snapshot on every change — at once, or when 300 ms have passed since
 * the last one (a big table's bots change it several times a second) — every
 * 5 s while it runs (the clock), and as the page is hidden. A reload gives
 * the page no time to say anything (the shell is unloading too), so what was
 * kept before it is what RESUME takes back.
 */
const KEEP_EVERY_MS = 300;
let keepTimer = 0;
let keptAt = -Infinity;
function keepGame(now = false) {
	if (!isHost() || !state.keep || state.phase !== "play") return;
	const put = () => {
		clearTimeout(keepTimer);
		keepTimer = 0;
		if (!isHost() || !state.keep || state.phase !== "play") return;
		keptAt = performance.now();
		try {
			store.set("resume", { v: 1, at: Date.now(), snap: rules.snapshot() });
		} catch {}
	};
	const wait = now ? 0 : keptAt + KEEP_EVERY_MS - performance.now();
	if (wait <= 0) return put();
	if (!keepTimer) keepTimer = setTimeout(put, wait);
}
addEventListener("visibilitychange", () => {
	if (document.visibilityState === "hidden") keepGame(true);
});
addEventListener("pagehide", () => keepGame(true));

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
	if (state.phase === "setup" || state.phase === "resume") {
		game = null;
		board = null;
		sent = null;
	} else if (turnsMode()) {
		// Everyone sees the shared board, players and watchers alike.
		if (!board) {
			buildPlay();
			game = null;
		}
		syncShared();
	} else if (state.seed != null && playing() && game?.match !== state.match) {
		openGame();
		geo = null; // a new board: drawn afresh once the screen around it is (below)
	}
	if (state.phase === "play") {
		// The race clock: from the host's, as this view says it, once per race.
		const start = performance.now() - (state.elapsed ?? 0);
		if (clockMatch !== state.match || Math.abs(start - raceStart) > 1500) raceStart = start;
		clockMatch = state.match;
		if (isHost()) {
			// Alone there is no mode to pick: the one kept stays for the next table with friends or bots.
			const mode = state.how === "alone" ? SU.settingsOf(store.get("settings")).mode : state.mode;
			// What the host picked, not what a challenge set for itself.
			const settings = { size: state.size, length: state.picked?.length ?? state.length, target: state.picked?.target ?? state.target, mode, twist: state.twist };
			if (JSON.stringify(settings) !== JSON.stringify(store.get("settings"))) store.set("settings", settings);
		}
	}
	if (state.phase === "over") finish();
	render();
	if (board && !geo) layout();
	keepGame();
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

let ticks = 0;
setInterval(() => {
	if (state.phase !== "play") return;
	renderHud();
	if (state.ms && timeLeft() <= 0 && playing()) {
		timeUp();
		renderMsg();
	}
	if (++ticks % 20 === 0) keepGame();
}, 250);

arcade.init.then((init) => {
	storage = { ...(init?.storage ?? {}), ...storage };
	best = store.get("best") ?? {};
	render();
});

/** For the tests: the game as this phone sees it, and its own board (in turns, the shared one as shown). */
arcade.debug = () => ({
	phase: state.phase,
	match: state.match,
	size: state.size,
	length: state.length,
	target: state.target,
	mode: state.mode,
	how: state.how,
	daily: state.daily,
	seed: state.seed,
	you: me(),
	players: [...state.players],
	turn: state.turn ?? null,
	myTurn: myTurn(),
	n: state.n ?? 0,
	busy: animUntil > performance.now() || sent != null,
	progress: JSON.parse(JSON.stringify(state.progress)),
	winner: state.winner,
	end: state.end,
	gone: { ...state.left },
	keep: !!state.keep,
	resume: state.resume ? { ...state.resume } : null,
	kept: !!storage.resume,
	board: game ? game.board.slice() : null,
	score: turnsMode() ? (state.progress[me()]?.score ?? null) : (game?.score ?? null),
	best: game?.best ?? null,
	moves: turnsMode() ? (state.n ?? null) : (game?.moves ?? null),
	stuck: game?.stuck ?? null,
	left: state.ms ? Math.round(timeLeft()) : null,
	geo: geo ? { ...geo } : null,
});
