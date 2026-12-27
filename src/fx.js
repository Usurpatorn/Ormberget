// Snösprut, skidspår och snöfall.
import * as THREE from 'three';
import { height, lampLight } from './terrain.js';
import { glowPoints } from './world.js';

export class Fx {
  constructor(scene) {
    const n = this.n = 480; this.i = 0;
    this.pos = new Float32Array(n * 3).fill(-999); this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.dat = new Float32Array(n * 3);
    const g = this.g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('dat', new THREE.BufferAttribute(this.dat, 3).setUsage(THREE.DynamicDrawUsage));
    const p = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uH: glowPoints.h },
      vertexShader: `attribute vec3 dat; varying vec2 v; uniform float uH; void main(){ v=dat.yz; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=min(uH*.12,dat.x*uH/-p.z); }`,
      fragmentShader: `varying vec2 v; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.1,r)*v.x; if(a<.01) discard;
        gl_FragColor=vec4(mix(vec3(.62,.72,.9),vec3(1.,.9,.76),clamp(v.y,0.,1.)),a); }` }));
    p.frustumCulled = false; p.renderOrder = 6; scene.add(p);

    // Spår: ringbuffert av små fyrhörningar, ett band per skida
    const m = this.m = 520; this.ti = 0; this.last = [null, null];
    this.tp = new Float32Array(m * 12); const ix = []; for (let i = 0; i < m; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    const tg = this.tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(this.tp, 3).setUsage(THREE.DynamicDrawUsage)); tg.setIndex(ix);
    const tr = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: 0x2a3b58, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    tr.frustumCulled = false; tr.renderOrder = 1; scene.add(tr);

    // Ljusband efter skidorna i luften
    this.rn = 34; this.rp = new Float32Array(this.rn * 4 * 3); this.hist = [];
    const rg = this.rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(this.rp, 3).setUsage(THREE.DynamicDrawUsage));
    const ra = new Float32Array(this.rn * 4), ri = []; for (let i = 0; i < this.rn; i++) for (let j = 0; j < 4; j++) ra[i * 4 + j] = 1 - i / (this.rn - 1);
    for (let i = 0; i < this.rn - 1; i++) for (const k of [0, 2]) { const a = i * 4 + k; ri.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); }
    rg.setAttribute('a', new THREE.BufferAttribute(ra, 1)); rg.setIndex(ri); this.ru = { k: { value: 0 }, c: { value: new THREE.Color(0.15, 0.8, 0.55) } };
    const rm = new THREE.Mesh(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: this.ru,
      vertexShader: 'attribute float a; varying float v; void main(){ v=a; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float v; uniform float k; uniform vec3 c; void main(){ gl_FragColor=vec4(c*v*v*k,1.); }' }));
    rm.frustumCulled = false; rm.renderOrder = 6; scene.add(rm);

    // Snöfall i en låda som följer kameran
    const sn = 800, sp = new Float32Array(sn * 3); for (let i = 0; i < sn * 3; i++) sp[i] = Math.random() * 40;
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.su = { t: { value: 0 }, cam: { value: new THREE.Vector3() }, uH: glowPoints.h };
    const s = new THREE.Points(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.su,
      vertexShader: `uniform float t,uH; uniform vec3 cam; varying float a; void main(){ vec3 p=position; p.y-=t*(1.1+fract(p.x)*.7); p.x+=sin(t*.6+position.z)*.7+t*.35; p=mod(p-cam,40.)-20.+cam;
        vec4 q=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*q; float d=-q.z; gl_PointSize=clamp(.05*uH/d,1.2,uH*.012); a=smoothstep(.6,3.,d)*smoothstep(20.,9.,d)*.6; }`,
      fragmentShader: 'varying float a; void main(){ float r=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(.86,.91,1.,a*smoothstep(1.,.2,r)); }' }));
    s.frustumCulled = false; s.renderOrder = 7; scene.add(s);
  }

  puff(x, y, z, vx, vy, vz, size, life, lit) {
    const i = this.i = (this.i + 1) % this.n, k = i * 3;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z; this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz;
    this.life[i] = life; this.dat[k] = size; this.dat[k + 2] = lit;
  }

  burst(sim, n, pow) {
    const l = lampLight(sim.x, sim.s);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = Math.random() * pow; this.puff(sim.x + Math.cos(a) * 0.4, sim.y + 0.1, -sim.s + Math.sin(a) * 0.6, sim.vx * 0.55 + Math.cos(a) * r, 0.6 + Math.random() * pow * 0.8, -sim.vs * 0.55 + Math.sin(a) * r, 0.1 + Math.random() * 0.22, 0.5 + Math.random() * 0.6, l); }
  }

  clear() { this.tp.fill(0); this.tg.attributes.position.needsUpdate = true; this.last = [null, null]; this.life.fill(0); this.hist = []; }

  ribbon(sim, skier, dt) {
    const on = (sim.mode === 'air' && sim.airT > 0.05) || sim.mode === 'grind' || sim.flowT > 0;
    this.ru.k.value += ((on ? 0.62 : 0) - this.ru.k.value) * Math.min(1, dt * 7);
    if (sim.flowT > 0) this.ru.c.value.setRGB(1, 0.62, 0.2); else this.ru.c.value.setRGB(0.15, 0.8, 0.55);
    if (dt <= 0) return; this.rt = (this.rt ?? 0) + dt; const h = this.hist, p = skier.tails(); if (this.rt > 0.016 || !h.length) { h.unshift(p); this.rt = 0; if (h.length > this.rn) h.pop(); } else h[0] = p;
    for (let i = 0; i < this.rn; i++) this.rp.set(h[Math.min(i, h.length - 1)], i * 12);
    this.rg.attributes.position.needsUpdate = true;
  }

  update(sim, dt, t, cam) {
    this.su.t.value = t; this.su.cam.value.copy(cam.position);
    if (sim.mode === 'ground' && dt > 0) {
      const v = sim.speed, lit = lampLight(sim.x, sim.s), fx = Math.sin(sim.yaw), fs = Math.cos(sim.yaw);
      // Sprutet går utåt i svängen, från bakre delen av skidorna
      const out = -Math.sign(sim.edge || 1), amt = (sim.spray * 150 + Math.abs(sim.edge) * v * 7 + v * 0.5) * dt; this.acc = (this.acc ?? 0) + amt;
      while (this.acc > 1) {
        this.acc--; const q = Math.random(), b = -0.7 * q, side = (Math.random() < 0.5 ? -1 : 1) * 0.15, e = 0.4 + sim.spray + Math.abs(sim.edge);
        this.puff(sim.x + fx * b + fs * side, sim.y + 0.05, -(sim.s + fs * b - fx * side), sim.vx * 0.45 + fs * out * e * 2.6 * Math.random(), (0.5 + 1.7 * e) * Math.random(), -(sim.vs * 0.45 - fx * out * e * 2.6 * Math.random()), 0.07 + 0.16 * Math.random() * (0.6 + e), 0.35 + 0.5 * Math.random(), lit);
      }
      for (const [i, d] of [-0.15, 0.15].entries()) {
        const x = sim.x + fs * d - fx * 0.5, s = sim.s - fx * d - fs * 0.5, w = 0.036 + Math.min(0.12, sim.spray * 0.12), L = this.last[i];
        if (L && Math.hypot(x - L.x, s - L.s) < 0.45) continue;
        const now = { x, s, a: [x - fs * w, s + fx * w], b: [x + fs * w, s - fx * w] };
        if (L && Math.hypot(x - L.x, s - L.s) < 2.5) {
          const k = this.ti * 12, up = 0.025; this.ti = (this.ti + 1) % this.m;
          for (const [j, q] of [L.a, L.b, now.a, now.b].entries()) this.tp.set([q[0], height(q[0], q[1]) + up, -q[1]], k + j * 3);
          this.tg.attributes.position.needsUpdate = true;
        }
        this.last[i] = now;
      }
    } else this.last = [null, null];
    for (let i = 0; i < this.n; i++) {
      const k = i * 3; if (this.life[i] <= 0) { this.dat[k + 1] = 0; continue; }
      this.life[i] -= dt; const d = Math.exp(-1.8 * dt); this.vel[k] *= d; this.vel[k + 2] *= d; this.vel[k + 1] -= 4.2 * dt;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      this.dat[k] += dt * 0.32; this.dat[k + 1] = Math.min(0.6, this.life[i] * 1.3);
    }
    this.g.attributes.position.needsUpdate = this.g.attributes.dat.needsUpdate = true;
  }
}
