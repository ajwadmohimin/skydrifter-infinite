/* 17-colorgrade.js — a soft warm "film" color-grade over the whole frame using
   a blended CSS overlay. Unifies all the visual layers into one cohesive mood.
   Can breathe with the sun (warmer/moodier as it sets) via state.sunDir.

   ── CAVEATS ──────────────────────────────────────────────────────────
   • CSS overlay with mix-blend-mode (no WebGL) → never conflicts with bloom.
     It tints what's ALREADY on screen, so it stacks on top of tone mapping.
   • pointer-events:none; z-index below HUD(10)/overlays(20), and we place it
     ABOVE the vignette(5) so grade applies first, vignette frames last.
   • mix-blend-mode support is universal in modern browsers; if a browser
     ignored it, you'd just see a faint flat tint (graceful degradation).
   • Two stacked layers: a "soft-light" warm tint (color) + an "overlay" for
     a gentle contrast/richness lift. Keep opacities low — subtlety is key.
   • Breathing needs 13-sundrift.js; without it, grade holds at the midpoint.
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'colorgrade',

  // ── TUNING ──────────────────────────────────────────────────────────
  CONFIG: {
    zIndex:      6,          // above vignette(5), below HUD(10)

    // Warm tint layer (soft-light blend).
    tintColor:   '255, 180, 110',  // warm amber
    tintOpacity: { high: 0.10, low: 0.20 }, // less when sun high, more at sunset

    // Richness/contrast layer (overlay blend) — a subtle deepening.
    richColor:   '120, 70, 40',    // warm shadow deepening
    richOpacity: { high: 0.06, low: 0.12 },

    // Sun-elevation mapping (matches sundrift).
    elevLow:     0.04,
    elevHigh:    0.28,
    ease:        1.0,
  },
  // ────────────────────────────────────────────────────────────────────

  init(g) {
    const C = this.CONFIG;

    // Warm tint (soft-light makes warms glow without washing out).
    this.tint = document.createElement('div');
    this.tint.style.cssText = `
      position: fixed; inset: 0; pointer-events: none; z-index: ${C.zIndex};
      mix-blend-mode: soft-light;
      background: rgb(${C.tintColor});
    `;
    // Richness/contrast deepening.
    this.rich = document.createElement('div');
    this.rich.style.cssText = `
      position: fixed; inset: 0; pointer-events: none; z-index: ${C.zIndex};
      mix-blend-mode: overlay;
      background: rgb(${C.richColor});
    `;
    document.body.appendChild(this.rich);
    document.body.appendChild(this.tint);

    // smoothed current opacities
    this._tintA = (C.tintOpacity.high + C.tintOpacity.low) / 2;
    this._richA = (C.richOpacity.high + C.richOpacity.low) / 2;
    this._apply();
  },

  update(g, dt) {
    const C = this.CONFIG;

    // Sun elevation 0..1 (0 = low/sunset, 1 = high/afternoon).
    const y = (g.state.sunDir && g.state.sunDir.y != null) ? g.state.sunDir.y : C.elevHigh;
    let k = (y - C.elevLow) / (C.elevHigh - C.elevLow);
    k = Math.min(1, Math.max(0, k));

    // Targets: stronger grade when sun is low.
    const tTarget = C.tintOpacity.low + (C.tintOpacity.high - C.tintOpacity.low) * k;
    const rTarget = C.richOpacity.low + (C.richOpacity.high - C.richOpacity.low) * k;

    const a = 1 - Math.exp(-C.ease * dt);
    this._tintA += (tTarget - this._tintA) * a;
    this._richA += (rTarget - this._richA) * a;
    this._apply();
  },

  _apply() {
    this.tint.style.opacity = this._tintA.toFixed(3);
    this.rich.style.opacity = this._richA.toFixed(3);
  },
});