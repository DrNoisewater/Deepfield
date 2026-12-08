// Point layer for every exoplanet host star (hi/lo split positions, like starfield.js, so they stay exact when flown to).
// makeHosts({ THREE, dpr }, systems) -> { points, update(F, D, cam, logD), hide(i), count }.  systems: array with .pos (ly, doubles) and .st_teff.
import { bb } from './astro.js';
import { uTime } from './shaders.js';

const LOGV = '#include <common>\n#include <logdepthbuf_pars_vertex>\n';
const LOGF = '#include <logdepthbuf_pars_fragment>\n';
const OUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

export function makeHosts({ THREE, dpr = 1 }, systems) {
  const n = systems.length, hi = new Float32Array(n * 3), lo = new Float32Array(n * 3), col = new Float32Array(n * 3), on = new Float32Array(n).fill(1);
  systems.forEach((s, i) => {
    for (let k = 0; k < 3; k++) { const v = s.pos[k], h = Math.fround(v); hi[i * 3 + k] = h; lo[i * 3 + k] = v - h; }
    const c = bb(s.st_teff || 5000); col[i * 3] = c[0] * .5 + .5; col[i * 3 + 1] = c[1] * .5 + .5; col[i * 3 + 2] = c[2] * .5 + .5;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(hi, 3));
  geo.setAttribute('plo', new THREE.BufferAttribute(lo, 3));
  geo.setAttribute('acol', new THREE.BufferAttribute(col, 3));
  const onA = new THREE.BufferAttribute(on, 1); geo.setAttribute('on', onA);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: dpr }, uOpacity: { value: 1 }, uTime, uEH: { value: new THREE.Vector3() }, uEL: { value: new THREE.Vector3() }, uD: { value: 1 }, uCam: { value: new THREE.Vector3() } },
    transparent: true, depthWrite: false, blending: THREE.NormalBlending, // markers, not light: overlaps must not add up into a glare
    vertexShader: LOGV + `attribute vec3 plo, acol; attribute float on; uniform float uScale, uD; uniform vec3 uEH, uEL, uCam; varying vec3 vC;
      void main(){
        vec3 rel = (position - uEH) + (plo - uEL);
        vC = acol;
        bool hide = on < .5 || length(rel) < .02;
        vec4 mv = viewMatrix*vec4(rel/uD + uCam, 1.);
        gl_Position = hide ? vec4(2.,2.,2.,1.) : projectionMatrix*mv;
        gl_PointSize = 5.*uScale;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: LOGF + `uniform float uOpacity; varying vec3 vC;
      void main(){
        #include <logdepthbuf_fragment>
        float r = length(gl_PointCoord - .5)*2.;
        float ring = smoothstep(.55,.75,r)*smoothstep(1.,.8,r);
        float a = (exp(-r*r*9.)*.7 + ring*.55)*uOpacity; if (a < .01) discard;
        gl_FragColor = vec4(mix(vC, vec3(.5,1.,.83), ring*.6), a);
        ${OUT}
      }`,
  });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false; points.renderOrder = -1;
  const split = v => { const h = Math.fround(v); return [h, v - h]; };
  function update(F, D, cam, logD) {
    const p = cam.position, u = mat.uniforms;
    for (let k = 0; k < 3; k++) { const [h, l] = split(F[k] + p.getComponent(k) * D); u.uEH.value.setComponent(k, h); u.uEL.value.setComponent(k, l); }
    u.uD.value = D; u.uCam.value.copy(p);
    u.uOpacity.value = Math.min(1, Math.max(0, (4.9 - logD) / .9)) * Math.min(1, Math.max(0, logD + 2)) * .9; // hosts lie within a few thousand ly: gone before they shrink to one blob, and hidden at planet scales (clutter)
  }
  return { points, update, count: n, hide(i, off = true) { on[i] = off ? 0 : 1; onA.needsUpdate = true; } };
}
