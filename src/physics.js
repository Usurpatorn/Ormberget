// Åkfysik, trick och poäng. Fast tidssteg, ingen grafik: går att simulera i Node.
import { height, grad, center, clamp, lerp, JUMPS, RAILS, HALF, FINISH } from './terrain.js';

export const DT = 1 / 120;
const G = 9.81, TAU = Math.PI * 2;
const FLIP_V = 6.9, SPIN_V = 7.6;       // max rotation, rad/s
const PERFECT = 0.2, SKETCHY = 0.5, CRASH = 0.92; // landningsfel i rad
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const wrap = (a, m) => a - m * Math.round(a / m);

export class Sim {
  constructor(emit = () => {}) {
    this.emit = emit; this.obstacles = new Map(); this.g = { x: 0, s: 0 };
    this.reset();
  }

  addObstacle(x, s, r) {
    const k = Math.floor(s / 8);
    if (!this.obstacles.has(k)) this.obstacles.set(k, []);
    this.obstacles.get(k).push({ x, s, r });
  }

  reset() {
    Object.assign(this, {
      x: 0, s: 0, y: height(0, 0), vx: 0, vs: 5.5, vy: 0, yaw: 0, steer: 0,
      mode: 'ground', load: 0, wasHold: false, popT: 0, popV: 0,
      flip: 0, spin: 0, wf: 0, ws: 0, pitch: 0, roll: 0,
      airT: 0, ttl: 0, big: false, grabT: 0, grab: false, grinds: [], grindT: 0, rail: null,
      crashT: 0, safeT: 0, time: 0, score: 0, chain: 0, bestChain: 0, crashes: 0, bestTrick: null,
      done: false, finishT: 0, used: {}, impact: 0, edge: 0, slow: 1, spinLock: true, spray: 0,
    });
  }

  get speed() { return Math.hypot(this.vx, this.vs); }

  step(inp) {
    const dt = DT;
    if (!this.done) this.time += dt;
    this.safeT = Math.max(0, this.safeT - dt);
    this.impact = Math.max(0, this.impact - dt * 3);
    if (this.mode === 'ground') this.ground(inp, dt);
    else if (this.mode === 'air') this.air(inp, dt);
    else if (this.mode === 'grind') this.grind(inp, dt);
    else this.crashed(dt);
    if (this.mode !== 'crash') this.collide();
    if (!this.done && this.s > FINISH && this.mode === 'ground') {
      this.done = true; this.emit('finish');
    }
    if (this.done) this.finishT += dt;
    this.wasHold = inp.hold;
  }

  ground(inp, dt) {
    const g = grad(this.x, this.s, this.g);
    const steer = this.done ? 0 : inp.steer;
    this.steer = damp(this.steer, steer, 9, dt);
    const v = this.speed;
    // Utan styrning följer åkaren pistens riktning. Direkt men mjuk respons.
    const line = Math.atan((center(this.s + 6) - center(this.s - 6)) / 12);
    const maxYaw = lerp(1.05, 0.72, clamp(v / 22, 0, 1));
    // Utanför pisten tar djupsnön emot och skidorna söker sig tillbaka
    const side = this.x - center(this.s), out = clamp((Math.abs(side) - HALF) / 4, 0, 1);
    let turn = this.steer * maxYaw;
    if (out > 0) turn = side > 0 ? Math.min(turn, lerp(maxYaw, -0.3, out)) : Math.max(turn, lerp(-maxYaw, 0.3, out));
    const target = this.done ? 1.35 * smoothT(this.finishT / 1.6) : line + turn;
    this.yaw = damp(this.yaw, target, 5.2, dt);

    const fx = Math.sin(this.yaw), fs = Math.cos(this.yaw);
    const q = 1 + g.x * g.x + g.s * g.s;
    this.vx -= G * g.x / q * dt; this.vs -= G * g.s / q * dt;
    let f = this.vx * fx + this.vs * fs, l = this.vx * fs - this.vs * fx;
    const grip = this.done ? 2.2 : 5.5, l2 = l * Math.exp(-grip * dt), lost = Math.abs(l) - Math.abs(l2);
    f += lost * (this.done ? 0 : 0.5); // en skuren sväng behåller fart
    this.spray = damp(this.spray, clamp(Math.abs(l) * 0.35, 0, 1.6), 12, dt);
    // Laddning (hålla in) = fartställning, mindre luftmotstånd
    const off = out;
    f -= (0.13 + (inp.hold ? 0.0058 : 0.0074) * f * f + off * Math.max(0, f - 6) * 0.45 + (this.done ? f * 0.55 : 0)) * dt;
    f = Math.max(f, this.done ? 0 : 1.5);
    this.vx = f * fx + l2 * fs; this.vs = f * fs - l2 * fx;
    if (off > 0) this.vx -= Math.sign(side) * off * 9 * dt;
    this.edge = damp(this.edge, clamp((this.yaw - line) * v * 0.075, -0.85, 0.85), 8, dt);

    // Ladda och poppa. Släpp strax före läppen sparas till själva läppen.
    if (inp.hold) this.load = Math.min(1, this.load + dt / 0.35);
    let pop = 0;
    if (this.wasHold && !inp.hold && !this.done) {
      const j = this.nextLip(7.5);
      if (j) { this.popT = 0.8; this.popV = 1.5 + 1.7 * this.load; } else pop = 2 + 1.6 * this.load;
      this.load = 0;
    }
    this.popT -= dt;

    const vy = g.x * this.vx + g.s * this.vs;
    this.x += this.vx * dt; this.s += this.vs * dt;
    const y = height(this.x, this.s);
    const gy = (y - this.y) / dt;
    if (pop || vy - G * dt - gy > 0.14 + 0.02 * v) { // marken försvinner: vi flyger
      const lip = this.nextLip(-1.2, 0.2);
      if (lip) {
        if (this.popT > 0) { pop = this.popV; this.emit('pop'); }
        else if (inp.hold) pop = 1.1 + 1.0 * this.load; // håller man kvar får man halva poppen
      }
      if (lip?.flat) pop *= 0.35; else if (lip?.big) pop *= 0.7;
      this.y += (vy + pop) * dt; this.takeoff(vy + pop, lip?.big, inp);
      if (pop && !lip) this.emit('ollie');
      return;
    }
    this.vy = clamp(gy, -15, 15); this.y = y;
    this.pitch = damp(this.pitch, Math.atan(g.s * fs + g.x * fx), 16, dt);
    this.roll = damp(this.roll, Math.atan(g.x * fs - g.s * fx), 12, dt);
    this.flip = damp(this.flip, 0, 10, dt); this.spin = damp(this.spin, 0, 7, dt);
  }

  nextLip(ahead, back = 0) {
    for (const j of JUMPS) {
      const d = j.lip - this.s;
      if (Math.abs(this.x - j.x) < j.hw + 1.5 && (ahead > 0 ? d >= -back && d < ahead : d <= back && d > ahead)) return j;
    }
    return null;
  }

  takeoff(vy, big, inp, fresh = true) {
    this.mode = 'air'; this.vy = vy; this.airT = 0; this.big = !!big; this.popT = 0; this.load = 0;
    if (fresh) {
      this.flip = 0; this.spin = wrap(this.spin, Math.PI); this.wf = this.ws = 0;
      this.grabT = 0; this.grinds = []; this.airTotal = 0;
      this.spinLock = Math.abs(inp.spin) > 0.3; // styr man i avstampet ska det inte bli en snurr
    }
    this.emit(big ? 'big' : 'takeoff');
  }

  rotate(inp, dt) {
    if (this.spinLock && Math.abs(inp.spin) < 0.3) this.spinLock = false;
    const fi = inp.flip, si = this.spinLock ? 0 : inp.spin;
    if (Math.abs(fi) > 0.15) this.wf = damp(this.wf, fi * FLIP_V, 9, dt);
    else { // släpp: kroppen öppnar sig och söker upprätt läge
      const t = TAU * Math.round((this.flip + this.wf * 0.2) / TAU);
      this.wf += (34 * (t - this.flip) - 10.5 * this.wf) * dt;
    }
    const unit = this.mode === 'grind' ? Math.PI / 2 : Math.PI;
    if (Math.abs(si) > 0.15) this.ws = damp(this.ws, si * SPIN_V, 9, dt);
    else {
      const t = unit * Math.round((this.spin + this.ws * 0.2) / unit);
      this.ws += (40 * (t - this.spin) - 11.5 * this.ws) * dt;
    }
    this.flip += this.wf * dt; this.spin += this.ws * dt;
  }

  air(inp, dt) {
    this.airT += dt; this.airTotal += dt;
    this.edge = damp(this.edge, 0, 5, dt);
    this.spray = 0;
    this.rotate(inp, dt);
    this.grab = inp.grab && this.airT > 0.12;
    if (this.grab) this.grabT += dt;
    this.vx += inp.steer * 3 * dt;
    // Railmagnet: hjälper till att träffa mitt på
    for (const r of RAILS) {
      const dx = r.x - this.x;
      if (this.s > r.s0 - 1.2 && this.s < r.s1 - 1.5 && Math.abs(dx) < r.catch + 0.5) {
        this.vx = damp(this.vx, dx * 5, 6, dt);
        const top = r.top(this.s);
        if (Math.abs(dx) < r.catch && this.s > r.s0 && this.y <= top + 0.03 && this.y > top - 0.45 && this.vy < r.slope * this.vs + 0.3) {
          if (Math.abs(wrap(this.flip, TAU)) > 0.9) return this.crash();
          this.mode = 'grind'; this.rail = r; this.grindT = 0; this.y = top; this.impact = 0.4;
          this.emit('grind'); return;
        }
      }
    }
    this.vy -= G * dt;
    this.x += this.vx * dt; this.s += this.vs * dt; this.y += this.vy * dt;
    // Tid kvar till marken, för slowmotion och kamera
    let t = 0;
    for (; t < 3; t += 0.06) if (this.y + this.vy * t - G / 2 * t * t < height(this.x + this.vx * t, this.s + this.vs * t)) break;
    this.ttl = t;
    this.slow = this.big && this.airT > 0.12 && t > 0.3 ? 0.42 : 1;

    const g = grad(this.x, this.s, this.g), fx = Math.sin(this.yaw), fs = Math.cos(this.yaw);
    this.pitch = damp(this.pitch, Math.atan(g.s * fs + g.x * fx), 2.2, dt);
    this.roll = damp(this.roll, Math.atan(g.x * fs - g.s * fx), 2.2, dt);
    const y = height(this.x, this.s);
    if (this.y <= y) this.land(y, g);
  }

  land(y, g) {
    const n = 1 / Math.sqrt(1 + g.x * g.x + g.s * g.s);
    const vn = (this.vy - g.x * this.vx - g.s * this.vs) * n; // fart in i marken
    this.y = y; this.slow = 1; this.grab = false;
    const err = Math.max(Math.abs(wrap(this.flip, TAU)), Math.abs(wrap(this.spin, Math.PI)) * 0.85);
    this.impact = clamp(-vn / 8, 0.12, 1.4);
    if (this.safeT <= 0 && (err > CRASH || vn < -14)) return this.crash();
    // Behåll farten längs backen, ta bort den rakt in i den
    this.vx += vn * n * g.x; this.vs += vn * n * g.s;
    this.mode = 'ground'; this.grade(err, vn);
    this.flip = wrap(this.flip, TAU); this.spin = wrap(this.spin, Math.PI);
    this.big = false; this.grinds = []; this.edge = 0;
  }

  /** Trickräkning för hela luftfärden (inklusive rail på vägen) */
  tricks() {
    const out = [], flips = Math.round(this.flip / TAU), half = Math.round(Math.abs(this.spin) / Math.PI);
    if (flips) {
      const n = Math.abs(flips), nm = flips > 0 ? 'Backflip' : 'Frontflip';
      out.push([(['', 'Dubbel ', 'Trippel '][n - 1] ?? n + 'x ') + nm, Math.round((flips > 0 ? 500 : 600) * n ** 1.35)]);
    }
    if (half) out.push([String(half * 180), Math.round(half === 1 ? 150 : 200 * half ** 1.2)]);
    if (this.grabT > 0.18) out.push(['Grab', Math.round(150 + 250 * Math.min(this.grabT, 1.6))]);
    for (const q of this.grinds) out.push(q);
    return out;
  }

  grade(err, vn) {
    const t = this.tricks();
    let kind = err < PERFECT ? 'perfect' : err < SKETCHY && vn > -11 ? 'ok' : 'sketchy';
    let pts = t.reduce((a, q) => a + q[1], 0);
    if (!t.length) {
      if (this.airTotal > 0.7) { this.score += Math.round(this.airTotal * 60); }
      this.emit('land', { kind: 'plain', air: this.airTotal, tricks: t, pts: 0, big: this.big });
      return;
    }
    const name = t.map((q) => q[0]).join(' + ');
    pts *= 1 + 0.3 * (t.length - 1);
    if (this.big) pts *= 1.5;
    pts *= kind === 'perfect' ? 1.25 : kind === 'sketchy' ? 0.6 : 1;
    if (this.used[name]) pts *= 0.6;
    this.used[name] = 1;
    this.chain = Math.min(5, this.chain + 1); this.bestChain = Math.max(this.bestChain, this.chain);
    pts = Math.round(pts * this.chain / 10) * 10;
    this.score += pts;
    if (!this.bestTrick || pts > this.bestTrick.pts) this.bestTrick = { name, pts };
    if (kind === 'perfect') { this.vs += 1.4; }
    if (kind === 'sketchy') { this.vs *= 0.82; this.vx *= 0.82; }
    this.emit('land', { kind, name, pts, mult: this.chain, air: this.airTotal, big: this.big });
  }

  grind(inp, dt) {
    const r = this.rail;
    this.grindT += dt; this.airTotal += dt;
    this.rotate({ flip: 0, spin: inp.spin }, dt);
    this.x = damp(this.x, r.x, 14, dt); this.vx = 0;
    this.vs += (-G * r.slope * 0.8 - 0.25 - 0.002 * this.vs * this.vs) * dt;
    this.vs = Math.max(this.vs, 4);
    this.s += this.vs * dt; this.y = r.top(this.s); this.vy = r.slope * this.vs;
    this.pitch = damp(this.pitch, Math.atan(r.slope), 12, dt); this.roll = damp(this.roll, 0, 12, dt);
    this.yaw = damp(this.yaw, 0, 8, dt);
    if (inp.hold) this.load = Math.min(1, this.load + dt / 0.3);
    const jump = this.wasHold && !inp.hold;
    if (jump || this.s > r.s1) {
      const side = Math.abs(wrap(this.spin, Math.PI)) > 0.7;
      this.grinds.push([(side ? 'Boardslide ' : '') + r.name, Math.round(180 + 260 * this.grindT + (side ? 120 : 0))]);
      const pop = jump ? 2.4 + 1.2 * this.load : 0.9;
      this.rail = null; this.takeoff(this.vy + pop, false, inp, false); this.y += 0.06;
    }
  }

  crash() {
    if (this.done || this.safeT > 0) { this.mode = 'ground'; this.y = height(this.x, this.s); this.flip = this.spin = 0; return; }
    this.mode = 'crash'; this.crashT = 0; this.crashes++; this.chain = 0; this.slow = 1; this.big = false;
    this.grab = false; this.load = 0; this.rail = null; this.grinds = [];
    this.crashV = this.speed; this.vy = 1.5 + this.speed * 0.1; this.wf = -5 - this.speed * 0.25; this.ws = 3;
    this.emit('crash');
  }

  crashed(dt) {
    this.crashT += dt;
    const g = grad(this.x, this.s, this.g), k = Math.exp(-1.7 * dt);
    this.vx *= k; this.vs *= k; this.vy -= G * dt;
    this.x += this.vx * dt; this.s += this.vs * dt; this.y += this.vy * dt;
    const y = height(this.x, this.s);
    if (this.y < y) { this.y = y; this.vy = Math.abs(this.vy) > 2 ? Math.abs(this.vy) * 0.3 : 0; }
    const w = Math.exp(-1.9 * this.crashT);
    this.flip += this.wf * w * dt; this.spin += this.ws * w * dt;
    this.pitch = damp(this.pitch, Math.atan(g.s), 6, dt); this.roll = damp(this.roll, 0, 6, dt);
    if (this.crashT > 1.7) this.respawn();
  }

  respawn() {
    // Upp igen, vid sidan av railar så man inte fastnar
    const c = center(this.s);
    this.x = clamp(this.x, c - HALF + 3, c + HALF - 3);
    Object.assign(this, { mode: 'ground', vx: 0, vs: 7, vy: 0, yaw: 0, steer: 0, flip: 0, spin: 0, wf: 0, ws: 0, safeT: 1.2, y: height(this.x, this.s), edge: 0, wasHold: false });
    this.emit('respawn');
  }

  collide() {
    const k = Math.floor(this.s / 8);
    for (let i = k - 1; i <= k + 1; i++) for (const o of this.obstacles.get(i) ?? []) {
      const dx = this.x - o.x, ds = this.s - o.s, r = o.r + 0.3, d2 = dx * dx + ds * ds;
      if (d2 > r * r || this.y - height(o.x, o.s) > 6) continue;
      const d = Math.sqrt(d2) || 1e-3;
      this.x = o.x + dx / d * r; this.s = o.s + ds / d * r;
      if (this.speed > 6 && this.safeT <= 0 && !this.done) { this.vx *= -0.2; this.vs *= 0.15; this.crash(); } else { this.vx += dx / d; }
      return;
    }
  }
}
const smoothT = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
