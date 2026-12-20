const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, screen, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { APP_ID } = require('./youtube-player.cjs');
const { createTrackSearch } = require('./track-search.cjs');

const isDev = !app.isPackaged;
const trackSearch = createTrackSearch({
  isPackaged: app.isPackaged,
  resourcesPath: process.resourcesPath,
  projectRoot: path.join(__dirname, '..'),
});
const COLLAPSED_BOUNDS = { width: 370, height: 86 };
const EXPANDED_BOUNDS = { width: 460, height: 640 };

let mainWindow = null;
let tray = null;
let expanded = false;
let quitting = false;
let positionSaveTimer = null;
let windowDrag = null;

function assetPath(...parts) {
  return path.join(__dirname, '..', ...parts);
}

function centeredBounds(size) {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const area = display.workArea;
  const width = Math.min(size.width, area.width);
  const height = Math.min(size.height, Math.max(1, area.height - 24));
  return {
    width,
    height,
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.min(area.y + 12, area.y + area.height - height),
  };
}

function boundsAtPosition(size, centerX, topY) {
  const display = screen.getDisplayNearestPoint({ x: centerX, y: topY });
  const area = display.workArea;
  const width = Math.min(size.width, area.width);
  const height = Math.min(size.height, Math.max(1, area.height - 24));
  return {
    width,
    height,
    x: Math.min(Math.max(Math.round(centerX - width / 2), area.x), area.x + area.width - width),
    y: Math.min(Math.max(Math.round(topY), area.y), area.y + area.height - height),
  };
}

function positionFilePath() {
  return path.join(app.getPath('userData'), 'window-position.json');
}

function initialWindowBounds() {
  try {
    const position = JSON.parse(fs.readFileSync(positionFilePath(), 'utf8'));
    if (Number.isFinite(position.centerX) && Number.isFinite(position.y)) {
      return boundsAtPosition(COLLAPSED_BOUNDS, position.centerX, position.y);
    }
  } catch {}
  return centeredBounds(COLLAPSED_BOUNDS);
}

function saveWindowPosition() {
  if (positionSaveTimer) clearTimeout(positionSaveTimer);
  positionSaveTimer = null;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const { x, y, width } = mainWindow.getBounds();
  try {
    const filePath = positionFilePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify({ centerX: x + width / 2, y }), 'utf8');
  } catch {}
}

function scheduleWindowPositionSave() {
  if (positionSaveTimer) clearTimeout(positionSaveTimer);
  positionSaveTimer = setTimeout(saveWindowPosition, 250);
}

function setExpanded(value) {
  expanded = Boolean(value);
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const size = expanded ? EXPANDED_BOUNDS : COLLAPSED_BOUNDS;
  const current = mainWindow.getBounds();
  mainWindow.setBounds(boundsAtPosition(size, current.x + current.width / 2, current.y), true);
  mainWindow.webContents.send('window:expanded', expanded);
}

function showPlayer() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    ...initialWindowBounds(),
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
      backgroundThrottling: false,
    },
  });

  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWindow.on('move', scheduleWindowPositionSave);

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
    app.setAppUserModelId(APP_ID);
    createWindow();
    createTray();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else showPlayer();
    });
  });
}

app.on('before-quit', () => { quitting = true; saveWindowPosition(); trackSearch.dispose(); });
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('window:set-expanded', (_event, value) => {
  setExpanded(value);
  return expanded;
});
ipcMain.handle('window:drag-start', (event) => {
  assertTrackSender(event);
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  windowDrag = {
    cursor: screen.getCursorScreenPoint(),
    bounds: mainWindow.getBounds(),
  };
  return true;
});
ipcMain.handle('window:drag-move', (event) => {
  assertTrackSender(event);
  if (!windowDrag || !mainWindow || mainWindow.isDestroyed()) return false;
  const cursor = screen.getCursorScreenPoint();
  const dx = cursor.x - windowDrag.cursor.x;
  const dy = cursor.y - windowDrag.cursor.y;
  const display = screen.getDisplayNearestPoint(cursor);
  const area = display.workArea;
  const bounds = windowDrag.bounds;
  const x = Math.min(Math.max(bounds.x + dx, area.x), area.x + area.width - bounds.width);
  const y = Math.min(Math.max(bounds.y + dy, area.y), area.y + area.height - bounds.height);
  mainWindow.setPosition(Math.round(x), Math.round(y), false);
  return true;
});
ipcMain.handle('window:drag-end', (event) => {
  assertTrackSender(event);
  windowDrag = null;
  saveWindowPosition();
});
ipcMain.handle('window:hide', () => mainWindow?.hide());
ipcMain.handle('app:quit', () => { quitting = true; app.quit(); });

ipcMain.handle('shell:open-external', async (_event, value) => {
  const url = new URL(value);
  const allowed = url.protocol === 'https:' && (
    url.hostname === 'youtube.com' ||
    url.hostname.endsWith('.youtube.com') ||
    url.hostname === 'youtu.be'
  );
  if (!allowed) throw new Error('Blocked external URL');
  await shell.openExternal(url.toString());
});

function assertTrackSender(event) {
  const expectedUrl = isDev
    ? new URL(process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173').href
    : pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href;
  if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame ||
      event.senderFrame.url.split('#')[0] !== expectedUrl) {
    throw new Error('Недопустимый источник IPC-запроса.');
  }
}

ipcMain.handle('search-track', async (_event, query) => {
  assertTrackSender(_event);
  return trackSearch.searchTrack(query);
});

ipcMain.handle('search-tracks', async (_event, query) => {
  assertTrackSender(_event);
  return trackSearch.searchTracks(query);
});

ipcMain.handle('resolve-track', async (_event, videoId) => {
  assertTrackSender(_event);
  return trackSearch.resolveTrack(videoId);
});
