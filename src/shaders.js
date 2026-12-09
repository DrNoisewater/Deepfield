// Custom shaders: stars, atmospheres, the Sun's surface and the final lens grade.
import * as THREE from 'three';

export const uTime = { value: 0 };
const LOGV = '#include <common>\n#include <logdepthbuf_pars_vertex>\n';
const LOGF = '#include <logdepthbuf_pars_fragment>\n';
const OUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

// Point stars: per-star size and colour, soft core + halo, gentle twinkle.
export function starMat(scale, opacity = .9) {
  return new THREE.ShaderMaterial({
    uniforms: { uScale: { value: scale }, uOpacity: { value: opacity }, uTime },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: LOGV + `attribute vec3 acol; attribute float size; uniform float uScale, uTime; varying vec3 vC;
      void main(){ vC = acol*acol; vec4 mv = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv;
        float tw = .82 + .18*sin(uTime*1.7 + position.x*913. + position.z*577.);
        gl_PointSize = size*uScale*(size > 3. ? tw : 1.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: LOGF + `uniform float uOpacity; varying vec3 vC;
      void main(){
        #include <logdepthbuf_fragment>
        vec2 d = gl_PointCoord - .5; float r = length(d)*2.;
        float a = (exp(-r*r*14.) + exp(-r*3.5)*.28)*uOpacity; if (a < .004) discard;
        gl_FragColor = vec4(vC*1.6, a);
        ${OUT}
      }`
  });
}

// Fresnel rim glow for planets with air; lit side only (uLightW: scene-space light position, set each frame by main.js).
export const uLightW = { value: new THREE.Vector3(1e3, 0, 0) };
export function atmoMat(color, power = 2.6, lit = true) {
  return new THREE.ShaderMaterial({
    uniforms: { c: { value: new THREE.Color(color) }, uLightW }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: LOGV + `varying vec3 vN, vV, vNW, vW; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz);
      vNW = normalize(mat3(modelMatrix)*normal); vW = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*mv;
      #include <logdepthbuf_vertex>
    }`,
    fragmentShader: LOGF + `uniform vec3 c, uLightW; varying vec3 vN, vV, vNW, vW; void main(){
      #include <logdepthbuf_fragment>
      float f = pow(clamp(1. - abs(dot(vN, vV)), 0., 1.), ${power.toFixed(1)}), l = ${lit ? 'smoothstep(-.15, .55, dot(vNW, normalize(uLightW - vW)))' : '1.'};
      gl_FragColor = vec4(c*f*l*2., 1.); // additive blending already multiplies by alpha: keep it 1 so the rim is not squared
      ${OUT}
    }`
  });
}

// Boiling solar surface with granulation and limb darkening; bright enough to bloom.
export function sunMat(hot = [1, .8, .4], cool = [1, .32, .04], cells = 5, gain = 3) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime, uHot: { value: new THREE.Vector3(...hot) }, uCool: { value: new THREE.Vector3(...cool) }, uCells: { value: cells }, uGain: { value: gain } },
    vertexShader: LOGV + `varying vec3 vP, vN, vV; void main(){ vP = position; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv;
      #include <logdepthbuf_vertex>
    }`,
    fragmentShader: LOGF + `uniform float uTime, uCells, uGain; uniform vec3 uHot, uCool; varying vec3 vP, vN, vV;
      float h(vec3 p){ p = fract(p*.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y)*p.z); }
      float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x), mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x), f.y),
                   mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x), mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x), f.y), f.z); }
      float fb(vec3 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++){ s += a*n3(p); p *= 2.03; a *= .5; } return s; }
      void main(){
        #include <logdepthbuf_fragment>
        vec3 p = vP*uCells; float t = fb(p + vec3(uTime*.04)); float g = fb(p*4. - uTime*.12);
        float v = clamp(t*.65 + g*.35, 0., 1.); vec3 col = mix(uCool, uHot, v); col = mix(col, vec3(1.,.97,.9), pow(v, 3.)*.8);
        float mu = max(dot(vN, vV), 0.), q = 1. - mu; col *= max(1. - vec3(.52,.70,.90)*q - vec3(.22,.16,.05)*q*q, .02)*1.5; // quadratic limb darkening per channel
        gl_FragColor = vec4(col*uGain, 1.);
        ${OUT}
      }`
  });
}

// Black hole: shadow, photon ring, accretion disk with the far side lensed over the top, Doppler beaming.
// Drawn on a camera-facing quad; uInc is the disk tilt (0 face-on, ~1.5 edge-on).
export function bhMat(inc) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime, uInc: { value: inc } }, transparent: true, depthWrite: false,
    vertexShader: LOGV + `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      #include <logdepthbuf_vertex>
    }`,
    fragmentShader: LOGF + `uniform float uTime, uInc; varying vec2 vUv;
      float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x), mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x), f.y); }
      float disk(float rr, float ang){
        if (rr < .27 || rr > 1.) return 0.;
        float edge = smoothstep(.27,.31,rr)*(1. - smoothstep(.6,1.,rr));
        float sw = ang*3. - uTime*.9/pow(rr,1.5);
        float n = vn(vec2(sw*2., rr*22.))*.6 + vn(vec2(sw*5., rr*55.))*.4;
        return edge*(.3 + .95*n)*(.3/rr);
      }
      void main(){
        #include <logdepthbuf_fragment>
        vec2 p = vUv*2. - 1.; float r = length(p), rs = .19;
        float ci = max(cos(uInc), .06), si = sin(uInc);
        vec2 dq = vec2(p.x, p.y/ci); float dr = length(dq);
        float dop = 1. + .85*clamp(-dq.x/max(dr,.001), -1., 1.)*si;
        float I1 = disk(dr, atan(dq.y, dq.x))*dop;
        float rl = .27 + (r - rs*1.05)*2.6;
        float I2 = disk(rl, atan(p.y, p.x) + 3.14159)*(p.y > 0. ? 1. : .35)*smoothstep(rs*1.02, rs*1.12, r)*(1. - smoothstep(.36, .55, r))*(1. + .6*clamp(-p.x/max(r,.001), -1., 1.))*si;
        float ring = exp(-pow((r - rs*1.06)/.008, 2.))*1.8;
        float I = r < rs ? (p.y < 0. ? I1 : 0.) : I1 + I2 + ring;
        vec3 col = mix(vec3(1.,.5,.16), vec3(1.,.93,.82), clamp(I*.7, 0., 1.))*I*2.4;
        float a = r < rs*.98 ? 1. : clamp(I*1.6, 0., 1.);
        if (a < .003) discard;
        gl_FragColor = vec4(col, a);
        ${OUT}
      }`
  });
}

// Final cinematic pass: subtle chromatic aberration, vignette and film grain.
export const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes; varying vec2 vUv;
    void main(){ vec2 d = vUv - .5; float r2 = dot(d, d);
      vec3 c = vec3(texture2D(tDiffuse, vUv + d*r2*.012).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - d*r2*.012).b);
      c *= mix(.62, 1., smoothstep(.62, .12, r2*1.6));
      float g = fract(sin(dot(floor(vUv*uRes) + fract(uTime)*91., vec2(12.9898, 78.233)))*43758.5453);
      c += (g - .5)*.022;
      gl_FragColor = vec4(c, 1.); }`
};
