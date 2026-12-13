// generated from shared/feel.js — edit there, then: node shared/sync.mjs
// shared/feel.js — sounds and buzzes for the board games: a tiny synth.
//
// A plain script, no modules (the games load classic <script> tags). The
// arcade copies only a game's own folder, so each game carries its own copy
// (shared/sync.mjs writes them; edit this file, never a copy).
//
// Lokesh, 2026-12-06: "make all interactions feel real … I want all games to
// feel as real as possible" (docs/feel-real.md in lokeshmohanty/games). Every
// sound is made here with Web Audio, no files: noise through a band-pass for
// the knocks, splashes and clatters (die.js's `burst`), and a short tone for
// the clicks, pops and the win. No two are quite alike: each picks its pitch
// and length from a small range.
//
//   feel.place()     a stone or a digit put down: a short wooden click
//   feel.tap()       something picked up or turned: a light tick
//   feel.splash()    a shot into water
//   feel.boom()      a hit: a low thud and a crack
//   feel.pop(k)      a bubble (k: how loud, 0–1)
//   feel.crash()     a crash: a rough, falling noise
//   feel.win()       three rising notes
//   feel.buzz(ms)    a vibration (through the page: a frame may not vibrate)
//   feel.reduced()   whether the player asked for less motion
//
// Both follow the player's switches in the arcade's Settings
// (arcade.settings, docs/sdk-v2.md "Sound and vibration"): no sound while
// `sound` is off, and `arcade.haptic` itself skips a buzz while `haptics` is
// off. An older shell sends no settings: both on. Browsers keep audio silent
// until a gesture, so the first press anywhere wakes it; a sound before any
// press is simply not heard.

(function () {
	"use strict";
	if (window.feel) return;

	let ctx = null;
	const off = () => window.arcade?.settings?.sound === false;
	function audio() {
		if (off()) return null;
		try {
			ctx ??= new (window.AudioContext || window.webkitAudioContext)();
			if (ctx.state === "suspended") ctx.resume();
		} catch {
			return null;
		}
		return ctx.state === "running" ? ctx : null;
	}
	const vary = (x, by) => x * (1 + (Math.random() * 2 - 1) * by);

	/** Noise through a band-pass, dying away: knocks, splashes, clatters. */
	function burst(freq, q, ms, gain, at = 0) {
		const c = audio();
		if (!c) return;
		const len = Math.max(1, Math.ceil((c.sampleRate * ms) / 1000));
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
		src.start(c.currentTime + at / 1000);
	}
	/** A short tone, gliding from `freq` to `to`: clicks, pops, notes. */
	function tone(freq, ms, gain, { type = "sine", to = freq, at = 0 } = {}) {
		const c = audio();
		if (!c) return;
		const t0 = c.currentTime + at / 1000;
		const t1 = t0 + ms / 1000;
		const o = c.createOscillator();
		o.type = type;
		o.frequency.setValueAtTime(freq, t0);
		o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t1);
		const g = c.createGain();
		g.gain.setValueAtTime(0.0001, t0);
		g.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(0.008, ms / 4000));
		g.gain.exponentialRampToValueAtTime(0.0001, t1);
		o.connect(g).connect(c.destination);
		o.start(t0);
		o.stop(t1 + 0.02);
	}

	const feel = {
		wake: audio,
		burst,
		tone,
		place: (k = 1) => {
			burst(vary(1900, 0.18), 4, vary(28, 0.2), 0.5 * k);
			tone(vary(320, 0.12), 40, 0.12 * k, { type: "triangle", to: 180 });
		},
		tap: () => burst(vary(3200, 0.2), 5, 12, 0.18),
		splash: () => {
			burst(vary(1200, 0.25), 0.8, vary(260, 0.2), 0.35);
			burst(vary(2600, 0.2), 1.5, vary(120, 0.3), 0.18, 40);
		},
		boom: () => {
			tone(vary(110, 0.15), 260, 0.5, { to: 40 });
			burst(vary(700, 0.2), 0.7, vary(220, 0.2), 0.6);
			burst(vary(2400, 0.2), 2, 60, 0.25, 30);
		},
		pop: (k = 1) => tone(vary(520, 0.25), vary(70, 0.2), 0.22 * k, { to: vary(1100, 0.2) }),
		crash: () => {
			burst(vary(500, 0.2), 0.6, vary(420, 0.15), 0.6);
			tone(vary(240, 0.1), 380, 0.18, { type: "sawtooth", to: 50 });
		},
		win: () => [523, 659, 784].forEach((f, i) => tone(f, 180, 0.16, { type: "triangle", at: i * 110 })),
		/** A buzz, if the phone has one and the player wants it. */
		buzz: (ms) => window.arcade?.haptic?.(Math.round(ms)),
		reduced: () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
		get muted() {
			return off();
		},
	};
	// The first press anywhere wakes the audio (a browser's rule).
	addEventListener("pointerdown", () => audio(), { capture: true, passive: true });
	addEventListener("keydown", () => audio(), { capture: true, passive: true });
	window.feel = feel;
})();
