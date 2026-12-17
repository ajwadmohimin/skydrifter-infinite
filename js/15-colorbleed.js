// 15-colorbleed.js — Crepuscular horizon color bleed / rim glow
//
// ============================ CAVEATS ============================
// - This is a BIG inward-facing cylinder shell around the camera with
//   a vertical gradient shader: warm glow concentrated at the horizon
//   line, fading to transparent above and below. It fakes the "warm
//   light wrapping the land rim" look WITHOUT a post-processing pass,
//   so it never conflicts with 80-bloom.js's render override.
// - It is AZIMUTH-AWARE: the glow is brightest in the direction of the
//   sun and dimmer on the opposite side, so it reads as directional
//   dusk light rather than a flat ring. This needs state.sunDir.
// - DECOUPLING: does not touch scene.fog, lights, or sky. Reads only
//   state.sunDir and state.sunColor. If sunColor is absent it falls
//   back to a warm default (see CONFIG.fallbackColor).
// - The shell follows the camera on ALL axes (it's a skybox-like
//   wrapper), rendered early with depthWrite:false so everything
//   draws over it. radius just needs to sit inside the far plane and
//   outside the plane/terrain — tune if you see it clip.
// - Because it's additive-ish at the horizon, at true midday it can
//   look like a faint warm haze ring. duskGate fades the whole effect
//   out when the sun is high so daytime stays clean.
// =================================================================

(function () {
  const CONFIG = {
    radius:        1800,   // shell radius (inside far plane, outside world)
    height:        1400,   // shell vertical extent
    horizonBias:   0.06,   // where the glow peaks vertically (0=center/horizon)
    glowWidth:     0.18,   // vertical thickness of the glow band (0..1)
    intensity:     0.55,   // master opacity of the bleed
    sunFocus:      0.65,   // 0=even ring, 1=tightly aimed at sun azimuth
    backGlow:      0.18,   // residual glow on the anti-sun side (0..1)
    duskStart:     0.45,   // sunDir.y below this => effect starts ramping in
    duskFull:      0.08,   // sunDir.y below this => full intensity
    fallbackColor: [1.0, 0.55, 0.3], // warm amber if state.sunColor missing
  };

  let mesh, mat, t = 0;
  const THREE = () => window.GameDeps.THREE;

  Game.register({
    name: 'colorbleed',

    init() {
      const T = THREE();

      const uniforms = {
        uColor:      { value: new T.Color(...CONFIG.fallbackColor) },
        uIntensity:  { value: 0.0 }, // driven by dusk gate each frame
        uHorizon:    { value: CONFIG.horizonBias },
        uWidth:      { value: CONFIG.glowWidth },
        uSunAzimuth: { value: 0.0 }, // radians, set each frame
        uSunFocus:   { value: CONFIG.sunFocus },
        uBackGlow:   { value: CONFIG.backGlow },
      };

      mat = new T.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        depthTest: false,          // always behind everything
        side: T.BackSide,          // inward-facing shell
        blending: T.AdditiveBlending,
        fog: false,
        vertexShader: `
          varying vec3 vLocalPos;
          void main() {
            vLocalPos = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3  uColor;
          uniform float uIntensity;
          uniform float uHorizon;
          uniform float uWidth;
          uniform float uSunAzimuth;
          uniform float uSunFocus;
          uniform float uBackGlow;
          varying vec3 vLocalPos;

          void main() {
            // Vertical falloff: peak at horizon band, fade up/down.
            float h = vLocalPos.y / ${CONFIG.height.toFixed(1)}; // ~ -0.5..0.5
            float vBand = exp(-pow((h - uHorizon) / uWidth, 2.0));

            // Azimuth: how aligned this fragment is with the sun direction.
            float frag = atan(vLocalPos.z, vLocalPos.x);
            float d = cos(frag - uSunAzimuth);          // 1 toward sun, -1 away
            float aim = mix(1.0, (d * 0.5 + 0.5), uSunFocus);
            aim = max(aim, uBackGlow);                  // keep some rim all around

            float a = vBand * aim * uIntensity;
            gl_FragColor = vec4(uColor, a);
          }
        `,
      });

      const geo = new T.CylinderGeometry(
        CONFIG.radius, CONFIG.radius, CONFIG.height, 48, 1, true
      );
      mesh = new T.Mesh(geo, mat);
      mesh.renderOrder = -10;      // draw first, under haze bands (-5)
      mesh.frustumCulled = false;  // it's a wrapper; never cull
    // Resolve scene robustly (match whatever core exposes).
      const scene = Game.state.scene || Game.scene || (Game.state.world && Game.state.world.scene);
      if (!scene) { console.warn('[colorbleed] no scene found on Game'); return; }
      scene.add(mesh);
    },

    update(dt) {
      if (!mesh) return;
      t += dt;
      const st = Game.state;

      // Follow camera so it's a wrapper (all axes).
      if (st.camera) mesh.position.copy(st.camera.position);

      // Color from live sun, else fallback.
      if (st.sunColor) {
        mat.uniforms.uColor.value.setRGB(st.sunColor.r, st.sunColor.g, st.sunColor.b);
      }

      // Azimuth toward sun (project sunDir onto XZ).
      if (st.sunDir) {
        mat.uniforms.uSunAzimuth.value = Math.atan2(st.sunDir.z, st.sunDir.x);

        // Dusk gate: ramp effect in as the sun sinks toward the horizon.
        const y = st.sunDir.y;
        const g = Math.min(1, Math.max(0,
          (CONFIG.duskStart - y) / (CONFIG.duskStart - CONFIG.duskFull)
        ));
        mat.uniforms.uIntensity.value = g * CONFIG.intensity;
      } else {
        mat.uniforms.uIntensity.value = CONFIG.intensity * 0.5;
      }
    },

    resize() {},
  });
})();