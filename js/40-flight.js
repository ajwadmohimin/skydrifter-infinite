/* 40-flight-infinite.js — flight physics for the INFINITE relaxation game.
   Identical to 40-flight.js EXCEPT the world wrap-around is removed, so the
   plane flies onward forever (no teleport across the map). Pairs with
   20-terrain-infinite.js (worldSize = Infinity). Load EITHER this OR
   40-flight.js — never both (both register name:'flight').

   Reads: state.plane, state.prop, state.terrainHeight.
   Writes: state.planePos, state.planeQuat, state.speed, state.altitude.

   ── CAVEATS ──────────────────────────────────────────────────────────
   • The ONLY difference from 40-flight.js is the deleted worldSize wrap
     block. Everything else (quaternion flight, throttle, sag, ceiling,
     crash, prop spin) is byte-for-byte the same so handling feels identical.
   • worldSize is Infinity in infinite mode, so the old wrap math (bound =
     worldSize*0.48) would never trigger anyway — but removing it entirely
     keeps intent clear and avoids Infinity comparisons every frame.
   • Still crashes on ground contact via g.end(false). For the no-fail zen
     feel you flagged earlier, this crash is where a future soft-floor /
     auto-recover swap would go — intentionally left as-is for now.
   • planePos drifts far from the origin over long flights; float precision
     stays fine for a very long time at these speeds, but if you ever notice
     jitter after extreme distances, that's the cause (a world-rebasing pass
     would fix it — not needed for normal sessions).
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'flight',   // same name/contract as finite flight — only load one

  init(g) {
    const { THREE } = g;

    // Shared flight state
    const s = g.state;
    s.planePos = new THREE.Vector3(0, 150, 0);
    s.planeQuat = new THREE.Quaternion();
    s.speed = 1.4;
    s.throttle = 1.4;

    this.MIN_SPEED = 0.5;
    this.MAX_SPEED = 4.5;

    // Input
    const keys = {};
    s.keys = keys;
    this._onDown = (e) => {
      keys[e.code] = true;
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
    };
    this._onUp = (e) => { keys[e.code] = false; };
    addEventListener('keydown', this._onDown);
    addEventListener('keyup', this._onUp);

    // Reusable temps (no per-frame allocation)
    this._forward = new THREE.Vector3();
    this._dq = new THREE.Quaternion();
    this._euler = new THREE.Euler();
  },

  onStart(g) {
    // Reset on each new run
    const { THREE } = g, s = g.state;
    s.planePos.set(0, 150, 0);
    s.planeQuat.identity();
    s.speed = 1.4;
    s.throttle = 1.4;
  },

  update(g, dt) {
    if (!g.running) return;
    const { THREE } = g, s = g.state;
    const keys = s.keys;

    const rate = 1.3 * dt;
    let pitch = 0, roll = 0, yaw = 0;

    if (keys['KeyW']) pitch -= rate;   // nose down
    if (keys['KeyS']) pitch += rate;   // nose up
    if (keys['KeyA']) roll  -= rate;   // roll left
    if (keys['KeyD']) roll  += rate;   // roll right
    if (keys['ArrowLeft'])  yaw += rate;
    if (keys['ArrowRight']) yaw -= rate;

    if (keys['ShiftLeft'] || keys['ShiftRight']) s.throttle += 1.6 * dt;
    if (keys['ControlLeft'] || keys['ControlRight']) s.throttle -= 1.6 * dt;
    s.throttle = THREE.MathUtils.clamp(s.throttle, this.MIN_SPEED, this.MAX_SPEED);
    s.speed += (s.throttle - s.speed) * dt * 2;

    // Nose = local +X, so: roll→X, yaw→Y, pitch→Z  (your fix)
    this._euler.set(roll, yaw, pitch, 'XYZ');
    this._dq.setFromEuler(this._euler);
    s.planeQuat.multiply(this._dq);
    s.planeQuat.normalize();

    // Move forward along the nose
    this._forward.set(1, 0, 0).applyQuaternion(s.planeQuat);
    s.planePos.addScaledVector(this._forward, s.speed * dt * 60);

    // Gentle sag when slow
    s.planePos.y -= (this.MAX_SPEED - s.speed) * dt * 4;

    // ── NO WORLD WRAP in infinite mode ──
    // (finite flight teleported across the map at worldSize*0.48; removed here
    //  so the plane flies onward forever)

    // Ceiling + crash
    if (s.planePos.y > 700) s.planePos.y = 700;
    const groundY = s.terrainHeight(s.planePos.x, s.planePos.z);
    if (s.planePos.y < groundY + 4) { g.end(false); return; }

    // Apply to mesh
    s.plane.position.copy(s.planePos);
    s.plane.quaternion.copy(s.planeQuat);
    s.prop.rotation.x += s.speed * dt * 40;

    // Publish altitude for HUD
    s.altitude = Math.max(0, Math.round(s.planePos.y - groundY));
  },
});