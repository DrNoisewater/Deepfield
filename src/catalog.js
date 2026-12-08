// Every mapped object. Positions are light-years in galactic coordinates (Sun at origin).
// r = radius in ly. s = comfortable viewing distance. vmin/vmax = zoom range where its label shows.
// q = search phrase for the NASA Image Library (desktop build pulls real imagery with it).
import { gal, AU } from './util.js';
import { radec } from './astro.js';
import { makeSolar } from './solar.js';
import { makeStellar } from './stellar.js';

export function makeCatalog(mobile) {
  const L = (id, name, kind, pos, r, o) => Object.assign({ id, name, kind, pos, r }, o);
  const deep = [
    L('solar', 'Solar System', 'region', [0, 0, 0], 50 * AU, { s: 60 * AU, vmin: 4 * AU, vmax: .3, pri: 6, type: 'Planetary system', txt: 'Eight planets, dwarf planets and billions of small bodies orbiting the Sun.' }),
    L('hood', 'Solar Neighborhood', 'region', [0, 0, 0], 20, { s: 22, vmin: 3, vmax: 500, pri: 6, type: 'Stellar region', txt: 'The few dozen stars within 20 light-years of the Sun.' }),
    L('here', 'You are here', 'region', [0, 0, 0], 20, { s: 22, vmin: 500, vmax: 3e6, pri: 7, type: 'Sun’s location', txt: 'The Sun sits about 26,700 light-years from the galactic centre, in a minor spiral arm called the Orion Spur.' }),
    L('orion', 'Orion Nebula', 'nebula', gal(209, -19.4, 1344), 12, { cl: [11, ['#ff6fa8', '#6fc0ff', '#ffb37a', '#c38bff']], q: 'Orion Nebula', type: 'Star-forming region', sc: ['JWST', 'Hubble'], txt: 'The nearest large stellar nursery. Webb has resolved planet-forming disks and free-floating planetary-mass objects here.' }),
    L('ring', 'Ring Nebula', 'nebula', gal(63.2, 14, 2570), 1.3, { cl: [12, ['#5fd0ff', '#ff7a5a', '#ffd27a']], q: 'Ring Nebula Webb', type: 'Planetary nebula', sc: ['JWST', 'Hubble'], txt: 'The glowing shell of a dying Sun-like star.' }),
    L('southring', 'Southern Ring Nebula', 'nebula', gal(272.1, 12.6, 2500), .45, { cl: [13, ['#ff8a4a', '#6fd8ff', '#c28bff']], q: 'Southern Ring Nebula', type: 'Planetary nebula', sc: ['JWST'], txt: 'One of Webb’s first images in 2022, revealing the dusty dying star at its centre.' }),
    L('crab', 'Crab Nebula', 'nebula', gal(184.6, -5.8, 6500), 5.5, { cl: [14, ['#ff9a5a', '#7ac8ff', '#ffe17a']], q: 'Crab Nebula', type: 'Supernova remnant', sc: ['JWST', 'Hubble', 'Chandra'], txt: 'The debris of a star seen to explode in 1054 AD, powered by a spinning pulsar.' }),
    L('pillars', 'Pillars of Creation', 'nebula', gal(17, .8, 7000), 35, { cl: [15, ['#d9a35a', '#7ac0d8', '#ff8a6a', '#5a8ad8']], q: 'Pillars of Creation', type: 'Eagle Nebula star nursery', sc: ['JWST', 'Hubble'], txt: 'Towering columns of gas where new stars are forming, made famous by Hubble in 1995 and revisited by Webb in 2022.' }),
    L('carina', 'Carina Nebula', 'nebula', gal(287.6, -.6, 8500), 115, { cl: [16, ['#ffb46a', '#5aa8ff', '#ff6aa0', '#ffe0a0']], q: 'Carina Nebula Webb', type: 'Giant star-forming region', sc: ['JWST', 'Hubble'], txt: 'Home of the Cosmic Cliffs, the edge of a cavity shown in Webb’s first full-colour image.' }),
    L('omegacen', 'Omega Centauri', 'cluster', gal(309.1, 15, 17090), 86, { col: '#ffe6b8', q: 'Omega Centauri Hubble', type: 'Globular cluster', sc: ['Hubble'], txt: 'About 10 million stars. Hubble data point to an intermediate-mass black hole at its core.' }),
    L('milkyway', 'Milky Way', 'galaxy', gal(0, 0, 26670), 50000, { spiral: [mobile ? 80000 : 160000, 4, 21, { tw: 5.2, bar: .32 }], type: 'Barred spiral galaxy', q: 'Milky Way galaxy', pri: 5, vmax: 6e8, sc: ['Gaia', 'Spitzer', 'JWST'], txt: 'Our galaxy: about 100,000 light-years across with hundreds of billions of stars.' }),
    L('lmc', 'Large Magellanic Cloud', 'galaxy', gal(280.5, -32.9, 160000), 7000, { blob: [12000, 31, [.75, .8, 1], .35], q: 'Large Magellanic Cloud', type: 'Satellite galaxy', sc: ['JWST', 'Hubble'], txt: 'Hosts the Tarantula Nebula, the most active star-forming region in the Local Group.' }),
    L('smc', 'Small Magellanic Cloud', 'galaxy', gal(302.8, -44.3, 200000), 3500, { blob: [7000, 32, [.8, .85, 1], .5], q: 'NGC 346', type: 'Satellite galaxy', sc: ['JWST', 'Hubble'], txt: 'Webb found planet-forming disks around young stars in its cluster NGC 346.' }),
    L('andromeda', 'Andromeda Galaxy', 'galaxy', gal(121.2, -21.6, 2.537e6), 110000, { spiral: [mobile ? 20000 : 40000, 2, 41, { tw: 7, bulge: .3 }], inc: 1.35, q: 'Andromeda Galaxy', type: 'Spiral galaxy (M31)', pri: 5, sc: ['Hubble', 'JWST'], txt: 'The nearest large galaxy, heading for a merger with the Milky Way in a few billion years. Hubble built its largest-ever photomosaic of it.' }),
    L('triangulum', 'Triangulum Galaxy', 'galaxy', gal(133.6, -31.3, 2.73e6), 30000, { spiral: [14000, 2, 42, { tw: 4, bulge: .1 }], inc: .95, q: 'Triangulum Galaxy', type: 'Spiral galaxy (M33)', sc: ['Hubble'], txt: 'The third-largest member of the Local Group.' }),
    L('localgroup', 'Local Group', 'region', gal(121, -21, 1.2e6), 5e6, { s: 7e6, vmin: 1.5e6, vmax: 2e8, pri: 6, type: 'Galaxy group', txt: 'Dozens of galaxies bound together, dominated by Andromeda and the Milky Way.' }),
    L('m101', 'Pinwheel Galaxy', 'galaxy', gal(102, 59.8, 2.1e7), 85000, { spiral: [14000, 3, 51, { tw: 6, bulge: .12 }], inc: .2, q: 'Pinwheel Galaxy M101', type: 'Face-on spiral (M101)', sc: ['Hubble', 'JWST'], txt: 'A grand face-on spiral roughly 70% larger than the Milky Way.' }),
    L('m51', 'Whirlpool Galaxy', 'galaxy', gal(104.9, 68.6, 2.3e7), 38000, { spiral: [14000, 2, 52, { tw: 6.5 }], inc: .35, q: 'Whirlpool Galaxy M51', type: 'Interacting spiral (M51)', sc: ['JWST', 'Hubble'], txt: 'Its arms are stirred by a passing companion galaxy.' }),
    L('m74', 'Phantom Galaxy', 'galaxy', gal(138.6, -45.7, 3.2e7), 47000, { spiral: [14000, 2, 53, { tw: 7 }], inc: .15, q: 'Phantom Galaxy M74', type: 'Face-on spiral (M74)', sc: ['JWST', 'Hubble'], txt: 'Webb mapped the fine filaments of gas and dust in its arms.' }),
    L('m104', 'Sombrero Galaxy', 'galaxy', gal(298.5, 51.1, 3.1e7), 25000, { spiral: [14000, 1, 54, { tw: 1, bulge: .45, core: [1, .9, .7] }], inc: 1.47, q: 'Sombrero Galaxy', type: 'Spiral galaxy (M104)', sc: ['JWST', 'Hubble'], txt: 'Seen nearly edge-on, with a bright bulge and a sharp dust ring.' }),
    L('m87', 'M87', 'galaxy', gal(283.8, 74.5, 5.35e7), 60000, { blob: [16000, 55, [1, .86, .65], .8], q: 'M87 galaxy', type: 'Giant elliptical galaxy', sc: ['Event Horizon Telescope', 'Hubble'], txt: 'Its central black hole was the first ever imaged, in 2019.' }),
    L('virgo', 'Virgo Cluster', 'region', gal(283.8, 74.5, 5.35e7), 7e6, { s: 6e7, vmin: 1.5e7, vmax: 2e9, pri: 6, q: 'Virgo cluster galaxies', type: 'Galaxy cluster', txt: 'More than a thousand galaxies, the heart of our local supercluster.' }),
    L('stephan', 'Stephan’s Quintet', 'galaxy', gal(93.3, -20.9, 2.9e8), 150000, { quint: 1, q: 'Stephan\'s Quintet', type: 'Compact galaxy group', sc: ['JWST', 'Hubble'], txt: 'Five galaxies in a gravitational dance, one of Webb’s first images in 2022.' }),
    L('laniakea', 'Laniakea Supercluster', 'region', gal(320, 0, 2.5e8), 2.6e8, { s: 1.2e9, vmin: 2e8, vmax: 3e10, pri: 6, type: 'Supercluster', txt: 'Our home supercluster, about 520 million light-years across with some 100,000 galaxies.' }),
    L('smacs', 'SMACS 0723', 'deep', gal(286.5, -24.8, 5.1e9), 3e6, { dc: [61, 1], s: 2.5e7, vmax: 1e12, q: 'SMACS 0723 Webb deep field', type: 'Lensing galaxy cluster', sc: ['JWST', 'Hubble'], txt: 'Webb’s First Deep Field. The cluster’s gravity bends light from far older galaxies into arcs.' }),
    L('hudf', 'Ultra Deep Field', 'deep', gal(223.6, -54.4, 2e10), 4e8, { dc: [62, 0], s: 3e9, vmax: 1e12, q: 'Hubble Ultra Deep Field', type: 'Deep field (survey depth)', sc: ['Hubble', 'JWST JADES'], txt: 'A tiny patch of sky holding thousands of galaxies across cosmic time.' }),
    L('jades', 'JADES-GS-z14-0', 'deep', gal(223.5, -54.5, 3.37e10), 1500, { col: '#ff8a5a', s: 5e8, vmax: 1e12, q: 'JADES Webb distant galaxy', type: 'Very distant galaxy (z ≈ 14.3)', sc: ['JWST'], txt: 'Confirmed by Webb in 2024, seen about 290 million years after the Big Bang.' }),
    L('universe', 'Observable Universe', 'region', [0, 0, 0], 4.57e10, { s: 1.4e11, vmin: 1e10, vmax: 1e13, pri: 7, q: 'cosmic microwave background Planck', type: 'Cosmic horizon', sc: ['Planck', 'WMAP'], txt: 'A sphere about 93 billion light-years across. Its edge is the cosmic microwave background, light from 380,000 years after the Big Bang.' }),
  ];
  deep.push(...messier(L, mobile), ...more(L, mobile));
  const LAYER = { nebula: 'nebula', cluster: 'nebula', galaxy: 'galaxy', deep: 'galaxy', region: 'region' };
  for (const o of deep) o.layer = LAYER[o.kind];
  const objs = [...makeSolar(), ...makeStellar(), ...deep];
  const KS = { planet: 2, moon: 1, sun: 3, star: 2, bh: 3, pulsar: 3, comet: 2, craft: 2, nebula: 3, cluster: 3, galaxy: 4, deep: 4, region: 6 };
  const BODY = { planet: 1, moon: 1, sun: 1, comet: 1, pulsar: 1 };
  for (const o of objs) {
    o.pri = o.pri || KS[o.kind];
    if (!o.s) o.s = BODY[o.kind] ? o.r * 7 : o.kind === 'star' ? o.r * 8 : o.kind === 'craft' ? o.r * 3 : o.kind === 'bh' ? o.r * 3 : o.kind === 'galaxy' ? o.r * 4 : o.r * 6;
    o.vmin = o.vmin ?? o.s / 50;
    o.vmax = o.vmax ?? ((o.kind === 'nebula' || o.kind === 'cluster') ? 6e4 : o.r * 400);
  }
  return { objs };
}


const CON = { And: 'Andromeda', Aqr: 'Aquarius', Aql: 'Aquila', Aur: 'Auriga', Boo: 'Boötes', Cnc: 'Cancer', CVn: 'Canes Venatici', CMa: 'Canis Major', Cas: 'Cassiopeia', Cen: 'Centaurus', Cep: 'Cepheus', Cet: 'Cetus', Com: 'Coma Berenices', CrB: 'Corona Borealis', Cyg: 'Cygnus', Del: 'Delphinus', Dra: 'Draco', Gem: 'Gemini', Her: 'Hercules', Hya: 'Hydra', Lac: 'Lacerta', Leo: 'Leo', Lep: 'Lepus', Lyr: 'Lyra', Mon: 'Monoceros', Oph: 'Ophiuchus', Ori: 'Orion', Peg: 'Pegasus', Per: 'Perseus', Pup: 'Puppis', Sge: 'Sagitta', Sgr: 'Sagittarius', Sco: 'Scorpius', Sct: 'Scutum', Ser: 'Serpens', Tau: 'Taurus', Tri: 'Triangulum', UMa: 'Ursa Major', Vir: 'Virgo', Vul: 'Vulpecula', Cam: 'Camelopardalis', Cap: 'Capricornus', Cnb: 'Canis Minor' };
const NEB = { e: ['#ff6fa8', '#6fc0ff', '#ffb37a', '#c38bff'], p: ['#5fd0ff', '#ff7a5a', '#ffd27a'], r: ['#6fa8ff', '#8fc0ff', '#c0d8ff'], s: ['#7ac8ff', '#ff9a5a', '#ffe17a'], d: ['#ff6a5a', '#7a2a3a', '#ffb090'] };
const TYPE = { e: 'Emission nebula', p: 'Planetary nebula', r: 'Reflection nebula', s: 'Supernova remnant', d: 'Dark nebula', g: 'Globular cluster', o: 'Open cluster' };
const mly = d => (d / 1e6 >= 10 ? Math.round(d / 1e6) : +(d / 1e6).toFixed(1)).toLocaleString('en-US');
const kly = d => Math.round(d).toLocaleString('en-US');

// The Messier catalogue (M1, M16, M31, M33, M42, M51, M57, M74, M87, M101 and M104 are modelled above, M40 in stellar.js).
// [number, name, RA h, Dec deg, distance ly, radius ly, class, constellation, text (optional), inclination (optional)]
// class: g globular, o open cluster, e/p/r nebula (emission, planetary, reflection), s spiral galaxy, b elliptical/lenticular/irregular galaxy, a asterism or star cloud
const MESSIER = [
  [2, null, 21.558, -.823, 37500, 87, 'g', 'Aqr'], [3, null, 13.703, 28.377, 33900, 100, 'g', 'CVn', 'One of the largest and brightest globular clusters, home to about 500,000 stars and an unusual number of variable stars.'],
  [4, null, 16.393, -26.526, 7200, 37, 'g', 'Sco', 'One of the nearest globular clusters, found just beside Antares; Hubble found its white dwarfs.'], [5, null, 15.309, 2.081, 24500, 82, 'g', 'Ser', 'One of the oldest globular clusters, some 13 billion years old.'],
  [6, 'Butterfly Cluster', 17.668, -32.25, 1600, 12, 'o', 'Sco', 'An open cluster whose brighter stars trace butterfly wings.'], [7, 'Ptolemy Cluster', 17.898, -34.793, 980, 12, 'o', 'Sco', 'An open cluster known since antiquity, noted by Ptolemy in AD 130.'],
  [8, 'Lagoon Nebula', 18.063, -24.387, 4100, 55, 'e', 'Sgr', 'A giant star-forming cloud visible to the naked eye, crossed by a dark lane.'], [9, null, 17.32, -18.516, 25800, 45, 'g', 'Oph'], [10, null, 16.952, -4.1, 14300, 42, 'g', 'Oph'],
  [11, 'Wild Duck Cluster', 18.851, -6.272, 6200, 10, 'o', 'Sct', 'One of the richest and most compact open clusters, with some 2,900 stars.'], [12, null, 16.787, -1.949, 15700, 37, 'g', 'Oph'],
  [13, 'Hercules Globular Cluster', 16.695, 36.46, 22200, 72, 'g', 'Her', 'The showpiece globular of the northern sky, with several hundred thousand stars. Humanity beamed the Arecibo message toward it in 1974.'], [14, null, 17.627, -3.246, 30300, 50, 'g', 'Oph'],
  [15, null, 21.5, 12.167, 33600, 87, 'g', 'Peg', 'One of the densest globulars known, with a collapsed core and a planetary nebula, Pease 1.'],
  [17, 'Omega Nebula', 18.346, -16.171, 5500, 20, 'e', 'Sgr', 'Also called the Swan Nebula, a bright star-forming region shaped like a swan or a check mark.'], [18, null, 18.332, -17.108, 4900, 8, 'o', 'Sgr'],
  [19, null, 17.044, -26.268, 28700, 70, 'g', 'Oph', 'One of the most oblate globular clusters, squashed by its closeness to the Galactic Centre.'], [20, 'Trifid Nebula', 18.045, -23.03, 5200, 20, 'e', 'Sgr', 'A nebula split in three by dark dust lanes, mixing emission and reflection glows.'],
  [21, null, 18.074, -22.5, 4250, 6, 'o', 'Sgr'], [22, 'Sagittarius Cluster', 18.607, -23.905, 10600, 50, 'g', 'Sgr', 'One of the brightest and nearest globular clusters, discovered in 1665; the first found to contain a planetary nebula.'],
  [23, null, 17.946, -19.017, 2150, 7, 'o', 'Sgr'], [24, 'Sagittarius Star Cloud', 18.28, -18.55, 10000, 300, 'a', 'Sgr', 'A bright patch of the Milky Way, a window through the dust toward the galactic bulge.'],
  [25, null, 18.527, -19.115, 2000, 10, 'o', 'Sgr', 'An open cluster containing a Cepheid variable star, U Sagittarii.'], [26, null, 18.753, -9.4, 5000, 11, 'o', 'Sct'],
  [27, 'Dumbbell Nebula', 19.994, 22.721, 1360, 1.4, 'p', 'Vul', 'The first planetary nebula discovered, in 1764, the glowing shell of a dying star.'], [28, null, 18.409, -24.87, 17900, 40, 'g', 'Sgr'],
  [29, null, 20.398, 38.5, 4000, 5, 'o', 'Cyg'], [30, null, 21.673, -23.18, 27100, 45, 'g', 'Cap', 'A globular cluster with a dense core and a long tail of stars drawn out behind it.'],
  [32, null, .711, 40.865, 2.49e6, 1200, 'b', 'And', 'A compact dwarf elliptical satellite of the Andromeda Galaxy, with a black hole of a few million Suns.'],
  [34, null, 2.702, 42.76, 1500, 7, 'o', 'Per'], [35, null, 6.152, 24.33, 2800, 12, 'o', 'Gem', 'A rich open cluster of about 2,000 stars; the distant NGC 2158 lies beside it.'],
  [36, null, 5.601, 34.14, 4100, 7, 'o', 'Aur'], [37, null, 5.873, 32.55, 4500, 12, 'o', 'Aur', 'The richest of Auriga’s three Messier clusters, with about 1,500 stars.'], [38, null, 5.478, 35.85, 4200, 12, 'o', 'Aur'],
  [39, null, 21.527, 48.43, 825, 3.5, 'o', 'Cyg'], [41, null, 6.783, -20.757, 2300, 12, 'o', 'CMa', 'An open cluster just south of Sirius that Aristotle may have noticed around 325 BC.'],
  [43, 'De Mairan’s Nebula', 5.592, -5.267, 1344, 3, 'e', 'Ori', 'A small piece of the Orion Nebula cut off by a dust lane.'], [44, 'Beehive Cluster', 8.667, 19.67, 610, 12, 'o', 'Cnc', 'An open cluster of about 1,000 stars visible to the naked eye, known since antiquity as Praesepe.'],
  [45, 'Pleiades', 3.79, 24.117, 444, 21, 'o', 'Tau', 'The Seven Sisters, a young cluster of hot blue stars wrapped in dusty reflection nebulae.'], [46, null, 7.696, -14.81, 5400, 15, 'o', 'Pup', 'An open cluster that appears to hold a planetary nebula, NGC 2438, in front of it.'],
  [47, null, 7.61, -14.5, 1600, 6, 'o', 'Pup'], [48, null, 8.228, -5.8, 2500, 15, 'o', 'Hya'],
  [49, null, 12.496, 8, 5.6e7, 78000, 'b', 'Vir', 'The brightest galaxy of the Virgo Cluster, a giant elliptical and the first member discovered.'], [50, null, 7.053, -8.37, 3200, 10, 'o', 'Mon'],
  [52, null, 23.404, 61.59, 5000, 12, 'o', 'Cas', 'An open cluster near the Bubble Nebula in Cassiopeia.'], [53, null, 13.215, 18.17, 58000, 110, 'g', 'Com', 'A distant globular cluster in the halo of the Milky Way.'],
  [54, null, 18.918, -30.48, 87000, 95, 'g', 'Sgr', 'The core of the Sagittarius Dwarf Galaxy, which the Milky Way is slowly absorbing.'], [55, null, 19.667, -30.96, 17600, 50, 'g', 'Sgr'],
  [56, null, 19.277, 30.18, 32900, 42, 'g', 'Lyr'], [58, null, 12.627, 11.82, 6.2e7, 45000, 's', 'Vir', 'A barred spiral galaxy in the Virgo Cluster.', .6],
  [59, null, 12.7, 11.65, 6e7, 45000, 'b', 'Vir'], [60, null, 12.727, 11.55, 5.5e7, 60000, 'b', 'Vir', 'A giant elliptical galaxy whose central black hole weighs 4.5 billion Suns.'],
  [61, null, 12.365, 4.47, 5.2e7, 50000, 's', 'Vir', 'A face-on spiral that has hosted several supernovae.', .3], [62, null, 17.019, -30.11, 22500, 55, 'g', 'Oph', 'A globular cluster with a lopsided shape and the most variable stars of any globular.'],
  [63, 'Sunflower Galaxy', 13.264, 42.03, 3e7, 50000, 's', 'CVn', 'A spiral with flocculent, patchy arms.', 1.1], [64, 'Black Eye Galaxy', 12.945, 21.68, 1.7e7, 27500, 's', 'Com', 'Its outer gas rotates in the opposite direction to its inner disk, with a dark dust lane in front of the bright core.', 1],
  [65, null, 11.315, 13.09, 3.5e7, 50000, 's', 'Leo', 'Part of the Leo Triplet with M66 and NGC 3628.', 1.2], [66, null, 11.337, 12.99, 3.6e7, 50000, 's', 'Leo', 'Part of the Leo Triplet, its arms distorted by neighbours.', 1.1],
  [67, null, 8.85, 11.82, 2700, 12, 'o', 'Cnc', 'One of the oldest known open clusters, about 4 billion years old.'], [68, null, 12.658, -26.74, 33600, 50, 'g', 'Hya'], [69, null, 18.523, -32.35, 29700, 42, 'g', 'Sgr'], [70, null, 18.72, -32.3, 29400, 35, 'g', 'Sgr'],
  [71, null, 19.896, 18.78, 12000, 27, 'g', 'Sge', 'A loose globular cluster once mistaken for a dense open cluster.'], [72, null, 20.891, -12.54, 55000, 50, 'g', 'Aqr'],
  [73, null, 20.983, -12.63, 2000, 5, 'a', 'Aqr', 'Just four unrelated stars in a Y shape, an asterism rather than a true cluster.'],
  [75, null, 20.101, -21.92, 67500, 67, 'g', 'Sgr', 'One of the most concentrated globular clusters, almost 70,000 light-years away.'], [76, 'Little Dumbbell Nebula', 1.703, 51.575, 2500, .6, 'p', 'Per', 'One of the faintest and smallest Messier objects, a planetary nebula with a butterfly shape.'],
  [77, 'Cetus A', 2.712, -.013, 4.7e7, 85000, 's', 'Cet', 'A Seyfert galaxy whose active nucleus is hidden behind thick dust.', .4], [78, null, 5.779, .08, 1350, 4, 'r', 'Ori', 'The brightest reflection nebula in the sky, dust scattering starlight in Orion.'],
  [79, null, 5.403, -24.52, 41000, 60, 'g', 'Lep', 'A globular cluster possibly captured from the Canis Major Dwarf galaxy.'], [80, null, 16.284, -22.98, 32600, 47, 'g', 'Sco', 'One of the densest globular clusters; a nova was seen in it in 1860.'],
  [81, 'Bode’s Galaxy', 9.926, 69.065, 1.2e7, 45000, 's', 'UMa', 'A grand-design spiral with a 70-million-solar-mass black hole, interacting with M82.', 1],
  [82, 'Cigar Galaxy', 9.931, 69.68, 1.2e7, 18000, 'b', 'UMa', 'A starburst galaxy forming stars ten times faster than the Milky Way, with a superwind of gas from its core.'],
  [83, 'Southern Pinwheel Galaxy', 13.617, -29.866, 1.5e7, 27500, 's', 'Hya', 'A barred spiral that has hosted six supernovae in a century.', .2],
  [84, null, 12.418, 12.887, 6e7, 45000, 'b', 'Vir', 'A lenticular galaxy at the heart of Markarian’s Chain, with a 1.5-billion-solar-mass black hole.'], [85, null, 12.423, 18.19, 6e7, 60000, 'b', 'Com', 'A lenticular galaxy at the northern edge of the Virgo Cluster.'],
  [86, null, 12.437, 12.946, 5.2e7, 60000, 'b', 'Vir', 'A galaxy falling toward us at 244 km/s, moving through the Virgo Cluster.'], [88, null, 12.533, 14.42, 4.7e7, 65000, 's', 'Com', 'A spiral in the Virgo Cluster.', 1.1],
  [89, null, 12.595, 12.556, 5e7, 50000, 'b', 'Vir', 'A nearly spherical elliptical galaxy with faint shells of stars and a jet.'], [90, null, 12.614, 13.163, 5.8e7, 60000, 's', 'Vir', 'One of the largest spirals in Virgo, moving away from us only slowly relative to its cluster.', 1],
  [91, null, 12.592, 14.5, 6.3e7, 45000, 's', 'Com', 'A barred spiral whose identity was debated for two centuries.', .5], [92, null, 17.285, 43.136, 26700, 55, 'g', 'Her', 'A rich globular cluster, among the brightest and oldest in the northern sky.'],
  [93, null, 7.74, -23.86, 3600, 11, 'o', 'Pup'], [94, null, 12.848, 41.12, 1.6e7, 25000, 's', 'CVn', 'A spiral with a starburst ring around its core.', .3],
  [95, null, 10.733, 11.7, 3.8e7, 37500, 's', 'Leo', 'A barred spiral in the Leo I group.', .3], [96, null, 10.779, 11.82, 3.8e7, 50000, 's', 'Leo', 'The brightest member of the Leo I group, its disk lopsided by interactions.', .9],
  [97, 'Owl Nebula', 11.246, 55.02, 2030, 1.5, 'p', 'UMa', 'A planetary nebula whose two dark patches look like an owl’s eyes.'], [98, null, 12.23, 14.9, 4.4e7, 55000, 's', 'Com', 'A nearly edge-on spiral that is moving toward us.', 1.25],
  [99, null, 12.314, 14.42, 5e7, 50000, 's', 'Com', 'A lopsided spiral, the first Messier galaxy where spiral structure was noticed by eye.', .2], [100, null, 12.382, 15.82, 5.5e7, 70000, 's', 'Com', 'A grand-design spiral that Hubble used to calibrate the cosmic distance scale.', .3],
  [102, 'Spindle Galaxy', 15.109, 55.76, 4.4e7, 30000, 'b', 'Dra', 'A lenticular galaxy seen edge-on with a sharp dust lane; its identity as Messier’s object is disputed.', 1.45], [103, null, 1.553, 60.66, 8500, 7, 'o', 'Cas'],
  [105, null, 10.797, 12.58, 3.8e7, 30000, 'b', 'Leo', 'An elliptical galaxy of the Leo I group with a billion-solar-mass black hole.'], [106, null, 12.316, 47.3, 2.3e7, 65000, 's', 'CVn', 'A spiral with an active nucleus that shows water masers, used to measure its distance geometrically.', 1],
  [107, null, 16.542, -13.05, 20900, 45, 'g', 'Oph'], [108, null, 11.192, 55.67, 4.5e7, 55000, 's', 'UMa', 'A barred spiral seen nearly edge-on, near the Owl Nebula in the sky.', 1.4],
  [109, null, 11.96, 53.37, 8.3e7, 70000, 's', 'UMa', 'A barred spiral with a prominent bar and the brightest of its group.', .8], [110, null, .672, 41.685, 2.69e6, 8000, 'b', 'And', 'A dwarf elliptical satellite of the Andromeda Galaxy.'],
];

function messier(L, mobile) {
  const out = [], nS = mobile ? 2500 : 5000, nB = mobile ? 2000 : 4000;
  for (const [n, nm, ra, dec, d, r, c, con, txt, inc] of MESSIER) {
    const id = 'm' + n, name = nm ? `${nm} (M${n})` : `M${n}`, pos = radec(ra, dec, d), cn = CON[con], seed = 100 + n;
    const T = c === 's' ? 'Spiral galaxy' : c === 'b' ? 'Elliptical or irregular galaxy' : c === 'a' ? 'Star cloud / asterism' : TYPE[c];
    const o = { type: `${T} (M${n})`, q: nm || `Messier ${n}` };
    if (c === 'g' || c === 'o' || c === 'a') Object.assign(o, { col: c === 'g' ? '#ffe6b8' : '#cfe0ff', txt: txt || (c === 'g' ? `A globular cluster in ${cn}, a dense ball of ancient stars orbiting the Milky Way, about ${kly(d)} light-years away.` : `An open cluster in ${cn} about ${kly(d)} light-years away.`) });
    else if (c === 'e' || c === 'p' || c === 'r') Object.assign(o, { cl: [seed, NEB[c]], txt: txt || `A nebula in ${cn}.` });
    else {
      o.txt = txt || `A ${c === 's' ? 'spiral' : 'elliptical'} galaxy in ${cn}, about ${mly(d)} million light-years away.`;
      if (c === 's') Object.assign(o, { spiral: [nS, 2, seed, { tw: 5 + n % 4, bulge: .15 + (n % 3) * .05 }], inc: inc ?? .2 + n * .37 % 1.1 });
      else Object.assign(o, { blob: [nB, seed, n === 82 ? [.85, .88, 1] : [1, .86, .65], c === 'b' && n === 102 ? .2 : n === 82 ? .3 : .75], inc: inc || 0 });
    }
    out.push(L(id, name, c === 'g' || c === 'o' || c === 'a' ? 'cluster' : c === 's' || c === 'b' ? 'galaxy' : 'nebula', pos, r, o));
  }
  return out;
}

// Other notable objects.
// [id, name, RA h, Dec deg, distance ly, radius ly, class, text, extra]
const NGC = [
  ['tarantula', 'Tarantula Nebula', 5.646, -69.1, 160000, 325, 'e', 'The most active star-forming region in the Local Group, in the Large Magellanic Cloud; home of the most massive star known, R136a1.', { sc: ['JWST', 'Hubble'], q: 'Tarantula Nebula Webb' }],
  ['helix', 'Helix Nebula', 22.494, -20.837, 650, 1.4, 'p', 'One of the nearest planetary nebulae, a dying star’s shell seen almost face-on and nicknamed the Eye of God.', { sc: ['JWST', 'Hubble'], q: 'Helix Nebula' }],
  ['cateye', 'Cat’s Eye Nebula', 17.976, 66.633, 3300, .3, 'p', 'A dying star’s intricate, many-layered shells, among the most complex planetary nebulae known.', { sc: ['Hubble', 'JWST'] }],
  ['horsehead', 'Horsehead Nebula', 5.683, -2.458, 1375, 3.5, 'd', 'A dark cloud of dust and gas silhouetted against a glowing hydrogen nebula in Orion, imaged by Webb in 2023.', { sc: ['JWST', 'Hubble'] }],
  ['veil', 'Veil Nebula', 20.76, 30.7, 2100, 55, 's', 'The shattered remains of a star that exploded 10,000 to 20,000 years ago, spanning about 110 light-years.', { sc: ['Hubble'], q: 'Veil Nebula' }],
  ['rosette', 'Rosette Nebula', 6.54, 4.95, 5200, 65, 'e', 'A vast flower-shaped nebula with a hollow centre carved by the winds of its young cluster.', {}],
  ['northamerica', 'North America Nebula', 20.98, 44.3, 2590, 50, 'e', 'An emission nebula whose outline resembles the continent, next to the Pelican Nebula.', {}],
  ['flame', 'Flame Nebula', 5.68, -1.9, 1350, 7, 'e', 'Lit by the Belt star Alnitak, with a dark dust lane forming the flame.', {}],
  ['cone', 'Cone Nebula', 6.68, 9.9, 2500, 30, 'e', 'A dark pillar of gas and dust in the Christmas Tree Cluster region of Monoceros.', { sc: ['Hubble'] }],
  ['bubble', 'Bubble Nebula', 23.34, 61.2, 7100, 5, 'e', 'A ten-light-year bubble blown by the wind of a single massive star.', { sc: ['Hubble'] }],
  ['casa', 'Cassiopeia A', 23.39, 58.8, 11000, 5, 's', 'The youngest known supernova remnant in the Milky Way, from an explosion around 1680; Webb revealed its glowing, tangled shell.', { sc: ['JWST', 'Chandra'], q: 'Cassiopeia A' }],
  ['heart', 'Heart Nebula', 2.54, 61.45, 7500, 100, 'e', 'A glowing star-forming region shaped like a heart, powered by the cluster IC 1805.', {}],
  ['warpeace', 'War and Peace Nebula', 17.41, -34.2, 5500, 40, 'e', 'NGC 6357, a star-forming complex shaped like a dove and a skull in infrared and optical.', {}],
  ['butterfly', 'Butterfly Nebula', 17.22, -37.1, 3400, 1.5, 'p', 'NGC 6302, a planetary nebula whose central star, one of the hottest known, hides in a dusty torus.', { sc: ['Hubble', 'JWST'] }],
  ['eskimo', 'Eskimo Nebula', 7.48, 20.9, 2870, .4, 'p', 'NGC 2392, a planetary nebula with rays of gas that look like a parka hood.', { sc: ['Hubble'] }],
  ['saturnneb', 'Saturn Nebula', 21.07, -11.36, 5200, .5, 'p', 'NGC 7009, a planetary nebula with ansae that resemble Saturn’s rings.', {}],
  ['ngc346', 'NGC 346', .94, -72.18, 200000, 100, 'e', 'The brightest star-forming region of the Small Magellanic Cloud.', { sc: ['JWST', 'Hubble'], q: 'NGC 346' }],
  ['vela', 'Vela Supernova Remnant', 8.56, -45.2, 800, 50, 's', 'The expanding debris of a star that exploded 11,000 years ago, with the Vela Pulsar at its centre.', {}],
  ['ngc3603', 'NGC 3603', 11.25, -61.27, 22000, 12, 'o', 'A giant star-forming region and one of the most massive young clusters in the Milky Way.', { sc: ['Hubble'] }],
  ['westerlund1', 'Westerlund 1', 16.8, -45.85, 12500, 10, 'o', 'The most massive known young cluster in the Milky Way, packed with red supergiants and hypergiants.', { sc: ['JWST', 'Hubble'] }],
  ['doublecluster', 'Double Cluster', 2.33, 57.1, 7500, 30, 'o', 'Two young open clusters, h and chi Persei, visible side by side to the naked eye.', {}],
  ['hyades', 'Hyades', 4.43, 15.87, 153, 20, 'o', 'The nearest open cluster to the Sun, forming the V of Taurus around Aldebaran (a foreground star).', {}],
  ['47tuc', '47 Tucanae', .4, -72.08, 13400, 60, 'g', 'The second-brightest globular cluster, with millions of stars and a rich population of millisecond pulsars.', { sc: ['Hubble', 'JWST'], q: '47 Tucanae' }],
  ['ngc6397', 'NGC 6397', 17.67, -53.67, 7800, 20, 'g', 'One of the nearest globular clusters, with a collapsed core.', { sc: ['Hubble'] }],
];

// Dwarf and nearby galaxies: [id, name, RA h, Dec deg, distance ly, radius ly, type, text, kind (b blob / s spiral), inclination]
const GALX = [
  ['sagdw', 'Sagittarius Dwarf Galaxy', 18.92, -30.55, 70000, 5000, 'Dwarf spheroidal galaxy', 'Being shredded by the Milky Way; its star stream wraps around our galaxy. Includes the globular cluster M54.', 'b'],
  ['cmadw', 'Canis Major Dwarf', 7.2, -27.67, 25000, 3000, 'Disputed dwarf galaxy', 'Claimed in 2003 as the nearest galaxy, but some astronomers think it is only a warp in the Milky Way’s disk.', 'b'],
  ['fornaxdw', 'Fornax Dwarf Galaxy', 2.667, -34.45, 460000, 3500, 'Dwarf spheroidal galaxy', 'A Milky Way satellite with six globular clusters of its own.', 'b'],
  ['sculptordw', 'Sculptor Dwarf Galaxy', 1.0, -33.71, 290000, 3000, 'Dwarf spheroidal galaxy', 'A faint, old satellite of the Milky Way discovered in 1937.', 'b'],
  ['draco', 'Draco Dwarf Galaxy', 17.34, 57.92, 260000, 1500, 'Dwarf spheroidal galaxy', 'A satellite of the Milky Way dominated by dark matter, with few stars.', 'b'],
  ['ursaminor', 'Ursa Minor Dwarf Galaxy', 15.15, 67.22, 200000, 1500, 'Dwarf spheroidal galaxy', 'A faint satellite of the Milky Way near the North Star.', 'b'],
  ['carinadw', 'Carina Dwarf Galaxy', 6.69, -50.97, 330000, 1500, 'Dwarf spheroidal galaxy', 'A satellite of the Milky Way with several distinct bursts of star formation.', 'b'],
  ['leo1', 'Leo I', 10.138, 12.31, 820000, 1500, 'Dwarf spheroidal galaxy', 'One of the most distant Milky Way satellites, about 820,000 light-years away.', 'b'],
  ['leo2', 'Leo II', 11.225, 22.15, 700000, 1000, 'Dwarf spheroidal galaxy', 'A tiny, faint satellite of the Milky Way.', 'b'],
  ['ngc6822', 'Barnard’s Galaxy', 19.75, -14.8, 1.6e6, 5000, 'Irregular dwarf galaxy (NGC 6822)', 'A Local Group irregular galaxy with active star-forming regions.', 'b'],
  ['ic1613', 'IC 1613', 1.093, 2.13, 2.4e6, 5000, 'Irregular dwarf galaxy', 'A Local Group dwarf where Cepheid variables helped calibrate cosmic distances.', 'b'],
  ['wlm', 'WLM Galaxy', .034, -15.46, 3e6, 4000, 'Irregular dwarf galaxy', 'A remote, isolated member of the Local Group on its outskirts.', 'b'],
  ['leoa', 'Leo A', 9.93, 30.75, 2.5e6, 2000, 'Irregular dwarf galaxy', 'One of the most metal-poor galaxies of the Local Group.', 'b'],
  ['pegdw', 'Pegasus Dwarf Irregular', 23.47, 14.74, 2.7e6, 3000, 'Irregular dwarf galaxy', 'A faint dwarf galaxy on the Local Group’s edge.', 'b'],
  ['ngc147', 'NGC 147', .55, 48.5, 2.5e6, 3000, 'Dwarf elliptical galaxy', 'A satellite of the Andromeda Galaxy.', 'b'],
  ['ngc185', 'NGC 185', .64, 48.34, 2e6, 2500, 'Dwarf elliptical galaxy', 'A satellite of the Andromeda Galaxy with a small amount of gas and dust.', 'b'],
  ['ngc55', 'NGC 55', .25, -39.2, 6.5e6, 25000, 'Barred irregular galaxy', 'A nearby Sculptor Group galaxy seen almost edge-on.', 's', 1.3],
  ['ngc300', 'NGC 300', .915, -37.68, 6.5e6, 20000, 'Spiral galaxy', 'A face-on spiral in the Sculptor Group.', 's', .5],
  ['ngc253', 'Sculptor Galaxy', .793, -25.29, 1.1e7, 45000, 'Starburst spiral galaxy (NGC 253)', 'A dusty starburst galaxy forming stars rapidly, with a wind of gas blowing out of its core.', 's', 1.3],
  ['ngc6946', 'Fireworks Galaxy', 20.6, 60.15, 2.2e7, 20000, 'Spiral galaxy (NGC 6946)', 'Hosts the most observed supernovae of any galaxy, ten since 1917.', 's', .3],
  ['ngc4631', 'Whale Galaxy', 12.7, 32.54, 2.5e7, 40000, 'Edge-on spiral (NGC 4631)', 'A distorted edge-on galaxy being tugged by its small companion.', 's', 1.5],
  ['cena', 'Centaurus A', 13.425, -43.02, 1.3e7, 40000, 'Active galaxy (NGC 5128)', 'The nearest active galaxy, an elliptical crossed by a dark dust lane after swallowing a spiral. Huge radio jets stretch a million light-years.', 'b', 0],
  ['antennae', 'Antennae Galaxies', 12.031, -18.87, 6.5e7, 50000, 'Merging galaxies (NGC 4038/4039)', 'Two galaxies colliding; the crash lights up new star clusters and has flung out long tails.', 'b', 0],
  ['ngc1365', 'Great Barred Spiral', 3.56, -36.14, 5.6e7, 100000, 'Barred spiral galaxy (NGC 1365)', 'One of the most striking barred spirals, in the Fornax Cluster.', 's', .6],
  ['ngc1300', 'NGC 1300', 3.33, -19.41, 6.1e7, 55000, 'Barred spiral galaxy', 'A prototypical barred spiral in the Eridanus cluster, with a spiral inside its bar.', 's', .3],
  ['ngc4565', 'Needle Galaxy', 12.61, 25.99, 4.3e7, 80000, 'Edge-on spiral (NGC 4565)', 'A spiral seen exactly edge-on, with a thin dust lane across its bulge.', 's', 1.5],
  ['ngc891', 'NGC 891', 2.376, 42.35, 3e7, 50000, 'Edge-on spiral', 'A Milky Way-like spiral seen edge-on with dust blown out of its disk.', 's', 1.5],
  ['cartwheel', 'Cartwheel Galaxy', .628, -33.72, 5e8, 75000, 'Ring galaxy', 'A galaxy struck by a smaller one, sending a ring-shaped shockwave of star birth outward.', 's', .3],
  ['hoag', 'Hoag’s Object', 15.287, 21.585, 6e8, 50000, 'Ring galaxy', 'A near-perfect ring of blue stars around a yellow core, the cause of which is still debated.', 'b', 0],
  ['ngc4889', 'NGC 4889', 13.002, 27.977, 3.08e8, 120000, 'Giant elliptical galaxy', 'The brightest galaxy of the Coma Cluster, with a black hole of billions of solar masses.', 'b', 0],
  // Local Group and neighbours (approximate catalogue positions and distances)
  ['ic10', 'IC 10', .34, 59.3, 2.2e6, 3000, 'Irregular dwarf galaxy', 'The only starburst galaxy in the Local Group, hidden behind the Milky Way’s dust.', 'b'],
  ['andi', 'Andromeda I', .762, 38.04, 2.5e6, 1500, 'Dwarf spheroidal galaxy', 'A faint satellite of the Andromeda Galaxy.', 'b'],
  ['andii', 'Andromeda II', 1.275, 33.43, 2.2e6, 2000, 'Dwarf spheroidal galaxy', 'A large, faint satellite of the Andromeda Galaxy.', 'b'],
  ['andiii', 'Andromeda III', .592, 36.5, 2.5e6, 1500, 'Dwarf spheroidal galaxy', 'A faint satellite of the Andromeda Galaxy.', 'b'],
  ['sextansdw', 'Sextans Dwarf Galaxy', 10.217, -1.61, 280000, 3000, 'Dwarf spheroidal galaxy', 'A very faint, diffuse Milky Way satellite found in 1990.', 'b'],
  ['phoenixdw', 'Phoenix Dwarf', 1.852, -44.45, 1.4e6, 2000, 'Dwarf transition galaxy', 'An isolated dwarf with both old stars and a little gas, on the Local Group’s outskirts.', 'b'],
  ['tucanadw', 'Tucana Dwarf', 22.697, -64.42, 2.9e6, 1500, 'Dwarf spheroidal galaxy', 'One of the most isolated dwarf galaxies of the Local Group, with no gas at all.', 'b'],
  ['cetusdw', 'Cetus Dwarf', .435, -11.04, 2.5e6, 2000, 'Dwarf spheroidal galaxy', 'An isolated, gas-free dwarf galaxy far from both big Local Group spirals.', 'b'],
  ['aquariusdw', 'Aquarius Dwarf (DDO 210)', 20.78, -12.85, 3.2e6, 1500, 'Dwarf irregular galaxy', 'A tiny gas-poor dwarf on the edge of the Local Group.', 'b'],
  ['sagdig', 'Sagittarius Dwarf Irregular', 19.998, -17.68, 3.5e6, 1500, 'Dwarf irregular galaxy', 'One of the Local Group’s most remote members, near its boundary with the Sculptor Group.', 'b'],
  ['ngc3109', 'NGC 3109', 10.052, -26.16, 4.3e6, 10000, 'Irregular galaxy', 'A small barred irregular at the edge of the Local Group, with companions Antlia, Sextans A and B.', 'b'],
  ['sextansa', 'Sextans A', 10.185, -4.69, 4.3e6, 3000, 'Irregular dwarf galaxy', 'A gas-rich dwarf with a ring of young stars, in the NGC 3109 association.', 'b'],
  ['sextansb', 'Sextans B', 10.0, 5.33, 4.4e6, 3000, 'Irregular dwarf galaxy', 'A dwarf irregular galaxy in the NGC 3109 association.', 'b'],
  ['antliadw', 'Antlia Dwarf', 10.078, -27.33, 4.3e6, 1500, 'Dwarf spheroidal galaxy', 'A faint companion of NGC 3109.', 'b'],
  ['ic342', 'IC 342', 3.78, 68.1, 1.1e7, 35000, 'Spiral galaxy', 'A face-on spiral hidden behind the Milky Way’s dust, once suspected to be a Local Group member.', 's', .4],
  ['maffei1', 'Maffei 1', 2.61, 59.65, 1e7, 25000, 'Elliptical galaxy', 'A giant elliptical obscured by the Milky Way’s disk, discovered in infrared in 1968.', 'b'],
  ['maffei2', 'Maffei 2', 2.698, 59.6, 1e7, 20000, 'Spiral galaxy', 'A barred spiral hidden by the Milky Way’s dust, next to Maffei 1.', 's', .9],
  ['ngc2403', 'NGC 2403', 7.615, 65.6, 1e7, 30000, 'Spiral galaxy', 'A spiral in the M81 group, with bright star-forming regions.', 's', .6],
  ['ngc4945', 'NGC 4945', 13.09, -49.47, 1.3e7, 45000, 'Barred spiral galaxy', 'A nearly edge-on starburst spiral with an active nucleus, in the Centaurus A group.', 's', 1.4],
  ['ngc7793', 'NGC 7793', 23.964, -32.59, 1.3e7, 25000, 'Spiral galaxy', 'A flocculent spiral in the Sculptor Group.', 's', .5],
  ['ngc4449', 'NGC 4449', 12.47, 44.09, 1.2e7, 12000, 'Irregular starburst galaxy', 'A nearby irregular galaxy forming stars at a high rate.', 'b'],
  ['ngc3621', 'NGC 3621', 11.305, -32.81, 2.2e7, 30000, 'Spiral galaxy', 'A spiral whose Cepheid stars helped pin down the cosmic distance scale.', 's', .6],
  ['ngc2903', 'NGC 2903', 9.536, 21.5, 3e7, 50000, 'Barred spiral galaxy', 'A barred spiral in Leo with bright star-forming knots at its centre.', 's', .8],
  ['ngc3628', 'NGC 3628', 11.338, 13.59, 3.5e7, 50000, 'Edge-on spiral galaxy', 'The Hamburger Galaxy, third member of the Leo Triplet, with a long tidal tail.', 's', 1.5],
  ['ngc3115', 'Spindle Galaxy', 10.087, -7.72, 3.2e7, 40000, 'Lenticular galaxy (NGC 3115)', 'A lens-shaped galaxy with a supermassive black hole of about a billion Suns.', 'b'],
  ['ngc7331', 'NGC 7331', 22.618, 34.42, 4e7, 60000, 'Spiral galaxy', 'A Milky Way look-alike, seen at a steep angle.', 's', 1.2],
  ['ngc1097', 'NGC 1097', 2.772, -30.27, 4.5e7, 100000, 'Barred spiral galaxy', 'A barred spiral with a ring of star formation and a small companion.', 's', .6],
  ['ngc5907', 'Splinter Galaxy', 15.265, 56.33, 5e7, 80000, 'Edge-on spiral (NGC 5907)', 'A thin edge-on spiral with a faint stellar stream looping around it.', 's', 1.5],
  ['ngc1316', 'Fornax A (NGC 1316)', 3.378, -37.21, 6.2e7, 90000, 'Giant elliptical galaxy', 'A merger remnant and bright radio galaxy in the Fornax Cluster’s outskirts.', 'b'],
  ['ngc1399', 'NGC 1399', 3.642, -35.45, 6.2e7, 60000, 'Giant elliptical galaxy', 'The central galaxy of the Fornax Cluster, ringed by thousands of globular clusters.', 'b'],
];

// Galaxy clusters and superclusters: [id, name, RA h, Dec deg, distance ly, radius ly, type, text, search]
const CLUSTERS = [
  ['fornaxcl', 'Fornax Cluster', 3.64, -35.45, 6.2e7, 3e6, 'Galaxy cluster', 'A compact cluster of about 60 bright galaxies, the second richest within 100 million light-years.'],
  ['centaurus', 'Centaurus Cluster', 12.8, -41.3, 1.5e8, 3e6, 'Galaxy cluster', 'A rich cluster being pulled by the Great Attractor.'],
  ['perseus', 'Perseus Cluster', 3.33, 41.5, 2.4e8, 5e6, 'Galaxy cluster (Abell 426)', 'One of the most massive known structures, bathed in hot gas where Chandra found sound waves.'],
  ['coma', 'Coma Cluster', 12.99, 27.98, 3.2e8, 1e7, 'Galaxy cluster', 'Thousands of galaxies; in 1933 Fritz Zwicky used its motions to first infer dark matter.'],
  ['ga', 'Great Attractor', 16.2, -60.9, 2.2e8, 5e7, 'Gravitational anomaly (Norma Cluster)', 'A region of overdensity pulling the Local Group and thousands of galaxies, hidden behind the Milky Way.'],
  ['shapley', 'Shapley Supercluster', 13.5, -31, 6.5e8, 1.5e8, 'Supercluster', 'The largest concentration of galaxies in the nearby universe, with hundreds of clusters.'],
];

// Lensing clusters and the most distant objects (comoving distances): [id, name, RA h, Dec deg, distance ly, radius ly, type, text, [lens seed] or colour]
const FAR = [
  ['abell2744', 'Abell 2744 (Pandora’s Cluster)', .239, -30.4, 4.2e9, 3e6, 'Lensing galaxy cluster', 'A violent collision of several clusters; its gravity magnifies galaxies behind it, studied by Webb.', { dc: [63, 1], sc: ['JWST', 'Hubble'], q: 'Abell 2744 Webb' }],
  ['abell1689', 'Abell 1689', 13.19, -1.34, 2.45e9, 3e6, 'Lensing galaxy cluster', 'A giant cluster whose gravity makes hundreds of arcs; it helped map dark matter.', { dc: [64, 1], sc: ['Hubble'], q: 'Abell 1689' }],
  ['elgordo', 'El Gordo', 1.048, -49.26, 1e10, 3e6, 'Galaxy cluster collision (ACT-CL J0102-4915)', 'The most massive cluster known at its distance, two clusters merging 7 billion years ago.', { dc: [65, 1], sc: ['JWST', 'Chandra'], q: 'El Gordo cluster' }],
  ['bullet', 'Bullet Cluster', 6.975, -55.94, 4e9, 3e6, 'Colliding galaxy clusters (1E 0657-56)', 'Two clusters in collision; their gas lags behind while dark matter passes through, direct evidence for dark matter.', { dc: [66, 1], sc: ['Chandra', 'Hubble'], q: 'Bullet Cluster' }],
  ['3c273', 'Quasar 3C 273', 12.485, 2.052, 2.2e9, 1500, 'Quasar', 'The first quasar identified (1963), shining as brightly as four trillion Suns, 2.4 billion years back, with a jet 200,000 light-years long.', { col: '#bfe0ff', s: 2e7, vmax: 1e12, sc: ['Hubble', 'Chandra'], q: '3C 273 quasar' }],
  ['earendel', 'Earendel', 1.623, -8.45, 2.8e10, 1000, 'Most distant single star (lensed, z ≈ 6.2)', 'A star magnified by a cluster’s gravity, seen 900 million years after the Big Bang; Webb has since probed it.', { col: '#9fc8ff', s: 2e8, vmax: 1e12, sc: ['Hubble', 'JWST'], q: 'Earendel' }],
  ['j0529', 'J0529-4351', 5.485, -43.86, 2.35e10, 1500, 'Brightest quasar known (z ≈ 3.96)', 'Powered by a black hole eating about one Sun per day; it outshines a trillion Suns.', { col: '#d8c8ff', s: 3e8, vmax: 1e12 }],
  ['gnz11', 'GN-z11', 12.607, 62.24, 3.22e10, 1500, 'Very distant galaxy (z ≈ 10.6)', 'Seen 430 million years after the Big Bang; Webb confirmed its distance and found it already holds a growing black hole.', { col: '#ff9a6a', s: 5e8, vmax: 1e12, sc: ['Hubble', 'JWST'], q: 'GN-z11' }],
  ['momz14', 'MoM-z14', 10.0, 2.2, 3.38e10, 1500, 'Very distant galaxy (z ≈ 14.4)', 'Confirmed by Webb in 2025 about 280 million years after the Big Bang; it is the most distant galaxy confirmed.', { col: '#ff8a5a', s: 5e8, vmax: 1e12, sc: ['JWST'], q: 'MoM-z14' }],
];

function more(L, mobile) {
  const out = [], nS = mobile ? 2500 : 5000, nB = mobile ? 2000 : 4000;
  NGC.forEach(([id, name, ra, dec, d, r, c, txt, x], i) => {
    const o = Object.assign({ type: TYPE[c], txt, q: x.q || name }, x);
    if (c === 'g' || c === 'o') o.col = c === 'g' ? '#ffe6b8' : '#cfe0ff'; else o.cl = [140 + i, NEB[c]];
    out.push(L(id, name, c === 'g' || c === 'o' ? 'cluster' : 'nebula', radec(ra, dec, d), r, o));
  });
  GALX.forEach(([id, name, ra, dec, d, r, type, txt, k, inc], i) => {
    const o = { type, txt, q: name, inc: inc || 0 };
    if (k === 's') o.spiral = [nS, 2, 200 + i, { tw: 5 + i % 3, bulge: .2 }]; else o.blob = [id === 'cena' || id === 'ngc4889' ? nB * 2 : nB, 200 + i, id === 'sagdw' || d < 3e6 ? [.85, .88, 1] : [1, .86, .65], id === 'cena' ? .6 : .8];
    out.push(L(id, name, 'galaxy', radec(ra, dec, d), r, o));
  });
  for (const [id, name, ra, dec, d, r, type, txt] of CLUSTERS) out.push(L(id, name, 'region', radec(ra, dec, d), r, { s: r * 8, vmin: r * 2, vmax: r * 300, pri: 6, type, txt, q: name }));
  for (const [id, name, ra, dec, d, r, type, txt, x] of FAR) out.push(L(id, name, 'deep', radec(ra, dec, d), r, Object.assign({ type, txt, s: 2.5e7, vmax: 1e12 }, x)));
  return out;
}
