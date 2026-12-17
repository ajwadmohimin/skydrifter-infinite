// 05-wind.js — Shared ambient wind field (VISUAL ONLY)
//
// ============================ CAVEATS ============================
// - THIS NEVER TOUCHES THE PLANE. By deliberate design it applies
//   ZERO force to flight. It only PUBLISHES a wind vector that other
//   ambient modules (clouds, motes, haze, birds, godrays) choose to
//   read. Flight (40-flight.js) is untouched, so driving is exactly
//   as hard as before — not harder. If you ever WANT wind to nudge
//   the plane, that must be an explicit, separate opt-in; this module
//   will not do it for you.
// - Loads EARLY (05-) so state.wind() exists before any consumer's
//   init/update runs. It has no geometry and no render cost beyond a
//   couple of sin/cos per query.
// - The field is a cheap "flowing" approximation: a slowly-rotating
//   base direction + two summed sine gusts that vary by position.
//   It is NOT real fluid/noise — good enough to read as organic drift,
//   and fully deterministic (no texture, no RNG state).
// - Units: returns a velocity-like vec3 in world units/sec intended to
//   be MULTIPLIED by each consumer's own sensitivity and by dt. Y is
//   kept small so things drift sideways, not up/down, which looks calm.
// - Call state.wind(pos, t):
//     pos : THREE.Vector3 (or {x,z}) sample location. Pass the object's
//           position so distant things and near things gust differently.
//     t   : optional time seconds; defaults to internal clock.
//   Returns a shared scratch Vector3 — COPY it if you need to keep it
//   (don't stash the reference; it's overwritten on next call).
// =================================================================

(function () {
  const CONFIG = {
    baseStrength:   0.8,// overall wind magnitude (world units/sec-ish)
    baseDirDeg:     35,     // prevailing wind heading in degrees (XZ plane)
    dirWanderDeg:   18,     // how far the prevailing dir slowly swings +/-
    dirWanderSpeed: 0.015,  // how fast the prevailing dir swings
    gust1Scale:     0.0016, // spatial frequency of gust layer 1 (lower=broader)
    gust1Speed:     0.10,   // temporal speed of gust layer 1
    gust1Amp:       0.9,    // strength of gust layer 1 (relative)
    gust2Scale:     0.0041, // spatial frequency of gust layer 2 (finer gusts)
    gust2Speed:     0.23,   // temporal speed of gust layer 2
    gust2Amp:       0.45,   // strength of gust layer 2 (relative)
    verticalAmp:    0.12,   // tiny up/down component (keep small = calm)
    verticalSpeed:  0.17,   // speed of the vertical breath
  };

  let clock = 0;
  let scratch;        // reused return vector (see CAVEATS)
  let baseDir;        // current prevailing direction, Vector3 on XZ
  const THREE = () => window.GameDeps.THREE;

  Game.register({
    name: 'wind',

    init() {
      const T = THREE();
      scratch = new T.Vector3();
      baseDir = new T.Vector3();

      // Publish the query function on the shared blackboard.
      Game.state.wind = (pos, t) => {
        const time = (typeof t === 'number') ? t : clock;
        const px = pos ? (pos.x || 0) : 0;
        const pz = pos ? (pos.z || 0) : 0;

        // Prevailing direction slowly wanders around baseDirDeg.
        const wander = Math.sin(time * CONFIG.dirWanderSpeed * Math.PI * 2)
                     * (CONFIG.dirWanderDeg * Math.PI / 180);
        const ang = (CONFIG.baseDirDeg * Math.PI / 180) + wander;
        baseDir.set(Math.cos(ang), 0, Math.sin(ang));

        // Two position-varying sine gusts modulate the magnitude.
        const g1 = Math.sin((px + pz) * CONFIG.gust1Scale + time * CONFIG.gust1Speed * Math.PI * 2);
        const g2 = Math.sin((px * 1.7 - pz) * CONFIG.gust2Scale + time * CONFIG.gust2Speed * Math.PI * 2);
        const gust = 1
          + g1 * CONFIG.gust1Amp
          + g2 * CONFIG.gust2Amp;

        const mag = CONFIG.baseStrength * Math.max(0, gust);

        // Small vertical breath so haze/motes don't feel glued to a plane.
        const vy = Math.sin(time * CONFIG.verticalSpeed * Math.PI * 2
                            + px * CONFIG.gust1Scale) * CONFIG.verticalAmp;

        scratch.set(baseDir.x * mag, vy, baseDir.z * mag);
return  scratch.clone();   // ← return a COPY so no consumer can corrupt the shared vector
      };

      // Also publish the current prevailing direction (normalized) for
      // consumers that just want "which way is the wind blowing" (e.g.
      // orienting a flag, biasing cloud spawn). Updated each frame.
      Game.state.windDir = new T.Vector3(1, 0, 0);
    },

    update(dt) {
      clock += dt;
      // Keep windDir fresh for cheap consumers (sample at origin).
      if (Game.state.wind) {
        const w = Game.state.wind({ x: 0, z: 0 }, clock);
        const len = Math.hypot(w.x, w.z) || 1;
        Game.state.windDir.set(w.x / len, 0, w.z / len);
      }
    },

    resize() {},
  });
})();