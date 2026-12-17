/* 61-camerafloat.js — adds a gentle, slow "handheld" drift + bob to the camera
   AFTER 60-camera.js has positioned it. Uses layered sine waves (different
   frequencies) so the motion never visibly repeats. Purely cosmetic calm.

   ── CAVEATS ──────────────────────────────────────────────────────────
   • MUST load after 60-camera.js: module update order = registration order,
     so the camera sets its base transform first, then we nudge it.
   • It offsets position AND applies a tiny look-target wobble. Kept small so
     it reads as "serene float", not motion sickness. Lower amplitudes if the
     bob feels like too much during banking.
   • It reads the camera's own axes so the float stays relative to the view
     (bob is always "up" on screen, sway is always "sideways").
   • Pause-aware for free (freezes via the core's paused flag).
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'camerafloat',

  // ── TUNING ──────────────────────────────────────────────────────────
  CONFIG: {
    enabled:   true,

    // Positional float (world units) — layered slow sines.
    bobAmp:    0.9,    // vertical bob amount
    bobFreq:   0.42,   // vertical bob speed (cycles ~ /sec * 2π)
    swayAmp:   1.3,    // sideways sway amount
    swayFreq:  0.27,   // sideways sway speed
    surgeAmp:  0.7,    // forward/back drift amount
    surgeFreq: 0.19,   // forward/back drift speed

    // Look-target wobble (radians-ish, applied via small target offset).
    lookAmp:   2.2,    // how far the look point drifts (world units at look distance)
    lookFreq:  0.23,   // look wobble speed

    ease:      2.0,    // smoothing so float eases in/out rather than snapping
  },
  // ────────────────────────────────────────────────────────────────────

  init(g) {
    const { THREE } = g;
    this._t = 0;
    // smoothed current offsets
    this._pos = new THREE.Vector3();
    this._look = new THREE.Vector3();
    // scratch
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._targetPos = new THREE.Vector3();
    this._targetLook = new THREE.Vector3();
  },

  update(g, dt) {
    const { THREE } = g;
    const C = this.CONFIG;
    if (!C.enabled) return;

    this._t += dt;
    const t = this._t;

    // Camera's current local axes (so float is relative to the view).
    this._right.setFromMatrixColumn(g.camera.matrixWorld, 0).normalize();
    this._up.setFromMatrixColumn(g.camera.matrixWorld, 1).normalize();
    this._fwd.setFromMatrixColumn(g.camera.matrixWorld, 2).normalize().negate();

    // Target positional offset from layered sines.
    const bob   = Math.sin(t * C.bobFreq   * Math.PI * 2) * C.bobAmp;
    const sway  = Math.sin(t * C.swayFreq  * Math.PI * 2 + 1.3) * C.swayAmp;
    const surge = Math.sin(t * C.surgeFreq * Math.PI * 2 + 2.1) * C.surgeAmp;

    this._targetPos
      .set(0, 0, 0)
      .addScaledVector(this._up,    bob)
      .addScaledVector(this._right, sway)
      .addScaledVector(this._fwd,   surge);

    // Target look-point wobble (drifts the gaze a touch).
    const lookX = Math.sin(t * C.lookFreq * Math.PI * 2 + 0.7) * C.lookAmp;
    const lookY = Math.sin(t * C.lookFreq * Math.PI * 2 * 0.8 + 2.4) * C.lookAmp * 0.6;
    this._targetLook
      .set(0, 0, 0)
      .addScaledVector(this._right, lookX)
      .addScaledVector(this._up,    lookY);

    // Smooth toward targets (frame-rate independent).
    const a = 1 - Math.exp(-C.ease * dt);
    this._pos.lerp(this._targetPos, a);
    this._look.lerp(this._targetLook, a);

    // Apply: shift the camera, then re-aim with the gaze wobble.
    g.camera.position.add(this._pos);

    // Re-point: current forward target + look offset.
    this._targetLook.copy(g.camera.position).addScaledVector(this._fwd, 40).add(this._look);
    // preserve the camera's banked "up" that 60-camera set:
    g.camera.lookAt(this._targetLook);
  },
});