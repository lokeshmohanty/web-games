// pairs/pairs.js — Pairs: the page.
//
// A shared memory board: flip two cards each turn, match to score and go again,
// miss to flip back and pass the turn. Everyone sees every flip.

const { game, GRID_SPEC, THEMES, DIFFICULTIES } = pairsRules;

// The host's last choices open a first game's pick screen.
let storage = {};
arcade.managed(game({ host: () => arcade.party?.host ?? null }));

// ------------------------------------------------------------------ chrome

const style = document.createElement("style");
style.textContent = `
	:root {
		--card-size: min(18vmin, 70px);
		--card-gap: 6px;
		--board-padding: 12px;
		--flip-duration: 300ms;
	}
	.g-stage { position: absolute; inset: 0; display: flex; flex-direction: column;
		align-items: center; justify-content: center; gap: 8px;
		padding: calc(env(safe-area-inset-top) + 52px) max(12px, env(safe-area-inset-right))
			max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }
	.g-fill { flex: 1 1 auto; min-height: 0; width: 100%; display: flex; flex-direction: column;
		align-items: center; justify-content: center; gap: 8px; }
	.g-hud { display: flex; flex-wrap: wrap; align-items: center; justify-content: center;
		gap: 4px 14px; min-height: 1.5em; font-size: clamp(0.85rem, 3vw, 1.1rem); color: var(--accent);
		text-shadow: 0 0 8px var(--accent-glow); text-align: center; }
	.g-hud .g-muted { color: var(--muted); text-shadow: none; }
	.g-overlay { position: absolute; inset: 0; display: flex; flex-direction: column;
		align-items: center; justify-content: center; gap: 16px; padding: 24px;
		background: color-mix(in oklch, var(--bg) 85%, transparent); z-index: 10; }
	.g-overlay p { color: var(--muted); margin: 0; }
	.p { display: flex; flex-direction: column; gap: 10px; align-items: center; width: 100%; }
	.p-board-wrap { display: flex; justify-content: center; align-items: center; width: 100%; overflow: auto; }
	.p-board { display: grid; gap: var(--card-gap); padding: var(--board-padding);
		background: var(--surface); border-radius: 12px; box-shadow: 0 4px 16px color-mix(in oklch, var(--ink) 15%, transparent);
		touch-action: pan-x pan-y; }
	.p-card { width: var(--card-size); height: var(--card-size); position: relative;
		perspective: 800px; cursor: pointer; user-select: none; }
	.p-card-inner { position: relative; width: 100%; height: 100%; text-align: center;
		transition: transform var(--flip-duration); transform-style: preserve-3d; }
	.p-card.flipped .p-card-inner { transform: rotateY(180deg); }
	.p-card-front, .p-card-back { position: absolute; inset: 0; backface-visibility: hidden;
		display: flex; align-items: center; justify-content: center;
		border-radius: 8px; font-size: calc(var(--card-size) * 0.55); }
	.p-card-front { background: linear-gradient(135deg, var(--accent) 0%, color-mix(in oklch, var(--accent) 60%, var(--surface)) 100%);
		box-shadow: 0 2px 8px color-mix(in oklch, var(--accent) 30%, transparent); }
	.p-card-front::after { content: "?"; color: var(--bg); font-size: calc(var(--card-size) * 0.4); font-weight: bold; }
	.p-card-back { background: var(--bg); transform: rotateY(180deg);
		border: 2px solid var(--accent); color: var(--ink); }
	.p-card.turn .p-card-front { box-shadow: 0 0 0 3px var(--accent), 0 4px 12px color-mix(in oklch, var(--accent) 40%, transparent); }
	.p-card.matched .p-card-back { background: color-mix(in oklch, var(--good) 20%, var(--bg));
		border-color: var(--good); animation: p-match 260ms ease-out; }
	@keyframes p-match { 0% { transform: rotateY(180deg) scale(1); } 50% { transform: rotateY(180deg) scale(1.1); } 100% { transform: rotateY(180deg) scale(1); } }
	@media (prefers-reduced-motion: reduce) {
		.p-card-inner { transition: none; }
		.p-card.matched .p-card-back { animation: none; }
	}
	.p-race { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; width: 100%; }
	.p-racer { display: flex; flex-direction: column; gap: 2px; min-width: 72px; flex: 1 1 72px;
		max-width: 120px; font-size: 0.7rem; color: var(--ink-2); padding: 6px 8px;
		background: var(--surface); border-radius: 6px; }
	.p-racer.me { color: var(--accent); border: 1px solid color-mix(in oklch, var(--accent) 40%, var(--rule)); }
	.p-racer.turn { box-shadow: 0 0 0 2px var(--accent); }
	.p-racer span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.p-racer .p-score { font-size: 1.1rem; font-weight: bold; color: var(--accent); }
	.p-opt { display: flex; flex-direction: column; gap: 4px; width: 100%; }
	.p-opt > span { font-size: 0.75rem; color: var(--ink-2); letter-spacing: 0.06em; }
	.p-opt > div { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
	.p-opt button { min-height: 44px; border-radius: 8px; border: 2px solid var(--rule); background: var(--surface);
		color: var(--ink); font: inherit; font-size: 0.85rem; cursor: pointer; }
	.p-opt button.on { border-color: var(--accent); color: var(--accent); }
	.p-pick { display: flex; flex-direction: column; gap: 12px; align-items: center; width: 100%; max-width: 380px; }
	.p-pick h2 { margin: 0; font-weight: normal; font-size: 1.6rem; color: var(--ink); }
	.p-levels { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; width: 100%; }
	.p-levels button { min-height: 52px; border-radius: 8px; border: 2px solid var(--rule);
		background: var(--surface); color: var(--ink); font: inherit; cursor: pointer;
		display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; }
	.p-levels button small { font-size: 0.75rem; color: var(--ink-3); }
	.p-levels button.on { border-color: var(--accent); color: var(--accent); }
	.p-go { display: flex; flex-direction: column; gap: 8px; width: 100%; }
	.p-go .neon-btn { min-height: 48px; width: 100%; }
	.p-hint { font-size: 0.76rem; color: var(--ink-2); text-align: center; line-height: 1.45; }
	.p-msg { min-height: 1.2em; font-size: 0.78rem; color: var(--ink-2); text-align: center; }
	/* Focus for keyboard navigation */
	.p-card:focus { outline: 2px solid var(--accent); outline-offset: 2px; }
	.p-card:focus .p-card-front { box-shadow: 0 0 0 3px var(--accent); }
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
const wrap = el("div", "p");
const fill = el("div", "g-fill");
fill.append(wrap);
stage.append(hud, fill);
const overlay = el("div", "overlay g-overlay");
overlay.hidden = true;
document.body.append(stage, overlay);

/** The status line. */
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

// ------------------------------------------------------------------ state

let state = { match: 0, phase: "pick", grid: "4x4", theme: "emoji", difficulty: "normal", cards: [], flipped: [], pending: null, turn: null, scores: {}, moves: 0, remaining: 0, winner: null, players: [], bots: [] };

const store = {
	get: (key) => storage[key],
	set(key, value) {
		storage[key] = value;
		arcade.send("store.set", { key, value });
	},
};

let boardEl = null;
let cardEls = [];
let selectedCard = null;
let finishedMatch = 0;

const me = () => arcade.party?.self ?? null;
const isHost = () => arcade.isHost();
const nameOf = (id) => arcade.party?.members.find((m) => m.id === id)?.name ?? id;
const isBot = (id) => state.bots.includes(id);

// Main render dispatcher
function render() {
	onState();
	setHudFromState();
}

// ------------------------------------------------------------------ the board

function openBoard() {
	const spec = GRID_SPEC[state.grid];
	const cols = spec.cols;

	// Create board container.
	if (boardEl) boardEl.remove();
	boardEl = el("div", "p-board-wrap");
	const board = el("div", "p-board");
	board.style.gridTemplateColumns = `repeat(${cols}, var(--card-size))`;
	boardEl.append(board);

	// Create cards.
	cardEls = [];
	for (let i = 0; i < state.cards.length; i++) {
		const card = el("div", "p-card");
		card.dataset.index = i;
		card.setAttribute("role", "button");
		card.setAttribute("tabindex", "0");
		card.setAttribute("aria-label", `Card ${i + 1}`);

		const inner = el("div", "p-card-inner");
		const front = el("div", "p-card-front");
		const back = el("div", "p-card-back");
		back.textContent = state.cards[i].value;

		inner.append(front, back);
		card.append(inner);
		board.append(card);
		cardEls.push(card);

		// Click handler.
		card.addEventListener("click", () => flipCard(i));
		// Keyboard handler.
		card.addEventListener("keydown", (e) => {
			if (e.key === "Enter" || e.key === " ") {
				e.preventDefault();
				flipCard(i);
			}
		});
	}

	wrap.append(boardEl);
	render();
}

function flipCard(idx) {
	if (state.phase !== "play") return;
	if (state.turn !== me()) return;
	if (state.pending) return;
	if (state.flipped.includes(idx)) return;

	arcade.act({ flip: idx });
	feel.tap();
}

function renderBoard() {
	if (!boardEl) return;

	for (let i = 0; i < cardEls.length; i++) {
		const card = cardEls[i];
		const flipped = state.flipped.includes(i);
		const isPending = state.pending && (state.pending.card1 === i || state.pending.card2 === i);

		card.classList.toggle("flipped", flipped || isPending);
		card.classList.toggle("turn", state.turn === me());
	}
}

function renderRace() {
	// Remove old race.
	const oldRace = wrap.querySelector(".p-race");
	if (oldRace) oldRace.remove();

	const race = el("div", "p-race");
	for (const id of state.players) {
		const racer = el("div", "p-racer");
		racer.dataset.id = id;
		if (id === me()) racer.classList.add("me");
		if (id === state.turn) racer.classList.add("turn");

		const name = el("span", "p-name", nameOf(id));
		const score = el("span", "p-score", state.scores[id] ?? 0);
		racer.append(name, score);
		race.append(racer);
	}
	wrap.append(race);
}

// ------------------------------------------------------------------ the end

function finish() {
	if (finishedMatch === state.match) return;
	finishedMatch = state.match;

	const self = me();
	const title = state.winner ? `${nameOf(state.winner)} WINS` : "TIE";

	overlay.innerHTML = "";
	const h2 = el("h2", "", title);
	overlay.append(h2);

	// Standings.
	const scores = Object.entries(state.scores).sort((a, b) => b[1] - a[1]);
	const standings = el("div", "p-race");
	for (const [id, score] of scores) {
		const racer = el("div", "p-racer");
		if (id === me()) racer.classList.add("me");
		const name = el("span", "p-name", nameOf(id));
		const s = el("span", "p-score", score);
		racer.append(name, s);
		standings.append(racer);
	}
	overlay.append(standings);

	// Details.
	const details = el("div", "", "");
	details.style.cssText = "text-align: center; color: var(--ink-2); font-size: 0.85rem;";
	details.innerHTML = `
		<p>Grid: ${state.grid} · Theme: ${state.theme}</p>
		<p>Moves: ${state.moves} · Pairs: ${scores[0]?.[1] ?? 0}</p>
	`;
	overlay.append(details);

	// CHANGE button for host.
	if (isHost()) {
		const change = el("button", "neon-btn", "CHANGE");
		change.onclick = () => {
			overlay.hidden = true;
			state.phase = "pick";
			render();
		};
		overlay.append(change);
	}

	// CONTINUE for others.
	const cont = el("button", "neon-btn", "CONTINUE");
	cont.onclick = () => {
		overlay.hidden = true;
		state.phase = "pick";
		render();
	};
	overlay.append(cont);

	overlay.hidden = false;
	feel.win();
}

// ------------------------------------------------------------------ setup

function openSetup() {
	overlay.innerHTML = "";

	const h2 = el("h2", "", "PAIRS");
	overlay.append(h2);

	// Grid size.
	const gridLabel = el("span", "", "GRID");
	const gridDiv = el("div", "");
	for (const g of ["4x4", "4x6", "6x6"]) {
		const btn = el("button", state.grid === g ? "on" : "");
		btn.textContent = g;
		btn.onclick = () => {
			if (!isHost()) return;
			state.grid = g;
			store.set("pairs:grid", g);
			openSetup();
		};
		gridDiv.append(btn);
	}
	overlay.append(gridLabel, gridDiv);

	// Theme.
	const themeLabel = el("span", "", "THEME");
	const themeDiv = el("div", "");
	for (const t of ["emoji", "shapes"]) {
		const btn = el("button", state.theme === t ? "on" : "");
		btn.textContent = t.toUpperCase();
		btn.onclick = () => {
			if (!isHost()) return;
			state.theme = t;
			store.set("pairs:theme", t);
			openSetup();
		};
		themeDiv.append(btn);
	}
	overlay.append(themeLabel, themeDiv);

	// Difficulty.
	const diffLabel = el("span", "", "BOTS");
	const diffDiv = el("div", "");
	for (const d of ["easy", "normal", "sharp"]) {
		const btn = el("button", state.difficulty === d ? "on" : "");
		btn.textContent = d.toUpperCase();
		btn.onclick = () => {
			if (!isHost()) return;
			state.difficulty = d;
			store.set("pairs:difficulty", d);
			openSetup();
		};
		diffDiv.append(btn);
	}
	overlay.append(diffLabel, diffDiv);

	// Start button.
	const go = el("button", "neon-btn", "START");
	go.onclick = () => {
		if (!isHost()) return;
		arcade.act({ start: true });
		overlay.hidden = true;
	};
	overlay.append(go);

	// Hint.
	const hint = el("p", "p-hint", "Flip two cards. Match to score and go again. Miss to flip back and pass the turn.");
	overlay.append(hint);

	overlay.hidden = false;
}

// ------------------------------------------------------------------ state changes

function onState() {
	if (state.phase === "pick") {
		overlay.hidden = true;
		openSetup();
	} else if (state.phase === "setup") {
		overlay.hidden = true;
	} else if (state.phase === "play") {
		if (!boardEl) openBoard();
		else renderBoard();
		renderRace();
		overlay.hidden = true;
	} else if (state.phase === "over") {
		finish();
	}
}

function setHudFromState() {
	const me_ = me();
	const turnName = state.turn ? nameOf(state.turn) : "";
	const turnColor = state.turn ? (state.turn === me_ ? "your" : `${turnName}'s`) : "";

	setHud([
		{ key: "turn", text: `${turnColor} turn`, className: state.turn === me_ ? "" : "g-muted" },
		{ key: "pairs", text: `Pairs: ${state.remaining}` },
		{ key: "moves", text: `Moves: ${state.moves}` },
	]);
}

// ------------------------------------------------------------------ init

arcade.on("view", ({ state: st }) => {
	state = st;
	onState();
	setHudFromState();
});

// Load saved settings.
try {
	const savedGrid = store.get("pairs:grid");
	const savedTheme = store.get("pairs:theme");
	const savedDiff = store.get("pairs:difficulty");
	if (savedGrid && GRID_SPEC[savedGrid]) state.grid = savedGrid;
	if (savedTheme && THEMES[savedTheme]) state.theme = savedTheme;
	if (savedDiff && DIFFICULTIES[savedDiff]) state.difficulty = savedDiff;
} catch {}

// Initial render.
state.phase = "pick";
onState();

// Signal ready.
arcade.ready();
