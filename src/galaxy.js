// Pure particle generators. Each returns {p: positions, c: colours 0-1, s: point sizes in px}.
import { rnd, gs, cl, gal } from './util.js';
import { radec } from './astro.js';

function make(n, fn) {
  const p = new Float32Array(n * 3), c = new Float32Array(n * 3), s = new Float32Array(n);
  for (let i = 0; i < n; i++) fn(i, p, c, s);
  return { p, c, s, n };
}
// Most stars small, a few bright ones that the bloom picks up.
const size = R => { const u = R(); return u < .012 ? 3.2 + R() * 3 : u < .12 ? 1.8 + R() * .8 : .9 + R() * .7; };

// Spiral galaxy in unit radius. o: {tw twist, th thickness, bulge fraction, bar length, core, arm colours}
export function spiral(n, arms, seed, o = {}) {
  const R = rnd(seed), core = o.core || [1, .82, .55], arm = o.arm || [.55, .72, 1];
  const tw = o.tw || 5.5, th = o.th || .025, bulge = o.bulge || .2, bar = o.bar || 0;
  return make(n, (i, p, c, s) => {
    let x, y, z, col, u = R(), sz = size(R);
    if (u < bulge) {
      const r = Math.pow(R(), 2) * .2, a = R() * 6.283, b = Math.acos(2 * R() - 1);
      x = r * Math.sin(b) * Math.cos(a); z = r * Math.sin(b) * Math.sin(a); y = r * Math.cos(b) * .55; col = core;
    } else if (u < bulge + (bar ? .1 : 0)) {
      const t = gs(R) * bar, w = gs(R) * bar * .28, ang = .45;
      x = t * Math.cos(ang) - w * Math.sin(ang); z = t * Math.sin(ang) + w * Math.cos(ang); y = gs(R) * th * 2; col = core;
    } else {
      const r = .04 + Math.pow(R(), .85) * .96, k = R() < .15 ? R() * arms : (R() * arms | 0);
      const a = k / arms * 6.283 + r * tw + gs(R) * .32;
      x = r * Math.cos(a); z = r * Math.sin(a); y = gs(R) * th;
      const t = cl(r * 1.6, 0, 1), hii = R() < .035;
      col = hii ? [1, .42, .68] : core.map((v, j) => v + (arm[j] - v) * t);
      if (hii) sz += 1;
    }
    const b = .45 + R() * .55;
    p.set([x, y, z], i * 3); c.set(col.map(v => v * b), i * 3); s[i] = sz;
  });
}

export function blob(n, seed, col, flat = .7, off = [0, 0, 0], sc = 1) {
  const R = rnd(seed);
  return make(n, (i, p, c, s) => {
    const r = Math.min(1, -Math.log(1 - R() * .985) * .22) * sc, a = R() * 6.283, b = Math.acos(2 * R() - 1);
    p.set([off[0] + r * Math.sin(b) * Math.cos(a), off[1] + r * Math.cos(b) * flat, off[2] + r * Math.sin(b) * Math.sin(a)], i * 3);
    const k = .5 + R() * .5; c.set(col.map(v => v * k), i * 3); s[i] = size(R);
  });
}

// Dust lanes trail each arm on its inner edge; returned as 2D points for the disc texture.
export function dust(n, arms, seed, tw) {
  const R = rnd(seed + 1000), out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const r = .12 + Math.pow(R(), .9) * .8, k = R() * arms | 0, a = k / arms * 6.283 + r * tw - .16 + gs(R) * .07;
    out[i * 2] = r * Math.cos(a); out[i * 2 + 1] = r * Math.sin(a);
  }
  return out;
}

// Cosmic web in units of billions of light-years (Sun at the origin, galactic frame).
// Far field: ~500 procedural nodes grouped in clumps (walls and voids) joined by bowed filaments.
// Near field (< ~1 Gly): real clusters at catalogue positions (Virgo, Fornax, Centaurus, Great Attractor,
// Shapley, Perseus, Coma, Hercules...) joined by filaments, so the Local Group / Laniakea scales are not empty.
// [RA h, Dec deg, distance Gly, weight]
const LOCAL = [
  [12.43, 12.7, .054, 1], [3.64, -35.45, .062, .7], [10.61, -27.5, .15, .7], [12.8, -41.3, .15, .8], [16.2, -60.9, .22, 1.2],
  [3.33, 41.5, .24, .9], [1.9, 33, .25, .7], [12.99, 27.98, .32, 1], [13.5, -31, .65, 1.6], [16.08, 17.7, .52, 1],
  [15.2, 5.7, .9, .8], [13.8, 26.6, 1, .8], [20.3, -41, .2, .7], [9.4, 15, .3, .5], [14.3, 8, .45, .6], [11.5, 55, .5, .5],
];
export function web() {
  const R = rnd(77), P = [], C = [], S = [];
  const nodes = [], weight = [];
  const add = (x, y, z, col, sz) => { P.push(x, y, z); C.push(col[0], col[1], col[2]); S.push(sz); };
  const pick = () => { const w = R(); return w < .6 ? [.55, .6, 1] : w < .85 ? [.85, .6, 1] : [1, .8, .55]; };
  // far field: parents -> children
  for (let k = 0; k < 56; k++) {
    const r = Math.cbrt(R()) * 42, a = R() * 6.283, b = Math.acos(2 * R() - 1);
    const cx = r * Math.sin(b) * Math.cos(a), cy = r * Math.cos(b), cz = r * Math.sin(b) * Math.sin(a), n = 6 + (R() * 7 | 0);
    for (let i = 0; i < n; i++) nodes.push([cx + gs(R) * 7, cy + gs(R) * 7, cz + gs(R) * 7]), weight.push(.6 + R() * .8);
  }
  // filaments: each node to its 2 nearest neighbours (shorter than 16 Gly), drawn as bowed curves
  const seen = new Set(), segs = [];
  nodes.forEach((nd, i) => {
    const d = nodes.map((m, j) => [Math.hypot(nd[0] - m[0], nd[1] - m[1], nd[2] - m[2]), j]).sort((a, b) => a[0] - b[0]);
    for (let q = 1; q <= 3; q++) {
      const j = d[q][1], key = i < j ? i + '_' + j : j + '_' + i;
      if (d[q][0] > 16 || (q === 3 && R() > .4) || seen.has(key)) continue;
      seen.add(key); segs.push([nd, nodes[j], d[q][0]]);
    }
  });
  const curve = (a, b, len, n, th, bow) => {
    const mx = (a[0] + b[0]) / 2 + gs(R) * len * bow, my = (a[1] + b[1]) / 2 + gs(R) * len * bow, mz = (a[2] + b[2]) / 2 + gs(R) * len * bow;
    for (let i = 0; i < n; i++) {
      const t = R(), u = 1 - t, e = th * (.5 + 1.2 * Math.sin(Math.PI * t));
      add(u * u * a[0] + 2 * u * t * mx + t * t * b[0] + gs(R) * e, u * u * a[1] + 2 * u * t * my + t * t * b[1] + gs(R) * e,
        u * u * a[2] + 2 * u * t * mz + t * t * b[2] + gs(R) * e, pick(), 1 + R() * 1.1);
    }
  };
  for (const [a, b, len] of segs) curve(a, b, len, 60 + len * 12 | 0, .3, .08);
  nodes.forEach((nd, i) => { const n = 90 * weight[i] | 0; for (let k = 0; k < n; k++) add(nd[0] + gs(R) * .7, nd[1] + gs(R) * .7, nd[2] + gs(R) * .7, pick(), 1 + R() * 1.3); });
  // near field: real clusters (Gly) + the Local Group at the origin
  const loc = LOCAL.map(([ra, dec, d, w]) => [...radec(ra, dec, d), w]).map(([x, y, z, w]) => [x, y, z, w]);
  loc.push([0, 0, 0, .5]);
  loc.forEach(([x, y, z, w]) => {
    const n = 900 * w | 0, sp = .035 * (.5 + w);
    for (let k = 0; k < n; k++) add(x + gs(R) * sp, y + gs(R) * sp, z + gs(R) * sp, R() < .6 ? [1, .85, .6] : pick(), 1 + R() * 1.4);
  });
  loc.forEach((a, i) => {
    const d = loc.map((m, j) => [Math.hypot(a[0] - m[0], a[1] - m[1], a[2] - m[2]), j]).sort((p, q) => p[0] - q[0]);
    for (let q = 1; q <= 3 && q < d.length; q++) {
      const j = d[q][1]; if (j < i && q <= 2 || d[q][0] > .6) continue;
      curve(a, loc[j], d[q][0], 500 * d[q][0] + 150 | 0, .02 + d[q][0] * .04, .07);
    }
  });
  // a diffuse scatter of field galaxies within ~1.5 Gly
  for (let k = 0; k < 14000; k++) {
    const r = Math.cbrt(R()) * 1.5, a = R() * 6.283, b = Math.acos(2 * R() - 1);
    add(r * Math.sin(b) * Math.cos(a), r * Math.cos(b), r * Math.sin(b) * Math.sin(a), pick(), .9 + R() * .8);
  }
  const n = S.length, p = new Float32Array(P), c = new Float32Array(C), s = new Float32Array(S);
  return { p, c, s, n };
}

// Night sky seen from the Sun: a dense band along the galactic plane plus scattered stars.
export function sky(n) {
  const R = rnd(5);
  return make(n, (i, p, c, s) => {
    const band = R() < .6, l = R() * 360, b = band ? gs(R) * 10 : Math.asin(2 * R() - 1) * 57.3;
    p.set(gal(l, b, 100), i * 3);
    const k = .35 + R() * .65, w = R();
    c.set(w < .7 ? [k, k, k] : w < .85 ? [k, k * .85, k * .6] : [k * .7, k * .8, k], i * 3);
    s[i] = R() < .015 ? 2.6 + R() * 2 : .9 + R() * .9;
  });
}
