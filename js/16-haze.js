/* 16-haze.js — deepens atmospheric distance haze so far hills melt into the
   horizon glow. It OWNS fog density; 13-sundrift.js keeps owning fog COLOR,
   so the two don't fight. Optionally eases density with sun elevation
   (a touch thicker at sunset for extra mood).

   ── CAVEATS ──────────────────────────────────────────────────────────
   • Coordinates with other fog users: this sets fog.density only; sundrift
     sets fog.color only. If you add another fog-color module, pick one owner.
   • Uses FogExp2 (exponential) for a soft, natural falloff. If 11-sky.js or
     mood created linear Fog instead, this re-creates it as FogExp2 at init.
   • Heavier haze hides distant geometry — that's the point — but set too high
     it'll fog the whole scene. Keep density small (~0.0004–0.0009).
   • Pause-aware for free.
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'haze',

  // ── TUNING ──────────────────────────────────────────────────────────
  CONFIG: {
    baseDensity:   0.00095,  // overall haze thickness (bigger = hazier)
    sunReactive:   true,     // thicken slightly as the sun lowers
    densityAtLow:  0.0015,  // density when sun is near horizon
    densityAtHigh: 0.00060,  // density when sun is higher
    elevLow:       0.04,     // sun elevation mapping (matches sundrift)
    elevHigh:      0.28,
    ease:          0.8,      // smoothing speed for density changes
  },
  // ────────────────────────────────────────────────────────────────────

  init(g) {
    const { THREE } = g;
    const C = this.CONFIG;

    // Ensure we're using exponential fog for a soft falloff. Preserve color
    // (sundrift/mood may have set it); default to a warm horizon tone.
    const existingColor = (g.scene.fog && g.scene.fog.color)
      ? g.scene.fog.color.clone()
      : new THREE.Color(0xe8c79a);

    g.scene.fog = new THREE.FogExp2(existingColor.getHex(), C.baseDensity);
    this._density = C.baseDensity;
  },

  update(g, dt) {
    const C = this.CONFIG;
    if (!g.scene.fog) return;

    let target = C.baseDensity;

    if (C.sunReactive && g.state.sunDir) {
      let k = (g.state.sunDir.y - C.elevLow) / (C.elevHigh - C.elevLow);
      k = Math.min(1, Math.max(0, k));                 // 0=low sun, 1=high sun
      target = C.densityAtLow + (C.densityAtHigh - C.densityAtLow) * k;
    }

    // Smooth density changes (frame-rate independent).
    const a = 1 - Math.exp(-C.ease * dt);
    this._density += (target - this._density) * a;

    // Only set density here; sundrift owns color.
    g.scene.fog.density = this._density;
  },
});