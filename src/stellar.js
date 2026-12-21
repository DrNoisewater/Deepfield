// Real stars (as 3D bodies), binary companions, exoplanet systems, black holes and pulsars.
// Positions from right ascension, declination and distance; sizes and temperatures from published values (rounded).
import { AU, KM, gal } from './util.js';
import { radec, plane, bb, hexOf } from './astro.js';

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
  // brightest naked-eye stars
  ['achernar', 'Achernar', 1.629, -57.237, 139, 7.3, 15000, 'B6Vep star', 'Spins so fast that its equator bulges to about 1.5 times its polar width, the flattest star known.'],
  ['hadar', 'Hadar', 14.064, -60.373, 390, 8.9, 25000, 'B1III giant', 'Beta Centauri, a hot blue giant that points, with Alpha Centauri, toward the Southern Cross.'],
  ['acrux', 'Acrux', 12.443, -63.099, 321, 7.8, 28000, 'B0.5IV multiple star', 'The brightest star of the Southern Cross, really a system of at least three hot stars.'],
  ['mimosa', 'Mimosa', 12.795, -59.689, 280, 8.4, 27000, 'B0.5III giant', 'Beta Crucis, a pulsating blue giant in the Southern Cross.'],
  ['gacrux', 'Gacrux', 12.519, -57.113, 88, 84, 3626, 'M3.5III red giant', 'The red giant at the top of the Southern Cross.'],
  ['pollux', 'Pollux', 7.755, 28.026, 34, 8.8, 4666, 'K0III orange giant', 'The nearest giant star to the Sun, with a confirmed giant planet.'],
  ['castor', 'Castor', 7.577, 31.888, 51, 2.4, 10300, 'A1V multiple star', 'A system of six stars, three tight pairs, in Gemini.'],
  ['shaula', 'Shaula', 17.560, -37.104, 570, 7.5, 25000, 'B2IV triple star', 'The stinger of Scorpius, a close multiple of hot blue stars.'],
  ['bellatrix', 'Bellatrix', 5.419, 6.350, 250, 5.75, 21800, 'B2III giant', 'The Amazon Star, a hot blue giant at Orion’s shoulder.'],
  ['elnath', 'Elnath', 5.438, 28.608, 131, 4.2, 13600, 'B7III giant', 'The northern horn of Taurus.'],
  ['miaplacidus', 'Miaplacidus', 9.220, -69.717, 113, 6.8, 9000, 'A1III giant', 'The second-brightest star in Carina.'],
  ['alnilam', 'Alnilam', 5.604, -1.202, 2000, 32, 27500, 'B0Ia supergiant', 'The middle star of Orion’s Belt, about 375,000 times as luminous as the Sun.'],
  ['alnitak', 'Alnitak', 5.679, -1.943, 1260, 20, 29500, 'O9.5Ib supergiant', 'The eastern star of Orion’s Belt, near the Flame and Horsehead nebulae.'],
  ['mintaka', 'Mintaka', 5.533, -0.299, 1200, 16.5, 29500, 'O9.5II giant', 'The western star of Orion’s Belt, an eclipsing multiple system.'],
  ['saiph', 'Saiph', 5.796, -9.670, 650, 22, 26500, 'B0.5Ia supergiant', 'Orion’s southwestern foot, a hot blue supergiant.'],
  ['alnair', 'Alnair', 22.137, -46.961, 101, 3.4, 13000, 'B6V star', 'The brightest star in Grus, spinning fast enough to flatten it.'],
  ['alioth', 'Alioth', 12.900, 55.960, 83, 4.1, 9500, 'A1p star', 'The brightest star of the Big Dipper, with an unusual magnetic field.'],
  ['dubhe', 'Dubhe', 11.062, 61.751, 123, 30, 4660, 'K0III orange giant', 'One of the Big Dipper’s two pointer stars to Polaris.'],
  ['mirfak', 'Mirfak', 3.405, 49.861, 510, 68, 6350, 'F5Ib supergiant', 'The brightest star of Perseus, at the heart of the Alpha Persei cluster.'],
  ['wezen', 'Wezen', 7.140, -26.393, 1600, 215, 6200, 'F8Ia supergiant', 'A yellow-white supergiant in Canis Major, far more luminous than it looks.'],
  ['sargas', 'Sargas', 17.622, -42.998, 270, 26, 7300, 'F0II bright giant', 'Theta Scorpii, in the tail of the scorpion.'],
  ['kausaus', 'Kaus Australis', 18.403, -34.385, 143, 6.8, 9960, 'B9.5III giant', 'The brightest star in Sagittarius, at the base of the Teapot.'],
  ['avior', 'Avior', 8.375, -59.509, 600, 200, 4200, 'K3III + B2V binary', 'Epsilon Carinae, an orange giant with a hot blue companion.'],
  ['alkaid', 'Alkaid', 13.792, 49.313, 104, 3.4, 15500, 'B3V star', 'The end of the Big Dipper’s handle, a young blue star.'],
  ['menkalinan', 'Menkalinan', 5.992, 44.947, 82, 2.4, 9230, 'A2IV eclipsing binary', 'Beta Aurigae, two nearly identical stars eclipsing every four days.'],
  ['atria', 'Atria', 16.811, -69.028, 415, 130, 4150, 'K2IIb-IIIa giant', 'The brightest star in Triangulum Australe.'],
  ['alhena', 'Alhena', 6.629, 16.399, 105, 3.3, 9260, 'A1.5IV star', 'The foot of Pollux’s twin in Gemini.'],
  ['peacock', 'Peacock', 20.427, -56.735, 180, 4.4, 17700, 'B2IV star', 'Alpha Pavonis, the brightest star in Pavo.'],
  ['alsephina', 'Alsephina', 8.745, -54.709, 80, 2.2, 9000, 'A1V triple star', 'Delta Velorum, one of the brightest eclipsing systems in the sky.'],
  ['mirzam', 'Mirzam', 6.378, -17.956, 500, 13.6, 24700, 'B1II-III giant', 'Beta Canis Majoris, a pulsating blue giant that heralds Sirius.'],
  ['alphard', 'Alphard', 9.460, -8.659, 177, 50, 4120, 'K3II-III giant', 'The “solitary one” of Hydra, a lone orange giant.'],
  ['hamal', 'Hamal', 2.119, 23.463, 66, 14.9, 4480, 'K2III giant', 'The brightest star in Aries, with a planet.'],
  ['algieba', 'Algieba', 10.333, 19.842, 130, 31.9, 4470, 'K1III binary giant', 'Gamma Leonis, a pair of golden giants forming the Lion’s mane.'],
  ['diphda', 'Diphda', 0.726, -17.987, 96, 17, 4800, 'K0III giant', 'Beta Ceti, the brightest star in Cetus.'],
  ['nunki', 'Nunki', 18.921, -26.297, 228, 4.5, 20900, 'B2.5V star', 'A hot blue star in the Teapot of Sagittarius.'],
  ['sadr', 'Sadr', 20.371, 40.257, 1800, 150, 6000, 'F8Ib supergiant', 'Gamma Cygni, at the centre of the Northern Cross, inside a glowing nebula.'],
  ['schedar', 'Schedar', 0.675, 56.537, 228, 42, 4530, 'K0IIIa giant', 'The brightest star of Cassiopeia’s W.'],
  ['eltanin', 'Eltanin', 17.943, 51.489, 154, 48, 3930, 'K5III giant', 'Gamma Draconis, the head of Draco; its aberration let Bradley measure the speed of light.'],
  ['alderamin', 'Alderamin', 21.310, 62.586, 49, 2.3, 7700, 'A8V star', 'Alpha Cephei, a fast-spinning star that will become a future pole star.'],
  ['denebola', 'Denebola', 11.818, 14.572, 36, 1.7, 8500, 'A3V star', 'The tail of Leo, with a dusty debris disk.'],
  ['mizar', 'Mizar', 13.399, 54.925, 83, 2.4, 9000, 'A2V quadruple star', 'The first double star found with a telescope, in the Big Dipper handle; each part is itself double.'],
  ['alpheratz', 'Alpheratz', 0.140, 29.091, 97, 2.7, 13800, 'B8IV star', 'The corner of the Great Square of Pegasus that also begins Andromeda; a mercury-manganese star.'],
  ['markab', 'Markab', 23.079, 15.205, 133, 4.7, 10000, 'B9III giant', 'Alpha Pegasi, the lower right corner of the Great Square.'],
  ['rasalhague', 'Rasalhague', 17.582, 12.560, 49, 2.6, 8000, 'A5III star', 'Alpha Ophiuchi, the head of the Serpent Bearer.'],
  ['algol', 'Algol', 3.136, 40.956, 90, 2.9, 12500, 'B8V eclipsing binary', 'The Demon Star, dimming every 2.87 days when its fainter companion eclipses it.'],
  ['mira', 'Mira', 2.322, -2.977, 300, 400, 3000, 'M7III variable giant', 'The first variable star found, swelling and fading every 332 days over a factor of 1,500 in brightness.'],
  ['naos', 'Naos', 8.060, -40.003, 1080, 14, 40000, 'O4I supergiant', 'Zeta Puppis, one of the hottest naked-eye stars, ejecting gas at 2,500 km/s.'],
  ['mucep', 'Mu Cephei', 21.725, 58.780, 2800, 1260, 3750, 'M2Ia red supergiant', 'Herschel’s Garnet Star, among the reddest stars visible without a telescope.'],
  ['pistol', 'Pistol Star', 17.771, -28.850, 26000, 306, 11800, 'Luminous blue variable', 'One of the most luminous stars known, near the Galactic Centre and hidden behind dust.'],
  ['r136a1', 'R136a1', 5.645, -69.101, 160000, 35, 46000, 'WN5h Wolf-Rayet star', 'The most massive star known, roughly 200 Suns, in the Tarantula Nebula of the Large Magellanic Cloud.'],
  ['winnecke4', 'Winnecke 4 (M40)', 12.370, 58.083, 510, 1.2, 6000, 'Double star', 'Messier 40 is not a nebula but a pair of stars that Messier mistook for one.'],
  // nearest star systems
  ['luyten7268', 'Luyten 726-8 A', 1.65, -17.95, 8.73, .14, 2670, 'M5.5V flare star', 'UV Ceti’s partner, a famous flare star that can brighten by a factor of 75 in minutes.'],
  ['luhman16', 'Luhman 16A', 10.822, -53.32, 6.5, .1, 1350, 'L7.5 brown dwarf', 'The nearest known brown dwarfs, a pair found in 2013, with weather mapped by telescopes.'],
  ['wise0855', 'WISE 0855−0714', 8.920, -7.24, 7.4, .09, 250, 'Y4 brown dwarf', 'The coldest known brown dwarf, about as cold as an ice-skating rink, observed by Webb.'],
  ['lalande21185', 'Lalande 21185', 11.055, 35.97, 8.31, .39, 3600, 'M2V red dwarf', 'The brightest red dwarf in the northern sky; it hosts at least two planets.'],
  ['ross154', 'Ross 154', 18.83, -23.84, 9.7, .24, 3340, 'M3.5Ve flare star', 'A faint red dwarf in Sagittarius that flares irregularly.'],
  ['ross248', 'Ross 248', 23.705, 44.18, 10.3, .17, 3200, 'M5.5V red dwarf', 'It will be the nearest star to the Sun in about 36,000 years.'],
  ['epsindi', 'Epsilon Indi A', 22.060, -56.786, 11.87, .73, 4630, 'K5V star', 'An orange star with a giant planet, imaged by Webb in 2024, and two brown dwarf companions.'],
  ['groom34', 'Groombridge 34 A', 0.306, 44.02, 11.6, .38, 3600, 'M1.5V red dwarf', 'A red-dwarf pair in Andromeda; one has a super-Earth.'],
  ['dxcnc', 'DX Cancri', 8.497, 26.78, 11.7, .11, 2840, 'M6.5V red dwarf', 'A tiny, faint flaring red dwarf, one of the 20 nearest stars.'],
  ['61cyg', '61 Cygni A', 21.115, 38.75, 11.4, .67, 4400, 'K5V star', 'The first star whose distance was measured, by Bessel in 1838.'],
  ['yzceti', 'YZ Ceti', 1.209, -16.99, 12.1, .17, 3050, 'M4.5V red dwarf', 'Hosts three small planets whose magnetic interaction may produce radio emission.'],
  ['gj273', 'Luyten’s Star', 7.457, 5.2, 12.35, .29, 3150, 'M3.5V red dwarf', 'A quiet red dwarf with two super-Earths, one in the habitable zone.'],
  ['teegarden', 'Teegarden’s Star', 2.884, 16.88, 12.5, .12, 2900, 'M7V red dwarf', 'A tiny red dwarf found in 2003 with two Earth-mass planets.'],
  ['gj1061', 'Gliese 1061', 3.600, -44.51, 12.0, .16, 2950, 'M5.5V red dwarf', 'A cool red dwarf with three planets, two near the habitable zone.'],
  ['kapteyn', 'Kapteyn’s Star', 5.194, -45.02, 12.83, .29, 3550, 'M1V halo star', 'An ancient red dwarf from the Milky Way’s halo, thought to be the remnant of a swallowed dwarf galaxy.'],
  ['axmic', 'AX Microscopii', 21.28, -38.87, 12.9, .46, 3800, 'M0V red dwarf', 'Lacaille 8760, among the brightest red dwarfs in the sky.'],
  ['kruger60', 'Kruger 60 A', 22.467, 57.7, 13.1, .35, 3200, 'M3V red dwarf', 'A red-dwarf binary in Cepheus.'],
  ['ross614', 'Ross 614 A', 6.61, -2.8, 13.4, .22, 3100, 'M4.5V red dwarf', 'A faint red dwarf with a companion that nearly eclipses it every 16.6 years.'],
  ['wolf1061', 'Wolf 1061', 16.505, -12.66, 14.0, .31, 3300, 'M3V red dwarf', 'Hosts three planets, one in the habitable zone.'],
  ['vanmaanen', 'Van Maanen’s Star', 0.819, 5.39, 14.1, .0136, 6220, 'DZ white dwarf', 'The nearest solitary white dwarf, its atmosphere polluted by shredded planetary debris.'],
  ['gj876', 'Gliese 876', 22.888, -14.26, 15.2, .37, 3250, 'M4V red dwarf', 'The first red dwarf found with planets, now known to have four.'],
  ['40eri', '40 Eridani A', 4.254, -7.65, 16.3, .81, 5100, 'K1V star', 'The home star of Mr. Spock’s Vulcan in fiction, with a white dwarf and red dwarf companion.'],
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
  ['procyonb', 'Procyon B', 'procyon', 15, 40.8 * 365.25, .0123, 7740, 'DQZ white dwarf', 'A faint white dwarf about 60% of the Sun’s mass, the dim partner of Procyon A.'],
  ['40erib', '40 Eridani B', '40eri', 418, 7900 * 365.25, .0136, 16500, 'DA white dwarf', 'The first white dwarf ever identified (1783), with a red-dwarf partner.'],
  ['luhman16b', 'Luhman 16B', 'luhman16', 3.5, 27 * 365.25, .1, 1250, 'T0.5 brown dwarf', 'The cooler partner of Luhman 16A, orbiting only a few AU from it.'],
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
export const STYLE = {
  rock: s => [s, 'rock', [172, 124, 92], [88, 60, 46]], ocean: s => [s, 'earth', [30, 80, 150], [20, 60, 120]],
  ice: s => [s, 'rock', [222, 232, 242], [150, 170, 196]], gas: s => [s, 'bands', [214, 182, 140], [140, 100, 72]],
  hot: s => [s, 'bands', [150, 72, 44], [48, 22, 20]], lava: s => [s, 'rock', [255, 120, 40], [56, 18, 10]],
};
// Positions (ly) of the catalogued stars, so exoplanet hosts at the same place can reuse them instead of adding a second star.
// own: the catalogue already models that star's planets (EXO below), so the archive's copies are not added again.
export const starSpots = () => { const own = new Set(EXO.map(e => e[2])); return STARS.map(([id, , ra, dec, d]) => ({ id, pos: radec(ra, dec, d), own: own.has(id) })); };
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
  bh('a0620', 'A0620-00 (V616 Mon)', radec(6.379, -.346, 3500), 6.6, 1.2, 'Stellar black hole', 'One of the nearest known stellar black holes, a 6.6-solar-mass object discovered in X-rays in 1975.', { vmax: 2e4 });
  bh('grs1915', 'GRS 1915+105', radec(19.253, 10.946, 28000), 12, 1.4, 'Stellar black hole (microquasar)', 'Spins near the maximum rate and launches jets that appear to move faster than light.', { vmax: 2e4 });
  bh('xtej1118', 'XTE J1118+480', radec(11.303, 48.037, 5900), 7.5, 1.1, 'Stellar black hole', 'A black hole in the galactic halo, flung high above the disk, discovered in 2000.', { vmax: 2e4 });
  bh('m31bh', 'Andromeda’s black hole (M31*)', gal(121.2, -21.6, 2.537e6), 1.4e8, .9, 'Supermassive black hole', 'The central black hole of the Andromeda Galaxy, about 30 times heavier than Sagittarius A*.', { vmax: 5e3, s: rsLy(1.4e8) * 70 });
  bh('cenabh', 'Centaurus A black hole', radec(13.425, -43.019, 1.3e7), 5.5e7, 1.0, 'Supermassive black hole', 'Drives the giant radio jets of Centaurus A, the nearest active galaxy.', { vmax: 5e3, s: rsLy(5.5e7) * 70 });
  bh('m104bh', 'Sombrero black hole', radec(12.666, -11.623, 3.1e7), 1e9, 1.2, 'Supermassive black hole', 'A billion-solar-mass black hole in the heart of the Sombrero Galaxy.', { vmax: 5e3, s: rsLy(1e9) * 70 });
  bh('ngc4889bh', 'NGC 4889 black hole', radec(13.002, 27.977, 3.08e8), 2.1e10, .8, 'Ultramassive black hole (estimate)', 'At the centre of the Coma Cluster’s biggest galaxy; its mass estimates range from 21 to 37 billion Suns.', { vmax: 1e13, s: rsLy(2.1e10) * 70 });
  bh('holmberg15a', 'Holmberg 15A black hole', radec(.697, -9.303, 7e8), 4e10, .9, 'Ultramassive black hole (estimate)', 'Measured in 2019 at about 40 billion solar masses, among the largest directly weighed.', { vmax: 1e13, s: rsLy(4e10) * 70 });
  bh('oj287', 'OJ 287', radec(8.914, 20.109, 4.1e9), 1.8e10, 1.0, 'Binary supermassive black holes (disputed)', 'A blazar thought to hold a giant black hole orbited by a smaller one that crashes through its disk every 12 years; masses are debated.', { vmax: 1e13, s: rsLy(1.8e10) * 70 });
  bh('s50014', 'S5 0014+81', radec(.286, 81.585, 2.2e10), 4e10, 1.2, 'Ultramassive black hole (estimate)', 'A blazar at redshift 3.4 powered by an estimated 40-billion-solar-mass black hole.', { vmax: 1e13, s: rsLy(4e10) * 70 });
  bh('phoenixa', 'Phoenix A black hole', radec(23.745, -42.72, 6.9e9), 1e11, 1.0, 'Ultramassive black hole (estimate)', 'The central galaxy of the Phoenix Cluster hides one of the largest black holes proposed, around 100 billion Suns; the value is a rough estimate.', { vmax: 1e13, s: rsLy(1e11) * 70 });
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
  psr('j0437', 'PSR J0437-4715', radec(4.621, -47.253, 510), .005757, 'Millisecond pulsar', 'The nearest and brightest millisecond pulsar, so stable it rivals atomic clocks.', 6e3);
  psr('geminga', 'Geminga', radec(6.565, 17.77, 800), .2371, 'Pulsar (gamma-ray)', 'A radio-quiet neutron star that shines only in gamma rays, the remnant of a supernova some 300,000 years ago.', 6e3);
  psr('j0737a', 'PSR J0737-3039A', radec(7.631, -30.66, 2400), .0227, 'Double pulsar (A)', 'Half of the only known pair of pulsars orbiting each other, every 2.4 hours; a precise test of general relativity.', 6e3);
  psr('j0737b', 'PSR J0737-3039B', radec(7.631, -30.66, 2400), 2.7734, 'Double pulsar (B)', 'The slower, fainter partner of PSR J0737-3039A.', 6e3);
  psr('b1913', 'PSR B1913+16', radec(19.259, 16.11, 21000), .059, 'Binary pulsar', 'The Hulse–Taylor pulsar: its orbit shrinks exactly as gravitational waves predict, work awarded the 1993 Nobel Prize.', 6e3);
  psr('b1257', 'PSR B1257+12', radec(13.001, 12.68, 2300), .006219, 'Millisecond pulsar', 'Hosts the first exoplanets ever confirmed (1992), three worlds circling a neutron star.', 6e3);
  psr('j1748ad', 'PSR J1748-2446ad', radec(17.801, -24.78, 18000), .001396, 'Millisecond pulsar', 'The fastest-spinning pulsar known, 716 turns per second, in the globular cluster Terzan 5.', 6e3);
  psr('j0952', 'PSR J0952-0607', radec(9.869, -6.13, 18600), .00141, 'Millisecond pulsar', 'A “black widow” pulsar devouring its tiny companion; it is the heaviest known neutron star, near 2.3 Suns.', 6e3);
  psr('swiftj1818', 'Swift J1818.0-1607', radec(18.3, -16.12, 21000), 1.3636, 'Magnetar', 'The youngest magnetar known, only about 240 years old; its distance is uncertain.', 9e4);
  psr('sgr1935', 'SGR 1935+2154', radec(19.582, 21.9, 30000), 3.245, 'Magnetar', 'The first magnetar seen to emit a fast radio burst, in 2020.', 9e4);
  return out;
}
