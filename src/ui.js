// Labels, info panel, search, scale chips, guided tour and the telescope-image picker.
import { fmt, rnd, KM } from './util.js';
import * as LIVE from './live.js';
import { glowC } from './textures.js';
import * as IM from './imagery.js';
import { J2000 } from './astro.js';

const $ = s => document.querySelector(s);
let app;

const LV = [[-9.5, 'Close-up', 'earth'], [-6.3, 'Planetary close-up', 'earth'], [-1.5, 'Solar System', 'solar'], [3.2, 'Solar Neighborhood', 'hood'], [5.8, 'Milky Way', 'milkyway'], [7.6, 'Local Group', 'localgroup'], [9.7, 'Laniakea Supercluster', 'laniakea'], [99, 'Observable Universe', 'universe']];
const CH = [['earth', 'Earth'], ['solar', 'Solar System'], ['hood', 'Neighborhood'], ['milkyway', 'Milky Way'], ['localgroup', 'Local Group'], ['laniakea', 'Laniakea'], ['universe', 'Universe']];
const TOUR = ['earth', 'moon', 'jupiter', 'saturn', 'solar', 'voyager1', 'alphacen', 'trappist', 'betel', 'orion', 'pillars', 'sgra', 'milkyway', 'andromeda', 'm87bh', 'stephan', 'laniakea', 'smacs', 'ton618', 'universe'];
const DRAPEABLE = { nebula: 1, deep: 1, galaxy: 1, cluster: 1 };

export function init(a) {
  app = a;
  for (const o of app.objs) addLabel(o);
  // scale chips
  $('#chips').innerHTML = CH.map(c => `<button class="chip" data-id="${c[0]}">${c[1]}</button>`).join('');
  $('#chips').onclick = e => { const b = e.target.closest('.chip'); if (b) { app.user(); select(app.byId(b.dataset.id), true); } };
  // panel
  $('#px').onclick = close;
  $('#pfly').onclick = () => { if (app.sel) { app.user(); app.flyTo(app.sel); } };
  $('#pf').onchange = e => { const f = e.target.files[0], o = app.sel; if (f && o) { const meta = { src: 'file', title: f.name }; applyImg(o, f, meta); IM.idbPut(o.id, { blob: f, meta }); } e.target.value = ''; };
  document.querySelector('.up').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#pf').click(); } };
  $('#prm').onclick = () => { const o = app.sel; if (!o) return; app.undrape(o); o.photoImg = null; o.photoMeta = null; o.autoTried = true; IM.idbPut(o.id, { none: true }); select(o, false); };
  initSearch();
  initLive();
  // tour
  $('#tour').onclick = () => { if (tour) { stopTour(); return; } app.user(); tour = { i: 0 }; $('#tour').textContent = 'Stop tour'; select(app.byId(TOUR[0]), true); };
  // saved + bundled images, then see whether live imagery is reachable
  loadImages();
}

export function addLabel(o) {
  const b = document.createElement('button'); b.className = 'lb k-' + o.kind; b.innerHTML = '<i></i><span></span>';
  b.lastChild.textContent = o.name; b.onclick = () => { app.user(); select(o, true); };
  $('#labels').append(b); o.el = b; o.lw = o.name.length * 7.3 + 24; o.vis = false;
}
let labelsHidden = false;
export function hideLabels() { if (labelsHidden) return; labelsHidden = true; for (const o of app.objs) if (o.el) { show(o, false); o.scr = false; } }

/* ---------- search: fuzzy across catalogue objects, named stars and exoplanets ---------- */
const BADGE = { planet: 'Planet', moon: 'Moon', sun: 'Star', star: 'Star', bh: 'Black hole', pulsar: 'Pulsar', comet: 'Comet', craft: 'Spacecraft', nebula: 'Nebula', cluster: 'Cluster', galaxy: 'Galaxy', deep: 'Deep field', region: 'Region' };
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
let SI = [], src = { named: [], exo: null, hostSys: [] };
const ent = (k, name, ref, kind, dist, type) => { const n = norm(name); return { k, name, n, c: n.replace(/ /g, ''), ref, kind, dist, t: type ? norm(type) : '' }; };
function buildIndex() {
  const out = [], seen = new Set();
  for (const o of app.objs) { if (o.exo || /^(x:|hyg)/.test(o.id)) continue; seen.add(norm(o.name)); out.push(ent('obj', o.name, o.id, BADGE[o.kind] || o.kind, Math.hypot(o.pos[0], o.pos[1], o.pos[2]), o.type || '')); }
  for (const s of src.named) { const n = norm(s.name); if (!n || seen.has(n)) continue; seen.add(n); out.push(ent('named', s.name, s, 'Star', s.dist, s.spect ? s.spect + ' star' : 'Star')); }
  if (src.exo) for (const s of src.exo.systems) {
    if (s.known) continue;
    out.push(ent('host', s.name, s, 'Host star', s.dist, `Exoplanet host, ${s.planets.length} planet${s.planets.length > 1 ? 's' : ''}`));
    for (const p of s.planets) out.push(ent('planet', p.pl_name, { sys: s, planet: p }, 'Exoplanet', s.dist, ''));
  }
  SI = out;
}
export function setSources(x) { src = x; buildIndex(); }
const BONUS = { obj: 6, named: 3, host: 1, planet: 0 };
function lev1(a, b) { // true when edit distance <= 1
  if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, e = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++e > 1) return false; if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; } }
  return e + (a.length - i) + (b.length - j) <= 1;
}
function score(e, q, qc) {
  const n = e.n;
  if (n === q) return 100;
  if (n.startsWith(q)) return 90 - Math.min(20, n.length - q.length) * .3;
  const wi = n.indexOf(' ' + q); if (wi >= 0) return 80 - wi * .05;
  const i = e.c.indexOf(qc); if (i >= 0) return 65 - i * .2 - (e.c.length - qc.length) * .05;
  if (qc.length < 3) return 0;
  if (e.t && e.t.includes(q)) return 30;
  let k = 0; for (let j = 0; j < e.c.length && k < qc.length; j++) if (e.c[j] === qc[k]) k++;
  if (k === qc.length && qc.length >= 4) return 38 - (e.c.length - qc.length) * .1;
  if (qc.length >= 4 && lev1(qc, e.c.slice(0, qc.length)) ) return 35;
  return 0;
}
export function runSearch(text, max = 9) {
  const q = norm(text); if (!q) return []; const qc = q.replace(/ /g, '');
  const top = [];
  for (const e of SI) {
    let sc = score(e, q, qc); if (sc <= 0) continue; sc += BONUS[e.k];
    if (top.length === max && sc <= top[max - 1].sc) continue;
    let i = top.length; while (i > 0 && top[i - 1].sc < sc) i--; top.splice(i, 0, { e, sc }); if (top.length > max) top.pop();
  }
  return top.map(t => t.e);
}
function initSearch() {
  const q = $('#q'), res = $('#res'); let m = [], act = 0;
  buildIndex();
  const paint = () => { [...res.children].forEach((li, i) => { li.classList.toggle('on', i === act); li.firstChild.setAttribute('aria-selected', i === act); }); };
  const search = () => {
    m = runSearch(q.value); act = 0; res.innerHTML = '';
    for (const e of m) {
      const li = document.createElement('li'), b = document.createElement('button'), bd = document.createElement('i'), n = document.createElement('span'), d = document.createElement('em');
      b.setAttribute('role', 'option'); bd.textContent = e.kind; bd.className = 'bd'; bd.dataset.k = e.k === 'planet' ? 'exo' : e.k === 'host' ? 'exo' : e.kind.toLowerCase().replace(/\s/g, '');
      n.textContent = e.name; d.textContent = e.k === 'obj' && /^(Region|Deep field)$/.test(e.kind) ? e.t : fmt(e.dist);
      b.append(bd, n, d); b.onmousedown = ev => ev.preventDefault(); b.onclick = () => pick(e); li.append(b); res.append(li);
    }
    res.style.display = m.length ? 'block' : 'none'; paint();
  };
  const pick = e => {
    app.user(); q.value = ''; res.style.display = 'none'; q.blur();
    if (e.k === 'obj') { const o = app.byId(e.ref); if (o) select(o, true); }
    else if (e.k === 'named') { const o = app.byId(e.ref.id); if (o) select(o, true); else app.openNamed(e.ref); }
    else if (e.k === 'host') app.openExo(e.ref); else app.openExo(e.ref.sys, e.ref.planet);
  };
  q.oninput = search;
  q.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (m.length) { act = (act + (e.key === 'ArrowDown' ? 1 : m.length - 1)) % m.length; paint(); } }
    else if (e.key === 'Enter') { if (m[act]) pick(m[act]); }
    else if (e.key === 'Escape') { q.value = ''; search(); q.blur(); }
  };
  q.onfocus = () => { if (q.value) search(); };
  q.onblur = () => setTimeout(() => { res.style.display = 'none'; }, 150);
  addEventListener('keydown', e => { if ((e.key === '/' || (e.key === 'k' && (e.ctrlKey || e.metaKey))) && e.target.tagName !== 'INPUT') { e.preventDefault(); q.focus(); q.select(); } });
}

/* ---------- free-flight HUD ---------- */
let flyShown = '';
export function flyState(on) { const b = $('#fly'); b.classList.toggle('on', on); b.textContent = on ? 'Fly: on' : 'Fly'; b.setAttribute('aria-pressed', on); $('#fh').hidden = !on; flyShown = ''; }
const altFmt = ly => { const km = ly / KM; return km < 1 ? (km * 1000).toPrecision(3) + ' m' : fmt(ly); };
export function updateFly(i) {
  const t = `${i.km} km/s · ${i.c} c · ${i.ly} ly/s`, a = `${i.solid ? 'Altitude' : 'Nearest'} ${altFmt(i.alt)}${i.near ? ' · ' + i.near : ''}`, m = `speed ×${i.mul < 10 ? i.mul.toPrecision(2) : Math.round(i.mul)}${i.boost ? ' · boost' : ''}`;
  const k = t + a + m; if (k === flyShown) return; flyShown = k;
  $('#fs').textContent = t; $('#fa').textContent = a; $('#fm').textContent = m;
}

/* ---------- live images (Earth, Sun) and the Astronomy Picture of the Day ---------- */
let lvTok = 0;
function initLive() {
  const ap = $('#apod'), v = $('#apodv');
  $('#apodx').onclick = () => { v.hidden = true; };
  addEventListener('keydown', e => { if (e.key === 'Escape' && !v.hidden) v.hidden = true; });
  ap.onclick = async () => {
    v.hidden = false; const st = $('#apods'), im = $('#apodi'); st.textContent = 'Loading today’s picture…'; im.hidden = true; $('#apodt').textContent = ''; $('#apodc').textContent = ''; $('#apodl').hidden = true;
    try {
      const r = await LIVE.apod(); st.textContent = '';
      $('#apodt').textContent = r.title; $('#apodc').textContent = `${r.date} · ${r.credit}`; $('#apodx2').textContent = r.text || '';
      const url = r.video ? r.thumb : r.url; if (url) { im.src = url; im.hidden = false; im.alt = r.title; }
      const l = $('#apodl'); l.href = r.video ? r.url : r.page; l.textContent = r.video ? 'Watch the video ↗' : 'APOD page ↗'; l.hidden = false;
    } catch (e) { st.textContent = 'Couldn’t load the picture of the day (' + (e.message || 'offline') + ').'; }
  };
}
function setupLive(o) {
  const sec = $('#plive'), bar = $('#plb'); lvTok++; bar.innerHTML = ''; $('#plf').hidden = true; $('#plst').textContent = '';
  if (o.id !== 'earth' && o.id !== 'sun') { sec.hidden = true; return; }
  sec.hidden = false;
  const mk = (t, f) => { const b = document.createElement('button'); b.className = 'btn sm'; b.textContent = t; b.onclick = f; bar.append(b); return b; };
  if (o.id === 'earth') {
    mk('Today’s global map', () => loadLive(() => LIVE.earthToday(), o, true));
    mk('Latest from DSCOVR', () => loadLive(() => LIVE.earthDisc(), o));
  } else {
    const sel = document.createElement('select'); sel.setAttribute('aria-label', 'Solar wavelength band');
    for (const [k, n] of Object.entries(LIVE.SUN_BANDS)) { const op = document.createElement('option'); op.value = k; op.textContent = n; sel.append(op); }
    sel.value = '0304'; bar.append(sel);
    const go = () => loadLive(() => LIVE.sunNow(sel.value, 1024), o, false, () => ({ url: `https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_${sel.value}.jpg`, date: 'latest', title: 'Sun now, ' + LIVE.SUN_BANDS[sel.value], credit: 'NASA / SDO and the AIA, EVE and HMI science teams (public domain)', page: 'https://sdo.gsfc.nasa.gov/' }));
    sel.onchange = go; mk('Show', go);
  }
}
async function loadLive(fn, o, mapBtn, fallback) {
  const my = ++lvTok, st = $('#plst'); st.textContent = 'Loading…'; $('#plm')?.remove();
  let r; try { r = await fn(); } catch (e) { if (fallback) r = fallback(); else { if (my === lvTok) st.textContent = 'Couldn’t load this feed (' + (e.message || 'offline') + ').'; return; } }
  if (my !== lvTok || app.sel !== o) return;
  st.textContent = ''; const im = $('#pli'); im.src = r.url; im.alt = r.title;
  $('#plc').textContent = `${r.title} · ${r.date} · ${r.credit}`;
  if (r.page) { const a = document.createElement('a'); a.href = r.page; a.target = '_blank'; a.rel = 'noopener'; a.textContent = ' source ↗'; $('#plc').append(a); }
  $('#plf').hidden = false;
  if (mapBtn && r.blob && o.setLiveMap) { const b = document.createElement('button'); b.className = 'btn sm'; b.id = 'plm'; b.textContent = 'Use as Earth’s surface'; b.onclick = () => { o.setLiveMap(r.blob); b.textContent = 'Applied'; }; $('#plb').append(b); }
}

async function loadImages() {
  for (const o of app.objs) {
    const rec = await IM.idbGet(o.id);
    if (rec?.none) o.autoTried = true;
    else if (rec?.blob) applyImg(o, rec.blob, rec.meta || { src: 'file' });
  }
  const man = await IM.manifest();
  for (const [id, v] of Object.entries(man)) {
    const o = app.byId(id); if (!o || o.photoImg) continue;
    const file = typeof v === 'string' ? v : v.file, credit = typeof v === 'string' ? '' : v.credit || '';
    try { applyImg(o, await IM.blobOf('./images/' + file), { src: 'bundled', title: credit || file }); } catch { }
  }
  await IM.probe();
  if (app.sel) select(app.sel, false);
}

function applyImg(o, blob, meta) {
  return new Promise(res => {
    const im = new Image();
    im.onload = () => { o.photoImg = im; o.photoMeta = meta; if (DRAPEABLE[o.kind]) app.drape(o, im); if (app.sel === o) select(o, false); res(true); };
    im.onerror = () => res(false);
    im.src = URL.createObjectURL(blob);
  });
}

async function useNasa(o, it, quiet) {
  const st = $('#pist');
  if (!quiet && app.sel === o) st.textContent = 'Loading full resolution…';
  try {
    const url = await IM.largeUrl(it.id), blob = await IM.blobOf(url), meta = { src: 'nasa', id: it.id, title: it.title };
    if (await applyImg(o, blob, meta)) IM.idbPut(o.id, { blob, meta });
  } catch { if (!quiet && app.sel === o) st.textContent = 'That image couldn’t be loaded here.'; }
}

// Desktop: quietly drape the top NASA result on objects as you approach them.
let auto = 0;
export async function autoImage(o) {
  if (!IM.state.online || !IM.state.auto || auto > 1 || o.photoImg || o.autoTried || !DRAPEABLE[o.kind]) return;
  o.autoTried = true; auto++;
  try { const items = await IM.search(o.q || o.name); if (items[0]) await useNasa(o, items[0], true); } catch { }
  auto--;
}

let token = 0;
async function showImages(o) {
  const st = $('#pist'), th = $('#pth'), my = ++token;
  th.innerHTML = '';
  if (!IM.state.online) { st.textContent = 'Live telescope images load in the desktop app.'; th.hidden = true; return; }
  th.hidden = false; st.textContent = 'Searching the NASA Image Library…';
  try {
    const items = await IM.search(o.q || o.name);
    if (my !== token) return;
    st.textContent = items.length ? `${items.length} images · tap one to ${DRAPEABLE[o.kind] ? 'place it in 3D' : 'view it'}` : 'No images found.';
    for (const it of items) {
      const b = document.createElement('button'), im = document.createElement('img');
      b.className = 'th' + (o.photoMeta?.id === it.id ? ' on' : ''); b.title = it.title; b.setAttribute('aria-label', it.title);
      im.loading = 'lazy'; im.alt = ''; im.src = it.thumb; b.append(im); b.onclick = () => { app.user(); useNasa(o, it); };
      th.append(b);
    }
  } catch { if (my === token) st.textContent = 'Couldn’t reach the NASA Image Library.'; }
}

export function select(o, go) {
  app.sel = o;
  $('#pty').textContent = o.type || o.kind; $('#pn').textContent = o.name;
  const e = app.byId('earth').pos, d = Math.hypot(o.pos[0] - e[0], o.pos[1] - e[1], o.pos[2] - e[2]);
  const rows = [['Distance from Earth', o.id === 'earth' ? 'You are here' : o.id === 'universe' ? 'Edge ≈ 46 billion ly' : fmt(d)]];
  if (!o.facts?.some(f => /Diameter|Radius|Event horizon/.test(f[0]))) rows.push(['Size', fmt(o.r * 2) + ' across']);
  const dl = $('#pdl'); dl.innerHTML = '';
  for (const [k, v] of [...rows, ...(o.facts || [])]) { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = v; dl.append(dt, dd); }
  $('#psc').innerHTML = ''; (o.sc || []).forEach(s => { const x = document.createElement('span'); x.textContent = s; $('#psc').append(x); });
  $('#ptxt').textContent = o.txt || '';
  const qn = encodeURIComponent((o.q || o.name).replace(/’/g, "'"));
  $('#plink').href = 'https://images.nasa.gov/search?q=' + qn; $('#plink2').href = 'https://esawebb.org/images/?search=' + qn; $('#plink3').href = 'https://esahubble.org/images/?search=' + qn;
  $('#prm').hidden = !o.photoImg;
  const m = o.photoMeta;
  $('#pcap').textContent = !o.photoImg ? 'Procedural preview.' : m?.src === 'nasa' ? `${m.title} · NASA Image Library` : m?.src === 'bundled' ? m.title : 'Your attached image.';
  preview(o); showImages(o); setupLive(o);
  $('#panel').classList.add('open');
  app.objs.forEach(x => x.el.classList.toggle('on', x === o));
  if (go) app.flyTo(o);
}
function close() { app.sel = null; $('#panel').classList.remove('open'); app.objs.forEach(x => x.el.classList.remove('on')); }

export function preview(o) {
  const c = $('#pv'), x = c.getContext('2d'), w = c.width, h = c.height;
  x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.fillStyle = '#03020a'; x.fillRect(0, 0, w, h);
  const R = rnd(3); for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(255,255,255,${R() * .6})`; x.fillRect(R() * w, R() * h, 1.4, 1.4); }
  const src = o.photoImg || o.discCanvas || o.cv;
  if (o.photoImg) { const im = o.photoImg, s = Math.max(w / im.width, h / im.height); x.drawImage(im, (w - im.width * s) / 2, (h - im.height * s) / 2, im.width * s, im.height * s); }
  else if (o.tex && src) {
    const r = h * .42; x.save(); x.beginPath(); x.arc(w / 2, h / 2, r, 0, 6.283); x.clip(); x.drawImage(src, w / 2 - r * 2, h / 2 - r, r * 4, r * 2);
    const g = x.createRadialGradient(w / 2 - r * .4, h / 2 - r * .4, r * .2, w / 2, h / 2, r); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.78)'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.restore();
  } else if (src) {
    const s = o.discCanvas ? h * 1.15 : h * .98; x.globalCompositeOperation = 'lighter';
    if (o.discCanvas) { x.save(); x.translate(w / 2, h / 2); x.scale(1, Math.max(.25, Math.cos(o.inc || 0))); x.drawImage(src, -s / 2, -s / 2, s, s); x.restore(); }
    else x.drawImage(src, w / 2 - s / 2, h / 2 - s / 2, s, s);
  } else {
    x.globalCompositeOperation = 'lighter'; x.drawImage(glowC, w / 2 - 150, h / 2 - 150, 300, 300);
    x.globalCompositeOperation = 'source-atop'; x.fillStyle = o.col || '#9fd8ff'; x.globalAlpha = .55; x.fillRect(0, 0, w, h); x.globalAlpha = 1;
  }
}

// ---- tour ----
let tour = null;
export function stopTour() { if (tour) { clearTimeout(tour.t); tour = null; $('#tour').textContent = 'Tour'; } }
export function onArrive() {
  if (tour) tour.t = setTimeout(() => { if (!tour) return; tour.i = (tour.i + 1) % TOUR.length; select(app.byId(TOUR[tour.i]), true); }, 4200);
}

// ---- per-frame overlays ----
const show = (o, v) => { if (o.vis !== v) { o.vis = v; o.el.style.display = v ? 'flex' : 'none'; } };
export function updateLabels(D, cam, fwd, W, H, v) {
  const cand = []; labelsHidden = false;
  for (const o of app.objs) {
    o.scr = false;
    if (app.layers[o.layer] === false) { show(o, false); continue; }
    v.set(o.rp[0], o.rp[1], o.rp[2]);
    const dx = v.x - cam.position.x, dy = v.y - cam.position.y, dz = v.z - cam.position.z;
    if (dx * fwd.x + dy * fwd.y + dz * fwd.z <= 0) { show(o, false); continue; }
    v.project(cam);
    if (Math.abs(v.x) > 1.02 || Math.abs(v.y) > 1.02) { show(o, false); continue; }
    o.sx = (v.x + 1) / 2 * W; o.sy = (1 - v.y) / 2 * H;
    o.scr = o.kind !== 'region' && (D <= o.vmax * 3 || o.app > 2);
    const far = Math.hypot(dx, dy, dz) * D * .5; // true eye distance (ly): far objects don't label nearby views
    if (o === app.sel || (D >= o.vmin && Math.max(D, far) <= o.vmax)) cand.push(o); else show(o, false);
  }
  cand.sort((a, b) => (b === app.sel) - (a === app.sel) || b.pri - a.pri || b.s - a.s);
  const placed = [];
  for (const o of cand) {
    const x = o.sx - 6, y = o.sy - 8;
    if (placed.some(p => x < p[0] + p[2] && x + o.lw > p[0] && Math.abs(y - p[1]) < 22)) { show(o, false); continue; }
    placed.push([x, y, o.lw]); show(o, true); o.el.style.transform = `translate(${x}px,${y}px)`;
  }
}
let lastLv = '';
export function updateHud(logD, D, th, aspect, zDrag) {
  const lv = LV.find(l => logD < l[0]);
  if (lv[1] !== lastLv) { lastLv = lv[1]; $('#lv').textContent = lv[1]; document.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.dataset.id === lv[2])); }
  $('#fov').textContent = 'View ≈ ' + fmt(2 * D * th * aspect) + ' across';
  if (!zDrag) $('#zs').value = logD;
}

// ---- tap anything in the 3D view ----
export function pick(x, y) {
  let best = null, bd = 23;
  for (const o of app.objs) if (o.scr) { const d = Math.hypot(o.sx - x, o.sy - y); if (d < bd) { bd = d; best = o; } }
  if (!best) { let ba = 1e9; for (const o of app.objs) if (o.scr && o.app > 22 && o.app < 3000 && Math.hypot(o.sx - x, o.sy - y) < o.app && o.app < ba) { ba = o.app; best = o; } }
  if (!best && app.pickExtra?.(x, y)) return;
  if (best) { app.user(); select(best, true); }
}

// ---- simulation clock ----
export function initTime(now) {
  const s = app.sim;
  $('#tp').onclick = () => { if (s.speed) { s.prev = s.speed; s.speed = 0; } else s.speed = s.prev || 3; };
  $('#ts').onclick = () => { s.speed = s.speed >= app.SPEEDS.length - 1 ? 1 : s.speed + 1; };
  $('#tn').onclick = now;
  // layers
  const L = [['solar', 'Planets, moons & belts'], ['stars', 'Stars (real catalogue)'], ['exo', 'Exoplanets & host stars'], ['compact', 'Black holes & pulsars'], ['nebula', 'Nebulae & clusters'], ['galaxy', 'Galaxies'], ['craft', 'Spacecraft'], ['orbits', 'Orbit lines'], ['labels', 'Labels']];
  const box = $('#layers');
  box.innerHTML = '<b>Show</b>' + L.map(([k, n]) => `<label><input type="checkbox" data-k="${k}" checked> ${n}</label>`).join('');
  box.onchange = e => { const k = e.target.dataset.k; if (k) app.layers[k] = e.target.checked; };
  $('#lay').onclick = e => { e.stopPropagation(); box.hidden = !box.hidden; $('#lay').setAttribute('aria-expanded', !box.hidden); };
  addEventListener('pointerdown', e => { if (!box.hidden && !box.contains(e.target) && e.target !== $('#lay')) box.hidden = true; });
}
let lastDate = '', lastSp = -1;
export function updateTime(sim) {
  const d = new Date(J2000 + sim.t * 864e5), y = d.getUTCFullYear();
  const txt = y > 9999 ? `Year ${y.toLocaleString('en-US')}` : d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
  if (txt !== lastDate) { lastDate = txt; $('#td').textContent = txt; }
  if (sim.speed !== lastSp) { lastSp = sim.speed; $('#tp').textContent = sim.speed ? '❚❚' : '▶'; $('#tp').setAttribute('aria-label', sim.speed ? 'Pause time' : 'Play time'); $('#ts').textContent = app.SPEEDS[sim.speed][1]; }
}
