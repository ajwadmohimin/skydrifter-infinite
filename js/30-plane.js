/* 30-plane.js — builds the aircraft model + spinning prop.
   Exposes Game.state.plane (THREE.Group) and Game.state.prop for other modules. */
Game.register({
  name: 'plane',
  init(g) {
    const { THREE } = g;

    const plane = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe03030, flatShading: true });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, flatShading: true });

    const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 0.6, 12, 10), bodyMat);
    fuselage.rotation.z = Math.PI / 2; fuselage.castShadow = true; plane.add(fuselage);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.4, 3, 10), bodyMat);
    nose.rotation.z = -Math.PI / 2; nose.position.x = 7.5; plane.add(nose);

    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.4, 20), wingMat);
    wing.castShadow = true; plane.add(wing);

    const tailWing = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.3, 7), wingMat);
    tailWing.position.x = -5; plane.add(tailWing);

    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3, 0.3), wingMat);
    tailFin.position.set(-5, 1.5, 0); plane.add(tailFin);

    // Canopy for a bit more detail
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(1.3, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x224466, metalness: 0.3, roughness: 0.1 })
    );
    canopy.position.set(1.5, 1.2, 0); plane.add(canopy);

    const prop = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 7, 0.6),
      new THREE.MeshStandardMaterial({ color: 0x222222 })
    );
    prop.position.x = 9; plane.add(prop);

    g.scene.add(plane);
    g.state.plane = plane;
    g.state.prop = prop;
  },
});