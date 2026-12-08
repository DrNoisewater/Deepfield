// All confirmed exoplanets (NASA Exoplanet Archive, table pscomppars) as on-demand scene objects.
import { AU, KM } from './util.js';
import { radec, plane, bb, hexOf } from './astro.js';

const RSUN = 696000 * KM, REARTH = 6371 * KM, LY_PC = 3.26156;
const ARCHIVE = 'https://exoplanetarchive.ipac.caltech.edu/TAP/sync';
const CACHE_KEY = 'deepfield.exoplanets.v1';
const n0 = v => v.toLocaleString('en-US', { maximumSignificantDigits: 3 });
const per = d => d < 2 ? (d * 24).toFixed(1) + ' hours' : d < 700 ? d.toFixed(1) + ' days' : (d / 365.25).toFixed(1) + ' years';
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const slug = s => String(s).replace(/\s+/g, '_');
const hash = s => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };

// Hosts already modelled in stellar.js: normalised archive hostname -> existing star id.
const KNOWN = { proximacen: 'proxima', trappist1: 'trappist', '55cnc': '55cnc', '51peg': '51peg', epseri: 'epseri', betapic: 'betapic', toi700: 'toi700', hr8799: 'hr8799', hd209458: 'hd209458', kepler186: 'kepler186', kepler452: 'kepler452' };

const SYS_COLS = ['hostname', 'ra', 'dec', 'sy_dist', 'sy_snum', 'sy_pnum', 'st_teff', 'st_rad', 'st_mass', 'st_spectype', 'st_age', 'sy_vmag'];
const PL_COLS = ['pl_name', 'pl_orbper', 'pl_orbsmax', 'pl_orbeccen', 'pl_orbincl', 'pl_rade', 'pl_bmasse', 'pl_eqt', 'disc_year', 'discoverymethod', 'disc_facility'];

function build(data) {
  const systems = [];
  for (const { h, p } of data.systems) {
    const s = {};
    SYS_COLS.forEach((k, i) => s[k] = h[i]);
    s.planets = p.map(row => { const o = {}; PL_COLS.forEach((k, i) => o[k] = row[i]); return o; });
    s.name = s.hostname;
    s.dist = s.sy_dist * LY_PC;
    s.pos = radec(s.ra, s.dec, s.dist); // ra already in hours
    s.known = KNOWN[norm(s.hostname)] || null; // set: already modelled in stellar.js (use that id as the parent)
    s.id = 'x:' + slug(s.hostname);
    systems.push(s);
  }
  const index = systems.map(s => [norm(s.name), s]);
  const pidx = [];
  for (const s of systems) for (const p of s.planets) pidx.push([norm(p.pl_name), s, p]);
  function search(q, max = 30) {
    const n = norm(q); if (!n) return [];
    const out = [];
    for (const [k, s, p] of pidx) { if (k.includes(n)) { out.push({ sys: s, planet: p, name: p.pl_name }); if (out.length >= max) return out; } }
    for (const [k, s] of index) { if (k.includes(n) && !out.some(o => o.sys === s)) { out.push({ sys: s, name: s.name }); if (out.length >= max) break; } }
    return out;
  }
  return { systems, search, date: data.date };
}

// Convert live TAP rows (array of objects) to the same compact format as the JSON file.
function fromLive(rows) {
  const m = new Map();
  for (const r of rows) {
    let s = m.get(r.hostname);
    if (!s) m.set(r.hostname, s = { h: SYS_COLS.map(k => r[k] ?? null), p: [] });
    s.p.push(PL_COLS.map(k => r[k] ?? null));
  }
  const systems = [...m.values()].filter(s => s.h[1] != null && s.h[2] != null && s.h[3] != null);
  for (const s of systems) s.h[1] /= 15; // degrees -> hours
  return { date: new Date().toISOString().slice(0, 10), systems };
}

export async function loadExoplanets({ live = false } = {}) {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(CACHE_KEY)); } catch { /* none */ }
  if (live && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    const fresh = data && Date.now() - Date.parse(data.date) < 7 * 864e5;
    if (!fresh) {
      try {
        // The archive sends no CORS headers: this only works where the host is allowed (Electron with header rewriting).
        const q = `select ${[...SYS_COLS.slice(0, 1), 'ra', 'dec', ...SYS_COLS.slice(3), ...PL_COLS].filter((k, i, a) => a.indexOf(k) === i).join(',')} from pscomppars`;
        const rows = await (await fetch(`${ARCHIVE}?query=${encodeURIComponent(q)}&format=json`)).json();
        if (Array.isArray(rows) && rows.length > 4000) {
          data = fromLive(rows);
          try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch { /* quota */ }
        }
      } catch { /* blocked by CORS or offline: use bundled data */ }
    }
  }
  if (!data || data.sysCols) {
    if (!data || !data.systems?.length || data.sysCols) data = await (await fetch('./data/exoplanets.json')).json();
  }
  return build(data);
}

const rFromMass = m => m < 2.04 ? .97 * Math.pow(m, .28) : m < 131 ? .7 * Math.pow(m, .589) : 11 + (m - 131) * .0006;
function style(re, eqt) {
  if (re > 6) return eqt > 1000 ? 'hot' : 'gas';
  if (re > 3) return eqt > 1000 ? 'hot' : 'gas';
  if (re > 1.6) return eqt && eqt < 260 ? 'ice' : 'ocean';
  return eqt > 1000 ? 'lava' : eqt && eqt < 200 ? 'ice' : eqt > 230 && eqt < 320 ? 'ocean' : 'rock';
}
const STYLE = {
  rock: s => [s, 'rock', [172, 124, 92], [88, 60, 46]], ocean: s => [s, 'earth', [30, 80, 150], [20, 60, 120]],
  ice: s => [s, 'rock', [222, 232, 242], [150, 170, 196]], gas: s => [s, 'bands', [214, 182, 140], [140, 100, 72]],
  hot: s => [s, 'bands', [150, 72, 44], [48, 22, 20]], lava: s => [s, 'rock', [255, 120, 40], [56, 18, 10]],
};
const TYPE = { hot: 'hot Jupiter', gas: 'gas giant', lava: 'lava world', ocean: 'possible water world', ice: 'icy world', rock: 'rocky world' };

// Object specs (same shape as makeStellar()) for a host star and its planets. [] for systems stellar.js already models.
export function systemObjects(sys) {
  if (sys.known) return [];
  const T = sys.st_teff || 5000, mass = sys.st_mass || 1;
  const rs = sys.st_rad || Math.pow(mass, .8);
  const d = sys.dist, hid = sys.id, pl = plane(hash(sys.name) % 997, .35);
  const out = [];
  let sysA = 0;
  const pls = [];
  for (const p of sys.planets) {
    let Pd = p.pl_orbper, a = p.pl_orbsmax;
    if (!a && Pd) a = Math.cbrt(mass * Math.pow(Pd / 365.25, 2));
    if (!Pd && a) Pd = 365.25 * Math.sqrt(a * a * a / mass);
    if (!a) { a = .1 * (pls.length + 1); Pd = 365.25 * Math.sqrt(a * a * a / mass); }
    let re = p.pl_rade; const known = re != null;
    if (!re) re = p.pl_bmasse ? rFromMass(p.pl_bmasse) : 2;
    re = Math.min(re, 25);
    sysA = Math.max(sysA, a);
    pls.push({ p, a, Pd, re, known });
  }
  const sp = sys.st_spectype ? `${sys.st_spectype.trim()} star` : `${T.toLocaleString('en-US')} K star`;
  const n = sys.planets.length;
  const star = {
    id: hid, name: sys.name, kind: 'star', layer: 'stars', pos: [...sys.pos], r: rs * RSUN, T, col: hexOf(bb(T)),
    type: `${sp} · ${n} known planet${n > 1 ? 's' : ''}`, q: sys.name, vmax: d < 60 ? 250 : Math.max(3000, d * 6), dist: d, sys: sysA * AU,
    txt: `Host of ${n} confirmed exoplanet${n > 1 ? 's' : ''}${sys.sy_snum > 1 ? ` in a ${sys.sy_snum}-star system` : ''}, ${n0(d)} light-years away.`,
    facts: [['Radius', `${n0(rs)} × Sun`], ['Surface temperature', `${T.toLocaleString('en-US')} K`], ['Distance', `${n0(d)} light-years`],
      ...(sys.st_mass ? [['Mass', `${n0(sys.st_mass)} × Sun`]] : []), ...(sys.st_age ? [['Age', `${sys.st_age} billion years`]] : [])],
    exo: true,
  };
  star.s = Math.max(star.r * 8, star.sys * 3);
  out.push(star);
  for (const { p, a, Pd, re } of pls) {
    const st = style(re, p.pl_eqt), id = 'x:' + slug(p.pl_name);
    out.push({
      id, name: p.pl_name, kind: 'planet', sub: 'exo', layer: 'exo', pos: [...sys.pos], r: re * REARTH,
      tex: STYLE[st](hash(p.pl_name) % 5000), glowy: st === 'lava' || st === 'hot',
      type: `Exoplanet · ${TYPE[st]}`, q: p.pl_name,
      txt: `Discovered in ${p.disc_year || 'recent years'} by ${p.discoverymethod ? p.discoverymethod.toLowerCase() : 'detection'}${p.disc_facility ? ` (${p.disc_facility})` : ''}.`,
      orb: { type: 'circ', parent: hid, a: a * AU, P: Pd, phase: (hash(id) % 628) / 100, ...pl }, vmax: a * AU * 400,
      facts: [['Orbital period', per(Pd)], ['Distance from star', `${n0(a)} AU`], ['Radius', `${n0(re)} × Earth`],
        ...(p.pl_bmasse ? [['Mass', `${n0(p.pl_bmasse)} × Earth`]] : []), ...(p.pl_eqt ? [['Temperature', `${Math.round(p.pl_eqt)} K`]] : [])],
    });
  }
  return out;
}

// Positions (scene units) and colours (0-1 rgb) of every host star not already modelled.
export function hostPoints(systems) {
  const list = systems.filter(s => !s.known);
  const pos = new Float32Array(list.length * 3), col = new Float32Array(list.length * 3);
  list.forEach((s, i) => { pos.set(s.pos, i * 3); col.set(bb(s.st_teff || 5000), i * 3); });
  return { pos, col, systems: list };
}
