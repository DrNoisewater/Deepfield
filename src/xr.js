// WebXR mode (Meta Quest 3 in Quest Browser; PC headsets in Chrome/Edge): immersive VR or passthrough, controllers and hands.
// main.js keeps all the camera maths. This module turns headset input into the same knobs (orbit yaw, zoom, free-flight moves,
// select) and places the viewer by offsetting the XR reference space, so cam.position stays the world eye position everywhere.
import * as THREE from 'three';

const PAGES = 'https://drnoisewater.github.io/Deepfield/';
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3();
const ev = new THREE.Vector3(), bk = new THREE.Vector3(), upv = new THREE.Vector3(), rtv = new THREE.Vector3(), w1 = new THREE.Vector3(), pp = new THREE.Vector3();
const po = new THREE.Vector3(), pd = new THREE.Vector3(), pnv = new THREE.Vector3(), pv = new THREE.Vector3(), hit = { u: 0, v: 0 };
const QUICK = ['sun', 'earth', 'moon', 'mars', 'jupiter', 'saturn', 'orion', 'crab', 'milkyway', 'andromeda'], SHORT = { milkyway: 'Milky Way', andromeda: 'Andromeda', orion: 'Orion', crab: 'Crab' };
const KL = ['LS', 'LA', 'LB'], KR = ['RS', 'RA', 'RB'], LN = 12, LAB = .0314; // LAB: label height in radians (1.8 deg)
const dz = a => Math.abs(a) < .15 ? 0 : a;
const mctx = document.createElement('canvas').getContext('2d');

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
  const st = { on: false, ar: false, H: 1800, th: 1, base: null, freeYaw: 0, vig: 0, lastD: 0, pointed: null, a: null, ph: 0, lt: 0, D: 1, snapped: false, q: 1, fov: .6, ema: 0, qT: 0, pl: null };
  const out = { drag: new THREE.Vector3(), scale: 1, L: { x: 0, y: 0 }, R: { x: 0, y: 0 }, btn: { RS: false, RA: false, RB: false, LS: false, LA: false, LB: false }, boost: false, any: false };
  const prevBtn = {}, gA = []; let yT = 0, yDone = false;

  /* ---------- comfort vignette (child of the camera, faded in while moving) ---------- */
  const vg = canvasTex(256, 256);
  { const g = vg.x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.14, 'rgba(0,0,0,0)'); g.addColorStop(.32, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,1)'); vg.x.fillStyle = g; vg.x.fillRect(0, 0, 256, 256); vg.t.needsUpdate = true; }
  const vMat = new THREE.MeshBasicMaterial({ map: vg.t, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false });
  const vMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), vMat); vMesh.position.z = -.25; vMesh.renderOrder = 1000; vMesh.visible = false; vMesh.frustumCulled = false;
  cam.add(vMesh); if (!cam.parent) scene.add(cam);

  /* ---------- wrist panel (left hand, billboarded above the wrist/controller) and pointer label ---------- */
  const PW = .26, PH = .1625, pn = canvasTex(640, 400);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), new THREE.MeshBasicMaterial({ map: pn.t, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }));
  panel.renderOrder = 1001; panel.visible = false; scene.add(panel);
  const lb = canvasTex(512, 96);
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: lb.t, depthTest: false, depthWrite: false, toneMapped: false }));
  label.scale.set(.32, .06, 1); label.renderOrder = 1002; label.visible = false; scene.add(label);
  let panelKey = '', labelKey = '';
  function drawPanel() {
    const s = app.sel, p = st.pointed, key = [s && s.id, p && p.id, app.isFree?.(), st.ph].join('|');
    if (key === panelKey) return; panelKey = key;
    const x = pn.x; x.clearRect(0, 0, 640, 400);
    x.fillStyle = 'rgba(8,7,20,.88)'; x.beginPath(); x.roundRect(4, 4, 632, 392, 26); x.fill(); x.strokeStyle = 'rgba(159,216,255,.45)'; x.lineWidth = 3; x.stroke();
    x.fillStyle = '#9fd8ff'; x.font = '600 22px system-ui,sans-serif'; x.fillText(s ? (s.type || s.kind).toUpperCase() : 'DEEPFIELD VR', 28, 40);
    x.fillStyle = '#fff'; x.font = '700 40px system-ui,sans-serif'; x.fillText(s ? s.name : (app.isFree?.() ? 'Free flight' : 'Point at anything'), 28, 86);
    x.fillStyle = '#d8dcf0'; x.font = '22px system-ui,sans-serif';
    wrap(x, s ? s.txt : 'Aim the laser at a planet, star or galaxy and pull the trigger (or pinch) to fly there.', 584, 3).forEach((l, i) => x.fillText(l, 28, 124 + i * 28));
    x.fillStyle = '#ffd27a'; x.font = '600 22px system-ui,sans-serif'; x.fillText(p ? 'Pointing at: ' + p.name : ' ', 28, 240);
    x.fillStyle = '#9aa0c4'; x.font = '19px system-ui,sans-serif';
    ['Trigger/pinch: go  ·  Grip: drag  ·  2 grips: scale', 'Stick: zoom/turn  ·  B/Y: fly  ·  A: tour  ·  X: Earth'].forEach((l, i) => x.fillText(l, 28, 276 + i * 26));
    x.fillStyle = st.ph ? 'rgba(255,210,122,.45)' : 'rgba(159,216,255,.16)'; x.beginPath(); x.roundRect(24, 336, 592, 48, 14); x.fill(); x.strokeStyle = 'rgba(159,216,255,.6)'; x.lineWidth = 2; x.stroke();
    x.fillStyle = '#fff'; x.font = '600 22px system-ui,sans-serif'; x.textAlign = 'center'; x.fillText('SEARCH  ·  hold Y, or point here + pinch', 320, 368); x.textAlign = 'left';
    pn.t.needsUpdate = true;
  }
  // panel hovers above the left wrist (hand tracking) or controller, always facing the head; fades when you are not looking at it
  function placePanel(dt) {
    let L = null; for (let i = 0; i < 2; i++) if (hands[i].src && hands[i].src.handedness === 'left') L = hands[i];
    let tgt = 0;
    if (L && L.has && !menu.open) {
      const wj = L.src.hand && L.hand.joints && L.hand.joints.wrist;
      if (wj && wj.visible) wj.getWorldPosition(pp); else L.grip.getWorldPosition(pp);
      w1.subVectors(ev, pp).normalize(); pp.y += .13; pp.addScaledVector(w1, .04);
      panel.position.copy(pp); panel.lookAt(ev); panel.updateMatrixWorld();
      w1.subVectors(pp, ev).normalize(); tgt = Math.max(0, Math.min(1, (-w1.dot(bk) - .55) / .2));
    }
    const m = panel.material; m.opacity += (tgt - m.opacity) * Math.min(1, dt * 10); panel.visible = m.opacity > .02;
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
    h.ctl.addEventListener('connected', e => { h.src = e.data; h.line.visible = e.data.targetRayMode === 'tracked-pointer'; });
    h.ctl.addEventListener('disconnected', () => { h.src = null; h.sq = h.pinch = false; h.lastP = null; });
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
  function choose(h) {
    if (menu.open) { menuClick(h); return; }
    if (panel.visible && hitPlane(panel, PW, PH, 640, 400, h)) { if (hit.v > 330) { openMenu(); buzz(h); } return; } // aiming at the wrist panel never selects objects behind it
    const o = pickRay(h, st.D || 1); if (o) { app.vrSelect(o); buzz(h); }
  }
  function aim() { // right controller, else any controller, else right hand, else any
    for (let p = 0; p < 4; p++) for (let i = 0; i < 2; i++) { const h = hands[i], s = h.src; if (s && (p < 2 ? !s.hand : true) && (p % 2 ? true : s.handedness === 'right')) return h; }
    return null;
  }
  const buzz = h => { try { h.src?.gamepad?.hapticActuators?.[0]?.pulse?.(.35, 25); } catch (e) { /* no haptics */ } };

  /* ---------- floating name labels: pooled sprites, set refreshed at 5 Hz, constant ~1.8 deg height ---------- */
  const SL = [], lcache = new Map(), cand = new Array(24), cs = new Float64Array(24), cx = new Float64Array(24), cy = new Float64Array(24), acc = new Array(LN), ax = new Float64Array(LN), ay = new Float64Array(LN), aw = new Float64Array(LN); let cn = 0;
  for (let i = 0; i < LN + 2; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 }));
    sp.renderOrder = 1002; sp.visible = false; sp.frustumCulled = false; scene.add(sp); SL.push({ sp, o: null, key: '', a: 0, want: false, asp: 4, sel: false });
  }
  function labelTex(o, isS, k) {
    let e = lcache.get(k); if (e) return e;
    if (lcache.size > 100) for (const [k2, e2] of lcache) { if (!SL.some(s => s.key === k2)) { e2.t.dispose(); lcache.delete(k2); } }
    const f = '600 34px system-ui,sans-serif'; mctx.font = f;
    const c = document.createElement('canvas'), tw = Math.min(440, Math.ceil(mctx.measureText(o.name).width)); c.width = tw + 40; c.height = 60;
    const x = c.getContext('2d'); x.font = f; x.fillStyle = isS ? 'rgba(40,30,8,.85)' : 'rgba(8,7,20,.72)'; x.beginPath(); x.roundRect(2, 2, c.width - 4, 56, 28); x.fill();
    x.strokeStyle = isS ? 'rgba(255,210,122,.9)' : 'rgba(159,216,255,.35)'; x.lineWidth = 2; x.stroke();
    x.fillStyle = isS ? '#ffd27a' : '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(o.name, c.width / 2, 31, 440);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    e = { t, asp: c.width / c.height }; lcache.set(k, e); return e;
  }
  function setLabel(s, o, isS) {
    const k = o.id + (isS ? '*' : ''); if (s.key === k) return; s.key = k;
    const e = labelTex(o, isS, k), m = s.sp.material, fresh = !m.map; m.map = e.t; if (fresh) m.needsUpdate = true; s.asp = e.asp; s.sel = isS;
  }
  function pushCand(o, sc, tx, ty) { // bounded insertion sort: keep the best 24
    if (cn === 24 && sc <= cs[23]) return; let i = cn < 24 ? cn++ : 23;
    while (i > 0 && cs[i - 1] < sc) { cand[i] = cand[i - 1]; cs[i] = cs[i - 1]; cx[i] = cx[i - 1]; cy[i] = cy[i - 1]; i--; }
    cand[i] = o; cs[i] = sc; cx[i] = tx; cy[i] = ty;
  }
  function refreshLabels() {
    for (let i = 0; i < SL.length; i++) SL[i].want = false;
    if (menu.open || !st.on) return;
    cam.matrixWorld.extractBasis(rtv, upv, bk); ev.setFromMatrixPosition(cam.matrixWorld);
    const D = st.D || 1, sel = app.sel, objs = app.objs; cn = 0;
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i], isS = o === sel;
      if (!o.rp || !o.fx.visible || o === st.pointed || !o.name || (o.kind === 'region' && !isS) || !(isS || o.pri >= 3 || o.app >= 4)) continue; // pointed object has the beam label
      w1.set(o.rp[0] - ev.x, o.rp[1] - ev.y, o.rp[2] - ev.z); const d = w1.length(); if (d < 1e-6) continue;
      const fz = -w1.dot(bk) / d; if (fz < .45) continue;
      pushCand(o, isS ? 1e6 : (o.pri || 1) * 3 + Math.log2(1 + (o.app || 0)), w1.dot(rtv) / d / fz, w1.dot(upv) / d / fz + Math.min(.25, o.r / D / d) + .04);
    }
    let na = 0;
    for (let i = 0; i < cn && na < LN; i++) { // greedy overlap avoidance in view-plane tangent coordinates
      const w = (cand[i].name.length * .55 + 1.4) * LAB; let ok = true;
      for (let j = 0; j < na; j++) if (Math.abs(cx[i] - ax[j]) < (w + aw[j]) * .55 && Math.abs(cy[i] - ay[j]) < LAB * 1.4) { ok = false; break; }
      if (ok) { ax[na] = cx[i]; ay[na] = cy[i]; aw[na] = w; acc[na++] = cand[i]; }
    }
    for (let i = 0; i < na; i++) {
      const o = acc[i]; let s = null;
      for (let j = 0; j < SL.length; j++) if (SL[j].o === o) { s = SL[j]; break; }
      if (!s) { for (let j = 0; j < SL.length; j++) if (!SL[j].want && SL[j].a < .02) { s = SL[j]; break; } if (!s) continue; s.o = o; s.a = 0; }
      s.want = true; setLabel(s, o, o === sel);
    }
  }
  function stepLabels(dt) {
    ev.setFromMatrixPosition(cam.matrixWorld); const D = st.D || 1;
    for (let i = 0; i < SL.length; i++) {
      const s = SL[i], sp = s.sp, o = s.o;
      s.a = Math.max(0, Math.min(1, s.a + (s.want ? 1 : -1) * dt * 4));
      if (!o || !o.rp || (s.a <= 0 && !s.want)) { sp.visible = false; continue; }
      w1.set(o.rp[0] - ev.x, o.rp[1] - ev.y, o.rp[2] - ev.z); const d = w1.length(); if (d < 1e-6) { sp.visible = false; continue; }
      w1.multiplyScalar(1 / d); w1.y += Math.min(.25, o.r / D / d) + .04; w1.normalize(); // sit just above the object
      const L = Math.min(d, 3.5), H = L * LAB * (s.sel ? 1.1 : 1);
      sp.position.copy(ev).addScaledVector(w1, L); sp.scale.set(H * s.asp, H, 1); sp.material.opacity = s.a * (s.sel ? 1 : .85); sp.visible = true;
    }
  }

  /* ---------- in-VR search menu: plane panel, laser hit-test -> canvas pixel -> button ---------- */
  const MW = 1, MH = .703, mn = canvasTex(1024, 720), mp = new THREE.Mesh(new THREE.PlaneGeometry(MW, MH), new THREE.MeshBasicMaterial({ map: mn.t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  mp.renderOrder = 1003; mp.visible = false; scene.add(mp);
  const menu = { open: false, q: '', res: [], rs: [], quick: [], hov: -1, ver: 0, dv: -1, dh: -2 }, MB = [], lnc = new WeakMap();
  const addB = (x, y, w, h, t, l, i = 0) => MB.push({ x, y, w, h, t, l, i });
  for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) addB(20 + c * 494, 156 + r * 62, 490, 54, 'r', '', r * 2 + c);
  for (let i = 0; i < 10; i++) addB(22 + i * 98, 368, 94, 50, 'q', '', i);
  ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'].forEach((row, r) => { for (let i = 0; i < row.length; i++) addB(22 + [0, 0, 49, 98][r] + i * 98, 440 + r * 54, 90, 46, 'k', row[i]); });
  addB(784, 602, 212, 46, 'bs', 'Del'); addB(22, 656, 600, 46, 'sp', 'space'); addB(630, 656, 190, 46, 'clr', 'clear'); addB(828, 656, 174, 46, 'x', 'Close');
  function btnAt(u, v) { for (let i = 0; i < MB.length; i++) { const b = MB[i]; if (u >= b.x && u <= b.x + b.w && v >= b.y && v <= b.y + b.h) return i; } return -1; }
  // ray (hand's controller) vs the quad of a mesh: returns distance (0 = miss) and canvas pixel in hit.u/hit.v
  function hitPlane(mesh, w, h, cw, ch, hd) {
    if (!hd.src) return 0; hd.ctl.updateWorldMatrix(true, false); po.setFromMatrixPosition(hd.ctl.matrixWorld); pd.set(0, 0, -1).transformDirection(hd.ctl.matrixWorld);
    const e = mesh.matrixWorld.elements; pnv.set(e[8], e[9], e[10]).normalize(); const den = pd.dot(pnv); if (Math.abs(den) < 1e-4) return 0;
    const t = pv.set(e[12], e[13], e[14]).sub(po).dot(pnv) / den; if (t <= 0 || t > 10) return 0;
    pv.copy(po).addScaledVector(pd, t); mesh.worldToLocal(pv);
    const u = (pv.x / w + .5) * cw, v = (.5 - pv.y / h) * ch; if (u < 0 || v < 0 || u > cw || v > ch) return 0;
    hit.u = u; hit.v = v; return t;
  }
  function placeMenu() {
    cam.matrixWorld.extractBasis(rtv, upv, bk); ev.setFromMatrixPosition(cam.matrixWorld);
    w1.set(-bk.x, 0, -bk.z); if (w1.lengthSq() < 1e-4) w1.set(0, 0, -1); w1.normalize();
    mp.position.copy(ev).addScaledVector(w1, .95); mp.position.y = ev.y - .05; mp.lookAt(ev); mp.updateMatrixWorld(true);
  }
  function openMenu() {
    if (menu.open || !st.on) return;
    menu.open = true; menu.q = ''; menu.res.length = menu.rs.length = 0; menu.hov = -1; menu.ver++; menu.quick = QUICK.map(id => app.byId(id)).filter(Boolean);
    placeMenu(); mp.visible = true; panelKey = '';
  }
  function closeMenu() { menu.open = false; mp.visible = false; menu.hov = -1; for (const h of hands) h.line.scale.z = 6; }
  const norm = o => { let n = lnc.get(o); if (n === undefined) { n = String(o.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); lnc.set(o, n); } return n; };
  function search() { // substring match on name; prefix and word-prefix beat the middle; ties go to higher priority; top 6
    const q = menu.q.trim().toLowerCase(), R = menu.res, S = menu.rs; R.length = S.length = 0; if (!q) return;
    for (const o of app.objs) {
      const n = norm(o), i = n.indexOf(q); if (i < 0) continue;
      const sc = (i === 0 ? 30 : n[i - 1] === ' ' ? 20 : 10) + (o.pri || 1) * 2 - n.length * .02; let j = R.length;
      if (j === 6) { if (sc <= S[5]) continue; j = 5; } else { R.push(o); S.push(sc); }
      while (j > 0 && S[j - 1] < sc) { R[j] = R[j - 1]; S[j] = S[j - 1]; j--; } R[j] = o; S[j] = sc;
    }
  }
  function menuClick(h) {
    if (!hitPlane(mp, MW, MH, 1024, 720, h)) return; const i = btnAt(hit.u, hit.v); if (i < 0) return; const b = MB[i]; let o = null;
    if (b.t === 'k') { if (menu.q.length < 24) menu.q += b.l; } else if (b.t === 'sp') { if (menu.q && menu.q.length < 24) menu.q += ' '; }
    else if (b.t === 'bs') menu.q = menu.q.slice(0, -1); else if (b.t === 'clr') menu.q = ''; else if (b.t === 'x') { closeMenu(); buzz(h); return; }
    else o = (b.t === 'r' ? menu.res : menu.quick)[b.i];
    buzz(h); if (o) { app.vrSelect(o); closeMenu(); return; }
    if (b.t !== 'r' && b.t !== 'q') { search(); menu.ver++; }
  }
  function drawMenu() {
    if (menu.dv === menu.ver && menu.dh === menu.hov) return; menu.dv = menu.ver; menu.dh = menu.hov;
    const x = mn.x; x.clearRect(0, 0, 1024, 720); x.textBaseline = 'middle';
    x.fillStyle = 'rgba(8,7,20,.94)'; x.beginPath(); x.roundRect(4, 4, 1016, 712, 30); x.fill(); x.strokeStyle = 'rgba(159,216,255,.5)'; x.lineWidth = 3; x.stroke();
    x.fillStyle = '#9fd8ff'; x.font = '700 32px system-ui,sans-serif'; x.textAlign = 'left'; x.fillText('Search Deepfield', 28, 42);
    x.fillStyle = '#8f95b8'; x.font = '18px system-ui,sans-serif'; x.textAlign = 'right'; x.fillText('aim the laser, trigger / pinch to press  ·  hold Y to close', 1000, 42);
    x.fillStyle = 'rgba(255,255,255,.09)'; x.beginPath(); x.roundRect(20, 80, 984, 62, 14); x.fill();
    x.textAlign = 'left'; x.font = '600 34px system-ui,sans-serif'; x.fillStyle = menu.q ? '#fff' : '#6c7296'; x.fillText(menu.q ? menu.q + '▏' : 'type a name…', 38, 112);
    if (!menu.res.length) { x.fillStyle = '#8f95b8'; x.font = '22px system-ui,sans-serif'; x.textAlign = 'center'; x.fillText(menu.q.trim() ? 'No match' : 'Type a name (jup, crab, orion…) or pick a destination below', 512, 250); }
    x.fillStyle = '#8f95b8'; x.font = '600 14px system-ui,sans-serif'; x.textAlign = 'left'; x.fillText('QUICK DESTINATIONS', 24, 356);
    for (let i = 0; i < MB.length; i++) {
      const b = MB[i]; let l = b.l, sub = '';
      if (b.t === 'r') { const o = menu.res[b.i]; if (!o) continue; l = o.name; sub = o.type || o.kind; } else if (b.t === 'q') { const o = menu.quick[b.i]; if (!o) continue; l = SHORT[o.id] || o.name; }
      x.fillStyle = menu.hov === i ? 'rgba(255,210,122,.42)' : b.t === 'q' ? 'rgba(255,210,122,.15)' : b.t === 'r' ? 'rgba(159,216,255,.2)' : 'rgba(159,216,255,.12)';
      x.beginPath(); x.roundRect(b.x, b.y, b.w, b.h, 10); x.fill(); x.fillStyle = '#fff';
      if (b.t === 'r') { x.textAlign = 'left'; x.font = '600 26px system-ui,sans-serif'; x.fillText(l, b.x + 16, b.y + b.h / 2, b.w - 170); x.textAlign = 'right'; x.font = '15px system-ui,sans-serif'; x.fillStyle = '#9aa0c4'; x.fillText(sub, b.x + b.w - 12, b.y + b.h / 2, 140); }
      else { x.textAlign = 'center'; x.font = (b.t === 'q' ? '600 18px' : '600 26px') + ' system-ui,sans-serif'; x.fillText(l, b.x + b.w / 2, b.y + b.h / 2, b.w - 8); }
    }
    mn.t.needsUpdate = true;
  }

  /* ---------- per-frame input ---------- */
  function update(dt, D) {
    st.D = D; out.drag.set(0, 0, 0); out.scale = 1; out.L.x = out.L.y = out.R.x = out.R.y = 0; out.boost = false;
    const ob = out.btn; ob.RS = ob.RA = ob.RB = ob.LS = ob.LA = ob.LB = false;
    const frame = xr.getFrame();
    cam.matrixWorld.extractBasis(right, v1, v2); right.y = 0; right.normalize(); cam.matrixWorld.extractBasis(rtv, upv, bk); ev.setFromMatrixPosition(cam.matrixWorld);
    for (let i = 0; i < 2; i++) {
      const h = hands[i]; h.has = false; if (!h.src || !frame || !st.base) continue;
      const sp = h.src.gripSpace || h.src.targetRaySpace, pose = sp && frame.getPose(sp, st.base);
      if (pose) { const p = pose.transform.position; h.lp.set(p.x, p.y, p.z); h.has = true; }
      const gp = h.src.gamepad; if (!gp) continue;
      const lf = h.src.handedness === 'left', ax = gp.axes, wide = ax.length >= 4, S = lf ? out.L : out.R; S.x = dz(wide ? ax[2] : ax[0] || 0); S.y = dz(wide ? ax[3] : ax[1] || 0);
      const ks = lf ? KL : KR;
      for (let j = 0; j < 3; j++) {
        const k = ks[j], p = !!gp.buttons[3 + j]?.pressed;
        if (k === 'LB') { // Y: short press = fly toggle (sent on release); hold 0.5 s = search menu
          if (p) { if (!prevBtn.LB) { yT = 0; yDone = false; } yT += dt; if (yT > .5 && !yDone) { yDone = true; if (menu.open) closeMenu(); else openMenu(); buzz(h); } }
          else if (prevBtn.LB && !yDone) out.btn.LB = true;
        } else if (p && !prevBtn[k]) out.btn[k] = true;
        prevBtn[k] = p;
      }
      if (prevBtn.RS || prevBtn.LS) out.boost = true;
    }
    gA.length = 0;
    for (let i = 0; i < 2; i++) { const h = hands[i]; if (h.has && (h.sq || h.pinch)) gA.push(h); else h.lastP = null; }
    if (gA.length === 2) {
      const d = gA[0].lp.distanceTo(gA[1].lp); if (st.lastD) out.scale = d / st.lastD; st.lastD = d;
      for (let i = 0; i < 2; i++) { const h = gA[i]; if (h.lp.distanceTo(h.p0) > .03) h.moved = true; h.lastP = null; }
    } else {
      st.lastD = 0;
      if (gA.length === 1) {
        const h = gA[0];
        if (h.lastP) out.drag.subVectors(h.lp, h.lastP).applyAxisAngle(THREE.Object3D.DEFAULT_UP, st.rigYaw || 0);
        (h.lastP ||= new THREE.Vector3()).copy(h.lp); if (h.lp.distanceTo(h.p0) > .03) h.moved = true;
      }
    }
    out.dragX = out.drag.dot(right);
    // the hand that aims: its laser turns gold over a target, and the target's name floats at the end of the beam
    const a = st.a = aim(); st.ph = 0;
    if (menu.open) { // menu owns the lasers: hover the button under the ray, stop the beam at the panel, no object picking
      st.pointed = null; menu.hov = -1; let got = false; if (mp.position.distanceToSquared(ev) > 3.2) placeMenu();
      for (let i = 0; i < 2; i++) {
        const h = hands[i], t = h.has ? hitPlane(mp, MW, MH, 1024, 720, h) : 0; h.line.scale.z = t || 6; h.line.material.color.set(t ? 0xffd27a : 0x9fd8ff);
        if (t && (h === a || !got)) { menu.hov = btnAt(hit.u, hit.v); got = true; }
      }
      drawMenu();
    } else {
      st.pointed = a && a.has ? pickRay(a, D) : null;
      for (let i = 0; i < 2; i++) { hands[i].line.material.color.set(hands[i] === a && st.pointed ? 0xffd27a : 0x9fd8ff); hands[i].line.scale.z = 6; }
      if (panel.visible && a && a.has) { const t = hitPlane(panel, PW, PH, 640, 400, a); if (t) { st.ph = hit.v > 330 ? 1 : 0; a.line.scale.z = Math.min(6, t); } }
      if (st.pointed && a) { a.ctl.getWorldPosition(v1); dir.set(0, 0, -1).transformDirection(a.ctl.matrixWorld); label.position.copy(v1).addScaledVector(dir, 1.4); }
    }
    drawLabel(st.pointed); placePanel(dt); drawPanel();
    st.lt += dt; if (st.lt >= .2) { st.lt = 0; refreshLabels(); } stepLabels(dt);
    if (menu.open) { out.drag.set(0, 0, 0); out.scale = 1; out.dragX = 0; out.L.x = out.L.y = out.R.x = out.R.y = 0; out.boost = false; ob.RS = ob.RA = ob.RB = ob.LS = ob.LA = ob.LB = false; } // menu open: the world holds still
    // vignette: stick motion and drag speed
    const mv = Math.max(Math.hypot(out.L.x, out.L.y), Math.hypot(out.R.x, out.R.y), out.drag.length() / Math.max(dt, 1e-3) * 1.5, Math.abs(Math.log(out.scale)) / Math.max(dt, 1e-3));
    st.vig += (Math.min(1, mv) * .85 - st.vig) * Math.min(1, dt * 8); vMat.opacity = st.vig; vMesh.visible = st.vig > .01;
    const bl = xr.getBaseLayer(); st.H = (bl && (bl.textureHeight || bl.framebufferHeight)) || 1800; // projection layers expose textureHeight
    // simple dynamic quality: if the frame time stays over ~13 ms (below ~75 Hz) for 2 s, first raise foveation, then thin the star field
    if (dt > 0 && dt < .25) { st.ema += (dt - st.ema) * .05; st.qT += dt; if (st.qT > 2) { st.qT = 0; if (st.ema > .0135) { if (st.fov < 1) { st.fov = Math.min(1, st.fov + .2); xr.setFoveation?.(st.fov); } else st.q = Math.max(.5, st.q - .1); } } } st.th = 1 / (cam.projectionMatrix.elements[5] || 1);
    out.any = !!(out.drag.lengthSq() || out.scale !== 1 || out.L.x || out.L.y || out.R.x || out.R.y || ob.RS || ob.RA || ob.RB || ob.LS || ob.LA || ob.LB);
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
    st.on = false; st.ar = false; st.base = null; ren.setClearAlpha(1); vMesh.visible = false; label.visible = false; closeMenu(); panel.visible = false; panel.material.opacity = 0; for (const l of SL) { l.want = false; l.a = 0; l.sp.visible = false; }
    document.body.classList.remove('xr'); app.onXR?.(false);
  });
  let mode = 'immersive-vr';
  let starting = false;
  async function enter(m, fallback) {
    if (st.on) { xr.getSession()?.end(); return; }
    if (starting) return; starting = true; // a second tap while the session request is pending is ignored
    mode = m;
    try {
      const s = await navigator.xr.requestSession(m, { optionalFeatures: ['local-floor', 'hand-tracking', 'layers'] });
      await xr.setSession(s);
    } catch (e) { console.warn('XR session failed', e); if (fallback) { fallback(); return; } alert('Could not start ' + (m === 'immersive-ar' ? 'passthrough' : 'VR') + ': ' + (e.message || e)); }
    finally { starting = false; }
  }
  // buttons: shown only where a headset session is possible; in the desktop app, offer the browser version instead
  (async () => {
    const bar = document.querySelector('#apod'); if (!bar) return;
    const mk = (txt, title, f) => { const b = document.createElement('button'); b.className = 'btn'; b.textContent = txt; b.title = title; b.onclick = f; bar.after(b); return b; };
    // desktop app: one click into the headset when this build has WebXR and a PC VR runtime is running (Quest Link / Air Link,
    // SteamVR); otherwise open the browser version
    if (/Electron/.test(navigator.userAgent)) {
      const ok = navigator.xr && await navigator.xr.isSessionSupported('immersive-vr').catch(() => false);
      mk('VR', ok ? 'Enter VR (PC headset)' : 'Open the browser version for VR headsets', ok ? () => enter('immersive-vr', () => window.open(PAGES, '_blank')) : () => window.open(PAGES, '_blank'));
      return;
    }
    if (!navigator.xr) return;
    const [vr, ar] = await Promise.all(['immersive-vr', 'immersive-ar'].map(m => navigator.xr.isSessionSupported(m).catch(() => false)));
    if (ar) mk('Passthrough', 'Mixed reality: the universe in your room', () => enter('immersive-ar'));
    if (vr) mk('VR', 'Enter VR (Quest 3 or a PC headset)', () => enter('immersive-vr'));
  })();

  return { st, update, place, snap, get on() { return st.on; }, get ar() { return st.ar; } };
}
