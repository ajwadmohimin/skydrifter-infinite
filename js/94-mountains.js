/* 94-mountains.js — a ring of distant mountain-range silhouettes far beyond the
   play area, to give the world a sense of vastness. Each "range" is a flat
   jagged strip (a procedurally-generated mountain profile) standing on the
   horizon, tinted to blend into the haze. Several overlapping rings at
   different distances create depth.

   ── CAVEATS ──────────────────────────────────────────────────────────
   • These are flat cards arranged in a ring, NOT real 3D terrain. They always
     sit far out and are meant to be seen from the play area center, so don't
     fly out to them — the wrap-around world keeps you central anyway.
   • They DON'T cast shadows or reflect in water (intentional — they're
     backdrop). Color is tinted toward the fog so they melt into the horizon.
   • fog:true lets the haze module fade them; if haze is very thick they may
     vanish — raise their height or lower haze density.
   • Static backdrop → no per-frame update needed (pause-irrelevant).
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'mountains',

  // ── TUNING ──────────────────────────────────────────────────────────
  CONFIG: {
    rings: [
      // distance from center, peak height, base color, segments, jaggedness
      { dist: 2600, height: 420, color: 0x6a5a6e, segs: 64, jag: 0.55, y: -20 },
      { dist: 2200, height: 320, color: 0x5a4e63, segs: 56, jag: 0.6,  y: -10 },
      { dist: 1800, height: 240, color: 0x4e4458, segs: 48, jag: 0.65, y: 0  },
    ],
    opacity:   0.95,   // silhouette opacity (fog still fades them with distance)
  },
  // ────────────────────────────────────────────────────────────────────

  init(g) {
    const { THREE } = g;
    const C = this.CONFIG;

    this.group = new THREE.Group();

    for (const r of C.rings) {
      const geo = this._makeRangeGeometry(THREE, r.dist, r.height, r.segs, r.jag);
      const mat = new THREE.MeshBasicMaterial({
        color: r.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: C.opacity,
        depthWrite: false,
        fog: true,          // let the haze blend them into the horizon
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = r.y;
      this.group.add(mesh);
    }

    g.scene.add(this.group);
  },

  // Build a closed cylindrical "curtain" whose TOP edge is a jagged mountain
  // profile and whose BOTTOM edge sits at y=0. Rendered as a triangle strip ring.
  _makeRangeGeometry(THREE, radius, height, segs, jag) {
    const verts = [];
    const idx = [];

    // Generate a repeating but varied height profile around the ring.
    const profile = [];
    for (let i = 0; i <= segs; i++) {
      // layered noise-ish profile from sines at different frequencies
      const a = (i / segs) * Math.PI * 2;
      const h =
          0.55
        + 0.25 * Math.sin(a * 3.0 + 0.5)
        + 0.15 * Math.sin(a * 7.0 + 1.3)
        + 0.10 * Math.sin(a * 13.0 + 2.1);
      // add a little randomness for jaggedness
      const j = 1 + (Math.random() - 0.5) * jag;
      profile.push(Math.max(0.12, h * j));
    }

    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      const peak = height * profile[i];
      // bottom vertex (y=0), top vertex (y=peak)
      verts.push(x, 0, z);
      verts.push(x, peak, z);
    }

    // Build triangles between consecutive bottom/top pairs.
    for (let i = 0; i < segs; i++) {
      const b0 = i * 2, t0 = i * 2 + 1;
      const b1 = (i + 1) * 2, t1 = (i + 1) * 2 + 1;
      idx.push(b0, t0, t1);
      idx.push(b0, t1, b1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  },
});