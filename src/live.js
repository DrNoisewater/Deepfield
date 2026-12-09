// Live imagery from NASA. Every function resolves to { blob?, url, date, title, credit } and caches for its refresh period
// (in memory and in IndexedDB), so repeated calls are cheap and offline use falls back to the last good copy.
// CORS: GIBS, EPIC's API and api.nasa.gov send Access-Control-Allow-Origin: *. SDO images and the EPIC archive images do NOT,
// so they only work as WebGL textures / blobs in the Electron app (see electron/main.cjs); as plain <img> they work anywhere.
import { idbGet, idbPut, idbPrune, fetchT } from './imagery.js';

const mem = new Map();
const HOUR = 36e5, urls = new Map();
let pruned = false;

async function cached(key, maxAge, make, wantBlob = true) {
  if (!pruned) { pruned = true; idbPrune('live:', 7 * 24 * HOUR); } // keep ~7 days of live feeds
  const m = mem.get(key);
  if (m && Date.now() - m.at < maxAge) return m.v;
  const stored = await idbGet('live:' + key);
  if (stored && Date.now() - stored.at < maxAge) { const v = revive(stored, key); mem.set(key, { at: stored.at, v }); return v; }
  try {
    const v = await make(); track(key, v.url);
    const at = Date.now();
    mem.set(key, { at, v });
    idbPut('live:' + key, { at, blob: v.blob || null, meta: { url: v.remote || v.url, date: v.date, title: v.title, credit: v.credit, page: v.page } });
    return v;
  } catch (e) {
    if (stored) return revive(stored, key); // stale beats nothing
    throw e;
  }
}
function track(key, url) { // one live object URL per key: revoke the one it replaces
  const old = urls.get(key); if (old && old !== url) URL.revokeObjectURL(old);
  if (url && url.startsWith('blob:')) urls.set(key, url);
}
function revive(s, key) {
  const o = { ...s.meta, blob: s.blob || undefined };
  if (s.blob) { o.remote = s.meta.url; o.url = URL.createObjectURL(s.blob); track(key, o.url); }
  return o;
}
async function getBlob(url, timeout = 60000) {
  const r = await fetchT(url, {}, timeout); if (!r.ok) throw new Error(url + ' ' + r.status); return r.blob();
}
const ymd = d => d.toISOString().slice(0, 10);

// ---- Earth today: NASA GIBS true-colour global map (equirectangular), yesterday UTC; today's swath is only partly filled.
export const EARTH_LAYERS = {
  noaa20: 'VIIRS_NOAA20_CorrectedReflectance_TrueColor',
  noaa21: 'VIIRS_NOAA21_CorrectedReflectance_TrueColor',
  aqua: 'MODIS_Aqua_CorrectedReflectance_TrueColor',
  terra: 'MODIS_Terra_CorrectedReflectance_TrueColor',
  viirs: 'VIIRS_SNPP_CorrectedReflectance_TrueColor', // Suomi NPP: no imagery after 2026-11-02 (checked Dec 2026), kept as a last resort
};
export function gibsUrl(layer, date, w = 4096, h = w / 2, fmt = 'image/jpeg') {
  return 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1'
    + `&LAYERS=${layer}&STYLES=&FORMAT=${fmt}&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=${w}&HEIGHT=${h}` + (date ? `&TIME=${date}` : '');
}
// Satellites retire and have outages: GIBS then answers with an all-black image, not an error. Try satellites and days in order and keep
// the first image big enough to hold real data (a black 4096x2048 JPEG is ~50 KB, a real one 1.5 MB+).
export function earthToday({ layer = 'auto', width = 4096 } = {}) {
  return cached(`earth:${layer}:${width}:${ymd(new Date(Date.now() - 24 * HOUR))}`, 6 * HOUR, async () => {
    const sats = layer === 'auto' ? ['noaa20', 'noaa21', 'aqua', 'terra', 'viirs'] : [layer], min = width * width / 2 * .04;
    for (const back of [1, 2]) for (const sat of sats) {
      const day = ymd(new Date(Date.now() - back * 24 * HOUR)), remote = gibsUrl(EARTH_LAYERS[sat] || sat, day, width);
      let blob; try { blob = await getBlob(remote, 90000); } catch { continue; }
      if (blob.size < min || !/^image\//.test(blob.type)) continue;
      return { blob, url: URL.createObjectURL(blob), remote, date: day, title: `Earth, ${day} (true colour)`,
        credit: 'NASA EOSDIS GIBS / Worldview, ' + (sat.startsWith('noaa') ? sat.toUpperCase().replace('NOAA', 'NOAA-') + ' VIIRS' : sat === 'viirs' ? 'Suomi NPP VIIRS' : 'MODIS ' + sat) + ' (public domain)',
        page: 'https://worldview.earthdata.nasa.gov/' };
    }
    throw new Error('no satellite image with data for the last two days');
  });
}

// ---- Earth full disc: latest DSCOVR EPIC natural-colour frame.
export function earthDisc({ collection = 'natural' } = {}) {
  return cached('epic:' + collection, 2 * HOUR, async () => {
    const r = await fetchT(`https://epic.gsfc.nasa.gov/api/${collection}`);
    if (!r.ok) throw new Error('EPIC ' + r.status);
    const list = await r.json();
    if (!list.length) throw new Error('EPIC empty');
    const x = list.reduce((a, b) => (b.date > a.date ? b : a));
    const [d] = x.date.split(' ');
    const remote = `https://epic.gsfc.nasa.gov/archive/${collection}/${d.replace(/-/g, '/')}/jpg/${x.image}.jpg`;
    const blob = await getBlob(remote);
    return { blob, url: URL.createObjectURL(blob), remote, date: x.date + ' UTC', title: 'Earth from DSCOVR/EPIC, ' + x.date + ' UTC',
      credit: 'NASA / NOAA / DSCOVR EPIC team (public domain)', page: 'https://epic.gsfc.nasa.gov/', meta: x };
  });
}

// ---- Sun now: latest SDO images. Keys: wavelength or instrument. Updates every ~15 min.
export const SUN_BANDS = {
  '0171': 'AIA 171 Å (corona, 600,000 K)', '0193': 'AIA 193 Å (corona and flares)', '0304': 'AIA 304 Å (chromosphere, prominences)',
  '0211': 'AIA 211 Å (active regions)', '0131': 'AIA 131 Å (flares)', '0335': 'AIA 335 Å (active regions)', '0094': 'AIA 94 Å (flares)',
  '1600': 'AIA 1600 Å (transition region)', 'HMII': 'HMI intensitygram (visible light, sunspots)', 'HMIB': 'HMI magnetogram',
  '211193171': 'AIA 211-193-171 composite',
};
export function sunNow(band = '0304', size = 4096) {
  return cached(`sun:${band}:${size}`, 15 * 60e3, async () => {
    const remote = `https://sdo.gsfc.nasa.gov/assets/img/latest/latest_${size}_${band}.jpg`;
    const blob = await getBlob(remote);
    const lm = new Date(); // SDO sends no CORS-exposed Last-Modified; the image is at most ~15 min old
    return { blob, url: URL.createObjectURL(blob), remote, date: lm.toISOString().slice(0, 16).replace('T', ' ') + ' UTC (latest)',
      title: 'Sun now, ' + (SUN_BANDS[band] || band), credit: 'NASA / SDO and the AIA, EVE and HMI science teams (public domain)', page: 'https://sdo.gsfc.nasa.gov/' };
  });
}

// ---- Astronomy Picture of the Day (api.nasa.gov). DEMO_KEY is rate limited: on 429/5xx fall back to the last good copy.
// Video days return { video: true, url: <embed url>, thumb } with no blob.
export function apod({ key = 'DEMO_KEY' } = {}) {
  const day = ymd(new Date());
  return cached('apod:' + day, 6 * HOUR, async () => {
    const r = await fetchT(`https://api.nasa.gov/planetary/apod?api_key=${key}&thumbs=true`, {}, 15000);
    if (!r.ok) throw new Error('APOD ' + r.status + (r.status === 429 ? ' (DEMO_KEY rate limit; try again later)' : ''));
    const j = await r.json();
    const credit = (j.copyright ? '(c) ' + j.copyright.replace(/\s+/g, ' ').trim() + ' via ' : '') + 'NASA APOD';
    if (j.media_type !== 'image') {
      const thumb = j.thumbnail_url || null;
      return { video: true, url: j.url, thumb, date: j.date, title: j.title, credit, text: j.explanation, page: 'https://apod.nasa.gov/apod/' };
    }
    // Plain URLs only: an <img> shows them at once, no need to wait for (or CORS-fetch) the full-size blob.
    return { url: j.url, hd: j.hdurl || j.url, date: j.date, title: j.title, credit, text: j.explanation, page: 'https://apod.nasa.gov/apod/' };
  });
}

// Convenience for bodies.js: today's true-colour Earth as a Blob, ready for earth.setLiveMap(blob). Resolves null on any failure.
export async function earthLiveBlob(opts) { try { return (await earthToday(opts)).blob || null; } catch { return null; } }
