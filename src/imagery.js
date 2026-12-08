// Real telescope imagery: NASA Image Library (desktop/dev), a bundled manifest, and user-attached files.
const API = 'https://images-api.nasa.gov';
export const state = { online: false, auto: true };

export async function probe() {
  try {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 5000);
    const r = await fetch(`${API}/search?q=nebula&media_type=image&page_size=1`, { signal: c.signal });
    clearTimeout(t); state.online = r.ok;
  } catch { state.online = false; }
  return state.online;
}

const cache = new Map();
export async function search(q) {
  if (cache.has(q)) return cache.get(q);
  const r = await fetch(`${API}/search?q=${encodeURIComponent(q)}&media_type=image&page_size=12`);
  const j = await r.json();
  const items = (j.collection?.items || []).filter(it => it.data?.[0]?.nasa_id).map(it => ({
    id: it.data[0].nasa_id, title: it.data[0].title || q,
    thumb: (it.links?.[0]?.href || '').replace(/^http:/, 'https:'),
  }));
  cache.set(q, items);
  return items;
}

// Highest useful resolution: the original when it is a JPG/PNG that is not huge, else ~large, then smaller sizes.
// (The asset list rarely has ~large; ~orig is usually the only full-size file.) Size is checked with a HEAD request.
const MAX_BYTES = 30e6;
export async function largeUrl(id) {
  const r = await fetch(`${API}/asset/${encodeURIComponent(id)}`);
  const j = await r.json();
  const u = (j.collection?.items || []).map(i => i.href.replace(/^http:/, 'https:')).filter(h => /\.(jpe?g|png)$/i.test(h));
  const orig = u.find(h => /~orig\./i.test(h));
  if (orig) {
    try {
      const h = await fetch(orig, { method: 'HEAD' });
      const n = +h.headers.get('content-length') || 0;
      if (h.ok && (!n || n <= MAX_BYTES)) return orig;
    } catch { return orig; }
  }
  return u.find(h => /~large\./i.test(h)) || u.find(h => /~medium\./i.test(h)) || u.find(h => /~small\./i.test(h)) || orig || u[0];
}
export async function blobOf(url) { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r.blob(); }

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
export async function idbPut(k, v) { await ready; try { db && db.transaction('img', 'readwrite').objectStore('img').put(v, k); } catch { } }
export async function idbDel(k) { await ready; try { db && db.transaction('img', 'readwrite').objectStore('img').delete(k); } catch { } }
