/* 92-birds.js (INFINITE variant) — deterministic per-chunk flocks of flapping
   birds. Each bird is a tiny 2-triangle "V" whose wings flap. Flocks are
   SEEDED from chunk coords (same hash RNG as terrain/rings via state.lakeHash),
   so a region ALWAYS has the same flocks on revisit — "fly away and back →
   same birds". Reads state.chunkSize, state.lakeHash, state.terrainHeight,
   state.planePos, and (optionally) state.sunColor.

   ── CAVEATS ──────────────────────────────────────────────────────────
   • INFINITE-WORLD: the finite version scattered a FIXED set of flocks once
     across rnd(-worldSize*0.4, worldSize*0.4). With worldSize = Infinity that
     produced NaN flock centers and the world-wrap never fired, so birds broke.
     This version streams flocks PER CHUNK around the plane (like 50-rings.js)
     and seeds every property from (cx,cz), so each area is unique AND stable.
   • Derives shared facts from state, never hard-coded: chunk size from
     state.chunkSize (fallback CONFIG.chunk), RNG from state.lakeHash (fallback
     to the same inline hash), ground height from state.terrainHeight so flocks
     hug the land, sun tint from state.sunColor (fallback CONFIG.color — note
     13-sundrift currently publishes sunDir but NOT sunColor, so the fallback
     is the normal path until sundrift publishes a color).
   • Most chunks have NO birds (chanceFlock); a lucky chunk gets ONE flock.
     Keeps the sky calm and birds a pleasant occasional discovery.
   • Each flock's circle center is pinned to its chunk (no cross-chunk drift,
     so no bookkeeping between chunks). Flocks still circle + flap; the seed
     gives each its own radius / speed / direction / size / altitude.
   • ringRadius here is a VIEW radius in CHUNKS (not terrain's). Keep modest —
     birds are small and hidden by haze, so a big ring is wasted work. It is
     kept < terrain's ringRadius(3) so flocks always sit over built ground.
   • Shared wing geometry + ONE shared material across all birds. Meshes are
     removed on chunk exit; the shared geo/material are NOT disposed (reused).
   • Pause-aware for free (motion freezes via the core's paused flag).
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'birds',

  // ── TUNING ──────────────────────────────────────────────────────────
  CONFIG: {
    chunk:       500,      // FALLBACK only; real value read from state.chunkSize
    ringRadius:  2,        // chunks each side of the plane that can hold flocks

    chanceFlock: 0.18,     // probability a chunk contains a flock at all
    perFlock:    { min: 4, max: 9 },     // birds per flock (seeded)
    color:       0x222a33, // silhouette color (fallback when no sunColor)
    size:        6,        // wing length (world units)

    hoverMin:    120,      // flock height ABOVE local ground (seeded range)
    hoverMax:    320,
    circleR:     { min: 120, max: 300 }, // radius each flock circles
    circleSpeed: { min: 0.15, max: 0.35 }, // radians/sec around the circle
    flapSpeed:   { min: 6, max: 10 },    // wing-flap rate
    flapAmount:  0.6,      // max wing raise angle (radians)
    spread:      70,       // how spread out birds are within a flock

    tintStrength: 0.5,     // how much sunColor tints the birds (if published)
  },
  // ────────────────────────────────────────────────────────────────────

  init(g) {
    const { THREE } = g;
    const C = this.CONFIG;

    // Shared facts from state (fallbacks keep it standalone-safe).
    this._chunk = g.state.chunkSize || C.chunk;
    this._hash2 = g.state.lakeHash || ((ix, iz, salt) => {
      let h = (ix * 374761393) ^ (iz * 668265263) ^ (salt * 2246822519);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    });

    // ONE shared material + wing geo for every bird.
    this._mat = new THREE.MeshBasicMaterial({ color: C.color, side: THREE.DoubleSide, fog: true });
    this._baseColor = new THREE.Color(C.color);
    this._tint = new THREE.Color();
    this._wingGeo = this._makeWingGeo(THREE, C.size);

    this.chunks = new Map();   // "cx,cz" → { flock } | null
    this._flocks = [];         // flat list of active flocks for update
    this._lastKey = null;
    this._t = 0;

    // seed the initial ring around the plane's start chunk
    const p = g.state.planePos;
    const ccx = p ? Math.floor(p.x / this._chunk) : 0;
    const ccz = p ? Math.floor(p.z / this._chunk) : 0;
    this._refresh(g, ccx, ccz);
  },

  // map a [0,1) roll into [a,b)
  _roll(r, a, b) { return a + r * (b - a); },

  // build the (possibly empty) flock for one chunk, fully seeded from (cx,cz)
  _buildChunk(g, cx, cz) {
    const { THREE } = g;
    const C = this.CONFIG;
    const h = this._hash2;
    const chunk = this._chunk;
    const th = g.state.terrainHeight;

    if (h(cx, cz, 88) >= C.chanceFlock) return null;   // most chunks: no birds

    // flock circle center pinned inside this chunk; altitude = ground + hover
    const centerX = cx * chunk + h(cx, cz, 881) * chunk;
    const centerZ = cz * chunk + h(cx, cz, 882) * chunk;
    const hover   = this._roll(h(cx, cz, 883), C.hoverMin, C.hoverMax);
    const centerY = (th ? th(centerX, centerZ) : 0) + hover;

    const flock = {
      center: new THREE.Vector3(centerX, centerY, centerZ),
      radius: this._roll(h(cx, cz, 884), C.circleR.min, C.circleR.max),
      speed:  this._roll(h(cx, cz, 885), C.circleSpeed.min, C.circleSpeed.max)
              * (h(cx, cz, 886) < 0.5 ? 1 : -1),
      angle:  h(cx, cz, 887) * Math.PI * 2,
      members: [],
    };

    const n = C.perFlock.min
      + Math.floor(h(cx, cz, 888) * (C.perFlock.max - C.perFlock.min + 1));

    for (let i = 0; i < n; i++) {
      const bird = new THREE.Group();
      const left  = new THREE.Mesh(this._wingGeo, this._mat);
      const right = new THREE.Mesh(this._wingGeo, this._mat);
      right.scale.x = -1;                 // mirror for the other wing
      bird.add(left, right);
      bird.userData.left = left;
      bird.userData.right = right;
      bird.userData.flapSpeed = this._roll(h(cx, cz, 900 + i), C.flapSpeed.min, C.flapSpeed.max);
      bird.userData.flapPhase = h(cx, cz, 950 + i) * Math.PI * 2;
      bird.userData.offset = new THREE.Vector3(
        this._roll(h(cx, cz, 1000 + i), -C.spread, C.spread),
        this._roll(h(cx, cz, 1050 + i), -C.spread * 0.4, C.spread * 0.4),
        this._roll(h(cx, cz, 1100 + i), -C.spread, C.spread)
      );
      g.scene.add(bird);
      flock.members.push(bird);
    }

    return { flock };
  },

  _disposeChunk(g, entry) {
    for (const bird of entry.flock.members) g.scene.remove(bird);
    // shared wing geo + material are reused — do NOT dispose here
    const i = this._flocks.indexOf(entry.flock);
    if (i !== -1) this._flocks.splice(i, 1);
  },

  _refresh(g, ccx, ccz) {
    const r = this.CONFIG.ringRadius;

    // add missing chunks in the ring
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const cx = ccx + dx, cz = ccz + dz;
        const key = cx + ',' + cz;
        if (!this.chunks.has(key)) {
          const entry = this._buildChunk(g, cx, cz);   // may be null
          this.chunks.set(key, entry);
          if (entry) this._flocks.push(entry.flock);
        }
      }
    }

    // drop chunks outside the ring
    for (const [key, entry] of this.chunks) {
      const [cx, cz] = key.split(',').map(Number);
      if (Math.abs(cx - ccx) > r || Math.abs(cz - ccz) > r) {
        if (entry) this._disposeChunk(g, entry);
        this.chunks.delete(key);
      }
    }
  },

    update(g, dt) {
    const C = this.CONFIG;
    const chunk = this._chunk;
    this._t += dt;

    // re-stream only on chunk crossing (cheap — most frames do nothing)
    const p = g.state.planePos;
    if (p) {
      const ccx = Math.floor(p.x / chunk);
      const ccz = Math.floor(p.z / chunk);
      const key = ccx + ',' + ccz;
      if (key !== this._lastKey) {
        this._lastKey = key;
        this._refresh(g, ccx, ccz);
      }
    }

    // Optional sun tint (13-sundrift publishes sunDir but NOT sunColor [9],
    // so the fallback color is the normal path until/unless sundrift adds it).
    let tinted = false;
    if (g.state.sunColor) {
      this._tint.copy(this._baseColor).lerp(g.state.sunColor, C.tintStrength);
      this._mat.color.copy(this._tint);
      tinted = true;
    }

    // animate every active flock (circle + flap)
    const t = this._t;
    for (const flock of this._flocks) {
      flock.angle += flock.speed * dt;

      // leader point on the circle (center is pinned to its chunk)
      const cx = flock.center.x + Math.cos(flock.angle) * flock.radius;
      const cz = flock.center.z + Math.sin(flock.angle) * flock.radius;
      // heading = tangent to the circle, so birds face where they fly
      const heading = flock.angle + Math.PI / 2 * Math.sign(flock.speed || 1);

      for (const bird of flock.members) {
        const o = bird.userData.offset;
        bird.position.set(cx + o.x, flock.center.y + o.y, cz + o.z);
        bird.rotation.y = -heading;

        // flap both wings
        const flap = Math.sin(t * bird.userData.flapSpeed + bird.userData.flapPhase) * C.flapAmount;
        bird.userData.left.rotation.x  =  flap;
        bird.userData.right.rotation.x = -flap;  // mirrored wing flaps opposite sign
      }
    }
  },

  // A single wing triangle pivoted at the body origin (so rotation.x = flap).
  _makeWingGeo(THREE, size) {
    const geo = new THREE.BufferGeometry();
    // body center (0,0,0) → wing tip (size,0,-size*0.4) → trailing (0,0,-size*0.6)
    const v = new Float32Array([
      0, 0, 0,
      size, 0, -size * 0.4,
      0, 0, -size * 0.6,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(v, 3));
    geo.computeVertexNormals();
    return geo;
  },
});