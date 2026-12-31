// sudoku/sudoku.js — Sudoku, as a race. An SDK v2 managed game.
//
// Alone it is plain Sudoku: one tap from the game page, a timer, a best time.
// With friends (or bots) everybody gets **the same puzzle** and the first to
// fill it correctly wins, watching each other's progress fill up as they go.
//
// The rules are sudoku-rules.js `race()`: the platform runs them on the host,
// sends every phone its view, polls the bots, reports the result and draws the
// end card (PLAY AGAIN goes back to picking a puzzle), and hands the race to
// the heir if the host leaves. This file is the page: the grid this phone
// solves on, which never leaves it — only "this many cells right" does.

const { CELLS, PEERS, LEVELS, LEVEL_IDS, MISTAKES_OUT, SPRINT_MS, toText, fromText, today, clock, standings, clearNotes, empties: emptiesIn } = sudokuRules;

// The host's phone's last choices (level, mistakes) open a first race's pick screen.
let storage = {};
arcade.managed(sudokuRules.race({ host: () => arcade.party?.host ?? null, last: () => ({ level: storage.level, mistakes: storage.mistakes, mode: storage.mode }) }));
const AM = arcadeModes;

// ------------------------------------------------------------------ chrome

const style = document.createElement("style");
style.textContent = `
	.g-stage { position: absolute; inset: 0; display: flex; flex-direction: column;
		align-items: center; justify-content: center; gap: 8px;
		padding: calc(env(safe-area-inset-top) + 52px) max(12px, env(safe-area-inset-right))
			max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }
	.g-fill { flex: 1 1 auto; min-height: 0; width: 100%; display: flex; flex-direction: column;
		align-items: center; justify-content: center; gap: 8px; }
	.g-hud { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: center;
		gap: 4px 14px; min-height: 1.5em; font-size: clamp(0.85rem, 3vw, 1.1rem); color: var(--accent);
		text-shadow: 0 0 8px var(--accent-glow); text-align: center; }
	.g-hud .g-muted { color: var(--muted); text-shadow: none; }
	.g-overlay p { color: var(--muted); margin: 0; }
	.su { display: flex; flex-direction: column; gap: 10px; align-items: center;
		width: 100%; max-width: 520px; }
	.su-race { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; width: 100%; }
	.su-racer { display: flex; flex-direction: column; gap: 3px; min-width: 76px; flex: 1 1 76px;
		max-width: 140px; font-size: 0.75rem; color: var(--ink-2); }
	.su-racer.me { color: var(--accent); }
	.su-racer span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.su-bar { height: 5px; border-radius: 3px; background: var(--surface-2); overflow: hidden; }
	.su-bar i { display: block; height: 100%; background: currentColor; transition: width 0.3s; }
	/* Nine equal rows, not rows sized by what is in them: a row with no
	   given digit (a random puzzle may deal one) shrank to a sliver, 13px of
	   a 40px board, until something was written in it. */
	.su-grid { display: grid; grid-template-columns: repeat(9, 1fr); grid-template-rows: repeat(9, 1fr); aspect-ratio: 1;
		width: min(100%, calc(100dvh - 330px)); min-width: 260px;
		border: 2px solid var(--ink); border-radius: 6px; overflow: hidden;
		background: var(--surface); user-select: none; touch-action: manipulation; }
	.su-cell { position: relative; display: flex; align-items: center; justify-content: center;
		border: 0; border-right: 1px solid var(--rule); border-bottom: 1px solid var(--rule);
		background: transparent; color: var(--accent); padding: 0; font: inherit;
		font-size: var(--su-digit, 1.4rem); cursor: pointer; }
	.su-cell:nth-child(9n) { border-right: 0; }
	.su-cell:nth-child(9n+3), .su-cell:nth-child(9n+6) { border-right: 2px solid var(--ink); }
	.su-cell:nth-child(n+19):nth-child(-n+27), .su-cell:nth-child(n+46):nth-child(-n+54) {
		border-bottom: 2px solid var(--ink); }
	.su-cell:nth-child(n+73) { border-bottom: 0; }
	.su-cell.given { color: var(--ink); font-weight: 600; }
	.su-cell.near { background: var(--surface-2); }
	.su-cell.same { background: color-mix(in oklch, var(--accent) 16%, transparent); }
	.su-cell.sel { background: color-mix(in oklch, var(--accent) 32%, transparent); }
	.su-cell.bad { color: var(--danger); text-decoration: underline wavy; text-decoration-thickness: 1px; }
	.su-racer.out { opacity: 0.55; }
	.su-opt { display: flex; flex-direction: column; gap: 4px; width: 100%; }
	.su-opt > span { font-size: 0.75rem; color: var(--ink-2); letter-spacing: 0.06em; }
	.su-opt > div { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
	.su-opt button { min-height: 44px; border-radius: 8px; border: 2px solid var(--rule); background: var(--surface);
		color: var(--ink); font: inherit; font-size: 0.85rem; cursor: pointer; }
	.su-opt button.on { border-color: var(--accent); color: var(--accent); }
	.su-notes { position: absolute; inset: 1px; display: grid; grid-template-columns: repeat(3, 1fr);
		font-size: var(--su-note, 0.55rem); color: var(--ink-2); line-height: 1; }
	.su-notes span { display: flex; align-items: center; justify-content: center; }
	.su-pad { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; width: 100%; max-width: 440px; }
	.su-pad button { min-height: 48px; border-radius: 8px; border: 2px solid var(--rule);
		background: var(--surface); color: var(--ink); font: inherit; font-size: 1.2rem; cursor: pointer; }
	.su-pad button:disabled { opacity: 0.35; }
	.su-pad button.tool { font-size: 0.75rem; letter-spacing: 0.08em; color: var(--ink-2); }
	.su-pad button.wide { grid-column: 1 / -1; }
	.su-pad button.on { border-color: var(--accent); color: var(--accent); }
	.su-msg { min-height: 1.2em; font-size: 0.78rem; color: var(--ink-2); text-align: center; }
	.su-pick { display: flex; flex-direction: column; gap: 12px; align-items: center; width: 100%; max-width: 380px; }
	.su-pick h2 { margin: 0; font-weight: normal; font-size: 1.6rem; color: var(--ink); }
	.su-levels { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; width: 100%; }
	.su-levels button { min-height: 52px; border-radius: 8px; border: 2px solid var(--rule);
		background: var(--surface); color: var(--ink); font: inherit; cursor: pointer;
		display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; }
	.su-levels button small { font-size: 0.75rem; color: var(--ink-3); }
	.su-levels button.on { border-color: var(--accent); color: var(--accent); }
	.su-levels button.locked { border-style: dashed; padding: 6px; }
	.su-modes > div { display: grid; gap: 6px; }
	.su-modes button { padding: 0 2px; font-size: 0.78rem; }
	.su-go { display: flex; flex-direction: column; gap: 8px; width: 100%; }
	.su-go .neon-btn { min-height: 48px; width: 100%; }
	.su-hint { font-size: 0.76rem; color: var(--ink-2); text-align: center; line-height: 1.45; }
	/* A digit carried from the pad (grabDigit), and the cell it would go in. */
	.su-pad button[data-digit] { touch-action: none; }
	.su-held { position: fixed; left: 0; top: 0; z-index: 50; pointer-events: none; display: grid; place-items: center;
		width: var(--hs); height: var(--hs); border-radius: 50%; background: var(--surface); color: var(--accent);
		border: 2px solid var(--accent); font-size: calc(var(--hs) * 0.55); box-shadow: 0 8px 16px color-mix(in oklch, var(--ink) 35%, transparent); will-change: transform; }
	.su-cell.drop { background: color-mix(in oklch, var(--accent) 45%, transparent); box-shadow: inset 0 0 0 2px var(--accent); }
	.su-cell.write { animation: su-write var(--wt, 260ms) ease-out; }
	@keyframes su-write { 0% { clip-path: inset(0 100% 0 0); transform: rotate(var(--wr, -6deg)) scale(1.25); }
		60% { clip-path: inset(0 0 0 0); } 100% { transform: none; } }
	@media (prefers-reduced-motion: reduce) { .su-cell.write { animation: none; } }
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
const wrap = el("div", "su");
const fill = el("div", "g-fill");
fill.append(wrap);
stage.append(hud, fill);
const overlay = el("div", "overlay g-overlay");
overlay.hidden = true;
document.body.append(stage, overlay);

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

// ------------------------------------------------------------------ state
//
// `state` is this phone's view of the race: which puzzle, and how far each
// racer has got. The digits a player has typed are theirs alone (`board`).

let state = { match: 0, phase: "pick", level: null, mistakes: "unlimited", mode: "normal", pick: "normal", limit: null, out: {}, daily: null, puzzle: null, solution: null, progress: {}, times: {}, winner: null, players: [] };

const store = {
	get: (key) => storage[key],
	set(key, value) {
		storage[key] = value;
		arcade.send("store.set", { key, value });
	},
};
let level = "easy";
let ladder = AM.readLadder(null); // solves per level on this phone, and what it has used (shared/modes.js)
let best = {}; // level → ms
let dailyDone = {}; // "date:level" → ms

let board = null; // { match, puzzle, solution, entries, notes, given, startedAt, elapsedBefore, solvedMs }
let selected = -1;
let notesMode = false;
let finishedMatch = 0;

const me = () => arcade.party?.self ?? null;
const isHost = () => arcade.isHost();
const nameOf = (id) => arcade.party?.members.find((m) => m.id === id)?.name ?? "Player";
const players = () => state.players;
const playing = () => players().includes(me());
/** Three mistakes and out: this phone's player is out of the race. */
const isOut = () => !!state.out?.[me()];
// Zen never fails, so its mistakes are counted but never end anything.
const strict = () => state.mistakes === "three" && state.mode !== "zen" && state.mode !== "sprint";
const hardMode = () => state.mode === "hard";
const zenMode = () => state.mode === "zen";
const sprintMode = () => state.mode === "sprint" && state.limit != null;
const alone = () => players().length === 1;
const MODE_HINT = { normal: "", zen: "No clock and no losing: mistakes are counted, never punished.", sprint: "An Easy puzzle in 3 minutes.", hard: "No pencil notes and no highlights." };
const MODE_LABEL = { normal: "NORMAL", zen: "ZEN", sprint: "SPRINT", hard: "HARD" };
const levelLabel = (id) => LEVELS[id]?.label ?? id;
const empties = () => emptiesIn(state.puzzle);

// --------------------------------------------------------------- the board

function openBoard() {
	const puzzle = fromText(state.puzzle);
	const saved = store.get("current");
	const resume = saved?.puzzle === state.puzzle;
	board = {
		match: state.match,
		puzzle,
		solution: fromText(state.solution),
		given: puzzle.map(Boolean),
		entries: resume ? fromText(saved.entries) : puzzle.slice(),
		notes: resume && Array.isArray(saved.notes) ? saved.notes.slice() : Array(CELLS).fill(0),
		// For the arcade's achievements (game.json): wrong digits put in, and
		// pencil notes made, on this puzzle.
		mistakes: resume ? saved.mistakes ?? 0 : 0,
		notesUsed: resume ? saved.notesUsed ?? 0 : 0,
		startedAt: performance.now(),
		elapsedBefore: resume ? saved.elapsed ?? 0 : 0,
		solvedMs: null,
	};
	selected = board.given.indexOf(false);
	notesMode = false; // hard has no notes: nothing carries over into it
	// A level played anywhere (solo or at a table, host or guest) is never locked afterwards.
	const used = AM.markUsed(ladder, [state.level]);
	if (used !== ladder) {
		ladder = used;
		store.set("ladder", ladder);
	}
	report();
}

const elapsed = () => (board ? board.solvedMs ?? board.elapsedBefore + (performance.now() - board.startedAt) : 0);
const rightCount = () => (board ? board.entries.filter((d, i) => !board.given[i] && d === board.solution[i]).length : 0);

function save() {
	if (!board || sprintMode()) return;
	store.set("current", {
		mode: state.mode,
		puzzle: state.puzzle,
		solution: state.solution,
		level: state.level,
		daily: state.daily,
		entries: toText(board.entries),
		notes: board.notes,
		mistakes: board.mistakes,
		notesUsed: board.notesUsed,
		elapsed: Math.round(elapsed()),
	});
}

/** A sprint's clock: out of time, this phone says so once and the host, on its own clock, agrees. */
function checkClock() {
	if (!board || !sprintMode() || state.phase !== "play" || board.solvedMs != null) return;
	if (elapsed() < state.limit) return;
	const first = !board.timedOut;
	board.timedOut = true;
	// Said again each second until the host's clock agrees (it started a moment before this phone's).
	if (playing()) arcade.act({ timeout: state.match });
	if (first) render();
}

/** Tell the host how far I have got; finishing is just "all of them". */
function report() {
	if (!board || !playing() || state.phase !== "play") return;
	const right = rightCount();
	const done = right === empties();
	if (done && board.solvedMs == null) board.solvedMs = elapsed();
	// The filled grid goes with the finish: alone, it is the proof the
	// arcade's server checks before it ranks the time (sudoku-rules.js result).
	arcade.act({
		progress: { match: state.match, right, ms: done ? Math.round(board.solvedMs) : null, mistakes: board.mistakes, notes: board.notesUsed, ...(done ? { grid: toText(board.entries) } : {}) },
	});
}

/** Write `digit` in the selected cell (0 erases). A tap of the digit already there takes it out; a drop (`keep`) leaves it. */
function place(digit, { keep = false } = {}) {
	if (!board || state.phase !== "play" || !playing() || selected < 0 || board.given[selected]) return;
	if (board.solvedMs != null || board.timedOut || isOut() || (strict() && board.mistakes >= MISTAKES_OUT)) return;
	if (notesMode && digit && !hardMode()) {
		if (board.entries[selected]) return;
		board.notes[selected] ^= 1 << digit;
		if (board.notes[selected] & (1 << digit)) board.notesUsed++;
		feel.tap();
	} else {
		const was = board.entries[selected];
		board.entries[selected] = was === digit && !keep ? 0 : digit;
		if (board.entries[selected] && board.entries[selected] !== was) writeIn(selected);
		if (board.entries[selected] && board.entries[selected] !== board.solution[selected]) board.mistakes++;
		if (board.entries[selected]) board.notes = clearNotes(board.notes, selected, digit);
		else board.notes[selected] = 0;
	}
	save();
	report();
	render();
}

function move(dr, dc) {
	const i = selected < 0 ? 0 : selected;
	const r = (Math.floor(i / 9) + dr + 9) % 9;
	const c = ((i % 9) + dc + 9) % 9;
	selected = r * 9 + c;
	render();
}

/** The host deals. `how`: "daily", "new", or "resume" (the unfinished one on this phone). */
function startPuzzle(how) {
	if (!isHost()) return;
	const saved = store.get("current");
	// A solo player's level is the hardest open one at or below the pick; a table may pick any.
	const want = state.level ?? level;
	const open = alone() ? AM.clampTier(ladder, LEVEL_IDS, want) : want;
	arcade.act({ start: how, level: open, ...(how === "resume" ? { resume: saved } : {}) });
}

/** Whatever just changed in `state`, catch the board and the screen up. */
function onState() {
	if (state.phase !== "pick" && state.puzzle && board?.match !== state.match) openBoard();
	if (state.phase === "pick") board = null;
	if (state.phase === "over") finish();
	else overlay.hidden = true;
	render();
}

// ------------------------------------------------------------------ the end
//
// The platform draws the end card (the winner, PLAY AGAIN for the host). Under
// it, SEE THE BOARD shows this: the times, the standings, your best.

function finish() {
	const self = me();
	const mine = state.times[self] ?? (board?.solvedMs != null ? Math.round(board.solvedMs) : null);
	const solo = players().length === 1;

	if (finishedMatch !== state.match) {
		finishedMatch = state.match;
		// A best time is a solve on this phone, raced or not, in normal play.
		if (state.winner === self && mine != null) {
			// Any solve, in any mode, counts towards the next level.
			ladder = AM.recordSolve(ladder, state.level);
			store.set("ladder", ladder);
			if (state.mode === "normal" && !(best[state.level] <= mine)) {
				best = { ...best, [state.level]: mine };
				store.set("best", best);
			}
			if (state.daily) {
				const key = `${state.daily}:${state.level}`;
				// Kept to the last few weeks, so storage does not grow forever.
				const kept = Object.entries(dailyDone).sort(([a], [b]) => b.localeCompare(a)).slice(0, 59);
				dailyDone = Object.fromEntries([[key, Math.min(dailyDone[key] ?? Infinity, mine)], ...kept]);
				store.set("daily", dailyDone);
			}
		}
		store.set("current", null);
	}

	const winnerName = state.winner === self ? "You" : nameOf(state.winner);
	const title = !state.winner ? (state.mode === "sprint" ? "TIME'S UP" : "THREE MISTAKES") : zenMode() ? "SOLVED" : solo ? `SOLVED IN ${clock(mine ?? 0)}` : state.winner === self ? "YOU WIN!" : `${winnerName.toUpperCase()} WINS`;
	overlay.replaceChildren(el("h1", null, title));
	if (!solo) {
		for (const slot of standings(players(), state.progress, state.winner, state.out ?? {})) {
			for (const id of slot) {
				const name = id === self ? "You" : nameOf(id);
				overlay.append(el("p", null, id === state.winner
					? `${name} — solved${state.times[id] != null ? ` in ${clock(state.times[id])}` : ""}`
					: `${name} — ${state.progress[id] ?? 0} of ${empties()}${state.out?.[id] ? " · out" : ""}`));
			}
		}
	}
	const b = state.mode === "normal" ? best[state.level] : null;
	overlay.append(el("p", null, `${LEVELS[state.level].label}${state.daily ? " · today's puzzle" : ""}${state.mode !== "normal" ? ` · ${MODE_LABEL[state.mode].toLowerCase()}` : ""}${b ? ` · your best ${clock(b)}` : ""}`));
	overlay.hidden = false;
}

// --------------------------------------------------------------- the screens

function renderPick() {
	wrap.replaceChildren();
	const pick = el("div", "su-pick");
	pick.append(el("h2", null, "Sudoku"));
	const shown = LEVELS[state.level] ? state.level : level;
	if (!isHost()) {
		pick.append(el("div", "su-hint", "The host is picking a puzzle. Everybody gets the same one — first to finish wins."));
		pick.append(el("div", "su-hint su-chosen", `${state.mode === "sprint" ? `${LEVELS.easy.label} sprint` : LEVELS[shown].label}${state.mode === "normal" || state.mode === "sprint" ? "" : ` · ${MODE_LABEL[state.mode].toLowerCase()}`} · ${strict() ? "three mistakes and you're out" : "unlimited mistakes"}`));
		wrap.append(pick);
		return;
	}
	pick.append(el("div", "su-hint", players().length > 1
		? "Everybody gets the same puzzle. First to fill it in correctly wins."
		: "Fill every row, column and box with 1 to 9."));
	// The modifiers: zen only alone. Sprint deals its own Easy grid, so it has no level to pick.
	const mode = state.mode;
	const modes = el("div", "su-opt su-modes");
	modes.setAttribute("role", "group");
	modes.setAttribute("aria-label", "Mode");
	const modeRow = el("div");
	const offered = AM.offeredFor(AM.MODES, players().length);
	modeRow.style.gridTemplateColumns = `repeat(${offered.length}, 1fr)`;
	for (const id of offered) {
		const b = el("button", mode === id ? "on" : "", MODE_LABEL[id]);
		b.type = "button";
		b.dataset.mode = id;
		b.setAttribute("aria-pressed", String(mode === id));
		b.addEventListener("click", () => {
			store.set("mode", id);
			arcade.act({ mode: id });
		});
		modeRow.append(b);
	}
	modes.append(el("span", null, "MODE"), modeRow);
	if (MODE_HINT[mode] && (mode !== "zen" || alone())) modes.append(el("small", "su-hint", MODE_HINT[mode]));
	pick.append(modes);
	// A solo player climbs: a level opens after three solves of the one before. A table may pick any.
	const locks = alone() ? AM.status(ladder, LEVEL_IDS) : null;
	const levels = el("div", "su-levels");
	for (const id of mode === "sprint" ? [] : LEVEL_IDS) {
		const lock = locks?.find((l) => l.tier === id);
		const closed = lock && !lock.open;
		const b = el("button", (id === shown ? "on" : "") + (closed ? " locked" : ""));
		b.type = "button";
		b.dataset.level = id;
		b.append(el("span", null, `${closed ? "🔒 " : ""}${LEVELS[id].label}`));
		if (closed) {
			b.append(el("small", "am-lock", AM.lockText(lock, levelLabel)), AM.meter(lock.have, lock.need));
			b.setAttribute("aria-disabled", "true");
		} else {
			b.append(el("small", null, best[id] ? `best ${clock(best[id])}` : "—"));
		}
		b.setAttribute("aria-pressed", String(id === shown && !closed));
		b.addEventListener("click", () => {
			if (closed) return arcade.toast(AM.lockText(lock, levelLabel));
			level = id;
			store.set("level", level);
			arcade.act({ level: id });
			render();
		});
		levels.append(b);
	}
	if (levels.children.length) pick.append(levels);
	// The host's option (Lokesh, 2026-12-10): unlimited mistakes, or three and you're out.
	const opt = el("div", "su-opt");
	opt.setAttribute("role", "group");
	opt.setAttribute("aria-label", "Mistakes");
	const row = el("div");
	for (const [id, label] of [["unlimited", "UNLIMITED"], ["three", "3 AND OUT"]]) {
		const b = el("button", state.mistakes === id ? "on" : "", label);
		b.type = "button";
		b.dataset.mistakes = id;
		b.setAttribute("aria-pressed", String(state.mistakes === id));
		b.addEventListener("click", () => {
			store.set("mistakes", id);
			arcade.act({ mistakes: id });
		});
		row.append(b);
	}
	opt.append(el("span", null, "MISTAKES"), row);
	if (mode !== "zen" && mode !== "sprint") pick.append(opt);
	const go = el("div", "su-go");
	const key = `${today()}:${shown}`;
	const daily = el("button", "neon-btn neon-btn--accent", dailyDone[key] ? `TODAY'S PUZZLE · DONE IN ${clock(dailyDone[key])}` : mode === "normal" ? "TODAY'S PUZZLE" : "TODAY'S PUZZLE · NORMAL");
	daily.type = "button";
	daily.addEventListener("click", () => startPuzzle("daily"));
	const fresh = el("button", "neon-btn", "NEW PUZZLE");
	fresh.type = "button";
	fresh.addEventListener("click", () => startPuzzle("new"));
	go.append(daily, fresh);
	// An unfinished puzzle from last time, for one player only: carrying it
	// into a race would hand the host a head start.
	const saved = store.get("current");
	if (saved?.puzzle && saved.solution && LEVELS[saved.level] && players().length === 1) {
		const more = el("button", "neon-btn", `CONTINUE · ${LEVELS[saved.level].label}${saved.daily ? " · daily" : ""} · ${clock(saved.elapsed ?? 0)}`);
		more.type = "button";
		more.addEventListener("click", () => startPuzzle("resume"));
		go.prepend(more);
	}
	pick.append(go);
	// The escape hatch for the impatient: open every level.
	if (locks && (ladder.all || locks.some((l) => !l.open))) {
		const all = el("button", "am-all", ladder.all ? "Lock levels again" : "Unlock all levels");
		all.type = "button";
		all.dataset.unlockAll = "1";
		all.addEventListener("click", () => {
			ladder = AM.setAll(ladder, !ladder.all);
			store.set("ladder", ladder);
			render();
		});
		pick.append(all);
	}
	wrap.append(pick);
}

let cells = [];
let padButtons = [];
let notesButton = null;
let raceBox = null;
let msg = null;

function buildPlay() {
	wrap.replaceChildren();
	raceBox = el("div", "su-race");
	const grid = el("div", "su-grid");
	grid.setAttribute("role", "grid");
	cells = Array.from({ length: CELLS }, (_, i) => {
		const c = el("button", "su-cell");
		c.type = "button";
		c.addEventListener("pointerdown", (e) => {
			e.preventDefault();
			selected = i;
			render();
		});
		grid.append(c);
		return c;
	});
	msg = el("div", "su-msg");
	const pad = el("div", "su-pad");
	padButtons = [];
	for (let d = 1; d <= 9; d++) {
		const b = el("button", null, String(d));
		b.type = "button";
		b.dataset.digit = String(d);
		b.setAttribute("aria-label", `${d}: tap to write it in the selected cell, or drag it onto a cell`);
		b.addEventListener("click", () => !dragged && place(d));
		pad.append(b);
		padButtons.push(b);
	}
	const erase = el("button", "tool", "ERASE");
	erase.type = "button";
	erase.addEventListener("click", () => place(0));
	pad.append(erase);
	notesButton = el("button", "tool wide", "NOTES");
	notesButton.type = "button";
	notesButton.addEventListener("click", () => {
		notesMode = !notesMode;
		render();
	});
	pad.append(notesButton);
	wrap.append(raceBox, grid, msg, pad);
	sizeDigits();
}

/**
 * Digits scale with the grid, which scales with the phone. A cell is a ninth
 * of the board — 36px on a 354px phone, 40px at 390 — so the digits placed
 * fill it and are read; its pencil notes are a 3 x 3 grid inside it, as large
 * as a third of the cell holds (11px at 36px, 12px at 40px).
 */
function sizeDigits() {
	const grid = wrap.querySelector(".su-grid");
	if (!grid) return;
	const cell = grid.clientWidth / 9;
	grid.style.setProperty("--su-digit", `${Math.round(cell * 0.58)}px`);
	grid.style.setProperty("--su-note", `${Math.max(8, Math.round(cell * 0.3))}px`);
}

function renderPlay() {
	if (!wrap.querySelector(".su-grid")) buildPlay();
	const total = empties();
	const self = me();
	// The race: everybody's progress, me first.
	raceBox.replaceChildren();
	const ids = players();
	if (ids.length > 1) {
		for (const id of [self, ...ids.filter((x) => x !== self)]) {
			if (!ids.includes(id)) continue;
			const r = el("div", "su-racer" + (id === self ? " me" : "") + (state.out?.[id] ? " out" : ""));
			const done = state.progress[id] ?? 0;
			r.append(el("span", null, `${id === self ? "You" : nameOf(id)} ${state.out?.[id] ? "OUT" : `${Math.round((done / total) * 100)}%`}`));
			const bar = el("div", "su-bar");
			const fillBar = el("i");
			fillBar.style.width = `${(done / total) * 100}%`;
			bar.append(fillBar);
			r.append(bar);
			raceBox.append(r);
		}
	}
	if (!board) return;
	const sel = selected;
	const selDigit = sel >= 0 ? board.entries[sel] : 0;
	const counts = Array(10).fill(0);
	for (const d of board.entries) counts[d]++;
	for (let i = 0; i < CELLS; i++) {
		const c = cells[i];
		const d = board.entries[i];
		let cls = "su-cell";
		if (board.given[i]) cls += " given";
		if (strict() && d && !board.given[i] && d !== board.solution[i]) cls += " bad";
		if (i === sel) cls += " sel";
		else if (hardMode()) { /* hard: the selected cell alone is marked */ }
		else if (selDigit && d === selDigit) cls += " same";
		else if (sel >= 0 && PEERS[sel].includes(i)) cls += " near";
		// A digit still writing itself in, or a carried one over this cell, outlasts a re-render.
		if (c.classList.contains("write")) cls += " write";
		if (held?.at === i) cls += " drop";
		if (c.className !== cls) c.className = cls;
		if (d) {
			if (c.textContent !== String(d) || c.firstChild?.nodeType !== 3) c.textContent = String(d);
		} else if (board.notes[i]) {
			const notes = el("div", "su-notes");
			for (let n = 1; n <= 9; n++) notes.append(el("span", null, board.notes[i] & (1 << n) ? String(n) : ""));
			c.replaceChildren(notes);
		} else if (c.childNodes.length) {
			c.replaceChildren();
		}
		c.setAttribute("aria-label", `row ${Math.floor(i / 9) + 1} column ${(i % 9) + 1}${d ? `, ${d}` : ""}`);
	}
	const out = isOut() || (strict() && board.mistakes >= MISTAKES_OUT);
	const canPlay = playing() && state.phase === "play" && board.solvedMs == null && !out && !board.timedOut;
	notesButton.hidden = hardMode();
	padButtons.forEach((b, k) => (b.disabled = !canPlay || counts[k + 1] >= 9));
	notesButton.className = "tool wide" + (notesMode ? " on" : "");
	notesButton.setAttribute("aria-pressed", String(notesMode));
	const full = board.entries.every(Boolean);
	msg.textContent = !playing() ? "Watching the race."
		: board.timedOut ? "Time's up."
		: out ? (players().length > 1 ? "Three mistakes: you're out. The race goes on." : "Three mistakes: out.")
		: full && rightCount() !== total ? "Every cell is filled, but something is not right yet."
		: notesMode ? "Notes: tap digits to pencil them in."
		: strict() ? `Mistakes ${board.mistakes} of ${MISTAKES_OUT}`
		: zenMode() ? `Mistakes ${board.mistakes} (zen: just counted)` : "";
}

function renderHud() {
	if (state.phase === "pick") setHud([{ key: "s", text: "Pick a puzzle", className: "g-muted" }]);
	else setHud([
		{ key: "s", text: `${LEVELS[state.level].label}${state.daily ? " · Daily" : ""}${state.mode !== "normal" ? ` · ${state.mode} mode` : ""}` },
		// Zen shows no clock; a sprint counts down.
		...(zenMode() ? [] : [{ key: "t", text: sprintMode() ? `${clock(Math.max(0, state.limit - elapsed()))} left` : clock(elapsed()), className: sprintMode() && state.limit - elapsed() < 30000 ? "" : "g-muted" }]),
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


// ------------------------------------------------------- carrying a digit
//
// Lokesh, 2026-12-06: "make all interactions feel real using drag and drop".
// A digit is picked off the pad and carried to a cell: it rides a little
// above the finger so it can be seen, the cell under it lights up, and let
// go there it writes itself in. Let go anywhere else (or on a given) and it
// flies back to the pad. A tap on a cell then a digit, and the keys, still
// work as they did.

let held = null;
let dragged = false;
const canWrite = (i) => !!board && i >= 0 && !board.given[i] && board.solvedMs == null && playing() && state.phase === "play" && !isOut() && !(strict() && board.mistakes >= MISTAKES_OUT);
/** The cell under (x, y), or -1. */
function cellAt(x, y) {
	const grid = wrap.querySelector(".su-grid");
	if (!grid) return -1;
	const b = grid.getBoundingClientRect();
	if (x < b.left || x >= b.right || y < b.top || y >= b.bottom) return -1;
	return Math.floor(((y - b.top) / b.height) * 9) * 9 + Math.floor(((x - b.left) / b.width) * 9);
}
/** The digit just written goes in like a pen stroke, never quite the same. */
function writeIn(i) {
	feel.place(0.6);
	feel.buzz(6);
	const c = cells[i];
	if (!c || feel.reduced()) return;
	c.style.setProperty("--wr", `${(Math.random() * 10 - 5).toFixed(1)}deg`);
	c.style.setProperty("--wt", `${220 + Math.round(Math.random() * 80)}ms`);
	c.classList.remove("write");
	requestAnimationFrame(() => {
		void c.offsetWidth;
		c.classList.add("write");
		c.addEventListener("animationend", () => c.classList.remove("write"), { once: true });
	});
}
function moveHeld(x, y) {
	const h = held;
	h.x = x;
	h.y = y;
	const lift = h.touch ? h.size * 0.9 : 0;
	const i = cellAt(x, y - lift);
	const at = canWrite(i) ? i : -1;
	if (at !== h.at) {
		cells[h.at]?.classList.remove("drop");
		cells[at]?.classList.add("drop");
		h.at = at;
	}
	h.ghost.style.transform = `translate(${x - h.size / 2}px, ${y - h.size / 2 - lift}px) rotate(${h.tilt}deg)`;
}
function letGoDigit(cancel) {
	const h = held;
	held = null;
	dragged = true;
	setTimeout(() => (dragged = false), 0);
	cells[h.at]?.classList.remove("drop");
	const ok = !cancel && h.at >= 0;
	const to = (ok ? cells[h.at] : h.from).getBoundingClientRect();
	const end = () => h.ghost.remove();
	if (feel.reduced()) end();
	else {
		const tx = to.left + to.width / 2 - h.size / 2;
		const ty = to.top + to.height / 2 - h.size / 2;
		h.ghost.animate([{ transform: h.ghost.style.transform, opacity: 1 }, { transform: `translate(${tx}px, ${ty}px) scale(${ok ? 0.7 : 1})`, opacity: ok ? 0 : 1 }], {
			duration: ok ? 120 : 220,
			easing: ok ? "ease-in" : "cubic-bezier(0.2, 0.8, 0.3, 1.1)",
			fill: "forwards",
		}).onfinish = end;
	}
	if (ok) {
		selected = h.at;
		place(h.digit, { keep: true });
		render();
	}
}
let press = null;
wrap.addEventListener("pointerdown", (e) => {
	const b = e.target.closest(".su-pad button[data-digit]");
	if (!b || b.disabled || held || e.button > 0) return;
	press = { pid: e.pointerId, x0: e.clientX, y0: e.clientY, from: b, digit: Number(b.dataset.digit), touch: e.pointerType === "touch" };
});
document.addEventListener("pointermove", (e) => {
	if (held && e.pointerId === held.pid) {
		held.tilt = feel.reduced() ? 0 : Math.max(-12, Math.min(12, (e.clientX - held.x) * 2));
		return moveHeld(e.clientX, e.clientY);
	}
	if (!press || e.pointerId !== press.pid || Math.hypot(e.clientX - press.x0, e.clientY - press.y0) < 6) return;
	const p = press;
	press = null;
	try {
		p.from.setPointerCapture?.(e.pointerId);
	} catch {}
	const size = Math.max(44, Math.round((wrap.querySelector(".su-grid")?.clientWidth ?? 360) / 9 * 1.15));
	const ghost = el("div", "su-held", String(p.digit));
	ghost.style.setProperty("--hs", `${size}px`);
	document.body.append(ghost);
	held = { pid: p.pid, digit: p.digit, from: p.from, ghost, size, touch: p.touch, at: -1, tilt: 0, x: e.clientX, y: e.clientY };
	feel.tap();
	feel.buzz(5);
	moveHeld(e.clientX, e.clientY);
});
const upDigit = (e) => {
	if (press && e.pointerId === press.pid) press = null;
	if (held && e.pointerId === held.pid) letGoDigit(e.type === "pointercancel");
};
document.addEventListener("pointerup", upDigit);
document.addEventListener("pointercancel", upDigit);

// ------------------------------------------------------------------ the input

addEventListener("keydown", (e) => {
	if (state.phase !== "play") return;
	if (e.key >= "1" && e.key <= "9") place(Number(e.key));
	else if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") place(0);
	else if ((e.key === "n" || e.key === "N") && !hardMode()) {
		notesMode = !notesMode;
		render();
	} else if (e.key === "ArrowUp") move(-1, 0);
	else if (e.key === "ArrowDown") move(1, 0);
	else if (e.key === "ArrowLeft") move(0, -1);
	else if (e.key === "ArrowRight") move(0, 1);
	else return;
	e.preventDefault();
});
addEventListener("resize", sizeDigits);

// ----------------------------------------------------------------------- boot

arcade.on("view", ({ state: next }) => {
	state = next;
	onState();
});
// The host may change (the pick screen is the host's), and names with it.
arcade.on("roster", () => render());
setInterval(() => {
	if (state.phase === "play") {
		checkClock();
		renderHud();
	}
}, 1000);

arcade.init.then((init) => {
	storage = init.storage ?? {};
	level = LEVEL_IDS.includes(store.get("level")) ? store.get("level") : "easy";
	best = store.get("best") ?? {};
	dailyDone = store.get("daily") ?? {};
	// Nothing a player used before levels were locked ever locks: any history with a level keeps it (and every one below it) open.
	ladder = AM.readLadder(store.get("ladder"));
	const was = ladder;
	ladder = AM.markUsed(ladder, [...Object.keys(best), ...Object.keys(dailyDone).map((k) => k.split(":")[1]), store.get("level"), store.get("current")?.level].filter((l) => LEVELS[l]));
	if (ladder !== was) store.set("ladder", ladder);
	render();
});

/** For the tests: the race as this phone sees it, and its own board. */
arcade.debug = () => ({
	phase: state.phase,
	match: state.match,
	level: state.level,
	mistakes: state.mistakes,
	mode: state.mode,
	ladder,
	out: { ...(state.out ?? {}) },
	daily: state.daily,
	puzzle: state.puzzle,
	solution: state.solution,
	progress: { ...state.progress },
	winner: state.winner,
	entries: board ? toText(board.entries) : null,
	notes: board ? board.notes.slice() : null,
	selected,
	notesMode,
});
