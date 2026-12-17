/* 20-terrain-infinite.js — INFINITE chunk-streamed terrain for the relaxation
   game. Reuses the finite game's hill math (baseHills) and smoothstep lake
   carve, but generalizes ONE fixed lake into seeded lakes that can appear in
   any chunk region. Streams a ring of chunk meshes around the plane; discards
   ones left behind. Everything spawned is DETERMINISTIC from chunk coords, so
   the world is stable and revisitable with zero storage.

   Publishes the SAME contract as 20-terrain.js so the rest of the game is
   unchanged: state.terrainHeight(x,z), state.worldSize (= Infinity here).
   NOTE: load EITHER 20-terrain.js OR this file — never both (both publish
   state.terrainHeight). This is the finite/infinite switch.

   ── CAVEATS ──────────────────────────────────────────────────────────
   • terrainHeight(x,z) stays a PURE function of world coords, so flight's
     soft floor + object placement work untouched. It just now asks "does
     the region around (x,z) contain a seeded lake?" and carves if so.
   • Seeded lakes use ONE candidate lake per "lake cell" (a coarse grid,
     lakeCellSize). A cell rolls a seeded coin; on success it places a lake
     at a jittered position with a seeded radius. terrainHeight checks the
     few nearby lake cells and carves using your smoothstep shore blend.
   • v1 WATER is a simple flat-color disc per lake (NOT reflective). The
     finite game's 81-water.js is a single fixed mesh and is NOT loaded here.
     Reflective water for infinite lakes is a v2 upgrade.
   • Generation cost: building a chunk mesh (SEG×SEG verts) + its trees +
     any lake discs happens when you cross into new territory. Keep CHUNK
     small-ish and rely on fog/haze to hide the ring edge. If you see hitches,
     lower chunkSeg or ringRadius.
   • Trees/lakes per chunk are seeded from (cx,cz) via a tiny hash RNG, so a
     chunk ALWAYS regenerates identically. Fly away and back → same world.
   • No fixed landmark lake here (that belongs to the handcrafted finite
     world). worldSize = Infinity; flight must not wrap (use 40-flight-infinite).
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'terrain',   // same name/contract as finite terrain — only load one

  // ── TUNING ──────────────────────────────────────────────────────────
  CONFIG: {
    chunk:        500,    // chunk edge length (world units)
    chunkSeg:     42,     // mesh segments per chunk (detail; matches ~256/3000*500)
    ringRadius:   5,      // chunks kept each side of the plane (3 → 7×7 grid)
    groundColor:  0x4f8f3a,

    treesPerChunk: 10,    // avg scattered trees per chunk
    treeSkipLake:  40,    // keep trees this far outside a lake edge

    lakeCellSize:  3200,  // coarse grid cell that may contain one lake
    lakeChance:    0.25,   // probability a lake cell actually has a lake
    lakeRadiusMin: 300,   // seeded lake radius range
    lakeRadiusMax: 620,
    lakeShore:     512,   // shore blend width (your value)
    lakeBed:       -14,   // lake-bed elevation (your value)
    lakeLevel:     0,     // water surface Y (your value)
    waterColor:    0x2a6fb0,
  },
  // ────────────────────────────────────────────────────────────────────

  init(g) {
    const { THREE } = g;
    const C = this.CONFIG;
    this.THREE = THREE;

    // ---- your exact base hills (shared art style) ----
    const baseHills = (x, z) =>
        Math.sin(x * 0.004) * Math.cos(z * 0.004) * 40
      + Math.sin(x * 0.013 + 2) * Math.cos(z * 0.011) * 14;

    // ---- tiny deterministic hash → [0,1) RNG from integer coords ----
    const hash2 = (ix, iz, salt) => {
      let h = (ix * 374761393) ^ (iz * 668265263) ^ (salt * 2246822519);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    };
    this._hash2 = hash2;

    // ---- seeded lake lookup for a given lake-cell ----
    // Returns {cx,cz,radius} or null. Cached so terrainHeight is cheap.
    const lakeCache = new Map();
    const lakeForCell = (lx, lz) => {
      const key = lx + ',' + lz;
      if (lakeCache.has(key)) return lakeCache.get(key);
      let lake = null;
      if (hash2(lx, lz, 101) < C.lakeChance) {
        // jitter lake center within the cell, seeded radius
        const jx = hash2(lx, lz, 7);
        const jz = hash2(lx, lz, 13);
        const jr = hash2(lx, lz, 29);
        lake = {
          cx: (lx + 0.2 + jx * 0.6) * C.lakeCellSize,
          cz: (lz + 0.2 + jz * 0.6) * C.lakeCellSize,
          radius: C.lakeRadiusMin + jr * (C.lakeRadiusMax - C.lakeRadiusMin),
          shapeSeed: hash2(lx, lz, 44),   // NEW: per-lake outline seed
        };
      }
      lakeCache.set(key, lake);
      return lake;
    };
    this._lakeForCell = lakeForCell;

    // find the nearest seeded lake that influences point (x,z), if any
    const nearestLake = (x, z) => {
      const lx = Math.floor(x / C.lakeCellSize);
      const lz = Math.floor(z / C.lakeCellSize);
      let best = null, bestD = Infinity;
      for (let a = -1; a <= 1; a++) {
        for (let b = -1; b <= 1; b++) {
          const lk = lakeForCell(lx + a, lz + b);
          if (!lk) continue;
          const d = Math.hypot(x - lk.cx, z - lk.cz);
          if (d < bestD) { bestD = d; best = lk; }
        }
      }
      return best ? { lake: best, d: bestD } : null;
    };
    this._nearestLake = nearestLake;

    // NEW: wobbly radius as a function of angle (deterministic per lake)
    const lakeRadiusAt = (lake, ang) => {
      const s = lake.shapeSeed * 6.283;
      const wobble =
        Math.sin(ang * 2 + s)        * 0.18 +
        Math.sin(ang * 3 - s * 1.7)  * 0.10 +
        Math.sin(ang * 5 + s * 0.5)  * 0.06;
      return lake.radius * (1 + wobble);
    };
    this._lakeRadiusAt = lakeRadiusAt;

    // ---- the single source of truth: terrainHeight(x,z) ----
    // Same shape as finite version [2], but lake is seeded, not fixed.
    const terrainHeight = (x, z) => {
      const h = baseHills(x, z);
      const nl = nearestLake(x, z);
      if (!nl) return h;
      const { lake, d } = nl;
      const ang = Math.atan2(z - lake.cz, x - lake.cx);
      const rEff = lakeRadiusAt(lake, ang);                // irregular edge
      if (d >= rEff + C.lakeShore) return h;               // outside
      if (d <= rEff) return C.lakeBed;                     // flat bed
      let t = (d - rEff) / C.lakeShore;                    // shoreline
      t = t * t * (3 - 2 * t);                             // smoothstep
      return C.lakeBed * (1 - t) + h * t;
    };

    g.state.terrainHeight = terrainHeight;
    g.state.worldSize = Infinity;
    g.state.chunkSize = this.CONFIG.chunk;   // ← NEW: single source of truth for chunk size

    // ---- shared materials (reused across all chunks) ----
    this.groundMat = new THREE.MeshStandardMaterial({ color: C.groundColor, flatShading: true });
    this.treeGeo  = new THREE.ConeGeometry(8, 28, 6);
    this.treeMat  = new THREE.MeshStandardMaterial({ color: 0x2e6b2a, flatShading: true });
    // this.waterGeo = new THREE.CircleGeometry(1, 40); // unit disc, scaled per lake
    this.waterMat = new THREE.MeshStandardMaterial({
      color: C.waterColor, transparent: true, opacity: 0.85, flatShading: false,
    });

    g.state.nearestLake = nearestLake;   // already defined just above as this._nearestLake
    g.state.lakeHash = hash2;            // so water can derive a per-lake seed
    g.state.lakeRadiusAt = lakeRadiusAt; // NEW — so water matches the irregular outline

    this.chunks = new Map();  // key "cx,cz" → { group }
    this._dummy = new THREE.Object3D();
    this._lastKey = null;

    // build the initial ring immediately so we don't fall through the floor
    this._refresh(g, 0, 0);
  },

  // ---- build one chunk at integer chunk coords (cx,cz) ----
  _buildChunk(g, cx, cz) {
    const { THREE } = g;
    const C = this.CONFIG;
    const group = new THREE.Group();
    const originX = cx * C.chunk;
    const originZ = cz * C.chunk;
    const th = g.state.terrainHeight;

    // ground mesh for this chunk
    const geo = new THREE.PlaneGeometry(C.chunk, C.chunk, C.chunkSeg, C.chunkSeg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const wx = originX + pos.getX(i);
      const wz = originZ + pos.getZ(i);
      pos.setX(i, wx);
      pos.setZ(i, wz);
      pos.setY(i, th(wx, wz));
    }
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, this.groundMat);
    ground.receiveShadow = true;
    group.add(ground);

    // seeded lake water disc(s) whose center falls in this chunk region
    // (check the lake cell(s) overlapping this chunk)
    const lxs = new Set([
      Math.floor(originX / C.lakeCellSize),
      Math.floor((originX + C.chunk) / C.lakeCellSize),
    ]);
    const lzs = new Set([
      Math.floor(originZ / C.lakeCellSize),
      Math.floor((originZ + C.chunk) / C.lakeCellSize),
    ]);
    for (const lx of lxs) for (const lz of lzs) {
      const lk = this._lakeForCell(lx, lz);
      if (!lk) continue;
      // only draw the water once — in the chunk that contains its center
      if (lk.cx >= originX && lk.cx < originX + C.chunk &&
          lk.cz >= originZ && lk.cz < originZ + C.chunk) {
        const waterGeo = this._buildLakeDisc(lk, 64);   // per-lake wobbly outline
        const water = new THREE.Mesh(waterGeo, this.waterMat);
        // NO rotation.x — geometry is already built flat in XZ
        water.position.set(lk.cx, C.lakeLevel - 0.2, lk.cz);
        // NO scale — radius is baked into the geometry via _lakeRadiusAt
        group.add(water);
      }
    }

    // seeded trees for this chunk (deterministic)
    const n = C.treesPerChunk;
    const trees = new THREE.InstancedMesh(this.treeGeo, this.treeMat, n);
    trees.castShadow = true;
    let placed = 0;
    for (let i = 0; i < n; i++) {
      const rx = this._hash2(cx, cz, 1000 + i);
      const rz = this._hash2(cx, cz, 2000 + i);
      const rs = this._hash2(cx, cz, 3000 + i);
      const x = originX + rx * C.chunk;
      const z = originZ + rz * C.chunk;
      // skip trees inside/near a lake
            // skip trees inside/near a lake
      const nl = this._nearestLake(x, z);
      if (nl && nl.d < this._lakeRadiusAt(nl.lake, Math.atan2(z - nl.lake.cz, x - nl.lake.cx)) + C.treeSkipLake) continue;
      const sc = 0.7 + rs * 0.9;
      this._dummy.position.set(x, g.state.terrainHeight(x, z) + 14 * sc, z);
      this._dummy.scale.setScalar(sc);
      this._dummy.rotation.y = rs * Math.PI * 2;
      this._dummy.updateMatrix();
      trees.setMatrixAt(placed++, this._dummy.matrix);
    }
    trees.count = placed;              // only draw the trees we actually placed
    trees.instanceMatrix.needsUpdate = true;
    group.add(trees);

    g.scene.add(group);
    return { group };
  },

  // ---- dispose a chunk's GPU resources when it leaves the ring ----
  _disposeChunk(g, entry) {
  const { group } = entry;
  g.scene.remove(group);
  group.traverse((o) => {
    if (o.isMesh || o.isInstancedMesh) {
      // per-chunk unique geometries: ground PlaneGeometry + lake disc BufferGeometry
      if (o.geometry &&
          (o.geometry.type === 'PlaneGeometry' ||
           o.geometry.type === 'BufferGeometry')) {
        o.geometry.dispose();
      }
    }
  });
  },

  // build a flat disc geometry whose outline matches the lake's wobbly shoreline
  _buildLakeDisc(lake, segments = 64) {
    const THREE = this.THREE;
    const verts = [];
    const idx = [];
    verts.push(0, 0, 0);                       // center vertex (local space)
    for (let i = 0; i <= segments; i++) {
      const ang = (i / segments) * Math.PI * 2;
      const r = this._lakeRadiusAt(lake, ang); // same outline as terrain carve
      verts.push(Math.cos(ang) * r, 0, Math.sin(ang) * r);
    }
    for (let i = 1; i <= segments; i++) {
      idx.push(0, i + 1, i);   // was (0, i, i + 1) — reversed → normals point +Y
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  },

  // ---- ensure the ring of chunks around (ccx,ccz) exists; drop the rest ----
  _refresh(g, ccx, ccz) {
    const C = this.CONFIG;
    const r = C.ringRadius;

    // add missing chunks in the ring
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const cx = ccx + dx, cz = ccz + dz;
        const key = cx + ',' + cz;
        if (!this.chunks.has(key)) {
          this.chunks.set(key, this._buildChunk(g, cx, cz));
        }
      }
    }

    // remove chunks outside the ring
    for (const [key, entry] of this.chunks) {
      const [cx, cz] = key.split(',').map(Number);
      if (Math.abs(cx - ccx) > r || Math.abs(cz - ccz) > r) {
        this._disposeChunk(g, entry);
        this.chunks.delete(key);
      }
    }
  },

  update(g, dt) {
    const C = this.CONFIG;
    const p = g.state.planePos;
    if (!p) return;

    // which chunk is the plane over?
    const ccx = Math.floor(p.x / C.chunk);
    const ccz = Math.floor(p.z / C.chunk);
    const key = ccx + ',' + ccz;

    // only re-stream when we cross a chunk boundary (cheap: most frames do nothing)
    if (key !== this._lastKey) {
      this._lastKey = key;
      this._refresh(g, ccx, ccz);
    }
  },
});