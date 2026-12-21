// Builds high-resolution textures off the main thread so flying never stalls.
import { planetPixels, cloudsPixels, nebPixels } from './noise.js';

self.onmessage = e => {
  const { key, job, spec, w } = e.data;
  try {
    let d, h;
    if (job === 'planet') { d = planetPixels(spec, w); h = w / 2; }
    else if (job === 'clouds') { d = cloudsPixels(w); h = w / 2; }
    else { d = nebPixels(spec, w); h = w; }
    self.postMessage({ key, w, h, d }, [d.buffer]);
  } catch (err) { self.postMessage({ key, err: String(err) }); }
};
