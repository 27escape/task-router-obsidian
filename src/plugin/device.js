/* ---- This device and the primary router (spec 7) ----------------------------------------------------------------
 * Each device keeps a random id and a friendly name in Obsidian's per-device storage, which doesn't sync. The
 * synced settings hold the primary device's id and name: only one id can be stored, so claiming primary on one
 * device takes it from the others. Ordinary devices route only lines typed on them; the primary device also
 * routes changes from other sources (sync, templates, other plugins, scripts). */

const TR_DEVICE_KEY = 'task-router-device';

/** A random id (12 base-36 characters). */
function randomId() {
  const a = new Uint32Array(3);
  (window.crypto || crypto).getRandomValues(a);
  return Array.from(a, (n) => n.toString(36).padStart(7, '0').slice(-4)).join('');
}

/** A default name for this device. */
function defaultDeviceName(id) {
  const kind = Platform.isPhone ? 'Phone' : Platform.isTablet ? 'Tablet' : Platform.isMacOS ? 'Mac' : Platform.isWin ? 'Windows PC' : Platform.isLinux ? 'Linux PC' : 'Device';
  return `${kind} ${id.slice(0, 4)}`;
}

/** This device: { id, name }, made the first time. */
function thisDevice(app) {
  let d = null;
  try {
    d = app.loadLocalStorage ? app.loadLocalStorage(TR_DEVICE_KEY) : null;
  } catch (e) {
    d = null;
  }
  if (!d || typeof d !== 'object' || typeof d.id !== 'string' || !d.id) {
    const id = randomId();
    d = { id, name: defaultDeviceName(id) };
    saveDevice(app, d);
  }
  return d;
}

function saveDevice(app, d) {
  try {
    if (app.saveLocalStorage) app.saveLocalStorage(TR_DEVICE_KEY, d);
  } catch (e) {
    /* not kept on this device: a new id next time, which only matters for the primary router */
  }
}
