/* 14-vignette.js — soft cinematic vignette via a CSS radial-gradient overlay,
   now BREATHING: it eases deeper/warmer as the sun drifts toward the horizon
   (reads state.sunDir.y, driven by 13-sundrift.js) and lifts as it rises.

   ── CAVEATS ──────────────────────────────────────────────────────────
   • CSS screen-space layer (no WebGL) → never conflicts with the bloom
     composer. pointer-events:none so it won't block clicks.
   • z-index sits BELOW the HUD (10) and overlays (20) so menus/PAUSED
     still render on top.
   • "Breathing" needs 13-sundrift.js updating state.sunDir. Without it, the
     sun is static, so the vignette just holds at a constant depth — fine.
   • We rebuild the gradient string each frame (cheap) and smooth toward the
     target so it eases rather than snaps.

     Too dark at sunset? lower strengthAtLow (e.g. 0.5).
Want more dramatic warming? push tintLow redder, e.g. [52, 12, 4].
Breathe faster/slower response? adjust ease (but the overall pace is set by periodSec in 13-sundrift.js).
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'vignette',

  // ── TUNING ──────────────────────────────────────────────────────────
  CONFIG: {
    innerStop:  83,          // % radius where darkening starts (bigger = clearer center)
    outerStop:  100,         // % radius where fully dark
    zIndex:     5,           // below HUD (10) and overlays (20)

    // Sun-elevation mapping. sunDir.y is ~0 at horizon, higher when sun is up.
    elevLow:    0.04,        // at/below this elevation → deepest vignette (sunset)
    elevHigh:   0.28,        // at/above this elevation → lightest vignette (afternoon)

    // Vignette strength (dark-edge opacity) at the two elevations.
    strengthAtLow:  0.3,    // deeper frame at sunset
    strengthAtHigh: 0.1,    // gentle frame when sun is higher

    // Edge tint warms as it deepens (sunset glow in the corners).
    tintHigh:  [20, 14, 10], // warm near-black (sun higher)
    tintLow:   [38, 14, 6],  // warmer/redder (sun near horizon)

    ease:      1.0,          // smoothing speed toward the target (higher = snappier)
  },
  // ────────────────────────────────────────────────────────────────────

  init(g) {
    const C = this.CONFIG;
    const el = document.createElement('div');
    el.id = 'vignetteOverlay';
    el.style.cssText = `
      position: fixed; inset: 0; pointer-events: none; z-index: ${C.zIndex};
    `;
    document.body.appendChild(el);
    this.el = el;

    // current (smoothed) values
    this._strength = (C.strengthAtLow + C.strengthAtHigh) / 2;
    this._tint = C.tintHigh.slice();
    this._apply();
  },

  update(g, dt) {
    const C = this.CONFIG;

    // Sun elevation 0..1 between elevLow and elevHigh.
    const y = (g.state.sunDir && g.state.sunDir.y != null) ? g.state.sunDir.y : C.elevHigh;
    let k = (y - C.elevLow) / (C.elevHigh - C.elevLow);
    k = Math.min(1, Math.max(0, k));             // clamp 0..1  (0=low sun, 1=high sun)

    // Targets: low sun (k=0) → strong+warm; high sun (k=1) → light+neutral-warm.
    const targetStrength = C.strengthAtLow + (C.strengthAtHigh - C.strengthAtLow) * k;
    const targetTint = [
      C.tintLow[0] + (C.tintHigh[0] - C.tintLow[0]) * k,
      C.tintLow[1] + (C.tintHigh[1] - C.tintLow[1]) * k,
      C.tintLow[2] + (C.tintHigh[2] - C.tintLow[2]) * k,
    ];

    // Smooth toward targets (frame-rate independent easing).
    const a = 1 - Math.exp(-C.ease * dt);
    this._strength += (targetStrength - this._strength) * a;
    this._tint[0]  += (targetTint[0]  - this._tint[0])  * a;
    this._tint[1]  += (targetTint[1]  - this._tint[1])  * a;
    this._tint[2]  += (targetTint[2]  - this._tint[2])  * a;

    this._apply();
  },

  _apply() {
    const C = this.CONFIG;
    const [r, gg, b] = this._tint.map((v) => Math.round(v));
    this.el.style.background =
      `radial-gradient(ellipse at center,` +
      ` rgba(${r},${gg},${b},0) ${C.innerStop}%,` +
      ` rgba(${r},${gg},${b},${this._strength.toFixed(3)}) ${C.outerStop}%)`;
  },
});