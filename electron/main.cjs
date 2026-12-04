'use strict';
// Petro Space Program — Electron shell. Loads the zero-dependency app (index.html) in a native window.
// All app data (localStorage, IndexedDB images, linked-file handles) lives in Electron's userData folder:
//   %APPDATA%\Petro Space Program
const { app, BrowserWindow, shell, Menu, session } = require('electron');
const path = require('path');

const ROOT = path.join(__dirname, '..');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let win = null;

  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  const isExternal = (url) => /^(https?|mailto):/i.test(url);

  function createWindow() {
    win = new BrowserWindow({
      width: 1440,
      height: 900,
      minWidth: 360,
      minHeight: 480,
      backgroundColor: '#070b16',
      title: 'Petro Space Program',
      icon: path.join(ROOT, 'assets', 'icon.ico'),
      show: false,
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: true
      }
    });

    win.once('ready-to-show', () => win.show());

    // Links in log entries / portfolio open in the user's normal browser, never inside the app.
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (isExternal(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (e, url) => {
      if (url !== win.webContents.getURL() && !url.startsWith('file:')) {
        e.preventDefault();
        if (isExternal(url)) shell.openExternal(url);
      } else if (url.startsWith('file:') && !/index\.html(\?|#|$)/i.test(url)) {
        e.preventDefault(); // e.g. a dropped file — keep the app loaded
      }
    });

    win.loadFile(path.join(ROOT, 'index.html'));
    win.on('closed', () => { win = null; });
  }

  app.whenReady().then(() => {
    // Keyboard shortcuts belong to the app (Ctrl+Z/Y/S/O, T, P …): only keep a minimal hidden menu
    // for standard edit roles (copy/paste in text fields) and zoom/devtools.
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: 'Edit', submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
      { label: 'View', submenu: [
        { role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }
      ] }
    ]));

    // Let the app link a save file (File System Access API) without nagging.
    session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
      cb(['fileSystem', 'clipboard-sanitized-write', 'clipboard-read'].includes(permission));
    });

    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });

  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
