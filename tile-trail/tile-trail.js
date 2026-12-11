// tile-trail/tile-trail.js — Tile Trail, a mahjong-style tile-matching race.
//
// Alone it is plain solitaire: match pairs of free tiles to clear the board.
// With friends (or bots) everybody gets the same layout and the first to
// clear wins, watching each other's progress as they go.
//
// The rules are tile-trail-rules.js `race()`: the platform runs them on the
// host, sends every phone its view, polls the bots, reports the result and
// draws the end card. This file is the page: the board this phone plays on.

const { LEVELS, LEVEL_IDS, remainingTiles, isValidMove, removePair, findMatchingPairs, isSolvable, race } = tileTrailRules;

// The host's phone's last choices open a first race's pick screen.
let storage = {};
arcade.managed(tileTrailRules.race({ host: () => arcade.party?.host ?? null, last: () => ({ level: storage.level, shuffles: storage.shuffles }) }));

// ------------------------------------------------------------------ chrome

const style = document.createElement("style");
style.textContent = `
	:root {
		--bg: #1a1a2e;
		--surface: #16213e;
		--surface-2: #0f3460;
		--ink: #eaeaea;
		--ink-2: #b8b8b8;
		--ink-3: #888;
		--accent: #e94560;
		--accent-glow: rgba(233, 69, 96, 0.5);
		--muted: #666;
		--success: #4ade80;
		--warning: #fbbf24;
		--danger: #ef4444;
	}
	
	* { box-sizing: border-box; margin: 0; padding: 0; }
	
	.g-stage {
		position: absolute; inset: 0;
		display: flex; flex-direction: column;
		align-items: center; justify-content: center;
		gap: 8px;
		padding: calc(env(safe-area-inset-top) + 48px) max(12px, env(safe-area-inset-right))
			max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
	}
	
	.g-fill {
		flex: 1 1 auto; min-height: 0; width: 100%;
		display: flex; flex-direction: column;
		align-items: center; justify-content: center;
		gap: 8px;
	}
	
	.g-hud {
		display: flex; flex-wrap: wrap; align-items: baseline; justify-content: center;
		gap: 4px 14px; min-height: 1.5em;
		font-size: clamp(0.85rem, 3vw, 1.1rem);
		color: var(--accent);
		text-shadow: 0 0 8px var(--accent-glow);
		text-align: center;
	}
	
	.g-hud .g-muted { color: var(--muted); text-shadow: none; }
	
	.g-overlay {
		position: absolute; inset: 0;
		display: flex; flex-direction: column;
		align-items: center; justify-content: center;
		gap: 16px; padding: 24px;
		background: rgba(0, 0, 0, 0.85);
		z-index: 100;
	}
	
	.g-overlay.hidden { display: none; }
	
	.g-overlay h1 {
		font-size: 2rem; color: var(--accent);
		text-shadow: 0 0 12px var(--accent-glow);
		text-align: center;
	}
	
	.g-overlay p { color: var(--ink-2); text-align: center; line-height: 1.5; }
	
	/* Tile Trail specific */
	.tt {
		display: flex; flex-direction: column; align-items: center;
		width: 100%; max-width: 520px;
	}
	
	.tt-race {
		display: flex; flex-wrap: wrap; gap: 8px; justify-content: center;
		width: 100%; margin-bottom: 8px;
	}
	
	.tt-racer {
		display: flex; flex-direction: column; gap: 3px;
		min-width: 76px; flex: 1 1 76px; max-width: 120px;
		font-size: 0.7rem; color: var(--ink-2);
	}
	
	.tt-racer.me { color: var(--accent); }
	.tt-racer span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	
	.tt-bar {
		height: 4px; border-radius: 2px;
		background: var(--surface-2); overflow: hidden;
	}
	
	.tt-bar i {
		display: block; height: 100%;
		background: currentColor; transition: width 0.3s;
	}
	
	.tt-board {
		display: flex; flex-direction: column; align-items: center;
		gap: 4px; padding: 8px;
		background: var(--surface);
		border-radius: 12px;
		box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
	}
	
	.tt-layer {
		display: grid; gap: 2px;
		transition: opacity 0.2s;
	}
	
	.tt-tile {
		display: flex; align-items: center; justify-content: center;
		width: 44px; height: 44px; min-width: 44px; min-height: 44px;
		font-size: 1.4rem;
		background: linear-gradient(145deg, var(--surface-2), var(--surface));
		border: 2px solid var(--ink-3);
		border-radius: 6px;
		cursor: pointer;
		user-select: none;
		touch-action: manipulation;
		transition: all 0.15s;
		box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
	}
	
	.tt-tile:hover {
		border-color: var(--accent);
		transform: translateY(-2px);
		box-shadow: 0 4px 8px rgba(0, 0, 0, 0.3);
	}
	
	.tt-tile.selected {
		background: var(--accent);
		border-color: var(--accent);
		box-shadow: 0 0 12px var(--accent-glow);
		transform: scale(1.05);
	}
	
	.tt-tile.highlight {
		background: color-mix(in oklch, var(--success) 30%, var(--surface-2));
		border-color: var(--success);
		animation: tt-pulse 0.5s ease-in-out;
	}
	
	.tt-tile.matched { opacity: 0; transform: scale(0); }
	
	.tt-tile.held {
		position: fixed; z-index: 50;
		pointer-events: none;
		transform: scale(1.1);
		box-shadow: 0 8px 16px rgba(0, 0, 0, 0.4);
	}
	
	@keyframes tt-pulse {
		0%, 100% { transform: scale(1); }
		50% { transform: scale(1.1); }
	}
	
	@keyframes tt-remove {
		0% { transform: scale(1); opacity: 1; }
		50% { transform: scale(1.2); opacity: 0.8; }
		100% { transform: scale(0); opacity: 0; }
	}
	
	.tt-tile.removing { animation: tt-remove 0.3s ease-out forwards; }
	
	.tt-controls { display: flex; gap: 8px; margin-top: 12px; }
	
	.tt-btn {
		min-height: 44px; padding: 8px 16px;
		border-radius: 8px;
		border: 2px solid var(--ink-3);
		background: var(--surface);
		color: var(--ink);
		font-size: 0.9rem;
		cursor: pointer;
		transition: all 0.15s;
	}
	
	.tt-btn:hover:not(:disabled) {
		border-color: var(--accent);
		color: var(--accent);
	}
	
	.tt-btn:disabled { opacity: 0.4; cursor: not-allowed; }
	
	.tt-btn.primary {
		background: var(--accent);
		border-color: var(--accent);
		color: white;
	}
	
	.tt-btn.primary:hover:not(:disabled) {
		box-shadow: 0 0 12px var(--accent-glow);
	}
	
	.tt-pick {
		display: flex; flex-direction: column; gap: 12px;
		align-items: center; width: 100%; max-width: 380px;
	}
	
	.tt-pick h2 {
		margin: 0; font-weight: normal;
		font-size: 1.6rem; color: var(--ink);
	}
	
	.tt-levels {
		display: grid; grid-template-columns: repeat(3, 1fr);
		gap: 8px; width: 100%;
	}
	
	.tt-levels button {
		min-height: 52px; border-radius: 8px;
		border: 2px solid var(--ink-3);
		background: var(--surface);
		color: var(--ink);
		font-size: 0.85rem;
		cursor: pointer;
		display: flex; flex-direction: column;
		align-items: center; justify-content: center;
		gap: 2px;
		transition: all 0.15s;
	}
	
	.tt-levels button:hover {
		border-color: var(--accent);
		color: var(--accent);
	}
	
	.tt-levels button.on {
		border-color: var(--accent);
		color: var(--accent);
		box-shadow: 0 0 8px var(--accent-glow);
	}
	
	.tt-levels button small { font-size: 0.7rem; color: var(--ink-3); }
	
	.tt-shuffles {
		display: flex; flex-direction: column; gap: 4px; width: 100%;
	}
	
	.tt-shuffles > span {
		font-size: 0.75rem; color: var(--ink-3);
		letter-spacing: 0.06em;
	}
	
	.tt-shuffles > div { display: flex; gap: 4px; }
	
	.tt-shuffles button {
		min-height: 36px; padding: 4px 12px;
		border-radius: 6px;
		border: 2px solid var(--ink-3);
		background: var(--surface);
		color: var(--ink);
		font-size: 0.8rem;
		cursor: pointer;
		transition: all 0.15s;
	}
	
	.tt-shuffles button:hover {
		border-color: var(--accent);
		color: var(--accent);
	}
	
	.tt-shuffles button.on {
		border-color: var(--accent);
		color: var(--accent);
	}
	
	.tt-go { display: flex; flex-direction: column; gap: 8px; width: 100%; }
	
	.tt-hint {
		font-size: 0.76rem; color: var(--ink-2);
		text-align: center; line-height: 1.45;
	}
	
	.tt-msg {
		min-height: 1.2em; font-size: 0.78rem;
		color: var(--ink-2); text-align: center;
		margin-top: 8px;
	}
	
	.tt-stats {
		display: flex; gap: 16px; margin-top: 8px;
		font-size: 0.85rem; color: var(--ink-2);
	}
	
	.tt-stats span { display: flex; align-items: center; gap: 4px; }
	
	.tt-chosen {
		font-size: 0.75rem; color: var(--ink-3);
		margin-top: 4px;
	}
	
	.neon-btn {
		min-height: 48px; width: 100%;
		border-radius: 8px;
		border: 2px solid var(--ink-3);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		font-size: 0.9rem;
		cursor: pointer;
		transition: all 0.15s;
	}
	
	.neon-btn:hover {
		border-color: var(--accent);
		color: var(--accent);
	}
	
	.neon-btn--accent {
		background: var(--accent);
		border-color: var(--accent);
		color: white;
	}
	
	.neon-btn--accent:hover {
		box-shadow: 0 0 12px var(--accent-glow);
	}
	
	@media (prefers-reduced-motion: reduce) {
		.tt-tile { transition: none; }
		.tt-bar i { transition: none; }
		.tt-tile.removing { animation: none; opacity: 0; }
	}
`;
document.head.append(style);

const el = (tag, className, text) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text != null) node.textContent = text;
	return node;
};

const stage = document.querySelector(".g-stage") || el("div", "g-stage");
const hud = document.querySelector(".g-hud") || el("div", "g-hud");
const wrap = document.querySelector(".tt") || el("div", "tt");
const overlay = document.querySelector(".g-overlay") || el("div", "g-overlay");

if (!document.querySelector(".g-stage")) {
	const fill = el("div", "g-fill");
	fill.append(wrap);
	stage.append(hud, fill);
	document.body.prepend(stage);
}

if (!document.querySelector(".g-overlay")) {
	document.body.append(overlay);
}

overlay.classList.add("hidden");

hud.setAttribute("role", "status");
hud.setAttribute("aria-live", "polite");

// HUD status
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

let state = { phase: "pick", level: "easy", shuffles: 3, puzzle: null, progress: 0, remaining: 0, total: 0, players: [], allProgress: {}, times: {}, winner: null, daily: null, attempt: 0 };
let selectedTile = null;
let level = "easy";
let best = {};
let dailyDone = {};
let finishedMatch = 0;

const me = () => arcade.party?.self ?? null;
const isHost = () => arcade.isHost();
const nameOf = (id) => arcade.party?.members.find((m) => m.id === id)?.name ?? "Player";
const players = () => state.players;
const playing = () => players().includes(me());

// ------------------------------------------------------------------ Board rendering

function buildBoard() {
	wrap.replaceChildren();
	
	const raceBox = el("div", "tt-race");
	const board = el("div", "tt-board");
	
	// Render tiles by layer
	const tiles = state.puzzle || [];
	const layers = {};
	for (let i = 0; i < tiles.length; i++) {
		const tile = tiles[i];
		if (!tile.removed) {
			if (!layers[tile.layer]) layers[tile.layer] = [];
			layers[tile.layer].push({ ...tile, index: i });
		}
	}
	
	// Sort layers from top to bottom
	const layerIds = Object.keys(layers).map(Number).sort((a, b) => b - a);
	
	for (const layerId of layerIds) {
		const layer = el("div", "tt-layer");
		const tilesInLayer = layers[layerId];
		
		// Calculate grid size
		const maxX = Math.max(...tilesInLayer.map(t => t.x));
		const maxY = Math.max(...tilesInLayer.map(t => t.y));
		const minX = Math.min(...tilesInLayer.map(t => t.x));
		const minY = Math.min(...tilesInLayer.map(t => t.y));
		
		const cols = maxX - minX + 1;
		const rows = maxY - minY + 1;
		
		layer.style.gridTemplateColumns = `repeat(${cols}, 44px)`;
		layer.style.gridTemplateRows = `repeat(${rows}, 44px)`;
		
		for (let y = minY; y <= maxY; y++) {
			for (let x = minX; x <= maxX; x++) {
				const tileData = tilesInLayer.find(t => t.x === x && t.y === y);
				if (tileData) {
					const tile = el("button", "tt-tile", tileData.symbol);
					tile.type = "button";
					tile.dataset.index = tileData.index;
					tile.dataset.symbol = tileData.symbol;
					tile.setAttribute("aria-label", `Tile ${tileData.symbol} at layer ${tileData.layer}, position ${tileData.x},${tileData.y}`);
					tile.addEventListener("pointerdown", (e) => {
						e.preventDefault();
						selectTile(tile, tileData.index);
					});
					layer.append(tile);
				} else {
					// Empty placeholder
					const empty = el("div");
					empty.style.width = "44px";
					empty.style.height = "44px";
					layer.append(empty);
				}
			}
		}
		
		board.append(layer);
	}
	
	const stats = el("div", "tt-stats");
	stats.append(el("span", null, `${state.remaining}/${state.total}`));
	
	const controls = el("div", "tt-controls");
	const shuffleBtn = el("button", "tt-btn", `SHUFFLE (${state.shuffles})`);
	shuffleBtn.type = "button";
	shuffleBtn.disabled = state.shuffles <= 0 || !playing() || state.phase !== "play";
	shuffleBtn.addEventListener("click", () => {
		if (state.shuffles > 0 && playing() && state.phase === "play") {
			arcade.act({ shuffle: true });
			feel.pop?.();
			render();
		}
	});
	controls.append(shuffleBtn);
	
	wrap.append(raceBox, board, stats, controls);
}

function renderRace() {
	const raceBox = wrap.querySelector(".tt-race");
	if (!raceBox) return;
	
	const self = me();
	const total = state.total;
	
	raceBox.replaceChildren();
	
	if (players().length > 1) {
		for (const id of [self, ...players().filter((x) => x !== self)]) {
			if (!players().includes(id)) continue;
			const r = el("div", "tt-racer" + (id === self ? " me" : ""));
			const done = state.allProgress[id] ?? 0;
			r.append(el("span", null, `${id === self ? "You" : nameOf(id)} ${Math.round((done / total) * 100)}%`));
			const bar = el("div", "tt-bar");
			const fillBar = el("i");
			fillBar.style.width = `${(done / total) * 100}%`;
			bar.append(fillBar);
			r.append(bar);
			raceBox.append(r);
		}
	}
}

function selectTile(tileEl, index) {
	if (!playing() || state.phase !== "play") return;
	
	const tile = state.puzzle[index];
	if (tile?.removed) return;
	
	// Check if tile is free
	const freeTiles = findMatchingPairs(state.puzzle);
	const freeIndices = new Set(freeTiles.flat());
	if (!freeIndices.has(index)) {
		feel.crash?.();
		return;
	}
	
	feel.tap?.();
	
	if (selectedTile === null) {
		// Select first tile
		selectedTile = index;
		tileEl.classList.add("selected");
	} else if (selectedTile === index) {
		// Deselect
		tileEl.classList.remove("selected");
		selectedTile = null;
	} else {
		// Try to match
		const t1 = state.puzzle[selectedTile];
		const t2 = state.puzzle[index];
		
		if (t1.symbol === t2.symbol) {
			// Valid match
			feel.pop?.();
			
			// Mark for removal
			tileEl.classList.add("removing");
			const otherEl = wrap.querySelector(`[data-index="${selectedTile}"]`);
			if (otherEl) otherEl.classList.add("removing");
			
			setTimeout(() => {
				arcade.act({ progress: { tiles: [selectedTile, index] } });
				selectedTile = null;
				render();
			}, 200);
		} else {
			// Invalid match
			feel.crash?.();
			tileEl.classList.add("highlight");
			setTimeout(() => {
				tileEl.classList.remove("highlight");
				const otherEl = wrap.querySelector(`[data-index="${selectedTile}"]`);
				if (otherEl) otherEl.classList.remove("selected");
				selectedTile = null;
			}, 300);
		}
	}
}

// ------------------------------------------------------------------ Screens

function renderPick() {
	wrap.replaceChildren();
	const pick = el("div", "tt-pick");
	pick.append(el("h2", null, "Tile Trail"));
	
	if (!isHost()) {
		pick.append(el("div", "tt-hint", "The host is picking a layout. Everybody gets the same one — first to finish wins."));
		const chosen = el("div", "tt-chosen", `${LEVELS[state.level]?.label ?? level} · ${state.shuffles} shuffles`);
		pick.append(chosen);
		wrap.append(pick);
		return;
	}
	
	pick.append(el("div", "tt-hint", players().length > 1
		? "Everybody gets the same layout. First to clear all tiles wins."
		: "Match pairs of free tiles to clear the board."));
	
	const levels = el("div", "tt-levels");
	for (const id of LEVEL_IDS) {
		const b = el("button", id === level ? "on" : "");
		b.type = "button";
		b.dataset.level = id;
		b.append(el("span", null, LEVELS[id].label));
		b.append(el("small", null, best[id] ? `best ${formatTime(best[id])}` : "—"));
		b.addEventListener("click", () => {
			level = id;
			storage.level = level;
			arcade.act({ level: id });
			render();
		});
		levels.append(b);
	}
	pick.append(levels);
	
	const shuffles = el("div", "tt-shuffles");
	shuffles.append(el("span", null, "SHUFFLES"));
	const shuffleRow = el("div");
	for (const s of [0, 1, 3, 5]) {
		const b = el("button", state.shuffles === s ? "on" : "", String(s));
		b.type = "button";
		b.addEventListener("click", () => {
			storage.shuffles = s;
			arcade.act({ shuffles: s });
			render();
		});
		shuffleRow.append(b);
	}
	shuffles.append(shuffleRow);
	pick.append(shuffles);
	
	const go = el("div", "tt-go");
	const dailyKey = `${today()}:${level}`;
	const daily = el("button", "neon-btn neon-btn--accent", dailyDone[dailyKey] ? `TODAY'S LAYOUT · DONE IN ${formatTime(dailyDone[dailyKey])}` : "TODAY'S LAYOUT");
	daily.type = "button";
	daily.addEventListener("click", () => startPuzzle("daily"));
	go.append(daily);
	
	const fresh = el("button", "neon-btn", "NEW LAYOUT");
	fresh.type = "button";
	fresh.addEventListener("click", () => startPuzzle("new"));
	go.append(fresh);
	
	pick.append(go);
	wrap.append(pick);
}

function startPuzzle(how) {
	if (!isHost()) return;
	arcade.act({ start: how, level: level, shuffles: state.shuffles });
}

function formatTime(ms) {
	const seconds = Math.floor(ms / 1000);
	const mins = Math.floor(seconds / 60);
	const secs = seconds % 60;
	if (mins > 0) {
		return `${mins}:${String(secs).padStart(2, "0")}`;
	}
	return `${secs}`;
}

function today(date = new Date()) {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

// ------------------------------------------------------------------ Game end

function finish() {
	const self = me();
	const mine = state.times[self];
	const solo = players().length === 1;
	
	if (finishedMatch !== state.match) {
		finishedMatch = state.match;
		
		// Save best time
		if (state.winner === self && mine != null) {
			if (!(best[state.level] <= mine)) {
				best = { ...best, [state.level]: mine };
				storage.best = best;
				arcade.send("store.set", { key: "best", value: best });
			}
			if (state.daily) {
				const key = `${today()}:${state.level}`;
				const kept = Object.entries(dailyDone).sort(([a], [b]) => b.localeCompare(a)).slice(0, 59);
				dailyDone = Object.fromEntries([[key, Math.min(dailyDone[key] ?? Infinity, mine)], ...kept]);
				storage.daily = dailyDone;
				arcade.send("store.set", { key: "daily", value: dailyDone });
			}
		}
	}
	
	const winnerName = state.winner === self ? "You" : nameOf(state.winner);
	const title = !state.winner ? "NO MOVES LEFT" : solo ? `CLEARED IN ${formatTime(mine ?? 0)}` : state.winner === self ? "YOU WIN!" : `${winnerName.toUpperCase()} WINS!`;
	
	overlay.replaceChildren(
		el("h1", null, title),
		el("p", null, `${LEVELS[state.level].label}${state.daily ? " · today's layout" : ""}${best[state.level] ? ` · your best ${formatTime(best[state.level])}` : ""}`)
	);
	
	if (!solo && state.winner) {
		const standings = players().sort((a, b) => {
			const pa = state.allProgress[a] ?? 0;
			const pb = state.allProgress[b] ?? 0;
			if (pa !== pb) return pb - pa;
			const ta = state.times[a] ?? Infinity;
			const tb = state.times[b] ?? Infinity;
			return ta - tb;
		});
		
		for (const id of standings) {
			const name = id === self ? "You" : nameOf(id);
			const time = state.times[id] != null ? ` in ${formatTime(state.times[id])}` : "";
			overlay.append(el("p", null, `${name}${time}`));
		}
	}
	
	overlay.classList.remove("hidden");
}

// ------------------------------------------------------------------ Render

function renderHud() {
	if (state.phase === "pick") {
		setHud([{ key: "s", text: "Pick a layout", className: "g-muted" }]);
	} else {
		setHud([
			{ key: "s", text: `${LEVELS[state.level].label}${state.daily ? " · Daily" : ""}` },
			{ key: "r", text: `${state.remaining}/${state.total}`, className: "g-muted" }
		]);
	}
}

function render() {
	if (!arcade.party) return;
	
	if (state.phase === "pick") {
		selectedTile = null;
		renderPick();
	} else {
		if (!wrap.querySelector(".tt-board")) buildBoard();
		renderRace();
	}
	
	renderHud();
}

// ------------------------------------------------------------------ Events

arcade.on("view", ({ state: next }) => {
	state = next;
	
	// Update total when puzzle is set
	if (state.puzzle && state.total === 0) {
		state.total = state.puzzle.filter(t => !t.removed).length;
	}
	
	if (state.phase === "over") {
		finish();
	}
	
	render();
});

arcade.on("roster", () => render());

arcade.init.then((init) => {
	storage = init.storage ?? {};
	level = LEVEL_IDS.includes(storage.level) ? storage.level : "easy";
	best = storage.best ?? {};
	dailyDone = storage.daily ?? {};
	render();
});

// Keyboard support
addEventListener("keydown", (e) => {
	if (state.phase !== "play") return;
	
	if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
		// Navigation could be implemented here
		e.preventDefault();
	} else if (e.key === "Enter" || e.key === " ") {
		// Could trigger selection/match
		e.preventDefault();
	}
});

// For testing
arcade.debug = () => ({
	phase: state.phase,
	level: state.level,
	shuffles: state.shuffles,
	puzzle: state.puzzle,
	progress: state.progress,
	winner: state.winner
});
