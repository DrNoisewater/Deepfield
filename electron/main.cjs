// Desktop shell: serves the built app over a private app:// scheme (so ES modules,
// the texture worker and fetch all work) and lets NASA imagery load into WebGL.
const { app, BrowserWindow, protocol, net, session, shell } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const { autoUpdater } = require('electron-updater');

const DIST = path.join(__dirname, '..', 'dist');
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

function create() {
  const win = new BrowserWindow({
    width: 1600, height: 950, minWidth: 900, minHeight: 600,
    backgroundColor: '#05040b', autoHideMenuBar: true, title: 'Deepfield',
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  // web links (NASA/ESA pages, the browser version for VR) open in the user's browser, not in a bare app window
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.loadURL('app://deepfield/index.html');
}

app.commandLine.appendSwitch('force_high_performance_gpu'); // laptops with two GPUs: use the fast one
app.commandLine.appendSwitch('enable-features', 'WebXR,OpenXR'); // in-app VR through the PC's OpenXR runtime, where this Electron build has it

app.whenReady().then(() => {
  protocol.handle('app', req => {
    let p = decodeURIComponent(new URL(req.url).pathname);
    if (p === '/' || !p) p = '/index.html';
    const file = path.normalize(path.join(DIST, p));
    if (!file.startsWith(DIST)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  // Image hosts that may not send CORS headers (NASA, SDO, Wikimedia); allow their images to be used as textures.
  session.defaultSession.webRequest.onHeadersReceived(
    { urls: [
      'https://images-assets.nasa.gov/*', 'https://images-api.nasa.gov/*', 'https://sdo.gsfc.nasa.gov/*', 'https://svs.gsfc.nasa.gov/*',
      'https://epic.gsfc.nasa.gov/*', 'https://gibs.earthdata.nasa.gov/*', 'https://api.nasa.gov/*',
      'https://upload.wikimedia.org/*', 'https://commons.wikimedia.org/*', 'https://exoplanetarchive.ipac.caltech.edu/*',
    ] },
    (d, cb) => {
      const h = {};
      for (const [k, v] of Object.entries(d.responseHeaders || {})) if (k.toLowerCase() !== 'access-control-allow-origin') h[k] = v;
      h['Access-Control-Allow-Origin'] = ['*'];
      cb({ responseHeaders: h });
    });

  create();

  // Auto-update from GitHub Releases: download in the background, install on quit,
  // and show a notification when a new version is ready. Checks again every hour.
  if (app.isPackaged) {
    const check = () => autoUpdater.checkForUpdatesAndNotify().catch(() => {});
    check();
    setInterval(check, 60 * 60 * 1000);
  }
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) create(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
