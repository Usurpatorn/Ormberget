// Allt synligt utom åkaren: terräng med inbakat ljus, skog, lift, by, himmel, stad.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { height, grad, center, lampLight, smooth, lerp, clamp, JUMPS, RAILS, LAMPS, VILLAGE, PULKA, HALF, LIFT_X, FINISH, END, BOOSTS } from './terrain.js';

export const FOG = new THREE.Color(0x24324a);
export const MOON = new THREE.Vector3(-0.5, 0.68, -0.52).normalize();
export const WARM = new THREE.Color(1.0, 0.66, 0.34);
let seed = 11;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), SC = new THREE.Vector3(), C = new THREE.Color();
export const time = { value: 0 }, flowU = { value: 0 };

/** Slår ihop en glTF-nod till en geometri med vertexfärger, plus en lysande del. */
export function bake(root) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(), solid = [], glow = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone().applyMatrix4(M4.multiplyMatrices(inv, o.matrixWorld)), n = g.attributes.position.count;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const col = new Float32Array(n * 3), c = o.material.color;
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    (o.material.name.startsWith('glow') ? glow : solid).push(g);
  });
  return { solid: solid.length ? mergeGeometries(solid) : null, glow: glow.length ? mergeGeometries(glow) : null };
}

const tint = (l, c = C) => c.setRGB(1.5 + 4.6 * l, 1.55 + 3.1 * l, 1.65 + 1.5 * l);

// Fejkad strålkastarglöd: punkter som inte försvinner i dimman utan bara blir mindre
export function glowPoints(list) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((p) => p.p), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(list.flatMap((p) => p.c), 3));
  g.setAttribute('size', new THREE.Float32BufferAttribute(list.map((p) => p.r), 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uH: glowPoints.h }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 color; attribute float size; uniform float uH; varying vec3 vC;
      void main(){ vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p;
      float d=-p.z; gl_PointSize=clamp(size*uH*projectionMatrix[1][1]/d,2.5,uH*.7);
      vC=color*mix(1.,.45,smoothstep(60.,700.,d))*smoothstep(1.,9.,d); }`,
    fragmentShader: `varying vec3 vC; void main(){ float r=length(gl_PointCoord-.5)*2.; if(r>1.) discard;
      float a=pow(1.-r,3.2)*.75+smoothstep(.13,.03,r); gl_FragColor=vec4(vC*a,1.); }`,
  });
  const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 5; return o;
}
glowPoints.h = { value: 800 };

function snowTexture() {
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d'), im = x.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const rib = 0.5 + 0.5 * Math.cos(i / n * Math.PI * 2 * 24); // manchester från pistmaskinen
    const k = (j * n + i) * 4, no = Math.random();
    im.data[k] = 190 + 65 * rib; im.data[k + 1] = 190 + 65 * no; im.data[k + 2] = 0; im.data[k + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

export function buildWorld(scene, lib, sim) {
  const chunks = [], world = {};
  const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.6, 1.5, 1.4) });
  const statics = [], staticGlow = [], glows = [];

  // ---------- Skog ----------
  const trees = [];
  const addTree = (x, s, h) => trees.push({ x, s, h, k: h < 0.72 ? 2 : rnd() < 0.5 ? 0 : 1, r: rnd() * 6.28 });
  for (let s = -52; s < END + 45; s += 4.4) for (const side of [-1, 1]) for (let o = 0; o < 11; o++) {
    const off = HALF + 5.5 + o * 4.2 + (o > 5 ? (o - 5) * 3 : 0) + rnd() * 3.4, ss = s + rnd() * 4;
    const x = center(ss) + side * off, a = Math.abs(x);
    if (Math.abs(x - LIFT_X) < 4.6 && ss < FINISH + 26) continue;
    if (x > 26 && x < 74 && ss > FINISH - 90 && ss < FINISH + 58) continue;      // pulkbacken
    if (ss > FINISH - 30 && a < 48) continue;                            // byn
    if (rnd() < 0.1) continue;
    addTree(x, ss, 0.62 + rnd() * 0.75);
  }
  for (let i = 0; i < 90; i++) addTree((rnd() - 0.5) * 210, END + 6 + rnd() * 50, 0.8 + rnd() * 0.6);
  for (const t of trees) if (Math.abs(t.x - center(t.s)) < HALF + 14) sim.addObstacle(t.x, t.s, 0.35);

  // Mjuka skuggor från månen, inbakade i ett metergrid
  const SW = 220, SH = END + 150, S0 = -70, map = new Float32Array(SW * SH).fill(1);
  const splat = (x, s, r, k) => {
    for (let j = Math.floor(s - r); j <= s + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) {
      const a = i + SW / 2, b = j - S0; if (a < 0 || b < 0 || a >= SW || b >= SH) continue;
      const d = Math.hypot(i - x, j - s) / r; if (d < 1) map[b * SW + a] *= 1 - k * (1 - d * d);
    }
  };
  const hx = -MOON.x / MOON.y, hs = MOON.z / MOON.y;
  const cast = (x, s, h, r) => { for (let t = 0; t < 1; t += 0.12) splat(x + hx * h * t, s + hs * h * t, r * (1 - t) + 0.9, 0.3); };
  for (const t of trees) if (Math.abs(t.x) < 100) { cast(t.x, t.s, 9.5 * t.h, 2.4); splat(t.x, t.s, 2.6, 0.35); }
  cast(VILLAGE.lodge.x, VILLAGE.lodge.s, 5, 5);
  const shadow = (x, s) => {
    const a = clamp(x + SW / 2, 0, SW - 2), b = clamp(s - S0, 0, SH - 2), i = a | 0, j = b | 0, u = a - i, v = b - j;
    return lerp(lerp(map[j * SW + i], map[j * SW + i + 1], u), lerp(map[(j + 1) * SW + i], map[(j + 1) * SW + i + 1], u), v);
  };

  const kinds = ['SpruceA', 'SpruceB', 'SpruceC'].map((n) => bake(lib[n]).solid);
  const far = [7, 9.5, 4.2].map((h, i) => { // enkla granar på håll
    const a = new THREE.ConeGeometry([2, 2.1, 1.5][i], h, 5, 1, true).translate(0, h / 2 + 1, 0).toNonIndexed(), n = a.attributes.position.count;
    a.deleteAttribute('uv'); a.computeVertexNormals();
    const c = new Float32Array(n * 3); for (let k = 0; k < n; k++) { const f = k % 6 < 3 ? 0 : .06; c.set([.09 + f, .14 + f, .15 + f], k * 3); }
    a.setAttribute('color', new THREE.BufferAttribute(c, 3)); return a;
  });
  const CH = 64;
  for (let c = -1; c < 43; c++) for (let k = 0; k < 3; k++) {
    const l = trees.filter((t) => Math.floor(t.s / CH) === c && t.k === k); if (!l.length) continue;
    const a = new THREE.InstancedMesh(kinds[k], solidMat, l.length), b = new THREE.InstancedMesh(far[k], solidMat, l.length);
    l.forEach((t, i) => {
      E.set((rnd() - 0.5) * 0.07, t.r, (rnd() - 0.5) * 0.07);
      M4.compose(V.set(t.x, height(t.x, t.s) - 0.15, -t.s), Q.setFromEuler(E), SC.set(t.h, t.h * (0.92 + rnd() * 0.2), t.h));
      a.setMatrixAt(i, M4); b.setMatrixAt(i, M4); tint(Math.min(1.1, lampLight(t.x, t.s)) * 0.85); a.setColorAt(i, C); b.setColorAt(i, C);
    });
    a.computeBoundingSphere(); b.computeBoundingSphere(); scene.add(a, b);
    chunks.push({ s: (c + 0.5) * CH, near: a, far: b });
  }

  // ---------- Terräng ----------
  const rows = [];
  for (let s = -60; s < END + 60;) { rows.push(s); s += JUMPS.some((j) => s > j.lip - j.L - 2 && s < j.lip + 4) ? 1 : 2.5; }
  for (const j of JUMPS) rows.push(j.lip - 0.45, j.lip, j.lip + 0.02);
  rows.sort((a, b) => a - b);
  const cols = []; for (let o = -16; o <= 16; o++) cols.push(o);
  for (let o = 18; o < 74; o += o < 24 ? 2 : 4) cols.push(o, -o); cols.push(90, -90, 125, -125, 190, -190); cols.sort((a, b) => a - b);
  const W = cols.length, tex = snowTexture(), g = { x: 0, s: 0 };
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTex = { value: tex }; sh.uniforms.uWarm = { value: WARM }; sh.uniforms.uTime = time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aBake; varying vec3 vBake; varying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBake=aBake; vW=position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vBake; varying vec3 vW; uniform sampler2D uTex; uniform vec3 uWarm; uniform float uTime;
      float h21(vec2 p){ p=fract(p*vec2(.1031,.1130)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*13.7); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float dist=length(vW-cameraPosition);
      vec2 tx=texture2D(uTex,vW.xz*vec2(.25,.21)).rg; float big=texture2D(uTex,vW.xz*.013).g;
      float det=1.-smoothstep(7.,34.,dist);
      diffuseColor.rgb*=mix(1.,mix(tx.g*.85+.1,tx.r,vBake.z),.62*det+.03)*(.93+.12*big);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      vec3 full=BRDF_Lambert(diffuseColor.rgb)*directionalLights[0].color*saturate(dot(normal,directionalLights[0].direction));
      float sun=clamp(dot(reflectedLight.directDiffuse,vec3(1.))/max(dot(full,vec3(1.)),1e-4),0.,1.);
      reflectedLight.directDiffuse*=vBake.x;
      reflectedLight.indirectDiffuse*=.36+.34*vBake.x;
      float lamp=vBake.y*mix(.45,1.,sun);
      reflectedLight.indirectDiffuse+=diffuseColor.rgb*uWarm*lamp*1.15;
      // Glitter: korn som blixtrar till när kameran rör sig
      if(dist<34.){ vec2 q=vW.xz*17.; vec2 id=floor(q); float r=h21(id); float r2=h21(id+71.3);
        vec3 vd=normalize(cameraPosition-vW);
        float tw=fract(r*7.+dot(vd,vec3(5.1,3.3,4.7))*(1.5+r2*2.));
        float dotp=smoothstep(.42,.1,length(fract(q)-.5));
        float sp=step(.955,r2)*smoothstep(.12,0.,abs(tw-.5))*dotp*(1.-smoothstep(14.,34.,dist));
        reflectedLight.indirectDiffuse+=mix(vec3(.55,.7,1.),uWarm*1.5,clamp(vBake.y,0.,1.))*sp*(.5+1.6*vBake.y)*mix(.4,1.,sun); }`);
  };
  for (let a = 0; a < rows.length - 1; a += 48) {
    const b = Math.min(rows.length - 1, a + 48), n = (b - a + 1) * W, P = new Float32Array(n * 3), Nn = new Float32Array(n * 3), B = new Float32Array(n * 3), Cc = new Float32Array(n * 3), I = [];
    for (let r = a, v = 0; r <= b; r++) for (let c = 0; c < W; c++, v++) {
      const s = rows[r], x = center(s) + cols[c], o = Math.abs(cols[c]);
      const lip = JUMPS.find((j) => s > j.lip && s - j.lip < 0.05); // raden direkt efter läppen
      grad(x, lip ? s + 0.07 : s, g);
      P.set([x, height(x, s), -s], v * 3);
      V.set(-g.x, 1, g.s).normalize(); Nn.set([V.x, V.y, V.z], v * 3);
      const groom = 1 - smooth(HALF - 1.5, HALF + 0.5, o), l = lampLight(x, s);
      B.set([shadow(x, s), Math.min(1.5, l) * lerp(0.75, 1, groom), groom], v * 3);
      let cr = [0.84, 0.89, 0.97];
      // Blå färglinjer på avhoppen och tunna i landningen, som i en riktig park
      for (const j of JUMPS) if (Math.abs(x - j.x) < j.hw + 0.4 && (Math.abs(s - j.lip + 0.2) < 0.3)) cr = [0.12, 0.3, 0.62];
      for (const j of JUMPS) if (!j.flat && s > j.lip - j.L && s <= j.lip && Math.abs(Math.abs(x - j.x) - j.hw) < 0.55) cr = [0.12, 0.3, 0.62];
      for (const j of JUMPS) if (j.deck > 10 && Math.abs(s - j.lip - j.deck) < 1.3 && Math.abs(x - j.x) < j.hw) cr = [0.3, 0.5, 0.8];
      Cc.set(cr, v * 3);
      if (r < b && c < W - 1) I.push(v, v + 1, v + W, v + 1, v + W + 1, v + W);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
    geo.setAttribute('aBake', new THREE.BufferAttribute(B, 3)); geo.setAttribute('color', new THREE.BufferAttribute(Cc, 3)); geo.setIndex(I);
    const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; scene.add(m);
    chunks.push({ s: (rows[a] + rows[b]) / 2, near: m });
  }
  const plain = new THREE.Mesh(new THREE.CircleGeometry(2400, 24).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x8fa0b8 }));
  plain.position.set(0, -1.2, 0); world.plain = plain; scene.add(plain);

  // ---------- Fasta föremål ----------
  const cache = {}, get = (n) => (cache[n] ??= bake(lib[n]));
  const put = (name, x, s, { rot = 0, pitch = 0, y = height(x, s), scale = 1, sz = 1, light = lampLight(x, s) } = {}) => {
    const b = get(name);
    M4.compose(V.set(x, y, -s), Q.setFromEuler(E.set(pitch, rot, 0, 'YXZ')), SC.set(scale, scale, scale * sz));
    tint(Math.min(1.1, light) * 0.8);
    if (b.solid) { const q = b.solid.clone().applyMatrix4(M4), c = q.attributes.color; for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * C.r, c.getY(i) * C.g, c.getZ(i) * C.b); statics.push({ s, g: q }); }
    if (b.glow) staticGlow.push(b.glow.clone().applyMatrix4(M4));
  };
  for (const p of LAMPS) {
    put('Lamp', p.x, p.s, { rot: p.side > 0 ? Math.PI : 0 });
    sim.addObstacle(p.x, p.s, 0.15);
    glows.push({ p: [p.x - p.side * 1.35, height(p.x, p.s) + 8.7, -p.s], c: [1, 0.72, 0.4], r: 5.2 });
  }
  const gate = (n, s, w, x) => { put(n, x, s, { light: 0.7 }); for (const d of [-1, 1]) sim.addObstacle(x + d * w / 2, s, 0.3); };
  gate('GateStart', 9, 13, 0); gate('GateFinish', FINISH, 24, 0);
  const big = JUMPS.filter((j) => ['L', 'XL', 'MEGA'].includes(j.type));
  big.forEach((j, i) => gate(['GateL', 'GateXL', 'GateL2', 'GateBig'][i], j.lip - j.L - 6, [20, 22, 20, 24][i], j.x));
  put('Lodge', big[0].x, big[0].lip + 13, { rot: 0, scale: 0.62, light: 0.7 }); put('Groomer', big[1].x, big[1].lip + 16, { light: 0.9 });
  glows.push({ p: [big[1].x, height(big[1].x, big[1].lip + 16) + 3.1, -(big[1].lip + 16) + 2.4], c: [1, 0.85, 0.6], r: 4 });
  // Marschaller längs ramperna
  for (const j of JUMPS) if (!j.flat) for (const d of [-1, 1]) for (let q = 0; q < 3; q++) {
    const s = j.lip - q * j.L * 0.48, x = j.x + d * (j.hw + 0.9), y = height(x, s); put('Torch', x, s, { y }); glows.push({ p: [x, y + 1.4, -s], c: [1, 0.5, 0.16], r: 1.7 });
  }
  for (const r of RAILS) put(r.model, r.x, r.s0, { y: r.y0, pitch: Math.atan(r.slope), sz: r.len / r.unit });
  for (const j of JUMPS) if (j.flat) for (const d of [-1, 1]) put('SlalomPole', j.x + d * (j.hw + 0.5), j.lip - 0.3);
  const { lodge, fire, station } = VILLAGE;
  put('Lodge', lodge.x, lodge.s, { rot: -0.45, light: 0.45 }); sim.addObstacle(lodge.x, lodge.s, 4.5);
  put('FirePit', fire.x, fire.s, { light: 1 });
  put('PersonB', fire.x + 2.6, fire.s - 1.2, { rot: 1.15 + 0.0, light: 0.9 }); put('PersonB', fire.x + 1.1, fire.s + 2.65, { rot: -0.4 + 3.14 - 3.14, light: 0.9 });
  put('PersonA', fire.x - 2.6, fire.s + 1.6, { rot: -1.0, light: 0.9 }); put('PersonA', -9, FINISH + 25, { rot: Math.PI, light: 0.5 }); put('PersonA', -10.2, FINISH + 25.6, { rot: Math.PI * 0.8, light: 0.5 });
  put('PersonA', PULKA.x + 4, PULKA.s0 - 2, { rot: 1.6, scale: 0.75 });
  put('LiftStation', station.x, station.s, { light: 0.6 });
  glows.push({ p: [lodge.x - 1.5, 2.2, -lodge.s + 4], c: [0.6, 0.36, 0.15], r: 6 }, { p: [fire.x, 0.9, -fire.s], c: [1, 0.45, 0.13], r: 4.5 });

  // ---------- Lift ----------
  const towers = []; for (let s = 14; s < station.s; s += 55) towers.push(s); towers.push(station.s);
  const ty = towers.map((s) => height(LIFT_X, s) + 6.62);
  const cableY = (s) => { let i = 0; while (i < towers.length - 2 && s > towers[i + 1]) i++; const t = clamp((s - towers[i]) / (towers[i + 1] - towers[i]), 0, 1); return lerp(ty[i], ty[i + 1], t) - 3.2 * t * (1 - t); };
  for (const s of towers.slice(0, -1)) { put('LiftTower', LIFT_X, s); sim.addObstacle(LIFT_X, s, 0.4); }
  const pts = [];
  for (const d of [-1.3, 1.3]) for (let s = towers[0]; s < station.s; s += 11) pts.push(LIFT_X + d, cableY(s), -s, LIFT_X + d, cableY(Math.min(station.s, s + 11)), -Math.min(station.s, s + 11));
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  scene.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0x0c1018 })));
  const SP = 24, NB = 26, span = station.s - towers[0], btn = new THREE.InstancedMesh(get('LiftButton').solid, solidMat, NB * 2);
  const riderG = mergeGeometries([get('PersonA').solid, ...[-0.13, 0.13].map((x) => get('Ski').solid.clone().translate(x, 0, 0))]);
  const riders = new THREE.InstancedMesh(riderG, solidMat, NB); btn.frustumCulled = riders.frustumCulled = false; scene.add(btn, riders);
  for (let i = 0; i < NB; i++) riders.setColorAt(i, C.setHSL(rnd(), 0.15, 0.9).multiplyScalar(1.7));

  // ---------- Slå ihop fast geometri per sträcka ----------
  const by = new Map(); for (const o of statics) { const k = Math.floor(o.s / 120); (by.get(k) ?? by.set(k, []).get(k)).push(o.g); }
  for (const [k, l] of by) { const m = new THREE.Mesh(mergeGeometries(l), solidMat); scene.add(m); chunks.push({ s: (k + 0.5) * 120, near: m, r: 60 }); }
  scene.add(new THREE.Mesh(mergeGeometries(staticGlow), glowMat));

  // ---------- Eld, pulkor ----------
  const flame = new THREE.Mesh(mergeGeometries([0, 1, 2].map((i) => new THREE.PlaneGeometry(1.5, 1.9, 1, 1).translate(0, 0.95, 0).rotateY(i * Math.PI / 3))),
    new THREE.ShaderMaterial({ uniforms: { t: time }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 u; void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 u; uniform float t; void main(){ float y=u.y; float x=(u.x-.5)*2.+sin(y*7.-t*9.)*.16*y+sin(y*15.-t*14.)*.07*y;
        float w=.62*(1.-y)*(.75+.25*sin(t*11.+y*4.)); float a=smoothstep(w,w*.2,abs(x))*smoothstep(1.,.5,y)*smoothstep(0.,.08,y);
        gl_FragColor=vec4(mix(vec3(1.,.26,.04),vec3(1.,.8,.35),a*(1.-y))*a*.7,1.); }` }));
  flame.position.set(fire.x, height(fire.x, fire.s) + 0.1, -fire.s); scene.add(flame);
  const pulkor = [0, 1, 2].map((i) => { const m = new THREE.Mesh(get('Pulka').solid, new THREE.MeshLambertMaterial({ vertexColors: true, color: tint(0.5).clone() })); scene.add(m); return { m, t: i * 5.3, x: PULKA.x - 3 + i * 3 }; });

  scene.add(glowPoints(glows)); buildSky(scene);

  // ---------- Fartpilar ----------
  const bp = [], bu = [];
  for (const b of BOOSTS) for (let s = b.s0; s < b.s1 - 0.1; s += 1.5) for (let q = 0; q < 2; q++) {
    const x0 = b.x + (q - 1) * b.hw, x1 = x0 + b.hw, y = (x, k) => height(x, k) + 0.05, a = s, c = s + 1.5, v0 = (s - b.s0) / 4.5, v1 = v0 + 1 / 3;
    const A = [x0, y(x0, a), -a], B = [x1, y(x1, a), -a], D = [x0, y(x0, c), -c], F = [x1, y(x1, c), -c];
    bp.push(...A, ...B, ...D, ...B, ...F, ...D); const u0 = q - 1, u1 = q; bu.push(u0, v0, u1, v0, u0, v1, u1, v0, u1, v1, u0, v1);
  }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(bu, 2));
  const bm = new THREE.Mesh(bg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: time }, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'varying vec2 u; varying float d; void main(){ u=uv; vec4 p=modelViewMatrix*vec4(position,1.); d=-p.z; gl_Position=projectionMatrix*p; }',
    fragmentShader: `varying vec2 u; varying float d; uniform float t; void main(){ float k=fract(u.y+abs(u.x)*.45-t*1.6); float a=smoothstep(.45,.55,k)*smoothstep(1.,.92,k)*smoothstep(1.,.88,abs(u.x));
      gl_FragColor=vec4(vec3(.12,.75,.5)*(a*.85+.1)*smoothstep(260.,60.,d),1.); }` }));
  bm.renderOrder = 2; scene.add(bm);

  // ---------- Ljuskorn: linjer i pisten och bågar över hoppen ----------
  const orbs = [], G2 = 4.3;
  for (const j of JUMPS) if (!j.flat && j.type !== 'roll') {
    const ty = (height(j.x, j.lip) - height(j.x, j.lip - 0.3)) / 0.3 * j.v + 1.4, y0 = height(j.x, j.lip), n = { S: 5, M: 7, L: 9, XL: 11, MEGA: 14 }[j.type], T = (j.deck + j.land * 0.5) / j.v;
    for (let i = 1; i <= n; i++) { const t = T * i / (n + 1); orbs.push({ x: j.x, s: j.lip + j.v * t, y: y0 + ty * t - G2 * t * t + 0.9 }); }
  }
  for (const j of JUMPS) if (j.flat || j.type === 'M' || j.type === 'XL') for (let i = 0; i < 5; i++) { const s = j.lip - j.L - 14 - i * 5, x = center(s) + (j.x - center(s)) * (1 - i / 6) + (j.flat ? 0 : Math.sin(i * 1.2) * 3); orbs.push({ x, s, y: height(x, s) + 0.9 }); }
  orbs.sort((a, b) => a.s - b.s); sim.orbs = orbs; world.orbs = orbs;
  const og = new THREE.BufferGeometry(); og.setAttribute('position', new THREE.Float32BufferAttribute(orbs.flatMap((o) => [o.x, o.y, -o.s]), 3));
  const oa = new THREE.BufferAttribute(new Float32Array(orbs.length).fill(1), 1); og.setAttribute('on', oa);
  const om = new THREE.Points(og, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: time, uH: glowPoints.h },
    vertexShader: `attribute float on; uniform float t,uH; varying float a; void main(){ vec3 p=position; p.y+=.12*sin(t*3.+p.z); vec4 q=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*q; float d=-q.z; a=on*smoothstep(170.,90.,d)*smoothstep(.5,3.,d); gl_PointSize=a>0.?clamp(1.5*uH*projectionMatrix[1][1]/d,3.,uH*.3):0.; }`,
    fragmentShader: 'varying float a; void main(){ float r=length(gl_PointCoord-.5)*2.; if(r>1.) discard; float c=smoothstep(.34,.24,r); gl_FragColor=vec4((vec3(.35,1.,.72)*pow(1.-r,2.4)*.7+vec3(.85,1.,.93)*c)*a,1.); }' }));
  om.frustumCulled = false; om.renderOrder = 5; scene.add(om);
  world.orb = (o, on) => { if (o) oa.array[orbs.indexOf(o)] = on; else oa.array.fill(1); oa.needsUpdate = true; };

  return Object.assign(world, {
    update(t, dt, camS) {
      plain.position.z = -camS;
      time.value = t;
      for (const c of chunks) {
        const d = Math.max(c.s - camS, camS - c.s), r = c.r ?? 40;
        const vis = d < 430 + r && c.s > camS - 60 - r;
        c.near.visible = vis && (!c.far || d < 95); if (c.far) c.far.visible = vis && d >= 95;
      }
      // Bara knapparna i närheten av kameran ritas
      const o = t * 2.6, first = Math.floor((camS - 40 + o) / SP);
      for (let i = 0; i < NB; i++) {
        const id = first + i, inR = (q) => Math.max(towers[0] + 1, Math.min(station.s - 2, q)), up = inR(id * SP - o), dn = inR((Math.floor((camS - 40 - o) / SP) + i) * SP + o);
        const cy = cableY(up), gy = height(LIFT_X + 1.3, up + 1.1);
        btn.setMatrixAt(i, M4.makeTranslation(LIFT_X + 1.3, cy, -up)); btn.setMatrixAt(NB + i, M4.makeTranslation(LIFT_X - 1.3, cableY(dn), -dn));
        // Alla knappar har inte passagerare; vänd uppåt backen
        M4.makeRotationY(Math.PI).setPosition(LIFT_X + 1.3, gy, -(up + 1.1)); if ((Math.abs(id) * 7) % 5 > 2 || up < 20 || up > station.s - 3) M4.scale(SC.setScalar(0.0001)); riders.setMatrixAt(i, M4);
      }
      btn.instanceMatrix.needsUpdate = riders.instanceMatrix.needsUpdate = true;
      for (const p of pulkor) {
        const T = 17, k = (t + p.t) % T, dn = k < 6.5, q = dn ? (k / 6.5) ** 1.6 : 1 - (k - 6.5) / (T - 6.5);
        const s = PULKA.s0 - 2 + q * 72, x = p.x + (dn ? 0 : 8) * Math.min(1, (T - k) * 2, (k - 6.5) * 2);
        grad(x, s, g); p.m.position.set(x, height(x, s), -s); p.m.rotation.set(Math.atan(g.s), dn ? 0 : Math.PI, 0, 'XYZ');
      }
    },
  });
}

// ---------- Himmel, norrsken, Luleå ----------
export const sky = new THREE.Group();
function buildSky(scene) {
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { fogC: { value: FOG }, moon: { value: MOON } },
    vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 fogC, moon; float h(vec3 p){return fract(sin(dot(p,vec3(12.98,78.23,37.7)))*43758.54);}
      void main(){ vec3 n=normalize(d); float y=max(n.y,0.);
      vec3 c=mix(fogC,vec3(.028,.05,.115),smoothstep(0.,.32,y)); c=mix(c,vec3(.008,.014,.04),smoothstep(.25,.9,y));
      float city=exp(-pow(n.x*2.2-.15,2.)*2.)*step(n.z,0.); c+=vec3(.34,.17,.07)*city*exp(-abs(n.y+.02)*13.)*smoothstep(-.035,.0,n.y);
      vec3 q=n*170.; vec3 id=floor(q); float r=h(id); float s=step(.9965,r)*smoothstep(.45,.0,length(fract(q)-.5)); c+=s*smoothstep(.06,.3,y)*vec3(.8,.9,1.);
      float m=dot(n,moon); c+=vec3(.9,.92,.85)*smoothstep(.99978,.99988,m)+vec3(.16,.2,.28)*pow(max(m,0.),220.);
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }));
  dome.renderOrder = -10; sky.add(dome);

  // Norrsken: tre draperier
  for (const [i, [r, y, h, a0, a1, k]] of [[1900, 330, 760, -1.15, 0.75, 1], [2300, 500, 900, -0.5, 1.35, 0.7], [2000, 260, 520, 0.1, 1.2, 0.55]].entries()) {
    const n = 70, p = [], u = [], ix = [];
    for (let j = 0; j <= n; j++) for (const v of [0, 1]) {
      const a = lerp(a0, a1, j / n), rr = r + 170 * Math.sin(j * 0.21 + i * 2) + 70 * Math.sin(j * 0.53);
      p.push(Math.sin(a) * rr, y + v * h + 90 * Math.sin(j * 0.11 + i), -Math.cos(a) * rr); u.push(j / n, v);
      if (j < n && !v) ix.push(j * 2, j * 2 + 2, j * 2 + 1, j * 2 + 1, j * 2 + 2, j * 2 + 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: time, flow: flowU, k: { value: k }, o: { value: i * 9.1 } },
      vertexShader: `varying vec2 u; uniform float t,o; void main(){ u=uv; vec3 p=position; p.z+=60.*sin(uv.x*11.+t*.22+o); p.y+=35.*sin(uv.x*8.-t*.17+o); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec2 u; uniform float t,k,o,flow; float s(float x){return .5+.5*sin(x);}
        void main(){ float x=u.x*40.+o; float ray=.45+.3*s(x*1.7+t*.5+2.*s(x*.35-t*.2))+.25*s(x*5.3-t*.7);
        float fold=.25+.75*pow(s(x*.33+t*.13+1.5*s(x*.13)),1.5); float v=u.y;
        float a=smoothstep(0.,.07,v)*pow(1.-v,1.9)*ray*fold*smoothstep(0.,.12,u.x)*smoothstep(1.,.88,u.x);
        vec3 c=mix(vec3(.12,.85,.45),vec3(.35,.22,.7),smoothstep(.12,.75,v)); gl_FragColor=vec4(c*a*(.62+.75*flow)*k,1.); }` }));
    m.renderOrder = -9; m.frustumCulled = false; sky.add(m);
  }

  // Skogsås i silhuett bakom dalen
  const sh = [], N = 160;
  for (let i = 0; i < N; i++) {
    const a = (i / N - 0.5) * 3.4, b = ((i + 1) / N - 0.5) * 3.4, hh = (q) => 34 + 26 * Math.sin(q * 5) + 14 * Math.sin(q * 13 + 1), R = 2850;
    const A = [Math.sin(a) * R, 0, -Math.cos(a) * R], B = [Math.sin(b) * R, 0, -Math.cos(b) * R];
    sh.push(A[0], -140, A[2], B[0], -140, B[2], A[0], hh(a), A[2], A[0], hh(a), A[2], B[0], -140, B[2], B[0], hh(b), B[2]);
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(sh, 3));
  const ridge = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0x1b273c, fog: false, side: THREE.DoubleSide, depthWrite: false })); ridge.renderOrder = -8; ridge.frustumCulled = false; sky.add(ridge);
  scene.add(sky);

  // Luleås ljus: tätare i centrum, ett kyrktorn, master med röda lampor
  const P = [], K = [], add = (x, y, z, c, m = 1) => { P.push(x, y, z); K.push(c[0] * m, c[1] * m, c[2] * m); };
  const warm = [1, 0.62, 0.28], white = [1, 0.88, 0.7], red = [1, 0.1, 0.06];
  for (let i = 0; i < 950; i++) {
    const c = i % 3, gx = (rnd() + rnd() + rnd() - 1.5) / 1.5, z = -2050 - rnd() * 560;
    add([160, -420, 760][c] + gx * [420, 620, 560][c], 2 + rnd() * rnd() * 46, z, rnd() < 0.7 ? warm : white, 0.35 + rnd() * 0.75);
  }
  for (let i = 0; i < 16; i++) add(170 + (i % 2) * 7, 8 + i * 5.5, -2100, white, 0.9);
  for (const [x, h] of [[-300, 130], [470, 105], [860, 150], [866, 90]]) { add(x, h, -2150, red, 1.4); add(x, h * 0.6, -2150, red, 0.9); }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); cg.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
  const city = new THREE.Points(cg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: time, uH: glowPoints.h },
    vertexShader: `attribute vec3 color; varying vec3 c; uniform float t,uH; void main(){ c=color*(.8+.2*sin(t*2.+position.x*3.)); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=max(2.5,uH*.0058); }`,
    fragmentShader: 'varying vec3 c; void main(){ float r=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(c*pow(max(0.,1.-r),1.4),1.); }' }));
  city.frustumCulled = false; city.renderOrder = -7; sky.add(city);
}
