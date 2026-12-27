// Backens form. Ren matematik utan Three.js, så fysik och grafik delar exakt samma yta.
// s = meter nedför backen, x = i sidled (höger positivt), y = höjd. I Three: (x, y, -s).

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const FINISH = 2490;
export const END = 2580;
export const HALF = 15; // pistens halva bredd
export const LIFT_X = -42;

// Hoppklasser. v = fart vid läppen som spelet hjälper dig att träffa, steep = extra brant landning
const T = {
  roll: { L: 8, H: 1.35, deck: 6, land: 28, hw: 7, v: 15.5, steep: 0 },
  S: { L: 12, H: 2.2, deck: 12, land: 44, hw: 6, v: 17.5, steep: 0.05 },
  M: { L: 15, H: 3.3, deck: 20, land: 56, hw: 7, v: 19.5, steep: 0.09 },
  L: { L: 18, H: 4.7, deck: 28, land: 78, hw: 8, v: 21.5, steep: 0.13 },
  XL: { L: 22, H: 6.4, deck: 38, land: 104, hw: 9, v: 23.5, steep: 0.16, big: true },
  MEGA: { L: 27, H: 8.6, deck: 52, land: 138, hw: 10, v: 26.5, steep: 0.18, big: true },
  flat: { L: 7, H: 0.78, deck: 0, land: 2.5, hw: 1.6, flat: true, steep: 0 },
};
const PARK = [
  ['S', 150, 'Uppvärmaren'], ['rail', 262, 20], ['M', 365, 'Granhoppet'], ['box', 505, 16],
  ['roll', 580], ['roll', 632], ['roll', 684], ['L', 790, 'Över stugan'], ['rail', 960, 30],
  ['M', 1065, 'Tvillingen'], ['M', 1205, 'Tvillingen igen'], ['box', 1345, 16], ['rail', 1385, 20],
  ['XL', 1510, 'Över pistmaskinen'], ['roll', 1710], ['roll', 1762], ['roll', 1814], ['rail', 1880, 30],
  ['L', 1990, 'Norrskenet'], ['box', 2150, 24], ['MEGA', 2265, 'Mega Jump'],
];

// Pistens mittlinje: rak genom varje hopp och landning, svänger däremellan
const KEYS = [[0, 60, 0]];
{
  const X = [5, -4, 5, -6, 6, -3, 5, -5, 4, -6, 3, 0]; let xi = 0, x = 0;
  for (const [t, lip, len] of PARK) {
    const k = T[t === 'rail' || t === 'box' ? 'flat' : t], a = lip - k.L - (k.v > 18 ? 32 : 10), b = t === 'rail' || t === 'box' ? lip + len + 14 : lip + k.deck + k.land * 0.8;
    const last = KEYS[KEYS.length - 1];
    if (t === 'MEGA') x = 0; else if (a - last[1] > 49) x = X[xi++ % X.length];
    KEYS.push([a, b, x]);
  }
  KEYS.push([FINISH - 30, 1e5, 0]);
}
export function center(s) {
  for (let i = 1; i < KEYS.length; i++) {
    const p = KEYS[i - 1], k = KEYS[i];
    if (s < k[0]) return s <= p[1] ? p[2] : lerp(p[2], k[2], smooth(p[1], k[0], s));
  }
  return 0;
}

export const JUMPS = PARK.map(([t, lip, name]) => {
  const flat = t === 'rail' || t === 'box', k = T[flat ? 'flat' : t];
  return { ...k, type: t, name: flat ? t : name, lip, x: center(lip), drop: flat ? 0.2 : 0.14 * k.H, end: lip + k.deck + k.land, len: flat ? name : 0 };
});
export const jumpOf = (t) => JUMPS.find((j) => j.type === t);
// Fartpilar i snön före de stora hoppen
export const BOOSTS = JUMPS.filter((j) => ['M', 'L', 'XL', 'MEGA'].includes(j.type)).map((j) => ({ s0: j.lip - j.L - 26, s1: j.lip - j.L - 8, x: center(j.lip - j.L - 17), hw: 2.2, v: j.v + 3 }));

const STEP = 0.5, S0 = -60, N = 5600;
const table = new Float64Array(N);
{
  let y = 0;
  for (let i = 0; i < N; i++) {
    table[i] = y;
    const s = S0 + i * STEP;
    let g = (0.185 + 0.025 * Math.sin(s / 60)) * smooth(-6, 16, s) * (1 - 0.92 * smooth(FINISH - 60, FINISH + 6, s)) * (1 - smooth(FINISH, FINISH + 60, s));
    for (const j of JUMPS) if (j.steep) g += j.steep * smooth(j.lip + 4, j.lip + j.deck, s) * (1 - smooth(j.end - j.land * 0.3, j.end, s));
    y -= g * STEP;
  }
  const foot = table[N - 1];
  for (let i = 0; i < N; i++) table[i] -= foot; // foten ligger på y = 0
}
export function base(s) {
  const f = clamp((s - S0) / STEP, 0, N - 2), i = f | 0;
  return lerp(table[i], table[i + 1], f - i);
}

const TOP = 0.6;
export const RAILS = JUMPS.filter((j) => j.flat).map((j) => {
  const box = j.type === 'box', r = { name: box ? 'Box' : 'Rail', model: box ? 'Box' : 'Rail', s0: j.lip + 1, len: j.len, unit: box ? 16 : 20, catch: box ? 1.9 : 1.7 };
  r.s1 = r.s0 + r.len; r.x = j.x;
  r.y0 = base(r.s0) + TOP; r.y1 = base(r.s1) + TOP;
  r.slope = (r.y1 - r.y0) / r.len;
  r.top = (s) => r.y0 + (s - r.s0) * r.slope;
  return r;
});

function jumpAdd(j, x, s) {
  if (s < j.lip - j.L || s > j.end) return 0;
  const m = 1 - smooth(j.hw, j.hw + (j.flat ? 0.6 : 1 + j.H * 0.8), Math.abs(x - j.x));
  if (m <= 0) return 0;
  let a;
  if (s <= j.lip) {
    const t = (s - (j.lip - j.L)) / j.L;
    a = j.H * (j.flat ? t * t * (3 - 2 * t) : t * t);
  } else {
    a = (j.H - j.drop) * (1 - smooth(j.lip + j.deck, j.end, s));
  }
  return a * m;
}

const n1 = (x, s) => Math.sin(x * 0.19 + s * 0.07) * Math.cos(s * 0.13 - x * 0.05);
export function height(x, s) {
  const d = Math.abs(x - center(s));
  let y = base(s);
  // Pisten: små rullningar. Utanför: snökant och kuperad skogsmark
  y += 0.10 * Math.sin(s * 0.16 + x * 0.05) * smooth(20, 40, s) * (1 - smooth(FINISH - 40, FINISH, s));
  const off = smooth(HALF - 1, HALF + 5, d);
  if (off > 0) y += off * (0.75 + 0.55 * n1(x, s)) * (1 - 0.7 * smooth(FINISH - 40, FINISH + 18, s));
  y += smooth(45, 130, d) * 5 * (1 - smooth(FINISH - 70, FINISH + 30, s)) * (0.6 + 0.4 * n1(x * 0.3, s * 0.3));
  y += pulka(x, s);
  for (const j of JUMPS) y += jumpAdd(j, x, s);
  return y;
}

// Pulkbacken: egen liten kulle till höger om foten
export const PULKA = { x: 52, s0: FINISH - 56, s1: FINISH + 18, h: 7.5 };
export function pulka(x, s) {
  const m = 1 - smooth(7, 20, Math.abs(x - PULKA.x));
  if (m <= 0) return 0;
  return m * PULKA.h * smooth(PULKA.s0 - 26, PULKA.s0 - 4, s) * (1 - smooth(PULKA.s0, PULKA.s1 - 14, s));
}

// Lutning. Bakåtdifferens i s så att hopplappen (en diskontinuitet) alltid ger rampens vinkel.
export function grad(x, s, out) {
  const e = 0.06, y = height(x, s);
  out.x = clamp((height(x + e, s) - height(x - e, s)) / (2 * e), -0.9, 0.9);
  out.s = clamp((y - height(x, s - e)) / e, -0.9, 0.9);
  return out;
}

// Pistlampor, växelvis på båda sidor
export const LAMPS = [];
for (let s = 4, i = 0; s < FINISH + 28; s += 27, i++) {
  const side = i % 2 ? 1 : -1;
  LAMPS.push({ s, side, x: center(s) + side * (HALF + 4.7) });
}
export const VILLAGE = { lodge: { x: 27, s: FINISH + 34 }, fire: { x: 15.5, s: FINISH + 40 }, station: { x: LIFT_X, s: FINISH + 14 } };

/** Hur mycket varmt lampljus som når en punkt på marken, ca 0..1.3 */
export function lampLight(x, s) {
  let l = 0;
  const mid = Math.round((s - 4) / 27);
  for (let i = Math.max(0, mid - 2); i <= Math.min(LAMPS.length - 1, mid + 2); i++) {
    const p = LAMPS[i];
    const ds = s - p.s;
    if (ds > 34 || ds < -34) continue;
    const dx = x - (p.x - p.side * 3.5), d2 = dx * dx + ds * ds;
    l += 1.25 / (1 + d2 / 54) ** 1.9;
  }
  const f = VILLAGE.fire, df = (x - f.x) ** 2 + (s - f.s) ** 2;
  l += 1.3 / (1 + df / 14) ** 1.5;
  const v = VILLAGE.lodge, dv = (x - v.x) ** 2 + (s - v.s + 6) ** 2;
  return l + 0.7 / (1 + dv / 40) ** 1.5;
}
