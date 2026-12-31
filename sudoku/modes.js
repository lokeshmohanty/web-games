// generated from shared/modes.js — edit there, then: node shared/sync.mjs
// shared/modes.js — modifiers (zen, sprint, hard) and mastery ladders for the solo puzzles.
//
// A plain script, no modules (the games load classic <script> tags). The
// arcade copies only a game's own folder, so each game carries its own copy
// (shared/sync.mjs writes them; edit this file, never a copy).
//
// Two small ideas, both pure data (the page draws them):
//
// **Modes.** `normal`, and up to three modifiers a game offers in its own
// setup: `zen` (no clock, no failing; alone only), `sprint` (a short timed
// challenge) and `hard` (the helpers taken away). A result carries
// `facts.mode` only for a modifier, so a record that wants normal play asks
// for `"facts.mode": null`. A daily is always normal, so boards compare.
//
// **Ladders.** An ordered list of tiers (levels, layouts, sizes). The first is
// always open; each next one opens after `need` solves of the one before it,
// counted on this device and kept in the game's own storage (`store.set`, a
// frame has no localStorage). A tier a player has any history with is open,
// and so is every tier below it: nothing a player used before the ladder
// existed is ever locked. `all` is the "Unlock all" switch. Ladders gate a
// solo player's choice only: a table with other seats may pick any tier.
//
// Every function takes and returns plain JSON, so the whole ladder
// round-trips through storage as it is.
(() => {
	const MODES = ["normal", "zen", "sprint", "hard"];
	const LABELS = { normal: "NORMAL", zen: "ZEN", sprint: "SPRINT", hard: "HARD" };
	const NEED = 3;

	/**
	 * The mode a match really runs in. `offered` is the game's own list;
	 * a daily is always normal; zen needs the table to be one person.
	 */
	function modeFor(mode, { daily = false, seats = 1, offered = MODES } = {}) {
		if (daily || !MODES.includes(mode) || !offered.includes(mode)) return "normal";
		if (mode === "zen" && seats > 1) return "normal";
		return mode;
	}

	/** The modes to show for a table of `seats`: zen only alone. */
	const offeredFor = (offered, seats) => offered.filter((m) => m !== "zen" || seats <= 1);

	/** What a result adds to `facts`: nothing in normal play. */
	const modeFacts = (mode) => (MODES.includes(mode) && mode !== "normal" ? { mode } : {});

	// ------------------------------------------------------------- the ladder

	const count = (v) => (Number.isInteger(v) && v > 0 ? Math.min(v, 99999) : 0);

	/** A ladder as storage gives it back (anything, even nothing): never throws. */
	function readLadder(raw) {
		const n = {};
		const used = {};
		if (raw && typeof raw === "object") {
			for (const [k, v] of Object.entries(raw.n ?? {})) if (count(v)) n[k] = count(v);
			for (const [k, v] of Object.entries(raw.used ?? {})) if (v === true) used[k] = true;
		}
		return { n, used, all: raw?.all === true };
	}

	/** One more solve of `tier`. */
	const recordSolve = (ladder, tier) => ({ ...ladder, n: { ...ladder.n, [tier]: (ladder.n[tier] ?? 0) + 1 } });

	/**
	 * Tiers the player has any history with: kept, so they never lock. Returns
	 * the same object when nothing is new (so the caller saves only a change).
	 */
	function markUsed(ladder, tiers) {
		const fresh = tiers.filter((t) => t && !ladder.used[t]);
		return fresh.length ? { ...ladder, used: { ...ladder.used, ...Object.fromEntries(fresh.map((t) => [t, true])) } } : ladder;
	}

	const setAll = (ladder, on) => ({ ...ladder, all: !!on });

	/** Whether `tier` (of the ordered `tiers`) may be picked. */
	function isOpen(ladder, tiers, tier, need = NEED) {
		const i = tiers.indexOf(tier);
		if (i < 0) return false;
		if (i === 0 || ladder.all) return true;
		if (count(ladder.n[tiers[i - 1]]) >= need) return true;
		// History with this tier, or any harder one, keeps it open.
		return tiers.slice(i).some((t) => ladder.used[t] || count(ladder.n[t]));
	}

	/** Each tier's lock, with the progress to show: `{ tier, open, from, have, need }`. */
	function status(ladder, tiers, need = NEED) {
		return tiers.map((tier, i) => ({
			tier,
			open: isOpen(ladder, tiers, tier, need),
			from: i ? tiers[i - 1] : null,
			have: i ? Math.min(need, count(ladder.n[tiers[i - 1]])) : need,
			need,
		}));
	}

	/** `tier` if open, else the hardest open tier below it (a stored pick that is locked now). */
	function clampTier(ladder, tiers, tier, need = NEED) {
		let i = Math.max(0, tiers.indexOf(tier));
		while (i > 0 && !isOpen(ladder, tiers, tiers[i], need)) i--;
		return tiers[i];
	}

	/** "Solve 3 Easy to unlock Medium", or with progress: "Solve 2 more Easy to unlock Medium". */
	function lockText(s, labelOf = (t) => t) {
		const left = s.need - s.have;
		return `Solve ${left === s.need ? s.need : `${left} more`} ${labelOf(s.from)} to unlock ${labelOf(s.tier)}`;
	}

	// --------------------------------------------------------------- the page

	let styled = false;
	/** A small bar, `have` of `need`, for a locked tier (role=progressbar). */
	function meter(have, need) {
		if (!styled && typeof document !== "undefined") {
			styled = true;
			const style = document.createElement("style");
			style.textContent = `
				.am-meter { display: block; width: 100%; max-width: 72px; height: 4px; border-radius: 2px; background: var(--rule, #888); overflow: hidden; }
				.am-meter i { display: block; height: 100%; background: var(--accent, currentColor); }
				.am-lock { font-size: 0.75rem; color: var(--ink-2, inherit); text-align: center; line-height: 1.25; }
				.am-all { min-height: 44px; min-width: 44px; padding: 0 12px; border: 0; background: transparent; color: var(--ink-3, var(--ink-2, inherit));
					font: inherit; font-size: 0.75rem; text-decoration: underline; cursor: pointer; }
			`;
			document.head.append(style);
		}
		const bar = document.createElement("span");
		bar.className = "am-meter";
		bar.setAttribute("role", "progressbar");
		bar.setAttribute("aria-valuemin", "0");
		bar.setAttribute("aria-valuemax", String(need));
		bar.setAttribute("aria-valuenow", String(have));
		const fill = document.createElement("i");
		fill.style.width = `${Math.round((have / need) * 100)}%`;
		bar.append(fill);
		return bar;
	}

	globalThis.arcadeModes = {
		MODES, LABELS, NEED,
		modeFor, offeredFor, modeFacts,
		readLadder, recordSolve, markUsed, setAll, isOpen, status, clampTier, lockText, meter,
	};
})();
