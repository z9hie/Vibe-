const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, screen, shell } = require('electron');
const path = require('node:path');

const isDev = !app.isPackaged;
const COLLAPSED_BOUNDS = { width: 370, height: 86 };
const EXPANDED_BOUNDS = { width: 460, height: 708 };

let mainWindow = null;
let tray = null;
let expanded = false;
let quitting = false;

function assetPath(...parts) {
  return path.join(__dirname, '..', ...parts);
}

function centeredBounds(size) {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const area = display.workArea;
  return {
    width: size.width,
    height: size.height,
    x: Math.round(area.x + (area.width - size.width) / 2),
    y: area.y + 12,
  };
}

function setExpanded(value) {
  expanded = Boolean(value);
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const size = expanded ? EXPANDED_BOUNDS : COLLAPSED_BOUNDS;
  mainWindow.setBounds(centeredBounds(size), true);
  mainWindow.webContents.send('window:expanded', expanded);
}

function showPlayer() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    ...centeredBounds(COLLAPSED_BOUNDS),
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    title: 'VibePlayer',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.once('ready-to-show', () => mainWindow.show());

  mainWindow.on('close', (event) => {
    if (!quitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray() {
  const icon = nativeImage.createFromPath(assetPath('build', 'icon.png'));
  tray = new Tray(icon.resize({ width: 18, height: 18 }));
  tray.setToolTip('VibePlayer');

  const menu = Menu.buildFromTemplate([
    { label: 'Открыть VibePlayer', click: showPlayer },
    { label: 'Свернуть в остров', click: () => { showPlayer(); setExpanded(false); } },
    { type: 'separator' },
    { label: 'Выйти', click: () => { quitting = true; app.quit(); } },
  ]);

  tray.setContextMenu(menu);
  tray.on('click', showPlayer);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', showPlayer);

  app.whenReady().then(() => {
    app.setAppUserModelId('app.vibe.player');
    createWindow();
    createTray();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else showPlayer();
    });
  });
}

app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('window:set-expanded', (_event, value) => {
  setExpanded(value);
  return expanded;
});
ipcMain.handle('window:hide', () => mainWindow?.hide());
ipcMain.handle('app:quit', () => { quitting = true; app.quit(); });

ipcMain.handle('shell:open-external', async (_event, value) => {
  const url = new URL(value);
  const allowed = url.protocol === 'https:' && (
    url.hostname === 'jamendo.com' ||
    url.hostname.endsWith('.jamendo.com') ||
    url.hostname === 'creativecommons.org' ||
    url.hostname.endsWith('.creativecommons.org')
  );
  if (!allowed) throw new Error('Blocked external URL');
  await shell.openExternal(url.toString());
});

ipcMain.handle('jamendo:request', async (_event, rawParams) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(rawParams || {})) {
    if (value !== undefined && value !== null && value !== '') {
      params.set(key, String(value));
    }
  }

  const response = await fetch(`https://api.jamendo.com/v3.0/tracks/?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) throw new Error(`Jamendo HTTP ${response.status}`);
  const data = await response.json();
  if (data?.headers?.status !== 'success') {
    throw new Error(data?.headers?.error_message || 'Jamendo API error');
  }
  return data;
});