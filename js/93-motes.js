/* 93-motes.js — slow-drifting pollen/dust motes floating in the air around the
   camera. They catch light (additive) for a dreamy, sun-lit haze feel. The
   mote cloud follows the camera and wraps within a box, so a few hundred
   points give the impression of endless floating particles.

   ── CAVEATS ──────────────────────────────────────────────────────────
   • Motes track the CAMERA, not world-space — they re-wrap inside a box
     centered on the camera so you never fly "past" them all. This is the
     cheap trick that sells "endless air particles".
   • Additive blending + bloom makes them glow; if they're too bright/snowy,
     lower CONFIG.opacity or size, or reduce count.
   • Soft round sprite texture is procedural (no download) → stays portable.
   • Pause-aware for free (drift freezes via the core's paused flag).
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'motes',

  // ── TUNING ──────────────────────────────────────────────────────────
  CONFIG: {
    count:      400,     // number of motes (few hundred is plenty)
    boxSize:    260,     // half-size of the cube of air around the camera
    size:       2.2,     // mote point size
    opacity:    0.5,     // overall visibility (lower = subtler)
    color:      0xffe9c4,// warm, sunlit pollen tint
    driftSpeed: 6,       // base drift speed (world units/sec)
    swirl:      0.5,     // how much motes gently swirl vs. straight drift
    windGain:   2.0,
  },
  // ────────────────────────────────────────────────────────────────────

  init(g) {
    const { THREE } = g;
    const C = this.CONFIG;
    this.half = C.boxSize;

    const positions = new Float32Array(C.count * 3);
    this.vel = [];
    for (let i = 0; i < C.count; i++) {
      positions[i * 3 + 0] = (Math.random() - 0.5) * 2 * C.boxSize;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 2 * C.boxSize;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 2 * C.boxSize;
      // each mote drifts slowly in a slightly random direction
      this.vel.push(new THREE.Vector3(
        (Math.random() - 0.5),
        (Math.random() - 0.5) * 0.4,   // less vertical motion → floaty
        (Math.random() - 0.5)
      ).normalize().multiplyScalar(C.driftSpeed * (0.4 + Math.random() * 0.6)));
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      map: this._makeDotTexture(THREE),
      color: C.color,
      size: C.size,
      transparent: true,
      opacity: C.opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      fog: true,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;   // they surround the camera
    g.scene.add(this.points);

    this.positions = positions;
    this.geo = geo;
    this._swirl = C.swirl;
    this._t = 0;
    this._world = new THREE.Vector3(); // scratch: mote's true world position
  },

  update(g, dt) {
    const { THREE } = g;
    this._t += dt;
    const cam = g.camera.position;
    const half = this.half;
    const p = this.positions;

    // resolve the shared wind field (support both core styles); may be absent
    const windFn = g.wind || (g.state && g.state.wind) ||
               (window.Game && Game.state && Game.state.wind) || null;

    for (let i = 0; i < this.vel.length; i++) {
                const ix = i * 3;

            // gentle swirl: your original self-drift (keeps life even in dead calm)
            const sw = this._swirl;
            p[ix + 0] += (this.vel[i].x + Math.sin(this._t * 0.3  + i) * sw)       * dt;
            p[ix + 1] += (this.vel[i].y + Math.cos(this._t * 0.21 + i) * sw * 0.4) * dt;
            p[ix + 2] += (this.vel[i].z + Math.cos(this._t * 0.27 + i) * sw)       * dt;

            // NEW: advect with the shared wind, sampled at the mote's WORLD position
            if (windFn) {
                this._world.set(cam.x + p[ix], cam.y + p[ix + 1], cam.z + p[ix + 2]);
                const w = windFn(this._world, this._t); // reused scratch — read immediately
                p[ix + 0] += w.x * this.CONFIG.windGain * dt;
                p[ix + 1] += w.y * this.CONFIG.windGain * dt;
                p[ix + 2] += w.z * this.CONFIG.windGain * dt;
            }

            // wrap within the camera-centered box (unchanged)
            for (let a = 0; a < 3; a++) {
                if (p[ix + a] >  half) p[ix + a] -= half * 2;
                if (p[ix + a] < -half) p[ix + a] += half * 2;
            }
        }
    this.geo.attributes.position.needsUpdate = true;

    // Move the whole point cloud to sit centered on the camera.
    this.points.position.copy(cam);
  },

  // Soft round dot (radial alpha) so motes are feathery, not hard squares.
  _makeDotTexture(THREE) {
    const s = 64;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(s/2, s/2, 0, s/2, s/2, s/2);
    grad.addColorStop(0.0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.4, 'rgba(255,255,255,0.6)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  },
});