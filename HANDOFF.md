# Handoff notes

## Goal (Dec 2026)
Turn Deepfield into a universe sandbox: free flight, zoom anywhere, highest-quality and live images, every planet/star/black hole available.

User's framing: "Google Earth, but for space". So: search-first, smooth fly-to anywhere, imagery that sharpens as you zoom in (tiled detail where sources allow, e.g. GIBS tiles for Earth), layer toggles, info cards.

Graphics goal: photorealistic. Real surface maps + normal/bump maps, physically based atmosphere scattering (Rayleigh/Mie) with sunsets on the limb, Earth night lights / ocean glint / cloud shadows, ring shadows and eclipse shadows, limb-darkened Sun with real SDO detail, HDR + filmic tonemapping, star glare, real Milky Way sky panorama (Gaia/ESO) as backdrop near the Sun.

## Plan
Phase 1 (parallel, separate files):
- Star mapper: HYG v4.1 (~120k stars) -> `public/data/stars.bin`, `src/starfield.js`
- Exoplanet loader: NASA Exoplanet Archive -> `public/data/exoplanets.json`, `src/exoplanets.js`
- Image finder: real surface maps (`src/maps.js`), live feeds (`src/live.js`: GIBS Earth today, EPIC, SDO Sun, APOD)
- Catalog filler: more moons, minor bodies, craft, stars, black holes, pulsars, all Messier, Local Group, clusters

Phase 2 (one integrator, owns main.js/ui.js/index.html/styles.css): free-flight mode, wire in starfield, exoplanets on demand, real maps, live-image panel.

## Decisions
- Repo root holds the app; releases on every push to main (version = major.minor + run number); Pages deploys web build.
- Data files fetched with relative URLs (`./data/...`) so Vite, Pages and Electron all work.
- N-body physics sandbox (spawning/colliding bodies) not in this batch.

## Status
Phase 1 running.
