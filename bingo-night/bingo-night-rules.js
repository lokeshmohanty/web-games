// bingo-night/bingo-night-rules.js — Bingo Night's rules and bot.
//
// Classic 75-ball bingo: host calls numbers, players daub their cards,
// first to complete the pattern wins.
//
// No document, no platform: bingo-night.js (the page) hands `game()` to the
// platform as SDK v2 managed rules, and test-bingo-night.mjs loads this file
// alone to check correctness and seeded determinism.

(() => {
	// ------------------------------------------------------------ constants
	const COLUMNS = ['B', 'I', 'N', 'G', 'O'];
	const COL_RANGES = [
		{ min: 1, max: 15 },    // B
		{ min: 16, max: 30 },   // I
		{ min: 31, max: 45 },   // N
		{ min: 46, max: 60 },   // G
		{ min: 61, max: 75 },   // O
	];
	const FREE_CELL = 12; // center cell (row 2, col 2)
	const CELL_COUNT = 25;
	
	// Patterns
	const PATTERNS = ['any-line', 'four-corners', 'full-house'];
	const PATTERNS_OPTS = {
		'any-line': true,
		'four-corners': true,
		'full-house': true,
	};
	
	// Call speeds (ms between calls)
	const SPEEDS = {
		slow: 8000,
		normal: 5000,
		fast: 3000,
	};
	
	// False claim lockout
	const LOCKOUT_MS = 5000;
	
	// Bot claim delay after getting bingo (ms)
	const BOT_CLAIM_DELAY = 2000;
	
	// Bot daub delay after number called (ms)
	const BOT_DAUB_DELAY_BASE = 800;
	const BOT_DAUB_DELAY_VARIANCE = 1200;
	
	// ------------------------------------------------------------ helpers
	
	/** Seeded random (mulberry32). */
	function rngFrom(seed) {
		let a = seed >>> 0;
		return () => {
			a = (a + 0x6d2b79f5) >>> 0;
			let t = a;
			t = Math.imul(t ^ (t >>> 15), t | 1);
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}
	
	/** 32-bit hash of string. */
	function hashString(text) {
		let h = 2166136261;
		for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
		return h >>> 0;
	}
	
	/** Shuffle array in place with rng. */
	function shuffle(arr, rng) {
		const out = [...arr];
		for (let i = out.length - 1; i > 0; i--) {
			const j = Math.floor(rng() * (i + 1));
			[out[i], out[j]] = [out[j], out[i]];
		}
		return out;
	}
	
	/** Generate a bingo card from seed. Returns 25 numbers (24 + free center). */
	function generateCard(seed) {
		const rng = rngFrom(seed);
		const card = new Array(25).fill(0);
		
		for (let col = 0; col < 5; col++) {
			const { min, max } = COL_RANGES[col];
			const nums = shuffle(
				Array.from({ length: max - min + 1 }, (_, i) => min + i),
				rng
			);
			// Take 5 numbers for this column, but skip center for N column
			let idx = 0;
			for (let row = 0; row < 5; row++) {
				const cell = row * 5 + col;
				if (cell === FREE_CELL) {
					card[cell] = 0; // free cell
				} else {
					card[cell] = nums[idx++];
				}
			}
		}
		
		return card;
	}
	
	/** Get column letter for a number. */
	function colForNumber(num) {
		for (let i = 0; i < COL_RANGES.length; i++) {
			const { min, max } = COL_RANGES[i];
			if (num >= min && num <= max) return COLUMNS[i];
		}
		return null;
	}
	
	/** Format number as B7, I22, etc. */
	function formatCall(num) {
		if (num == null) return '';
		return (colForNumber(num) || '?') + num;
	}
	
	/** Check if a cell is a corner. */
	function isCorner(cellIdx) {
		return cellIdx === 0 || cellIdx === 4 || cellIdx === 20 || cellIdx === 24;
	}
	
	/** Check if player has winning pattern. */
	function hasPattern(card, daubed, pattern) {
		// Free cell is always daubed
		const isDaubed = (i) => i === FREE_CELL || daubed[i];
		
		if (pattern === 'four-corners') {
			return isDaubed(0) && isDaubed(4) && isDaubed(20) && isDaubed(24);
		}
		
		if (pattern === 'full-house') {
			return daubed.every((d, i) => i === FREE_CELL || d);
		}
		
		// any-line: check all rows, columns, diagonals
		// Rows
		for (let row = 0; row < 5; row++) {
			if ([0, 1, 2, 3, 4].every(off => isDaubed(row * 5 + off))) return true;
		}
		// Columns
		for (let col = 0; col < 5; col++) {
			if ([0, 1, 2, 3, 4].every(off => isDaubed(off * 5 + col))) return true;
		}
		// Diagonals
		if ([0, 6, 12, 18, 24].every(isDaubed)) return true;
		if ([4, 8, 12, 16, 20].every(isDaubed)) return true;
		
		return false;
	}
	
	/** Get all winning lines for display. */
	function getWinningLines(card, daubed, pattern) {
		const isDaubed = (i) => i === FREE_CELL || daubed[i];
		const lines = [];
		
		if (pattern === 'full-house') {
			// Return all rows, cols, diagonals that are complete
			for (let row = 0; row < 5; row++) {
				const rowCells = [0, 1, 2, 3, 4].map(off => row * 5 + off);
				if (rowCells.every(isDaubed)) lines.push(rowCells);
			}
			for (let col = 0; col < 5; col++) {
				const colCells = [0, 1, 2, 3, 4].map(off => off * 5 + col);
				if (colCells.every(isDaubed)) lines.push(colCells);
			}
			const diag1 = [0, 6, 12, 18, 24];
			const diag2 = [4, 8, 12, 16, 20];
			if (diag1.every(isDaubed)) lines.push(diag1);
			if (diag2.every(isDaubed)) lines.push(diag2);
			return lines;
		}
		
		if (pattern === 'four-corners') {
			return [[0, 4, 20, 24]];
		}
		
		// any-line
		for (let row = 0; row < 5; row++) {
			const rowCells = [0, 1, 2, 3, 4].map(off => row * 5 + off);
			if (rowCells.every(isDaubed)) lines.push(rowCells);
		}
		for (let col = 0; col < 5; col++) {
			const colCells = [0, 1, 2, 3, 4].map(off => off * 5 + col);
			if (colCells.every(isDaubed)) lines.push(colCells);
		}
		const diag1 = [0, 6, 12, 18, 24];
		const diag2 = [4, 8, 12, 16, 20];
		if (diag1.every(isDaubed)) lines.push(diag1);
		if (diag2.every(isDaubed)) lines.push(diag2);
		
		return lines;
	}
	
	/** Check if a number has been called. */
	function isCalled(num, calledSet) {
		return calledSet.has(num);
	}
	
	// ------------------------------------------------------------ the game
	
	/**
	 * The managed rules. `now()` returns host clock in ms. `random()` for
	 * drawing numbers. `last()` returns host's last settings.
	 */
	function game({ now = () => Date.now(), random = Math.random, last = () => null } = {}) {
		let s = null;
		
		return {
			init({ seats, seed, match, first, options }) {
				const ids = seats.map(p => p.id);
				const bots = ids.filter(id => seats.find(seat => seat.id === id)?.bot);
				
				// Get saved settings or defaults
				const saved = last?.() || {};
				const speed = SPEEDS[saved.speed] ? saved.speed : 'normal';
				const pattern = PATTERNS.includes(saved.pattern) ? saved.pattern : 'any-line';
				
				// Seed for card generation (from platform seed or hash of match)
				const cardSeed = seed != null ? seed >>> 0 : hashString(`bingo:${match ?? 0}`);
				
				s = {
					match: match ?? 0,
					phase: 'setup', // 'setup' | 'calling' | 'paused' | 'over'
					speed,
					pattern,
					callInterval: SPEEDS[speed],
					cardSeed,
					called: [], // sequence of called numbers
					calledSet: new Set(), // for fast lookup
					nextDrawIdx: 0, // next number to draw from shuffled 1-75
					drawPool: [], // shuffled 1-75
					currentCall: null, // the most recent call { num, col, idx }
					callTime: null, // when current call was made
					cards: {}, // seatId -> 25 numbers
					daubed: {}, // seatId -> 25 booleans
					claims: {}, // seatId -> { claimedAt, valid }
					lockouts: {}, // seatId -> unlockTime
					winner: null,
					winners: [], // all valid claimers (simultaneous wins)
					winLines: {}, // seatId -> winning lines
					startedAt: 0,
					dueDaubs: {}, // bot -> when they daub next
					dueClaim: {}, // bot -> when they claim bingo
					callDue: null, // when next call is due
				};
				
				// Generate cards for all players
				for (const id of ids) {
					s.cards[id] = generateCard(cardSeed + id.length + id.charCodeAt(0) + (id.charCodeAt(0) << 8));
					s.daubed[id] = new Array(25).fill(false);
					s.daubed[id][FREE_CELL] = true; // free cell always daubed
					s.claims[id] = null;
					s.lockouts[id] = 0;
					s.winLines[id] = [];
				}
				
				// Initialize draw pool (1-75 shuffled)
				s.drawPool = shuffle(Array.from({ length: 75 }, (_, i) => i + 1), rngFrom(cardSeed + 9999));
			},
			
			apply({ action, by }) {
				const a = action || {};
				const t = now();
				
				// Setup phase: host sets options
				if (s.phase === 'setup') {
					if (a.start) {
						s.phase = 'calling';
						s.startedAt = t;
						// First call is due immediately
						s.callDue = t;
						return;
					}
					if (a.speed && SPEEDS[a.speed]) {
						s.speed = a.speed;
						s.callInterval = SPEEDS[a.speed];
						return;
					}
					if (a.pattern && PATTERNS.includes(a.pattern)) {
						s.pattern = a.pattern;
						return;
					}
					return 'unknown setup action';
				}
				
				// Game over: only reset allowed
				if (s.phase === 'over') {
					if (a.reset) {
						s.phase = 'setup';
						s.winner = null;
						s.winners = [];
						s.called = [];
						s.calledSet = new Set();
						s.currentCall = null;
						s.nextDrawIdx = 0;
						s.drawPool = shuffle(Array.from({ length: 75 }, (_, i) => i + 1), rngFrom(s.cardSeed + 9999));
						for (const id of s.daubed) {
							s.daubed[id] = new Array(25).fill(false);
							s.daubed[id][FREE_CELL] = true;
							s.claims[id] = null;
							s.winLines[id] = [];
						}
						s.lockouts = {};
						for (const id of Object.keys(s.cards)) {
							s.lockouts[id] = 0;
							s.claims[id] = null;
						}
						return;
					}
					return 'game over, reset first';
				}
				
				// Player actions
				const seat = s.cards[by];
				if (!seat) return 'not a player';
				
				// Check lockout
				if (s.lockouts[by] && t < s.lockouts[by]) {
					return 'on lockout';
				}
				
				// Daub a cell
				if (a.daub != null) {
					if (s.phase !== 'calling' && s.phase !== 'paused') return 'not calling';
					const cellIdx = a.daub | 0;
					if (cellIdx < 0 || cellIdx >= 25) return 'invalid cell';
					if (s.daubed[by][cellIdx]) return 'already daubed';
					
					const num = s.cards[by][cellIdx];
					if (num === 0) return 'free cell'; // free cell can't be daubed
					
					if (!isCalled(num, s.calledSet)) {
						return 'number not called';
					}
					
					s.daubed[by][cellIdx] = true;
					
					// Check if bot now has bingo
					if (s.bots?.includes(by) && !s.dueClaim[by]) {
						if (hasPattern(s.cards[by], s.daubed[by], s.pattern)) {
							s.dueClaim[by] = t + BOT_CLAIM_DELAY;
						}
					}
					
					return;
				}
				
				// Claim bingo
				if (a.bingo) {
					if (s.phase !== 'calling' && s.phase !== 'paused') return 'not calling';
					
					// Check if they actually have it
					if (!hasPattern(s.cards[by], s.daubed[by], s.pattern)) {
						// False claim: lockout
						s.lockouts[by] = t + LOCKOUT_MS;
						return 'false claim';
					}
					
					// Valid claim!
					s.claims[by] = { claimedAt: t, valid: true };
					s.winLines[by] = getWinningLines(s.cards[by], s.daubed[by], s.pattern);
					
					// Check if this is the first valid claim
					if (!s.winner) {
						s.winner = by;
						s.winners = [by];
						s.phase = 'over';
					} else if (s.winners.includes(by)) {
						// Already claimed, ignore
					} else {
						// Simultaneous claim
						s.winners.push(by);
					}
					
					return;
				}
				
				// Bot actions
				if (s.bots?.includes(by)) {
					// Bot daubs numbers
					if (s.phase === 'calling' || s.phase === 'paused') {
						const dueTime = s.dueDaubs[by];
						if (dueTime && t >= dueTime) {
							// Daub all called but undaubed numbers
							let didSomething = false;
							for (let i = 0; i < 25; i++) {
								if (i === FREE_CELL) continue;
								if (s.daubed[by][i]) continue;
								const num = s.cards[by][i];
								if (isCalled(num, s.calledSet)) {
									s.daubed[by][i] = true;
									didSomething = true;
								}
							}
							
							// Schedule next daub (if there are more to daub)
							let hasMore = false;
							for (let i = 0; i < 25; i++) {
								if (i === FREE_CELL) continue;
								if (!s.daubed[by][i]) {
									const num = s.cards[by][i];
									if (isCalled(num, s.calledSet)) {
										hasMore = true;
										break;
									}
								}
							}
							
							if (hasMore) {
								s.dueDaubs[by] = t + BOT_DAUB_DELAY_BASE + random() * BOT_DAUB_DELAY_VARIANCE;
							} else {
								delete s.dueDaubs[by];
							}
							
							// Check for bingo after daubing
							if (hasPattern(s.cards[by], s.daubed[by], s.pattern) && !s.dueClaim[by]) {
								s.dueClaim[by] = t + BOT_CLAIM_DELAY;
							}
						}
					}
					
					// Bot claims bingo
					if (s.dueClaim[by] && t >= s.dueClaim[by]) {
						if (hasPattern(s.cards[by], s.daubed[by], s.pattern)) {
							s.claims[by] = { claimedAt: t, valid: true };
							s.winLines[by] = getWinningLines(s.cards[by], s.daubed[by], s.pattern);
							
							if (!s.winner) {
								s.winner = by;
								s.winners = [by];
								s.phase = 'over';
							} else if (!s.winners.includes(by)) {
								s.winners.push(by);
							}
						}
						delete s.dueClaim[by];
					}
					
					return;
				}
				
				return 'unknown action';
			},
			
			view: ({ seat }) => {
				const isPlayer = seat != null && s.cards[seat] != null;
				const isBot = s.bots?.includes(seat);
				
				return {
					phase: s.phase,
					speed: s.speed,
					pattern: s.pattern,
					match: s.match,
					called: [...s.called],
					currentCall: s.currentCall,
					callTime: s.callTime,
					card: isPlayer ? [...s.cards[seat]] : null,
					daubed: isPlayer ? [...s.daubed[seat]] : null,
					winner: s.winner,
					winners: [...s.winners],
					winLines: isPlayer ? s.winLines[seat] : [],
					lockoutEnd: isPlayer ? s.lockouts[seat] : 0,
					callsRemaining: 75 - s.called.length,
					you: seat,
				};
			},
			
			turn: () => {
				if (s.phase !== 'calling') return [];
				
				// Check for bot claims
				const t = now();
				for (const bot of s.bots || []) {
					if (s.dueClaim[bot] && t >= s.dueClaim[bot]) {
						return [bot];
					}
				}
				
				// Check for bot daubs
				for (const bot of s.bots || []) {
					if (s.dueDaubs[bot] && t >= s.dueDaubs[bot]) {
						return [bot];
					}
				}
				
				// Check for next call
				if (s.callDue && t >= s.callDue) {
					return ['__call__'];
				}
				
				return [];
			},
			
			bot: ({ seat }) => {
				// Bot actions are handled in apply, this is just to trigger turn
				return null;
			},
			
			result: () => {
				if (s.phase !== 'over' || !s.winner) return null;
				
				const isSolo = s.bots?.length === s.cards.length - 1 && !s.bots.includes(s.winner);
				const ranking = s.winners.length === 1 
					? [[s.winners[0]], s.bots?.filter(b => b !== s.winner) || []]
					: [s.winners, (Object.keys(s.cards).filter(id => !s.winners.includes(id)))];
				
				// Seat facts for achievements
				const seatFacts = {};
				for (const id of Object.keys(s.cards)) {
					const won = s.winners.includes(id);
					seatFacts[id] = {
						won,
						callsToWin: won ? s.called.length : null,
						pattern: s.pattern,
					};
				}
				
				const facts = {
					pattern: s.pattern,
					calls: s.called.length,
				};
				
				let title = 'BINGO!';
				if (s.winners.length === 1) {
					title = `${COLUMNS[s.cards[s.winners[0]].length % 5]}INGO!`; // rough approximation
				} else {
					title = 'SHARED BINGO!';
				}
				
				return {
					kind: isSolo ? 'coop' : 'ffa',
					ranking,
					title,
					details: [
						{ label: 'Pattern', value: s.pattern.replace('-', ' ').toUpperCase() },
						{ label: 'Calls', value: s.called.length },
					],
					facts,
					seatFacts,
				};
			},
			
			snapshot: () => {
				// Convert sets to arrays for serialization
				return {
					...s,
					calledSet: [...s.calledSet],
					daubed: Object.fromEntries(Object.entries(s.daubed).map(([k, v]) => [k, [...v]])),
				};
			},
			
			restore: ({ snapshot }) => {
				s = {
					...snapshot,
					calledSet: new Set(snapshot.calledSet),
					daubed: Object.fromEntries(
						Object.entries(snapshot.daubed).map(([k, v]) => [k, Array.isArray(v) ? v : [...v]])
					),
				};
			},
		};
	}
	
	// Expose for testing
	globalThis.bingoNightRules = {
		COLUMNS,
		COL_RANGES,
		FREE_CELL,
		PATTERNS,
		SPEEDS,
		generateCard,
		colForNumber,
		formatCall,
		isCorner,
		hasPattern,
		getWinningLines,
		isCalled,
		game,
		rngFrom,
		hashString,
	};
})();
