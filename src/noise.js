// Pure pixel generators (no DOM), so they run in the texture worker or on the main thread.
import { rnd } from './util.js';

const cl = (v, a, b) => Math.min(b, Math.max(a, v));
export const mx = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

// Value noise, optionally tileable horizontally with period px (for planet maps).
export function noise2(seed) {
  const R = rnd(seed), N = 256, g = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) g[i] = R();
  return (x, y, px) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), Q = px || N;
    const x0 = (((xi % Q) + Q) % Q) & 255, x1 = (((xi % Q) + Q) % Q + 1) % Q & 255, y0 = yi & 255, y1 = (yi + 1) & 255;
    const a = g[y0 * N + x0], b = g[y0 * N + x1], c = g[y1 * N + x0], d = g[y1 * N + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
export function fbm(n, x, y, o, px) {
  let s = 0, a = .5, f = 1, t = 0;
  for (let i = 0; i < o; i++) { s += a * n(x * f, y * f, px ? px * f : 0); t += a; a *= .5; f *= 2; }
  return s / t;
}

function fill(w, h, f) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const p = (j * w + i) * 4, r = f(i, j);
    d[p] = r[0]; d[p + 1] = r[1]; d[p + 2] = r[2]; d[p + 3] = r[3] ?? 255;
  }
  return d;
}

// Equirectangular planet surface. spec = {id, tex:[seed, kind, c1, c2]}
export function planetPixels(spec, w) {
  const [seed, kind, c1, c2] = spec.tex, h = w / 2, n = noise2(seed), n2 = noise2(seed + 99), k = 8 / w;
  const nb = spec.id === 'jupiter' ? 17 : spec.id === 'saturn' ? 12 : 6;
  return fill(w, h, (i, j) => {
    const X = i * k, Y = j * k, lat = Math.abs(j / h - .5) * 2;
    if (kind === 'bands') {
      const t = fbm(n, X, Y * .6, 6, 8), b = .5 + .5 * Math.sin(j / h * Math.PI * nb + t * 5);
      const m = cl(b * .78 + fbm(n2, X * 2, Y * 2, 5, 16) * .3, 0, 1);
      let col = mx(c2, c1, m);
      if (lat > .8) col = mx(col, c2, (lat - .8) * 2.5);
      return col;
    }
    if (kind === 'earth') {
      const e = fbm(n, X, Y, 7, 8);
      if (lat > .9 - e * .12) return [232, 238, 246];
      if (e > .53) {
        const t = cl((e - .53) * 6, 0, 1);
        const dry = cl(fbm(n2, X * 1.5, Y * 1.5, 5, 12) * 1.4 - .45 + (1 - Math.abs(lat - .32) * 3) * .3, 0, 1);
        return mx(mx([46, 86, 42], [164, 142, 96], dry), [120, 110, 95], t * .5);
      }
      return mx([8, 26, 70], [28, 92, 150], cl(e / .53, 0, 1) ** 3);
    }
    const t = fbm(n, X, Y, 7, 8), cr = fbm(n2, X * 3, Y * 3, 3, 24);
    return mx(c2, c1, cl(t ** .8 + (cr > .62 ? -.15 : 0), 0, 1));
  });
}

export function cloudsPixels(w) {
  const n = noise2(404), h = w / 2, k = 12 / w;
  return fill(w, h, (i, j) => { const v = fbm(n, i * k, j * k, 6, 12); return [255, 255, 255, cl((v - .5) * 3.2, 0, 1) * 235]; });
}

// Nebula cloud: domain-warped fbm through the object's palette, fading to black at the edge.
export function nebPixels(spec, w) {
  const [seed, cols] = spec.cl, n = noise2(seed), n2 = noise2(seed + 7), pal = cols.map(hex), s = 6 / w;
  return fill(w, w, (i, j) => {
    const dx = i / w - .5, dy = j / w - .5, rr = Math.hypot(dx, dy * 1.15) * 2, fall = cl(1 - rr, 0, 1) ** 1.4;
    if (fall <= 0) return [0, 0, 0];
    const X = i * s, Y = j * s, wp = fbm(n2, X * .8, Y * .8, 4), t = fbm(n, X + wp * 2.4, Y + wp * 2.4, 7);
    const dn = cl((t - .36) * 2.6, 0, 1) ** 1.7 * fall;
    const ci = cl(fbm(n2, X * .5 + 9, Y * .5, 3) * 1.6 - .3, 0, .999) * (pal.length - 1);
    const a = pal[ci | 0], b = pal[Math.min(pal.length - 1, (ci | 0) + 1)], col = mx(a, b, ci % 1);
    const core = cl(1 - rr * 2.2, 0, 1) ** 2 * .5;
    return [col[0] * dn * 1.5 + 255 * core * dn, col[1] * dn * 1.5 + 240 * core * dn, col[2] * dn * 1.5 + 220 * core * dn];
  });
}
