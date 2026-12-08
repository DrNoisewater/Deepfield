// Real equirectangular surface maps for Solar System bodies (ids as in src/solar.js).
// Only URLs verified with curl (HTTP 200/206, image content type) are listed: earth, moon, jupiter, europa. Every other body keeps
// its procedural texture. Candidates found on Commons but NOT yet verified (Wikimedia rate-limited us), to add later:
// Mercury MD3Color 32ppd, Mars Viking MDIM21 ClrMosaic 1km (+ MOLA HiRes bump), Io SIMP0 med, Titan 'Map of Titan cropped',
// Enceladus PIA14937, Ceres PIA19606 Unannotated, Pluto 'color mapmosaic', Triton Map, Deimos map by Askaniy (CC BY-SA). The Sun has live SDO imagery instead (live.js).
//
// Each entry: { color, night?, clouds?, spec?, bump?, ring?, credit, license, page }.
// Each layer maps a quality tier to a URL: { 2048, 4096, 8192 }. Wikimedia only serves fixed thumbnail widths (1920, 3840 px work; 2048/4096/8192 give HTTP 400).
// Where the source is smaller than a tier, that tier is the original file. All hosts listed are reachable from the browser with CORS
// (Wikimedia, GIBS) except SVS (moon), which needs the Electron header rewrite in electron/main.cjs.
import { idbGet, idbPut } from './imagery.js';

const SVS = 'https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/';
const g = (layer, w) => 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1'
  + `&LAYERS=${layer}&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=${w}&HEIGHT=${w / 2}`;

export const MAPS = {
  earth: {
    color: { 2048: g('BlueMarble_ShadedRelief_Bathymetry', 2048), 4096: g('BlueMarble_ShadedRelief_Bathymetry', 4096), 8192: g('BlueMarble_ShadedRelief_Bathymetry', 8192) },
    night: { 2048: g('VIIRS_Black_Marble', 2048), 4096: g('VIIRS_Black_Marble', 4096), 8192: g('VIIRS_Black_Marble', 8192) },
    credit: 'NASA Earth Observatory / GIBS (Blue Marble Next Generation with shaded relief and bathymetry; VIIRS Black Marble night lights)', license: 'Public domain (NASA)',
    page: 'https://nasa-gibs.github.io/gibs-api-docs/available-visualizations/',  // CORS: yes. Live true-colour alternative: live.js earthToday()
  },
  moon: {
    color: { 2048: SVS + 'lroc_color_poles_1k.jpg', 4096: SVS + 'lroc_color_poles_1k.jpg', 8192: SVS + 'lroc_color_poles_1k.jpg' }, // only 1k as JPG (4k is TIFF)
    bump: { 2048: SVS + 'ldem_3_8bit.jpg', 4096: SVS + 'ldem_3_8bit.jpg', 8192: SVS + 'ldem_3_8bit.jpg' },
    credit: 'NASA Scientific Visualization Studio, CGI Moon Kit (LROC colour mosaic, LOLA elevation); NASA/GSFC/Arizona State University', license: 'Public domain (NASA)',
    page: 'https://svs.gsfc.nasa.gov/4720/',  // SVS sends no useful CORS header: desktop app only
  },
  jupiter: {
    color: { 2048: 'https://upload.wikimedia.org/wikipedia/commons/1/1e/Jupiter_Cylindrical_Map_-_Dec_2000_PIA07782.jpg', 4096: 'https://upload.wikimedia.org/wikipedia/commons/1/1e/Jupiter_Cylindrical_Map_-_Dec_2000_PIA07782.jpg', 8192: 'https://upload.wikimedia.org/wikipedia/commons/1/1e/Jupiter_Cylindrical_Map_-_Dec_2000_PIA07782.jpg' },
    credit: 'NASA / JPL / Space Science Institute (Cassini ISS cylindrical map, Dec 2000)', license: 'Public domain (NASA)',
    page: 'https://commons.wikimedia.org/wiki/File:Jupiter_Cylindrical_Map_-_Dec_2000_PIA07782.jpg',
  },
  europa: {
    color: { 2048: 'https://upload.wikimedia.org/wikipedia/commons/2/26/Europa_Voyager_GalileoSSI_global_mosaic.jpg', 4096: 'https://upload.wikimedia.org/wikipedia/commons/2/26/Europa_Voyager_GalileoSSI_global_mosaic.jpg', 8192: 'https://upload.wikimedia.org/wikipedia/commons/2/26/Europa_Voyager_GalileoSSI_global_mosaic.jpg' },
    credit: 'USGS / NASA PDS (Voyager and Galileo SSI global mosaic)', license: 'Public domain (USGS/NASA)',
    page: 'https://commons.wikimedia.org/wiki/File:Europa_Voyager_GalileoSSI_global_mosaic.jpg',
  },
};

export const TIERS = [2048, 4096, 8192];
// Pick a quality tier from the GPU's max texture size (renderer.capabilities.maxTextureSize) and an optional cap.
export function qualityFor(maxTextureSize = 4096, cap = 8192) {
  const m = Math.min(maxTextureSize, cap);
  return m >= 8192 ? 8192 : m >= 4096 ? 4096 : 2048;
}
export const hasMap = (id, layer = 'color') => !!MAPS[id]?.[layer];
export const mapInfo = id => MAPS[id] ? { credit: MAPS[id].credit, license: MAPS[id].license, page: MAPS[id].page } : null;

// URL for a layer at (at most) the requested quality; falls back to lower tiers.
export function mapUrl(id, layer = 'color', quality = 4096) {
  const l = MAPS[id]?.[layer]; if (!l) return null;
  const tiers = TIERS.filter(t => t <= quality); if (!tiers.length) tiers.push(TIERS[0]);
  for (let i = tiers.length - 1; i >= 0; i--) if (l[tiers[i]]) return l[tiers[i]];
  return null;
}

// Download a map (once) and cache the Blob in IndexedDB. Resolves null when the body/layer has no real map or the download fails,
// so callers just keep the procedural texture. Tries lower tiers if a higher one fails.
const inflight = new Map();
export async function loadMap(id, layer = 'color', quality = 4096) {
  const l = MAPS[id]?.[layer]; if (!l) return null;
  const tiers = TIERS.filter(t => t <= quality && l[t]).reverse();
  if (!tiers.length && l[TIERS[0]]) tiers.push(TIERS[0]);
  const seen = new Set();
  for (const t of tiers) {
    const url = l[t]; if (seen.has(url)) continue; seen.add(url);
    const key = `map:${id}:${layer}:${url}`;
    const hit = await idbGet(key);
    if (hit instanceof Blob && hit.size > 1000) return hit;
    if (!inflight.has(key)) {
      inflight.set(key, (async () => {
        try {
          const r = await fetch(url);
          if (!r.ok) return null;
          const b = await r.blob();
          if (!/^image\//.test(b.type) || b.size < 1000) return null;
          idbPut(key, b);
          return b;
        } catch { return null; } finally { setTimeout(() => inflight.delete(key), 0); }
      })());
    }
    const b = await inflight.get(key);
    if (b) return b;
  }
  return null;
}
