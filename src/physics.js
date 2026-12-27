// Åkfysik, trick och poäng. Fast tidssteg, ingen grafik: går att simulera i Node.
import { height, grad, center, clamp, lerp, JUMPS, RAILS, BOOSTS, HALF, FINISH } from './terrain.js';
import { ROT, PTS, rotName, GRABS, GRAB_STILL, STYLES, STYLE_STILL, SLIDES } from './tricks.js';

export const DT = 1 / 120;
const G = 9.81, TAU = Math.PI * 2;
const GA = 8.6;                         // lite lägre gravitation i luften: mer hängtid
const RATE = 1.7, RATE_MIN = 0.8;       // varv per sekund
const PERFECT = 0.1, SKETCHY = 0.55, CRASH = 1.15; // landningsfel i rad
export const FLOW_T = 12;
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
      x: 0, s: 0, y: height(0, 0), vx: 0, vs: 6, vy: 0, yaw: 0, steer: 0,
      mode: 'ground', load: 0, wasHold: false, popT: 0, popV: 0, clean: false, buf: null, bufT: 0, stretch: 0,
      flip: 0, spin: 0, wf: 0, ws: 0, pitch: 0, roll: 0, q: [], prog: 0, rate: 0, done_: [], off: 0,
      airT: 0, ttl: 0, big: false, jump: null, pose: null, poses: {}, grinds: [], grindT: 0, slide: '50-50', slideT: 0, rail: null,
      crashT: 0, safeT: 0, time: 0, score: 0, chain: 0, bestChain: 0, crashes: 0, bestTrick: null, airTotal: 0, maxAir: 0,
      done: false, finishT: 0, used: {}, book: new Set(), impact: 0, edge: 0, slow: 1, spray: 0,
      flow: 0, flowT: 0, orbsTaken: new Set(), orbRun: 0, orbT: 0, orbI: 0, boost: 0,
    });
  }

  get speed() { return Math.hypot(this.vx, this.vs); }

  step(inp) {
    const dt = DT;
    if (!this.done) this.time += dt;
    this.safeT = Math.max(0, this.safeT - dt);
    this.impact = Math.max(0, this.impact - dt * 3);
    this.boost = Math.max(0, this.boost - dt * 1.5);
    if (this.flowT > 0) { this.flowT -= dt; this.flow = Math.max(0, this.flowT / FLOW_T); if (this.flowT <= 0) this.emit('flowend'); }
    this.collect(dt);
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
    const maxYaw = lerp(1.05, 0.66, clamp(v / 24, 0, 1));
    // Utanför pisten tar djupsnön emot och skidorna söker sig tillbaka
    const side = this.x - center(this.s), out = clamp((Math.abs(side) - HALF) / 4, 0, 1);
    let turn = this.steer * maxYaw;
    // Siktehjälp: styr man inte själv dras man mjukt mot nästa hopp eller rail
    const next = JUMPS.find((j) => j.lip > this.s && j.lip - this.s < 62);
    if (next && Math.abs(steer) < 0.35) turn += clamp((next.x - this.x) / (next.flat ? Math.max(6, (next.lip - this.s) * 0.4) : Math.max(9, (next.lip - this.s) * 0.55)), -0.45, 0.45) * (1 - Math.abs(steer) / 0.35);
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
    f -= (0.13 + (inp.hold ? 0.0046 : 0.0056) * f * f + off * Math.max(0, f - 6) * 0.45 + (this.done ? f * 0.55 : 0)) * dt;
    if (f > 21) f -= (f - 21) * (this.boost ? 0.3 : 1.5) * dt; // mjukt fartotak
    f = Math.max(f, this.done ? 0 : 5);
    for (const b of BOOSTS) if (this.s > b.s0 && this.s < b.s1 && Math.abs(this.x - b.x) < b.hw && f < b.v) { f += 26 * dt; if (!this.boost) this.emit('boost'); this.boost = 1; }
    this.vx = f * fx + l2 * fs; this.vs = f * fs - l2 * fx;
    if (off > 0) this.vx -= Math.sign(side) * off * 9 * dt;
    this.edge = damp(this.edge, clamp((this.yaw - line) * v * 0.075, -0.85, 0.85), 8, dt);

    // Vid läppen poppar åkaren alltid själv. Laddar man och släpper vid kanten blir det högre.
    if (inp.hold) this.load = Math.min(1, this.load + dt / 0.35);
    if (inp.trick != null) { this.buf = inp.trick; this.bufT = 1.4; } // svep strax före kanten sparas
    this.bufT -= dt;
    let pop = 0;
    if (inp.release && !this.done) {
      const j = this.nextLip(20);
      if (j) { this.popT = 1; this.clean = j.lip - this.s < 7; this.popV = 0.6 + (this.clean ? 1.3 : 0.6) * this.load; } else pop = 2 + 1.8 * this.load;
    }
    if (!inp.hold) this.load = 0;
    this.popT -= dt;

    const vy = g.x * this.vx + g.s * this.vs;
    this.x += this.vx * dt; this.s += this.vs * dt;
    const y = height(this.x, this.s);
    const gy = (y - this.y) / dt;
    if (pop || vy - G * dt - gy > 0.14 + 0.02 * v) { // marken försvinner: vi flyger
      const lip = this.nextLip(-1.2, 0.2);
      if (lip && !lip.flat) {
        // Jämn fart över läppen gör att man alltid når fram till landningen
        const k = lerp(1, lip.v / Math.max(6, this.vs), 0.85);
        this.vs *= k; this.vx = this.vx * 0.3; this.yaw *= 0.3;
        pop = 1.2 + (this.popT > 0 ? this.popV : inp.hold ? 0.6 * this.load : 0);
        if (this.popT > 0 && this.clean) this.emit('pop');
        this.y += 0.02; this.takeoff(g.s * this.vs + pop, lip);
      } else {
        if (lip) { const k = lerp(1, 16 / Math.max(6, this.vs), 0.8); this.vs *= k; this.vx *= k; }
        this.y += (vy + pop * (lip ? 0.35 : 1)) * dt; this.takeoff(vy + pop * (lip ? 0.35 : 1), lip);
        if (pop && !lip) this.emit('ollie');
      }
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

  takeoff(vy, jump = null, fresh = true) {
    this.mode = 'air'; this.vy = vy; this.airT = 0; this.popT = 0; this.load = 0; this.stretch = 0.25;
    this.jump = jump; this.big = !!jump?.big; this.pose = null;
    if (fresh) {
      this.off = Math.abs(wrap(this.spin, TAU)) > 0.3 ? wrap(this.spin, TAU) : 0;
      this.clearTricks(); this.grinds = []; this.airTotal = 0;
    }
    this.ttl = this.predict();
    this.emit(this.big ? 'big' : 'takeoff', jump);
    if (this.buf != null && this.bufT > 0) this.queue(this.buf);
    this.buf = null;
  }

  clearTricks() { this.q = []; this.prog = 0; this.done_ = []; this.flip = 0; this.spin = 0; this.wf = this.ws = 0; this.rate = 0; this.poses = {}; }

  /** Ett svep = ett helt varv. Tar bara emot det som har en rimlig chans att hinnas med. */
  queue(dir) {
    const t = ROT[dir], rem = this.q.length - this.prog + 1;
    if (rem / RATE > (this.ttl - 0.08) * 1.12) { this.emit('nope'); return; }
    this.q.push(t); this.emit('trick', { n: this.q.length + this.done_.length });
  }

  rotate(dt) {
    this.off = damp(this.off, 0, 6, dt);
    if (this.q.length) {
      const t = this.q[0], rem = this.q.length - this.prog;
      // Farten anpassas så att hela serien är klar strax före landning
      let r = clamp(rem / Math.max(0.05, this.ttl - 0.32), RATE_MIN, RATE);
      if (this.q.length === 1) r = Math.min(r, 4.5 * (1 - this.prog) + 0.14); // öppna upp mjukt i slutet
      this.rate = this.rate > r ? r : damp(this.rate, r, 11, dt);
      this.prog += this.rate * dt;
      if (this.prog > 0.985) { this.prog = this.q.length > 1 ? this.prog - 1 : 0; this.done_.push(this.q.shift()); this.emit('spun', { n: this.done_.length }); }
      const p = this.q.length ? this.prog : 0, c = this.q[0] ?? t;
      this.flip = TAU * p * c.f; this.spin = TAU * p * c.s; this.wf = TAU * this.rate * c.f; this.ws = TAU * this.rate * c.s;
    } else { this.wf = damp(this.wf, 0, 9, dt); this.ws = damp(this.ws, 0, 9, dt); this.rate = 0; this.flip = damp(this.flip, 0, 14, dt); this.spin = damp(this.spin, 0, 14, dt); }
  }

  predict() {
    let t = 0;
    for (; t < 7; t += 0.07) if (this.y + this.vy * t - GA / 2 * t * t < height(this.x + this.vx * t, this.s + this.vs * t)) break;
    return t;
  }

  air(inp, dt) {
    this.airT += dt; this.airTotal += dt; this.stretch -= dt;
    this.edge = damp(this.edge, 0, 5, dt); this.spray = 0;
    this.ttl = this.predict();
    if (inp.trick != null) this.queue(inp.trick);
    this.rotate(dt);
    // Poser: höger tumme håller en grabb, vänster en stil. Släpper själv inför landningen.
    let pose = null;
    if (this.airT > 0.1 && this.ttl > 0.26) {
      if (inp.style != null) pose = inp.style < 0 ? STYLE_STILL : STYLES[inp.style];
      else if (inp.grab != null) pose = inp.grab < 0 ? GRAB_STILL : GRABS[inp.grab];
    }
    if (pose) this.poses[pose] = (this.poses[pose] ?? 0) + dt;
    this.pose = pose;
    // I hoppen hålls man kvar över landningen
    if (this.jump && !this.jump.flat) this.vx = damp(this.vx, clamp((this.jump.x - this.x) * 0.7, -4, 4) + inp.steer * 3, 2, dt); else this.vx += inp.steer * 3 * dt;
    for (const r of RAILS) {
      const dx = r.x - this.x;
      if (this.s > r.s0 - 1.2 && this.s < r.s1 - 1.5 && Math.abs(dx) < r.catch + 0.5) {
        this.vx = damp(this.vx, dx * 5, 6, dt);
        const top = r.top(this.s);
        if (Math.abs(dx) < r.catch && this.s > r.s0 && this.y <= top + 0.03 && this.y > top - 0.45 && this.vy < r.slope * this.vs + 0.3) {
          this.clearTricks(); this.off = 0;
          this.mode = 'grind'; this.rail = r; this.grindT = 0; this.slide = '50-50'; this.slideT = 0; this.y = top; this.impact = 0.4; this.pose = null;
          this.emit('grind'); return;
        }
      }
    }
    this.vy -= GA * dt;
    this.x += this.vx * dt; this.s += this.vs * dt; this.y += this.vy * dt;
    this.slow = this.big && this.airT > 0.35 && this.ttl > 0.9 ? 0.6 : 1;
    const g = grad(this.x, this.s, this.g), fx = Math.sin(this.yaw), fs = Math.cos(this.yaw);
    this.pitch = damp(this.pitch, Math.atan(g.s * fs + g.x * fx), 2, dt);
    this.roll = damp(this.roll, Math.atan(g.x * fs - g.s * fx), 2, dt);
    const y = height(this.x, this.s);
    if (this.y <= y) this.land(y, g);
  }

  land(y, g) {
    const n = 1 / Math.sqrt(1 + g.x * g.x + g.s * g.s);
    const vn = (this.vy - g.x * this.vx - g.s * this.vs) * n; // fart in i marken
    this.y = y; this.slow = 1; this.pose = null;
    const p = this.q.length ? this.prog : 0, left = Math.max(0, this.q.length - 1), err = left ? 3 : TAU * Math.min(p, 1 - p);
    this.impact = clamp(-vn / 9, 0.12, 1.5);
    if (this.safeT <= 0 && err > CRASH) return this.crash();
    if (p > 0.5) this.done_.push(this.q[0]);
    this.vx += vn * n * g.x; this.vs += vn * n * g.s;
    this.mode = 'ground'; this.maxAir = Math.max(this.maxAir, this.airTotal); this.grade(err);
    this.flip = wrap(this.flip, TAU); this.spin = wrap(this.spin + this.off, TAU); this.off = 0;
    this.q = []; this.prog = 0; this.big = false; this.grinds = []; this.edge = 0; this.buf = null;
  }

  /** Allt som gjorts sedan avstampet (inklusive rail på vägen): [namn, poäng] */
  tricks() {
    const out = this.grinds.slice(), c = {};
    for (const t of this.done_) c[t.k] = (c[t.k] ?? 0) + 1;
    for (const k in c) { let p = 0; for (let i = 0; i < c[k]; i++) p += PTS[k] * (1 + 0.3 * i); out.push([rotName(k, c[k]), Math.round(p)]); }
    for (const k in this.poses) if (this.poses[k] > 0.18) out.push([k, Math.round(200 + 220 * Math.min(this.poses[k], 2.5))]);
    return out;
  }

  addFlow(v) {
    if (this.flowT > 0) return;
    this.flow = Math.min(1, this.flow + v);
    if (this.flow >= 1) { this.flowT = FLOW_T; this.emit('flow'); }
  }

  grade(err) {
    const t = this.tricks(), kind = err < PERFECT ? 'perfect' : err < SKETCHY ? 'ok' : 'sketchy';
    if (!t.length) {
      if (this.airTotal > 0.7) this.score += Math.round(this.airTotal * 60);
      this.emit('land', { kind: 'plain', big: this.big }); return;
    }
    const name = t.map((q) => q[0]).join(' + ');
    let pts = t.reduce((a, q) => a + q[1], 0) * (1 + 0.25 * (t.length - 1)) * (kind === 'perfect' ? 1.25 : kind === 'sketchy' ? 0.6 : 1);
    if (this.used[name]) pts *= 0.6;
    this.used[name] = 1;
    const fresh = t.map((q) => q[0]).filter((q) => !this.book.has(q)); for (const q of t) this.book.add(q[0]);
    this.chain = Math.min(10, this.chain + 1); this.bestChain = Math.max(this.bestChain, this.chain);
    pts = Math.round(pts * (1 + 0.5 * (this.chain - 1)) * (this.flowT > 0 ? 2 : 1) / 10) * 10;
    this.score += pts; this.addFlow(0.13 + 0.09 * t.length + 0.05 * this.done_.length);
    if (!this.bestTrick || pts > this.bestTrick.pts) this.bestTrick = { name, pts };
    if (kind === 'perfect') this.vs += 1.4;
    if (kind === 'sketchy') { this.vs *= 0.82; this.vx *= 0.82; }
    this.emit('land', { kind, name, pts, mult: this.chain, air: this.airTotal, big: this.big || this.done_.length > 2, fresh });
  }

  /** Ljuskorn att samla: på rad ger de stigande poäng */
  collect(dt) {
    this.orbT -= dt; if (this.orbT <= 0) this.orbRun = 0;
    const O = this.orbs; if (!O) return;
    while (this.orbI < O.length && O[this.orbI].s < this.s - 3) this.orbI++;
    for (let i = this.orbI; i < O.length && O[i].s < this.s + 3; i++) {
      const o = O[i]; if (this.orbsTaken.has(i)) continue;
      if (Math.abs(o.x - this.x) < 1.8 && Math.abs(o.s - this.s) < 1.6 && Math.abs(o.y - this.y - 0.9) < 2.6) {
        this.orbsTaken.add(i); this.orbRun = Math.min(12, this.orbRun + 1); this.orbT = 2;
        this.score += 20 + 10 * this.orbRun; this.addFlow(0.012); this.emit('orb', { o, n: this.orbRun });
      }
    }
  }

  grind(inp, dt) {
    const r = this.rail;
    this.grindT += dt; this.airTotal += dt; this.slideT += dt;
    if (inp.trick != null) {
      if (r.s1 - this.s < 4.5) { this.buf = inp.trick; this.bufT = 1; } // sent svep: trick ut från railen
      else { const n = SLIDES[inp.trick]; this.endSlide(); this.slide = n === this.slide ? '50-50' : n; this.emit('slide'); }
    }
    const side = this.slide === 'Boardslide' ? Math.PI / 2 : 0;
    this.off = damp(this.off, side, 11, dt); this.flip = this.spin = 0;
    this.x = damp(this.x, r.x, 14, dt); this.vx = 0;
    this.vs += (-G * r.slope * 0.8 - 0.25 - 0.002 * this.vs * this.vs) * dt;
    this.vs = Math.max(this.vs, 6);
    this.s += this.vs * dt; this.y = r.top(this.s); this.vy = r.slope * this.vs;
    this.pitch = damp(this.pitch, Math.atan(r.slope) + (this.slide === 'Nosepress' ? -0.22 : this.slide === 'Tailpress' ? 0.26 : 0), 12, dt); this.roll = damp(this.roll, 0, 12, dt);
    this.yaw = damp(this.yaw, 0, 8, dt);
    if (inp.hold) this.load = Math.min(1, this.load + dt / 0.3);
    if (inp.release || this.s > r.s1) {
      this.endSlide(); this.endSlides(r);
      const pop = inp.release ? 3 + 1.4 * this.load : 2.6;
      this.rail = null; this.y += 0.06; this.takeoff(this.vy + pop, null, false);
    }
  }

  endSlide() { if (this.slideT > 0.12) (this.slides ??= []).push([this.slide, this.slideT]); this.slideT = 0; }
  endSlides(r) {
    const m = {}; for (const [n, t] of this.slides ?? []) m[n] = (m[n] ?? 0) + t; this.slides = [];
    if (Object.keys(m).length > 1) delete m['50-50'];
    for (const n in m) this.grinds.push([n, Math.round((n === '50-50' ? 180 : 320) + 260 * m[n])]);
  }

  crash() {
    if (this.done || this.safeT > 0) { this.clearTricks(); this.off = 0; this.mode = 'ground'; this.y = height(this.x, this.s); this.flip = this.spin = 0; return; }
    this.mode = 'crash'; this.crashT = 0; this.crashes++; this.chain = 0; this.slow = 1; this.big = false;
    this.pose = null; this.load = 0; this.rail = null; this.grinds = []; this.q = []; this.done_ = []; this.prog = 0; this.off = 0; this.buf = null;
    if (this.flowT <= 0) this.flow *= 0.5;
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
    if (this.crashT > 1.25) this.respawn();
  }

  respawn() {
    // Upp igen, vid sidan av railar så man inte fastnar
    const c = center(this.s);
    this.x = clamp(this.x, c - HALF + 3, c + HALF - 3);
    Object.assign(this, { mode: 'ground', vx: 0, vs: 11, vy: 0, yaw: 0, steer: 0, flip: 0, spin: 0, wf: 0, ws: 0, q: [], prog: 0, done_: [], poses: {}, off: 0, safeT: 1.2, y: height(this.x, this.s), edge: 0, wasHold: false });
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
