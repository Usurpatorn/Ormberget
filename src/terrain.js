// Backens form. Ren matematik utan Three.js, så fysik och grafik delar exakt samma yta.
// s = meter nedför backen, x = i sidled (höger positivt), y = höjd. I Three: (x, y, -s).

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const FINISH = 772;
export const END = 850;
export const HALF = 15; // pistens halva bredd
export const LIFT_X = -29;

// Lutning (tan) längs backen, ca 135 m fallhöjd totalt
const SLOPE = [
  [-40, 0], [-4, 0.03], [14, 0.21], [110, 0.21], [145, 0.14], [172, 0.14], [200, 0.21], [250, 0.16], [305, 0.15],
  [335, 0.21], [380, 0.145], [408, 0.15], [440, 0.22], [480, 0.15], [522, 0.16], [555, 0.25], [604, 0.25],
  [624, 0.16], [652, 0.17], [680, 0.22], [718, 0.21], [752, 0.09], [785, 0.03], [830, 0],
];
const STEP = 0.5, S0 = -60, N = 2400;
const table = new Float64Array(N);
{
  let y = 0;
  for (let i = 0; i < N; i++) {
    table[i] = y;
    const s = S0 + i * STEP;
    let g = 0;
    for (let k = 0; k < SLOPE.length - 1; k++) {
      const [a, ga] = SLOPE[k], [b, gb] = SLOPE[k + 1];
      if (s >= a && s < b) { g = lerp(ga, gb, smooth(a, b, s)); break; }
    }
    y -= g * STEP;
  }
  const foot = table[N - 1];
  for (let i = 0; i < N; i++) table[i] -= foot; // foten ligger på y = 0
}
export function base(s) {
  const f = clamp((s - S0) / STEP, 0, N - 2), i = f | 0;
  return lerp(table[i], table[i + 1], f - i);
}

// Pistens mittlinje: mjuka svängar som rätas ut före Big Jump
export const center = (s) => 7 * Math.sin(s / 88) * (1 - smooth(500, 600, s)) * smooth(0, 60, s);

// ramp: 'kick' böjer uppåt, 'flat' planar ut så man glider på railen
export const JUMPS = [
  { name: 'Hopp 1', lip: 165, L: 10, H: 1.75, deck: 6, land: 16, hw: 5 },
  { name: 'Hopp 2', lip: 400, L: 11, H: 2.0, deck: 8, land: 20, hw: 5.5 },
  { name: 'Big Jump', lip: 645, L: 18, H: 4.3, deck: 14, land: 44, hw: 8, big: true },
  { name: 'rail', lip: 270, L: 7, H: 0.78, deck: 0, land: 2.5, hw: 1.5, flat: true },
  { name: 'box', lip: 494, L: 7, H: 0.78, deck: 0, land: 2.5, hw: 1.7, flat: true },
];
for (const j of JUMPS) {
  j.x = center(j.lip);
  j.drop = j.flat ? 0.2 : 0.16 * j.H; // liten kant vid läppen
  j.end = j.lip + j.deck + j.land;
}
export const BIG = JUMPS[2];

const TOP = 0.6;
export const RAILS = [
  { name: 'Rail', model: 'Rail', s0: 271, len: 20, catch: 0.95 },
  { name: 'Box', model: 'Box', s0: 495, len: 16, catch: 1.35 },
].map((r) => {
  r.s1 = r.s0 + r.len; r.x = center(r.s0 - 1);
  r.y0 = base(r.s0) + TOP; r.y1 = base(r.s1) + TOP;
  r.slope = (r.y1 - r.y0) / r.len;
  r.top = (s) => r.y0 + (s - r.s0) * r.slope;
  return r;
});

function jumpAdd(j, x, s) {
  if (s < j.lip - j.L || s > j.end) return 0;
  const m = 1 - smooth(j.hw, j.hw + (j.big ? 5 : j.flat ? 0.6 : 2.5), Math.abs(x - j.x));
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
  y += 0.10 * Math.sin(s * 0.16 + x * 0.05) * smooth(20, 40, s) * (1 - smooth(740, 780, s));
  const off = smooth(HALF - 1, HALF + 5, d);
  if (off > 0) y += off * (0.75 + 0.55 * n1(x, s)) * (1 - 0.7 * smooth(735, 790, s));
  y += smooth(45, 130, d) * 5 * (1 - smooth(700, 800, s)) * (0.6 + 0.4 * n1(x * 0.3, s * 0.3));
  y += pulka(x, s);
  for (const j of JUMPS) y += jumpAdd(j, x, s);
  return y;
}

// Pulkbacken: egen liten kulle till höger om foten
export const PULKA = { x: 52, s0: 716, s1: 790, h: 7.5 };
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
for (let s = 4, i = 0; s < 800; s += 27, i++) {
  const side = i % 2 ? 1 : -1;
  LAMPS.push({ s, side, x: center(s) + side * (HALF + 4.7) });
}
export const VILLAGE = { lodge: { x: 27, s: 806 }, fire: { x: 15.5, s: 812 }, station: { x: LIFT_X, s: 786 } };

/** Hur mycket varmt lampljus som når en punkt på marken, ca 0..1.3 */
export function lampLight(x, s) {
  let l = 0;
  for (const p of LAMPS) {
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
