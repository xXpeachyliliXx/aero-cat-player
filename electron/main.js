const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  protocol,
  screen,
} = require('electron');
const path = require('path');
const fs = require('fs');
const { Readable } = require('stream');

// Register privileged custom scheme for local Windows MP3 streaming + Range seeking
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'aero-file',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
      corsEnabled: true,
    },
  },
]);

const AUDIO_EXTENSIONS = new Set(['.mp3', '.flac', '.wav', '.ogg', '.m4a', '.aac']);
const MIME_BY_EXT = {
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

const COVER_FILENAMES = [
  'cover.jpg',
  'cover.jpeg',
  'cover.png',
  'folder.jpg',
  'folder.png',
  'front.jpg',
  'front.png',
  'album.jpg',
];

const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

let mainWindow = null;
let dragOffset = null;

function getPrefsPath() {
  return path.join(app.getPath('userData'), 'aero-cat-prefs.json');
}

function getRatingsPath() {
  return path.join(app.getPath('userData'), 'aero-cat-ratings.json');
}

function readPrefs() {
  try {
    const raw = fs.readFileSync(getPrefsPath(), 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function writePrefs(patch) {
  try {
    const next = { ...readPrefs(), ...patch };
    fs.mkdirSync(path.dirname(getPrefsPath()), { recursive: true });
    fs.writeFileSync(getPrefsPath(), JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // Ignore disk write errors
  }
}

function readRatings() {
  try {
    const raw = fs.readFileSync(getRatingsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeRatings(ratingsMap) {
  try {
    fs.mkdirSync(path.dirname(getRatingsPath()), { recursive: true });
    fs.writeFileSync(getRatingsPath(), JSON.stringify(ratingsMap || {}, null, 2), 'utf8');
  } catch {
    // Ignore disk write errors
  }
}

function encodeLocalUrl(absPath) {
  const b64 = Buffer.from(absPath, 'utf8').toString('base64url');
  const ext = path.extname(absPath) || '.mp3';
  return `aero-file://local/${b64}${ext}`;
}

function decodeLocalUrl(reqUrl) {
  const u = new URL(reqUrl);
  const seg = u.pathname.replace(/^\/+/, '');
  const dotIdx = seg.lastIndexOf('.');
  const b64 = dotIdx > 0 ? seg.slice(0, dotIdx) : seg;
  return Buffer.from(b64, 'base64url').toString('utf8');
}

// Serve local audio/images with full RFC 7233 HTTP 206 Partial Content byte-range support
// so Chromium's <audio> element can scrub & skip instantaneously anywhere in a song!
async function serveLocalFileWithRanges(request) {
  let targetPath;
  try {
    targetPath = decodeLocalUrl(request.url);
  } catch {
    return new Response('Bad URL', { status: 400 });
  }

  let stat;
  try {
    stat = await fs.promises.stat(targetPath);
    if (!stat.isFile()) {
      return new Response('Not Found', { status: 404 });
    }
  } catch {
    return new Response('Not Found', { status: 404 });
  }

  const total = stat.size;
  const ext = path.extname(targetPath).toLowerCase();
  const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';
  const rangeHeader = request.headers.get('range');

  const makeWebStream = (opts) => {
    const nodeStream = fs.createReadStream(targetPath, opts);
    if (request.signal) {
      request.signal.addEventListener(
        'abort',
        () => {
          nodeStream.destroy();
        },
        { once: true }
      );
    }
    return Readable.toWeb(nodeStream);
  };

  if (rangeHeader) {
    const match = /bytes=(\d*)-(\d*)/i.exec(rangeHeader);
    if (match) {
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;

      if (start >= total || start > end || start < 0) {
        return new Response(null, {
          status: 416,
          headers: {
            'Content-Range': `bytes */${total}`,
            'Accept-Ranges': 'bytes',
            'Access-Control-Allow-Origin': '*',
          },
        });
      }

      const chunkLength = end - start + 1;
      return new Response(makeWebStream({ start, end }), {
        status: 206,
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(chunkLength),
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length',
          'Cache-Control': 'no-cache',
        },
      });
    }
  }

  return new Response(makeWebStream({}), {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(total),
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length',
      'Cache-Control': 'no-cache',
    },
  });
}

async function scanDirectoryRecursive(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const rootName = path.basename(resolvedRoot) || resolvedRoot;
  const tracks = [];

  async function walk(currentDir, relSegments) {
    let entries;
    try {
      entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => naturalCollator.compare(a.name, b.name));

    let folderCoverUrl = null;
    const lowerMap = new Map(entries.map((e) => [e.name.toLowerCase(), e.name]));
    for (const candidate of COVER_FILENAMES) {
      if (lowerMap.has(candidate)) {
        folderCoverUrl = encodeLocalUrl(path.join(currentDir, lowerMap.get(candidate)));
        break;
      }
    }

    const subdirs = [];
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        subdirs.push({ fullPath, name: entry.name });
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (AUDIO_EXTENSIONS.has(ext)) {
          let sizeBytes = 0;
          try {
            const st = await fs.promises.stat(fullPath);
            sizeBytes = st.size;
          } catch {
            // ignore
          }
          const relPath = [rootName, ...relSegments, entry.name].join('/');
          tracks.push({
            relPath,
            fileName: entry.name,
            absPath: fullPath,
            url: encodeLocalUrl(fullPath),
            folderCoverUrl,
            sizeBytes,
          });
        }
      }
    }

    for (const sub of subdirs) {
      await walk(sub.fullPath, [...relSegments, sub.name]);
    }
  }

  let stat;
  try {
    stat = await fs.promises.stat(resolvedRoot);
  } catch {
    return { rootName, rootPath: resolvedRoot, tracks: [] };
  }

  if (stat.isFile()) {
    const parentDir = path.dirname(resolvedRoot);
    return scanDirectoryRecursive(parentDir);
  }

  await walk(resolvedRoot, []);
  return {
    rootName,
    rootPath: resolvedRoot,
    tracks,
  };
}

function createWindow() {
  const prefs = readPrefs();

  mainWindow = new BrowserWindow({
    width: 980,
    height: 560,
    frame: false,
    transparent: true,
    resizable: false,
    hasShadow: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: Boolean(prefs.alwaysOnTop),
    backgroundColor: '#00000000',
    icon: path.join(__dirname, '..', 'app', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'app', 'index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  protocol.handle('aero-file', serveLocalFileWithRanges);
  createWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});

ipcMain.on('set-ignore-mouse', (_event, ignore) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (ignore) {
    mainWindow.setIgnoreMouseEvents(true, { forward: true });
  } else {
    mainWindow.setIgnoreMouseEvents(false);
  }
});

ipcMain.on('window-drag-start', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const cursor = screen.getCursorScreenPoint();
  const [winX, winY] = mainWindow.getPosition();
  dragOffset = { dx: cursor.x - winX, dy: cursor.y - winY };
});

ipcMain.on('window-drag-move', () => {
  if (!mainWindow || mainWindow.isDestroyed() || !dragOffset) return;
  const cursor = screen.getCursorScreenPoint();
  mainWindow.setPosition(cursor.x - dragOffset.dx, cursor.y - dragOffset.dy);
});

ipcMain.on('window-drag-end', () => {
  dragOffset = null;
});

ipcMain.handle('window-minimize', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
});

ipcMain.handle('window-close', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
});

ipcMain.handle('window-toggle-pin', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const next = !mainWindow.isAlwaysOnTop();
  mainWindow.setAlwaysOnTop(next);
  writePrefs({ alwaysOnTop: next });
  return next;
});

ipcMain.handle('window-get-pin', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  return mainWindow.isAlwaysOnTop();
});

ipcMain.handle('open-folder-dialog', async () => {
  if (!mainWindow) return null;
  mainWindow.setIgnoreMouseEvents(false);
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose Music Folder (Subfolders Included Recursively)',
    properties: ['openDirectory'],
  });
  if (res.canceled || !res.filePaths.length) return null;
  const chosenDir = res.filePaths[0];
  writePrefs({ lastFolderPath: chosenDir });
  return scanDirectoryRecursive(chosenDir);
});

ipcMain.handle('scan-dropped-paths', async (_event, pathsList) => {
  if (!Array.isArray(pathsList) || !pathsList.length) return [];
  const results = [];
  for (const p of pathsList) {
    if (!p) continue;
    const scanned = await scanDirectoryRecursive(p);
    if (scanned.tracks.length > 0) {
      results.push(scanned);
    }
  }
  if (results.length > 0) {
    writePrefs({ lastFolderPath: results[0].rootPath });
  }
  return results;
});

ipcMain.handle('load-initial-library', async () => {
  const prefs = readPrefs();
  if (prefs.lastFolderPath && fs.existsSync(prefs.lastFolderPath)) {
    const saved = await scanDirectoryRecursive(prefs.lastFolderPath);
    if (saved.tracks.length > 0) {
      return { source: 'saved', folders: [saved] };
    }
  }
  const sampleDir = path.join(__dirname, '..', 'app', 'sample-music', 'Aero Sanctuary');
  if (fs.existsSync(sampleDir)) {
    const demo = await scanDirectoryRecursive(sampleDir);
    return { source: 'demo', folders: [demo] };
  }
  return { source: 'empty', folders: [] };
});

ipcMain.handle('read-id3-slice', async (_event, absPath, maxBytes = 262144) => {
  try {
    const fh = await fs.promises.open(absPath, 'r');
    try {
      const st = await fh.stat();
      const len = Math.min(st.size, maxBytes);
      const buf = Buffer.alloc(len);
      await fh.read(buf, 0, len, 0);
      return buf;
    } finally {
      await fh.close();
    }
  } catch {
    return null;
  }
});

// Persistent Ratings IPC
ipcMain.handle('load-ratings', async () => {
  return readRatings();
});

ipcMain.handle('save-ratings', async (_event, ratingsMap) => {
  writeRatings(ratingsMap);
  return true;
});
