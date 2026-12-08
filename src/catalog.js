// Every mapped object. Positions are light-years in galactic coordinates (Sun at origin).
// r = radius in ly. s = comfortable viewing distance. vmin/vmax = zoom range where its label shows.
// q = search phrase for the NASA Image Library (desktop build pulls real imagery with it).
import { gal, AU } from './util.js';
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
