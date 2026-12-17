/* 91-godrays.js — fake volumetric light shafts that follow the sun.
   A camera-facing fan of soft additive planes that shimmer gently.
   Reads state.sunDir. Glows through the existing bloom module.

   ── CAVEATS (read before heavy tweaking) ─────────────────────────────
   • Billboarded fan, NOT true volumetrics → rays are NOT occluded by
     clouds/terrain; they always draw over the sky. Reads fine at altitude
     and low opacity. For real occlusion we'd move to a screen-space pass.
   • Additive blending + bloom compound brightness. If it blooms too hard,
     lower CONFIG.opacity / rayOpacity.min/max, or raise bloom's threshold.
   • Pause-aware for free (shimmer freezes via the core's paused flag).
   • INFINITE-WORLD: the fan is anchored at CONFIG.distance toward sunDir
     FROM THE CAMERA every frame (not from world origin), and re-reads
     state.sunDir each frame so it follows both the plane's travel and
     13-sundrift's drift. The old code positioned the group ONCE in init()
     at origin+sunDir*distance, which made the rays recede behind you as
     you flew far and froze their angle against the drifting sun.
   • minHeight is relative to the camera (camera.y + minHeight) so the rays
     stay "from up high" at any altitude. Drop the camera.y term if you
     want an absolute world ceiling instead.
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'godrays',

  // ── TUNING ──────────────────────────────────────────────────────────
  CONFIG: {
    rays:        9,          // number of shafts in the fan
    fanAngle:    0.09,       // radians between adjacent shafts (spread)
    shaftW:      90,         // shaft width  (PlaneGeometry)
    shaftH:      1400,       // shaft length (PlaneGeometry)
    opacity:     0.18,       // base material opacity (overall intensity)
    rayOpacity:  { min: 0.10, max: 0.22 }, // per-ray random base opacity
    shimmerSpeed: 0.8,       // how fast shafts pulse
    distance:    3000,       // how far toward the sun the fan sits
    minHeight:   600,        // keep the fan coming from up high (relative to camera)
    color:       'rgba(255,245,220,{a})', // warm sun tint; {a}=alpha slot
  },
  // ────────────────────────────────────────────────────────────────────

  init(g) {
    const { THREE } = g;
    const C = this.CONFIG;

    const tex = this._makeShaftTexture(THREE, C.color);

    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: C.opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });

    this.rays = [];
    for (let i = 0; i < C.rays; i++) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(C.shaftW, C.shaftH), mat.clone());
      plane.rotation.z = (i - (C.rays - 1) / 2) * C.fanAngle;
      plane.userData.phase = Math.random() * Math.PI * 2;
      plane.userData.baseOpacity =
        C.rayOpacity.min + Math.random() * (C.rayOpacity.max - C.rayOpacity.min);
      group.add(plane);
      this.rays.push(plane);
    }

    this.group = group;
    this._sunDir = new THREE.Vector3();   // scratch (no per-frame alloc)
    this._t = 0;
    g.scene.add(group);
    // NOTE: no longer positioned here — update() anchors it to the camera +
    // live sunDir every frame so it follows the plane AND the sun's drift.
  },

  update(g, dt) {
    const C = this.CONFIG;
    if (!this.group) return;

    // Live sun direction (follows 13-sundrift's drift); fallback if absent.
    if (g.state.sunDir) this._sunDir.copy(g.state.sunDir);
    else this._sunDir.set(0.5, 0.6, 0.3);
    this._sunDir.normalize();

    // Anchor the fan at CONFIG.distance toward the sun FROM THE CAMERA, not
    // world origin — so it travels with the plane and always reads as light
    // from the current sky. (See CAVEATS.)
    this.group.position.copy(this._sunDir).multiplyScalar(C.distance).add(g.camera.position);
    this.group.position.y = Math.max(this.group.position.y, g.camera.position.y + C.minHeight);

    // Billboard the whole fan to face the camera.
    this.group.quaternion.copy(g.camera.quaternion);

    // Gentle shimmer so rays feel alive.
    this._t += dt;
    for (const r of this.rays) {
      const s = 0.5 + 0.5 * Math.sin(this._t * C.shimmerSpeed + r.userData.phase);
      r.material.opacity = r.userData.baseOpacity * (0.6 + 0.4 * s);
    }
  },

  // Vertical gradient: bright near the sun end, fading to nothing.
  // `colorTpl` has an "{a}" placeholder we fill with alpha stops.
  _makeShaftTexture(THREE, colorTpl) {
    const col = (a) => colorTpl.replace('{a}', a);
    const w = 16, h = 256;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, col(0.9));
    grad.addColorStop(0.5, col(0.25));
    grad.addColorStop(1.0, col(0));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  },
});