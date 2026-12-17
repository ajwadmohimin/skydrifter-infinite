/* 70-hud.js — HUD + start/end screens (INFINITE world).
   Shows speed / altitude / rings-seen, the Take Off screen, and the
   crash end screen. Reads state.speed, state.altitude, state.ringsCollected.

   ── CAVEATS ──────────────────────────────────────────────────────────
   • INFINITE-WORLD: the ring counter is a LIFETIME TALLY, not progress
     toward a goal. There is NO win condition — 50-rings.js is non-scoring
     and endless, so "Rings X / 10" and the win end screen were removed. The
     only end state is a CRASH (flight calls g.end(false)); g.end(true) is
     never fired in infinite mode.
   • Separate file from the finite game's HUD, so ringsTotal + the win branch
     are removed outright (not guarded). Restore them only if this HUD is ever
     reused by the finite game.
   ─────────────────────────────────────────────────────────────────────── */
Game.register({
  name: 'hud',
  init(g) {
    this.$speed    = document.getElementById('speed');
    this.$alt      = document.getElementById('alt');
    this.$rings    = document.getElementById('rings');
    this.$start    = document.getElementById('start');
    this.$end      = document.getElementById('end');
    this.$endTitle = document.getElementById('endTitle');
    this.$endMsg   = document.getElementById('endMsg');

    const startGame = () => {
      this.$start.classList.add('hidden');
      this.$end.classList.add('hidden');
      g.start();
    };
    document.getElementById('go').addEventListener('click', startGame);
    document.getElementById('again').addEventListener('click', startGame);
  },

  onEnd(g, won) {
    // 'won' is always false in infinite mode (crash only).
    this.$endTitle.textContent = 'Down you go…';
    this.$endMsg.textContent =
      `You drifted through ${g.state.ringsCollected || 0} rings. Take off and keep drifting.`;
    this.$end.classList.remove('hidden');
  },

  update(g) {
    const s = g.state;
    if (s.speed    != null) this.$speed.textContent = Math.round(s.speed * 90);
    if (s.altitude != null) this.$alt.textContent   = s.altitude;
    this.$rings.textContent = s.ringsCollected || 0;   // lifetime count, no "/ 10"
  },
});