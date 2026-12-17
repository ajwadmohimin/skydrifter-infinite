/* 81-water.js — ONE reflective Water instance that snaps to the nearest
   seeded lake and MATCHES its irregular outline (via state.lakeRadiusAt),
   giving each lake a deterministic "personality" (color, calmness, ripple)
   so no two feel the same.
   Reads:  state.nearestLake(x,z) → {lake,d} | null   (from terrain)
           state.lakeHash(ix,iz,salt) → [0,1)         (from terrain)
           state.lakeRadiusAt(lake,ang) → radius      (from terrain)
           state.planePos, state.sunDir (live, from 13-sundrift.js)
   Falls back to state.lake (finite world) if nearestLake is absent.

   ── CAVEATS ──────────────────────────────────────────────────────────
   • Water renders the scene a 2nd time for reflection → heaviest module.
     We keep EXACTLY ONE instance regardless of how many lakes are visible;
     it re-homes to the nearest lake. Distant lakes keep terrain's cheap
     flat discs (hidden by fog). Only way to get real reflections + many
     infinite lakes without tanking FPS.
   • Per-lake variety + outline are SEEDED from the lake cell, so a lake
     ALWAYS looks identical on revisit — matching terrain's deterministic
     "fly away and back → same world" promise.
   • Geometry is REBUILT on re-home (not scaled) because the outline is
     irregular — a scaled unit circle can't match a wobbly shoreline. We
     dispose the old geometry each re-home to avoid a GPU leak. Re-homes
     are rare (only when the nearest lake changes), so the cost is fine.
   • The outline is built by sampling state.lakeRadiusAt at each segment
     angle. It sits slightly above terrain's disc (homeYLift) to override
     the near lake cleanly without z-fighting.
   • If terrain didn't publish lakeRadiusAt (older terrain), we fall back
     to a plain circle of lake.radius — still works, just not wobbly.
   • Pause-aware: ripple animation freezes (update isn't called paused).
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'water',

  // ── TUNING ──────────────────────────────────────────────────────────
  CONFIG: {
    reRange:       1400,   // show/home Water only if nearest lake center is within this
    homeYLift:     0.05,   // lift above terrain's flat disc to avoid z-fighting
    sizePad:       40,     // extra radius past the basin edge (keep small vs terrain shore)
    segments:      96,     // outline resolution (raise if edge looks faceted)
    normalTexSize: 128,    // procedural normal map resolution

    // ---- per-lake personality (seeded → stable per lake) ----
    palette: [
      0x2a4a5a,  // cool teal (original)
      0x1f3d6b,  // deep blue
      0x24615a,  // glacial green
      0x33566e,  // slate blue
    ],
    sunColor:        0xffb066,  // base warm glint (jittered per lake)
    sunWarmthJitter: 0.12,      // +/- hue nudge per lake
    distortionMin:   0.8,       // glassy-calm lake
    distortionMax:   3.2,       // choppier lake
    rippleSpeedMin:  0.18,      // slow, mirror-like
    rippleSpeedMax:  0.55,      // livelier
    level:           0,         // water surface Y (matches terrain lakeLevel)
  },
  // ────────────────────────────────────────────────────────────────────

  init(g) {
    const { THREE } = g;
    const { Water } = g.deps;
    const C = this.CONFIG;
    this.THREE = THREE;

    // Start with a placeholder circle; real outline is built on first re-home.
    const geo = new THREE.CircleGeometry(1, C.segments);

    const water = new Water(geo, {
      textureWidth:  512,
      textureHeight: 512,
      waterNormals:  this._makeNormals(THREE, C.normalTexSize),
      sunDirection:  (g.state.sunDir || new THREE.Vector3(0.5, 0.3, 0.3)).clone(),
      sunColor:      C.sunColor,
      waterColor:    C.palette[0],
      distortionScale: C.distortionMax,
      fog: !!g.scene.fog,
    });

    // water.rotation.x = -Math.PI / 2;
    water.visible = false;
    g.scene.add(water);

    this.water = water;
    this._rippleSpeed = C.rippleSpeedMin;
    this._homedKey = null;
    this._palette = C.palette.map((c) => new THREE.Color(c));
    g.state.water = water;
  },

  update(g, dt) {
    const C = this.CONFIG;
    const w = this.water;
    if (!w) return;

    // Animate ripples + track sun while visible.
    if (w.visible) {
      w.material.uniforms['time'].value += dt * this._rippleSpeed;
      if (g.state.sunDir && w.material.uniforms['sunDirection']) {
        w.material.uniforms['sunDirection'].value.copy(g.state.sunDir).normalize();
      }
    }

    const p = g.state.planePos;
    if (!p) return;

    // Nearest lake (infinite); fall back to finite state.lake.
    let nl = null;
    if (typeof g.state.nearestLake === 'function') {
      nl = g.state.nearestLake(p.x, p.z);
    } else if (g.state.lake) {
      const L = g.state.lake;
      nl = { lake: L, d: Math.hypot(p.x - L.cx, p.z - L.cz) };
    }

    if (!nl || nl.d > C.reRange + nl.lake.radius) {
      if (w.visible) { w.visible = false; this._homedKey = null; }
      return;
    }

    const lake = nl.lake;
    const key = lake.cx.toFixed(1) + ',' + lake.cz.toFixed(1);
    if (key !== this._homedKey) {
      this._homedKey = key;
      this._homeTo(g, lake);
    }
    w.visible = true;
  },

  // ---- rebuild outline + retint + retune onto a specific lake ----
  _homeTo(g, lake) {
    const C = this.CONFIG;
    const THREE = this.THREE;
    const w = this.water;
    const u = w.material.uniforms;

    // 1) Build a wobbly outline matching terrain's carve.
    // Build a wobbly outline in XZ, matching terrain's carve + flat disc exactly.
    const radiusAt = (ang) =>
      (typeof g.state.lakeRadiusAt === 'function'
        ? g.state.lakeRadiusAt(lake, ang)
        : lake.radius) + C.sizePad;

    const verts = [];
    const idx = [];
    verts.push(0, 0, 0);                        // center
    for (let i = 0; i <= C.segments; i++) {
      const ang = (i / C.segments) * Math.PI * 2;
      const r = radiusAt(ang);
      verts.push(Math.cos(ang) * r, 0, Math.sin(ang) * r);   // XZ, same as terrain
    }
    for (let i = 1; i <= C.segments; i++) idx.push(0, i + 1, i);

    const newGeo = new THREE.BufferGeometry();
    newGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    newGeo.setIndex(idx);
    newGeo.computeVertexNormals();

    // Dispose old geometry (avoid GPU leak), swap in new outline.
    if (w.geometry) w.geometry.dispose();
    w.geometry = newGeo;

    // 2) Position (ShapeGeometry is in XY → our rotation.x maps it flat).
    w.position.set(lake.cx, (lake.level ?? C.level) + C.homeYLift, lake.cz);

    // 3) Seed this lake's personality deterministically from its cell.
    const hash = g.state.lakeHash || ((a, b, s) => {
      let h = (a * 374761393) ^ (b * 668265263) ^ (s * 2246822519);
      h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    });
    const si = Math.round(lake.cx), sj = Math.round(lake.cz);
    const rColor = hash(si, sj, 51);
    const rCalm  = hash(si, sj, 67);
    const rSpeed = hash(si, sj, 83);
    const rWarm  = hash(si, sj, 97);

    // waterColor: blend between two adjacent palette anchors.
    const pal = this._palette;
    const f = rColor * (pal.length - 1);
    const i0 = Math.floor(f), i1 = Math.min(i0 + 1, pal.length - 1);
    u['waterColor'].value.copy(pal[i0].clone().lerp(pal[i1], f - i0));

    // sunColor glint: nudge hue warmer/cooler per lake.
    const glint = new THREE.Color(C.sunColor);
    const hsl = {}; glint.getHSL(hsl);
    hsl.h = (hsl.h + (rWarm - 0.5) * C.sunWarmthJitter + 1) % 1;
    glint.setHSL(hsl.h, hsl.s, hsl.l);
    u['sunColor'].value.copy(glint);

    // choppiness + ripple speed per lake.
    u['distortionScale'].value = C.distortionMin + rCalm * (C.distortionMax - C.distortionMin);
    this._rippleSpeed = C.rippleSpeedMin + rSpeed * (C.rippleSpeedMax - C.rippleSpeedMin);
  },

    // Procedural soft normal map → gentle ripples, no external texture file.
  _makeNormals(THREE, size) {
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      const x = i % size, y = (i / size) | 0;
      const nx = Math.sin(x * 0.2) * 0.5 + 0.5;
      const ny = Math.sin(y * 0.2) * 0.5 + 0.5;
      data[i * 4 + 0] = nx * 255;
      data[i * 4 + 1] = ny * 255;
      data[i * 4 + 2] = 255;
      data[i * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  },
});