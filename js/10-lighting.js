/* 10-lighting.js — directional "sun" + hemisphere fill. Shares sun position via state. */
Game.register({
  name: 'lighting',
  init(g) {
  const { THREE } = g;

  const sun = new THREE.DirectionalLight(0xfff2e0, 2.6);
  sun.position.set(300, 600, 200);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -900; sun.shadow.camera.right = 900;
  sun.shadow.camera.top = 900;  sun.shadow.camera.bottom = -900;
  sun.shadow.camera.near = 1;   sun.shadow.camera.far = 2000;
  sun.shadow.bias = -0.0005;
  g.scene.add(sun);
  g.scene.add(sun.target);          // NEW: target must be in the scene

  const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x4a6b3a, 0.8);
  g.scene.add(hemi);

  this._sun = sun;                  // NEW: keep a ref for update
  this._offset = sun.position.clone();  // the fixed sun offset/direction
  g.state.sun = sun;
  g.state.sunDir = sun.position.clone().normalize();
},

update(g) {
    const p = g.state.planePos;
    if (!p || !this._sun) return;

    // Prefer the live drifting direction from 13-sundrift.js if present;
    // fall back to the fixed init offset otherwise.
    const dist = g.state.sunOffset || this._offset.length();
    if (g.state.sunDir) {
      this._sun.position.set(
        p.x + g.state.sunDir.x * dist,
        g.state.sunDir.y * dist,
        p.z + g.state.sunDir.z * dist
      );
    } else {
      this._sun.position.set(p.x + this._offset.x, this._offset.y, p.z + this._offset.z);
    }
    this._sun.target.position.set(p.x, p.y, p.z);
    this._sun.target.updateMatrixWorld();
  },
});