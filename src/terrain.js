// Terrain near the surface: a dense mesh patch around the point under the camera, raised by real elevation data, drawn over the
// (much coarser) planet sphere with the planet's own shader (define TERRAIN: slopes lit from the patch normals).
// Earth heights: AWS Open Data "Terrain Tiles" (Mapzen Terrarium PNG, web-mercator 256 px, height m = R*256 + G + B/256 - 32768;
// SRTM, GMTED, ETOPO1 and others; CORS *). Oceans are clamped to sea level: the sphere is the water surface.
// The patch rebuilds when the camera drifts a quarter span away or its altitude changes a lot; the old one stays until the new heights
// arrive. Heights fade to 0 at the patch rim so it meets the sphere without a step.
import * as THREE from 'three';

export const TERRAIN_SRC = {
  earth: { rM: 6371000, maxZ: 13, url: (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, clamp0: true },
};

const TS = 256, LRU = 96;
const cache = new Map(), waiting = new Map();
const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(TS, TS) : null, cx = cv?.getContext('2d', { willReadFrequently: true });

// one decoded tile: Float32Array(256*256) of metres, or null if it failed
function tile(src, z, x, y) {
  const key = `${z}/${x}/${y}`;
  if (cache.has(key)) { const v = cache.get(key); cache.delete(key); cache.set(key, v); return Promise.resolve(v); }
  if (waiting.has(key)) return waiting.get(key);
  const p = fetch(src.url(z, x, y), { mode: 'cors' }).then(r => r.ok ? r.blob() : Promise.reject(r.status)).then(b => createImageBitmap(b)).then(bmp => {
    cx.clearRect(0, 0, TS, TS); cx.drawImage(bmp, 0, 0); bmp.close?.();
    const d = cx.getImageData(0, 0, TS, TS).data, h = new Float32Array(TS * TS);
    for (let i = 0; i < TS * TS; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
    return h;
  }).catch(() => null).then(h => {
    waiting.delete(key); cache.set(key, h);
    while (cache.size > LRU) cache.delete(cache.keys().next().value);
    return h;
  });
  waiting.set(key, p); return p;
}

// uv (planet map, u = (lon+180)/360, v = (lat+90)/180) -> fractional web-mercator pixel at level z
const merc = (u, v, z) => {
  const n = TS * (1 << z), lat = Math.max(-85.05, Math.min(85.05, v * 180 - 90)) * Math.PI / 180;
  return [u * n, (1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2 * n];
};
// body-local unit direction for a map uv (inverse of the shaders' dirUv)
export function uvDir(u, v, out) {
  const th = Math.PI * (1 - v), s = Math.sin(th), ph = 2 * Math.PI * u;
  return out.set(-s * Math.cos(ph), Math.cos(th), s * Math.sin(ph));
}

// one patch: a G x G grid over a square of ground, rebuilt around the camera point as needed
class Level {
  constructor(src, parent, G, under) { this.src = src; this.parent = parent; this.G = G; this.under = under; this.patch = null; this.cur = null; this.busy = false; this.mat = null; }
  // under: the coarser level below this one (its heights are blended in at this patch's rim, so the two meet without a step)
  async build(u, v, half) {
    this.busy = true;
    const src = this.src, G = this.G, du = half / (2 * Math.PI) / Math.max(Math.sin(Math.PI * v), .05), dv = half / Math.PI;
    const u0 = u - du, v0 = Math.max(.001, v - dv), v1 = Math.min(.999, v + dv);
    // level: about one data pixel per grid step
    const step = 2 * half * src.rM / G, z = Math.max(1, Math.min(src.maxZ, Math.round(Math.log2(40075016 * Math.max(Math.cos((v * 180 - 90) * Math.PI / 180), .05) / (TS * step)))));
    const [ax, ay] = merc(u0, v1, z), [bx, by] = merc(u0 + 2 * du, v0, z), n = 1 << z;
    const need = [];
    for (let ty = Math.floor(ay / TS); ty <= Math.floor(by / TS); ty++) for (let tx = Math.floor(ax / TS); tx <= Math.floor(bx / TS); tx++) if (ty >= 0 && ty < n) need.push([tx, ty]);
    if (need.length > 16) { this.busy = false; return; }
    const tiles = new Map();
    await Promise.all(need.map(([tx, ty]) => tile(src, z, ((tx % n) + n) % n, ty).then(h => tiles.set(tx + ',' + ty, h))));
    const sample = (px, py) => { // bilinear over the mercator mosaic
      const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
      const at = (x, y) => { const t = tiles.get(Math.floor(x / TS) + ',' + Math.floor(y / TS)); return t ? t[(((y % TS) + TS) % TS) * TS + (((x % TS) + TS) % TS)] : 0; };
      return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
    };
    // grid: positions raised by height (radii); the rim fades to the level below (or to 0 = the sphere); normal = sphere direction,
    // tN = terrain normal
    const N1 = G + 1, pos = new Float32Array(N1 * N1 * 3), uvs = new Float32Array(N1 * N1 * 2), hs = new Float32Array(N1 * N1), d = new THREE.Vector3();
    for (let j = 0; j < N1; j++) for (let i = 0; i < N1; i++) {
      const k = j * N1 + i, uu = u0 + 2 * du * i / G, vv = v0 + (v1 - v0) * j / G, [px, py] = merc(((uu % 1) + 1) % 1, vv, z);
      let h = sample(px, py) / src.rM; if (src.clamp0) h = Math.max(h, 0);
      const e = Math.min(i, j, G - i, G - j) / G, w = Math.min(1, e / .08), ws = w * w * (3 - 2 * w), hb = this.under ? this.under.heightAt(uu, vv) : 0;
      hs[k] = hb + (h - hb) * ws; uvDir(uu, vv, d).multiplyScalar(1 + hs[k]); pos.set([d.x, d.y, d.z], k * 3); uvs.set([uu, vv], k * 2);
    }
    const idx = new Uint32Array(G * G * 6);
    for (let j = 0, q = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = j * N1 + i, b = a + 1, c2 = a + N1, d2 = c2 + 1; idx.set([a, b, d2, a, d2, c2], q); q += 6; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    const tn = geo.getAttribute('normal'), nrm = new Float32Array(N1 * N1 * 3);
    for (let k = 0; k < N1 * N1; k++) { d.fromArray(pos, k * 3).normalize(); nrm.set([d.x, d.y, d.z], k * 3); }
    // computeVertexNormals follows the winding; make every terrain normal point outward
    for (let k = 0; k < N1 * N1; k++) if (tn.getX(k) * nrm[k * 3] + tn.getY(k) * nrm[k * 3 + 1] + tn.getZ(k) * nrm[k * 3 + 2] < 0) tn.setXYZ(k, -tn.getX(k), -tn.getY(k), -tn.getZ(k));
    geo.setAttribute('tN', tn); geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.computeBoundingSphere();
    if (!this.patch) { this.patch = new THREE.Mesh(geo, this.mat); this.patch.frustumCulled = false; this.parent.add(this.patch); }
    else { this.patch.geometry.dispose(); this.patch.geometry = geo; }
    this.cur = { u, v, half, u0, v0, v1, du, hs };
    this.busy = false;
  }
  // wants a rebuild: drifted a quarter span, or the wanted size changed a lot
  stale(u, v, half) {
    const c = this.cur;
    return !c || Math.hypot((((u - c.u + .5) % 1 + 1) % 1 - .5) * 2 * Math.PI * Math.sin(Math.PI * v), (v - c.v) * Math.PI) > c.half * .25 || half > c.half * 1.6 || half < c.half * .45;
  }
  // height (radii) at a uv inside the patch, else the level below's (or 0)
  heightAt(u, v) {
    const c = this.cur, G = this.G; if (!c) return this.under ? this.under.heightAt(u, v) : 0;
    const fi = ((((u - c.u0) % 1) + 1) % 1) / (2 * c.du) * G, fj = (v - c.v0) / (c.v1 - c.v0) * G;
    if (!(fi >= 0 && fi <= G && fj >= 0 && fj <= G)) return this.under ? this.under.heightAt(u, v) : 0;
    const i = Math.min(G - 1, Math.floor(fi)), j = Math.min(G - 1, Math.floor(fj)), x = fi - i, y = fj - j, N1 = G + 1, h = c.hs;
    return (h[j * N1 + i] * (1 - x) + h[j * N1 + i + 1] * x) * (1 - y) + (h[(j + 1) * N1 + i] * (1 - x) + h[(j + 1) * N1 + i + 1] * x) * y;
  }
  show(on) { if (this.patch) this.patch.visible = on; }
}

// Two levels: a wide coarse patch out to about the horizon, and a fine one under the camera. The coarse one discards its fragments
// inside the fine one's square (uHole, shrunk a little so the fine patch's blended rim overlaps it).
export class Terrain {
  constructor(id, mesh) {
    this.src = TERRAIN_SRC[id]; this.forMat = null;
    this.far = new Level(this.src, mesh, 128, null); this.near = new Level(this.src, mesh, 160, this.far);
    this.ground = 0; // height under the camera, in radii (for the camera floor)
  }
  // u, v: point under the camera; alt: altitude in radii; baseMat: the planet's current ShaderMaterial
  update(u, v, alt, baseMat) {
    if (!this.src || !cx) return;
    const on = alt < .02, nearOn = on && alt < .004; // ~130 km / ~25 km on Earth
    this.far.show(on); this.near.show(nearOn && !!this.near.cur);
    if (!on) { this.ground = 0; return; }
    if (this.forMat !== baseMat) this.material(baseMat);
    const halfF = Math.min(.09, Math.max(.006, Math.sqrt(2 * alt) * 1.3 + alt * 4)), halfN = Math.min(.03, alt * 10 + .001);
    if (!this.far.busy && this.far.stale(u, v, halfF)) this.far.build(u, v, halfF).then(() => { if (this.near.cur) this.near.cur = null; }); // near re-blends to the new far
    if (nearOn && !this.far.busy && this.far.cur && !this.near.busy && this.near.stale(u, v, halfN)) this.near.build(u, v, halfN);
    const c = nearOn && this.near.cur && this.near.patch?.visible ? this.near.cur : null, H = this.far.mat.uniforms.uHole.value;
    if (c) { const sh = .08; H.set(c.u0 + 2 * c.du * sh, c.v0 + (c.v1 - c.v0) * sh, 2 * c.du * (1 - 2 * sh), (c.v1 - c.v0) * (1 - 2 * sh)); } else H.set(0, 0, 0, 0);
    this.ground = (c ? this.near : this.far).heightAt(u, v);
  }
  material(baseMat) {
    const mk = (hole, off) => {
      const m = new THREE.ShaderMaterial({ uniforms: hole ? { ...baseMat.uniforms, uHole: { value: new THREE.Vector4() } } : baseMat.uniforms, defines: { ...baseMat.defines, TERRAIN: 1, ...(hole ? { TERRAIN_HOLE: 1 } : {}) }, vertexShader: baseMat.vertexShader, fragmentShader: baseMat.fragmentShader });
      m.polygonOffset = true; m.polygonOffsetFactor = m.polygonOffsetUnits = off; return m; // terrain wins over the sphere where they touch
    };
    for (const [L, hole, off] of [[this.far, true, -2], [this.near, false, -4]]) { L.mat?.dispose(); L.mat = mk(hole, off); if (L.patch) L.patch.material = L.mat; }
    this.forMat = baseMat;
  }
}
