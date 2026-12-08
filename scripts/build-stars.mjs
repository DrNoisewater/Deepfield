// Builds public/data/stars.bin and stars-named.json from the HYG v4.1 catalogue.
// Usage: node scripts/build-stars.mjs [path/to/hygdata_v41.csv]   (downloads it when no path is given)
// stars.bin (little-endian): header 16 bytes = 'STR2', uint32 count, uint32 0, uint32 0;
//   then count * 4 float32 [x, y, z (ly, galactic scene frame), absolute magnitude];
//   then count * 4 bytes colour (8-bit R,G,B + 255 pad; black-body colour from B-V). Header magic 'STR2'.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { radec, bb } from '../src/astro.js';

const URL_ = 'https://raw.githubusercontent.com/astronexus/HYG-Database/main/hyg/CURRENT/hygdata_v41.csv';
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data');
const PC = 3.26156;

function parseLine(l) { // simple CSV with optional quotes
  const r = []; let cur = '', q = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (q) { if (c === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { r.push(cur); cur = ''; } else cur += c;
  }
  r.push(cur); return r;
}

const text = process.argv[2] ? readFileSync(process.argv[2], 'utf8') : await (await fetch(URL_)).text();
const lines = text.split(/\r?\n/).filter(Boolean);
const H = parseLine(lines[0]), ix = Object.fromEntries(H.map((h, i) => [h, i]));
const rows = [];
for (let i = 1; i < lines.length; i++) {
  const f = parseLine(lines[i]);
  if (f[ix.id] === '0' || f[ix.proper] === 'Sol') continue;
  const dpc = parseFloat(f[ix.dist]);
  if (!(dpc > 0) || dpc >= 100000) continue;
  rows.push({ f, dpc });
}

const n = rows.length;
const buf = new ArrayBuffer(16 + n * 16 + n * 4), dv = new DataView(buf);
dv.setUint32(0, 0x32525453, true); dv.setUint32(4, n, true); // 'STR1'
const f32 = new Float32Array(buf, 16, n * 4), c8 = new Uint8Array(buf, 16 + n * 16, n * 4);
const named = [];
const tempOf = ci => 4600 * (1 / (.92 * ci + 1.7) + 1 / (.92 * ci + .62));
rows.forEach(({ f, dpc }, i) => {
  const dly = dpc * PC, [x, y, z] = radec(parseFloat(f[ix.ra]), parseFloat(f[ix.dec]), dly);
  const absmag = parseFloat(f[ix.absmag]), mag = parseFloat(f[ix.mag]);
  let ci = parseFloat(f[ix.ci]); if (!isFinite(ci)) ci = .6; ci = Math.max(-.4, Math.min(2.2, ci));
  const [r, g, b] = bb(tempOf(ci));
  f32.set([x, y, z, isFinite(absmag) ? absmag : 15], i * 4);
  c8.set([r, g, b, 1].map((v, k) => k < 3 ? Math.round(Math.max(0, Math.min(1, v)) * 255) : 255), i * 4);
  const proper = f[ix.proper], bf = f[ix.bf].trim().replace(/\s+/g, ' '), hd = f[ix.hd], hip = f[ix.hip];
  const name = proper || bf || (hd && 'HD ' + hd) || (hip && 'HIP ' + hip) || '';
  if (name && mag < 6.5) named.push({
    id: 'hyg' + f[ix.id], name, pos: [+x.toFixed(4), +y.toFixed(4), +z.toFixed(4)], dist: +dly.toFixed(3),
    spect: f[ix.spect] || '', absmag: +absmag.toFixed(2), mag: +mag.toFixed(2), ci: +(+f[ix.ci] || 0).toFixed(3), _p: proper ? 0 : 1,
  });
});
named.sort((a, b) => a._p - b._p || a.mag - b.mag);
const cut = named.slice(0, 9000); cut.forEach(s => delete s._p);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'stars.bin'), Buffer.from(buf));
writeFileSync(join(out, 'stars-named.json'), JSON.stringify(cut));
console.log(`stars.bin: ${n} stars, ${(buf.byteLength / 1e6).toFixed(2)} MB; stars-named.json: ${cut.length}`);
