// Deepfield: scene, camera, smooth log-scale zoom and the render loop.
import * as THREE from 'three';
import { P, cl, ease } from './util.js';
import { makeCatalog } from './catalog.js';
import { spiral, blob, web as webData, sky as skyData } from './galaxy.js';
import { planetPixels, cloudsPixels, nebPixels } from './noise.js';
import * as TX from './textures.js';
import { starMat, atmoMat, sunMat, bhMat, uTime, GradeShader } from './shaders.js';
import { belts, updateOrbits, orbitPath } from './solar.js';
import { daysNow, bb } from './astro.js';
import * as UI from './ui.js';

const $ = s => document.querySelector(s);
const mobile = Math.min(innerWidth, innerHeight) < 700;
const dpr = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2);

const ren = new THREE.WebGLRenderer({ canvas: $('#c'), antialias: !mobile, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
ren.setPixelRatio(dpr);
ren.toneMapping = THREE.ACESFilmicToneMapping; ren.toneMappingExposure = 1.1;
const maxAniso = ren.capabilities.getMaxAnisotropy();
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(55, 1, 1e-6, 1e14);
const light = new THREE.PointLight(0xfff4e6, 4.2, 0, 0); scene.add(light, new THREE.AmbientLight(0x30304a, .35));

const { objs } = makeCatalog(mobile);
const IDX = new Map(objs.map(o => [o.id, o])), byId = id => IDX.get(id);
// Simulation clock: days since J2000, advancing at `speed` days per real second.
const SPEEDS = [[0, 'Paused'], [1 / 86400, 'Real time'], [1 / 24, '1 hour/s'], [1, '1 day/s'], [30, '1 month/s'], [365.25, '1 year/s'], [36525, '100 years/s']];
const sim = { t: daysNow(), speed: 3 };
updateOrbits(objs, byId, sim.t);
const layers = { solar: true, stars: true, exo: true, compact: true, nebula: true, galaxy: true, craft: true, region: true, orbits: true };
const app = { objs, byId, sel: null, flyTo, user, drape, undrape, layers, sim, SPEEDS };
const add = (m, p) => { p.add(m); return m; };
const spr = (map, col, att, op = 1) => new THREE.Sprite(new THREE.SpriteMaterial({ map, color: col, sizeAttenuation: att, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
const toGeo = d => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(d.p, 3)); g.setAttribute('acol', new THREE.BufferAttribute(d.c, 3)); g.setAttribute('size', new THREE.BufferAttribute(d.s, 1)); return g; };
const dotT = TX.tex(TX.dotC), glowT = TX.tex(TX.glowC), flareT = TX.tex(TX.flareC);
const sph = new THREE.SphereGeometry(1, 128, 64);
const AU_ = 1.581e-5;
const ATMO = { earth: '#5aa6ff', venus: '#ffd9a0', neptune: '#7fc6ff', uranus: '#a8f0ff', mars: '#ff9a70' };

/* ---------- textures built off the main thread ---------- */
let worker = null; const pend = new Map();
function runLocal(r) { setTimeout(() => { const d = r.job === 'planet' ? planetPixels(r.spec, r.w) : r.job === 'clouds' ? cloudsPixels(r.w) : nebPixels(r.spec, r.w); r.cb(TX.toCanvas(d, r.w, r.job === 'neb' ? r.w : r.w / 2)); }, 0); }
try {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = e => { const r = e.data, p = pend.get(r.key); pend.delete(r.key); if (p) p.cb(TX.toCanvas(r.d, r.w, r.h)); };
  worker.onerror = () => { worker = null; for (const p of pend.values()) runLocal(p); pend.clear(); };
} catch { worker = null; }
function job(key, kind, spec, w, cb) { const r = { job: kind, spec, w, cb }; if (worker) { pend.set(key, r); worker.postMessage({ key, job: kind, spec, w }); } else runLocal(r); }

function upgrade(o) {
  if (o.tex) {
    const big = ['earth', 'jupiter', 'saturn'].includes(o.id);
    job(o.id, 'planet', { id: o.id, tex: o.tex }, mobile ? 1024 : big ? 2048 : 1024, c => {
      if (o.id === 'jupiter') TX.jupiterSpot(c);
      o.cv = c; const m = o.mesh.material, t = TX.tex(c); t.anisotropy = maxAniso; m.map.dispose(); m.map = t;
      if (o.tex[1] === 'rock' && !o.glowy) { m.bumpMap = t; m.bumpScale = 2; }
      if (o.glowy) { m.emissiveMap = t; }
      m.needsUpdate = true; if (app.sel === o) UI.preview(o);
    });
    if (o.id === 'earth') job('clouds', 'clouds', null, mobile ? 1024 : 2048, c => {
      o.cloud = add(new THREE.Mesh(sph, new THREE.MeshStandardMaterial({ map: TX.tex(c), transparent: true, depthWrite: false, roughness: 1 })), o.g);
      o.cloud.scale.setScalar(1.012); o.cloud.rotation.z = .35;
    });
  }
  if (o.neb) job(o.id, 'neb', { cl: o.cl }, mobile ? 512 : 1024, c => {
    TX.nebStars(c, o.cl[0]); o.cv = c; const t = TX.tex(c); t.anisotropy = maxAniso;
    o.neb.forEach(s => { s.material.map = t; s.material.needsUpdate = true; }); if (app.sel === o) UI.preview(o);
  });
}

/* ---------- build objects ---------- */
const heavy = [];
function buildHeavy(o) {
  const inner = o.inner;
  let d = null;
  if (o.spiral) d = spiral(...o.spiral);
  else if (o.blob) d = blob(...o.blob);
  else if (o.kind === 'cluster') d = blob(5000, 71, [1, .9, .75], 1);
  if (d) { o.gd = d; o.pm = starMat(dpr * (o.id === 'milkyway' ? .9 : 1.1)); add(new THREE.Points(toGeo(d), o.pm), inner); }
  if (o.quint) {
    o.pm = starMat(dpr * 1.1);
    [[0, 0, 0], [.35, 0, .2], [-.3, 0, .25], [.15, 0, -.35], [-.5, 0, -.3]].forEach((s, i) => add(new THREE.Points(toGeo(blob(2500, 80 + i, [1, .88, .7], .6, s, .25)), o.pm), inner));
  }
  if (o.kind !== 'cluster') { o.core = add(spr(glowT, '#ffe2b0', true, .45), inner); o.core.scale.set(.9, .9, 1); o.proc = [o.core]; }
  if (o.spiral) {
    o.discCanvas = TX.discC(o, d);
    const t = TX.tex(o.discCanvas); t.anisotropy = maxAniso;
    o.disc = add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, opacity: .8 })), inner);
    o.disc.rotation.x = -P / 2; o.proc.push(o.disc);
  }
  if (o.photo) (o.proc || []).forEach(p => p.visible = false);
  if (app.sel === o) UI.preview(o);
}

for (const o of objs) {
  o.g = new THREE.Group(); o.fx = new THREE.Group(); scene.add(o.g, o.fx); o.unit = o.r;
  let gc = o.col || '#ffffff', fs = .028, gt = glowT;
  if (o.tex) {
    o.cv = TX.planetQuick(o);
    const mt = TX.tex(o.cv);
    o.mesh = add(new THREE.Mesh(sph, new THREE.MeshStandardMaterial({ map: mt, roughness: o.id === 'earth' ? .7 : .92, metalness: 0, ...(o.glowy ? { emissive: 0xffffff, emissiveMap: mt, emissiveIntensity: .7 } : {}) })), o.g);
    o.mesh.rotation.z = .35; fs = .009; gc = '#cfe6ff'; gt = dotT;
    if (ATMO[o.id] || o.atmo) add(new THREE.Mesh(sph, atmoMat(ATMO[o.id] || o.atmo, o.id === 'earth' ? 2.4 : 3)), o.g).scale.setScalar(o.id === 'earth' ? 1.035 : 1.025);
    if (o.ring) {
      const rg = new THREE.RingGeometry(1.25, 2.3, 192), R = TX.cv(1024, 4, x => { for (let i = 0; i < 1024; i++) { const t = i / 1024, a = (.18 + .62 * Math.abs(Math.sin(i * .021)) * (.7 + .3 * Math.sin(i * .37))) * (t > .58 && t < .63 ? .08 : 1); x.fillStyle = `rgba(226,206,162,${a})`; x.fillRect(i, 0, 1, 4); } });
      const uv = rg.attributes.uv, ps = rg.attributes.position;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (Math.hypot(ps.getX(i), ps.getY(i)) - 1.25) / 1.05, .5);
      const m = add(new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ map: TX.tex(R), side: THREE.DoubleSide, transparent: true, depthWrite: false, roughness: 1 })), o.g);
      m.rotation.x = -P / 2 + .45;
    }
  }
  if (o.kind === 'sun' || o.kind === 'star') {
    // A real sphere with boiling granulation tinted by surface temperature; giants get bigger convection cells.
    const c = bb(o.T), giant = o.r > 10 * 696000 * 1.057e-13;
    o.mesh = add(new THREE.Mesh(sph, o.kind === 'sun' ? sunMat() : sunMat(c.map(v => .55 + v * .45), [c[0], c[1] * .55, c[2] * .35], giant ? 2.4 : 5, giant ? 2.2 : 3)), o.g);
    add(spr(glowT, o.col || '#ffd27a', true, .85), o.g).scale.set(6, 6, 1);
    add(spr(glowT, o.col || '#ff8a3a', true, .3), o.g).scale.set(20, 20, 1);
    fs = o.kind === 'sun' ? .06 : .04; gt = flareT; gc = o.col || '#ffe2a0';
    if (o.disk) { // debris disk, in AU
      const dg = new THREE.Group(); dg.scale.setScalar(AU_ / o.r); o.g.add(dg); dg.rotation.set(.9 + o.id.length * .3, o.id.length, 0);
      const [a0, a1] = o.disk, n = 6000, p = new Float32Array(n * 3), cc = new Float32Array(n * 3), ss = new Float32Array(n);
      for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * Math.random() ** 1.3, t = Math.random() * 6.283; p.set([a * Math.cos(t), (Math.random() - .5) * a * .04, a * Math.sin(t)], i * 3); cc.set([.9, .78, .62], i * 3); ss[i] = 1 + Math.random(); }
      add(new THREE.Points(toGeo({ p, c: cc, s: ss }), starMat(dpr, .55)), dg);
    }
  }
  if (o.kind === 'bh') { o.quad = add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bhMat(o.inc)), o.g); fs = .035; gc = '#ffb070'; }
  if (o.kind === 'pulsar') {
    o.mesh = add(new THREE.Mesh(sph, sunMat([.8, .9, 1], [.4, .55, 1], 3, 4)), o.g);
    o.spin = add(new THREE.Group(), o.g); const tiltG = add(new THREE.Group(), o.spin); tiltG.rotation.z = .55;
    const cone = new THREE.ConeGeometry(7, 70, 32, 1, true); cone.translate(0, -35, 0);
    const bm = new THREE.MeshBasicMaterial({ color: '#9fd8ff', transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    add(new THREE.Mesh(cone, bm), tiltG); add(new THREE.Mesh(cone, bm), tiltG).rotation.x = P;
    add(spr(glowT, '#9fd8ff', true, .8), o.g).scale.set(8, 8, 1); fs = .03; gc = '#bfe6ff';
  }
  if (o.kind === 'craft') { o.unit = 1.057e-16; buildCraft(o); fs = .012; gc = '#ffe6b0'; gt = dotT; }
  if (o.kind === 'comet') {
    const cone = new THREE.ConeGeometry(.16, 1, 24, 1, true); cone.translate(0, -.5, 0);
    o.tail = add(new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: '#bfe2ff', transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })), o.g);
    add(spr(glowT, '#cfe8ff', true, .7), o.g).scale.set(40, 40, 1);
  }
  if (o.cl) {
    o.cv = TX.cloud(o.cl[0], o.cl[1]); const t = TX.tex(o.cv);
    // three offset layers give the cloud real depth when you orbit it
    o.neb = [[0, 0, 0, 2.6, .9, 0], [.35, .12, -.45, 1.9, .45, 2.2], [-.3, -.18, .4, 1.6, .35, 4.1]].map(([x, y, z, s, op, rot]) => {
      const sp = add(spr(t, '#ffffff', true, op), o.g); sp.position.set(x, y, z); sp.scale.set(s, s, 1); sp.material.rotation = rot; return sp;
    });
    o.stars = add(new THREE.Points(toGeo(blob(400, o.cl[0] + 5, [1, .95, .9], .8, [0, 0, 0], .9)), starMat(dpr * 1.3)), o.g);
    o.proc = [...o.neb]; gc = o.cl[1][0];
  }
  if (o.dc) { o.cv = TX.deepC(...o.dc); o.proc = [add(spr(TX.tex(o.cv), '#ffffff', true, 1), o.g)]; o.proc[0].scale.set(2.4, 2.4, 1); gc = '#ffc88a'; }
  const inner = new THREE.Group(); o.g.add(inner); inner.rotation.set(o.inc || 0, (o.pos[0] * 7) % 6.28, (o.inc || 0) * .3); o.inner = inner;
  if (o.spiral || o.blob || o.quint || o.kind === 'cluster') heavy.push(o);
  if (o.spiral || o.blob || o.quint) gc = '#ece2ff';
  if (o.kind !== 'region') { o.glow = add(spr(gt, gc, false), o.fx); o.glow.scale.set(fs, fs, 1); }
  // visual radius: skip drawing bodies smaller than a pixel (the glow sprite stands in for them)
  if (o.tex || o.kind === 'star' || o.kind === 'sun' || o.kind === 'pulsar' || o.kind === 'craft' || o.kind === 'bh') o.vr = o.disk ? o.disk[1] * AU_ : o.kind === 'craft' ? o.r * 2 : o.kind === 'pulsar' ? o.r * 70 : o.kind === 'bh' ? o.r : o.ring ? o.r * 2.3 : o.r * (o.tex ? 1.05 : 20);
}
/* ---------- spacecraft models, in metres ---------- */
function buildCraft(o) {
  const g = o.g, M = (c, m = .5, r = .4, e) => new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r, ...(e ? { emissive: e, emissiveIntensity: .25 } : {}) });
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = add(new THREE.Mesh(geo, mat), g); m.position.set(x, y, z); return m; };
  if (o.model === 'jwst') {
    const gold = M('#e8b850', .6, .25, '#6a4a10'), seg = new THREE.CylinderGeometry(.74, .74, .06, 6); seg.rotateX(P / 2);
    const mg = add(new THREE.Group(), g); mg.position.set(0, 2.6, 0); mg.rotation.x = -.35;
    for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) { const sN = -q - r, d = Math.max(Math.abs(q), Math.abs(r), Math.abs(sN)); if (d < 1 || d > 2) continue; const m = add(new THREE.Mesh(seg, gold), mg); m.position.set(1.33 * (q + r / 2), 1.15 * r, 0); m.rotation.z = P / 6; }
    const sec = add(new THREE.Mesh(new THREE.CylinderGeometry(.37, .37, .05, 6), gold), mg); sec.rotation.x = P / 2; sec.position.z = 7;
    for (let k = 0; k < 3; k++) { const a = k * 2.094 + .5, b0 = new THREE.Vector3(Math.cos(a) * 2.6, Math.sin(a) * 2.6, 0), d = new THREE.Vector3(0, 0, 7).sub(b0), st = add(new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, d.length()), M('#333', .3, .6)), mg); st.position.copy(b0).addScaledVector(d, .5); st.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); }
    const sh = new THREE.Shape(); sh.moveTo(-10.6, 0); sh.lineTo(0, 7.1); sh.lineTo(10.6, 0); sh.lineTo(0, -7.1); sh.closePath();
    const shg = new THREE.ShapeGeometry(sh), shm = M('#c9a2d6', .7, .3, '#3a1f4a'); shm.side = THREE.DoubleSide;
    for (let k = 0; k < 5; k++) { const m = mesh(shg, shm, 0, -.4 - k * .28, 0); m.rotation.x = -P / 2; }
    mesh(new THREE.BoxGeometry(2, 1, 2), M('#2a2a32', .4, .6), 0, -2.2, 0);
  } else {
    const white = M('#f2f2f0', .1, .7), grey = M('#8a8a90', .7, .4), dark = M('#3a3a42', .5, .5);
    const dishR = o.model === 'voyager' ? 1.83 : 1.05, dish = new THREE.SphereGeometry(dishR * 1.6, 40, 8, 0, P * 2, 0, .67);
    const d = mesh(dish, white, 0, o.model === 'voyager' ? .9 : .7, 0); d.material = white.clone(); d.material.side = THREE.DoubleSide; d.rotation.x = P;
    mesh(o.model === 'voyager' ? new THREE.CylinderGeometry(.9, .9, .47, 10) : new THREE.CylinderGeometry(1.25, 1.25, .7, 3), o.model === 'voyager' ? grey : M('#d6b45a', .6, .35), 0, -.3, 0);
    const boom = mesh(new THREE.CylinderGeometry(.03, .03, o.model === 'voyager' ? 13 : 2), dark, o.model === 'voyager' ? 6.5 : 1.6, -.3, 0); boom.rotation.z = P / 2;
    const rtg = mesh(new THREE.CylinderGeometry(.04, .04, 3), dark, -1.6, -.3, .6); rtg.rotation.z = P / 2;
    mesh(new THREE.CylinderGeometry(.2, .2, .9, 12), M('#555', .6, .4), -3, -.3, .6).rotation.z = P / 2;
  }
  g.rotation.set(.3, o.id.length, .2);
}

/* ---------- belts, heliosphere, orbit lines ---------- */
const solarG = new THREE.Group(); scene.add(solarG);
const B = belts(), beltM = { asteroids: starMat(dpr * .9, .8), kuiper: starMat(dpr * .9, .7), oort: starMat(dpr * .8, .5) }, beltG = {};
for (const k of ['asteroids', 'kuiper', 'oort']) { beltG[k] = add(new THREE.Points(toGeo(B[k]), beltM[k]), solarG); }
const helio = add(new THREE.Mesh(sph, atmoMat('#5f8fff', 1.6)), solarG); helio.scale.setScalar(120);
const OCOL = { planet: '#7fa8ff', dwarf: '#9a8fbf', moon: '#6f88aa', exo: '#7fffd4', star: '#ffcf8a', comet: '#9fd8ff' };
const orbits = [];
for (const o of objs) {
  if (!o.orb) continue; const path = orbitPath(o, byId); if (!path) continue;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(path.pts, 3));
  const col = OCOL[o.sub === 'exo' ? 'exo' : o.sub === 'dwarf' ? 'dwarf' : o.kind] || '#7fa8ff';
  const line = new THREE.LineLoop(g, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: .4, depthWrite: false }));
  scene.add(line); orbits.push({ o, line, ...path });
}

// Milky Way first so the opening view fills in immediately.
buildHeavy(heavy.splice(heavy.indexOf(byId('milkyway')), 1)[0]);

/* cosmic web + CMB (units: billion ly), built on first zoom-out */
const webG = new THREE.Group(); scene.add(webG); let webM = null, cmbM = null;
function buildWeb() {
  webM = starMat(dpr * .9, 0); webG.add(new THREE.Points(toGeo(webData()), webM));
  cmbM = new THREE.MeshBasicMaterial({ map: TX.tex(TX.cmbC()), side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false });
  add(new THREE.Mesh(new THREE.SphereGeometry(45.7, 96, 48), cmbM), webG);
}
/* the night sky as seen from the Sun */
const skyG = new THREE.Group(); scene.add(skyG);
const skyM = starMat(dpr, .8); skyM.depthTest = false;
{ const pts = new THREE.Points(toGeo(skyData(mobile ? 14000 : 26000)), skyM); pts.renderOrder = -1; skyG.add(pts); }

/* real photos draped onto objects */
const DR = { nebula: 2.6, deep: 2.4, galaxy: 2.3, cluster: 2.2 };
function drape(o, im) {
  const s = DR[o.kind]; if (!s) return;
  const c = TX.feather(im, mobile ? 2048 : 4096), t = TX.tex(c); t.anisotropy = maxAniso;
  undrape(o);
  o.photo = add(spr(t, '#ffffff', true, 1), o.g); const a = c.width / c.height;
  o.photo.scale.set(a >= 1 ? s : s * a, a >= 1 ? s / a : s, 1);
  (o.proc || []).forEach(p => p.visible = false); if (o.stars) o.stars.visible = false;
}
function undrape(o) {
  if (!o.photo) return;
  o.g.remove(o.photo); o.photo.material.map.dispose(); o.photo.material.dispose(); o.photo = null;
  (o.proc || []).forEach(p => p.visible = true); if (o.stars) o.stars.visible = true;
}

/* ---------- camera + flight ---------- */
let F = [...byId('here').pos], logD = 4.95, tLogD = logD, yaw = .7, pitch = .55, fly = null, focus = null, last = performance.now(), idle = 0, W = 1, H = 1, zDrag = false;
function flyTo(o) {
  const a = logD, b = Math.log10(o.s), dist = Math.hypot(o.pos[0] - F[0], o.pos[1] - F[1], o.pos[2] - F[2]), Lp = Math.log10(dist + 1e-30) + .3, up = Lp > Math.max(a, b);
  fly = { f0: [...F], f1: o.pos, a, b, Lp, up, k: 0, dur: Math.min(7, 1.3 + .17 * (up ? Math.abs(Lp - a) + Math.abs(Lp - b) : Math.abs(b - a))) };
  focus = o;
}
function stepFly(dt) {
  const f = fly; f.k = Math.min(1, f.k + dt / f.dur); const k = f.k, lerp = p => { F = f.f0.map((v, i) => v + (f.f1[i] - v) * p); };
  if (f.up) {
    if (k < .35) { lerp(0); logD = f.a + (f.Lp - f.a) * ease(k / .35); }
    else if (k < .65) { lerp(ease((k - .35) / .3)); logD = f.Lp; }
    else { lerp(1); logD = f.Lp + (f.b - f.Lp) * ease((k - .65) / .35); }
  } else { lerp(f.b < f.a ? ease(Math.min(1, k / .55)) : ease(Math.max(0, (k - .45) / .55))); logD = f.a + (f.b - f.a) * ease(k); }
  tLogD = logD;
  if (k >= 1) { F = [...f.f1]; fly = null; UI.onArrive(); }
}
const SURF = { planet: 1.3, moon: 1.3, sun: 1.3, star: 1.3, pulsar: 1.5, comet: 2, craft: 2.5, bh: .4 };
const minLog = () => focus && SURF[focus.kind] ? Math.log10(focus.r * SURF[focus.kind]) : -10;
function user() { idle = 0; if (fly) { fly = null; tLogD = logD; } UI.stopTour(); }

UI.init(app);
UI.initTime(() => { sim.t = daysNow(); });

/* ---------- input ---------- */
const cvs = $('#c'), pts = new Map(); let pinch = 0;
cvs.addEventListener('wheel', e => { e.preventDefault(); user(); tLogD += e.deltaY * (e.deltaMode ? .04 : .0013); }, { passive: false });
cvs.addEventListener('pointerdown', e => { cvs.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; user(); });
cvs.addEventListener('pointermove', e => {
  const p = pts.get(e.pointerId); if (!p) return;
  if (pts.size === 1) { yaw -= (e.clientX - p[0]) * .005; pitch = cl(pitch + (e.clientY - p[1]) * .005, -1.5, 1.5); }
  pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) tLogD -= Math.log10(d / pinch) * 1.6; pinch = d; }
});
let down = null;
cvs.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY, performance.now()]; });
const up = e => {
  if (down && pts.size === 1 && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6 && performance.now() - down[2] < 400) UI.pick(e.clientX, e.clientY);
  pts.delete(e.pointerId); pinch = 0; down = null;
};
cvs.addEventListener('pointerup', up); cvs.addEventListener('pointercancel', up);
const zs = $('#zs');
zs.oninput = () => { user(); zDrag = true; tLogD = +zs.value; }; zs.onchange = () => zDrag = false;
$('#zi').onclick = () => { user(); tLogD -= .6; }; $('#zo').onclick = () => { user(); tLogD += .6; };
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === '+' || e.key === '=') { user(); tLogD -= .3; } if (e.key === '-') { user(); tLogD += .3; }
  if (e.key === 'ArrowLeft') { user(); yaw += .08; } if (e.key === 'ArrowRight') { user(); yaw -= .08; }
  if (e.key === 'ArrowUp') { user(); pitch = cl(pitch + .06, -1.5, 1.5); } if (e.key === 'ArrowDown') { user(); pitch = cl(pitch - .06, -1.5, 1.5); }
});

/* ---------- post-processing (loaded after the first frame) ---------- */
let comp = null, grade = null;
async function addPost() {
  try {
    const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { ShaderPass }] = await Promise.all([
      import('three/addons/postprocessing/EffectComposer.js'), import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'), import('three/addons/postprocessing/OutputPass.js'),
      import('three/addons/postprocessing/ShaderPass.js')]);
    const c = new EffectComposer(ren);
    c.addPass(new RenderPass(scene, cam));
    c.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), .85, .55, .32));
    c.addPass(new OutputPass());
    grade = new ShaderPass(GradeShader); c.addPass(grade);
    comp = c; size();
  } catch (e) { console.warn('Post-processing unavailable', e); }
}
function size() {
  W = innerWidth; H = innerHeight; ren.setSize(W, H, false);
  if (comp) { comp.setPixelRatio(dpr); comp.setSize(W, H); }
  if (grade) grade.uniforms.uRes.value.set(W * dpr, H * dpr);
  cam.aspect = W / H; cam.updateProjectionMatrix();
}
addEventListener('resize', size); size();

/* ---------- frame ---------- */
const v = new THREE.Vector3(), fwd = new THREE.Vector3(), th = Math.tan(55 * P / 360), _v = new THREE.Vector3(), _down = new THREE.Vector3(0, -1, 0);
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; idle += dt; uTime.value = now / 1000;
  sim.t += SPEEDS[sim.speed][0] * dt; updateOrbits(objs, byId, sim.t);
  if (fly) stepFly(dt); else { if (focus) { F[0] = focus.pos[0]; F[1] = focus.pos[1]; F[2] = focus.pos[2]; } tLogD = cl(tLogD, minLog(), 11.3); logD += (tLogD - logD) * Math.min(1, dt * 7); }
  if (idle > 6 && !fly) yaw += dt * .025;
  const D = 10 ** logD;
  cam.position.set(Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); cam.getWorldDirection(fwd);
  for (const o of objs) {
    const x = (o.pos[0] - F[0]) / D, y = (o.pos[1] - F[1]) / D, z = (o.pos[2] - F[2]) / D;
    o.g.position.set(x, y, z); o.fx.position.set(x, y, z); o.g.scale.setScalar(o.unit / D); o.rp = [x, y, z];
    const app_ = (o.r / D) / th * H / 2; o.app = app_;
    const lay = layers[o.layer] !== false; o.g.visible = lay && (!o.vr || o.vr / D / th * H > .4); o.fx.visible = lay; if (!lay) continue;
    if (o.quad && app_ > .5) o.quad.quaternion.copy(cam.quaternion);
    if (o.spin) o.spin.rotation.y += dt * (o.period > .5 ? 6.283 / o.period : 6);
    if (o.tail) { const r = Math.hypot(...o.pos) / AU_, L = r > 5 ? 0 : 1.8e6 / Math.max(r * r, .3); o.tail.visible = L > 0; if (L) { o.tail.scale.set(L * .15, L, L * .15); _v.set(...o.pos).normalize(); o.tail.quaternion.setFromUnitVectors(_down, _v); } }
    if (o.mesh && app_ > 1) { o.mesh.rotation.y += dt * (o.kind === 'sun' ? .01 : .04); if (o.cloud) o.cloud.rotation.y += dt * .05; }
    if (o.stars) o.stars.material.uniforms.uOpacity.value = cl(app_ / 30, 0, 1) * .9;
    if (o.pm) { o.pm.uniforms.uOpacity.value = cl(app_ / 25, 0, 1) * .95 * (o.photo ? .2 : 1); o.g.visible = app_ > .6; }
    if (o.disc && !o.photo) o.disc.material.opacity = o.id === 'milkyway' ? cl((logD - 3.4) / 1.2, 0, 1) * .85 : cl(app_ / 10, 0, 1) * .85;
    if (o.glow) {
      const K = o.kind;
      let op = K === 'star' || K === 'sun' || K === 'pulsar' ? (app_ < 3 ? 1 : cl(1.1 - app_ / 40, .2, 1)) : K === 'bh' ? cl(1 - app_ / 20, 0, 1) : K === 'planet' || K === 'moon' || K === 'craft' || K === 'comet' ? (app_ < 4 ? 1 : 0) : cl(1 - app_ / 60, 0, 1);
      if (D > o.vmax * 3 && K !== 'galaxy' && K !== 'deep') op = 0;
      o.glow.material.opacity = op; o.fx.visible = op > .01;
    }
    if (o.app > 50 && !o.autoTried) UI.autoImage(o);
  }
  { // light the scene from the star that the focused object belongs to
    let h = focus || objs[0]; while (h.orb && h.orb.parent && h.kind !== 'star') h = byId(h.orb.parent);
    if (h.kind !== 'star' && h.kind !== 'sun') h = h.kind === 'bh' ? h : objs[0];
    light.position.set(...h.rp);
  }
  if (logD > 5.8 && !webM) buildWeb();
  if (webM) {
    webG.position.set(-F[0] / D, -F[1] / D, -F[2] / D); webG.scale.setScalar(1e9 / D);
    webM.uniforms.uOpacity.value = cl((logD - 6.4) / 1.6, 0, 1) * .85; webG.visible = logD > 6.3; cmbM.opacity = cl((logD - 9.8), 0, 1) * .45;
  }
  skyG.position.copy(cam.position); const sop = cl(1 - (logD - 3) / 1.4, 0, 1); skyM.uniforms.uOpacity.value = sop * .85; skyG.visible = sop > 0;
  { // belts and heliosphere
    solarG.position.set(-F[0] / D, -F[1] / D, -F[2] / D); solarG.scale.setScalar(AU_ / D); solarG.visible = layers.solar;
    beltM.asteroids.uniforms.uOpacity.value = beltM.kuiper.uniforms.uOpacity.value = cl((logD + 5) / 1, 0, 1) * cl((-.6 - logD) / 1, 0, 1) * .8;
    beltM.oort.uniforms.uOpacity.value = cl((logD + 2.6) / .8, 0, 1) * cl((1.4 - logD) / 1, 0, 1) * .6;
    helio.visible = logD > -3.4 && logD < -.8;
  }
  for (const r of orbits) {
    const px = r.size / D / th * H / 2, on = layers.orbits && layers[r.o.layer] !== false && px > 8 && px < 4e5;
    r.line.visible = on; if (!on) continue;
    const c = r.center(); r.line.position.set((c[0] - F[0]) / D, (c[1] - F[1]) / D, (c[2] - F[2]) / D); r.line.scale.setScalar(r.unit / D);
    r.line.material.opacity = cl(px / 60, 0, 1) * cl((2e5 - px) / 1e5, 0, 1) * (r.o === app.sel ? .9 : .4);
  }
  if (heavy.length) { heavy.sort((a, b) => (b.app || 0) - (a.app || 0)); buildHeavy(heavy.shift()); }
  { const o = objs.find(o => !o.hd && (o.tex || o.neb) && o.app > (o.tex ? 5 : 14)); if (o) { o.hd = 1; upgrade(o); } }
  UI.updateLabels(D, cam, fwd, W, H, v);
  UI.updateHud(logD, D, th, cam.aspect, zDrag);
  UI.updateTime(sim);
  if (grade) grade.uniforms.uTime.value = now / 1000;
  if (comp) comp.render(); else ren.render(scene, cam);
  requestAnimationFrame(frame);
}
$('#load').classList.add('gone');
requestAnimationFrame(frame);
setTimeout(addPost, 300);
