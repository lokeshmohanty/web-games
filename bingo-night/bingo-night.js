// bingo-night.js — Bingo Night page
//
// The arcade's platform runs the rules (bingo-night-rules.js) on the host.
// This page shows the view, handles input, and plays sounds/haptics.

(() => {
	// ------------------------------------------------------------ DOM refs
	const els = {
		setup: document.getElementById('setup'),
		game: document.getElementById('game'),
		endCard: document.getElementById('endCard'),
		startBtn: document.getElementById('startBtn'),
		playAgainBtn: document.getElementById('playAgainBtn'),
		bingoBtn: document.getElementById('bingoBtn'),
		currentCall: document.getElementById('currentCall'),
		callHistory: document.getElementById('callHistory'),
		bingoCard: document.getElementById('bingoCard'),
		patternBadge: document.getElementById('patternBadge'),
		status: document.getElementById('status'),
		endTitle: document.getElementById('endTitle'),
		winnerName: document.getElementById('winnerName'),
		endPattern: document.getElementById('endPattern'),
		endCalls: document.getElementById('endCalls'),
	};
	
	// ------------------------------------------------------------ state
	let arcade = null;
	let view = null;
	let mySeat = null;
	let options = { speed: 'normal', pattern: 'any-line' };
	let lastDaubCell = null;
	
	// ------------------------------------------------------------ helpers
	function formatCall(num) {
		const cols = ['B', 'I', 'N', 'G', 'O'];
		const ranges = [
			{ min: 1, max: 15 },
			{ min: 16, max: 30 },
			{ min: 31, max: 45 },
			{ min: 46, max: 60 },
			{ min: 61, max: 75 },
		];
		for (let i = 0; i < ranges.length; i++) {
			if (num >= ranges[i].min && num <= ranges[i].max) {
				return cols[i] + num;
			}
		}
		return num;
	}
	
	function renderCard(card, daubed, you) {
		els.bingoCard.innerHTML = '';
		
		// Headers
		const cols = ['B', 'I', 'N', 'G', 'O'];
		for (const col of cols) {
			const header = document.createElement('div');
			header.className = 'card-header';
			header.textContent = col;
			els.bingoCard.appendChild(header);
		}
		
		// Cells
		for (let i = 0; i < 25; i++) {
			const cell = document.createElement('div');
			const num = card[i];
			const isFree = i === 12;
			const isDaubed = daubed[i];
			
			cell.className = 'card-cell';
			cell.dataset.index = i;
			
			if (isFree) {
				cell.classList.add('free', 'daubed');
				cell.textContent = 'FREE';
			} else {
				cell.textContent = num;
				if (isDaubed) {
					cell.classList.add('daubed');
				}
			}
			
			els.bingoCard.appendChild(cell);
		}
	}
	
	function updateCallDisplay() {
		if (!view) return;
		
		if (view.currentCall && view.currentCall.num != null) {
			els.currentCall.textContent = formatCall(view.currentCall.num);
		} else {
			els.currentCall.textContent = '--';
		}
		
		// History
		els.callHistory.innerHTML = '';
		const history = view.called || [];
		for (let i = Math.max(0, history.length - 15); i < history.length; i++) {
			const chip = document.createElement('span');
			chip.className = 'call-chip';
			chip.textContent = formatCall(history[i]);
			els.callHistory.appendChild(chip);
		}
	}
	
	function updateBingoButton() {
		if (!view || !mySeat) return;
		
		const isLocked = view.lockoutEnd && Date.now() < view.lockoutEnd;
		const hasWon = view.winner != null;
		
		if (hasWon) {
			els.bingoBtn.disabled = true;
			els.bingoBtn.textContent = 'GAME OVER';
		} else if (isLocked) {
			els.bingoBtn.disabled = true;
			els.bingoBtn.classList.add('locked');
			const remaining = Math.ceil((view.lockoutEnd - Date.now()) / 1000);
			els.bingoBtn.textContent = `LOCKED (${remaining}s)`;
		} else {
			els.bingoBtn.disabled = false;
			els.bingoBtn.classList.remove('locked');
			els.bingoBtn.textContent = 'BINGO!';
		}
	}
	
	function updateStatus() {
		if (!view) return;
		
		if (view.phase === 'setup') {
			els.status.textContent = 'Setting up...';
		} else if (view.phase === 'calling') {
			els.status.textContent = `Calls remaining: ${view.callsRemaining || 75}`;
		} else if (view.phase === 'over') {
			els.status.textContent = 'Game over!';
		} else {
			els.status.textContent = '';
		}
	}
	
	function showEndCard() {
		if (!view) return;
		
		const isWinner = view.winners && view.winners.includes(mySeat);
		
		if (isWinner) {
			els.endTitle.textContent = 'BINGO!';
			els.endTitle.style.color = 'var(--good)';
		} else {
			els.endTitle.textContent = 'GAME OVER';
			els.endTitle.style.color = 'var(--ink)';
		}
		
		els.winnerName.textContent = view.winners && view.winners.length === 1
			? `Winner: ${formatCall(view.winners[0] || 0)}`
			: 'Winners: ' + (view.winners || []).map(w => formatCall(w)).join(', ');
		
		els.endPattern.textContent = (view.pattern || 'any-line').replace('-', ' ').toUpperCase();
		els.endCalls.textContent = view.called ? view.called.length : 0;
		
		els.endCard.style.display = 'flex';
	}
	
	function daubCell(cellIdx) {
		if (!arcade || !mySeat || !view) return;
		
		lastDaubCell = cellIdx;
		
		// Play sound/haptic
		if (typeof tap === 'function') {
			tap();
		}
		
		arcade.apply({ daub: cellIdx });
	}
	
	// ------------------------------------------------------------ events
	function bindEvents() {
		// Setup options
		els.setup.querySelectorAll('.option-btn').forEach(btn => {
			btn.addEventListener('click', () => {
				const parent = btn.parentElement;
				parent.querySelectorAll('.option-btn').forEach(b => b.classList.remove('selected'));
				btn.classList.add('selected');
				
				if (btn.dataset.speed) {
					options.speed = btn.dataset.speed;
				}
				if (btn.dataset.pattern) {
					options.pattern = btn.dataset.pattern;
				}
			});
		});
		
		// Start game
		els.startBtn.addEventListener('click', () => {
			if (!arcade) return;
			arcade.apply({ start: true, ...options });
			els.setup.style.display = 'none';
			els.game.style.display = 'block';
		});
		
		// Play again
		els.playAgainBtn.addEventListener('click', () => {
			els.endCard.style.display = 'none';
			arcade?.apply({ reset: true });
		});
		
		// BINGO button
		els.bingoBtn.addEventListener('click', () => {
			if (els.bingoBtn.disabled) return;
			if (!arcade) return;
			
			const wasLocked = els.bingoBtn.classList.contains('locked');
			if (wasLocked) return;
			
			// Play sound
			if (typeof boom === 'function') {
				boom();
			}
			
			arcade.apply({ bingo: true });
		});
		
		// Card cells
		els.bingoCard.addEventListener('click', (e) => {
			const cell = e.target.closest('.card-cell');
			if (!cell) return;
			
			const idx = parseInt(cell.dataset.index, 10);
			if (isNaN(idx)) return;
			
			// Skip if already daubed or free
			if (cell.classList.contains('daubed')) return;
			
			daubCell(idx);
			
			// Visual feedback
			cell.classList.add('daubed');
			
			// Daub effect
			const rect = cell.getBoundingClientRect();
			const effect = document.createElement('div');
			effect.className = 'daub-effect';
			effect.style.left = (rect.left + rect.width / 2 - 30) + 'px';
			effect.style.top = (rect.top + rect.height / 2 - 30) + 'px';
			document.body.appendChild(effect);
			setTimeout(() => effect.remove(), 300);
		});
		
		// Keyboard support
		document.addEventListener('keydown', (e) => {
			if (!view || view.phase !== 'calling') return;
			
			// Number keys for cells (1-25)
			if (e.key >= '1' && e.key <= '25') {
				const idx = parseInt(e.key, 10) - 1;
				const cell = els.bingoCard.querySelector(`[data-index="${idx}"]`);
				if (cell && !cell.classList.contains('daubed')) {
					cell.click();
				}
			}
			
			// Space for BINGO
			if (e.code === 'Space' && !els.bingoBtn.disabled) {
				e.preventDefault();
				els.bingoBtn.click();
			}
		});
	}
	
	// ------------------------------------------------------------ render loop
	function render() {
		if (!view) return;
		
		// Phase handling
		if (view.phase === 'setup') {
			els.setup.style.display = 'flex';
			els.game.style.display = 'none';
		} else if (view.phase === 'over') {
			els.game.style.display = 'none';
			showEndCard();
		} else {
			els.setup.style.display = 'none';
			els.game.style.display = 'block';
			els.endCard.style.display = 'none';
		}
		
		// Update UI
		updateCallDisplay();
		updateBingoButton();
		updateStatus();
		
		// Render card (only if we have one)
		if (view.card && view.daubed) {
			renderCard(view.card, view.daubed, view.you);
		}
		
		// Pattern badge
		if (view.pattern) {
			els.patternBadge.textContent = view.pattern.replace('-', ' ').toUpperCase();
		}
	}
	
	// ------------------------------------------------------------ init
	async function init() {
		bindEvents();
		
		// Load platform
		const platform = await import('https://www.lokeshmohanty.in/games/sdk/v2/platform.mjs');
		arcade = platform.managed(bingoNightRules.game());
		
		// Get my seat
		mySeat = arcade.whoAmI();
		
		// Subscribe to view
		arcade.view((v) => {
			view = v;
			render();
		});
		
		// Start
		arcade.init();
	}
	
	init().catch(console.error);
})();
