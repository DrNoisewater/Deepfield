// Photoreal Solar System bodies: real maps, atmosphere scattering, clouds and cloud shadows, ring and eclipse shadows, limb-darkened Sun.
// Contract used by main.js:
//   hasRealMap(id) -> boolean (true for sun, mercury, venus, earth, moon, mars, jupiter, saturn, uranus, neptune, and titan, which only gets haze).
//   upgradeBody(o, ctx) -> void. o has o.g (THREE.Group, unit sphere = body radius), o.mesh (unit-sphere Mesh), o.id.
//     ctx = { THREE, renderer, maxAniso, mobile, light }. May replace o.mesh.material, add children to o.g,
//     and set o.onFrame = (dt, o, ctx2) => {} where ctx2 = { cam, light, D, app_ } (app_ = apparent radius in px).
// Extras: o.setLiveMap(blobOrUrlOrNull) on Earth (live day map and back).
// Everything is asynchronous and defensive: while maps load, or if anything throws, the procedural planet stays.
//
// Shading: one ShaderMaterial per body, lit in WORLD space (light dir from the body to ctx.light, computed in onFrame), with the log depth chunks
// and tone mapping/colour space chunks of the other shaders. Atmospheres are separate shells that integrate Rayleigh + Mie single scattering
// analytically along the view ray (10 view x 4 light samples) and blend with out = scatter + dst * transmittance. The surface shader fakes the
// sun's reddening near the terminator with an airmass-based transmittance, so sunsets are orange without a second scattering pass.
import * as THREE from 'three';
import { loadMapTier, qualityFor, MAPS } from './maps.js';
import { eqToScene } from './astro.js';
import { sunNow, earthToday } from './live.js'; // also used by the UI, so it is in the main bundle anyway
import { uTime } from './shaders.js';
import { TILE_SRC, TileDetail } from './tiles.js';
import { TERRAIN_SRC, Terrain } from './terrain.js';
import { KM } from './util.js';

const LOGV = '#include <common>\n#include <logdepthbuf_pars_vertex>\n';
const LOGF = '#include <logdepthbuf_pars_fragment>\n';
const OUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const PI = Math.PI;

/* ---------- configuration per body ---------- */
// pole = IAU north pole (RA, Dec deg). Atmosphere: top (shell height, radii), hR/hM scale heights, bR/bM per-radius extinction, g Mie asymmetry,
// gain brightness, tau = vertical optical depth seen by sunlight reaching the surface (reddening at the terminator).
const CFG = {
  sun: { pole: [286.13, 63.87], sun: 1, live: 'sun' },
  mercury: { pole: [281.01, 61.41], map: 'mercury', airless: 1, bump: 1.6 },
  venus: { pole: [272.76, 67.16], map: 'venus', wrap: .4, limb: .3,
    atmo: { top: .032, hR: .008, hM: .007, bR: [2.5, 5, 10], bM: [34, 30, 22], g: .65, gain: 1.1 } },
  earth: { pole: [0, 90], map: 'earth', live: 'earth', night: 1, clouds: 1, normal: 1, spec: 1, tau: [.04, .09, .22], twi: 1,
    atmo: { top: .03, hR: .0042, hM: .0016, bR: [14, 33, 80], bM: [16, 16, 16], g: .76, gain: 1.6 } },
  moon: { pole: [266.86, 65.64], map: 'moon', airless: 1, bump: 1.8 },
  mars: { pole: [317.68, 52.89], map: 'mars', airless: 1, bump: 2.2, tau: [.035, .06, .11],
    atmo: { top: .024, hR: .005, hM: .004, bR: [1.6, 3.6, 8.5], bM: [15, 11, 7], g: .6, gain: 1 } },
  jupiter: { pole: [268.06, 64.5], map: 'jupiter', wrap: .1, limb: .55,
    atmo: { top: .05, hR: .014, hM: .01, bR: [1.5, 2.5, 4.5], bM: [5, 4, 3], g: .5, gain: .5 } },
  saturn: { pole: [40.59, 83.54], map: 'saturn', wrap: .1, limb: .5, ring: [1.15, 2.41],
    atmo: { top: .05, hR: .014, hM: .01, bR: [1.5, 2.5, 4.5], bM: [5, 4, 3], g: .5, gain: .5 } },
  uranus: { pole: [257.31, -15.18], map: 'uranus', wrap: .1, limb: .55,
    atmo: { top: .05, hR: .014, hM: .004, bR: [.8, 4, 10], bM: [2, 3, 4], g: .5, gain: .7 } },
  neptune: { pole: [299.36, 43.46], map: 'neptune', wrap: .1, limb: .55,
    atmo: { top: .05, hR: .014, hM: .004, bR: [.6, 3.5, 13], bM: [2, 3, 5], g: .5, gain: .8 } },
  // real maps (Map finder round): IAU pole RA/Dec; lock = tidally locked, prime meridian (u = .5) toward this body
  pluto: { pole: [132.993, -6.163], map: 'pluto', airless: 1, bump: 1.2, lock: 'charon' },
  charon: { pole: [132.993, -6.163], map: 'charon', airless: 1, bump: 1.4, lock: 'pluto' },
  ceres: { pole: [291.418, 66.764], map: 'ceres', airless: 1, bump: 1.8 },
  vesta: { pole: [309.031, 42.235], map: 'vesta', airless: 1, bump: 1.6 },
  io: { pole: [268.05, 64.5], map: 'io', airless: 1, bump: 1, lock: 'jupiter' },
  mimas: { pole: [40.66, 83.52], map: 'mimas', airless: 1, bump: 1.8, lock: 'saturn' },
  enceladus: { pole: [40.66, 83.52], map: 'enceladus', airless: 1, bump: 1.4, lock: 'saturn' },
  tethys: { pole: [40.66, 83.52], map: 'tethys', airless: 1, bump: 1.6, lock: 'saturn' },
  dione: { pole: [40.66, 83.52], map: 'dione', airless: 1, bump: 1.6, lock: 'saturn' },
  rhea: { pole: [40.38, 83.55], map: 'rhea', airless: 1, bump: 1.6, lock: 'saturn' },
  iapetus: { pole: [318.16, 75.03], map: 'iapetus', airless: 1, bump: 1.6, lock: 'saturn' },
  phoebe: { pole: [356.9, 77.8], map: 'phoebe', airless: 1, bump: 1.6 },
  triton: { pole: [299.36, 41.17], map: 'triton', airless: 1, bump: 1.2, lock: 'neptune' },
  europa: { pole: [268.08, 64.51], map: 'europa', airless: 1, bump: 1, lock: 'jupiter' },
  ganymede: { pole: [268.2, 64.57], map: 'ganymede', airless: 1, bump: 1.4, lock: 'jupiter' },
  callisto: { pole: [268.72, 64.83], map: 'callisto', airless: 1, bump: 1.6, lock: 'jupiter' },
  phobos: { pole: [317.68, 52.9], map: 'phobos', airless: 1, bump: 1.6, lock: 'mars' },
  deimos: { pole: [316.65, 53.52], map: 'deimos', airless: 1, bump: 1.6, lock: 'mars' },
  miranda: { pole: [257.43, -15.08], map: 'miranda', airless: 1, bump: 1.6, lock: 'uranus' },
  ariel: { pole: [257.43, -15.1], map: 'ariel', airless: 1, bump: 1.6, lock: 'uranus' },
  umbriel: { pole: [257.43, -15.1], map: 'umbriel', airless: 1, bump: 1.6, lock: 'uranus' },
  titania: { pole: [257.43, -15.1], map: 'titania', airless: 1, bump: 1.6, lock: 'uranus' },
  oberon: { pole: [257.43, -15.1], map: 'oberon', airless: 1, bump: 1.6, lock: 'uranus' },
  titan: { pole: [36.4, 83.4], keep: 1,
    atmo: { top: .09, hR: .02, hM: .018, bR: [1, 2, 5], bM: [52, 32, 12], g: .45, gain: 1.2 } },
};
// main.js sets o.realMap = true when this says yes and then calls upgradeBody; for bodies without a real map (everything but CFG) upgradeBody
// only reshapes small bodies and clears the flag again, so their procedural texture still gets built. Hence: true for every id.
export const hasRealMap = () => true;

/* ---------- irregular small bodies ---------- */
// Half-axes in km (a >= b >= c) where known; others get a seeded generic elongation that fades out with size.
const AXES = { phobos: [13.0, 11.4, 9.1], deimos: [7.5, 6.1, 5.2], hyperion: [180 / 2, 133 / 2, 103 / 2], amalthea: [125 / 2, 73 / 2, 64 / 2], nix: [25, 17.5, 16.5],
  hydra: [21.5, 16.5, 15], himalia: [60, 40, 35], proteus: [109, 104, 100.5], phoebe: [108.6, 107.7, 101.5] };
function potato(id, rkm, geo = new THREE.SphereGeometry(1, 96, 48)) {
  let h = 2166136261; for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const R = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9 | 0), ((h ^ (h >>> 13)) >>> 0) / 4294967296);
  const small = rkm < 30 ? 1 : rkm < 100 ? .75 : rkm < 200 ? .4 : .2, lump = .16 * small, crN = rkm < 200 ? 7 : 4;
  let ax = AXES[id];
  if (!ax) { const e = .34 * small; ax = [1 + e * (.6 + .4 * R()), 1 - e * .25 * R(), 1 - e * (.5 + .5 * R())]; }
  const gm = Math.cbrt(ax[0] * ax[1] * ax[2]), A = ax.map(x => x / gm);
  const waves = []; for (let i = 0; i < 6; i++) { const d = new THREE.Vector3(R() - .5, R() - .5, R() - .5).normalize().multiplyScalar(1.2 + 2.6 * R()); waves.push([d, R() * 6.28, (.4 + .6 * R()) / (1 + i * .5)]); }
  const craters = []; for (let i = 0; i < crN; i++) craters.push([new THREE.Vector3(R() - .5, R() - .5, R() - .5).normalize(), .12 + .3 * R() * R() * 2, .05 + .08 * R()]);
  const P = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).normalize();
    let r = 1; for (const [d, ph, a] of waves) r += lump * a * Math.sin(d.dot(v) * 2 + ph) * .5;
    for (const [c, rho, dep] of craters) { const th = Math.acos(Math.max(-1, Math.min(1, c.dot(v)))) / rho; if (th < 1.4) r += dep * small * ((th < 1 ? -(1 - th * th) : 0) + .3 * Math.exp(-(((th - 1.05) / .15) ** 2))); }
    P.setXYZ(i, v.x * r * A[0], v.y * r * A[1], v.z * r * A[2]);
  }
  return seamNormals(geo);
}
function seamNormals(geo) {
  const P = geo.attributes.position, v = new THREE.Vector3(), key = new Map();
  geo.computeVertexNormals();
  // the uv seam and poles duplicate vertices: average their normals so the shading has no crease
  const N = geo.attributes.normal, k = i => `${Math.round(P.getX(i) * 1e4)},${Math.round(P.getY(i) * 1e4)},${Math.round(P.getZ(i) * 1e4)}`;
  for (let i = 0; i < P.count; i++) { const q = k(i); let a = key.get(q); if (!a) key.set(q, a = []); a.push(i); }
  for (const a of key.values()) if (a.length > 1) { v.set(0, 0, 0); for (const i of a) v.x += N.getX(i), v.y += N.getY(i), v.z += N.getZ(i); v.normalize(); for (const i of a) N.setXYZ(i, v.x, v.y, v.z); }
  geo.computeBoundingSphere(); geo.computeBoundingBox();
  return geo;
}
// Real shape models (NASA 3D Resources, public domain): STL converted to a radius grid over lon/lat (scripts/stl2radius.py), same
// lon convention as the equirect maps (column 0 = 180 W, row 0 = north), so a body's real map lines up with its real shape.
// Phobos, Phoebe, Hyperion, 67P: PDS Small Bodies Node (Gaskell / Thomas models, github.com/sbn-psi/shape-models); Deimos: Thomas 5040-plate model.
const SHAPES = Object.fromEntries(['bennu', 'vesta', 'phobos', 'deimos', 'phoebe', 'hyperion', '67p'].map(id => [id, `./shapes/${id}.bin`]));
async function realShape(id) {
  const r = await fetch(SHAPES[id]); if (!r.ok) return null; const b = await r.arrayBuffer();
  if (new TextDecoder().decode(new Uint8Array(b, 0, 4)) !== 'RGRD') return null;
  const [W, H] = new Uint16Array(b, 4, 2), g = new Uint16Array(b, 8, W * H); let mean = 0; for (const x of g) mean += x; mean /= g.length;
  const at = (x, y) => g[Math.min(H - 1, Math.max(0, y)) * W + ((x % W) + W) % W] / mean;
  const geo = new THREE.SphereGeometry(1, 192, 96), P = geo.attributes.position, U = geo.attributes.uv, v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    const fx = U.getX(i) * W - .5, fy = (1 - U.getY(i)) * H - .5, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const rr = (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
    v.fromBufferAttribute(P, i).normalize().multiplyScalar(rr); P.setXYZ(i, v.x, v.y, v.z);
  }
  return seamNormals(geo);
}
function reshape(o) {
  const rkm = o.r / KM; if (!(rkm > 0 && rkm < 300) || o.kind === 'star' || o.kind === 'sun' || o.mesh?.geometry?.type !== 'SphereGeometry') return;
  o.mesh.geometry = potato(o.id, rkm); o.potato = true;
  if (SHAPES[o.id]) realShape(o.id).then(g => { if (g && o.mesh) { const old = o.mesh.geometry; o.mesh.geometry = g; o.realShape = true; old.dispose(); } }).catch(() => {});
}

// IAU WGCCRE rotation models: prime meridian angle W = W0 + Wd * d (deg, d = days from J2000). Bodies listed here are turned to their real
// orientation every frame from the simulation date (so Earth's day/night matches the clock and follows the time slider).
const ROT = { mercury: [329.5988, 6.1385108], venus: [160.2, -1.4813688], earth: [190.147, 360.9856235], moon: [38.3213, 13.17635815],
  mars: [176.63, 350.89198226], jupiter: [284.95, 870.536], saturn: [38.9, 810.7939024], uranus: [203.81, -501.1600928], neptune: [249.978, 541.1397757],
  pluto: [302.695, 56.3625225], charon: [122.695, 56.3625225], ceres: [170.65, 952.1532], vesta: [285.39, 1617.3329428], io: [200.39, 203.4889538],
  mimas: [333.46, 381.994555], enceladus: [6.32, 262.7318996], tethys: [8.95, 190.6979085], dione: [357.6, 131.5349316], rhea: [235.16, 79.6900478],
  iapetus: [355.2, 4.5379572], phoebe: [178.58, 931.639], titan: [189.64, 22.5769768], triton: [296.53, -61.2572637],
  europa: [36.022, 101.3747235], ganymede: [44.064, 50.3176081], callisto: [259.51, 21.5710715], phobos: [35.06, 1128.844585], deimos: [79.41, 285.161897],
  miranda: [30.7, -254.6906892], ariel: [156.22, -142.8356681], umbriel: [108.05, -86.8688923], titania: [77.74, -41.3514316], oberon: [6.77, -26.7394932] };
const _nm = new THREE.Vector3();
function spinTo(S, days) {
  const r = ROT[S.o.id]; if (!r || !S.tilt || !(days === days)) return false;
  const p = S.U.uAxis.value, W = (r[0] + r[1] * days) * PI / 180;
  if (!S.nq) { const a0 = CFG[S.o.id].pole[0] * PI / 180; S.nq = new THREE.Vector3(...eqToScene(-Math.sin(a0), Math.cos(a0), 0)).normalize(); } // IAU: W is measured from the node Q at RA a0 + 90 deg (defined even for Earth's pole)
  _nm.crossVectors(p, S.nq).multiplyScalar(Math.sin(W)).addScaledVector(S.nq, Math.cos(W)); // prime meridian direction
  const q = S.tilt.quaternion; _e0.set(-1, 0, 0).applyQuaternion(q); _e1.set(0, 0, 1).applyQuaternion(q);
  S.o.mesh.rotation.y = Math.atan2(_nm.dot(_e1), _nm.dot(_e0)) - PI;          // u = .5 (lon 0) toward the prime meridian, as in lockMoon
  S.o.spinModel = true; return true;
}
// Live imagery on the globe: Earth = yesterday's full-day true-colour satellite map (GIBS, CORS ok everywhere); Sun = the latest SDO/HMI
// visible-light image on the Earth-facing side (SDO sends no CORS header, so this only works in the desktop app). Loaded once the body is
// reasonably big on screen; c2.liveOn follows the 'Today's satellite images' layer toggle.
const IN_ELECTRON = typeof navigator !== 'undefined' && /Electron/.test(navigator.userAgent);
function liveStep(S, dt, c2) {
  const { o, U, cfg } = S; if (!cfg.live || (cfg.sun && !IN_ELECTRON)) return;
  const on = c2.liveOn !== false;
  if (on && !S.liveReq && !(performance.now() < S.liveRetry) && c2.app_ > (cfg.sun ? 40 : 25) && S.mat) {
    S.liveReq = true;
    Promise.resolve().then(() => cfg.sun ? sunNow('HMIIC', 1024) : earthToday({ width: Math.min(8192, S.maxTex || 4096) }))
      .then(r => r?.blob && texFrom(r.blob, { aniso: S.aniso, repeat: !cfg.sun }))
      .then(t => { if (t) { S.liveTex = t; U.tLive.value = t; S.liveInfo = true; } })
      .catch(() => { S.liveReq = false; S.liveRetry = performance.now() + 6e5; }); // retry in 10 min
  }
  const tgt = on && S.liveTex ? 1 : 0; U.uLive.value += (tgt - U.uLive.value) * Math.min(1, dt * 2);
  if (U.uLive.value < .002) U.uLive.value = 0;
  if (S.cloud) S.cloud.visible = U.uLive.value < .98; // today's image already has the real clouds
  if (cfg.sun) { const e = c2.earthPos; if (e) U.uEarthDir.value.set(e.x - o.g.position.x, e.y - o.g.position.y, e.z - o.g.position.z).normalize(); }
}
const poleVec = id => { const [a, d] = CFG[id].pole.map(x => x * PI / 180); return new THREE.Vector3(...eqToScene(Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d))).normalize(); };
const reg = new Map(); // upgraded bodies, for eclipse shadows

/* ---------- shaders ---------- */
const SURF_V = LOGV + `varying vec2 vUv; varying vec3 vNo, vNw; varying mat3 vR;
#ifdef TERRAIN
attribute vec3 tN; varying vec3 vTn, vPw; // terrain patch: slope normal and true (raised) position, world-rotated, in radii
#endif
void main(){ vUv = uv; vNo = normal; mat3 mm = mat3(modelMatrix); vR = mat3(normalize(mm[0]), normalize(mm[1]), normalize(mm[2])); vNw = vR*normal;
  #ifdef TERRAIN
    vTn = vR*tN; vPw = vR*position;
  #endif
  gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);
  #include <logdepthbuf_vertex>
}`;

const SURF_F = LOGF + `
uniform sampler2D tColor, tNight, tSpec, tNormal, tCloud, tRing;
uniform vec3 uL, uSun, uAxis, uTau, uAmb, uCam;
uniform vec4 uOcc0, uOcc1;
uniform vec2 uRing, uTexel;
#ifdef LIVE
uniform sampler2D tLive; uniform float uLive;
#define LIVEAMT uLive
#else
#define LIVEAMT 0.
#endif
uniform float uSunAng, uCloudOff, uCloudH, uBump, uNormScale, uWrap, uLimb, uNightGain, uTwi;
varying vec2 vUv; varying vec3 vNo, vNw; varying mat3 vR;
#ifdef TERRAIN
varying vec3 vTn, vPw;
#endif
#ifdef TERRAIN_HOLE
uniform vec4 uHole; // coarse terrain: skip the square the fine patch covers (u0, v0, du, dv)
#endif
float lum(vec3 c){ return dot(c, vec3(.3,.59,.11)); }
// analytic sphere shadow with a penumbra from the sun's angular size
float occl(vec3 P, vec4 o){
  if (o.w <= 0.) return 1.;
  vec3 c = o.xyz - P; float t = dot(c, uL); if (t <= 0.) return 1.;
  float d = length(c - t*uL), pen = t*uSunAng + 1e-4;
  return smoothstep(o.w - pen, o.w + pen, d);
}
vec2 dirUv(vec3 d){ return vec2(fract(atan(d.z, -d.x)/6.2831853), 1. - acos(clamp(d.y,-1.,1.))/3.1415927); }
#ifdef DETAIL
#define CLEAR uClear
#else
#define CLEAR 0.
#endif
#ifdef DETAIL
uniform sampler2D tDetail, tDetail2; uniform vec4 uDRect, uDRect2; uniform vec2 uDAmt, uDAmt2; uniform float uClear; // 2: the coarse, 32x wider window // rect = (u0, vBottom, du, dv); amt = (strength, base-map lod in the detail texture)
// Detail layer: keep the base map's colour and low frequencies, add the tile mosaic's high-frequency luminance (ratio to its own blur).
vec3 detailOne(sampler2D tDetail, vec4 uDRect, vec2 uDAmt, vec3 base, vec2 uv, vec2 dx, vec2 dy){
  if (uDAmt.x <= 0.) return base;
  vec2 t = vec2(fract(uv.x - uDRect.x)/uDRect.z, (uv.y - uDRect.y)/uDRect.w);
  vec2 e = min(t, 1. - t); float w = smoothstep(0., .12, min(e.x, e.y));
  if (w <= 0.) return base;
  vec4 d = textureGrad(tDetail, t, dx/uDRect.zw, dy/uDRect.zw), b = textureLod(tDetail, t, uDAmt.y + .5);
  w *= smoothstep(.55, .98, d.a)*uDAmt.x;
  float ld = lum(d.rgb)/max(d.a, .02), lb = lum(b.rgb)/max(b.a, .02);
  #ifdef DETAIL_COLOR
    return mix(base, d.rgb/max(d.a, .02), w); // full-colour imagery (Earth): replace the base map
  #else
  float k = clamp(ld/max(lb, .003), .3, 3.);
  return base*mix(1., k, w);
  #endif
}
#endif
#ifdef RING
float ringShadow(vec3 P){
  float dl = dot(uL, uAxis); if (abs(dl) < 1e-3) return 1.;
  float t = -dot(P, uAxis)/dl; if (t <= 0.) return 1.;
  float r = length(P + t*uL), u = (r - uRing.x)/(uRing.y - uRing.x);
  if (u < 0. || u > 1.) return 1.;
  return 1. - textureLod(tRing, vec2(u, .5), 2.).a*.96;
}
#endif
void main(){
  #include <logdepthbuf_fragment>
  #ifdef TERRAIN_HOLE
    if (uHole.z > 0.) { vec2 th = vec2(fract(vUv.x - uHole.x)/uHole.z, (vUv.y - uHole.y)/uHole.w); if (th.x > 0. && th.x < 1. && th.y > 0. && th.y < 1.) discard; }
  #endif
  vec2 dx = dFdx(vUv), dy = dFdy(vUv);
  vec3 N0 = normalize(vNw), V = normalize(uCam - N0);
  #ifdef TERRAIN
    V = normalize(uCam - vPw);
  #endif
  vec3 alb = texture2D(tColor, vUv).rgb, N = N0;
  #ifdef DETAIL
    alb = detailOne(tDetail2, uDRect2, uDAmt2, alb, vUv, dx, dy); // coarse wide window first, the sharp one on top
    alb = detailOne(tDetail, uDRect, uDAmt, alb, vUv, dx, dy);
  #endif
  float liveCov = 0.;
  #ifdef LIVE
    if (uLive > 0.) { // today's satellite image (clouds included); no-data / polar-night pixels are black: keep the base map there
      vec3 lv = texture2D(tLive, vUv).rgb; float ok = smoothstep(.02, .06, max(lv.r, max(lv.g, lv.b)))*uLive*(1. - CLEAR);
      alb = mix(alb, lv, ok); liveCov = smoothstep(.42, .75, dot(lv, vec3(.3,.59,.11)))*ok;
    }
  #endif
  #if defined(NORMALMAP) || defined(BUMP)
    vec3 On = normalize(vNo), T = cross(vec3(0.,1.,0.), On); float tl = length(T); T = tl > 1e-4 ? T/tl : vec3(1.,0.,0.);
    vec3 B = cross(On, T), no = On;
    #ifdef NORMALMAP
      vec3 tn = texture2D(tNormal, vUv).xyz*2. - 1.;
      no = normalize(T*tn.x*uNormScale + B*tn.y*uNormScale + On*tn.z);
    #else
      float hx = lum(texture2D(tColor, vUv + vec2(uTexel.x,0.)).rgb) - lum(texture2D(tColor, vUv - vec2(uTexel.x,0.)).rgb);
      float hy = lum(texture2D(tColor, vUv + vec2(0.,uTexel.y)).rgb) - lum(texture2D(tColor, vUv - vec2(0.,uTexel.y)).rgb);
      no = normalize(On - uBump*(T*hx + B*hy));
    #endif
    N = normalize(vR*no);
  #endif
  #ifdef TERRAIN
    N = normalize(N + normalize(vTn) - N0); // tilt by the terrain slope
  #endif
  float ndlG = dot(N0, uL), ndl = dot(N, uL), mu = max(dot(N0, V), 0.);
  #ifdef AIRLESS
    float ndv = max(dot(N, V), 0.), lsh = ndl > 0. ? 2.*ndl/(ndl + ndv + .03) : 0.;
    float shade = mix(max(ndl, 0.), lsh, .6)*smoothstep(0., .035, ndlG); // Lommel-Seeliger blend, crisp terminator
  #else
    float shade = max((ndl + uWrap)/(1. + uWrap), 0.)*(uWrap > 0. ? 1. : smoothstep(-.03, .1, ndlG));
  #endif
  float sh = occl(N0, uOcc0)*occl(N0, uOcc1);
  #ifdef RING
    sh *= ringShadow(N0);
  #endif
  float cover = 0.;
  #ifdef CLOUDS
    vec3 On2 = normalize(vNo), Lo = normalize(transpose(vR)*uL);
    float b = dot(On2, Lo), h1 = 1. + uCloudH, t = -b + sqrt(max(b*b + h1*h1 - 1., 0.));
    vec2 cu = dirUv(normalize(On2 + t*Lo)); cu.x += uCloudOff;
    sh *= 1. - .72*smoothstep(.12, .85, textureGrad(tCloud, cu, dx, dy).r)*(1. - LIVEAMT)*(1. - CLEAR);   // cloud shadow, parallax along the sun direction
    cover = smoothstep(.12, .85, textureGrad(tCloud, vec2(vUv.x + uCloudOff, vUv.y), dx, dy).r)*(1. - LIVEAMT)*(1. - CLEAR);
  #endif
  cover = max(cover, liveCov);
  vec3 sunT = vec3(1.);
  if (uTau.z > 0.) sunT = exp(-uTau/(max(ndlG, 0.) + .04));   // airmass reddening toward the terminator
  vec3 Ls = uSun*sunT*sh;
  vec3 col = alb*(Ls*shade + uAmb);
  if (uTwi > 0.) col += alb*vec3(.35,.5,1.)*.05*smoothstep(-.25, .08, ndlG)*(1. - shade);   // twilight skylight past the terminator
  #ifdef SPEC
    float wm = texture2D(tSpec, vUv).r;
    vec3 Hh = normalize(uL + V); float nh = max(dot(N, Hh), 0.);
    float sp = pow(max(nh,0.), 600.)*7. + pow(max(nh,0.), 70.)*.12, fr = pow(1. - max(dot(N, V), 0.), 5.);
    col += (Ls*sp + uSun*vec3(.18,.3,.5)*fr*.25*smoothstep(0., .2, ndlG))*wm*(1. - .9*cover)*smoothstep(0., .08, ndlG);
  #endif
  #ifdef NIGHT
    vec3 nl = texture2D(tNight, vUv).rgb;
    col += nl*uNightGain*(1. - smoothstep(-.14, .06, ndlG))*(1. - .85*cover);
  #endif
  col *= (1. - uLimb) + uLimb*pow(max(mu,0.), .55);
  gl_FragColor = vec4(col, 1.);
  ${OUT}
}`;

// Cloud shell: lit white layer with soft alpha, reddened near the terminator.
const CLOUD_F = LOGF + `
uniform sampler2D tCloud; uniform vec3 uL, uSun, uTau, uAmb; uniform vec4 uOcc0, uOcc1; uniform float uSunAng, uClear;
varying vec2 vUv; varying vec3 vNo, vNw;
void main(){
  #include <logdepthbuf_fragment>
  vec3 N = normalize(vNw); float ndl = dot(N, uL);
  float d = texture2D(tCloud, vUv).r, a = smoothstep(.1, .75, d);
  vec3 sunT = exp(-uTau/(max(ndl, 0.) + .04));
  float shade = max((ndl + .08)/1.08, 0.)*smoothstep(-.03, .12, ndl);
  vec3 col = vec3(.93,.94,.96)*(uSun*sunT*shade + uAmb);
  gl_FragColor = vec4(col, a*.92*(1. - uClear));
  ${OUT}
}`;

// Atmosphere shell: Rayleigh + Mie single scattering by ray marching in planet radii; the planet is the unit sphere at the origin.
const ATMO_V = LOGV + `uniform float uRa; varying vec3 vP;
void main(){ vP = position*uRa; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
  #include <logdepthbuf_vertex>
}`;
const ATMO_F = LOGF + `
uniform vec3 uL, uSun, uCam, uBR, uBM; uniform float uRa, uHR, uHM, uG, uGain; varying vec3 vP;
vec2 rs(vec3 o, vec3 d, float r){ float b = dot(o,d), h = b*b - dot(o,o) + r*r; if (h < 0.) return vec2(1e9,-1e9); h = sqrt(max(h,0.)); return vec2(-b-h, -b+h); }
void main(){
  #include <logdepthbuf_fragment>
  vec3 ro = uCam, rd = normalize(vP - uCam);
  vec2 ta = rs(ro, rd, uRa); if (ta.y < 0.) discard;
  float t0 = max(ta.x, 0.), t1 = ta.y;
  vec2 tp = rs(ro, rd, 1.); if (tp.x > 0. && tp.x < t1) t1 = tp.x;
  // seen from inside (low flight) the space-view tuning (thick, bright haze) washes the ground out: thin the haze and brighten
  // the blue sky toward the ground (fi: 0 at the top of the atmosphere, 1 at the surface)
  float fi = clamp((uRa - length(ro))/(uRa - 1.), 0., 1.), kM = mix(1., .12, fi), kR = mix(1., 2.2, fi);
  float dt = (t1 - t0)/10., odR = 0., odM = 0.; vec3 sR = vec3(0.), sM = vec3(0.);
  for (int i = 0; i < 10; i++){
    vec3 p = ro + rd*(t0 + (float(i) + .5)*dt);
    float h = length(p) - 1.; float dR = exp(-h/uHR)*dt, dM = exp(-h/uHM)*dt; odR += dR; odM += dM;
    vec2 tg = rs(p, uL, 1.); if (tg.x > 0. && tg.y > 0.) continue;          // planet shadow
    float ls = rs(p, uL, uRa).y/4., lR = 0., lM = 0.;
    for (int j = 0; j < 4; j++){ float hq = length(p + uL*(float(j) + .5)*ls) - 1.; lR += exp(-hq/uHR)*ls; lM += exp(-hq/uHM)*ls; }
    vec3 att = exp(-(uBR*(odR + lR) + uBM*kM*1.1*(odM + lM)));
    sR += att*dR; sM += att*dM;
  }
  float mu = dot(rd, uL), g2 = uG*uG;
  float pr = .0596831*(1. + mu*mu), pm = .119366*(1. - g2)*(1. + mu*mu)/((2. + g2)*pow(max(1. + g2 - 2.*uG*mu, 1e-4), 1.5));
  vec3 col = uSun*uGain*(sR*uBR*pr*kR + sM*uBM*kM*pm)*3.14159;
  vec3 tr = exp(-(uBR*odR + uBM*kM*1.1*odM));
  gl_FragColor = vec4(col, 1. - dot(tr, vec3(.2,.6,.2)));
  ${OUT}
}`;

// Rings: colour and opacity from the strip texture, planet shadow on the rings, forward scattering when seen from the unlit side.
const RING_V = LOGV + `varying vec3 vL, vW;
void main(){ vL = position; vW = (mat3(modelMatrix)*position)/length(modelMatrix[0].xyz);
  gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);
  #include <logdepthbuf_vertex>
}`;
const RING_F = LOGF + `
uniform sampler2D tRing; uniform vec3 uL, uSun, uAxis, uCam, uAmb; uniform vec2 uRing; uniform float uSunAng;
uniform vec4 uOcc0; varying vec3 vL, vW;
void main(){
  #include <logdepthbuf_fragment>
  float u = (length(vL.xz) - uRing.x)/(uRing.y - uRing.x);
  float lod = max(log2(max(fwidth(u)*8192., 1e-6)), 0.);
  vec4 t = textureLod(tRing, vec2(u, .5), lod); float a = t.a*smoothstep(0., .01, u)*(1. - smoothstep(.985, 1., u));
  if (a < .003) discard;
  vec3 P = vW, V = normalize(uCam - P);
  float b = dot(P, uL), d = sqrt(max(dot(P,P) - b*b, 0.));
  float sh = b < 0. ? smoothstep(1. - .012, 1. + .012, d) : 1.;                      // planet shadow
  bool same = dot(uL, uAxis)*dot(V, uAxis) > 0.;
  float light = same ? .95 : .06 + 1.1*pow(clamp(1. - a, 0., 1.), 3.);                              // unlit side: only thin parts glow
  vec3 col = t.rgb*(uSun*sh*light + uAmb);
  gl_FragColor = vec4(col, a);
  ${OUT}
}`;

// Sun: real photosphere map, limb darkening (stronger in blue), animated granulation, HDR so the post bloom catches it.
const SUN_F = LOGF + `
uniform sampler2D tColor, tLive; uniform float uTime, uGain, uSat, uLive; uniform vec3 uCam, uEarthDir, uAxis;
varying vec2 vUv; varying vec3 vNo, vNw;
float h(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7)))*43758.5453); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f);
  return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x), mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x), f.y),
             mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x), mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x), f.y), f.z); }
void main(){
  #include <logdepthbuf_fragment>
  vec3 N = normalize(vNw), On = normalize(vNo);
  float mu = max(dot(N, normalize(uCam - N)), 0.);
  vec2 uv = vUv + vec2(.0006*uTime, 0.);
  vec3 base = texture2D(tColor, uv).rgb;
  float g1 = n3(On*70. + vec3(0., uTime*.05, 0.)), g2 = n3(On*160. - vec3(uTime*.09, 0., 0.)), g3 = n3(On*340. + uTime*.15);
  float gr = g1*.5 + g2*.33 + g3*.17;
  vec3 col = base*(1. + (gr - .5)*1.1);
  float lm = 1. - mu;
  col *= max(vec3(1.) - vec3(.42,.58,.78)*lm - vec3(.2,.2,.18)*lm*lm, 0.);
  col += vec3(.9,.3,.12)*pow(max(lm, 0.), 7.)*.25;
  if (uLive > 0.) { // live SDO/HMI image (Earth's view, solar north up, disc radius .9424 of the half-width): its sunspots and faculae
    vec3 e = normalize(uEarthDir), nn = normalize(uAxis - e*dot(uAxis, e)), rt = cross(nn, e);
    float me = dot(N, e);
    if (me > 0.) {
      vec2 st = vec2(.5) + .5*.9424*vec2(dot(N, rt), dot(N, nn));
      float ln = lum3(texture2D(tLive, st).rgb), lb = lum3(textureLod(tLive, st, 5.).rgb);
      float k = clamp(ln/max(lb, .02), .15, 1.6);
      col *= mix(1., k, uLive*smoothstep(.15, .45, me));
    }
  }
  col = mix(vec3(lum3(col)), col, uSat);
  gl_FragColor = vec4(col*uGain, 1.);
  ${OUT}
}`.replace('void main(){', 'float lum3(vec3 c){ return dot(c, vec3(.3,.59,.11)); }\nvoid main(){');

/* ---------- helpers ---------- */
let _sph = null; const sphere = () => _sph || (_sph = new THREE.SphereGeometry(1, 256, 128));
const dummy = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); dummy.needsUpdate = true;
const v3 = (a, b, c) => new THREE.Vector3(a, b, c);

// Blob/URL -> THREE.Texture, optionally downscaled to maxW (keeps GPU memory sane for auxiliary layers).
// Decoding and downscaling happen off the main thread (createImageBitmap), and the GPU upload goes through a queue that does at most one
// big texture per frame, so arriving at Earth (five 8K layers) or a NASA photo no longer freezes the frame for hundreds of ms.
const upQ = []; let upBusy = false;
function pumpUploads() {
  if (upBusy) return; upBusy = true;
  // one upload per animation frame; if frames stop (hidden tab, or the XR session owns the loop) a timer drains the queue instead
  const step = () => { clearTimeout(tm); cancelAnimationFrame(raf); const j = upQ.shift(); if (j) { try { j.ren?.initTexture?.(j.t); } catch { /* uploads at first use */ } j.res(); }
    if (upQ.length) { raf = requestAnimationFrame(step); tm = setTimeout(step, 250); } else upBusy = false; };
  let tm = 0, raf = requestAnimationFrame(step); tm = setTimeout(step, 250);
}
const uploadSlot = (ren, t) => new Promise(res => { if (!ren) return res(); upQ.push({ ren, t, res }); pumpUploads(); });
let upRen = null; // set by upgradeBody (any body's renderer: there is one)
async function texFrom(src, { srgb = true, aniso = 4, maxW = 8192, repeat = true } = {}) {
  let t = null;
  try {
    const blob = typeof src === 'string' ? await (await fetch(src)).blob() : src;
    let bmp = await createImageBitmap(blob, { imageOrientation: 'flipY' });
    if (bmp.width > maxW) { const h = Math.round(maxW * bmp.height / bmp.width); bmp.close(); bmp = await createImageBitmap(blob, { imageOrientation: 'flipY', resizeWidth: maxW, resizeHeight: h, resizeQuality: 'high' }); }
    t = new THREE.Texture(bmp); t.flipY = false;
  } catch { // older browsers: decode with an <img>
    const url = typeof src === 'string' ? src : URL.createObjectURL(src), img = new Image();
    img.decoding = 'async'; img.src = url;
    try { await img.decode(); } finally { if (typeof src !== 'string') URL.revokeObjectURL(url); }
    let s = img;
    if (img.naturalWidth > maxW) { const c = document.createElement('canvas'); c.width = maxW; c.height = Math.round(maxW * img.naturalHeight / img.naturalWidth); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); s = c; }
    t = new THREE.Texture(s);
  }
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = aniso; t.needsUpdate = true;
  await uploadSlot(upRen, t);
  return t;
}
const sizeOf = t => [t.image.naturalWidth || t.image.width, t.image.naturalHeight || t.image.height];

function sharedUniforms(cfg, id) {
  return {
    tColor: { value: dummy }, tNight: { value: dummy }, tSpec: { value: dummy }, tNormal: { value: dummy }, tCloud: { value: dummy }, tRing: { value: dummy },
    uL: { value: v3(1, 0, 0) }, uSun: { value: v3(1.3, 1.25, 1.15) }, uAxis: { value: cfg.pole ? poleVec(id) : v3(0, 1, 0) },
    uTau: { value: v3(...(cfg.tau || [0, 0, 0])) }, uAmb: { value: v3(.012, .013, .017) }, uCam: { value: v3(0, 0, 100) },
    uOcc0: { value: new THREE.Vector4(0, 0, 0, 0) }, uOcc1: { value: new THREE.Vector4(0, 0, 0, 0) },
    uRing: { value: new THREE.Vector2(...(cfg.ring || [1, 2])) }, uTexel: { value: new THREE.Vector2(1 / 2048, 1 / 1024) },
    uSunAng: { value: .0047 }, uCloudOff: { value: 0 }, uCloudH: { value: .008 }, uBump: { value: cfg.bump || 0 }, uNormScale: { value: 1 },
    uWrap: { value: cfg.wrap || 0 }, uLimb: { value: cfg.limb || 0 }, uNightGain: { value: 1.5 }, uTwi: { value: cfg.twi ? 1 : 0 },
    tLive: { value: dummy }, uLive: { value: 0 }, uEarthDir: { value: v3(1, 0, 0) },
    tDetail: { value: dummy }, uDRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uDAmt: { value: new THREE.Vector2(0, 0) }, uClear: { value: 0 },
    tDetail2: { value: dummy }, uDRect2: { value: new THREE.Vector4(0, 0, 1, 1) }, uDAmt2: { value: new THREE.Vector2(0, 0) },
    uTime, uGain: { value: 2.1 }, uSat: { value: 1 },
  };
}

/* ---------- main entry ---------- */
const states = new WeakMap();
export function upgradeBody(o, ctx) {
  try {
    const cfg = CFG[o?.id];
    if (!cfg && o?.mesh) { o.realMap = false; o.wake = () => reshape(o); return; }
    if (!cfg || !o.mesh || states.has(o)) return;
    const S = { o, ctx, cfg, U: sharedUniforms(cfg, o.id), tex: {}, hd: {}, drift: 0, phased: false, mats: [] };
    states.set(o, S); reg.set(o.id, o);
    upRen ||= ctx.renderer || null;
    S.maxTex = ctx.renderer?.capabilities?.maxTextureSize || 4096;
    S.q = qualityFor(S.maxTex, 8192);
    S.aniso = ctx.maxAniso || 4;
    // spin axis: put the mesh in a tilt group so the spin about its own Y no longer precesses around the world Y
    if (cfg.pole && !cfg.sun) {
      const tg = new THREE.Group(); tg.quaternion.setFromUnitVectors(v3(0, 1, 0), S.U.uAxis.value); o.g.add(tg); tg.add(o.mesh); o.mesh.rotation.set(0, o.mesh.rotation.y, 0); S.tilt = tg;
    }
    o.onFrame = (dt, oo, c2) => { try { frame(S, dt, c2); } catch (e) { if (!S.warned) { S.warned = 1; console.warn('body frame', o.id, e); } } };
    if (cfg.atmo) addAtmosphere(S);
    // maps (several MB and GPU textures per body) and irregular shapes wait until the body first shows on screen: main.js calls o.wake once.
    // Small bodies with real maps (Vesta, Phoebe) keep their real/irregular shape.
    o.wake = () => { reshape(o); if (!cfg.keep) loadSurface(S).catch(e => console.warn('upgradeBody', o.id, e)); };
  } catch (e) { console.warn('upgradeBody failed, keeping procedural planet', e); }
}

function addAtmosphere(S) {
  const { o, cfg } = S, A = cfg.atmo, U = S.U;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uL: U.uL, uSun: U.uSun, uCam: U.uCam, uRa: { value: 1 + A.top }, uHR: { value: A.hR }, uHM: { value: A.hM }, uG: { value: A.g }, uGain: { value: A.gain },
      uBR: { value: v3(...A.bR) }, uBM: { value: v3(...A.bM) } },
    vertexShader: ATMO_V, fragmentShader: ATMO_F, transparent: true, depthWrite: false, side: THREE.FrontSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const m = new THREE.Mesh(sphere(), mat); m.scale.setScalar(1 + A.top); m.renderOrder = 2; m.frustumCulled = false;
  o.g.add(m); S.shell = m;
  // hide main.js's procedural fresnel atmosphere (an additive ShaderMaterial with a colour uniform 'c')
  for (const c of o.g.children) if (c !== m && c.isMesh && c.material?.isShaderMaterial && c.material.uniforms?.c && !c.userData.deepfieldKeep) c.visible = false;
}

async function loadSurface(S) {
  const { o, cfg, U, ctx } = S, id = o.id;
  if (cfg.sun) {
    const r = await loadMapTier('sun', 'color', 2048); if (!r) return;
    U.tColor.value = S.tex.color = await texFrom(r.blob, { aniso: S.aniso });
    const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: SURF_V, fragmentShader: SUN_F });
    swapMaterial(S, mat); return;
  }
  const names = ['color']; for (const k of ['night', 'clouds', 'normal', 'spec']) if (cfg[k]) names.push(k);
  const got = await Promise.all(names.map(async n => [n, await loadMapTier(id, n, 2048)]));
  const blobs = Object.fromEntries(got); if (!blobs.color) { o.realMap = false; o.hd = 0; return; } // no colour map: main.js builds the procedural one
  const defs = {};
  for (const n of names) {
    if (!blobs[n]) continue;
    S.tex[n] = await texFrom(blobs[n].blob, { srgb: n === 'color' || n === 'night', aniso: S.aniso });
  }
  U.tColor.value = S.tex.color;
  if (S.tex.night) { U.tNight.value = S.tex.night; defs.NIGHT = 1; }
  if (S.tex.spec) { U.tSpec.value = S.tex.spec; defs.SPEC = 1; }
  if (S.tex.normal) { U.tNormal.value = S.tex.normal; defs.NORMALMAP = 1; }
  else if (cfg.bump) defs.BUMP = 1;
  if (S.tex.clouds) { U.tCloud.value = S.tex.clouds; defs.CLOUDS = 1; }
  if (cfg.live) defs.LIVE = 1;
  if (cfg.airless) defs.AIRLESS = 1;
  if (TILE_SRC[id] && typeof document !== 'undefined') { defs.DETAIL = 1; if (TILE_SRC[id].color) defs.DETAIL_COLOR = 1; S.detail = new TileDetail(id, S.aniso); S.detail2 = new TileDetail(id, S.aniso); }
  let ringTex = null;
  if (cfg.ring) {
    const rb = await loadMapTier(id, 'ring', 2048);
    if (rb) { ringTex = await texFrom(rb.blob, { srgb: true, aniso: 1, repeat: false }); ringTex.wrapS = ringTex.wrapT = THREE.ClampToEdgeWrapping; U.tRing.value = ringTex; defs.RING = 1; }
  }
  const [w, h] = sizeOf(S.tex.color); U.uTexel.value.set(1 / w, 1 / h);
  swapMaterial(S, new THREE.ShaderMaterial({ uniforms: U, defines: defs, vertexShader: SURF_V, fragmentShader: SURF_F }));
  if (defs.CLOUDS) addClouds(S);
  if (ringTex) addRings(S, ringTex);
  if (id === 'earth') {
    S.base = S.tex.color;
    o.setLiveMap = async src => {
      try {
        const cur = U.tColor.value;
        if (!src) { if (cur !== S.base) { U.tColor.value = S.base; if (cur !== S.tex.color) cur.dispose(); } S.live = false; return true; }
        const t = await texFrom(src, { aniso: S.aniso, maxW: Math.min(S.maxTex, 4096) });
        U.tColor.value = t; if (cur !== S.base && cur !== S.tex.color) cur.dispose(); S.live = true; return true;
      } catch (e) { console.warn('setLiveMap', e); return false; }
    };
  }
}

function swapMaterial(S, mat) {
  const { o } = S, old = o.mesh.material;
  // main.js's upgrade() later does material.map.dispose()/map = ...: keep a harmless stand-in so it cannot throw on a ShaderMaterial
  mat.map = new THREE.Texture(); mat.userData.deepfieldBody = true;
  o.mesh.material = mat; S.mat = mat;
  try { old?.dispose?.(); } catch { /* ignore */ }
}

function addClouds(S) {
  const { o, U } = S;
  const mat = new THREE.ShaderMaterial({
    uniforms: { tCloud: U.tCloud, uClear: U.uClear, uL: U.uL, uSun: U.uSun, uTau: U.uTau, uAmb: U.uAmb, uOcc0: U.uOcc0, uOcc1: U.uOcc1, uSunAng: U.uSunAng },
    vertexShader: SURF_V, fragmentShader: CLOUD_F, transparent: true, depthWrite: false,
  });
  const m = new THREE.Mesh(sphere(), mat); m.scale.setScalar(1 + U.uCloudH.value); m.renderOrder = 1; (S.tilt || o.g).add(m); S.cloud = m;
  for (const c of o.g.children) if (c !== m && c !== S.tilt && c.isMesh && c.material?.isMeshStandardMaterial && c.material.transparent) c.visible = false; // old cloud shell, if already built
}

function addRings(S, tex) {
  const { o, cfg, U } = S, [a, b] = cfg.ring;
  const geo = new THREE.RingGeometry(a, b, 256, 1); geo.rotateX(-PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { tRing: U.tRing, uL: U.uL, uSun: U.uSun, uAxis: U.uAxis, uCam: U.uCam, uAmb: U.uAmb, uRing: U.uRing, uSunAng: U.uSunAng, uOcc0: U.uOcc0 },
    vertexShader: RING_V, fragmentShader: RING_F, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat); m.renderOrder = 3; m.frustumCulled = false; (S.tilt || o.g).add(m); S.ring = m;
  for (const c of o.g.children) if (c !== m && c !== S.tilt && c.isMesh && c.geometry?.type === 'RingGeometry') c.visible = false; // procedural rings
  o.vr = Math.max(o.vr || 0, o.r * b * 1.02);
}

/* ---------- full-resolution streaming ---------- */
function loadHD(S) {
  if (S.q <= 2048 || S.hdStarted || !S.mat) return;
  S.hdStarted = true;
  const { cfg, o, U } = S, names = ['color']; for (const k of ['night', 'clouds', 'normal', 'spec']) if (S.tex[k]) names.push(k);
  for (const n of names) {
    const q = n === 'color' ? S.q : Math.min(S.q, 4096), cap = n === 'color' ? S.maxTex : Math.min(S.maxTex, 4096);
    const l = MAPS[o.id]?.[n]; if (!l || !(l[4096] || l[8192]) || (l[4096] || l[8192]).startsWith('./')) continue;
    loadMapTier(o.id, n, q).then(async r => {
      if (!r || r.tier <= 2048) return; // HD not available (yet): the 2K copy stays
      const t = await texFrom(r.blob, { srgb: n === 'color' || n === 'night', aniso: S.aniso, maxW: cap });
      const uni = { color: 'tColor', night: 'tNight', clouds: 'tCloud', normal: 'tNormal', spec: 'tSpec' }[n], old = S.tex[n];
      S.tex[n] = t;
      if (n === 'color') { const [w, h] = sizeOf(t); U.uTexel.value.set(1 / w, 1 / h); if (S.live) { S.base = t; old?.dispose(); return; } if (o.setLiveMap) S.base = t; }
      U[uni].value = t; old?.dispose();
    }).catch(() => { /* silently keep 2K */ });
  }
}

/* ---------- per frame ---------- */
const _d = new THREE.Vector3(), _l = new THREE.Vector3(), _q = new THREE.Vector3(), _e0 = new THREE.Vector3(), _e1 = new THREE.Vector3();
function frame(S, dt, c2) {
  const { o, U, cfg } = S, g = o.g, Rw = g.scale.x;
  if (!(Rw > 0) || !c2?.light) return;
  const lp = c2.light.position, gp = g.position, cam = c2.cam.position;
  _l.set(lp.x - gp.x, lp.y - gp.y, lp.z - gp.z); const dl = _l.length(); if (dl < 1e-30) return; _l.multiplyScalar(1 / dl);
  U.uL.value.copy(_l);
  U.uCam.value.set((cam.x - gp.x) / Rw, (cam.y - gp.y) / Rw, (cam.z - gp.z) / Rw);
  const li = c2.light, k = (li.intensity ?? 4.2) / PI; U.uSun.value.set(li.color.r * k, li.color.g * k, li.color.b * k);
  if (c2.D) U.uSunAng.value = Math.min(.05, 7.36e-8 / (dl * c2.D)); // Sun radius in ly over its distance in ly
  liveStep(S, dt, c2);
  if (cfg.sun) { if (S.mat && c2.app_ > 600 && !S.hdStarted && S.q > 2048) { S.hdStarted = true; loadMapTier('sun', 'color', S.q).then(async r => { if (r && r.tier > 2048) { const t = await texFrom(r.blob, { aniso: S.aniso, maxW: S.maxTex }); const old = S.tex.color; S.tex.color = t; U.tColor.value = t; old?.dispose(); } }).catch(() => {}); } return; }
  // eclipses: the two nearest registered bodies within ~100 radii (moons on planets, planets on moons)
  let b0 = null, b1 = null, d0 = 1e30, d1 = 1e30;
  for (const p of reg.values()) {
    if (p === o || !p.g) continue; const R2 = p.g.scale.x; if (!(R2 > 0)) continue;
    const d = p.g.position.distanceTo(gp) / Rw; if (d > 100 || d < 1e-6) continue;
    if (d < d0) { b1 = b0; d1 = d0; b0 = p; d0 = d; } else if (d < d1) { b1 = p; d1 = d; }
  }
  for (const [u, p] of [[U.uOcc0.value, b0], [U.uOcc1.value, b1]]) {
    if (!p) { u.set(0, 0, 0, 0); continue; }
    _q.copy(p.g.position).sub(gp).multiplyScalar(1 / Rw); u.set(_q.x, _q.y, _q.z, p.g.scale.x / Rw);
  }
  if (!spinTo(S, c2.days)) { // no rotation model (or no date): old behaviour
    if (!S.phased && S.tilt) { S.phased = true; setPhase(S, _l); }
    if (o.id === 'moon') lockMoon(S, 'earth'); // tidally locked: near side toward Earth
    else if (S.cfg.lock) lockMoon(S, S.cfg.lock);
  }
  if (S.cloud) {
    S.drift += dt * .004; S.cloud.rotation.y = o.mesh.rotation.y + S.drift; U.uCloudOff.value = -S.drift / (2 * PI);
    if (o.cloud && o.cloud !== S.cloud) o.cloud.visible = false;
  }
  if (S.shell) {
    const A = cfg.atmo, inside = U.uCam.value.length() < 1 + A.top;
    S.shell.visible = (c2.app_ ?? 10) > 1.5 || inside;
    const m = S.shell.material, want = inside ? THREE.BackSide : THREE.FrontSide;
    if (m.side !== want) { m.side = want; m.depthTest = !inside; m.needsUpdate = true; }
  }
  if (c2.app_ > 600) loadHD(S);
  if (S.detail && S.mat) {
    let r = null, clear = 0;
    if (c2.app_ > 60 && S.tex.color) {
      _d.copy(c2.cam.position); o.mesh.worldToLocal(_d); const l = _d.length();
      if (l > 0) {
        _d.multiplyScalar(1 / l);
        // screen px per radian of ground under the camera (not the disc's apparent radius, which stops growing near the surface)
        const alt = Math.max(l - 1, 1e-6), ground = c2.app_ * l / alt;
        clear = Math.min(1, Math.max(0, (.03 - alt) / .022)); // clouds clear between ~190 km and ~50 km up (Earth)
        const uu = ((Math.atan2(_d.z, -_d.x) / (2 * PI)) % 1 + 1) % 1, vv = 1 - Math.acos(Math.max(-1, Math.min(1, _d.y))) / PI;
        r = S.detail.update(uu, vv, ground, sizeOf(S.tex.color)[0]);
        // a second window 5 levels coarser (32x wider) once the sharp one is that deep: fills the view out toward the horizon
        const r2 = Math.log2(PI * 2 * ground / 512) > 8.5 ? S.detail2.update(uu, vv, ground / 32, sizeOf(S.tex.color)[0]) : (S.detail2.update(0, 0, 0, 1), null);
        if (r2) { U.tDetail2.value = r2.tex; U.uDRect2.value.set(...r2.rect); U.uDAmt2.value.set(r2.amt, r2.lod); } else U.uDAmt2.value.x = 0;
        if (TERRAIN_SRC[o.id] && S.mat.isShaderMaterial) { (S.terrain ||= new Terrain(o.id, o.mesh)).update(uu, vv, alt, S.mat); o.groundH = S.terrain.ground; }
      }
    } else { S.detail.update(0, 0, 0, 1); S.detail2.update(0, 0, 0, 1); U.uDAmt2.value.x = 0; if (S.terrain) { S.terrain.update(0, 0, 1, S.mat); o.groundH = 0; } }
    U.uClear.value = clear * clear * (3 - 2 * clear);
    if (r) { U.tDetail.value = r.tex; U.uDRect.value.set(...r.rect); U.uDAmt.value.set(r.amt, r.lod); } else U.uDAmt.value.x = 0;
  }
}

// Longitude of the sub-solar point from the clock so Earth shows the real day/night split on load (spin continues from main.js).
function setPhase(S, L) {
  const { o } = S; if (o.id !== 'earth') return;
  const q = S.tilt.quaternion; _e0.set(-1, 0, 0).applyQuaternion(q); _e1.set(0, 0, 1).applyQuaternion(q);
  const phiL = Math.atan2(L.dot(_e1), L.dot(_e0)), now = new Date(), h = now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600;
  const lon = -(h - 12) * 15, uSS = (lon + 180) / 360;
  o.mesh.rotation.y = phiL - 2 * PI * uSS;
}
function lockMoon(S, to) {
  const e = reg.get(to) || S.ctx.byId?.(to); if (!e?.g || !(e.g.scale.x > 0)) return;
  const q = S.tilt.quaternion; _e0.set(-1, 0, 0).applyQuaternion(q); _e1.set(0, 0, 1).applyQuaternion(q);
  _q.copy(e.g.position).sub(S.o.g.position).normalize();
  S.o.mesh.rotation.y = Math.atan2(_q.dot(_e1), _q.dot(_e0)) - PI; // u = .5 (lon 0) faces Earth
}
