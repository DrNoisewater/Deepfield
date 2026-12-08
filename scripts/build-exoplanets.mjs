// Builds public/data/exoplanets.json from the NASA Exoplanet Archive (table pscomppars). Usage: node scripts/build-exoplanets.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
const COLS = ['pl_name', 'hostname', 'ra', 'dec', 'sy_dist', 'sy_snum', 'sy_pnum', 'pl_orbper', 'pl_orbsmax', 'pl_orbeccen', 'pl_orbincl', 'pl_rade', 'pl_bmasse', 'pl_eqt', 'disc_year', 'discoverymethod', 'disc_facility', 'st_teff', 'st_rad', 'st_mass', 'st_spectype', 'st_age', 'sy_vmag'];
const url = `https://exoplanetarchive.ipac.caltech.edu/TAP/sync?query=${encodeURIComponent(`select ${COLS.join(',')} from pscomppars order by hostname,pl_name`)}&format=json`;
const rows = await (await fetch(url)).json();
const SYS = ['hostname', 'ra', 'dec', 'sy_dist', 'sy_snum', 'sy_pnum', 'st_teff', 'st_rad', 'st_mass', 'st_spectype', 'st_age', 'sy_vmag'];
const PL = ['pl_name', 'pl_orbper', 'pl_orbsmax', 'pl_orbeccen', 'pl_orbincl', 'pl_rade', 'pl_bmasse', 'pl_eqt', 'disc_year', 'discoverymethod', 'disc_facility'];
const R = { ra: 4, dec: 4, sy_dist: 2, st_teff: 0, st_rad: 3, st_mass: 3, st_age: 2, sy_vmag: 2, pl_orbper: 5, pl_orbsmax: 5, pl_orbeccen: 3, pl_orbincl: 1, pl_rade: 2, pl_bmasse: 2, pl_eqt: 0 };
const rd = (k, v) => v == null ? null : (k in R ? +(+v).toFixed(R[k]) : v);
const map = new Map();
for (const r of rows) {
  let s = map.get(r.hostname);
  if (!s) map.set(r.hostname, s = { h: SYS.map(k => rd(k, r[k])), p: [] });
  s.p.push(PL.map(k => rd(k, r[k])));
}
// RA stored in hours to save space
const systems = [...map.values()].filter(s => s.h[1] != null && s.h[2] != null && s.h[3] != null);
for (const s of systems) s.h[1] = +(s.h[1] / 15).toFixed(4);
const out = { date: new Date().toISOString().slice(0, 10), sysCols: SYS, plCols: PL, systems };
mkdirSync('public/data', { recursive: true });
writeFileSync('public/data/exoplanets.json', JSON.stringify(out));
console.log(rows.length, 'planets', systems.length, 'systems');
