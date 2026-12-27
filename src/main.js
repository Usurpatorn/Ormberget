import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Sim, DT } from './physics.js';
import { height, center, lampLight, lerp, clamp } from './terrain.js';
import { BOOK, BOOK_N } from './tricks.js';
import { buildWorld, sky, FOG, MOON, glowPoints, flowU } from './world.js';
import { Skier } from './skier.js';
import { Fx } from './fx.js';
import { Input } from './input.js';
import { Sound } from './audio.js';

const $ = (id) => document.getElementById(id), damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const touch = matchMedia('(pointer: coarse)').matches; document.body.classList.toggle('touch', touch);
const fmt = (n) => Math.round(n).toLocaleString('sv-SE'), clock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const store = { get: (k) => { try { return +localStorage.getItem(k) || 0; } catch { return 0; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(); scene.background = FOG; scene.fog = new THREE.Fog(FOG, 25, 430);
const cam = new THREE.PerspectiveCamera(65, 1, 0.2, 4500);
scene.add(new THREE.HemisphereLight(0x7690c4, 0x35425c, 1.15));
const moon = new THREE.DirectionalLight(0xa9c1f0, 1.05); moon.castShadow = true;
moon.shadow.mapSize.set(512, 512); moon.shadow.radius = 5; moon.shadow.bias = -0.002; moon.shadow.normalBias = 0.03;
Object.assign(moon.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 60 }); scene.add(moon, moon.target);

// Upplösningen sänks automatiskt om bildfrekvensen inte håller
const maxPR = Math.min(devicePixelRatio || 1, 2); let pr = Math.min(maxPR, 1.75), slowF = 0, fastF = 0, avg = 16;
function resize() {
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight;
  glowPoints.h.value = innerHeight * pr / 2;
}
addEventListener('resize', resize); resize();
function adapt(ms) {
  if (ms > 100) return; avg = lerp(avg, ms, 0.05);
  if (avg > 19.5) { fastF = 0; if (++slowF > 45 && pr > 1) { pr = Math.max(1, pr - 0.2); slowF = 0; avg = 16; resize(); } } else slowF = 0;
}

// ---------- HUD ----------
const ui = {
  stick(i, p) { const e = $(i ? 'sr' : 'sl'); e.classList.toggle('on', !!p); if (!p) return; e.style.transform = `translate(${p.x0}px,${p.y0}px)`; const dx = p.x - p.x0, dy = i ? p.y - p.y0 : 0, d = Math.hypot(dx, dy) || 1, r = Math.min(d, 42); e.firstElementChild.style.transform = `translate(${dx / d * r}px,${dy / d * r}px)`; },
  swipe(d) { const e = $('gr').children[d]; if (!e) return; e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit'); },
};
let msgT = 0;
function msg(big, small, cls = '', t = 1.7) { $('msg').className = 'show ' + cls; $('m1').textContent = big; $('m2').textContent = small; msgT = t; }

const snd = new Sound(), input = new Input(canvas, ui);
let state = 'load', slow = 1, shake = 0, t = 0, shown = 0;
const sim = new Sim((e, d) => {
  if (e === 'takeoff' || e === 'big' || e === 'ollie') { snd.hit(900, 0.16, 0.25); fx.burst(sim, 8, 1.6); }
  if (e === 'big') msg(d.name, 'Svep, svep, svep', 'cool', 1);
  if (e === 'pop') { snd.notes([12, 19], 0.07); if (d) return; msg('', 'Perfekt pop', 'perfect', 0.7); }
  if (e === 'spun') { snd.notes([14 + 2 * Math.min(8, d.n)], 0.1); }
  if (e === 'trick') snd.hit(1500, 0.12, 0.12);
  if (e === 'nope') snd.hit(300, 0.06, 0.1);
  if (e === 'slide') snd.hit(3000, 0.09, 0.25);
  if (e === 'boost') { snd.hit(2600, 0.5, 0.3); shake = 0.2; }
  if (e === 'orb') { world.orb(d.o, 0); snd.notes([24 + [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26][d.n - 1]], 0.06); }
  if (e === 'flow') { msg('FLOW', 'Dubbla poäng', 'perfect', 1.6); snd.notes([12, 16, 19, 24, 28, 31]); }
  if (e === 'grind') { snd.hit(3500, 0.12, 0.4); shake = 0.15; }
  if (e === 'land') {
    snd.hit(420, 0.28, 0.35 + sim.impact * 0.5); fx.burst(sim, 10 + Math.round(sim.impact * 26), 1.5 + sim.impact * 2.4); shake = sim.impact * 0.5;
    if (d.kind !== 'plain') {
      const g = { perfect: 'Perfekt landning', ok: 'Bra landning', sketchy: 'Skakig landning' }[d.kind];
      msg(d.name, `${g}  +${fmt(d.pts)}` + (d.mult > 1 ? `  ×${d.mult}` : '') + (d.fresh.some((q) => !book.has(q)) ? '  Nytt i trickboken' : ''), d.kind, d.big ? 2.6 : 1.8);
      learn(d.fresh); snd.notes(d.kind === 'perfect' ? [12, 16, 19, 24] : d.kind === 'ok' ? [12, 16, 19] : [12, 11]);
    }
  }
  if (e === 'crash') { snd.hit(700, 0.6, 0.9); fx.burst(sim, 70, 4.5); shake = 0.9; msg('Krasch', 'Combon bruten', 'bad', 1.5); }
  if (e === 'finish') { snd.notes([12, 16, 19, 24, 28]); fx.burst(sim, 30, 3); }
});
let world, skier, fx;

// ---------- Trickbok ----------
const book = new Set((() => { try { return JSON.parse(localStorage.getItem('ormberget-bok')) || []; } catch { return []; } })());
const names = new Set(BOOK.flatMap((g) => g[2].map((q) => q[0])));
function learn(list) { let n = 0; for (const q of list) if (names.has(q) && !book.has(q)) { book.add(q); n++; } if (n) store.set('ormberget-bok', JSON.stringify([...book])); }
function drawBook() {
  const el = $('list'); el.textContent = ''; const add = (p, tag, txt, cls) => { const e = document.createElement(tag); e.textContent = txt; if (cls) e.className = cls; p.append(e); return e; };
  for (const [h, how, l] of BOOK) { add(el, 'h3', h); add(el, 'p', how); const ul = add(el, 'ul', ''); for (const [n, g] of l) { const li = add(ul, 'li', '', book.has(n) ? 'got' : ''); add(li, 'span', n); add(li, 'kbd', g); } }
  $('bn').textContent = `${book.size} av ${BOOK_N}`;
}
function bookBtn() { for (const e of document.querySelectorAll('.bookn')) e.textContent = `Trickbok ${book.size}/${BOOK_N}`; }
for (const e of document.querySelectorAll('.bookn')) e.addEventListener('click', () => { drawBook(); $('book').hidden = false; $('list').scrollTop = 0; });
$('bx').addEventListener('click', () => { $('book').hidden = true; });

// Utmaning via länk: ?slag=12345
const goal = Math.min(1e9, Math.max(0, parseInt(new URLSearchParams(location.search).get('slag'), 10) || 0));
$('share').addEventListener('click', async () => {
  const url = `${location.origin}${location.pathname}?slag=${sim.score}`, text = `Jag fick ${fmt(sim.score)} poäng på Ormberget. Slå det!`;
  try { if (navigator.share) await navigator.share({ title: 'Ormberget', text, url }); else { await navigator.clipboard.writeText(`${text} ${url}`); $('share').textContent = 'Länk kopierad'; } } catch {}
});

function start() {
  sim.reset(); input.mode = 'ground'; input.clear(); fx.clear(); world.orb(); $('book').hidden = true; state = 'run'; slow = 1; shown = 0; msgT = 0; shake = 0; $('msg').className = ''; document.body.dataset.s = 'run';
  camYaw = 0; orbit = 0; camPos.set(sim.x, sim.y + 2.6, -sim.s + 6); snd.start();
}
function results() {
  state = 'done'; document.body.dataset.s = 'done';
  const best = store.get('ormberget-rekord2'), rec = sim.score > best; if (rec) store.set('ormberget-rekord2', sim.score);
  $('rh').textContent = goal && sim.score > goal ? 'Utmaningen slagen!' : rec ? 'Nytt rekord' : 'I mål'; $('rs').textContent = fmt(sim.score); $('rt').textContent = clock(sim.time);
  $('rb').textContent = fmt(Math.max(best, sim.score)); $('rc').textContent = '×' + Math.max(1, sim.bestChain); $('rk').textContent = sim.crashes;
  bookBtn(); $('share').textContent = 'Utmana en kompis';
  $('rn').textContent = sim.bestTrick ? `${sim.bestTrick.name}, ${fmt(sim.bestTrick.pts)} poäng` : 'Inga trick den här gången';
}
for (const id of ['go', 'again', 're']) $(id).addEventListener('click', (e) => { e.currentTarget.blur(); if (state !== 'load') start(); });
$('mute').addEventListener('click', (e) => { e.currentTarget.blur(); $('mute').classList.toggle('off', !snd.toggle()); }); $('mute').classList.toggle('off', !snd.on);
addEventListener('keydown', (e) => { if (e.repeat || state === 'load') return; if (e.code === 'KeyR' || ((e.code === 'Enter' || e.code === 'Space') && state !== 'run')) start(); if (e.code === 'KeyM') $('mute').click(); });

const TIPS = touch
  ? [[1, 60, 'Dra med vänster tumme för att svänga'], [70, 160, 'I luften: svep med höger tumme för trick'], [205, 262, 'Sikta på railen, svep för att byta slide'], [300, 362, 'Svep och håll kvar fingret för grabb'], [430, 500, 'Vänster tumme i luften ger stilar'], [715, 785, 'Svep flera gånger för dubbel och trippel'], [1000, 1055, 'Håll höger tumme före hoppet, släpp vid kanten för extra höjd']]
  : [[1, 60, 'Sväng med ← →'], [70, 160, 'I luften: ↓ backflip, ↑ frontflip, ← → 360, C cork, V misty'], [205, 262, 'Sikta på railen, pilar byter slide'], [300, 362, 'Håll mellanslag, F, G, H, J eller K för grabb'], [430, 500, 'Håll W, A, S, D eller Q i luften för stilar'], [715, 785, 'Tryck flera gånger för dubbel och trippel'], [1000, 1055, 'Håll mellanslag före hoppet, släpp vid kanten']];
const showTips = () => store.get('ormberget-akt2') < 3;

function hud(dt) {
  shown = damp(shown, sim.score, 9, dt); if (Math.abs(shown - sim.score) < 3) shown = sim.score;
  $('score').textContent = fmt(shown); $('time').textContent = clock(sim.time); $('kmh').textContent = Math.round(sim.speed * 3.6);
  $('combo').textContent = sim.chain > 0 ? '×' + sim.chain : ''; $('sr').style.setProperty('--l', sim.load);
  if (msgT > 0) { msgT -= dt; if (msgT <= 0) $('msg').className = ''; }
  $('flow').style.transform = `scaleX(${sim.flow})`; document.body.classList.toggle('flowing', sim.flowT > 0); document.body.classList.toggle('air', sim.mode === 'air' && sim.ttl + sim.airT > 1);
  const air = sim.mode === 'air' || sim.mode === 'grind', l = air ? sim.tricks().map((q) => q[0]) : []; if (sim.mode === 'grind' && !l.length) l.push(sim.slide);
  $('live').textContent = l.join(' + '); $('live').classList.toggle('show', l.length > 0);
  const tip = showTips() && !msgT && TIPS.find((q) => sim.s > q[0] && sim.s < q[1]); $('tip').textContent = tip ? tip[2] : ''; $('tip').classList.toggle('show', !!tip);
}

// ---------- Kamera ----------
const camPos = new THREE.Vector3(), look = new THREE.Vector3(), want = new THREE.Vector3(), aim = new THREE.Vector3(); let camYaw = 0, orbit = 0, fov = 60, camD = 5.4;
function camera(dt, rdt) {
  const port = cam.aspect < 1, v = sim.speed, air = sim.mode === 'air' && sim.airT > 0.1;
  if (state === 'menu') {
    const a = Math.sin(t * 0.13) * 0.35 - 0.5; want.set(sim.x + Math.sin(a) * 5, sim.y + 1.75, -sim.s + Math.cos(a) * 5); camPos.copy(want); look.set(sim.x + (port ? 0.1 : -1.4), sim.y + (port ? 0.75 : 1.2), -sim.s - 3); fov = port ? 66 : 50;
  } else {
    const dir = v > 1.5 ? Math.atan2(sim.vx, sim.vs) : 0; camYaw = damp(camYaw, state === 'done' || sim.done ? 0.5 : dir * 0.75, 3.6, dt);
    const inBig = air && sim.big; orbit = damp(orbit, inBig ? 0.7 : 0, inBig ? 1.6 : 2.6, rdt);
    camD = damp(camD, (port ? 5.6 : 5.2) + (air ? 0.4 + Math.min(0.8, sim.ttl * 0.25) : 0) + (inBig ? 0.1 : 0) + v * 0.035, 3, dt);
    const a = camYaw + orbit, h = 2.15 + (air ? 0.5 : 0) + sim.load * -0.25;
    want.set(sim.x - Math.sin(a) * camD, sim.y + h, -sim.s + Math.cos(a) * camD);
    // Kameran följer utan släpning framåt men mjukt i sid- och höjdled
    camPos.x = damp(camPos.x, want.x, 9, dt); camPos.y = damp(camPos.y, want.y, air ? 7 : 11, dt); camPos.z = damp(camPos.z, want.z, 22, dt);
    aim.set(sim.x + Math.sin(camYaw) * 3.5 * (1 - orbit), sim.y + 1.05 - (air ? 0.3 : 0), -sim.s - Math.cos(camYaw) * 3.5 * (1 - orbit)); look.copy(aim);
    fov = damp(fov, (port ? 68 : 56) + clamp((v - 8) / 16, 0, 1) * 15 + sim.boost * 7 - (slow < 0.8 ? 5 : 0), 3, rdt);
  }
  camPos.y = Math.max(camPos.y, height(camPos.x, -camPos.z) + 0.9);
  shake *= Math.exp(-6 * rdt); const k = shake * 0.16 + (sim.mode === 'ground' && state === 'run' ? clamp((v - 14) / 60, 0, 0.12) * 0.09 : 0);
  cam.position.set(camPos.x + Math.sin(t * 61) * k, camPos.y + Math.sin(t * 73 + 1) * k, camPos.z);
  cam.fov = fov; cam.lookAt(look); if (state !== 'menu') cam.rotateZ(-sim.edge * 0.055); cam.updateProjectionMatrix();
  sky.position.set(cam.position.x, cam.position.y * 0.8, cam.position.z);
}

let prev = 0, acc = 0;
const prevP = { x: 0, y: 0, s: 0 };
function advance(rdt) {
  t += rdt; input.setMode(sim.mode);
  slow = damp(slow, state === 'run' ? sim.slow : 1, 9, rdt);
  let dt = 0;
  if (state === 'run' || state === 'done') {
    const i = input.read(rdt); dt = rdt * slow; acc = Math.min(acc + dt, 0.12);
    while (acc >= DT) { acc -= DT; prevP.x = sim.x; prevP.y = sim.y; prevP.s = sim.s; sim.step(i); input.clear(); i.trick = null; i.release = false; if (sim.mode !== input.mode) { input.setMode(sim.mode); Object.assign(i, input.read(0)); i.trick = null; i.release = false; } }
    if (state === 'run') { hud(rdt); if (sim.done && sim.finishT > 1.6) { store.set('ormberget-akt2', store.get('ormberget-akt2') + 1); results(); } }
  }
  // Interpolera mellan fysikstegen så att rörelsen är jämn på 60 och 120 Hz
  const real = { x: sim.x, y: sim.y, s: sim.s }, a = acc / DT;
  if (dt && Math.abs(sim.s - prevP.s) < 1 && Math.abs(sim.x - prevP.x) < 1) { sim.x = lerp(prevP.x, real.x, a); sim.y = lerp(prevP.y, real.y, a); sim.s = lerp(prevP.s, real.s, a); }
  skier.lamp.value = damp(skier.lamp.value, Math.min(1.2, lampLight(sim.x, sim.s)), 10, rdt); skier.update(sim, state === 'menu' ? rdt : dt, t);
  camera(dt, rdt); fx.update(sim, dt, t, cam); fx.ribbon(sim, skier, dt); flowU.value = damp(flowU.value, sim.flowT > 0 ? 1 : 0, 3, rdt); world.update(t, rdt, -cam.position.z);
  moon.target.position.set(sim.x, sim.y + 0.5, -sim.s); moon.position.copy(moon.target.position).addScaledVector(MOON, 30);
  snd.update(sim, slow, state === 'run'); snd.music(Math.min(1, sim.chain / 7 + sim.flow * 0.3), slow, state === 'run'); Object.assign(sim, real);
}
function frame(now) {
  requestAnimationFrame(frame); const ms = now - prev; prev = now;
  if (document.hidden || ms <= 0) return; if (!window.__manual) { adapt(ms); advance(Math.min(ms / 1000, 0.05)); } renderer.render(scene, cam);
}

new GLTFLoader().load('models/models.glb', (g) => {
  const lib = {}; for (const o of g.scene.children) { lib[o.name] = o; }
  world = buildWorld(scene, lib, sim); skier = new Skier(lib); scene.add(skier.root); fx = new Fx(scene);
  sim.vs = 0; state = 'menu'; document.body.dataset.s = 'menu'; const b = store.get('ormberget-rekord2'); $('best').textContent = goal ? `Utmaning: slå ${fmt(goal)} poäng` : b ? `Rekord ${fmt(b)}` : ''; bookBtn();
  requestAnimationFrame((n) => { prev = n; requestAnimationFrame(frame); });
  if (location.hash === '#test') window.__g = { sim, advance, start, input, renderer, cam, center };
}, undefined, (e) => { console.error(e); $('go').textContent = 'Kunde inte ladda. Ladda om sidan.'; });
