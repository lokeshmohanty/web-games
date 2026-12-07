// generated from shared/die.js — edit there, then: node shared/sync.mjs
// shared/die.js — the die the dice games roll: a CSS 3D cube, written once.
//
// A plain script, no modules (the games load classic <script> tags), and no
// canvas or library: six faces on a cube turned with CSS transforms. The
// arcade copies only a game's own folder, so each game carries its own copy
// (shared/sync.mjs writes them; edit this file, never a copy).
//
//   const die = createDie({ size: 64 });   // a number is px; any CSS length will do
//   host.append(die.el);
//   die.showFace(n)     flat-on to face n at once (the idle die)
//   die.startTumble()   spin on two axes until the result arrives
//   die.land(n, ms)     from wherever it is to face n, a few turns more,
//                       over ms with a small bounce past flat-on and back
//   die.stop()          stop where it is meant to be: flat-on to the last face
//   die.face            that face
//
// ## Thrown across the table
//
// Given an arena (Lokesh, 2026-12-06: "flick to throw", "rolls across the
// board", and "the throw animation should feel different every time and also
// the drop location, depending on the user interaction"):
//
//   const die = createDie({ size: 64, arena: () => boardEl });
//   die.grab(button, { can: () => myTurn(), onThrow: roll });
//
// the die leaves its box. Picked up (a press that moves), it follows the
// finger, rolling under it, and rattles as it is shaken; let go, it flies off
// at the release's speed and direction, tumbling about the axis it travels
// across, hops, bounces off the arena's edges and comes to rest on the face
// rolled, then glides home (REST_MS, HOME_MS). The harder the shake, the
// more it spins. A tap, a key or someone else's roll (startTumble / land
// with no throw in flight) throws it on a path of its own, so no two throws
// look alike. The face is always the one the host rolled: the throw only
// decides the path. Where it rests stays on the arena (or between it and
// the box). Without an arena it rolls in its box, as before.
//
// Sound (window.dieSound): a rattle while it is shaken and a knock at each
// bounce, as on a cardboard board, made with Web Audio (no files), and a short buzz at a pick-up, an
// edge and the landing (arcade.haptic). Both follow the player's switches in
// the arcade's Settings (arcade.settings, docs/sdk-v2.md "Sound and
// vibration"); dieSound.button() is a 44px speaker toggle for the game's bar
// that changes that setting, so it lasts. Outside the arcade it lasts the
// visit.
//
// die.el carries data-state (idle | held | tumbling | landing) and, once at
// rest, data-face — what a test reads to check the die landed on the roll.
//
// Colours come from the host, as custom properties it sets or inherits:
// --die-face (the face, default var(--panel)), --die-edge (its border,
// default var(--border)), --die-pip (default var(--ink)), --die-border (the
// border's width, 2px) and --die-radius (22%). A host colouring the die per
// player sets --die-edge on itself.
//
// In its box the cube stays in it: in the air it shrinks (AIR) so its
// spinning corners stay about where the box's are, and it rests with its
// front face in the box's plane, so flat-on it is exactly the box. Under
// reduced motion it never spins, is never thrown and lands at once.

(function () {
	"use strict";
	if (typeof window.createDie === "function") return;

	// The pips on a 3×3 grid, cells 0–8 read like a page.
	const FACES = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
	// Where each face sits on the cube (opposite faces add to 7) …
	const PLACE = { 1: "", 2: "rotateX(90deg)", 3: "rotateY(90deg)", 4: "rotateY(-90deg)", 5: "rotateX(-90deg)", 6: "rotateY(180deg)" };
	// … and the cube's turn, [rotateX, rotateY] in degrees, that shows it
	// flat-on and upright (each cancels its face's PLACE).
	const TURN = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };
	const SPIN_MS = 900; // one turn on X, two on Y, while a roll is pending
	const AIR = 0.66; // the cube's scale in the air
	const LIFT_MS = 80; // up into the air, before the spin has turned it far
	// Lands a little past flat-on and settles back.
	const EASE = "cubic-bezier(0.3, 0.7, 0.3, 1.1)";
	// A throw (px and ms): the release's speed, clamped; the slowing (a
	// proportional part, rolling friction, and a fixed part); how much speed
	// an edge gives back; the speed it is still at rest under.
	const THROW = { min: 0.7, max: 3.2, friction: 0.0026, drag: 0.0009, bounce: 0.55, rest: 0.03, dt: 4 };
	const REST_MS = 520; // at rest where it landed, before it goes home
	const HOME_MS = 340;
	const GRAB_PX = 8; // a press that moves this far picks the die up; less is a tap

	const CSS = `
	.die3d { --die-size: 64px; display: block; flex: none; width: var(--die-size); height: var(--die-size);
		perspective: calc(var(--die-size) * 5); pointer-events: none; }
	.die3d-cube { display: block; position: relative; width: 100%; height: 100%; transform-style: preserve-3d;
		transform: translateZ(calc(var(--die-size) / -2)); }
	.die3d-turn { display: block; position: absolute; inset: 0; transform-style: preserve-3d; }
	.die3d-face { position: absolute; inset: 0; box-sizing: border-box; display: grid;
		grid-template: repeat(3, 1fr) / repeat(3, 1fr); padding: calc(var(--die-size) * 0.14);
		border: var(--die-border, 2px) solid var(--die-edge, var(--border, currentColor));
		border-radius: var(--die-radius, 22%); background: var(--die-face, var(--panel, Canvas));
		backface-visibility: hidden; -webkit-backface-visibility: hidden; }
	.die3d-face i { display: block; align-self: center; justify-self: center; width: calc(var(--die-size) * 0.145);
		height: calc(var(--die-size) * 0.145); border-radius: 50%; background: var(--die-pip, var(--ink, currentColor)); }
	.die3d.away { position: relative; z-index: 40; }
	.die3d-mute { width: 44px; height: 44px; flex: none; padding: 0; border: 1px solid var(--border, currentColor);
		border-radius: 50%; background: transparent; color: var(--ink, currentColor); font-size: 18px; line-height: 1; cursor: pointer; }
	.die3d-mute:focus-visible { outline: 2px solid var(--accent, currentColor); outline-offset: 2px; }
	`;
	function injectCss() {
		if (document.getElementById("die3d-css")) return;
		const style = document.createElement("style");
		style.id = "die3d-css";
		style.textContent = CSS;
		document.head.append(style);
	}

	const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

	// ------------------------------------------------------------- sound
	// Noise bursts through a band-pass: high and short for the rattle, lower
	// and longer for a clack. The context starts on the first press (browsers
	// keep audio silent until a gesture), so a roll seen before any tap is
	// silent, which is fine.
	const sound = (() => {
		let ctx = null;
		let muted = false;
		const buttons = new Set();
		// Off by the page's switch (an arcade frame) or this page's own.
		const off = () => muted || window.arcade?.settings?.sound === false;
		function audio() {
			if (off()) return null;
			try {
				ctx ??= new (window.AudioContext || window.webkitAudioContext)();
				if (ctx.state === "suspended") ctx.resume();
			} catch {
				return null;
			}
			return ctx;
		}
		function burst(freq, q, ms, gain) {
			const c = audio();
			if (!c || c.state !== "running") return;
			const len = Math.ceil((c.sampleRate * ms) / 1000);
			const buf = c.createBuffer(1, len, c.sampleRate);
			const d = buf.getChannelData(0);
			for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
			const src = c.createBufferSource();
			src.buffer = buf;
			const band = c.createBiquadFilter();
			band.type = "bandpass";
			band.frequency.value = freq;
			band.Q.value = q;
			const g = c.createGain();
			g.gain.value = gain;
			src.connect(band).connect(g).connect(c.destination);
			src.start();
		}
		/**
		 * A die landing on cardboard (Lokesh, 2026-12-07: the clack "seems to be
		 * thrown on a metal board, instead make it seem like thrown on a
		 * cardboard"): a short knock of low-passed noise that dies at once, under
		 * a soft low thump from the board itself — no ringing band, no high
		 * partials. `k` (0–1) is how hard it lands.
		 */
		function knock(k) {
			const c = audio();
			if (!c || c.state !== "running") return;
			const t = c.currentTime;
			const len = Math.ceil(c.sampleRate * 0.03);
			const buf = c.createBuffer(1, len, c.sampleRate);
			const d = buf.getChannelData(0);
			for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 5;
			const src = c.createBufferSource();
			src.buffer = buf;
			const low = c.createBiquadFilter();
			low.type = "lowpass";
			low.frequency.value = 380 + 260 * k + Math.random() * 120;
			low.Q.value = 0.5;
			const g = c.createGain();
			g.gain.value = Math.min(0.9, 0.35 + 0.6 * k);
			src.connect(low).connect(g).connect(c.destination);
			src.start(t);
			// The board's thump: a low sine, gone in 60 ms.
			const body = c.createOscillator();
			body.type = "sine";
			body.frequency.setValueAtTime(115 + Math.random() * 35, t);
			body.frequency.exponentialRampToValueAtTime(70, t + 0.06);
			const bg = c.createGain();
			bg.gain.setValueAtTime(0.0001, t);
			bg.gain.exponentialRampToValueAtTime(0.18 + 0.3 * k, t + 0.004);
			bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
			body.connect(bg).connect(c.destination);
			body.start(t);
			body.stop(t + 0.07);
		}
		const paint = (b) => {
			b.textContent = off() ? "🔇" : "🔊";
			b.setAttribute("aria-pressed", String(off()));
		};
		let following = false;
		return {
			wake: audio,
			rattle: (k = 1) => burst(2600 + Math.random() * 1800, 3, 18, 0.22 * k),
			clack: (k = 1) => knock(Math.max(0, Math.min(1, k))),
			get muted() {
				return off();
			},
			/** A buzz, if the phone has one and the player wants it (through the page: a frame may not vibrate). */
			buzz: (ms) => window.arcade?.haptic?.(ms),
			set muted(v) {
				muted = !!v;
				buttons.forEach(paint);
			},
			/** A 44px speaker toggle for a game's bar. */
			button() {
				const b = document.createElement("button");
				b.type = "button";
				b.className = "die3d-mute";
				b.setAttribute("aria-label", "Dice sound");
				b.onclick = () => {
					const on = off();
					if (window.arcade?.setSettings) {
						// The arcade's setting: remembered, and every game hears of it.
						window.arcade.setSettings({ sound: on });
						window.arcade.settings = { ...window.arcade.settings, sound: on };
						muted = false;
						buttons.forEach(paint);
					} else sound.muted = !on;
					if (!off()) audio();
				};
				if (!following && window.arcade?.on) {
					following = true;
					window.arcade.on("settings.set", () => buttons.forEach(paint));
					window.arcade.on("init", () => buttons.forEach(paint));
				}
				buttons.add(b);
				injectCss();
				paint(b);
				return b;
			},
		};
	})();
	window.dieSound = sound;

	// ------------------------------------------------------------- throws
	/**
	 * The path of a throw from p (px from home) at v (px/ms) inside `box`
	 * (left/right/top/bottom limits, px from home): points every THROW.dt ms
	 * until it is at rest, and the edges it hit, [ms, speed].
	 */
	function simulate([x, y], [vx, vy], box) {
		const { friction, drag, bounce, rest, dt } = THROW;
		const pts = [[x, y]];
		const hits = [];
		let t = 0;
		for (let i = 0; i < 3000; i++) {
			const sp = Math.hypot(vx, vy);
			if (sp < rest) break;
			const k = Math.exp(-friction * dt) * (Math.max(0, sp - drag * dt) / sp);
			vx *= k;
			vy *= k;
			x += vx * dt;
			y += vy * dt;
			t += dt;
			let hit = 0;
			if (x < box.l || x > box.r) {
				x = x < box.l ? 2 * box.l - x : 2 * box.r - x;
				vx *= -bounce;
				vy *= 0.85;
				hit = sp;
			}
			if (y < box.t || y > box.b) {
				y = y < box.t ? 2 * box.t - y : 2 * box.b - y;
				vy *= -bounce;
				vx *= 0.85;
				hit = sp;
			}
			if (hit) {
				// An edge never sends a die back quite the way it came.
				const a = (Math.random() - 0.5) * 0.5;
				[vx, vy] = [vx * Math.cos(a) - vy * Math.sin(a), vx * Math.sin(a) + vy * Math.cos(a)];
				hits.push([t, hit]);
			}
			x = Math.min(box.r, Math.max(box.l, x));
			y = Math.min(box.b, Math.max(box.t, y));
			pts.push([x, y]);
		}
		return { pts, hits, T: t };
	}
	const at = (path, s) => {
		const f = Math.min(path.pts.length - 1, Math.max(0, s / THROW.dt));
		const i = Math.floor(f);
		const [ax, ay] = path.pts[i];
		const [bx, by] = path.pts[Math.min(path.pts.length - 1, i + 1)];
		return [ax + (bx - ax) * (f - i), ay + (by - ay) * (f - i)];
	};
	/** The hops of a throw: 2–4, each lower and shorter than the last, as [start, end, height] in path ms. */
	function hopsOf(T, speed, shake) {
		const n = 2 + Math.floor(Math.random() * (2 + shake * 1.5));
		const w = Array.from({ length: n }, (_, k) => 0.6 ** k * (0.8 + Math.random() * 0.4));
		const sum = w.reduce((a, b) => a + b, 0);
		const h0 = 0.1 + 0.14 * Math.min(1, speed / 2.4) + 0.06 * shake;
		let s = 0;
		return w.map((wk, k) => {
			const span = (wk / sum) * T * 0.85; // the last stretch rolls flat
			const hop = [s, s + span, h0 * 0.55 ** k];
			s += span;
			return hop;
		});
	}
	/** The first angle at least a turn from `from`, in direction `dir`, that comes to rest at `base`. */
	const aheadDir = (from, base, dir) => (dir >= 0 ? ahead(from, base) : base - 360 * Math.ceil((base - from + 360) / 360));
	const turnOf = (x, y) => `rotateX(${x}deg) rotateY(${y}deg)`;
	/** The first angle past `from + 360` that comes to rest at `base`. */
	const ahead = (from, base) => base + 360 * Math.ceil((from + 360 - base) / 360);
	const scaleOf = (node) => {
		try {
			return new DOMMatrixReadOnly(getComputedStyle(node).transform).a || 1;
		} catch {
			return 1;
		}
	};

	window.createDie = function createDie({ size = 64, arena = null } = {}) {
		injectCss();
		const el = document.createElement("span");
		el.className = "die3d";
		el.setAttribute("aria-hidden", "true");
		el.style.setProperty("--die-size", typeof size === "number" ? `${size}px` : String(size));
		const cube = document.createElement("span");
		cube.className = "die3d-cube";
		const turn = document.createElement("span");
		turn.className = "die3d-turn";
		for (let n = 1; n <= 6; n++) {
			const face = document.createElement("span");
			face.className = "die3d-face";
			face.style.transform = `${PLACE[n]} translateZ(calc(var(--die-size) / 2))`;
			for (const cell of FACES[n]) {
				const pip = document.createElement("i");
				pip.style.gridArea = `${Math.floor(cell / 3) + 1} / ${(cell % 3) + 1}`;
				face.append(pip);
			}
			turn.append(face);
		}
		cube.append(turn);
		el.append(cube);

		let face = 1;
		let ax = 0; // the cube's turn as set (deg): at rest, or where a landing ends
		let ay = 0;
		let spin = null; // { anim, x, y, sx, sy } while tumbling: sx/sy, its turn per SPIN_MS
		let landing = null; // { anim, x, y }: from x/y to ax/ay
		let lift = null;
		// A throw in flight: { path, hops, t0, landAt, from, ms, raf, heard, dir } (throwOn).
		let fly = null;
		let homing = null; // the glide home after a throw, and its timer
		let restTimer = 0;
		let pos = [0, 0]; // px from home

		/** Every motion stopped where it stands, with ax/ay where the cube now is. */
		function halt() {
			if (spin) {
				const t = ((Number(spin.anim.currentTime) || 0) % SPIN_MS) / SPIN_MS;
				ax = spin.x + spin.sx * t;
				ay = spin.y + spin.sy * t;
				spin.anim.cancel();
				spin = null;
			}
			if (landing) {
				// Where the landing has got to: its eased progress (past 1 in the bounce).
				const p = landing.anim.effect?.getComputedTiming().progress ?? 1;
				ax = landing.x + (ax - landing.x) * p;
				ay = landing.y + (ay - landing.y) * p;
				landing.anim.cancel();
				landing = null;
			}
			lift?.cancel();
			lift = null;
		}
		// ---------------------------------------------------------- away
		const place = ([x, y], hop = 0) => {
			pos = [x, y];
			el.style.translate = x || y ? `${x}px ${y}px` : "";
			el.style.scale = hop ? String(1 + hop) : "";
			el.classList.toggle("away", !!(x || y || hop));
		};
		/** Its box's centre on screen (where home is). */
		const homeAt = () => {
			const r = (el.parentElement ?? el).getBoundingClientRect();
			return [r.left + r.width / 2, r.top + r.height / 2];
		};
		/** Where it may go, px from home: the arena, less half the die, and the box it starts from. */
		function boxOf() {
			const a = arena?.()?.getBoundingClientRect();
			const [hx, hy] = homeAt();
			// Not half the die but its reach: in the air it hops up to 1.35×
			// (hopsOf) and tumbles, its corners out to the diagonal (√2). With
			// only half, a throw near the edge widened a 354px page to 375
			// (test-taps, Ludo, 2026-12-07).
			const half = (el.offsetWidth / 2) * 1.35 * Math.SQRT2;
			if (!a || !a.width) return { l: 0, r: 0, t: 0, b: 0 };
			return {
				l: Math.min(0, a.left + half - hx),
				r: Math.max(0, a.right - half - hx),
				t: Math.min(0, a.top + half - hy),
				b: Math.max(0, a.bottom - half - hy),
			};
		}
		const canFly = () => !!arena && !reduced();
		/** Back in its box: at once, or gliding (after a throw). */
		function goHome(glide) {
			clearTimeout(restTimer);
			homing?.cancel();
			homing = null;
			if (!glide || (!pos[0] && !pos[1])) return place([0, 0]);
			const from = `${pos[0]}px ${pos[1]}px`;
			place([0, 0]);
			el.classList.add("away");
			homing = el.animate([{ translate: from }, { translate: "0px 0px" }], { duration: HOME_MS, easing: "ease-in-out" });
			homing.onfinish = () => {
				homing = null;
				el.classList.remove("away");
			};
		}
		function endFly() {
			if (!fly) return;
			cancelAnimationFrame(fly.raf);
			fly = null;
		}
		/**
		 * Throw it from p at v (px/ms), shaken `shake` (0–1): it tumbles about
		 * the axis it travels across, and lands once land() names the face.
		 */
		function throwOn(p, v, shake = 0) {
			endFly();
			goHome(false);
			let speed = Math.hypot(v[0], v[1]);
			if (speed < THROW.min || !speed) {
				// Too gentle to roll: a toss of its own, the way it was heading.
				const a = speed ? Math.atan2(v[1], v[0]) : Math.random() * Math.PI * 2;
				speed = THROW.min + Math.random() * 0.5;
				v = [Math.cos(a) * speed, Math.sin(a) * speed];
			} else if (speed > THROW.max) {
				v = [(v[0] / speed) * THROW.max, (v[1] / speed) * THROW.max];
				speed = THROW.max;
			}
			const path = simulate(p, v, boxOf());
			// Rolling across its direction of travel: moving right turns it about Y, down about X.
			const k = (1 + shake) * (0.7 + speed / THROW.max);
			const wob = () => (Math.random() - 0.5) * 300 * (0.5 + shake);
			const sx = Math.round((-v[1] / speed) * 720 * k + wob());
			const sy = Math.round((v[0] / speed) * 720 * k + wob());
			const s0 = scaleOf(el);
			halt();
			lift?.cancel();
			el.animate([{ transform: `scale(${s0})` }, { transform: "scale(1)" }], { duration: 60 });
			turn.style.transform = turnOf(ax, ay);
			spin = { x: ax, y: ay, sx, sy, anim: turn.animate([{ transform: turnOf(ax, ay) }, { transform: turnOf(ax + sx, ay + sy) }], { duration: SPIN_MS, iterations: Infinity }) };
			el.dataset.state = "tumbling";
			delete el.dataset.face;
			fly = { path, hops: hopsOf(path.T, speed, shake), t0: performance.now(), landAt: 0, from: 0, ms: 0, raf: 0, heard: 0, dir: [Math.sign(sx) || 1, Math.sign(sy) || 1] };
			const f = fly;
			const tick = (now) => {
				if (fly !== f) return;
				const s = pathTime(f, now);
				const hop = f.hops.find(([a, b]) => s >= a && s < b);
				place(at(f.path, s), hop ? hop[2] * Math.sin((Math.PI * (s - hop[0])) / (hop[1] - hop[0])) : 0);
				// A clack at each edge and each hop's end since the last frame.
				for (const [t, sp] of f.path.hits) {
					if (t <= f.heard || t > s) continue;
					sound.clack(sp / THROW.max);
					sound.buzz(Math.round(6 + 14 * Math.min(1, sp / THROW.max)));
				}
				for (const [, b, h] of f.hops) if (b > f.heard && b <= s) sound.clack(h * 3);
				f.heard = s;
				if (f.landAt && now >= f.landAt + f.ms) {
					place(at(f.path, f.path.T));
					sound.buzz(12);
					fly = null;
					restTimer = setTimeout(() => goHome(true), REST_MS);
					return;
				}
				f.raf = requestAnimationFrame(tick);
			};
			f.raf = requestAnimationFrame(tick);
		}
		/**
		 * How far along its path a throw is. Until the face is known it flies
		 * at its own pace but never past 60% of the path (it waits in the air,
		 * slowing); from then on the rest of the path takes exactly the
		 * landing's time.
		 */
		function pathTime(f, now) {
			const cap = f.path.T * 0.6;
			if (!f.landAt) return cap ? cap * (1 - Math.exp(-(now - f.t0) / cap)) : 0;
			const u = Math.min(1, (now - f.landAt) / f.ms);
			return f.from + (f.path.T - f.from) * u;
		}
		/** A throw of its own, aimed at the arena, for a tap, a key or someone else's roll. */
		function throwRandom() {
			const b = boxOf();
			const [cx, cy] = [(b.l + b.r) / 2, (b.t + b.b) / 2];
			const a = (cx || cy ? Math.atan2(cy, cx) : -Math.PI / 2) + (Math.random() - 0.5) * 1.3;
			const speed = 1 + Math.random() * 1.3;
			throwOn([0, 0], [Math.cos(a) * speed, Math.sin(a) * speed], Math.random() * 0.4);
		}

		// The layout changed under a throw (a turned phone, a resized window):
		// its path was worked out for the old one and could leave the board.
		// Home at once; a roll still to land throws again from there (land).
		addEventListener("resize", () => {
			if (!fly && !pos[0] && !pos[1]) return;
			const pending = fly && !fly.landAt;
			endFly();
			goHome(false);
			if (!pending) {
				halt();
				rest(face);
			}
		});

		function rest(n) {
			face = n;
			[ax, ay] = TURN[n];
			turn.style.transform = turnOf(ax, ay);
			el.dataset.state = "idle";
			el.dataset.face = String(n);
		}
		const valid = (n) => (FACES[n] ? n : face);

		const api = {
			el,
			get face() {
				return face;
			},
			showFace(n) {
				endFly();
				goHome(false);
				halt();
				rest(valid(n));
			},
			startTumble() {
				if (canFly()) {
					if (!fly) throwRandom();
					return;
				}
				if (spin || reduced()) return;
				const s0 = scaleOf(el); // mid-landing it may be in the air already
				halt();
				turn.style.transform = turnOf(ax, ay);
				spin = { x: ax, y: ay, sx: 360, sy: 720, anim: turn.animate([{ transform: turnOf(ax, ay) }, { transform: turnOf(ax + 360, ay + 720) }], { duration: SPIN_MS, iterations: Infinity }) };
				lift = el.animate([{ transform: `scale(${s0})` }, { transform: `scale(${AIR})` }], { duration: LIFT_MS, easing: "ease-out", fill: "forwards" });
				el.dataset.state = "tumbling";
				delete el.dataset.face;
			},
			land(n, ms = 800) {
				n = valid(n);
				if (reduced() || !(ms > 0)) return api.showFace(n);
				// Thrown: someone else's roll (or a tap's whose throw is over) is thrown now.
				if (canFly() && !fly) throwRandom();
				const s0 = scaleOf(el);
				const dir = fly?.dir ?? [1, 1];
				halt();
				const [fx, fy] = [ax, ay];
				const [bx, by] = TURN[n];
				// A throw ends in its own spin's direction, sometimes a turn more.
				const more = () => (fly && Math.random() < 0.4 ? 360 : 0);
				ax = aheadDir(ax, bx, dir[0]) + dir[0] * more();
				ay = aheadDir(ay, by, dir[1]) + dir[1] * more();
				face = n;
				turn.style.transform = turnOf(ax, ay);
				const anim = turn.animate([{ transform: turnOf(fx, fy) }, { transform: turnOf(ax, ay) }], { duration: ms, easing: fly ? "cubic-bezier(0.2, 0.6, 0.35, 1)" : EASE });
				landing = { anim, x: fx, y: fy };
				if (fly) {
					const now = performance.now();
					fly.from = pathTime(fly, now);
					fly.landAt = now;
					fly.ms = ms;
				}
				lift = fly ? null : el.animate(
					[
						// Up at once (a die landed from rest is not spinning yet), and
						// down to its box only as the turns run out.
						{ transform: `scale(${s0})`, easing: "ease-out" },
						{ transform: `scale(${AIR})`, offset: 0.04 },
						{ transform: `scale(${AIR})`, offset: 0.5, easing: "ease-in-out" },
						{ transform: "scale(1)" },
					],
					{ duration: ms },
				);
				el.dataset.state = "landing";
				delete el.dataset.face;
				anim.onfinish = () => {
					if (landing?.anim !== anim) return;
					landing = null;
					lift = null;
					rest(n); // the same orientation, its full turns dropped
				};
			},
			stop() {
				endFly();
				goHome(true);
				halt();
				rest(face);
			},
			/**
			 * Let `button` (the die's box) pick the die up and throw it, while
			 * can() says this player may roll: onThrow() then asks for the roll.
			 * A press that does not move is left to the button's click (a tap
			 * throws on a path of its own, through startTumble).
			 */
			grab(button, { can, onThrow }) {
				if (!arena) return;
				button.style.touchAction = "none";
				let held = null; // { id, x0, y0, trail: [[t, x, y]], shaken, moved, last, heading, stroke }
				let swallow = false;
				button.addEventListener("pointerdown", (e) => {
					sound.wake();
					if (!canFly() || fly || !can() || e.button > 0) return;
					held = { id: e.pointerId, x0: e.clientX, y0: e.clientY, trail: [[e.timeStamp, 0, 0]], shaken: 0, moved: false, last: [0, 0], heading: 0, stroke: 0 };
					try {
						button.setPointerCapture(e.pointerId);
					} catch {}
				});
				button.addEventListener("pointermove", (e) => {
					if (!held || e.pointerId !== held.id) return;
					const dx = e.clientX - held.x0;
					const dy = e.clientY - held.y0;
					if (!held.moved) {
						if (Math.hypot(dx, dy) < GRAB_PX) return;
						held.moved = true;
						sound.buzz(6);
						goHome(false);
						halt();
						el.dataset.state = "held";
						delete el.dataset.face;
					}
					const b = boxOf();
					const p = [Math.min(b.r, Math.max(b.l, dx)), Math.min(b.b, Math.max(b.t, dy))];
					const [mx, my] = [p[0] - held.last[0], p[1] - held.last[1]];
					const step = Math.hypot(mx, my);
					// Shaken: a rattle at each turn back, louder after a longer stroke.
					if (step > 3) {
						const heading = Math.atan2(my, mx);
						const turned = Math.abs(((heading - held.heading + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
						if (turned > 1.6) {
							sound.rattle(Math.min(1, 0.3 + held.stroke / 60));
							held.stroke = 0;
						}
						held.stroke += step;
						held.heading = heading;
					}
					held.shaken += step;
					held.last = p;
					// It rolls under the finger.
					turn.style.transform = turnOf(ax - p[1] * 1.6, ay + p[0] * 1.6);
					place(p);
					held.trail.push([e.timeStamp, p[0], p[1]]);
					while (held.trail.length > 2 && e.timeStamp - held.trail[0][0] > 90) held.trail.shift();
				});
				const release = (e, thrown) => {
					if (!held || e.pointerId !== held.id) return;
					const h = held;
					held = null;
					if (!h.moved) return; // a tap: the click throws
					swallow = true; // the click this press ends in is not a second roll
					setTimeout(() => (swallow = false), 0);
					[ax, ay] = [ax - h.last[1] * 1.6, ay + h.last[0] * 1.6];
					if (!thrown || !can()) {
						el.dataset.state = "idle";
						return api.stop();
					}
					const [t0, x0, y0] = h.trail[0];
					const [t1, x1, y1] = h.trail.at(-1);
					const dt = Math.max(16, t1 - t0);
					throwOn(h.last, [(x1 - x0) / dt, (y1 - y0) / dt], Math.min(1, h.shaken / 700));
					onThrow();
				};
				button.addEventListener("pointerup", (e) => release(e, true));
				button.addEventListener("pointercancel", (e) => release(e, false));
				button.addEventListener(
					"click",
					(e) => {
						if (!swallow) return;
						swallow = false;
						e.stopImmediatePropagation();
						e.preventDefault();
					},
					true,
				);
			},
		};
		rest(1);
		return api;
	};
})();
