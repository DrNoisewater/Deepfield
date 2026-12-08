// WebXR mode (Meta Quest 3 in Quest Browser; PC headsets in Chrome/Edge): immersive VR or passthrough, controllers and hands.
// main.js keeps all the camera maths. This module turns headset input into the same knobs (orbit yaw, zoom, free-flight moves,
// select) and places the viewer by offsetting the XR reference space, so cam.position stays the world eye position everywhere.
import * as THREE from 'three';

const PAGES = 'https://drnoisewater.github.io/Deepfield/';
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3();

function canvasTex(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return { c, x: c.getContext('2d'), t };
}
function wrap(x, s, maxW, maxL) {
  const out = []; let line = '';
  for (const w of String(s || '').split(/\s+/)) {
    const t = line ? line + ' ' + w : w;
    if (x.measureText(t).width > maxW && line) { out.push(line); line = w; if (out.length === maxL) break; } else line = t;
  }
  if (line && out.length < maxL) out.push(line);
  if (out.length === maxL && line && out[maxL - 1] !== line) out[maxL - 1] += '…';
  return out;
}

export function makeXR({ ren, scene, cam, app }) {
  const xr = ren.xr; xr.enabled = true; xr.setReferenceSpaceType('local');
  const st = { on: false, ar: false, H: 1800, th: 1, base: null, freeYaw: 0, vig: 0, lastD: 0, pointed: null, snapped: false, q: 1, fov: .6, ema: 0, qT: 0, pl: null };
  const out = { drag: new THREE.Vector3(), scale: 1, L: { x: 0, y: 0 }, R: { x: 0, y: 0 }, btn: {}, boost: false, any: false };
  const prevBtn = {};

  /* ---------- comfort vignette (child of the camera, faded in while moving) ---------- */
  const vg = canvasTex(256, 256);
  { const g = vg.x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.14, 'rgba(0,0,0,0)'); g.addColorStop(.32, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,1)'); vg.x.fillStyle = g; vg.x.fillRect(0, 0, 256, 256); vg.t.needsUpdate = true; }
  const vMat = new THREE.MeshBasicMaterial({ map: vg.t, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false });
  const vMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), vMat); vMesh.position.z = -.25; vMesh.renderOrder = 1000; vMesh.visible = false; vMesh.frustumCulled = false;
  cam.add(vMesh); if (!cam.parent) scene.add(cam);

  /* ---------- wrist panel (left hand) and pointer label ---------- */
  const pn = canvasTex(640, 400);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(.2, .125), new THREE.MeshBasicMaterial({ map: pn.t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  panel.position.set(0, .07, .03); panel.rotation.x = -.9; panel.renderOrder = 1001;
  const lb = canvasTex(512, 96);
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: lb.t, depthTest: false, depthWrite: false, toneMapped: false }));
  label.scale.set(.32, .06, 1); label.renderOrder = 1002; label.visible = false; scene.add(label);
  let panelKey = '', labelKey = '';
  function drawPanel() {
    const s = app.sel, p = st.pointed, key = [s && s.id, p && p.id, app.dbg().free].join('|');
    if (key === panelKey) return; panelKey = key;
    const x = pn.x; x.clearRect(0, 0, 640, 400);
    x.fillStyle = 'rgba(8,7,20,.86)'; x.beginPath(); x.roundRect(4, 4, 632, 392, 26); x.fill(); x.strokeStyle = 'rgba(159,216,255,.45)'; x.lineWidth = 3; x.stroke();
    x.fillStyle = '#9fd8ff'; x.font = '600 22px system-ui,sans-serif'; x.fillText(s ? (s.type || s.kind).toUpperCase() : 'DEEPFIELD VR', 28, 44);
    x.fillStyle = '#fff'; x.font = '700 40px system-ui,sans-serif'; x.fillText(s ? s.name : (app.dbg().free ? 'Free flight' : 'Point at anything'), 28, 92);
    x.fillStyle = '#d8dcf0'; x.font = '22px system-ui,sans-serif';
    wrap(x, s ? s.txt : 'Aim the laser at a planet, star or galaxy and pull the trigger (or pinch) to fly there.', 584, 4).forEach((l, i) => x.fillText(l, 28, 134 + i * 30));
    x.fillStyle = '#ffd27a'; x.font = '600 22px system-ui,sans-serif'; x.fillText(p ? 'Pointing at: ' + p.name : ' ', 28, 272);
    x.fillStyle = '#8f95b8'; x.font = '18px system-ui,sans-serif';
    ['Trigger / pinch: go there   ·   Grip: drag   ·   Both grips: scale', 'Stick: zoom & turn (fly: move)   ·   B / Y: free flight', 'A: tour   ·   X: back to Earth'].forEach((l, i) => x.fillText(l, 28, 314 + i * 26));
    pn.t.needsUpdate = true;
  }
  function drawLabel(o) {
    if (!o) { label.visible = false; return; }
    if (o.id !== labelKey) {
      labelKey = o.id; const x = lb.x; x.clearRect(0, 0, 512, 96); x.font = '600 40px system-ui,sans-serif';
      const w = Math.min(500, x.measureText(o.name).width + 40); x.fillStyle = 'rgba(8,7,20,.8)'; x.beginPath(); x.roundRect(256 - w / 2, 14, w, 66, 33); x.fill();
      x.fillStyle = '#ffd27a'; x.textAlign = 'center'; x.fillText(o.name, 256, 62, 480); x.textAlign = 'left'; lb.t.needsUpdate = true;
    }
    label.visible = true;
  }

  /* ---------- controllers and hands ---------- */
  const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
  const hands = [0, 1].map(i => {
    const h = { i, ctl: xr.getController(i), grip: xr.getControllerGrip(i), hand: xr.getHand(i), src: null, sq: false, pinch: false, t0: 0, p0: new THREE.Vector3(), lp: new THREE.Vector3(), lastP: null, moved: false, has: false };
    h.line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: .75, depthTest: false, toneMapped: false }));
    h.line.scale.z = 6; h.line.renderOrder = 999; h.line.frustumCulled = false; h.ctl.add(h.line);
    h.ctl.addEventListener('connected', e => { h.src = e.data; h.line.visible = e.data.targetRayMode === 'tracked-pointer'; if (e.data.handedness === 'left') h.grip.add(panel); });
    h.ctl.addEventListener('disconnected', () => { h.src = null; h.sq = h.pinch = false; h.lastP = null; if (panel.parent === h.grip) h.grip.remove(panel); });
    h.ctl.addEventListener('selectstart', () => { if (h.src?.hand) { h.pinch = true; h.t0 = performance.now(); h.p0.copy(h.lp); h.moved = false; } });
    h.ctl.addEventListener('selectend', () => { if (h.src?.hand) { h.pinch = false; if (!h.moved && performance.now() - h.t0 < 600) choose(h); } });
    h.ctl.addEventListener('select', () => { if (!h.src?.hand) choose(h); });
    h.ctl.addEventListener('squeezestart', () => { h.sq = true; h.p0.copy(h.lp); h.moved = false; });
    h.ctl.addEventListener('squeezeend', () => { h.sq = false; });
    scene.add(h.ctl, h.grip, h.hand);
    return h;
  });
  let modelsLoaded = false;
  async function loadModels() { // controller meshes come from the WebXR input-profiles CDN; hands use plain spheres (no download)
    if (modelsLoaded) return; modelsLoaded = true;
    try {
      const [{ XRControllerModelFactory }, { XRHandModelFactory }] = await Promise.all([import('three/addons/webxr/XRControllerModelFactory.js'), import('three/addons/webxr/XRHandModelFactory.js')]);
      const cf = new XRControllerModelFactory(), hf = new XRHandModelFactory();
      for (const h of hands) { h.grip.add(cf.createControllerModel(h.grip)); h.hand.add(hf.createHandModel(h.hand, 'spheres')); }
    } catch (e) { console.warn('XR models unavailable', e); }
  }

  /* ---------- pointing: the object nearest the laser, allowing for its angular size ---------- */
  function pickRay(h, D) {
    h.ctl.getWorldPosition(v1); dir.set(0, 0, -1).transformDirection(h.ctl.matrixWorld);
    let best = null, bs = .03;
    for (const o of app.objs) {
      if (o.kind === 'region' || !o.fx.visible || !o.rp) continue;
      v2.set(o.rp[0] - v1.x, o.rp[1] - v1.y, o.rp[2] - v1.z); const d = v2.length(); if (d < 1e-9) continue;
      const ang = Math.acos(Math.min(1, v2.dot(dir) / d)), s = ang - Math.atan2(o.r / D, d) * .9;
      if (s < bs) { bs = s; best = o; }
    }
    return best;
  }
  function choose(h) { const o = h.src?.hand || h === aim() ? st.pointed || pickRay(h, st.D || 1) : pickRay(h, st.D || 1); if (o) app.vrSelect(o); }
  const aim = () => hands.find(x => x.src && x.src.handedness === 'right' && !x.src.hand) || hands.find(x => x.src && !x.src.hand) || hands.find(x => x.src);

  /* ---------- per-frame input ---------- */
  function update(dt, D) {
    st.D = D; out.drag.set(0, 0, 0); out.scale = 1; out.L.x = out.L.y = out.R.x = out.R.y = 0; out.btn = {}; out.boost = false;
    const frame = xr.getFrame();
    cam.matrixWorld.extractBasis(right, v1, v2); right.y = 0; right.normalize();
    for (const h of hands) {
      h.has = false; if (!h.src || !frame || !st.base) continue;
      const sp = h.src.gripSpace || h.src.targetRaySpace, pose = sp && frame.getPose(sp, st.base);
      if (pose) { const p = pose.transform.position; h.lp.set(p.x, p.y, p.z); h.has = true; }
      const gp = h.src.gamepad; if (!gp) continue;
      const dz = a => Math.abs(a) < .15 ? 0 : a, ax = gp.axes.length >= 4 ? [gp.axes[2], gp.axes[3]] : [gp.axes[0] || 0, gp.axes[1] || 0];
      const S = h.src.handedness === 'left' ? out.L : out.R; S.x = dz(ax[0]); S.y = dz(ax[1]);
      const side = h.src.handedness === 'left' ? 'L' : 'R';
      [[3, 'S'], [4, 'A'], [5, 'B']].forEach(([b, n]) => { const k = side + n, p = !!gp.buttons[b]?.pressed; if (p && !prevBtn[k]) out.btn[k] = true; prevBtn[k] = p; });
      if (prevBtn.RS || prevBtn.LS) out.boost = true;
    }
    const g = hands.filter(h => h.has && (h.sq || h.pinch));
    for (const h of hands) if (!g.includes(h)) h.lastP = null;
    if (g.length === 2) {
      const d = g[0].lp.distanceTo(g[1].lp); if (st.lastD) out.scale = d / st.lastD; st.lastD = d;
      for (const h of g) { if (h.lp.distanceTo(h.p0) > .03) h.moved = true; h.lastP = null; }
    } else {
      st.lastD = 0;
      if (g.length === 1) {
        const h = g[0];
        if (h.lastP) out.drag.subVectors(h.lp, h.lastP).applyAxisAngle(THREE.Object3D.DEFAULT_UP, st.rigYaw || 0);
        (h.lastP ||= new THREE.Vector3()).copy(h.lp); if (h.lp.distanceTo(h.p0) > .03) h.moved = true;
      }
    }
    out.dragX = out.drag.dot(right);
    // the hand that aims: its laser turns gold over a target, and the target's name floats at the end of the beam
    const a = aim(); st.pointed = a && a.has ? pickRay(a, D) : null;
    for (const h of hands) h.line.material.color.set(h === a && st.pointed ? 0xffd27a : 0x9fd8ff);
    if (st.pointed && a) { a.ctl.getWorldPosition(v1); dir.set(0, 0, -1).transformDirection(a.ctl.matrixWorld); label.position.copy(v1).addScaledVector(dir, 1.4); }
    drawLabel(st.pointed); drawPanel();
    // vignette: stick motion and drag speed
    const mv = Math.max(Math.hypot(out.L.x, out.L.y), Math.hypot(out.R.x, out.R.y), out.drag.length() / Math.max(dt, 1e-3) * 1.5, Math.abs(Math.log(out.scale)) / Math.max(dt, 1e-3));
    st.vig += (Math.min(1, mv) * .85 - st.vig) * Math.min(1, dt * 8); vMat.opacity = st.vig; vMesh.visible = st.vig > .01;
    const bl = xr.getBaseLayer(); st.H = (bl && (bl.textureHeight || bl.framebufferHeight)) || 1800; // projection layers expose textureHeight
    // simple dynamic quality: if the frame time stays over ~13 ms (below ~75 Hz) for 2 s, first raise foveation, then thin the star field
    if (dt > 0 && dt < .25) { st.ema += (dt - st.ema) * .05; st.qT += dt; if (st.qT > 2) { st.qT = 0; if (st.ema > .0135) { if (st.fov < 1) { st.fov = Math.min(1, st.fov + .2); xr.setFoveation?.(st.fov); } else st.q = Math.max(.5, st.q - .1); } } } st.th = 1 / (cam.projectionMatrix.elements[5] || 1);
    out.any = !!(out.drag.lengthSq() || out.scale !== 1 || out.L.x || out.L.y || out.R.x || out.R.y || Object.keys(out.btn).length);
    return out;
  }
  // snap turn (free flight): flick the right stick sideways for 30°
  function snap(x) { if (Math.abs(x) > .7) { if (!st.snapped) { st.freeYaw -= Math.sign(x) * Math.PI / 6; st.snapped = true; } } else if (Math.abs(x) < .3) st.snapped = false; }
  // put the viewer's reference-space origin at (px,py,pz), turned by yaw about +Y: offset = inverse of that rig transform
  function place(px, py, pz, yaw) {
    if (!st.base || typeof XRRigidTransform === 'undefined') return; st.rigYaw = yaw;
    const c = Math.cos(-yaw), s = Math.sin(-yaw), x = -(c * px + s * pz), z = -(-s * px + c * pz), l = st.pl;
    if (l && l.b === st.base && Math.abs(l.x - x) + Math.abs(l.y - py) + Math.abs(l.z - z) + Math.abs(l.yaw - yaw) < 1e-5) return; // rig unchanged: keep the current offset space
    st.pl = { b: st.base, x, y: py, z, yaw };
    xr.setReferenceSpace(st.base.getOffsetReferenceSpace(new XRRigidTransform({ x, y: -py, z, w: 1 }, { x: 0, y: Math.sin(-yaw / 2), z: 0, w: Math.cos(-yaw / 2) })));
  }

  /* ---------- sessions ---------- */
  xr.addEventListener('sessionstart', () => {
    xr.setReferenceSpace(null); st.base = xr.getReferenceSpace(); st.pl = null; st.q = 1; st.ema = st.qT = 0; st.fov = .6; xr.setFoveation?.(st.fov); st.on = true; st.ar = xr.getSession()?.environmentBlendMode === 'alpha-blend' || mode === 'immersive-ar';
    if (st.ar) ren.setClearAlpha(0);
    xr.getSession()?.updateTargetFrameRate?.(90).catch(() => {});
    document.body.classList.add('xr'); panelKey = ''; loadModels(); app.onXR?.(true);
  });
  xr.addEventListener('sessionend', () => {
    st.on = false; st.ar = false; st.base = null; ren.setClearAlpha(1); vMesh.visible = false; label.visible = false;
    document.body.classList.remove('xr'); app.onXR?.(false);
  });
  let mode = 'immersive-vr';
  async function enter(m) {
    if (st.on) { xr.getSession()?.end(); return; }
    mode = m;
    try {
      const s = await navigator.xr.requestSession(m, { optionalFeatures: ['local-floor', 'hand-tracking', 'layers'] });
      await xr.setSession(s);
    } catch (e) { console.warn('XR session failed', e); alert('Could not start ' + (m === 'immersive-ar' ? 'passthrough' : 'VR') + ': ' + (e.message || e)); }
  }
  // buttons: shown only where a headset session is possible; in the desktop app, offer the browser version instead
  (async () => {
    const bar = document.querySelector('#apod'); if (!bar) return;
    const mk = (txt, title, f) => { const b = document.createElement('button'); b.className = 'btn'; b.textContent = txt; b.title = title; b.onclick = f; bar.after(b); return b; };
    if (/Electron/.test(navigator.userAgent)) { mk('VR', 'Open the browser version for VR headsets', () => window.open(PAGES, '_blank')); return; }
    if (!navigator.xr) return;
    const [vr, ar] = await Promise.all(['immersive-vr', 'immersive-ar'].map(m => navigator.xr.isSessionSupported(m).catch(() => false)));
    if (ar) mk('Passthrough', 'Mixed reality: the universe in your room', () => enter('immersive-ar'));
    if (vr) mk('VR', 'Enter VR (Quest 3 or a PC headset)', () => enter('immersive-vr'));
  })();

  return { st, update, place, snap, get on() { return st.on; }, get ar() { return st.ar; } };
}
