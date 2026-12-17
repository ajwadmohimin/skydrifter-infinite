/* 95-lensflare.js — a gentle, warm lens flare that appears when flying toward
   the sun. Built from soft camera-facing sprites placed along the screen-space
   line from the sun through screen center. Fades with how centered/visible the
   sun is. Reads state.sunDir and the camera.

   ── CAVEATS ──────────────────────────────────────────────────────────
   • Screen-space fake (sprites on a line), not physically-based. It fades out
     when the sun is behind the camera or near screen edges, so it won't glare
     when the sun's off-view. It does NOT ray-check terrain occlusion — a hill
     between you and the sun won't hide it (kept cheap); usually unnoticeable.
   • Sprites render ON TOP (depthTest:false) so flares always read over scene.
     They sit in a dedicated group positioned in front of the camera each frame.
   • Additive + bloom = bright. Keep CONFIG.intensity low; raise bloom threshold
     if it ever blooms too hard.
   • Pause-aware for free.
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'lensflare',

  // ── TUNING ──────────────────────────────────────────────────────────
  CONFIG: {
    intensity:   0.5,    // overall master opacity of the whole flare
    color:       0xffd9a0, // warm flare tint
    // Each element: pos = fraction along sun→center line (0=at sun, 1=center,
    //               2=opposite side), size = world-ish sprite scale, a = alpha.
    elements: [
      { pos: 0.0,  size: 120, a: 0.9 },  // main glow at the sun
      { pos: 0.0,  size: 60,  a: 1.0 },  // bright core
      { pos: 0.35, size: 24,  a: 0.35 }, // small ghost
      { pos: 0.6,  size: 40,  a: 0.3 },  // mid ghost
      { pos: 1.25, size: 70,  a: 0.25 }, // ghost past center
      { pos: 1.7,  size: 30,  a: 0.3 },  // far ghost
    ],
    distance:    50,     // how far in front of camera to place the flare plane
    fadeEdge:    0.35,   // how aggressively flare fades as sun nears screen edge
  },
  // ────────────────────────────────────────────────────────────────────

  init(g) {
    const { THREE } = g;
    const C = this.CONFIG;

    this.group = new THREE.Group();
    this.group.renderOrder = 999;       // draw late
    g.scene.add(this.group);

    const tex = this._makeFlareTexture(THREE);
    this.sprites = [];
    for (const el of C.elements) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: C.color,
        transparent: true,
        opacity: 0,
        depthTest: false,               // always on top
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.userData.el = el;
      this.group.add(sp);
      this.sprites.push(sp);
    }

    // scratch
    this._sunWorld = new THREE.Vector3();
    this._sunNDC = new THREE.Vector3();
    this._center = new THREE.Vector3(0, 0, 0);
    this._tmp = new THREE.Vector3();
    this._camDir = new THREE.Vector3();
  },

  update(g, dt) {
    const { THREE } = g;
    const C = this.CONFIG;
    if (!g.state.sunDir) return;

    // World-space sun position (far along sunDir).
    this._sunWorld.copy(g.state.sunDir).multiplyScalar(5000);

    // Is the sun in front of the camera at all?
    g.camera.getWorldDirection(this._camDir);
    this._tmp.copy(this._sunWorld).sub(g.camera.position).normalize();
    const facing = this._camDir.dot(this._tmp);   // 1 = looking right at sun

    // Project sun to normalized device coords (-1..1).
    this._sunNDC.copy(this._sunWorld).project(g.camera);
    const onScreen = facing > 0 &&
      Math.abs(this._sunNDC.x) < 1.2 && Math.abs(this._sunNDC.y) < 1.2;

    // Master visibility: strongest when sun is centered & in front.
    let vis = 0;
    if (onScreen) {
      const edge = Math.max(Math.abs(this._sunNDC.x), Math.abs(this._sunNDC.y));
      const edgeFade = THREE.MathUtils.clamp(1 - (edge - C.fadeEdge) / (1 - C.fadeEdge), 0, 1);
      vis = Math.pow(Math.max(0, facing), 2) * edgeFade;
    }

    // Position the flare group on a plane in front of the camera so sprites
    // live in view space; we place each sprite along the sun→center NDC line.
    // Convert NDC positions to a point at CONFIG.distance in front of camera.
    const place = (ndcX, ndcY, out) => {
      out.set(ndcX, ndcY, 0.5).unproject(g.camera);
      // pull it to a fixed distance in front of the camera for stable sizing
      out.sub(g.camera.position).normalize().multiplyScalar(C.distance).add(g.camera.position);
    };

    for (const sp of this.sprites) {
      const el = sp.userData.el;
      // interpolate along sun(ndc) → center(0,0): pos 0 = sun, 1 = center
      const nx = this._sunNDC.x * (1 - el.pos);
      const ny = this._sunNDC.y * (1 - el.pos);
      place(nx, ny, this._tmp);
      sp.position.copy(this._tmp);

      const s = el.size * (C.distance / 50);
      sp.scale.set(s, s, 1);
      sp.material.opacity = vis * el.a * C.intensity;
      sp.visible = sp.material.opacity > 0.003;
    }
  },

  // Soft radial flare dot with a subtle ring, procedural (no download).
  _makeFlareTexture(THREE) {
    const s = 128;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(s/2, s/2, 0, s/2, s/2, s/2);
    grad.addColorStop(0.0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.25, 'rgba(255,255,255,0.5)');
    grad.addColorStop(0.6, 'rgba(255,255,255,0.12)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  },
});