// Labels, info panel, search, scale chips, guided tour and the telescope-image picker.
import { fmt, rnd, KM } from './util.js';
import * as LIVE from './live.js';
import { glowC } from './textures.js';
import { drawGlobe, drawCard } from './preview.js';
import { MAPS, mapUrl } from './maps.js';
import * as IM from './imagery.js';
import { J2000 } from './astro.js';

const $ = s => document.querySelector(s);
const DESKTOP = /Electron/.test(navigator.userAgent); // the desktop app may read NASA image files (no CORS on the web)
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
  $('#panel').inert = true;
  const topEl = document.querySelector('.top'), hudEl = document.querySelector('.hud'), root = document.documentElement.style;
  const measure = () => { const t = topEl.getBoundingClientRect(), h = hudEl.getBoundingClientRect(); root.setProperty('--top-h', Math.ceil(t.bottom - 2) + 'px'); root.setProperty('--hud-h', Math.ceil(innerHeight - h.top) + 'px'); topB = $('#chips').getBoundingClientRect().bottom + 4; hudT = h.top - 4; };
  if (window.ResizeObserver) { const ro = new ResizeObserver(measure); ro.observe(topEl); ro.observe(hudEl); ro.observe($('#chips')); } addEventListener('resize', measure); measure();
  if (matchMedia('(pointer:coarse)').matches) $('#q').placeholder = $('#q').placeholder.replace(/\s*\(\s*\/\s*\)\s*$/, '');
  addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented || !$('#apodv').hidden) return;
    const box = $('#layers');
    if (!box.hidden) { box.hidden = true; $('#lay').setAttribute('aria-expanded', 'false'); $('#lay').focus(); }
    else if (app.sel && e.target.id !== 'q') close();
  });
  initTips();
  $('#pfly').onclick = () => { if (app.sel) { app.user(); app.flyTo(app.sel); } };
  initViewer();
  $('#prm').onclick = () => { const o = app.sel; if (!o) return; app.undrape(o); o.photoImg = null; setPhotoUrl(o, null); o.photoMeta = null; o.autoTried = true; o.imgTok = (o.imgTok || 0) + 1; IM.idbPut(o.id, { none: true }); refreshSel(o); };
  initSearch();
  initLive();
  // tour
  $('#tour').onclick = () => { if (tour) { stopTour(); return; } app.user(); tour = { i: 0, paused: matchMedia('(prefers-reduced-motion:reduce)').matches }; $('#tour').textContent = 'Stop tour'; $('#tour').setAttribute('aria-pressed', 'true'); tourGo(0); };
  $('#tpv').onclick = () => tour && tourGo(tour.i - 1); $('#tnx').onclick = () => tour && tourGo(tour.i + 1);
  $('#tpp').onclick = () => { if (!tour) return; tour.paused = !tour.paused; clearTimeout(tour.t); if (!tour.paused) onArrive(); tourUi(); };
  // saved + bundled images, then see whether live imagery is reachable
  addEventListener('online', () => reprobe(true));
  loadImages();
}

let topB = 120, hudT = 9999, lastFocus = null;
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
const AKA = { sun: 'sol', moon: 'luna', earth: 'terra,blue marble', andromeda: 'm31', orion: 'm42,orion nebula', milkyway: 'our galaxy', sgra: 'sagittarius a,sgr a,galactic centre,galactic center', m87bh: 'm87,powehi', betel: 'alpha orionis', pillars: 'm16,eagle nebula', alphacen: 'alpha centauri,rigil kentaurus,toliman', stephan: 'stephans quintet', ton618: 'ton 618' };
const akaOf = o => [...(typeof o.aka === 'string' ? o.aka.split(',') : o.aka || []), ...(AKA[o.id] ? AKA[o.id].split(',') : [])].map(a => { const n = norm(a); return { n, c: n.replace(/ /g, '') }; }).filter(a => a.n);
const ent = (k, name, ref, kind, dist, type, pri, aka) => { const n = norm(name); return { k, name, n, c: n.replace(/ /g, ''), ref, kind, dist, t: type ? norm(type) : '', pri: pri || 0, a: aka || [] }; };
function buildIndex() {
  const out = [], seen = new Set();
  for (const o of app.objs) { if (o.exo || /^(x:|hyg)/.test(o.id)) continue; seen.add(norm(o.name)); out.push(ent('obj', o.name, o.id, BADGE[o.kind] || o.kind, Math.hypot(o.pos[0], o.pos[1], o.pos[2]), o.type || '', o.pri, akaOf(o))); }
  for (const s of src.named) { const n = norm(s.name); if (!n || seen.has(n)) continue; seen.add(n); out.push(ent('named', s.name, s, 'Star', s.dist, s.spect ? s.spect + ' star' : 'Star')); }
  if (src.exo) for (const s of src.exo.systems) {
    if (s.own) continue; // star and planets already in the catalogue
    if (!s.known) out.push(ent('host', s.name, s, 'Host star', s.dist, `Exoplanet host, ${s.planets.length} planet${s.planets.length > 1 ? 's' : ''}`));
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
  let b = sc1(e.n, e.c, e.t, q, qc);
  for (const a of e.a) b = Math.max(b, sc1(a.n, a.c, '', q, qc) - 1);
  return b;
}
function sc1(n, c, t, q, qc) {
  const e = { c, t };
  if (n === q) return 100;
  if (n.startsWith(q)) return 90 - Math.min(20, n.length - q.length) * .3;
  const wi = n.indexOf(' ' + q); if (wi >= 0) return 80 - wi * .05;
  const i = e.c.indexOf(qc); if (i >= 0) return 65 - i * .2 - (e.c.length - qc.length) * .05;
  if (qc.length < 3) return 0;
  if (e.t && e.t.includes(q)) return 30;
  let k = 0; for (let j = 0; j < e.c.length && k < qc.length; j++) if (e.c[j] === qc[k]) k++;
  if (k === qc.length && qc.length >= 4) return 38 - (e.c.length - qc.length) * .1;
  if (qc.length >= 4) for (let d = -1; d <= 1; d++) if (lev1(qc, e.c.slice(0, qc.length + d))) return 35 - Math.abs(d) * .5;
  return 0;
}
export function runSearch(text, max = 9) {
  const q = norm(text); if (!q) return []; const qc = q.replace(/ /g, '');
  const top = [];
  for (const e of SI) {
    let sc = score(e, q, qc); if (sc <= 0) continue; sc += BONUS[e.k] + e.pri * .15; // famous objects win ties
    if (top.length === max && sc <= top[max - 1].sc) continue;
    let i = top.length; while (i > 0 && top[i - 1].sc < sc) i--; top.splice(i, 0, { e, sc }); if (top.length > max) top.pop();
  }
  return top.map(t => t.e);
}
function initSearch() {
  const q = $('#q'), res = $('#res'); let m = [], act = 0;
  buildIndex();
  let bt = 0;
  const hide = () => { res.style.display = 'none'; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); };
  const paint = () => {
    if (!m.length) { q.removeAttribute('aria-activedescendant'); return; }
    [...res.children].forEach((li, i) => { const on = i === act; li.classList.toggle('on', on); li.firstChild.setAttribute('aria-selected', on); if (on) { q.setAttribute('aria-activedescendant', li.firstChild.id); li.scrollIntoView({ block: 'nearest' }); } });
  };
  const search = () => {
    m = runSearch(q.value); act = 0; res.innerHTML = '';
    if (!q.value.trim()) { hide(); return; }
    if (!m.length) { const li = document.createElement('li'); li.setAttribute('role', 'presentation'); li.className = 'nm'; li.textContent = `No matches for “${q.value.trim()}”`; res.append(li); }
    for (const e of m) {
      const li = document.createElement('li'), b = document.createElement('button'), bd = document.createElement('i'), n = document.createElement('span'), d = document.createElement('em');
      li.setAttribute('role', 'presentation'); b.setAttribute('role', 'option'); b.tabIndex = -1; b.id = 'ro' + res.children.length; bd.textContent = e.kind; bd.className = 'bd'; bd.dataset.k = e.k === 'planet' ? 'exo' : e.k === 'host' ? 'exo' : e.kind.toLowerCase().replace(/\s/g, '');
      n.textContent = e.name; d.textContent = e.k === 'obj' && /^(Region|Deep field)$/.test(e.kind) ? e.t : fmt(e.dist);
      b.append(bd, n, d); b.onmousedown = ev => ev.preventDefault(); b.onclick = () => pick(e); li.append(b); res.append(li);
    }
    res.style.display = 'block'; q.setAttribute('aria-expanded', 'true'); paint();
  };
  const pick = e => {
    app.user(); q.value = ''; hide(); q.blur();
    if (e.k === 'obj') { const o = app.byId(e.ref); if (o) select(o, true); }
    else if (e.k === 'named') { const o = app.byId(e.ref.id); if (o) select(o, true); else app.openNamed(e.ref); }
    else if (e.k === 'host') app.openExo(e.ref); else app.openExo(e.ref.sys, e.ref.planet);
  };
  q.oninput = search;
  q.onkeydown = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (m.length) { act = (act + (e.key === 'ArrowDown' ? 1 : m.length - 1)) % m.length; paint(); } }
    else if (e.key === 'Enter') { if (m[act]) pick(m[act]); }
    else if (e.key === 'Escape') { q.value = ''; search(); q.blur(); }
  };
  q.onfocus = () => { clearTimeout(bt); if (q.value) search(); };
  q.onblur = () => { clearTimeout(bt); bt = setTimeout(hide, 150); };
  addEventListener('keydown', e => { if ((e.key === '/' || (e.key === 'k' && (e.ctrlKey || e.metaKey))) && e.target.tagName !== 'INPUT' && $('#apodv').hidden && $('#vw').hidden) { e.preventDefault(); q.focus(); q.select(); } });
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
  const ap = $('#apod'), v = $('#apodv'), st = $('#apods'), im = $('#apodi'), sp = $('#apsp'), rt = $('#aprt'); let tok = 0;
  const shut = () => { if (v.hidden) return; v.hidden = true; tok++; ap.focus(); };
  $('#apodx').onclick = shut; v.onclick = e => { if (e.target === v) shut(); };
  addEventListener('keydown', e => {
    if (v.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); shut(); }
    else if (e.key === 'Tab') { const f = [...v.querySelectorAll('button,a[href]')].filter(x => !x.hidden && !x.closest('[hidden]')); if (!f.length) return; const a = f.indexOf(document.activeElement); if (e.shiftKey && a <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && a === f.length - 1) { e.preventDefault(); f[0].focus(); } }
  });
  im.onerror = () => { sp.hidden = true; im.hidden = true; st.textContent = 'The picture couldn’t be displayed. Use the link below to open it.'; };
  im.onload = () => { sp.hidden = true; };
  const load = async () => {
    const my = ++tok, l = $('#apodl');
    for (const k of ['#apodt', '#apodc', '#apodx2']) $(k).textContent = '';
    im.hidden = true; im.removeAttribute('src'); im.alt = ''; l.hidden = true; rt.hidden = true; sp.hidden = false; st.textContent = 'Loading today’s picture…';
    try {
      const r = await LIVE.apod(); if (my !== tok) return; st.textContent = '';
      $('#apodt').textContent = r.title; $('#apodc').textContent = `${r.date} · ${r.credit}`; $('#apodx2').textContent = r.text || '';
      const url = r.video ? r.thumb : r.url; if (url) { im.alt = r.title; im.src = url; im.hidden = false; } else sp.hidden = true;
      l.href = r.video ? r.url : r.page; l.textContent = r.video ? 'Watch the video ↗' : 'APOD page ↗'; l.hidden = false;
    } catch (e) { if (my !== tok) return; sp.hidden = true; rt.hidden = false; st.textContent = 'Couldn’t load the picture of the day (' + (e.message || 'offline') + ').'; }
  };
  rt.onclick = load;
  ap.onclick = () => { v.hidden = false; load(); $('#apodx').focus(); };
}
function setupLive(o) {
  const sec = $('#plive'), bar = $('#plb'); lvTok++; bar.innerHTML = ''; $('#plf').hidden = true; $('#plst').textContent = ''; $('#pli').onerror = () => { $('#plf').hidden = true; $('#plst').textContent = 'Couldn’t display this image.'; };
  if (o.id !== 'earth' && o.id !== 'sun') { sec.hidden = true; return; }
  sec.hidden = false;
  const mk = (t, f) => { const b = document.createElement('button'); b.className = 'btn sm'; b.textContent = t; b.onclick = f; bar.append(b); return b; };
  if (o.id === 'earth') {
    mk('Today’s global map', () => loadLive(() => LIVE.earthToday(), o, true));
    mk('Latest from DSCOVR', () => loadLive(() => LIVE.earthDisc(), o));
    if (o.liveApplied) addRestore(o);
  } else {
    const sel = document.createElement('select'); sel.setAttribute('aria-label', 'Solar wavelength band');
    for (const [k, n] of Object.entries(LIVE.SUN_BANDS)) { const op = document.createElement('option'); op.value = k; op.textContent = n; sel.append(op); }
    sel.value = '0304'; bar.append(sel);
    const go = () => loadLive(() => LIVE.sunNow(sel.value, 4096), o, false, () => ({ url: `https://sdo.gsfc.nasa.gov/assets/img/latest/latest_4096_${sel.value}.jpg`, date: 'latest', title: 'Sun now, ' + LIVE.SUN_BANDS[sel.value], credit: 'NASA / SDO and the AIA, EVE and HMI science teams (public domain)', page: 'https://sdo.gsfc.nasa.gov/' }));
    sel.onchange = go; mk('Show', go);
  }
}
function addRestore(o) {
  if ($('#plm2')) return; const b = document.createElement('button'); b.className = 'btn sm'; b.id = 'plm2'; b.textContent = 'Restore default';
  b.onclick = async () => { b.disabled = true; if (await o.setLiveMap(null)) { o.liveApplied = false; b.remove(); $('#plm') && ($('#plm').textContent = 'Use as Earth’s surface'); } else b.disabled = false; }; $('#plb').append(b);
}
async function loadLive(fn, o, mapBtn, fallback) {
  const my = ++lvTok, st = $('#plst'), ctl = [...$('#plb').querySelectorAll('button,select')], busy = v => ctl.forEach(c => { c.disabled = v; });
  busy(true); st.innerHTML = '<i class="spin"></i>Loading…'; $('#plm')?.remove();
  let r; try { r = await fn(); } catch (e) { if (fallback) r = fallback(); else { if (my === lvTok) { busy(false); st.textContent = 'Couldn’t load this feed (' + (e.message || 'offline') + '). Press the button to retry.'; } return; } }
  if (my !== lvTok || app.sel !== o) return;
  busy(false); st.textContent = ''; const im = $('#pli'); im.src = r.url; im.alt = r.title;
  $('#plc').textContent = `${r.title} · ${r.date} · ${r.credit}`;
  if (r.page) { const a = document.createElement('a'); a.href = r.page; a.target = '_blank'; a.rel = 'noopener'; a.textContent = ' source ↗'; $('#plc').append(a); }
  $('#plf').hidden = false;
  if (mapBtn && r.blob && o.setLiveMap) {
    const b = document.createElement('button'); b.className = 'btn sm'; b.id = 'plm'; b.textContent = o.liveApplied ? 'Applied' : 'Use as Earth’s surface';
    b.onclick = async () => { b.disabled = true; b.textContent = 'Applying…'; const ok = await o.setLiveMap(r.blob); b.disabled = false; b.textContent = ok ? 'Applied' : 'Couldn’t apply'; if (ok) { o.liveApplied = true; addRestore(o); } }; $('#plb').append(b); if (o.liveApplied) addRestore(o);
  }
}

let listMsg = '', lastProbe = 0;
function reprobe(force) { // re-check connectivity (window 'online', selection, Retry); throttled unless forced
  if (!force && Date.now() - lastProbe < 20000) return; lastProbe = Date.now(); IM.state.checked = false;
  if (app.sel) showImages(app.sel); IM.probe().then(() => { if (app.sel) showImages(app.sel); });
}
async function loadImages() {
  lastProbe = Date.now(); IM.probe().then(() => { if (app.sel) showImages(app.sel); }); // online probe runs in parallel with the local loads
  const [recs, man] = await Promise.all([Promise.all(app.objs.map(o => IM.idbGet(o.id))), IM.manifest()]);
  await Promise.all(app.objs.map((o, i) => { const rec = recs[i]; if (rec?.blob && (o.id === 'milkyway' || (rec.meta?.src === 'nasa' && IM.badTitle(rec.meta.title)))) { IM.idbDel(o.id); return; } if (rec?.none) o.autoTried = true; else if (rec?.blob) return applyImg(o, rec.blob, rec.meta || { src: 'file' }); }));
  // bundled photos load only when their object comes into view or is selected (all 40 at once is too much for a phone's GPU)
  for (const [id, v] of Object.entries(man)) { const o = app.byId(id); if (o) o.bundled = { file: typeof v === 'string' ? v : v.file, title: typeof v === 'string' ? '' : v.credit || '' }; }
  if (app.sel) refreshSel(app.sel);
}

// Resolves true (applied), false (couldn't decode) or null (superseded by a newer request for the same object).
function setPhotoUrl(o, url) { if (o.photoUrl && o.photoUrl !== url) URL.revokeObjectURL(o.photoUrl); o.photoUrl = url; } // the viewer re-reads photoImg.src, so its object URL lives until the photo is replaced or removed
function applyImg(o, blob, meta, tok = (o.imgTok = (o.imgTok || 0) + 1)) {
  return new Promise(res => {
    const im = new Image(), url = URL.createObjectURL(blob);
    im.onload = () => { if (tok !== o.imgTok) { URL.revokeObjectURL(url); return res(null); } setPhotoUrl(o, url); o.photoImg = im; o.photoMeta = meta; if (DRAPEABLE[o.kind]) app.drape(o, im); if (app.sel === o) refreshSel(o); res(true); };
    im.onerror = () => { URL.revokeObjectURL(url); res(false); };
    im.src = url;
  });
}
async function save(o, rec, quiet) { if (!(await IM.idbPut(o.id, rec)) && !quiet && app.sel === o) $('#pist').textContent = 'Shown here, but couldn’t be saved on this device (storage may be full).'; }

async function useNasa(o, it, quiet) {
  const st = $('#pist'), my = o.imgTok = (o.imgTok || 0) + 1, mine = () => !quiet && app.sel === o && my === o.imgTok;
  if (mine()) st.textContent = 'Loading full resolution…';
  const meta = { src: 'nasa', id: it.id, title: it.title };
  if (!DESKTOP) { // web: show it on the card as a plain image (NASA's file server doesn't allow it to be used in 3D from a web page)
    try {
      const url = await IM.viewUrl(it.id); if (!url) throw new Error('no file');
      const ok = await new Promise(res => { const im = new Image(); im.onload = () => { if (my !== o.imgTok) return res(null); setPhotoUrl(o, null); o.photoImg = im; o.photoMeta = { ...meta, plain: true }; if (app.sel === o) refreshSel(o); res(true); }; im.onerror = () => res(false); im.src = url; });
      if (ok && mine()) st.textContent = 'Shown on the card. The desktop app can also place NASA images in 3D.';
      else if (ok === false && mine()) st.textContent = 'That image couldn’t be loaded. Try another one.';
    } catch (e) { if (mine()) st.textContent = 'That image couldn’t be loaded (' + (e.message || 'offline') + '). Try another one.'; }
    return;
  }
  try {
    const url = await IM.largeUrl(it.id); if (!url) throw new Error('no file');
    const blob = await IM.blobOf(url), ok = await applyImg(o, blob, meta, my);
    if (ok) { save(o, { blob, meta }, quiet); if (mine()) st.textContent = listMsg; }
    else if (ok === false && mine()) st.textContent = 'That image couldn’t be decoded. Try another one.';
  } catch (e) { if (mine()) st.textContent = 'That image couldn’t be loaded (' + (e.message || 'offline') + '). Try another one.'; }
}

export async function loadBundled(o) {
  if (!o.bundled || o.bundleTried || o.photoImg) return; o.bundleTried = true;
  try { await applyImg(o, await IM.blobOf('./images/' + o.bundled.file), { src: 'bundled', title: o.bundled.title || o.bundled.file }); } catch { o.bundleTried = false; }
}
// Desktop: quietly drape the top NASA result on objects as you approach them.
let auto = 0;
export async function autoImage(o) {
  if (!DESKTOP || !IM.state.online || !IM.state.auto || auto > 1 || o.photoImg || o.autoTried || !DRAPEABLE[o.kind] || o.id === 'milkyway') return;
  o.autoTried = true; auto++;
  try { // automatic placement is stricter than the manual list: the title must name the object (avoids charts and look-alikes)
    const items = await IM.search(o.q || o.name), words = (o.name + ' ' + (o.q || '')).toLowerCase().match(/[a-z]{3,}|\d{2,}/g) || [];
    const STOP = /^(the|and|galaxy|nebula|cluster|dwarf|star|cloud|messier|ngc|great)$/, key = words.filter(w => !STOP.test(w));
    const it = items.find(i => { const t = i.title.toLowerCase(); return key.length ? key.some(w => t.includes(w)) : false; });
    if (it) await useNasa(o, it, true);
  } catch { }
  auto--;
}

let token = 0;
async function showImages(o) {
  const st = $('#pist'), th = $('#pth'), rt = $('#pirt'), my = ++token;
  th.innerHTML = ''; rt.hidden = true; th.hidden = false;
  const say = t => { listMsg = t; st.textContent = t; };
  if (!IM.state.checked) { th.hidden = true; say('Checking connection…'); return; }
  if (!IM.state.online) {
    th.hidden = true; say(IM.state.why === 'offline' ? 'You’re offline, so telescope images can’t load.' : IM.state.why === 'timeout' ? 'The NASA Image Library timed out.' : 'The NASA Image Library is unavailable right now.');
    rt.hidden = false; rt.onclick = () => reprobe(true); return;
  }
  say('Searching the NASA Image Library…');
  try {
    const items = await IM.search(o.q || o.name);
    if (my !== token) return;
    say(items.length ? `${items.length} images · tap one to ${DRAPEABLE[o.kind] && DESKTOP ? 'place it in 3D' : 'view it'}` : 'No images found.');
    for (const it of items) {
      const b = document.createElement('button'), im = document.createElement('img');
      b.className = 'th' + (o.photoMeta?.id === it.id ? ' on' : ''); b.dataset.id = it.id; b.title = it.title; b.setAttribute('aria-label', it.title);
      im.loading = 'lazy'; im.alt = ''; im.src = it.thumb; b.append(im); b.onclick = () => { app.user(); useNasa(o, it); };
      th.append(b);
    }
  } catch (e) { if (my === token) { say('Couldn’t reach the NASA Image Library (' + (e.message || 'offline') + ').'); rt.hidden = false; rt.onclick = () => showImages(o); } }
}

function refreshSel(o) { // light refresh: caption, Remove button, preview, thumbnail highlight (no live/thumbnail rebuild, scroll kept)
  $('#prm').hidden = !o.photoImg;
  const fs = fullSrc(o); $('#pfull').hidden = !fs; $('#pv').classList.toggle('zoomable', !!fs);
  const m = o.photoMeta;
  $('#pcap').textContent = !o.photoImg ? (MAPS[o.id]?.color ? 'Real surface map: ' + MAPS[o.id].credit + '.' : 'Procedural preview.') : m?.src === 'nasa' ? `${m.title} · NASA Image Library` : m?.src === 'bundled' ? m.title : 'Your attached image.';
  [...$('#pth').children].forEach(b => b.classList.toggle('on', !!m?.id && b.dataset.id === m.id));
  preview(o);
}

export function select(o, go) {
  loadBundled(o);
  const ch = app.sel !== o, pan = $('#panel'), was = pan.classList.contains('open');
  if (!was) lastFocus = document.activeElement;
  if (app.layers[o.layer] === false) { app.layers[o.layer] = true; const cb = document.querySelector(`#layers input[data-k="${o.layer}"]`); if (cb) cb.checked = true; }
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
  if (ch) { pan.scrollTop = 0; showImages(o); setupLive(o); if (IM.state.checked && !IM.state.online) reprobe(); }
  refreshSel(o);
  pan.classList.add('open'); pan.inert = false; if (!was) $('#pn').focus({ preventScroll: true });
  app.objs.forEach(x => x.el.classList.toggle('on', x === o));
  if (go) app.flyTo(o);
}
function close() {
  stopTour(); const p = $('#panel'), was = p.classList.contains('open'); app.sel = null; p.classList.remove('open'); p.inert = true; app.objs.forEach(x => x.el.classList.remove('on'));
  if (was && lastFocus && lastFocus !== document.body && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true }); lastFocus = null;
}

/* ---------- full-size image viewer: the photo (original resolution) or the real surface map (up to 8K) ---------- */
function fullSrc(o) {
  const m = o.photoMeta;
  if (o.photoImg) return { img: o.photoImg, title: m?.title || o.name, nasa: m?.src === 'nasa' ? m.id : null, url: m?.src === 'bundled' && o.bundled ? './images/' + o.bundled.file : null };
  if (MAPS[o.id]?.color) return { url: mapUrl(o.id, 'color', 8192), low: mapUrl(o.id, 'color', 2048), title: o.name + ' · surface map', map: true };
  return null;
}
const V = { s: 1, x: 0, y: 0, fit: 1, w: 1, h: 1, ptr: new Map(), tok: 0, back: null };
function vwApply() { const i = $('#vwi'); i.style.transform = `translate(${V.x}px,${V.y}px) scale(${V.s})`; $('#vw1').textContent = V.s > V.fit * 1.01 ? 'Fit' : '1:1'; }
function vwFit() {
  const W = innerWidth, H = innerHeight; V.fit = Math.min(1, W / V.w, H / V.h) || 1; if (Math.min(W / V.w, H / V.h) > 1) V.fit = Math.min(W / V.w, H / V.h);
  V.s = V.fit; V.x = (W - V.w * V.s) / 2; V.y = (H - V.h * V.s) / 2; vwApply();
}
function vwZoom(f, cx, cy) {
  const s = Math.min(Math.max(V.s * f, V.fit * .5), Math.max(8, V.fit * 4)); f = s / V.s;
  V.x = cx - (cx - V.x) * f; V.y = cy - (cy - V.y) * f; V.s = s; vwApply();
}
function vwShow(src, keep) {
  const i = $('#vwi'), my = V.tok;
  const set = el => { if (my !== V.tok) return; const w = el.naturalWidth, h = el.naturalHeight; if (!w) return;
    const r = keep && V.w > 1 ? V.w / w : 0; i.src = el.src; V.w = w; V.h = h; $('#vws').textContent = `${w.toLocaleString()} × ${h.toLocaleString()} px`;
    if (r) { V.s *= r; vwApply(); } else vwFit(); };
  if (src instanceof HTMLImageElement) return set(src);
  const im = new Image(); im.decoding = 'async'; im.onload = () => set(im); im.src = src;
  return new Promise(res => { im.onload = () => { set(im); res(true); }; im.onerror = () => res(false); });
}
async function openViewer(o) {
  const f = fullSrc(o); if (!f) return;
  const vw = $('#vw'), my = ++V.tok; V.back = document.activeElement; V.w = V.h = 1; $('#vwi').removeAttribute('src');
  $('#vwt').textContent = f.title; $('#vws').textContent = 'Loading…'; vw.hidden = false; $('#vwx').focus();
  if (f.img) vwShow(f.img); else if (f.low) await vwShow(f.low);
  let hi = f.url;
  if (!hi && f.nasa) { $('#vws').textContent += ' · loading original…'; try { hi = await IM.origUrl(f.nasa); } catch { } }
  if (hi && my === V.tok) { const ok = await vwShow(hi, true); if (!ok && my === V.tok && f.map && f.low) { $('#vws').textContent += ' (full-size copy unavailable)'; } }
}
function closeViewer() { const vw = $('#vw'); if (vw.hidden) return; vw.hidden = true; V.tok++; V.ptr.clear(); $('#vwi').removeAttribute('src'); V.back?.focus?.({ preventScroll: true }); }
function initViewer() {
  const vw = $('#vw'), i = $('#vwi');
  $('#pfull').onclick = () => app.sel && openViewer(app.sel);
  $('#pv').addEventListener('click', () => app.sel && fullSrc(app.sel) && openViewer(app.sel));
  $('#vwx').onclick = closeViewer;
  $('#vw1').onclick = () => { if (V.s > V.fit * 1.01) vwFit(); else vwZoom(1 / V.s, innerWidth / 2, innerHeight / 2); };
  vw.addEventListener('wheel', e => { e.preventDefault(); vwZoom(Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0018)), e.clientX, e.clientY); }, { passive: false });
  vw.addEventListener('dblclick', e => { if (e.target.closest('.vwb')) return; if (V.s > V.fit * 1.01) vwFit(); else vwZoom(1 / V.s, e.clientX, e.clientY); });
  let pinch = 0;
  vw.addEventListener('pointerdown', e => { if (e.target.closest('.vwb')) return; vw.setPointerCapture(e.pointerId); V.ptr.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
  vw.addEventListener('pointermove', e => {
    const p = V.ptr.get(e.pointerId); if (!p) return;
    if (V.ptr.size === 1) { V.x += e.clientX - p[0]; V.y += e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; vwApply(); return; }
    p[0] = e.clientX; p[1] = e.clientY; const [a, b] = [...V.ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch) vwZoom(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d;
  });
  const up = e => { V.ptr.delete(e.pointerId); pinch = 0; };
  vw.addEventListener('pointerup', up); vw.addEventListener('pointercancel', up);
  addEventListener('resize', () => { if (!vw.hidden) vwFit(); });
  vw.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeViewer(); }
    else if (e.key === '+' || e.key === '=') vwZoom(1.25, innerWidth / 2, innerHeight / 2);
    else if (e.key === '-') vwZoom(.8, innerWidth / 2, innerHeight / 2);
    else if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === $('#vwx') ? $('#vw1') : $('#vwx')).focus(); }
  });
}

export function preview(o) {
  const c = $('#pv'), pw = Math.min(1440, Math.round((c.clientWidth || 1440) * (devicePixelRatio || 1))); // backing store = CSS width x DPR, 16:9
  if (c.width !== pw) { c.width = pw; c.height = Math.round(pw * 9 / 16); }
  const x = c.getContext('2d'), w = c.width, h = c.height;
  x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.fillStyle = '#03020a'; x.fillRect(0, 0, w, h);
  const R = rnd(3); for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(255,255,255,${R() * .6})`; x.fillRect(R() * w, R() * h, w / 680, w / 680); }
  const src = o.photoImg || o.discCanvas || o.cv;
  if (o.photoImg) { const im = o.photoImg, s = Math.max(w / im.width, h / im.height); x.drawImage(im, (w - im.width * s) / 2, (h - im.height * s) / 2, im.width * s, im.height * s); }
  else if ((o.tex || o.kind === 'sun') && drawGlobe(x, o, w, h, o.pvReady ||= () => { if (app.sel === o && !o.photoImg) preview(o); })) { /* lit globe from the real map ('wait': it is loading, redrawn when ready) */ }
  else if (!o.tex && drawCard(x, o, w, h)) { /* star disc, black hole, pulsar, nebula or galaxy card */ }
  else if (src && !o.tex) {
    const s = o.discCanvas ? h * 1.15 : h * .98; x.globalCompositeOperation = 'lighter';
    if (o.discCanvas) { x.save(); x.translate(w / 2, h / 2); x.scale(1, Math.max(.25, Math.cos(o.inc || 0))); x.drawImage(src, -s / 2, -s / 2, s, s); x.restore(); }
    else x.drawImage(src, w / 2 - s / 2, h / 2 - s / 2, s, s);
  } else {
    const t = document.createElement('canvas'), z = Math.round(h * .56); t.width = t.height = z; const tx = t.getContext('2d'); // tint the glow alone, not the whole card
    tx.drawImage(glowC, 0, 0, z, z); tx.globalCompositeOperation = 'source-atop'; tx.fillStyle = o.col || '#9fd8ff'; tx.globalAlpha = .55; tx.fillRect(0, 0, z, z);
    x.globalCompositeOperation = 'lighter'; x.drawImage(t, w / 2 - z / 2, h / 2 - z / 2); x.globalCompositeOperation = 'source-over';
  }
}

// ---- tour ----
let tour = null;
export function stopTour() { if (tour) { clearTimeout(tour.t); tour = null; $('#tour').textContent = 'Tour'; $('#tour').setAttribute('aria-pressed', 'false'); $('#tctl').hidden = true; } }
function tourUi() { $('#tctl').hidden = !tour; if (!tour) return; $('#tcn').textContent = `${tour.i + 1}/${TOUR.length}`; $('#tpp').textContent = tour.paused ? '▶' : '❚❚'; $('#tpp').setAttribute('aria-label', tour.paused ? 'Resume tour' : 'Pause tour'); }
function tourGo(i) { clearTimeout(tour.t); tour.i = (i + TOUR.length) % TOUR.length; select(app.byId(TOUR[tour.i]), true); tourUi(); }
export function onArrive() { // dwell grows with the text: ~4 s + 60 ms per character
  if (!tour || tour.paused) return; const o = app.byId(TOUR[tour.i]); clearTimeout(tour.t);
  tour.t = setTimeout(() => { if (tour && !tour.paused) tourGo(tour.i + 1); }, 4000 + 60 * (o?.txt || '').length);
}

// ---- per-frame overlays ----
const show = (o, v) => { if (o.vis !== v) { o.vis = v; o.el.style.display = v ? 'flex' : 'none'; } };
const FAR = { star: 1, deep: 1, nebula: 1, cluster: 1, galaxy: 1, bh: 1, pulsar: 1 };
// is the segment eye -> o (view units) blocked by the sphere oc = [x, y, z, r]? (the sphere's own body is never hidden)
function behind(oc, e, o) {
  if (!oc) return false;
  const tx = o.rp[0] - e.x, ty = o.rp[1] - e.y, tz = o.rp[2] - e.z, cx = oc[0] - e.x, cy = oc[1] - e.y, cz = oc[2] - e.z;
  const L2 = tx * tx + ty * ty + tz * tz, t = (cx * tx + cy * ty + cz * tz) / L2;
  if (t <= 0 || L2 < (cx * cx + cy * cy + cz * cz) * .999999) return false; // sphere behind the eye, or o (e.g. the focus itself) is nearer
  const k = Math.min(t, 1), dx = cx - k * tx, dy = cy - k * ty, dz = cz - k * tz;
  return dx * dx + dy * dy + dz * dz < oc[3] * oc[3];
}
let PL = [];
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
    if (behind(app.occ, cam.position, o)) { show(o, false); continue; }
    o.sx = (v.x + 1) / 2 * W; o.sy = (1 - v.y) / 2 * H;
    o.scr = o.kind !== 'region' && (D <= o.vmax * 3 || o.app > 2);
    const far = Math.hypot(dx, dy, dz) * D; // true eye distance (ly)
    // distant stars and deep-sky objects stay unlabelled at close scales
    if (o === app.sel || (D >= o.vmin && Math.max(D, far) <= o.vmax && !(FAR[o.kind] && far > D * 1000))) cand.push(o); else show(o, false);
  }
  cand.sort((a, b) => (b === app.sel) - (a === app.sel) || b.pri - a.pri || b.s - a.s);
  let np = 0; // placed boxes as flat [x, y, w] triples (no per-label allocations)
  for (let c = 0; c < cand.length; c++) {
    const o = cand[c], x = Math.round(o.sx - 6), y = Math.round(o.sy - 8);
    if (y < topB || y + 22 > hudT) { show(o, false); continue; } // keep out of the top bar, chips and HUD
    let hit = false; for (let k = 0; k < np; k += 3) if (x < PL[k] + PL[k + 2] && x + o.lw > PL[k] && Math.abs(y - PL[k + 1]) < 22) { hit = true; break; }
    if (hit) { show(o, false); continue; }
    PL[np] = x; PL[np + 1] = y; PL[np + 2] = o.lw; np += 3; show(o, true);
    if (o.lx !== x || o.ly !== y) { o.lx = x; o.ly = y; o.el.style.transform = `translate(${x}px,${y}px)`; }
  }
}
let lastLv = '', lastFov = '', zsEl;
export function updateHud(logD, D, th, aspect, zDrag, alt = 0) {
  const lv = LV.find(l => logD < l[0]);
  if (lv[1] !== lastLv) { lastLv = lv[1]; $('#lv').textContent = lv[1]; document.querySelectorAll('.chip').forEach(c => { const on = c.dataset.id === lv[2]; c.classList.toggle('on', on); if (on) c.setAttribute('aria-current', 'true'); else c.removeAttribute('aria-current'); }); }
  // near a surface (tilted view) the width "across" means nothing: show the height above the ground instead
  const fv = alt ? 'Altitude ≈ ' + fmt(alt) : 'View ≈ ' + fmt(2 * D * th * aspect) + ' across';
  if (fv !== lastFov) { lastFov = fv; $('#fov').textContent = fv; (zsEl ||= $('#zs')).setAttribute('aria-valuetext', lv[1] + ', ' + fv.toLowerCase()); }
  if (!zDrag) { const z = zsEl ||= $('#zs'); if (Math.abs(+z.value - logD) > .001) z.value = logD; }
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
  const L = [['solar', 'Planets, moons & belts'], ['stars', 'Stars (real catalogue)'], ['exo', 'Exoplanets & host stars'], ['compact', 'Black holes & pulsars'], ['nebula', 'Nebulae & clusters'], ['galaxy', 'Galaxies'], ['craft', 'Spacecraft'], ['orbits', 'Orbit lines'], ['labels', 'Labels'], ['live', 'Today’s satellite images']];
  const box = $('#layers');
  box.innerHTML = '<b>Show</b>' + L.map(([k, n]) => `<label><input type="checkbox" data-k="${k}" checked> ${n}</label>`).join('');
  box.onchange = e => { const k = e.target.dataset.k; if (k) app.layers[k] = e.target.checked; };
  $('#lay').onclick = e => { e.stopPropagation(); box.hidden = !box.hidden; $('#lay').setAttribute('aria-expanded', !box.hidden); };
  addEventListener('pointerdown', e => { if (!box.hidden && !box.contains(e.target) && e.target !== $('#lay')) { box.hidden = true; $('#lay').setAttribute('aria-expanded', 'false'); } });
}
let lastDate = '', lastSp = -1;
const DATE_FMT = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
let lastDay = NaN, tdEl, tpEl, tsEl;
export function updateTime(sim) {
  const dn = Math.floor(sim.t + .5); // UTC calendar day (J2000 is noon): format only when the displayed date changes
  if (dn !== lastDay) {
    lastDay = dn; const d = new Date(J2000 + (dn - .5) * 864e5), y = d.getUTCFullYear();
    const txt = y > 9999 ? `Year ${y.toLocaleString('en-US')}` : DATE_FMT.format(d);
    if (txt !== lastDate) { lastDate = txt; (tdEl ||= $('#td')).textContent = txt; }
  }
  if (sim.speed !== lastSp) { lastSp = sim.speed; tpEl ||= $('#tp'); tpEl.textContent = sim.speed ? '❚❚' : '▶'; tpEl.setAttribute('aria-label', sim.speed ? 'Pause time' : 'Play time'); (tsEl ||= $('#ts')).textContent = app.SPEEDS[sim.speed][1]; }
}

// ---- one-time tips toast
function initTips() {
  try { if (localStorage.getItem('df-tips')) return; } catch { return; }
  const t = $('#toast'), touch = matchMedia('(pointer:coarse)').matches;
  t.firstChild.textContent = touch ? 'Tip: drag to look around, pinch or use the slider to zoom, tap any object to fly to it. Fly turns on free flight.' : 'Tip: scroll to zoom, drag to look around, press / to search, F for free flight, and click any object to fly to it.';
  const done = () => { t.hidden = true; try { localStorage.setItem('df-tips', '1'); } catch { } };
  t.lastChild.onclick = done; setTimeout(() => { t.hidden = false; setTimeout(done, 20000); }, 3500);
}
