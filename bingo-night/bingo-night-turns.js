// bingo-night/bingo-night-turns.js — the page of "1–25 · Take turns" (the pencil-and-paper preset).
//
// bingo-night.js (the main page) owns the setup, the "Next game" line and the
// 75-ball caller's screen; when the game dealt is the 1–25 preset it hands
// every view to `bingoNightTurnsPage(ctx).update(state)`. The rules are
// bingo-night-turns-rules.js, on the host.
//
// Three screens: ARRANGE (an empty card, tap cells to write 1, 2, 3 …, UNDO,
// CLEAR, FILL REST; once full, drag one number onto another to swap, or tap
// one then another; READY), CALL (the call just made, big, with whose it was;
// every call so far; the winners board; your card, to strike by hand; BINGO;
// on your turn a tap on a number of yours calls it), and the END (the places,
// and every card with its lines marked).
//
// Strikes are this phone's own and only help their player see: the host
// judges a claim on the calls and the card. They are kept on the phone and
// come back after a reload.

function bingoNightTurnsPage(ctx) {
	const { el, btn, feel, arcade, me, nameOf, seatColour, store, busy, reduced } = ctx;
	const TR = bingoNightTurns;
	const { LETTERS, TARGETS, canStrike, struckLines, lettersFor } = TR;
	const LINES = bingoNightRules.LINES;
	const LOCKOUT_MS = bingoNightRules.LOCKOUT_MS;

	const css = document.createElement("style");
	css.textContent = `
	.tn[hidden] { display: none; }
	.tn-head, .tn-main { width: 100%; max-width: 440px; display: flex; flex-direction: column; align-items: center; gap: 6px; box-sizing: border-box; }
	.tn-main { flex: 1 1 auto; min-height: 0; }
	.tn-head > [hidden], .tn-main > [hidden] { display: none; }
	.tn-block { width: 100%; display: flex; flex-direction: column; gap: 6px; align-items: center; }
	.tn-title { display: flex; align-items: baseline; justify-content: space-between; width: 100%; gap: 10px; }
	.tn-title h2 { margin: 0; font-family: var(--font-display, inherit); font-weight: normal; font-size: 1.3rem; letter-spacing: 0.14em; color: var(--ink); }
	.tn-clock { font-family: var(--font-display, inherit); font-size: 1.5rem; font-variant-numeric: tabular-nums; color: var(--ink); min-width: 3ch; text-align: right; }
	.tn-clock.low { color: var(--danger); }
	.tn-bar { width: 100%; height: 5px; border-radius: 3px; background: var(--surface-2); overflow: hidden; }
	.tn-bar i { display: block; height: 100%; width: 100%; background: var(--accent); transform-origin: left; transform: scaleX(1); transition: transform 1s linear; }
	.tn-bar.low i { background: var(--danger); }
	.tn-hint { font-size: 0.82rem; line-height: 1.3; color: var(--ink-2); text-align: center; min-height: 1.3em; }
	.tn-hint b { color: var(--ink); }
	/* The call. */
	.tn-banner { display: grid; grid-template-columns: auto 1fr; gap: 12px; align-items: center; width: 100%; }
	.tn-ball { width: 72px; height: 72px; border-radius: 50%; display: grid; place-items: center; font-family: var(--font-display, inherit); font-weight: 800; font-size: 2rem;
		color: var(--ink); background: radial-gradient(circle at 34% 28%, color-mix(in oklch, var(--seat, var(--accent)) 35%, white) 0 10%, var(--bn-paper) 11% 58%, var(--seat, var(--accent)) 60%);
		box-shadow: 0 6px 14px color-mix(in oklch, var(--ink) 25%, transparent); }
	.tn-ball.none { font-size: 1.3rem; color: var(--ink-2); }
	.tn-ball.roll { animation: tn-roll var(--dur, 520ms) cubic-bezier(0.2, 0.9, 0.3, 1.15) both; }
	@keyframes tn-roll { from { transform: translateX(var(--from, 140px)) rotate(var(--spin, 300deg)) scale(0.6); opacity: 0.3; } to { transform: none; opacity: 1; } }
	.tn-who { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
	.tn-who b { font-size: 1rem; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.tn-who span { font-size: 0.8rem; color: var(--ink-2); }
	.tn-who .turn { font-weight: 700; color: var(--accent); letter-spacing: 0.04em; }
	.tn-who .turn.mine { animation: tn-pulse 1.1s ease-in-out infinite; }
	@keyframes tn-pulse { 50% { opacity: 0.55; } }
	.tn-calls { display: flex; gap: 5px; width: 100%; overflow-x: auto; overflow-y: hidden; padding: 2px 1px 4px; scrollbar-width: thin; min-height: 38px; align-items: center; }
	.tn-calls:empty::before { content: "No numbers called yet"; font-size: 0.78rem; color: var(--ink-2); }
	.tn-mini { flex: none; width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; font-size: 0.78rem; font-weight: 700; color: var(--ink);
		background: radial-gradient(circle, var(--bn-paper) 0 56%, var(--seat, var(--accent)) 58%); }
	.tn-mini.auto { outline: 1.5px dashed var(--ink-2); outline-offset: 1px; }
	.tn-wins { width: 100%; min-height: 44px; display: flex; align-items: center; gap: 8px; padding: 4px 12px; border-radius: 22px; border: 2px solid var(--rule); background: var(--surface);
		color: var(--ink); font: inherit; font-size: 0.8rem; cursor: pointer; text-align: left; box-sizing: border-box; }
	.tn-wins b { letter-spacing: 0.08em; font-size: 0.75rem; color: var(--ink-2); flex: none; }
	.tn-wins span { min-width: 0; flex: 1 1 auto; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.tn-wins.some { border-color: var(--good); }
	.tn-wins.some b { color: var(--good); }
	/* The strip of players. */
	.tn-strip { display: flex; flex-wrap: wrap; gap: 5px; justify-content: center; width: 100%; }
	.tn-chip { display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 9px 0 5px; border-radius: 13px; max-width: 46%; background: var(--surface); border: 1.5px solid var(--rule);
		font-size: 0.75rem; color: var(--ink-2); }
	.tn-chip i { width: 14px; height: 14px; border-radius: 50%; flex: none; background: var(--seat); }
	.tn-chip span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
	.tn-chip b { font-weight: 700; letter-spacing: 0.04em; }
	.tn-chip.me { color: var(--ink); }
	.tn-chip.on { border-color: var(--accent); color: var(--ink); }
	.tn-chip.won { border-color: var(--good); color: var(--ink); } .tn-chip.won b { color: var(--good); }
	.tn-chip.wait b { color: var(--danger); }
	.tn-chip.gone { opacity: 0.55; }
	/* The card. */
	.tn-bay { position: relative; flex: 1 1 auto; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; }
	.tn-card { --cs: 56px; display: grid; grid-template-columns: repeat(5, var(--cs)); grid-template-rows: max(24px, calc(var(--cs) * 0.5)) repeat(5, var(--cs)); padding: 6px; border-radius: 14px; background: var(--bn-paper);
		box-sizing: content-box; box-shadow: 0 0 0 1px var(--rule), 0 10px 24px color-mix(in oklch, var(--ink) 18%, transparent); -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
	.tn-card[hidden] { display: none; }
	.tn-head-l { display: grid; place-items: center; margin: 0 2px 4px; border-radius: 8px; background: var(--ink-2); color: var(--bn-paper); font-family: var(--font-display, inherit); font-weight: 800;
		font-size: max(0.85rem, calc(var(--cs) * 0.32)); letter-spacing: 0.08em; transition: background 200ms, opacity 200ms; }
	.tn-head-l.out { background: var(--good); text-decoration: line-through; text-decoration-thickness: 3px; }
	.tn-cell { position: relative; margin: 0; padding: 0; border: 0; border-right: 1px solid var(--rule); border-bottom: 1px solid var(--rule); background: none; color: var(--ink); font: inherit; font-weight: 700;
		font-size: max(0.85rem, calc(var(--cs) * 0.4)); font-variant-numeric: tabular-nums; display: grid; place-items: center; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
	.tn-cell:nth-child(5n + 10) { border-right: 0; }
	.tn-cell.last-row { border-bottom: 0; }
	.tn-cell span { position: relative; z-index: 2; text-shadow: 0 0 3px var(--bn-paper), 0 0 6px var(--bn-paper); pointer-events: none; }
	.tn-cell:focus-visible { outline: 3px solid var(--accent); outline-offset: -3px; z-index: 3; }
	.tn-cell:disabled { cursor: default; }
	.tn-cell.empty { background: color-mix(in oklch, var(--surface-2) 55%, transparent); }
	.tn-cell.empty:not(:disabled):hover { background: color-mix(in oklch, var(--accent) 16%, transparent); }
	.tn-cell.drag { touch-action: none; cursor: grab; }
	.tn-cell.picked { background: color-mix(in oklch, var(--accent) 28%, transparent); box-shadow: inset 0 0 0 3px var(--accent); }
	.tn-cell.over { background: color-mix(in oklch, var(--accent) 22%, transparent); box-shadow: inset 0 0 0 3px var(--accent); }
	.tn-cell.lifted span { opacity: 0.25; }
	.tn-cell.can span { color: var(--accent); }
	.tn-cell.can::before { content: ""; position: absolute; inset: 14%; border-radius: 50%; border: 2px dashed var(--accent); z-index: 1; animation: tn-pulse 1.1s ease-in-out infinite; }
	.tn-cell.now { box-shadow: inset 0 0 0 3px var(--seat, var(--accent)); }
	.tn-cell.win { background: color-mix(in oklch, var(--good) 22%, transparent); }
	.tn-cell svg.strike { position: absolute; inset: 6%; width: 88%; height: 88%; z-index: 1; overflow: visible; pointer-events: none; }
	.tn-cell svg.strike path { fill: none; stroke: var(--bn-ink, var(--accent)); stroke-width: 7; stroke-linecap: round; opacity: 0.75; }
	.tn-cell svg.strike.fresh path { stroke-dasharray: 100; stroke-dashoffset: 100; animation: tn-draw 220ms ease-out forwards; }
	.tn-cell svg.strike.fresh path + path { animation-delay: 110ms; }
	@keyframes tn-draw { to { stroke-dashoffset: 0; } }
	.tn-cell.nudge span { animation: tn-nudge 260ms ease-in-out; }
	@keyframes tn-nudge { 25% { transform: translateX(-3px); } 75% { transform: translateX(3px); } }
	.tn-chipfly { position: fixed; z-index: 60; width: 52px; height: 52px; margin: -26px 0 0 -26px; border-radius: 12px; display: grid; place-items: center; pointer-events: none;
		background: var(--bn-paper); color: var(--ink); font-weight: 800; font-size: 1.3rem; box-shadow: 0 0 0 2px var(--accent), 0 10px 22px color-mix(in oklch, var(--ink) 35%, transparent); transform: scale(1.08) rotate(-3deg); }
	@media (prefers-reduced-motion: reduce) { .tn-ball.roll, .tn-cell svg.strike.fresh path, .tn-cell.nudge span, .tn-who .turn.mine, .tn-cell.can::before, .tn-bingo.shake { animation: none; } .tn-cell svg.strike.fresh path { stroke-dashoffset: 0; } .tn-bar i { transition: none; } }
	/* The buttons. */
	.tn-tools { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; width: 100%; }
	.tn-tools button { min-height: 48px; min-width: 44px; border-radius: 10px; border: 2px solid var(--rule); background: var(--surface); color: var(--ink); font: inherit; font-size: 0.8rem; letter-spacing: 0.08em; cursor: pointer; }
	.tn-tools button:disabled { opacity: 0.45; cursor: default; }
	.tn-go { display: flex; flex-direction: column; gap: 4px; width: 100%; align-items: center; }
	.tn-bingo { width: 100%; min-height: 54px; border-radius: 27px; border: 0; cursor: pointer; font: inherit; font-family: var(--font-display, inherit); font-size: 1.3rem; font-weight: 800; letter-spacing: 0.16em;
		background: var(--accent); color: var(--on-accent, var(--bg)); box-shadow: 0 4px 0 color-mix(in oklch, var(--accent) 60%, black); }
	.tn-bingo:active:not(:disabled) { transform: translateY(3px); box-shadow: 0 1px 0 color-mix(in oklch, var(--accent) 60%, black); }
	.tn-bingo:disabled { cursor: default; background: var(--surface-2); color: var(--ink-2); box-shadow: none; }
	.tn-bingo.good:disabled { background: var(--good); color: var(--bg); }
	.tn-bingo.locked:disabled { background: color-mix(in oklch, var(--danger) 30%, var(--surface)); color: var(--ink); }
	.tn-bingo.shake { animation: bn-shake 420ms ease-in-out; }
	.tn-msg { min-height: 1.3em; font-size: 0.78rem; line-height: 1.3; color: var(--ink-2); text-align: center; }
	/* The winners board, as a sheet. */
	.tn-sheet { position: absolute; z-index: 5; left: 8px; right: 8px; top: calc(env(safe-area-inset-top) + 56px); max-width: 440px; margin: 0 auto; display: flex; flex-direction: column; gap: 6px; padding: 12px;
		border-radius: 14px; background: var(--bg); box-shadow: 0 0 0 1px var(--rule), 0 14px 30px color-mix(in oklch, var(--ink) 30%, transparent); max-height: 70%; overflow-y: auto; }
	.tn-sheet[hidden] { display: none; }
	.tn-sheet h3 { margin: 0; font-size: 0.85rem; letter-spacing: 0.1em; color: var(--ink-2); font-weight: 600; text-align: center; }
	.tn-sheet ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
	.tn-sheet li { display: grid; grid-template-columns: 3.2ch 16px 1fr auto; gap: 8px; align-items: center; min-height: 36px; padding: 0 8px; border-radius: 8px; background: var(--surface); font-size: 0.9rem; }
	.tn-sheet li b { font-family: var(--font-display, inherit); color: var(--good); }
	.tn-sheet li i { width: 14px; height: 14px; border-radius: 50%; background: var(--seat); }
	.tn-sheet li span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.tn-sheet li small { color: var(--ink-2); font-size: 0.78rem; }
	.tn-sheet li.me { box-shadow: inset 0 0 0 2px var(--accent); }
	.tn-sheet p { margin: 0; font-size: 0.8rem; color: var(--ink-2); text-align: center; }
	.tn-sheet button.neon-btn { align-self: center; min-height: 44px; min-width: 120px; }
	/* The end. */
	.tn-end { text-align: center; width: 100%; }
	.tn-end h3 { margin: 0; font-family: var(--font-display, inherit); font-size: 1.15rem; letter-spacing: 0.08em; color: var(--accent); }
	.tn-end p { margin: 2px 0 0; font-size: 0.8rem; color: var(--ink-2); }
	.tn-reveal { flex: 1 1 auto; min-height: 0; width: 100%; overflow-y: auto; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; align-content: start; padding: 2px 2px 6px; }
	.tn-mcard { display: flex; flex-direction: column; gap: 3px; padding: 6px; border-radius: 10px; background: var(--bn-paper); box-shadow: 0 0 0 1px var(--rule); min-width: 0; }
	.tn-mcard.me { box-shadow: 0 0 0 2px var(--accent); }
	.tn-mcard.placed { box-shadow: 0 0 0 2px var(--good); }
	.tn-mcard header { display: flex; align-items: center; gap: 5px; font-size: 0.75rem; color: var(--ink); min-width: 0; }
	.tn-mcard header i { width: 12px; height: 12px; border-radius: 50%; flex: none; background: var(--seat); }
	.tn-mcard header span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 1 1 auto; }
	.tn-mcard header b { flex: none; color: var(--good); letter-spacing: 0.04em; }
	.tn-mgrid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 1px; background: var(--rule); border-radius: 4px; overflow: hidden; }
	.tn-mgrid span { aspect-ratio: 1; display: grid; place-items: center; font-size: 0.72rem; font-variant-numeric: tabular-nums; background: var(--bn-paper); color: var(--ink-2); }
	.tn-mgrid span.called { color: var(--ink); font-weight: 700; }
	.tn-mgrid span.line { background: color-mix(in oklch, var(--good) 35%, var(--bn-paper)); color: var(--ink); font-weight: 800; }
	.bn.over .tn-main { padding-bottom: 0; }
	`;
	document.head.append(css);

	// ---------------------------------------------------------------- DOM

	const head = el("div", "tn tn-head");
	const main = el("div", "tn tn-main");

	// arrange header
	const arrBlock = el("div", "tn-block");
	const arrTitle = el("div", "tn-title");
	const arrClock = el("b", "tn-clock", "");
	arrTitle.append(el("h2", null, "ARRANGE"), arrClock);
	const arrBar = el("div", "tn-bar");
	const arrFill = el("i");
	arrBar.append(arrFill);
	const arrHint = el("div", "tn-hint");
	arrBlock.append(arrTitle, arrBar, arrHint);

	// call header
	const callBlock = el("div", "tn-block");
	const banner = el("div", "tn-banner");
	const ball = el("div", "tn-ball none", "—");
	ball.setAttribute("role", "status");
	ball.setAttribute("aria-live", "polite");
	const who = el("div", "tn-who");
	const whoCalled = el("b");
	const whoHow = el("span");
	const whoTurn = el("span", "turn");
	who.append(whoCalled, whoHow, whoTurn);
	banner.append(ball, who);
	const callBar = el("div", "tn-bar");
	const callFill = el("i");
	callBar.append(callFill);
	const calls = el("div", "tn-calls");
	calls.setAttribute("aria-label", "Numbers called so far");
	const winsBtn = btn("tn-wins");
	winsBtn.setAttribute("aria-haspopup", "dialog");
	winsBtn.setAttribute("aria-expanded", "false");
	callBlock.append(banner, callBar, calls, winsBtn);

	// end header
	const endBlock = el("div", "tn-end");

	head.append(arrBlock, callBlock, endBlock);

	// main
	const strip = el("div", "tn-strip");
	const bay = el("div", "tn-bay");
	const card = el("div", "tn-card");
	card.setAttribute("role", "grid");
	bay.append(card);
	const tools = el("div", "tn-tools");
	const undoBtn = btn(null, "UNDO");
	const clearBtn = btn(null, "CLEAR");
	const fillBtn = btn(null, "FILL REST");
	tools.append(undoBtn, clearBtn, fillBtn);
	const go = el("div", "tn-go");
	const goBtn = btn("tn-bingo", "READY");
	const msg = el("div", "tn-msg");
	msg.setAttribute("aria-live", "polite");
	go.append(goBtn, msg);
	const reveal = el("div", "tn-reveal");
	main.append(strip, bay, tools, go, reveal);

	const sheet = el("div", "tn-sheet");
	sheet.hidden = true;
	sheet.setAttribute("role", "dialog");
	sheet.setAttribute("aria-label", "Winners board");

	let state = null;

	// ---------------------------------------------------------------- local state

	const playing = () => !!state?.card && state.you === me();
	/** This phone's strikes on this game's card: one entry per cell, 0 or the stroke's seed. */
	let strikes = Array(25).fill(0);
	let strikeKey = "";
	let claimK = 0;
	let pending = null; // { k, n, match, sentAt, fouls }
	let lockEnd = 0;
	let outcome = null;
	let picked = -1; // the cell picked for a swap
	let focusAt = -1;
	let pickedAt = -1; // the call count a pick was sent for (one tap, one call)
	const now = () => performance.now();

	const gameKey = () => (state?.card && state.phase !== "arrange" ? `${state.match}:${state.card.join(".")}` : "");
	const save = () => {
		if (!playing() || state.phase !== "call") return;
		store.set("tcurrent", { key: strikeKey, strikes, k: claimK, pending: pending?.k ?? 0, n: pending?.n ?? 0 });
	};
	function openCard() {
		strikeKey = gameKey();
		const saved = store.get("tcurrent");
		const resume = saved?.key === strikeKey ? saved : null;
		strikes = Array.isArray(resume?.strikes) && resume.strikes.length === 25 ? resume.strikes.slice() : Array(25).fill(0);
		claimK = Math.max(resume ? resume.k | 0 : 0, state.seen | 0);
		pending = resume && resume.pending > state.seen ? { k: resume.pending, n: resume.n | 0, match: state.match, sentAt: -Infinity, fouls: state.fouls[me()] ?? 0 } : null;
		outcome = state.claimed[me()] ? "good" : null;
		lockEnd = 0;
	}

	// ---------------------------------------------------------------- the card

	let cells = [];
	let heads = [];
	let cellSize = 56;
	let built = false;
	function build() {
		const frag = document.createDocumentFragment();
		heads = LETTERS.map((L) => {
			const h = el("div", "tn-head-l", L);
			h.setAttribute("role", "columnheader");
			frag.append(h);
			return h;
		});
		cells = Array.from({ length: 25 }, (_, i) => {
			const b = btn("tn-cell" + (i >= 20 ? " last-row" : ""));
			b.dataset.i = String(i);
			b.setAttribute("role", "gridcell");
			b.tabIndex = -1;
			b.addEventListener("click", () => {
				if (dragged) return;
				focusAt = i;
				tapCell(i);
			});
			b.addEventListener("focus", () => (focusAt = i));
			b.addEventListener("pointerdown", (e) => dragStart(e, i));
			frag.append(b);
			return b;
		});
		card.replaceChildren(frag);
		(cells[Math.max(0, focusAt)] ?? cells[0]).tabIndex = 0;
		built = true;
		shown = Array(25).fill("");
	}

	let shown = [];
	const strikeSvg = (seed, fresh) => {
		const rng = bingoNightRules.rngFrom(seed);
		const j = () => (rng() - 0.5) * 10;
		return `<svg class="strike${fresh && !reduced() ? " fresh" : ""}" viewBox="0 0 100 100" aria-hidden="true" preserveAspectRatio="none"><path pathLength="100" d="M${14 + j()} ${16 + j()}L${86 + j()} ${86 + j()}"/><path pathLength="100" d="M${86 + j()} ${14 + j()}L${14 + j()} ${86 + j()}"/></svg>`;
	};

	/** One cell as it should look now. */
	function drawCell(i, fresh) {
		const c = cells[i];
		if (!c || !state?.card) return;
		const n = state.card[i];
		const phase = state.phase;
		const called = new Set(state.called);
		const over = phase === "over";
		const mineLines = over ? new Set((state.reveal?.[me()]?.lines ?? []).flatMap((k) => LINES[k])) : null;
		const myTurn = phase === "call" && state.caller === me() && playing() && pickedAt !== state.called.length;
		const canPick = myTurn && n && !called.has(n);
		const lastN = state.called.at(-1);
		const full = state.card.every(Boolean);
		const draggable = phase === "arrange" && playing() && !state.ready[me()] && full;
		const cls =
			"tn-cell" + (i >= 20 ? " last-row" : "") + (n ? "" : " empty") + (canPick ? " can" : "") + (draggable ? " drag" : "") + (picked === i ? " picked" : "") +
			(phase === "call" && n && n === lastN ? " now" : "") + (over && mineLines.has(i) ? " win" : "");
		const key = JSON.stringify([n, strikes[i], cls, phase, playing(), draggable]);
		if (shown[i] === key && !fresh) return;
		const redraw = fresh || !shown[i] || JSON.parse(shown[i])[0] !== n || JSON.parse(shown[i])[1] !== strikes[i];
		shown[i] = key;
		c.className = cls + (c.classList.contains("nudge") ? " nudge" : "") + (c.classList.contains("over") ? " over" : "") + (c.classList.contains("lifted") ? " lifted" : "");
		c.disabled = !playing() || phase === "over" || phase === "setup" || (phase === "arrange" && !!state.ready[me()]);
		if (redraw) c.innerHTML = (strikes[i] ? strikeSvg(strikes[i], fresh) : "") + (n ? `<span>${n}</span>` : "<span></span>");
		c.style.setProperty("--seat", seatColour(state.callers?.[state.called.indexOf(n)] ?? me()));
		c.setAttribute("aria-label", n ? `${n}${strikes[i] ? ", struck" : called.has(n) ? ", called" : ""}${canPick ? ", tap to call it" : ""}` : "Empty cell");
	}
	function drawAll() {
		if (!built) build();
		for (let i = 0; i < 25; i++) drawCell(i, false);
	}

	/** The card as big as the room allows (never under 44px a cell while playing), at most 68. */
	function fit() {
		if (!built) return;
		const w = bay.clientWidth - 12;
		const h = bay.clientHeight - 12;
		if (w <= 0 || h <= 0) return;
		const cs = Math.floor(Math.min(68, w / 5, (h - 4) / 5.5));
		cellSize = Math.max(44, cs);
		card.style.setProperty("--cs", `${cellSize}px`);
	}

	function nudge(i) {
		const c = cells[i];
		if (!c || reduced()) return;
		c.classList.remove("nudge");
		void c.offsetWidth;
		c.classList.add("nudge");
		setTimeout(() => c.classList.remove("nudge"), 280);
	}

	// ---------------------------------------------------------------- taps and drags

	let drag = null; // { i, x, y, chip, started, pointerId }
	let dragged = false; // a drag just ended: swallow its click

	function dragStart(e, i) {
		if (!state || state.phase !== "arrange" || !playing() || state.ready[me()] || !state.card.every(Boolean)) return;
		if (e.button != null && e.button !== 0) return;
		drag = { i, x: e.clientX, y: e.clientY, chip: null, started: false, pointerId: e.pointerId };
		cells[i].setPointerCapture?.(e.pointerId);
		cells[i].addEventListener("pointermove", dragMove);
		cells[i].addEventListener("pointerup", dragEnd);
		cells[i].addEventListener("pointercancel", dragCancel);
	}
	function dragMove(e) {
		if (!drag) return;
		if (!drag.started) {
			if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
			drag.started = true;
			const chip = el("div", "tn-chipfly", String(state.card[drag.i]));
			document.body.append(chip);
			drag.chip = chip;
			cells[drag.i].classList.add("lifted");
			picked = -1;
			feel.tap();
		}
		drag.chip.style.left = `${e.clientX}px`;
		drag.chip.style.top = `${e.clientY}px`;
		const over = cellAt(e.clientX, e.clientY);
		for (const c of cells) c.classList.toggle("over", c === cells[over] && over !== drag.i);
	}
	function cellAt(x, y) {
		const t = document.elementFromPoint(x, y)?.closest?.(".tn-cell");
		return t ? Number(t.dataset.i) : -1;
	}
	function dragEnd(e) {
		const d = drag;
		dragCleanup();
		if (!d || !d.started) return;
		dragged = true;
		setTimeout(() => (dragged = false), 60);
		const to = cellAt(e.clientX, e.clientY);
		if (to >= 0 && to !== d.i) swap(d.i, to);
	}
	function dragCancel() {
		dragCleanup();
	}
	function dragCleanup() {
		if (!drag) return;
		const c = cells[drag.i];
		c.removeEventListener("pointermove", dragMove);
		c.removeEventListener("pointerup", dragEnd);
		c.removeEventListener("pointercancel", dragCancel);
		c.classList.remove("lifted");
		drag.chip?.remove();
		for (const x of cells) x.classList.remove("over");
		drag = null;
	}

	function swap(i, j) {
		picked = -1;
		feel.place(0.7);
		feel.buzz(12);
		arcade.act({ swap: [i, j] });
		drawAll();
	}

	/** A tap: write the next number, pick for a swap, strike, or (on your turn) call. */
	function tapCell(i) {
		if (!state || !playing()) return;
		if (state.phase === "arrange") {
			if (state.ready[me()]) return;
			const n = state.card[i];
			if (!n) {
				feel.tap();
				feel.buzz(8);
				arcade.act({ place: i });
			} else if (state.card.every(Boolean)) {
				// Tap one, then another: the fallback for the drag.
				if (picked < 0) picked = i;
				else if (picked === i) picked = -1;
				else return swap(picked, i);
				feel.tap();
				drawAll();
				say(picked >= 0 ? `Tap another cell to swap ${state.card[picked]} with it.` : "");
			} else {
				nudge(i);
				feel.tap();
				say("That cell has a number. UNDO takes the last one back.");
			}
			return;
		}
		if (state.phase !== "call") return;
		const n = state.card[i];
		const called = new Set(state.called);
		if (called.has(n)) return strike(i);
		if (state.caller === me() && pickedAt !== state.called.length) {
			pickedAt = state.called.length;
			feel.place(1);
			feel.buzz(16);
			arcade.act({ pick: { match: state.match, k: state.called.length, n } });
			drawAll();
			return;
		}
		nudge(i);
		feel.tap();
		say(`${n} hasn't been called.`);
	}

	/** Strike cell i (a number that has been called), the stroke's shape its own each time. */
	function strike(i, quiet) {
		if (!playing() || state.phase !== "call" || strikes[i]) return;
		if (!canStrike(state.card, new Set(state.called), i)) return;
		strikes[i] = 1 + Math.floor(Math.random() * 1e6);
		save();
		drawCell(i, true);
		if (!quiet) {
			feel.burst(500 + Math.random() * 200, 0.8, 50, 0.3);
			feel.buzz(10);
			busy(300);
		}
		renderLetters();
		const lines = struckLines(state.card, (j) => !!strikes[j]);
		if (!quiet && lines >= state.target && !state.claimed[me()]) say("That's your target — call BINGO!");
	}

	// ---------------------------------------------------------------- claims

	const lockedHere = () => (state?.locked?.[me()] ?? false) || lockEnd > now();
	const canClaim = () => playing() && state.phase === "call" && !state.claimed[me()] && !pending && !lockedHere() && !state.left?.[me()];
	function claimBingo() {
		if (!canClaim()) {
			if (lockedHere()) feel.tap();
			return;
		}
		claimK += 1;
		pending = { k: claimK, n: state.called.length, match: state.match, sentAt: now(), fouls: state.fouls[me()] ?? 0 };
		outcome = null;
		save();
		send();
		feel.place(1);
		feel.buzz(20);
		render();
	}
	function send() {
		if (!pending) return;
		pending.sentAt = now();
		arcade.act({ claim: { match: pending.match, k: pending.k, n: pending.n } });
	}
	function settleClaim() {
		if (!pending) return;
		if (state.match !== pending.match || state.phase === "setup") {
			pending = null;
			return;
		}
		if (state.seen < pending.k && state.phase === "call") return;
		const self = me();
		if (state.claimed[self]) {
			outcome = "good";
			feel.win();
			feel.buzz(50);
		} else if ((state.fouls[self] ?? 0) > pending.fouls) {
			outcome = "false";
			lockEnd = now() + LOCKOUT_MS;
			feel.crash();
			feel.buzz(140);
			if (!reduced()) {
				goBtn.classList.remove("shake");
				void goBtn.offsetWidth;
				goBtn.classList.add("shake");
				busy(440);
			}
			say(`Not ${TARGETS[state.target].goal.toLowerCase()} yet: ${LOCKOUT_MS / 1000} seconds out.`);
		}
		pending = null;
		save();
	}
	function catchUp() {
		if (pending && state?.phase === "call" && now() - pending.sentAt > 1500) send();
	}

	// ---------------------------------------------------------------- the words

	let sayText = "";
	let sayUntil = 0;
	function say(text) {
		sayText = text;
		sayUntil = now() + 2600;
		renderMsg();
	}
	const ord = (n) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;
	const placeOf = (id) => state.board.find((e) => e.id === id)?.place ?? 0;
	const who_ = (id) => (id === me() ? "You" : nameOf(id));

	function renderMsg() {
		let text = "";
		if (state?.phase === "arrange") {
			text = playing() ? "" : "Watching the game.";
		} else if (state?.phase === "call") {
			const self = me();
			if (!playing()) text = "Watching the game.";
			else if (state.claimed[self] != null) text = `You are ${ord(placeOf(self))}. The game plays on.`;
			else if (state.lastCall) text = "That was the last number. BINGO now, or you finish last.";
			else if (state.closing) text = "Almost over: one player left to place. BINGO if you have it.";
			else if (state.caller === self) text = "Your call: tap a number on your card.";
			else text = "Tap a called number to strike it. BINGO when you reach the target.";
		}
		if (sayUntil > now()) text = sayText;
		if (msg.textContent !== text) msg.textContent = text;
	}

	// ---------------------------------------------------------------- render

	const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
	function setBar(fill, barEl, left, total) {
		fill.style.transform = `scaleX(${total ? Math.max(0, Math.min(1, (left - (reduced() ? 0 : 1)) / total)) : 0})`;
		barEl.classList.toggle("low", left <= 5);
	}

	function renderArrange() {
		const t = state.timer;
		arrClock.textContent = fmt(t.left);
		arrClock.classList.toggle("low", t.left <= 10);
		setBar(arrFill, arrBar, t.left, t.total);
		let hint;
		const card_ = state.card ?? [];
		const filled = card_.filter(Boolean).length;
		if (!playing()) hint = "Everyone is writing their card.";
		else if (state.ready[me()]) hint = "Ready. Waiting for the others…";
		else if (filled < 25) hint = `Tap a cell to write <b>${filled + 1}</b>. Numbers go in order, like on paper.`;
		else hint = "Card full. <b>Drag</b> a number onto another to swap (or tap one, then the other), then READY.";
		if (arrHint.dataset.h !== hint) {
			arrHint.dataset.h = hint;
			arrHint.innerHTML = hint;
		}
		const self = playing() && !state.ready[me()];
		tools.hidden = false;
		undoBtn.disabled = !self || !filled;
		clearBtn.disabled = !self || !filled;
		fillBtn.disabled = !self || filled === 25;
		goBtn.hidden = false;
		goBtn.className = "tn-bingo";
		goBtn.textContent = state.ready[me()] ? "READY ✓" : "READY";
		goBtn.disabled = !self || filled < 25;
		if (self && filled < 25 && !sayUntil) msg.textContent = "Fill the card, or FILL REST, then READY.";
		else if (!self || filled === 25) renderMsg();
	}

	let shownCalls = -1;
	let shownMatch = -1;
	const BELL = [523, 587, 659, 784, 880];
	function renderCall() {
		const t = state.timer;
		const called = state.called;
		const n = called.at(-1);
		const lastBy = state.callers.at(-1);
		if (state.match !== shownMatch || called.length !== shownCalls) {
			const fresh = state.match === shownMatch && called.length > shownCalls && shownCalls >= 0;
			ball.className = "tn-ball" + (n ? "" : " none");
			ball.textContent = n ? String(n) : "—";
			ball.style.setProperty("--seat", n ? seatColour(lastBy) : "var(--ink-2)");
			ball.setAttribute("aria-label", n ? `Called: ${n}` : "No number yet");
			calls.replaceChildren(
				...called.map((x, k) => {
					const m = el("span", "tn-mini" + (state.autos[k] ? " auto" : ""), String(x));
					m.style.setProperty("--seat", seatColour(state.callers[k]));
					m.setAttribute("aria-label", `${x}, ${who_(state.callers[k])}${state.autos[k] ? ", called for them when time ran out" : ""}`);
					return m;
				}),
			);
			calls.scrollLeft = calls.scrollWidth;
			if (fresh && n) announce(n);
			shownCalls = called.length;
			shownMatch = state.match;
			if (playing() && lastBy === me() && n) {
				const i = state.card.indexOf(n);
				if (i >= 0 && !strikes[i]) strike(i, true); // your own call is struck for you
			}
			pickedAt = -1;
			drawAll();
			if (!sheet.hidden) renderSheet();
		}
		if (n) {
			whoCalled.textContent = `${who_(lastBy)} called ${n}`;
			whoHow.textContent = state.autos.at(-1) ? "Time ran out: called for them." : `Call ${called.length} of 25`;
		} else {
			whoCalled.textContent = "First call coming";
			whoHow.textContent = "Call 0 of 25";
		}
		if (state.caller) {
			const mine = state.caller === me() && playing();
			whoTurn.className = "turn" + (mine ? " mine" : "");
			whoTurn.textContent = mine ? `YOUR CALL · ${t.left} s` : `${nameOf(state.caller)} is calling · ${t.left} s`;
			callBar.hidden = false;
			setBar(callFill, callBar, t.left, t.total);
		} else {
			whoTurn.className = "turn";
			whoTurn.textContent = state.lastCall ? "All 25 called: last chance to claim" : "";
			callBar.hidden = true;
		}
		// The winners board bar.
		const board = state.board;
		const key = JSON.stringify([board, state.target, me()]);
		if (winsBtn.dataset.key !== key) {
			winsBtn.dataset.key = key;
			winsBtn.className = "tn-wins" + (board.length ? " some" : "");
			winsBtn.replaceChildren(
				el("b", null, "WINNERS"),
				el("span", null, board.length ? board.slice(0, 4).map((e) => `${ord(e.place)} ${who_(e.id)} (${e.calls})`).join(" · ") : `none yet · target ${TARGETS[state.target].goal.toLowerCase()}`),
			);
		}
		const self = playing();
		tools.hidden = true;
		goBtn.hidden = false;
		renderBingoButton();
		if (!self) goBtn.disabled = true;
	}
	function announce(n) {
		const c = (n - 1) % 5;
		feel.burst(2600 + Math.random() * 600, 4, 18, 0.3);
		feel.tone(BELL[c], 320, 0.14, { type: "triangle", at: 40 });
		if (reduced()) return;
		ball.classList.remove("roll");
		ball.style.setProperty("--from", `${120 + Math.random() * 80}px`);
		ball.style.setProperty("--spin", `${200 + Math.random() * 260}deg`);
		ball.style.setProperty("--dur", `${440 + Math.random() * 200}ms`);
		void ball.offsetWidth;
		ball.classList.add("roll");
		busy(700);
	}

	function renderBingoButton() {
		const self = me();
		let text = "BINGO!";
		let cls = "tn-bingo";
		let off = !canClaim();
		if (!playing()) text = "WATCHING";
		else if (state.claimed[self] != null || outcome === "good") {
			text = `BINGO ✓ ${ord(placeOf(self) || 1)}`;
			cls += " good";
			off = true;
		} else if (pending) text = "CHECKING…";
		else if (lockedHere()) {
			const left = Math.max(1, Math.ceil((lockEnd - now()) / 1000));
			text = lockEnd > now() ? `WAIT ${left}` : "WAIT";
			cls += " locked";
		}
		if (goBtn.textContent !== text) goBtn.textContent = text;
		const want = cls + (goBtn.classList.contains("shake") ? " shake" : "");
		if (goBtn.className !== want) goBtn.className = want;
		goBtn.disabled = off;
	}

	function renderLetters() {
		if (!built || !state?.card) return;
		const k = state.phase === "call" || state.phase === "over" ? lettersFor(struckLines(state.card, (j) => !!strikes[j])) : 0;
		heads.forEach((h, c) => h.classList.toggle("out", c < k));
		card.setAttribute("aria-label", `Your card. ${k} of 5 letters crossed off: ${k} struck lines.`);
	}

	let lastStrip = "";
	function renderStrip() {
		const ids = state.players;
		const key = JSON.stringify([ids, state.phase, state.ready, state.board, state.locked, state.left, state.caller, arcade.party?.members.map((m) => m.name)]);
		if (key === lastStrip) return;
		lastStrip = key;
		const self = me();
		strip.replaceChildren(
			...[self, ...ids.filter((x) => x !== self)].filter((id) => ids.includes(id)).map((id) => {
				const gone = !!state.left[id];
				const placed = placeOf(id);
				const wait = !!state.locked[id];
				const arranging = state.phase === "arrange";
				const chip = el("div", "tn-chip" + (id === self ? " me" : "") + (placed ? " won" : "") + (wait ? " wait" : "") + (gone ? " gone" : "") + (!arranging && state.caller === id ? " on" : ""));
				chip.style.setProperty("--seat", seatColour(id));
				chip.append(el("i"), el("span", null, id === self ? "You" : nameOf(id)));
				const tag = gone ? "LEFT" : placed ? ord(placed).toUpperCase() : wait ? "WAIT" : arranging ? (state.ready[id] ? "READY" : "…") : state.caller === id ? "CALLS" : "";
				if (tag) chip.append(el("b", null, tag));
				return chip;
			}),
		);
		strip.hidden = ids.length < 2;
	}

	function renderSheet() {
		const rows = state.board.map((e) => {
			const li = el("li", e.id === me() ? "me" : "");
			li.style.setProperty("--seat", seatColour(e.id));
			li.append(el("b", null, ord(e.place)), el("i"), el("span", null, who_(e.id)), el("small", null, `call ${e.calls}`));
			return li;
		});
		const close = btn("neon-btn tn-sheet-close", "CLOSE");
		close.addEventListener("click", () => toggleSheet(false));
		const left = state.players.filter((id) => !state.claimed[id] && !state.left[id]).length;
		sheet.replaceChildren(
			el("h3", null, "WINNERS BOARD"),
			...(rows.length ? [Object.assign(el("ol"), {}) ] : [el("p", null, "Nobody has claimed yet.")]),
			el("p", null, `${TARGETS[state.target].label}. The game plays on until all but one player have claimed${left ? ` (${left} still to place)` : ""}.`),
			close,
		);
		const ol = sheet.querySelector("ol");
		if (ol) ol.append(...rows);
	}
	function toggleSheet(on = sheet.hidden) {
		sheet.hidden = !on;
		winsBtn.setAttribute("aria-expanded", String(on));
		for (const n of [head, main]) n.inert = on;
		if (on) {
			renderSheet();
			sheet.querySelector("button")?.focus();
		} else winsBtn.focus();
	}
	winsBtn.addEventListener("click", () => {
		feel.tap();
		toggleSheet();
	});

	function renderOver() {
		const ws = state.winners;
		const title = ws.length ? `BINGO · ${ws.map((id) => who_(id)).join(" & ").toUpperCase()}` : "NO BINGO";
		const first = state.board[0];
		const sub = first
			? `${TARGETS[state.target].label} on call ${first.calls}. ${state.board.slice(0, 4).map((e) => `${ord(e.place)} ${who_(e.id)}`).join(" · ")}`
			: `${state.called.length} numbers called and nobody called BINGO.`;
		const key = `${title}|${sub}`;
		if (endBlock.dataset.key !== key) {
			endBlock.dataset.key = key;
			endBlock.replaceChildren(el("h3", null, title), el("p", null, sub));
		}
		const sig = JSON.stringify([state.reveal, state.board, state.called, me()]);
		if (reveal.dataset.sig === sig) return;
		reveal.dataset.sig = sig;
		const called = new Set(state.called);
		const order = [...state.board.map((e) => e.id), ...state.players.filter((id) => !state.claimed[id])];
		if (order.includes(me())) order.unshift(...order.splice(order.indexOf(me()), 1));
		reveal.replaceChildren(
			...order.filter((id) => state.reveal[id]).map((id) => {
				const r = state.reveal[id];
				const lines = new Set(r.lines.flatMap((k) => LINES[k]));
				const place = placeOf(id);
				const c = el("div", "tn-mcard" + (id === me() ? " me" : "") + (place ? " placed" : ""));
				c.style.setProperty("--seat", seatColour(id));
				const h = el("header");
				h.append(el("i"), el("span", null, id === me() ? "You" : nameOf(id)));
				if (place) h.append(el("b", null, ord(place).toUpperCase()));
				else if (state.left[id]) h.append(el("b", null, "LEFT"));
				const g = el("div", "tn-mgrid");
				r.card.forEach((n, i) => g.append(el("span", (called.has(n) ? "called " : "") + (lines.has(i) ? "line" : ""), String(n))));
				c.append(h, g);
				c.setAttribute("aria-label", `${id === me() ? "Your" : `${nameOf(id)}'s`} card, ${r.lines.length} lines${place ? `, ${ord(place)}` : ""}`);
				return c;
			}),
		);
	}

	function render() {
		if (!state) return;
		const phase = state.phase;
		arrBlock.hidden = phase !== "arrange";
		callBlock.hidden = phase !== "call";
		endBlock.hidden = phase !== "over";
		bay.hidden = phase === "over" || !state.card;
		reveal.hidden = phase !== "over";
		tools.hidden = phase !== "arrange";
		go.hidden = phase === "over";
		strip.hidden = phase === "over" || state.players.length < 2;
		document.body.style.setProperty("--bn-ink", seatColour(me()));
		if (phase === "arrange") renderArrange();
		else if (phase === "call") renderCall();
		else if (phase === "over") renderOver();
		if (phase !== "over") renderStrip();
		renderLetters();
		if (phase === "call") renderMsg();
		requestAnimationFrame(fit);
	}

	// ---------------------------------------------------------------- state in

	let finishedMatch = -1;
	let lastKey = "";
	function update(next) {
		state = next;
		if (!built) build();
		// A new card (the game's numbers are final once the calls begin): its strikes from the save.
		if (state.card && state.phase !== "arrange" && gameKey() !== strikeKey) openCard();
		if (state.phase === "arrange" || state.phase === "setup") {
			strikeKey = "";
			if (state.phase === "setup") picked = -1;
		}
		if (state.phase === "arrange" && state.card?.some((n) => !n) && picked >= 0) picked = -1;
		if (state.phase === "call") {
			settleClaim();
			catchUp();
		}
		if (state.phase === "over" && finishedMatch !== state.match) {
			finishedMatch = state.match;
			pending = null;
			if (!sheet.hidden) toggleSheet(false);
			if (state.winners.includes(me())) feel.win();
		}
		if (state.phase !== "call" && !sheet.hidden) toggleSheet(false);
		const key = `${state.match}|${state.phase}`;
		if (key !== lastKey) {
			lastKey = key;
			shown = Array(25).fill("");
			shownCalls = -1;
			requestAnimationFrame(fit);
		}
		drawAll();
		render();
	}

	// ---------------------------------------------------------------- buttons and keys

	undoBtn.addEventListener("click", () => {
		feel.tap();
		arcade.act({ undo: 1 });
	});
	clearBtn.addEventListener("click", () => {
		feel.tap();
		arcade.act({ clear: 1 });
	});
	fillBtn.addEventListener("click", () => {
		feel.place(0.8);
		arcade.act({ fill: 1 });
	});
	goBtn.addEventListener("click", () => {
		if (state?.phase === "arrange") {
			if (goBtn.disabled) return;
			feel.place(1);
			feel.buzz(20);
			arcade.act({ ready: 1 });
		} else claimBingo();
	});

	function keydown(e) {
		if (!state) return false;
		if (e.key === "Escape" && !sheet.hidden) {
			toggleSheet(false);
			e.preventDefault();
			return true;
		}
		if (state.phase === "call" && (e.key === "b" || e.key === "B")) {
			claimBingo();
			e.preventDefault();
			return true;
		}
		if (state.phase === "call" && (e.key === "w" || e.key === "W")) {
			toggleSheet();
			e.preventDefault();
			return true;
		}
		if (state.phase === "arrange" && (e.key === "u" || e.key === "U")) {
			arcade.act({ undo: 1 });
			e.preventDefault();
			return true;
		}
		if (state.phase !== "arrange" && state.phase !== "call") return false;
		const move = { ArrowUp: -5, ArrowDown: 5, ArrowLeft: -1, ArrowRight: 1 }[e.key];
		if (move == null || !cells.length) return false;
		e.preventDefault();
		let i = focusAt < 0 ? 0 : focusAt;
		const r = Math.floor(i / 5);
		const c = i % 5;
		if (move === -1 && c > 0) i -= 1;
		else if (move === 1 && c < 4) i += 1;
		else if (move === -5 && r > 0) i -= 5;
		else if (move === 5 && r < 4) i += 5;
		for (const b of cells) b.tabIndex = -1;
		cells[i].tabIndex = 0;
		focusAt = i;
		cells[i].focus();
		return true;
	}

	// ---------------------------------------------------------------- the clock on the button

	const tickTimer = setInterval(() => {
		if (!state || state.phase !== "call") return;
		catchUp();
		renderBingoButton();
		if (!playing()) goBtn.disabled = true;
		if (sayUntil && sayUntil <= now()) {
			sayUntil = 0;
			renderMsg();
		}
	}, 250);
	void tickTimer;

	new ResizeObserver(() => requestAnimationFrame(fit)).observe(bay);

	return {
		head,
		main,
		sheet,
		update,
		keydown,
		fit,
		/** A claim the host has not answered: sent again (a new host, a roster change). */
		resend: () => pending && send(),
		rejected(m) {
			if (m?.a?.claim && pending && m.a.claim.k === pending.k) {
				pending = null;
				render();
			}
			if (m?.a?.pick) pickedAt = -1;
			if (m?.reason) say(m.reason);
		},
		refresh: () => {
			lastStrip = "";
			render();
		},
		/** For the tests: what this page shows. */
		debug: () => ({
			strikes: strikes.map((d) => (d ? 1 : 0)).join(""),
			cs: cellSize,
			picked,
			button: goBtn.textContent,
			buttonOff: goBtn.disabled,
			claimK,
			pending: pending ? pending.k : 0,
			lockedHere: lockedHere(),
			sheetOpen: !sheet.hidden,
			letters: heads.filter((h) => h.classList.contains("out")).length,
		}),
	};
}
