/* 00-core.js — the engine registry + main loop.
   Modules register via Game.register({ name, init, update, resize, onStart, onEnd, render }).
   They communicate ONLY through Game and Game.state — never each other's locals. */
(function () {
  const { THREE } = window.GameDeps;

  const Game = {
    THREE,
    deps: window.GameDeps,       // Sky, EffectComposer, etc. for modules that need them
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.5, 8000),
    renderer: null,
    clock: new THREE.Clock(),

    running: false,
    paused: false,  
    state: {},                   // shared mutable data (planePos, keys, speed, rings…)
    _modules: [],

    register(mod) {
      this._modules.push(mod);
      return this;
    },

    emit(hook, ...args) {
      for (const m of this._modules) {
        if (typeof m[hook] === 'function') m[hook](this, ...args);
      }
    },

    // Game-flow helpers modules can call (e.g. HUD buttons, flight crash)
    start() {
      this.running = true;
      this.paused = false;
      this.emit('onStart');
    },
    end(won) {
      this.running = false;
      this.emit('onEnd', won);
    },

    pause() {
      if (!this.running || this.paused) return;
      this.paused = true;
      this.clock.stop();          // freeze dt so nothing jumps on resume
      this.emit('onPause');
    },
    resume() {
      if (!this.running || !this.paused) return;
      this.paused = false;
      this.clock.start();         // restart the clock cleanly
      this.emit('onResume');
    },
    togglePause() {
      this.paused ? this.resume() : this.pause();
    },

    boot() {
      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setSize(innerWidth, innerHeight);
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      // Tier-1 visual baseline (sky module can build on this)
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      document.body.appendChild(renderer.domElement);
      this.renderer = renderer;

      // One-time setup for every module (meshes, listeners, composer…)
      this.emit('init');

      addEventListener('resize', () => {
        this.camera.aspect = innerWidth / innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(innerWidth, innerHeight);
        this.emit('resize');
      });

      this.clock.start();
      this._loop();
    },

    _loop() {
      requestAnimationFrame(() => this._loop());
      const dt = Math.min(this.clock.getDelta(), 0.05);

      if (!this.paused) this.emit('update', dt);   // ← only update when not paused

      // Per-frame update for all modules (camera & HUD update even when paused)
      // this.emit('update', dt);

      // Let a module (e.g. bloom) take over final rendering; else default render.
      let handled = false;
      for (const m of this._modules) {
        if (typeof m.render === 'function' && m.render(this) === true) { handled = true; break; }
      }
      if (!handled) this.renderer.render(this.scene, this.camera);
    },
  };

  window.Game = Game;
})();