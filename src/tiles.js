// Zoom-in surface detail from NASA Trek WMTS tiles (CORS *). Geographic (EQ) tile matrix set "default028mm":
// 256 px tiles, level z has 2^(z+1) x 2^z tiles, top-left corner (-180, 90), rows counted from the north, east-positive longitude, so a
// tile maps linearly onto the bodies' equirectangular uv (u = (lon+180)/360, v = (lat+90)/180) without any conversion.
// A TileDetail keeps one 2048x2048 canvas (8x8 tiles) for a window around the surface point under the camera; bodies.js samples it in the
// planet shader inside the window and fades back to the base map at its edge, so nothing pops.
import * as THREE from 'three';
import { fetchT } from './imagery.js';

const TREK = 'https://trek.nasa.gov/tiles/';
const P = '/1.0.0/default/default028mm/{z}/{row}/{col}.jpg';
// Earth: NASA GIBS WMS cut to the same grid (one 256 px GetMap per tile, bbox = that tile), Landsat WELD year-2000 global true-colour
// mosaic (Landsat 7, ~30 m/px, cloud-free, public domain). It has no data over open ocean (opaque black there): `nodata` makes those
// pixels transparent so the shader keeps the base map. `color`: tiles replace the base colour instead of adding luminance detail only.
const GIBS = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&STYLES=&FORMAT=image/jpeg'
  + '&SRS=EPSG:4326&WIDTH=256&HEIGHT=256&LAYERS=Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual&TIME=2000-12-01&BBOX=';
const gibsTile = (z, row, col) => { const d = 180 / (1 << z), x = -180 + col * d, y = 90 - row * d; return GIBS + [x, y - d, x + d, y].join(','); };
// maxZ comes from each layer's capabilities (the grid levels that actually serve tiles).
export const TILE_SRC = {
  earth: { tile: gibsTile, maxZ: 11, color: true, nodata: true },
  moon: { url: TREK + 'Moon/EQ/LRO_WAC_Mosaic_Global_303ppd_v02' + P, maxZ: 8 },
  mars: { url: TREK + 'Mars/EQ/Mars_Viking_MDIM21_ClrMosaic_global_232m' + P, maxZ: 7 },
  mercury: { url: TREK + 'Mercury/EQ/Mercury_MESSENGER_MDIS_Basemap_BDR_Mosaic_Global_166m' + P, maxZ: 7 },
};

const TS = 256, N = 8, SIZE = TS * N, MIN_Z = 4, CAP = 6, LRU = 360, RETRY = 3e4, TMO = 15000;
const fix = (id, z, r, c) => TILE_SRC[id].tile ? TILE_SRC[id].tile(z, r, c) : TILE_SRC[id].url.replace('{z}', z).replace('{row}', r).replace('{col}', c);

/* ---------- tile cache + capped, prioritised fetch queue ---------- */
const cache = new Map();      // key -> ImageBitmap | null (failed)
const fails = new Map();      // key -> time of a transient failure (network error, timeout, 5xx): retried after RETRY ms; only 400/404 are cached as null
const waiting = new Map();    // key -> job {key,url,pri,cbs:[{win,fn}]}
let queue = [], active = 0;

function remember(key, v) {
  cache.delete(key); cache.set(key, v);
  while (cache.size > LRU) { const k = cache.keys().next().value, b = cache.get(k); cache.delete(k); try { b?.close?.(); } catch { /* ignore */ } }
}
function pump() {
  while (active < CAP && queue.length) {
    queue.sort((a, b) => a.pri - b.pri);
    const j = queue.shift();
    j.cbs = j.cbs.filter(c => !c.win.dead);
    if (!j.cbs.length) { waiting.delete(j.key); continue; } // nobody wants it any more
    active++;
    fetchT(j.url, { mode: 'cors' }, TMO).then(r => r.ok ? r.blob() : Promise.reject(r.status)).then(b => createImageBitmap(b)).then(j.prep || (b => b))
      .then(bmp => remember(j.key, bmp), e => { if (e === 400 || e === 404) remember(j.key, null); else fails.set(j.key, performance.now()); })
      .finally(() => { active--; waiting.delete(j.key); const v = cache.get(j.key); if (v) for (const c of j.cbs) if (!c.win.dead) c.fn(v); pump(); });
  }
}
function want(win, key, url, pri, fn) {
  const hit = cache.get(key);
  if (hit) { remember(key, hit); fn(hit); return; }
  if (hit === null) return; // known missing
  const ft = fails.get(key); if (ft !== undefined) { if (performance.now() - ft < RETRY) return; fails.delete(key); }
  const j = waiting.get(key);
  if (j) { j.cbs.push({ win, fn }); j.pri = Math.min(j.pri, pri); return; }
  const nj = { key, url, pri, prep: TILE_SRC[key.slice(0, key.indexOf('/'))]?.nodata ? clearBlack : null, cbs: [{ win, fn }] }; waiting.set(key, nj); queue.push(nj); pump();
}

// no-data pixels (pure black) -> transparent, on tiles that are largely black (open sea); scattered black pixels are shadows -> transparent, so the base map shows through there
const scratch = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(TS, TS) : null, sctx = scratch?.getContext('2d', { willReadFrequently: true });
function clearBlack(bmp) {
  if (!sctx) return bmp;
  sctx.clearRect(0, 0, TS, TS); sctx.drawImage(bmp, 0, 0, TS, TS);
  const im = sctx.getImageData(0, 0, TS, TS), a = im.data; let n = 0;
  for (let i = 0; i < a.length; i += 4) if (a[i] < 3 && a[i + 1] < 3 && a[i + 2] < 3) n++;
  if (n < TS * TS * .15) return bmp; // a few black pixels are deep mountain shadows, not missing data: keep the tile as it is
  for (let i = 0; i < a.length; i += 4) if (a[i] < 3 && a[i + 1] < 3 && a[i + 2] < 3) a[i + 3] = 0;
  bmp.close?.(); sctx.putImageData(im, 0, 0); return createImageBitmap(scratch);
}

/* ---------- one window ---------- */
class Win {
  constructor(id, z, col0, row0, aniso) {
    this.id = id; this.z = z; this.col0 = col0; this.row0 = row0; this.dead = false; this.loaded = 0; this.dirty = false; this.lastUp = 0;
    const nc = 2 << z; // columns at this level
    this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = SIZE; this.ctx = this.cv.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.premultiplyAlpha = true;
    this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping; this.tex.anisotropy = aniso;
    this.du = N / nc; this.dv = N / (1 << z);
    this.u0 = (((col0 % nc) + nc) % nc) / nc; this.vb = 1 - (row0 + N) / (1 << z);
    const cc = col0 + N / 2, cr = row0 + N / 2;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const col = ((col0 + i) % nc + nc) % nc, row = row0 + j, key = `${id}/${z}/${row}/${col}`;
      want(this, key, fix(id, z, row, col), Math.hypot(col0 + i - cc, row - cr), bmp => { this.ctx.drawImage(bmp, i * TS, j * TS); this.loaded++; this.dirty = true; });
    }
  }
  // wrapped offset of uv.x from the window start, in window widths
  tx(u) { let d = (u - this.u0) % 1; if (d < 0) d += 1; return d / this.du; }
  ty(v) { return (v - this.vb) / this.dv; }
  flush(now, force) {
    if (!this.dirty || (!force && now - this.lastUp < 400)) return; // each update re-uploads the 2048² canvas: keep it rare
    this.dirty = false; this.lastUp = now; this.tex.needsUpdate = true;
  }
  dispose() { this.dead = true; this.tex.dispose(); this.cv.width = this.cv.height = 1; }
}

/* ---------- per body controller ---------- */
export class TileDetail {
  constructor(id, aniso = 4) { this.id = id; this.src = TILE_SRC[id]; this.aniso = aniso; this.cur = null; this.pend = null; this.amt = 0; this.res = { tex: null, rect: [0, 0, 1, 1], amt: 0, lod: 0 }; }
  // u,v: surface point under the camera (body uv), app: apparent radius in px, baseW: width of the base map texture.
  // Returns { tex, rect:[u0,vb,du,dv], amt, lod } or null while inactive.
  update(u, v, app, baseW, now = performance.now()) {
    const thr = baseW / (2 * Math.PI); // base map pixels per radian: its texels reach ~1 screen px when app == thr
    if (!this.src || !(app > .3 * thr)) { this.amt = 0; if (this.cur && app < .2 * thr) this.reset(); return null; }
    const zr = Math.log2(Math.PI * 2 * app / 512);
    let z = this.cur?.z ?? this.pend?.z ?? Math.ceil(zr);
    if (zr > z + .15 || zr < z - 1.3) z = Math.ceil(zr);
    z = Math.max(MIN_Z, Math.min(this.src.maxZ, z));
    const ok = (w, lo, hi) => { if (!w || w.z !== z) return false; const x = w.tx(u), y = w.ty(v); // a window clamped at the north/south edge of the grid can't recentre: ignore that side's bound (else it would rebuild every frame at the poles)
      return x > lo && x < hi && (y < hi || w.row0 <= 0) && (y > lo || w.row0 >= (1 << w.z) - N); };
    if (!ok(this.cur, .25, .75) && !ok(this.pend, .1, .9)) {
      this.pend?.dispose();
      const nc = 2 << z, nr = 1 << z;
      const col0 = Math.floor(u * nc) - N / 2, row0 = Math.max(0, Math.min(nr - N, Math.floor((1 - v) * nr) - N / 2));
      this.pend = new Win(this.id, z, col0, row0, this.aniso);
    }
    if (this.pend) {
      this.pend.flush(now);
      if (this.pend.loaded >= 40 || (this.pend.loaded >= 8 && !this.cur)) { this.pend.flush(now, true); this.cur?.dispose(); this.cur = this.pend; this.pend = null; }
    }
    if (!this.cur) return null;
    this.cur.flush(now);
    this.amt = Math.min(1, Math.max(0, (app - .3 * thr) / (.4 * thr)));
    const c = this.cur;
    const o = this.res, r = o.rect; o.tex = c.tex; r[0] = c.u0; r[1] = c.vb; r[2] = c.du; r[3] = c.dv; o.amt = this.amt; o.lod = Math.max(0, Math.log2(SIZE / c.du / baseW)); return o; // one reused object: callers copy the values at once
  }
  reset() { this.cur?.dispose(); this.pend?.dispose(); this.cur = this.pend = null; }
}
