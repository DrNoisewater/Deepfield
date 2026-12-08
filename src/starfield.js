// Real star catalogue (HYG v4.1) as a fly-through starfield with physical brightness.
// Positions are stored as a hi/lo float32 pair and the eye position is split the same way,
// so (star - eye) is computed without float32 jitter at any zoom.
import { uTime } from './shaders.js';

const LOGV = '#include <common>\n#include <logdepthbuf_pars_vertex>\n';
const LOGF = '#include <logdepthbuf_pars_fragment>\n';
const OUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const split = v => { const h = Math.fround(v); return [h, v - h]; };

export async function makeStarfield({ THREE, dpr = 1 }) {
  const buf = await (await fetch('./data/stars.bin')).arrayBuffer();
  const n = new DataView(buf).getUint32(4, true);
  const f = new Float32Array(buf, 16, n * 4), c16 = new Uint16Array(buf, 16 + n * 16, n);
  const hi = new Float32Array(n * 3), lo = new Float32Array(n * 3), am = new Float32Array(n), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) { const v = f[i * 4 + k], h = Math.fround(v); hi[i * 3 + k] = h; lo[i * 3 + k] = v - h; }
    am[i] = f[i * 4 + 3];
    const c = c16[i]; col[i * 3] = (c >> 11) / 31; col[i * 3 + 1] = ((c >> 5) & 63) / 63; col[i * 3 + 2] = (c & 31) / 31;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(hi, 3));
  geo.setAttribute('plo', new THREE.BufferAttribute(lo, 3));
  geo.setAttribute('absmag', new THREE.BufferAttribute(am, 1));
  geo.setAttribute('acol', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uScale: { value: dpr }, uOpacity: { value: 1 }, uTime,
      uEH: { value: new THREE.Vector3() }, uEL: { value: new THREE.Vector3() }, uD: { value: 1 }, uCam: { value: new THREE.Vector3() },
      uLimit: { value: 7.2 }, // faintest apparent magnitude drawn
    },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: LOGV + `attribute vec3 plo, acol; attribute float absmag; uniform float uScale, uTime, uD, uLimit; uniform vec3 uEH, uEL, uCam;
      varying vec3 vC; varying float vA;
      void main(){
        vec3 rel = (position - uEH) + (plo - uEL);           // star - eye in light-years, no cancellation error
        float dly = length(rel);
        float m = absmag + 5.*log2(max(dly,1e-4)/32.6156)*.30103; // apparent magnitude (10 pc = 32.6156 ly)
        vC = acol*acol;
        bool hide = dly < .01 || m > uLimit;
        vec4 mv = viewMatrix*vec4(rel/uD + uCam, 1.);
        gl_Position = hide ? vec4(2.,2.,2.,1.) : projectionMatrix*mv;
        float flux = pow(10., -.4*(m - 6.5));                // 1 at the naked-eye limit
        gl_PointSize = clamp(1.3 + 1.7*log2(1. + flux*.35)*1., 1.3, 22.)*uScale;
        vA = clamp(.35 + .65*sqrt(flux)*.5, .12, 1.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: LOGF + `uniform float uOpacity; varying vec3 vC; varying float vA;
      void main(){
        #include <logdepthbuf_fragment>
        vec2 d = gl_PointCoord - .5; float r = length(d)*2.;
        float a = (exp(-r*r*14.) + exp(-r*3.5)*.28)*vA*uOpacity; if (a < .004) discard;
        gl_FragColor = vec4(vC*1.6, a);
        ${OUT}
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = -1;

  let named = [];
  try { named = await (await fetch('./data/stars-named.json')).json(); } catch (e) { /* optional */ }

  // F: focus position (ly, doubles); D: view distance (ly); cam: camera (position is the eye in render space).
  // H, th (viewport height, tan half-fov) are accepted for API symmetry; size is in pixels already.
  function update(F, D, cam, H, th) {
    const p = cam.position, u = mat.uniforms;
    // eye (ly) = F + cam.position * D, in doubles, then split hi/lo
    for (let k = 0; k < 3; k++) {
      const [h, l] = split(F[k] + p.getComponent(k) * D);
      u.uEH.value.setComponent(k, h); u.uEL.value.setComponent(k, l);
    }
    u.uD.value = D; u.uCam.value.copy(p);
  }
  return { points, update, named, count: n, material: mat };
}
