// Astronomy helpers: coordinate frames, Kepler orbits, star colours.
// Scene frame = galactic: x toward the galactic centre, y toward the north galactic pole, -z toward l = 90 deg.
import { P } from './util.js';

const G = [ // equatorial (J2000) -> galactic rotation
  [-0.0548755604, -0.8734370902, -0.4838350155],
  [0.4941094279, -0.4448296300, 0.7469822445],
  [-0.8676661490, -0.1980763734, 0.4559837762],
];
export function eqToScene(x, y, z) {
  const g0 = G[0][0] * x + G[0][1] * y + G[0][2] * z, g1 = G[1][0] * x + G[1][1] * y + G[1][2] * z, g2 = G[2][0] * x + G[2][1] * y + G[2][2] * z;
  return [g0, g2, -g1];
}
// Right ascension (hours), declination (deg), distance -> scene position.
export function radec(raH, decD, d) {
  const a = raH * 15 * P / 180, b = decD * P / 180;
  return eqToScene(Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)).map(c => c * d);
}
const eps = 23.4393 * P / 180, ce = Math.cos(eps), se = Math.sin(eps);
export const eclToScene = (x, y, z) => eqToScene(x, y * ce - z * se, y * se + z * ce);
export const EX = eclToScene(1, 0, 0), EY = eclToScene(0, 1, 0), EZ = eclToScene(0, 0, 1);

export const J2000 = Date.UTC(2000, 0, 1, 12);
export const daysNow = () => (Date.now() - J2000) / 864e5;

// el = {a AU, e, i, L mean longitude, w longitude of perihelion, O ascending node} (deg, at J2000)
export function kepler(el, t) {
  const d = P / 180, Pd = 365.25 * Math.pow(el.a, 1.5);
  let M = ((el.L - el.w + 360 * t / Pd) % 360) * d;
  M -= 2 * P * Math.round(M / (2 * P)); // -pi..pi
  // Newton from pi for very elongated orbits (from M + e sin M it overshoots near perihelion when e > ~0.8 and lands on wrong points)
  let E = el.e > .8 ? (M < 0 ? -P : P) : M + el.e * Math.sin(M);
  for (let k = 0; k < 50; k++) { const dE = (E - el.e * Math.sin(E) - M) / (1 - el.e * Math.cos(E)); E -= dE; if (Math.abs(dE) < 1e-12) break; }
  const xp = el.a * (Math.cos(E) - el.e), yp = el.a * Math.sqrt(1 - el.e * el.e) * Math.sin(E);
  const O = el.O * d, w = (el.w - el.O) * d, i = el.i * d, cO = Math.cos(O), sO = Math.sin(O), cw = Math.cos(w), sw = Math.sin(w), ci = Math.cos(i), si = Math.sin(i);
  return [
    (cO * cw - sO * sw * ci) * xp + (-cO * sw - sO * cw * ci) * yp,
    (sO * cw + cO * sw * ci) * xp + (-sO * sw + cO * cw * ci) * yp,
    (sw * si) * xp + (cw * si) * yp,
  ];
}
export const periodDays = a => 365.25 * Math.pow(a, 1.5);

// Black-body colour (0-1 rgb) for a temperature in kelvin.
export function bb(T) {
  const t = T / 100, c = v => Math.min(255, Math.max(0, v)) / 255;
  const r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -.1332);
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -.0755);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  return [c(r), c(g), c(b)];
}
export const hexOf = c => '#' + c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');

// Orthonormal orbit plane from a seed, for exoplanet systems and binaries.
export function plane(seed, tilt = .5) {
  const a = seed * 2.399, n = [Math.sin(tilt) * Math.cos(a), Math.cos(tilt), Math.sin(tilt) * Math.sin(a)];
  let u = [n[1], -n[0], 0]; const l = Math.hypot(...u) || 1; u = u.map(v => v / l);
  const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  return { ex: u, ey: v };
}
