// 18-hazelayers.js — Volumetric-feel haze bands at altitude
//
// ============================ CAVEATS ============================
// - This is FAKE volumetrics: a stack of big horizontal translucent
//   planes, NOT a raymarched medium. From far/above it reads as soft
//   layered haze; the illusion is weakest if you stare straight along
//   a single plane edge-on. We fight that with soft radial alpha +
//   depthWrite:false so layers blend instead of z-fighting.
// - DECOUPLING CONTRACT (project rule): this module NEVER touches
//   scene.fog. 16-haze.js owns fog DENSITY, 13-sundrift.js owns fog
//   COLOR. We only READ state.sunColor / state.sunDir to tint layers.
// - Layers are parented to a group that follows the plane on X/Z only
//   (not Y), so the deck feels world-fixed vertically but you never
//   run out of haze horizontally. Cheap "infinite" trick.
// - Additive-ish blend (NormalBlending w/ low alpha) chosen over
//   AdditiveBlending so layers don't blow out into white against the
//   already-bright golden sky. If you want glowier decks at dusk,
//   bump CONFIG.glowAtDusk.
// - Cost: PLANE_COUNT * one big transparent quad. Transparent
//   overdraw is the main cost; keep PLANE_COUNT low (<=6) on weak GPUs.
// =================================================================

(function () {
  const CONFIG = {
    planeCount:      5,      // number of haze bands
    lowAltitude:     18,     // y of the lowest band (world units)
    bandSpacing:     26,     // vertical gap between bands
    planeSize:       2600,   // width/depth of each quad (should exceed view haze)
    baseOpacity:     0.10,   // per-band alpha at its center
    opacityFalloff:  0.015,  // alpha reduction per band going up (higher = thinner tops)
    softEdge:        0.55,   // 0..1 radial fade start (lower = softer, more faded edges)
    tintStrength:    0.85,   // how much sun color tints the haze (0=white,1=full sun)
    glowAtDusk:      0.35,   // extra brightness added as sun gets low (0=off)
    followLerp:      0.08,   // how fast the deck re-centers on the plane X/Z
    verticalDrift:   0.6,    // gentle bob amplitude of the whole deck (units)
    driftSpeed:      0.08,   // bob speed
  };

  let group, layers = [], t = 0;
  const THREE = () => window.GameDeps.THREE;

  // Radial soft-edge alpha texture, generated once (no asset files).
  function makeSoftTexture() {
    const T = THREE();
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(
      size / 2, size / 2, size * CONFIG.softEdge * 0.5,
      size / 2, size / 2, size * 0.5
    );
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  Game.register({
    name: 'hazelayers',

    init() {
      const T = THREE();
      const tex = makeSoftTexture();
      group = new T.Group();

      for (let i = 0; i < CONFIG.planeCount; i++) {
        const mat = new T.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: Math.max(0, CONFIG.baseOpacity - i * CONFIG.opacityFalloff),
          depthWrite: false,          // let bands blend, don't z-fight
          blending: T.NormalBlending, // avoid white blowout on golden sky
          fog: false,                 // we manage our own look; scene fog stays off us
          side: T.DoubleSide,
        });
        const geo = new T.PlaneGeometry(CONFIG.planeSize, CONFIG.planeSize);
        const mesh = new T.Mesh(geo, mat);
        mesh.rotation.x = -Math.PI / 2;               // lay flat (horizontal)
        mesh.position.y = CONFIG.lowAltitude + i * CONFIG.bandSpacing;
        mesh.renderOrder = -5;                         // draw before most transparents
        group.add(mesh);
        layers.push({ mesh, baseY: mesh.position.y, baseOpacity: mat.opacity });
      }

            // Resolve scene robustly (match whatever core exposes).
      const scene = Game.state.scene || Game.scene || (Game.state.world && Game.state.world.scene);
      if (!scene) { console.warn('[hazelayers] no scene found on Game'); return; }
    },

    update(dt) {
      if (!group) return;
      t += dt;
      const T = THREE();
      const st = Game.state;

      // Follow plane horizontally only (infinite-deck illusion).
      if (st.planePos) {
        group.position.x += (st.planePos.x - group.position.x) * CONFIG.followLerp;
        group.position.z += (st.planePos.z - group.position.z) * CONFIG.followLerp;
      }

      // Whole deck gently bobs so it never feels like dead geometry.
      const bob = Math.sin(t * CONFIG.driftSpeed * Math.PI * 2) * CONFIG.verticalDrift;

      // Tint toward the live sun color; brighten a touch as sun lowers.
      const sun = st.sunColor ? st.sunColor : { r: 1, g: 1, b: 1 };
      // sunDir.y ~1 high noon, ~0 at horizon -> duskFactor rises near horizon
      const sunY = st.sunDir ? Math.max(0, st.sunDir.y) : 0.5;
      const duskFactor = 1 - Math.min(1, sunY * 1.4);
      const glow = 1 + duskFactor * CONFIG.glowAtDusk;

      for (const L of layers) {
        L.mesh.position.y = L.baseY + bob;
        const m = L.mesh.material.color;
        // lerp white -> sun color by tintStrength, then apply dusk glow
        m.setRGB(
          (1 - CONFIG.tintStrength + CONFIG.tintStrength * sun.r) * glow,
          (1 - CONFIG.tintStrength + CONFIG.tintStrength * sun.g) * glow,
          (1 - CONFIG.tintStrength + CONFIG.tintStrength * sun.b) * glow
        );
      }

      if (Game.state.wind) {
        const HAZE_WIND = 0.25;                  // decks drift slowly
        const w = Game.state.wind(group.position);
        group.position.x += w.x * HAZE_WIND * dt;
        group.position.z += w.z * HAZE_WIND * dt;
}
    },

    resize() {},
  });
})();