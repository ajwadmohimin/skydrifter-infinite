/* 13-sundrift.js — gently animates the sun sinking toward the horizon, updating
   the directional light, the Sky shader, and the fog tint so the whole scene's
   mood slowly shifts over minutes. Reads/writes state.sunDir, state.sun, state.sky.

   ── CAVEATS ──────────────────────────────────────────────────────────
   • Purely cosmetic & slow. It oscillates the sun between a high and low
     elevation (ping-pong), so the scene breathes between "late afternoon"
     and "deep sunset" rather than going fully dark (no night here).
   • It overwrites the warm sun angle set by 12-mood.js each frame — that's
     intentional; mood sets the *palette*, this animates the *position*.
   • Pause-aware for free (drift freezes via the core's paused flag).
   • INFINITE-WORLD FIX: this module no longer writes sun.position as an
     ABSOLUTE point (dir * sunDist). In the infinite world, 10-lighting.js
     owns sun.position and keeps it at a fixed OFFSET from the plane every
     frame so the shadow frustum follows you. If we also wrote an absolute
     position here, whichever module ran last would win — and since sundrift
     (13-) runs after lighting (10-), our origin-anchored position clobbered
     the follow-fix, pinning the shadow camera near the origin. The plane
     would then fly thousands of units away and lose its shadows entirely.
     Fix: sundrift now OWNS direction/elevation/color only. It publishes the
     new sunDir and the light's OFFSET magnitude via state.sunOffset, and
     lets lighting apply the plane-relative position. Lighting reads
     state.sunDir (if present) to orient that offset, so the sun still drifts.
   • Contract with 10-lighting.js: we write state.sunDir (unit vector) and
     state.sunOffset (desired distance of the light from the plane). Lighting
     uses them if present; if lighting is the older absolute-offset version,
     sundrift still animates sunDir/sky/fog/color correctly — only the shadow
     frustum centering needs the updated lighting. See 10-lighting note.
   ─────────────────────────────────────────────────────────────────────── */

Game.register({
  name: 'sundrift',

  // ── TUNING ──────────────────────────────────────────────────────────
  CONFIG: {
    enabled:     true,
    periodSec:   180,     // seconds for a full high→low→high cycle (3 min)
    elevHigh:    0.28,    // sun height (normalized y) at "afternoon"
    elevLow:     0.04,    // sun height at "deep sunset" (near horizon)
    azimuth:     0.42,    // horizontal angle factor (keeps sun to one side)
    sunDist:     800,     // distance of the light from the PLANE (offset magnitude)
    // Warm→redder color shift as the sun lowers:
    colorHigh:   0xffc078, // amber (higher sun)
    colorLow:    0xff7a3c, // deep orange-red (near horizon)
    fogHigh:     0xe8c79a, // fog tint when sun is higher
    fogLow:      0xe0a06a, // fog tint near sunset
  },
  // ────────────────────────────────────────────────────────────────────

  init(g) {
    const { THREE } = g;
    this._t = 0;
    // scratch objects
    this._dir   = new THREE.Vector3();
    this._cHigh = new THREE.Color(this.CONFIG.colorHigh);
    this._cLow  = new THREE.Color(this.CONFIG.colorLow);
    this._fHigh = new THREE.Color(this.CONFIG.fogHigh);
    this._fLow  = new THREE.Color(this.CONFIG.fogLow);
    this._col   = new THREE.Color();
    this._fog   = new THREE.Color();

    // Publish the desired light distance so lighting can position the sun
    // relative to the plane along our sunDir. (See CAVEATS.)
    g.state.sunOffset = this.CONFIG.sunDist;
  },

  update(g, dt) {
    const { THREE } = g;
    const C = this.CONFIG;
    if (!C.enabled) return;

    this._t += dt;
    // ping-pong 0..1..0 over the period → smooth up/down with no snap
    const phase = (this._t % C.periodSec) / C.periodSec;        // 0..1
    const tri = 1 - Math.abs(phase * 2 - 1);                    // 0→1→0
    const k = tri * tri * (3 - 2 * tri);                        // smoothstep ease
    // k=0 → low sun, k=1 → high sun
    const elev = C.elevLow + (C.elevHigh - C.elevLow) * k;

    // Build the sun DIRECTION (kept to one side via azimuth).
    this._dir.set(C.azimuth, elev, C.azimuth * 0.6).normalize();
    g.state.sunDir.copy(this._dir);
    g.state.sunOffset = C.sunDist;   // keep fresh in case CONFIG is live-tuned

    // Update the light's COLOR/INTENSITY only — NOT its position.
    // 10-lighting.js owns position (plane-relative follow). See CAVEATS.
    const sun = g.state.sun;
    if (sun) {
      // lower sun = redder/dimmer
      this._col.copy(this._cLow).lerp(this._cHigh, k);
      sun.color.copy(this._col);
      sun.intensity = 1.3 + k * 0.3;        // a touch brighter when higher
      g.state.sunColor = sun.color;
    }

    // Move the visible sun in the Sky shader (direction only — Sky is on the
    // dome that already follows the plane in 11-sky.js, so this is correct).
    const sky = g.state.sky;
    if (sky) sky.material.uniforms.sunPosition.value.copy(this._dir);

    // Retint fog toward the horizon glow.
    if (g.scene.fog) {
      this._fog.copy(this._fLow).lerp(this._fHigh, k);
      g.scene.fog.color.copy(this._fog);
    }
  },
});