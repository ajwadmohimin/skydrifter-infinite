/* 82-particles.js — wingtip vapor trails + gold burst on ring pickup.
   Listens for the 'onRingCollected' event; reads state.plane/planeQuat/planePos. */
Game.register({
  name: 'particles',
  init(g) {
    const { THREE } = g;

    // ---- Vapor trail (two thin ribbons from the wingtips) ----
    const MAX = 120;                 // points kept per trail
    this.trailGeo = new THREE.BufferGeometry();
    this.trailPos = new Float32Array(MAX * 3 * 2);  // 2 wingtips
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    const trailMat = new THREE.PointsMaterial({
      color: 0xffffff, size: 0.6, transparent: true, opacity: 0.2, depthWrite: false,
    });
    this.trail = new THREE.Points(this.trailGeo, trailMat);
    this.trail.frustumCulled = false;
    g.scene.add(this.trail);
    this.MAX = MAX;
    this.head = 0;

    // temps
    this._tipL = new THREE.Vector3();
    this._tipR = new THREE.Vector3();

    // ---- Burst particle pool (reused for each ring) ----
    this.bursts = [];
    this.burstMat = new THREE.PointsMaterial({
      color: 0xffd54f, size: 4, transparent: true, opacity: 1,
      depthWrite: false, blending: THREE.AdditiveBlending,
    });

    this.trail.visible = false;   // trail off, bursts still work
  },

  // Decoupled event from the rings module
  onRingCollected(g, pos) {
    const { THREE } = g;
    const N = 60;
    const geo = new THREE.BufferGeometry();
    const p = new Float32Array(N * 3);
    const vel = [];
    for (let i = 0; i < N; i++) {
      p[i*3] = pos.x; p[i*3+1] = pos.y; p[i*3+2] = pos.z;
      vel.push(new THREE.Vector3(
        (Math.random()-0.5), (Math.random()-0.5), (Math.random()-0.5)
      ).normalize().multiplyScalar(20 + Math.random()*30));
    }
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const pts = new THREE.Points(geo, this.burstMat.clone());
    pts.frustumCulled = false;
    g.scene.add(pts);
    this.bursts.push({ pts, vel, life: 1.0 });
  },

  update(g, dt) {
    const { THREE } = g, s = g.state;

    // ---- Update vapor trail ----
    if (g.running && s.planePos && s.planeQuat) {
      // wingtips in local space (wing spans along local Z, ±10)
      this._tipL.set(0, 0,  10).applyQuaternion(s.planeQuat).add(s.planePos);
      this._tipR.set(0, 0, -10).applyQuaternion(s.planeQuat).add(s.planePos);
      const base = this.head * 3;
      this.trailPos[base]   = this._tipL.x;
      this.trailPos[base+1] = this._tipL.y;
      this.trailPos[base+2] = this._tipL.z;
      const base2 = (this.MAX + this.head) * 3;
      this.trailPos[base2]   = this._tipR.x;
      this.trailPos[base2+1] = this._tipR.y;
      this.trailPos[base2+2] = this._tipR.z;
      this.head = (this.head + 1) % this.MAX;
      this.trailGeo.attributes.position.needsUpdate = true;
    }

    // ---- Update bursts ----
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life -= dt * 1.6;
      const arr = b.pts.geometry.attributes.position.array;
      for (let j = 0; j < b.vel.length; j++) {
        arr[j*3]   += b.vel[j].x * dt;
        arr[j*3+1] += b.vel[j].y * dt;
        arr[j*3+2] += b.vel[j].z * dt;
        b.vel[j].multiplyScalar(0.94);   // drag
      }
      b.pts.geometry.attributes.position.needsUpdate = true;
      b.pts.material.opacity = Math.max(0, b.life);
      if (b.life <= 0) {
        g.scene.remove(b.pts);
        b.pts.geometry.dispose();
        b.pts.material.dispose();
        this.bursts.splice(i, 1);
      }
    }
  },

  // Pause-aware: nothing special needed since update is gated by core's paused flag.
  onStart(g) {
    // reset trail to the plane so it doesn't streak from last run's position
    this.head = 0;
    this.trailPos.fill(0);
    this.trailGeo.attributes.position.needsUpdate = true;
  },
});