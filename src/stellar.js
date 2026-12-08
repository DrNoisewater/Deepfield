// Real stars (as 3D bodies), binary companions, exoplanet systems, black holes and pulsars.
// Positions from right ascension, declination and distance; sizes and temperatures from published values (rounded).
import { AU, KM } from './util.js';
import { radec, plane, bb, hexOf } from './astro.js';
import { gal } from './util.js';

const RSUN = 696000 * KM, REARTH = 6371 * KM, n0 = v => v.toLocaleString('en-US', { maximumSignificantDigits: 3 });
const per = d => d < 2 ? (d * 24).toFixed(1) + ' hours' : d < 700 ? d.toFixed(1) + ' days' : (d / 365.25).toFixed(1) + ' years';

// [id, name, RA h, Dec deg, distance ly, radius (Sun = 1), temperature K, type, text, extra]
const STARS = [
  ['alphacen', 'Alpha Centauri A', 14.660, -60.835, 4.37, 1.22, 5790, 'G2V star', 'The nearest Sun-like star. With Alpha Centauri B it forms a pair that orbits every 80 years.', { q: 'Alpha Centauri' }],
  ['proxima', 'Proxima Centauri', 14.495, -62.679, 4.24, .154, 3042, 'M5.5V red dwarf', 'The closest star to the Sun, a flaring red dwarf with at least two planets.', { q: 'Proxima Centauri' }],
  ['barnard', 'Barnard’s Star', 17.963, 4.693, 5.96, .196, 3134, 'M4V red dwarf', 'The fastest-moving star across our sky.'],
  ['wolf359', 'Wolf 359', 10.940, 7.014, 7.86, .16, 2800, 'M6V red dwarf', 'One of the faintest and lowest-mass stars known nearby.'],
  ['sirius', 'Sirius A', 6.752, -16.716, 8.6, 1.71, 9940, 'A1V star', 'The brightest star in the night sky, orbited by the white dwarf Sirius B.', { q: 'Sirius Hubble' }],
  ['epseri', 'Epsilon Eridani', 3.549, -9.458, 10.5, .74, 5084, 'K2V star', 'A young Sun-like star with a dusty debris disk and a giant planet.', { disk: [35, 90] }],
  ['procyon', 'Procyon', 7.655, 5.225, 11.46, 2.05, 6530, 'F5IV star', 'A bright subgiant with a white-dwarf companion.'],
  ['tauceti', 'Tau Ceti', 1.734, -15.94, 11.9, .79, 5344, 'G8V star', 'A nearby Sun-like star with candidate planets and a heavy debris disk.'],
  ['altair', 'Altair', 19.846, 8.868, 16.7, 1.63, 7700, 'A7V star', 'Spins so fast (about 9 hours) that it bulges at the equator.'],
  ['vega', 'Vega', 18.616, 38.784, 25, 2.36, 9600, 'A0V star', 'Webb and Hubble imaged its wide, smooth debris disk.', { disk: [60, 180], q: 'Vega debris disk' }],
  ['fomalhaut', 'Fomalhaut', 22.961, -29.622, 25.1, 1.84, 8590, 'A3V star', 'Surrounded by a sharp dust ring about 140 AU across, imaged in detail by Webb.', { disk: [133, 158], q: 'Fomalhaut Webb' }],
  ['arcturus', 'Arcturus', 14.261, 19.182, 36.7, 25.4, 4286, 'K1.5III red giant', 'The brightest star in the northern sky, an old red giant.'],
  ['capella', 'Capella', 5.278, 45.998, 42.9, 11.98, 4970, 'G-type giant pair', 'Actually two yellow giants orbiting each other every 104 days.'],
  ['aldebaran', 'Aldebaran', 4.599, 16.509, 65, 44, 3900, 'K5III red giant', 'The orange eye of Taurus, 44 times wider than the Sun.'],
  ['regulus', 'Regulus', 10.139, 11.967, 79, 3.1, 12460, 'B8IV star', 'A hot, rapidly spinning star in Leo.'],
  ['spica', 'Spica', 13.420, -11.161, 250, 7.5, 22400, 'B1V binary', 'A close pair of hot blue stars distorted into egg shapes by each other.'],
  ['canopus', 'Canopus', 6.399, -52.696, 310, 71, 7400, 'A9II bright giant', 'The second-brightest star in the night sky.'],
  ['polaris', 'Polaris', 2.530, 89.264, 433, 37.5, 6000, 'F7Ib supergiant', 'The North Star, a pulsating Cepheid supergiant.'],
  ['betel', 'Betelgeuse', 5.919, 7.407, 548, 764, 3600, 'M1-2Ia red supergiant', 'If it replaced the Sun it would reach past Mars. It will end as a supernova.'],
  ['antares', 'Antares', 16.490, -26.432, 550, 680, 3660, 'M1.5Iab red supergiant', 'The red heart of Scorpius, about 680 times wider than the Sun.'],
  ['rigel', 'Rigel', 5.242, -8.202, 860, 79, 12100, 'B8Ia blue supergiant', 'A blue supergiant some 100,000 times brighter than the Sun.'],
  ['deneb', 'Deneb', 20.690, 45.280, 2600, 203, 8500, 'A2Ia supergiant', 'One of the most luminous stars visible to the naked eye.'],
  ['vycma', 'VY Canis Majoris', 7.381, -25.767, 3900, 1420, 3490, 'Red hypergiant', 'One of the largest known stars, shedding huge clouds of gas.'],
  ['etacar', 'Eta Carinae', 10.751, -59.684, 7500, 240, 20000, 'Luminous blue variable', 'A violently unstable star system that erupted in the 1840s, inside the Carina Nebula.', { q: 'Eta Carinae Hubble' }],
  ['uyscuti', 'UY Scuti', 18.461, -12.461, 9500, 909, 3365, 'Red supergiant', 'Among the largest stars known; size estimates range widely.'],
  // exoplanet hosts
  ['trappist', 'TRAPPIST-1', 23.107, -5.041, 40.7, .119, 2566, 'M8V ultracool dwarf', 'Seven rocky, Earth-sized planets, three in the habitable zone. A key JWST target.', { q: 'TRAPPIST-1' }],
  ['55cnc', '55 Cancri', 8.877, 28.33, 41, .94, 5200, 'K0IV-V star', 'Hosts five planets, including a lava world with a 17-hour year.'],
  ['51peg', '51 Pegasi', 22.958, 20.769, 50.6, 1.15, 5768, 'G2IV star', 'The first Sun-like star found to have a planet (1995, Nobel Prize 2019).'],
  ['betapic', 'Beta Pictoris', 5.788, -51.066, 63.4, 1.5, 8052, 'A6V star', 'A young star with a huge edge-on debris disk and two giant planets.', { disk: [20, 160] }],
  ['toi700', 'TOI-700', 6.475, -65.578, 101.4, .42, 3480, 'M2V red dwarf', 'Hosts TOI-700 d, an Earth-sized planet in the habitable zone found by TESS.'],
  ['hr8799', 'HR 8799', 23.124, 21.134, 133, 1.34, 7430, 'A5V star', 'Four giant planets photographed directly, orbiting over decades.', { q: 'HR 8799 planets' }],
  ['hd209458', 'HD 209458', 22.053, 18.884, 157, 1.2, 6065, 'G0V star', 'Its planet was the first seen transiting and the first with a measured atmosphere.'],
  ['kepler186', 'Kepler-186', 19.910, 43.955, 580, .52, 3755, 'M1V red dwarf', 'Hosts the first Earth-sized planet found in a habitable zone.'],
  ['kepler452', 'Kepler-452', 19.739, 44.278, 1800, 1.11, 5757, 'G2V star', 'A Sun-like star with a planet on a 385-day orbit.'],
];
// Companions on circular orbits around a primary: [id, name, primary, a AU, period days, radius (Sun = 1), T, type, text]
const COMPANIONS = [
  ['siriusb', 'Sirius B', 'sirius', 20, 50.1 * 365.25, .0084, 25000, 'White dwarf', 'An Earth-sized stellar remnant with about the Sun’s mass; a teaspoon would weigh tonnes.'],
  ['alphacenb', 'Alpha Centauri B', 'alphacen', 23.4, 79.9 * 365.25, .86, 5260, 'K1V star', 'The smaller, orange partner of Alpha Centauri A.'],
];
// Exoplanets: [id, name, host, a AU, period days, radius (Earth = 1), style, text]
const EXO = [
  ['proxb', 'Proxima b', 'proxima', .0485, 11.19, 1.07, 'rock', 'At least Earth-mass, in the habitable zone of the nearest star, though bathed in flares.'],
  ['proxd', 'Proxima d', 'proxima', .029, 5.12, .7, 'rock', 'A small planet, about a quarter of Earth’s mass.'],
  ['t1b', 'TRAPPIST-1 b', 'trappist', .01154, 1.51, 1.12, 'lava', 'Webb measured its dayside: hot and probably without a thick atmosphere.'],
  ['t1c', 'TRAPPIST-1 c', 'trappist', .0158, 2.42, 1.10, 'rock', 'Webb found no thick carbon-dioxide atmosphere.'],
  ['t1d', 'TRAPPIST-1 d', 'trappist', .0223, 4.05, .79, 'ocean', 'At the inner edge of the habitable zone.'],
  ['t1e', 'TRAPPIST-1 e', 'trappist', .0293, 6.10, .92, 'ocean', 'One of the best candidates in the system for liquid water.'],
  ['t1f', 'TRAPPIST-1 f', 'trappist', .0385, 9.21, 1.05, 'ice', 'Habitable-zone world, possibly icy.'],
  ['t1g', 'TRAPPIST-1 g', 'trappist', .0469, 12.35, 1.13, 'ice', 'The largest of the seven.'],
  ['t1h', 'TRAPPIST-1 h', 'trappist', .0619, 18.77, .76, 'ice', 'The outermost, likely frozen.'],
  ['55cnce', '55 Cancri e', '55cnc', .0154, .7365, 1.88, 'lava', 'A lava world; Webb data suggest it may have a thick atmosphere.'],
  ['51pegb', '51 Pegasi b', '51peg', .0527, 4.23, 13.4, 'hot', 'A “hot Jupiter” circling its star in four days.'],
  ['epserib', 'Epsilon Eridani b', 'epseri', 3.5, 2690, 12, 'gas', 'A Jupiter-like planet seven years around.'],
  ['betapicb', 'Beta Pictoris b', 'betapic', 9.9, 8700, 16, 'gas', 'A young super-Jupiter photographed directly.'],
  ['toi700d', 'TOI-700 d', 'toi700', .163, 37.4, 1.07, 'ocean', 'An Earth-sized habitable-zone planet.'],
  ['hr8799e', 'HR 8799 e', 'hr8799', 16.4, 45 * 365.25, 13, 'gas', 'Innermost of four directly imaged giants.'],
  ['hr8799d', 'HR 8799 d', 'hr8799', 26.7, 100 * 365.25, 13, 'gas', 'A young giant several times Jupiter’s mass.'],
  ['hr8799c', 'HR 8799 c', 'hr8799', 41, 190 * 365.25, 13, 'gas', 'Webb has detected carbon dioxide in its atmosphere.'],
  ['hr8799b', 'HR 8799 b', 'hr8799', 71, 460 * 365.25, 13, 'gas', 'The outermost, taking centuries to orbit.'],
  ['hd209458b', 'HD 209458 b', 'hd209458', .047, 3.52, 15.5, 'hot', 'A puffed-up hot Jupiter losing its atmosphere into space.'],
  ['k186f', 'Kepler-186 f', 'kepler186', .432, 129.9, 1.17, 'ocean', 'The first Earth-sized planet found in a habitable zone (2014).'],
  ['k452b', 'Kepler-452 b', 'kepler452', 1.05, 384.8, 1.6, 'ocean', 'A super-Earth on a near Earth-like orbit around a Sun-like star.'],
];
const STYLE = {
  rock: s => [s, 'rock', [172, 124, 92], [88, 60, 46]], ocean: s => [s, 'earth', [30, 80, 150], [20, 60, 120]],
  ice: s => [s, 'rock', [222, 232, 242], [150, 170, 196]], gas: s => [s, 'bands', [214, 182, 140], [140, 100, 72]],
  hot: s => [s, 'bands', [150, 72, 44], [48, 22, 20]], lava: s => [s, 'rock', [255, 120, 40], [56, 18, 10]],
};
// Black holes: [id, name, position, mass (Sun = 1), disk tilt rad, type, text, companion?]
const rsLy = m => 2.953 * m * KM;

export function makeStellar() {
  const out = [], byId = {};
  const push = o => { out.push(o); byId[o.id] = o; return o; };
  for (const [id, name, ra, dec, d, rs, T, type, txt, x = {}] of STARS) {
    push({
      id, name, kind: 'star', layer: 'stars', pos: radec(ra, dec, d), r: rs * RSUN, T, col: hexOf(bb(T)), type, txt, q: x.q || name, disk: x.disk,
      vmax: d < 60 ? 250 : Math.max(3000, d * 6), dist: d,
      facts: [['Radius', `${n0(rs)} × Sun`], ['Surface temperature', `${T.toLocaleString('en-US')} K`]],
    });
  }
  for (const [id, name, prim, a, Pd, rs, T, type, txt] of COMPANIONS) {
    const p = byId[prim], pl = plane(id.length + 3, .7);
    push({
      id, name, kind: 'star', layer: 'stars', pos: [...p.pos], r: rs * RSUN, T, col: hexOf(bb(T)), type, txt, q: name,
      orb: { type: 'circ', parent: prim, a: a * AU, P: Pd, phase: 1, ...pl }, vmax: a * AU * 300,
      facts: [['Radius', `${n0(rs)} × Sun`], ['Surface temperature', `${T.toLocaleString('en-US')} K`], ['Orbit', `${a} AU, ${per(Pd)}`]],
    });
  }
  for (const [id, name, host, a, Pd, re, style, txt] of EXO) {
    const h = byId[host]; h.pl = h.pl || plane(host.length * 5 + 1, .35); h.sys = Math.max(h.sys || 0, a * AU);
    push({
      id, name, kind: 'planet', sub: 'exo', layer: 'exo', pos: [...h.pos], r: re * REARTH, tex: STYLE[style](id.length * 13 + a * 100 | 0), glowy: style === 'lava' || style === 'hot',
      type: `Exoplanet · ${style === 'hot' ? 'hot Jupiter' : style === 'gas' ? 'gas giant' : style === 'lava' ? 'lava world' : style === 'ocean' ? 'possible water world' : style === 'ice' ? 'icy world' : 'rocky world'}`,
      txt, q: name, orb: { type: 'circ', parent: host, a: a * AU, P: Pd, phase: (id.length * 2.1) % 6.28, ...h.pl }, vmax: a * AU * 400,
      facts: [['Orbital period', per(Pd)], ['Distance from star', `${a} AU`], ['Radius', `${re} × Earth`]],
    });
  }
  for (const o of out) if (o.sys) { o.s = Math.max(o.r * 8, o.sys * 3); o.type += ` · ${out.filter(p => p.orb?.parent === o.id && p.sub === 'exo').length} known planets`; }

  const bh = (id, name, pos, m, inc, type, txt, extra = {}) => push(Object.assign({
    id, name, kind: 'bh', layer: 'compact', pos, r: rsLy(m) * 14, rsLy: rsLy(m), mass: m, inc, type, txt, q: extra.q || name, col: '#ff9b5a',
    facts: [['Mass', `${n0(m)} × Sun`], ['Event horizon', `${n0(rsLy(m) * 2 / KM)} km across`]],
  }, extra));
  bh('sgra', 'Sagittarius A*', gal(0, 0, 26670), 4.3e6, 1.25, 'Supermassive black hole', 'The black hole at the centre of the Milky Way, imaged by the Event Horizon Telescope in 2022.', { vmax: 2e4, sc: ['Event Horizon Telescope', 'JWST'], q: 'Sagittarius A* black hole' });
  bh('m87bh', 'M87*', gal(283.8, 74.5, 5.35e7), 6.5e9, .3, 'Supermassive black hole', 'The first black hole ever imaged (2019). We see its glowing ring nearly face-on.', { vmax: 2e3, sc: ['Event Horizon Telescope'], q: 'M87 black hole' });
  bh('ton618', 'TON 618', radec(12.473, 31.48, 1.82e10), 4e10, 1.1, 'Ultramassive black hole (quasar)', 'One of the most massive black holes known, powering a quasar seen 10.8 billion years back in time.', { vmax: 1e13, s: rsLy(4e10) * 70 });
  bh('cygx1', 'Cygnus X-1', radec(19.972, 35.202, 7200), 21, 1.4, 'Stellar black hole + blue supergiant', 'The first object widely accepted as a black hole (1970s), feeding on its giant companion.', { vmax: 2e4 });
  bh('gaiabh1', 'Gaia BH1', radec(17.478, -.581, 1560), 9.6, 1.0, 'Dormant stellar black hole', 'The nearest known black hole, found by Gaia from the wobble of a Sun-like star.', { vmax: 6e3 });
  bh('gaiabh3', 'Gaia BH3', radec(19.655, 14.93, 1926), 33, 1.2, 'Dormant stellar black hole', 'The most massive stellar black hole known in our galaxy (2024).', { vmax: 6e3 });
  bh('v404', 'V404 Cygni', radec(20.402, 33.867, 7800), 9, 1.3, 'Stellar black hole', 'Flares violently when it gulps gas from its companion; erupted in 2015.', { vmax: 2e4 });
  for (const [id, name, prim, a, Pd, rs, T, type] of [
    ['cygx1star', 'HDE 226868', 'cygx1', .2, 5.6, 20, 31000, 'Blue supergiant companion'],
    ['gaiabh1star', 'Gaia BH1 companion', 'gaiabh1', 1.4, 185.6, 1, 5850, 'Sun-like companion'],
    ['gaiabh3star', 'Gaia BH3 companion', 'gaiabh3', 16, 11.6 * 365.25, 5, 5200, 'Giant companion'],
  ]) push({ id, name, kind: 'star', layer: 'compact', pos: [...byId[prim].pos], r: rs * RSUN, T, col: hexOf(bb(T)), type, txt: `Orbits ${byId[prim].name} every ${per(Pd)}.`, orb: { type: 'circ', parent: prim, a: a * AU, P: Pd, phase: 0, ...plane(id.length, .9) }, vmax: a * AU * 200, facts: [['Orbit', `${a} AU, ${per(Pd)}`]] });

  const psr = (id, name, pos, period, type, txt, vmax) => push({
    id, name, kind: 'pulsar', layer: 'compact', pos, r: 12 * KM, period, type, txt, q: name, col: '#9fd8ff', vmax,
    facts: [['Spin period', period < 1 ? `${(period * 1000).toFixed(1)} ms` : `${period} s`], ['Diameter', '≈ 24 km']],
  });
  psr('crabpsr', 'Crab Pulsar', gal(184.6, -5.8, 6500), .0337, 'Pulsar (neutron star)', 'The collapsed core of the 1054 AD supernova, spinning 30 times a second and powering the Crab Nebula.', .05);
  psr('velapsr', 'Vela Pulsar', radec(8.5585, -45.176, 959), .0893, 'Pulsar (neutron star)', 'Spins 11 times a second inside the Vela supernova remnant.', 6e3);
  psr('psr1919', 'PSR B1919+21', radec(19.3606, 21.883, 2283), 1.337, 'Pulsar (neutron star)', 'The first pulsar discovered, by Jocelyn Bell Burnell in 1967.', 6e3);
  psr('sgr1806', 'SGR 1806-20', radec(18.1356, -20.411, 42000), 7.6, 'Magnetar', 'A neutron star with a magnetic field a quadrillion times Earth’s; its 2004 flare was felt across the galaxy.', 9e4);
  return out;
}
