# Deepfield

An interactive 3D map of the known universe. Zoom smoothly from a planet's surface to the edge of the observable universe, fly to any object, and see real telescope images placed on it.

Built with Three.js (graphics), Vite (dev server and build) and Electron (Windows desktop app). Everything is free; no game engine needed.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
npm run dev      # opens in your browser at http://localhost:5173
npm run app      # builds and launches the desktop app
npm run dist     # builds a Windows installer into release/
```

## Releases and updates

- **Every push to `main`** builds the Windows installer on GitHub Actions and publishes it as a GitHub Release (`.github/workflows/release.yml`). The version is `major.minor` from `package.json` plus the build number, e.g. `0.3.12`. Change `major.minor` in `package.json` for bigger jumps.
- **Auto-update:** the installed app checks GitHub Releases at launch and every hour, downloads new versions in the background and installs them when you quit (`electron-updater`).
- **Web version:** every push to `main` also deploys to GitHub Pages (`.github/workflows/pages.yml`): https://drnoisewater.github.io/Deepfield/

## What's in the map

- **Solar System on a real clock:** the planets follow their actual orbits (from J2000 orbital elements), so today's date shows where they really are. There are 34 moons, 15 dwarf planets and other minor bodies, 6 comets (Halley, Hale–Bopp, 67P and more), the asteroid belt, the Kuiper Belt, the Oort Cloud and the heliosphere. Use the time controls to run up to 100 years per second.
- **Spacecraft:** 13 craft, including Voyager 1 and 2, New Horizons, JWST, Hubble, the ISS and Parker Solar Probe, at their approximate current positions. You can zoom down to metre scale.
- **Real stars as 3D bodies:** about 107 stars at their true positions, with true sizes and surface temperatures, from red dwarfs to Betelgeuse and UY Scuti. Binary partners orbit (Sirius B, Alpha Centauri B), plus a starfield of about 109,000 real stars (HYG catalogue), and debris disks circle Vega, Fomalhaut, Beta Pictoris and Epsilon Eridani.
- **Exoplanet systems:** 21 hand-modelled planets orbiting their real host stars, including all seven at TRAPPIST-1, Proxima b and d, the directly imaged HR 8799 giants, 51 Pegasi b and 55 Cancri e. Every other confirmed exoplanet system (about 4,800 hosts, NASA Exoplanet Archive) is built on demand when you fly to it.
- **Black holes:** rendered with a shadow, photon ring, lensed accretion disk and Doppler brightening. 18 in all, including Sagittarius A*, M87*, TON 618, Cygnus X-1, Gaia BH1, Gaia BH3 and V404 Cygni (with companion stars).
- **Neutron stars:** 14 pulsars and magnetars, including the Crab and Vela pulsars, PSR B1919+21 and SGR 1806-20, with rotating beams.
- **Deep sky:** all Messier objects, more than 100 galaxies, nebulae, clusters, deep fields, the cosmic web and the cosmic microwave background.
- **Interaction:** tap anything in 3D, toggle layers, follow a moving object, take the guided tour.

## VR and passthrough (Meta Quest 3, PC headsets)
Open the web version in Quest Browser (or Chrome/Edge on a PC with a headset) and press **VR** or **Passthrough** in the top bar.
- Trigger, or a quick pinch with hand tracking: fly to what the laser points at (its name floats at the end of the beam).
- Grip (or pinch and hold) and drag: turn the view; in free flight, pull yourself through space. Both hands: scale the universe.
- Sticks: zoom and orbit; in free flight the left stick moves where you look, right stick up/down and snap turn, stick click boosts.
- B / Y: free flight on/off. A: tour. X: back to Earth. The left wrist shows the selected object.
The desktop app's VR button opens the web version in your browser.

## Real telescope images

- **Desktop app and `npm run dev`:** each object's panel searches the NASA Image Library (JWST, Hubble, Chandra and more). Tap a thumbnail to place it on the object in 3D. Nebulae, galaxies and deep fields also pick up their top image automatically as you approach them. Choices are cached on your device.
- **Bundle your own:** put JPG/PNG files in `public/images/` and list them in `public/images/manifest.json`:
  ```json
  { "pillars": { "file": "pillars-webb.jpg", "credit": "NASA, ESA, CSA, STScI" } }
  ```
  Keys are object ids from `src/catalog.js`.
- **Attach image** in any panel uses a file from your computer.

Check each image's licence before redistributing; most NASA images are public domain, while ESA/Webb and ESA/Hubble images are CC BY 4.0 (credit required).

## Project layout

| File | What it does |
|---|---|
| `src/main.js` | Scene, camera, log-scale zoom, flights, render loop, bloom/lens post-processing |
| `src/catalog.js` | Deep-sky objects; merges in the Solar System and stellar catalogues |
| `src/solar.js` | Planets, moons, dwarf planets, comet, spacecraft, belts; orbit updates and orbit paths |
| `src/stellar.js` | Real stars, binary companions, exoplanets, black holes, pulsars |
| `src/astro.js` | Coordinate frames (RA/Dec, ecliptic, galactic), Kepler solver, black-body colours |
| `src/galaxy.js` | Particle generators: spiral/elliptical galaxies, dust lanes, cosmic web, night sky |
| `src/noise.js` | HD planet, cloud and nebula textures (runs in `worker.js`, off the main thread) |
| `src/textures.js` | Canvas textures: glows, star flares, galaxy discs, photo feathering |
| `src/shaders.js` | Star, atmosphere, Sun-surface and cinematic grade shaders |
| `src/ui.js` | Labels, info panel, search, tour, image picker |
| `src/imagery.js` | NASA Image Library, bundled manifest, on-device cache |
| `electron/main.cjs` | Desktop window; serves the app and allows NASA images as textures |

## Adding an object

Add a line to `src/catalog.js` with galactic longitude/latitude (degrees) and distance (light-years) via `gal(l, b, d)`, a radius `r` in light-years, and a `kind` (`star`, `nebula`, `galaxy`, `cluster`, `deep`, `region`, `planet`).

## Scale

Positions are real and to scale (Solar System approximate orbital angles; deep-field distances are comoving). The camera works in log space, and every frame the world is re-centred on the focus and divided by the view distance, so precision holds from kilometres to billions of light-years.
