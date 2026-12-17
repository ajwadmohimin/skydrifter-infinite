/* 21-scatter-infinite.js — rare seeded LANDMARKS streamed with the infinite
   terrain for that "oh, what's that?" feeling while drifting. Reuses the exact
   per-chunk deterministic hash seeding from the infinite terrain so every
   landmark is stable and revisitable with zero storage. Landmarks are RARE by
   design — most chunks have nothing — so each sighting feels like a discovery.

   Load AFTER the infinite terrain (needs state.terrainHeight + worldSize=Infinity).

   ── CAVEATS ──────────────────────────────────────────────────────────
   • Mirrors the terrain's chunk model with its OWN Map + chunk-crossing
     re-stream (modules talk only through state, never each other's locals).
     Its ringRadius is set one SMALLER than terrain's (2 vs 3) so ground-sitting
     landmarks always land on already-built terrain.
   • DETERMINISTIC: each chunk rolls a seeded RNG from (cx,cz). Same chunk →
     same landmark (or none), forever. Fly away and back → unchanged.
   • Ground landmarks sit on state.terrainHeight; floating islands & balloons
     deliberately hover at a seeded altitude and gently bob in update().
   • Everything is cheap primitive geometry + shared materials to match the
     low-poly look. Only the handful of landmark meshes are per-chunk; their
     groups are removed on chunk exit (geometry is shared, so not disposed).
   • Landmarks reject spots carved below underwaterReject so nothing spawns
     inside a seeded lake.
   • Rarity lives in CONFIG (chance*). Keep them low — this is seasoning.
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'scatter',

  // ── TUNING ──────────────────────────────────────────────────────────
  CONFIG: {
    chunk:       500,    // MUST match terrain's chunk size
    ringRadius:  2,      // < terrain ringRadius(3) so landmarks sit on built land

    // per-chunk probabilities (rare! most chunks get nothing)
    chanceRockArch:       0.08,  // stone arch on a hill
    chanceStandingStones: 0.05,  // small ring of monoliths
    chanceFloatingIsland: 0.0,  // rare hovering grassy island
    chanceBalloon:        0.015, // very rare drifting hot-air balloon

    islandHoverMin: 180, islandHoverMax: 360, // seeded hover altitude ranges
    balloonHoverMin: 220, balloonHoverMax: 420,

    bobAmp:   4,     // vertical bob amplitude for floaters
    bobSpeed: 0.4,   // bob speed

    underwaterReject: -12, // reject spots whose ground is below this (in a lake)
  },
  // ────────────────────────────────────────────────────────────────────

  init(g) {
    const { THREE } = g;

    // same hash RNG family as the terrain module (independent copy)
    this._hash2 = (ix, iz, salt) => {
      let h = (ix * 374761393) ^ (iz * 668265263) ^ (salt * 2246822519);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    };

    // shared materials & geometries (reused across all landmarks)
    this.M = {
      stone:        new THREE.MeshStandardMaterial({ color: 0x8a8577, flatShading: true }),
      grass:        new THREE.MeshStandardMaterial({ color: 0x4f8f3a, flatShading: true }),
      rock:         new THREE.MeshStandardMaterial({ color: 0x6b6458, flatShading: true }),
      balloonCloth: new THREE.MeshStandardMaterial({ color: 0xd8623a, flatShading: true }),
      basket:       new THREE.MeshStandardMaterial({ color: 0x5a3b1e, flatShading: true }),
    };
    this.G = {
      monolith:   new THREE.BoxGeometry(6, 26, 4),
      archLeg:    new THREE.BoxGeometry(8, 34, 8),
      archTop:    new THREE.BoxGeometry(40, 8, 8),
      islandCap:  new THREE.ConeGeometry(60, 30, 7),  // grassy top
      islandBase: new THREE.ConeGeometry(50, 70, 7),  // rocky underside (inverted)
      balloon:    new THREE.SphereGeometry(30, 16, 12),
      basket:     new THREE.BoxGeometry(14, 14, 14),
    };

    this.chunks = new Map();   // "cx,cz" → { group, floaters:[] }
    this._lastKey = null;
    this._floaters = [];       // all active floaters for bob animation
    this._t = 0;

    this._refresh(g, 0, 0);
  },

  // pick a ground spot inside the chunk that isn't underwater; returns {x,z,y} or null
  _groundSpot(g, cx, cz, salt) {
    const C = this.CONFIG;
    const th = g.state.terrainHeight;
    const x = cx * C.chunk + this._hash2(cx, cz, salt)     * C.chunk;
    const z = cz * C.chunk + this._hash2(cx, cz, salt + 1) * C.chunk;
    const y = th(x, z);
    if (y < C.underwaterReject) return null;   // in a lake → skip
    return { x, z, y };
  },

  _buildChunk(g, cx, cz) {
    const { THREE } = g;
    const C = this.CONFIG;
    const h = this._hash2;
    const th = g.state.terrainHeight;
    const group = new THREE.Group();
    const floaters = [];
    let built = false;

    // ---- rock arch ----
    if (h(cx, cz, 11) < C.chanceRockArch) {
      const spot = this._groundSpot(g, cx, cz, 110);
      if (spot) {
        const arch = new THREE.Group();
        const legL = new THREE.Mesh(this.G.archLeg, this.M.rock);
        const legR = new THREE.Mesh(this.G.archLeg, this.M.rock);
        const top  = new THREE.Mesh(this.G.archTop, this.M.rock);
        legL.position.set(-16, 17, 0);
        legR.position.set( 16, 17, 0);
        top.position.set(0, 36, 0);
        arch.add(legL, legR, top);
        arch.position.set(spot.x, spot.y, spot.z);
        arch.rotation.y = h(cx, cz, 111) * Math.PI * 2;
        arch.traverse(o => { if (o.isMesh) o.castShadow = true; });
        group.add(arch);
        built = true;
      }
    }

    // ---- standing stones (ring of monoliths) ----
    if (h(cx, cz, 22) < C.chanceStandingStones) {
      const spot = this._groundSpot(g, cx, cz, 220);
      if (spot) {
        const ring = new THREE.Group();
        const count = 5 + Math.floor(h(cx, cz, 221) * 4); // 5–8 stones
        const r = 26;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2;
          const sx = Math.cos(a) * r, sz = Math.sin(a) * r;
          const m = new THREE.Mesh(this.G.monolith, this.M.stone);
          // sit each stone on its own local ground height
          const gy = th(spot.x + sx, spot.z + sz);
          m.position.set(sx, gy - spot.y + 13, sz);
          m.rotation.y = a;
          m.castShadow = true;
          ring.add(m);
        }
        ring.position.set(spot.x, spot.y, spot.z);
        group.add(ring);
        built = true;
      }
    }

    // ---- floating island (rare, hovers + bobs) ----
    if (h(cx, cz, 33) < C.chanceFloatingIsland) {
      const x = cx * C.chunk + h(cx, cz, 330) * C.chunk;
      const z = cz * C.chunk + h(cx, cz, 331) * C.chunk;
      const hover = C.islandHoverMin + h(cx, cz, 332) * (C.islandHoverMax - C.islandHoverMin);
      const isle = new THREE.Group();
      const cap  = new THREE.Mesh(this.G.islandCap, this.M.grass);
      const base = new THREE.Mesh(this.G.islandBase, this.M.rock);
      cap.position.y = 15;
      base.position.y = -20; base.rotation.x = Math.PI; // point downward
      isle.add(cap, base);
      isle.position.set(x, th(x, z) + hover, z);
      isle.traverse(o => { if (o.isMesh) o.castShadow = true; });
      isle.userData.bobBase = isle.position.y;
      isle.userData.bobPhase = h(cx, cz, 333) * Math.PI * 2;
      group.add(isle);
      floaters.push(isle);
      built = true;
    }

    // ---- drifting balloon (very rare, hovers + bobs) ----
    if (h(cx, cz, 44) < C.chanceBalloon) {
      const x = cx * C.chunk + h(cx, cz, 440) * C.chunk;
      const z = cz * C.chunk + h(cx, cz, 441) * C.chunk;
      const hover = C.balloonHoverMin + h(cx, cz, 442) * (C.balloonHoverMax - C.balloonHoverMin);
      const b = new THREE.Group();
      const cloth  = new THREE.Mesh(this.G.balloon, this.M.balloonCloth);
      const basket = new THREE.Mesh(this.G.basket, this.M.basket);
      cloth.position.y = 24; cloth.scale.y = 1.25;
      basket.position.y = -14; basket.scale.setScalar(0.5);
      b.add(cloth, basket);
      b.position.set(x, th(x, z) + hover, z);
      b.traverse(o => { if (o.isMesh) o.castShadow = true; });
      b.userData.bobBase = b.position.y;
      b.userData.bobPhase = h(cx, cz, 443) * Math.PI * 2;
      group.add(b);
      floaters.push(b);
      built = true;
    }

    if (!built) return null;        // most chunks: nothing → don't add empty group
    g.scene.add(group);
    const entry = { group, floaters };
    for (const f of floaters) this._floaters.push(f);
    return entry;
  },

  _disposeChunk(g, entry) {
    g.scene.remove(entry.group);
    // geometry & materials are shared → do NOT dispose them.
    // just drop this chunk's floaters from the animation list
    for (const f of entry.floaters) {
      const i = this._floaters.indexOf(f);
      if (i !== -1) this._floaters.splice(i, 1);
    }
  },

   _refresh(g, ccx, ccz) {
    const r = this.CONFIG.ringRadius;

    // add missing chunks in the ring
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const cx = ccx + dx, cz = ccz + dz;
        const key = cx + ',' + cz;
        if (!this.chunks.has(key)) {
          const entry = this._buildChunk(g, cx, cz);
          // store even when null so we don't re-roll empty chunks every crossing
          this.chunks.set(key, entry);
        }
      }
    }

    // remove chunks outside the ring
    for (const [key, entry] of this.chunks) {
      const [cx, cz] = key.split(',').map(Number);
      if (Math.abs(cx - ccx) > r || Math.abs(cz - ccz) > r) {
        if (entry) this._disposeChunk(g, entry);   // entry may be null (empty chunk)
        this.chunks.delete(key);
      }
    }
  },

  update(g, dt) {
    const C = this.CONFIG;
    const p = g.state.planePos;
    if (!p) return;
    this._t += dt;

    // which chunk is the plane over? (re-stream only on chunk crossing)
    const ccx = Math.floor(p.x / C.chunk);
    const ccz = Math.floor(p.z / C.chunk);
    const key = ccx + ',' + ccz;
    if (key !== this._lastKey) {
      this._lastKey = key;
      this._refresh(g, ccx, ccz);
    }

    // gently bob + slowly spin all active floaters (islands, balloons)
    for (const f of this._floaters) {
      f.position.y = f.userData.bobBase
        + Math.sin(this._t * C.bobSpeed + f.userData.bobPhase) * C.bobAmp;
      f.rotation.y += dt * 0.05;   // slow, dreamy turn
    }
  },
});