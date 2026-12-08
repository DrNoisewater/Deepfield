// base './' so the built app works inside Electron and from any folder.
export default {
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  worker: { format: 'es' },
};
