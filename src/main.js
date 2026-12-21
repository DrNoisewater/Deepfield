// Deepfield: scene, camera, smooth log-scale zoom and the render loop.
import { uvDir } from './terrain.js';
import * as THREE from 'three';
import { P, cl } from './util.js';
import { makeCatalog } from './catalog.js';
import { spiral, blob, web as webData, sky as skyData } from './galaxy.js';
import { planetPixels, cloudsPixels, nebPixels } from './noise.js';
import * as TX from './textures.js';
import { starMat, atmoMat, sunMat, bhMat, uTime, uLightW, GradeShader } from './shaders.js';
import { belts, updateOrbits, orbitPath } from './solar.js';
import { daysNow, bb, hexOf } from './astro.js';
import * as UI from './ui.js';
import * as Bodies from './bodies.js';
import { makeSky } from './sky.js';
import { makeStarfield } from './starfield.js';
import { loadExoplanets, systemObjects, hostPoints } from './exoplanets.js';
import { makeHosts } from './hosts.js';
import { KM } from './util.js';
import { makeXR } from './xr.js';

const $ = s => document.querySelector(s);
const mobile = Math.min(innerWidth, innerHeight) < 700;
const dpr = Math.min(devicePixelRatio || 1, 3); // full device resolution
let rs = dpr; // render resolution: starts at full, stepped down only if the device cannot hold 30 fps (see frame)

const ren = new THREE.WebGLRenderer({ canvas: $('#c'), antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
ren.setPixelRatio(rs);
ren.toneMapping = THREE.ACESFilmicToneMapping; ren.toneMappingExposure = 1.1;
const maxAniso = ren.capabilities.getMaxAnisotropy(); TX.cfg.aniso = maxAniso;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(55, 1, 1e-6, 1e16);
const light = new THREE.PointLight(0xfff4e6, 4.2, 0, 0); scene.add(light, new THREE.AmbientLight(0x30304a, .35));

const { objs } = makeCatalog(false);
const IDX = new Map(objs.map(o => [o.id, o])), byId = id => IDX.get(id), EARTH = byId('earth');
const KS_ = { planet: 2, moon: 1, sun: 3, star: 2, bh: 3, pulsar: 3, comet: 2, craft: 2, nebula: 3, cluster: 3, galaxy: 4, deep: 4, region: 6 }, BODY_ = { planet: 1, moon: 1, sun: 1, comet: 1, pulsar: 1 };
// the same post-processing defaults makeCatalog() applies, for objects added at run time
function defaults(o) {
  o.pri = o.pri || KS_[o.kind];
  if (!o.s) o.s = BODY_[o.kind] ? o.r * 7 : o.kind === 'star' ? o.r * 8 : o.kind === 'craft' ? o.r * 3 : o.kind === 'bh' ? o.r * 3 : o.kind === 'galaxy' ? o.r * 4 : o.r * 6;
  o.vmin = o.vmin ?? o.s / 50;
  o.vmax = o.vmax ?? ((o.kind === 'nebula' || o.kind === 'cluster') ? 6e4 : o.r * 400);
}
// Simulation clock: days since J2000, advancing at `speed` days per real second.
const SPEEDS = [[0, 'Paused'], [1 / 86400, 'Real time'], [1 / 24, '1 hour/s'], [1, '1 day/s'], [30, '1 month/s'], [365.25, '1 year/s'], [36525, '100 years/s']];
const sim = { t: daysNow(), speed: 1 }; // real time: planets stay put while you look at them
updateOrbits(objs, byId, sim.t);
const layers = { live: true, solar: true, stars: true, exo: true, compact: true, nebula: true, galaxy: true, craft: true, region: true, orbits: true, labels: true };
const app = { objs, byId, sel: null, flyTo, user, drape, undrape, layers, sim, SPEEDS, addObjects, ensureSystem, setFly, pickExtra, ctl: null };
const add = (m, p) => { p.add(m); return m; };
const spr = (map, col, att, op = 1) => new THREE.Sprite(new THREE.SpriteMaterial({ map, color: col, sizeAttenuation: att, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
const toGeo = d => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(d.p, 3)); g.setAttribute('acol', new THREE.BufferAttribute(d.c, 3)); g.setAttribute('size', new THREE.BufferAttribute(d.s, 1)); return g; };
const dotT = TX.tex(TX.dotC), glowT = TX.tex(TX.glowC), flareT = TX.tex(TX.flareC);
const sph = new THREE.SphereGeometry(1, 256, 128);
const AU_ = 1.581e-5;
const ATMO = { earth: '#5aa6ff', venus: '#ffd9a0', neptune: '#7fc6ff', uranus: '#a8f0ff', mars: '#ff9a70' };

/* ---------- textures built off the main thread ---------- */
let worker = null; const pend = new Map();
function runLocal(r) { setTimeout(() => { const d = r.job === 'planet' ? planetPixels(r.spec, r.w) : r.job === 'clouds' ? cloudsPixels(r.w) : nebPixels(r.spec, r.w); r.cb(TX.toCanvas(d, r.w, r.job === 'neb' ? r.w : r.w / 2)); }, 0); }
try {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = e => { const r = e.data, p = pend.get(r.key); pend.delete(r.key); if (r.err) { console.warn('texture job failed', r.key, r.err); return; } if (p) p.cb(TX.toCanvas(r.d, r.w, r.h)); };
  worker.onerror = () => { worker = null; for (const p of pend.values()) runLocal(p); pend.clear(); };
} catch { worker = null; }
function job(key, kind, spec, w, cb) { const r = { job: kind, spec, w, cb }; if (worker) { pend.set(key, r); worker.postMessage({ key, job: kind, spec, w }); } else runLocal(r); }

function upgrade(o) {
  if (o.tex && !o.realMap) {
    const big = ['earth', 'jupiter', 'saturn'].includes(o.id);
    job(o.id, 'planet', { id: o.id, tex: o.tex }, big ? 4096 : 2048, c => {
      if (o.id === 'jupiter') TX.jupiterSpot(c);
      o.cv = c; const m = o.mesh.material, t = TX.tex(c); t.anisotropy = maxAniso; m.map.dispose(); m.map = t;
      if (o.tex[1] === 'rock' && !o.glowy) { m.bumpMap = t; m.bumpScale = 2; }
      if (o.glowy) { m.emissiveMap = t; }
      m.needsUpdate = true; if (app.sel === o) UI.preview(o);
    });
    if (o.id === 'earth') job('clouds', 'clouds', null, 4096, c => {
      o.cloud = add(new THREE.Mesh(sph, new THREE.MeshStandardMaterial({ map: TX.tex(c), transparent: true, depthWrite: false, roughness: 1 })), o.g);
      o.cloud.scale.setScalar(1.012); o.cloud.rotation.z = .35;
    });
  }
  if (o.neb) job(o.id, 'neb', { cl: o.cl }, 2048, c => {
    TX.nebStars(c, o.cl[0]); o.cv = c; const t = TX.tex(c); t.anisotropy = maxAniso;
    o.neb.forEach(s => { s.material.map = t; s.material.needsUpdate = true; }); if (app.sel === o) UI.preview(o);
  });
}

/* ---------- build objects ---------- */
const heavy = [], orbits = [];
let uiReady = false;
const OCOL = { planet: '#7fa8ff', dwarf: '#9a8fbf', moon: '#6f88aa', exo: '#7fffd4', star: '#ffcf8a', comet: '#9fd8ff' };
const SOLID = { planet: 1.0003, moon: 1.0003, sun: 1.0003, star: 1.0003, pulsar: 1.5, bh: 1.5, comet: 3, craft: 4 };
function buildHeavy(o) {
  const inner = o.inner;
  let d = null;
  if (o.spiral) d = spiral(...o.spiral);
  else if (o.blob) d = blob(...o.blob);
  else if (o.kind === 'cluster') d = blob(5000, 71, [1, .9, .75], 1);
  if (d) { // half-light radius (units of r) of the generated points: how concentrated they are, for the surface-brightness cap in frame()
    const rr = new Float32Array(d.n); for (let i = 0; i < d.n; i++) rr[i] = Math.hypot(d.p[i * 3], d.p[i * 3 + 1], d.p[i * 3 + 2]);
    rr.sort(); o.rh2 = rr[d.n >> 1] ** 2;
    o.gd = d; o.pm = starMat(dpr * (o.id === 'milkyway' ? .9 : 1.1), 0); add(new THREE.Points(toGeo(d), o.pm), inner); } // opacity 0 until frame() sets the capped value (built after this frame's update)
  if (o.quint) {
    o.pm = starMat(dpr * 1.1, 0);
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

function buildObj(o) {
  o.g = new THREE.Group(); o.fx = new THREE.Group(); scene.add(o.g, o.fx); o.unit = o.r;
  let gc = o.col || '#ffffff', fs = .028, gt = glowT;
  if (o.tex) {
    o.quickLater = Bodies.hasRealMap(o.id); // a real map replaces it: build the rough procedural stand-in only once the body is seen (wake())
    o.cv = o.quickLater ? TX.cv(4, 2, x => { const [, , a, b] = o.tex; x.fillStyle = `rgb(${(a[0] + b[0]) / 2},${(a[1] + b[1]) / 2},${(a[2] + b[2]) / 2})`; x.fillRect(0, 0, 4, 2); }) : TX.planetQuick(o);
    const mt = TX.tex(o.cv);
    o.mesh = add(new THREE.Mesh(sph, new THREE.MeshStandardMaterial({ map: mt, roughness: o.id === 'earth' ? .7 : .92, metalness: 0, ...(o.glowy ? { emissive: 0xffffff, emissiveMap: mt, emissiveIntensity: .7 } : {}) })), o.g);
    o.mesh.rotation.z = .35; fs = .009; gc = '#cfe6ff'; gt = dotT; o.mesh.scale.setScalar(1.0003); // circumscribe the facets so low flights never dip under the mesh
    if (ATMO[o.id] || o.atmo) add(new THREE.Mesh(sph, atmoMat(ATMO[o.id] || o.atmo, o.id === 'earth' ? 2.4 : 3)), o.g).scale.setScalar(o.id === 'earth' ? 1.035 : 1.025);
    if (o.ring) {
      const rg = new THREE.RingGeometry(1.25, 2.3, 192), R = TX.cv(1024, 4, x => { for (let i = 0; i < 1024; i++) { const t = i / 1024, a = (.18 + .62 * Math.abs(Math.sin(i * .021)) * (.7 + .3 * Math.sin(i * .37))) * (t > .58 && t < .63 ? .08 : 1); x.fillStyle = `rgba(226,206,162,${a})`; x.fillRect(i, 0, 1, 4); } });
      const uv = rg.attributes.uv, ps = rg.attributes.position;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (Math.hypot(ps.getX(i), ps.getY(i)) - 1.25) / 1.05, .5);
      const m = add(new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ map: TX.tex(R), side: THREE.DoubleSide, transparent: true, depthWrite: false, roughness: 1 })), o.g);
      m.rotation.x = -P / 2 + .45;
    }
    // photoreal hook: real maps, atmosphere and clouds supplied by bodies.js
    if (Bodies.hasRealMap(o.id)) { o.realMap = true; Bodies.upgradeBody(o, { THREE, renderer: ren, maxAniso, mobile: false, light, byId }); }
  }
  if (o.kind === 'sun' || o.kind === 'star') {
    // A real sphere with boiling granulation tinted by surface temperature; giants get bigger convection cells.
    const c = bb(o.T), giant = o.r > 10 * 696000 * 1.057e-13;
    o.mesh = add(new THREE.Mesh(sph, o.kind === 'sun' ? sunMat() : sunMat(c.map(v => .55 + v * .45), [c[0], c[1] * .55, c[2] * .35], giant ? 2.4 : 5, giant ? 2.2 : 3)), o.g);
    o.mesh.scale.setScalar(1.0003);
    if (o.kind === 'sun' && Bodies.hasRealMap(o.id)) { o.realMap = true; Bodies.upgradeBody(o, { THREE, renderer: ren, maxAniso, mobile: false, light, byId }); }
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
  o.rel = new Float64Array(3); o.rl = new Float64Array(3); o.rp = [0, 0, 0]; o.root = o; o.par = null;
}
// first time a body is on screen (~0.02 px): its rough stand-in texture, then bodies.js's real maps and irregular shape
function wake(o) {
  const w = o.wake; o.wake = null;
  if (o.quickLater) { o.quickLater = false; const m = o.mesh?.material; if (m?.isMeshStandardMaterial) { o.cv = TX.planetQuick(o); const t = TX.tex(o.cv); m.map.dispose(); m.map = t; if (o.glowy) m.emissiveMap = t; m.needsUpdate = true; } }
  w?.();
}
/* Add objects (catalogue specs or on-demand ones) to the scene: defaults, meshes, orbit line, label, id index. */
function addObjects(list) {
  const added = [];
  for (const o of list) {
    if (IDX.has(o.id)) continue;
    defaults(o); buildObj(o); objs.push(o); IDX.set(o.id, o); added.push(o);
    if (o.orb?.type === 'circ') { o.par = byId(o.orb.parent) || null; o.root = o.par ? o.par.root : o; }
  }
  updateOrbits(added, byId, sim.t);
  for (const o of added) { if (o.orb) addOrbit(o); if (uiReady && o.el === undefined) UI.addLabel(o); }
  return added;
}
function addOrbit(o) {
  const path = orbitPath(o, byId); if (!path) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(path.pts, 3));
  const col = OCOL[o.sub === 'exo' ? 'exo' : o.sub === 'dwarf' ? 'dwarf' : o.kind] || '#7fa8ff';
  const line = new THREE.LineLoop(g, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: .4, depthWrite: false }));
  scene.add(line); orbits.push({ o, line, ...path });
}
function removeObjects(list) {
  for (const o of list) {
    const i = objs.indexOf(o); if (i >= 0) objs.splice(i, 1);
    IDX.delete(o.id); scene.remove(o.g, o.fx); o.el?.remove();
    o.g.traverse(c => { if (c.isMesh || c.isPoints || c.isSprite) { if (c.geometry !== sph) c.geometry?.dispose?.(); const m = c.material; (Array.isArray(m) ? m : [m]).forEach(x => { x?.map?.dispose?.(); if (x?.uniforms) for (const k in x.uniforms) x.uniforms[k]?.value?.isTexture && x.uniforms[k].value.dispose(); x?.dispose?.(); }); } });
    for (let k = orbits.length - 1; k >= 0; k--) if (orbits[k].o === o) { scene.remove(orbits[k].line); orbits[k].line.geometry.dispose(); orbits.splice(k, 1); }
    if (app.sel === o) app.sel = null;
  }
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
const helio = add(new THREE.Mesh(sph, atmoMat('#5f8fff', 5, false)), solarG); helio.scale.setScalar(120); // a faint rim, not a filled blue ball
const helioC = new THREE.Color('#5f8fff');
// Build every catalogue object (the list is emptied first so addObjects can register each one).
{ const first = objs.splice(0, objs.length); IDX.clear(); addObjects(first); }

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
{ const pts = new THREE.Points(toGeo(skyData(26000)), skyM); pts.renderOrder = -1; skyG.add(pts); }

/* real photos draped onto objects */
const DR = { nebula: 2.6, deep: 2.4, galaxy: 2.3, cluster: 2.2 };
function drape(o, im) {
  const s = DR[o.kind]; if (!s) return;
  const c = TX.feather(im, 4096), t = TX.tex(c); t.anisotropy = maxAniso;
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


/* ---------- camera + flight ----------
   Floating origin: object o is drawn at rel(o) / D, where rel is measured from the eye (free flight) or from the orbit centre.
   Orbiting objects keep their offset from the parent in o.rl (exact, local) and only the top-level object carries an absolute
   position, so metres-above-a-planet flights stay jitter-free even 1000 ly from the Sun. The anchor A (+ offset FL) is the object
   the camera is tied to; F is the absolute position (doubles) used for the far layers. */
let F = [...byId('here').pos], A = null, FL = [0, 0, 0], logD = 4.95, tLogD = logD, yaw = .7, pitch = .55, fly = null, focus = null, last = performance.now(), idle = 0, W = 1, H = 1, zDrag = false;
let free = false, spdMul = 1, boost = false;
const Rf = [0, 0, 0], Ro = [0, 0, 0], sunRel = [0, 0, 0], q = new THREE.Quaternion(), qa = new THREE.Quaternion(), vel = [0, 0, 0];
const _pv = new THREE.Vector3(), _ev = new THREE.Vector3(), _tv = new THREE.Vector3(), _hv = new THREE.Vector3();
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1), dirv = new THREE.Vector3();
let nearest = null, nearSolid = null, lastDn = 1, hygD = 1e9, hygTick = 0, hygF = [0, 0, 0], upTick = 0, flyTxt = '', flyAt = 0;
let sf = null, hosts = null, hostSys = [], sky = null;
// One continuous move (like a zoom-out / zoom-in camera switch): log distance follows a smooth arc that rises above both ends
// when the target is off-screen, and the position moves in proportion to the current view size, so most of the pan happens
// while zoomed out and the screen speed stays even. No phase boundaries, so no stop-and-go; smootherstep eases both ends.
// planets and moons: down to aircraft height (1.5e-4 radii: Earth ~1 km, Moon ~260 m), so the zoom-in surface tiles are reachable;
// others keep a margin
// (o.groundH: terrain height under the camera in radii, from terrain.js, so the floor rides over mountains)
// planet and moon meshes are drawn 1.0003x (circumscribing the facets): heights and altitudes count from that surface
const surfK = o => o.kind === 'planet' || o.kind === 'moon' ? 1.0003 : 1;
const minLogOf = o => SOLID[o.kind] ? Math.log10(o.r * (o.kind === 'planet' || o.kind === 'moon' ? 1.0003 * (1.00015 + (o.groundH || 0)) : Math.max(1.3, SOLID[o.kind]))) : -10;
const sstep = k => k * k * k * (k * (k * 6 - 15) + 10);
function flyTo(o) {
  if (free) setFly(false, true);
  const a = logD, b = Math.max(Math.log10(o.s), minLogOf(o)), dist = Math.hypot(o.pos[0] - F[0], o.pos[1] - F[1], o.pos[2] - F[2]);
  // full zoom-out (both ends on screen) only between systems; inside the Solar System (< ~3000 AU) rise part way and sweep across
  let Lp = Math.log10(dist + 1e-30) + .35; const top = Math.max(a, b), rise = Lp - top;
  if (dist < .05 && rise > 0) Lp = top + Math.min(rise, 1 + .45 * rise);
  const h = Math.max(0, Lp - (a + b) / 2), N = 96, Pr = new Float64Array(N + 1);
  const L = s => a + (b - a) * s + h * Math.sin(Math.PI * s), mx = Math.max(a, b) + h;
  for (let i = 1; i <= N; i++) { const s = (i - .5) / N; Pr[i] = Pr[i - 1] + 10 ** (L(s) - mx); } // pan progress ∝ ∫ view size
  for (let i = 1; i <= N; i++) Pr[i] /= Pr[N] || 1;
  const travel = Math.abs(b - a) + 2 * h;
  fly = { f0: [...F], f1: o.pos, L, P: Pr, N, k: 0, dur: Math.min(6.5, 1.4 + .16 * travel) };
  focus = o; A = null;
}
function stepFly(dt) {
  const f = fly; f.k = Math.min(1, f.k + dt / f.dur); const s = sstep(f.k), x = s * f.N, i = Math.min(f.N - 1, x | 0), p = f.P[i] + (f.P[i + 1] - f.P[i]) * (x - i);
  for (let j = 0; j < 3; j++) F[j] = f.f0[j] + (f.f1[j] - f.f0[j]) * p; // f1 is the target's live position, so a moving target is tracked
  logD = tLogD = f.L(s);
  if (f.k >= 1) { F = [...f.f1]; fly = null; UI.onArrive(); }
}
const minLog = () => focus ? minLogOf(focus) : -10;
// Globe view near a solid surface (orbit mode): zoom steps scale the altitude, not the distance to the centre, so they stay fine-grained
// down to the ground; drags move the ground at about cursor speed; the view tilts toward the horizon on the way down (near = 0 above
// ~0.3 radii, 1 below ~0.003). Shift+drag: sideways turns the heading, up/down changes the tilt (also PageUp/PageDown, Shift+arrows).
let head = 0, tiltAdj = 0, tilt = 0, nearK = 0;
const solidR = () => focus && SOLID[focus.kind] ? focus.r * surfK(focus) : 0;
const altR = L => { const r = solidR(); return r ? Math.max(10 ** L / r - 1, 1e-9) : 1e9; }; // altitude above the surface, in radii
function zoomBy(f) {
  const r = solidR(); if (!r) { tLogD += f; return; }
  tLogD = Math.log10(r + Math.max(10 ** tLogD - r, r * 1e-6) * 10 ** f);
}
function panBy(dx, dy) { // screen px; same as the old yaw/pitch drag when far away and heading is 0
  const rate = Math.min(.005, altR(logD) * 2 * th / H / Math.max(Math.cos(tilt), .35)), c = Math.cos(head), s_ = Math.sin(head);
  yaw += (-dx * c + dy * s_) * rate / (1 + nearK * (Math.max(Math.cos(pitch), .05) - 1));
  pitch = cl(pitch + (dx * s_ + dy * c) * rate, -1.5, 1.5);
}
const turnBy = (dh, dt_) => { head -= dh; tiltAdj = cl(tiltAdj + dt_, -1.2, .3); };
function user() { idle = 0; if (fly) { fly = null; tLogD = logD; } UI.stopTour(); }

/* nearest drawable object to a point `e` (eye-relative offsets), by surface distance */
function nearestTo(ex, ey, ez) {
  let best = null, bd = 1e300;
  for (const o of objs) {
    if (o.kind === 'region' || layers[o.layer] === false) continue;
    const dx = o.rel[0] - ex, dy = o.rel[1] - ey, dz = o.rel[2] - ez, d = Math.sqrt(dx * dx + dy * dy + dz * dz) - o.r * (SOLID[o.kind] || 1);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}
function setFly(on, quiet) {
  if (on === free) return;
  if (on) {
    UI.stopTour(); fly = null;
    const D = 10 ** logD, cx = cam.position.x * D, cy = cam.position.y * D, cz = cam.position.z * D, n = nearestTo(cx, cy, cz);
    if (!n) return;
    FL = [cx - n.rel[0], cy - n.rel[1], cz - n.rel[2]]; A = n; focus = null; free = true; q.copy(cam.quaternion); vel[0] = vel[1] = vel[2] = 0; hygD = 1e9;
    lastDn = 1e300; nearest = null; nearSolid = null;
  } else {
    const n = nearest || nearestTo(0, 0, 0); free = false; focus = n; if (!n) return;
    const d = Math.hypot(n.rel[0], n.rel[1], n.rel[2]) || 1, c = [-n.rel[0] / d, -n.rel[1] / d, -n.rel[2] / d];
    yaw = Math.atan2(c[0], c[2]); pitch = Math.asin(cl(c[1], -1, 1)); logD = tLogD = Math.max(Math.log10(d), minLog()); A = n; FL = [0, 0, 0]; F = [...n.pos]; idle = 0;
    if (!quiet) UI.select(n, false);
  }
  document.body.classList.toggle('flying', free); UI.flyState(free);
}

UI.init(app); uiReady = true;
/* ---------- VR / passthrough (WebXR) ---------- */
const xrS = makeXR({ ren, scene, cam, app }); let xin = null;
app.vrSelect = o => { user(); UI.select(o, true); };
app.onXR = on => {
  idle = 0;
  if (on) xrS.st.freeYaw = yaw;
  else { cam.fov = 55; th = TH0; size(); }
};
// headset input -> the same knobs as mouse and keyboard
function applyXR(dt) {
  const x = xin = xrS.update(dt, 10 ** logD); if (!x) return;
  if (x.any) { idle = 0; if (!free && (x.drag.lengthSq() || x.scale !== 1 || x.L.x || x.L.y || x.R.x || x.R.y)) user(); }
  if (x.btn.RB || x.btn.LB) { if (!free) xrS.st.freeYaw = yaw; setFly(!free); }
  if (x.btn.RA) $('#tour').click();
  if (x.btn.LA) { user(); UI.select(byId('earth'), true); }
  if (free) {
    const D = 10 ** logD; FL[0] -= x.drag.x * D; FL[1] -= x.drag.y * D; FL[2] -= x.drag.z * D; // grab and pull yourself through space
    if (x.scale !== 1) spdMul = cl(spdMul * x.scale, 1e-3, 1e6);
    xrS.snap(x.R.x);
  } else {
    yaw -= x.dragX * 2.5 + (x.L.x + x.R.x) * dt * 1.2;
    tLogD += (x.L.y + x.R.y) * dt * 1.5 - Math.log10(x.scale);
  }
}
UI.initTime(() => { sim.t = daysNow(); });

/* ---------- input ---------- */
const cvs = $('#c'), pts = new Map(); let pinch = 0, lastMid = 0;
const keys = new Set(), inp = { x: 0, y: 0, z: 0, roll: 0 }, joy = { x: 0, y: 0 }, touch = { z: 0, y: 0, boost: false };
const lookBy = (dx, dy) => { const s = .0028; q.multiply(qa.setFromAxisAngle(AY, -dx * s)); q.multiply(qa.setFromAxisAngle(AX, -dy * s)); q.normalize(); };
cvs.addEventListener('wheel', e => {
  e.preventDefault();
  if (free) { spdMul = cl(spdMul * Math.exp(-e.deltaY * (e.deltaMode ? .04 : .0012)), 1e-3, 1e6); return; }
  user(); zoomBy(e.deltaY * (e.deltaMode ? .04 : .0013));
}, { passive: false });
cvs.addEventListener('pointerdown', e => { cvs.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; lastMid = 0; user(); });
cvs.addEventListener('pointermove', e => {
  if (free && document.pointerLockElement === cvs) { lookBy(e.movementX, e.movementY); return; }
  const p = pts.get(e.pointerId); if (!p) return;
  if (pts.size === 1) {
    if (free) lookBy(e.clientX - p[0], e.clientY - p[1]);
    else if (e.shiftKey) turnBy((e.clientX - p[0]) * .005, -(e.clientY - p[1]) * .004);
    else panBy(e.clientX - p[0], e.clientY - p[1]);
  }
  pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (pts.size === 2) {
    const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), mid = (a[1] + b[1]) / 2;
    if (free) { if (lastMid) touch.z = cl((lastMid - mid) * .08, -1, 1); lastMid = mid; }
    else if (pinch) zoomBy(-Math.log10(d / pinch) * 1.6);
    pinch = d;
  }
});
let down = null;
cvs.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY, performance.now()]; });
const up = e => {
  if (down && pts.size === 1 && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6 && performance.now() - down[2] < 400) UI.pick(e.clientX, e.clientY);
  pts.delete(e.pointerId); pinch = 0; lastMid = 0; touch.z = 0; down = null;
};
cvs.addEventListener('pointerup', up); cvs.addEventListener('pointercancel', up);
cvs.addEventListener('dblclick', () => { if (free) cvs.requestPointerLock?.(); });
const zs = $('#zs');
zs.oninput = () => { user(); if (free) setFly(false); zDrag = true; tLogD = +zs.value; }; zs.onchange = () => zDrag = false;
$('#zi').onclick = () => { user(); if (free) spdMul = cl(spdMul * 2, 1e-3, 1e6); else tLogD -= .6; };
$('#zo').onclick = () => { user(); if (free) spdMul = cl(spdMul / 2, 1e-3, 1e6); else tLogD += .6; };
$('#fly').onclick = e => { setFly(!free); e.currentTarget.blur(); }; // drop focus so Space (fly up) can't re-click it
const FLYKEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyC', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
addEventListener('keydown', e => {
  const t = e.target, typing = t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || (t.tagName === 'INPUT' && !/^(checkbox|radio|button)$/.test(t.type));
  if (typing || e.ctrlKey || e.metaKey || e.altKey || !$('#apodv').hidden || !$('#vw').hidden) return; // not while typing or while a dialog (APOD, full-size image) is open
  if (t.tagName === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter')) return; // let buttons handle their own activation
  if (e.code === 'KeyF' && !e.repeat) { setFly(!free); return; }
  if (free) {
    if (FLYKEYS.has(e.code)) { keys.add(e.code); e.preventDefault(); }
    if (e.code === 'KeyL' && !e.repeat) { if (document.pointerLockElement) document.exitPointerLock(); else cvs.requestPointerLock?.(); }
    return;
  }
  if (e.key === '+' || e.key === '=') { user(); zoomBy(-.3); } if (e.key === '-') { user(); zoomBy(.3); }
  if (e.key === 'PageUp') { user(); turnBy(0, .08); e.preventDefault(); } if (e.key === 'PageDown') { user(); turnBy(0, -.08); e.preventDefault(); }
  const ak = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] }[e.key];
  if (ak) { user(); if (e.shiftKey) turnBy(ak[0] * .005, ak[1] * .006); else panBy(ak[0], ak[1]); }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
// touch joystick + buttons (shown while flying on touch screens)
{
  const j = $('#joy'), k = $('#joyk');
  const mv = e => { const r = j.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R; const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } joy.x = x; joy.y = y; k.style.transform = `translate(${x * R * .6}px,${y * R * .6}px)`; };
  j.addEventListener('pointerdown', e => { e.stopPropagation(); j.setPointerCapture(e.pointerId); mv(e); });
  j.addEventListener('pointermove', e => { if (j.hasPointerCapture(e.pointerId)) mv(e); });
  const end = () => { joy.x = joy.y = 0; k.style.transform = ''; };
  j.addEventListener('pointerup', end); j.addEventListener('pointercancel', end);
  const hold = (id, f) => { const b = $(id); b.addEventListener('pointerdown', e => { e.stopPropagation(); b.setPointerCapture(e.pointerId); f(1); }); const off = () => f(0); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); };
  hold('#fup', v => touch.y = v); hold('#fdn', v => touch.y = -v); hold('#fbo', v => touch.boost = !!v);
}
function readInput(dt) {
  const K = c => keys.has(c) ? 1 : 0;
  inp.x = K('KeyD') + K('ArrowRight') - K('KeyA') - K('ArrowLeft') + joy.x;
  inp.z = K('KeyW') + K('ArrowUp') - K('KeyS') - K('ArrowDown') - joy.y + touch.z;
  inp.y = K('Space') - K('KeyC') + touch.y; inp.roll = K('KeyE') - K('KeyQ');
  boost = keys.has('ShiftLeft') || keys.has('ShiftRight') || touch.boost;
  if (xrS.on && xin) { inp.x += xin.L.x; inp.z -= xin.L.y; inp.y -= xin.R.y; if (xin.boost) boost = true; }
  const gp = navigator.getGamepads?.()[0];
  if (gp) {
    const dz = v => Math.abs(v) < .12 ? 0 : v, ax = gp.axes;
    inp.x += dz(ax[0] || 0); inp.z -= dz(ax[1] || 0);
    if (dz(ax[2] || 0) || dz(ax[3] || 0)) lookBy(dz(ax[2] || 0) * dt * 700, dz(ax[3] || 0) * dt * 700);
    inp.y += (gp.buttons[7]?.value || 0) - (gp.buttons[6]?.value || 0);
    inp.roll += (gp.buttons[5]?.pressed ? 1 : 0) - (gp.buttons[4]?.pressed ? 1 : 0);
    if (gp.buttons[0]?.pressed) boost = true;
  }
  if (!touch.z || pts.size < 2) touch.z *= .9;
  if (inp.roll) { q.multiply(qa.setFromAxisAngle(AZ, -inp.roll * dt * 1.2)); q.normalize(); }
}
// free-flight movement: speed is proportional to the distance to the nearest surface
function stepFree(dt) {
  readInput(dt);
  const sp = Math.max(lastDn, 1e-16) * .75 * spdMul * (boost ? 6 : 1);
  dirv.set(inp.x, inp.y, -inp.z); const m = dirv.length(); if (m > 1) dirv.multiplyScalar(1 / m); dirv.applyQuaternion(xrS.on ? cam.quaternion : q); // in a headset, move where you look
  const k = Math.min(1, dt * 7);
  for (let i = 0; i < 3; i++) vel[i] += (dirv.getComponent(i) * sp - vel[i]) * k;
  let mx = vel[0] * dt, my = vel[1] * dt, mz = vel[2] * dt;
  const ml = Math.sqrt(mx * mx + my * my + mz * mz), cap = .5 * Math.max(lastDn, 1e-16);
  if (ml > cap) { const s = cap / ml; mx *= s; my *= s; mz *= s; }
  FL[0] += mx; FL[1] += my; FL[2] += mz;
  const ns = nearSolid;
  if (ns) { // never end up inside a solid body: push out along the surface normal and drop the inward velocity
    const rx = ns.rel[0] - mx, ry = ns.rel[1] - my, rz = ns.rel[2] - mz, d = Math.sqrt(rx * rx + ry * ry + rz * rz), rmin = ns.r * SOLID[ns.kind] + 3.2e-16;
    if (d < rmin && d > 0) {
      const s = (rmin - d) / d; FL[0] -= rx * s; FL[1] -= ry * s; FL[2] -= rz * s;
      const nx = rx / d, ny = ry / d, nz = rz / d, vd = vel[0] * nx + vel[1] * ny + vel[2] * nz;
      if (vd > 0) { vel[0] -= vd * nx; vel[1] -= vd * ny; vel[2] -= vd * nz; }
    }
  }
  q.normalize();
}
const KMS = 1 / KM, CLY = 31557600, g3 = v => v >= 1e5 || v < .01 ? v.toExponential(1) : v >= 100 ? v.toFixed(0) : v.toPrecision(3);
function flyText(dn) {
  const sp = Math.hypot(vel[0], vel[1], vel[2]);
  return { km: g3(sp * KMS), c: g3(sp * CLY), ly: sp ? g3(sp) : '0', mul: spdMul, boost, alt: dn, near: nearest ? nearest.name : '', solid: !!(nearest && SOLID[nearest.kind]) };
}

app.dbg = () => ({ anim: !!fly, F, A: A && A.id, FL, logD, lastDn, free, near: nearest && nearest.id, hygD, focus: focus && focus.id, sel: app.sel && app.sel.id });
// debug: jump straight to a view of the current focus (yaw/pitch radians, alt in radii above the surface)
app.view = ({ yaw: y = yaw, pitch: p = pitch, alt, head: h = head, lat, lon } = {}) => {
  user(); yaw = y; pitch = p; head = h;
  if (lat != null && focus?.mesh) { // body-fixed lat/lon -> eye direction
    const d = uvDir((lon + 180) / 360, (lat + 90) / 180, new THREE.Vector3()); focus.mesh.updateMatrixWorld();
    d.transformDirection(focus.mesh.matrixWorld); yaw = Math.atan2(d.x, d.z); pitch = Math.asin(cl(d.y, -1, 1));
  }
  if (alt != null && solidR()) logD = tLogD = Math.log10(solidR() * (1 + alt));
};
app.cam = cam; app.isFree = () => free; window.deepfield = app;
/* ---------- starfield, exoplanet host stars, sky (loaded after the first frame) ---------- */
const sysCache = new Map(), exoOf = new Map(); let exoSeen = null; // exoOf: catalogue star id -> archive system whose planets it lacks
function ensureSystem(sys) {
  let l = sysCache.get(sys.id);
  if (l) { sysCache.delete(sys.id); sysCache.set(sys.id, l); return l; }
  l = addObjects(systemObjects(sys)); sysCache.set(sys.id, l);
  const hi = hostSys.indexOf(sys); if (hi >= 0 && hosts && l.length) hosts.hide(hi);
  if (sysCache.size > 24) for (const [id, lst] of sysCache) { // evict the oldest system nobody is looking at
    if (id === sys.id || lst.some(o => o === focus || o === A || o === app.sel || o === nearest || (A && A.root === o.root))) continue;
    removeObjects(lst); sysCache.delete(id);
    const s0 = hostSys.find(s => s.id === id), j = s0 ? hostSys.indexOf(s0) : -1; if (j >= 0 && hosts) hosts.hide(j, false);
    break;
  }
  return l;
}
function hygNearest() {
  const g = sf.points.geometry, hi = g.attributes.position.array, lo = g.attributes.plo.array, n = sf.count, e0 = F[0], e1 = F[1], e2 = F[2];
  let b = 1e300;
  for (let i = 0, j = 0; i < n; i++, j += 3) { const dx = hi[j] - e0 + lo[j], dy = hi[j + 1] - e1 + lo[j + 1], dz = hi[j + 2] - e2 + lo[j + 2], d = dx * dx + dy * dy + dz * dz; if (d < b) b = d; }
  return Math.sqrt(b);
}
const RSUN_ = 696000 * KM;
function starFromNamed(s) {
  const have = byId(s.id); if (have) return have;
  const ci = s.ci ?? .6, T = cl(4600 * (1 / (.92 * ci + 1.7) + 1 / (.92 * ci + .62)), 2300, 40000);
  const L = 10 ** (-.4 * (s.absmag - 4.83)), rs = cl(Math.sqrt(L) / ((T / 5772) ** 2), .05, 3000), n3 = x => x.toLocaleString('en-US', { maximumSignificantDigits: 3 });
  return addObjects([{
    id: s.id, name: s.name, kind: 'star', layer: 'stars', pos: [...s.pos], r: rs * RSUN_, T, col: hexOf(bb(T)), type: `${(s.spect || '').trim() || 'Catalogue'} star`,
    txt: `${s.name} lies ${n3(s.dist)} light-years from the Sun and shines at apparent magnitude ${s.mag}.`, q: s.name,
    vmax: s.dist < 60 ? 250 : Math.max(3000, s.dist * 6), dist: s.dist,
    facts: [['Radius', `${n3(rs)} × Sun`], ['Surface temperature', `${Math.round(T).toLocaleString('en-US')} K (from colour)`], ['Apparent magnitude', String(s.mag)], ['Absolute magnitude', String(s.absmag)]],
  }])[0];
}
app.openNamed = s => { const o = starFromNamed(s); UI.select(o, true); };
app.openExo = (sys, planet) => {
  const l = ensureSystem(sys);
  const id = planet ? 'x:' + String(planet.pl_name).replace(/\s+/g, '_') : sys.known || sys.id, o = byId(id) || l[0] || (sys.known && byId(sys.known));
  if (o) UI.select(o, true);
};
const pv = new THREE.Vector3();
function pickExtra(x, y) {
  let best = null, bd = 18, D = 10 ** logD;
  const test = (px, py, pz) => {
    pv.set((px - F[0]) / D, (py - F[1]) / D, (pz - F[2]) / D).sub(cam.position);
    if (pv.dot(fwd) <= 0) return -1;
    pv.add(cam.position).project(cam); return Math.hypot((pv.x + 1) / 2 * W - x, (1 - pv.y) / 2 * H - y);
  };
  if (layers.exo !== false && hosts && hosts.points.material.uniforms.uOpacity.value > .1) for (const s of hostSys) { if (sysCache.has(s.id)) continue; const d = test(s.pos[0], s.pos[1], s.pos[2]); if (d >= 0 && d < bd) { bd = d; best = { sys: s }; } }
  if (layers.stars !== false && sf && sf.points.visible) for (const s of sf.named) {
    if (byId(s.id)) continue; const e = Math.hypot(s.pos[0] - F[0] - cam.position.x * D, s.pos[1] - F[1] - cam.position.y * D, s.pos[2] - F[2] - cam.position.z * D);
    if (s.absmag + 5 * Math.log10(Math.max(e, 1e-4) / 32.6156) > 5.5) continue;
    const d = test(s.pos[0], s.pos[1], s.pos[2]); if (d >= 0 && d < bd) { bd = d; best = { star: s }; }
  }
  if (!best) return false;
  user(); if (best.sys) app.openExo(best.sys); else app.openNamed(best.star);
  return true;
}
async function loadLayers() {
  const [sfR, exR] = await Promise.allSettled([makeStarfield({ THREE, dpr }), loadExoplanets()]);
  if (sfR.status === 'fulfilled') { sf = sfR.value; scene.add(sf.points); app.sf = sf; } else console.warn('Starfield unavailable', sfR.reason);
  let exo = null;
  if (exR.status === 'fulfilled') {
    exo = exR.value; app.exo = exo;
    const hp = hostPoints(exo.systems); hostSys = hp.systems;
    hosts = makeHosts({ THREE, dpr }, hostSys); scene.add(hosts.points);
  } else console.warn('Exoplanets unavailable', exR.reason);
  UI.setSources({ named: sf ? sf.named : [], exo, hostSys });
  if (exo) for (const s of exo.systems) if (s.known && !s.own) exoOf.set(s.known, s);
}
try { sky = makeSky({ THREE, renderer: ren, mobile: false }); if (sky) scene.add(sky.mesh); } catch (e) { console.warn('Sky unavailable', e); sky = null; }

/* ---------- post-processing (loaded after the first frame) ---------- */
let comp = null, grade = null;
async function addPost() {
  try {
    const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { ShaderPass }] = await Promise.all([
      import('three/addons/postprocessing/EffectComposer.js'), import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'), import('three/addons/postprocessing/OutputPass.js'),
      import('three/addons/postprocessing/ShaderPass.js')]);
    const ms = Math.min(4, ren.capabilities.maxSamples || 0), rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: ms });
    const c = new EffectComposer(ren, rt);
    c.addPass(new RenderPass(scene, cam));
    // safety net: a single NaN/Inf pixel from any shader is smeared by the bloom blur into big black squares (the 'flicker'); zero it first
    c.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv);'
        + ' bool ok = c.r == c.r && c.g == c.g && c.b == c.b && c.a == c.a; gl_FragColor = ok ? clamp(c, 0., 6e4) : vec4(0.); }' }));
    // bloom only what is brighter than display white (linear HDR > ~1: the Sun, glints, bright stars); a low threshold bloomed every lit
    // surface and every pile of faint points, which washed out Earth and spread glare over the map
    const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth * rs, innerHeight * rs), .6, .4, .95); c.addPass(bloom); app.bloom = bloom;
    c.addPass(new OutputPass());
    grade = new ShaderPass(GradeShader); c.addPass(grade);
    comp = c; size();
  } catch (e) { console.warn('Post-processing unavailable', e); }
}
function size() {
  W = innerWidth; H = innerHeight; ren.setSize(W, H, false);
  ren.setPixelRatio(rs);
  if (comp) { comp.setPixelRatio(rs); comp.setSize(W, H); }
  if (grade) grade.uniforms.uRes.value.set(W * rs, H * rs);
  cam.aspect = W / H; cam.updateProjectionMatrix();
}
let rzT = 0; addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(size, 100); }); size();

/* ---------- frame ---------- */
const TH0 = Math.tan(55 * P / 360); let th = TH0;
const v = new THREE.Vector3(), fwd = new THREE.Vector3(), _v = new THREE.Vector3(), _down = new THREE.Vector3(0, -1, 0);
const ctx2 = { cam, light, D: 1, app_: 0 };
let lightH = null, lightK = 1; const lightFrom = new THREE.Vector3();
const perf = { t: 0, n: 0, since: performance.now(), good: 0, lastUp: -1e9, noUp: false }; let orbT = NaN;
function frame(now) {
  const raw = (now - last) / 1000, dt = Math.min(.05, raw); last = now;
  if (!xrS.on && raw < .5 && now - perf.since > 6000) { // after loading settles, judge each 2 s: under 30 fps drops the resolution a step,
    perf.t += raw; perf.n++;                              // 10 s in a row over 55 fps raises it a step again (a raise that fails within 30 s is not retried)
    if (perf.t > 2) {
      const fps = perf.n / perf.t;
      if (fps < 30 && rs > .6) { if (now - perf.lastUp < 3e4) perf.noUp = true; rs = Math.max(.6, rs - .25); size(); perf.since = now; perf.good = 0; }
      else if (fps > 55 && rs < dpr && !perf.noUp) { if ((perf.good += perf.t) > 10) { rs = Math.min(dpr, rs + .25); size(); perf.since = perf.lastUp = now; perf.good = 0; } }
      else perf.good = 0;
      perf.t = perf.n = 0;
    }
  } idle += dt; uTime.value = now / 1000;
  sim.t += SPEEDS[sim.speed][0] * dt; if (sim.t !== orbT) { orbT = sim.t; updateOrbits(objs, byId, sim.t); } // nothing moves while paused
  if (xrS.on) { applyXR(dt); H = xrS.st.H; th = xrS.st.th; }
  { const fo = app.sel || focus; if (fo !== exoSeen) { exoSeen = fo; const s = fo && exoOf.get(fo.id); if (s) ensureSystem(s); } }
  if (free) {
    stepFree(dt); tLogD = cl(Math.log10(Math.max(lastDn, 1e-17) * 3), -16.5, 11.3); logD += (tLogD - logD) * Math.min(1, dt * 5);
  } else if (fly) stepFly(dt);
  else { if (focus) { A = focus; FL[0] = FL[1] = FL[2] = 0; } tLogD = cl(tLogD, minLog(), 11.3); logD += (tLogD - logD) * Math.min(1, dt * 7); logD = Math.max(logD, minLog()); }
  { const k = cl((Math.log10(.3) - Math.log10(altR(logD))) / 2, 0, 1); nearK = k * k * (3 - 2 * k); }
  if (fly) { head = Math.atan2(Math.sin(head), Math.cos(head)); const k = Math.min(1, dt * 2.5); head -= head * k; tiltAdj -= tiltAdj * k; } // level out on a fly-to
  tilt = cl(nearK * (1.2 + tiltAdj), 0, 1.45);
  if (idle > 6 && !fly && !free && !xrS.on) yaw += dt * .025 * (1 - nearK);
  const D = 10 ** logD;
  if (xrS.on) { // the headset owns the camera pose; place the viewer: orbiting 1 m from the focus at eye level, or at the eye when flying
    if (free) xrS.place(0, 0, 0, xrS.st.freeYaw); else xrS.place(Math.sin(yaw), 0, Math.cos(yaw), yaw);
    cam.updateMatrixWorld();
  } else if (free) { cam.position.set(0, 0, 0); cam.quaternion.copy(q); cam.updateMatrixWorld(); }
  else { // eye on the unit sphere around the focus; heading turns the view about the local vertical, tilt lifts it toward the horizon
    const cp = Math.cos(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw), ch = Math.cos(head), sh = Math.sin(head), ct = Math.cos(tilt), st = Math.sin(tilt);
    _pv.set(cp * sy, Math.sin(pitch), cp * cy); _ev.set(cy, 0, -sy); _tv.crossVectors(_pv, _ev); // up, east, north
    _hv.copy(_tv).multiplyScalar(ch).addScaledVector(_ev, sh);                                    // ground heading
    cam.position.copy(_pv); cam.up.copy(_pv).multiplyScalar(st).addScaledVector(_hv, ct);
    _tv.copy(_pv).addScaledVector(_pv, -ct).addScaledVector(_hv, st); cam.lookAt(_tv); cam.up.set(0, 1, 0); cam.updateMatrixWorld();
  }
  cam.getWorldDirection(fwd);
  // exact offsets from each object's parent (local orbit), then the reference point for this frame
  const tt = 6.283185307 * sim.t;
  for (const o of objs) {
    const b = o.orb, r = o.rl;
    if (b && o.par && b.type === 'circ') { const p = o.par.rl, th_ = b.phase + tt / b.P, cs = Math.cos(th_) * b.a, sn = Math.sin(th_) * b.a; r[0] = p[0] + cs * b.ex[0] + sn * b.ey[0]; r[1] = p[1] + cs * b.ex[1] + sn * b.ey[1]; r[2] = p[2] + cs * b.ex[2] + sn * b.ey[2]; }
    else r[0] = r[1] = r[2] = 0;
  }
  let R0, R1, R2;
  if (A) {
    const rp = A.root.pos, al = A.rl; R0 = rp[0]; R1 = rp[1]; R2 = rp[2]; Ro[0] = al[0] + FL[0]; Ro[1] = al[1] + FL[1]; Ro[2] = al[2] + FL[2];
    F[0] = R0 + Ro[0]; F[1] = R1 + Ro[1]; F[2] = R2 + Ro[2];
  } else { R0 = F[0]; R1 = F[1]; R2 = F[2]; Ro[0] = Ro[1] = Ro[2] = 0; }
  sunRel[0] = -R0 - Ro[0]; sunRel[1] = -R1 - Ro[1]; sunRel[2] = -R2 - Ro[2];
  let nb = null, nbd = 1e300, ns = null, nsd = 1e300;
  const labelsOn = layers.labels !== false;
  for (const o of objs) {
    const rp = o.root.pos, rl = o.rl, rel = o.rel;
    const rx = (rp[0] - R0) + (rl[0] - Ro[0]), ry = (rp[1] - R1) + (rl[1] - Ro[1]), rz = (rp[2] - R2) + (rl[2] - Ro[2]);
    rel[0] = rx; rel[1] = ry; rel[2] = rz;
    const x = rx / D, y = ry / D, z = rz / D;
    // very far objects are drawn on a shell 1e8 view-units out, same direction and same apparent size: near the far plane the depth
    // buffer runs out of precision and their glow sprites were cut into grey 'Z' shards (and float32 matrices jitter)
    const dq = Math.sqrt(x * x + y * y + z * z), sk = dq > 1e8 ? 1e8 / dq : 1;
    o.g.position.set(x * sk, y * sk, z * sk); o.fx.position.copy(o.g.position); o.g.scale.setScalar(o.unit / D * sk); o.rp[0] = x; o.rp[1] = y; o.rp[2] = z;
    // true apparent radius in px, from the object's real distance to the eye (not the focus distance D), so far objects
    // near the line of sight are not treated as big ones and their additive points/glows cannot pile up into a glare
    const ex = x - cam.position.x, ey = y - cam.position.y, ez = z - cam.position.z, de_ = Math.max(Math.sqrt(ex * ex + ey * ey + ez * ez), 1e-12);
    const app_ = (o.r / D) / de_ / th * H / 2; o.app = app_;
    const lay = layers[o.layer] !== false; o.g.visible = lay && (!o.vr || o.vr / D / de_ / th * H > .4); o.fx.visible = lay; if (!lay) continue;
    if (o.wake && app_ > .02) wake(o);
    if (free && o.kind !== 'region') { // nearest surface for speed, anchoring and collisions
      const d = Math.sqrt(rx * rx + ry * ry + rz * rz), sf_ = SOLID[o.kind];
      const de = sf_ ? d - (o.r * sf_ + 3.2e-16) : o.kind === 'galaxy' ? Math.max(d - o.r, 5) : Math.max(d - o.r, o.r * .05);
      o.de = de; if (de < nbd) { nbd = de; nb = o; } if (sf_ && de < nsd) { nsd = de; ns = o; }
    }
    if (o.onFrame) { ctx2.D = D; ctx2.app_ = o.app; ctx2.days = sim.t; ctx2.liveOn = layers.live !== false; ctx2.earthPos = EARTH.g?.position; o.onFrame(dt, o, ctx2); }
    if (o.quad && app_ > .5) o.quad.quaternion.copy(cam.quaternion);
    if (o.spin) o.spin.rotation.y += dt * (o.period > .5 ? 6.283 / o.period : 6);
    if (o.tail) { const r = Math.hypot(o.pos[0], o.pos[1], o.pos[2]) / AU_, L = r > 5 ? 0 : 1.8e6 / Math.max(r * r, .3); o.tail.visible = L > 0; if (L) { o.tail.scale.set(L * .15, L, L * .15); _v.set(o.pos[0], o.pos[1], o.pos[2]).normalize(); o.tail.quaternion.setFromUnitVectors(_down, _v); } }
    if (o.mesh && app_ > 1 && !o.spinModel) { o.mesh.rotation.y += dt * (o.kind === 'sun' ? .01 : .04); if (o.cloud) o.cloud.rotation.y += dt * .05; }
    if (o.stars) o.stars.material.uniforms.uOpacity.value = Math.min(cl(app_ / 30, 0, 1), app_ * app_ / 2000) * .9; // same surface-brightness cap as galaxies (400 pts, rh2 ~.02)
    // constant surface brightness: per-point opacity scales with the on-screen half-light area over the point count (~3 overlaps/px), so a small
    // distant galaxy is as bright per pixel as a near one instead of stacking thousands of additive points into a few pixels
    if (o.pm) { o.pm.uniforms.uOpacity.value = Math.min(cl(app_ / 25, 0, 1), 9.4 * app_ * app_ * (o.rh2 || .06) / (o.gd ? o.gd.n : 12500)) * .95 * (o.photo ? .2 : 1); o.g.visible = app_ > .6; }
    if (o.disc && !o.photo) o.disc.material.opacity = o.id === 'milkyway' ? cl((logD - 3.4) / 1.2, 0, 1) * .85 : cl(app_ / 10, 0, 1) * .85;
    if (o.glow) {
      const K = o.kind;
      let op = K === 'star' || K === 'sun' || K === 'pulsar' ? (app_ < 3 ? 1 : cl(1.1 - app_ / 40, .2, 1)) : K === 'bh' ? cl(1 - app_ / 20, 0, 1) : K === 'planet' || K === 'moon' || K === 'craft' || K === 'comet' ? (app_ < 4 ? 1 : 0) : cl(1 - app_ / (K === 'galaxy' || K === 'cluster' ? 15 : 60), 0, 1); // a galaxy's own points/disc take over from its glow once it is a few px wide
      if (K !== 'galaxy' && K !== 'deep') op *= cl((o.vmax * 3 - D) / (o.vmax * 1.5), 0, 1); // fade out (was a hard cut at 3x vmax)
      if (K === 'nebula' || K === 'cluster') op *= cl(app_ / 1.5, 0, 1); // tiny far nebulae/clusters must not pile up into a glare
      o.glow.material.opacity = op; o.fx.visible = op > .01;
    }
    if (o.bundled && !o.bundleTried && o.app > 4) UI.loadBundled(o);
    if (o.photoImg && DR[o.kind] && o.photoMeta && !o.photoMeta.plain) { // keep only on-screen photo textures in GPU memory
      if (!o.photo && o.app > 4) drape(o, o.photoImg); else if (o.photo && o.app < 1.5 && o !== app.sel) undrape(o);
    }
    if (o.app > 50 && !o.autoTried) UI.autoImage(o);
  }
  if (free) {
    let dn = nbd; nearest = nb; nearSolid = ns;
    if (sf && layers.stars !== false) { const mv = Math.hypot(F[0] - hygF[0], F[1] - hygF[1], F[2] - hygF[2]); if (++hygTick >= 15 || mv > .1 * hygD || hygD > 1e8) { hygTick = 0; hygF[0] = F[0]; hygF[1] = F[1]; hygF[2] = F[2]; hygD = hygNearest(); } }
    if (sf && layers.stars !== false) dn = Math.min(dn, Math.max(hygD, .02));
    lastDn = Math.max(dn, 0);
    if (nb && nb !== A && (!A || nb.de < .6 * (A.de ?? 1e300))) { FL = [-nb.rel[0], -nb.rel[1], -nb.rel[2]]; A = nb; } // switch anchor: same eye position, finer local frame
    if (now - flyAt > 90) { flyAt = now; UI.updateFly(flyText(lastDn)); }
  }
  { // light the scene from the star that the focused object belongs to
    let h = (free ? nearest : focus) || objs[0]; while (h.orb && h.orb.parent && h.kind !== 'star') h = byId(h.orb.parent) || objs[0];
    if (h.kind !== 'star' && h.kind !== 'sun') h = h.kind === 'bh' ? h : objs[0];
    if (h !== lightH) { lightH = h; lightK = 0; lightFrom.copy(light.position); } // crossfade ~0.3 s when the host star changes
    lightK = Math.min(1, lightK + dt / .3); light.position.set(h.rp[0], h.rp[1], h.rp[2]); if (lightK < 1) light.position.lerpVectors(lightFrom, light.position, lightK * lightK * (3 - 2 * lightK));
    uLightW.value.copy(light.position);
  }
  if (logD > 5.8 && !webM) buildWeb();
  if (webM) {
    webG.position.set(sunRel[0] / D, sunRel[1] / D, sunRel[2] / D); webG.scale.setScalar(1e9 / D);
    webM.uniforms.uOpacity.value = cl((logD - 6.4) / 1.6, 0, 1) * .85; webG.visible = logD > 6.3; cmbM.opacity = cl((logD - 9.8), 0, 1) * .45;
  }
  skyG.position.copy(cam.position); const sop = cl(1 - (logD - 3) / 1.4, 0, 1) * (sf ? .3 : 1); skyM.uniforms.uOpacity.value = sop * .85; skyG.visible = sop > 0 && !sky && layers.stars !== false;
  if (sky) sky.update(logD, cam);
  if (xrS.ar) { skyG.visible = false; if (sky) sky.mesh.visible = false; } // passthrough: the room is the backdrop
  if (sf) { sf.points.visible = layers.stars !== false; sf.material.uniforms.uLimit.value = xrS.on ? 7.2 - (1 - xrS.st.q) * 3 : 7.2; sf.update(F, D, cam, H, th); }
  if (hosts) { hosts.points.visible = layers.exo !== false; hosts.update(F, D, cam, logD); }
  { // belts and heliosphere
    solarG.position.set(sunRel[0] / D, sunRel[1] / D, sunRel[2] / D); solarG.scale.setScalar(AU_ / D); solarG.visible = layers.solar;
    beltM.asteroids.uniforms.uOpacity.value = beltM.kuiper.uniforms.uOpacity.value = cl((logD + 5) / 1, 0, 1) * cl((-.6 - logD) / 1, 0, 1) * .8;
    beltM.oort.uniforms.uOpacity.value = cl((logD + 2.6) / .8, 0, 1) * cl((1.4 - logD) / 1, 0, 1) * .6;
    const hf = cl((logD + 3.4) / .5, 0, 1) * cl((-.8 - logD) / .5, 0, 1); helio.visible = hf > 0; helio.material.uniforms.c.value.copy(helioC).multiplyScalar(.35 * hf);
  }
  for (const r of orbits) {
    const px = r.size / D / th * H / 2, on = layers.orbits && layers[r.o.layer] !== false && px > 8 && px < 1e5;
    r.line.visible = on; if (!on) continue;
    const c = r.o.par ? r.o.par.rel : sunRel, cx = c[0] / D, cy = c[1] / D, cz = c[2] / D; r.line.position.set(cx, cy, cz); r.line.scale.setScalar(r.unit / D);
    // close-ups: fade the line when it is huge on screen (a straight line across the view) or passes right by the eye
    const rad = r.size / D, gap = Math.abs(Math.hypot(cx - cam.position.x, cy - cam.position.y, cz - cam.position.z) - rad) / rad;
    r.line.material.opacity = cl(px / 60, 0, 1) * cl((6e3 - px) / 4e3, 0, 1) * cl(gap / .12, 0, 1) * (r.o === app.sel ? .9 : .4);
    // the few enormous orbits (Sedna, Hale-Bopp: hundreds of AU) only when they fit on screen or are selected; from inside them
    // their near parts sweep past the eye as long straight lines
    if (r.size > 150 * AU_ && r.o !== app.sel) r.line.material.opacity *= cl((H * .8 - px) / (H * .3), 0, 1);
    if (r.line.material.opacity < .004) r.line.visible = false;
  }
  if (heavy.length) { heavy.sort((a, b) => (b.app || 0) - (a.app || 0)); buildHeavy(heavy.shift()); }
  if (++upTick >= 10) { upTick = 0; for (const o of objs) if (!o.hd && (o.tex || o.neb) && o.app > (o.tex ? 5 : 14)) { o.hd = 1; upgrade(o); break; } }
  // the focus body hides labels of things behind it (matters once the view tilts toward the horizon near the surface)
  app.occ = !free && focus && SOLID[focus.kind] ? [focus.rp[0], focus.rp[1], focus.rp[2], focus.r / D] : null;
  if (labelsOn && !xrS.on) UI.updateLabels(D, cam, fwd, W, H, v); else UI.hideLabels();
  UI.updateHud(logD, D, th, cam.aspect, zDrag, !free && nearK > 0 ? altR(logD) * solidR() : 0);
  UI.updateTime(sim);
  if (grade) grade.uniforms.uTime.value = now / 1000;
  if (comp && !xrS.on) comp.render(); else ren.render(scene, cam); // no bloom/grade in a headset
}
{ const l = $('#load'); l.classList.add('gone'); setTimeout(() => l.remove(), 1200); } // faded out by CSS (.8 s), then removed
ren.setAnimationLoop(frame);
setTimeout(addPost, 300);
setTimeout(loadLayers, 50);
