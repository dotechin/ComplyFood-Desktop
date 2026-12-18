'use strict';
// Electron main process: one window that shows the ComplyFood web app.
// The window is shown at once with a loading page while the app parts start.

const { app, BrowserWindow, Menu, dialog, shell, screen } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startComplyFood, stopComplyFood, dataDir, logDir } = require('./launcher');

const APP_URL = 'http://localhost:3000';

let win = null;
let booted = false;
let stopping = false;
let stopped = false;
let lastStatus = { text: 'Starting ComplyFood…', error: false };

function sendStatus(text, error = false) {
  lastStatus = { text, error };
  if (win && !win.isDestroyed()) win.webContents.send('complyfood:status', lastStatus);
}

function autostartFile() {
  return path.join(os.homedir(), '.config', 'autostart', 'complyfood.desktop');
}

function setAutostart(enabled) {
  const file = autostartFile();
  if (!enabled) {
    fs.rmSync(file, { force: true });
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const executable = process.execPath.includes(' ') ? `"${process.execPath}"` : process.execPath;
  fs.writeFileSync(
    file,
    [
      '[Desktop Entry]',
      'Type=Application',
      'Name=ComplyFood',
      'Comment=Food safety records and HACCP checks',
      `Exec=${executable}`,
      'Terminal=false',
      'X-GNOME-Autostart-enabled=true',
      '',
    ].join('\n'),
  );
}

function createMenu() {
  const template = [
    {
      label: 'File',
      submenu: [{ label: 'Quit ComplyFood', accelerator: 'CmdOrCtrl+Q', click: () => app.quit() }],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
      ],
    },
    {
      label: 'Options',
      submenu: [
        {
          label: 'Start automatically when I log in',
          type: 'checkbox',
          checked: fs.existsSync(autostartFile()),
          click: (item) => setAutostart(item.checked),
        },
        { type: 'separator' },
        {
          label: 'Open data folder',
          click: () => {
            shell.openPath(dataDir());
          },
        },
        {
          label: 'Open logs folder',
          click: () => {
            shell.openPath(logDir());
          },
        },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'About ComplyFood',
          click: () => {
            dialog.showMessageBox(win, {
              type: 'info',
              title: 'About ComplyFood',
              message: 'ComplyFood',
              detail: `Version ${app.getVersion()}\n\nFood safety records and HACCP checks on your own PC.`,
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function isAppUrl(url) {
  return url.startsWith(APP_URL) || url.startsWith('http://127.0.0.1:3000');
}

function createWindow() {
  // Use a smaller window that fits the screen, even on small laptops.
  const area = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.min(1180, area.width - 40);
  const height = Math.min(760, area.height - 40);
  win = new BrowserWindow({
    width,
    height,
    minWidth: Math.min(900, width),
    minHeight: Math.min(560, height),
    center: true,
    title: 'ComplyFood',
    icon: path.join(__dirname, 'build', 'icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.once('ready-to-show', () => {
    if (win) win.show();
  });

  win.webContents.on('did-finish-load', () => {
    if (!booted && win && !win.isDestroyed()) win.webContents.send('complyfood:status', lastStatus);
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAppUrl(url)) return { action: 'allow' };
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (isAppUrl(url)) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
  });

  win.on('closed', () => {
    win = null;
  });

  win.loadFile(path.join(__dirname, 'loading.html'));
}

async function boot() {
  sendStatus('Starting ComplyFood…');
  try {
    await startComplyFood({ onStatus: (text) => sendStatus(text) });
    if (!win || win.isDestroyed()) return;
    sendStatus('Opening ComplyFood…');
    booted = true;
    await win.loadURL(APP_URL);
  } catch (error) {
    booted = false;
    const message = error && error.message ? error.message : String(error);
    sendStatus(`${message}\n\nLog files are in:\n${logDir()}`, true);
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setName('ComplyFood');

  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });

  app.whenReady().then(() => {
    createMenu();
    createWindow();
    boot();
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', (event) => {
    if (stopped) return;
    event.preventDefault();
    if (stopping) return;
    stopping = true;
    stopComplyFood()
      .catch(() => {})
      .finally(() => {
        stopped = true;
        app.quit();
      });
  });
}
