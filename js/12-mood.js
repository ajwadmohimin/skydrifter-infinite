/* 12-mood.js — applies a GOLDEN-HOUR palette by retuning the lighting, sky,
   fog and renderer set up by 10-lighting.js / 11-sky.js.
   Must load AFTER lighting+sky, and BEFORE modules that read state.sunDir
   at init (water, god rays) so they inherit the warm low sun.

   ── CAVEATS ──────────────────────────────────────────────────────────
   • This overwrites values other modules set — it's intentional "theming".
     If you later add more sun-dependent modules, keep them AFTER this file.
   • It nudges renderer exposure for a warm filmic look; if the scene gets
     too bright with bloom, lower CONFIG.exposure or bloom strength.
   • Purely visual — no gameplay impact. Pause-agnostic (runs once at init).
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'mood',

  // ── TUNING ──────────────────────────────────────────────────────────
  CONFIG: {
    // Low sun near the horizon = long warm light. x/z aim it, y low = sunset.
    sunDir:        { x: 0.75, y: 0.16, z: 0.35 },
    sunColor:      0xffb867,   // warm amber sunlight
    sunIntensity:  1.5,
    hemiSky:       0xffd9a0,   // warm "sky" fill from above
    hemiGround:    0x4a3b2a,   // warm earthy bounce from below
    hemiIntensity: 0.7,

    // Sky shader (atmospheric scattering) tuned for sunset glow.
    turbidity:     5,         // haze — higher = thicker, warmer horizon
    rayleigh:      2.8,        // more scattering = richer orange/red sky
    mieCoefficient:0.002,
    mieDirectionalG:0.82,      // forward glow around the sun

    // Fog retinted to the warm horizon so distance fades into the glow.
    fogColor:      0xe8b887,
    fogDensity:    0.0006,

    exposure:      0.7,       // renderer tone-mapping exposure (warm filmic)
  },
  // ────────────────────────────────────────────────────────────────────

  init(g) {
    const { THREE } = g;
    const C = this.CONFIG;

    // New warm, low sun direction — the single source other modules read.
    const dir = new THREE.Vector3(C.sunDir.x, C.sunDir.y, C.sunDir.z).normalize();
    g.state.sunDir = dir;

    // --- Retune the directional sun from 10-lighting.js ---
    const sun = g.state.sun;
    if (sun) {
      sun.color.setHex(C.sunColor);
      sun.intensity = C.sunIntensity;
      // move the actual light to match the new direction (keep it far)
      sun.position.copy(dir).multiplyScalar(800);
    }

    // --- Retune hemisphere fill (warm sky over earthy ground) ---
    // 10-lighting added a HemisphereLight; find it and rewarm it.
    g.scene.traverse((o) => {
      if (o.isHemisphereLight) {
        o.color.setHex(C.hemiSky);
        o.groundColor.setHex(C.hemiGround);
        o.intensity = C.hemiIntensity;
      }
    });

    // --- Retune the Sky shader from 11-sky.js ---
    const sky = g.state.sky;
    if (sky) {
      const u = sky.material.uniforms;
      u.turbidity.value       = C.turbidity;
      u.rayleigh.value        = C.rayleigh;
      u.mieCoefficient.value  = C.mieCoefficient;
      u.mieDirectionalG.value = C.mieDirectionalG;
      u.sunPosition.value.copy(dir);   // move visible sun to the warm low angle
    }

    // --- Warm fog ---
    g.scene.fog = new THREE.FogExp2(C.fogColor, C.fogDensity);

    // --- Warmer filmic exposure ---
    g.renderer.toneMappingExposure = C.exposure;
  },
});