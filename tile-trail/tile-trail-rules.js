// tile-trail-rules.js — Tile Trail rules and generators.
//
// A mahjong-style solitaire tile-matching game. Match two identical free tiles
// (nothing above, one side free). Race to clear the board.

// Symbol set for tiles: 36 unique symbols (enough for 72 tiles, but we'll use more for hard)
const SYMBOLS = [
	"🌸", "🌺", "🌻", "🌼", "🌷", "🌹", "🌾", "🌿",
	"🍀", "🍁", "🍂", "🍃", "🍄", "🍅", "🍆", "🍇",
	"🍈", "🍉", "🍊", "🍋", "🍌", "🍍", "🍎", "🍏",
	"🍐", "🍑", "🍒", "🍓", "🥝", "🥥", "🥑", "🥦",
	"🔵", "🔶", "🔷", "🔸"
];

const CELLS = 144; // Maximum tiles in a layout
const MAX_LAYERS = 6;

// Difficulty specs: how many pairs, time targets
const LEVELS = {
	easy: { label: "EASY", pairs: 20, botMs: 1200, shufflePenalty: 10000 },
	medium: { label: "MEDIUM", pairs: 30, botMs: 1500, shufflePenalty: 10000 },
	hard: { label: "HARD", pairs: 36, botMs: 2000, shufflePenalty: 10000 }
};

const LEVEL_IDS = ["easy", "medium", "hard"];

// Layout data: layer, x, y, symbol
// Each tile: { layer, x, y, symbol, id }
// Coordinates: x = column, y = row within layer

/**
 * Create a layout with the given number of pairs.
 * Layouts are built in layers, with offset positioning for the classic mahjong look.
 * @param {number} pairs - Number of tile pairs
 * @param {string} seed - Seed for deterministic generation
 * @returns {Array} Array of tile objects
 */
function createLayout(pairs, seed) {
	const rng = rngFrom(seed);
	const tiles = [];
	const usedSymbols = SYMBOLS.slice(0, pairs).map((s, i) => ({ symbol: s, count: 2 }));
	
	// Generate tile positions across layers
	// Layer 0: base layer, larger grid
	// Higher layers: smaller grids, centered
	const layerConfigs = [
		{ layer: 0, cols: 8, rows: 6, offsetX: 0, offsetY: 0 },
		{ layer: 1, cols: 6, rows: 4, offsetX: 1, offsetY: 1 },
		{ layer: 2, cols: 4, rows: 3, offsetX: 2, offsetY: 1.5 },
		{ layer: 3, cols: 3, rows: 2, offsetX: 2.5, offsetY: 2 },
		{ layer: 4, cols: 2, rows: 2, offsetX: 3, offsetY: 2 },
		{ layer: 5, cols: 2, rows: 1, offsetX: 3, offsetY: 2.5 }
	];
	
	const positions = [];
	for (const config of layerConfigs) {
		for (let y = 0; y < config.rows; y++) {
			for (let x = 0; x < config.cols; x++) {
				positions.push({
					layer: config.layer,
					x: config.offsetX + x,
					y: config.offsetY + y
				});
			}
		}
	}
	
	// Shuffle positions
	for (let i = positions.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		[positions[i], positions[j]] = [positions[j], positions[i]];
	}
	
	// Take only as many positions as needed
	const selectedPositions = positions.slice(0, pairs * 2);
	
	// Shuffle symbols
	const symbolPairs = [];
	for (const u of usedSymbols) {
		symbolPairs.push(u.symbol, u.symbol);
	}
	for (let i = symbolPairs.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		[symbolPairs[i], symbolPairs[j]] = [symbolPairs[j], symbolPairs[i]];
	}
	
	// Assign symbols to positions
	for (let i = 0; i < selectedPositions.length; i++) {
		const pos = selectedPositions[i];
		tiles.push({
			id: i,
			layer: pos.layer,
			x: pos.x,
			y: pos.y,
			symbol: symbolPairs[i],
			removed: false
		});
	}
	
	return tiles;
}

/**
 * Check if a tile is free (can be selected for matching).
 * A tile is free if:
 * 1. Nothing is directly above it (on layer + 1, overlapping position)
 * 2. At least one side (left or right) is free on the same layer
 * @param {Object} tile - The tile to check
 * @param {Array} tiles - All tiles in the layout
 * @returns {boolean} True if the tile is free
 */
function isTileFree(tile, tiles) {
	if (tile.removed) return false;
	
	// Check if anything is above (layer + 1, overlapping x, y)
	// A tile is covered if there's a tile on the layer above that overlaps its position
	// Tiles are considered to overlap if their centers are within 0.5 units
	const hasAbove = tiles.some(other =>
		!other.removed &&
		other.layer === tile.layer + 1 &&
		Math.abs(other.x - tile.x) < 0.5 &&
		Math.abs(other.y - tile.y) < 0.5
	);
	
	if (hasAbove) return false;
	
	// Check left side (same layer, adjacent x)
	const hasLeft = tiles.some(other =>
		!other.removed &&
		other.layer === tile.layer &&
		other.x === tile.x - 1 &&
		Math.abs(other.y - tile.y) < 1
	);
	
	// Check right side (same layer, adjacent x)
	const hasRight = tiles.some(other =>
		!other.removed &&
		other.layer === tile.layer &&
		other.x === tile.x + 1 &&
		Math.abs(other.y - tile.y) < 1
	);
	
	// Free if at least one side is open
	return !hasLeft || !hasRight;
}

/**
 * Get all free tiles from the layout.
 * @param {Array} tiles - All tiles
 * @returns {Array} Array of free tile indices
 */
function getFreeTiles(tiles) {
	return tiles.map((tile, i) => !tile.removed && isTileFree(tile, tiles) ? i : -1).filter(i => i >= 0);
}

/**
 * Find matching pairs among free tiles.
 * @param {Array} tiles - All tiles
 * @returns {Array} Array of [index1, index2] pairs
 */
function findMatchingPairs(tiles) {
	const freeIndices = getFreeTiles(tiles);
	const pairs = [];
	
	for (let i = 0; i < freeIndices.length; i++) {
		for (let j = i + 1; j < freeIndices.length; j++) {
			const a = tiles[freeIndices[i]];
			const b = tiles[freeIndices[j]];
			if (a.symbol === b.symbol) {
				pairs.push([freeIndices[i], freeIndices[j]]);
			}
		}
	}
	
	return pairs;
}

/**
 * Check if a move is valid (both tiles are free and match).
 * @param {Array} tiles - All tiles
 * @param {number} index1 - First tile index
 * @param {number} index2 - Second tile index
 * @returns {boolean} True if the move is valid
 */
function isValidMove(tiles, index1, index2) {
	if (index1 < 0 || index2 < 0 || index1 >= tiles.length || index2 >= tiles.length) return false;
	if (index1 === index2) return false;
	
	const t1 = tiles[index1];
	const t2 = tiles[index2];
	
	if (t1.removed || t2.removed) return false;
	if (t1.symbol !== t2.symbol) return false;
	
	return isTileFree(t1, tiles) && isTileFree(t2, tiles);
}

/**
 * Remove a pair of tiles.
 * @param {Array} tiles - All tiles
 * @param {number} index1 - First tile index
 * @param {number} index2 - Second tile index
 */
function removePair(tiles, index1, index2) {
	tiles[index1].removed = true;
	tiles[index2].removed = true;
}

/**
 * Count remaining tiles.
 * @param {Array} tiles - All tiles
 * @returns {number} Number of non-removed tiles
 */
function remainingTiles(tiles) {
	return tiles.filter(t => !t.removed).length;
}

/**
 * Check if the layout is solvable (has at least one matching pair).
 * @param {Array} tiles - All tiles
 * @returns {boolean} True if there's at least one valid move
 */
function isSolvable(tiles) {
	return findMatchingPairs(tiles).length > 0;
}

/**
 * Shuffle remaining tiles (reassign symbols while keeping positions).
 * @param {Array} tiles - All tiles
 * @param {Function} rng - Random number generator
 * @returns {number} Number of shuffles performed
 */
function shuffleTiles(tiles, rng) {
	const remaining = tiles.filter(t => !t.removed);
	if (remaining.length < 2) return 0;
	
	// Extract symbols
	const symbols = remaining.map(t => t.symbol);
	
	// Shuffle symbols
	for (let i = symbols.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		[symbols[i], symbols[j]] = [symbols[j], symbols[i]];
	}
	
	// Reassign
	for (let i = 0; i < remaining.length; i++) {
		remaining[i].symbol = symbols[i];
	}
	
	return 1;
}

// ------------------------------------------------------------------ seeding

/**
 * Create a seeded RNG from a seed string.
 * @param {string} seed - Seed string
 * @returns {Function} Random number generator (0 to 1)
 */
function rngFrom(seed) {
	let h = 0x811c9dc5;
	for (let i = 0; i < seed.length; i++) {
		h ^= seed.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return function() {
		h = Math.imul(h ^ (h >>> 16), 0x2241);
		h = Math.imul(h ^ (h >>> 13), 0x1234);
		h ^= h >>> 16;
		return (h >>> 0) / 4294967296;
	};
}

/**
 * Get today's date string.
 * @param {Date} date - Date to use (defaults to now)
 * @returns {string} YYYY-MM-DD
 */
function today(date = new Date()) {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

/**
 * Create a seed key for a puzzle.
 * @param {string} date - Date string
 * @param {string} level - Level
 * @param {number} attempt - Attempt number
 * @returns {string} Seed key
 */
function seedKey(date, level, attempt) {
	return `${date}:${level}:${attempt}`;
}

/**
 * Get today's puzzle.
 * @param {string} level - Level
 * @param {string} date - Date string
 * @returns {Object} { puzzle, solution }
 */
function dailyPuzzle(level, date = today()) {
	const pairs = LEVELS[level].pairs;
	const seed = seedKey(date, level, 0);
	const tiles = createLayout(pairs, seed);
	return {
		puzzle: [...tiles],
		solution: [...tiles].map(t => ({ ...t })),
		attempt: 0
	};
}

/**
 * Get a puzzle by seed.
 * @param {number} seedNum - Seed number
 * @param {string} level - Level
 * @returns {Object} { puzzle, solution }
 */
function puzzleFor(seedNum, level) {
	const date = today();
	const attempt = seedNum % 100;
	const seed = seedKey(date, level, attempt);
	const tiles = createLayout(LEVELS[level].pairs, seed);
	return {
		puzzle: [...tiles],
		solution: [...tiles].map(t => ({ ...t })),
		attempt
	};
}

// ------------------------------------------------------------------ state

/**
 * Create the game rules object for SDK v2 managed state.
 * @param {Object} options - Options
 * @param {Function} options.host - Returns the host seat ID
 * @param {Function} [options.now] - Returns current time in ms
 * @param {Function} [options.random] - Random number generator
 * @param {Object} [options.last] - Last choices (level, shuffles)
 * @returns {Object} Rules object
 */
function race({ host, now = () => Date.now(), random = Math.random, last = () => ({}) }) {
	let state = null;
	let matchId = 0;
	
	return {
		/**
		 * Initialize a new match.
		 * @param {Object} params - Init parameters
		 * @param {Array} params.seats - Seat definitions
		 * @param {Object} params.opts - Host options
		 * @param {number} params.seed - Seed for puzzle
		 * @param {number} params.match - Match ID
		 */
		init({ seats, opts, seed, match }) {
			matchId = match;
			const lastChoices = last() || {};
			state = {
				match,
				phase: "pick",
				level: opts?.level || lastChoices.level || "easy",
				shuffles: opts?.shuffles != null ? opts.shuffles : (lastChoices.shuffles ?? 3),
				daily: null,
				puzzle: null,
				remaining: {},
				progress: {},
				times: {},
				winner: null,
				players: seats.map(s => s.id),
				seats,
				seed,
				opts
			};
		},
		
		/**
		 * Apply an action.
		 * @param {Object} params - Action parameters
		 * @returns {string|undefined} Error message if invalid
		 */
		apply({ action, by }) {
			if (!state) return "not initialized";
			
			// Host-only actions for level/shuffles (without start)
			if ((action.level != null || action.shuffles != null) && !action.start) {
				if (by !== host()) return "only the host sets options";
				if (action.level != null && !LEVEL_IDS.includes(action.level)) return "invalid level";
				if (action.shuffles != null && ![0, 1, 3, 5].includes(action.shuffles)) return "invalid shuffles";
				if (action.level != null) state.level = action.level;
				if (action.shuffles != null) state.shuffles = action.shuffles;
				return;
			}
			
			// Starting a puzzle
			if (action.start) {
				if (by !== host()) return "only the host deals";
				
				// Use action.level if provided, otherwise use state.level
				const level = action.level || state.level;
				
				let tiles;
				let daily = null;
				let attempt = 0;
				
				if (action.start === "daily") {
					const dailyData = dailyPuzzle(level);
					tiles = dailyData.puzzle;
					daily = today();
					attempt = 0;
				} else if (action.start === "new") {
					tiles = createLayout(LEVELS[level].pairs, seedKey(today(), level, state.seed));
				} else if (action.start === "resume" && action.resume) {
					tiles = action.resume.tiles;
					daily = action.resume.daily;
					attempt = action.resume.attempt ?? 0;
				} else {
					return "invalid start";
				}
				
				if (!tiles || tiles.length === 0) return "invalid puzzle";
				
				state.puzzle = tiles;
				state.daily = daily;
				state.attempt = attempt;
				state.remaining = {};
				state.progress = {};
				state.times = {};
				state.winner = null;
				state.phase = "play";
				state.match = matchId + 1;
				matchId++;
				return;
			}
			
			// Player progress
			if (action.progress != null) {
				if (state.phase !== "play") return "not playing";
				if (state.out?.[by]) return "you are out";
				
				// Validate and apply move if tiles are provided
				if (action.progress.tiles && action.progress.tiles.length > 0) {
					const tileIndices = action.progress.tiles;
					if (tileIndices.length !== 2) return "invalid move";
					if (!isValidMove(state.puzzle, tileIndices[0], tileIndices[1])) {
						return "invalid move";
					}
					// Apply the move
					removePair(state.puzzle, tileIndices[0], tileIndices[1]);
				}
				
				const remaining = remainingTiles(state.puzzle);
				const total = LEVELS[state.level].pairs * 2;
				const cleared = total - remaining;
				
				state.remaining[by] = remaining;
				state.progress[by] = cleared;
				
				// Check win
				if (cleared === total && !state.winner) {
					state.winner = by;
					state.times[by] = action.progress.ms || now();
					state.phase = "over";
				}
				return;
			}
			
			// Shuffle action
			if (action.shuffle) {
				if (state.phase !== "play") return "not playing";
				if (state.out?.[by]) return "you are out";
				if (state.shuffles <= 0) return "no shuffles left";
				
				state.shuffles--;
				shuffleTiles(state.puzzle, random);
				state.remaining[by] = remainingTiles(state.puzzle);
				return;
			}
			
			// Bot action
			if (action.bot != null) {
				if (state.phase !== "play") return "not playing";
				const botSeat = state.seats.find(s => s.id === by && s.bot);
				if (!botSeat) return "not a bot";
				
				// Bot makes a valid move
				const pairs = findMatchingPairs(state.puzzle);
				if (pairs.length > 0) {
					const [i1, i2] = pairs[Math.floor(random() * pairs.length)];
					removePair(state.puzzle, i1, i2);
					const remaining = remainingTiles(state.puzzle);
					const total = LEVELS[state.level].pairs * 2;
					const cleared = total - remaining;
					
					state.remaining[by] = remaining;
					state.progress[by] = cleared;
					
					// Check win
					if (cleared === total && !state.winner) {
						state.winner = by;
						state.times[by] = now();
						state.phase = "over";
					}
				}
				return;
			}
			
			return "unknown action";
		},
		
		/**
		 * Get the view for a seat.
		 * @param {Object} params - View parameters
		 * @returns {Object} View object
		 */
		view({ seat }) {
			if (!state) return { phase: "pick" };
			
			const level = state.level;
			const total = LEVELS[level].pairs * 2;
			
			return {
				match: state.match,
				phase: state.phase,
				level,
				shuffles: state.shuffles,
				daily: state.daily,
				puzzle: state.puzzle ? state.puzzle.map(t => ({
					id: t.id,
					layer: t.layer,
					x: t.x,
					y: t.y,
					symbol: t.symbol,
					removed: t.removed
				})) : null,
				total,
				remaining: state.remaining[seat] ?? total,
				progress: state.progress[seat] ?? 0,
				allProgress: { ...state.progress },
				winner: state.winner,
				times: { ...state.times },
				players: state.players,
				seats: state.seats,
				attempt: state.attempt
			};
		},
		
		/**
		 * Get who is on turn.
		 * @returns {Array} Array of seat IDs
		 */
		turn() {
			if (!state || state.phase !== "play") return [];
			return state.seats.filter(s => s.bot && !state.out?.[s.id] && !state.winner).map(s => s.id);
		},
		
		/**
		 * Get bot action.
		 * @param {Object} params - Bot parameters
		 * @returns {Object} Bot action
		 */
		bot({ seat }) {
			return { bot: 1 };
		},
		
		/**
		 * Get the result.
		 * @returns {Object|null} Result object
		 */
		result() {
			if (!state || state.phase !== "over") return null;
			
			const ranking = [];
			const byTime = [];
			
			// Winner first
			if (state.winner) {
				ranking.push([state.winner]);
				byTime.push({ id: state.winner, time: state.times[state.winner] });
			}
			
			// Others by progress, then time
			const others = state.players.filter(p => p !== state.winner);
			const byProgress = others.sort((a, b) => {
				const pa = state.progress[a] ?? 0;
				const pb = state.progress[b] ?? 0;
				if (pa !== pb) return pb - pa;
				const ta = state.times[a] ?? Infinity;
				const tb = state.times[b] ?? Infinity;
				return ta - tb;
			});
			
			// Group by progress
			let currentProgress = -1;
			let currentGroup = [];
			for (const id of byProgress) {
				const p = state.progress[id] ?? 0;
				if (p !== currentProgress) {
					if (currentGroup.length > 0) ranking.push(currentGroup);
					currentGroup = [id];
					currentProgress = p;
				} else {
					currentGroup.push(id);
				}
			}
			if (currentGroup.length > 0) ranking.push(currentGroup);
			
			return {
				kind: "ffa",
				ranking,
				scores: state.winner ? { [state.winner]: state.times[state.winner] } : null,
				facts: {
					solved: !!state.winner,
					ms: state.winner ? state.times[state.winner] : null,
					layout: state.level,
					daily: !!state.daily
				}
			};
		},
		
		/**
		 * Get a snapshot for serialization.
		 * @returns {Object} Snapshot
		 */
		snapshot() {
			if (!state) return null;
			return JSON.parse(JSON.stringify(state));
		},
		
		/**
		 * Restore from a snapshot.
		 * @param {Object} params - Restore parameters
		 */
		restore({ snapshot }) {
			state = JSON.parse(JSON.stringify(snapshot));
			matchId = state.match;
		}
	};
}

// Export for testing
if (typeof module !== "undefined" && module.exports) {
	module.exports = {
		SYMBOLS, CELLS, MAX_LAYERS, LEVELS, LEVEL_IDS,
		createLayout, isTileFree, getFreeTiles, findMatchingPairs,
		isValidMove, removePair, remainingTiles, isSolvable, shuffleTiles,
		rngFrom, today, seedKey, dailyPuzzle, puzzleFor, race
	};
}

// For browser testing
if (typeof globalThis !== "undefined") {
	globalThis.tileTrailRules = {
		SYMBOLS, CELLS, MAX_LAYERS, LEVELS, LEVEL_IDS,
		createLayout, isTileFree, getFreeTiles, findMatchingPairs,
		isValidMove, removePair, remainingTiles, isSolvable, shuffleTiles,
		rngFrom, today, seedKey, dailyPuzzle, puzzleFor, race
	};
}
