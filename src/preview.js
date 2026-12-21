// Info-panel globe: a lit, properly projected sphere drawn from the body's real map (bundled 2K copies), or its procedural
// texture when no map exists. Earth adds clouds, night lights and ocean glint; Saturn its rings; the Sun limb darkening.
import { MAPS } from './maps.js';
import { bb } from './astro.js';

const ATMO = { earth: [90, 166, 255], venus: [255, 217, 160], mars: [255, 154, 112], neptune: [127, 198, 255], uranus: [168, 240, 255], titan: [255, 180, 90], jupiter: [255, 230, 200], saturn: [255, 230, 190] };
const RING = { saturn: [1.15, 2.41], uranus: [1.6, 2.0] };
const imgs = new Map(), pix = new WeakMap(), MAXIMGS = 10;

// pixels of an image/canvas, downscaled to at most 2048 wide, cached
function pixels(src) {
  let p = pix.get(src); if (p) return p;
  const w = Math.min(2048, src.width), h = Math.max(1, Math.round(w * src.height / src.width)), c = document.createElement('canvas');
  c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, w, h);
  p = { w, h, d: x.getImageData(0, 0, w, h).data }; pix.set(src, p); return p;
}
// bundled map layer for a body, or null while it loads (onReady is called once it has)
function layer(id, name, onReady) {
  const url = MAPS[id]?.[name]?.[2048]; if (!url || !url.startsWith('./')) return null;
  let e = imgs.get(url);
  if (e) { imgs.delete(url); imgs.set(url, e); } // LRU: most recently used last
  else { if (imgs.size >= MAXIMGS) for (const [k, v] of imgs) { if (v.ok) { imgs.delete(k); break; } } /* evict the oldest loaded map (its pixel cache goes with it) */ }
  if (!e) { e = { img: new Image(), ok: false, cbs: [] }; imgs.set(url, e); e.img.onload = () => { e.ok = true; e.cbs.splice(0).forEach(f => f()); }; e.img.onerror = () => { imgs.delete(url); }; /* failed: forget it, so the next draw tries again */ e.img.src = url; }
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
const tm = (v, A) => { v /= A; return sRGB(v / (1 + v * .15)); };
const LUT = new Float32Array(256).map((_, i) => lin(i));

// draws the globe centred in a w x h context; returns false if there is nothing to draw
export function drawGlobe(x, o, w, h, onReady) {
  const id = o.id, sun = o.kind === 'sun', ring = RING[id] && (id === 'saturn' ? layer(id, 'ring', onReady) : null);
  const col = layer(id, 'color', onReady) || (MAPS[id]?.color ? null : o.cv); if (!col) return MAPS[id]?.color ? 'wait' : false; // real map still loading: never show the rough stand-in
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
    D[k] = tm(R, A); D[k + 1] = tm(G, A); D[k + 2] = tm(B, A); D[k + 3] = A * 255;
  }
  const t = document.createElement('canvas'); t.width = W; t.height = H; t.getContext('2d').putImageData(img, 0, 0);
  if (sun) { x.globalCompositeOperation = 'lighter'; const g = x.createRadialGradient(cx, cy, r * .9, cx, cy, r * 1.9); g.addColorStop(0, 'rgba(255,190,90,.55)'); g.addColorStop(.35, 'rgba(255,140,40,.18)'); g.addColorStop(1, 'rgba(255,120,30,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); }
  x.globalCompositeOperation = 'source-over'; x.drawImage(t, Math.round(cx - ox), Math.round(cy - oy));
  return true;
}

/* ---------- info-card pictures for objects without a surface map: stars, black holes, pulsars, nebulae, clusters, galaxies ---------- */
const hex2rgb = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : null; };
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function glowAt(x, cx, cy, R, c, a) { const g = x.createRadialGradient(cx, cy, 0, cx, cy, R); for (let i = 0; i <= 8; i++) { const t = i / 8; g.addColorStop(t, rgba(c, a * Math.pow(1 - t, 2.4))); } x.fillStyle = g; x.fillRect(cx - R, cy - R, R * 2, R * 2); }
function streak(x, cx, cy, len, th, ang, c, a) { x.save(); x.translate(cx, cy); x.rotate(ang); const g = x.createLinearGradient(-len, 0, len, 0); g.addColorStop(0, rgba(c, 0)); g.addColorStop(.5, rgba(c, a)); g.addColorStop(1, rgba(c, 0)); x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, len, th, 0, 0, 6.2832); x.fill(); x.restore(); }
function starDisc(x, cx, cy, r, c) { // limb-darkened disc: I = 1 - u(1-mu) - v(1-mu)^2 per channel, hotter/whiter core
  const U = [.52, .7, .9], V = [.22, .16, .05], g = x.createRadialGradient(cx, cy, 0, cx, cy, r), cw = mixc(c, [255, 255, 255], .45);
  for (let i = 0; i <= 24; i++) { const t = i / 24, mu = Math.sqrt(Math.max(0, 1 - t * t)), q = 1 - mu, base = mixc(cw, c, Math.min(1, t * 1.4)); g.addColorStop(Math.min(t, .999), rgba(base.map((v, k) => Math.min(255, v * Math.max(.04, 1 - U[k] * q - V[k] * q * q) * 1.35), 0), 1)); }
  g.addColorStop(1, rgba(c.map(v => v * .12), 0)); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 6.2832); x.fill();
}
function bhImage(x, S, inc) { // port of the in-scene bhMat look (Doppler-beamed tilted disc, lensed far side, photon ring), tone-mapped
  const im = x.createImageData(S, S), D = im.data, ci = Math.max(Math.cos(inc), .06), si = Math.sin(inc), rs = .19;
  const hs = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const vn = (a, b) => { const ia = Math.floor(a), ib = Math.floor(b); let fa = a - ia, fb = b - ib; fa = fa * fa * (3 - 2 * fa); fb = fb * fb * (3 - 2 * fb); return (hs(ia, ib) * (1 - fa) + hs(ia + 1, ib) * fa) * (1 - fb) + (hs(ia, ib + 1) * (1 - fa) + hs(ia + 1, ib + 1) * fa) * fb; };
  const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const disk = (rr, ang) => { if (rr < .27 || rr > 1) return 0; const e = sm(.27, .31, rr) * (1 - sm(.6, 1, rr)), sw = ang * 3, n = vn(sw * 2, rr * 22) * .6 + vn(sw * 5, rr * 55) * .4; return e * (.3 + .95 * n) * (.3 / rr); };
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const px = (i + .5) / S * 2 - 1, py = 1 - (j + .5) / S * 2, r = Math.hypot(px, py); if (r > 1) continue;
    const dqx = px, dqy = py / ci, dr = Math.hypot(dqx, dqy), dop = 1 + .85 * Math.max(-1, Math.min(1, -dqx / Math.max(dr, .001))) * si;
    const I1 = disk(dr, Math.atan2(dqy, dqx)) * dop, rl = .27 + (r - rs * 1.05) * 2.6;
    const I2 = disk(rl, Math.atan2(py, px) + 3.14159) * (py > 0 ? 1 : .35) * sm(rs * 1.02, rs * 1.12, r) * (1 - sm(.36, .55, r)) * (1 + .6 * Math.max(-1, Math.min(1, -px / Math.max(r, .001)))) * si;
    const ring = Math.exp(-Math.pow((r - rs * 1.06) / .008, 2)) * 1.8, I = r < rs ? (py < 0 ? I1 : 0) : I1 + I2 + ring, k = (j * S + i) * 4;
    if (I <= 0.002 && r >= rs * .98) continue;
    const m = Math.min(1, I * .7), cr = I * 2.4, cg = (.5 + .43 * m) * I * 2.4, cb = (.16 + .66 * m) * I * 2.4, tm = v => 255 * Math.pow(1 - Math.exp(-v * 1.1), 1 / 2.2);
    D[k] = tm(cr); D[k + 1] = tm(cg); D[k + 2] = tm(cb); D[k + 3] = r < rs * .98 ? 255 : Math.min(1, I * 1.6) * 255;
  }
  const c = document.createElement('canvas'); c.width = c.height = S; c.getContext('2d').putImageData(im, 0, 0); return c;
}
// Draws a card picture centred in a w x h context for kinds with no surface map. Returns true when it drew, false to let the caller fall back.
//   star/sun (no map): limb-darkened disc coloured from o.T (K) or o.col, corona + glare; bh: shadow, photon ring, tilted Doppler disc (o.inc);
//   pulsar: small hot disc with twin beams; nebula/cluster/galaxy/deep: o.discCanvas (tilted by o.inc for galaxies) or o.cv, fitted with its aspect,
//   edge-faded to a soft round shape and toned down so it is not clipped white.
export function drawCard(x, o, w, h) {
  const k = o.kind, cx = w / 2, cy = h / 2, prev = x.globalCompositeOperation; let ok = true;
  const c = (o.T ? bb(o.T).map(v => v * 255) : hex2rgb(o.col)) || [255, 220, 170];
  x.save(); x.globalCompositeOperation = 'lighter';
  if ((k === 'star' || k === 'sun') && !o.tex) {
    const r = h * .2; glowAt(x, cx, cy, h * .62, c, .55); glowAt(x, cx, cy, h * .3, mixc(c, [255, 255, 255], .4), .5);
    streak(x, cx, cy, h * .55, h * .006, 0, mixc(c, [255, 255, 255], .5), .5); streak(x, cx, cy, h * .4, h * .005, 1.5708, mixc(c, [255, 255, 255], .5), .4);
    x.globalCompositeOperation = 'source-over'; starDisc(x, cx, cy, r, c); x.globalCompositeOperation = 'lighter'; glowAt(x, cx, cy, r * 1.25, c, .35);
  } else if (k === 'bh') {
    const S = Math.round(h * .96); glowAt(x, cx, cy, h * .5, [255, 150, 70], .22); x.globalCompositeOperation = 'source-over';
    x.drawImage(bhImage(x, S, o.inc ?? .9), Math.round(cx - S / 2), Math.round(cy - S / 2));
  } else if (k === 'pulsar') {
    const hot = [190, 215, 255], a = .5; glowAt(x, cx, cy, h * .4, hot, .5);
    for (const sg of [1, -1]) { x.save(); x.translate(cx, cy); x.rotate(a); const g = x.createLinearGradient(0, 0, 0, -sg * h * .55); g.addColorStop(0, 'rgba(200,225,255,.85)'); g.addColorStop(1, 'rgba(140,190,255,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(-h * .012, 0); x.lineTo(-h * .075, -sg * h * .55); x.lineTo(h * .075, -sg * h * .55); x.lineTo(h * .012, 0); x.fill(); x.restore(); }
    x.globalCompositeOperation = 'source-over'; starDisc(x, cx, cy, h * .05, [215, 230, 255]); x.globalCompositeOperation = 'lighter'; glowAt(x, cx, cy, h * .12, [220, 235, 255], .8);
  } else if (k === 'nebula' || k === 'cluster' || k === 'galaxy' || k === 'deep') {
    const src = o.discCanvas || o.cv;
    if (!src && k === 'cluster') { // no texture: scatter real-looking stars (blue-white open cluster, gold globular)
      const glob = /globular/i.test(o.type || '') || o.blob, n = glob ? 2600 : 140, rad = h * (glob ? .16 : .3);
      let sd = 0; for (const ch of String(o.id)) sd = (sd * 31 + ch.charCodeAt(0)) >>> 0; const R = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
      if (glob) glowAt(x, cx, cy, rad * 1.1, [255, 220, 160], .45);
      for (let i = 0; i < n; i++) {
        const g = Math.sqrt(-2 * Math.log(R() + 1e-9)) * (glob ? .45 : .6), a = R() * 6.2832, px = cx + Math.cos(a) * g * rad, py = cy + Math.sin(a) * g * rad;
        const b = Math.pow(R(), glob ? 3 : 6), sz = 1 + b * (glob ? 3 : 9), c = glob ? [255, 215 + R() * 30 | 0, 160 + R() * 60 | 0] : [175 + R() * 60 | 0, 205 + R() * 40 | 0, 255];
        if (b > .35) glowAt(x, px, py, sz * 4, c, .25 * b);
        x.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${.35 + .65 * b})`; x.beginPath(); x.arc(px, py, sz, 0, 6.2832); x.fill();
      }
    } else if (!src) ok = false; else {
      const gal = !!o.discCanvas, S = 768, sc = Math.min(1, Math.max(.25, Math.cos(gal ? o.inc || 0 : 0))), a = src.width / src.height;
      const t = document.createElement('canvas'); t.width = S; t.height = Math.max(1, Math.round(S / a)); const tx = t.getContext('2d');
      tx.drawImage(src, 0, 0, t.width, t.height);
      tx.globalCompositeOperation = 'multiply'; tx.fillStyle = 'rgb(205,200,195)'; tx.fillRect(0, 0, t.width, t.height); // tone down so bright cores are not clipped
      tx.globalCompositeOperation = 'destination-in'; const m = tx.createRadialGradient(t.width / 2, t.height / 2, 0, t.width / 2, t.height / 2, Math.min(t.width, t.height) / 2);
      for (let i = 0; i <= 8; i++) { const u = i / 8; m.addColorStop(u, `rgba(0,0,0,${u < .55 ? 1 : Math.pow(1 - (u - .55) / .45, 1.6)})`); } tx.fillStyle = m; tx.fillRect(0, 0, t.width, t.height);
      const ph = h * (gal ? 1.5 : .98), pw = ph * a; x.globalAlpha = gal ? .9 : .6; /* nebula clouds are dense: lower alpha keeps colour instead of clipping to white */ x.drawImage(t, cx - pw / 2, cy - ph * sc / 2, pw, ph * sc);
      if (gal) glowAt(x, cx, cy, h * .13, [255, 226, 176], .35);
    }
  } else ok = false;
  x.restore(); x.globalCompositeOperation = prev; return ok;
}
