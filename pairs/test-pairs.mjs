#!/usr/bin/env node
/**
 * test-pairs.mjs — the rules, the bot, seeded determinism, and a full game.
 *
 *   node test-pairs.mjs
 *
 * Tests:
 * - Grid generation and shuffling
 * - Legal moves (flip, match, miss)
 * - Turn passing on miss
 * - Extra turn on match
 * - Bot moves are legal
 * - A bots-only game reaches a result
 * - Seeded determinism
 */
import { readFileSync } from "node:fs";

// Load the rules.
new Function(readFileSync(new URL("./pairs-rules.js", import.meta.url), "utf8"))();
const { game, GRID_SPEC, THEMES, DIFFICULTIES, makeDeck, rngFrom, hashString } = globalThis.pairsRules;

let failures = 0;
const check = (label, ok, detail = "") => {
	console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
	if (!ok) failures++;
};

// ---------------------------------------------------------------------------
console.log("\ngrid and deck");

{
	// Grid specs.
	check("4x4: 4 rows, 4 cols, 8 pairs", GRID_SPEC["4x4"].rows === 4 && GRID_SPEC["4x4"].cols === 4 && GRID_SPEC["4x4"].pairs === 8);
	check("4x6: 4 rows, 6 cols, 12 pairs", GRID_SPEC["4x6"].rows === 4 && GRID_SPEC["4x6"].cols === 6 && GRID_SPEC["4x6"].pairs === 12);
	check("6x6: 6 rows, 6 cols, 18 pairs", GRID_SPEC["6x6"].rows === 6 && GRID_SPEC["6x6"].cols === 6 && GRID_SPEC["6x6"].pairs === 18);
}

{
	// Deck generation.
	const rng = rngFrom(12345);
	const deck = makeDeck(8, "emoji", rng);
	check("deck has 16 cards for 8 pairs", deck.length === 16);
	check("each symbol appears twice", [...new Set(deck)].length === 8 && deck.every((c) => deck.filter((x) => x === c).length === 2));
}

{
	// Shuffling is deterministic for same seed.
	const rng1 = rngFrom(42);
	const rng2 = rngFrom(42);
	const deck1 = makeDeck(6, "emoji", rng1);
	const deck2 = makeDeck(6, "emoji", rng2);
	check("same seed → same deck", JSON.stringify(deck1) === JSON.stringify(deck2));
}

// ---------------------------------------------------------------------------
console.log("\nthe game");

{
	// Init creates a proper state.
	const seats = [{ id: "p1", bot: false }, { id: "p2", bot: false }];
	const rules = game({ host: () => "host", random: () => 0.5 });
	rules.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: "normal" }, seed: 42 });

	const view = rules.view({ seat: "p1" });
	check("view has cards", view.cards.length === 16);
	check("view has turn", view.turn != null);
	check("view has scores", view.scores.p1 === 0 && view.scores.p2 === 0);
	check("view has remaining", view.remaining === 8);
}

{
	// Flip a card: legal.
	const seats = [{ id: "p1", bot: false }, { id: "p2", bot: false }];
	const rules = game({ host: () => "host", random: () => 0.5 });
	rules.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: "normal" }, seed: 42 });
	rules.apply({ action: { start: true }, by: "host" });

	let err = rules.apply({ action: { flip: 0 }, by: "p1" });
	check("flip card 0 is legal", err == null);

	let view = rules.view({ seat: "p1" });
	check("card 0 is flipped", view.flipped.includes(0));
	check("moves incremented", view.moves === 1);
}

{
	// Flip second card: match → score and go again.
	const seats = [{ id: "p1", bot: false }, { id: "p2", bot: false }];
	const rules = game({ host: () => "host", random: () => 0.5 });
	rules.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: "normal" }, seed: 42 });
	rules.apply({ action: { start: true }, by: "host" });

	// Get the deck to find a matching pair from the actual game state.
	const viewAfterInit = rules.view({ seat: "p1" });
	const val0 = viewAfterInit.cards[0].value;
	const matchIdx = viewAfterInit.cards.findIndex((c, i) => c.value === val0 && i !== 0);

	rules.apply({ action: { flip: 0 }, by: "p1" });
	let err = rules.apply({ action: { flip: matchIdx }, by: "p1" });
	check("flip matching card is legal", err == null);

	let view = rules.view({ seat: "p1" });
	check("p1 scored a pair", view.scores.p1 === 1);
	check("remaining decreased", view.remaining === 7);
	check("p1 still on turn (go again)", view.turn === "p1");
}

{
	// Flip second card: miss → flip back and pass turn.
	const seats = [{ id: "p1", bot: false }, { id: "p2", bot: false }];
	const rules = game({ host: () => "host", random: () => 0.5 });
	rules.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: "normal" }, seed: 42 });
	rules.apply({ action: { start: true }, by: "host" });

	// Flip two non-matching cards.
	rules.apply({ action: { flip: 0 }, by: "p1" });
	let err = rules.apply({ action: { flip: 1 }, by: "p1" });
	check("flip second card is legal", err == null);

	let view = rules.view({ seat: "p1" });
	check("pending set on miss", view.pending != null);
	check("turn still p1 (waiting)", view.turn === "p1");

	// Host calls pass.
	rules.apply({ action: { pass: true }, by: "host" });
	view = rules.view({ seat: "p1" });
	check("turn passed to p2", view.turn === "p2");
	check("flipped cleared", view.flipped.length === 0);
}

{
	// Not your turn: illegal.
	const seats = [{ id: "p1", bot: false }, { id: "p2", bot: false }];
	const rules = game({ host: () => "host", random: () => 0.5 });
	rules.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: "normal" }, seed: 42 });
	rules.apply({ action: { start: true }, by: "host" });

	// p2 tries to flip on p1's turn.
	let err = rules.apply({ action: { flip: 0 }, by: "p2" });
	check("not your turn is refused", err != null && err.includes("not your turn"));
}

{
	// Invalid card index: illegal.
	const seats = [{ id: "p1", bot: false }];
	const rules = game({ host: () => "host", random: () => 0.5 });
	rules.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: "normal" }, seed: 42 });
	rules.apply({ action: { start: true }, by: "host" });

	let err = rules.apply({ action: { flip: 99 }, by: "p1" });
	check("invalid card index is refused", err != null && err.includes("invalid card"));

	err = rules.apply({ action: { flip: -1 }, by: "p1" });
	check("negative card index is refused", err != null && err.includes("invalid card"));
}

// ---------------------------------------------------------------------------
console.log("\nthe bot");

{
	// Bot makes a legal move.
	const seats = [{ id: "p1", bot: true }, { id: "p2", bot: true }];
	const rules = game({ host: () => "host", random: () => 0.5 });
	rules.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: "normal" }, seed: 42 });
	rules.apply({ action: { start: true }, by: "host" });

	// p1 is on turn.
	let view = rules.view({ seat: "p1" });
	check("p1 is on turn", view.turn === "p1");

	// Bot move.
	const botMove = rules.bot({ seat: "p1" });
	check("bot returns a move", botMove != null && botMove.flip != null);
	check("bot move is legal index", botMove.flip >= 0 && botMove.flip < 16);

	// Apply the bot move.
	let err = rules.apply({ action: botMove, by: "p1" });
	check("bot move is legal", err == null);
}

{
	// Bot on wrong turn returns null.
	const seats = [{ id: "p1", bot: true }, { id: "p2", bot: true }];
	const rules = game({ host: () => "host", random: () => 0.5 });
	rules.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: "normal" }, seed: 42 });
	rules.apply({ action: { start: true }, by: "host" });

	// p2 is not on turn.
	const botMove = rules.bot({ seat: "p2" });
	check("bot not on turn returns null", botMove == null);
}

{
	// Bot with imperfect memory.
	for (const diff of ["easy", "normal", "sharp"]) {
		const seats = [{ id: "b1", bot: true }];
		const rules = game({ host: () => "host", random: () => 0.5 });
		rules.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: diff }, seed: 42 });
		rules.apply({ action: { start: true }, by: "host" });

		const botMove = rules.bot({ seat: "b1" });
		check(`bot ${diff} makes a move`, botMove != null && botMove.flip != null);
	}
}

// ---------------------------------------------------------------------------
console.log("\na bots-only game");

{
	// Play a full game with bots only.
	const seats = [{ id: "b1", bot: true }, { id: "b2", bot: true }];
	const rules = game({ host: () => "host", random: () => 0.5 });
	rules.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: "normal" }, seed: 42 });
	rules.apply({ action: { start: true }, by: "host" });

	let iterations = 0;
	const maxIterations = 200; // Safety limit.

	while (iterations < maxIterations) {
		iterations++;
		const view = rules.view({ seat: "b1" });
		if (view.phase === "over") break;

		const turn = view.turn;
		if (view.pending) {
			// Pass the turn.
			rules.apply({ action: { pass: true }, by: "host" });
		} else {
			// Bot move.
			const botMove = rules.bot({ seat: turn });
			if (botMove) {
				rules.apply({ action: botMove, by: turn });
			} else {
				// Should not happen.
				console.log("  WARN: no bot move, breaking");
				break;
			}
		}
	}

	const view = rules.view({ seat: "b1" });
	check("game reached over phase", view.phase === "over", view.phase);
	check("all pairs matched", view.remaining === 0, view.remaining);
	check("scores sum to 8", (view.scores.b1 ?? 0) + (view.scores.b2 ?? 0) === 8, `${view.scores.b1 ?? 0} + ${view.scores.b2 ?? 0}`);

	const result = rules.result();
	check("result exists", result != null);
	check("result has ranking", result.ranking != null && result.ranking.length > 0);
}

// ---------------------------------------------------------------------------
console.log("\nseeded determinism");

{
	// Same seed → same game.
	const seats = [{ id: "p1", bot: false }, { id: "p2", bot: false }];

	const rules1 = game({ host: () => "host", random: () => 0.5 });
	rules1.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: "normal" }, seed: 12345 });
	rules1.apply({ action: { start: true }, by: "host" });
	const view1 = rules1.view({ seat: "p1" });

	const rules2 = game({ host: () => "host", random: () => 0.5 });
	rules2.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: "normal" }, seed: 12345 });
	rules2.apply({ action: { start: true }, by: "host" });
	const view2 = rules2.view({ seat: "p1" });

	check("same seed → same cards", JSON.stringify(view1.cards) === JSON.stringify(view2.cards));
}

{
	// Different seed → different game.
	const seats = [{ id: "p1", bot: false }];

	const rules1 = game({ host: () => "host", random: () => 0.5 });
	rules1.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: "normal" }, seed: 11111 });
	rules1.apply({ action: { start: true }, by: "host" });
	const view1 = rules1.view({ seat: "p1" });

	const rules2 = game({ host: () => "host", random: () => 0.5 });
	rules2.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: "normal" }, seed: 22222 });
	rules2.apply({ action: { start: true }, by: "host" });
	const view2 = rules2.view({ seat: "p1" });

	check("different seed → different cards", JSON.stringify(view1.cards) !== JSON.stringify(view2.cards));
}

// ---------------------------------------------------------------------------
console.log("\nhost settings");

{
	// Host can set options before start.
	const seats = [{ id: "p1", bot: false }];
	const rules = game({ host: () => "host", random: () => 0.5 });
	rules.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: "normal" }, seed: 42 });

	rules.apply({ action: { grid: "6x6" }, by: "host" });
	rules.apply({ action: { theme: "shapes" }, by: "host" });
	rules.apply({ action: { difficulty: "sharp" }, by: "host" });

	rules.apply({ action: { start: true }, by: "host" });
	const view = rules.view({ seat: "p1" });
	check("grid changed to 6x6", view.grid === "6x6");
	check("theme changed to shapes", view.theme === "shapes");
	check("difficulty changed to sharp", view.difficulty === "sharp");
	check("6x6 has 36 cards", view.cards.length === 36);
}

{
	// Non-host cannot set options.
	const seats = [{ id: "p1", bot: false }];
	const rules = game({ host: () => "host", random: () => 0.5 });
	rules.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: "normal" }, seed: 42 });

	const err = rules.apply({ action: { grid: "6x6" }, by: "p1" });
	check("non-host cannot set options", err != null && err.includes("only the host"));
}

{
	// Options cannot be changed after start.
	const seats = [{ id: "p1", bot: false }];
	const rules = game({ host: () => "host", random: () => 0.5 });
	rules.init({ seats, opts: { grid: "4x4", theme: "emoji", difficulty: "normal" }, seed: 42 });
	rules.apply({ action: { start: true }, by: "host" });

	const err = rules.apply({ action: { grid: "6x6" }, by: "host" });
	check("options cannot be changed after start", err != null && err.includes("a game is on"));
}

// ---------------------------------------------------------------------------
console.log("\n" + (failures === 0 ? "all tests passed" : `${failures} test(s) failed`));
process.exit(failures > 0 ? 1 : 0);
