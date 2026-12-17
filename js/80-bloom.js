/* 80-bloom.js — adds bloom glow by taking over final rendering through the
   core's overridable `render` hook. Nothing else in the project changes. */
Game.register({
  name: 'bloom',
  init(g) {
    const { THREE } = g;
    const { EffectComposer, RenderPass, UnrealBloomPass } = g.deps;

    const composer = new EffectComposer(g.renderer);
    composer.addPass(new RenderPass(g.scene, g.camera));

    const bloom = new UnrealBloomPass(
      new THREE.Vector2(innerWidth, innerHeight),
      0.1,   // strength
      0.05,   // radius
      0.95   // threshold — only bright things (sun, gold rings) glow
    );
    composer.addPass(bloom);

    this.composer = composer;
    this.bloom = bloom;
    g.state.composer = composer; // expose in case other modules want it
  },

  // Returning true tells the core "I handled rendering" → it skips renderer.render()
  render(g) {
    this.composer.render();
    return true;
  },

  resize(g) {
    this.composer.setSize(innerWidth, innerHeight);
  },
});