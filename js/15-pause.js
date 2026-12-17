/* 15-pause.js — P or Esc toggles pause. Shows a lightweight overlay.
   Relies on core's paused flag; no other module needs changes. */
Game.register({
  name: 'pause',
  init(g) {
    // Build a simple overlay in JS so index.html stays untouched
    const el = document.createElement('div');
    el.id = 'pauseOverlay';
    el.style.cssText = `
      position:fixed; inset:0; display:none; z-index:20;
      align-items:center; justify-content:center; flex-direction:column;
      background:rgba(10,20,40,0.55); backdrop-filter:blur(4px);
      color:#fff; text-align:center; font-family:inherit;`;
    el.innerHTML = `
      <h1 style="font-size:48px; letter-spacing:2px; margin-bottom:6px;">PAUSED</h1>
      <p style="opacity:.85;">Press <b>P</b> or <b>Esc</b> to resume</p>`;
    document.body.appendChild(el);
    this.el = el;

    this._onKey = (e) => {
      if ((e.code === 'KeyP' || e.code === 'Escape') && g.running) {
        e.preventDefault();
        g.togglePause();
      }
    };
    addEventListener('keydown', this._onKey);

    // Auto-pause when the tab loses focus (nice touch, prevents "came back and crashed")
    this._onBlur = () => g.pause();
    addEventListener('blur', this._onBlur);
  },

  onPause()  { this.el.style.display = 'flex'; },
  onResume() { this.el.style.display = 'none'; },
  onStart()  { this.el.style.display = 'none'; },  // ensure hidden on new game
  onEnd()    { this.el.style.display = 'none'; },  // hide if game ends while paused
});