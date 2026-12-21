// Real telescope imagery: NASA Image Library (desktop/dev), a bundled manifest, and user-attached files.
const API = 'https://images-api.nasa.gov';
export const state = { online: false, auto: true, checked: false, why: '' };

// fetch with a timeout (ms); aborts the request when it expires.
export async function fetchT(url, opts = {}, ms = 12000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { return await fetch(url, { ...opts, signal: c.signal }); }
  catch (e) { throw e.name === 'AbortError' ? new Error('timed out') : e; }
  finally { clearTimeout(t); }
}
// Like fetchT, but the timeout keeps running until the body is read (a stalled download aborts too). Resolves { r, blob }; throws on !ok.
export async function fetchBlobT(url, opts = {}, ms = 12000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { ...opts, signal: c.signal }); if (!r.ok) throw new Error(url + ' ' + r.status); return await r.blob(); }
  catch (e) { throw e.name === 'AbortError' ? new Error('timed out') : e; }
  finally { clearTimeout(t); }
}
// state.why explains a failed probe: 'offline' (no network), 'timeout', or 'unavailable' (service/network refused it).
let probing = null;
export function probe() {
  return probing || (probing = (async () => {
    try { const r = await fetchT(`${API}/search?q=nebula&media_type=image&page_size=1`, {}, 6000); state.online = r.ok; state.why = r.ok ? '' : 'unavailable'; }
    catch (e) { state.online = false; state.why = navigator.onLine === false ? 'offline' : e.message === 'timed out' ? 'timeout' : 'unavailable'; }
    state.checked = true; probing = null; return state.online;
  })());
}

const cache = new Map();
export const NOT = /technician|engineer|clean ?room|assembl|install|integrat|mirror segment|launch|rocket|team|worker|scientist|facility|testing|test |hangar|crane|briefing|press|conference|diagram|illustration|artist|concept|chart|logo|poster|exhibit|infographic|\bgraphs?\b|timeline|\bplots?\b|\bspectr(um|a)\b|comparison|years ago|animation|simulation|\brender|\bmodel\b|labell?ed|annotated/i;
export const badTitle = t => NOT.test(t || '');
export async function search(q) {
  if (cache.has(q)) return cache.get(q);
  const r = await fetchT(`${API}/search?q=${encodeURIComponent(q)}&media_type=image&page_size=40`);
  if (!r.ok) throw new Error('NASA Image Library ' + r.status); // failures are never cached
  const j = await r.json();
  // only sky pictures: drop photos of hardware, people, launches and diagrams
  const SKY = /\b(galax\w*|nebula\w*|stars?|stellar|clusters?|hubble|webb|jwst|spitzer|chandra|galex|wise|herschel|planck|nustar|telescope|planets?|moons?|lunar|mars|jupiter|saturn|uranus|neptune|pluto|mercury|venus|sun|solar|comets?|asteroids?|supernova\w*|black holes?|pulsars?|quasars?|cosmic|universe|infrared|x-rays?|ultraviolet|mosaic|orbiter|voyager|cassini|juno|messenger|milky way)\b/i;
  const txt = it => (it.data[0].title || '') + ' ' + (it.data[0].keywords || []).join(' '); // descriptions are too noisy to trust
  const IDT = /^(KSC|JSC|GRC|MSFC|AFRC|ARC|LARC|LRC|GSFC|HQ|SSC|JPL|S\d{2}|ISS\d{3})[-_ ]?\d/i;
  const items = (j.collection?.items || []).filter(it => it.data?.[0]?.nasa_id && !IDT.test(it.data[0].title || '') && SKY.test(txt(it)) && !NOT.test((it.data[0].title || '') + ' ' + (it.data[0].description || '').slice(0, 300) + ' ' + (it.data[0].keywords || []).join(' '))).slice(0, 12).map(it => ({
    id: it.data[0].nasa_id, title: it.data[0].title || q,
    thumb: (it.links?.[0]?.href || '').replace(/^http:/, 'https:'),
  }));
  cache.set(q, items);
  return items;
}

// Web: images-assets.nasa.gov sends no CORS header, so files can't be read as data in a browser, only shown as plain images.
// A screen-sized copy is enough for that (the original can be tens of MB on a phone).
export async function viewUrl(id) {
  const r = await fetchT(`${API}/asset/${encodeURIComponent(id)}`); if (!r.ok) throw new Error('NASA Image Library ' + r.status);
  const u = ((await r.json()).collection?.items || []).map(i => i.href.replace(/^http:/, 'https:')).filter(h => /\.(jpe?g|png)$/i.test(h));
  return u.find(h => /~large\./i.test(h)) || u.find(h => /~medium\./i.test(h)) || u.find(h => /~orig\./i.test(h)) || u[0] || null;
}
// Highest useful resolution: the original when it is a JPG/PNG that is not huge, else ~large, then smaller sizes.
// (The asset list rarely has ~large; ~orig is usually the only full-size file.) Size is checked with a HEAD request.
const MAX_BYTES = 30e6;
// Full-screen viewer: always the original file (shown as a plain image, so no CORS or size limit applies).
export async function origUrl(id) {
  const r = await fetchT(`${API}/asset/${encodeURIComponent(id)}`); if (!r.ok) throw new Error('NASA Image Library ' + r.status);
  const u = ((await r.json()).collection?.items || []).map(i => i.href.replace(/^http:/, 'https:')).filter(h => /\.(jpe?g|png|tiff?)$/i.test(h));
  return u.find(h => /~orig\.(jpe?g|png)$/i.test(h)) || u.find(h => /~large\./i.test(h)) || u.find(h => /~medium\./i.test(h)) || null;
}
export async function largeUrl(id) {
  const r = await fetchT(`${API}/asset/${encodeURIComponent(id)}`);
  if (!r.ok) throw new Error('NASA Image Library ' + r.status);
  const j = await r.json();
  const u = (j.collection?.items || []).map(i => i.href.replace(/^http:/, 'https:')).filter(h => /\.(jpe?g|png)$/i.test(h));
  const orig = u.find(h => /~orig\./i.test(h));
  if (orig) {
    try {
      const h = await fetchT(orig, { method: 'HEAD' }, 8000);
      const n = +h.headers.get('content-length') || 0;
      if (h.ok && (!n || n <= MAX_BYTES)) return orig;
    } catch { return orig; }
  }
  return u.find(h => /~large\./i.test(h)) || u.find(h => /~medium\./i.test(h)) || u.find(h => /~small\./i.test(h)) || orig || u[0];
}
export async function blobOf(url, ms = 90000) { return fetchBlobT(url, {}, ms); }

// Images placed in public/images/ and listed in manifest.json ship with the app: {"orion": "orion.jpg", ...}
export async function manifest() {
  try { const r = await fetch('./images/manifest.json'); return r.ok ? await r.json() : {}; } catch { return {}; }
}

// Per-device cache of chosen images (IndexedDB). Fails quietly where storage is unavailable.
let db = null;
const ready = new Promise(res => {
  try {
    const rq = indexedDB.open('deepfield', 2);
    rq.onupgradeneeded = () => { if (!rq.result.objectStoreNames.contains('img')) rq.result.createObjectStore('img'); };
    rq.onsuccess = () => { db = rq.result; res(); }; rq.onerror = () => res();
  } catch { res(); }
});
export async function idbGet(k) {
  await ready; if (!db) return null;
  return new Promise(res => { try { const r = db.transaction('img').objectStore('img').get(k); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); } catch { res(null); } });
}
// Resolves true when stored; false on quota errors or when storage is unavailable.
export async function idbPut(k, v) {
  await ready; if (!db) return false;
  return new Promise(res => { try { const t = db.transaction('img', 'readwrite'); t.objectStore('img').put(v, k); t.oncomplete = () => res(true); t.onerror = t.onabort = () => res(false); } catch { res(false); } });
}
// Delete entries whose key starts with prefix and whose .at is older than maxAge ms.
export async function idbPrune(prefix, maxAge) {
  await ready; if (!db) return;
  try { const st = db.transaction('img', 'readwrite').objectStore('img'), old = Date.now() - maxAge;
    st.openCursor().onsuccess = e => { const c = e.target.result; if (!c) return; if (String(c.key).startsWith(prefix) && !(c.value?.at > old)) c.delete(); c.continue(); }; } catch { }
}
export async function idbDel(k) { await ready; try { db && db.transaction('img', 'readwrite').objectStore('img').delete(k); } catch { } }
