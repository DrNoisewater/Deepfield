// The Solar System: planets on real Keplerian orbits (J2000 elements), major moons, dwarf planets,
// Halley's Comet and the main spacecraft. Positions update every frame from the simulation clock.
import { AU, KM, rnd, gs } from './util.js';
import { EX, EY, eclToScene, radec, kepler, plane } from './astro.js';

const yr = d => d / 365.25;
const hashId = s => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }; // spreads moon start phases (equal-length names must not line up)
// Elements from the date of a perihelion passage (decimal year): w = longitude of perihelion, L is back-propagated to J2000.
const elP = (a, e, i, w, O, tp) => ({ a, e, i, w, O, L: (((w + 360 * (2000 - tp) / Math.pow(a, 1.5)) % 360) + 360) % 360 });
const per = d => d < 2 ? (d * 24).toFixed(1) + ' hours' : d < 600 ? d.toFixed(1) + ' days' : yr(d).toFixed(yr(d) < 10 ? 1 : 0) + ' years';

// [id, name, a, e, i, L, w, O, radius km, texture, search, text, telescope tags]
const PLANETS = [
  ['mercury', 'Mercury', .38710, .20563, 7.005, 252.25, 77.46, 48.33, 2440, [1, 'rock', [150, 140, 132], [80, 76, 72]], 'Mercury MESSENGER', 'The smallest planet, baked on one side and frozen on the other.', ['MESSENGER', 'BepiColombo']],
  ['venus', 'Venus', .72333, .00677, 3.395, 181.98, 131.60, 76.68, 6052, [2, 'bands', [236, 210, 160], [196, 156, 104]], 'Venus planet', 'A runaway greenhouse world wrapped in sulfuric-acid clouds.', ['Magellan', 'Akatsuki']],
  ['earth', 'Earth', 1.00000, .01671, 0.0001, 100.46, 102.94, 0, 6371, [3, 'earth', [30, 80, 150], [20, 60, 120]], 'Blue Marble Earth', 'Home. Every telescope image in this map was taken from here or from orbit around it.', ['You are here']],
  ['mars', 'Mars', 1.52371, .09339, 1.850, 355.45, 336.04, 49.56, 3390, [5, 'rock', [196, 96, 52], [112, 46, 28]], 'Mars Hubble', 'A cold desert with the tallest volcano in the Solar System.', ['Hubble', 'Mars Reconnaissance Orbiter']],
  ['jupiter', 'Jupiter', 5.20289, .04839, 1.304, 34.40, 14.73, 100.47, 69911, [6, 'bands', [226, 196, 156], [156, 104, 72]], 'Jupiter Webb', 'The giant of the system. Webb has imaged its auroras, rings and tiny moons in infrared.', ['JWST', 'Hubble OPAL', 'Juno']],
  ['saturn', 'Saturn', 9.53668, .05386, 2.486, 49.95, 92.60, 113.66, 58232, [7, 'bands', [238, 218, 170], [186, 156, 106]], 'Saturn Hubble', 'Its rings span about 280,000 km but are mostly only tens of metres thick.', ['JWST', 'Hubble', 'Cassini']],
  ['uranus', 'Uranus', 19.18916, .04726, .773, 313.24, 170.95, 74.02, 25362, [8, 'bands', [180, 228, 232], [140, 200, 210]], 'Uranus Webb rings', 'An ice giant tipped on its side. Webb has captured its faint rings in infrared.', ['JWST', 'Voyager 2']],
  ['neptune', 'Neptune', 30.06992, .00859, 1.770, 304.88, 44.96, 131.78, 24622, [9, 'bands', [74, 116, 226], [36, 64, 168]], 'Neptune Webb', 'The windiest planet. Webb gave the clearest view of its rings in decades.', ['JWST', 'Voyager 2']],
];
// Dwarf planets and a comet (mean longitudes for these are approximate).
const MINOR = [
  ['ceres', 'Ceres', 2.7675, .0758, 10.59, 157.5, 153.9, 80.3, 470, [21, 'rock', [150, 145, 140], [90, 85, 80]], 'Ceres Dawn', 'The largest object in the asteroid belt, with bright salt deposits in Occator crater.', ['Dawn', 'Hubble'], 'Dwarf planet'],
  ['pluto', 'Pluto', 39.482, .2488, 17.14, 238.93, 224.07, 110.30, 1188, [10, 'rock', [214, 184, 152], [140, 100, 82]], 'Pluto New Horizons', 'A dwarf planet with a heart-shaped nitrogen-ice plain.', ['New Horizons', 'Hubble'], 'Dwarf planet'],
  ['haumea', 'Haumea', 43.13, .195, 28.2, 192, 1.2, 122.2, 816, [22, 'rock', [236, 236, 240], [190, 190, 200]], 'Haumea dwarf planet', 'Spins every 4 hours, stretching it into an egg shape. It has a ring.', ['Hubble', 'Keck'], 'Dwarf planet'],
  ['makemake', 'Makemake', 45.43, .161, 29.0, 153, 13.4, 79.4, 715, [23, 'rock', [214, 164, 134], [160, 110, 90]], 'Makemake', 'A reddish world of frozen methane in the Kuiper Belt.', ['Hubble', 'JWST'], 'Dwarf planet'],
  ['eris', 'Eris', 67.86, .4361, 44.04, 21.9, 186.9, 35.95, 1163, [24, 'rock', [240, 240, 242], [200, 200, 206]], 'Eris dwarf planet', 'Almost exactly Pluto’s size but more massive; its discovery led to Pluto’s reclassification.', ['Hubble', 'Keck'], 'Dwarf planet'],
  ['vesta', 'Vesta', 2.3615, .0887, 7.14, 268, 253.7, 103.8, 263, [51, 'rock', [190, 184, 172], [110, 104, 96]], 'Vesta Dawn', 'The second most massive asteroid, with a giant impact basin at its south pole. Dawn orbited it in 2011-12.', ['Dawn'], 'Asteroid (protoplanet)'],
  ['pallas', 'Pallas', 2.7721, .2313, 34.93, 140, 123.3, 172.9, 256, [52, 'rock', [150, 148, 146], [90, 88, 86]], 'Pallas asteroid', 'The third-largest asteroid, on an orbit tilted 35 degrees to the planets.', ['Hubble'], 'Asteroid'],
  ['hygiea', 'Hygiea', 3.1417, .1146, 3.83, 190, 235.5, 283.2, 217, [53, 'rock', [120, 112, 104], [72, 66, 60]], 'Hygiea SPHERE', 'The fourth-largest asteroid and nearly round, perhaps a dwarf planet in the making.', ['VLT SPHERE'], 'Asteroid'],
  ['gonggong', 'Gonggong', 67.5, .50, 30.6, 313, 183.5, 336.9, 615, [54, 'rock', [190, 110, 90], [120, 60, 50]], 'Gonggong dwarf planet', 'A red dwarf planet on a long orbit out to 100 AU, with a small moon, Xiangliu.', ['Hubble'], 'Dwarf planet (candidate)'],
  ['quaoar', 'Quaoar', 43.69, .0406, 7.99, 266, 336.3, 188.8, 555, [55, 'rock', [186, 120, 96], [110, 66, 52]], 'Quaoar Kuiper Belt', 'A Kuiper Belt world with a ring far outside where theory says rings should survive.', ['Hubble', 'JWST'], 'Dwarf planet (candidate)'],
  ['sedna', 'Sedna', 506, .8496, 11.93, 93.4, 95.8, 144.5, 500, [56, 'rock', [200, 90, 70], [120, 44, 36]], 'Sedna planetoid', 'One of the reddest objects in the Solar System. Its 11,400-year orbit never brings it nearer than 76 AU.', ['Hubble'], 'Detached object'],
  ['orcus', 'Orcus', 39.17, .227, 20.6, 129, 341.9, 268.8, 458, [57, 'rock', [176, 170, 168], [100, 96, 96]], 'Orcus Vanth', 'Sometimes called the anti-Pluto: its orbit mirrors Pluto’s, and it too has a large moon.', ['Hubble'], 'Dwarf planet (candidate)'],
  ['arrokoth', 'Arrokoth', 44.2, .04, 2.45, 264, 334.5, 159.0, 9, [58, 'rock', [196, 120, 90], [120, 66, 50]], 'Arrokoth New Horizons', 'A contact-binary snowman of two lobes that gently merged 4.5 billion years ago. Visited by New Horizons in 2019.', ['New Horizons'], 'Kuiper Belt object'],
  ['bennu', 'Bennu', 1.1264, .2037, 6.03, 190, 68.3, 2.06, .245, [59, 'rock', [96, 92, 88], [48, 46, 44]], 'Bennu OSIRIS-REx', 'A rubble-pile asteroid from which OSIRIS-REx returned a sample to Earth in 2023.', ['OSIRIS-REx'], 'Near-Earth asteroid'],
  ['apophis', 'Apophis', .9223, .1912, 3.34, 208.5, 330.3, 203.9, .17, [60, 'rock', [150, 140, 128], [90, 84, 76]], 'Apophis asteroid', 'Will pass within 32,000 km of Earth on 13 April 2029, closer than geostationary satellites, and be visible to the naked eye.', ['OSIRIS-APEX'], 'Near-Earth asteroid'],
];
// [id, name, parent, a km, period days (negative = retrograde), radius km, texture, text, extra]
const MOONS = [
  ['moon', 'Moon', 'earth', 384400, 27.32, 1737, [4, 'rock', [175, 175, 175], [95, 95, 95]], 'Earth’s only natural satellite, about 1.3 light-seconds away.', { q: 'full Moon', sc: ['Lunar Reconnaissance Orbiter'] }],
  ['phobos', 'Phobos', 'mars', 9376, .319, 11, [31, 'rock', [120, 105, 95], [70, 62, 55]], 'Spirals slowly inward; it will break apart in about 50 million years.'],
  ['deimos', 'Deimos', 'mars', 23463, 1.263, 6, [32, 'rock', [150, 135, 120], [100, 90, 80]], 'The smaller, outer moon of Mars.'],
  ['io', 'Io', 'jupiter', 421700, 1.769, 1822, [33, 'rock', [236, 210, 90], [176, 100, 40]], 'The most volcanic body known, squeezed by Jupiter’s tides.', { q: 'Io Jupiter moon' }],
  ['europa', 'Europa', 'jupiter', 671034, 3.551, 1561, [34, 'rock', [236, 226, 210], [168, 132, 104]], 'An ice shell over a global ocean, a prime place to look for life.', { q: 'Europa moon' }],
  ['ganymede', 'Ganymede', 'jupiter', 1070412, 7.155, 2634, [35, 'rock', [170, 160, 150], [104, 96, 88]], 'The largest moon in the Solar System, bigger than Mercury.'],
  ['callisto', 'Callisto', 'jupiter', 1882709, 16.689, 2410, [36, 'rock', [124, 112, 100], [64, 56, 50]], 'One of the most heavily cratered surfaces known.'],
  ['enceladus', 'Enceladus', 'saturn', 238020, 1.370, 252, [37, 'rock', [246, 248, 255], [200, 210, 228]], 'Sprays water from its south pole into space.', { q: 'Enceladus plumes' }],
  ['rhea', 'Rhea', 'saturn', 527108, 4.518, 764, [38, 'rock', [204, 204, 204], [150, 150, 150]], 'Saturn’s second-largest moon, an icy, cratered world.'],
  ['titan', 'Titan', 'saturn', 1221870, 15.945, 2575, [39, 'bands', [224, 172, 92], [196, 136, 66]], 'Thick orange haze, methane rain and lakes of liquid hydrocarbons.', { atmo: '#ffb060', q: 'Titan Saturn moon' }],
  ['iapetus', 'Iapetus', 'saturn', 3560820, 79.32, 735, [40, 'rock', [232, 222, 202], [56, 42, 32]], 'Two-toned: one hemisphere bright as snow, the other dark as coal.'],
  ['miranda', 'Miranda', 'uranus', 129390, 1.413, 236, [41, 'rock', [190, 190, 190], [120, 120, 120]], 'A patchwork moon with cliffs up to 20 km high.'],
  ['titania', 'Titania', 'uranus', 435910, 8.706, 789, [42, 'rock', [190, 180, 175], [120, 110, 105]], 'The largest moon of Uranus.'],
  ['oberon', 'Oberon', 'uranus', 583520, 13.46, 761, [43, 'rock', [170, 160, 150], [100, 90, 85]], 'The outermost major moon of Uranus.'],
  ['triton', 'Triton', 'neptune', 354759, -5.877, 1353, [44, 'rock', [236, 212, 202], [170, 140, 140]], 'Orbits backwards, so it is probably a captured Kuiper Belt object. It has nitrogen geysers.'],
  ['charon', 'Charon', 'pluto', 19591, 6.387, 606, [45, 'rock', [170, 165, 160], [100, 95, 90]], 'Half Pluto’s size; the two are tidally locked face to face.'],
  ['amalthea', 'Amalthea', 'jupiter', 181366, .498, 83, [61, 'rock', [190, 90, 70], [110, 50, 40]], 'A tiny, reddish, potato-shaped moon that skims just above Jupiter’s clouds.'],
  ['himalia', 'Himalia', 'jupiter', 11461000, 250.56, 70, [62, 'rock', [120, 116, 112], [70, 66, 62]], 'Jupiter’s largest irregular moon, probably a captured asteroid.'],
  ['mimas', 'Mimas', 'saturn', 185540, .942, 198, [63, 'rock', [200, 200, 200], [140, 140, 140]], 'Its giant Herschel crater, a third of its width, gives it the look of the Death Star.'],
  ['tethys', 'Tethys', 'saturn', 294670, 1.888, 531, [64, 'rock', [226, 226, 228], [160, 160, 164]], 'A nearly pure water-ice moon with a vast canyon, Ithaca Chasma.'],
  ['dione', 'Dione', 'saturn', 377420, 2.737, 561, [65, 'rock', [214, 214, 214], [150, 150, 150]], 'A heavily cratered ice moon with bright wispy cliffs on its trailing side.'],
  ['hyperion', 'Hyperion', 'saturn', 1481100, 21.28, 135, [66, 'rock', [190, 170, 150], [110, 96, 84]], 'A sponge-like, tumbling moon with chaotic rotation.'],
  ['phoebe', 'Phoebe', 'saturn', 12947780, -550.5, 106, [67, 'rock', [110, 108, 106], [60, 58, 56]], 'A dark, retrograde captured object, likely from the outer Solar System.'],
  ['ariel', 'Ariel', 'uranus', 190900, 2.520, 579, [68, 'rock', [200, 198, 196], [130, 128, 126]], 'The brightest Uranian moon, scored by canyons and smooth plains.'],
  ['umbriel', 'Umbriel', 'uranus', 266000, 4.144, 585, [69, 'rock', [120, 118, 116], [70, 68, 66]], 'The darkest of the large moons of Uranus, with a mysterious bright ring on Wunda crater.'],
  ['proteus', 'Proteus', 'neptune', 117647, 1.122, 210, [70, 'rock', [130, 128, 126], [76, 74, 72]], 'Neptune’s second-largest moon, about as big as a body can be without pulling itself round.'],
  ['nereid', 'Nereid', 'neptune', 5513400, 360.1, 170, [71, 'rock', [170, 170, 172], [110, 110, 112]], 'Has one of the most eccentric orbits of any moon, swinging between 1.4 and 9.6 million km from Neptune.'],
  ['nix', 'Nix', 'pluto', 48694, 24.85, 25, [72, 'rock', [190, 186, 180], [120, 116, 110]], 'A small, irregular moon of Pluto that tumbles chaotically.'],
  ['hydra', 'Hydra', 'pluto', 64738, 38.2, 22, [73, 'rock', [210, 208, 204], [130, 128, 124]], 'The outermost known moon of Pluto, coated in water ice.'],
  ['dysnomia', 'Dysnomia', 'eris', 37273, 15.786, 315, [74, 'rock', [150, 146, 142], [90, 86, 82]], 'The only known moon of Eris; its orbit gave the mass of Eris.'],
  ['hiiaka', 'Hi’iaka', 'haumea', 49880, 49.12, 160, [75, 'rock', [236, 238, 242], [190, 192, 200]], 'The larger of Haumea’s two moons, coated in nearly pure water ice.'],
  ['namaka', 'Namaka', 'haumea', 25657, 18.28, 85, [76, 'rock', [228, 230, 236], [180, 184, 192]], 'The smaller, inner moon of Haumea.'],
  ['vanth', 'Vanth', 'orcus', 9030, 9.54, 221, [77, 'rock', [150, 146, 144], [86, 84, 82]], 'Orcus’s moon, about a quarter the size of its parent.'],
  ['weywot', 'Weywot', 'quaoar', 13289, 12.4, 40, [78, 'rock', [150, 130, 120], [90, 76, 70]], 'A small moon of Quaoar.'],
];

export function makeSolar() {
  const L = (id, name, kind, pos, r, o) => Object.assign({ id, name, kind, pos, r, layer: 'solar' }, o);
  const out = [L('sun', 'Sun', 'sun', [0, 0, 0], 696000 * KM, {
    T: 5778, type: 'G-type main-sequence star', q: 'Sun solar dynamics observatory', sc: ['SOHO', 'Solar Dynamics Observatory'],
    txt: 'Our star holds 99.8% of the Solar System’s mass. Every scale in Deepfield is measured outward from here.',
    facts: [['Surface temperature', '5,778 K'], ['Age', '4.6 billion years']],
  })];
  for (const [id, name, a, e, i, Lm, w, O, rkm, tex, q, txt, sc, type] of [...PLANETS, ...MINOR]) {
    const el = { a, e, i, L: Lm, w, O }, Pd = 365.25 * Math.pow(a, 1.5);
    out.push(L(id, name, 'planet', [0, 0, 0], rkm * KM, {
      tex, q, txt, sc, type: type || 'Planet', ring: id === 'saturn', orb: { type: 'kep', el }, vmax: a * AU * 120, sub: type ? 'dwarf' : 'planet',
      facts: [['Orbital period', per(Pd)], ['Distance from Sun', `${a.toFixed(2)} AU`], ['Diameter', `${(rkm * 2).toLocaleString('en-US')} km`]],
    }));
  }
  for (const [id, name, parent, akm, Pd, rkm, tex, txt, x = {}] of MOONS) {
    out.push(L(id, name, 'moon', [0, 0, 0], rkm * KM, {
      tex, txt, type: `Moon of ${parent[0].toUpperCase() + parent.slice(1)}`, q: x.q || `${name} moon`, sc: x.sc, atmo: x.atmo,
      orb: { type: 'circ', parent, a: akm * KM, P: Pd, phase: (hashId(id) % 628) / 100, ex: EX, ey: EY }, vmax: akm * KM * 400,
      facts: [['Orbital period', per(Math.abs(Pd)) + (Pd < 0 ? ' (retrograde)' : '')], ['Diameter', `${(rkm * 2).toLocaleString('en-US')} km`]],
    }));
  }
  // Comets: [id, name, a AU, e, i, longitude of perihelion, node, perihelion year, radius km, texture seed, type, text, facts]
  const rockT = (n, a = 90, b = 50) => [n, 'rock', [a, a - 6, a - 12], [b, b - 4, b - 8]];
  out.push(L('halley', 'Halley’s Comet', 'comet', [0, 0, 0], 5.5 * KM, {
    type: 'Periodic comet', q: 'Halley comet 1986', orb: { type: 'kep', el: { a: 17.83, e: .967, i: 162.26, L: 236.2, w: 169.75, O: 58.42 } }, vmax: .002,
    txt: 'Returns every 75–76 years, last in 1986 and next in 2061. It orbits the Sun backwards relative to the planets.',
    facts: [['Orbital period', '≈ 76 years'], ['Nucleus', '15 × 8 km'], ['Next perihelion', '2061']], tex: [46, 'rock', [90, 84, 78], [50, 46, 42]],
  }));
  for (const [id, name, a, e, i, w, O, tp, rkm, seed, type, txt, nuc, next] of [
    ['halebopp', 'Comet Hale–Bopp', 186, .9951, 89.43, 53.06, 282.47, 1997.25, 30, 79, 'Long-period comet', 'The Great Comet of 1997, visible to the naked eye for a record 18 months. It will return in about 2,500 years.', '≈ 60 km', '≈ 4500'],
    ['67p', '67P/Churyumov–Gerasimenko', 3.462, .6405, 7.04, 62.92, 50.14, 2021.84, 2, 80, 'Periodic comet', 'Rosetta orbited it for two years and Philae landed on its two-lobed nucleus in 2014.', '4.1 × 3.3 km', '2028'],
    ['encke', 'Comet Encke', 2.215, .8471, 11.78, 161.1, 334.57, 2023.81, 2.4, 81, 'Periodic comet', 'Has the shortest period of any bright comet, 3.3 years, and is the parent of the Taurid meteors.', '≈ 4.8 km', '2027'],
    ['tempel1', 'Comet Tempel 1', 3.123, .5099, 10.47, 248.0, 68.7, 2022.1, 3, 82, 'Periodic comet', 'NASA’s Deep Impact fired a probe into it in 2005, and Stardust revisited the crater in 2011.', '≈ 6 km', '2027'],
    ['swifttuttle', 'Comet Swift–Tuttle', 26.09, .9632, 113.45, 292.4, 139.38, 1992.95, 13, 83, 'Periodic comet', 'The source of the Perseid meteor shower; its 133-year orbit next returns in 2126.', '≈ 26 km', '2126'],
  ]) out.push(L(id, name, 'comet', [0, 0, 0], rkm * KM, {
    type, q: name, orb: { type: 'kep', el: elP(a, e, i, w, O, tp) }, vmax: .002, txt, tex: rockT(seed),
    facts: [['Orbital period', per(365.25 * Math.pow(a, 1.5))], ['Nucleus', nuc], ['Next perihelion', next]],
  }));
  // Spacecraft (positions approximate, drifting outward at their real speeds).
  const craft = (id, name, raH, dec, dAU, vAU, txt, facts, model) => L(id, name, 'craft', radec(raH, dec, 1), 10 * 1.057e-16, {
    layer: 'craft', type: 'Spacecraft', q: name, txt, facts, model, orb: { type: 'drift', dir: radec(raH, dec, 1), d0: dAU, v: vAU, t0: 9800 }, vmax: .05, vmin: 1e-16,
  });
  out.push(
    craft('voyager1', 'Voyager 1', 17.2, 12.1, 171, 3.6, 'Launched 1977, it crossed into interstellar space in 2012 and is the most distant human-made object.', [['Launched', '1977'], ['Speed', '≈ 17 km/s']], 'voyager'),
    craft('voyager2', 'Voyager 2', 20.1, -58.0, 143, 3.3, 'The only spacecraft to visit Uranus and Neptune; in interstellar space since 2018.', [['Launched', '1977'], ['Speed', '≈ 15 km/s']], 'voyager'),
    craft('newhorizons', 'New Horizons', 19.4, -20.6, 63, 2.9, 'Flew past Pluto in 2015 and Arrokoth in 2019, now crossing the Kuiper Belt.', [['Launched', '2006'], ['Speed', '≈ 14 km/s']], 'nh'),
    craft('pioneer10', 'Pioneer 10', 5.2, 26.6, 142, 2.5, 'First spacecraft to cross the asteroid belt and fly past Jupiter (1973). Contact was lost in 2003; it coasts toward Aldebaran.', [['Launched', '1972'], ['Speed', '≈ 12 km/s']], 'nh'),
    craft('pioneer11', 'Pioneer 11', 18.9, -8.5, 118, 2.3, 'First to visit Saturn (1979). Silent since 1995, it is heading out toward the constellation Scutum.', [['Launched', '1973'], ['Speed', '≈ 11 km/s']], 'nh'),
    L('jwst', 'James Webb Space Telescope', 'craft', [0, 0, 0], 10 * 1.057e-16, {
      layer: 'craft', type: 'Space telescope at L2', q: 'James Webb Space Telescope', model: 'jwst', orb: { type: 'l2', parent: 'earth' }, vmax: 3e-6, vmin: 1e-16,
      txt: 'Orbits the Sun–Earth L2 point, 1.5 million km from Earth, behind a tennis-court-sized sunshield. Source of most images in this map.',
      facts: [['Mirror', '6.5 m, 18 gold segments'], ['Launched', 'Dec 2021']], sc: ['NIRCam', 'MIRI'],
    }),
  );
  // Craft in motion near a planet or on a heliocentric arc (orbits approximate).
  const near = (id, name, o) => out.push(L(id, name, 'craft', [0, 0, 0], 10 * 1.057e-16, Object.assign({ layer: 'craft', type: 'Spacecraft', q: name, model: 'nh', vmin: 1e-16 }, o)));
  const ring = (parent, akm, Pd, seed) => ({ type: 'circ', parent, a: akm * KM, P: Pd, phase: seed, ...plane(seed + 3, .9) });
  near('iss', 'International Space Station', { type: 'Space station in low Earth orbit', orb: ring('earth', 6790, .0645, 1.3), vmax: 6790 * KM * 600, txt: 'Crewed continuously since 2000, it circles Earth every 93 minutes at about 400 km altitude.', facts: [['Orbit', '≈ 93 minutes'], ['Altitude', '≈ 410 km']] });
  near('hubble', 'Hubble Space Telescope', { type: 'Space telescope in low Earth orbit', orb: ring('earth', 6890, .0662, 2.9), vmax: 6890 * KM * 600, txt: 'Launched in 1990 and still observing, it orbits 515 km above Earth. Many of the images in this map are its work.', facts: [['Orbit', '≈ 95 minutes'], ['Launched', '1990']], sc: ['ACS', 'WFC3'] });
  near('juno', 'Juno', { type: 'Jupiter orbiter', orb: ring('jupiter', 2.97e6, 33, 4.1), vmax: 2.97e6 * KM * 400, txt: 'Has studied Jupiter’s interior, magnetic field and auroras from a looping polar orbit since 2016.', facts: [['Arrived', '2016'], ['Orbit', '≈ 33 days']] });
  near('parker', 'Parker Solar Probe', { type: 'Solar probe', orb: { type: 'kep', el: elP(.3873, .8815, 3.4, 135, 100, 2024.98) }, vmax: .0005, txt: 'The fastest human-made object. Since December 2024 it has passed just 6.1 million km above the Sun’s surface every 88 days, inside the corona.', facts: [['Launched', '2018'], ['Top speed', '≈ 190 km/s']] });
  near('europaclipper', 'Europa Clipper', { type: 'Jupiter-bound probe', orb: { type: 'kep', el: elP(2.9, .655, 3, 71, 0, 2026.92) }, vmax: .001, txt: 'Launched in October 2024 to study Europa’s ice shell and ocean. After a gravity assist at Earth in December 2026 it arrives at Jupiter in 2030.', facts: [['Launched', '2024'], ['Arrives', '2030']] });
  near('lucy', 'Lucy', { type: 'Asteroid explorer', orb: { type: 'kep', el: elP(3.15, .683, 1, 81, 0, 2024.95) }, vmax: .001, txt: 'On a looping path to the Trojan asteroids that share Jupiter’s orbit, visiting more asteroids than any mission before it.', facts: [['Launched', '2021'], ['First Trojan', '2027']] });
  near('psyche', 'Psyche', { type: 'Asteroid orbiter', orb: { type: 'kep', el: elP(2.4, .42, 3, 100, 0, 2026.4) }, vmax: .001, txt: 'Heading to the metal-rich asteroid 16 Psyche, after a Mars gravity assist in May 2026; arrival is planned for 2029.', facts: [['Launched', '2023'], ['Arrives', '2029']] });
  return out;
}

// Asteroid belt, Kuiper Belt and Oort Cloud as particle shells, in AU (scene frame).
export function belts() {
  const R = rnd(901), make = (n, f) => { const p = new Float32Array(n * 3), c = new Float32Array(n * 3), s = new Float32Array(n); for (let i = 0; i < n; i++) f(i, p, c, s); return { p, c, s, n }; };
  const ring = (n, a0, a1, inc, col) => make(n, (i, p, c, s) => {
    const a = a0 + (a1 - a0) * Math.pow(R(), .8), t = R() * 6.283, z = gs(R) * a * inc;
    p.set(eclToScene(a * Math.cos(t), a * Math.sin(t), z), i * 3); const k = .5 + R() * .5; c.set(col.map(v => v * k), i * 3); s[i] = .8 + R() * 1.2;
  });
  return {
    asteroids: ring(9000, 2.15, 3.3, .1, [.8, .72, .62]),
    kuiper: ring(9000, 30, 50, .18, [.62, .7, .85]),
    oort: make(5000, (i, p, c, s) => {
      const r = 2000 + Math.pow(R(), .5) * 98000, a = R() * 6.283, b = Math.acos(2 * R() - 1);
      p.set([r * Math.sin(b) * Math.cos(a), r * Math.cos(b), r * Math.sin(b) * Math.sin(a)], i * 3); c.set([.55, .62, .8], i * 3); s[i] = 1 + R();
    }),
  };
}

// Move every orbiting object to its position at time t (days since J2000). Parents come before children.
export function updateOrbits(list, byId, t) {
  for (const o of list) {
    const b = o.orb; if (!b) continue; const p = o.pos;
    if (b.type === 'kep') { const k = kepler(b.el, t), v = eclToScene(k[0], k[1], k[2]); p[0] = v[0] * AU; p[1] = v[1] * AU; p[2] = v[2] * AU; }
    else if (b.type === 'circ') {
      const c = byId(b.parent).pos, th = b.phase + 6.283185307 * t / b.P, cs = Math.cos(th) * b.a, sn = Math.sin(th) * b.a;
      for (let k = 0; k < 3; k++) p[k] = c[k] + cs * b.ex[k] + sn * b.ey[k];
    } else if (b.type === 'l2') {
      const e = byId(b.parent).pos, f = 1 + 1.5e6 * KM / Math.hypot(e[0], e[1], e[2]);
      for (let k = 0; k < 3; k++) p[k] = e[k] * f;
    } else if (b.type === 'drift') {
      const d = (b.d0 + b.v * (t - b.t0) / 365.25) * AU;
      for (let k = 0; k < 3; k++) p[k] = b.dir[k] * d;
    }
  }
}

// Orbit path: points in local units plus the unit (ly) and a function giving the centre.
export function orbitPath(o, byId) {
  const b = o.orb, n = 256, pts = new Float32Array(n * 3);
  if (b.type !== 'kep' && b.type !== 'circ') return null;
  if (b.type === 'kep') {
    // sample evenly in eccentric anomaly so tight perihelion turns stay smooth
    const Pd = 365.25 * Math.pow(b.el.a, 1.5), e = b.el.e;
    for (let i = 0; i < n; i++) { const E = i / n * 6.283185307, M = (E - e * Math.sin(E)) * 180 / Math.PI; pts.set(eclToScene(...kepler(b.el, (M - (b.el.L - b.el.w)) / 360 * Pd)), i * 3); }
    return { pts, unit: AU, size: b.el.a * (1 + b.el.e) * AU, center: () => [0, 0, 0] };
  }
  for (let i = 0; i < n; i++) { const t = i / n * 6.283185307, c = Math.cos(t), s = Math.sin(t); pts.set([0, 1, 2].map(k => c * b.ex[k] + s * b.ey[k]), i * 3); }
  return { pts, unit: b.a, size: b.a, center: () => byId(b.parent).pos };
}
