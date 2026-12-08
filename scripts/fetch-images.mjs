// Reproduces public/images/*.jpg, manifest.json and CREDITS.md.
// Usage: node scripts/fetch-images.mjs [id ...]   (no ids = everything; skips files that already exist unless --force)
// Needs: curl and ImageMagick (`magick` or `convert`). Output: max 2048 px long side, JPEG q85.
// Sources: ESA/Hubble and ESA/Webb (CC BY 4.0), NASA image library (public domain).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, statSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'images');
const H = 'ESA/Hubble', W = 'ESA/Webb', CC = ' (CC BY 4.0)';
// [object id, source, image id, credit]; source: h = ESA/Hubble, w = ESA/Webb, n = NASA image library
const LIST = [
  ['orion', 'h', 'heic0601a', 'NASA, ESA, M. Robberto (STScI/ESA) and the Hubble Space Telescope Orion Treasury Project Team'],
  ['crab', 'h', 'heic0515a', 'NASA, ESA, A. Loll/J. Hester (Arizona State University); acknowledgement: D. De Martin (ESA/Hubble)'],
  ['pillars', 'h', 'heic1501a', 'NASA, ESA/Hubble and the Hubble Heritage Team'],
  ['carina', 'h', 'heic0707a', 'NASA, ESA, N. Smith (UC Berkeley) and the Hubble Heritage Team (STScI/AURA)'],
  ['omegacen', 'h', 'heic0809a', 'NASA, ESA and the Hubble Heritage Team (STScI/AURA); acknowledgement: A. Cool (SFSU), J. Anderson (STScI)'],
  ['m51', 'h', 'heic0506a', 'NASA, ESA, S. Beckwith (STScI) and the Hubble Heritage Team (STScI/AURA)'],
  ['m101', 'h', 'heic0602a', 'ESA & NASA; K.D. Kuntz (GSFC), F. Bresolin (Univ. of Hawaii), J. Trauger (JPL), J. Mould (NOAO), Y.-H. Chu (UIUC); processing D. De Martin (ESA/Hubble); CFHT/J.-C. Cuillandre/Coelum; NOAO/AURA/NSF'],
  ['stephan', 'w', 'weic2208a', 'NASA, ESA, CSA, STScI'],
  ['southring', 'w', 'weic2207b', 'NASA, ESA, CSA, STScI and the Webb ERO Production Team'],
  ['cartwheel', 'w', 'weic2211a', 'NASA, ESA, CSA, STScI'],
  ['tarantula', 'w', 'weic2212a', 'NASA, ESA, CSA, STScI'],
  ['ring', 'h', 'heic1310a', 'NASA, ESA and C. Robert O’Dell (Vanderbilt University)'],
  ['casa', 'w', 'weic2311a', 'NASA, ESA, CSA, D. Milisavljevic (Purdue), T. Temim (Princeton), I. De Looze (UGent), J. DePasquale (STScI)'],
  ['horsehead', 'h', 'heic1307a', 'NASA, ESA and the Hubble Heritage Team (AURA/STScI)'],
  ['cena', 'w', 'weic2615a', 'NASA, ESA, CSA, STScI; image processing A. Pagan, J. DePasquale (STScI), M. Garcia Marin (ESA)'],
  ['antennae', 'h', 'heic0615a', 'NASA, ESA and the Hubble Heritage Team (STScI/AURA)-ESA/Hubble Collaboration; acknowledgement: B. Whitmore (STScI), J. Long (ESA/Hubble)'],
  ['m104', 'h', 'opo0328a', 'NASA/ESA and the Hubble Heritage Team (STScI/AURA)'],
  ['cateye', 'h', 'heic0414a', 'ESA, NASA, HEIC and the Hubble Heritage Team (STScI/AURA)'],
  ['butterfly', 'h', 'heic0910h', 'NASA, ESA and the Hubble SM4 ERO Team'],
  ['veil', 'h', 'heic1520a', 'NASA, ESA, Hubble Heritage Team'],
  ['bubble', 'h', 'heic1608a', 'NASA, ESA, Hubble Heritage Team'],
  ['ngc346', 'h', 'heic2211a', 'NASA, ESA, A. James (STScI)'],
  ['ngc3603', 'h', 'heic1009a', 'NASA, ESA and W. Brandner (MPIA), B. Rochau (MPIA), A. Stolte (Univ. of Cologne)'],
  ['47tuc', 'h', 'heic1510a', 'NASA, ESA and the Hubble Heritage (STScI/AURA)-ESA/Hubble Collaboration; acknowledgement: J. Mack (STScI), G. Piotto (Univ. of Padova)'],
  ['m8', 'h', 'heic1808a', 'NASA, ESA, STScI'],
  ['m82', 'h', 'heic0604a', 'NASA, ESA and the Hubble Heritage Team (STScI/AURA); acknowledgement: J. Gallagher (Univ. of Wisconsin), M. Mountain (STScI), P. Puxley (NSF)'],
  ['m81', 'h', 'heic0710a', 'NASA, ESA and the Hubble Heritage Team (STScI/AURA); acknowledgement: A. Zezas, J. Huchra (CfA)'],
  ['m83', 'h', 'heic1403a', 'NASA, ESA and the Hubble Heritage Team (STScI/AURA); acknowledgement: W. Blair (Johns Hopkins University)'],
  ['m13', 'h', 'opo0840a', 'NASA, ESA and the Hubble Heritage Team (STScI/AURA)'],
  ['m64', 'h', 'opo0404a', 'NASA/ESA and the Hubble Heritage Team (AURA/STScI)'],
  ['ngc1300', 'h', 'opo0501a', 'NASA, ESA and the Hubble Heritage Team (STScI/AURA)'],
  ['northamerica', 'h', 'heic0510a', 'D. De Martin (ESA/Hubble), the ESA/ESO/NASA Photoshop FITS Liberator and Digitized Sky Survey 2'],
  ['triangulum', 'h', 'heic1901a', 'NASA, ESA, M. Durbin, J. Dalcanton and B. F. Williams (University of Washington)'],
  // NASA image library (public domain); url built from the NASA id
  ['andromeda', 'n', 'PIA15416', 'NASA/JPL-Caltech (GALEX)'],
  ['helix', 'n', 'PIA15658', 'NASA/JPL-Caltech (GALEX)'],
  ['rosette', 'n', 'PIA09268', 'NASA/JPL-Caltech/Univ. of Arizona (Spitzer)'],
  ['m74', 'n', 'PIA13376', 'NASA/JPL-Caltech/UCLA (WISE)'],
  ['ngc253', 'n', 'PIA13440', 'NASA/JPL-Caltech/UCLA (WISE)'],
  ['m17', 'n', 'PIA12071', 'NASA/JPL-Caltech/Univ. of Wisconsin (WISE)'],
  ['smc', 'n', 'PIA25164', 'ESA/NASA/JPL-Caltech/CSIRO/NANTEN2/C. Clark (STScI) (Herschel, Planck, IRAS, COBE)'],
];

const PAGE = { h: i => `https://esahubble.org/images/${i}/`, w: i => `https://esawebb.org/images/${i}/`, n: i => `https://images.nasa.gov/details/${i}` };
const LIC = { h: 'CC BY 4.0', w: 'CC BY 4.0', n: 'Public domain (NASA)' };
const CDN = { h: 'https://cdn.esahubble.org/archives/images/', w: 'https://cdn.esawebb.org/archives/images/' };
const URLS = (s, i) => s === 'n' ? [`https://images-assets.nasa.gov/image/${i}/${i}~large.jpg`, `https://images-assets.nasa.gov/image/${i}/${i}~orig.jpg`]
  : ['publicationjpg', 'large', 'screen'].map(k => `${CDN[s]}${k}/${i}.jpg`);
const creditOf = (s, c) => s === 'n' ? c : `${c} — ${s === 'h' ? H : W}${CC}`;
// dense star fields compress badly: smaller + lower quality keeps the bundle under ~25 MB
const NOISY = new Set(['omegacen', '47tuc', 'm13', 'northamerica', 'm83', 'triangulum']);
const magick = (() => { for (const b of ['magick', 'convert']) { try { execFileSync(b, ['-version'], { stdio: 'ignore' }); return b; } catch {} } throw new Error('ImageMagick not found'); })();

mkdirSync(OUT, { recursive: true });
const args = process.argv.slice(2), force = args.includes('--force'), only = args.filter(a => !a.startsWith('--'));
const tmp = mkdtempSync(join(tmpdir(), 'df-img-'));
for (const [id, s, src] of LIST) {
  const dst = join(OUT, id + '.jpg');
  if (only.length && !only.includes(id)) continue;
  if (existsSync(dst) && !force) { console.log('have', id); continue; }
  const raw = join(tmp, src + '.jpg'); let ok = false;
  for (const u of URLS(s, src)) {
    try { execFileSync('curl', ['-sfL', '--retry', '2', '-m', '180', '-o', raw, u]); ok = true; break; } catch {}
  }
  if (!ok) { console.error('FAILED', id, src); continue; }
  execFileSync(magick, [raw + '[0]', '-auto-orient', '-resize', NOISY.has(id) ? '1600x1600>' : '2048x2048>', '-colorspace', 'sRGB', '-strip', '-interlace', 'Plane', '-quality', NOISY.has(id) ? '78' : '85', dst]);
  console.log('ok  ', id, (statSync(dst).size / 1024 | 0) + ' KB');
}

// manifest + credits are always regenerated from the list (only for files that exist)
const man = {}; let md = '# Image credits\n\nReal telescope photographs bundled so objects look photographic offline. ESA/Hubble and ESA/Webb images are CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); NASA images are public domain. Resized to max 2048 px, JPEG q85. Regenerate with `node scripts/fetch-images.mjs`.\n\n| Object id | Credit | Source page | Licence |\n|---|---|---|---|\n';
for (const [id, s, src, c] of LIST) {
  if (!existsSync(join(OUT, id + '.jpg'))) continue;
  man[id] = { file: id + '.jpg', credit: creditOf(s, c) };
  md += `| ${id} | ${creditOf(s, c).replace(/\|/g, '/')} | ${PAGE[s](src)} | ${LIC[s]} |\n`;
}
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(man, null, 1) + '\n');
writeFileSync(join(OUT, 'CREDITS.md'), md);
console.log('manifest entries:', Object.keys(man).length);
