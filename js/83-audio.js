/* 83-audio.js — synthesized engine hum (pitches with throttle) + ring chime.
   Uses Web Audio (no files). Resumes on start (satisfies autoplay policy).
   Reads: state.speed, state.throttle. Listens: onRingCollected, onPause/onResume/onEnd. */
Game.register({
  name: 'audio',
  init(g) {
    this.ctx = null;
    this.master = null;
    this.engine = null;   // { osc, sub, gain }
    this.enabled = true;

    // Optional mute toggle (M)
    addEventListener('keydown', (e) => {
      if (e.code === 'KeyM') {
        this.enabled = !this.enabled;
        if (this.master) this.master.gain.value = this.enabled ? 0.9 : 0.0;
      }
    });
  },

  _ensureContext() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();

    this.master = this.ctx.createGain();
    this.master.gain.value = this.enabled ? 0.9 : 0.0;
    this.master.connect(this.ctx.destination);

    // Engine: two detuned oscillators through a lowpass → a warm hum
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    sub.type = 'square';
    osc.frequency.value = 90;
    sub.frequency.value = 45;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.0;   // ramps up when flying

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start();
    sub.start();

    this.engine = { osc, sub, gain, filter };
  },

  onStart(g) {
    this._ensureContext();
    if (this.ctx.state === 'suspended') this.ctx.resume();  // unlock audio on click
    // fade engine in
    if (this.engine) this.engine.gain.gain.setTargetAtTime(0.25, this.ctx.currentTime, 0.3);
  },

  onPause(g) {
    if (this.engine) this.engine.gain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.1);
  },
  onResume(g) {
    if (this.engine) this.engine.gain.gain.setTargetAtTime(0.25, this.ctx.currentTime, 0.2);
  },
  onEnd(g, won) {
    if (this.engine) this.engine.gain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.2);
    if (won) this._chord(g); else this._crashSound(g);
  },

  update(g, dt) {
    if (!g.running || !this.engine) return;
    const s = g.state;
    // Map throttle/speed → pitch. MIN/MAX speed are 0.5..4.5 in flight module.
    const t = (s.speed - 0.5) / (4.5 - 0.5);          // 0..1
    const base = 70 + t * 120;                         // 70→190 Hz
    const now = this.ctx.currentTime;
    this.engine.osc.frequency.setTargetAtTime(base, now, 0.08);
    this.engine.sub.frequency.setTargetAtTime(base * 0.5, now, 0.08);
    this.engine.filter.frequency.setTargetAtTime(500 + t * 1200, now, 0.1);
  },

  // Bright pickup chime (same event particles listen to)
  onRingCollected(g, pos) {
    this._ensureContext();
    const now = this.ctx.currentTime;
    const freqs = [880, 1320];   // octave-ish sparkle
    freqs.forEach((f, i) => this._blip(f, now + i * 0.05, 0.18));
  },

  _blip(freq, when, dur) {
    const o = this.ctx.createOscillator();
    const gn = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    gn.gain.setValueAtTime(0.0001, when);
    gn.gain.exponentialRampToValueAtTime(0.35, when + 0.01);
    gn.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(gn); gn.connect(this.master);
    o.start(when); o.stop(when + dur + 0.02);
  },

  _chord(g) {
    const now = this.ctx.currentTime;
    [523, 659, 784, 1047].forEach((f, i) => this._blip(f, now + i * 0.08, 0.5)); // C-E-G-C
  },

  _crashSound(g) {
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const gn = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(180, now);
    o.frequency.exponentialRampToValueAtTime(40, now + 0.5);
    gn.gain.setValueAtTime(0.4, now);
    gn.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
    o.connect(gn); gn.connect(this.master);
    o.start(now); o.stop(now + 0.65);
  },
});