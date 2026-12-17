/* 60-camera.js — smooth chase camera that banks with the plane.
   Reads: state.planePos, state.planeQuat. Runs even before the game starts. */
Game.register({
  name: 'camera',
  init(g) {
    const { THREE } = g;
    this._off     = new THREE.Vector3();
    this._desired = new THREE.Vector3();
    this._ahead   = new THREE.Vector3();
    this._up      = new THREE.Vector3();
    // sensible initial framing before the plane starts moving
    g.camera.position.set(-40, 170, 0);
  },

  update(g, dt) {
    const { THREE } = g, s = g.state;
    if (!s.planePos || !s.planeQuat) return;

    // Behind & slightly above the nose, in the plane's frame
    this._off.set(-32, 10, 0).applyQuaternion(s.planeQuat);
    this._desired.copy(s.planePos).add(this._off);
    g.camera.position.lerp(this._desired, g.running ? 0.1 : 0.05);

    // Look ahead of the plane; align camera "up" to plane for banking feel
    this._ahead.set(1, 0, 0).applyQuaternion(s.planeQuat).multiplyScalar(40).add(s.planePos);
    this._up.set(0, 1, 0).applyQuaternion(s.planeQuat);
    g.camera.up.copy(this._up);
    g.camera.lookAt(this._ahead);
  },
});