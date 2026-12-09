// Real equirectangular surface maps for Solar System bodies (ids as in src/solar.js).
// PRIMARY source: Solar System Scope maps (CC BY 4.0, see maps/CREDITS.md). 2048 px copies are bundled in public/maps (relative URL, always
// available); full-resolution copies (8192 or 4096) stream from the public repo at runtime (CORS *). Until the HD files exist on main the
// fetch fails and loadMap silently falls back to the 2K copy. HD is only requested by bodies.js when the body is large on screen.
// ALTERNATES (entry.alt[layer]): verified GIBS / Moon-kit / Jupiter / Europa maps from the earlier pass, used only when asked for explicitly
// (loadMap(id, layer, q, { alt: true })). Candidates found on Commons but NOT yet verified (Wikimedia rate-limited us), to add later:
// Mercury MD3Color 32ppd, Mars Viking MDIM21 ClrMosaic 1km (+ MOLA HiRes bump), Io SIMP0 med, Titan 'Map of Titan cropped',
// Enceladus PIA14937, Ceres PIA19606 Unannotated, Pluto 'color mapmosaic', Triton Map, Deimos map by Askaniy (CC BY-SA). The Sun also has live SDO imagery (live.js).
//
// Each entry: { color, night?, clouds?, spec?, normal?, ring?, alt?, credit, license, page }.
// Each layer maps a quality tier to a URL: { 2048, 4096, 8192 }; a missing tier falls back to the next lower one.
import { idbGet, idbPut } from './imagery.js';

const HD = 'https://raw.githubusercontent.com/DrNoisewater/Deepfield/main/maps/hd/';
const lo = n => `./maps/${n}.jpg`, hi = n => HD + n + '.jpg';
// 8192-wide HD file: serve it for both the 4096 and 8192 tiers (callers downscale auxiliary layers themselves)
const L8 = n => ({ 2048: lo(n), 4096: hi(n), 8192: hi(n) });
const L4 = n => ({ 2048: lo(n), 4096: hi(n) });
const L2 = n => ({ 2048: lo(n) });
const SSS = { credit: 'Solar System Scope textures (CC BY 4.0), based on NASA mission data', license: 'CC BY 4.0', page: 'https://www.solarsystemscope.com/textures/' };

const TREK = (credit, page) => ({ credit, license: 'Public domain (NASA/JPL/USGS/DLR data via NASA Trek)', page });
const SVS = 'https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/';
const g = (layer, w) => 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1'
  + `&LAYERS=${layer}&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=${w}&HEIGHT=${w / 2}`;
const WJ = 'https://upload.wikimedia.org/wikipedia/commons/1/1e/Jupiter_Cylindrical_Map_-_Dec_2000_PIA07782.jpg';
const WE = 'https://upload.wikimedia.org/wikipedia/commons/2/26/Europa_Voyager_GalileoSSI_global_mosaic.jpg';

export const MAPS = {
  sun: { color: L4('sun'), ...SSS },
  mercury: { color: L8('mercury'), ...SSS },
  venus: { color: L4('venus'), surface: L8('venus-surface'), ...SSS },
  earth: {
    color: L8('earth'), night: L8('earth-night'), clouds: L8('earth-clouds'), normal: L8('earth-normal'), spec: L8('earth-spec'), ...SSS,
    alt: {
      color: { 2048: g('BlueMarble_ShadedRelief_Bathymetry', 2048), 4096: g('BlueMarble_ShadedRelief_Bathymetry', 4096), 8192: g('BlueMarble_ShadedRelief_Bathymetry', 8192) },
      night: { 2048: g('VIIRS_Black_Marble', 2048), 4096: g('VIIRS_Black_Marble', 4096), 8192: g('VIIRS_Black_Marble', 8192) },
    },
    altCredit: 'NASA Earth Observatory / GIBS (Blue Marble Next Generation, VIIRS Black Marble), public domain. CORS: yes.',
  },
  moon: {
    color: L8('moon'), ...SSS,
    alt: { color: { 2048: SVS + 'lroc_color_poles_1k.jpg' }, bump: { 2048: SVS + 'ldem_3_8bit.jpg' } }, // SVS: no CORS, desktop app only
  },
  mars: { color: L8('mars'), ...SSS },
  jupiter: { color: L4('jupiter'), ...SSS, alt: { color: { 2048: WJ } } },
  saturn: { color: L4('saturn'), ring: { 2048: './maps/saturn-ring.png' }, ...SSS },
  uranus: { color: L2('uranus'), ...SSS },
  neptune: { color: L2('neptune'), ...SSS },
  milkyway: { color: L8('milkyway-sky'), ...SSS },
  pluto: { color: L4('pluto'), credit: 'NASA / Johns Hopkins APL / Southwest Research Institute (New Horizons global colour mosaic; recentred to 0 deg longitude, unseen south filled)', license: 'Public domain (NASA)', page: 'https://commons.wikimedia.org/wiki/File:Pluto_color_mapmosaic.jpg' },
  ceres: { color: L8('ceres'), ...TREK('NASA / JPL-Caltech / DLR (Dawn FC global mosaic 59 ppd, via NASA Ceres Trek)', 'https://trek.nasa.gov/ceres/') },
  vesta: { color: L8('vesta'), ...TREK('NASA / JPL-Caltech / DLR (Dawn FC HAMO true-colour mosaic 74 ppd, via NASA Vesta Trek)', 'https://trek.nasa.gov/vesta/') },
  titan: { color: L4('titan'), ...TREK('NASA / JPL-Caltech / Space Science Institute (Cassini ISS global mosaic PIA19658, via NASA Titan Trek; recentred to 0 deg longitude)', 'https://trek.nasa.gov/titan/') },
  enceladus: { color: L8('enceladus'), ...TREK('NASA / JPL-Caltech / Space Science Institute (Cassini ISS global mosaic 110 m, via NASA Icy Moons Trek)', 'https://trek.nasa.gov/icy-moons/') },
  dione: { color: L8('dione'), ...TREK('NASA / JPL-Caltech / SSI / USGS (Cassini-Voyager global mosaic 154 m, via NASA Icy Moons Trek)', 'https://trek.nasa.gov/icy-moons/') },
  rhea: { color: L8('rhea'), ...TREK('NASA / JPL-Caltech / SSI / DLR (Cassini ISS global basemap RH_120803, via NASA Icy Moons Trek)', 'https://trek.nasa.gov/icy-moons/') },
  tethys: { color: L8('tethys'), ...TREK('NASA / JPL-Caltech / SSI / USGS (Cassini global mosaic 293 m, via NASA Icy Moons Trek)', 'https://trek.nasa.gov/icy-moons/') },
  mimas: { color: L8('mimas'), ...TREK('NASA / JPL-Caltech / SSI / DLR (Cassini ISS global basemap MI_170630, via NASA Icy Moons Trek)', 'https://trek.nasa.gov/icy-moons/') },
  iapetus: { color: L4('iapetus'), ...TREK('NASA / JPL-Caltech / SSI / USGS (Cassini-Voyager global mosaic 783 m, via NASA Icy Moons Trek)', 'https://trek.nasa.gov/icy-moons/') },
  charon: { color: L4('charon'), credit: 'NASA / Johns Hopkins APL / Southwest Research Institute (New Horizons global map PIA19866, 2015 version; unseen south filled neutral grey)', license: 'Public domain (NASA)', page: 'https://photojournal.jpl.nasa.gov/catalog/PIA19866' },
  triton: { color: L4('triton'), credit: 'NASA / JPL / USGS / Paul Schenk, LPI (Voyager 2 global colour map PIA18668; unseen north filled neutral; longitude origin unverified)', license: 'Public domain (NASA)', page: 'https://photojournal.jpl.nasa.gov/catalog/PIA18668' },
  io: { color: L8('io'), credit: 'NASA / JPL / USGS (Io Galileo SSI / Voyager colour merged global mosaic 1 km)', license: 'Public domain (USGS/NASA)', page: 'https://astrogeology.usgs.gov/search/map/io_galileo_ssi_voyager_color_merged_global_mosaic_1km' },
  ganymede: { color: L8('ganymede'), credit: 'NASA / JPL / USGS / DLR (Ganymede Voyager - Galileo SSI global colour mosaic 1435 m, Kersten 2021; recentred to 0 deg)', license: 'Public domain (USGS/NASA)', page: 'https://astrogeology.usgs.gov/search/map/Ganymede/Voyager-Galileo/Ganymede_Voyager_GalileoSSI_Global_ClrMosaic_1435m' },
  callisto: { color: L8('callisto'), credit: 'NASA / JPL / USGS (Callisto Voyager - Galileo SSI global mosaic 1 km; recentred to 0 deg, small unimaged polar areas filled)', license: 'Public domain (USGS/NASA)', page: 'https://astrogeology.usgs.gov/search/map/callisto_voyager_galileo_ssi_global_mosaic_1km' },
  phobos: { color: L2('phobos'), credit: 'NASA 3D Resources (Phobos global map from Viking / Mars Express data)', license: 'Public domain (NASA)', page: 'https://github.com/nasa/NASA-3D-Resources' },
  deimos: { color: L2('deimos'), credit: 'NASA 3D Resources (Deimos global map from Viking data)', license: 'Public domain (NASA)', page: 'https://github.com/nasa/NASA-3D-Resources' },
  miranda: { color: L2('miranda'), credit: 'NASA 3D Resources (Miranda map from Voyager 2 images; Voyager saw only the southern hemisphere, the rest is filled with a neutral tone)', license: 'Public domain (NASA)', page: 'https://github.com/nasa/NASA-3D-Resources' },
  ariel: { color: L2('ariel'), credit: 'NASA 3D Resources (Ariel map from Voyager 2 images; Voyager saw only the southern hemisphere, the rest is filled with a neutral tone)', license: 'Public domain (NASA)', page: 'https://github.com/nasa/NASA-3D-Resources' },
  umbriel: { color: L2('umbriel'), credit: 'NASA 3D Resources (Umbriel map from Voyager 2 images; Voyager saw only the southern hemisphere, the rest is filled with a neutral tone)', license: 'Public domain (NASA)', page: 'https://github.com/nasa/NASA-3D-Resources' },
  titania: { color: L2('titania'), credit: 'NASA 3D Resources (Titania map from Voyager 2 images; Voyager saw only the southern hemisphere, the rest is filled with a neutral tone)', license: 'Public domain (NASA)', page: 'https://github.com/nasa/NASA-3D-Resources' },
  oberon: { color: L2('oberon'), credit: 'NASA 3D Resources (Oberon map from Voyager 2 images; Voyager saw only the southern hemisphere, the rest is filled with a neutral tone)', license: 'Public domain (NASA)', page: 'https://github.com/nasa/NASA-3D-Resources' },
  phoebe: { color: L2('phoebe'), credit: 'NASA / JPL / SSI (Cassini ISS map of Phoebe, PIA07775, cropped; unseen areas filled)', license: 'Public domain (NASA)', page: 'https://photojournal.jpl.nasa.gov/catalog/PIA07775' },
  europa: { color: L4('europa'), credit: 'USGS / NASA PDS (Voyager and Galileo SSI global mosaic, greyscale)', license: 'Public domain (USGS/NASA)',
    page: 'https://commons.wikimedia.org/wiki/File:Europa_Voyager_GalileoSSI_global_mosaic.jpg' },
};

export const TIERS = [2048, 4096, 8192];
// Pick a quality tier from the GPU's max texture size (renderer.capabilities.maxTextureSize) and an optional cap.
export function qualityFor(maxTextureSize = 4096, cap = 8192) {
  const m = Math.min(maxTextureSize, cap);
  return m >= 8192 ? 8192 : m >= 4096 ? 4096 : 2048;
}
export const hasMap = (id, layer = 'color') => !!MAPS[id]?.[layer];
export const mapInfo = id => MAPS[id] ? { credit: MAPS[id].credit, license: MAPS[id].license, page: MAPS[id].page } : null;
const layerOf = (id, layer, alt) => (alt ? MAPS[id]?.alt?.[layer] : MAPS[id]?.[layer]);

// URL for a layer at (at most) the requested quality; falls back to lower tiers.
export function mapUrl(id, layer = 'color', quality = 4096, alt = false) {
  const l = layerOf(id, layer, alt); if (!l) return null;
  const tiers = TIERS.filter(t => t <= quality); if (!tiers.length) tiers.push(TIERS[0]);
  for (let i = tiers.length - 1; i >= 0; i--) if (l[tiers[i]]) return l[tiers[i]];
  return null;
}

// Download a map (once) and cache the Blob in IndexedDB (remote files only; bundled ./maps files come from the HTTP cache).
// Resolves null when the body/layer has no map or every tier fails, so callers keep the procedural texture. Tries lower tiers if a higher one fails
// (this is how a missing HD file silently becomes the bundled 2K copy). loadMapTier also reports which tier answered.
const inflight = new Map();
export async function loadMapTier(id, layer = 'color', quality = 4096, opts = {}) {
  const l = layerOf(id, layer, opts.alt); if (!l) return null;
  const tiers = TIERS.filter(t => t <= quality && l[t]).reverse();
  if (!tiers.length && l[TIERS[0]]) tiers.push(TIERS[0]);
  const seen = new Set();
  for (const t of tiers) {
    const url = l[t]; if (seen.has(url)) continue; seen.add(url);
    const local = url.startsWith('./');
    const key = `map:${id}:${layer}:${url}`;
    if (!local) { const hit = await idbGet(key); if (hit instanceof Blob && hit.size > 1000) return { blob: hit, tier: t, url }; }
    if (!inflight.has(key)) {
      inflight.set(key, (async () => {
        try {
          const r = await fetch(url);
          if (!r.ok) return null;
          const b = await r.blob();
          if (!/^image\//.test(b.type) || b.size < 1000) return null;
          if (!local) idbPut(key, b);
          return b;
        } catch { return null; } finally { setTimeout(() => inflight.delete(key), 0); }
      })());
    }
    const b = await inflight.get(key);
    if (b) return { blob: b, tier: t, url };
  }
  return null;
}
export const loadMap = async (id, layer = 'color', quality = 4096, opts) => (await loadMapTier(id, layer, quality, opts))?.blob || null;
