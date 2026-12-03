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
// die.el carries data-state (idle | tumbling | landing) and, once at rest,
// data-face — what a test reads to check the die landed on the roll.
//
// Colours come from the host, as custom properties it sets or inherits:
// --die-face (the face, default var(--panel)), --die-edge (its border,
// default var(--border)), --die-pip (default var(--ink)), --die-border (the
// border's width, 2px) and --die-radius (22%). A host colouring the die per
// player sets --die-edge on itself.
//
// The cube stays in its box: in the air it shrinks (AIR) so its spinning
// corners stay about where the box's are, and it rests with its front face in
// the box's plane, so flat-on it is exactly the box. Under reduced motion it
// never spins and lands at once.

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
	`;
	function injectCss() {
		if (document.getElementById("die3d-css")) return;
		const style = document.createElement("style");
		style.id = "die3d-css";
		style.textContent = CSS;
		document.head.append(style);
	}

	const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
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

	window.createDie = function createDie({ size = 64 } = {}) {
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
		let spin = null; // { anim, x, y } while tumbling
		let landing = null; // { anim, x, y }: from x/y to ax/ay
		let lift = null;

		/** Every motion stopped where it stands, with ax/ay where the cube now is. */
		function halt() {
			if (spin) {
				const t = ((Number(spin.anim.currentTime) || 0) % SPIN_MS) / SPIN_MS;
				ax = spin.x + 360 * t;
				ay = spin.y + 720 * t;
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
				halt();
				rest(valid(n));
			},
			startTumble() {
				if (spin || reduced()) return;
				const s0 = scaleOf(el); // mid-landing it may be in the air already
				halt();
				turn.style.transform = turnOf(ax, ay);
				spin = { x: ax, y: ay, anim: turn.animate([{ transform: turnOf(ax, ay) }, { transform: turnOf(ax + 360, ay + 720) }], { duration: SPIN_MS, iterations: Infinity }) };
				lift = el.animate([{ transform: `scale(${s0})` }, { transform: `scale(${AIR})` }], { duration: LIFT_MS, easing: "ease-out", fill: "forwards" });
				el.dataset.state = "tumbling";
				delete el.dataset.face;
			},
			land(n, ms = 800) {
				n = valid(n);
				if (reduced() || !(ms > 0)) return api.showFace(n);
				const s0 = scaleOf(el);
				halt();
				const [fx, fy] = [ax, ay];
				const [bx, by] = TURN[n];
				ax = ahead(ax, bx);
				ay = ahead(ay, by);
				face = n;
				turn.style.transform = turnOf(ax, ay);
				const anim = turn.animate([{ transform: turnOf(fx, fy) }, { transform: turnOf(ax, ay) }], { duration: ms, easing: EASE });
				landing = { anim, x: fx, y: fy };
				lift = el.animate(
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
				halt();
				rest(face);
			},
		};
		rest(1);
		return api;
	};
})();
