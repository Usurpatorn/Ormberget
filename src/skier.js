// Åkaren: lösa Blender-delar som sätts ihop till ett skelett. Benen löses med enkel IK
// så att knäna alltid arbetar mot skidorna, och kroppen fjädrar i landningen.
import * as THREE from 'three';
import { bake, WARM } from './world.js';
import { clamp, lerp } from './terrain.js';

const L = 0.45, ANKLE = 0.1, damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

// Poser. arm: [framåt, utåt, armbåge], ski: [x, y, z, nos upp, gir, roll] för vänster och höger
const S0 = [-0.15, 0, 0, 0, 0, 0], S1 = [0.15, 0, 0, 0, 0, 0];
const POSE = {
  'Safety': { h: 0.47, tor: 0.8, arm: [[0.4, 1.35, 0.3], [0.45, 0.3, 0.1]], ski: [[-0.12, 0, 0, 0.1, 0, 0], [0.14, 0.05, 0, 0.1, 0, 0]] },
  'Mute': { h: 0.46, tor: 0.95, arm: [[0.3, 1.45, 0.3], [0.95, -0.35, 0.1]], ski: [[-0.06, 0.06, -0.1, 0.15, -0.3, 0], [0.06, 0, 0, 0.15, 0.3, 0]], tw: -0.35 },
  'Japan': { h: 0.5, tor: 0.6, arm: [[-0.35, 0.3, 0.35], [1.6, 0.9, 0.2]], ski: [[-0.18, 0.12, 0.28, -0.55, -0.25, 0.3], [0.02, 0.12, 0.28, -0.55, -0.25, 0.3]], tw: 0.45 },
  'Tail grab': { h: 0.56, tor: 0.25, arm: [[0.8, 1.3, 0.3], [-0.95, 0.28, 0.1]], ski: [[-0.13, 0.05, -0.12, 0.65, 0, 0], [0.13, 0.05, -0.12, 0.65, 0, 0]] },
  'Nose grab': { h: 0.48, tor: 1.15, arm: [[1.25, 0.1, 0.1], [1.25, 0.1, 0.1]], ski: [[-0.12, 0.1, 0.12, -0.35, 0, 0], [0.12, 0.1, 0.12, -0.35, 0, 0]] },
  'Truckdriver': { h: 0.62, tor: 0.95, arm: [[1.15, 0.12, 0.05], [1.15, 0.12, 0.05]], ski: [[-0.14, 0.3, -0.5, 0.75, 0, 0], [0.14, 0.3, -0.5, 0.75, 0, 0]] },
  'Spread Eagle': { h: 0.74, tor: 0.05, arm: [[0.2, 1.75, 0.1], [0.2, 1.75, 0.1]], ski: [[-0.62, 0.2, 0, 0.1, 0.25, 0.45], [0.62, 0.2, 0, 0.1, -0.25, -0.45]] },
  'Daffy': { h: 0.8, tor: 0.1, arm: [[1.2, 0.9, 0.2], [-0.6, 1.1, 0.2]], ski: [[-0.12, 0.22, 0.52, -1.0, 0, 0], [0.12, 0.22, -0.55, 0.85, 0, 0]] },
  'Iron Cross': { h: 0.6, tor: 0.3, arm: [[0.1, 1.6, 0.05], [0.1, 1.6, 0.05]], ski: [[-0.03, 0.1, 0, 0.1, -0.65, 0], [0.03, 0.02, 0, 0.1, 0.65, 0]] },
  'Backscratcher': { h: 0.72, tor: -0.15, arm: [[2.7, 0.5, 0.2], [2.7, 0.5, 0.2]], ski: [[-0.12, 0.2, 0.3, -1.25, 0, 0], [0.12, 0.2, 0.3, -1.25, 0, 0]] },
  'Superman': { h: 0.9, tor: -0.12, arm: [[2.9, 0.18, 0], [2.9, 0.18, 0]], ski: [[-0.16, 0, 0.12, -0.5, 0, 0], [0.16, 0, 0.12, -0.5, 0, 0]], lay: -1.15 },
};

export class Skier {
  constructor(lib) {
    this.lamp = { value: 0 };
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uLamp = this.lamp; s.uniforms.uWarm = { value: WARM };
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLamp; uniform vec3 uWarm;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz); float w=.35+.65*saturate(dot(normal,up)*.55+dot(normal,normalize(vec3(.5,.2,.8)))*.5);
        reflectedLight.indirectDiffuse+=diffuseColor.rgb*uWarm*uLamp*w*1.9;`);
    };
    const geo = {}, part = (n, parent, x = 0, y = 0, z = 0) => {
      geo[n] ??= bake(lib[n]).solid;
      const m = new THREE.Mesh(geo[n], mat); m.castShadow = true; m.position.set(x, y, z); parent.add(m); return m;
    };
    this.root = new THREE.Group();                 // tyngdpunkt, roterar i trick
    this.body = new THREE.Group(); this.root.add(this.body); // origo vid skidorna
    this.root.rotation.order = 'YXZ';
    this.hip = part('Hip', this.body, 0, 0.9, 0);
    this.torso = part('Torso', this.hip, 0, 0.08, 0);
    this.head = part('Head', this.torso, 0, 0.58, 0);
    this.arms = [-1, 1].map((d) => {
      const up = part('UpperArm', this.torso, d * 0.215, 0.44, 0), fo = part('Forearm', up, 0, -0.28, 0), pole = part('Pole', fo, 0, -0.27, 0);
      up.rotation.order = 'ZXY'; return { d, up, fo, pole };
    });
    this.legs = [-1, 1].map((d) => {
      const th = part('Thigh', this.body), sh = part('Shin', th, 0, -L, 0), ski = part('Ski', this.body, d * 0.14, 0, 0);
      th.rotation.order = 'ZXY'; return { d, th, sh, ski };
    });
    this.p = { h: 0.78, tor: 0.35, armF: 0.6, armO: 0.35, elb: 0.9, grab: 0, wide: 0.14, lean: 0, twist: 0, cross: 0 };
    this.spring = 0; this.springV = 0;
    this.fa = [[0.6, 0.35, 0.9], [0.6, 0.35, 0.9]]; this.fs = [S0.slice(), S1.slice()]; this.tw = 0; this.lay = 0;
  }

  update(sim, dt, t, input) {
    const p = this.p, m = sim.mode, air = m === 'air', v = sim.speed;
    const rot = Math.min(1, Math.abs(sim.wf) / 5), spin = Math.min(1, Math.abs(sim.ws) / 6);
    // Fjädring: landningens stöt trycker ner höfterna, benen reser sig igen
    if (sim.impact > (this.lastImp ?? 0) + 0.05) this.springV -= sim.impact * 4.6;
    this.lastImp = sim.impact;
    const terrainJolt = m === 'ground' ? (sim.vy - (this.lvy ?? sim.vy)) * 0.05 : 0; this.lvy = sim.vy;
    this.springV += (-90 * this.spring - 11 * this.springV) * dt - clamp(terrainJolt, -0.4, 0.4);
    this.spring = clamp(this.spring + this.springV * dt, -0.36, 0.1);

    const T = { h: 0.73, tor: 0.5, armF: 0.75, armO: 0.32, elb: 0.95, wide: 0.15 };
    if (m === 'ground') {
      const e = Math.abs(sim.edge);
      T.h -= 0.05 * clamp(v / 18, 0, 1) + e * 0.08 + sim.load * 0.24; T.tor += sim.load * 0.45 + e * 0.12;
      T.armF += sim.load * -0.9; T.armO += e * 0.35; T.wide = 0.15 + e * 0.05;
      if (v < 3) { T.h = 0.86; T.tor = 0.15; T.armF = 0.35; }
    } else if (air) {
      T.h = lerp(0.74, 0.52, rot); T.tor = lerp(0.35, sim.wf > 0 ? 0.55 : 0.95, rot); T.armF = 0.5; T.armO = lerp(0.95, 0.3, Math.max(rot, spin)); T.elb = 0.5 + 0.8 * spin;
      if (sim.stretch > 0 && rot < 0.3) { T.h = 0.87; T.tor = 0.12; T.armF = 1.2; }  // sträck ut i avstampet
      if (sim.ttl < 0.28) { T.h = 0.85; T.tor = 0.3; T.armO = 0.7; } // sträck benen mot landningen
    } else if (m === 'grind') { T.h = 0.66; T.tor = 0.35; T.armO = 1.05; T.armF = 0.25; T.elb = 0.4; } else {
      T.h = 0.6 + 0.12 * Math.sin(t * 13); T.armO = 1.3 + Math.sin(t * 17) * 0.4; T.armF = Math.sin(t * 11); T.tor = 0.6;
    }
    const P = (air && POSE[sim.pose]) || null; if (P) { T.h = P.h; T.tor = P.tor; }
    if (m === 'grind' && sim.slide !== '50-50') T.h = 0.58;
    const pk = P ? 13 : 10;
    for (const k in T) p[k] = damp(p[k], T[k], pk, dt);
    p.lean = damp(p.lean, sim.edge, 14, dt); p.twist = damp(p.twist, m === 'ground' ? sim.yaw * 0.55 : clamp(sim.ws * 0.05, -0.45, 0.45), 9, dt);
    this.tw = damp(this.tw, P?.tw ?? 0, 12, dt); this.lay = damp(this.lay, P?.lay ?? 0, 8, dt);

    // Höfterna ligger inåt svängen, överkroppen rätas upp (vinkling)
    const h = clamp(p.h + this.spring, 0.36, 0.98), hipX = p.lean * 0.72 * h, hipY = h * Math.cos(p.lean * 0.6) + 0.04, hipZ = 0.02 + (0.88 - h) * 0.44;
    this.hip.position.set(hipX, hipY, hipZ); this.hip.rotation.set(-0.1 - (0.88 - h) * 0.3, -p.twist * 0.3 + this.tw * 0.4, -p.lean * 0.4);
    this.torso.rotation.set(-p.tor, p.twist * 0.8 + this.tw * 0.6, p.lean * 0.22);
    this.head.rotation.set(p.tor * 0.85 + 0.05, p.twist * 0.25, p.lean * 0.15);
    for (const [i, l] of this.legs.entries()) {
      const e = m === 'ground' ? -l.d * p.lean * 0.12 : 0, F = this.fs[i], W = P ? P.ski[i] : [l.d * p.wide, 0, e, air ? 0.06 * rot : 0, air ? -l.d * 0.05 : 0, 0];
      for (let k = 0; k < 6; k++) F[k] = damp(F[k], W[k], pk + 2, dt);
      l.ski.position.set(F[0], F[1], F[2]); l.ski.rotation.set(F[3], F[4], F[5] - p.lean * 0.95);
      // Ankeln sitter ovanför skidan i skidans egen lutning
      const ax = F[0], ay = F[1] + ANKLE * Math.cos(F[3]), az = F[2] + 0.03 + ANKLE * Math.sin(F[3]);
      const x0 = hipX + l.d * 0.095, y0 = hipY - 0.04, z0 = hipZ, dx = ax - x0, dy = ay - y0, dz = az - z0;
      const len = clamp(Math.hypot(dx, dy, dz), 0.2, 2 * L - 0.005), a = Math.acos(len / (2 * L));
      l.th.position.set(x0, y0, z0); l.th.rotation.set(Math.atan2(-dz, Math.hypot(dx, dy)) + a, 0, Math.atan2(dx, -dy)); l.sh.rotation.x = -2 * a;
    }
    for (const [i, a] of this.arms.entries()) {
      const sway = m === 'ground' ? Math.sin(t * 2.1 + a.d) * 0.05 : 0, F = this.fa[i], W = P ? P.arm[i] : [p.armF + p.tor * 0.5 + sway, p.armO - p.lean * a.d * 0.35, p.elb];
      for (let k = 0; k < 3; k++) F[k] = damp(F[k], W[k], pk + 3, dt);
      a.up.rotation.set(F[0], 0, a.d * F[1]); a.fo.rotation.set(F[2], 0, -a.d * 0.15); a.pole.rotation.set(-F[2] - F[0] - 0.75 - sim.load * 0.3, 0, a.d * 0.12);
    }

    // Kroppens läge i världen: rotera runt tyngdpunkten
    const cg = 0.75, r = this.root;
    r.position.set(sim.x, sim.y + cg, -sim.s);
    q1.setFromEuler(e1.set(sim.pitch, -sim.yaw, sim.roll * -1, 'YXZ')); q2.setFromAxisAngle(X, sim.flip + this.lay); q3.setFromAxisAngle(Y, -sim.spin - sim.off);
    r.quaternion.copy(q1).multiply(q2).multiply(q3); this.body.position.y = -cg;
    if (m === 'crash') r.position.y -= 0.3 * Math.min(1, sim.crashT * 2);
    r.visible = !(sim.safeT > 0 && sim.mode === 'ground' && Math.floor(t * 12) % 2);
  }

  /** Världspunkter för ljusbandet: ett smalt band per skida */
  tails() {
    const out = [];
    this.root.updateMatrixWorld();
    for (const l of this.legs) for (const x of [-0.05, 0.05]) { v1.set(x, 0.03, 0.75).applyMatrix4(l.ski.matrixWorld); out.push(v1.x, v1.y, v1.z); }
    return out;
  }
}
const v1 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), e1 = new THREE.Euler(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
