// pixel-logic/pixel-logic.js — Pixel Logic page
//
// A nonogram puzzle game: drag to fill or cross, tap fallback,
// clues dim when satisfied, pan/zoom for large puzzles.

const { SIZES, SIZE_IDS, MISTAKES_OUT: OUT = 3, clock, countCorrect } = pixelLogicRules;

// Host's last choices
let storage = {};
arcade.managed(pixelLogicRules.race({ host: () => arcade.party?.host ?? null, last: () => ({ sizeId: storage.sizeId, mistakes: storage.mistakes }) }));

// ------------------------------------------------------------------ chrome

const style = document.createElement("style");
style.textContent = `
	.g-stage { position: absolute; inset: 0; display: flex; flex-direction: column;
		align-items: center; justify-content: center; gap: 8px;
		padding: calc(env(safe-area-inset-top) + 52px) max(12px, env(safe-area-inset-right))
			max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }
	.g-fill { flex: 1 1 auto; min-height: 0; width: 100%; display: flex; flex-direction: column;
		align-items: center; justify-content: center; gap: 8px; overflow: auto; }
	.g-hud { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: center;
		gap: 4px 14px; min-height: 1.5em; font-size: clamp(0.85rem, 3vw, 1.1rem); color: var(--accent);
		text-shadow: 0 0 8px var(--accent-glow); text-align: center; }
	.g-hud .g-muted { color: var(--muted); text-shadow: none; }
	.g-overlay p { color: var(--muted); margin: 0; }
	.pl { display: flex; flex-direction: column; gap: 10px; align-items: center;
		width: 100%; max-width: 520px; }
	.pl-race { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; width: 100%; }
	.pl-racer { display: flex; flex-direction: column; gap: 3px; min-width: 76px; flex: 1 1 76px;
		max-width: 140px; font-size: 0.75rem; color: var(--ink-2); }
	.pl-racer.me { color: var(--accent); }
	.pl-racer span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.pl-bar { height: 5px; border-radius: 3px; background: var(--surface-2); overflow: hidden; }
	.pl-bar i { display: block; height: 100%; background: currentColor; transition: width 0.3s; }
	.pl-racer.out { opacity: 0.55; }
	
	/* Puzzle container with pan/zoom for large grids */
	.pl-viewport { position: relative; overflow: auto; max-width: 100%; max-height: 60vh;
		touch-action: pan-x pan-y pinch-zoom; }
	.pl-puzzle { display: inline-grid; gap: 0; background: var(--surface);
		border: 2px solid var(--ink); border-radius: 6px; padding: 8px;
		transform-origin: top left; }
	.pl-clue { display: flex; align-items: center; justify-content: center;
		font-size: var(--pl-clue, 0.75rem); color: var(--ink-2); padding: 2px 4px;
		white-space: pre; }
	.pl-clue.dim { opacity: 0.4; }
	.pl-clue.row { justify-content: flex-end; text-align: right; }
	.pl-clue.col { flex-direction: column; }
	.pl-cell { width: var(--pl-cell, 24px); height: var(--pl-cell, 24px);
		border: 1px solid var(--rule); background: var(--surface);
		cursor: pointer; user-select: none; touch-action: none;
		display: flex; align-items: center; justify-content: center;
		font-size: calc(var(--pl-cell, 24px) * 0.6); }
	.pl-cell:nth-child(5n) { border-right: 2px solid var(--ink); }
	.pl-cell:nth-child(n+26):nth-child(-n+30) { border-bottom: 2px solid var(--ink); }
	.pl-cell.filled { background: var(--accent); color: var(--bg); }
	.pl-cell.crossed::after { content: "×"; color: var(--ink-2); }
	.pl-cell.given { opacity: 0.5; }
	.pl-cell.bad { background: var(--danger); }
	.pl-cell.drag-over { outline: 2px solid var(--accent); }
	
	.pl-opt { display: flex; flex-direction: column; gap: 4px; width: 100%; }
	.pl-opt > span { font-size: 0.75rem; color: var(--ink-2); letter-spacing: 0.06em; }
	.pl-opt > div { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
	.pl-opt button { min-height: 44px; border-radius: 8px; border: 2px solid var(--rule); background: var(--surface);
		color: var(--ink); font: inherit; font-size: 0.85rem; cursor: pointer; }
	.pl-opt button.on { border-color: var(--accent); color: var(--accent); }
	.pl-pad { display: flex; gap: 8px; width: 100%; justify-content: center; }
	.pl-pad button { min-height: 44px; min-width: 80px; border-radius: 8px; border: 2px solid var(--rule);
		background: var(--surface); color: var(--ink); font: inherit; cursor: pointer; }
	.pl-pad button.on { border-color: var(--accent); color: var(--accent); }
	.pl-msg { min-height: 1.2em; font-size: 0.78rem; color: var(--ink-2); text-align: center; }
	.pl-pick { display: flex; flex-direction: column; gap: 12px; align-items: center; width: 100%; max-width: 380px; }
	.pl-pick h2 { margin: 0; font-weight: normal; font-size: 1.6rem; color: var(--ink); }
	.pl-sizes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; width: 100%; }
	.pl-sizes button { min-height: 52px; border-radius: 8px; border: 2px solid var(--rule);
		background: var(--surface); color: var(--ink); font: inherit; cursor: pointer;
		display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; }
	.pl-sizes button small { font-size: 0.75rem; color: var(--ink-3); }
	.pl-sizes button.on { border-color: var(--accent); color: var(--accent); }
	.pl-go { display: flex; flex-direction: column; gap: 8px; width: 100%; }
	.pl-hint { font-size: 0.76rem; color: var(--ink-2); text-align: center; line-height: 1.45; }
	@media (prefers-reduced-motion: reduce) { .pl-cell { transition: none; } }
`;
document.head.append(style);

const el = (tag, className, text) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text != null) node.textContent = String(text);
	return node;
};

const stage = el("div", "g-stage");
const hud = el("div", "g-hud");
hud.setAttribute("role", "status");
hud.setAttribute("aria-live", "polite");
const wrap = el("div", "pl");
const fill = el("div", "g-fill");
fill.append(wrap);
stage.append(hud, fill);
const overlay = el("div", "overlay g-overlay");
overlay.hidden = true;
document.body.append(stage, overlay);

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

let state = { match: 0, phase: "pick", sizeId: null, size: null, mistakes: "unlimited", out: {}, daily: null, solution: null, rowClues: null, colClues: null, progress: {}, times: {}, winner: null, players: [] };

const store = {
	get: (key) => storage[key],
	set(key, value) {
		storage[key] = value;
		arcade.send("store.set", { key, value });
	},
};

let sizeId = "small";
let board = null;
let mode = "fill"; // "fill" or "cross"
let selectedCell = -1;
let finishedMatch = 0;

const me = () => arcade.party?.self ?? null;
const isHost = () => arcade.isHost();
const nameOf = (id) => arcade.party?.members.find((m) => m.id === id)?.name ?? "Player";
const playing = () => state.players.includes(me());
const isOut = () => !!state.out?.[me()];

// --------------------------------------------------------------- the board

function openBoard() {
	const size = state.size;
	const solution = state.solution;
	board = {
		match: state.match,
		size,
		solution,
		grid: Array.from({ length: size }, () => Array(size).fill(0)), // 0=empty, 1=filled, 2=crossed
		startedAt: performance.now(),
		mistakes: 0,
	};
	selectedCell = -1;
	mode = "fill";
	report();
	render();
}

const elapsed = () => board ? performance.now() - board.startedAt : 0;
const totalCells = () => board ? board.size * board.size : 0;

function save() {
	if (!board) return;
	store.set("current", {
		size: board.size,
		grid: board.grid.map(row => row.join("")).join(","),
		mistakes: board.mistakes,
		elapsed: Math.round(elapsed()),
	});
}

function report() {
	if (!board || !playing() || state.phase !== "play") return;
	const correct = countCorrect(board.grid, board.solution, board.size);
	const total = totalCells();
	const done = correct === total;
	arcade.act({
		progress: { match: state.match, correct, total, ms: done ? Math.round(elapsed()) : null, mistakes: board.mistakes },
	});
}

function toggleCell(r, c) {
	if (!board || state.phase !== "play" || !playing() || isOut()) return;
	if (board.grid[r][c] === 0) {
		board.grid[r][c] = mode === "fill" ? 1 : 2;
	} else {
		board.grid[r][c] = 0;
	}
	if (mode === "fill" && board.grid[r][c] === 1 && board.grid[r][c] !== board.solution[r][c]) {
		board.mistakes++;
		feel.boom?.();
	} else {
		feel.tap();
	}
	save();
	report();
	render();
}

function fillRange(r1, c1, r2, c2) {
	const dr = Math.sign(r2 - r1) || 0;
	const dc = Math.sign(c2 - c1) || 0;
	let r = r1, c = c1;
	while (r === r2 && c === c2 || (dr === 0 || r !== r2) && (dc === 0 || c !== c2)) {
		if (r >= 0 && r < board.size && c >= 0 && c < board.size) {
			const was = board.grid[r][c];
			toggleCell(r, c);
		}
		r += dr;
		c += dc;
		if (dr === 0 && dc === 0) break;
	}
}

/** Check if a row clue is satisfied. */
function rowSatisfied(r) {
	const clues = state.rowClues[r];
	const row = board.grid[r];
	const actual = [];
	let count = 0;
	for (let c = 0; c < board.size; c++) {
		if (row[c] === 1) count++;
		else if (count > 0) { actual.push(count); count = 0; }
	}
	if (count > 0) actual.push(count);
	if (!clues || clues.length === 0) return actual.length === 0;
	if (actual.length !== clues.length) return false;
	return actual.every((v, i) => v === clues[i]);
}

/** Check if a col clue is satisfied. */
function colSatisfied(c) {
	const clues = state.colClues[c];
	const col = board.grid.map(row => row[c]);
	const actual = [];
	let count = 0;
	for (let r = 0; r < board.size; r++) {
		if (col[r] === 1) count++;
		else if (count > 0) { actual.push(count); count = 0; }
	}
	if (count > 0) actual.push(count);
	if (!clues || clues.length === 0) return actual.length === 0;
	if (actual.length !== clues.length) return false;
	return actual.every((v, i) => v === clues[i]);
}

// The host deals.
function startPuzzle() {
	if (!isHost()) return;
	arcade.act({ start: "new", sizeId: state.sizeId ?? sizeId });
}

function onState() {
	if (state.phase !== "pick" && state.solution && board?.match !== state.match) openBoard();
	if (state.phase === "pick") board = null;
	if (state.phase === "over") finish();
	else overlay.hidden = true;
	render();
}

// ------------------------------------------------------------------ the end

function finish() {
	const self = me();
	const mine = state.times[self] ?? (board ? Math.round(elapsed()) : null);
	const solo = state.players.length === 1;

	if (finishedMatch !== state.match) {
		finishedMatch = state.match;
		if (state.winner === self && mine != null) {
			const key = `${state.size}x${state.size}`;
			const saved = store.get("best") || {};
			if (!saved[key] || saved[key] > mine) {
				store.set("best", { ...saved, [key]: mine });
			}
		}
		store.set("current", null);
	}

	const winnerName = state.winner === self ? "You" : nameOf(state.winner);
	const title = !state.winner ? "UNSOLVED" : solo ? `SOLVED IN ${clock(mine ?? 0)}` : state.winner === self ? "YOU WIN!" : `${winnerName.toUpperCase()} WINS`;
	overlay.replaceChildren(el("h1", null, title));
	if (!solo) {
		const total = totalCells();
		for (const id of state.players) {
			const name = id === self ? "You" : nameOf(id);
			const pct = Math.round((state.progress[id] / total) * 100);
			overlay.append(el("p", null, `${name} — ${pct}%${state.out?.[id] ? " · out" : ""}${state.times[id] != null ? ` · ${clock(state.times[id])}` : ""}`));
		}
	}
	overlay.hidden = false;
}

// --------------------------------------------------------------- the screens

function renderPick() {
	wrap.replaceChildren();
	const pick = el("div", "pl-pick");
	pick.append(el("h2", null, "Pixel Logic"));
	if (!isHost()) {
		pick.append(el("div", "pl-hint", "The host is picking a puzzle. Everybody gets the same one — first to finish wins."));
		pick.append(el("div", "pl-hint", `${SIZES[state.sizeId]?.label || "5×5"} · ${state.mistakes === "penalty" ? "3 mistakes = out" : "unlimited"}`));
		wrap.append(pick);
		return;
	}
	pick.append(el("div", "pl-hint", state.players.length > 1
		? "Fill cells to reveal the picture. First to finish wins."
		: "Fill cells to match the clues. Rows and columns show how many cells to fill."));
	const sizes = el("div", "pl-sizes");
	for (const id of SIZE_IDS) {
		const b = el("button", id === sizeId ? "on" : "");
		b.type = "button";
		b.dataset.sizeId = id;
		b.append(el("span", null, SIZES[id].label));
		const saved = store.get("best");
		if (saved && saved[SIZES[id].label]) {
			b.append(el("small", null, `best ${clock(saved[SIZES[id].label])}`));
		}
		b.addEventListener("click", () => {
			sizeId = id;
			store.set("sizeId", sizeId);
			arcade.act({ sizeId: id });
			render();
		});
		sizes.append(b);
	}
	pick.append(sizes);
	const opt = el("div", "pl-opt");
	opt.setAttribute("role", "group");
	opt.setAttribute("aria-label", "Mistakes");
	const row = el("div");
	for (const [id, label] of [["unlimited", "UNLIMITED"], ["penalty", "3 AND OUT"]]) {
		const b = el("button", state.mistakes === id ? "on" : "", label);
		b.type = "button";
		b.dataset.mistakes = id;
		b.addEventListener("click", () => {
			store.set("mistakes", id);
			arcade.act({ mistakes: id });
		});
		row.append(b);
	}
	opt.append(el("span", null, "MISTAKES"), row);
	pick.append(opt);
	const go = el("div", "pl-go");
	const fresh = el("button", "neon-btn", "START");
	fresh.type = "button";
	fresh.addEventListener("click", startPuzzle);
	go.append(fresh);
	pick.append(go);
	wrap.append(pick);
}

let cells = [];
let modeButton = null;
let raceBox = null;
let puzzleEl = null;
let msg = null;

function buildPlay() {
	wrap.replaceChildren();
	raceBox = el("div", "pl-race");
	
	const viewport = el("div", "pl-viewport");
	puzzleEl = el("div", "pl-puzzle");
	puzzleEl.setAttribute("role", "grid");
	
	// Top clues
	const spacer = el("div", null, "");
	spacer.style.width = "40px";
	puzzleEl.append(spacer);
	for (let c = 0; c < state.size; c++) {
		const clue = el("div", "pl-clue col");
		const clues = state.colClues[c];
		clue.textContent = clues ? clues.join("\n") : "";
		puzzleEl.append(clue);
	}
	
	// Row clues and cells
	for (let r = 0; r < state.size; r++) {
		const clue = el("div", "pl-clue row");
		const clues = state.rowClues[r];
		clue.textContent = clues ? clues.join(" ") : "";
		puzzleEl.append(clue);
		
		for (let c = 0; c < state.size; c++) {
			const cell = el("button", "pl-cell");
			cell.type = "button";
			cell.dataset.r = r;
			cell.dataset.c = c;
			cell.setAttribute("aria-label", `row ${r + 1}, column ${c + 1}`);
			puzzleEl.append(cell);
			cells.push(cell);
		}
	}
	
	viewport.append(puzzleEl);
	
	msg = el("div", "pl-msg");
	const pad = el("div", "pl-pad");
	modeButton = el("button", "on", "FILL MODE");
	modeButton.type = "button";
	modeButton.addEventListener("click", () => {
		mode = mode === "fill" ? "cross" : "fill";
		modeButton.className = mode === "fill" ? "on" : "";
		modeButton.textContent = mode === "fill" ? "FILL MODE" : "CROSS MODE";
		feel.tap();
		render();
	});
	const clear = el("button", "", "CLEAR");
	clear.type = "button";
	clear.addEventListener("click", () => {
		if (board) {
			board.grid = Array.from({ length: board.size }, () => Array(board.size).fill(0));
			feel.tap();
			save();
			report();
			render();
		}
	});
	pad.append(modeButton, clear);
	
	wrap.append(raceBox, viewport, msg, pad);
	sizeCells();
}

function sizeCells() {
	const size = state.size;
	const cellSize = Math.max(18, Math.min(32, (wrap.offsetWidth - 40) / size));
	puzzleEl.style.setProperty("--pl-cell", `${cellSize}px`);
	puzzleEl.style.setProperty("--pl-clue", `${Math.max(10, cellSize * 0.5)}px`);
}

function renderPlay() {
	if (!wrap.querySelector(".pl-puzzle")) buildPlay();
	if (!board) return;
	
	const total = totalCells();
	const self = me();
	
	raceBox.replaceChildren();
	const ids = state.players;
	if (ids.length > 1) {
		for (const id of [self, ...ids.filter((x) => x !== self)]) {
			if (!ids.includes(id)) continue;
			const r = el("div", "pl-racer" + (id === self ? " me" : "") + (state.out?.[id] ? " out" : ""));
			const done = state.progress[id] ?? 0;
			r.append(el("span", null, `${id === self ? "You" : nameOf(id)} ${state.out?.[id] ? "OUT" : `${Math.round((done / total) * 100)}%`}`));
			const bar = el("div", "pl-bar");
			const fillBar = el("i");
			fillBar.style.width = `${(done / total) * 100}%`;
			bar.append(fillBar);
			r.append(bar);
			raceBox.append(r);
		}
	}
	
	const canPlay = playing() && state.phase === "play" && !isOut();
	const out = isOut();
	
	for (let r = 0; r < board.size; r++) {
		for (let c = 0; c < board.size; c++) {
			const i = r * board.size + c;
			const cell = cells[i];
			const val = board.grid[r][c];
			let cls = "pl-cell";
			if (val === 1) cls += " filled";
			if (val === 2) cls += " crossed";
			if (selectedCell === i) cls += " drag-over";
			cell.className = cls;
			cell.setAttribute("aria-label", `row ${r + 1}, column ${c + 1}, ${val === 1 ? "filled" : val === 2 ? "crossed" : "empty"}`);
		}
	}
	
	// Update clue dimming
	for (let c = 0; c < state.size; c++) {
		const clue = puzzleEl.querySelector(`.pl-clue.col:nth-child(${c + 2})`);
		if (clue) clue.className = "pl-clue col" + (colSatisfied(c) ? " dim" : "");
	}
	for (let r = 0; r < state.size; r++) {
		const clue = puzzleEl.querySelector(`.pl-clue.row:nth-child(${(r * (state.size + 1) + 1) + 1})`);
		if (clue) clue.className = "pl-clue row" + (rowSatisfied(r) ? " dim" : "");
	}
	
	modeButton.disabled = !canPlay;
	clear.disabled = !canPlay;
	
	msg.textContent = !playing() ? "Watching the race."
		: out ? (state.players.length > 1 ? "3 mistakes: you're out." : "3 mistakes: out.")
		: mode === "fill" ? "FILL: tap or drag to fill cells" : "CROSS: tap or drag to mark empty cells";
}

function renderHud() {
	if (state.phase === "pick") setHud([{ key: "s", text: "Pick a puzzle", className: "g-muted" }]);
	else setHud([
		{ key: "s", text: `${SIZES[state.sizeId]?.label || "5×5"}${state.daily ? " · Daily" : ""}` },
		{ key: "t", text: clock(elapsed()), className: "g-muted" },
	]);
}

function render() {
	if (!arcade.party) return;
	if (state.phase === "pick") {
		cells = [];
		renderPick();
	} else {
		renderPlay();
	}
	renderHud();
}

// --------------------------------------------------------------- drag to fill

let dragStart = null;
let dragCurrent = null;

wrap.addEventListener("pointerdown", (e) => {
	const cell = e.target.closest(".pl-cell");
	if (!cell || !canPlay || board?.grid == null) return;
	e.preventDefault();
	const r = Number(cell.dataset.r);
	const c = Number(cell.dataset.c);
	dragStart = { r, c };
	dragCurrent = { r, c };
	selectedCell = r * board.size + c;
	toggleCell(r, c);
	cell.setPointerCapture?.(e.pointerId);
});

wrap.addEventListener("pointermove", (e) => {
	if (!dragCurrent) return;
	const cell = e.target.closest(".pl-cell");
	if (cell) {
		const r = Number(cell.dataset.r);
		const c = Number(cell.dataset.c);
		if (r !== dragCurrent.r || c !== dragCurrent.c) {
			dragCurrent = { r, c };
			fillRange(dragStart.r, dragStart.c, r, c);
		}
	}
});

wrap.addEventListener("pointerup", (e) => {
	dragStart = null;
	dragCurrent = null;
	selectedCell = -1;
	render();
});

// ------------------------------------------------------------------ the input

arcade.on("view", ({ state: next }) => {
	state = next;
	onState();
});
arcade.on("roster", () => render());
setInterval(() => {
	if (state.phase === "play") renderHud();
}, 1000);
addEventListener("resize", sizeCells);

arcade.init.then((init) => {
	storage = init.storage ?? {};
	sizeId = SIZE_IDS.includes(store.get("sizeId")) ? store.get("sizeId") : "small";
	render();
});

arcade.debug = () => ({
	phase: state.phase,
	match: state.match,
	sizeId: state.sizeId,
	size: state.size,
	mistakes: state.mistakes,
	out: { ...(state.out ?? {}) },
	daily: state.daily,
	solution: state.solution,
	rowClues: state.rowClues,
	colClues: state.colClues,
	progress: { ...state.progress },
	winner: state.winner,
	grid: board ? board.grid.map(row => row.join("")).join(",") : null,
});
