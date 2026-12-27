// Vänster tumme svänger. Höger tumme: håll för att ladda, svep för trick, svep och håll för grabb.
// I luften: vänster tumme håller en stil. Alla svep = ett helt trick.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const dir8 = (dx, dy) => ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8;
const SWIPE = 26;
export class Input {
  constructor(el, ui) {
    this.keys = new Set(); this.left = this.right = null; this.ui = ui; this.steerK = 0; this.mode = 'ground'; this.trick = null; this.release = false; this.kHold = false;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button) return;
      const p = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), mode: this.mode, dir: null };
      if (e.clientX < innerWidth / 2) { if (!this.left) { this.left = p; ui.stick(0, p); } } else if (!this.right) { this.right = p; ui.stick(1, p); }
      try { el.setPointerCapture(e.pointerId); } catch {}
    });
    el.addEventListener('pointermove', (e) => {
      const l = this.left, r = this.right;
      if (l?.id === e.pointerId) { l.x = e.clientX; l.y = e.clientY; ui.stick(0, l); }
      if (r?.id === e.pointerId) {
        r.x = e.clientX; r.y = e.clientY; ui.stick(1, r);
        const dx = r.x - r.x0, dy = r.y - r.y0;
        if (r.dir == null && Math.hypot(dx, dy) > SWIPE) { r.dir = dir8(dx, dy); r.swT = performance.now(); this.trick = r.dir; ui.swipe(r.dir); }
      }
    });
    const up = (e) => {
      if (this.left?.id === e.pointerId) { this.left = null; ui.stick(0, null); }
      if (this.right?.id === e.pointerId) { const r = this.right; if (r.dir == null && r.mode !== 'air' && this.mode !== 'air') this.release = true; this.right = null; ui.stick(1, null); }
    };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, up);
    const AIR = { ArrowDown: 2, ArrowUp: 6, ArrowRight: 0, ArrowLeft: 4, KeyC: 1, KeyX: 3, KeyV: 7, KeyZ: 5 };
    addEventListener('keydown', (e) => {
      if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); if (e.repeat) return; this.keys.add(e.code);
      if (e.code in AIR && !(this.mode === 'ground' && /Left|Right/.test(e.code))) { this.trick = AIR[e.code]; ui.swipe(this.trick); }
      if (e.code === 'Space') this.kHold = this.mode !== 'air';
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'Space') { if (this.kHold && this.mode !== 'air') this.release = true; this.kHold = false; } });
    addEventListener('blur', () => { this.keys.clear(); this.left = this.right = null; ui.stick(0, null); ui.stick(1, null); });
    for (const n of ['contextmenu', 'gesturestart', 'dblclick']) document.addEventListener(n, (e) => e.preventDefault());
    document.addEventListener('touchmove', (e) => { if (e.target === el) e.preventDefault(); }, { passive: false });
  }

  setMode(m) {
    if (m === this.mode) return;
    const r = this.right, l = this.left;
    // Ett finger som laddade i avstampet kan svepa vidare direkt i luften
    if (m === 'air' && r && r.dir == null) { r.x0 = r.x; r.y0 = r.y; r.t = performance.now(); this.ui.stick(1, r); }
    if (this.mode === 'air' && l && l.mode === 'air') { l.mode = m; l.x0 = l.x; l.y0 = l.y; }
    if (this.mode === 'air' && r) r.mode = 'air';
    this.mode = m;
  }

  clear() { this.trick = null; this.release = false; }

  read(dt) {
    const k = (...c) => c.some((q) => this.keys.has(q)), r = this.right, l = this.left, air = this.mode === 'air', now = performance.now();
    const kx = air ? 0 : (k('ArrowRight', 'KeyD') ? 1 : 0) - (k('ArrowLeft', 'KeyA') ? 1 : 0);
    this.steerK += clamp(kx - this.steerK, -dt * 5, dt * 5);
    let steer = this.steerK, grab = null, style = null;
    if (l && l.mode !== 'air') { const d = l.x - l.x0, R = 58; steer = clamp(d / R, -1, 1); steer = Math.sign(steer) * Math.abs(steer) ** 1.25; if (Math.abs(d) > R * 1.3) l.x0 = l.x - Math.sign(d) * R * 1.3; }
    if (air) {
      if (r?.dir != null && now - r.swT > 130) grab = r.dir; else if (r && r.dir == null && now - r.t > 170) grab = -1;
      if (l?.mode === 'air' && now - l.t > 90) { const dx = l.x - l.x0, dy = l.y - l.y0; style = Math.hypot(dx, dy) > SWIPE ? dir8(dx, dy) : -1; }
      if (k('Space')) grab = -1; if (k('KeyF')) grab = 0; if (k('KeyG')) grab = 4; if (k('KeyH')) grab = 2; if (k('KeyJ')) grab = 6; if (k('KeyK')) grab = 1;
      if (k('KeyW')) style = 6; if (k('KeyS')) style = 2; if (k('KeyA')) style = 4; if (k('KeyD')) style = 0; if (k('KeyQ')) style = -1;
    }
    const hold = !air && ((!!r && r.mode !== 'air' && r.dir == null) || (this.kHold && k('Space')));
    return { steer, hold, grab, style, trick: this.trick, release: this.release };
  }
}
