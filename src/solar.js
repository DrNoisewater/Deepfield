// The Solar System: planets on real Keplerian orbits (J2000 elements), major moons, dwarf planets,
// Halley's Comet and the main spacecraft. Positions update every frame from the simulation clock.
import { AU, KM, rnd, gs } from './util.js';
import { EX, EY, eclToScene, radec, kepler } from './astro.js';

const yr = d => d / 365.25;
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
      orb: { type: 'circ', parent, a: akm * KM, P: Pd, phase: (id.length * 1.7) % 6.28, ex: EX, ey: EY }, vmax: akm * KM * 400,
      facts: [['Orbital period', per(Math.abs(Pd)) + (Pd < 0 ? ' (retrograde)' : '')], ['Diameter', `${(rkm * 2).toLocaleString('en-US')} km`]],
    }));
  }
  out.push(L('halley', 'Halley’s Comet', 'comet', [0, 0, 0], 5.5 * KM, {
    type: 'Periodic comet', q: 'Halley comet 1986', orb: { type: 'kep', el: { a: 17.83, e: .967, i: 162.26, L: 236.2, w: 169.75, O: 58.42 } }, vmax: .002,
    txt: 'Returns every 75–76 years, last in 1986 and next in 2061. It orbits the Sun backwards relative to the planets.',
    facts: [['Orbital period', '≈ 76 years'], ['Nucleus', '15 × 8 km'], ['Next perihelion', '2061']], tex: [46, 'rock', [90, 84, 78], [50, 46, 42]],
  }));
  // Spacecraft (positions approximate, drifting outward at their real speeds).
  const craft = (id, name, raH, dec, dAU, vAU, txt, facts, model) => L(id, name, 'craft', radec(raH, dec, 1), 10 * 1.057e-16, {
    layer: 'craft', type: 'Spacecraft', q: name, txt, facts, model, orb: { type: 'drift', dir: radec(raH, dec, 1), d0: dAU, v: vAU, t0: 9800 }, vmax: .05, vmin: 1e-16,
  });
  out.push(
    craft('voyager1', 'Voyager 1', 17.2, 12.1, 171, 3.6, 'Launched 1977, it crossed into interstellar space in 2012 and is the most distant human-made object.', [['Launched', '1977'], ['Speed', '≈ 17 km/s']], 'voyager'),
    craft('voyager2', 'Voyager 2', 20.1, -58.0, 143, 3.3, 'The only spacecraft to visit Uranus and Neptune; in interstellar space since 2018.', [['Launched', '1977'], ['Speed', '≈ 15 km/s']], 'voyager'),
    craft('newhorizons', 'New Horizons', 19.4, -20.6, 63, 2.9, 'Flew past Pluto in 2015 and Arrokoth in 2019, now crossing the Kuiper Belt.', [['Launched', '2006'], ['Speed', '≈ 14 km/s']], 'nh'),
    L('jwst', 'James Webb Space Telescope', 'craft', [0, 0, 0], 10 * 1.057e-16, {
      layer: 'craft', type: 'Space telescope at L2', q: 'James Webb Space Telescope', model: 'jwst', orb: { type: 'l2', parent: 'earth' }, vmax: 3e-6, vmin: 1e-16,
      txt: 'Orbits the Sun–Earth L2 point, 1.5 million km from Earth, behind a tennis-court-sized sunshield. Source of most images in this map.',
      facts: [['Mirror', '6.5 m, 18 gold segments'], ['Launched', 'Dec 2021']], sc: ['NIRCam', 'MIRI'],
    }),
  );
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
    if (b.type === 'kep') { const v = eclToScene(...kepler(b.el, t)); p[0] = v[0] * AU; p[1] = v[1] * AU; p[2] = v[2] * AU; }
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
