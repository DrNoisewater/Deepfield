// Info-panel globe: a lit, properly projected sphere drawn from the body's real map (bundled 2K copies), or its procedural
// texture when no map exists. Earth adds clouds, night lights and ocean glint; Saturn its rings; the Sun limb darkening.
import { MAPS } from './maps.js';

const ATMO = { earth: [90, 166, 255], venus: [255, 217, 160], mars: [255, 154, 112], neptune: [127, 198, 255], uranus: [168, 240, 255], titan: [255, 180, 90], jupiter: [255, 230, 200], saturn: [255, 230, 190] };
const RING = { saturn: [1.15, 2.41], uranus: [1.6, 2.0] };
const imgs = new Map(), pix = new WeakMap();

// pixels of an image/canvas, downscaled to at most 1024 wide, cached
function pixels(src) {
  let p = pix.get(src); if (p) return p;
  const w = Math.min(1024, src.width), h = Math.max(1, Math.round(w * src.height / src.width)), c = document.createElement('canvas');
  c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, w, h);
  p = { w, h, d: x.getImageData(0, 0, w, h).data }; pix.set(src, p); return p;
}
// bundled map layer for a body, or null while it loads (onReady is called once it has)
function layer(id, name, onReady) {
  const url = MAPS[id]?.[name]?.[2048]; if (!url || !url.startsWith('./')) return null;
  let e = imgs.get(url);
  if (!e) { e = { img: new Image(), ok: false, cbs: [] }; imgs.set(url, e); e.img.onload = () => { e.ok = true; e.cbs.splice(0).forEach(f => f()); }; e.img.onerror = () => { e.bad = true; }; e.img.src = url; }
  if (e.ok) return e.img;
  if (!e.bad && onReady && !e.cbs.includes(onReady)) e.cbs.push(onReady);
  return null;
}
// bilinear sample of an equirectangular map at (u, v) in [0,1), u wrapping; writes into out[0..2]
function samp(p, u, v, out) {
  const fx = (u - Math.floor(u)) * p.w - .5, fy = Math.min(Math.max(v * p.h - .5, 0), p.h - 1.001);
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, xa = (x0 + p.w) % p.w, xb = (x0 + 1) % p.w, y1 = Math.min(y0 + 1, p.h - 1), d = p.d;
  const i00 = (y0 * p.w + xa) * 4, i10 = (y0 * p.w + xb) * 4, i01 = (y1 * p.w + xa) * 4, i11 = (y1 * p.w + xb) * 4;
  for (let k = 0; k < out.length; k++) out[k] = (d[i00 + k] * (1 - tx) + d[i10 + k] * tx) * (1 - ty) + (d[i01 + k] * (1 - tx) + d[i11 + k] * tx) * ty;
  return out;
}
const sRGB = c => c <= 0 ? 0 : c >= 1 ? 255 : 255 * (c < .0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - .055);
const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); };
const LUT = new Float32Array(256).map((_, i) => lin(i));

// draws the globe centred in a w x h context; returns false if there is nothing to draw
export function drawGlobe(x, o, w, h, onReady) {
  const id = o.id, sun = o.kind === 'sun', ring = RING[id] && (id === 'saturn' ? layer(id, 'ring', onReady) : null);
  const col = layer(id, 'color', onReady) || o.cv; if (!col) return false;
  const P = pixels(col), clouds = id === 'earth' && layer(id, 'clouds', onReady), night = id === 'earth' && layer(id, 'night', onReady), spec = id === 'earth' && layer(id, 'spec', onReady);
  const PC = clouds && pixels(clouds), PN = night && pixels(night), PS = spec && pixels(spec), PR = ring && pixels(ring);
  const r = Math.round(h * (ring ? .2 : .42)), cx = w / 2, cy = h / 2, tilt = .42; // ring opening: sin of the view's elevation above the ring plane
  const Ro = ring ? RING[id][1] * r : r * 1.06, bw = Math.ceil(Ro + 2), bh = Math.ceil((ring ? Ro * tilt : Ro) + 2);
  const W = bw * 2, H = Math.max(bh, r + 2) * 2, img = x.createImageData(W, H), D = img.data;
  const L = [-.62, .42, .66], lm = Math.hypot(...L); L[0] /= lm; L[1] /= lm; L[2] /= lm; // sun from the upper left, slightly in front
  const H2 = [L[0], L[1], L[2] + 1], hm = Math.hypot(...H2); H2[0] /= hm; H2[1] /= hm; H2[2] /= hm;
  const at = ATMO[id], lon0 = id === 'earth' ? .35 : 0, c = [0, 0, 0], cc = [0, 0, 0], cn = [0, 0, 0], cs = [0, 0, 0], cr = [0, 0, 0, 0];
  const ox = W / 2, oy = H / 2;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const px = i + .5 - ox, py = oy - (j + .5), nx = px / r, ny = py / r, d2 = nx * nx + ny * ny, k = (j * W + i) * 4;
    let R = 0, G = 0, B = 0, A = 0;
    // ring point under this pixel (ring plane seen at `tilt`): behind the planet when it lies above the centre line
    let ringA = 0, rr = 0;
    if (PR) {
      const ry = py / tilt; rr = Math.hypot(px, ry) / r;
      if (rr >= RING[id][0] && rr <= RING[id][1]) {
        samp(PR, (rr - RING[id][0]) / (RING[id][1] - RING[id][0]), .5, cr);
        ringA = cr[3] / 255 * .95;
        cr[0] = LUT[cr[0] | 0] * .9; cr[1] = LUT[cr[1] | 0] * .9; cr[2] = LUT[cr[2] | 0] * .9;
      }
    }
    const front = ringA && py < 0; // the lower half of the ellipse is the near side
    if (ringA && !front) { R = cr[0]; G = cr[1]; B = cr[2]; A = ringA; }
    if (d2 < 1.0 + 2 / r) {
      const dd = Math.sqrt(d2), edge = Math.min(1, Math.max(0, (1 - dd) * r + .5));
      if (edge > 0) {
        const nz = Math.sqrt(Math.max(0, 1 - d2)), lat = Math.asin(Math.max(-1, Math.min(1, ny))), lon = Math.atan2(nx, nz) + lon0;
        const u = lon / 6.2831853 + .5, v = .5 - lat / Math.PI;
        samp(P, u, v, c); let r0 = LUT[c[0] | 0], g0 = LUT[c[1] | 0], b0 = LUT[c[2] | 0];
        const ndl = nx * L[0] + ny * L[1] + nz * L[2];
        if (sun) { const ld = .35 + .65 * Math.pow(nz, .55); r0 *= 2.2 * ld; g0 *= 2 * ld * (.85 + .15 * nz); b0 *= 1.8 * ld * (.7 + .3 * nz); }
        else {
          const day = Math.max(0, Math.min(1, (ndl + .08) / .3)), lam = Math.max(0, ndl);
          if (PC) { samp(PC, u, v, cc); const a = cc[0] / 255 * .95; r0 = r0 * (1 - a) + .85 * a; g0 = g0 * (1 - a) + .86 * a; b0 = b0 * (1 - a) + .88 * a; }
          let s = .015 + lam * 1.15; r0 *= s; g0 *= s; b0 *= s;
          if (PS && lam > 0) { samp(PS, u, v, cs); const nh = Math.max(0, nx * H2[0] + ny * H2[1] + nz * H2[2]), gl = cs[0] / 255 * Math.pow(nh, 60) * 1.6; r0 += gl; g0 += gl * .95; b0 += gl * .85; }
          if (PN) { samp(PN, u, v, cn); const n = (1 - day) * (1 - (PC ? cc[0] / 255 : 0)); r0 += LUT[cn[0] | 0] * 1.4 * n; g0 += LUT[cn[1] | 0] * 1.1 * n; b0 += LUT[cn[2] | 0] * .6 * n; }
          if (at) { const rim = Math.pow(1 - nz, 2.2) * Math.max(0, ndl + .25) * 1.3; r0 += LUT[at[0]] * rim; g0 += LUT[at[1]] * rim; b0 += LUT[at[2]] * rim; }
        }
        R = R * (1 - edge) + r0 * edge; G = G * (1 - edge) + g0 * edge; B = B * (1 - edge) + b0 * edge; A = A + (1 - A) * edge;
      }
    } else if (at && !sun) { // thin glowing atmosphere just past the limb, on the lit side
      const dd = Math.sqrt(d2), t = (dd - 1) * r;
      if (t < r * .05) { const f = Math.pow(1 - t / (r * .05), 2) * Math.max(0, (nx * L[0] + ny * L[1]) / dd + .3) * .6; R += LUT[at[0]] * f; G += LUT[at[1]] * f; B += LUT[at[2]] * f; A = Math.max(A, Math.min(1, f * 2)); }
    }
    if (front) { R = R * (1 - ringA) + cr[0] * ringA; G = G * (1 - ringA) + cr[1] * ringA; B = B * (1 - ringA) + cr[2] * ringA; A = A + (1 - A) * ringA; }
    if (A <= 0) continue;
    // values are light premultiplied by coverage; un-premultiply, tone-map softly, back to sRGB
    const tm = v => { v /= A; return sRGB(v / (1 + v * .15)); };
    D[k] = tm(R); D[k + 1] = tm(G); D[k + 2] = tm(B); D[k + 3] = A * 255;
  }
  const t = document.createElement('canvas'); t.width = W; t.height = H; t.getContext('2d').putImageData(img, 0, 0);
  if (sun) { x.globalCompositeOperation = 'lighter'; const g = x.createRadialGradient(cx, cy, r * .9, cx, cy, r * 1.9); g.addColorStop(0, 'rgba(255,190,90,.55)'); g.addColorStop(.35, 'rgba(255,140,40,.18)'); g.addColorStop(1, 'rgba(255,120,30,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); }
  x.globalCompositeOperation = 'source-over'; x.drawImage(t, Math.round(cx - ox), Math.round(cy - oy));
  return true;
}
