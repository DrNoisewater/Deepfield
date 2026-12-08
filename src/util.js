// Shared math, units and formatting. Distances are in light-years throughout.
export const P = Math.PI;
export const AU = 1.581e-5;   // light-years per astronomical unit
export const KM = 1.057e-13;  // light-years per kilometre

export const rnd = s => () => {
  s = s + 0x6D2B79F5 | 0;
  let t = Math.imul(s ^ s >>> 15, 1 | s);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
export const cl = (v, a, b) => Math.min(b, Math.max(a, v));
export const ease = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
export const gs = R => (R() + R() + R() - 1.5) / 1.5; // cheap gaussian-ish in [-1,1]

// Galactic coordinates (deg, deg, ly) -> scene xyz with the Sun at the origin and the disk in the xz plane.
export function gal(l, b, d) {
  l *= P / 180; b *= P / 180;
  return [d * Math.cos(b) * Math.cos(l), d * Math.sin(b), -d * Math.cos(b) * Math.sin(l)];
}
const tilt = 60 * P / 180; // ecliptic is tipped ~60 degrees to the galactic plane
export function orb(aAU, ang) {
  const r = aAU * AU, x = r * Math.cos(ang), z = r * Math.sin(ang);
  return [x, -z * Math.sin(tilt), z * Math.cos(tilt)];
}

const n3 = v => v.toLocaleString('en-US', { maximumSignificantDigits: 3 });
export function fmt(ly) {
  if (ly < 5e-6) return n3(ly / KM) + ' km';
  if (ly < .5) return n3(ly / AU) + ' AU';
  if (ly < 1e4) return n3(ly) + ' light-years';
  if (ly < 1e6) return n3(ly / 1e3) + ' thousand ly';
  if (ly < 1e9) return n3(ly / 1e6) + ' million ly';
  return n3(ly / 1e9) + ' billion ly';
}
