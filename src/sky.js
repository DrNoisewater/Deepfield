// Real Milky Way sky panorama shown as the backdrop near the Sun.
// Contract used by main.js: makeSky({ THREE }) -> { mesh, update(logD, cam) }; mesh is added to the scene once. May return null on failure.
//   update(logD, cam): keeps the sphere on the camera, fades it out outside the Milky Way (logD > ~4.5) and dims it so stars stay visible.
// Extras: sky.setMap(blob) swaps the texture (e.g. an HD copy); sky.uniforms.uGain scales brightness.
// Map orientation (checked against the LMC/SMC positions in milkyway-sky.jpg): centre of the image is l=0 b=0, l grows to the LEFT, and the
// image is stored south-up, so with three's flipY: u = .5 - l/2pi, v = .5 - b/pi. Scene frame (src/astro.js): x -> l=0, y -> north pole, -z -> l=90.
import { loadMapTier } from './maps.js';

export function makeSky({ THREE, renderer, mobile } = {}) {
  try {
    const uniforms = { tSky: { value: null }, uFade: { value: 1 }, uGain: { value: 4.5 } };
    const mat = new THREE.ShaderMaterial({
      uniforms, depthTest: false, depthWrite: false, transparent: false, side: THREE.BackSide,
      vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p; }`,
      fragmentShader: `uniform sampler2D tSky; uniform float uFade, uGain; varying vec3 vD;
        void main(){
          vec3 d = normalize(vD);
          float l = atan(-d.z, d.x), b = asin(clamp(d.y, -1., 1.));
          vec2 uv = vec2(.5 - l/6.2831853, .5 - b/3.1415927);
          // derivatives from a seam-free copy of u so mip selection has no line at l = 180
          vec2 uv2 = vec2(fract(uv.x + .5) - .5, uv.y);
          vec2 ax = dFdx(uv), bx = dFdx(uv2), ay = dFdy(uv), by = dFdy(uv2);
          vec2 gx = abs(ax.x) < abs(bx.x) ? ax : bx, gy = abs(ay.x) < abs(by.x) ? ay : by;
          vec3 c = textureGrad(tSky, uv, gx, gy).rgb;
          gl_FragColor = vec4(c*uGain*uFade, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), mat);
    mesh.frustumCulled = false; mesh.renderOrder = -1000; mesh.visible = false;
    const placeholder = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); placeholder.needsUpdate = true;
    uniforms.tSky.value = placeholder;

    async function setMap(blob) {
      const url = URL.createObjectURL(blob), img = new Image(); img.src = url; await img.decode(); URL.revokeObjectURL(url);
      let src = img; const cap = Math.min(renderer?.capabilities?.maxTextureSize || 4096, mobile ? 2048 : 8192);
      if (img.width > cap) { const c = document.createElement('canvas'); c.width = cap; c.height = cap / 2; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); src = c; }
      const t = new THREE.Texture(src); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
      t.anisotropy = renderer?.capabilities?.getMaxAnisotropy?.() || 4; t.needsUpdate = true;
      const old = uniforms.tSky.value; uniforms.tSky.value = t; if (old !== placeholder) old.dispose();
      mesh.visible = true;
    }
    // 2K bundled copy first (fast), HD streamed afterwards; any failure leaves the old starfield backdrop alone
    (async () => {
      try {
        const q = mobile ? 2048 : Math.min(renderer?.capabilities?.maxTextureSize || 4096, 8192);
        const a = await loadMapTier('milkyway', 'color', 2048); if (a) await setMap(a.blob);
        if (q > 2048) { const h = await loadMapTier('milkyway', 'color', q); if (h && h.tier > 2048) await setMap(h.blob); }
      } catch { /* keep whatever is loaded */ }
    })();

    const sky = {
      mesh, uniforms, setMap,
      update(logD, cam) {
        mesh.position.copy(cam.position);
        // full strength inside the Milky Way, gone by logD 5.1; dimmed so the real star points stay readable on top
        const f = Math.min(1, Math.max(0, (5.1 - logD) / .7));
        uniforms.uFade.value = f * f * (3 - 2 * f) * .55;
        mesh.visible = f > 0.002 && uniforms.tSky.value !== placeholder;
      },
    };
    return sky;
  } catch (e) { console.warn('sky disabled', e); return null; }
}
