/* 90-clouds.js — drifting billboard clouds that surround the plane.
   Soft additive sprite puffs clustered into cloud "clumps", gently blown by
   the shared wind field and tinted by the sun. Reads state.wind, state.sunColor.

   ── CAVEATS (read before heavy tweaking) ─────────────────────────────
   • Billboard sprites, NOT volumetric → no self-shadowing, and they pop
     slightly if you fly straight up through one. Kept soft+additive so it
     reads as haze-cloud rather than solid geometry.
   • Wind is VISUAL ONLY (per project rule) — clouds drift, the plane is
     never pushed. Sensitivity ~0.9 (clouds lead the wind feel).
   • INFINITE-WORLD: the cloudfield is a BOX that FOLLOWS THE PLANE. Clouds
     spawn in [planePos ± spread/2] on X/Z and are WRAPPED back into that
     moving window each frame, so there are always clouds around you no
     matter how far you fly. The old version scattered once around world
     ORIGIN and wrapped against ±spread/2 from origin, so the whole field
     was left behind after flying a few thousand units (empty sky ahead).
   • Y is NOT wrapped to the plane — clouds keep their altitude band
     (yMin..yMax) in absolute world Y so they stay "up in the sky" even if
     you climb/dive. Only X/Z follow the plane.
   • Wrapping teleports a cloud by exactly `spread` on an axis, so a puff can
     pop in/out at the box edge. spread is large enough (+ fog) that this
     happens well out in the haze and isn't noticeable. Raise spread if you
     ever see edge-popping.
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'clouds',

  // ── TUNING ──────────────────────────────────────────────────────────
  CONFIG: {
    clumps:       22,       // number of cloud clumps
    puffsPerClump:{ min: 5, max: 9 }, // sprites per clump
    spread:       4200,     // X/Z size of the box that follows the plane
    yMin:         260,      // lowest cloud altitude (absolute world Y)
    yMax:         620,      // highest cloud altitude
    puffSize:     { min: 260, max: 520 }, // sprite size range
    clumpRadius:  260,      // how tightly puffs cluster within a clump
    opacity:      0.42,     // base sprite opacity
    windSensitivity: 0.9,   // how strongly wind drifts clouds (project convention)
    tintStrength: 0.6,      // 0..1 how much sunColor tints the clouds
    baseColor:    0xffffff, // cloud base color before sun tint
  },
  // ────────────────────────────────────────────────────────────────────

  init(g) {
    const { THREE } = g;
    const C = this.CONFIG;

    const tex = this._makePuffTexture(THREE);
    this.group = new THREE.Group();
    this.puffs = [];
    this._scratch = new THREE.Vector3();   // reused for wind sampling
    this._tint = new THREE.Color();

    // Center the initial scatter on the plane's current position (fallback 0).
    const p = g.state.planePos;
    const cx = p ? p.x : 0;
    const cz = p ? p.z : 0;
    const half = C.spread / 2;

    const rnd = (a, b) => a + Math.random() * (b - a);

    for (let i = 0; i < C.clumps; i++) {
      // clump center within the plane-centered box
      const baseX = cx + (Math.random() - 0.5) * C.spread;
      const baseZ = cz + (Math.random() - 0.5) * C.spread;
      const baseY = rnd(C.yMin, C.yMax);

      const n = Math.round(rnd(C.puffsPerClump.min, C.puffsPerClump.max));
      for (let j = 0; j < n; j++) {
        const mat = new THREE.SpriteMaterial({
          map: tex,
          transparent: true,
          opacity: C.opacity * rnd(0.6, 1.0),
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          color: C.baseColor,
          fog: true,
        });
        const s = new THREE.Sprite(mat);
        const size = rnd(C.puffSize.min, C.puffSize.max);
        s.scale.set(size, size * 0.6, 1);
        s.position.set(
          baseX + (Math.random() - 0.5) * C.clumpRadius,
          baseY + (Math.random() - 0.5) * C.clumpRadius * 0.4,
          baseZ + (Math.random() - 0.5) * C.clumpRadius
        );
        this.group.add(s);
        this.puffs.push(s);
      }
    }

    g.scene.add(this.group);
    this._half = half;
  },

  update(g, dt) {
    const C = this.CONFIG;
    if (!this.puffs) return;

    const p = g.state.planePos;
    const half = C.spread / 2;
    const t = g.clock ? g.clock.elapsedTime : (this._t = (this._t || 0) + dt);

    // Sun tint (optional; falls back to white if sundrift isn't publishing).
    let tinted = false;
    if (g.state.sunColor) {
      this._tint.set(C.baseColor).lerp(
        this._tint.clone ? g.state.sunColor : g.state.sunColor,
        C.tintStrength
      );
      tinted = true;
    }

    for (const s of this.puffs) {
      // Wind drift (visual only). COPY the scratch result — never stash ref.
      if (g.state.wind) {
        const w = g.state.wind(s.position, t);  // reused scratch Vector3
        s.position.x += w.x * C.windSensitivity * dt;
        s.position.z += w.z * C.windSensitivity * dt;
        s.position.y += w.y * C.windSensitivity * dt;
      }

      // Keep clouds in their altitude band (soft clamp, no wrap on Y).
      if (s.position.y < C.yMin) s.position.y = C.yMin;
      else if (s.position.y > C.yMax) s.position.y = C.yMax;

      // Wrap X/Z into the box that FOLLOWS THE PLANE.
      if (p) {
        let dx = s.position.x - p.x;
        if (dx >  half) s.position.x -= C.spread;
        else if (dx < -half) s.position.x += C.spread;

        let dz = s.position.z - p.z;
        if (dz >  half) s.position.z -= C.spread;
        else if (dz < -half) s.position.z += C.spread;
      }

      if (tinted) s.material.color.copy(this._tint);
    }
  },

  // Soft radial puff: bright core → transparent edge.
  _makePuffTexture(THREE) {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2);
    g.addColorStop(0.0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.0, 'rgba(255,255,255,0.45)');
    g.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  },
});