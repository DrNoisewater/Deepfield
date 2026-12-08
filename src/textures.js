// Canvas-based textures (main thread). Heavy HD pixel work lives in noise.js / worker.js.
import * as THREE from 'three';
import { rnd } from './util.js';
import { planetPixels } from './noise.js';
import { dust } from './galaxy.js';

export function cv(w, h, f) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; }
export function radial(x, cx, cy, r, stops) { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); stops.forEach(s => g.addColorStop(s[0], s[1])); return g; }
export const cfg = { aniso: 1 };
export function tex(c) { const t = new THREE.CanvasTexture(c); t.anisotropy = cfg.aniso; t.colorSpace = THREE.SRGBColorSpace; return t; }
export function toCanvas(d, w, h) { return cv(w, h, x => x.putImageData(new ImageData(d, w, h), 0, 0)); }

export const dotC = cv(64, 64, x => { x.fillStyle = radial(x, 32, 32, 32, [[0, '#fff'], [.3, 'rgba(255,255,255,.7)'], [1, 'rgba(255,255,255,0)']]); x.fillRect(0, 0, 64, 64); });
export const glowC = cv(256, 256, x => { x.fillStyle = radial(x, 128, 128, 128, [[0, '#fff'], [.06, 'rgba(255,255,255,.85)'], [.25, 'rgba(255,255,255,.2)'], [.6, 'rgba(255,255,255,.05)'], [1, 'rgba(255,255,255,0)']]); x.fillRect(0, 0, 256, 256); });
// Lens-flare style star spikes for bright stars.
export const flareC = cv(256, 256, x => {
  x.fillStyle = radial(x, 128, 128, 128, [[0, '#fff'], [.05, 'rgba(255,255,255,.9)'], [.2, 'rgba(255,255,255,.15)'], [1, 'rgba(255,255,255,0)']]); x.fillRect(0, 0, 256, 256);
  x.globalCompositeOperation = 'lighter';
  for (const [w, a] of [[3, .55], [1.5, .3]]) {
    for (const ang of [0, Math.PI / 2]) {
      x.save(); x.translate(128, 128); x.rotate(ang);
      const g = x.createLinearGradient(-128, 0, 128, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(-128, -w / 2, 256, w); x.restore();
    }
  }
});

function mask(x, w) {
  x.globalCompositeOperation = 'destination-in';
  x.fillStyle = radial(x, w / 2, w / 2, w / 2, [[0, '#000'], [.6, 'rgba(0,0,0,.85)'], [1, 'rgba(0,0,0,0)']]);
  x.fillRect(0, 0, w, w);
}

// Quick low-res nebula used until the worker delivers the HD version.
export function cloud(seed, cols, n = 150, flat = .8) {
  const R = rnd(seed);
  return cv(256, 256, x => {
    x.fillStyle = '#000'; x.fillRect(0, 0, 256, 256); x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const a = R() * 6.283, rr = Math.pow(R(), .7) * 78, px = 128 + Math.cos(a) * rr, py = 128 + Math.sin(a) * rr * flat, s = 10 + R() * 42, c = cols[i % cols.length];
      x.fillStyle = radial(x, px, py, s, [[0, c + '50'], [1, c + '00']]); x.fillRect(px - s, py - s, 2 * s, 2 * s);
    }
  });
}
// Sprinkle sharp stars with soft halos over an HD nebula canvas.
export function nebStars(c, seed) {
  const x = c.getContext('2d'), w = c.width, R = rnd(seed + 3);
  x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 420; i++) {
    const px = R() * w, py = R() * w, s = R() < .05 ? 4 + R() * 9 : 1 + R();
    x.fillStyle = radial(x, px, py, s * 2, [[0, '#fff'], [.35, 'rgba(225,238,255,.6)'], [1, 'rgba(200,220,255,0)']]);
    x.fillRect(px - s * 2, py - s * 2, s * 4, s * 4);
  }
  return c;
}

export function deepC(seed, lens) {
  const R = rnd(seed);
  return cv(512, 512, x => {
    const cs = ['#ffd9a0', '#ffb070', '#ff7b5c', '#fff4e0', '#c9b6ff'];
    for (let i = 0; i < 700; i++) {
      const px = 40 + R() * 432, py = 40 + R() * 432, s = 1 + R() * R() * 9;
      x.fillStyle = cs[i % 5]; x.globalAlpha = .4 + R() * .6; x.beginPath(); x.ellipse(px, py, s, s * (.4 + R() * .6), R() * 3, 0, 6.283); x.fill();
    }
    if (lens) {
      x.strokeStyle = '#ffc88a'; x.lineWidth = 2.6;
      for (let i = 0; i < 18; i++) { const r = 60 + R() * 140, a = R() * 6.283; x.globalAlpha = .5 + R() * .4; x.beginPath(); x.arc(256, 256, r, a, a + .3 + R() * .4); x.stroke(); }
      x.globalAlpha = 1; x.fillStyle = radial(x, 256, 256, 60, [[0, '#fff3d6'], [1, 'rgba(255,220,160,0)']]); x.fillRect(180, 180, 152, 152);
    }
    x.globalAlpha = 1; mask(x, 512);
  });
}

export const cmbC = () => cv(1024, 512, (x, w, h) => {
  const R = rnd(9); x.fillStyle = '#5a4a7a'; x.fillRect(0, 0, w, h);
  const cs = ['#3046d8', '#e0883a', '#7a62c0', '#f2b25a', '#2a7ad0'];
  for (let i = 0; i < 9000; i++) { x.globalAlpha = .16; x.fillStyle = cs[i % 5]; x.beginPath(); x.arc(R() * w, R() * h, 2 + R() * 14, 0, 6.283); x.fill(); }
});

export function planetQuick(o) { return toCanvas(planetPixels({ id: o.id, tex: o.tex }, 128), 128, 64); }
export function jupiterSpot(c) {
  const x = c.getContext('2d'), w = c.width, h = c.height;
  x.save(); x.translate(w * .62, h * .63); x.scale(1.8, 1);
  x.fillStyle = radial(x, 0, 0, w * .03, [[0, 'rgba(190,90,60,.95)'], [.7, 'rgba(200,110,80,.6)'], [1, 'rgba(190,100,70,0)']]);
  x.fillRect(-w * .04, -w * .04, w * .08, w * .08); x.restore();
}

// Face-on glow of a spiral galaxy with dark dust lanes, seen from a distance.
export function discC(o, g) {
  const S = 512, acc = new Float32Array(S * S * 3), dm = new Float32Array(S * S), st = g.n > 70000 ? 2 : 1, h = S / 2, sc = S * .47;
  for (let i = 0; i < g.n; i += st) {
    const x = (h + g.p[i * 3] * sc) | 0, y = (h + g.p[i * 3 + 2] * sc) | 0;
    if (x < 0 || y < 0 || x >= S || y >= S) continue;
    const k = (y * S + x) * 3, b = g.s[i] * .6; acc[k] += g.c[i * 3] * b; acc[k + 1] += g.c[i * 3 + 1] * b; acc[k + 2] += g.c[i * 3 + 2] * b;
  }
  const sp = o.spiral, dd = dust(26000, sp[1], sp[2], (sp[3] && sp[3].tw) || 5.5);
  for (let i = 0; i < dd.length; i += 2) {
    const x = (h + dd[i] * sc) | 0, y = (h + dd[i + 1] * sc) | 0;
    if (x >= 1 && y >= 1 && x < S - 1 && y < S - 1) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) dm[(y + a) * S + x + b] += a || b ? .25 : .6;
  }
  const t = v => 255 * (1 - Math.exp(-v * .5)), sm = cv(S, S, () => {}), sx = sm.getContext('2d'), im = sx.createImageData(S, S);
  for (let i = 0; i < S * S; i++) {
    const keep = 1 - Math.min(.88, dm[i] * .35);
    im.data[i * 4] = t(acc[i * 3]) * keep; im.data[i * 4 + 1] = t(acc[i * 3 + 1]) * keep; im.data[i * 4 + 2] = t(acc[i * 3 + 2]) * keep; im.data[i * 4 + 3] = 255;
  }
  sx.putImageData(im, 0, 0);
  return cv(1024, 1024, x => {
    x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 1024); x.globalCompositeOperation = 'lighter';
    x.filter = 'blur(10px)'; x.drawImage(sm, 0, 0, 1024, 1024); x.filter = 'none';
    x.globalAlpha = .85; x.drawImage(sm, 0, 0, 1024, 1024);
  });
}

// Real photo, scaled to fit the GPU and feathered so it blends into space.
export function feather(im, max = 2048) {
  const s = Math.min(1, max / Math.max(im.width, im.height)), w = Math.max(2, im.width * s | 0), h = Math.max(2, im.height * s | 0);
  return cv(w, h, x => {
    x.drawImage(im, 0, 0, w, h);
    x.globalCompositeOperation = 'destination-in';
    x.save(); x.translate(w / 2, h / 2); x.scale(1, h / w);
    x.fillStyle = radial(x, 0, 0, w * .5, [[0, '#000'], [.45, '#000'], [.75, 'rgba(0,0,0,.45)'], [1, 'rgba(0,0,0,0)']]); // fade fully out by the frame edge: no square border in 3D
    x.fillRect(-w, -w, 2 * w, 2 * w); x.restore();
  });
}
