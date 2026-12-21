# Handoff notes

## Goal (Dec 2026)
Turn Deepfield into a universe sandbox: free flight, zoom anywhere, highest-quality and live images, every planet/star/black hole available.

User's framing: "Google Earth, but for space". So: search-first, smooth fly-to anywhere, imagery that sharpens as you zoom in (tiled detail where sources allow, e.g. GIBS tiles for Earth), layer toggles, info cards.

Graphics goal: photorealistic. Real surface maps + normal/bump maps, physically based atmosphere scattering (Rayleigh/Mie) with sunsets on the limb, Earth night lights / ocean glint / cloud shadows, ring shadows and eclipse shadows, limb-darkened Sun with real SDO detail, HDR + filmic tonemapping, star glare, real Milky Way sky panorama (Gaia/ESO) as backdrop near the Sun.

VR (next phase, after Phase 2; target headset: Meta Quest 3, Quest Browser, 90 Hz, hand tracking + Touch Plus controllers, passthrough option): fully immersive WebXR mode via Three.js. Google-Earth-VR-style controls: grab-and-drag the universe, two-hand pinch to scale (planet surface to cosmic web), thumbstick fly with comfort vignette, laser-pointer select, wrist/hand menu with search, hand tracking. Runs in the browser build (Quest Browser; Chrome/Edge on PC with a headset). Electron's WebXR support is unreliable, so the desktop app would open the browser version for VR. Bloom post-processing must be off in XR.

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
Phase 1 done (stars 109k, exoplanets 4840 systems, catalogue 440 objects, live.js feeds).
Real maps: Solar System Scope CC BY 4.0, 2K bundled in public/maps, full-res in maps/hd streamed from raw.githubusercontent (works once on main).
Phase 2 done: free flight (F), search-first UI, starfield + exoplanets on demand (src/hosts.js, addObjects/removeObjects), photoreal bodies + Milky Way sky, live panel + APOD. Debug: window.deepfield.
Sun glare at Milky Way view: no longer visible (checked Dec 8 screenshot). Square glow artifacts: unverified, maybe SwiftShader-only.
VR phase, first pass done (Dec 8), untested on a headset: `src/xr.js`.
- Viewer placed by offsetting the XR reference space each frame (rig^-1), so `cam.position` stays the world eye everywhere (starfield, sky, hosts, bodies use it).
- Orbit mode: viewer 1 m from the focus at eye level (pitch ignored for comfort). Free flight: rig at the eye, snap turn, move where the head looks.
- Render loop is now `ren.setAnimationLoop`; bloom/grade skipped in XR; H/th switch to the headset's values for point sizes and LOD.
- Passthrough = immersive-ar with clear alpha 0 and the sky hidden. Electron: VR button opens the Pages URL externally (setWindowOpenHandler; all https links now open in the browser).
Quality (Dec 8): everything at max on all devices (no mobile downgrades); main.js `rs` steps render resolution down only if <30 fps. Info card globe: src/preview.js (lit sphere from real maps).
Review round (Dec 8, helpers): fixed grey 'Z' shards (far objects now drawn on a 1e8-unit shell in main.js: depth precision near the far plane cut their sprites), planet-scale clutter (far labels, exoplanet markers, Moon orbit line), stars.bin now 8-bit RGB ('STR2'), bright stars bloom by HDR flux, composer MSAA, perf throttles, UI/layout/a11y batch (see git log). Info cards: preview.js drawCard (stars, black holes, pulsars, clusters, galaxies, nebulae).
Round 3 (Dec 8): 40 bundled Hubble/Webb/NASA photos (public/images, scripts/fetch-images.mjs, CREDITS.md), +29 nearby galaxies, richer cosmic web, VR labels + search menu (hold Y), real-time default, sky-only NASA image results, discrete GPU in Electron.
Globe view (Dec 9, steps 1+2 of 4): Earth zoom tiles = GIBS WMS Landsat WELD 2000 (~30 m/px, ocean no-data made transparent) cut to the Trek grid in src/tiles.js, colour mode (DETAIL_COLOR); tile level now picked from ground px/radian under the camera (was disc size, which capped the level). Orbit camera: floor 1.5e-4 radii (Earth ~1 km), zoom on altitude (zoomBy), ground-speed pan (panBy), auto tilt toward horizon below ~0.3 radii, Shift+drag/Shift+arrows/PageUp/PageDown = heading + tilt; clouds/live image fade out below ~190 km (uClear). Debug: deepfield.view({yaw,pitch,alt,head}).
Terrain (Dec 9, step 3): src/terrain.js, Earth only (AWS Terrain Tiles, Terrarium PNG). Two Level patches (far 128² out to ~horizon, near 160² under the camera, below ~25 km); far discards inside near's square (TERRAIN_HOLE/uHole); near's rim blends to far heights. Planet shader define TERRAIN (attribute tN, vPw). Camera floor = drawn surface (mesh 1.0003x) + o.groundH. Second imagery window (detail2, 5 levels coarser) for the far view. Inside the atmosphere: Mie x0.12, Rayleigh x2.2 toward the ground (ATMO_F kM/kR).
Tile loading is very slow in the cloud test browser (proxy): judge imagery/terrain fill-in speed on a real machine.
Not done: Moon/Mars terrain (no elevation tile source checked yet), terrain casting shadows.
Orbits over 150 AU (Sedna, Hale-Bopp) only show when they fit on screen or are selected. Desktop VR button tries in-app WebXR (OpenXR switch) first, else opens the browser (untested on a headset). Labels behind the focus body are hidden (app.occ, ui.js behind()); HUD shows altitude near a surface.
Not done: binary-star lighting (planet shader is single-light).
No photo found yet for: LMC, M87, Pleiades, Heart, Trifid, NGC 1365, M27, Eskimo (ESO/NOIRLab hosts blocked).
Still weak: procedural nebula clouds (e.g. Ring Nebula card/3D) until a telescope photo loads.
Next for VR: try on Quest 3 and tune (wrist panel angle, drag gain 2.5, stick speeds, point sizes, frame rate with 109k stars); in-VR search/menu; 3D labels.

Round 4 (Dec 8): fly-to is one continuous arc (main.js flyTo: log-distance arc + pan weighted by view size, smootherstep; no phase stops).
Flicker / black squares = NaN pixels from pow(negative) in shaders, smeared by bloom. Fixed in atmoMat, NaN scrub pass before bloom, pow bases clamped in bodies.js.
Heliosphere now a faint fading rim. Full-size image viewer (#vw in ui.js): photos load NASA ~orig, planets show the 8K surface map. Attach image removed.
Helpers this round: Map finder (real maps for Pluto heart, moons, dwarfs), Detail tiler (NASA Trek WMTS zoom tiles for Moon/Mars, src/tiles.js; lumpy small moons).

Round 4 later (Dec 8): real maps in bodies.js CFG with IAU poles; IAU rotation models (ROT/spinTo) set every body's orientation from sim.t
(Earth subsolar point checked: 0.2 deg off). Live: Earth = GIBS NOAA-20 daily (Suomi NPP has no data after 2026-11-02; earthToday tries
satellites/days and rejects black images), Sun = SDO HMI sunspots on the Earth-facing side (desktop only, no CORS). Real shapes: Vesta, Bennu
(public/shapes, scripts/stl2radius.py). Lag: createImageBitmap decode + one GPU upload per frame (bodies.js texFrom/uploadSlot).
Auto NASA images: stricter filter (IM.NOT), title must name the object, Milky Way never auto-draped.
Test: scratchpad Playwright walk (21 bodies, viewer, black-block detector, day/night, Earth->Voyager arc) all passed Dec 8.
Missing maps: Europa (Wikimedia 429), Ganymede/Callisto (need reprojection), Phobos/Deimos/Uranian moons (no global map reachable).

Cleanup round (Dec 21, 3 review helpers + fixes): planet/moon real maps and lumpy shapes now load when the body first reaches ~0.02 px
(o.wake, called from main.js frame; bodies.js upgradeBody sets it), not all ~45 maps at startup; real-map bodies start with a flat colour
and get the rough procedural stand-in at wake. If no colour map loads, bodies.js sets o.realMap=false/o.hd=0 so main.js makes the procedural one.
Exoplanet hosts within 2 ly of a stellar.js star reuse it (s.known); if stellar.js lacks that star's planets (s.own false: tau Ceti,
GJ 876, Barnard's...), the archive planets orbit the existing star and are added when it is selected/focused (main.js exoOf).
Fixed: live Earth/Sun retry looped every frame on failure (10-min gate now works), tile windows rebuilt every frame near the poles,
terrain flat across +-180 deg, full-size viewer broken for blob photos, keys leaking through the image viewer. Network: tile/terrain
fetches time out (15 s) and retry transient failures after 30 s; remote HD maps 60 s header timeout, failed URLs not retried this session.
Adaptive resolution can step back up (10 s over 55 fps; a level that fails again within 30 s stays off). Fonts self-hosted
(@fontsource, latin subsets); import map and Google Fonts links removed. CI: check.yml builds every pull request; md-only pushes skip release/Pages.
Not done (judged risky or a design call): closing ImageBitmaps after upload (breaks context-loss re-upload), fewer backdrop-filter blurs
on phones/Quest, Electron 33 -> a supported major (needs a Windows test), pruning old HD maps from IndexedDB.

## Dead ends
- Wikimedia Commons thumbnails: only widths 1920/3840 work, and it rate-limits (429) bulk checks.
- Many GitHub texture mirrors are Git LFS: raw.githubusercontent gives a pointer; media.githubusercontent.com/media/... gives the file.
- api.nasa.gov (APOD) unreachable from the sandbox; untested.
