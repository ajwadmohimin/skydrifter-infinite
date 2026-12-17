/* 50-rings.js (INFINITE variant) — seeded AMBIENT rings streamed per-chunk for
   the relaxation game. No score, no win, no fail: rings are scenery you
   discover and drift through. Flying through one fires a soft chime + burst
   (via onRingCollected) then the ring fades and quietly respawns after a
   delay, so there's always something gentle ahead. Deterministic per-chunk
   seeding (same hash2 family as the infinite terrain) → stable & revisitable.

   Load AFTER the infinite terrain (needs state.terrainHeight). Replaces the
   finite 50-rings.js in the infinite index — load only one.

   ── CAVEATS ──────────────────────────────────────────────────────────
   • NON-SCORING by design: no state.collected, no state.ringTotal, no
     g.end(true). Those belonged to the bounded win/lose game. Here rings are
     pure ambient discovery to suit the zen vibe.
   • Keeps g.emit('onRingCollected', pos) so existing particles/audio still
     react — just without any score side-effects.
   • Mirrors the terrain's chunk model with its OWN Map + chunk-crossing
     re-stream (modules talk only through state). ringRadius kept < terrain's
     (2 vs 3) so rings always sit over already-built ground.
   • Rings are seeded per-chunk: most chunks get none (chanceRing), a lucky
     few get a short seeded "trail" of a couple rings. Same chunk → same rings
     forever, so flying back finds them unchanged.
   • Pass-through rings RESPAWN after respawnDelay (they fade out, wait, fade
     back in) so an area you linger in keeps offering gentle targets. Fly far
     enough that the chunk unloads and it regenerates fresh anyway.
   • Shared geometry; per-ring cloned material only so each can fade its own
     opacity independently. Materials are disposed on chunk exit.
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'rings',

  // ── TUNING ──────────────────────────────────────────────────────────
  CONFIG: {
    chunk:        500,    // MUST match terrain's chunk size
    ringRadius:   2,      // < terrain ringRadius(3) so rings sit over built land

    chanceRing:   0.35,   // probability a chunk has ring(s) at all
    trailMin:     1,      // if a chunk has rings, min count
    trailMax:     3,      // ...and max (a short seeded trail)
    trailSpacing: 70,     // spacing between rings in a trail (world units)

    hoverMin:     70,     // ring altitude above ground, seeded range
    hoverMax:     200,

    passDist:     16,     // fly-through detection radius (matches finite feel)
    respawnDelay: 6,      // seconds a collected ring stays gone before returning
    fadeSpeed:    2.5,    // opacity fade in/out rate
  },
  // ────────────────────────────────────────────────────────────────────

  init(g) {
    const { THREE } = g;

    // same hash RNG family as the infinite terrain
    this._hash2 = (ix, iz, salt) => {
      let h = (ix * 374761393) ^ (iz * 668265263) ^ (salt * 2246822519);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    };

    // shared geometry (same look as finite rings) [4]
    this.geo = new THREE.TorusGeometry(14, 2.2, 10, 28);
    this._baseMat = new THREE.MeshStandardMaterial({
      color: 0xffd54f, emissive: 0x7a5c00, metalness: 0.4, roughness: 0.3,
      transparent: true, opacity: 1,
    });

    this.chunks = new Map();   // "cx,cz" → { meshes:[] }  (or null if empty)
    g.state.ringsCollected = 0;   // lifetime count of rings drifted through (no win/lose)
    this._all = [];            // flat list of all active ring meshes for update
    this._lastKey = null;
    this._t = 0;

    this._refresh(g, 0, 0);
  },

  _buildChunk(g, cx, cz) {
    const { THREE } = g;
    const C = this.CONFIG;
    const h = this._hash2;
    const th = g.state.terrainHeight;

    if (h(cx, cz, 55) >= C.chanceRing) return null;  // most chunks: no rings

    const count = C.trailMin + Math.floor(h(cx, cz, 551) * (C.trailMax - C.trailMin + 1));

    // seeded trail origin + heading within the chunk
    const ox = cx * C.chunk + h(cx, cz, 552) * C.chunk;
    const oz = cz * C.chunk + h(cx, cz, 553) * C.chunk;
    const ang = h(cx, cz, 554) * Math.PI * 2;
    const dx = Math.cos(ang), dz = Math.sin(ang);

    const meshes = [];
    for (let i = 0; i < count; i++) {
      const x = ox + dx * C.trailSpacing * i;
      const z = oz + dz * C.trailSpacing * i;
      const hover = C.hoverMin + h(cx, cz, 560 + i) * (C.hoverMax - C.hoverMin);

      const r = new THREE.Mesh(this.geo, this._baseMat.clone());
      r.position.set(x, th(x, z) + hover, z);
      r.rotation.set(h(cx, cz, 570 + i) * 0.4, ang + Math.PI / 2, 0);
      r.userData.state = 'idle';     // 'idle' | 'gone'
      r.userData.timer = 0;
      meshes.push(r);
      g.scene.add(r);
      this._all.push(r);
    }
    return { meshes };
  },

  _disposeChunk(g, entry) {
    for (const r of entry.meshes) {
      g.scene.remove(r);
      r.material.dispose();
      const i = this._all.indexOf(r);
      if (i !== -1) this._all.splice(i, 1);
    }
  },

  _refresh(g, ccx, ccz) {
    const r = this.CONFIG.ringRadius;

    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const cx = ccx + dx, cz = ccz + dz;
        const key = cx + ',' + cz;
        if (!this.chunks.has(key)) {
          this.chunks.set(key, this._buildChunk(g, cx, cz)); // may be null
        }
      }
    }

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
    const s = g.state;
    this._t += dt;

    // re-stream only on chunk crossing (cheap)
    const p = s.planePos;
    if (p) {
      const ccx = Math.floor(p.x / C.chunk);
      const ccz = Math.floor(p.z / C.chunk);
      const key = ccx + ',' + ccz;
      if (key !== this._lastKey) {
        this._lastKey = key;
        this._refresh(g, ccx, ccz);
      }
    }

    // animate + detect pass-through (no scoring)
    for (const r of this._all) {
      r.rotation.z += dt * 0.6;  // idle spin — looks alive [4]

      if (r.userData.state === 'gone') {
        // fade out, wait, then respawn (fade back in)
        r.userData.timer -= dt;
        r.material.opacity = Math.max(0, r.material.opacity - dt * C.fadeSpeed);
        if (r.material.opacity <= 0) r.visible = false;
        if (r.userData.timer <= 0) {
          r.userData.state = 'idle';
          r.visible = true;
        }
        continue;
      }

      // idle: fade back toward full, allow pass-through
      if (r.material.opacity < 1) {
        r.material.opacity = Math.min(1, r.material.opacity + dt * C.fadeSpeed);
      }

      if (!g.running || !p) continue;
      if (r.position.distanceTo(p) < C.passDist) {
        r.userData.state = 'gone';
        r.userData.timer = C.respawnDelay;
        g.emit('onRingCollected', r.position.clone());  // keep burst + chime [4]
      if (r.position.distanceTo(p) < C.passDist) {
        r.userData.state = 'gone';
        r.userData.timer = C.respawnDelay;
        g.state.ringsCollected++;                         // ← tally it
        g.emit('onRingCollected', r.position.clone());    // keep burst + chime
        }
      }
    }
  },
});