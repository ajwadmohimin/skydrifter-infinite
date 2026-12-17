/* 11-sky.js — Three.js Sky shader with atmospheric scattering + matching fog.
   Depends on 10-lighting.js for state.sun. Tone mapping is already set in core. */
Game.register({
  name: 'sky',
  init(g) {
    const { THREE } = g;
    const { Sky } = g.deps;

    const sky = new Sky();
    sky.scale.setScalar(10000);
    g.scene.add(sky);

    const u = sky.material.uniforms;
    u.turbidity.value = 8;
    u.rayleigh.value = 1.5;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.8;

    // Place the sun in the sky using the lighting module's direction
    const dir = g.state.sunDir || new THREE.Vector3(0.5, 0.6, 0.3).normalize();
    u.sunPosition.value.copy(dir);

    // Fog tuned to the horizon color so distance fades naturally
    g.scene.fog = new THREE.FogExp2(0xbcd4e6, 0.00045);

    this.sky = sky;
    g.state.sky = sky;
  },

  update(g) {
  if (this.sky && g.state.planePos) {
    this.sky.position.copy(g.state.planePos);   // dome follows the plane
    } 
  },
});