// Touch: vänster tumme styr, höger tumme laddar/hoppar på marken och snurrar i luften.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export class Input {
  constructor(el, ui) {
    this.keys = new Set(); this.left = this.right = null; this.ui = ui; this.steerK = 0; this.spent = false; this.mode = 'ground';
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button) return;
      const p = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), air: this.mode === 'air' };
      if (e.clientX < innerWidth / 2) { if (!this.left) { this.left = p; ui.stick(0, p); } } else if (!this.right) { this.right = p; this.spent = false; ui.stick(1, p); }
      try { el.setPointerCapture(e.pointerId); } catch {}
    });
    el.addEventListener('pointermove', (e) => { for (const [i, p] of [this.left, this.right].entries()) if (p?.id === e.pointerId) { p.x = e.clientX; p.y = e.clientY; ui.stick(i, p); } });
    const up = (e) => { if (this.left?.id === e.pointerId) { this.left = null; ui.stick(0, null); } if (this.right?.id === e.pointerId) { this.right = null; ui.stick(1, null); } };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, up);
    addEventListener('keydown', (e) => { if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); if (!e.repeat) { this.keys.add(e.code); if (e.code === 'Space') this.spent = false; } });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.left = this.right = null; ui.stick(0, null); ui.stick(1, null); });
    for (const n of ['contextmenu', 'gesturestart', 'dblclick']) document.addEventListener(n, (e) => e.preventDefault());
    document.addEventListener('touchmove', (e) => { if (e.target === el) e.preventDefault(); }, { passive: false });
  }

  setMode(m) {
    if (m === this.mode) return;
    if (m === 'air' && this.right) { this.right.x0 = this.right.x; this.right.y0 = this.right.y; this.right.t = performance.now(); this.ui.stick(1, this.right); }
    if (this.mode === 'air') { this.spent = true; if (this.left?.air) { this.left.air = false; this.left.x0 = this.left.x; } }
    this.mode = m;
  }

  read(dt) {
    const k = (...c) => c.some((q) => this.keys.has(q)), r = this.right, l = this.left, air = this.mode === 'air';
    const kx = (k('ArrowRight', 'KeyD') ? 1 : 0) - (k('ArrowLeft', 'KeyA') ? 1 : 0);
    this.steerK += clamp(kx - this.steerK, -dt * 5, dt * 5); // tangenter rampas så de blir mjuka
    let steer = this.steerK, flip = 0, spin = kx, grab = false;
    if (l && !l.air) { const d = l.x - l.x0, R = 58; steer = clamp(d / R, -1, 1); steer = Math.sign(steer) * Math.abs(steer) ** 1.25; if (Math.abs(d) > R * 1.3) l.x0 = l.x - Math.sign(d) * R * 1.3; }
    if (k('ArrowDown', 'KeyS')) flip = 1; if (k('ArrowUp', 'KeyW')) flip = -1;
    if (r && this.mode !== 'ground') {
      const dx = r.x - r.x0, dy = r.y - r.y0, f = (d) => Math.sign(d) * clamp((Math.abs(d) - 14) / 26, 0, 1);
      if (Math.abs(dx) > Math.abs(dy) * 0.45) spin = f(dx) || spin; if (Math.abs(dy) > Math.abs(dx) * 0.45) flip = f(dy) || flip;
      if (Math.hypot(dx, dy) < 16 && performance.now() - r.t > 200) grab = true;
    }
    if (air && (l?.air || k('Space', 'KeyG', 'ShiftLeft', 'ShiftRight'))) grab = true;
    const hold = !air && !this.spent && (!!r || k('Space'));
    if (!r && !k('Space')) this.spent = false;
    return { steer, hold, flip, spin, grab };
  }
}
