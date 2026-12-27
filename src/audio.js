// Allt ljud syntas i WebAudio, inga filer.
export class Sound {
  constructor() { this.on = localStorage.getItem('ormberget-ljud') !== '0'; }
  start() {
    if (this.c) { this.c.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.c = new C(); this.out = c.createGain(); this.out.gain.value = this.on ? 0.8 : 0; this.out.connect(c.destination);
    const b = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type, f, q) => { const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl).connect(g).connect(this.out); s.start(); return { f: fl.frequency, g: g.gain }; };
    this.wind = loop('bandpass', 400, 0.7); this.snow = loop('highpass', 2400, 0.4); this.rail = loop('bandpass', 1900, 9);
  }
  toggle() { this.on = !this.on; localStorage.setItem('ormberget-ljud', this.on ? '1' : '0'); if (this.c) this.out.gain.value = this.on ? 0.8 : 0; return this.on; }
  update(sim, slow, active) {
    if (!this.c) return; const t = this.c.currentTime, v = active ? Math.min(1, sim.speed / 22) : 0, set = (p, x) => p.setTargetAtTime(x, t, 0.06), gr = sim.mode === 'ground';
    set(this.wind.g, 0.02 + v * v * (gr ? 0.16 : 0.26)); set(this.wind.f, (260 + v * 700) * (slow < 0.8 ? 0.45 : 1));
    set(this.snow.g, gr ? v * 0.035 + Math.min(0.2, (sim.spray * 0.12 + Math.abs(sim.edge) * 0.07)) * v : 0); set(this.rail.g, sim.mode === 'grind' ? 0.35 : 0);
  }
  hit(freq, dur, vol) {
    if (!this.c) return; const c = this.c, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(60, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + dur);
  }
  notes(list, vol = 0.12) {
    if (!this.c) return; const c = this.c; list.forEach((n, i) => { const t = c.currentTime + i * 0.075, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = 220 * 2 ** (n / 12); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5); o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.55); });
  }
}
