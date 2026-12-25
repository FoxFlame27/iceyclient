const { app, BrowserWindow, ipcMain, dialog, shell, Menu, powerSaveBlocker } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const https = require('https');
const http = require('http');
const { spawn, execSync, execFileSync } = require('child_process');
const crypto = require('crypto');

let mainWindow = null;

// Every open launcher window gets the message. There is one window
// normally; "New Window" in the macOS Dock menu opens more, each a full
// launcher, so two games or two accounts can run side by side.
function broadcast(channel, payload) {
  for (const w of BrowserWindow.getAllWindows()) {
    if (w.isDestroyed()) continue;
    try { w.webContents.send(channel, payload); } catch (_) {}
  }
}

function appIconPath() {
  return process.platform === 'linux'
    ? path.join(__dirname, 'src', 'assets', 'iconlinux.png')
    : path.join(__dirname, 'src', 'assets', 'icon.png');
}

// A launcher window. The first one becomes mainWindow; the others are
// plain windows that close when closed.
function createWindow(onReady) {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    frame: false,
    transparent: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#080c18',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    },
    icon: appIconPath(),
    show: false
  });

  win.loadFile(path.join(__dirname, 'src', 'index.html'));

  win.once('ready-to-show', () => {
    if (onReady) onReady();
    win.show();
  });

  // On macOS the main window hides instead of closing so dock
  // re-activation works; extra windows simply close.
  win.on('close', (e) => {
    if (process.platform === 'darwin' && !app.isQuitting && win === mainWindow) {
      e.preventDefault();
      win.hide();
    }
  });

  win.on('closed', () => {
    if (win !== mainWindow) return;
    mainWindow = null;
    for (const [id, entry] of mcProcesses.entries()) {
      try { entry.proc.kill(); } catch (_) {}
      mcProcesses.delete(id);
    }
  });
  return win;
}
// Map of active MC processes, keyed by a unique launch id. Multiple instances
// (one per account/installation) can coexist — launching a new one doesn't
// terminate the previous.
const mcProcesses = new Map();
let mcLaunchCounter = 0;
let _installFabricLoader = null; // set once IPC handlers are registered

// ── Icey Client network backend ────────────────────────
// Cloudflare Worker that hosts cape PNGs + presence heartbeats so
// other Icey Client users see each other's capes and online badges.
// See backend/README.md for deploy steps. Override with the
// ICEY_NETWORK_BASE_URL env var when developing against a local
// wrangler dev server (e.g. http://localhost:8787).
const ICEY_NETWORK_BASE_URL =
  process.env.ICEY_NETWORK_BASE_URL ||
  'http://138.199.163.183:8787';

// In-memory presence heartbeat. Started when MC launches with a
// signed-in account, stopped when the last MC process exits.
let presenceHeartbeatTimer = null;
const presenceActiveUuids = new Set();

// ── Icey network: helpers (module-scope so launchMinecraft can
//    reach them — earlier they lived inside app.whenReady() which
//    caused "startPresenceHeartbeat is not defined" at launch). ─
async function pingPresence(uuid) {
  try {
    const url = `${ICEY_NETWORK_BASE_URL}/presence/${encodeURIComponent(uuid)}`;
    await fetch(url, { method: 'POST', signal: AbortSignal.timeout(8000) });
  } catch (e) {
    log('warn', 'presence ping failed for ' + uuid + ': ' + e.message);
  }
}
// "Using Icey Client right now" on iceymc.com: a hello every 20 seconds
// while the launcher is open, and at once when a game starts or ends,
// under a random id made up for this run. The account's uuid goes along
// only so that the service does not count this launcher twice (it already
// sees that uuid through friends).
const usingId = crypto.randomBytes(16).toString('hex');
function usingHello(route) {
  try {
    if (readSettings().iceyNetworkPresence === false) return;
    let uuid = '';
    try { const a = readAuth(); if (a && a.type !== 'offline' && a.uuid) uuid = String(a.uuid); } catch (_) {}
    fetch(SOCIAL_BASE + route, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: usingId, uuid, inGame: mcProcesses.size > 0 }),
      signal: AbortSignal.timeout(8000),
    }).catch(() => {});
  } catch (_) {}
}
function startPresenceHeartbeat(uuid) {
  try {
    const settings = readSettings();
    if (settings.iceyNetworkPresence === false) return;
  } catch (_) {}
  presenceActiveUuids.add(uuid);
  pingPresence(uuid);
  if (presenceHeartbeatTimer) return;
  presenceHeartbeatTimer = setInterval(() => {
    for (const u of presenceActiveUuids) pingPresence(u);
  }, 25_000);                        // forgotten after 90 s: one or two may get lost
}
function stopPresenceHeartbeat(uuid) {
  if (uuid) presenceActiveUuids.delete(uuid);
  if (presenceActiveUuids.size === 0 && presenceHeartbeatTimer) {
    clearInterval(presenceHeartbeatTimer);
    presenceHeartbeatTimer = null;
  }
}
function _stopPresenceUnlessPlaying(uuid) {
  if (![...mcProcesses.values()].some(e => e.uuid === uuid)) stopPresenceHeartbeat(uuid);
}
async function uploadCapeToNetwork(uuid, buf) {
  try {
    if (!uuid || !buf || !buf.length) return false;
    const settings = readSettings();
    if (settings.iceyNetworkCapeShare === false) return false;
    const url = `${ICEY_NETWORK_BASE_URL}/capes/${encodeURIComponent(uuid)}`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: { 'content-type': 'image/png' },
      body: buf,
    });
    if (!res.ok) log('warn', `cape network upload returned ${res.status}`);
    else log('info', `cape uploaded to Icey network for ${uuid}`);
    return res.ok;
  } catch (e) {
    log('warn', 'cape network upload failed: ' + e.message);
    return false;
  }
}

// ── Paths ──────────────────────────────────────────────
function getDataDir() {
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'IceyClient');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'IceyClient');
  }
  return path.join(os.homedir(), '.iceyclient');
}

const DATA_DIR = getDataDir();
const INSTALLATIONS_FILE = path.join(DATA_DIR, 'installations.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const LOGS_DIR = path.join(DATA_DIR, 'logs');
const CACHE_DIR = path.join(DATA_DIR, 'cache');
const INSTALLATIONS_DIR = path.join(DATA_DIR, 'installations');
const DELETED_FILE = path.join(DATA_DIR, 'deleted-installations.json');

function readDeletedIds() {
  try {
    if (fs.existsSync(DELETED_FILE)) {
      const data = JSON.parse(fs.readFileSync(DELETED_FILE, 'utf-8'));
      if (Array.isArray(data)) return new Set(data);
    }
  } catch (_) {}
  return new Set();
}

function addDeletedId(id) {
  const deleted = readDeletedIds();
  deleted.add(id);
  writeJsonAtomic(DELETED_FILE, [...deleted]);
}

function ensureDirs() {
  [DATA_DIR, LOGS_DIR, CACHE_DIR, INSTALLATIONS_DIR].forEach(d => {
    fs.mkdirSync(d, { recursive: true });
  });
}

// ── Logger ─────────────────────────────────────────────
const LOG_FILE = path.join(LOGS_DIR, 'latest.log');

function log(level, message) {
  const timestamp = new Date().toISOString();
  const line = `[${timestamp}] [${level.toUpperCase()}] ${message}\n`;
  try {
    fs.appendFileSync(LOG_FILE, line);
  } catch (_) { /* ignore */ }
}

// ── Atomic JSON write ──────────────────────────────────
function writeJsonAtomic(filePath, data) {
  const tmp = filePath + '.tmp';
  const json = JSON.stringify(data, null, 2);
  fs.writeFileSync(tmp, json, 'utf-8');
  try {
    fs.renameSync(tmp, filePath);
  } catch (_) {
    // Windows refuses to rename over a file another program has open
    // (antivirus, the game reading its config): write it in place instead.
    fs.writeFileSync(filePath, json, 'utf-8');
    try { fs.unlinkSync(tmp); } catch (_e) { /* */ }
  }
  _mirrorToBackup(filePath);
  if (_cloud && (filePath === INSTALLATIONS_FILE || filePath === SETTINGS_FILE)) _cloud.touch();
}
let _cloud = null;       // syncing with the player's other computers, made once the app is ready (cloud-sync.js)

// ── Safety net for the launcher's small state files ─────────────────
// The whole data folder has been wiped on this machine during an app
// update (by something outside the launcher — we never delete it). Keep
// a second copy of the three files that hurt most to lose — login,
// installation list, settings — outside DATA_DIR, and put them back at
// startup if DATA_DIR turns up empty. Mods/Java are re-fetched by the
// launcher anyway; worlds can't be mirrored cheaply.
// Hidden folder directly in the home directory: it survives "uninstall"
// commands that rm -rf everything named Icey* under Application Support
// or Preferences (which is exactly what wiped the user's data twice).
const BACKUP_DIR = path.join(os.homedir(), '.iceyclient-state');
const BACKED_UP_FILES = new Set(['auth.json', 'installations.json', 'settings.json']);

function _mirrorToBackup(filePath) {
  try {
    const name = path.basename(filePath);
    if (!BACKED_UP_FILES.has(name) || path.dirname(filePath) !== DATA_DIR) return;
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    fs.copyFileSync(filePath, path.join(BACKUP_DIR, name));
  } catch (_) {}
}

function _restoreFromBackupIfWiped() {
  const restored = [];
  try {
    for (const name of BACKED_UP_FILES) {
      const dst = path.join(DATA_DIR, name);
      const src = path.join(BACKUP_DIR, name);
      if (fs.existsSync(dst) || !fs.existsSync(src)) continue;
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.copyFileSync(src, dst);
      restored.push(name);
    }
  } catch (_) {}
  return restored;
}

// ── Per-installation game directory (isolated mods/config/saves) ───
function getInstallGameDir(installationId) {
  return path.join(INSTALLATIONS_DIR, installationId, 'game');
}

// ── Installations ──────────────────────────────────────
function getDefaultMcDir() {
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA || '', '.minecraft');
  } else if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'minecraft');
  }
  return path.join(os.homedir(), '.minecraft');
}

function readIceyInstallations() {
  try {
    if (fs.existsSync(INSTALLATIONS_FILE)) {
      const data = JSON.parse(fs.readFileSync(INSTALLATIONS_FILE, 'utf-8'));
      if (Array.isArray(data)) return data;
    }
  } catch (e) {
    log('warn', 'Corrupt installations.json, resetting: ' + e.message);
  }
  return [];
}

// Minecraft versions whose files Icey put into .minecraft/versions itself.
// A Fabric installation needs the plain game as its base; those files are
// not an installation of the official launcher and must not be listed as one.
const OWN_VERSIONS_FILE = path.join(DATA_DIR, 'own-versions.json');
let _ownVersions = null;
function ownVersions() {
  if (!_ownVersions) {
    let list = [];
    try { list = JSON.parse(fs.readFileSync(OWN_VERSIONS_FILE, 'utf-8')); } catch (_) {}
    _ownVersions = new Set(Array.isArray(list) ? list : []);
  }
  return _ownVersions;
}
function addOwnVersions(versions) {
  const own = ownVersions(), before = own.size;
  for (const v of versions) if (v) own.add(v);
  if (own.size === before) return;
  try { writeJsonAtomic(OWN_VERSIONS_FILE, [...own]); } catch (e) { log('warn', 'own-versions: ' + e.message); }
}
// Before a download: the first file of a version that is not there yet.
function _noteOwnVersion(dest) {
  const parts = path.relative(path.join(getDefaultMcDir(), 'versions'), path.resolve(String(dest || ''))).split(path.sep);
  if (parts.length !== 2 || !/^\d+\.\d+(\.\d+)?$/.test(parts[0])) return;
  if (!fs.existsSync(path.join(getDefaultMcDir(), 'versions', parts[0], parts[0] + '.json'))) addOwnVersions([parts[0]]);
}
// Something of the player's is in it: played, or mods or worlds added.
function _installationUsed(inst) {
  if (inst.image) return true;
  const game = path.join(INSTALLATIONS_DIR, inst.id, 'game');
  if (fs.existsSync(path.join(game, 'options.txt'))) return true;
  return ['mods', 'saves', 'resourcepacks', 'shaderpacks'].some(d => {
    try { return fs.readdirSync(path.join(game, d)).length > 0; } catch (_) { return false; }
  });
}

function readInstallations() {
  let iceyInstalls;
  try {
    iceyInstalls = readIceyInstallations();
  } catch (e) {
    log('error', 'readIceyInstallations failed: ' + e.message);
    iceyInstalls = [];
  }
  const deletedIds = readDeletedIds();
  iceyInstalls = iceyInstalls.filter(i => !deletedIds.has(i.id));
  // Also covers installations made before this was written down.
  addOwnVersions(iceyInstalls.filter(i => !i.fromMcLauncher).map(i => i.version));
  // Those that were listed by mistake go, unless they have been used since.
  iceyInstalls = iceyInstalls.filter(i => !i.fromMcLauncher || !ownVersions().has(i.version) || _installationUsed(i));
  const knownIds = new Set(iceyInstalls.map(i => i.id));

  // Scan real .minecraft/versions/ for MC launcher installations
  try {
    const mcDir = getDefaultMcDir();
    const versionsDir = path.join(mcDir, 'versions');
    log('info', 'Scanning for installations in: ' + versionsDir);
    if (fs.existsSync(versionsDir)) {
      const dirNames = fs.readdirSync(versionsDir);
      log('info', 'Found version dirs: ' + dirNames.join(', '));
      for (const versionId of dirNames) {
        if (versionId.startsWith('fabric-loader')) continue;
        // Releases only. The official launcher keeps every snapshot,
        // pre-release and release candidate it ever ran ("26.1-pre-2",
        // "26.2-snapshot-2"), and each of them used to turn up here as an
        // installation of its own.
        if (!/^\d+\.\d+(\.\d+)?$/.test(versionId)) continue;
        if (knownIds.has(versionId)) continue;
        if (deletedIds.has(versionId) || ownVersions().has(versionId)) continue;

        const vDir = path.join(versionsDir, versionId);
        try {
          const stat = fs.statSync(vDir);
          if (!stat.isDirectory()) continue;
        } catch (_) { continue; }

        const jsonPath = path.join(vDir, versionId + '.json');
        if (!fs.existsSync(jsonPath)) continue;

        let hasFabric = false;
        try {
          hasFabric = dirNames.some(v => v.startsWith('fabric-loader') && v.endsWith(versionId));
        } catch (_) { /* */ }

        iceyInstalls.push({
          id: versionId,
          name: versionId,
          version: versionId,
          platform: hasFabric ? 'fabric' : 'vanilla',
          fabricActive: hasFabric,
          selected: false,
          image: null,
          createdAt: 0,
          fromMcLauncher: true
        });
        knownIds.add(versionId);
      }
    }
  } catch (e) {
    log('warn', 'Failed to scan .minecraft/versions: ' + e.message);
  }

  // Auto-select first installation if none selected
  if (iceyInstalls.length > 0 && !iceyInstalls.some(i => i.selected)) {
    iceyInstalls[0].selected = true;
  }

  return iceyInstalls;
}

function writeInstallations(data) {
  // Save all installations (including auto-detected ones that the user has interacted with)
  writeJsonAtomic(INSTALLATIONS_FILE, data);
  try { if (mainWindow) broadcast('mc-event', { type: 'installations-changed' }); } catch (_) {}
}

// ── Settings ───────────────────────────────────────────
const FIRST_RUN_LOOK = {
  layoutTheme: 'liquid',                              // launcher layout
  launcherBackground: 'panorama',                     // panoramas behind the launcher
  selectedPanorama: 'Amplified Terrain Panorama.zip', // title screen panorama in game
  titleMenu: 'icey',                                  // Icey main menu in game
  hudMenuStyle: 'cards', hudMenuGridDefault: true     // Y menu as cards
};
function getDefaultSettings() {
  return {
    theme: 'dark',
    accentColor: '#5bc8f5',
    homeBackgroundOpacity: 80,
    showSessionTimer: true,
    javaPath: '',
    allocatedRam: 4096,
    jvmArgs: '',
    closeLauncherOnStart: false,
    username: 'Player',
    language: 'en',
    uiSounds: true,
    volume: 60,
    uuid: crypto.randomUUID(),
    // Icey network — community features. Both default on.
    iceyNetworkCapeShare: true,        // PUT cape to backend after upload
    iceyNetworkPresence: true,         // POST presence heartbeat while MC is running
    iceyNetworkShowBadges: true        // (read by mod) draw Icey badge next to other players
  };
}

function readSettings() {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const data = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        const defaults = getDefaultSettings();
        return { ...defaults, ...data };
      }
    }
  } catch (e) {
    log('warn', 'Corrupt settings.json, resetting: ' + e.message);
    if (mainWindow) {
      broadcast('mc-event', { type: 'toast', level: 'error', message: 'settings.json was corrupt and has been reset.' });
    }
  }
  // A fresh install starts with the look below. It is written only when
  // there is no settings file yet, so nobody who already uses the launcher
  // has their look changed by an update. All of it can be changed in the
  // setup or in Settings.
  const defaults = { ...getDefaultSettings(), ...FIRST_RUN_LOOK };
  writeJsonAtomic(SETTINGS_FILE, defaults);
  return defaults;
}

function writeSettings(data) {
  writeJsonAtomic(SETTINGS_FILE, data);
}

// ── Download helper ────────────────────────────────────
function downloadFile(url, dest, onProgress) {
  _noteOwnVersion(dest);
  return new Promise((resolve, reject) => {
    const doRequest = (requestUrl, redirectCount) => {
      if (redirectCount > 5) {
        return reject(new Error('Too many redirects'));
      }
      const proto = requestUrl.startsWith('https') ? https : http;
      const req = proto.get(requestUrl, { headers: { 'User-Agent': 'IceyClient/1.0.0' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return doRequest(res.headers.location, redirectCount + 1);
        }
        if (res.statusCode !== 200) {
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        const totalBytes = parseInt(res.headers['content-length'] || '0', 10);
        let downloadedBytes = 0;
        const dir = path.dirname(dest);
        fs.mkdirSync(dir, { recursive: true });
        const tmpDest = dest + '.tmp';
        const file = fs.createWriteStream(tmpDest);
        res.on('data', (chunk) => {
          downloadedBytes += chunk.length;
          file.write(chunk);
          if (onProgress && totalBytes > 0) onProgress(Math.round((downloadedBytes / totalBytes) * 100));
          if (mainWindow && totalBytes > 0) {
            broadcast('download-progress', {
              downloaded: downloadedBytes,
              total: totalBytes,
              percent: Math.round((downloadedBytes / totalBytes) * 100)
            });
          }
        });
        res.on('end', () => {
          file.end(() => {
            try {
              fs.renameSync(tmpDest, dest);
              resolve(dest);
            } catch (e) {
              reject(e);
            }
          });
        });
        res.on('error', (e) => {
          file.destroy();
          try { fs.unlinkSync(tmpDest); } catch (_) { /* */ }
          reject(e);
        });
      });
      req.on('error', reject);
      req.setTimeout(30000, () => {
        req.destroy();
        reject(new Error('Download timed out'));
      });
    };
    doRequest(url, 0);
  });
}

// ── Natives helper: pick the correct classifier for this platform+arch ──
function getNativesClassifier() {
  const arch = process.arch; // 'x64', 'arm64', etc.
  if (process.platform === 'win32') return 'natives-windows';
  if (process.platform === 'darwin') return arch === 'arm64' ? 'natives-macos-arm64' : 'natives-macos';
  if (process.platform === 'linux') return arch === 'arm64' ? 'natives-linux-arm64' : 'natives-linux';
  return 'natives-linux';
}

// Extract native .so/.dll/.dylib files from a JAR (zip) into nativesDir
function extractNatives(jarPath, nativesDir) {
  const zlib = require('zlib');
  const buf = fs.readFileSync(jarPath);
  fs.mkdirSync(nativesDir, { recursive: true });
  // Simple ZIP reader — JARs are ZIP files
  let offset = 0;
  while (offset < buf.length - 4) {
    // Local file header signature = 0x04034b50
    if (buf.readUInt32LE(offset) !== 0x04034b50) break;
    const compMethod = buf.readUInt16LE(offset + 8);
    const compSize = buf.readUInt32LE(offset + 18);
    const uncompSize = buf.readUInt32LE(offset + 22);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const fileName = buf.toString('utf8', offset + 30, offset + 30 + nameLen);
    const dataStart = offset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + compSize;

    // Only extract native libraries, skip META-INF and directories
    if (!fileName.endsWith('/') && !fileName.startsWith('META-INF') &&
        (fileName.endsWith('.so') || fileName.endsWith('.dll') || fileName.endsWith('.dylib') || fileName.endsWith('.jnilib'))) {
      const baseName = path.basename(fileName);
      const destFile = path.join(nativesDir, baseName);
      if (!fs.existsSync(destFile)) {
        let data;
        if (compMethod === 0) {
          data = buf.slice(dataStart, dataEnd);
        } else if (compMethod === 8) {
          data = zlib.inflateRawSync(buf.slice(dataStart, dataEnd));
        }
        if (data) {
          fs.writeFileSync(destFile, data);
          log('info', 'Extracted native: ' + baseName);
        }
      }
    }
    offset = dataEnd;
  }
}

// Download and extract natives for a library into nativesDir
async function downloadAndExtractNatives(lib, libDir, nativesDir) {
  const classifier = getNativesClassifier();
  // Try classifiers object first
  const classifiers = lib.downloads?.classifiers;
  if (classifiers) {
    // Try exact classifier, then fallback variants
    const variants = [classifier];
    if (classifier === 'natives-linux-arm64') variants.push('natives-linux-aarch64');
    if (classifier === 'natives-macos-arm64') variants.push('natives-osx-arm64', 'natives-macos');
    if (classifier === 'natives-macos') variants.push('natives-osx');
    if (classifier === 'natives-linux') variants.push('natives-linux');

    for (const variant of variants) {
      const native = classifiers[variant];
      if (native?.url && native?.path) {
        const destPath = path.join(libDir, native.path);
        if (!fs.existsSync(destPath)) {
          try {
            await downloadFile(native.url, destPath);
          } catch (e) {
            log('warn', 'Failed to download native: ' + native.path + ' - ' + e.message);
            continue;
          }
        }
        extractNatives(destPath, nativesDir);
        return;
      }
    }
  }
  // Try natives map (older format): e.g. lib.natives = { linux: "natives-linux" }
  if (lib.natives) {
    const osKey = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'osx' : 'linux';
    const nativeClassifier = lib.natives[osKey] && lib.natives[osKey].replace('${arch}', process.arch === 'ia32' ? '32' : '64');
    if (nativeClassifier && classifiers?.[nativeClassifier]) {
      const native = classifiers[nativeClassifier];
      if (native?.url && native?.path) {
        const destPath = path.join(libDir, native.path);
        if (!fs.existsSync(destPath)) {
          try { await downloadFile(native.url, destPath); } catch (e) {
            log('warn', 'Failed to download native (legacy): ' + native.path);
          }
        }
        extractNatives(destPath, nativesDir);
      }
    }
  }
}

// ── Java detection ─────────────────────────────────────
function autoDetectJava() {
  try {
    if (process.platform === 'win32') {
      const commonPaths = [
        path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Java'),
        path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Java'),
        path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Eclipse Adoptium'),
        path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Microsoft'),
      ];
      // Try 'where java' first
      try {
        const result = execSync('where java', { encoding: 'utf-8', timeout: 5000 }).trim().split('\n')[0].trim();
        if (result && fs.existsSync(result)) return result;
      } catch (_) { /* */ }
      // Search common paths
      for (const base of commonPaths) {
        if (fs.existsSync(base)) {
          const dirs = fs.readdirSync(base).sort().reverse();
          for (const dir of dirs) {
            const javaBin = path.join(base, dir, 'bin', 'java.exe');
            if (fs.existsSync(javaBin)) return javaBin;
          }
        }
      }
    } else {
      try {
        const result = execSync('which java', { encoding: 'utf-8', timeout: 5000 }).trim();
        if (result && fs.existsSync(result)) return result;
      } catch (_) { /* */ }
      // Check common macOS/Linux paths
      const paths = ['/usr/bin/java', '/usr/local/bin/java', '/opt/homebrew/bin/java'];
      for (const p of paths) {
        if (fs.existsSync(p)) return p;
      }
    }
  } catch (e) {
    log('error', 'Java auto-detect failed: ' + e.message);
  }
  return '';
}

// ── Minecraft launch (direct Java, uses existing .minecraft) ─────
// ── Prism Launcher file detection for Linux arm64 ──
function getPrismDataDir() {
  // Flatpak path (most common on Asahi/Fedora)
  const flatpakDir = path.join(os.homedir(), '.var/app/org.prismlauncher.PrismLauncher/data/PrismLauncher');
  if (fs.existsSync(flatpakDir)) return flatpakDir;
  // Standard paths
  const xdgData = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local/share');
  const standardDir = path.join(xdgData, 'PrismLauncher');
  if (fs.existsSync(standardDir)) return standardDir;
  return null;
}

function findPrismJava() {
  const prismDir = getPrismDataDir();
  if (!prismDir) return null;
  // Check known Java paths inside Prism's data
  const candidates = [
    path.join(prismDir, 'java', 'java-runtime-delta', 'bin', 'java'),
    path.join(prismDir, 'java', 'java-runtime-gamma', 'bin', 'java'),
    path.join(prismDir, 'java', 'java-runtime-beta', 'bin', 'java'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  // Search any java dir
  const javaDir = path.join(prismDir, 'java');
  if (fs.existsSync(javaDir)) {
    try {
      for (const entry of fs.readdirSync(javaDir)) {
        const javaBin = path.join(javaDir, entry, 'bin', 'java');
        if (fs.existsSync(javaBin)) return javaBin;
      }
    } catch (_) {}
  }
  return null;
}

function findPrismLibraries(version) {
  const prismDir = getPrismDataDir();
  if (!prismDir) return null;
  const libDir = path.join(prismDir, 'libraries');
  if (fs.existsSync(libDir)) return libDir;
  return null;
}

function findPrismNatives(version) {
  const prismDir = getPrismDataDir();
  if (!prismDir) return null;
  // Prism stores natives per-instance
  const instancesDir = path.join(prismDir, 'instances');
  if (!fs.existsSync(instancesDir)) return null;
  try {
    for (const inst of fs.readdirSync(instancesDir)) {
      // Match instance name to version (e.g. "1.21.11" or contains the version)
      if (inst === version || inst.includes(version)) {
        const nativesDir = path.join(instancesDir, inst, 'natives');
        if (fs.existsSync(nativesDir)) return nativesDir;
      }
    }
  } catch (_) {}
  return null;
}

// Locate the installed fabric-loader profile for this MC version and
// collect its libraries (downloading any that are missing). Returns the
// values launchMinecraft needs; falls back to vanilla when no loader dir exists.
async function _loadFabricProfile(mcDir, version, libDir) {
  let versionId = version;
  let mainClass = 'net.minecraft.client.main.Main';
  let extraJvmArgs = [];
  let fabricLibs = [];
      // Find fabric version directory
      const versionsDir = path.join(mcDir, 'versions');
      if (fs.existsSync(versionsDir)) {
        // Match `fabric-loader-<loader>-<version>` exactly on the trailing
        // version. `includes` would false-match shorter versions inside
        // longer ones — e.g. version "1.21.1" finding "...-1.21.11", which
        // pairs the wrong intermediary with the client jar and crashes
        // TinyRemapper with "Unfixable conflicts" during deobfuscation.
        const loaderVerOf = (d) => d.slice('fabric-loader-'.length, d.length - version.length - 1);
        // Newest loader first (several may exist after an in-place upgrade).
        const fabricDirs = fs.readdirSync(versionsDir)
          .filter(d => d.startsWith('fabric-loader') && d.endsWith('-' + version))
          .sort((a, b) => _compareVersions(_parseVersion(loaderVerOf(b)), _parseVersion(loaderVerOf(a))));
        if (fabricDirs.length === 0) {
          log('warn', 'No fabric-loader dir for MC ' + version + ' — install Fabric for this version (or recreate the installation)');
          if (mainWindow) broadcast('mc-event', { type: 'console-log', message: 'No Fabric loader installed for ' + version + ' — launching vanilla', level: 'warn' });
        }
        if (fabricDirs.length > 0) {
          versionId = fabricDirs[0];
          const fabricJsonPath = path.join(versionsDir, fabricDirs[0], fabricDirs[0] + '.json');
          if (fs.existsSync(fabricJsonPath)) {
            try {
              const fabricJson = JSON.parse(fs.readFileSync(fabricJsonPath, 'utf-8'));
              if (fabricJson.mainClass) mainClass = fabricJson.mainClass;
              if (fabricJson.arguments?.jvm) {
                extraJvmArgs = fabricJson.arguments.jvm.filter(a => typeof a === 'string');
              }
              if (fabricJson.libraries) {
                const defaultLibDir = path.join(mcDir, 'libraries');
                for (const lib of fabricJson.libraries) {
                  // Legacy Fabric lists its own LWJGL 2.9.4. The game keeps
                  // Mojang's (jar and native files from the same build);
                  // mixing the two crashes at the first native call.
                  if (lib.name && /^org\.lwjgl\.lwjgl:/.test(lib.name)) continue;
                  if (lib.name) {
                    const parts = lib.name.split(':');
                    if (parts.length >= 3) {
                      const gp = parts[0].replace(/\./g, path.sep);
                      const jarName = `${parts[1]}-${parts[2]}.jar`;
                      // Check both Prism libs and default .minecraft libs
                      const candidates = [
                        path.join(libDir, gp, parts[1], parts[2], jarName),
                        path.join(defaultLibDir, gp, parts[1], parts[2], jarName)
                      ];
                      // Also try downloading if missing
                      let found = false;
                      for (const jarPath of candidates) {
                        if (fs.existsSync(jarPath)) { fabricLibs.push(jarPath); found = true; break; }
                      }
                      if (!found && lib.url) {
                        // Download from Fabric maven
                        const mavenPath = gp.replace(/\\/g, '/') + '/' + parts[1] + '/' + parts[2] + '/' + jarName;
                        const dlUrl = lib.url + mavenPath;
                        const destPath = path.join(defaultLibDir, gp, parts[1], parts[2], jarName);
                        try {
                          await downloadFile(dlUrl, destPath);
                          fabricLibs.push(destPath);
                          found = true;
                        } catch (e) {
                          log('warn', 'Failed to download fabric lib: ' + lib.name);
                        }
                      }
                      if (!found) log('warn', 'Fabric lib not found: ' + lib.name);
                    }
                  }
                }
              }
            } catch (e) {
              log('error', 'Failed to parse fabric json: ' + e.message);
            }
          }
        }
      }
  return { versionId, mainClass, extraJvmArgs, fabricLibs };
}

// Add fabric libraries to the classpath, replacing vanilla duplicates
// (e.g. asm-9.6 vs asm-9.9).
function _mergeFabricLibsIntoClasspath(cpParts, fabricLibs) {
    for (const fp of fabricLibs) {
      if (cpParts.includes(fp)) continue;
      // Extract artifact name from path (e.g. "asm" from ".../asm/9.9/asm-9.9.jar")
      const fpParts = fp.replace(/\\/g, '/').split('/');
      const fpJarName = fpParts[fpParts.length - 1]; // e.g. "asm-9.9.jar"
      const fpArtifact = fpJarName.replace(/-[\d].*$/, ''); // e.g. "asm"
      // Remove any vanilla version of the same artifact
      const toRemove = [];
      for (let i = 0; i < cpParts.length; i++) {
        const cpJar = cpParts[i].replace(/\\/g, '/').split('/').pop();
        const cpArtifact = cpJar.replace(/-[\d].*$/, '');
        if (cpArtifact === fpArtifact && cpJar !== fpJarName) {
          toRemove.push(i);
        }
      }
      for (let i = toRemove.length - 1; i >= 0; i--) {
        cpParts.splice(toRemove[i], 1);
      }
      cpParts.push(fp);
    }
}

function launchMinecraft(installationId, opts = {}) {
  return new Promise(async (resolve, reject) => {
    try {
    log('info', '[LAUNCH] Starting launch for: ' + installationId);
    log('info', '[LAUNCH] Platform: ' + process.platform + ' Arch: ' + process.arch);

    const installations = readInstallations();
    const installation = installations.find(i => i.id === installationId);
    if (!installation) return reject(new Error('Installation not found'));
    log('info', '[LAUNCH] Installation found: ' + installation.version + ' (' + installation.platform + ')');

    const settings = readSettings();

    // On Linux arm64: use Prism Launcher's Java and libraries if available
    let javaPath = settings.javaPath;
    log('info', '[LAUNCH] Settings javaPath: ' + (javaPath || 'not set'));

    if (!javaPath && process.platform === 'linux' && process.arch === 'arm64') {
      log('info', '[LAUNCH] Checking for Prism Java...');
      const prismDir = getPrismDataDir();
      log('info', '[LAUNCH] Prism data dir: ' + (prismDir || 'NOT FOUND'));
      const prismJava = findPrismJava();
      if (prismJava) {
        javaPath = prismJava;
        log('info', '[LAUNCH] Using Prism Java: ' + javaPath);
        if (mainWindow) broadcast('mc-event', { type: 'console-log', message: 'Using Prism Java: ' + javaPath, level: 'info' });
      } else {
        log('warn', '[LAUNCH] Prism Java NOT found');
      }
    }
    if (!javaPath) javaPath = autoDetectJava();
    // None on this computer: the version gate below downloads one.
    log('info', '[LAUNCH] Final Java path: ' + (javaPath || 'none yet'));
    if (mainWindow) broadcast('mc-event', { type: 'console-log', message: 'Java: ' + (javaPath || 'none found, downloading one'), level: 'info' });

    // Shared .minecraft for libraries/assets/versions
    const mcDir = getDefaultMcDir();
    const version = installation.version;
    log('info', '[LAUNCH] MC dir: ' + mcDir + ', version: ' + version);

    // On arm64 Linux: prefer Prism's library dir (has arm64 LWJGL natives)
    const prismLibDir = (process.platform === 'linux' && process.arch === 'arm64') ? findPrismLibraries(version) : null;
    const libDir = prismLibDir || path.join(mcDir, 'libraries');
    log('info', '[LAUNCH] Library dir: ' + libDir + (prismLibDir ? ' (from Prism)' : ' (default)'));
    if (mainWindow) broadcast('mc-event', { type: 'console-log', message: 'Libraries: ' + libDir, level: 'info' });
    const assetsDir = path.join(mcDir, 'assets');

    // Per-installation game directory for isolated mods/config/saves
    const installGameDir = path.join(INSTALLATIONS_DIR, installation.id, 'game');
    fs.mkdirSync(installGameDir, { recursive: true });

    // Determine which version JSON to read (fabric or vanilla)
    let versionId = version;
    let mainClass = 'net.minecraft.client.main.Main';
    let extraJvmArgs = [];
    let fabricLibs = [];

    if (installation.platform === 'fabric') {
      const fp = await _loadFabricProfile(mcDir, version, libDir);
      versionId = fp.versionId; mainClass = fp.mainClass; extraJvmArgs = fp.extraJvmArgs; fabricLibs = fp.fabricLibs;
    }

    // Read the vanilla version JSON for the library list
    const versionJsonPath = path.join(mcDir, 'versions', version, version + '.json');
    if (!fs.existsSync(versionJsonPath)) {
      return reject(new Error('VERSION_NOT_FOUND'));
    }

    let versionJson;
    try {
      versionJson = JSON.parse(fs.readFileSync(versionJsonPath, 'utf-8'));
    } catch (e) {
      return reject(new Error('Failed to parse version JSON: ' + e.message));
    }

    // Java major required by this MC version (21 for 1.21.x, 25 for 26.x).
    // Swap in / download a suitable runtime when the detected one is too old.
    // Minecraft up to 1.12.2 draws through LWJGL 2. That library needs
    // exactly Java 8, has no Apple-chip build (so the Intel Java runs it
    // through Rosetta), and must not get -XstartOnFirstThread.
    const legacyLwjgl = _usesLwjgl2(versionJson);
    // 1.13 to 1.18.2 have no Apple-chip libraries either.
    const intelOnly = !legacyLwjgl && _needsIntelJava(versionJson);
    try {
      // Version files without the entry: only a computer with no working
      // Java needs an answer, and 21 is what most versions run on.
      const requiredJava = versionJson.javaVersion?.majorVersion || (javaPath && _javaMajorOf(javaPath) ? 0 : 21);
      if (legacyLwjgl) javaPath = await _ensureLegacyJava();
      else if (intelOnly) javaPath = await _ensureIntelJava(versionJson.javaVersion?.majorVersion || 8);
      else javaPath = await ensureJavaForVersion(javaPath, requiredJava);
      log('info', '[LAUNCH] Java after version gate: ' + javaPath);
    } catch (e) {
      log('error', '[LAUNCH] ' + e.message);
      return reject(e);
    }

    // Build classpath from version JSON (exact versions only — no conflicts)
    const sep = process.platform === 'win32' ? ';' : ':';
    const cpParts = [];

    const isArm64 = process.arch === 'arm64';
    const wrongNativesRe = isArm64 ? /natives-linux(?!-arm64|-aarch64)/ : /natives-linux-(arm64|aarch64)/;
    const arm64NativesToDownload = []; // collect LWJGL libs that need arm64 replacement

    for (const lib of (versionJson.libraries || [])) {
      // Check OS rules
      if (lib.rules) {
        let allowed = false;
        for (const rule of lib.rules) {
          if (rule.action === 'allow') {
            if (!rule.os) allowed = true;
            else if (rule.os.name === 'windows' && process.platform === 'win32') allowed = true;
            else if (rule.os.name === 'osx' && process.platform === 'darwin') allowed = true;
            else if (rule.os.name === 'linux' && process.platform === 'linux') allowed = true;
          }
          if (rule.action === 'disallow') {
            if (rule.os?.name === 'windows' && process.platform === 'win32') allowed = false;
            if (rule.os?.name === 'osx' && process.platform === 'darwin') allowed = false;
            if (rule.os?.name === 'linux' && process.platform === 'linux') allowed = false;
          }
        }
        if (!allowed) continue;
      }

      // On arm64 Linux: skip x64 native JARs and collect them for arm64 replacement
      if (lib.name && wrongNativesRe.test(lib.name)) {
        if (isArm64) {
          // Remember this lib so we can download the arm64 variant later
          const nameParts = lib.name.split(':');
          if (nameParts.length >= 3) {
            arm64NativesToDownload.push({
              group: nameParts[0],
              artifact: nameParts[1],
              version: nameParts[2].replace(/:.*/, '')
            });
          }
        }
        log('info', 'Skipping wrong-arch native: ' + lib.name);
        continue;
      }

      // Try downloads.artifact.path first
      const artifact = lib.downloads?.artifact;
      if (artifact?.path) {
        const jarPath = path.join(libDir, artifact.path);
        if (!fs.existsSync(jarPath) && artifact.url) {
          // Auto-download missing library
          try {
            log('info', 'Downloading missing lib: ' + (lib.name || artifact.path));
            if (mainWindow) broadcast('mc-event', { type: 'console-log', message: 'Downloading library: ' + (lib.name || artifact.path), level: 'info' });
            await downloadFile(artifact.url, jarPath);
          } catch (dlErr) {
            log('warn', 'Failed to download lib: ' + (lib.name || artifact.path) + ' - ' + dlErr.message);
          }
        }
        if (fs.existsSync(jarPath)) { cpParts.push(jarPath); continue; }
      }

      // Fallback: resolve from maven-style name (group:artifact:version)
      if (lib.name) {
        const parts = lib.name.split(':');
        if (parts.length >= 3) {
          const groupPath = parts[0].replace(/\./g, path.sep);
          const artifactId = parts[1];
          const ver = parts[2];
          const mavenPath = groupPath.replace(/\\/g, '/') + '/' + artifactId + '/' + ver + '/' + artifactId + '-' + ver + '.jar';
          const jarPath = path.join(libDir, groupPath, artifactId, ver, `${artifactId}-${ver}.jar`);
          if (!fs.existsSync(jarPath)) {
            // Try downloading from Mojang's library server
            const libUrl = 'https://libraries.minecraft.net/' + mavenPath;
            try {
              log('info', 'Downloading missing lib (maven): ' + lib.name);
              if (mainWindow) broadcast('mc-event', { type: 'console-log', message: 'Downloading library: ' + lib.name, level: 'info' });
              await downloadFile(libUrl, jarPath);
            } catch (dlErr) {
              log('warn', 'Failed to download lib from maven: ' + lib.name + ' - ' + dlErr.message);
            }
          }
          if (fs.existsSync(jarPath)) { cpParts.push(jarPath); continue; }
        }
      }

      // Log still-missing libs
      log('warn', 'Library not found after download attempt: ' + (lib.name || JSON.stringify(lib.downloads?.artifact?.path)));
    }

    // On arm64: download and add arm64 LWJGL native JARs to replace skipped x64 ones
    if (isArm64 && arm64NativesToDownload.length > 0) {
      for (const { group, artifact, version: libVer } of arm64NativesToDownload) {
        // artifact is e.g. "lwjgl" or "lwjgl-opengl" — the module name
        // Build the arm64 native jar name: e.g. lwjgl-3.3.3-natives-linux-arm64.jar
        const groupPath = group.replace(/\./g, '/');
        const arm64JarName = `${artifact}-${libVer}-natives-linux-arm64.jar`;
        const arm64MavenPath = `${groupPath}/${artifact}/${libVer}/${arm64JarName}`;
        const arm64JarPath = path.join(libDir, groupPath, artifact, libVer, arm64JarName);

        if (!fs.existsSync(arm64JarPath)) {
          // Try Maven Central first (LWJGL publishes arm64 natives there)
          const urls = [
            `https://repo1.maven.org/maven2/${arm64MavenPath}`,
            `https://libraries.minecraft.net/${arm64MavenPath}`
          ];
          let downloaded = false;
          for (const url of urls) {
            try {
              log('info', 'Downloading arm64 native: ' + arm64JarName + ' from ' + url);
              if (mainWindow) broadcast('mc-event', { type: 'console-log', message: 'Downloading arm64 native: ' + arm64JarName, level: 'info' });
              await downloadFile(url, arm64JarPath);
              downloaded = true;
              break;
            } catch (e) {
              log('warn', 'Failed from ' + url + ': ' + e.message);
            }
          }
          if (!downloaded) {
            log('warn', 'Could not download arm64 native for ' + artifact);
            continue;
          }
        }
        cpParts.push(arm64JarPath);
        // Also extract native .so files
        try {
          const nDir = path.join(mcDir, 'versions', version, 'natives');
          extractNatives(arm64JarPath, nDir);
        } catch (e) {
          log('warn', 'Failed to extract arm64 native: ' + e.message);
        }
      }
    }

    _mergeFabricLibsIntoClasspath(cpParts, fabricLibs);

    // Add the client jar - download if missing
    const clientJar = path.join(mcDir, 'versions', version, version + '.jar');
    if (!fs.existsSync(clientJar)) {
      // Try to download the client jar from version JSON
      const clientDl = versionJson.downloads?.client;
      if (clientDl?.url) {
        if (mainWindow) broadcast('mc-event', { type: 'console-log', message: 'Downloading client jar...', level: 'info' });
        try {
          await downloadFile(clientDl.url, clientJar);
        } catch (dlErr) {
          return reject(new Error('Failed to download client jar: ' + dlErr.message));
        }
      } else {
        return reject(new Error('VERSION_NOT_FOUND'));
      }
    }
    cpParts.push(clientJar);

    const classpath = cpParts.join(sep);

    // Determine asset index and download if missing
    const assetIndex = versionJson.assetIndex?.id || version;
    const assetIndexPath = path.join(assetsDir, 'indexes', assetIndex + '.json');
    if (!fs.existsSync(assetIndexPath) && versionJson.assetIndex?.url) {
      if (mainWindow) broadcast('mc-event', { type: 'console-log', message: 'Downloading asset index...', level: 'info' });
      try {
        await downloadFile(versionJson.assetIndex.url, assetIndexPath);
      } catch (e) {
        log('warn', 'Failed to download asset index: ' + e.message);
      }
    }

    // Download missing asset objects
    if (fs.existsSync(assetIndexPath)) {
      try {
        const assetData = JSON.parse(fs.readFileSync(assetIndexPath, 'utf-8'));
        const objects = assetData.objects || {};
        const objectKeys = Object.keys(objects);
        let missing = 0;
        for (const key of objectKeys) {
          const hash = objects[key].hash;
          const prefix = hash.substring(0, 2);
          const objPath = path.join(assetsDir, 'objects', prefix, hash);
          if (!fs.existsSync(objPath)) missing++;
        }
        if (missing > 0) {
          if (mainWindow) broadcast('mc-event', { type: 'console-log', message: `Downloading ${missing} asset files...`, level: 'info' });
          let done = 0;
          // Download in batches of 10 for speed
          const missingList = [];
          for (const key of objectKeys) {
            const hash = objects[key].hash;
            const prefix = hash.substring(0, 2);
            const objPath = path.join(assetsDir, 'objects', prefix, hash);
            if (!fs.existsSync(objPath)) {
              missingList.push({ hash, prefix, objPath });
            }
          }
          for (let i = 0; i < missingList.length; i += 10) {
            const batch = missingList.slice(i, i + 10);
            await Promise.all(batch.map(async ({ hash, prefix, objPath }) => {
              try {
                await downloadFile(`https://resources.download.minecraft.net/${prefix}/${hash}`, objPath);
              } catch (_) { /* skip failed assets */ }
            }));
            done += batch.length;
            if (mainWindow && done % 50 === 0) {
              broadcast('mc-event', { type: 'console-log', message: `Assets: ${done}/${missing}`, level: 'info' });
            }
          }
          if (mainWindow) broadcast('mc-event', { type: 'console-log', message: `Assets downloaded: ${done}/${missing}`, level: 'info' });
        }
      } catch (e) {
        log('warn', 'Asset download error: ' + e.message);
      }
    }

    // Clear build cache for this version on every launch
    const versionCacheDir = path.join(CACHE_DIR, 'builds', installation.id);
    try {
      if (fs.existsSync(versionCacheDir)) {
        fs.rmSync(versionCacheDir, { recursive: true, force: true });
      }
      fs.mkdirSync(versionCacheDir, { recursive: true });
      log('info', `Cleared build cache for installation ${installation.id}`);
    } catch (_) { /* */ }

    // Clean corrupted Fabric remapped jars
    if (installation.platform === 'fabric') {
      const fabricCacheDir = path.join(mcDir, '.fabric', 'remappedJars');
      if (fs.existsSync(fabricCacheDir)) {
        try {
          fs.rmSync(fabricCacheDir, { recursive: true, force: true });
          log('info', 'Cleaned Fabric remapped jars cache');
        } catch (_) { /* */ }
      }
    }

    // Settings-driven toggles (default: Icey mods ON, skin changer OFF,
    // health-indicator + architectury ON unless explicitly opted out
    // in Advanced settings — architectury is HealthIndicators' Fabric
    // dependency so they ride together by default).
    // The in-game U key can queue a Java & Stuff on/off change
    // (config/iceymod-request.json). Apply it before the flags are read.
    try {
      const reqPath = path.join(installGameDir, 'config', 'iceymod-request.json');
      const req = _readJsonSafe(reqPath);
      // The Y menu's look can be changed in-game too; keep Settings in step.
      if (req) {
        let menuChanged = false;
        if (['grid', 'panels', 'cards'].includes(req.hudMenuStyle) && (req.hudMenuStyle !== settings.hudMenuStyle || !settings.hudMenuGridDefault)) {
          settings.hudMenuStyle = req.hudMenuStyle;
          settings.hudMenuGridDefault = true;   // a choice made since the card menu exists
          menuChanged = true;
        }
        if (typeof req.hudMenuColor === 'string' && /^#[0-9a-f]{6}$/i.test(req.hudMenuColor) && req.hudMenuColor !== settings.hudMenuColor) {
          settings.hudMenuColor = req.hudMenuColor.toLowerCase();
          menuChanged = true;
        }
        // The main menu picked in game (first start, or its own switch).
        if (['vanilla', 'icey', 'scene'].includes(req.titleMenu) && req.titleMenu !== settings.titleMenu) {
          settings.titleMenu = req.titleMenu;
          menuChanged = true;
        }
        if (menuChanged) writeSettings(settings);
      }
      if (req) { try { fs.unlinkSync(reqPath); } catch (_) {} }
    } catch (_) {}

    const iceyModsEnabled = settings.iceyModsEnabled !== false;
    const scrollBindsEnabled = !!settings.scrollBindsEnabled;
    const skinChangerEnabled = !!settings.skinChangerEnabled;
    const healthIndicatorsEnabled = settings.healthIndicatorsEnabled !== false;
    const architecturyEnabled = settings.architecturyEnabled !== false;
    // Java & Stuff was removed in 1.87.23. It stays switched off here for
    // good, which makes the block below take the pack back out of any
    // installation that still has it.
    const javaStuffEnabled = false;
    // In-game main menu (Settings → Appearance): '' = the game asks on its
    // first start, 'vanilla', 'icey' or 'scene'. Vanilla means Minecraft's
    // own menus with nothing of Icey's on them, so none of the launcher's
    // packs (title panorama, glass buttons, the face over the logo) go in.
    const titleMenu = ['vanilla', 'icey', 'scene'].includes(settings.titleMenu) ? settings.titleMenu : '';
    const vanillaMenus = titleMenu === 'vanilla';

    // Packs of the player's that the game dropped after a failed load come back first.
    try { if (!legacyLwjgl) _rescueResourcePacks(installGameDir); }
    catch (e) { log('warn', 'Resource pack rescue: ' + e.message); }

    // Panorama pack installs on ANY installation (vanilla or Fabric) because
    // it's just a resource pack — MC loads it regardless of mod loader.
    {
      const resourcepacksDir = path.join(installGameDir, 'resourcepacks');
      fs.mkdirSync(resourcepacksDir, { recursive: true });
      const iceyPackName = 'IceyPanorama.zip';
      const destIceyPack = path.join(resourcepacksDir, iceyPackName);
      try {
        for (const old of ['IceyModResourcePack.zip', 'IceyNetherPanorama.zip']) {
          const p = path.join(resourcepacksDir, old);
          if (fs.existsSync(p)) { fs.unlinkSync(p); log('info', 'Removed stale pack: ' + old); }
          _unregisterResourcepackLine(installGameDir, old);
        }
      } catch (_) {}

      if (iceyModsEnabled && !vanillaMenus && !legacyLwjgl) {
        try {
          let selectedPanorama = settings.selectedPanorama || 'Nether Panorama.zip';
          if (selectedPanorama === 'shuffle') {
            // A different panorama every launch: never the one installed now
            // (recognised by its size), so two launches in a row differ.
            const installedSize = fs.existsSync(destIceyPack) ? fs.statSync(destIceyPack).size : -1;
            const dir = getPanoramasDir();
            let choices = listPanoramaFiles().filter(f => {
              try { return fs.statSync(path.join(dir, f)).size !== installedSize; } catch (_) { return true; }
            });
            if (!choices.length) choices = listPanoramaFiles();
            selectedPanorama = choices.length ? choices[Math.floor(Math.random() * choices.length)] : 'Nether Panorama.zip';
          }
          const panoPath = (name) => {
            const a = path.join(__dirname, 'resources', 'panoramas', name), b = path.join(process.resourcesPath || '', 'panoramas', name);
            return fs.existsSync(a) ? a : (fs.existsSync(b) ? b : null);
          };
          let panoSrc = panoPath(selectedPanorama);
          // A pack whose six faces do not fit together would make the game drop every resource pack: take another.
          if (panoSrc && !_panoramaPackOk(panoSrc)) {
            log('warn', 'Panorama pack is not whole, not used: ' + selectedPanorama);
            panoSrc = null;
            for (const other of ['Nether Panorama.zip', ...listPanoramaFiles()]) {
              const p = panoPath(other);
              if (p && _panoramaPackOk(p)) { panoSrc = p; selectedPanorama = other; break; }
            }
            if (!panoSrc) {
              try { if (fs.existsSync(destIceyPack)) fs.unlinkSync(destIceyPack); } catch (_) {}
              _unregisterResourcepackLine(installGameDir, iceyPackName);
            }
          }
          if (panoSrc) {
            const srcStat = fs.statSync(panoSrc);
            const destStat = fs.existsSync(destIceyPack) ? fs.statSync(destIceyPack) : null;
            if (!destStat || srcStat.size !== destStat.size || srcStat.mtimeMs > destStat.mtimeMs) {
              fs.copyFileSync(panoSrc, destIceyPack);
              log('info', 'Installed panorama: ' + selectedPanorama);
              if (mainWindow) broadcast('mc-event', { type: 'console-log', message: 'Panorama: ' + selectedPanorama, level: 'info' });
            }
            _registerResourcepackLine(installGameDir, iceyPackName);
          } else {
            log('warn', 'Selected panorama not found: ' + selectedPanorama);
          }
        } catch (e) {
          log('warn', 'Panorama install failed: ' + e.message);
        }
      } else {
        try {
          if (fs.existsSync(destIceyPack)) fs.unlinkSync(destIceyPack);
          _unregisterResourcepackLine(installGameDir, iceyPackName);
        } catch (_) {}
      }
    }

    // Auto-install Icey mod + Fabric API + skin-changer for Fabric installations
    if (installation.platform === 'fabric' && legacyLwjgl) {
      // Legacy Fabric (1.8.9): Icey's own small mod for that version goes
      // in, the player's mods are left alone. Everything below this branch
      // (Fabric API, Sodium, Iris, packs, key binds) is for the modern game
      // and would break an old one.
      const modsDir = path.join(installGameDir, 'mods');
      fs.mkdirSync(modsDir, { recursive: true });
      const iceyJar = _pickIceyJar('client', installation.version);
      try {
        for (const f of fs.readdirSync(modsDir)) {
          if (/^iceymod-.*\.jar$/i.test(f) && !(iceyModsEnabled && iceyJar && f === iceyJar.name)) fs.unlinkSync(path.join(modsDir, f));
        }
        if (iceyModsEnabled && iceyJar) {
          const dest = path.join(modsDir, iceyJar.name);
          const a = fs.statSync(iceyJar.path), b = fs.existsSync(dest) ? fs.statSync(dest) : null;
          if (!b || a.size !== b.size || a.mtimeMs > b.mtimeMs) { fs.copyFileSync(iceyJar.path, dest); _mcConsole('Icey mod updated', 'info'); }
        } else if (iceyModsEnabled) {
          _mcConsole(`No Icey mod build for Minecraft ${installation.version} — the game starts without Icey's HUD`, 'warn');
        }
      } catch (e) { log('warn', 'Icey mod (legacy) not installed: ' + e.message); }
    } else if (installation.platform === 'fabric') {
      const modsDir = path.join(installGameDir, 'mods');
      fs.mkdirSync(modsDir, { recursive: true });

      // 1) Install/UPDATE Icey mod jar. CI builds one jar per MC version
      // (iceymod-mc<MC_VER>-1.0.0.jar). _pickIceyJar returns the exact
      // build, or the closest lower build whose declared MC range still
      // covers this version (1.21.10 uses the 1.21.9 jar), or
      // null on 26.x where yarn-built jars can't load at all.
      const iceyJar = _pickIceyJar('client', installation.version);
      const modJarName = iceyJar ? iceyJar.name : null;
      const destJar = modJarName ? path.join(modsDir, modJarName) : null;
      try {
        // Clean up any stale iceymod jars (wrong MC version, or the old
        // single-jar "iceymod-1.0.0.jar" name from before the matrix build).
        // Match `iceymod-` with a hyphen so we don't sweep up iceymodplus.
        for (const f of fs.readdirSync(modsDir)) {
          if (/^iceymod-.*\.jar$/i.test(f) && f !== modJarName) {
            fs.unlinkSync(path.join(modsDir, f));
            log('info', 'Removed stale Icey mod jar: ' + f);
          }
        }
      } catch (_) {}

      if (iceyModsEnabled) {
        if (iceyJar) {
          try {
            const srcStat = fs.statSync(iceyJar.path);
            const destStat = fs.existsSync(destJar) ? fs.statSync(destJar) : null;
            if (!destStat || srcStat.size !== destStat.size || srcStat.mtimeMs > destStat.mtimeMs) {
              fs.copyFileSync(iceyJar.path, destJar);
              log('info', 'Updated Icey mod to ' + destJar);
              _mcConsole(iceyJar.ver === installation.version
                ? 'Icey mod updated'
                : `Icey mod: using the ${iceyJar.ver} build on MC ${installation.version}`, 'info');
            }
          } catch (e) {
            log('warn', 'Failed to install Icey mod: ' + e.message);
          }
        } else if (!_isYarnEraVersion(installation.version)) {
          log('warn', `Icey mod not available for MC ${installation.version} (new mapping system)`);
          _mcConsole(`No Icey mod build for Minecraft ${installation.version} yet — HUDs unavailable, everything else works`, 'warn');
        } else {
          log('warn', `Icey mod (client) jar not bundled for MC ${installation.version}`);
          _mcConsole(`Icey mod not bundled for MC ${installation.version} — HUDs unavailable`, 'warn');
        }
      } else if (destJar) {
        try {
          if (fs.existsSync(destJar)) {
            fs.unlinkSync(destJar);
            log('info', 'Icey mod disabled by user — removed ' + modJarName);
            _mcConsole('Icey mod disabled', 'info');
          }
        } catch (_) {}
      }

      // 1b) iceymod+ (the SMP server mod) is no longer shipped with the
      // client. Sweep any copy an older launcher version dropped into
      // mods/ so it can't crash a newer MC version.
      try {
        const smpPattern = /^(iceysmp|iceymodplus).*\.jar$/i;
        for (const f of fs.readdirSync(modsDir)) {
          if (smpPattern.test(f)) {
            try { fs.unlinkSync(path.join(modsDir, f)); log('info', 'Removed iceymod+ jar (no longer bundled): ' + f); } catch (_) {}
          }
        }
      } catch (_) {}

      // 1c) Scroll Keybinds (Settings → Mods): a separate mod that adds
      // Scroll Up / Scroll Down to Options → Controls → Key Binds. It only
      // needs the Fabric loader, so it goes in even with Icey Mods off.
      try {
        const scrollJar = scrollBindsEnabled ? _pickIceyJar('scroll', installation.version) : null;
        const keep = scrollJar ? scrollJar.name : null;
        for (const f of fs.readdirSync(modsDir)) {
          if (/^iceyscroll-.*\.jar$/i.test(f) && f !== keep) {
            try { fs.unlinkSync(path.join(modsDir, f)); log('info', 'Removed Scroll Keybinds jar: ' + f); } catch (_) {}
          }
        }
        if (scrollJar) {
          const dest = path.join(modsDir, keep);
          const srcStat = fs.statSync(scrollJar.path);
          const destStat = fs.existsSync(dest) ? fs.statSync(dest) : null;
          if (!destStat || srcStat.size !== destStat.size || srcStat.mtimeMs > destStat.mtimeMs) {
            fs.copyFileSync(scrollJar.path, dest);
            log('info', 'Installed Scroll Keybinds: ' + dest);
            _mcConsole('Scroll Keybinds installed — bind Scroll Up / Scroll Down in Options → Controls → Key Binds', 'info');
          }
        } else if (scrollBindsEnabled) {
          log('warn', `Scroll Keybinds jar not bundled for MC ${installation.version}`);
          _mcConsole(`Scroll Keybinds not available for Minecraft ${installation.version}`, 'warn');
        }
      } catch (e) {
        log('warn', 'Scroll Keybinds install failed: ' + e.message);
      }

      // 2) Install correct Fabric API for THIS MC version. Hardcoded version
      // maps drift fast and skip MC versions silently — query Modrinth for the
      // latest fabric-api version compatible with the installation's MC version
      // and trust whatever it returns. Falls back to skipping the install if the
      // network call fails (better to not auto-install than pin a wrong jar).
      let fabricApiFile = null;
      try {
        const modrinthUrl = `https://api.modrinth.com/v2/project/fabric-api/version?game_versions=[%22${installation.version}%22]&loaders=[%22fabric%22]`;
        const versions = await new Promise((resolve, reject) => {
          https.get(modrinthUrl, { headers: { 'User-Agent': 'IceyClient/1.0.0' } }, (res) => {
            let data = '';
            res.on('data', (c) => data += c);
            res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
            res.on('error', reject);
          }).on('error', reject);
        });
        if (Array.isArray(versions) && versions.length > 0) {
          const file = versions[0].files.find(f => f.primary) || versions[0].files[0];
          if (file && file.filename && file.url) {
            fabricApiFile = { filename: file.filename, url: file.url };
          }
        }
      } catch (e) {
        log('warn', 'Modrinth lookup for Fabric API failed: ' + e.message);
      }

      if (fabricApiFile) {
        const correctApiJar = fabricApiFile.filename;
        const correctApiDest = path.join(modsDir, correctApiJar);

        // Delete any wrong-version fabric-api jars
        const fabricApiPattern = /^fabric-api.*\.jar$/i;
        try {
          for (const f of fs.readdirSync(modsDir)) {
            if (fabricApiPattern.test(f) && f !== correctApiJar) {
              fs.unlinkSync(path.join(modsDir, f));
              log('info', 'Removed wrong-version Fabric API: ' + f);
              if (mainWindow) broadcast('mc-event', { type: 'console-log', message: 'Removed wrong Fabric API: ' + f, level: 'info' });
            }
          }
        } catch (_) {}

        // Download correct Fabric API if not already present
        if (!fs.existsSync(correctApiDest)) {
          log('info', 'Downloading Fabric API ' + correctApiJar + ' for MC ' + installation.version);
          if (mainWindow) broadcast('mc-event', { type: 'console-log', message: 'Downloading ' + correctApiJar, level: 'info' });
          try {
            await downloadFile(fabricApiFile.url, correctApiDest);
            log('info', 'Fabric API installed to ' + correctApiDest);
            if (mainWindow) broadcast('mc-event', { type: 'console-log', message: 'Fabric API installed', level: 'info' });
          } catch (e) {
            log('warn', 'Failed to download Fabric API: ' + e.message);
          }
        }
      } else {
        log('warn', 'No Fabric API version found on Modrinth for MC ' + installation.version + ' — skipping auto-install');
        if (mainWindow) broadcast('mc-event', { type: 'console-log', message: 'No Fabric API for MC ' + installation.version + ' on Modrinth — skipping', level: 'warn' });
      }

      // 3) Settings-toggle mods (SkinShuffle, Architectury, Health
      // Indicators) plus whatever they declare as hard dependencies on
      // Modrinth (YACL, …). Each is resolved for THIS MC version, so the
      // toggles keep working on new Minecraft releases without a launcher
      // update. See _ensureBundledMods.
      try {
        const enabledKeys = new Set();
        if (skinChangerEnabled) enabledKeys.add('skinshuffle');
        if (iceyModsEnabled && healthIndicatorsEnabled) enabledKeys.add('healthindicators');
        if (architecturyEnabled) enabledKeys.add('architectury');
        if (settings.performanceModsEnabled !== false) enabledKeys.add('perf');
        await _ensureBundledMods(installGameDir, installation.version, enabledKeys);
      } catch (e) {
        log('warn', 'Bundled mods block failed: ' + e.message);
        _mcConsole('Bundled mods: ' + e.message, 'warn');
      }

      // 4) Java & Stuff modpack (Settings toggle). Installs the pack's
      // mods/resource packs/shaders into this installation, re-matched to
      // its MC version. Armor-look packs stay disabled by default.
      try {
        await _ensureJavaStuffPack(installGameDir, installation.version, javaStuffEnabled);
      } catch (e) {
        log('warn', 'Java & Stuff block failed: ' + e.message);
        _mcConsole('Java & Stuff: ' + e.message, 'warn');
      }

      // 5) Fabric loader floor. Newer mods (Health Indicators / SkinShuffle
      // on 1.21.11+) require loader 0.18+, while installations created a
      // while ago may still run 0.16. Upgrade in place, then reload the
      // profile and re-merge its libraries into the classpath.
      try {
        const needLoader = _requiredFabricLoader(modsDir);
        const haveLoader = versionId.startsWith('fabric-loader-')
          ? versionId.slice('fabric-loader-'.length, versionId.length - version.length - 1) : null;
        if (needLoader && haveLoader && _installFabricLoader
            && _compareVersions(_parseVersion(haveLoader), _parseVersion(needLoader)) < 0) {
          _mcConsole(`Fabric loader ${haveLoader} is older than ${needLoader} required by your mods — updating`, 'warn');
          const r = await _installFabricLoader(installation.id, version);
          if (r && !r.error) {
            for (const old of fabricLibs) { const i = cpParts.indexOf(old); if (i >= 0) cpParts.splice(i, 1); }
            const fp = await _loadFabricProfile(mcDir, version, libDir);
            versionId = fp.versionId; mainClass = fp.mainClass; extraJvmArgs = fp.extraJvmArgs; fabricLibs = fp.fabricLibs;
            _mergeFabricLibsIntoClasspath(cpParts, fabricLibs);
            _mcConsole('Fabric loader updated → ' + versionId, 'info');
          } else {
            _mcConsole('Fabric loader update failed: ' + (r && r.error), 'warn');
          }
        }
      } catch (e) {
        log('warn', 'Fabric loader check failed: ' + e.message);
      }

      // 5b) Mods that can't run on this OS at all (e.g. 'splashscreen'
      // deadlocks macOS), plus pack files we've since excluded (FancyMenu
      // stack). Applies to anything in mods/, however it got there.
      try {
        const packManifest = _readJsonSafe(path.join(installGameDir, '.icey-javastuff.json'));
        const removedNow = _sweepPlatformIncompatibleMods(modsDir, packManifest ? packManifest.files : []);
        if (packManifest && removedNow.length) {
          packManifest.files = (packManifest.files || []).filter(f => !removedNow.includes(String(f).replace(/^mods\//, '')));
          _writeJsonSafe(path.join(installGameDir, '.icey-javastuff.json'), packManifest);
        }
      } catch (_) {}

      // 5d) Status file for the in-game U key (JavaStuffToggle in the mod):
      // what's on, and which resource pack entries belong to the pack so
      // the mod can switch them off instantly.
      try {
        const pm = _readJsonSafe(path.join(installGameDir, '.icey-javastuff.json'));
        _adoptEmotes(installationId);
        { const em = readSettings().emotes; if (em && Array.isArray(em.wheel)) _writeEmotes(em, installationId); }
        _writeJsonSafe(path.join(installGameDir, 'config', 'iceymod-launcher.json'), {
          javaStuffEnabled: javaStuffEnabled,
          skiflame: !!settings.skiflameMode,
          javaStuffPacks: (pm && pm.registeredPacks) || [],
          // Look of the in-game Y menu (MenuPrefs in the mod).
          // Cards are the default; an older saved style only counts once the
          // user has picked a look since cards exist (hudMenuGridDefault).
          hudMenuStyle: ((x) => ['cards', 'panels'].includes(x) ? x : 'grid')(settings.hudMenuGridDefault ? settings.hudMenuStyle : 'grid'),
          // No colour picked for the menu: the launcher's accent, or in
          // Skiflame mode the violet of its logo.
          hudMenuColor: /^#[0-9a-f]{6}$/i.test(settings.hudMenuColor || '') ? settings.hudMenuColor : (settings.skiflameMode ? '#8b7bff' : (settings.accentColor || '#5bc8f5')),
          // Which main menu the game shows (TitleMenu in the mod); left out
          // until one is chosen, and then the game asks on its first start.
          ...(titleMenu ? { titleMenu } : {}),
        });
      } catch (_) {}

      // 5c) Keybind defaults that clash with Icey's: Iris puts "Reload
      // Shaders" on R, same as Icey's Cycle Perspective. Move it to L unless
      // the user has already bound it themselves.
      try {
        if (_setOptionIf(installGameDir, 'key_iris.keybind.reload', 'key.keyboard.l', v => !v || v === 'key.keyboard.r')) {
          _mcConsole('Iris "Reload Shaders" moved to L (R is Icey Cycle Perspective)', 'info');
        }
        // Shaders on and off is N. Iris has it on K (Icey's Biome Finder); the
        // mod's leaderboard key used to be N and moves to U, the key that
        // Java & Stuff gave up.
        _setOptionIf(installGameDir, 'key_key.iceymod.openboard', 'key.keyboard.u', v => v === 'key.keyboard.n');
        if (_setOptionIf(installGameDir, 'key_iris.keybind.toggleShaders', 'key.keyboard.n', v => !v || v === 'key.keyboard.k')) {
          _mcConsole('Shaders on/off is on N', 'info');
        }
      } catch (_) {}

      // 5e) FPS-friendly video defaults for new installations — only keys
      // the user hasn't set: no V-Sync cap, unlimited frame rate.
      try {
        if (settings.performanceModsEnabled !== false) {
          _ensureOptionDefault(installGameDir, 'enableVsync', 'false');
          _ensureOptionDefault(installGameDir, 'maxFps', '260');
        }
      } catch (_) {}

      // 5f) Any options.txt we created ourselves must carry the game's data
      // version, or Minecraft treats it as pre-1.13 and runs every options
      // datafixer over it — OptionsKeyLwjgl3Fix then parses key_* values as
      // LWJGL2 integers, throws on "key.keyboard.l", and the game logs
      // "Failed to load options" and discards every setting in the file.
      try {
        if (_ensureOptionsVersion(installGameDir, clientJar)) {
          _mcConsole('options.txt had no version stamp — added it so Minecraft keeps your settings', 'info');
        }
      } catch (_) {}

      // 6) Some mods need a newer Java than the game itself (C2ME on
      // 1.21.11 wants 22+). Bump to the LTS that covers it.
      try {
        const needJava = _requiredJavaFromMods(modsDir);
        const haveJava = _javaMajorOf(javaPath);
        if (needJava && needJava > haveJava) {
          const target = needJava <= 21 ? 21 : (needJava <= 25 ? 25 : needJava);
          _mcConsole(`Installed mods need Java ${needJava}+ (have ${haveJava}) — switching to Java ${target}`, 'warn');
          javaPath = intelOnly ? await _ensureIntelJava(needJava) : await ensureJavaForVersion(javaPath, target);
        }
      } catch (e) {
        log('error', '[LAUNCH] ' + e.message);
        return reject(e);
      }

      // 7) Any conflict still declared between installed jars gets logged
      // here, so a Fabric "Incompatible mods" screen is never a mystery.
      try {
        const mods = _scanMods(modsDir);
        for (const c of _findModConflicts(mods)) _mcConsole('Mod conflict: ' + _describeConflict(c, mods), 'warn');
      } catch (_) {}

      // Mod-compatibility check removed entirely — the fabric.mod.json
      // mcConstraint check produced false positives on mods that actually
      // work fine across adjacent MC versions. The launcher leaves every
      // mod file alone; manage them yourself from the Mods tab.
    } else if (javaStuffEnabled || skinChangerEnabled) {
      _mcConsole('Java & Stuff / Skin Changer need a Fabric installation — this one is vanilla, so they were skipped', 'warn');
    }

    // Build arguments
    const ram = settings.allocatedRam || 4096;
    const username = settings.username || 'Player';
    const uuid = settings.uuid || crypto.randomUUID();

    // If another MC instance is already running, sanity-check that total Xmx
    // won't exceed a safe share of system RAM. Just warn — don't block.
    if (mcProcesses.size > 0) {
      const totalMcMb = (mcProcesses.size * ram) + ram; // existing + this one
      const systemMb = Math.floor(os.totalmem() / (1024 * 1024));
      const safeMb = Math.floor(systemMb * 0.75);
      if (totalMcMb > safeMb) {
        const msg = `WARNING: Launching instance #${mcProcesses.size + 1} would allocate ${totalMcMb} MB of Xmx across all MC instances (system has ${systemMb} MB). Consider closing one or lowering RAM per installation to avoid freezing.`;
        log('warn', msg);
        if (mainWindow) broadcast('mc-event', { type: 'console-log', message: msg, level: 'warn' });
      } else {
        log('info', `Launching concurrent instance #${mcProcesses.size + 1} (total Xmx ${totalMcMb} / ${systemMb} MB system)`);
      }
    }

    const args = [];
    // JVM args
    if (process.platform === 'darwin' && !legacyLwjgl) args.push('-XstartOnFirstThread');
    // Java 8 stops at a flag it does not know (one from the player's own
    // extra arguments, written for a newer Java); this makes it carry on.
    if (legacyLwjgl || (intelOnly && _javaMajorOf(javaPath) === 8)) args.push('-XX:+IgnoreUnrecognizedVMOptions');
    // Xms kept small (512M) so a second MC instance doesn't commit the full
    // Xmx upfront — with AlwaysPreTouch removed, memory is allocated lazily
    // as MC needs it. This is what prevents two instances from freezing the
    // machine when the total heap would exceed physical RAM.
    args.push(`-Xmx${ram}M`, `-Xms512M`);
    // Garbage collector. Generational ZGC (Java 21+) gives the smoothest
    // frame times but wants headroom, so 'auto' only picks it on machines
    // with ≥15 GB RAM; otherwise Aikar-style G1. Settings → Advanced can
    // force either. NOTE: AlwaysPreTouch intentionally omitted — it commits
    // the whole Xmx at startup, dangerous with several instances on small RAM.
    const javaMajorForGc = _javaMajorOf(javaPath);
    const totalGb = os.totalmem() / (1024 * 1024 * 1024);
    let gcMode = settings.gcMode || 'auto';
    if (gcMode === 'auto') gcMode = (javaMajorForGc >= 21 && totalGb >= 15 && ram >= 4096) ? 'zgc' : 'g1';
    if (gcMode === 'zgc' && javaMajorForGc < 21) gcMode = 'g1';
    if (gcMode === 'zgc') {
      args.push('-XX:+UseZGC');
      if (javaMajorForGc < 24) args.push('-XX:+ZGenerational'); // default (and flag removed) from 24 on
      args.push('-XX:+UnlockExperimentalVMOptions', '-XX:+PerfDisableSharedMem', '-XX:+DisableExplicitGC');
    } else {
      args.push(
        '-XX:+UseG1GC',
        '-XX:+ParallelRefProcEnabled',
        '-XX:+UnlockExperimentalVMOptions',
        '-XX:MaxGCPauseMillis=50',
        '-XX:G1HeapRegionSize=32M',
        '-XX:G1NewSizePercent=30',
        '-XX:G1MaxNewSizePercent=40',
        '-XX:G1ReservePercent=20',
        '-XX:InitiatingHeapOccupancyPercent=15',
        '-XX:G1MixedGCLiveThresholdPercent=90',
        '-XX:G1RSetUpdatingPauseTimePercent=5',
        '-XX:SurvivorRatio=32',
        '-XX:+PerfDisableSharedMem',
        '-XX:MaxTenuringThreshold=1',
        '-XX:+DisableExplicitGC',
        '-XX:+UseStringDeduplication'
      );
    }
    log('info', `[LAUNCH] GC: ${gcMode} (Java ${javaMajorForGc}, ${totalGb.toFixed(0)} GB RAM, Xmx ${ram} MB)`);
    args.push(
      // Bigger JIT code cache: 200-mod packs blow through the default and
      // fall back to the interpreter for hot code.
      '-XX:ReservedCodeCacheSize=256M',
      '-XX:+UseCompressedOops',
      // No -Djava.net.preferIPv4Stack here: it takes IPv6 away from the
      // game entirely, and on a network that only offers IPv6 (many
      // mobile hotspots, some providers) that means no server can be
      // reached at all. Java already prefers IPv4 when a server has both.
      '-Dsun.net.inetaddr.ttl=60',
      '-Dio.netty.allocator.maxOrder=9',
      '-Dfml.ignoreInvalidMinecraftCertificates=true'
    );
    // Natives: use Prism's natives on arm64 Linux, otherwise extract ourselves
    const prismNatives = (process.platform === 'linux' && process.arch === 'arm64') ? findPrismNatives(version) : null;
    let nativesDir;
    if (prismNatives) {
      nativesDir = prismNatives;
      log('info', 'Using Prism natives dir: ' + nativesDir);
    } else {
      nativesDir = path.join(mcDir, 'versions', version, 'natives');
      fs.mkdirSync(nativesDir, { recursive: true });
      // Download and extract natives for all libraries that have them
      for (const lib of (versionJson.libraries || [])) {
        if (lib.downloads?.classifiers || lib.natives) {
          try {
            await downloadAndExtractNatives(lib, libDir, nativesDir);
          } catch (e) {
            log('warn', 'Native extraction failed for ' + (lib.name || 'unknown') + ': ' + e.message);
          }
        }
      }
    }
    args.push('-Djava.library.path=' + nativesDir);
    // Mojang's log settings for this version. For 1.7 to 1.18 this file is
    // also the fix for the Log4Shell hole (a chat line that makes the game
    // fetch and run code), so an old version is never started without it.
    try {
      const lf = versionJson.logging && versionJson.logging.client;
      if (lf && lf.file && lf.file.url && lf.argument) {
        const logCfg = path.join(assetsDir, 'log_configs', lf.file.id || 'client.xml');
        if (!fs.existsSync(logCfg)) await downloadFile(lf.file.url, logCfg);
        if (fs.existsSync(logCfg)) args.push(lf.argument.replace('${path}', logCfg));
      }
    } catch (e) { log('warn', '[LAUNCH] log settings not fetched: ' + e.message); }
    if (legacyLwjgl) args.push('-Dlog4j2.formatMsgNoLookups=true');
    if (extraJvmArgs.length > 0) args.push(...extraJvmArgs);
    if (settings.jvmArgs) args.push(...settings.jvmArgs.split(/\s+/).filter(Boolean));
    args.push('-cp', classpath);
    args.push(mainClass);
    // Choose auth based on active account: Microsoft (refreshed if needed) or offline/cracked.
    // ensureFreshAuth silently swaps an expired MC token for a fresh one
    // using the stored refresh_token, so a launch the day after login
    // still works without the popup.
    const storedAuth = readAuth();
    const auth = await ensureFreshAuth(storedAuth);
    if (storedAuth && storedAuth.type === 'launcher' && !auth) {
      log('warn', '[LAUNCH] Minecraft Launcher session for ' + storedAuth.username + ' has expired');
      return reject(new Error('LAUNCHER_SESSION_EXPIRED'));
    }
    let launchUsername, launchUuid, launchToken, launchUserType;
    if (auth && auth.type === 'offline') {
      // Cracked/offline account — always legacy with deterministic offline UUID
      launchUsername = auth.username || username;
      launchUuid = offlineUuid(launchUsername);
      launchToken = '0';
      launchUserType = 'legacy';
    } else if (auth && auth.accessToken && auth.expiresAt > Date.now()) {
      // Valid Microsoft session (either fresh from login or just refreshed)
      launchUsername = auth.username;
      launchUuid = auth.uuid;
      launchToken = auth.accessToken;
      launchUserType = 'msa';
    } else {
      // No active account, or the refresh chain is dead — fall back to settings as vanilla-offline
      launchUsername = username;
      launchUuid = offlineUuid(launchUsername);
      launchToken = '0';
      launchUserType = 'legacy';
    }
    log('info', `[LAUNCH] Auth: ${launchUsername} (${launchUserType})`);

    // Title screen: the player's own face, with the skin's outer layer,
    // above the wordmark. Only for a signed-in account with the mod on.
    try { await _installHeadPack(installGameDir, iceyModsEnabled && !vanillaMenus && launchUserType === 'msa' ? auth : null); }
    catch (e) { log('warn', 'Head pack: ' + e.message); }
    // Glass buttons above whatever resource packs the player has on.
    try { _installGlassPack(installGameDir, iceyModsEnabled && !vanillaMenus && settings.glassButtons !== false); }
    catch (e) { log('warn', 'Glass pack: ' + e.message); }
    // The Vanilla main menu: Minecraft's own buttons back over the mod's glass ones.
    try { _installVanillaPack(installGameDir, iceyModsEnabled && vanillaMenus, clientJar); }
    catch (e) { log('warn', 'Vanilla pack: ' + e.message); }
    // The scene main menu draws the player from this skin file, also when the launcher closes after the start.
    try { if (iceyModsEnabled && launchUserType === 'msa' && auth && auth.uuid) _menuSkin(path.join(installGameDir, 'config'), auth.uuid, launchUsername).catch(() => {}); }
    catch (_) {}
    // Icey Shaders: the pack, Iris to run it, and the switch in Iris's config.
    try { await _applyIceyShaders(installGameDir, installation, settings.iceyShadersEnabled !== false); }   // on unless switched off
    catch (e) { log('warn', 'Icey Shaders: ' + e.message); }
    // Mods switched off (or back on) from the game's own mod list.
    try { _applyInGameModSwitches(installGameDir); }
    catch (e) { log('warn', '[MODS] in-game switches: ' + e.message); }
    // Every mod is in place now: make sure none of them refuses another.
    if (installation.platform === 'fabric' || installation.fabricActive) {
      try { await _fitModsToGameVersion(installGameDir, installation.version); }
      catch (e) { log('warn', '[MODS] version fit: ' + e.message); }
      try { _setAsideSecondSodium(path.join(installGameDir, 'mods')); }
      catch (e) { log('warn', '[MODS] second Sodium: ' + e.message); }
      try { if (!legacyLwjgl) await _repairLaunchConflicts(path.join(installGameDir, 'mods'), installation.version); }
      catch (e) { log('warn', '[MODS] conflict repair: ' + e.message); }
    }

    // Game args
    args.push('--username', launchUsername);
    args.push('--version', versionId);
    args.push('--gameDir', installGameDir);
    args.push('--assetsDir', assetsDir);
    args.push('--assetIndex', assetIndex);
    args.push('--uuid', launchUuid);
    args.push('--accessToken', launchToken);
    args.push('--userType', launchUserType);
    // 1.8.9 and its neighbours refuse to start without this one.
    if (/\$\{user_properties\}/.test(versionJson.minecraftArguments || '')) args.push('--userProperties', '{}');

    // Home page server cards: start the game straight into that server.
    const joinTarget = _parseServerAddress(opts && opts.server);
    if (joinTarget) {
      if (_supportsQuickPlay(installation.version)) {
        args.push('--quickPlayMultiplayer', joinTarget.host + ':' + joinTarget.port);
      } else {
        args.push('--server', joinTarget.host, '--port', String(joinTarget.port));
      }
      _recordRecentServer(joinTarget.host, joinTarget.port);
      log('info', '[LAUNCH] Joining server ' + joinTarget.host + ':' + joinTarget.port);
    }

    log('info', `Launching MC directly: java ${version} (${cpParts.length} libs, main: ${mainClass})`);

    if (mainWindow) {
      broadcast('mc-event', { type: 'console-log', message: `Launching ${version} (${cpParts.length} libraries)`, level: 'info' });
    }

    try {
      const launchId = ++mcLaunchCounter;
      const spawnedAt = Date.now();
      _preferFastGpu(javaPath);
      const proc = spawn(javaPath, args, {
        cwd: installGameDir,
        stdio: 'pipe',
        detached: false,
        windowsHide: false
      });
      // The game goes ahead of whatever else is running (a browser, a
      // recorder): fewer stutters when the processor is busy. Windows lets
      // any program raise itself this far; macOS and Linux only allow it
      // to an administrator, so there it is not attempted.
      if (process.platform === 'win32') {
        try { os.setPriority(proc.pid, os.constants.priority.PRIORITY_ABOVE_NORMAL); } catch (_) {}
      }
      // Ring buffer of the last ~120 output lines per process — used to show
      // a crash-log modal if MC exits with a non-zero code.
      const tail = [];
      const pushTail = (line) => { tail.push(line); if (tail.length > 120) tail.shift(); };
      let startedSent = false;
      const markStarted = () => {
        if (startedSent || !mcProcesses.has(launchId)) return;
        startedSent = true;
        if (mainWindow) broadcast('mc-event', { type: 'mc-started', launchId });
      };
      const game = { proc, installationId, username: launchUsername, uuid: launchUuid, tail };
      mcProcesses.set(launchId, game);
      usingHello('/using');
      // Start Icey-network presence heartbeat for this player. Only
      // for online MSA accounts (offline accounts have synthesized
      // UUIDs that mean nothing on the network).
      if (launchUserType === 'msa' && launchUuid) {
        startPresenceHeartbeat(launchUuid);
        _reshareCosmetics();
      }

      proc.stdout.on('data', (data) => {
        // Old versions (1.8.9) print the sign-in token at start. It must
        // not reach the launcher's log or console, which players paste to
        // others when they ask for help.
        const text = data.toString().trim().replace(/\(Session ID is token:[^)\s]*\)?/g, '(Session ID hidden)');
        if (text) {
          pushTail(text);
          log('info', `[MC #${launchId} ${launchUsername}] ` + text);
          if (mainWindow) {
            broadcast('mc-event', { type: 'console-log', message: `[${launchUsername}] ${text}`, level: 'info', launchId });
          }
          // The game counts as started once it is really there: the sound
          // engine and the block textures come up last, right before the
          // title screen. Until then the launcher shows "Launching".
          if (!startedSent && /Sound engine started|minecraft:textures\/atlas\/blocks/.test(text)) markStarted();
          // Plain-language explanation for "Connection refused: getsockopt" & co.
          try {
            _noteConnectTarget(launchId, text);
            if (_looksLikeConnectFailure(text)) _diagnoseServerConnection(launchId).catch(() => {});
          } catch (_) {}
        }
      });

      proc.stderr.on('data', (data) => {
        const text = data.toString().trim().replace(/\(Session ID is token:[^)\s]*\)?/g, '(Session ID hidden)');
        if (text) {
          pushTail('[err] ' + text);
          log('error', `[MC #${launchId} ${launchUsername}-ERR] ` + text);
          if (mainWindow) {
            broadcast('mc-event', { type: 'console-log', message: `[${launchUsername}] ${text}`, level: 'error', launchId });
          }
        }
      });

      proc.on('error', (err) => {
        log('error', `MC #${launchId} process error: ` + err.message);
        mcProcesses.delete(launchId);
        usingHello('/using');
        _stopPresenceUnlessPlaying(game.uuid);
        if (mainWindow) broadcast('mc-event', { type: 'mc-error', message: err.message, launchId });
      });

      proc.on('close', (code) => {
        log('info', `MC #${launchId} (${launchUsername}) exited with code ${code}`);
        try { _addPlaytime(installationId, (Date.now() - spawnedAt) / 1000); } catch (_) {}
        if (_cloud) _cloud.touch(3000);
        mcProcesses.delete(launchId);
        usingHello('/using');
        _stopPresenceUnlessPlaying(game.uuid);
        // "Restart now" in the game's mod list: the game leaves a flag and
        // quits, and it is started again here so the switches apply at once.
        let relaunch = false, relaunchServer;
        try {
          const flag = path.join(installGameDir, 'config', 'iceymod-relaunch.flag');
          if (fs.existsSync(flag)) {
            const fresh = Date.now() - fs.statSync(flag).mtimeMs < 120000;
            // The flag holds the server the player was on (or "1"): the game comes back on it.
            try {
              const back = fs.readFileSync(flag, 'utf8').trim();
              if (back.length > 1 && back.length < 260 && /^[A-Za-z0-9._:\-\[\]]+$/.test(back) && _parseServerAddress(back)) relaunchServer = back;
            } catch (_) {}
            fs.unlinkSync(flag);
            relaunch = fresh;
          }
        } catch (_) {}
        if (relaunch) {
          log('info', `MC #${launchId} asked for a restart (mod switches)`);
          setTimeout(() => {
            launchMinecraft(installationId, Object.assign({}, opts, { server: relaunchServer })).catch(e => log('error', 'Restart after mod switches failed: ' + e.message));
          }, 1200);
        }
        if (mainWindow) {
          broadcast('mc-event', { type: 'mc-stopped', code, launchId });

          // Only surface a crash modal if the exit *looks* like a crash.
          // Normal closes can produce many different codes across platforms
          // (Windows JVM sometimes returns 1 even on a clean window-close),
          // so we also require the tail to contain error-like output.
          const cleanCode = code === 0 || code === null || code === 143 || code === 130;
          const lastLines = tail.slice(-60).join('\n');
          const looksLikeCrash = /(Exception|Error|SEVERE|Traceback|crash-reports?|Minecraft has crashed|OutOfMemory|SIGSEGV)/i.test(lastLines);
          // A crash that names one of the player's own mods: switch that
          // mod off and start again, instead of leaving them with a report.
          let rescued = null;
          if (!cleanCode && looksLikeCrash && !relaunch && (opts._rescues || 0) < 3) {
            try { rescued = _rescueFromModCrash(installGameDir, tail); }
            catch (e) { log('warn', '[MODS] crash rescue: ' + e.message); }
          }
          if (rescued) {
            log('info', `MC #${launchId} crashed in ${rescued}; switched off, starting again`);
            broadcast('mc-event', { type: 'toast', level: 'info', message: 'A mod crashed the game and was switched off. Starting again.' });
            setTimeout(() => {
              _mcConsole(rescued + ' crashed the game at start and was switched off. You can switch it back on in the mod list.', 'warn');
              launchMinecraft(installationId, Object.assign({}, opts, { _rescues: (opts._rescues || 0) + 1 })).catch(e => log('error', 'Restart after crash rescue failed: ' + e.message));
            }, 1500);
          } else if (!cleanCode && looksLikeCrash) {
            broadcast('mc-event', {
              type: 'mc-crashed',
              launchId,
              code,
              username: launchUsername,
              tail: tail.slice(-60),
            });
          } else if (!cleanCode) {
            log('info', `MC #${launchId} exit code ${code} but tail has no crash markers — suppressing crash modal.`);
          }
        }
      });

      // A game that never prints those lines (a modded loading screen, a
      // version that words them differently) still becomes "running".
      setTimeout(markStarted, 90000);

      if (settings.closeLauncherOnStart) {
        setTimeout(() => { if (mainWindow) mainWindow.hide(); }, 2000);
      }

      resolve({ success: true, launchId });
    } catch (e) {
      log('error', 'Failed to spawn MC: ' + e.message);
      reject(e);
    }
    } catch (fatalErr) {
      log('error', '[LAUNCH] FATAL: ' + fatalErr.message + '\n' + fatalErr.stack);
      if (mainWindow) broadcast('mc-event', { type: 'console-log', message: 'FATAL ERROR: ' + fatalErr.message, level: 'error' });
      if (mainWindow) broadcast('mc-event', { type: 'mc-stopped', code: 1 });
      reject(fatalErr);
    }
  });
}

// ── Small helpers shared by the launch-time installers ────────────────
function _mcConsole(message, level) {
  if (mainWindow) broadcast('mc-event', { type: 'console-log', message, level: level || 'info' });
}
function _mcToast(message, level) {
  if (mainWindow) broadcast('mc-event', { type: 'toast', level: level || 'info', message });
}

// ── Server-connection diagnostics ────────────────────────────────────
// Minecraft prints "Connecting to <host>, <port>" then, on failure,
// "Connection refused: getsockopt" / "Connection timed out: getsockopt"
// (Windows wording). Those tell the user nothing. When we see one we
// probe the same host:port from the launcher process and say plainly
// whether the address is wrong, the server is down, or the game's Java
// is being blocked on this PC.
const _lastConnectTarget = new Map(); // launchId → { host, port, at }
const _diagInflight = new Set();

function _noteConnectTarget(launchId, text) {
  const m = text.match(/Connecting to ([^\s,]+), (\d+)/);
  if (m) {
    _lastConnectTarget.set(launchId, { host: m[1], port: parseInt(m[2], 10), at: Date.now() });
    try { _recordRecentServer(m[1], parseInt(m[2], 10)); } catch (_) {}
  }
}

// ── Servers the player has been on (home page cards) ──
// Every "Connecting to <host>, <port>" the game prints is remembered with
// the time, and the multiplayer lists (servers.dat) of all installations
// supply the names and icons.
const RECENT_SERVERS_FILE = path.join(DATA_DIR, 'recent-servers.json');

function _parseServerAddress(address) {
  const m = String(address || '').trim().match(/^([A-Za-z0-9._-]{1,253})(?::(\d{1,5}))?$/);
  if (!m) return null;
  const port = m[2] ? parseInt(m[2], 10) : 25565;
  if (port < 1 || port > 65535) return null;
  return { host: m[1], port };
}

function _serverKey(host, port) {
  const h = String(host || '').toLowerCase().replace(/\.$/, '');
  return port && port !== 25565 ? h + ':' + port : h;
}

// --quickPlayMultiplayer arrived in 1.20; older versions take --server/--port.
function _supportsQuickPlay(version) {
  const m = String(version || '').match(/^1\.(\d+)/);
  return m ? parseInt(m[1], 10) >= 20 : true;
}

function _isLocalHost(host) {
  return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[?::1)/i.test(host);
}

// First run of this feature: the game's own logs already say where the
// player has been ("Connecting to <host>, <port>"), so the list starts
// with their real history instead of empty.
function _seedRecentServersFromLogs() {
  const seen = new Map(); // address → last time
  let installations = [];
  try { installations = readInstallations(); } catch (_) {}
  for (const inst of installations) {
    const dir = path.join(getInstallGameDir(inst.id), 'logs');
    let files = [];
    try {
      files = fs.readdirSync(dir).filter(f => /\.log(\.gz)?$/.test(f)).map(f => {
        const st = fs.statSync(path.join(dir, f));
        return { file: path.join(dir, f), at: st.mtimeMs, size: st.size };
      }).sort((x, y) => y.at - x.at).slice(0, 40);
    } catch (_) { continue; }
    for (const f of files) {
      if (f.size > 6 * 1024 * 1024) continue;
      let text = '';
      try {
        const raw = fs.readFileSync(f.file);
        text = (f.file.endsWith('.gz') ? require('zlib').gunzipSync(raw) : raw).toString('utf8');
      } catch (_) { continue; }
      const re = /Connecting to ([^\s,]+), (\d+)/g;
      let m;
      while ((m = re.exec(text))) {
        if (_isLocalHost(m[1]) || !_parseServerAddress(m[1])) continue;
        const address = _serverKey(m[1], parseInt(m[2], 10));
        const at = f.at - 600000 + Math.min(599999, m.index / 50);   // later in the file = more recent
        if (!(seen.get(address) >= at)) seen.set(address, at);
      }
    }
  }
  return Array.from(seen, ([address, lastPlayed]) => ({ address, lastPlayed: Math.round(lastPlayed) }))
    .sort((x, y) => y.lastPlayed - x.lastPlayed).slice(0, 40);
}

// ── How long each installation was played ── (seconds). Decides whose
// settings a new installation starts with. The first time, the game's own
// logs say how much was played before this was counted.
const PLAYTIME_FILE = path.join(DATA_DIR, 'playtime.json');
function _readPlaytime() {
  const saved = _readJsonSafe(PLAYTIME_FILE);
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved;
  const out = {};
  for (const inst of readInstallations()) {
    const dir = path.join(getInstallGameDir(inst.id), 'logs');
    let files = [];
    try { files = fs.readdirSync(dir).filter(f => /^(latest\.log|\d{4}-\d\d-\d\d-\d+\.log\.gz)$/.test(f)).sort().reverse().slice(0, 60); } catch (_) { continue; }
    let total = 0;
    for (const f of files) {
      try {
        const file = path.join(dir, f);
        if (fs.statSync(file).size > 6 * 1024 * 1024) continue;
        const raw = fs.readFileSync(file);
        const times = (f.endsWith('.gz') ? require('zlib').gunzipSync(raw) : raw).toString('utf8').match(/^\[(?:\d+\w+\d+ )?\d\d:\d\d:\d\d/gm);
        if (!times || times.length < 2) continue;
        const sec = (s) => { const [h, m, x] = s.slice(-8).split(':').map(Number); return h * 3600 + m * 60 + x; };
        total += (sec(times[times.length - 1]) - sec(times[0]) + 86400) % 86400;
      } catch (_) {}
    }
    if (total) out[inst.id] = total;
  }
  _writeJsonSafe(PLAYTIME_FILE, out);
  return out;
}
function _addPlaytime(id, seconds) {
  if (!fs.existsSync(PLAYTIME_FILE)) { _readPlaytime(); return; }      // the logs just read include this game
  const all = _readPlaytime();
  all[id] = Math.round((all[id] || 0) + seconds);
  _writeJsonSafe(PLAYTIME_FILE, all);
}

// A new installation starts with the settings of the one played most: key
// binds, field of view, video and sound, the HUD layout, what is worn, and
// the multiplayer list.
// Returns that installation's name, or null when there is none to follow.
function _startWithUsualSettings(inst) {
  const dst = getInstallGameDir(inst.id);
  if (fs.existsSync(path.join(dst, 'options.txt'))) return null;
  const played = _readPlaytime();
  const from = readInstallations().filter(i => i.id !== inst.id).map((i) => {
    try { return { inst: i, at: fs.statSync(path.join(getInstallGameDir(i.id), 'options.txt')).mtimeMs, played: played[i.id] || 0 }; } catch (_) { return null; }
  }).filter(Boolean).sort((a, b) => b.played - a.played || b.at - a.at)[0];
  if (!from) return null;
  const src = getInstallGameDir(from.inst.id), Options = require('./game-options');
  fs.mkdirSync(path.join(dst, 'config'), { recursive: true });
  fs.writeFileSync(path.join(dst, 'options.txt'), Options.carry(fs.readFileSync(path.join(src, 'options.txt'), 'utf-8'), from.inst.version, inst.version));
  for (const rel of ['iceymod.json', 'iceyclient']) {
    // The 1.8.9 mod keeps its HUD differently; what is worn is the same everywhere.
    if (rel === 'iceymod.json' && Options.isOldEra(from.inst.version) !== Options.isOldEra(inst.version)) continue;
    const file = path.join(src, 'config', rel);
    if (fs.existsSync(file)) fs.cpSync(file, path.join(dst, 'config', rel), { recursive: true });
  }
  try { _mergeServersDat(path.join(src, 'servers.dat'), path.join(dst, 'servers.dat')); }
  catch (e) { log('warn', 'servers for the new installation: ' + e.message); }
  log('info', `New installation ${inst.name}: settings and servers of ${from.inst.name}`);
  return from.inst.name;
}

// Mods and shaders do nothing without Fabric: nothing puts them into a
// vanilla installation. Returns the refusal, or null when it is fine.
const VANILLA_REFUSAL = 'This is a vanilla installation, and mods only run with Fabric';
function _refuseVanilla(installationId) {
  const inst = installationId && readInstallations().find(i => i.id === installationId);
  return inst && inst.platform !== 'fabric' ? { error: VANILLA_REFUSAL, vanilla: true } : null;
}
function _refuseVanillaPath(dest) {
  const parts = path.relative(INSTALLATIONS_DIR, path.resolve(String(dest || ''))).split(path.sep);
  return parts[0] !== '..' && parts[1] === 'game' && /^(mods|shaderpacks)$/.test(parts[2] || '') ? _refuseVanilla(parts[0]) : null;
}

function _readRecentServers() {
  if (!fs.existsSync(RECENT_SERVERS_FILE)) {
    let seeded = [];
    try { seeded = _seedRecentServersFromLogs(); } catch (e) { log('warn', 'recent servers seed failed: ' + e.message); }
    _writeJsonSafe(RECENT_SERVERS_FILE, seeded);
    return seeded;
  }
  const list = _readJsonSafe(RECENT_SERVERS_FILE);
  return Array.isArray(list) ? list.filter(e => e && typeof e.address === 'string') : [];
}

function _recordRecentServer(host, port) {
  if (!host || _isLocalHost(host)) return;
  const address = _serverKey(host, port);
  const all = _readRecentServers();
  const old = all.find(e => e.address === address);
  const list = all.filter(e => e.address !== address);
  list.unshift({ address, lastPlayed: Date.now(), ...(old && old.saved ? { saved: true } : {}) });
  _writeJsonSafe(RECENT_SERVERS_FILE, list.slice(0, 40));
}

// servers.dat is uncompressed NBT: { servers: [ { name, ip, icon? } ] }.
function _readServersDat(file) {
  return _readServersDatRaw(file).map(e => ({
    name: typeof e.name === 'string' ? e.name : '',
    address: e.ip.trim(),
    icon: typeof e.icon === 'string' && e.icon.length < 60000 ? 'data:image/png;base64,' + e.icon.replace(/\s+/g, '') : null
  }));
}

// The entries as the game wrote them: { name, ip, icon?, acceptTextures?, hidden? }.
function _readServersDatRaw(file) {
  let buf;
  try { buf = fs.readFileSync(file); } catch (_) { return []; }
  try {
    if (buf[0] === 0x1f && buf[1] === 0x8b) buf = require('zlib').gunzipSync(buf);
    let o = 0;
    const str = () => { const n = buf.readUInt16BE(o); o += 2; const v = buf.toString('utf8', o, o + n); o += n; return v; };
    const payload = (t) => {
      switch (t) {
        case 1: o += 1; return buf.readInt8(o - 1);
        case 2: o += 2; return buf.readInt16BE(o - 2);
        case 3: o += 4; return buf.readInt32BE(o - 4);
        case 4: o += 8; return 0;
        case 5: o += 4; return 0;
        case 6: o += 8; return 0;
        case 7: { const n = buf.readInt32BE(o); o += 4 + n; return null; }
        case 8: return str();
        case 9: {
          const et = buf.readUInt8(o); o += 1;
          const n = buf.readInt32BE(o); o += 4;
          const a = [];
          for (let i = 0; i < n; i++) a.push(payload(et));
          return a;
        }
        case 10: {
          const obj = {};
          for (;;) {
            const tt = buf.readUInt8(o); o += 1;
            if (tt === 0) break;
            const k = str();
            obj[k] = payload(tt);
          }
          return obj;
        }
        case 11: { const n = buf.readInt32BE(o); o += 4 + n * 4; return null; }
        case 12: { const n = buf.readInt32BE(o); o += 4 + n * 8; return null; }
        default: throw new Error('bad tag ' + t);
      }
    };
    if (buf.readUInt8(o) !== 10) return [];
    o += 1; str();
    const root = payload(10);
    return (Array.isArray(root.servers) ? root.servers : [])
      .filter(e => e && typeof e.ip === 'string' && e.ip.trim());
  } catch (e) {
    log('warn', 'servers.dat unreadable (' + file + '): ' + e.message);
    return [];
  }
}

function _writeServersDat(file, entries) {
  const parts = [];
  const u8 = (n) => Buffer.from([n & 0xff]);
  const str = (v) => { const b = Buffer.from(String(v), 'utf8'); const h = Buffer.alloc(2); h.writeUInt16BE(b.length); return Buffer.concat([h, b]); };
  const count = Buffer.alloc(4); count.writeInt32BE(entries.length);
  parts.push(u8(10), str(''), u8(9), str('servers'), u8(10), count);
  for (const e of entries) {
    for (const k of ['name', 'ip', 'icon']) {
      if (typeof e[k] !== 'string' || Buffer.byteLength(e[k], 'utf8') > 65535) continue;
      parts.push(u8(8), str(k), str(e[k]));
    }
    for (const k of ['acceptTextures', 'hidden']) {
      if (typeof e[k] === 'number') parts.push(u8(1), str(k), u8(e[k]));
    }
    parts.push(u8(0));
  }
  parts.push(u8(0));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.icey-tmp';
  fs.writeFileSync(tmp, Buffer.concat(parts));
  fs.renameSync(tmp, file);
}

// Adds the servers of one multiplayer list to another, keeping what is
// already there. Returns how many were new.
function _mergeServersDat(fromFile, toFile) {
  const add = _readServersDatRaw(fromFile);
  if (!add.length) return 0;
  const have = _readServersDatRaw(toFile);
  const keys = new Set(have.map(e => e.ip.trim().toLowerCase()));
  let added = 0;
  for (const e of add) {
    const k = e.ip.trim().toLowerCase();
    if (keys.has(k)) continue;
    keys.add(k); have.push(e); added++;
  }
  if (added) _writeServersDat(toFile, have);
  return added;
}

// Played servers first (newest on top), then the rest of the saved lists.
function _listKnownServers() {
  let installations = [];
  try { installations = readInstallations(); } catch (_) {}
  const lists = installations.map(inst => _readServersDat(path.join(getInstallGameDir(inst.id), 'servers.dat')));
  const savedKeys = new Set();
  for (const list of lists) for (const e of list) {
    const t = _parseServerAddress(e.address);
    if (t) savedKeys.add(_serverKey(t.host, t.port));
  }

  // A played server that was in a multiplayer list and no longer is in any
  // was deleted in the game: it leaves the cards too, together with the
  // regional hosts of the same network that were only passed through.
  let recents = _readRecentServers();
  const gone = new Set();
  let changed = false;
  recents = recents.filter((r) => {
    if (savedKeys.has(r.address)) { if (!r.saved) { r.saved = true; changed = true; } return true; }
    if (r.saved) { gone.add(_serverGroup(r.address)); changed = true; return false; }
    return true;
  });
  if (gone.size) {
    const savedGroups = new Set(Array.from(savedKeys, _serverGroup));
    recents = recents.filter(r => !(gone.has(_serverGroup(r.address)) && !savedGroups.has(_serverGroup(r.address))));
  }
  if (changed) _writeJsonSafe(RECENT_SERVERS_FILE, recents);

  const byKey = new Map();
  for (const r of recents) {
    const t = _parseServerAddress(r.address);
    if (!t) continue;
    byKey.set(_serverKey(t.host, t.port), { address: r.address, name: '', icon: null, lastPlayed: r.lastPlayed || 0 });
  }
  for (const list of lists) {
    for (const e of list) {
      const t = _parseServerAddress(e.address);
      if (!t || _isLocalHost(t.host)) continue;
      const key = _serverKey(t.host, t.port);
      const have = byKey.get(key);
      if (have) {
        if (!have.name && e.name) have.name = e.name;
        if (!have.icon && e.icon) have.icon = e.icon;
      } else {
        byKey.set(key, { address: key, name: e.name, icon: e.icon, lastPlayed: 0, saved: true });
      }
      byKey.get(key).saved = true;
    }
  }
  // Networks hand players on to regional hosts (naw.example.com,
  // fra.example.com, ...), and each hop is logged. One card per network:
  // the ones in the multiplayer list if there are any, else the newest.
  const groups = new Map();
  for (const e of byKey.values()) {
    const g = _serverGroup(e.address);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(e);
  }
  const out = [];
  for (const list of groups.values()) {
    list.sort((a, b) => b.lastPlayed - a.lastPlayed);
    const saved = list.filter(e => e.saved);
    if (saved.length) { saved[0].lastPlayed = list[0].lastPlayed; out.push(...saved); }
    else out.push(list[0]);
  }
  const icons = _serverIcons();
  return out.sort((a, b) => b.lastPlayed - a.lastPlayed).slice(0, 24)
    .map(({ address, name, icon, lastPlayed }) => ({
      address, name, lastPlayed,
      icon: icon || icons[address] || icons[_serverGroup(address)] || null,
    }));
}

// ── Asking a server for its status ourselves ──
// The same "server list ping" the game's multiplayer screen sends: it
// returns the player count and the server's icon. Icons are kept on disk,
// so a card still has its picture when the server is down or the player
// is offline.
const SERVER_ICONS_FILE = path.join(DATA_DIR, 'server-icons.json');
let _serverIconCache = null;
function _serverIcons() {
  if (!_serverIconCache) {
    const o = _readJsonSafe(SERVER_ICONS_FILE);
    _serverIconCache = o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  }
  return _serverIconCache;
}
function _rememberServerIcon(key, icon) {
  const cache = _serverIcons();
  if (cache[key] === icon) return;
  cache[key] = icon;
  const keys = Object.keys(cache);
  if (keys.length > 80) delete cache[keys[0]];
  _writeJsonSafe(SERVER_ICONS_FILE, cache);
}

function _mcVarInt(n) {
  const out = [];
  n >>>= 0;
  do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n);
  return Buffer.from(out);
}
function _mcReadVarInt(buf, at) {
  let v = 0, shift = 0, i = at;
  for (;;) {
    if (i >= buf.length) return null;              // not all here yet
    const b = buf[i++];
    v |= (b & 0x7f) << shift;
    if (!(b & 0x80)) return { value: v >>> 0, next: i };
    shift += 7;
    if (shift > 35) throw new Error('bad varint');
  }
}

async function _mcResolve(host, port) {
  // Most networks publish their real host and port in a SRV record.
  if (port === 25565 && !/^[\d.]+$/.test(host)) {
    try {
      const recs = await require('dns').promises.resolveSrv('_minecraft._tcp.' + host);
      if (recs && recs.length) return { host: recs[0].name, port: recs[0].port };
    } catch (_) {}
  }
  return { host, port };
}

function _mcPingOnce(target, host, port, timeoutMs) {
  return new Promise((resolve, reject) => {
    const net = require('net');
    let done = false, buf = Buffer.alloc(0);
    const finish = (err, val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sock.destroy();
      err ? reject(err) : resolve(val);
    };
    const timer = setTimeout(() => finish(new Error('timeout')), timeoutMs);
    const sock = net.connect({ host: target.host, port: target.port });
    sock.on('error', (e) => finish(e));
    sock.on('connect', () => {
      const hostBytes = Buffer.from(host, 'utf8');
      const portBytes = Buffer.alloc(2); portBytes.writeUInt16BE(port);
      // Handshake (protocol -1 = "just asking"), next state 1 = status.
      const body = Buffer.concat([_mcVarInt(0x00), _mcVarInt(-1), _mcVarInt(hostBytes.length), hostBytes, portBytes, _mcVarInt(1)]);
      sock.write(Buffer.concat([_mcVarInt(body.length), body, Buffer.from([0x01, 0x00])]));
    });
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (buf.length > 2 * 1024 * 1024) return finish(new Error('response too large'));
      try {
        const len = _mcReadVarInt(buf, 0);
        if (!len || buf.length < len.next + len.value) return;
        const id = _mcReadVarInt(buf, len.next);
        const strLen = _mcReadVarInt(buf, id.next);
        finish(null, JSON.parse(buf.toString('utf8', strLen.next, strLen.next + strLen.value)));
      } catch (e) { finish(e); }
    });
  });
}

let _pingRunning = 0;
const _pingWaiting = [];
function _pingQueue(job) {
  return new Promise((resolve, reject) => {
    const run = () => {
      _pingRunning++;
      job().then(resolve, reject).finally(() => {
        _pingRunning--;
        const next = _pingWaiting.shift();
        if (next) next();
      });
    };
    if (_pingRunning < 4) run(); else _pingWaiting.push(run);
  });
}

// { online, players, max, icon } for one address; icon may come from the
// disk cache or, for a regional or verification host of a network
// (eu.example.net), from the network's main address.
async function _pingServer(address) {
  const t = _parseServerAddress(address);
  if (!t) return null;
  const key = _serverKey(t.host, t.port);
  // A few at a time, and a second try: a burst of pings at once loses some.
  const ask = (host, port) => _pingQueue(async () => {
    const target = await _mcResolve(host, port);
    try { return await _mcPingOnce(target, host, port, 4000); }
    catch (_) { return await _mcPingOnce(target, host, port, 6000); }
  });
  const out = { online: false, players: 0, max: 0, icon: null };
  try {
    const st = await ask(t.host, t.port);
    out.online = true;
    out.players = Number(st?.players?.online) || 0;
    out.max = Number(st?.players?.max) || 0;
    if (typeof st?.favicon === 'string' && st.favicon.startsWith('data:image/png;base64,') && st.favicon.length < 90000) {
      out.icon = st.favicon.replace(/\s+/g, '');
      _rememberServerIcon(key, out.icon);
    }
  } catch (_) {}
  if (!out.icon) out.icon = _serverIcons()[key] || null;
  if (!out.icon) {
    const base = _serverGroup(key);
    if (base !== key) {
      out.icon = _serverIcons()[base] || null;
      if (!out.icon) {
        try {
          const st = await ask(base, 25565);
          if (typeof st?.favicon === 'string' && st.favicon.startsWith('data:image/png;base64,') && st.favicon.length < 90000) {
            out.icon = st.favicon.replace(/\s+/g, '');
            _rememberServerIcon(base, out.icon);
          }
        } catch (_) {}
      }
    }
  }
  return out;
}

// Hosting domains where every subdomain is somebody else's server.
const _SHARED_HOSTS = /(^|\.)(mc\.gg|minehut\.gg|modrinth\.gg|aternos\.me|exaroton\.me|falixsrv\.me|ploudos\.me|feathermc\.gg|play\.hosting|joinmc\.link|progamer\.me|mcserver\.us)$/;
function _serverGroup(address) {
  const host = String(address).replace(/:\d+$/, '');
  if (/^[\d.]+$/.test(host) || _SHARED_HOSTS.test(host)) return address;
  return host.split('.').slice(-2).join('.');
}

// The active player's skin as a data URL, for the animated model on the
// home page (a data URL keeps WebGL clear of cross-origin rules).
const _skinTextureCache = new Map(); // lowercase name → { at, value }
const STEVE_TEXTURE = 'https://textures.minecraft.net/texture/31f477eb1a7beee631c2ca64d06f8f68fa93a3386d04452ab27f43acdf1b60cb';

async function _fetchSkinTexture(username) {
  const name = String(username || '').trim();
  const key = name.toLowerCase();
  const hit = _skinTextureCache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.value;
  let skinUrl = null, slim = false;
  if (/^[A-Za-z0-9_]{1,16}$/.test(name)) {
    try {
      const profile = await httpGet('https://api.mojang.com/users/profiles/minecraft/' + encodeURIComponent(name));
      if (profile && profile.id) {
        const sess = await httpGet('https://sessionserver.mojang.com/session/minecraft/profile/' + profile.id);
        const prop = sess && sess.properties && sess.properties.find(p => p.name === 'textures');
        if (prop) {
          const skin = JSON.parse(Buffer.from(prop.value, 'base64').toString('utf8')).textures?.SKIN;
          if (skin && skin.url) { skinUrl = skin.url.replace(/^http:/, 'https:'); slim = skin.metadata?.model === 'slim'; }
        }
      }
    } catch (_) {}
  }
  const res = await fetch(skinUrl || STEVE_TEXTURE);
  if (!res.ok) throw new Error('skin download failed: ' + res.status);
  const bytes = Buffer.from(await res.arrayBuffer());
  // `id` is the skin's own id at Mojang: it changes whenever the player
  // changes skin, so pictures asked for by id are never an old copy.
  const id = skinUrl ? (/\/texture\/([0-9a-f]{20,64})$/i.exec(skinUrl) || [])[1] || null : null;
  const value = { dataUrl: 'data:image/png;base64,' + bytes.toString('base64'), slim, isDefault: !skinUrl, id };
  _skinTextureCache.set(key, { at: Date.now(), value });
  return value;
}

function _looksLikeConnectFailure(text) {
  return /getsockopt|Connection refused|Connection timed out|failed to connect to the server|UnknownHostException|Unknown host/i.test(text);
}

async function _diagnoseServerConnection(launchId) {
  const target = _lastConnectTarget.get(launchId);
  if (!target) return;
  const key = launchId + ':' + target.host + ':' + target.port;
  if (_diagInflight.has(key)) return;
  _diagInflight.add(key);
  setTimeout(() => _diagInflight.delete(key), 30000);
  const dns = require('dns');
  const net = require('net');
  const label = `${target.host}:${target.port}`;
  let addresses = [];
  try {
    addresses = await new Promise((resolve, reject) => dns.lookup(target.host, { all: true }, (e, a) => e ? reject(e) : resolve(a || [])));
  } catch (_) {}
  if (!addresses.length) {
    _mcToast(`Can't find server "${target.host}" — the address doesn't exist. Check the spelling.`, 'error');
    _mcConsole(`[NET] DNS lookup failed for ${target.host}: address not found`, 'error');
    return;
  }
  // Try each kind of address the server has, separately: a PC can have
  // working IPv6 and no IPv4 (or the other way round).
  const tryFamily = (family) => new Promise((resolve) => {
    if (!addresses.some(a => a.family === family)) return resolve(null);
    const s = net.createConnection({ host: target.host, port: target.port, family });
    const done = (ok) => { try { s.destroy(); } catch (_) {} resolve(ok); };
    s.setTimeout(4000, () => done(false));
    s.on('connect', () => done(true));
    s.on('error', () => done(false));
  });
  const [v4, v6] = await Promise.all([tryFamily(4), tryFamily(6)]);
  const found = addresses.map(a => a.address).join(', ');
  const result = (r) => r === null ? 'no address' : r ? 'reachable' : 'no answer';
  _mcConsole(`[NET] ${label}: addresses ${found}. IPv4: ${result(v4)}, IPv6: ${result(v6)}.`, 'error');
  if (v4 || v6) {
    _mcToast(`${label} can be reached from this PC, but the game could not connect. Something on this PC is stopping the game's Java: allow java.exe (in the IceyClient\\java folder) in your firewall or antivirus, and switch off any VPN to test.`, 'error');
    _mcConsole(`[NET] The launcher reached ${label}, so the network and the server are fine. The game's Java process is what can't get out (firewall, antivirus or VPN).`, 'error');
  } else {
    _mcToast(`${label} is not answering — the server is offline or that port is closed. If no server at all works, check the internet connection of this PC.`, 'error');
    _mcConsole(`[NET] ${label}: found in DNS but no answer within 4 s → server offline, wrong port, or this PC is offline.`, 'error');
  }
}

function _fetchJson(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const doRequest = (requestUrl, redirects) => {
      if (redirects > 5) return reject(new Error('Too many redirects'));
      const proto = requestUrl.startsWith('https') ? https : http;
      const req = proto.get(requestUrl, { headers: { 'User-Agent': 'IceyClient/1.0.0', 'Accept': 'application/json' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return doRequest(res.headers.location, redirects + 1);
        }
        let data = '';
        res.on('data', (c) => data += c);
        res.on('end', () => {
          if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
          try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
        });
        res.on('error', reject);
      });
      req.on('error', reject);
      req.setTimeout(timeoutMs || 15000, () => { req.destroy(); reject(new Error('timeout')); });
    };
    doRequest(url, 0);
  });
}

// POST a JSON body to Modrinth (needs a User-Agent) and parse the reply.
function _modrinthPostJson(url, obj, timeoutMs) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(obj);
    const parsed = new URL(url);
    const req = https.request({
      hostname: parsed.hostname, path: parsed.pathname + parsed.search, method: 'POST',
      headers: { 'User-Agent': 'IceyClient/1.0.0', 'Accept': 'application/json', 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }, (res) => {
      let data = '';
      res.on('data', (c) => data += c);
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
      res.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(timeoutMs || 20000, () => { req.destroy(); reject(new Error('timeout')); });
    req.write(body);
    req.end();
  });
}

function _sha1File(filePath) {
  try { return crypto.createHash('sha1').update(fs.readFileSync(filePath)).digest('hex'); } catch (_) { return null; }
}

// Java major demanded by a "java" depends entry (">=22" → 22), else 0.
function _javaNeedOf(dependsJava) {
  const list = Array.isArray(dependsJava) ? dependsJava : (dependsJava ? [dependsJava] : []);
  let best = 0;
  for (const cond of list) {
    const m = String(cond).match(/>=?\s*(\d+)/);
    if (m) best = Math.max(best, parseInt(m[1], 10));
  }
  return best;
}

// Read fabric.mod.json out of a jar → { id, name, version, depends, breaks,
// provides, javaNeed } or null. Nested jars (Jar-in-Jar, e.g. C2ME's
// sub-modules) are folded in: their ids count as provided, and the highest
// Java they ask for becomes javaNeed.
function _readFabricModMeta(jarPath) {
  try {
    const buf = fs.readFileSync(jarPath);
    return _readFabricModMetaFromBuffer(buf, 0);
  } catch (_) { return null; }
}

function _readFabricModMetaFromBuffer(buf, depth) {
  const raw = _extractFileFromZip(buf, 'fabric.mod.json');
  if (!raw) return null;
  let meta;
  try { meta = JSON.parse(raw.toString('utf-8')); } catch (_) { return null; }
  const out = {
    id: meta.id || null, name: meta.name || null, version: meta.version || null,
    depends: meta.depends || {}, breaks: meta.breaks || {},
    provides: Array.isArray(meta.provides) ? meta.provides.slice() : [],
    javaNeed: _javaNeedOf((meta.depends || {}).java),
  };
  if (depth < 2 && Array.isArray(meta.jars)) {
    for (const j of meta.jars) {
      if (!j || !j.file) continue;
      try {
        const inner = _extractFileFromZip(buf, j.file);
        if (!inner) continue;
        const sub = _readFabricModMetaFromBuffer(inner, depth + 1);
        if (!sub) continue;
        if (sub.id && sub.id !== out.id && !out.provides.includes(sub.id)) out.provides.push(sub.id);
        for (const p of sub.provides) if (!out.provides.includes(p)) out.provides.push(p);
        out.javaNeed = Math.max(out.javaNeed, sub.javaNeed || 0);
      } catch (_) {}
    }
  }
  return out;
}

// Minecraft 26.1 dropped intermediary mappings. Since v1.86.83 the Icey mod
// is built per era (see mod/build.gradle), so this only decides wording now.
function _isYarnEraVersion(mcVersion) {
  try { return _parseVersion(mcVersion)[0] < 26; } catch (_) { return true; }
}

// ── Java runtime management ──────────────────────────────────────────
// Minecraft 1.21+ needs Java 21, and the 26.x line needs Java 25. The
// version JSON tells us the required major; we make sure the java we
// spawn is at least that, downloading a Temurin JRE into DATA_DIR/java
// when nothing on the machine qualifies.
// { major, arch } of a JVM. arch is the JVM's own architecture ("aarch64",
// "x86_64", "amd64"), which on Apple Silicon tells us whether the game
// would run natively or through Rosetta.
const _javaInfoCache = new Map();
function _javaInfoOf(javaPath) {
  if (_javaInfoCache.has(javaPath)) return _javaInfoCache.get(javaPath);
  let info = { major: 0, arch: null };
  try {
    const r = require('child_process').spawnSync(javaPath, ['-XshowSettings:properties', '-version'], { encoding: 'utf-8', timeout: 10000 });
    const text = (r.stderr || '') + (r.stdout || '');
    const m = text.match(/version "(\d+)(?:\.(\d+))?/);
    if (m) { const a = parseInt(m[1], 10); info.major = a === 1 ? parseInt(m[2] || '0', 10) : a; }
    const arch = text.match(/os\.arch\s*=\s*(\S+)/);
    if (arch) info.arch = arch[1].toLowerCase();
  } catch (_) {}
  _javaInfoCache.set(javaPath, info);
  return info;
}
function _javaMajorOf(javaPath) { return _javaInfoOf(javaPath).major; }

// Architecture the JVM should have to run natively on this machine, or
// null when it doesn't matter. Only Apple Silicon is special-cased: an
// Intel JDK works there via Rosetta but starts and renders far slower.
function _wantJavaArch() {
  return (process.platform === 'darwin' && process.arch === 'arm64') ? 'aarch64' : null;
}
function _javaArchOk(info) {
  const want = _wantJavaArch();
  return !want || !info.arch || info.arch === want;
}

function _javaBinName() { return process.platform === 'win32' ? 'java.exe' : 'java'; }

// Find a java binary somewhere under `root` (depth-limited).
function _findJavaBinUnder(root, depth) {
  if (!root || !fs.existsSync(root)) return null;
  const direct = [
    path.join(root, 'bin', _javaBinName()),
    path.join(root, 'Contents', 'Home', 'bin', _javaBinName()),
  ];
  for (const p of direct) if (fs.existsSync(p)) return p;
  if (depth <= 0) return null;
  try {
    for (const entry of fs.readdirSync(root)) {
      const sub = path.join(root, entry);
      try { if (!fs.statSync(sub).isDirectory()) continue; } catch (_) { continue; }
      const found = _findJavaBinUnder(sub, depth - 1);
      if (found) return found;
    }
  } catch (_) {}
  return null;
}

function _findJavaWithMajor(required) {
  const candidates = [];
  const pushDirChildren = (base) => {
    try {
      if (!base || !fs.existsSync(base)) return;
      for (const entry of fs.readdirSync(base)) {
        const bin = _findJavaBinUnder(path.join(base, entry), 1);
        if (bin) candidates.push(bin);
      }
    } catch (_) {}
  };
  // Runtimes we downloaded ourselves
  pushDirChildren(path.join(DATA_DIR, 'java'));
  if (process.platform === 'darwin') {
    try {
      const home = execSync(`/usr/libexec/java_home -v ${required} 2>/dev/null`, { encoding: 'utf-8', timeout: 8000 }).trim();
      if (home) candidates.push(path.join(home, 'bin', 'java'));
    } catch (_) {}
    pushDirChildren('/Library/Java/JavaVirtualMachines');
    pushDirChildren(path.join(os.homedir(), 'Library', 'Java', 'JavaVirtualMachines'));
    pushDirChildren('/opt/homebrew/opt');
  } else if (process.platform === 'win32') {
    const pf = [process.env.PROGRAMFILES || 'C:\\Program Files', process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)'];
    for (const base of pf) {
      for (const vendor of ['Java', 'Eclipse Adoptium', 'Microsoft', 'Zulu', 'BellSoft', 'Amazon Corretto', 'Eclipse Foundation']) {
        pushDirChildren(path.join(base, vendor));
      }
    }
  } else {
    pushDirChildren('/usr/lib/jvm');
    pushDirChildren('/usr/lib64/jvm');
    pushDirChildren('/opt');
  }
  // Prefer a native-arch JVM, then the lowest major that still qualifies.
  const seen = new Set();
  let best = null;
  for (const bin of candidates) {
    if (seen.has(bin)) continue;
    seen.add(bin);
    const info = _javaInfoOf(bin);
    if (info.major < required) continue;
    const score = (_javaArchOk(info) ? 0 : 1000) + info.major;
    if (!best || score < best.score) best = { bin, score };
  }
  return best ? best.bin : null;
}

// Unpacks a .tar.gz or .zip. Arguments go to the program directly (no
// shell), so a path with spaces, quotes or an ampersand cannot break it.
// On Windows the system bsdtar is named by its full path: a `tar` earlier
// on PATH (Git for Windows ships GNU tar) reads "C:\..." as a remote host
// and cannot open zips. Windows older than 10 1803 has no tar at all, so
// PowerShell is the fallback there.
function _extractArchive(archive, destDir) {
  const opts = { timeout: 180000, stdio: 'ignore', windowsHide: true };
  if (process.platform !== 'win32') {
    execFileSync('tar', ['-xf', archive, '-C', destDir], opts);
    return;
  }
  const sysTar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  if (fs.existsSync(sysTar)) {
    try { execFileSync(sysTar, ['-xf', archive, '-C', destDir], opts); return; } catch (_) { /* fall through to PowerShell */ }
  }
  const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
    `Expand-Archive -LiteralPath ${q(archive)} -DestinationPath ${q(destDir)} -Force`], opts);
}

// Fetches a Java archive and tells the pages how far it is (the launch
// button and Settings show it).
async function _fetchJava(major, url, archive) {
  let last = -1;
  const tell = (percent) => { if (percent !== last) { last = percent; try { broadcast('mc-event', { type: 'java-progress', major, percent }); } catch (_) {} } };
  tell(0);
  try { await downloadFile(url, archive, tell); }
  finally { try { broadcast('mc-event', { type: 'java-progress', major, percent: null }); } catch (_) {} }
}

async function _downloadJavaRuntime(required) {
  const osName = process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'windows' : 'linux';
  const arch = process.arch === 'arm64' ? 'aarch64' : 'x64';
  const url = `https://api.adoptium.net/v3/binary/latest/${required}/ga/${osName}/${arch}/jre/hotspot/normal/eclipse`;
  const javaRoot = path.join(DATA_DIR, 'java');
  const destDir = path.join(javaRoot, `jre-${required}`);
  const archive = path.join(javaRoot, `jre-${required}.` + (osName === 'windows' ? 'zip' : 'tar.gz'));
  fs.mkdirSync(javaRoot, { recursive: true });
  await _fetchJava(required, url, archive);
  try { fs.rmSync(destDir, { recursive: true, force: true }); } catch (_) {}
  fs.mkdirSync(destDir, { recursive: true });
  _extractArchive(archive, destDir);
  try { fs.unlinkSync(archive); } catch (_) {}
  const bin = _findJavaBinUnder(destDir, 3);
  if (!bin) throw new Error('Downloaded runtime has no java binary');
  if (process.platform !== 'win32') { try { fs.chmodSync(bin, 0o755); } catch (_) {} }
  return bin;
}

function _isLegacyFabricVersion(mcVersion) {
  try { return /^1\.\d/.test(String(mcVersion)) && _compareVersions(_parseVersion(mcVersion), _parseVersion('1.13.2')) <= 0; } catch (_) { return false; }
}

function _usesLwjgl2(versionJson) {
  return ((versionJson && versionJson.libraries) || []).some(l => /^org\.lwjgl\.lwjgl:lwjgl:2\./.test((l && l.name) || ''));
}

// Java 8 for Minecraft 1.12.2 and older, kept in its own folder so that
// the search for "Java N or newer" never has to tell the two apart by
// name. On an Apple-chip Mac it is the Intel build: LWJGL 2 only ships
// Intel libraries, and a Java process cannot load those natively.
async function _ensureLegacyJava() {
  return _ensureOwnJava(8, (process.platform === 'darwin' || process.arch !== 'arm64') ? 'x64' : 'aarch64');
}

// Minecraft 1.13 to 1.18.2 draws through an LWJGL 3 that Mojang only ships
// for Intel Macs; the first Apple-chip libraries came with 1.19. On an
// Apple chip those versions need an Intel Java, or they stop at once with
// "Failed to locate library: liblwjgl.dylib".
function _needsIntelJava(versionJson) {
  if (process.platform !== 'darwin' || !(process.arch === 'arm64' || app.runningUnderARM64Translation)) return false;
  const libs = (versionJson && versionJson.libraries) || [];
  return libs.some(l => /^org\.lwjgl:lwjgl:3\./.test((l && l.name) || '')) && !JSON.stringify(libs).includes('natives-macos-arm64');
}
// Java 8 for the versions made for it, the long-lived 17 for the ones asking for 16 or 17.
function _ensureIntelJava(required) {
  return _ensureOwnJava(required <= 8 ? 8 : required <= 17 ? 17 : required <= 21 ? 21 : 25, 'x64');
}

// Exactly this Java for exactly this kind of processor, in a folder of its own.
async function _ensureOwnJava(major, arch) {
  const mac = process.platform === 'darwin';
  if (mac && arch === 'x64' && process.arch === 'arm64' && !fs.existsSync('/Library/Apple/usr/libexec/oah/libRosettaRuntime')) {
    throw new Error('NEEDS_ROSETTA');
  }
  const javaRoot = path.join(DATA_DIR, 'java');
  const destDir = path.join(javaRoot, 'jre-' + major + '-' + arch);
  const have = _findJavaBinUnder(destDir, 3);
  if (have && _javaMajorOf(have) === major) return have;
  const osName = mac ? 'mac' : process.platform === 'win32' ? 'windows' : 'linux';
  const url = `https://api.adoptium.net/v3/binary/latest/${major}/ga/${osName}/${arch}/jre/hotspot/normal/eclipse`;
  const archive = path.join(javaRoot, 'jre-' + major + '-' + arch + '.' + (osName === 'windows' ? 'zip' : 'tar.gz'));
  _mcToast(`Downloading Java ${major} for this old Minecraft version (one-time, ~45 MB)…`, 'info');
  _mcConsole(`Downloading Java ${major} from Adoptium…`, 'info');
  fs.mkdirSync(javaRoot, { recursive: true });
  try {
    await _fetchJava(major, url, archive);
  } catch (e) {
    log('error', `[JAVA] Java ${major} download failed: ` + e.message);
    throw new Error(`JAVA_TOO_OLD:${major}:0`);
  }
  try { fs.rmSync(destDir, { recursive: true, force: true }); } catch (_) {}
  fs.mkdirSync(destDir, { recursive: true });
  _extractArchive(archive, destDir);
  try { fs.unlinkSync(archive); } catch (_) {}
  const bin = _findJavaBinUnder(destDir, 3);
  if (!bin) throw new Error(`Downloaded Java ${major} has no java binary`);
  if (process.platform !== 'win32') { try { fs.chmodSync(bin, 0o755); } catch (_) {} }
  _javaInfoCache.delete(bin);
  _mcConsole(`Java ${major} installed at ` + bin, 'info');
  return bin;
}

async function ensureJavaForVersion(javaPath, requiredMajor) {
  if (!requiredMajor) return javaPath;
  const info = javaPath ? _javaInfoOf(javaPath) : { major: 0, arch: null };
  const current = info.major;
  if (current >= requiredMajor && _javaArchOk(info)) return javaPath;

  if (current >= requiredMajor) {
    // Right version, wrong architecture (Intel JDK on Apple Silicon →
    // Rosetta). Swap to a native one if we can; otherwise keep going slow.
    _mcConsole(`Java at ${javaPath} is an Intel build running under Rosetta — looking for a native Apple Silicon Java (much faster)`, 'warn');
    const found = _findJavaWithMajor(requiredMajor);
    if (found && _javaArchOk(_javaInfoOf(found))) {
      _mcConsole('Using native Java ' + _javaMajorOf(found) + ' at ' + found, 'info');
      return found;
    }
    _mcToast(`Downloading native Apple Silicon Java ${requiredMajor} (one-time, ~50 MB) — Minecraft will start and run much faster`, 'info');
    try {
      const bin = await _downloadJavaRuntime(requiredMajor);
      _mcConsole('Native Java ' + requiredMajor + ' installed at ' + bin, 'info');
      return bin;
    } catch (e) {
      log('warn', '[JAVA] Native runtime download failed: ' + e.message);
      _mcConsole('Could not download a native Java (' + e.message + ') — continuing with the Intel one', 'warn');
      return javaPath;
    }
  }

  log('info', `[JAVA] Need Java ${requiredMajor}, have ${current || 'none'} — searching`);
  _mcConsole(`This Minecraft version needs Java ${requiredMajor} (found Java ${current || 'none'}) — looking for a newer runtime`, 'warn');
  const found = _findJavaWithMajor(requiredMajor);
  if (found && _javaArchOk(_javaInfoOf(found))) {
    _mcConsole('Using Java ' + _javaMajorOf(found) + ' at ' + found, 'info');
    return found;
  }
  _mcToast(`Downloading Java ${requiredMajor} runtime (one-time, ~50 MB)…`, 'info');
  _mcConsole(`Downloading Java ${requiredMajor} from Adoptium…`, 'info');
  try {
    const bin = await _downloadJavaRuntime(requiredMajor);
    _mcConsole('Java ' + requiredMajor + ' installed at ' + bin, 'info');
    return bin;
  } catch (e) {
    log('error', '[JAVA] Runtime download failed: ' + e.message);
    if (found) return found;             // an Intel one on an Apple chip: slower, but it runs
    throw new Error(`JAVA_TOO_OLD:${requiredMajor}:${current}`);
  }
}

// ── Modrinth resolution with on-disk cache ────────────────────────────
// DATA_DIR/modcache/resolve/<mcVersion>/<key>.json  → cached resolution
// DATA_DIR/modcache/files/<filename>                → downloaded jar/zip
// DATA_DIR/modcache/projects.json                   → project id → slug/title
const MODCACHE_DIR = path.join(DATA_DIR, 'modcache');
const MODCACHE_TTL_MS = 3 * 24 * 60 * 60 * 1000;
// Dependencies the launcher already provides another way (Fabric API is
// block 2 of the launch flow) or that aren't real mods.
const MODRINTH_SKIP_DEPS = new Set(['P7dR8mSH' /* fabric-api */]);

function _readJsonSafe(p) { try { return JSON.parse(fs.readFileSync(p, 'utf-8')); } catch (_) { return null; } }
function _writeJsonSafe(p, obj) { try { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(obj, null, 2)); } catch (_) {} }

async function _modrinthProjectInfo(projectIdOrSlug) {
  const cachePath = path.join(MODCACHE_DIR, 'projects.json');
  const cache = _readJsonSafe(cachePath) || {};
  if (cache[projectIdOrSlug]) return cache[projectIdOrSlug];
  const p = await _fetchJson(`https://api.modrinth.com/v2/project/${encodeURIComponent(projectIdOrSlug)}`);
  const info = { id: p.id, slug: p.slug, title: p.title, type: p.project_type };
  cache[projectIdOrSlug] = info; cache[p.id] = info; cache[p.slug] = info;
  _writeJsonSafe(cachePath, cache);
  return info;
}

// Resolve the newest Modrinth version of a project for a given MC version.
// loader: 'fabric' for mods, null for resource/shader packs. Returns
// { projectId, slug, title, filename, url, sha1, versionId, versionNumber,
//   dependencies:[{project_id, dependency_type}] } or null when the project
// simply has no build for that MC version.
async function _resolveModForMc(projectIdOrSlug, mcVersion, loader) {
  const key = String(projectIdOrSlug).replace(/[^a-z0-9_\-]/gi, '_') + (loader ? '' : '.any');
  const cachePath = path.join(MODCACHE_DIR, 'resolve', mcVersion, key + '.json');
  const cached = _readJsonSafe(cachePath);
  if (cached && cached.checkedAt && (Date.now() - cached.checkedAt) < MODCACHE_TTL_MS) return cached.result;
  let url = `https://api.modrinth.com/v2/project/${encodeURIComponent(projectIdOrSlug)}/version?game_versions=[%22${encodeURIComponent(mcVersion)}%22]`;
  if (loader) url += `&loaders=[%22${loader}%22]`;
  try {
    const versions = await _fetchJson(url);
    let result = null;
    if (Array.isArray(versions) && versions.length > 0) {
      const v = versions.find(x => x.version_type === 'release') || versions[0];
      const file = (v.files || []).find(f => f.primary) || (v.files || [])[0];
      if (file && file.url && file.filename) {
        let slug = null, title = null;
        try { const info = await _modrinthProjectInfo(v.project_id); slug = info.slug; title = info.title; } catch (_) {}
        result = {
          projectId: v.project_id, slug, title,
          filename: file.filename, url: file.url, sha1: file.hashes?.sha1 || null,
          versionId: v.id, versionNumber: v.version_number, versionType: v.version_type,
          dependencies: (v.dependencies || []).map(d => ({ project_id: d.project_id, dependency_type: d.dependency_type })),
        };
      }
    }
    _writeJsonSafe(cachePath, { checkedAt: Date.now(), result });
    return result;
  } catch (e) {
    log('warn', `[MODRINTH] resolve ${projectIdOrSlug} for ${mcVersion} failed: ${e.message}`);
    // Offline: reuse whatever we resolved last time, however old.
    if (cached) return cached.result;
    throw e;
  }
}

// Every Modrinth version of a project for one MC version (newest first),
// in the same shape _resolveModForMc returns. Cached like resolutions.
async function _listModVersionsForMc(projectIdOrSlug, mcVersion, loader) {
  const key = String(projectIdOrSlug).replace(/[^a-z0-9_\-]/gi, '_') + (loader ? '' : '.any') + '.list';
  const cachePath = path.join(MODCACHE_DIR, 'resolve', mcVersion, key + '.json');
  const cached = _readJsonSafe(cachePath);
  if (cached && cached.checkedAt && (Date.now() - cached.checkedAt) < MODCACHE_TTL_MS) return cached.list;
  let url = `https://api.modrinth.com/v2/project/${encodeURIComponent(projectIdOrSlug)}/version?game_versions=[%22${encodeURIComponent(mcVersion)}%22]`;
  if (loader) url += `&loaders=[%22${loader}%22]`;
  try {
    const versions = await _fetchJson(url);
    const list = [];
    for (const v of (Array.isArray(versions) ? versions : [])) {
      const file = (v.files || []).find(f => f.primary) || (v.files || [])[0];
      if (!file || !file.url || !file.filename) continue;
      list.push({
        projectId: v.project_id, filename: file.filename, url: file.url, sha1: file.hashes?.sha1 || null,
        versionId: v.id, versionNumber: v.version_number, versionType: v.version_type, date: v.date_published,
        dependencies: (v.dependencies || []).map(d => ({ project_id: d.project_id, dependency_type: d.dependency_type })),
      });
    }
    _writeJsonSafe(cachePath, { checkedAt: Date.now(), list });
    return list;
  } catch (e) {
    if (cached) return cached.list;
    throw e;
  }
}

// Download a resolved file into the cache (verifying sha1) and return its path.
async function _ensureCachedFile(res) {
  const cacheFile = path.join(MODCACHE_DIR, 'files', res.filename);
  const ok = fs.existsSync(cacheFile) && (!res.sha1 || _sha1File(cacheFile) === res.sha1);
  if (!ok) {
    await downloadFile(res.url, cacheFile);
    if (res.sha1 && _sha1File(cacheFile) !== res.sha1) {
      try { fs.unlinkSync(cacheFile); } catch (_) {}
      throw new Error('checksum mismatch for ' + res.filename);
    }
  }
  return cacheFile;
}

// Download (or reuse from cache) a resolved file and place it at destPath.
async function _installResolvedFile(res, destPath) {
  const cacheFile = await _ensureCachedFile(res);
  const srcStat = fs.statSync(cacheFile);
  const destStat = fs.existsSync(destPath) ? fs.statSync(destPath) : null;
  if (!destStat || destStat.size !== srcStat.size) {
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.copyFileSync(cacheFile, destPath);
    return true;
  }
  return false;
}

// modId → filename for every jar in modsDir. Built once per pass so the
// duplicate checks below don't re-read a 100-jar folder for every file.
function _buildModIdIndex(modsDir) {
  const idx = new Map();
  try {
    for (const f of fs.readdirSync(modsDir)) {
      if (!f.endsWith('.jar')) continue;
      const meta = _readFabricModMeta(path.join(modsDir, f));
      if (meta && meta.id) idx.set(meta.id, f);
    }
  } catch (_) {}
  return idx;
}

// Find a jar in modsDir whose fabric.mod.json id matches (excluding `except`).
function _findJarByModId(modsDir, modId, except, idx) {
  if (!modId) return null;
  const index = idx || _buildModIdIndex(modsDir);
  const f = index.get(modId);
  if (f && f !== except && fs.existsSync(path.join(modsDir, f))) return f;
  return null;
}

// Highest fabric-loader version any jar in modsDir asks for ("fabricloader": ">=0.18.3").
function _requiredFabricLoader(modsDir) {
  let best = null;
  try {
    for (const f of fs.readdirSync(modsDir)) {
      if (!f.endsWith('.jar')) continue;
      const meta = _readFabricModMeta(path.join(modsDir, f));
      const raw = meta?.depends?.fabricloader;
      const list = Array.isArray(raw) ? raw : (raw ? [raw] : []);
      for (const cond of list) {
        const m = String(cond).match(/>=?\s*v?(\d+\.\d+(?:\.\d+)?)/);
        if (!m) continue;
        if (!best || _compareVersions(_parseVersion(m[1]), _parseVersion(best)) > 0) best = m[1];
      }
    }
  } catch (_) {}
  return best;
}

// Mod ids that come from the loader / game itself, or from Fabric API (block 2).
const BUILTIN_MOD_IDS = new Set(['minecraft', 'java', 'fabricloader', 'fabric-loader', 'fabric', 'fabric-api', 'fabric-api-base', 'mixinextras', 'mixin']);
// Well-known mod id → Modrinth slug pairs where the two differ.
const MOD_ID_TO_MODRINTH = {
  yet_another_config_lib_v3: 'yacl', yet_another_config_lib: 'yacl',
  'cloth-config2': 'cloth-config', cloth_config: 'cloth-config',
  architectury: 'architectury-api', owo: 'owo-lib', forgeconfigapiport: 'forge-config-api-port',
  puzzleslib: 'puzzles-lib', resourcefullib: 'resourceful-lib', 'cardinal-components-base': 'cardinal-components-api',
  ferritecore: 'ferrite-core', fzzy_config: 'fzzy-config', 'placeholder-api': 'placeholder-api',
  'fabric-language-kotlin': 'fabric-language-kotlin', midnightlib: 'midnightlib', modmenu: 'modmenu',
  geckolib: 'geckolib', collective: 'collective', libipn: 'libipn', 'balm-fabric': 'balm', balm: 'balm',
  spectrelib: 'spectrelib', konkrete: 'konkrete', melody: 'melody', improperui: 'improperui',
};

// Map a Fabric mod id (from a jar's depends block) to a Modrinth project.
async function _modrinthProjectForModId(modId) {
  const cachePath = path.join(MODCACHE_DIR, 'projects.json');
  const cache = _readJsonSafe(cachePath) || {};
  const key = 'modid:' + modId;
  if (cache[key] !== undefined) return cache[key];
  let ref = null;
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  try {
    if (MOD_ID_TO_MODRINTH[modId]) ref = MOD_ID_TO_MODRINTH[modId];
    else {
      // Most projects use their mod id as slug.
      try { const info = await _modrinthProjectInfo(modId); if (info && info.type === 'mod') ref = info.slug; } catch (_) {}
      if (!ref) {
        const q = `https://api.modrinth.com/v2/search?query=${encodeURIComponent(modId)}&facets=${encodeURIComponent('[["project_type:mod"],["categories:fabric"]]')}&limit=6`;
        const data = await _fetchJson(q);
        const hits = (data && data.hits) || [];
        const exact = hits.find(h => norm(h.slug) === norm(modId) || norm(h.title) === norm(modId));
        const partial = hits.find(h => norm(modId).length >= 4 && (norm(h.slug).includes(norm(modId)) || norm(modId).includes(norm(h.slug))));
        const hit = exact || partial;
        ref = hit ? hit.slug : null;
      }
    }
  } catch (e) {
    log('warn', '[MODRINTH] modid lookup ' + modId + ': ' + e.message);
    return null; // don't cache network failures
  }
  cache[key] = ref;
  _writeJsonSafe(cachePath, cache);
  return ref;
}

// ── Bundled mods (Settings toggles) ───────────────────────────────────
// Every entry resolves against Modrinth for the installation's exact MC
// version, so they keep working when Mojang ships a new release. Hard
// dependencies come from the Modrinth version metadata and are installed
// as Icey-<slug>.jar. Everything we place is recorded in
// <gameDir>/.icey-managed-mods.json so disabling a toggle removes exactly
// what we added and nothing the user installed themselves.
const BUNDLED_MOD_REGISTRY = [
  { key: 'architectury',     label: 'Architectury',      slug: 'architectury-api', dest: 'IceyArchitectury.jar',     stale: /^architectury.*\.jar$/i,     bundledDir: 'architectury' },
  { key: 'healthindicators', label: 'Health Indicators', slug: 'healthindicators', dest: 'IceyHealthIndicators.jar', stale: /^healthindicators.*\.jar$/i, bundledDir: 'healthindicators' },
  { key: 'skinshuffle',      label: 'SkinShuffle',       slug: 'skinshuffle',      dest: 'IceySkinShuffle.jar',      stale: /skinshuffle/i,              bundledDir: 'skinshuffle' },
  // Performance Boost (Settings toggle). NEVER swept: if the user or a
  // modpack already provides one of these, that copy wins and ours is
  // skipped (see the provided-by check in _ensureBundledMods).
  { key: 'perf', label: 'Sodium',          slug: 'sodium',          dest: 'IceyPerf-sodium.jar',          stale: /^$/, bundledDir: null },
  { key: 'perf', label: 'Lithium',         slug: 'lithium',         dest: 'IceyPerf-lithium.jar',         stale: /^$/, bundledDir: null },
  { key: 'perf', label: 'FerriteCore',     slug: 'ferrite-core',    dest: 'IceyPerf-ferrite-core.jar',    stale: /^$/, bundledDir: null },
  { key: 'perf', label: 'ImmediatelyFast', slug: 'immediatelyfast', dest: 'IceyPerf-immediatelyfast.jar', stale: /^$/, bundledDir: null },
  { key: 'perf', label: 'Entity Culling',  slug: 'entityculling',   dest: 'IceyPerf-entityculling.jar',   stale: /^$/, bundledDir: null },
  { key: 'perf', label: 'Krypton',         slug: 'krypton',         dest: 'IceyPerf-krypton.jar',         stale: /^$/, bundledDir: null },
  { key: 'perf', label: 'Dynamic FPS',     slug: 'dynamic-fps',     dest: 'IceyPerf-dynamic-fps.jar',     stale: /^$/, bundledDir: null },
  // Added 2026-11-27. More Culling skips block faces and leaves nobody can
  // see, BadOptimizations drops work the game repeats every frame, and
  // ScalableLux relights chunks on several cores. ScalableLux only goes in
  // as a stable release: a test build of a lighting engine is not worth it.
  { key: 'perf', label: 'More Culling',     slug: 'moreculling',      dest: 'IceyPerf-moreculling.jar',      stale: /^$/, bundledDir: null },
  { key: 'perf', label: 'BadOptimizations', slug: 'badoptimizations', dest: 'IceyPerf-badoptimizations.jar', stale: /^$/, bundledDir: null },
  { key: 'perf', label: 'ScalableLux',      slug: 'scalablelux',      dest: 'IceyPerf-scalablelux.jar',      stale: /^$/, bundledDir: null, stableOnly: true },
];

function _bundledModDirs(sub) {
  return [
    path.join(__dirname, 'resources', 'mods', sub),
    path.join(process.resourcesPath || '', 'mods', sub),
  ].filter(p => p && fs.existsSync(p));
}

// Offline fallback: a jar shipped inside the app whose declared MC range
// covers this version.
function _bundledJarFor(entry, mcVersion) {
  if (!entry.bundledDir) return null;
  for (const dir of _bundledModDirs(entry.bundledDir)) {
    try {
      for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith('.jar')) continue;
        const meta = _readFabricModMeta(path.join(dir, f));
        const range = meta?.depends?.minecraft;
        if (!range || _satisfiesVersionRange(mcVersion, range)) return path.join(dir, f);
      }
    } catch (_) {}
  }
  return null;
}

async function _ensureBundledMods(installGameDir, mcVersion, enabledKeys) {
  const modsDir = path.join(installGameDir, 'mods');
  fs.mkdirSync(modsDir, { recursive: true });
  const manifestPath = path.join(installGameDir, '.icey-managed-mods.json');
  const manifest = _readJsonSafe(manifestPath) || {};

  // Legacy sweep: stray copies of these mods under other names would
  // duplicate the one we manage → Fabric refuses to boot.
  for (const entry of BUNDLED_MOD_REGISTRY) {
    try {
      for (const f of fs.readdirSync(modsDir)) {
        if (entry.stale.test(f) && f !== entry.dest && !/^Icey/.test(f)) {
          try { fs.unlinkSync(path.join(modsDir, f)); log('info', 'Removed duplicate ' + entry.label + ' jar: ' + f); } catch (_) {}
        }
      }
    } catch (_) {}
  }

  const wanted = new Map(); // dest → { res, label }
  const queue = [];
  const seenProjects = new Set();
  for (const entry of BUNDLED_MOD_REGISTRY) {
    if (enabledKeys.has(entry.key)) queue.push({ ref: entry.slug, dest: entry.dest, label: entry.label, entry, depth: 0 });
  }

  while (queue.length) {
    const item = queue.shift();
    let res = null;
    try {
      res = await _resolveModForMc(item.ref, mcVersion, 'fabric');
    } catch (e) {
      // Network down and nothing cached: fall back to the shipped jar.
      const local = item.entry ? _bundledJarFor(item.entry, mcVersion) : null;
      if (local) {
        res = { projectId: item.ref, slug: item.ref, title: item.label, filename: path.basename(local), localPath: local, dependencies: [] };
        _mcConsole(item.label + ': offline — using bundled jar', 'warn');
      }
    }
    if (!res) {
      _mcConsole(`${item.label} has no build for Minecraft ${mcVersion} yet — skipped`, 'warn');
      continue;
    }
    if (item.entry && item.entry.stableOnly && res.versionType !== 'release') {
      log('info', `[MODS] ${item.label} has no stable build for Minecraft ${mcVersion} yet — skipped`);
      continue;
    }
    if (res.projectId && seenProjects.has(res.projectId)) continue;
    if (res.projectId) seenProjects.add(res.projectId);
    wanted.set(item.dest, { res, label: item.label });
    if (item.depth >= 3) continue;
    for (const dep of (res.dependencies || [])) {
      if (dep.dependency_type !== 'required' || !dep.project_id) continue;
      if (MODRINTH_SKIP_DEPS.has(dep.project_id) || seenProjects.has(dep.project_id)) continue;
      let info = null;
      try { info = await _modrinthProjectInfo(dep.project_id); } catch (_) {}
      const slug = info?.slug || dep.project_id;
      // A dependency that is itself a registry entry keeps its canonical name.
      const reg = BUNDLED_MOD_REGISTRY.find(r => r.slug === slug);
      queue.push({ ref: dep.project_id, dest: reg ? reg.dest : `Icey-${slug}.jar`, label: info?.title || slug, entry: reg || null, depth: item.depth + 1 });
    }
  }

  // Install everything wanted.
  const nextManifest = {};
  const idIndex = _buildModIdIndex(modsDir);
  for (const [dest, { res, label }] of wanted) {
    const destPath = path.join(modsDir, dest);
    try {
      // Look at the jar BEFORE placing it: if the user (or a modpack such
      // as Java & Stuff) already provides the same mod id under another
      // file, keep theirs and don't copy ours — avoids both a duplicate-mod
      // crash and the install/delete churn on every launch.
      const srcFile = res.localPath || await _ensureCachedFile(res);
      const meta = _readFabricModMeta(srcFile);
      const other = meta && meta.id ? _findJarByModId(modsDir, meta.id, dest, idIndex) : null;
      if (other && !/^Icey/.test(other)) {
        if (fs.existsSync(destPath)) { try { fs.unlinkSync(destPath); } catch (_) {} }
        log('info', `[MODS] ${label} already provided by ${other} — skipped`);
        continue;
      }
      let changed = false;
      const s = fs.statSync(srcFile);
      const d = fs.existsSync(destPath) ? fs.statSync(destPath) : null;
      if (!d || d.size !== s.size) { fs.copyFileSync(srcFile, destPath); changed = true; }
      if (meta && meta.id) idIndex.set(meta.id, dest);
      nextManifest[dest] = { slug: res.slug, versionId: res.versionId || null, versionNumber: res.versionNumber || null, mcVersion };
      if (changed) _mcConsole(`${label} ${res.versionNumber ? 'v' + res.versionNumber + ' ' : ''}installed for MC ${mcVersion}`, 'info');
    } catch (e) {
      log('warn', `[MODS] ${label} install failed: ${e.message}`);
      _mcConsole(`${label} install failed: ${e.message}`, 'warn');
    }
  }

  // Second pass: dependencies the jars themselves declare (fabric.mod.json
  // "depends") that Modrinth's metadata left out — e.g. SkinShuffle needs
  // YACL but its Modrinth version doesn't list it. Repeat a few rounds
  // because a dependency can bring its own.
  for (let round = 0; round < 3; round++) {
    const index = _buildModIdIndex(modsDir);
    const missing = new Map();
    for (const dest of Object.keys(nextManifest)) {
      const meta = _readFabricModMeta(path.join(modsDir, dest));
      for (const id of Object.keys(meta?.depends || {})) {
        if (BUILTIN_MOD_IDS.has(id) || id.startsWith('fabric-')) continue;
        const provider = index.get(id);
        if (provider) {
          // Already on disk. If it's one we manage (from a previous launch),
          // carry it into the new manifest so the cleanup below keeps it —
          // unless it was resolved for a different MC version, in which case
          // re-resolve it.
          const prev = manifest[provider];
          if (!prev || prev.mcVersion === mcVersion) {
            if (prev && !nextManifest[provider]) nextManifest[provider] = prev;
            continue;
          }
        }
        if (!missing.has(id)) missing.set(id, dest);
      }
    }
    if (!missing.size) break;
    for (const [id, requiredBy] of missing) {
      const label = requiredBy.replace(/^Icey-?/, '').replace(/\.jar$/, '');
      try {
        const ref = await _modrinthProjectForModId(id);
        if (!ref) { _mcConsole(`${label} needs "${id}" but it couldn't be found on Modrinth — it may not load`, 'warn'); continue; }
        const res = await _resolveModForMc(ref, mcVersion, 'fabric');
        if (!res) { _mcConsole(`${label} needs ${ref}, which has no build for MC ${mcVersion} — it may not load`, 'warn'); continue; }
        const dest = `Icey-${res.slug || ref}.jar`;
        if (nextManifest[dest]) continue;
        const changed = await _installResolvedFile(res, path.join(modsDir, dest));
        nextManifest[dest] = { slug: res.slug, versionId: res.versionId || null, versionNumber: res.versionNumber || null, mcVersion, requiredBy: id };
        if (changed) _mcConsole(`${res.title || ref} ${res.versionNumber ? 'v' + res.versionNumber + ' ' : ''}installed (needed by ${label})`, 'info');
      } catch (e) {
        log('warn', `[MODS] dependency ${id}: ${e.message}`);
      }
    }
  }

  // Remove managed files that are no longer wanted (toggle turned off,
  // dependency no longer needed, or different MC version).
  const legacy = BUNDLED_MOD_REGISTRY.map(e => e.dest);
  const previously = new Set([...Object.keys(manifest), ...legacy]);
  for (const dest of previously) {
    if (nextManifest[dest]) continue;
    const p = path.join(modsDir, dest);
    if (fs.existsSync(p)) {
      try { fs.unlinkSync(p); log('info', 'Removed managed mod: ' + dest); _mcConsole('Removed ' + dest.replace(/^Icey-?/, '').replace(/\.jar$/, ''), 'info'); } catch (_) {}
    }
  }
  _writeJsonSafe(manifestPath, nextManifest);
}

// ── Icey mod jar selection ────────────────────────────────────────────
// CI builds one jar per MC version in the matrix. For versions we don't
// build (1.21.1, 1.21.3, 1.21.7, 1.21.10) pick the closest lower build whose declared
// range still covers the target — the loader accepts it and the compat
// shims inside the mod handle the API drift.
// `kind` picks the jar family: 'client' is the Icey mod, 'scroll' is the
// standalone Scroll Keybinds mod (mod-scroll/, no Icey dependency).
function _pickIceyJar(kind, mcVersion) {
  const prefix = kind === 'scroll' ? 'iceyscroll' : 'iceymod';
  const pattern = new RegExp('^' + prefix + '-mc(.+)-1\\.0\\.0\\.jar$', 'i');
  const dirs = [path.join(__dirname, 'mod', 'build', 'libs'), path.join(__dirname, 'mod-legacy', 'build', 'libs'), path.join(__dirname, 'mod-scroll', 'build', 'libs'), DATA_DIR, path.join(__dirname, 'resources')];
  const found = [];
  for (const dir of dirs) {
    try {
      if (!dir || !fs.existsSync(dir)) continue;
      for (const f of fs.readdirSync(dir)) {
        const m = f.match(pattern);
        if (m) found.push({ ver: m[1], name: f, path: path.join(dir, f) });
      }
    } catch (_) {}
  }
  if (!found.length) return null;
  const exact = found.find(j => j.ver === mcVersion);
  if (exact) return exact;
  const target = _parseVersion(mcVersion);
  const lower = found
    .filter(j => _compareVersions(_parseVersion(j.ver), target) < 0)
    .sort((a, b) => _compareVersions(_parseVersion(b.ver), _parseVersion(a.ver)));
  for (const j of lower) {
    const meta = _readFabricModMeta(j.path);
    const range = meta?.depends?.minecraft;
    if (!range || _satisfiesVersionRange(mcVersion, range)) return j;
  }
  return null;
}

// ── Zip walking (for .mrpack import) ──────────────────────────────────
function _zipEntries(buf) {
  const entries = [];
  const len = buf.length;
  let eocd = -1;
  for (let i = len - 22; i >= Math.max(0, len - 65557); i--) {
    if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x05 && buf[i + 3] === 0x06) { eocd = i; break; }
  }
  if (eocd === -1) return entries;
  let cdOffset = buf.readUInt32LE(eocd + 16);
  let cdEntries = buf.readUInt16LE(eocd + 10);
  // ZIP64: sizes/offsets overflow → look for the zip64 EOCD locator.
  if (cdOffset === 0xffffffff || cdEntries === 0xffff) {
    const loc = eocd - 20;
    if (loc >= 0 && buf.readUInt32LE(loc) === 0x07064b50) {
      const z64 = Number(buf.readBigUInt64LE(loc + 8));
      if (buf.readUInt32LE(z64) === 0x06064b50) {
        cdEntries = Number(buf.readBigUInt64LE(z64 + 32));
        cdOffset = Number(buf.readBigUInt64LE(z64 + 48));
      }
    }
  }
  let offset = cdOffset;
  for (let i = 0; i < cdEntries && offset + 46 <= len; i++) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buf.readUInt16LE(offset + 10);
    let compressedSize = buf.readUInt32LE(offset + 20);
    let size = buf.readUInt32LE(offset + 24);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    let localHeaderOffset = buf.readUInt32LE(offset + 42);
    const name = buf.toString('utf-8', offset + 46, offset + 46 + nameLen);
    // zip64 extra field
    if (compressedSize === 0xffffffff || size === 0xffffffff || localHeaderOffset === 0xffffffff) {
      let e = offset + 46 + nameLen; const end = e + extraLen;
      while (e + 4 <= end) {
        const id = buf.readUInt16LE(e), sz = buf.readUInt16LE(e + 2);
        if (id === 0x0001) {
          let p = e + 4;
          if (size === 0xffffffff) { size = Number(buf.readBigUInt64LE(p)); p += 8; }
          if (compressedSize === 0xffffffff) { compressedSize = Number(buf.readBigUInt64LE(p)); p += 8; }
          if (localHeaderOffset === 0xffffffff) { localHeaderOffset = Number(buf.readBigUInt64LE(p)); p += 8; }
          break;
        }
        e += 4 + sz;
      }
    }
    entries.push({ name, method, compressedSize, size, localHeaderOffset, isDir: name.endsWith('/') });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function _zipReadEntry(buf, entry) {
  const lh = entry.localHeaderOffset;
  if (lh + 30 > buf.length || buf.readUInt32LE(lh) !== 0x04034b50) return null;
  const nameLen = buf.readUInt16LE(lh + 26);
  const extraLen = buf.readUInt16LE(lh + 28);
  const start = lh + 30 + nameLen + extraLen;
  if (start + entry.compressedSize > buf.length) return null;
  const raw = buf.slice(start, start + entry.compressedSize);
  if (entry.method === 0) return raw;
  if (entry.method === 8) { try { return require('zlib').inflateRawSync(raw); } catch (_) { return null; } }
  return null;
}

// ── Friends and messages (the Friends tab) ──
// The friends service runs behind https://iceymc.com/net. It has to know
// which Minecraft account is calling, so the launcher proves it the way a
// game client proves itself to a server: ask for a challenge, tell Mojang
// "I am joining <challenge>" with the account's access token, and let the
// service check that with Mojang. The access token never goes to our
// server; what comes back is a token of the service's own, kept on disk.
const SOCIAL_BASE = 'https://iceymc.com/net';
const SOCIAL_TOKEN_FILE = path.join(DATA_DIR, 'social-token.json');
// Every account has a token of its own: two games with two accounts can be
// open at once, and each has its own emotes and cosmetics to tell.
const _socialTokens = new Map();  // uuid → token
const _socialSigningIn = new Map();
const _plainId = (uuid) => String(uuid || '').replace(/-/g, '').toLowerCase();

function _socialSavedToken(uuid) {
  const id = _plainId(uuid);
  if (_socialTokens.has(id)) return _socialTokens.get(id);
  const saved = _readJsonSafe(SOCIAL_TOKEN_FILE) || {};
  const token = (saved.all || {})[id] || (_plainId(saved.uuid) === id ? saved.token : null);
  if (typeof token !== 'string') return null;
  _socialTokens.set(id, token);
  return token;
}
function _socialKeepToken(uuid, token) {
  const id = _plainId(uuid), saved = _readJsonSafe(SOCIAL_TOKEN_FILE) || {};
  const all = { ...(saved.all || {}) };
  if (saved.uuid && typeof saved.token === 'string') all[_plainId(saved.uuid)] = saved.token;
  if (token) { _socialTokens.set(id, token); all[id] = token; } else { _socialTokens.delete(id); delete all[id]; }
  _writeJsonSafe(SOCIAL_TOKEN_FILE, { all });
}
/** The account with this uuid, or without one the active account. */
function _accountOf(uuid) {
  return uuid ? readAuthStore().accounts.find(a => _plainId(a.uuid) === _plainId(uuid)) || null : readAuth();
}

async function _socialSignIn(uuid) {
  const stored = _accountOf(uuid);
  if (!stored) throw new Error('NO_ACCOUNT');
  if (stored.type === 'offline') throw new Error('OFFLINE_ACCOUNT');
  const auth = await ensureFreshAuth(stored);
  if (!auth || !auth.accessToken || !auth.uuid) throw new Error('SESSION_EXPIRED');
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(15000) });
  const ch = await (await post(SOCIAL_BASE + '/social/auth/challenge')).json();
  if (!ch || !ch.serverId) throw new Error('SERVICE_DOWN');
  const join = await post('https://sessionserver.mojang.com/session/minecraft/join', {
    accessToken: auth.accessToken,
    selectedProfile: String(auth.uuid).replace(/-/g, ''),
    serverId: ch.serverId,
  });
  if (join.status !== 204 && join.status !== 200) throw new Error('SESSION_EXPIRED');
  const res = await post(SOCIAL_BASE + '/social/auth/verify', { username: auth.username, serverId: ch.serverId });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.token) throw new Error('NOT_VERIFIED');
  _socialKeepToken(auth.uuid, data.token);
  return data.token;
}

// One call to the friends service as the active account, or as the one named.
// Signs in first when there is no token, and once more when the service forgot it.
async function _socialCall(method, route, body, uuid) {
  if (!/^\/social\/[a-z\/]{1,40}(\?[A-Za-z0-9=&-]{0,80})?$/.test(String(route))) return { error: 'BAD_ROUTE' };
  const stored = _accountOf(uuid);
  if (!stored) return { error: 'NO_ACCOUNT' };
  if (stored.type === 'offline') return { error: 'OFFLINE_ACCOUNT' };
  const id = _plainId(stored.uuid);
  const signIn = () => {
    if (!_socialSigningIn.has(id)) _socialSigningIn.set(id, _socialSignIn(stored.uuid).finally(() => _socialSigningIn.delete(id)));
    return _socialSigningIn.get(id);
  };
  try {
    let token = _socialSavedToken(stored.uuid) || await signIn();
    const send = (t) => fetch(SOCIAL_BASE + route, {
      method: method === 'GET' ? 'GET' : 'POST',
      headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body || {}),
      signal: AbortSignal.timeout(30000),        // a lost connection must not hold up what comes after
    });
    let res = await send(token);
    if (res.status === 401) { _socialKeepToken(stored.uuid, null); token = await signIn(); res = await send(token); }
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    const known = ['NO_ACCOUNT', 'OFFLINE_ACCOUNT', 'SESSION_EXPIRED', 'NOT_VERIFIED', 'SERVICE_DOWN'];
    return { error: known.includes(e.message) ? e.message : 'NETWORK' };
  }
}

// A notice for the running game: the mod reads this file and shows it in
// the top right corner (SocialNoticeHud). Written into every installation
// that has a game open.
function _socialNotifyGame(title, text, reply) {
  const from = reply && /^[0-9a-f-]{32,36}$/i.test(String(reply.uuid)) && /^[A-Za-z0-9_]{1,16}$/.test(String(reply.name))
    ? { uuid: String(reply.uuid), name: String(reply.name) } : null;
  const seen = new Set();
  for (const entry of mcProcesses.values()) {
    if (!entry || !entry.installationId || seen.has(entry.installationId)) continue;
    seen.add(entry.installationId);
    _writeJsonSafe(path.join(getInstallGameDir(entry.installationId), 'config', 'iceymod-notice.json'), {
      id: Date.now(),
      title: String(title || '').slice(0, 60),
      text: String(text || '').slice(0, 120),
      ...(from ? { reply: from } : {}),
    });
  }
  return seen.size;
}

// Quick replies typed in the game: the mod cannot reach the friends
// service itself, so it leaves each reply as a small file in its config
// folder (iceymod-reply-<time>.json) and the launcher sends it.
let _socialReplyBusy = false;
async function _socialCollectReplies() {
  if (_socialReplyBusy || !mcProcesses.size) return;
  _socialReplyBusy = true;
  try {
    const seen = new Set();
    for (const entry of mcProcesses.values()) {
      if (!entry || !entry.installationId || seen.has(entry.installationId)) continue;
      seen.add(entry.installationId);
      const dir = path.join(getInstallGameDir(entry.installationId), 'config');
      let files = [];
      try { files = fs.readdirSync(dir).filter(f => /^iceymod-reply-\d{1,16}\.json$/.test(f)).sort(); } catch (_) {}
      for (const f of files) {
        const full = path.join(dir, f);
        const o = _readJsonSafe(full);
        try { fs.unlinkSync(full); } catch (_) {}
        const text = o && typeof o.text === 'string' ? o.text.trim().slice(0, 200) : '';
        if (!o || !text || !/^[0-9a-f-]{32,36}$/i.test(String(o.to)) || Date.now() - Number(o.id || 0) > 60000) continue;
        const name = /^[A-Za-z0-9_]{1,16}$/.test(String(o.name)) ? String(o.name) : '';
        const r = await _socialCall('POST', '/social/messages', { to: String(o.to), text });
        if (r && r.ok) _socialNotifyGame(name ? 'Sent to ' + name : 'Message sent', text);
        else if (r && r.data && r.data.error === 'rude') _socialNotifyGame('Not sent', 'No bad words, please');
        else _socialNotifyGame('Message not sent', '');
        try { broadcast('social-refresh'); } catch (_) {}
      }
    }
  } catch (e) { log('warn', 'social replies: ' + e.message); }
  finally { _socialReplyBusy = false; }
}
setInterval(_socialCollectReplies, 1000).unref();

// ── The game's scene main menu: friends, conversations, accounts ──
// The mod's scene menu shows friends standing around the player, opens a
// conversation on a click and can switch account. The game knows none of
// that (it is not signed in to the friends service and holds one account's
// sign-in only), so while that menu is on screen the mod leaves a
// heartbeat (config/iceymod-menu-open.json) and the launcher keeps
// config/iceymod-social.json up to date next to it. What the player asks
// for there arrives as iceymod-menu-req-<n>.json.
const _menu = { syncAt: 0, sync: null, chatAt: 0, chatWith: '', chat: [], skinAt: new Map(), slim: {}, busy: false };

function _menuKey(uuid) { return String(uuid || '').replace(/-/g, '').toLowerCase(); }

// One skin picture per player in config/iceymod-skins, looked up again every ten minutes.
async function _menuSkin(configDir, uuid, name) {
  const key = _menuKey(uuid);
  if (!/^[0-9a-f]{32}$/.test(key) || !/^[A-Za-z0-9_]{1,16}$/.test(String(name))) return;
  const file = path.join(configDir, 'iceymod-skins', key + '.png');
  if (Date.now() - (_menu.skinAt.get(file) || 0) < 10 * 60 * 1000 && (fs.existsSync(file) || _menu.slim[key] === null)) return;
  _menu.skinAt.set(file, Date.now());
  try {
    const tex = await _fetchSkinTexture(name);
    if (!tex || !tex.dataUrl || tex.isDefault) { _menu.slim[key] = null; return; }      // no skin of their own: the game shows Steve
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', Buffer.from(tex.dataUrl.slice(tex.dataUrl.indexOf(',') + 1), 'base64'));
    fs.renameSync(file + '.tmp', file);
    _menu.slim[key] = !!tex.slim;
  } catch (_) {}
}

// "Play as this account" from the game. The answer carries that account's
// Minecraft sign-in, the same one a launch passes on the command line: it
// goes into a file only this user can read, the mod deletes it the moment
// it has read it, and it is removed here after 15 seconds if nobody did.
async function _menuSwitchAccount(configDir, req) {
  const file = path.join(configDir, 'iceymod-account.json');
  const answer = (obj) => {
    try {
      fs.writeFileSync(file + '.tmp', JSON.stringify(obj), { mode: 0o600 });
      fs.renameSync(file + '.tmp', file);
      setTimeout(() => { try { fs.unlinkSync(file); } catch (_) {} }, 15000).unref();
    } catch (e) { log('warn', 'menu: account answer not written: ' + e.message); }
  };
  const id = Number(req.id) || 0;
  const store = readAuthStore();
  const account = store.accounts.find(a => _menuKey(a.uuid) === _menuKey(req.uuid));
  if (!account || account.type === 'offline') return answer({ id, error: 'unknown' });
  let fresh = null;
  try { fresh = await ensureFreshAuth(account); } catch (_) {}
  if (!fresh || !fresh.accessToken || !fresh.uuid) return answer({ id, error: 'expired' });
  const now = readAuthStore();
  if (now.accounts.find(a => a.uuid === fresh.uuid)) { now.activeUuid = fresh.uuid; writeAuthStore(now); }
  _menu.syncAt = 0; _menu.sync = null; _menu.chatWith = ''; _menu.chat = [];
  answer({ id, name: fresh.username, uuid: fresh.uuid, token: fresh.accessToken });
  log('info', 'Account switched from the game menu: ' + fresh.username);
  const game = [...mcProcesses.values()].filter(e => e && e.installationId && path.join(getInstallGameDir(e.installationId), 'config') === configDir).pop();
  if (game) {
    const before = game.uuid;
    game.uuid = fresh.uuid;
    _stopPresenceUnlessPlaying(before);
    startPresenceHeartbeat(fresh.uuid);
  }
  _reshareCosmetics();
  try { broadcast('account-refreshed', { uuid: fresh.uuid, switched: true }); broadcast('social-refresh'); } catch (_) {}
}

// ── Cosmetics ── What is worn goes to every installation (the mod reads
// config/iceyclient there) and to the Icey network. Changed on the
// Cosmetics page, or inside the game on the main menu.
let _cosmeticsAt = 0;
function _cleanWear(wear) {
  const clean = {};
  for (const k of ['cape', 'hat', 'wings', 'pet']) clean[k] = (wear && typeof wear[k] === 'string' && /^[a-z0-9_]{1,40}$/.test(wear[k])) ? wear[k] : null;
  if (clean.cape) clean.wings = null;        // both sit on the back
  return clean;
}
// Into every installation, for the mod to read. Returns how many.
function _writeCosmetics(clean, capeBuf, capeChanged) {
  _cosmeticsAt = Date.now();
  let count = 0;
  for (const inst of readInstallations()) {
    try {
      const dir = path.join(INSTALLATIONS_DIR, inst.id, 'game', 'config', 'iceyclient');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'cosmetics.json'), JSON.stringify(clean));
      if (capeChanged && capeBuf) {
        fs.writeFileSync(path.join(dir, 'cape.png'), capeBuf);
        // The player's own picture is kept, so it can be put on again inside the game.
        if (clean.cape === 'custom') fs.writeFileSync(path.join(dir, 'cape-own.png'), capeBuf);
      } else if (capeChanged) { try { fs.unlinkSync(path.join(dir, 'cape.png')); } catch (_) {} }
      count += 1;
    } catch (e) {
      log('warn', 'cosmetics for installation ' + inst.id + ' failed: ' + e.message);
    }
  }
  return count;
}
// Chosen on another computer: the same here. The picture of a cape from the
// gallery is drawn by the Cosmetics page; that computer has already given it
// to the network, so it is fetched from there.
async function _cosmeticsFromCloud(saved) {
  if (!saved || typeof saved !== 'object') return;
  const clean = _cleanWear(saved);
  let buf = null;
  if (clean.cape === 'custom') {
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(saved.customCape || ''));
    if (m) buf = Buffer.from(m[1], 'base64');
  } else if (clean.cape) {
    try {
      const auth = readAuth();
      const res = await fetch(`${ICEY_NETWORK_BASE_URL}/capes/${auth.uuid}`);
      if (res.ok) buf = Buffer.from(await res.arrayBuffer());
    } catch (_) {}
  }
  if (buf && (buf.length < 8 || buf.length > 512 * 1024 || buf.readUInt32BE(0) !== 0x89504e47)) buf = null;
  _writeCosmetics(clean, buf, !clean.cape || !!buf);
}
function _applyCosmetics(wear, capeBuf, capeChanged) {
  const clean = _cleanWear(wear);
  if (capeBuf && capeBuf.length > 512 * 1024) return { error: 'Cape picture too large' };
  const count = _writeCosmetics(clean, capeBuf, capeChanged);
  _shareCosmetics(clean, capeBuf, capeChanged);
  return { success: true, installCount: count };
}
// To the Icey network, for everyone else (quietly: it also works without).
// One after the other, so that the last choice is the one that stays; what
// did not get through is tried again a minute later.
let _shareQueue = Promise.resolve(), _shareTries = 0, _shareTimer = null;
function _shareCosmetics(clean, capeBuf, capeChanged) {
  _shareTries = 0;
  for (const uuid of _sharingUuids()) _shareQueue = _shareQueue.then(() => _shareNow(clean, capeBuf, capeChanged, uuid)).catch(() => {});
  return _shareQueue;
}
async function _shareNow(clean, capeBuf, capeChanged, uuid) {
  const auth = _accountOf(uuid);
  if (!auth || !auth.uuid || auth.type === 'offline' || readSettings().iceyNetworkCapeShare === false) return;
  const sent = !(capeChanged && capeBuf) || await uploadCapeToNetwork(auth.uuid, capeBuf);
  const r = await _socialCall('POST', '/social/cosmetics', { ...clean, capeChanged }, auth.uuid);
  if (!r.ok) log('info', 'cosmetics not shared: ' + (r.error || r.status));
  if ((sent && r.ok) || ++_shareTries > 10) return;
  clearTimeout(_shareTimer);
  _shareTimer = setTimeout(_reshareCosmetics, 60_000);
}
// Whether the others see what is worn here, and once more if they do not:
// when a game starts, after a change of account, and after a failure.
function _reshareCosmetics() {
  for (const uuid of _sharingUuids()) _reshareFor(uuid);
  return _shareQueue;
}
/** Who shows what is worn here: the picked account and everyone who is playing. */
function _sharingUuids() {
  const auth = readAuth(), ids = new Map();
  if (auth && auth.uuid) ids.set(_plainId(auth.uuid), auth.uuid);
  for (const e of mcProcesses.values()) if (e && e.uuid && _accountOf(e.uuid)) ids.set(_plainId(e.uuid), e.uuid);
  return [...ids.values()];
}
function _reshareFor(uuid) {
  return _shareQueue = _shareQueue.then(async () => {
    const auth = _accountOf(uuid), settings = readSettings();
    if (!settings.cosmetics || !auth || !auth.uuid || auth.type === 'offline' || settings.iceyNetworkCapeShare === false) return;
    const clean = _cleanWear(settings.cosmetics);
    let there = null, cape = null, capeThere = null;
    try {
      const res = await fetch(`${ICEY_NETWORK_BASE_URL}/cosmetics?uuids=${auth.uuid}`);
      if (res.ok) there = Object.values((await res.json()).cosmetics || {})[0] || {};
      if (clean.cape) {
        for (const inst of readInstallations()) { try { cape = fs.readFileSync(path.join(INSTALLATIONS_DIR, inst.id, 'game', 'config', 'iceyclient', 'cape.png')); break; } catch (_) {} }
        const c = await fetch(`${ICEY_NETWORK_BASE_URL}/capes/${auth.uuid}`);
        if (c.ok) capeThere = Buffer.from(await c.arrayBuffer());
      }
    } catch (_) {}
    const capeChanged = clean.cape ? !!cape && !(capeThere && capeThere.equals(cape)) : !!(there && there.cape);
    if (there && !capeChanged && ['cape', 'hat', 'wings', 'pet'].every(k => (there[k] || null) === clean[k])) return;
    await _shareNow(clean, cape, capeChanged, uuid);
  }).catch(() => {});
}
// A cape set before there was a Cosmetics page: it becomes "Your own cape",
// so putting on a hat does not take it off.
function _adoptOldCape() {
  const settings = readSettings();
  if (settings.cosmetics) return;
  for (const inst of readInstallations()) {
    try {
      const dir = path.join(INSTALLATIONS_DIR, inst.id, 'game', 'config', 'iceyclient');
      if (fs.existsSync(path.join(dir, 'cosmetics.json'))) continue;
      const buf = fs.readFileSync(path.join(dir, 'cape.png'));
      if (buf.length < 8 || buf.length > 512 * 1024 || buf.readUInt32BE(0) !== 0x89504e47) continue;
      writeSettings({ ...settings, cosmetics: { cape: 'custom', hat: null, wings: null, pet: null, customCape: 'data:image/png;base64,' + buf.toString('base64') } });
      return;
    } catch (_) {}
  }
}
// Changed inside the game: keep it, so the Cosmetics page shows the same.
function _cosmeticsFromGame(configDir, req) {
  if (Number(req.id || 0) < _cosmeticsAt) return;            // changed here since
  const clean = _cleanWear(req.wear);
  const settings = readSettings(), before = settings.cosmetics || {};
  let capeBuf = null;
  if (clean.cape) { try { capeBuf = fs.readFileSync(path.join(configDir, 'iceyclient', 'cape.png')); } catch (_) {} }
  const capeChanged = (before.cape || null) !== clean.cape;
  const customCape = before.customCape || (clean.cape === 'custom' && capeBuf ? 'data:image/png;base64,' + capeBuf.toString('base64') : null);
  writeSettings({ ...settings, cosmetics: { ...clean, customCape } });
  _applyCosmetics(clean, capeBuf, capeChanged);
}

// ── Emotes ── The wheel (eight ids or null) goes to every installation, like
// the cosmetics; it can be changed here and in the game.
let _emotesAt = 0;
function _cleanWheel(wheel) {
  const seen = new Set();
  return Array.from({ length: 8 }, (_, i) => {
    const id = Array.isArray(wheel) ? wheel[i] : null;
    if (typeof id !== 'string' || !/^[a-z0-9_]{1,40}$/.test(id) || seen.has(id)) return null;
    seen.add(id);
    return id;
  });
}
// The wheel's key by the game's own name for it, or null.
function _cleanEmoteKey(key) { return /^key\.(keyboard|mouse)\.[a-z0-9.]{1,30}$/.test(String(key || '')) ? String(key) : null; }
function _writeEmotes(em, only) {
  const key = _cleanEmoteKey(em.key), out = JSON.stringify({ wheel: _cleanWheel(em.wheel), ...(key ? { key } : {}), at: Number(em.at) || 0 });
  for (const id of only ? [only] : readInstallations().map(i => i.id)) {
    try {
      const dir = path.join(getInstallGameDir(id), 'config', 'iceyclient');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'emotes.json'), out);
    } catch (e) { log('warn', 'emotes for installation ' + id + ' failed: ' + e.message); }
  }
}
function _emotesFromGame(req) {
  if (Number(req.id || 0) < _emotesAt) return;               // changed here since
  _keepEmotes({ wheel: req.wheel, key: req.key, at: Number(req.id) || Date.now() });
}
function _keepEmotes(from) {
  const key = _cleanEmoteKey(from.key) || _cleanEmoteKey((readSettings().emotes || {}).key);
  const em = { wheel: _cleanWheel(from.wheel), ...(key ? { key } : {}), at: from.at };
  writeSettings({ ...readSettings(), emotes: em });
  _writeEmotes(em);
  try { broadcast('emotes-changed', em); } catch (_) {}
}
// Changed in the game while the launcher was closed: the newer one counts.
function _adoptEmotes(id) {
  const file = _readJsonSafe(path.join(getInstallGameDir(id), 'config', 'iceyclient', 'emotes.json'));
  if (file && Array.isArray(file.wheel) && Number(file.at) > (Number((readSettings().emotes || {}).at) || 0)) _keepEmotes(file);
}
// An emote started or ended in the game: told to the Icey network at once,
// so players nearby see it. The game writes one small file for it.
const _emoteSeen = new Map();      // file → time it was last written
const _emoteOut = new Map();       // account → { busy, next }
// While a game is open the launcher sits behind it, where macOS would slow
// its timers down until an emote comes seconds late or not at all.
let _awake = null;
function _emoteTick() {
  if (!mcProcesses.size === (_awake !== null)) {
    try {
      if (_awake === null) _awake = powerSaveBlocker.start('prevent-app-suspension');
      else { powerSaveBlocker.stop(_awake); _awake = null; }
    } catch (_) {}
  }
  if (!mcProcesses.size) { _emoteSeen.clear(); return; }
  for (const inst of new Set([...mcProcesses.values()].map(e => e && e.installationId).filter(Boolean))) {
    // One file per player: two games may share an installation.
    const dir = path.join(getInstallGameDir(inst), 'config');
    let names = [];
    try { names = fs.readdirSync(dir).filter(n => /^iceymod-emote(-[0-9a-f]{32})?\.json$/.test(n)); } catch (_) { continue; }
    for (const name of names) {
      const file = path.join(dir, name);
      let at = 0;
      try { at = fs.statSync(file).mtimeMs; } catch (_) { continue; }
      if (_emoteSeen.get(file) === at) continue;
      const o = _readJsonSafe(file);
      if (!o) continue;                                      // being written: next time
      _emoteSeen.set(file, at);
      if (Date.now() - Number(o.at || 0) > 5000 || readSettings().iceyNetworkCapeShare === false) continue;
      _sendEmote(o.uuid, /^[a-z0-9_]{1,40}$/.test(String(o.id || '')) ? o.id : null);
    }
  }
}
// As the account that is playing, whichever one is picked in the launcher.
// Only the newest counts; it is tried again when the network has a hiccup.
async function _sendEmote(uuid, id) {
  if (!_accountOf(uuid || '-')) return;
  const key = _plainId(uuid);
  let out = _emoteOut.get(key);
  if (!out) _emoteOut.set(key, out = { busy: false, next: null });
  out.next = { id };
  if (out.busy) return;
  out.busy = true;
  try {
    while (out.next) {
      const now = out.next;
      out.next = null;
      for (let i = 0; i < 4 && !out.next; i++) {
        const r = await _socialCall('POST', '/social/emote', { id: now.id }, uuid);
        if (r.ok) break;
        if (i === 3 || (r.error && r.error !== 'NETWORK' && r.error !== 'SERVICE_DOWN') || r.status === 400) { log('info', 'emote not shared: ' + (r.error || r.status)); break; }
        await new Promise(done => setTimeout(done, 350 * (i + 1)));
      }
    }
  } finally { out.busy = false; }
}
setInterval(_emoteTick, 200).unref();

async function _menuRequest(configDir, req) {
  if (req.type === 'emotes') return _emotesFromGame(req);
  if (req.type === 'cosmetics') return _cosmeticsFromGame(configDir, req);
  const type = String(req.type || '');
  if (type === 'switch') return _menuSwitchAccount(configDir, req);
  if (type === 'accept' || type === 'decline') {
    if (!/^[0-9a-f-]{32,36}$/i.test(String(req.uuid))) return;
    await _socialCall('POST', '/social/friends/respond', { uuid: String(req.uuid), accept: type === 'accept' });
    _menu.syncAt = 0;
    try { broadcast('social-refresh'); } catch (_) {}
    return;
  }
  if (type === 'add') {
    const name = String(req.name || '');
    if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) return;
    const r = await _socialCall('POST', '/social/friends/add', { name });
    const status = r && r.data && r.data.status;
    const shown = (r && r.data && r.data.name) || name;
    if (status === 'requested') _socialNotifyGame('Request sent', shown + ' will see it in Icey Client');
    else if (status === 'friends') _socialNotifyGame('Friends now', 'You and ' + shown + ' are friends');
    else if (status === 'unknown') _socialNotifyGame('Nobody by that name', name);
    else if (status === 'self') _socialNotifyGame('That is you', '');
    else if (status === 'full') _socialNotifyGame('Friends list is full', '');
    else _socialNotifyGame('Could not add ' + name, 'Try again in a moment');
    _menu.syncAt = 0;
    try { broadcast('social-refresh'); } catch (_) {}
  }
}

async function _menuWriteState(configDir, openChat) {
  const now = Date.now();
  const store = readAuthStore();
  const active = store.accounts.find(a => a.uuid === store.activeUuid) || null;
  if (now - _menu.syncAt > 4000) {
    _menu.syncAt = now;
    _menu.sync = await _socialCall('POST', '/social/sync', { since: -1, inGame: true });
  }
  const r = _menu.sync;
  const data = r && r.ok && r.data && r.data.me ? r.data : null;
  const friends = data ? data.friends : [];
  const chatWith = /^[0-9a-f-]{32,36}$/i.test(String(openChat || '')) && friends.some(f => f.uuid === openChat) ? String(openChat) : '';
  if (chatWith !== _menu.chatWith) { _menu.chatWith = chatWith; _menu.chat = []; _menu.chatAt = 0; }
  if (chatWith && now - _menu.chatAt > 2500) {
    _menu.chatAt = now;
    const c = await _socialCall('GET', '/social/messages?with=' + chatWith);          // opening it also marks it read
    if (c && c.ok && c.data && Array.isArray(c.data.messages) && _menu.chatWith === chatWith) _menu.chat = c.data.messages.slice(-60);
  }
  // Skins: the player's own accounts, then friends (those online first).
  for (const a of store.accounts.slice(0, 8)) _menuSkin(configDir, a.uuid, a.username);
  const ordered = friends.slice().sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0) || (b.lastSeen || 0) - (a.lastSeen || 0));
  for (const f of ordered.slice(0, 12)) _menuSkin(configDir, f.uuid, f.name);
  for (const p of (data ? data.incoming : []).slice(0, 4)) _menuSkin(configDir, p.uuid, p.name);
  const slim = {};
  for (const [k, v] of Object.entries(_menu.slim)) if (v) slim[k] = true;
  const me = data ? data.me.uuid : '';
  const state = {
    at: now,
    error: data ? '' : ((r && r.error) || 'NETWORK'),
    me: data ? data.me : (active ? { uuid: active.uuid, name: active.username } : null),
    friends: friends.map(f => ({ uuid: f.uuid, name: f.name, online: !!f.online, inGame: !!f.inGame, unread: f.unread || 0, lastSeen: f.lastSeen || 0, slim: !!slim[_menuKey(f.uuid)] })),
    incoming: data ? data.incoming : [],
    accounts: store.accounts.filter(a => a.type !== 'offline').map(a => ({
      uuid: a.uuid, name: a.username, active: a.uuid === store.activeUuid, expired: !canRefreshAccount(a), slim: !!slim[_menuKey(a.uuid)],
    })),
    chat: { with: chatWith, messages: _menu.chat.map(m => ({ id: m.id, at: m.at, mine: m.from === me, text: String(m.text || '') })) },
    slim,
  };
  try {
    const file = path.join(configDir, 'iceymod-social.json');
    fs.writeFileSync(file + '.tmp', JSON.stringify(state));
    fs.renameSync(file + '.tmp', file);
  } catch (_) {}
}

async function _menuBridgeTick() {
  if (_menu.busy || !mcProcesses.size) return;
  _menu.busy = true;
  try {
    const seen = new Set();
    for (const entry of mcProcesses.values()) {
      if (!entry || !entry.installationId || seen.has(entry.installationId)) continue;
      seen.add(entry.installationId);
      const dir = path.join(getInstallGameDir(entry.installationId), 'config');
      let files = [];
      try { files = fs.readdirSync(dir).filter(f => /^iceymod-menu-req-\d{1,16}\.json$/.test(f)).sort(); } catch (_) {}
      for (const f of files) {
        const full = path.join(dir, f);
        const req = _readJsonSafe(full);
        try { fs.unlinkSync(full); } catch (_) {}
        if (!req || (req.type !== 'cosmetics' && req.type !== 'emotes' && Date.now() - Number(req.id || 0) > 60000)) continue;
        try { await _menuRequest(dir, req); } catch (e) { log('warn', 'menu request: ' + e.message); }
      }
      const beat = _readJsonSafe(path.join(dir, 'iceymod-menu-open.json'));
      if (!beat || Date.now() - Number(beat.at || 0) > 8000) continue;          // nobody is looking at the menu
      await _menuWriteState(dir, beat.chat);
    }
  } catch (e) { log('warn', 'menu bridge: ' + e.message); }
  finally { _menu.busy = false; }
}
setInterval(_menuBridgeTick, 1000).unref();

// ── Armor and item pictures for the character on the home page ──
// The player's own game jar has them; nothing of Minecraft's is shipped
// with the launcher. Names are logical ("armor/diamond", "leggings/iron",
// "item/trident"); each is looked up where the game keeps it (the place
// moved in 1.21.2) and kept in the cache folder once found.
const GEAR_CACHE_DIR = path.join(DATA_DIR, 'cache', 'gear');
const _gearMemory = new Map();   // name → data URL

function _gearJarPaths(name) {
  const m = /^(armor|leggings|item|misc)\/([a-z0-9_]{1,40})$/.exec(name);
  if (!m) return [];
  const T = 'assets/minecraft/textures/';
  if (m[1] === 'item') return [T + 'item/' + m[2] + '.png'];
  if (m[1] === 'misc') return [T + 'misc/' + m[2] + '.png'];           // the enchantment glint
  if (m[1] === 'armor') return [T + 'entity/equipment/humanoid/' + m[2] + '.png', T + 'models/armor/' + m[2] + '_layer_1.png'];
  return [T + 'entity/equipment/humanoid_leggings/' + m[2] + '.png', T + 'models/armor/' + m[2] + '_layer_2.png'];
}

// Game jars on this computer, the selected installation's version first, then newest.
function _gearJars() {
  const dir = path.join(getDefaultMcDir(), 'versions');
  let jars = [];
  try {
    jars = fs.readdirSync(dir).map(v => {
      const p = path.join(dir, v, v + '.jar');
      try { const st = fs.statSync(p); return st.size > 1024 * 1024 ? { v, p, at: st.mtimeMs } : null; } catch (_) { return null; }
    }).filter(Boolean).sort((a, b) => b.at - a.at);
  } catch (_) {}
  try {
    const sel = readInstallations().find(i => i.selected);
    if (sel) jars.sort((a, b) => (b.v === sel.version) - (a.v === sel.version));
  } catch (_) {}
  return jars.slice(0, 4);
}

function _getGearTextures(names) {
  const out = {};
  const missing = [];
  for (const name of Array.isArray(names) ? names.slice(0, 120) : []) {
    if (typeof name !== 'string' || !_gearJarPaths(name).length) continue;
    if (_gearMemory.has(name)) { out[name] = _gearMemory.get(name); continue; }
    const file = path.join(GEAR_CACHE_DIR, name.replace('/', '__') + '.png');
    try {
      out[name] = 'data:image/png;base64,' + fs.readFileSync(file).toString('base64');
      _gearMemory.set(name, out[name]);
    } catch (_) { missing.push(name); }
  }
  if (!missing.length) return out;
  for (const jar of _gearJars()) {
    let buf, byName;
    try {
      buf = fs.readFileSync(jar.p);
      byName = new Map(_zipEntries(buf).map(e => [e.name, e]));
    } catch (_) { continue; }
    for (let i = missing.length - 1; i >= 0; i--) {
      const name = missing[i];
      for (const p of _gearJarPaths(name)) {
        const entry = byName.get(p);
        const data = entry && _zipReadEntry(buf, entry);
        if (!data || data.length > 512 * 1024) continue;
        out[name] = 'data:image/png;base64,' + data.toString('base64');
        _gearMemory.set(name, out[name]);
        try {
          fs.mkdirSync(GEAR_CACHE_DIR, { recursive: true });
          fs.writeFileSync(path.join(GEAR_CACHE_DIR, name.replace('/', '__') + '.png'), data);
        } catch (_) {}
        missing.splice(i, 1);
        break;
      }
    }
    if (!missing.length) break;
  }
  return out;
}

// ── options.txt resourcePacks manipulation (arbitrary entries) ────────
function _readResourcepackEntries(installGameDir) {
  const optionsPath = path.join(installGameDir, 'options.txt');
  if (!fs.existsSync(optionsPath)) return null;
  for (const line of fs.readFileSync(optionsPath, 'utf-8').split('\n')) {
    if (line.startsWith('resourcePacks:')) {
      try { return JSON.parse(line.slice('resourcePacks:'.length)); } catch (_) { return null; }
    }
  }
  return null;
}

function _writeResourcepackEntries(installGameDir, entries) {
  const optionsPath = path.join(installGameDir, 'options.txt');
  let lines = [];
  if (fs.existsSync(optionsPath)) lines = fs.readFileSync(optionsPath, 'utf-8').split('\n');
  let found = false;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('resourcePacks:')) { lines[i] = 'resourcePacks:' + JSON.stringify(entries); found = true; break; }
  }
  if (!found) lines.push('resourcePacks:' + JSON.stringify(entries));
  fs.mkdirSync(installGameDir, { recursive: true });
  try { fs.writeFileSync(optionsPath, lines.join('\n'), 'utf-8'); } catch (_) {}
}

// ── Mod conflict detection & repair ───────────────────────────────────
// Every jar in modsDir → Map modId → meta (+file). `provides` aliases map
// to the same record so "sodium" style aliases resolve.
function _scanMods(modsDir) {
  const mods = new Map();
  try {
    for (const f of fs.readdirSync(modsDir)) {
      if (!f.endsWith('.jar')) continue;
      const meta = _readFabricModMeta(path.join(modsDir, f));
      if (!meta || !meta.id) continue;
      const rec = { ...meta, file: f };
      mods.set(meta.id, rec);
      for (const p of meta.provides) if (!mods.has(p)) mods.set(p, rec);
    }
  } catch (_) {}
  return mods;
}

// Declared conflicts among installed jars: "A depends on B in range R but
// B is outside R", or "A breaks B in range R and B is inside R".
function _findModConflicts(mods) {
  const out = [];
  for (const [id, m] of mods) {
    if (m.id !== id) continue; // alias entry
    for (const [dep, range] of Object.entries(m.depends || {})) {
      if (BUILTIN_MOD_IDS.has(dep) || dep.startsWith('fabric-')) continue;
      const other = mods.get(dep);
      if (!other || !other.version || other === m) continue;
      if (!_satisfiesAny(other.version, range)) out.push({ kind: 'depends', a: m.id, b: other.id, range: JSON.stringify(range), have: other.version });
    }
    for (const [brk, range] of Object.entries(m.breaks || {})) {
      const other = mods.get(brk);
      if (!other || !other.version || other === m) continue;
      if (_satisfiesAny(other.version, range)) out.push({ kind: 'breaks', a: m.id, b: other.id, range: JSON.stringify(range), have: other.version });
    }
  }
  return out;
}

// Copy of `mods` with record `oldRec` swapped for `newRec` (ids + aliases).
function _withReplaced(mods, oldRec, newRec) {
  const out = new Map();
  for (const [k, v] of mods) if (v !== oldRec) out.set(k, v);
  out.set(newRec.id, newRec);
  for (const p of (newRec.provides || [])) if (!out.has(p)) out.set(p, newRec);
  return out;
}

// Do records x and y accept each other (depends + breaks, both directions)?
function _pairFits(x, y) {
  const idsOf = (r) => [r.id, ...(r.provides || [])];
  const check = (from, to) => {
    for (const id of idsOf(to)) {
      const dep = (from.depends || {})[id];
      if (dep !== undefined && !_satisfiesAny(to.version, dep)) return false;
      const brk = (from.breaks || {})[id];
      if (brk !== undefined && _satisfiesAny(to.version, brk)) return false;
    }
    return true;
  };
  return check(x, y) && check(y, x);
}

function _describeConflict(c, mods) {
  const name = (id) => { const m = mods.get(id); return m ? `${m.name || id} ${m.version || ''}`.trim() : id; };
  return c.kind === 'depends'
    ? `${name(c.a)} needs ${c.b} ${c.range}, but ${c.have} is installed`
    : `${name(c.a)} is incompatible with ${c.b} ${c.range} (installed: ${c.have})`;
}

// Swap the pack-managed jar for mod `id` to another Modrinth build of the
// same project. Candidates (newest first, stable releases before betas)
// are downloaded to read their real manifests; the winner is the one that
// resolves `conflict` with the other party AND leaves the fewest declared
// conflicts overall — remaining ones are handled in later rounds. Returns
// false when no candidate improves on the current state.
async function _repickPackMod(id, mods, modsDir, mcVersion, packMods, conflict, limit, label) {
  const cur = mods.get(id);
  if (!cur) return false;
  const owner = packMods.get(cur.file);
  if (!owner || !owner.projectId) return false;
  const otherId = conflict.a === cur.id ? conflict.b : conflict.a;
  const other = mods.get(otherId);
  if (!other) return false;
  let list;
  try { list = await _listModVersionsForMc(owner.projectId, mcVersion, 'fabric'); } catch (_) { return false; }
  const rank = (v) => v.versionType === 'release' ? 0 : 1;
  list = list.slice().sort((a, b) => rank(a) - rank(b));
  const baseline = _findModConflicts(mods).length;
  const scored = [];
  let tried = 0;
  for (let i = 0; i < list.length; i++) {
    const cand = list[i];
    if (cand.versionId && cand.versionId === owner.versionId) continue;
    if (cand.filename === cur.file) continue;
    if (tried++ >= (limit || 14)) break;
    try {
      const cacheFile = await _ensureCachedFile(cand);
      const meta = _readFabricModMeta(cacheFile);
      if (!meta || meta.id !== cur.id || !meta.version) continue;
      const rec = { ...meta, file: cand.filename };
      if (!_pairFits(rec, other)) continue;
      const trial = _withReplaced(mods, cur, rec);
      scored.push({ cand, cacheFile, meta, conflicts: _findModConflicts(trial).length, rank: rank(cand), idx: i });
    } catch (e) { log('warn', '[JAVASTUFF] candidate ' + cand.filename + ': ' + e.message); }
  }
  if (!scored.length) return false;
  scored.sort((a, b) => a.conflicts - b.conflicts || a.rank - b.rank || a.idx - b.idx);
  const best = scored[0];
  if (best.conflicts >= baseline) return false;
  try { fs.unlinkSync(path.join(modsDir, cur.file)); } catch (_) {}
  fs.copyFileSync(best.cacheFile, path.join(modsDir, best.cand.filename));
  packMods.delete(cur.file);
  packMods.set(best.cand.filename, { projectId: owner.projectId, versionId: best.cand.versionId, folder: 'mods' });
  _mcConsole(`${label || 'Java & Stuff'}: ${best.meta.name || id} ${cur.version} → ${best.meta.version} so it fits ${other.name || otherId}`, 'info');
  log('info', `[MODS] ${best.meta.name || id} ${cur.version} → ${best.meta.version} so it fits ${other.name || otherId}`);
  return true;
}

// Resolve declared conflicts by re-picking pack-managed mods or, as a last
// resort, dropping the one that can't be satisfied. Returns dropped files.
async function _repairPackConflicts(modsDir, mcVersion, packMods, opts) {
  const label = (opts && opts.label) || 'Java & Stuff';
  const mayDrop = !opts || opts.drop !== false;
  const dropped = [];
  const stuck = new Set();          // conflicts nothing could be done about (only when not dropping)
  for (let round = 0; round < 16; round++) {
    const mods = _scanMods(modsDir);
    const conflicts = _findModConflicts(mods).filter(c => !stuck.has(c.kind + ':' + c.a + ':' + c.b));
    if (!conflicts.length) break;
    const c = conflicts[0];
    const A = mods.get(c.a), B = mods.get(c.b);
    _mcConsole(label + ': ' + _describeConflict(c, mods) + ' — fixing', 'warn');
    if (await _repickPackMod(c.b, mods, modsDir, mcVersion, packMods, c, 0, label)) continue;
    if (await _repickPackMod(c.a, mods, modsDir, mcVersion, packMods, c, 0, label)) continue;
    if (!mayDrop) {
      stuck.add(c.kind + ':' + c.a + ':' + c.b);
      _mcConsole(label + ': no other build of either mod fits — the game may refuse to start', 'warn');
      continue;
    }
    // Nothing fits. A hard dependency that can't be met means the dependent
    // can't run; for "breaks", remove whichever side the pack manages.
    const victims = c.kind === 'depends' ? [A] : [B, A];
    const victim = victims.find(m => m && packMods.has(m.file));
    if (!victim) { _mcConsole(label + ': cannot fix this one (neither mod is managed by the pack) — the game may refuse to start', 'warn'); break; }
    try { fs.unlinkSync(path.join(modsDir, victim.file)); } catch (_) {}
    packMods.delete(victim.file);
    dropped.push(victim.file);
    _mcConsole(`${label}: removed ${victim.name || victim.id} ${victim.version || ''} (no build compatible with the rest for MC ${mcVersion})`, 'warn');
  }
  return dropped;
}

// Last stop before the game starts. Two mods that refuse each other
// (Sodium 0.9.3 "breaks" Iris 1.11.7 on 26.3, which only runs with Sodium
// 0.9.2) leave Fabric showing "Incompatible mods found!" instead of the
// game. However the pair got there (the speed mods, Icey Shaders, mods
// copied over from another installation, or a download by hand), the
// mods in the argument are looked up on Modrinth by their hash and one of
// them is swapped for a build of the same mod that the other accepts.
// Mods that are not on Modrinth are left alone, and nothing is removed.
// The game's mod list (ModListScreen in the mod) cannot take a mod out of
// a running game. It writes what the player wants to
// config/iceymod-mods-off.json: "off" are jars to keep set aside
// (name.jar.disabled) at every start, also the ones this launcher copies
// in again each time; "on" are jars to bring back once.
const _MOD_JAR_NAME = /^[^\/\\]{1,200}\.jar$/;
function _applyInGameModSwitches(installGameDir) {
  const file = path.join(installGameDir, 'config', 'iceymod-mods-off.json');
  const wish = _readJsonSafe(file);
  if (!wish || typeof wish !== 'object') return;
  const modsDir = path.join(installGameDir, 'mods');
  const off = (Array.isArray(wish.off) ? wish.off : []).filter(n => typeof n === 'string' && _MOD_JAR_NAME.test(n) && !/^iceymod-/i.test(n));
  const on = (Array.isArray(wish.on) ? wish.on : []).filter(n => typeof n === 'string' && _MOD_JAR_NAME.test(n));
  for (const name of on) {
    if (off.includes(name)) continue;
    const jar = path.join(modsDir, name);
    try {
      if (fs.existsSync(jar + '.disabled')) {
        if (fs.existsSync(jar)) fs.unlinkSync(jar + '.disabled');
        else fs.renameSync(jar + '.disabled', jar);
        _mcConsole('Mod switched back on: ' + name, 'info');
      }
    } catch (e) { log('warn', '[MODS] could not switch on ' + name + ': ' + e.message); }
  }
  for (const name of off) {
    const jar = path.join(modsDir, name);
    try {
      if (fs.existsSync(jar)) {
        fs.renameSync(jar, jar + '.disabled');
        _mcConsole('Mod switched off in game: ' + name, 'info');
      }
    } catch (e) { log('warn', '[MODS] could not switch off ' + name + ': ' + e.message); }
  }
  if (on.length || off.length !== (wish.off || []).length) {
    try { fs.writeFileSync(file, JSON.stringify({ off, on: [] })); } catch (_) {}
  }
}

// Switching a mod on in the launcher also takes it off the game's "keep off" list.
function _forgetInGameModSwitch(gameDir, jarName) {
  try {
    const file = path.join(gameDir, 'config', 'iceymod-mods-off.json');
    const wish = _readJsonSafe(file);
    if (!wish || !Array.isArray(wish.off) || !wish.off.includes(jarName)) return;
    fs.writeFileSync(file, JSON.stringify({ off: wish.off.filter(n => n !== jarName), on: Array.isArray(wish.on) ? wish.on : [] }));
  } catch (_) {}
}

// The game went down and the output or the crash report it just wrote
// names the mod that did it (Fabric: "Could not execute entrypoint stage
// … provided by 'appleskin'", Mixin: "Mixin apply for mod x failed").
// If that is one of the player's own jars it is set aside as
// name.jar.disabled and its name returned. Icey's own jars, Fabric and
// the game are never touched, and a warning line is not a culprit.
function _rescueFromModCrash(installGameDir, tailLines) {
  let text = (tailLines || []).join('\n');
  try {
    const dir = path.join(installGameDir, 'crash-reports');
    const newest = fs.readdirSync(dir).filter(f => f.endsWith('.txt')).map(f => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t)[0];
    if (newest && Date.now() - newest.t < 120000) text += '\n' + fs.readFileSync(path.join(dir, newest.f), 'utf-8').slice(0, 200000);
  } catch (_) {}
  const ids = [];
  for (const re of [/due to errors, provided by '([a-z0-9_\-]{1,64})'/g, /Mixin apply for mod ([a-z0-9_\-]{1,64}) failed/g]) {
    let m; while ((m = re.exec(text))) if (!ids.includes(m[1])) ids.push(m[1]);
  }
  // A mixin that could not be applied names the mod it belongs to ("… from mod
  // krypton failed injection check"). That mod is the culprit, not the one
  // whose start happened to load the class first (e4mc + Krypton: the crash
  // said "provided by 'vexbot'").
  const mixinIds = [];
  { const re = /from mod ([a-z0-9_\-]{1,64}) failed injection check/g; let m; while ((m = re.exec(text))) if (!mixinIds.includes(m[1])) mixinIds.push(m[1]); }
  if (mixinIds.length) { ids.length = 0; ids.push(...mixinIds); }
  if (!ids.length) return null;
  const modsDir = path.join(installGameDir, 'mods');
  const managed = new Set();
  for (const mf of ['.icey-managed-mods.json', '.icey-javastuff.json']) {
    const m = _readJsonSafe(path.join(installGameDir, mf));
    for (const f of ((m && m.files) || [])) managed.add(String(f).replace(/^mods\//, ''));
  }
  const mods = _scanMods(modsDir);
  for (const id of ids) {
    if (/^(iceymod|iceyscroll|minecraft|java|fabricloader|fabric-api|fabric)$/.test(id)) continue;
    const rec = mods.get(id);
    if (!rec || !rec.file || rec.id !== id) continue;
    const f = rec.file;
    // One of the performance mods this launcher copies in at every start:
    // set aside through the "keep off" list, or the next start brings it back.
    if (mixinIds.includes(id) && /^IceyPerf-[a-z0-9\-]+\.jar$/i.test(f)) {
      const offFile = path.join(installGameDir, 'config', 'iceymod-mods-off.json');
      const wish = _readJsonSafe(offFile) || {};
      const off = Array.isArray(wish.off) ? wish.off.filter(n => typeof n === 'string') : [];
      if (!off.includes(f)) off.push(f);
      fs.mkdirSync(path.dirname(offFile), { recursive: true });
      fs.writeFileSync(offFile, JSON.stringify({ off, on: (Array.isArray(wish.on) ? wish.on : []).filter(n => n !== f) }));
      fs.renameSync(path.join(modsDir, f), path.join(modsDir, f + '.disabled'));
      return f;
    }
    if (managed.has(f) || /^Icey/.test(f) || /^iceymod-mc/i.test(f) || /^iceyscroll-mc/i.test(f) || /^fabric-api/i.test(f)) continue;
    fs.renameSync(path.join(modsDir, f), path.join(modsDir, f + '.disabled'));
    // On the waiting list: a later start brings it back if a build for this game version appears.
    try {
      const waitFile = path.join(installGameDir, '.icey-waiting-mods.json');
      const w = _readJsonSafe(waitFile);
      const list = Array.isArray(w) ? w : [];
      if (!list.includes(f)) { list.push(f); fs.writeFileSync(waitFile, JSON.stringify(list)); }
    } catch (_) {}
    return f;
  }
  return null;
}

// The player's own mods follow the installation's game version. A jar
// that Modrinth lists for other game versions only is swapped for the
// newest build of the same mod for this version. Where there is none
// yet and the jar is from the other era (1.x ↔ 26.x, a certain crash at
// start: AppleSkin for 1.21.11 on 26.4), it is set aside as
// name.jar.disabled and noted in .icey-waiting-mods.json; every later
// start asks again and brings it back once a build exists. Jars the
// player switched off themselves, jars the launcher puts in, and jars
// Modrinth does not know are left alone.
async function _fitModsToGameVersion(installGameDir, mcVersion, post) {
  post = post || _modrinthPostJson;
  const modsDir = path.join(installGameDir, 'mods');
  const waitFile = path.join(installGameDir, '.icey-waiting-mods.json');
  let waiting = _readJsonSafe(waitFile);
  waiting = Array.isArray(waiting) ? waiting.filter(n => typeof n === 'string' && _MOD_JAR_NAME.test(n)) : [];
  const managed = new Set();
  for (const mf of ['.icey-managed-mods.json', '.icey-javastuff.json']) {
    const m = _readJsonSafe(path.join(installGameDir, mf));
    for (const f of ((m && m.files) || [])) managed.add(String(f).replace(/^mods\//, ''));
  }
  const owned = (f) => managed.has(f) || /^Icey/.test(f) || /^iceymod-mc/i.test(f) || /^iceyscroll-mc/i.test(f) || /^fabric-api/i.test(f);
  let names = [];
  try { names = fs.readdirSync(modsDir); } catch (_) { return; }
  waiting = waiting.filter(n => names.includes(n + '.disabled') && !names.includes(n));
  const jars = [];   // { name (the .jar name), file (on disk), sha1, waiting }
  for (const f of names) {
    const isWaiting = f.endsWith('.jar.disabled') && waiting.includes(f.slice(0, -9));
    if (!f.endsWith('.jar') && !isWaiting) continue;
    const name = isWaiting ? f.slice(0, -9) : f;
    if (owned(name)) continue;
    try { jars.push({ name, file: f, sha1: _sha1File(path.join(modsDir, f)), waiting: isWaiting }); } catch (_) {}
  }
  const saveWaiting = () => {
    try { if (waiting.length) fs.writeFileSync(waitFile, JSON.stringify(waiting)); else if (fs.existsSync(waitFile)) fs.unlinkSync(waitFile); } catch (_) {}
  };
  if (!jars.length) { saveWaiting(); return; }
  let known;
  try { known = await post('https://api.modrinth.com/v2/version_files', { hashes: jars.map(j => j.sha1), algorithm: 'sha1' }, 8000) || {}; }
  catch (e) { log('warn', '[MODS] version lookup failed: ' + e.message); return; }
  const misfits = jars.filter(j => {
    const v = known[j.sha1];
    return v && Array.isArray(v.game_versions) && v.game_versions.length && !v.game_versions.includes(mcVersion);
  });
  if (!misfits.length) { saveWaiting(); return; }
  let newer = {};
  try {
    const ask = (extra) => post('https://api.modrinth.com/v2/version_files/update',
      Object.assign({ hashes: misfits.map(j => j.sha1), algorithm: 'sha1', loaders: ['fabric'], game_versions: [mcVersion] }, extra), 8000);
    const stable = await ask({ version_types: ['release'] }) || {};
    const any = await ask({}) || {};
    newer = Object.assign({}, any, stable);
  } catch (e) { log('warn', '[MODS] update lookup failed: ' + e.message); return; }
  const era = (ver) => (parseInt(String(ver || ''), 10) >= 26 ? 'new' : 'old');
  for (const j of misfits) {
    const v = newer[j.sha1];
    const file = v && Array.isArray(v.game_versions) && v.game_versions.includes(mcVersion) && ((v.files || []).find(f => f.primary) || (v.files || [])[0]);
    try {
      if (file && file.url && _MOD_JAR_NAME.test(file.filename || '')) {
        await _installResolvedFile({ filename: file.filename, url: file.url, sha1: (file.hashes && file.hashes.sha1) || null }, path.join(modsDir, file.filename));
        if (file.filename !== j.file) fs.unlinkSync(path.join(modsDir, j.file));
        try { if (file.filename + '.disabled' !== j.file) fs.unlinkSync(path.join(modsDir, file.filename + '.disabled')); } catch (_) {}
        waiting = waiting.filter(n => n !== j.name);
        _mcConsole('Mod updated for Minecraft ' + mcVersion + ': ' + j.name + ' → ' + file.filename, 'info');
      } else if (!j.waiting && known[j.sha1].game_versions.every(g => era(g) !== era(mcVersion))) {
        fs.renameSync(path.join(modsDir, j.file), path.join(modsDir, j.name + '.disabled'));
        waiting.push(j.name);
        _mcConsole(j.name + ' has no build for Minecraft ' + mcVersion + ' yet. It is switched off and comes back by itself when there is one.', 'warn');
      }
    } catch (e) { log('warn', '[MODS] could not fit ' + j.name + ': ' + e.message); }
  }
  saveWaiting();
}

// The Iris for Minecraft 1.17 carries the one Sodium it runs with inside its
// own jar. A second Sodium next to it is newer, so Fabric loads that one, and
// Iris stops the game: "You do not have a compatible version of Sodium".
function _setAsideSecondSodium(modsDir) {
  const iris = _scanMods(modsDir).get('iris');
  if (!iris || iris.id !== 'iris' || !iris.provides.includes('sodium')) return;
  for (const f of fs.readdirSync(modsDir)) {
    if (!f.endsWith('.jar') || f === iris.file) continue;
    const meta = _readFabricModMeta(path.join(modsDir, f));
    if (!meta || meta.id !== 'sodium') continue;
    // Our own copy comes back from the cache when it is needed again.
    if (f === 'IceyPerf-sodium.jar') fs.unlinkSync(path.join(modsDir, f));
    else fs.renameSync(path.join(modsDir, f), path.join(modsDir, f + '.disabled'));
    _mcConsole('This Iris brings its own Sodium, so ' + f + ' was set aside', 'info');
  }
}

async function _repairLaunchConflicts(modsDir, mcVersion) {
  const mods = _scanMods(modsDir);
  const conflicts = _findModConflicts(mods);
  if (!conflicts.length) return;
  const byHash = new Map();
  for (const c of conflicts) {
    for (const id of [c.a, c.b]) {
      const m = mods.get(id);
      if (!m || !m.file) continue;
      try { byHash.set(_sha1File(path.join(modsDir, m.file)), m.file); } catch (_) {}
    }
  }
  if (!byHash.size) return;
  let found = {};
  try {
    found = await _modrinthPostJson('https://api.modrinth.com/v2/version_files', { hashes: [...byHash.keys()], algorithm: 'sha1' }) || {};
  } catch (e) {
    log('warn', '[MODS] conflict lookup failed: ' + e.message);
    return;
  }
  const owned = new Map();
  for (const [hash, file] of byHash) {
    const v = found[hash];
    if (v && v.project_id) owned.set(file, { projectId: v.project_id, versionId: v.id, folder: 'mods' });
  }
  if (!owned.size) return;
  await _solveModConflicts(modsDir, mcVersion, mods, owned);
}

// Finds the cheapest set of changes that leaves no declared conflict:
// swapping a mod for another build of itself, or leaving out a jar the
// launcher added on its own (Icey*.jar) that nothing else needs. It
// searches, because one swap can trade a conflict for another: on 26.3
// Iris 1.11.7 only takes Sodium 0.9.2, and More Culling 1.9.2 refuses
// that Sodium, so More Culling has to move as well. Each mod moves at most
// once, at most four changes deep; the player's own mods are swapped when
// needed but never removed.
async function _solveModConflicts(modsDir, mcVersion, mods, owned) {
  const candCache = new Map();
  const candidatesFor = async (rec) => {
    if (candCache.has(rec.id)) return candCache.get(rec.id);
    const out = [];
    const owner = owned.get(rec.file);
    if (owner) {
      let list = [];
      try { list = await _listModVersionsForMc(owner.projectId, mcVersion, 'fabric'); } catch (_) {}
      const rank = (v) => v.versionType === 'release' ? 0 : (v.versionType === 'beta' ? 1 : 2);
      list = list.slice().sort((a, b) => rank(a) - rank(b));        // stable builds first, newest first within each
      for (const cand of list.slice(0, 12)) {
        if (cand.versionId && cand.versionId === owner.versionId) continue;
        try {
          const cacheFile = await _ensureCachedFile(cand);
          const meta = _readFabricModMeta(cacheFile);
          if (meta && meta.id === rec.id && meta.version && meta.version !== rec.version) {
            out.push({ rec: { ...meta, file: cand.filename }, cand, cacheFile, stable: rank(cand) === 0 });
          }
        } catch (e) { log('warn', '[MODS] candidate ' + cand.filename + ': ' + e.message); }
      }
    }
    candCache.set(rec.id, out);
    return out;
  };
  const neededBy = (state, rec) => {
    const ids = [rec.id, ...(rec.provides || [])];
    for (const m of new Set(state.values())) {
      if (m !== rec && ids.some(id => (m.depends || {})[id] !== undefined)) return true;
    }
    return false;
  };
  // What a change costs: 1 for a stable build, 6 for a test build, 3 for
  // leaving one of the launcher's own mods out. A beta is the last resort
  // on purpose: what a beta declares about other mods is often not true
  // yet (Sodium 0.9.3-beta.3 does not say it breaks Iris 1.11.7, the
  // finished 0.9.3 does), so "fits on paper" can still crash the game.
  let best = null;
  const search = async (state, steps, cost, depth) => {
    if (best && cost >= best.cost) return;
    const conflicts = _findModConflicts(state);
    if (!conflicts.length) { best = { cost, steps }; return; }
    if (depth >= 4) return;
    const c = conflicts[0];
    for (const id of [c.b, c.a]) {
      const cur = state.get(id), other = state.get(id === c.a ? c.b : c.a);
      if (!cur || !other || steps.some(st => st.id === cur.id)) continue;
      const cands = await candidatesFor(cur);
      for (let i = 0; i < cands.length; i++) {
        const k = cands[i];
        if (!_pairFits(k.rec, other)) continue;
        await search(_withReplaced(state, cur, k.rec), steps.concat({ id: cur.id, from: cur, to: k }), cost + 1 + (k.stable ? 0 : 5) + i * 0.01, depth + 1);
      }
      if (/^Icey/.test(cur.file) && !neededBy(state, cur)) {
        const without = new Map([...state].filter(([, v]) => v !== cur));
        await search(without, steps.concat({ id: cur.id, from: cur, to: null }), cost + 3, depth + 1);
      }
    }
  };
  await search(mods, [], 0, 0);
  if (!best) {
    for (const c of _findModConflicts(mods)) {
      _mcConsole('Mods: ' + _describeConflict(c, mods) + ' — no other build fits, the game may refuse to start', 'warn');
      log('warn', '[MODS] unsolved: ' + _describeConflict(c, mods));
    }
    return;
  }
  for (const st of best.steps) {
    const name = st.from.name || st.id;
    try { fs.unlinkSync(path.join(modsDir, st.from.file)); } catch (_) {}
    if (st.to) {
      // Under the build's own file name: the launcher then sees the mod as
      // provided and does not put its newest build back at the next start.
      fs.copyFileSync(st.to.cacheFile, path.join(modsDir, st.to.cand.filename));
      _mcConsole(`Mods: ${name} ${st.from.version} → ${st.to.rec.version}, the build that fits the other mods`, 'info');
      log('info', `[MODS] ${name} ${st.from.version} → ${st.to.rec.version} (fits the other mods)`);
    } else {
      _mcConsole(`Mods: left out ${name} ${st.from.version || ''}: no build of it fits the other mods on Minecraft ${mcVersion}`, 'warn');
      log('info', `[MODS] left out ${st.from.file}: no build fits on ${mcVersion}`);
    }
  }
}

// Highest Java major any jar (or its nested jars) asks for ("java": ">=22").
function _requiredJavaFromMods(modsDir) {
  let best = 0;
  try {
    for (const f of fs.readdirSync(modsDir)) {
      if (!f.endsWith('.jar')) continue;
      const meta = _readFabricModMeta(path.join(modsDir, f));
      if (meta) best = Math.max(best, meta.javaNeed || 0);
    }
  } catch (_) {}
  return best;
}

// ── Java & Stuff modpack (Settings toggle) ────────────────────────────
// The bundled .mrpack is pinned to one MC version. For that version we
// use its exact file list; for any other version every Modrinth file is
// re-resolved against the installation's MC version (files with no build
// for that version are skipped and reported). Resource packs that change
// how armor looks are installed but left disabled — turn them on in-game
// under Options → Resource Packs if you want the 3D armor look.
const JAVASTUFF_PACK_FILE = 'JavaAndStuff-1.3.2.mrpack';
const JAVASTUFF_ARMOR_PACK_RE = /armor|3d trims/i;
// Mods that can never work on a given OS. 'splashscreen' opens a Java AWT
// window; on macOS Minecraft runs with -XstartOnFirstThread, so AWT's event
// loop never runs and Window.dispose() waits forever — the game freezes
// right after mod init with no error. Matched by mod id (from the jar) or
// by filename prefix (before download).
const PLATFORM_INCOMPATIBLE_MODS = {
  darwin: [{ id: 'splashscreen', file: /^splashscreen[-_.]/i, why: 'freezes Minecraft on macOS (AWT window + -XstartOnFirstThread)' }],
};

// Pack mods we never install, on any OS: the pack's menu-customization
// stack replaces the Minecraft title screen with its own layout (custom
// logo, changelog box, link bar) and runs over the Icey title screen.
// Konkrete and Melody are libraries only FancyMenu uses.
const JAVASTUFF_EXCLUDED_MODS = [
  { id: 'fancymenu',          file: /^fancymenu[_-]/i,          why: 'replaces the Icey title screen' },
  { id: 'drippyloadingscreen', file: /^drippyloadingscreen[_-]/i, why: 'replaces the Icey loading screen' },
  { id: 'konkrete',           file: /^konkrete[_-]/i,           why: 'only needed by FancyMenu' },
  { id: 'melody',             file: /^melody[_-]/i,             why: 'only needed by FancyMenu' },
];
// Override paths from the pack that belong to that stack.
const JAVASTUFF_EXCLUDED_OVERRIDE_RE = /^(config\/(fancymenu|drippyloadingscreen)|fancymenu_data)(\/|$)/i;

function _platformIncompatible(modId, filename) {
  const list = [...(PLATFORM_INCOMPATIBLE_MODS[process.platform] || []), ...JAVASTUFF_EXCLUDED_MODS];
  return list.find(m => (modId && m.id === modId) || (filename && m.file.test(filename))) || null;
}

// Remove any jar in modsDir that can't run on this OS. Pack-excluded mods
// (FancyMenu & co.) are only removed when the pack put them there, so a
// FancyMenu the user installed on purpose is left alone. Returns removed names.
function _sweepPlatformIncompatibleMods(modsDir, packFiles) {
  const removed = [];
  const platformList = PLATFORM_INCOMPATIBLE_MODS[process.platform] || [];
  const packSet = new Set((packFiles || []).map(f => String(f).replace(/^mods\//, '')));
  try {
    for (const f of fs.readdirSync(modsDir)) {
      if (!f.endsWith('.jar')) continue;
      const meta = _readFabricModMeta(path.join(modsDir, f));
      const id = meta ? meta.id : null;
      let hit = platformList.find(m => (id && m.id === id) || m.file.test(f)) || null;
      if (!hit && packSet.has(f)) hit = JAVASTUFF_EXCLUDED_MODS.find(m => (id && m.id === id) || m.file.test(f)) || null;
      if (!hit) continue;
      try { fs.unlinkSync(path.join(modsDir, f)); removed.push(f); _mcConsole(`Removed ${f} — ${hit.why}`, 'warn'); } catch (_) {}
    }
  } catch (_) {}
  return removed;
}
const JAVASTUFF_SKIP_OVERRIDES = /^(options\.txt|replace-lines\.ps1|fixresourcepacks.*\.bat|logo\.png)$/i;
// Vanilla armor: the pack's folder packs carry EMF/OptiFine CEM armor
// models (player_outer_armor.jem, bogged_inner_armor.jem, …) whose
// textures live in the disabled "Armor" pack — with those models present
// worn armor renders as nothing. Dropping the model files makes EMF fall
// back to vanilla armor rendering.
// Everything that changes how WORN armor looks: CEM armor models, the
// 1.21.2+ equipment definitions (assets/<ns>/equipment/*.json), humanoid
// equipment textures, legacy armor layer textures, and armor trims.
// "Actions and Stuff by twist" ships equipment definitions whose textures
// live only in the disabled "Armor" pack → armor rendered as nothing.
const JAVASTUFF_ARMOR_MODEL_RE = /\/assets\/[^/]+\/(equipment\/|textures\/entity\/equipment\/humanoid|textures\/models\/armor\/|textures\/trims\/|atlases\/armor_trims|models\/armor\/|(emf|optifine)\/cem\/[^/]*armor[^/]*$)/i;
const JAVASTUFF_ARMOR_PRUNE_VERSION = 2;
// Resource packs that only work on the MC version the pack was built for
// (EMF player model → duplicated body in first person on other versions).
const JAVASTUFF_NATIVE_ONLY_PACK_RE = /player animations/i;

function _javaStuffPackPath() {
  const candidates = [
    path.join(__dirname, 'resources', 'modpacks', JAVASTUFF_PACK_FILE),
    path.join(process.resourcesPath || '', 'modpacks', JAVASTUFF_PACK_FILE),
    path.join(DATA_DIR, JAVASTUFF_PACK_FILE),
  ];
  for (const p of candidates) if (p && fs.existsSync(p)) return p;
  return null;
}

// One-off cleanups for installs made by earlier launcher versions:
// strip CEM armor models from pack-managed folder packs, and unregister
// version-specific packs when the MC version doesn't match the pack's.
function _tidyInstalledJavaStuff(installGameDir, manifest, mcVersion, packMc) {
  let changed = false;
  if (!manifest || manifest.armorPruned !== JAVASTUFF_ARMOR_PRUNE_VERSION) {
    const rpDir = path.join(installGameDir, 'resourcepacks');
    const owned = new Set((manifest?.files || []).filter(f => f.startsWith('resourcepacks/')).map(f => f.split('/')[1]));
    let pruned = 0;
    const walk = (dir) => {
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
      for (const e of entries) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (JAVASTUFF_ARMOR_MODEL_RE.test(p.replace(/\\/g, '/'))) { try { fs.unlinkSync(p); pruned++; } catch (_) {} }
      }
    };
    for (const name of owned) {
      const p = path.join(rpDir, name);
      try { if (fs.existsSync(p) && fs.statSync(p).isDirectory()) walk(p); } catch (_) {}
    }
    if (manifest) { manifest.armorPruned = JAVASTUFF_ARMOR_PRUNE_VERSION; changed = true; }
    if (pruned) _mcConsole(`Java & Stuff: removed ${pruned} custom armor model files — armor is vanilla now`, 'info');
  }
  // Armor-look packs stay off while Java & Stuff is on (vanilla armor).
  {
    const entries = _readResourcepackEntries(installGameDir);
    if (entries) {
      const keep = entries.filter(e => !JAVASTUFF_ARMOR_PACK_RE.test(e));
      if (keep.length !== entries.length) {
        _writeResourcepackEntries(installGameDir, keep);
        _mcConsole('Java & Stuff: armor-look resource packs disabled (vanilla armor)', 'info');
      }
    }
  }
  if (manifest && mcVersion !== packMc) {
    const entries = _readResourcepackEntries(installGameDir);
    if (entries) {
      const keep = entries.filter(e => !JAVASTUFF_NATIVE_ONLY_PACK_RE.test(e));
      if (keep.length !== entries.length) {
        _writeResourcepackEntries(installGameDir, keep);
        manifest.registeredPacks = (manifest.registeredPacks || []).filter(e => !JAVASTUFF_NATIVE_ONLY_PACK_RE.test(e));
        changed = true;
        _mcConsole(`Java & Stuff: "Player Animations" pack disabled — it only works on MC ${packMc}`, 'info');
      }
    }
  }
  return changed;
}

function _removeJavaStuffPack(installGameDir, manifest) {
  let removed = 0;
  const root = path.resolve(installGameDir);
  for (const rel of (manifest.files || [])) {
    // Only ever touch things inside mods/, resourcepacks/ or shaderpacks/.
    if (typeof rel !== 'string' || !/^(mods|resourcepacks|shaderpacks)\/[^/]/.test(rel) || rel.includes('..')) continue;
    const p = path.resolve(installGameDir, rel);
    if (!p.startsWith(root + path.sep)) continue;
    try {
      if (!fs.existsSync(p)) continue;
      fs.rmSync(p, { recursive: true, force: true });
      removed++;
    } catch (_) {}
  }
  const registered = new Set(manifest.registeredPacks || []);
  if (registered.size) {
    const entries = _readResourcepackEntries(installGameDir);
    if (entries) _writeResourcepackEntries(installGameDir, entries.filter(e => !registered.has(e)));
  }
  return removed;
}

async function _ensureJavaStuffPack(installGameDir, mcVersion, enabled) {
  const manifestPath = path.join(installGameDir, '.icey-javastuff.json');
  const manifest = _readJsonSafe(manifestPath);

  if (!enabled) {
    if (manifest) {
      const n = _removeJavaStuffPack(installGameDir, manifest);
      try { fs.unlinkSync(manifestPath); } catch (_) {}
      _mcConsole(`Java & Stuff disabled — removed ${n} files`, 'info');
    }
    return;
  }

  const packPath = _javaStuffPackPath();
  if (!packPath) { _mcConsole('Java & Stuff pack file is missing from this build — skipped', 'warn'); return; }
  const buf = fs.readFileSync(packPath);
  const entries = _zipEntries(buf);
  const indexEntry = entries.find(e => e.name === 'modrinth.index.json');
  if (!indexEntry) { _mcConsole('Java & Stuff pack is corrupt (no index) — skipped', 'warn'); return; }
  const index = JSON.parse(_zipReadEntry(buf, indexEntry).toString('utf-8'));
  const packVersion = index.versionId || '0';
  const packMc = index.dependencies?.minecraft || '';

  if (manifest && manifest.complete && manifest.mcVersion === mcVersion && manifest.packVersion === packVersion) {
    if (_tidyInstalledJavaStuff(installGameDir, manifest, mcVersion, packMc)) _writeJsonSafe(manifestPath, manifest);
    return;
  }
  if (manifest && manifest.mcVersion !== mcVersion) {
    // Installation switched MC version: throw away the old file set first.
    _removeJavaStuffPack(installGameDir, manifest);
  }

  const exact = packMc === mcVersion;
  _mcToast(`Installing Java & Stuff for Minecraft ${mcVersion}${exact ? '' : ' (re-matching each mod to this version)'} — this takes a few minutes the first time`, 'info');
  _mcConsole(`Java & Stuff: installing pack v${packVersion} into MC ${mcVersion}`, 'info');

  const modsDir = path.join(installGameDir, 'mods');
  fs.mkdirSync(modsDir, { recursive: true });
  const installed = new Set((manifest && manifest.mcVersion === mcVersion) ? (manifest.files || []) : []);
  const skipped = [];
  const packMods = new Map(); // mods/<filename> we placed → { projectId, versionId }
  const files = (index.files || []).filter(f => !(f.env && f.env.client === 'unsupported'));

  // Resolve + download with a small worker pool.
  let done = 0;
  const work = files.slice();
  const idIndex = _buildModIdIndex(modsDir);
  const worker = async () => {
    while (work.length) {
      const f = work.shift();
      const relPath = String(f.path || '').replace(/\\/g, '/');
      if (!relPath || relPath.includes('..')) continue;
      const folder = relPath.split('/')[0];
      const originalName = relPath.split('/').pop();
      const pre = folder === 'mods' ? _platformIncompatible(null, originalName) : null;
      if (pre) {
        skipped.push(originalName + ' (' + pre.why + ')');
        continue;
      }
      const dlUrl = (f.downloads || [])[0] || '';
      const m = dlUrl.match(/cdn\.modrinth\.com\/data\/([^/]+)\/versions\/([^/]+)\//);
      let res = null;
      try {
        if (exact || !m) {
          res = { filename: originalName, url: dlUrl, sha1: f.hashes?.sha1 || null, projectId: m ? m[1] : null, versionId: m ? m[2] : null };
        } else {
          const loader = folder === 'mods' ? 'fabric' : null;
          res = await _resolveModForMc(m[1], mcVersion, loader);
          if (!res) { skipped.push(originalName); continue; }
        }
        const post = folder === 'mods' ? _platformIncompatible(null, res.filename) : null;
        if (post) {
          skipped.push(res.filename + ' (' + post.why + ')');
          continue;
        }
        const destPath = path.join(installGameDir, folder, res.filename);
        await _installResolvedFile(res, destPath);
        installed.add(folder + '/' + res.filename);
        if (folder === 'mods') {
          const dlMeta = _readFabricModMeta(destPath);
          const bad = dlMeta ? _platformIncompatible(dlMeta.id, null) : null;
          if (bad) {
            try { fs.unlinkSync(destPath); } catch (_) {}
            installed.delete(folder + '/' + res.filename);
            skipped.push(res.filename + ' (' + bad.why + ')');
            continue;
          }
          packMods.set(res.filename, { projectId: res.projectId || (m ? m[1] : null), versionId: res.versionId || null, folder });
          // Drop older duplicates of the same mod id (user copies or a
          // previous pack version). Launcher-managed Icey*.jar copies
          // yield to the pack's copy so nothing is installed twice.
          const meta = _readFabricModMeta(destPath);
          const other = meta && meta.id ? _findJarByModId(modsDir, meta.id, res.filename, idIndex) : null;
          if (other) {
            try { fs.unlinkSync(path.join(modsDir, other)); _mcConsole(`Java & Stuff: replaced duplicate ${other}`, 'info'); } catch (_) {}
          }
          if (meta && meta.id) idIndex.set(meta.id, res.filename);
        }
      } catch (e) {
        log('warn', '[JAVASTUFF] ' + originalName + ': ' + e.message);
        skipped.push(originalName);
      } finally {
        done++;
        if (done % 10 === 0 || done === files.length) _mcConsole(`Java & Stuff: ${done}/${files.length} files`, 'info');
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);

  // Newest-of-each isn't always a coherent set (Sodium 0.8.14 breaks Iris
  // ≤1.10.7, SodiumCoreShaderSupport pins Sodium 0.8.12, …). Read the real
  // manifests and re-pick / drop until Fabric's own checks would pass.
  if (packMods.size) {
    try {
      const dropped = await _repairPackConflicts(modsDir, mcVersion, packMods);
      for (const f of dropped) skipped.push(f + ' (incompatible with the rest)');
      for (const key of [...installed]) if (key.startsWith('mods/') && !packMods.has(key.slice(5))) installed.delete(key);
      for (const f of packMods.keys()) installed.add('mods/' + f);
    } catch (e) {
      log('warn', '[JAVASTUFF] conflict repair failed: ' + e.message);
    }
  }

  // Overrides: configs, resource packs, shader packs shipped inside the pack.
  let overrideCount = 0;
  for (const e of entries) {
    if (e.isDir || !e.name.startsWith('overrides/')) continue;
    const rel = e.name.slice('overrides/'.length);
    if (!rel || rel.includes('..')) continue;
    const top = rel.split('/')[0];
    if (JAVASTUFF_SKIP_OVERRIDES.test(rel)) continue;
    if (JAVASTUFF_EXCLUDED_OVERRIDE_RE.test(rel)) continue; // FancyMenu layouts etc.
    if (top === 'resourcepacks' && JAVASTUFF_ARMOR_MODEL_RE.test('/' + rel)) continue; // keep vanilla armor
    const dest = path.join(installGameDir, rel);
    // Keep the user's own edits to config files across re-installs.
    if (top === 'config' && fs.existsSync(dest)) continue;
    const data = _zipReadEntry(buf, e);
    if (!data) continue;
    try {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, data);
      overrideCount++;
      if (top === 'resourcepacks' || top === 'shaderpacks') {
        installed.add(rel.split('/').slice(0, 2).join('/'));
      }
    } catch (err) {
      log('warn', '[JAVASTUFF] override ' + rel + ': ' + err.message);
    }
  }

  // Enable the pack's resource packs (minus the armor ones) in options.txt.
  const registered = new Set(manifest?.registeredPacks || []);
  const optEntry = entries.find(e => e.name === 'overrides/options.txt');
  if (optEntry) {
    const text = (_zipReadEntry(buf, optEntry) || Buffer.alloc(0)).toString('utf-8');
    const line = text.split('\n').find(l => l.startsWith('resourcePacks:'));
    let packList = [];
    try { packList = line ? JSON.parse(line.slice('resourcePacks:'.length)) : []; } catch (_) {}
    const current = _readResourcepackEntries(installGameDir) || ['vanilla'];
    for (const entry of packList) {
      if (JAVASTUFF_ARMOR_PACK_RE.test(entry)) continue;
      if (!exact && JAVASTUFF_NATIVE_ONLY_PACK_RE.test(entry)) continue;
      if (entry.startsWith('file/')) {
        const p = path.join(installGameDir, 'resourcepacks', entry.slice(5));
        if (!fs.existsSync(p)) continue;
      }
      if (!current.includes(entry)) { current.push(entry); registered.add(entry); }
    }
    _writeResourcepackEntries(installGameDir, current);
  }

  _writeJsonSafe(manifestPath, {
    mcVersion, packVersion, complete: true, armorPruned: JAVASTUFF_ARMOR_PRUNE_VERSION,
    files: [...installed],
    registeredPacks: [...registered],
    skipped,
    installedAt: Date.now(),
  });
  const summary = `Java & Stuff installed: ${installed.size} files` + (skipped.length ? `, ${skipped.length} not available for MC ${mcVersion}` : '');
  _mcConsole(summary, skipped.length ? 'warn' : 'info');
  _mcToast(summary + '. Armor packs are installed but off — enable them in-game under Resource Packs.', 'success');
}

// ── Mod version compatibility checking ──────────────────────────────────
// Strip semver build metadata / pre-release so "0.8.13+mc1.21.11",
// "1.10.7+1.21.11-fabric" and "0.9-" all compare on their core numbers.
function _fabricVersionCore(v) {
  return String(v || '').trim().replace(/^[vV]/, '').split('+')[0].split('-')[0];
}

function _parseVersion(str) {
  const parts = _fabricVersionCore(str).split('.').map(p => { const n = parseInt(p, 10); return Number.isFinite(n) ? n : 0; });
  while (parts.length < 3) parts.push(0);
  return parts;
}

// fabric.mod.json allows a single range string or an array meaning "any of".
function _satisfiesAny(version, rangeOrList) {
  const list = Array.isArray(rangeOrList) ? rangeOrList : [rangeOrList];
  if (!list.length) return true;
  return list.some(r => _satisfiesVersionRange(version, r));
}

function _compareVersions(a, b) {
  for (let i = 0; i < 3; i++) {
    if ((a[i] || 0) > (b[i] || 0)) return 1;
    if ((a[i] || 0) < (b[i] || 0)) return -1;
  }
  return 0;
}

// "0.9.3-beta.1" → "beta.1"; null for a plain release. Build metadata
// after "+" is not part of it ("2.10.2+1.21.11-fabric" is a release).
function _prereleaseOf(v) {
  const main = String(v || '').trim().split('+')[0];
  const i = main.indexOf('-');
  return i < 0 ? null : main.slice(i + 1);
}
// Like _compareVersions, but a pre-release sorts below its release, as the
// Fabric loader does it: 0.9.3-beta.1 < 0.9.3. Without this a rule such as
// "breaks sodium <=0.9.3-beta.1" also matched 0.9.3 itself.
function _compareWithPre(aStr, bStr) {
  const c = _compareVersions(_parseVersion(aStr), _parseVersion(bStr));
  if (c !== 0) return c;
  const pa = _prereleaseOf(aStr), pb = _prereleaseOf(bStr);
  if (pa === null || pb === null) return pa === pb ? 0 : (pa === null ? 1 : -1);
  const xa = pa.split('.'), xb = pb.split('.');
  for (let i = 0; i < Math.max(xa.length, xb.length); i++) {
    if (xa[i] === undefined) return -1;
    if (xb[i] === undefined) return 1;
    const na = /^\d+$/.test(xa[i]), nb = /^\d+$/.test(xb[i]);
    if (na && nb) { if (Number(xa[i]) !== Number(xb[i])) return Number(xa[i]) < Number(xb[i]) ? -1 : 1; }
    else if (na !== nb) return na ? -1 : 1;
    else if (xa[i] !== xb[i]) return xa[i] < xb[i] ? -1 : 1;
  }
  return 0;
}

function _satisfiesVersionRange(version, range) {
  if (!range || range === '*') return true;
  // Handle OR conditions (||)
  const orParts = range.split('||').map(s => s.trim());
  for (const orPart of orParts) {
    const conditions = orPart.split(/\s+/).filter(Boolean);
    let allMet = true;
    for (const cond of conditions) {
      if (cond === '*') continue;
      // Tilde range ~1.21.1 -> >=1.21.1 <1.22.0
      if (cond.startsWith('~')) {
        const ver = _parseVersion(cond.slice(1));
        const v = _parseVersion(version);
        if (_compareVersions(v, ver) < 0 || v[0] !== ver[0] || v[1] !== ver[1]) { allMet = false; break; }
        continue;
      }
      // Caret range ^1.21.1 -> >=1.21.1 <2.0.0
      if (cond.startsWith('^')) {
        const ver = _parseVersion(cond.slice(1));
        const v = _parseVersion(version);
        if (_compareVersions(v, ver) < 0 || v[0] !== ver[0]) { allMet = false; break; }
        continue;
      }
      // Wildcard versions like 1.21.x (checked on the core part so build
      // metadata like "+mc1.21.11-fabric" can't be mistaken for a wildcard)
      const condCore = _fabricVersionCore(cond.replace(/^[><=~^]+/, ''));
      if (condCore.includes('x') || condCore.includes('*')) {
        const parts = condCore.split('.');
        const v = _parseVersion(version);
        let match = true;
        for (let i = 0; i < parts.length; i++) {
          if (parts[i] === 'x' || parts[i] === '*') continue;
          if (v[i] !== Number(parts[i])) { match = false; break; }
        }
        if (!match) { allMet = false; break; }
        continue;
      }
      // Operators: >=, <=, >, <, =
      let op = '=', verStr = cond;
      if (cond.startsWith('>=')) { op = '>='; verStr = cond.slice(2); }
      else if (cond.startsWith('<=')) { op = '<='; verStr = cond.slice(2); }
      else if (cond.startsWith('>')) { op = '>'; verStr = cond.slice(1); }
      else if (cond.startsWith('<')) { op = '<'; verStr = cond.slice(1); }
      else if (cond.startsWith('=')) { op = '='; verStr = cond.slice(1); }
      const cmp = _compareWithPre(version, verStr);
      if (op === '>=' && cmp < 0) { allMet = false; break; }
      if (op === '<=' && cmp > 0) { allMet = false; break; }
      if (op === '>' && cmp <= 0) { allMet = false; break; }
      if (op === '<' && cmp >= 0) { allMet = false; break; }
      if (op === '=' && cmp !== 0) { allMet = false; break; }
    }
    if (allMet) return true;
  }
  return false;
}

// ── ZIP file extractor using central directory (handles all JARs) ──────
// ── Helpers: options.txt resource-pack list manipulation ────────────────
// ── IceyHead: a one-texture resource pack with the player's face ──────
// The mod draws textures/gui/title/iceyclient_head.png above its wordmark
// on the title screen and ships the mascot for it. This pack lays the
// player's own face over that file: the 8x8 face of the skin with the
// outer layer (hat) on top, as a 64x64 picture. A folder pack, so nothing
// has to be zipped; pack_format 12 like the panorama packs, which load on
// every version the same way.
function _pngEncodeRgba(w, h, rgba) {
  const zlib = require('zlib');
  const table = _pngEncodeRgba._t || (_pngEncodeRgba._t = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })());
  const crc = (buf) => { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const chunk = (type, data) => {
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, sum]);
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** Reads an 8-bit, non-interlaced PNG (grey, RGB, palette, with or without alpha) into RGBA. Null for anything else. */
function _pngDecodeRgba(buf) {
  const zlib = require('zlib');
  if (!buf || buf.length < 33 || buf.readUInt32BE(0) !== 0x89504E47) return null;
  let w = 0, h = 0, type = 0, pal = null, trns = null; const idat = [];
  for (let p = 8; p + 8 <= buf.length;) {
    const len = buf.readUInt32BE(p), name = buf.toString('ascii', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (name === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); type = data[9]; if (data[8] !== 8 || data[12] !== 0) return null; }
    else if (name === 'PLTE') pal = data;
    else if (name === 'tRNS') trns = data;
    else if (name === 'IDAT') idat.push(data);
    else if (name === 'IEND') break;
    p += 12 + len;
  }
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!w || !h || !ch || w > 1024 || h > 1024) return null;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  if (raw.length < (stride + 1) * h) return null;
  const img = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? img[dst + x - ch] : 0, b = y ? img[dst + x - stride] : 0, c = (x >= ch && y) ? img[dst + x - stride - ch] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c); }
      img[dst + x] = v & 0xFF;
    }
  }
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    let r, g, b, al = 255;
    if (type === 6) { r = img[i * 4]; g = img[i * 4 + 1]; b = img[i * 4 + 2]; al = img[i * 4 + 3]; }
    else if (type === 2) { r = img[i * 3]; g = img[i * 3 + 1]; b = img[i * 3 + 2]; }
    else if (type === 3) { const n = img[i]; if (!pal) return null; r = pal[n * 3]; g = pal[n * 3 + 1]; b = pal[n * 3 + 2]; al = trns && n < trns.length ? trns[n] : 255; }
    else if (type === 4) { r = g = b = img[i * 2]; al = img[i * 2 + 1]; }
    else { r = g = b = img[i]; }
    rgba[i * 4] = r; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = b; rgba[i * 4 + 3] = al;
  }
  return { w, h, rgba };
}

/**
 * Face (and hat layer) of a skin PNG as a square RGBA PNG, or null when the
 * picture can't be read. `pad` leaves a clear margin and `radius` rounds the
 * corners, for use as an app icon.
 */
function _skinFacePng(skinBuf, size = 64, pad = 0, radius = 0) {
  const dec = _pngDecodeRgba(skinBuf);
  if (!dec) return null;
  const { w, h, rgba: px } = dec;
  if (w < 64 || h < 32) return null;
  const k = w / 64;                                 // HD skins: 128 wide and up
  const at = (sx, sy) => (Math.floor(sy * k) * w + Math.floor(sx * k)) * 4;
  // Old 64x32 skins have no alpha in the hat area: a hat that is fully
  // opaque everywhere is the "no hat" filler, so it is left out.
  let clear = 0;
  for (let y = 8; y < 16; y++) for (let x = 40; x < 48; x++) if (px[at(x, y) + 3] < 255) clear++;
  const hatUsed = clear > 0;
  const cells = [];
  for (let cy = 0; cy < 8; cy++) for (let cx = 0; cx < 8; cx++) {
    const f = at(8 + cx, 8 + cy), o = at(40 + cx, 8 + cy);
    const a = hatUsed ? px[o + 3] / 255 : 0;
    cells.push([Math.round(px[o] * a + px[f] * (1 - a)), Math.round(px[o + 1] * a + px[f + 1] * (1 - a)), Math.round(px[o + 2] * a + px[f + 2] * (1 - a))]);
  }
  const out = Buffer.alloc(size * size * 4);
  const inner = size - 2 * pad;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x - pad, v = y - pad;
    if (u < 0 || v < 0 || u >= inner || v >= inner) continue;
    if (radius > 0) {
      const dx = u < radius ? radius - u - 0.5 : (u >= inner - radius ? u - (inner - radius) + 0.5 : 0);
      const dy = v < radius ? radius - v - 0.5 : (v >= inner - radius ? v - (inner - radius) + 0.5 : 0);
      if (dx > 0 && dy > 0 && dx * dx + dy * dy > radius * radius) continue;
    }
    const c = cells[Math.min(7, Math.floor(v * 8 / inner)) * 8 + Math.min(7, Math.floor(u * 8 / inner))];
    const i = (y * size + x) * 4;
    out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255;
  }
  return _pngEncodeRgba(size, size, out);
}

// ── Account pictures from the real skin ───────────────────────────────
// The launcher used to ask an outside service for a face by player name.
// After a rename that service keeps answering with old data for the new
// name. The skin file itself (its address comes with the sign-in) is the
// truth, so faces are cut from it here. The active account's face is also
// the app's icon in the Dock / taskbar while the launcher runs.
const _skinBytesCache = new Map();    // skin address -> Buffer
async function _skinBytes(skinUrl) {
  const url = String(skinUrl || '').replace(/^http:/, 'https:');
  if (!/^https:\/\/textures\.minecraft\.net\//.test(url)) return null;
  if (_skinBytesCache.has(url)) return _skinBytesCache.get(url);
  const res = await Promise.race([fetch(url), new Promise(resolve => setTimeout(() => resolve(null), 6000))]);
  if (!res || !res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  _skinBytesCache.set(url, buf);
  return buf;
}
let _appIconSkin = null;
async function _accountFaces() {
  const store = readAuthStore();
  const out = {};
  await Promise.all(store.accounts.map(async (a) => {
    try {
      if (!a.username || !a.skinUrl) return;
      const buf = await _skinBytes(a.skinUrl);
      const png = buf && _skinFacePng(buf, 64);
      if (png) out[a.username.toLowerCase()] = 'data:image/png;base64,' + png.toString('base64');
    } catch (_) {}
  }));
  try {
    const active = store.accounts.find(a => a.uuid === store.activeUuid);
    const key = active && active.skinUrl ? active.skinUrl : '';
    if (key !== _appIconSkin) {
      const { nativeImage } = require('electron');
      const buf = key ? await _skinBytes(key) : null;
      const png = buf && _skinFacePng(buf, 512, 52, 84);
      if (png) {
        const img = nativeImage.createFromBuffer(png);
        if (process.platform === 'darwin' && app.dock) app.dock.setIcon(img);
        else if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setIcon(img);
        _appIconSkin = key;
      }
    }
  } catch (e) { log('warn', 'App icon from skin: ' + e.message); }
  return out;
}

async function _installHeadPack(installGameDir, auth) {
  const name = 'IceyHead';
  const dir = path.join(installGameDir, 'resourcepacks', name);
  const pngPath = path.join(dir, 'assets', 'iceymod', 'textures', 'gui', 'title', 'iceyclient_head.png');
  const stampPath = path.join(dir, '.skin');
  const skinUrl = auth && auth.skinUrl ? String(auth.skinUrl).replace(/^http:/, 'https:') : null;
  if (!skinUrl) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    _unregisterResourcepackLine(installGameDir, name);
    return;
  }
  let current = null;
  try { current = fs.readFileSync(stampPath, 'utf-8'); } catch (_) {}
  if (current !== skinUrl || !fs.existsSync(pngPath)) {
    const skinBuf = await _skinBytes(skinUrl);
    if (!skinBuf) { if (!fs.existsSync(pngPath)) return; }
    else {
      const png = _skinFacePng(skinBuf);
      if (!png) return;
      fs.mkdirSync(path.dirname(pngPath), { recursive: true });
      fs.writeFileSync(path.join(dir, 'pack.mcmeta'), _packMeta('Your face on the Icey Client title screen'));
      fs.writeFileSync(pngPath, png);
      fs.writeFileSync(stampPath, skinUrl);
      log('info', 'Title screen head: ' + auth.username);
    }
  }
  _registerResourcepackLine(installGameDir, name, true, true);
}

// `last` moves the pack to the end of the list, which is the top of the
// stack in the game: it then wins over the player's own packs.
// incompatibleResourcePacks is the game's "I know, load it anyway" list: a
// pack whose format the game calls incompatible is dropped from options.txt
// at start-up unless it is listed there. So old-format packs (the panorama
// zips) are put on it. A pack the game finds compatible must NOT be on it:
// the game then only takes it off the list and, in that same start, leaves
// the pack unloaded. 1.87.17 listed IceyGlass and IceyHead there on every
// launch, so they never loaded. `compatible` packs are taken off instead.
function _registerResourcepackLine(installGameDir, filename, last, compatible) {
  const optionsPath = path.join(installGameDir, 'options.txt');
  let lines = [];
  if (fs.existsSync(optionsPath)) lines = fs.readFileSync(optionsPath, 'utf-8').split('\n');
  const entry = 'file/' + filename;
  const put = (key, fallback, toEnd) => {
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].startsWith(key + ':')) continue;
      try {
        let packs = JSON.parse(lines[i].slice(key.length + 1));
        if (toEnd) packs = packs.filter(p => p !== entry);
        if (!packs.includes(entry)) packs.push(entry);
        lines[i] = key + ':' + JSON.stringify(packs);
      } catch (_) {
        lines[i] = key + ':' + JSON.stringify(fallback);
      }
      return;
    }
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    lines.push(key + ':' + JSON.stringify(fallback));
  };
  put('resourcePacks', ['vanilla', entry], !!last);
  if (compatible) {
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].startsWith('incompatibleResourcePacks:')) continue;
      try { lines[i] = 'incompatibleResourcePacks:' + JSON.stringify(JSON.parse(lines[i].slice('incompatibleResourcePacks:'.length)).filter(p => p !== entry)); } catch (_) {}
    }
  } else {
    put('incompatibleResourcePacks', [entry], false);
  }
  fs.mkdirSync(installGameDir, { recursive: true });
  try { fs.writeFileSync(optionsPath, lines.join('\n'), 'utf-8'); } catch (_) {}
}

// pack.mcmeta that every supported game version accepts: the old single
// number, the 1.20.2+ range and the 1.21.9+ min/max pair. The range starts
// at 15 because the game refuses a ranged pack that claims less ("Multi-
// version packs cannot support minimum version of less than 15"; seen on
// 1.21.11, which then ignores the pack completely).
function _packMeta(description) {
  return JSON.stringify({ pack: { pack_format: 15, supported_formats: [15, 9999], min_format: 15, max_format: 9999, description } }, null, 2);
}

// ── Icey Shaders ──────────────────────────────────────────────────────
// The launcher carries its own shader pack (resources/shaderpacks/IceyShaders).
// With the setting on, a Fabric installation gets the pack in shaderpacks/,
// Iris (and the Sodium build that Iris asks for, when none is there) in
// mods/, and Iris's config pointed at the pack. With it off, Iris is told
// to render without shaders, but only if it was our pack that was selected:
// a pack the player picked themselves is left alone.
function _copyDirPlain(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const a = path.join(from, name), b = path.join(to, name);
    if (fs.statSync(a).isDirectory()) _copyDirPlain(a, b);
    else fs.writeFileSync(b, fs.readFileSync(a));     // read + write: works out of the asar too
  }
}
function _irisConfig(gameDir, edit) {
  const file = path.join(gameDir, 'config', 'iris.properties');
  const map = new Map();
  try {
    for (const line of fs.readFileSync(file, 'utf-8').split(/\r?\n/)) {
      const i = line.indexOf('=');
      if (i > 0 && !line.startsWith('#')) map.set(line.slice(0, i).trim(), line.slice(i + 1).trim());
    }
  } catch (_) {}
  if (!edit(map)) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, [...map].map(([k, v]) => k + '=' + v).join('\n') + '\n', 'utf-8');
}
async function _applyIceyShaders(gameDir, installation, enabled) {
  const PACK = 'IceyShaders';
  const isFabric = installation && (installation.platform === 'fabric' || installation.fabricActive);
  if (!enabled || !isFabric) {
    try { fs.unlinkSync(path.join(gameDir, 'config', '.icey-shaders-on')); } catch (_) {}    // switching the setting back on applies again
    _irisConfig(gameDir, (m) => {
      if (m.get('shaderPack') !== PACK || m.get('enableShaders') === 'false') return false;
      m.set('enableShaders', 'false');
      return true;
    });
    return;
  }
  const src = [path.join(__dirname, 'resources', 'shaderpacks', PACK), path.join(process.resourcesPath || '', 'shaderpacks', PACK)]
    .find(p => { try { return fs.existsSync(path.join(p, 'shaders', 'shaders.properties')); } catch (_) { return false; } });
  if (!src) { log('warn', 'Icey Shaders: the pack is missing from this build'); return; }

  // Iris, in the build for this game version
  const modsDir = path.join(gameDir, 'mods');
  fs.mkdirSync(modsDir, { recursive: true });
  const have = fs.readdirSync(modsDir);
  const q = (id) => `https://api.modrinth.com/v2/project/${id}/version?game_versions=${encodeURIComponent(JSON.stringify([installation.version]))}&loaders=${encodeURIComponent('["fabric"]')}`;
  let iris = null;
  if (!have.some(f => /^iris.*\.jar$/i.test(f))) {
    const list = await httpGet(q('YL57xq9U'));
    iris = Array.isArray(list) ? (list.find(v => v.version_type === 'release') || list[0]) : null;
    const file = iris && (iris.files.find(f => f.primary) || iris.files[0]);
    if (!file) {
      _mcToast('Icey Shaders: Iris is not out for Minecraft ' + installation.version + ' yet', 'info');
      log('warn', 'Icey Shaders: no Iris for ' + installation.version);
      return;
    }
    await downloadFile(file.url, path.join(modsDir, file.filename));
    log('info', 'Icey Shaders: installed ' + file.filename);
  }
  // Iris does not start without Sodium. When none is there (the speed mods
  // are off, or it was deleted), fetch the exact build this Iris was made
  // against, not simply the newest: the newest often refuses this Iris.
  const modsNow = _scanMods(modsDir);
  if (modsNow.has('iris') && !modsNow.has('sodium')) {
    if (!iris) {
      try {
        const hash = _sha1File(path.join(modsDir, modsNow.get('iris').file));
        const found = await _modrinthPostJson('https://api.modrinth.com/v2/version_files', { hashes: [hash], algorithm: 'sha1' });
        iris = (found && found[hash]) || null;
      } catch (_) {}
    }
    const dep = ((iris && iris.dependencies) || []).find(d => d.project_id === 'AANobbMI' && d.version_id);
    const sv = dep ? await httpGet('https://api.modrinth.com/v2/version/' + dep.version_id) : (await httpGet(q('AANobbMI')) || [])[0];
    const sf = sv && sv.files && (sv.files.find(f => f.primary) || sv.files[0]);
    if (sf) { await downloadFile(sf.url, path.join(modsDir, sf.filename)); log('info', 'Icey Shaders: installed ' + sf.filename); }
  }

  // The pack itself, refreshed when the launcher that carries it changes
  const dest = path.join(gameDir, 'shaderpacks', PACK);
  const stampPath = path.join(dest, '.version');
  const stamp = app.getVersion();
  let current = null;
  try { current = fs.readFileSync(stampPath, 'utf-8'); } catch (_) {}
  if (current !== stamp) {
    try { fs.rmSync(dest, { recursive: true, force: true }); } catch (_) {}
    _copyDirPlain(src, dest);
    fs.writeFileSync(stampPath, stamp);
    log('info', 'Icey Shaders: pack written');
  }
  // Switched on once. After that the game decides: N turns the shaders off
  // and they stay off (this used to switch them back on at every start),
  // and the mod's shader guard can turn them off on a slow graphics card.
  const onceFile = path.join(gameDir, 'config', '.icey-shaders-on');
  if (!fs.existsSync(onceFile)) {
    _irisConfig(gameDir, (m) => {
      m.set('shaderPack', PACK);
      m.set('enableShaders', 'true');
      return true;
    });
    try { fs.mkdirSync(path.dirname(onceFile), { recursive: true }); fs.writeFileSync(onceFile, stamp); } catch (_) {}
  }
}

// ── IceyGlass: the mod's glass buttons, above the player's own packs ──
// The mod carries the glass widget sprites as overrides of the vanilla
// ones, but any resource pack that brings its own buttons (Bare Bones,
// most PvP packs) sits above a mod and put the grey buttons back. The
// same sprites, copied out of the mod jar into a pack at the top of the
// stack, win.
const _GLASS_SPRITES = ['button', 'button_highlighted', 'button_disabled', 'slider', 'slider_highlighted', 'slider_handle',
  'slider_handle_highlighted', 'text_field', 'text_field_highlighted', 'tab', 'tab_highlighted', 'tab_selected',
  'tab_selected_highlighted', 'scroller', 'scroller_background', 'checkbox', 'checkbox_highlighted', 'checkbox_selected',
  'checkbox_selected_highlighted'];
function _installGlassPack(installGameDir, enabled) {
  const name = 'IceyGlass';
  const dir = path.join(installGameDir, 'resourcepacks', name);
  const remove = () => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    _unregisterResourcepackLine(installGameDir, name);
  };
  if (!enabled) return remove();
  const modsDir = path.join(installGameDir, 'mods');
  let jar = null;
  try { jar = fs.readdirSync(modsDir).find(f => /^iceymod-mc.*\.jar$/i.test(f) && !/sources/i.test(f)); } catch (_) {}
  if (!jar) return remove();
  const jarPath = path.join(modsDir, jar);
  const st = fs.statSync(jarPath);
  const stamp = jar + ':' + st.size + ':' + Math.round(st.mtimeMs);
  const stampPath = path.join(dir, '.from');
  let current = null;
  try { current = fs.readFileSync(stampPath, 'utf-8'); } catch (_) {}
  if (current !== stamp) {
    const zip = fs.readFileSync(jarPath);
    const base = 'assets/minecraft/textures/gui/sprites/widget/';
    const out = path.join(dir, 'assets', 'minecraft', 'textures', 'gui', 'sprites', 'widget');
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    let n = 0;
    for (const sprite of _GLASS_SPRITES) {
      for (const ext of ['.png', '.png.mcmeta']) {
        const data = _extractFileFromZip(zip, base + sprite + ext);
        if (!data) continue;
        fs.mkdirSync(out, { recursive: true });
        fs.writeFileSync(path.join(out, sprite + ext), data);
        n++;
      }
    }
    if (!n) return remove();                       // a mod jar from before the glass look
    fs.writeFileSync(path.join(dir, 'pack.mcmeta'), _packMeta('Icey Client glass buttons'));
    fs.writeFileSync(stampPath, stamp);
    log('info', 'Glass buttons pack written (' + n + ' files)');
  }
  _registerResourcepackLine(installGameDir, name, true, true);
}

// ── IceyVanilla: Minecraft's own buttons, for the "Vanilla" main menu ──
// The mod jar carries the glass buttons as overrides of the vanilla
// sprites, so leaving IceyGlass out is not enough to get the grey buttons
// back. With the Vanilla menu chosen, the same sprites are copied out of
// the player's own game jar into a pack at the top of the stack. Nothing
// of Mojang's is shipped with the launcher.
function _installVanillaPack(installGameDir, enabled, clientJar) {
  const name = 'IceyVanilla';
  const dir = path.join(installGameDir, 'resourcepacks', name);
  const remove = () => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    _unregisterResourcepackLine(installGameDir, name);
  };
  if (!enabled || !clientJar || !fs.existsSync(clientJar)) return remove();
  const st = fs.statSync(clientJar);
  const stamp = path.basename(clientJar) + ':' + st.size + ':' + Math.round(st.mtimeMs);
  const stampPath = path.join(dir, '.from');
  let current = null;
  try { current = fs.readFileSync(stampPath, 'utf-8'); } catch (_) {}
  if (current !== stamp) {
    const zip = fs.readFileSync(clientJar);
    const base = 'assets/minecraft/textures/gui/sprites/widget/';
    const out = path.join(dir, 'assets', 'minecraft', 'textures', 'gui', 'sprites', 'widget');
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    let n = 0;
    for (const sprite of _GLASS_SPRITES) {
      for (const ext of ['.png', '.png.mcmeta']) {
        const data = _extractFileFromZip(zip, base + sprite + ext);
        if (!data) continue;
        fs.mkdirSync(out, { recursive: true });
        fs.writeFileSync(path.join(out, sprite + ext), data);
        n++;
      }
    }
    if (!n) return remove();
    fs.writeFileSync(path.join(dir, 'pack.mcmeta'), _packMeta('Minecraft\'s own buttons (Vanilla main menu)'));
    fs.writeFileSync(stampPath, stamp);
    log('info', 'Vanilla buttons pack written (' + n + ' files)');
  }
  _registerResourcepackLine(installGameDir, name, true, true);
}

// Add `key:value` to options.txt only if that key isn't set yet — used to
// give a mod keybind a different default without overriding a choice the
// user made in Controls (MC only writes a key line once it's been changed).
function _ensureOptionDefault(installGameDir, key, value) {
  try {
    const optionsPath = path.join(installGameDir, 'options.txt');
    let lines = fs.existsSync(optionsPath) ? fs.readFileSync(optionsPath, 'utf-8').split('\n') : [];
    if (lines.some(l => l.startsWith(key + ':'))) return false;
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    lines.push(key + ':' + value);
    fs.mkdirSync(installGameDir, { recursive: true });
    fs.writeFileSync(optionsPath, lines.join('\n') + '\n', 'utf-8');
    return true;
  } catch (_) { return false; }
}

// Set `key:value` in options.txt when the current value (or absence)
// passes `when`. Used to move a mod keybind off a key Icey already uses.
function _setOptionIf(installGameDir, key, value, when) {
  try {
    const optionsPath = path.join(installGameDir, 'options.txt');
    let lines = fs.existsSync(optionsPath) ? fs.readFileSync(optionsPath, 'utf-8').split('\n') : [];
    const idx = lines.findIndex(l => l.startsWith(key + ':'));
    const current = idx >= 0 ? lines[idx].slice(key.length + 1).trim() : '';
    if (!when(current)) return false;
    if (current === value) return false;
    if (idx >= 0) lines[idx] = key + ':' + value;
    else { while (lines.length && lines[lines.length - 1] === '') lines.pop(); lines.push(key + ':' + value); }
    fs.mkdirSync(installGameDir, { recursive: true });
    fs.writeFileSync(optionsPath, lines.join('\n') + '\n', 'utf-8');
    return true;
  } catch (_) { return false; }
}

// Insert `version:<dataVersion>` at the top of options.txt when the file has
// none (only files the launcher wrote from scratch lack it — Minecraft
// always writes one). The data version comes from version.json inside the
// client jar ("world_version"), which is what Minecraft itself stamps.
const _clientDataVersionCache = new Map();
function _clientDataVersion(clientJar) {
  if (_clientDataVersionCache.has(clientJar)) return _clientDataVersionCache.get(clientJar);
  let dv = 0;
  try {
    const buf = fs.readFileSync(clientJar);
    const entry = _zipEntries(buf).find(e => e.name === 'version.json');
    const raw = entry ? _zipReadEntry(buf, entry) : null;
    if (raw) dv = Number(JSON.parse(raw.toString('utf-8')).world_version) || 0;
  } catch (_) {}
  _clientDataVersionCache.set(clientJar, dv);
  return dv;
}

function _ensureOptionsVersion(installGameDir, clientJar) {
  try {
    const optionsPath = path.join(installGameDir, 'options.txt');
    if (!fs.existsSync(optionsPath)) return false;
    const lines = fs.readFileSync(optionsPath, 'utf-8').split('\n');
    if (lines.some(l => l.startsWith('version:'))) return false;
    const dv = _clientDataVersion(clientJar);
    if (!dv) return false;
    lines.unshift('version:' + dv);
    fs.writeFileSync(optionsPath, lines.join('\n'), 'utf-8');
    return true;
  } catch (_) { return false; }
}

function _unregisterResourcepackLine(installGameDir, filename) {
  const optionsPath = path.join(installGameDir, 'options.txt');
  if (!fs.existsSync(optionsPath)) return;
  const lines = fs.readFileSync(optionsPath, 'utf-8').split('\n');
  const entry = 'file/' + filename;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('resourcePacks:')) {
      try {
        const packs = JSON.parse(lines[i].slice('resourcePacks:'.length));
        const filtered = packs.filter(p => p !== entry);
        lines[i] = 'resourcePacks:' + JSON.stringify(filtered);
      } catch (_) {}
      break;
    }
  }
  try { fs.writeFileSync(optionsPath, lines.join('\n'), 'utf-8'); } catch (_) {}
}

// ── Panorama packs must be whole ────────────────────────────────────────
// Since 1.21.9 the game loads the title panorama as one cube. Six faces
// that are not all the same square size make that fail, and a failed load
// makes the game switch off EVERY resource pack the player has on ("Caught
// error loading resourcepacks, removing all selected resourcepacks"). One
// of the shipped packs had four faces of 1400x1440 (fixed in 1.87.34); a
// pack is now looked at before it goes in, and one that is not whole never
// does.
const _panoOkCache = new Map();
function _panoramaPackOk(zipPath) {
  let key;
  try { const st = fs.statSync(zipPath); key = zipPath + '|' + st.size + '|' + Math.round(st.mtimeMs); } catch (_) { return false; }
  if (_panoOkCache.has(key)) return _panoOkCache.get(key);
  let ok = false;
  try {
    const buf = fs.readFileSync(zipPath);
    const byName = new Map(_zipEntries(buf).map(e => [e.name, e]));
    let size = 0;
    ok = true;
    for (let i = 0; i < 6 && ok; i++) {
      const e = byName.get('assets/minecraft/textures/gui/title/background/panorama_' + i + '.png');
      const png = e ? _zipReadEntry(buf, e) : null;
      // PNG: 8 bytes signature, then the IHDR chunk with width and height.
      if (!png || png.length < 24 || png.readUInt32BE(0) !== 0x89504e47) { ok = false; break; }
      const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
      if (!w || w !== h || (size && w !== size)) ok = false;
      size = w;
    }
  } catch (_) { ok = false; }
  _panoOkCache.set(key, ok);
  return ok;
}

// ── The player's resource packs come back after the game dropped them ───
// When a resource reload fails, the game takes every selected pack off
// (see above). The launcher remembers which packs the player had on at
// each start; when it then finds none on and the game's log says the game
// took them off, it puts them back, once per such failure. Without a
// remembered list (the first start with this version) the list is read
// from the game's own logs.
const _ICEY_PACK_ENTRY = /^file\/Icey(Panorama\.zip|Head|Glass|Vanilla|ModResourcePack\.zip|NetherPanorama\.zip)$/;
const _PACK_WIPE_MARK = 'removing all selected resourcepacks';
function _rescueResourcePacks(installGameDir) {
  const optionsPath = path.join(installGameDir, 'options.txt');
  if (!fs.existsSync(optionsPath)) return;
  const notePath = path.join(installGameDir, 'config', 'iceymod-packs.json');
  const lines = fs.readFileSync(optionsPath, 'utf-8').split('\n');
  const at = lines.findIndex(l => l.startsWith('resourcePacks:'));
  let current = [];
  if (at >= 0) { try { current = JSON.parse(lines[at].slice('resourcePacks:'.length)); } catch (_) { return; } }
  if (!Array.isArray(current)) return;
  const mine = current.filter(p => typeof p === 'string' && p.startsWith('file/') && !_ICEY_PACK_ENTRY.test(p));
  const note = _readJsonSafe(notePath) || {};
  const remember = (packs) => {
    try { fs.mkdirSync(path.dirname(notePath), { recursive: true }); fs.writeFileSync(notePath, JSON.stringify({ packs, savedAt: Date.now() }), 'utf-8'); } catch (_) {}
  };
  if (mine.length) { remember(mine); return; }

  // None on. Did the game take them off since the list was last remembered?
  const rpDir = path.join(installGameDir, 'resourcepacks');
  let present = [];
  try { present = fs.readdirSync(rpDir).filter(n => !_ICEY_PACK_ENTRY.test('file/' + n)); } catch (_) {}
  if (!present.length) return;
  const logsDir = path.join(installGameDir, 'logs');
  let logs = [];
  try {
    logs = fs.readdirSync(logsDir).filter(n => n === 'latest.log' || /^\d{4}-\d{2}-\d{2}-\d+\.log\.gz$/.test(n))
      .map(n => { try { return { file: path.join(logsDir, n), at: fs.statSync(path.join(logsDir, n)).mtimeMs }; } catch (_) { return null; } })
      .filter(Boolean).sort((a, b) => b.at - a.at).slice(0, 8);
  } catch (_) {}
  const since = Math.max(Number(note.savedAt) || 0, Date.now() - 14 * 86400000);
  const zlib = require('zlib');
  let wiped = false, fromLog = null;
  for (const l of logs) {
    if (l.at < since && wiped) break;
    let text = '';
    try { const raw = fs.readFileSync(l.file); text = l.file.endsWith('.gz') ? zlib.gunzipSync(raw).toString('utf-8') : raw.toString('utf-8'); } catch (_) { continue; }
    if (l.at >= since && text.includes(_PACK_WIPE_MARK)) wiped = true;
    if (!fromLog) {
      // The newest reload that had packs of the player's in it, in the order they were on.
      const reloads = text.split('\n').filter(x => x.includes('Reloading ResourceManager:'));
      for (let i = reloads.length - 1; i >= 0 && !fromLog; i--) {
        const list = reloads[i].slice(reloads[i].indexOf('Reloading ResourceManager:') + 26) + ',';
        const had = present.map(n => ({ n, i: list.indexOf(' file/' + n + ',') })).filter(x => x.i >= 0).sort((a, b) => a.i - b.i);
        if (had.length) fromLog = had.map(x => 'file/' + x.n);
      }
    }
  }
  if (!wiped) return;
  const want = (Array.isArray(note.packs) && note.packs.length ? note.packs : (fromLog || []))
    .filter(p => typeof p === 'string' && present.includes(p.slice(5)));
  if (!want.length) { remember([]); return; }
  const next = current.filter(p => !want.includes(p));
  if (!next.includes('vanilla')) next.unshift('vanilla');
  // The player's packs go right after the game's own, under Icey's.
  let pos = next.findIndex(p => _ICEY_PACK_ENTRY.test(p));
  if (pos < 0) pos = next.length;
  next.splice(pos, 0, ...want);
  const line = 'resourcePacks:' + JSON.stringify(next);
  if (at >= 0) lines[at] = line; else lines.push(line);
  try { fs.writeFileSync(optionsPath, lines.join('\n'), 'utf-8'); } catch (_) { return; }
  remember(want);
  log('info', 'Resource packs the game had dropped are back on: ' + want.join(', '));
}

// ── Panorama catalog ────────────────────────────────────────────────────
function getPanoramasDir() {
  const candidates = [
    path.join(__dirname, 'resources', 'panoramas'),
    path.join(process.resourcesPath || '', 'panoramas'),
  ];
  for (const p of candidates) if (p && fs.existsSync(p)) return p;
  return candidates[0];
}

function listPanoramaFiles() {
  const dir = getPanoramasDir();
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.toLowerCase().endsWith('.zip')).sort();
}

// ── Launcher background: panoramas ──────────────────────────────────────
// The launcher can show a turning panorama behind its pages in place of the
// snow picture (Settings → Appearance → Background). It shows what the
// title screen in game shows: the panorama picked in Settings, or, when
// that is set to shuffle, all of Icey's panorama packs in turn.
const BG_PANO_CACHE_DIR = path.join(DATA_DIR, 'cache', 'panoramas');
const _bgPanoFace = (i) => 'minecraft/textures/gui/title/background/panorama_' + i + '.png';
let _bgPanoSources = null;       // id → { id, name, source, heavy, read() → six Buffers }
let _bgPanoSourcesAt = 0;
const _bgPanoLoading = new Map(); // id → promise of the faces

async function _bgPanoramaSources() {
  if (_bgPanoSources && Date.now() - _bgPanoSourcesAt < 60000) return _bgPanoSources;
  const out = new Map();

  // Icey's panorama packs: the same ones the title screen in game is given.
  try {
    const dir = getPanoramasDir();
    for (const filename of listPanoramaFiles()) {
      const id = 'icey-' + filename.replace(/\.zip$/i, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
      out.set(id, { id, name: filename.replace(/\.zip$/i, ''), source: 'icey', file: filename, heavy: true,
        read: async () => {
          const buf = await fs.promises.readFile(path.join(dir, filename));
          const byName = new Map(_zipEntries(buf).map(e => [e.name, e]));
          return [0, 1, 2, 3, 4, 5].map(i => { const e = byName.get('assets/' + _bgPanoFace(i)); return e ? _zipReadEntry(buf, e) : null; });
        } });
    }
  } catch (_) {}

  _bgPanoSources = out;
  _bgPanoSourcesAt = Date.now();
  return out;
}

// The six faces of one panorama as data URLs, in the game's order (front,
// right, back, left, up, down). Pictures that come out of a big archive,
// or that are larger than the launcher needs, are kept as 1024px JPEGs in
// the cache folder, so the archive is opened once.
async function _bgPanoramaFaces(id) {
  const src = (await _bgPanoramaSources()).get(String(id));
  if (!src) return null;
  const dataUrl = (buf, type) => 'data:image/' + type + ';base64,' + buf.toString('base64');
  const done = (bufs, type) => ({ id: src.id, name: src.name, source: src.source, faces: bufs.map(b => dataUrl(b, type)) });
  const dir = path.join(BG_PANO_CACHE_DIR, src.id.replace(/[^a-z0-9-]/gi, ''));
  try {
    const bufs = [0, 1, 2, 3, 4, 5].map(i => fs.readFileSync(path.join(dir, i + '.jpg')));
    try { const now = new Date(); fs.utimesSync(dir, now, now); } catch (_) {}
    return done(bufs, 'jpeg');
  } catch (_) {}
  const raw = await src.read();
  if (!Array.isArray(raw) || raw.length !== 6 || raw.some(b => !b || b.length < 1024)) return null;
  if (!src.heavy && raw.every(b => b.length < 2.5 * 1024 * 1024)) return done(raw, 'png');
  const { nativeImage } = require('electron');
  const jpgs = [];
  for (const png of raw) {
    let img = nativeImage.createFromBuffer(png);
    const size = img.getSize();
    if (!size.width || !size.height) return null;
    if (size.width > 1024 || size.height > 1024) img = img.resize({ width: 1024, height: 1024, quality: 'best' });
    jpgs.push(img.toJPEG(88));
    await new Promise(r => setImmediate(r));       // six big pictures: let the window breathe in between
  }
  try {
    fs.mkdirSync(dir, { recursive: true });
    jpgs.forEach((b, i) => fs.writeFileSync(path.join(dir, i + '.jpg'), b));
    // Keep the newest eight; the folder must not grow with every panorama ever shown.
    const kept = fs.readdirSync(BG_PANO_CACHE_DIR, { withFileTypes: true })
      .filter(d => d.isDirectory() && /^[a-z0-9-]+$/i.test(d.name))
      .map(d => { try { return { name: d.name, at: fs.statSync(path.join(BG_PANO_CACHE_DIR, d.name)).mtimeMs }; } catch (_) { return null; } })
      .filter(Boolean).sort((a, b) => b.at - a.at);
    for (const old of kept.slice(8)) {
      try { fs.rmSync(path.join(BG_PANO_CACHE_DIR, old.name), { recursive: true, force: true }); } catch (_) {}
    }
  } catch (_) {}
  return done(jpgs, 'jpeg');
}

/**
 * Extract a Minecraft world ZIP into the installation's saves dir.
 *
 * Walks the central directory once to detect the layout:
 *   - All entries share the same root folder → extract verbatim.
 *   - No common root → wrap everything under <zip-basename>/ so MC
 *     finds level.dat at saves/<wrapper>/level.dat.
 *
 * If the resulting world folder name already exists in saves/, append
 * " (2)", " (3)" etc. Never silently overwrites.
 *
 * Returns { worldName, fileCount } or throws on bad zip / IO error.
 */
function importWorldZip(zipPath, savesDir) {
  const zlib = require('zlib');
  const buf = fs.readFileSync(zipPath);
  const len = buf.length;

  // Locate End Of Central Directory record (search backwards).
  let eocdOffset = -1;
  for (let i = len - 22; i >= Math.max(0, len - 65557); i--) {
    if (buf[i] === 0x50 && buf[i+1] === 0x4b && buf[i+2] === 0x05 && buf[i+3] === 0x06) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw new Error('Not a valid ZIP file');

  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const cdEntries = buf.readUInt16LE(eocdOffset + 10);

  // Pass 1: collect entry metadata + figure out common root prefix.
  const entries = [];
  let commonRoot = null;
  let hasLevelDat = false;
  let offset = cdOffset;
  for (let i = 0; i < cdEntries && offset < len - 46; i++) {
    if (buf[offset] !== 0x50 || buf[offset+1] !== 0x4b
        || buf[offset+2] !== 0x01 || buf[offset+3] !== 0x02) {
      throw new Error('Corrupt central directory at entry ' + i);
    }
    const compMethod = buf.readUInt16LE(offset + 10);
    const compSize = buf.readUInt32LE(offset + 20);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localHeaderOffset = buf.readUInt32LE(offset + 42);
    const name = buf.toString('utf-8', offset + 46, offset + 46 + nameLen);
    offset += 46 + nameLen + extraLen + commentLen;

    if (name.length === 0) continue;
    entries.push({ name, compMethod, compSize, localHeaderOffset });

    // Sanity check: a real world archive contains level.dat somewhere.
    if (name.endsWith('/level.dat') || name === 'level.dat') {
      hasLevelDat = true;
    }

    // Track common top-level folder.
    const slash = name.indexOf('/');
    const top = slash === -1 ? null : name.substring(0, slash);
    if (commonRoot === null && top) {
      commonRoot = top;
    } else if (commonRoot !== null && top !== commonRoot) {
      // Mixed root or top-level file → no common prefix.
      commonRoot = '';
    }
  }

  if (!hasLevelDat) {
    throw new Error('No level.dat found in zip — not a Minecraft world archive');
  }

  // Decide final wrapper name.
  let wrapper;
  if (commonRoot && commonRoot !== '') {
    wrapper = commonRoot;
  } else {
    wrapper = path.basename(zipPath, path.extname(zipPath));
  }

  // Resolve a non-colliding final dir.
  fs.mkdirSync(savesDir, { recursive: true });
  let finalName = wrapper;
  let suffix = 2;
  while (fs.existsSync(path.join(savesDir, finalName))) {
    finalName = wrapper + ' (' + (suffix++) + ')';
  }
  const targetRoot = path.join(savesDir, finalName);
  fs.mkdirSync(targetRoot, { recursive: true });

  // Pass 2: write each entry. If commonRoot existed, strip it from the
  // entry path so we end up at <savesDir>/<finalName>/<rest>. Otherwise
  // the entry path is used verbatim under the wrapper.
  let written = 0;
  for (const e of entries) {
    if (e.name.endsWith('/')) continue; // directory marker

    let relPath;
    if (commonRoot && commonRoot !== '') {
      // strip "<commonRoot>/" prefix
      relPath = e.name.substring(commonRoot.length + 1);
    } else {
      relPath = e.name;
    }
    if (!relPath) continue;

    // Defense: zip spec uses '/' for separators, but a malicious or
    // mis-encoded zip might embed '\' or '..' segments. Normalize and
    // reject anything that tries to escape targetRoot. On Windows
    // path.join treats '\' as a separator too, which is exactly the
    // surface we need to neutralize.
    if (relPath.includes('\\')) {
      throw new Error('Backslash in zip entry name (rejected): ' + e.name);
    }
    if (relPath.split('/').some(seg => seg === '..' || seg === '')) {
      throw new Error('Suspicious entry path: ' + e.name);
    }

    const destPath = path.join(targetRoot, relPath);
    // Belt-and-braces path-traversal guard.
    const resolved = path.resolve(destPath);
    const resolvedRoot = path.resolve(targetRoot);
    if (!resolved.startsWith(resolvedRoot + path.sep) && resolved !== resolvedRoot) {
      throw new Error('Path traversal blocked: ' + e.name);
    }

    // Read local file header to find data start.
    const lh = e.localHeaderOffset;
    if (lh + 30 > len) throw new Error('Truncated local header for ' + e.name);
    const lhNameLen = buf.readUInt16LE(lh + 26);
    const lhExtraLen = buf.readUInt16LE(lh + 28);
    const dataStart = lh + 30 + lhNameLen + lhExtraLen;
    if (dataStart + e.compSize > len) throw new Error('Truncated entry data for ' + e.name);
    const rawData = buf.slice(dataStart, dataStart + e.compSize);

    let data;
    if (e.compMethod === 0) data = rawData;
    else if (e.compMethod === 8) data = zlib.inflateRawSync(rawData);
    else throw new Error('Unsupported compression method ' + e.compMethod + ' for ' + e.name);

    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, data);
    written++;
  }

  log('info', 'Imported world "' + finalName + '" (' + written + ' files) into ' + savesDir);
  return { worldName: finalName, fileCount: written };
}

function _extractFileFromZip(zipBuffer, targetPath) {
  try {
    const buf = zipBuffer;
    const len = buf.length;

    // Find End of Central Directory record (search backwards)
    let eocdOffset = -1;
    for (let i = len - 22; i >= Math.max(0, len - 65557); i--) {
      if (buf[i] === 0x50 && buf[i+1] === 0x4b && buf[i+2] === 0x05 && buf[i+3] === 0x06) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) return null;

    const cdOffset = buf.readUInt32LE(eocdOffset + 16);
    const cdEntries = buf.readUInt16LE(eocdOffset + 10);

    let offset = cdOffset;
    for (let i = 0; i < cdEntries && offset < len - 46; i++) {
      // Central directory file header: PK\x01\x02
      if (buf[offset] !== 0x50 || buf[offset+1] !== 0x4b || buf[offset+2] !== 0x01 || buf[offset+3] !== 0x02) break;

      const compressionMethod = buf.readUInt16LE(offset + 10);
      const compressedSize = buf.readUInt32LE(offset + 20);
      const nameLen = buf.readUInt16LE(offset + 28);
      const extraLen = buf.readUInt16LE(offset + 30);
      const commentLen = buf.readUInt16LE(offset + 32);
      const localHeaderOffset = buf.readUInt32LE(offset + 42);
      const name = buf.toString('utf-8', offset + 46, offset + 46 + nameLen);

      offset += 46 + nameLen + extraLen + commentLen;

      if (name !== targetPath) continue;

      // Read from local file header to get actual data
      const lh = localHeaderOffset;
      if (lh + 30 > len) return null;
      const lhNameLen = buf.readUInt16LE(lh + 26);
      const lhExtraLen = buf.readUInt16LE(lh + 28);
      const dataStart = lh + 30 + lhNameLen + lhExtraLen;

      if (compressedSize === 0) return null;
      if (dataStart + compressedSize > len) return null;

      const rawData = buf.slice(dataStart, dataStart + compressedSize);
      if (compressionMethod === 0) return rawData; // stored
      if (compressionMethod === 8) { // deflate
        try { return require('zlib').inflateRawSync(rawData); } catch (_) { return null; }
      }
      return null;
    }
  } catch (_) { /* */ }
  return null;
}

// ── Microsoft Auth ─────────────────────────────────────
const MS_CLIENT_ID = '00000000402b5328'; // Official Minecraft client ID
const MS_REDIRECT = 'https://login.live.com/oauth20_desktop.srf';
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');

/**
 * Auth store schema: { activeUuid: string, accounts: [{username, uuid, accessToken, refreshToken, skinUrl, expiresAt}] }
 * readAuthStore() returns the full store. readAuth() returns the currently active account for backwards compat.
 */
const MAX_ACCOUNTS = 5;

function offlineUuid(username) {
  // Matches vanilla offline UUID: UUID.nameUUIDFromBytes("OfflinePlayer:" + name)
  const hash = crypto.createHash('md5').update('OfflinePlayer:' + username, 'utf8').digest();
  hash[6] = (hash[6] & 0x0F) | 0x30; // version 3
  hash[8] = (hash[8] & 0x3F) | 0x80; // variant
  const hex = hash.toString('hex');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20,32)}`;
}

function readAuthStore() {
  try {
    if (!fs.existsSync(AUTH_FILE)) return { activeUuid: null, accounts: [] };
    const raw = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf-8'));
    // Migrate old single-account format
    if (raw && raw.accessToken && raw.uuid && !raw.accounts) {
      return { activeUuid: raw.uuid, accounts: [{ ...raw, type: raw.type || 'microsoft' }] };
    }
    if (!raw || !Array.isArray(raw.accounts)) return { activeUuid: null, accounts: [] };
    // Fill in missing type field on legacy entries. Cracked (offline)
    // accounts were removed in 1.87.16: ones saved earlier are dropped here
    // and disappear from the file with the next write.
    const accounts = raw.accounts.map(a => ({ ...a, type: a.type || 'microsoft' })).filter(a => a.type !== 'offline');
    const active = accounts.some(a => a.uuid === raw.activeUuid) ? raw.activeUuid : (accounts[0]?.uuid ?? null);
    return { activeUuid: active, accounts };
  } catch (_) {
    return { activeUuid: null, accounts: [] };
  }
}

function writeAuthStore(store) { writeJsonAtomic(AUTH_FILE, store); }

function readAuth() {
  const store = readAuthStore();
  if (!store.activeUuid) return null;
  return store.accounts.find(a => a.uuid === store.activeUuid) || null;
}

function upsertAccount(account) {
  const store = readAuthStore();
  const idx = store.accounts.findIndex(a => a.uuid === account.uuid);
  if (idx >= 0) {
    store.accounts[idx] = account;
  } else {
    if (store.accounts.length >= MAX_ACCOUNTS) {
      throw new Error('Max ' + MAX_ACCOUNTS + ' accounts. Remove one first.');
    }
    store.accounts.push(account);
  }
  store.activeUuid = account.uuid;
  writeAuthStore(store);
  return store;
}

// In-place update of an existing account by uuid, WITHOUT touching
// activeUuid. Used by the refresh flow so a background refresh of a
// non-active account doesn't silently switch the user's active session.
function updateAccountInPlace(account) {
  const store = readAuthStore();
  const idx = store.accounts.findIndex(a => a.uuid === account.uuid);
  if (idx < 0) return upsertAccount(account); // first time → fall back
  store.accounts[idx] = account;
  writeAuthStore(store);
  return store;
}

// ── Official Minecraft Launcher account import ──────────────────────
// The official launcher keeps its accounts in <.minecraft>/launcher_accounts.json:
// profile (uuid + name), an avatar PNG, and — while it has a live session —
// the Minecraft access token with its expiry. The Microsoft refresh token
// lives encrypted in launcher_msa_credentials.bin and can't be used, so an
// imported account is only as fresh as the official launcher's last sign-in
// (tokens last ~24h). We re-read the file whenever we need a token.
function _officialLauncherAccountsFile() {
  return path.join(getDefaultMcDir(), 'launcher_accounts.json');
}

function _readOfficialLauncherAccounts() {
  try {
    const p = _officialLauncherAccountsFile();
    if (!fs.existsSync(p)) return [];
    const raw = JSON.parse(fs.readFileSync(p, 'utf-8'));
    const list = raw && raw.accounts && typeof raw.accounts === 'object' ? Object.values(raw.accounts) : [];
    const activeLocalId = raw?.activeAccountLocalId || null;
    const out = [];
    for (const a of list) {
      const prof = a && a.minecraftProfile;
      if (!prof || !prof.id || !prof.name) continue;
      const exp = a.accessTokenExpiresAt ? Date.parse(a.accessTokenExpiresAt) : 0;
      const token = typeof a.accessToken === 'string' && a.accessToken.length > 20 ? a.accessToken : null;
      out.push({
        uuid: String(prof.id).replace(/-/g, '').toLowerCase(),
        username: prof.name,
        accessToken: token,
        expiresAt: Number.isFinite(exp) ? exp : 0,
        active: !!activeLocalId && a.localId === activeLocalId,
        avatar: typeof a.avatar === 'string' && a.avatar.length > 100 ? a.avatar : null,
      });
    }
    return out;
  } catch (e) {
    log('warn', '[LAUNCHER-IMPORT] cannot read launcher_accounts.json: ' + e.message);
    return [];
  }
}

function _launcherTokenIsLive(entry) {
  return !!(entry && entry.accessToken && entry.expiresAt - Date.now() > REFRESH_BUFFER_MS);
}

// Mirror the official launcher's accounts into Icey's store as type
// 'launcher'. A real Microsoft login in Icey (has its own refresh token)
// is never replaced by an import. Returns what changed.
function importOfficialLauncherAccounts() {
  const settings = readSettings();
  if (settings.useLauncherLogin === false) return { imported: 0, updated: 0, activated: null, found: 0 };
  const found = _readOfficialLauncherAccounts();
  if (!found.length) return { imported: 0, updated: 0, activated: null, found: 0 };
  const store = readAuthStore();
  let imported = 0, updated = 0, activated = null, changed = false;
  for (const la of found) {
    const idx = store.accounts.findIndex(a => a.uuid === la.uuid);
    const existing = idx >= 0 ? store.accounts[idx] : null;
    if (existing && existing.type === 'microsoft' && existing.refreshToken) continue;
    if (existing && existing.type === 'offline') continue;
    const live = _launcherTokenIsLive(la);
    if (!existing) {
      if (store.accounts.length >= MAX_ACCOUNTS) continue;
      store.accounts.push({
        type: 'launcher', username: la.username, uuid: la.uuid,
        accessToken: live ? la.accessToken : '', expiresAt: live ? la.expiresAt : 0,
        avatar: la.avatar, loggedInAt: Date.now(), importedAt: Date.now(),
      });
      imported++; changed = true;
    } else {
      const next = { ...existing, type: 'launcher', username: la.username, avatar: la.avatar || existing.avatar || null };
      if (live && la.accessToken !== existing.accessToken) { next.accessToken = la.accessToken; next.expiresAt = la.expiresAt; next.importedAt = Date.now(); }
      if (JSON.stringify(next) !== JSON.stringify(existing)) { store.accounts[idx] = next; updated++; changed = true; }
    }
    if (!store.activeUuid && (la.active || !activated)) { store.activeUuid = la.uuid; activated = la.uuid; changed = true; }
  }
  if (changed) writeAuthStore(store);
  if (imported || activated) log('info', `[LAUNCHER-IMPORT] imported ${imported}, activated ${activated || 'none'}`);
  return { imported, updated, activated, found: found.length };
}

// Best-effort: open the official Minecraft Launcher so it refreshes its session.
async function openOfficialLauncher() {
  const candidates = process.platform === 'darwin'
    ? ['/Applications/Minecraft.app', path.join(os.homedir(), 'Applications', 'Minecraft.app'),
       // Wherever else it lives (e.g. CurseForge's bundled copy) — ask Spotlight.
       ...(() => { try { return execSync("mdfind \"kMDItemCFBundleIdentifier == 'com.mojang.minecraftlauncher'\"", { encoding: 'utf-8', timeout: 5000 }).split('\n').map(l => l.trim()).filter(Boolean); } catch (_) { return []; } })()]
    : process.platform === 'win32'
      ? [path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Minecraft Launcher', 'MinecraftLauncher.exe'),
         path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Minecraft Launcher', 'MinecraftLauncher.exe')]
      : ['/usr/bin/minecraft-launcher', '/opt/minecraft-launcher/minecraft-launcher'];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      const err = await shell.openPath(c);
      if (!err) return { opened: c };
    }
  }
  await shell.openExternal('https://www.minecraft.net/download');
  return { opened: null };
}

async function httpPost(url, body, contentType = 'application/x-www-form-urlencoded') {
  return new Promise((resolve, reject) => {
    const proto = url.startsWith('https') ? https : http;
    const parsed = new URL(url);
    const req = proto.request({ hostname: parsed.hostname, path: parsed.pathname + parsed.search, method: 'POST', headers: { 'Content-Type': contentType, 'Content-Length': Buffer.byteLength(body) } }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (_) { resolve(data); } });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function httpGet(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const proto = url.startsWith('https') ? https : http;
    proto.get(url, { headers: { 'User-Agent': 'IceyClient/1.0.0', ...headers } }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (_) { resolve(data); } });
    }).on('error', reject);
  });
}

// ── Skin wardrobe ───────────────────────────────────────────────
// Saved skins live in <data>/wardrobe as PNG files plus wardrobe.json.
// "Wear" sets the skin on the Minecraft account itself (Mojang's skin
// service, the same thing minecraft.net does), so every player sees it.
// Before any change the skin the account has at that moment is saved
// too: going back is always one click. Nothing here runs by itself; the
// account's skin only changes when the player presses Wear.
function makeWardrobe({ dir, installationsDir, getAuth, fetchImpl }) {
  const stateFile = path.join(dir, 'wardrobe.json');
  const read = () => {
    let st = null;
    try { st = JSON.parse(fs.readFileSync(stateFile, 'utf-8')); } catch (_) {}
    if (!st || !Array.isArray(st.items)) st = { items: [], wearing: {}, importedShuffle: false };
    if (!st.wearing) st.wearing = {};
    return st;
  };
  const write = (st) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(stateFile + '.tmp', JSON.stringify(st, null, 2)); fs.renameSync(stateFile + '.tmp', stateFile); };
  const fileOf = (id) => path.join(dir, id + '.png');
  // A skin is a PNG of 64x64 (or the old 64x32).
  const isSkin = (buf) => Buffer.isBuffer(buf) && buf.length > 33 && buf.length < 200000 &&
    buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) &&
    buf.readUInt32BE(16) === 64 && (buf.readUInt32BE(20) === 64 || buf.readUInt32BE(20) === 32);
  const cleanName = (n) => String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 32) || 'Skin';
  const add = (st, buf, name, variant) => {
    if (!isSkin(buf)) return null;
    const id = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 20);
    const have = st.items.find(i => i.id === id);
    if (have) return have;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(fileOf(id), buf);
    const item = { id, name: cleanName(name), variant: variant === 'slim' ? 'slim' : 'classic', added: Date.now() };
    st.items.push(item);
    return item;
  };
  const getBuf = async (url) => {
    const res = await fetchImpl(String(url).replace(/^http:/, 'https:'), { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return Buffer.from(await res.arrayBuffer());
  };
  // The skin the account has right now goes into the wardrobe, if it is
  // not there yet, and is marked as the one being worn.
  const saveCurrent = async (st, auth) => {
    const res = await fetchImpl('https://api.minecraftservices.com/minecraft/profile', { headers: { Authorization: 'Bearer ' + auth.accessToken }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const profile = await res.json();
    const active = (profile.skins || []).find(x => x.state === 'ACTIVE');
    if (!active || !active.url) { delete st.wearing[auth.uuid]; return; }     // the default Steve/Alex: nothing to save
    const item = add(st, await getBuf(active.url), 'My skin', String(active.variant).toLowerCase() === 'slim' ? 'slim' : 'classic');
    if (item) st.wearing[auth.uuid] = item.id;
  };
  // Once: take over the skins saved in the Skin Changer mod.
  const importShuffle = (st) => {
    st.importedShuffle = true;
    let names = [];
    try { names = fs.readdirSync(installationsDir); } catch (_) {}
    for (const n of names) {
      const base = path.join(installationsDir, n, 'game', 'config', 'skinshuffle');
      let presets = null;
      try { presets = JSON.parse(fs.readFileSync(path.join(base, 'presets.json'), 'utf-8')); } catch (_) { continue; }
      for (const p of (presets.loadedPresets || [])) {
        const file = p && p.skin && /^[\w-]{1,40}$/.test(String(p.skin.skin_name || '')) ? path.join(base, 'skins', p.skin.skin_name + '.png') : null;
        if (!file) continue;
        try { add(st, fs.readFileSync(file), p.name, /slim/i.test(String(p.skin.model)) ? 'slim' : 'classic'); } catch (_) {}
      }
    }
  };
  const view = (st, auth, note) => ({
    signedIn: !!(auth && auth.type !== 'offline' && auth.accessToken),
    wearing: (auth && st.wearing[auth.uuid]) || null,
    note: note || '',
    items: st.items.filter(i => fs.existsSync(fileOf(i.id))).map(i => ({ id: i.id, name: i.name, variant: i.variant, dataUrl: 'data:image/png;base64,' + fs.readFileSync(fileOf(i.id)).toString('base64') })),
  });
  const online = async () => { const a = await getAuth(); return a && a.type !== 'offline' && a.accessToken ? a : null; };

  return {
    async list() {
      const st = read();
      const auth = await online();
      if (!st.importedShuffle) importShuffle(st);
      let note = '';
      if (auth) { try { await saveCurrent(st, auth); } catch (_) { note = 'OFFLINE'; } }
      write(st);
      return view(st, auth, note);
    },
    async wear(id) {
      const st = read();
      const item = st.items.find(i => i.id === id);
      if (!item || !fs.existsSync(fileOf(id))) return { error: 'GONE' };
      const auth = await online();
      if (!auth) return { error: 'NOT_SIGNED_IN' };
      try { await saveCurrent(st, auth); write(st); } catch (_) { return { error: 'NETWORK' }; }
      const form = new FormData();
      form.append('variant', item.variant === 'slim' ? 'slim' : 'classic');
      form.append('file', new Blob([fs.readFileSync(fileOf(id))], { type: 'image/png' }), 'skin.png');
      let res;
      try { res = await fetchImpl('https://api.minecraftservices.com/minecraft/profile/skins', { method: 'POST', headers: { Authorization: 'Bearer ' + auth.accessToken }, body: form, signal: AbortSignal.timeout(20000) }); }
      catch (_) { return { error: 'NETWORK' }; }
      if (res.status === 429) return { error: 'TOO_FAST' };
      if (res.status === 401 || res.status === 403) return { error: 'NOT_SIGNED_IN' };
      if (!res.ok) return { error: 'REFUSED', status: res.status };
      st.wearing[auth.uuid] = id;
      write(st);
      return { ok: true, ...view(st, auth) };
    },
    async remove(id) {
      const st = read();
      const auth = await online();
      if (auth && st.wearing[auth.uuid] === id) return { error: 'WEARING' };
      st.items = st.items.filter(i => i.id !== id);
      for (const k of Object.keys(st.wearing)) if (st.wearing[k] === id) delete st.wearing[k];
      try { if (/^[a-f0-9]{20}$/.test(String(id))) fs.unlinkSync(fileOf(id)); } catch (_) {}
      write(st);
      return { ok: true, ...view(st, auth) };
    },
    async edit(id, change) {
      const st = read();
      const item = st.items.find(i => i.id === id);
      if (!item) return { error: 'GONE' };
      if (change && typeof change.name === 'string') item.name = cleanName(change.name);
      if (change && (change.variant === 'slim' || change.variant === 'classic')) item.variant = change.variant;
      write(st);
      return { ok: true, ...view(st, await online()) };
    },
    async addFile(filePath) {
      const st = read();
      let buf = null;
      try { if (fs.statSync(filePath).size < 200000) buf = fs.readFileSync(filePath); } catch (_) {}
      const item = add(st, buf, path.basename(String(filePath)).replace(/\.png$/i, ''), 'classic');
      if (!item) return { error: 'NOT_A_SKIN' };
      write(st);
      return { ok: true, added: item.id, ...view(st, await online()) };
    },
    async addPlayer(name) {
      const player = String(name || '').trim();
      if (!/^\w{2,16}$/.test(player)) return { error: 'NO_PLAYER' };
      const st = read();
      try {
        const r1 = await fetchImpl('https://api.mojang.com/users/profiles/minecraft/' + player, { signal: AbortSignal.timeout(10000) });
        if (!r1.ok) return { error: 'NO_PLAYER' };
        const who = await r1.json();
        const r2 = await fetchImpl('https://sessionserver.mojang.com/session/minecraft/profile/' + who.id, { signal: AbortSignal.timeout(10000) });
        if (!r2.ok) return { error: 'NETWORK' };
        const prop = ((await r2.json()).properties || []).find(x => x.name === 'textures');
        const skin = prop && JSON.parse(Buffer.from(prop.value, 'base64').toString('utf8')).textures.SKIN;
        if (!skin || !skin.url) return { error: 'NO_SKIN' };
        const item = add(st, await getBuf(skin.url), who.name || player, skin.metadata && skin.metadata.model === 'slim' ? 'slim' : 'classic');
        if (!item) return { error: 'NO_SKIN' };
        write(st);
        return { ok: true, added: item.id, ...view(st, await online()) };
      } catch (_) { return { error: 'NETWORK' }; }
    },
  };
}

async function microsoftLogin() {
  return new Promise((resolve, reject) => {
    const authUrl = `https://login.live.com/oauth20_authorize.srf?client_id=${MS_CLIENT_ID}&response_type=code&redirect_uri=${encodeURIComponent(MS_REDIRECT)}&scope=XboxLive.signin%20XboxLive.offline_access&prompt=select_account`;

    const authWin = new BrowserWindow({ width: 520, height: 700, title: 'Microsoft Login', icon: path.join(__dirname, 'src', 'assets', 'icon.png'), webPreferences: { nodeIntegration: false, contextIsolation: true } });
    authWin.setMenuBarVisibility(false);
    authWin.loadURL(authUrl);

    let handled = false;
    const handleRedirect = async (url) => {
      if (handled) return;
      if (url.startsWith(MS_REDIRECT)) {
        handled = true;
        const code = new URL(url).searchParams.get('code');
        if (!code) { authWin.close(); return reject(new Error('No auth code')); }
        authWin.close();
        try {
          const result = await exchangeMicrosoftTokens(code);
          resolve(result);
        } catch (e) { reject(e); }
      }
    };

    authWin.webContents.on('will-redirect', (event, url) => {
      if (url.startsWith(MS_REDIRECT)) { event.preventDefault(); handleRedirect(url); }
    });
    authWin.webContents.on('will-navigate', (event, url) => {
      if (url.startsWith(MS_REDIRECT)) { event.preventDefault(); handleRedirect(url); }
    });
    authWin.webContents.on('did-navigate', (event, url) => { handleRedirect(url); });

    authWin.on('closed', () => { if (!handled) reject(new Error('Login cancelled')); });
  });
}

// MS refresh tokens with periodic rotation last up to ~8 months. Cap
// the silent-refresh chain at that point and force an interactive
// re-login, since the refresh endpoint will start rejecting with
// invalid_grant past that window anyway.
const MAX_SESSION_AGE_MS = 8 * 30 * 24 * 60 * 60 * 1000; // ~8 months
// Refresh proactively a few minutes before the MC token expires so a
// launch that happens right around the expiry doesn't race the auth
// servers.
const REFRESH_BUFFER_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Steps 2-5 of the MS auth chain (XBL → XSTS → MC token → profile).
 * Shared between interactive login and silent refresh.
 *
 * `prevAccount` is the existing stored account when called from refresh;
 * it lets us preserve `loggedInAt` and fall back to the old
 * refresh_token when MS doesn't rotate it on this response.
 */
async function finishMcAuth(msToken, prevAccount) {
  // Step 2: MS Token -> Xbox Live Token
  const xblRes = await httpPost('https://user.auth.xboxlive.com/user/authenticate',
    JSON.stringify({ Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: 'd=' + msToken.access_token }, RelyingParty: 'http://auth.xboxlive.com', TokenType: 'JWT' }), 'application/json');
  if (!xblRes.Token) { log('error', 'Xbox Live auth failed: ' + JSON.stringify(xblRes)); throw new Error('Xbox Live auth failed'); }

  // Step 3: XBL -> XSTS Token
  const xstsRes = await httpPost('https://xsts.auth.xboxlive.com/xsts/authorize',
    JSON.stringify({ Properties: { SandboxId: 'RETAIL', UserTokens: [xblRes.Token] }, RelyingParty: 'rp://api.minecraftservices.com/', TokenType: 'JWT' }), 'application/json');
  if (!xstsRes.Token) { log('error', 'XSTS auth failed: ' + JSON.stringify(xstsRes)); throw new Error('XSTS auth failed'); }
  const userHash = xstsRes.DisplayClaims?.xui?.[0]?.uhs;

  // Step 4: XSTS -> Minecraft Token
  const mcRes = await httpPost('https://api.minecraftservices.com/authentication/login_with_xbox',
    JSON.stringify({ identityToken: `XBL3.0 x=${userHash};${xstsRes.Token}` }), 'application/json');
  if (!mcRes.access_token) { log('error', 'Minecraft auth failed: ' + JSON.stringify(mcRes)); throw new Error('MC auth failed: ' + (mcRes.error || mcRes.errorMessage || JSON.stringify(mcRes))); }

  // Step 5: Get profile
  const profile = await httpGet('https://api.minecraftservices.com/minecraft/profile', { Authorization: 'Bearer ' + mcRes.access_token });

  return {
    type: 'microsoft',
    accessToken: mcRes.access_token,
    username: profile.name || prevAccount?.username || 'Player',
    uuid: profile.id || prevAccount?.uuid || crypto.randomUUID(),
    skinUrl: profile.skins?.[0]?.url || prevAccount?.skinUrl || null,
    // MS rotates refresh tokens — persist the new one when supplied,
    // fall back to the previous one otherwise.
    refreshToken: msToken.refresh_token || prevAccount?.refreshToken || null,
    expiresAt: Date.now() + (mcRes.expires_in || 86400) * 1000,
    // Preserve the original interactive-login timestamp across refreshes
    // so the 8-month cap is measured from real login, not the most
    // recent silent refresh.
    loggedInAt: prevAccount?.loggedInAt || Date.now()
  };
}

async function exchangeMicrosoftTokens(code) {
  // Step 1: Code -> MS Token (interactive login)
  const msToken = await httpPost('https://login.live.com/oauth20_token.srf',
    `client_id=${MS_CLIENT_ID}&code=${code}&grant_type=authorization_code&redirect_uri=${encodeURIComponent(MS_REDIRECT)}&scope=XboxLive.signin%20XboxLive.offline_access`);
  if (!msToken.access_token) { log('error', 'MS token failed: ' + JSON.stringify(msToken)); throw new Error('MS token failed'); }

  const authData = await finishMcAuth(msToken, null);
  upsertAccount(authData);
  return authData;
}

/**
 * Trade the stored refresh_token for a fresh MS access token + (usually
 * rotated) refresh_token, then run the rest of the auth chain to mint
 * a new Minecraft access token. Throws on hard MS errors (invalid_grant,
 * etc.) — the caller surfaces those as "expired" so the user re-logs.
 */
async function refreshMicrosoftTokens(refreshToken, prevAccount) {
  const msToken = await httpPost('https://login.live.com/oauth20_token.srf',
    `client_id=${MS_CLIENT_ID}&grant_type=refresh_token&refresh_token=${encodeURIComponent(refreshToken)}&redirect_uri=${encodeURIComponent(MS_REDIRECT)}&scope=XboxLive.signin%20XboxLive.offline_access`);
  if (!msToken.access_token) {
    // invalid_grant means the refresh chain is dead — surface as a
    // distinct error so callers can mark the account expired instead
    // of just retrying.
    const err = new Error('MS refresh failed: ' + (msToken.error || JSON.stringify(msToken)));
    err.code = msToken.error || 'refresh_failed';
    throw err;
  }
  return finishMcAuth(msToken, prevAccount);
}

// Per-uuid in-flight refresh cache so a flurry of get-auth / get-accounts
// calls from the UI doesn't fire five parallel refresh requests at MS.
const _refreshInflight = new Map();

/**
 * If the account's MC token is fresh, return as-is. Otherwise attempt
 * a silent refresh and return the updated account. Returns null when
 * the account is truly expired (no refresh token, refresh rejected,
 * or hard 8-month cap exceeded) — caller treats null as "needs
 * interactive re-login".
 *
 * Offline accounts pass through unchanged.
 */
/**
 * A player can rename their Minecraft account at any time. The saved name
 * was only refreshed together with the token (once a day), so for up to a
 * day the game was started under the old name: servers then fail to verify
 * the session ("not logged in", treated as cracked) and the skin, looked up
 * by name, comes back as Steve. Ask the profile service for the current
 * name, at most every five minutes per account, and save it when it changed.
 */
const _nameCheckedAt = new Map();
async function syncProfileName(account) {
  if (!account || account.type !== 'microsoft' || !account.accessToken) return account;
  if (Date.now() - (_nameCheckedAt.get(account.uuid) || 0) < 5 * 60 * 1000) return account;
  try {
    const profile = await Promise.race([
      httpGet('https://api.minecraftservices.com/minecraft/profile', { Authorization: 'Bearer ' + account.accessToken }),
      new Promise(resolve => setTimeout(() => resolve(null), 5000)),
    ]);
    const same = (a, b) => String(a || '').replace(/-/g, '').toLowerCase() === String(b || '').replace(/-/g, '').toLowerCase();
    if (!profile || !profile.name || !same(profile.id, account.uuid)) return account;
    _nameCheckedAt.set(account.uuid, Date.now());
    const skinUrl = profile.skins?.[0]?.url || account.skinUrl || null;
    if (profile.name === account.username && skinUrl === (account.skinUrl || null)) return account;
    if (profile.name !== account.username) log('info', `Account renamed: ${account.username} -> ${profile.name}`);
    const updated = { ...account, username: profile.name, skinUrl };
    updateAccountInPlace(updated);
    try { if (mainWindow && !mainWindow.isDestroyed()) broadcast('account-refreshed', { uuid: updated.uuid }); } catch (_) {}
    return updated;
  } catch (_) {
    return account;
  }
}

async function ensureFreshAuth(account) {
  if (!account) return null;
  if (account.type === 'offline') return account;
  if (account.type === 'launcher') {
    if (account.accessToken && account.expiresAt - Date.now() > REFRESH_BUFFER_MS) return account;
    // The official launcher rewrites its file with a fresh token whenever it
    // runs — pick that up. No other refresh path exists for this type.
    const la = _readOfficialLauncherAccounts().find(x => x.uuid === account.uuid);
    if (_launcherTokenIsLive(la)) {
      const refreshed = { ...account, accessToken: la.accessToken, expiresAt: la.expiresAt, username: la.username, avatar: la.avatar || account.avatar || null, importedAt: Date.now() };
      updateAccountInPlace(refreshed);
      return refreshed;
    }
    return null;
  }
  // Token still valid (with a few-minute buffer to avoid races).
  if (account.expiresAt && account.expiresAt - Date.now() > REFRESH_BUFFER_MS) {
    return syncProfileName(account);
  }
  if (!account.refreshToken) return null;
  // Hard 8-month cap since the last interactive login — MS rejects past
  // this anyway, surface it locally before burning a network round-trip.
  // Accounts saved before loggedInAt existed get a one-time grace where
  // we treat the cap as "from now" — the refresh chain on those is still
  // healthy enough that re-login isn't urgent.
  if (account.loggedInAt && Date.now() - account.loggedInAt > MAX_SESSION_AGE_MS) {
    return null;
  }

  const cached = _refreshInflight.get(account.uuid);
  if (cached) return cached;

  const p = (async () => {
    try {
      const refreshed = await refreshMicrosoftTokens(account.refreshToken, account);
      updateAccountInPlace(refreshed);
      if (mainWindow && !mainWindow.isDestroyed()) {
        try { broadcast('account-refreshed', { uuid: refreshed.uuid }); } catch (_) {}
      }
      return refreshed;
    } catch (e) {
      log('warn', `MS refresh for ${account.username} failed: ${e.message}`);
      return null;
    } finally {
      _refreshInflight.delete(account.uuid);
    }
  })();
  _refreshInflight.set(account.uuid, p);
  return p;
}

/** Cheap synchronous check used by UI badge logic — does this account
 *  have a viable refresh path, even if the current accessToken is
 *  past expiry? Mirrors the rejection conditions in ensureFreshAuth so
 *  the badge matches reality without doing a network call. */
function canRefreshAccount(account) {
  if (!account || account.type === 'offline') return false;
  if (account.type === 'launcher') {
    if (account.accessToken && account.expiresAt - Date.now() > REFRESH_BUFFER_MS) return true;
    return _launcherTokenIsLive(_readOfficialLauncherAccounts().find(x => x.uuid === account.uuid));
  }
  if (!account.refreshToken) return false;
  if (account.loggedInAt && Date.now() - account.loggedInAt > MAX_SESSION_AGE_MS) return false;
  return true;
}

// ── App ready ──────────────────────────────────────────
app.whenReady().then(() => {
  ensureDirs();
  // If the data folder was wiped (see _restoreFromBackupIfWiped), bring
  // back login/installations/settings before anything reads them.
  const restored = _restoreFromBackupIfWiped();
  // Pick up the account(s) from the official Minecraft Launcher so a fresh
  // install is signed in without a separate Microsoft login.
  try { importOfficialLauncherAccounts(); } catch (e) { log('warn', 'launcher import: ' + e.message); }
  try { _adoptOldCape(); } catch (e) { log('warn', 'old cape: ' + e.message); }
  if (restored.length) {
    log('warn', 'Data folder was empty — restored from backup: ' + restored.join(', '));
    setTimeout(() => _mcToast('Your login, installations and settings were restored from backup. Mods will re-download on next launch.', 'info'), 4000);
  }

  // ── Linux GNOME: auto-create .desktop file + install icon ──
  if (process.platform === 'linux') {
    try {
      // Try dev path first, then packaged resources path
      let iconSrc = path.join(__dirname, 'src', 'assets', 'iconlinux.png');
      if (!fs.existsSync(iconSrc)) iconSrc = path.join(process.resourcesPath, 'iconlinux.png');
      if (!fs.existsSync(iconSrc)) iconSrc = path.join(__dirname, 'src', 'assets', 'icon.png');
      const iconDir = path.join(os.homedir(), '.local', 'share', 'icons', 'hicolor', '512x512', 'apps');
      const iconDest = path.join(iconDir, 'icey-client.png');
      fs.mkdirSync(iconDir, { recursive: true });
      if (fs.existsSync(iconSrc)) fs.copyFileSync(iconSrc, iconDest);
      // Also place in flat icons dir for simple lookups
      const flatDir = path.join(os.homedir(), '.local', 'share', 'icons');
      const flatDest = path.join(flatDir, 'iceyclient.png');
      if (fs.existsSync(iconSrc)) fs.copyFileSync(iconSrc, flatDest);

      const desktopDir = path.join(os.homedir(), '.local', 'share', 'applications');
      fs.mkdirSync(desktopDir, { recursive: true });
      const desktopPath = path.join(desktopDir, 'iceyclient.desktop');
      // Prefer APPIMAGE env var when running from an AppImage (execPath points to a mount)
      const exePath = process.env.APPIMAGE || process.execPath;
      const desktopContent = [
        '[Desktop Entry]',
        'Name=Icey Client',
        'Comment=A premium Minecraft launcher',
        'Exec="' + exePath + '" %U',
        'Icon=icey-client',
        'Type=Application',
        'Categories=Game;',
        'StartupWMClass=icey-client',
        'Terminal=false',
      ].join('\n') + '\n';
      fs.writeFileSync(desktopPath, desktopContent);
      fs.chmodSync(desktopPath, 0o755);
      log('info', 'Installed .desktop file: ' + desktopPath);
    } catch (e) {
      log('warn', 'Failed to create .desktop file: ' + e.message);
    }
  }

  // Reset log file on start
  try { fs.writeFileSync(LOG_FILE, `[${new Date().toISOString()}] [INFO] Icey Client started\n`); } catch (_) { /* */ }

  // ── Splash Screen ──
  const appIcon = process.platform === 'linux'
    ? path.join(__dirname, 'src', 'assets', 'iconlinux.png')
    : path.join(__dirname, 'src', 'assets', 'icon.png');
  const splash = new BrowserWindow({
    width: 400, height: 300, frame: false, transparent: true, alwaysOnTop: true, center: true,
    icon: appIcon,
    webPreferences: { nodeIntegration: false, contextIsolation: true }
  });
  splash.loadFile(path.join(__dirname, 'src', 'splash.html'));

  mainWindow = createWindow(() => splash.destroy());

  if (process.platform === 'darwin' && app.dock) {
    app.dock.setMenu(Menu.buildFromTemplate([
      { label: 'New Window', click: () => { createWindow(); } }
    ]));
  }

  // ── IPC Handlers ───────────────────────────────────
  // Window controls
  const senderWindow = (e) => (e && BrowserWindow.fromWebContents(e.sender)) || mainWindow;
  ipcMain.on('window-minimize', (e) => { const w = senderWindow(e); if (w) w.minimize(); });
  ipcMain.on('window-maximize', (e) => {
    const w = senderWindow(e);
    if (!w) return;
    if (w.isMaximized()) w.unmaximize();
    else w.maximize();
  });
  ipcMain.on('window-close', (e) => { const w = senderWindow(e); if (w) w.close(); });

  // Minecraft
  ipcMain.handle('get-known-servers', () => {
    try { return _listKnownServers(); } catch (e) { log('warn', 'get-known-servers: ' + e.message); return []; }
  });
  ipcMain.handle('social-call', async (_, method, route, body) => _socialCall(method, route, body));
  ipcMain.handle('social-notify-game', (_, title, text, reply) => {
    try { return _socialNotifyGame(title, text, reply); } catch (_e) { return 0; }
  });
  // One of the game's own sounds as a data URL, read out of the assets the
  // game has downloaded (indexes/<n>.json names the file by its hash).
  // Null when the game was never downloaded here or the sound isn't in it.
  const _gameSoundCache = new Map();
  ipcMain.handle('get-game-sound', (_, name) => {
    try {
      if (typeof name !== 'string' || !/^[a-z0-9_/]{1,80}$/.test(name)) return null;
      if (_gameSoundCache.has(name)) return _gameSoundCache.get(name);
      const assets = path.join(getDefaultMcDir(), 'assets');
      const indexes = fs.readdirSync(path.join(assets, 'indexes')).filter(f => f.endsWith('.json'))
        .sort((a, b) => (parseInt(b, 10) || 0) - (parseInt(a, 10) || 0));
      for (const f of indexes) {
        let objects;
        try { objects = JSON.parse(fs.readFileSync(path.join(assets, 'indexes', f), 'utf-8')).objects; } catch (_) { continue; }
        const o = objects && objects['minecraft/sounds/' + name + '.ogg'];
        if (!o || !/^[0-9a-f]{40}$/.test(o.hash) || o.size > 600000) continue;
        const file = path.join(assets, 'objects', o.hash.slice(0, 2), o.hash);
        if (!fs.existsSync(file)) continue;
        const url = 'data:audio/ogg;base64,' + fs.readFileSync(file).toString('base64');
        _gameSoundCache.set(name, url);
        return url;
      }
    } catch (_) {}
    return null;
  });

  ipcMain.handle('get-gear-textures', (_, names) => {
    try { return _getGearTextures(names); } catch (e) { log('warn', 'get-gear-textures: ' + e.message); return {}; }
  });
  ipcMain.handle('ping-server', async (_, address) => {
    try { return await _pingServer(address); } catch (e) { return null; }
  });
  ipcMain.handle('get-skin-texture', async (_, username) => {
    try { return await _fetchSkinTexture(username); } catch (e) { return { error: e.message }; }
  });
  ipcMain.handle('get-skin-id', async (_, username) => {
    try { return (await _fetchSkinTexture(username)).id || null; } catch (_) { return null; }
  });

  ipcMain.handle('launch-mc', async (_, installationId, opts) => {
    try {
      if (_cloud) await _cloud.ready(installationId);
      return await launchMinecraft(installationId, opts || {});
    } catch (e) {
      return { error: e.message };
    }
  });

  ipcMain.on('stop-mc', (_, launchId) => {
    // If a specific launchId is provided, stop just that one. Otherwise stop all.
    if (launchId) {
      const entry = mcProcesses.get(launchId);
      if (entry) {
        try { entry.proc.kill(); } catch (_) {}
        mcProcesses.delete(launchId);
        log('info', `MC #${launchId} killed by user`);
      }
    } else {
      for (const [id, entry] of mcProcesses.entries()) {
        try { entry.proc.kill(); } catch (_) {}
        mcProcesses.delete(id);
      }
      log('info', 'All MC processes killed by user');
    }
  });

  ipcMain.handle('get-running-mc', () => {
    return Array.from(mcProcesses.entries()).map(([id, e]) => ({
      launchId: id,
      installationId: e.installationId,
      username: e.username,
    }));
  });

  // Installations
  ipcMain.handle('get-installations', () => readInstallations());

  const _versionArt = require('./version-art')({
    dir: path.join(DATA_DIR, 'update-art'),
    fetch: (url, opts) => require('electron').net.fetch(url, opts),
    jpeg: (buf, width) => {
      let img = require('electron').nativeImage.createFromBuffer(buf);
      if (img.isEmpty()) return null;
      if (img.getSize().width > width) img = img.resize({ width, quality: 'best' });
      return img.toJPEG(92);
    },
    log,
  });
  // The screenshots an earlier version kept.
  fs.rm(path.join(DATA_DIR, 'version-art'), { recursive: true, force: true }, () => {});
  ipcMain.handle('version-art', (_, version) => _versionArt(version));
  ipcMain.handle('save-installation', (_, data) => {
    const isNew = data && data.id && !readInstallations().some(i => i.id === data.id);
    const list = _saveInstallation(data);
    if (isNew) {
      try {
        const from = _startWithUsualSettings(data);
        if (from) broadcast('mc-event', { type: 'toast', level: 'info', message: 'Starts with your settings and servers from ' + from });
      } catch (e) { log('warn', 'settings for the new installation: ' + e.message); }
    }
    return list;
  });
  function _saveInstallation(data) {
    // Remove from deleted list if re-creating
    const deleted = readDeletedIds();
    if (deleted.has(data.id)) {
      deleted.delete(data.id);
      writeJsonAtomic(DELETED_FILE, [...deleted]);
    }
    const installations = readInstallations();
    const idx = installations.findIndex(i => i.id === data.id);
    if (idx >= 0) {
      installations[idx] = data;
    } else {
      installations.push(data);
    }
    // One is selected at a time. (Reading the list picks the first one when
    // none is, so pages saving the list one by one used to end up with two.)
    if (data.selected) for (const i of installations) if (i.id !== data.id) i.selected = false;
    writeInstallations(installations);
    return installations;
  }

  ipcMain.handle('delete-installation', (_, id) => {
    addDeletedId(id);
    let installations = readInstallations();
    installations = installations.filter(i => i.id !== id);
    writeInstallations(installations);
    // Remove installation directory
    const installDir = path.join(INSTALLATIONS_DIR, id);
    try {
      fs.rmSync(installDir, { recursive: true, force: true });
    } catch (e) {
      log('warn', 'Failed to remove installation dir: ' + e.message);
    }
    return installations;
  });

  ipcMain.handle('update-installation-image', async (_, id, imagePath) => {
    const installations = readInstallations();
    const installation = installations.find(i => i.id === id);
    if (!installation) return { error: 'Installation not found' };
    // Copy image to installation directory
    const destDir = path.join(INSTALLATIONS_DIR, id);
    fs.mkdirSync(destDir, { recursive: true });
    const ext = path.extname(imagePath);
    const destFile = path.join(destDir, 'cover' + ext);
    fs.copyFileSync(imagePath, destFile);
    installation.image = destFile;
    writeInstallations(installations);
    return installation;
  });

  // Settings
  ipcMain.handle('get-settings', () => { _updateAdoptSetup(); return readSettings(); });

  ipcMain.handle('save-settings', (_, data) => {
    const current = readSettings();
    const merged = { ...current, ...data };
    writeSettings(merged);
    return merged;
  });

  // Files & system
  ipcMain.on('open-folder', (_, folderPath) => {
    shell.openPath(folderPath).catch(e => log('error', 'Failed to open folder: ' + e.message));
  });

  ipcMain.on('open-external', (_, url) => {
    shell.openExternal(url).catch(e => log('error', 'Failed to open URL: ' + e.message));
  });

  ipcMain.handle('select-file', async (_, filters) => {
    const result = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow() || mainWindow, {
      properties: ['openFile'],
      filters: filters || [{ name: 'All Files', extensions: ['*'] }]
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('copy-file', async (_, src, dest) => {
    const no = _refuseVanillaPath(dest);
    if (no) return no;
    if (_cloud) _cloud.touch();
    try {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(src, dest);
      return { success: true };
    } catch (e) {
      return { error: e.message };
    }
  });

  ipcMain.handle('import-world', async (_, installationId, zipPath) => {
    try {
      if (!installationId) return { error: 'No installation selected' };
      if (!zipPath || !fs.existsSync(zipPath)) return { error: 'File not found' };
      const gameDir = getInstallGameDir(installationId);
      const savesDir = path.join(gameDir, 'saves');
      const result = importWorldZip(zipPath, savesDir);
      return { success: true, worldName: result.worldName, fileCount: result.fileCount };
    } catch (e) {
      log('warn', 'Import world failed: ' + e.message);
      return { error: e.message };
    }
  });

  ipcMain.handle('get-installed-mods', (_, installationId) => {
    const gameDir = getInstallGameDir(installationId);
    fs.mkdirSync(gameDir, { recursive: true });
    const modsDir = path.join(gameDir, 'mods');
    const rpDir = path.join(gameDir, 'resourcepacks');

    // Look up MC version for this installation
    const installations = readInstallations();
    const inst = installations.find(i => i.id === installationId);
    const mcVersion = inst?.version || null;

    const mods = [];
    const resourcePacks = [];

    if (fs.existsSync(modsDir)) {
      for (const file of fs.readdirSync(modsDir)) {
        const isDisabled = file.endsWith('.jar.disabled');
        if (!file.endsWith('.jar') && !isDisabled) continue;
        const filePath = path.join(modsDir, file);
        try {
          const stats = fs.statSync(filePath);
          let modName = file.replace('.jar.disabled', '').replace('.jar', '').replace(/-/g, ' ');
          let iconBase64 = null;
          let mcConstraint = null;
          let compatible = true;

          // Try to extract mod info from fabric.mod.json inside the jar
          try {
            const jarBuf = fs.readFileSync(filePath);
            const modJson = _extractFileFromZip(jarBuf, 'fabric.mod.json');
            if (modJson) {
              const meta = JSON.parse(modJson.toString('utf-8'));
              if (meta.name) modName = meta.name;
              if (meta.icon) {
                const iconData = _extractFileFromZip(jarBuf, meta.icon);
                if (iconData) {
                  iconBase64 = 'data:image/png;base64,' + iconData.toString('base64');
                }
              }
              mcConstraint = meta.depends?.minecraft || null;
              if (mcConstraint && mcVersion) {
                compatible = _satisfiesVersionRange(mcVersion, mcConstraint);
              }
            }
          } catch (_) { /* not a fabric mod or parse error */ }

          mods.push({
            filename: file,
            name: modName,
            size: stats.size,
            type: 'mod',
            icon: iconBase64,
            disabled: isDisabled,
            compatible,
            mcConstraint,
          });
        } catch (_) { /* skip unreadable */ }
      }
    }

    if (fs.existsSync(rpDir)) {
      for (const file of fs.readdirSync(rpDir)) {
        if (!file.endsWith('.zip')) continue;
        const filePath = path.join(rpDir, file);
        try {
          const stats = fs.statSync(filePath);
          let rpName = file.replace('.zip', '').replace(/-/g, ' ');
          let iconBase64 = null;

          // Try to extract pack.png
          try {
            const zipBuf = fs.readFileSync(filePath);
            const iconData = _extractFileFromZip(zipBuf, 'pack.png');
            if (iconData) {
              iconBase64 = 'data:image/png;base64,' + iconData.toString('base64');
            }
            const packMcmeta = _extractFileFromZip(zipBuf, 'pack.mcmeta');
            if (packMcmeta) {
              const meta = JSON.parse(packMcmeta.toString('utf-8'));
              if (meta.pack?.description) rpName = file.replace('.zip', '');
            }
          } catch (_) { /* */ }

          resourcePacks.push({ filename: file, name: rpName, size: stats.size, type: 'resourcepack', icon: iconBase64 });
        } catch (_) { /* skip */ }
      }
    }

    return { mods, resourcePacks };
  });

  // ── Copy every mod from another installation, re-matched to this MC version ──
  // Modrinth can look a jar up by its sha1 and hand back the newest build of
  // the same project for another game version in one request
  // (POST /v2/version_files/update). Jars it doesn't know are copied as-is
  // when their own fabric.mod.json says they support the target version.
  // Launcher-managed jars (Icey mod, Fabric API, Settings/Performance mods,
  // Java & Stuff pack files) are skipped — the target gets its own copies.
  ipcMain.handle('copy-mods-from-installation', async (_, sourceId, targetId) => {
    const send = (payload) => { try { if (mainWindow && !mainWindow.isDestroyed()) broadcast('copy-mods-progress', payload); } catch (_) {} };
    const installations = readInstallations();
    const src = installations.find(i => i.id === sourceId);
    const dst = installations.find(i => i.id === targetId);
    if (!src || !dst) return { error: 'Installation not found' };
    if (src.id === dst.id) return { error: 'Pick a different installation to copy from' };
    const no = _refuseVanilla(dst.id);
    if (no) return no;
    const result = await _copyModsBetween(src, dst, getInstallGameDir(src.id), getInstallGameDir(dst.id), send);
    try { result.packs = _copyPacksBetween(getInstallGameDir(src.id), getInstallGameDir(dst.id)); }
    catch (e) { log('warn', '[COPY-MODS] packs not copied: ' + e.message); result.packs = { resource: [], shader: [] }; }
    try { result.servers = _mergeServersDat(path.join(getInstallGameDir(src.id), 'servers.dat'), path.join(getInstallGameDir(dst.id), 'servers.dat')) || 0; }
    catch (e) { log('warn', '[COPY-MODS] servers not copied: ' + e.message); result.servers = 0; }
    const running = Array.from(mcProcesses.values()).some(p => p.installationId === dst.id);
    try { result.settings = running ? 'RUNNING' : _copySettingsBetween(getInstallGameDir(src.id), getInstallGameDir(dst.id)); }
    catch (e) { log('warn', '[COPY-MODS] settings not copied: ' + e.message); result.settings = false; }
    return result;
  });

  // The player's own resource packs and shader packs come along too, and
  // the resource packs that were switched on in the source are switched on
  // in the target (added to its options.txt, after what is on there).
  // Packs the launcher puts in itself (Icey*, Java & Stuff) are left out:
  // the target gets its own. A pack that is already there is not touched.
  // Game settings and key binds (options.txt) and the HUD layout
  // (config/iceymod.json) become the source's; what the target had is kept
  // next to it as <name>.before-copy. Other mods' settings files are
  // copied only where the target has none. Resource packs that are not in
  // the target are taken off the list, so the game does not look for them.
  function _copySettingsBetween(srcGame, dstGame) {
    let did = false;
    const replace = (rel, edit) => {
      const from = path.join(srcGame, rel), to = path.join(dstGame, rel);
      let text; try { text = fs.readFileSync(from, 'utf-8'); } catch (_) { return; }
      if (edit) text = edit(text);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      let old = null; try { old = fs.readFileSync(to, 'utf-8'); } catch (_) {}
      if (old === text) return;
      if (old !== null) fs.writeFileSync(to + '.before-copy', old);
      fs.writeFileSync(to, text);
      did = true;
    };
    replace('options.txt', (text) => text.replace(/^(resourcePacks|incompatibleResourcePacks):(.*)$/gm, (line, k, v) => {
      try {
        const list = JSON.parse(v);
        if (!Array.isArray(list)) return line;
        return k + ':' + JSON.stringify(list.filter(e => typeof e !== 'string' || !e.startsWith('file/') || fs.existsSync(path.join(dstGame, 'resourcepacks', e.slice(5)))));
      } catch (_) { return line; }
    }));
    replace(path.join('config', 'iceymod.json'));
    try {
      if (fs.existsSync(path.join(srcGame, 'config'))) {
        fs.cpSync(path.join(srcGame, 'config'), path.join(dstGame, 'config'), { recursive: true, force: false, errorOnExist: false,
          filter: (f) => !/iceymod-(notice|social|menu-open|reply|mods-off)/.test(path.basename(f)) });
      }
    } catch (e) { log('warn', '[COPY-MODS] config: ' + e.message); }
    return did;
  }

  function _copyPacksBetween(srcGame, dstGame) {
    const managed = new Set();
    for (const mf of ['.icey-managed-mods.json', '.icey-javastuff.json']) {
      const m = _readJsonSafe(path.join(srcGame, mf));
      for (const f of ((m && m.files) || [])) managed.add(String(f));
    }
    const out = { resource: [], shader: [] };
    for (const [folder, key] of [['resourcepacks', 'resource'], ['shaderpacks', 'shader']]) {
      let names = [];
      try { names = fs.readdirSync(path.join(srcGame, folder)); } catch (_) {}
      for (const name of names) {
        if (name.startsWith('.') || /^Icey/i.test(name) || managed.has(folder + '/' + name)) continue;
        const from = path.join(srcGame, folder, name), to = path.join(dstGame, folder, name);
        let st; try { st = fs.statSync(from); } catch (_) { continue; }
        if (!st.isDirectory() && !/\.(zip|txt)$/i.test(name)) continue;
        if (st.isFile() && /\.txt$/i.test(name) && folder !== 'shaderpacks') continue;   // shader settings files only
        if (fs.existsSync(to)) continue;
        try {
          fs.mkdirSync(path.dirname(to), { recursive: true });
          fs.cpSync(from, to, { recursive: true });
          if (!/\.txt$/i.test(name)) out[key].push(name);
        } catch (e) { log('warn', '[COPY-MODS] pack ' + name + ' not copied: ' + e.message); }
      }
    }
    // Switch on in the target what was on in the source.
    try {
      const lineOf = (text, k) => { const m = new RegExp('^' + k + ':(.*)$', 'm').exec(text); if (!m) return null; try { const a = JSON.parse(m[1]); return Array.isArray(a) ? a : null; } catch (_) { return null; } };
      const srcText = fs.readFileSync(path.join(srcGame, 'options.txt'), 'utf-8');
      const dstFile = path.join(dstGame, 'options.txt');
      let dstText = ''; try { dstText = fs.readFileSync(dstFile, 'utf-8'); } catch (_) {}
      const here = (e) => typeof e === 'string' && e.startsWith('file/') && !/^file\/Icey/i.test(e) && fs.existsSync(path.join(dstGame, 'resourcepacks', e.slice(5)));
      let changed = false;
      for (const k of ['resourcePacks', 'incompatibleResourcePacks']) {
        const want = (lineOf(srcText, k) || []).filter(here);
        if (!want.length) continue;
        const have = lineOf(dstText, k) || (k === 'resourcePacks' ? ['vanilla'] : []);
        const merged = have.concat(want.filter(e => !have.includes(e)));
        if (merged.length === have.length && lineOf(dstText, k)) continue;
        const line = k + ':' + JSON.stringify(merged);
        const re = new RegExp('^' + k + ':.*$', 'm');
        dstText = re.test(dstText) ? dstText.replace(re, () => line) : (dstText && !dstText.endsWith('\n') ? dstText + '\n' : dstText) + line + '\n';
        changed = true;
      }
      if (changed) fs.writeFileSync(dstFile, dstText);
    } catch (_) {}
    return out;
  }

  // src: { name }, dst: { name, version }. The source folder can be any
  // game folder, also one of another client.
  async function _copyModsBetween(src, dst, srcGame, dstGame, send) {
    const srcMods = path.join(srcGame, 'mods'), dstMods = path.join(dstGame, 'mods');
    fs.mkdirSync(dstMods, { recursive: true });
    const targetMc = dst.version;

    // Files the launcher manages itself in the source installation.
    const managed = new Set();
    for (const mf of ['.icey-managed-mods.json', '.icey-javastuff.json']) {
      const m = _readJsonSafe(path.join(srcGame, mf));
      for (const f of ((m && m.files) || [])) managed.add(String(f).replace(/^mods\//, ''));
    }
    const isLauncherOwned = (f) => managed.has(f) || /^Icey/.test(f) || /^iceymod-mc.*\.jar$/i.test(f) || /^iceyscroll-mc.*\.jar$/i.test(f) || /^fabric-api.*\.jar$/i.test(f);

    const jars = [];
    try {
      for (const f of fs.readdirSync(srcMods)) {
        const disabled = f.endsWith('.jar.disabled');
        if (!f.endsWith('.jar') && !disabled) continue;
        const base = disabled ? f.slice(0, -'.disabled'.length) : f;
        if (isLauncherOwned(base)) continue;
        const full = path.join(srcMods, f);
        const meta = _readFabricModMeta(full);
        jars.push({ file: f, base, disabled, full, meta, sha1: _sha1File(full), name: (meta && meta.name) || base.replace(/\.jar$/, '') });
      }
    } catch (_) {}
    const total = jars.length;
    if (!total) return { total: 0, copied: [], skipped: [], failed: [], sourceName: src.name, targetName: dst.name, targetMc };

    // One Modrinth call for every jar → newest matching build per project.
    let matches = {};
    let byHash = {};
    try {
      send({ phase: 'lookup', done: 0, total, current: 'Asking Modrinth for ' + targetMc + ' builds…' });
      // Stable builds first; a beta only for a mod that has nothing else for
      // this version (the newest Sodium beta refused the current Iris).
      const ask = (extra) => _modrinthPostJson('https://api.modrinth.com/v2/version_files/update',
        Object.assign({ hashes: jars.map(j => j.sha1), algorithm: 'sha1', loaders: ['fabric'], game_versions: [targetMc] }, extra));
      const stable = await ask({ version_types: ['release'] }) || {};
      const any = await ask({}) || {};
      matches = Object.assign({}, any, stable);
      // Which jars are on Modrinth at all (to word the failure correctly).
      try { byHash = await _modrinthPostJson('https://api.modrinth.com/v2/version_files', { hashes: jars.map(j => j.sha1), algorithm: 'sha1' }) || {}; } catch (_) {}
    } catch (e) {
      log('warn', '[COPY-MODS] Modrinth lookup failed: ' + e.message);
      matches = {};
    }

    const existingIds = _buildModIdIndex(dstMods); // modId → filename already in target
    const copied = [], skipped = [], failed = [];
    const seen = new Set(); // same mod twice in the source folder → handle once
    // Is this exact file (enabled or disabled) already in the target folder?
    const alreadyThere = (filename, sha1) => {
      for (const cand of [filename, filename + '.disabled']) {
        const p = path.join(dstMods, cand);
        if (fs.existsSync(p) && (!sha1 || _sha1File(p) === sha1)) return true;
      }
      return false;
    };
    let done = 0;
    for (const j of jars) {
      send({ phase: 'copy', done, total, current: j.name });
      try {
        const modId = j.meta && j.meta.id;
        const dedupeKey = modId || j.sha1;
        if (seen.has(dedupeKey)) { skipped.push({ name: j.name, reason: 'duplicate of another jar in ' + src.name }); done++; continue; }
        seen.add(dedupeKey);
        const v = matches[j.sha1];
        const file = v && ((v.files || []).find(f => f.primary) || (v.files || [])[0]);
        let outName = null, how = null;
        if (file && file.url && file.filename) {
          const resSha = (file.hashes && file.hashes.sha1) || null;
          if (alreadyThere(file.filename, resSha)) {
            skipped.push({ name: j.name, reason: 'already installed' }); done++; continue;
          }
          const res = { filename: file.filename, url: file.url, sha1: resSha };
          await _installResolvedFile(res, path.join(dstMods, file.filename));
          try { fs.unlinkSync(path.join(dstMods, file.filename + '.disabled')); } catch (_) {}
          outName = file.filename; how = v.version_number ? ('Modrinth ' + v.version_number) : 'Modrinth';
        } else {
          const range = j.meta && j.meta.depends && j.meta.depends.minecraft;
          const onModrinth = !!byHash[j.sha1];
          // A jar Modrinth knows is only good for the game versions listed
          // there. Its own file is no help: AppleSkin names no Minecraft
          // version at all, and its 1.21.11 build crashed 26.4 at start.
          // A jar that names no version and is unknown to Modrinth does not
          // cross from 1.x to 26.x either (the game's class names changed).
          const listed = onModrinth && Array.isArray(byHash[j.sha1].game_versions) ? byHash[j.sha1].game_versions : null;
          const era = (ver) => (parseInt(String(ver || ''), 10) >= 26 ? 'new' : 'old');
          // A Forge jar never runs here, whatever version it is for.
          if (src.convert && !j.meta) { failed.push({ name: j.name, reason: 'no Fabric version on Modrinth' }); done++; continue; }
          const fits = listed ? listed.includes(targetMc)
            : range ? _satisfiesVersionRange(targetMc, range)
            : !(src.version && era(src.version) !== era(targetMc));
          if (!fits) {
            failed.push({ name: j.name, reason: onModrinth ? ('no build for ' + targetMc + ' on Modrinth') : ('needs Minecraft ' + range + ', not ' + targetMc) });
            done++; continue;
          }
          if (alreadyThere(j.base, j.sha1)) {
            skipped.push({ name: j.name, reason: 'already installed' }); done++; continue;
          }
          fs.copyFileSync(j.full, path.join(dstMods, j.base));
          try { fs.unlinkSync(path.join(dstMods, j.base + '.disabled')); } catch (_) {}
          outName = j.base; how = 'copied as-is';
        }
        // Replace any older copy of the same mod so Fabric doesn't see two.
        if (modId && existingIds.has(modId) && existingIds.get(modId) !== outName) {
          try { fs.unlinkSync(path.join(dstMods, existingIds.get(modId))); } catch (_) {}
        }
        if (modId) existingIds.set(modId, outName);
        if (j.disabled) {
          try { fs.renameSync(path.join(dstMods, outName), path.join(dstMods, outName + '.disabled')); } catch (_) {}
        }
        copied.push({ name: j.name, filename: outName, how, disabled: j.disabled });
      } catch (e) {
        failed.push({ name: j.name, reason: e.message || String(e) });
      }
      done++;
    }
    send({ phase: 'done', done, total, current: '' });
    log('info', `[COPY-MODS] ${src.name} → ${dst.name} (${targetMc}): ${copied.length} copied, ${skipped.length} skipped, ${failed.length} failed`);
    return { total, copied, skipped, failed, sourceName: src.name, targetName: dst.name, targetMc };
  }

  ipcMain.handle('delete-mod', (_, installationId, filename) => {
    if (_cloud) _cloud.touch();
    const gameDir = getInstallGameDir(installationId);
    const mcDir = getDefaultMcDir();
    let deleted = false;

    // Try per-installation dir first, then shared .minecraft as fallback
    const candidates = [
      path.join(gameDir, 'mods', filename),
      path.join(gameDir, 'resourcepacks', filename),
      path.join(mcDir, 'mods', filename),
      path.join(mcDir, 'resourcepacks', filename),
    ];

    for (const filePath of candidates) {
      try {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
          log('info', 'Deleted mod file: ' + filePath);
          deleted = true;
          // Verify it's actually gone
          if (fs.existsSync(filePath)) {
            log('warn', 'File still exists after delete: ' + filePath);
            return { error: 'File could not be deleted (may be in use)' };
          }
        }
      } catch (e) {
        log('error', 'Failed to delete ' + filePath + ': ' + e.message);
        return { error: 'Failed to delete: ' + e.message };
      }
    }

    return deleted ? { success: true } : { error: 'File not found' };
  });

  // Cleanup stale iceymod+ / iceysmp jars before a fresh install. Pattern
  // matches both naming variants (server-mod-mc / mc- / iceysmp-mc-)
  // because the artifact name has changed across releases and stale
  // 404-HTML-saved-as-jar files would otherwise block a working install.
  ipcMain.handle('cleanup-smp-mods', (_, installationId) => {
    try {
      const gameDir = getInstallGameDir(installationId);
      const modsDir = path.join(gameDir, 'mods');
      if (!fs.existsSync(modsDir)) return { removed: 0 };
      const re = /^(iceysmp|iceymodplus).*\.jar$/i;
      let removed = 0;
      for (const f of fs.readdirSync(modsDir)) {
        if (re.test(f)) {
          try { fs.unlinkSync(path.join(modsDir, f)); removed++; log('info', 'cleaned stale SMP jar: ' + f); }
          catch (e) { log('warn', 'failed to remove ' + f + ': ' + e.message); }
        }
      }
      return { removed };
    } catch (e) { return { error: e.message }; }
  });

  // Verify a downloaded jar is real. HTML 404 pages are ~1KB; real
  // Fabric mod jars are 5KB+. Anything below the threshold gets nuked
  // so Fabric doesn't try to load it as a mod and silently fail.
  ipcMain.handle('verify-jar', (_, filePath, minBytes) => {
    try {
      if (!fs.existsSync(filePath)) return { ok: false, reason: 'missing' };
      const sz = fs.statSync(filePath).size;
      if (sz < (minBytes || 5000)) {
        try { fs.unlinkSync(filePath); } catch (_) {}
        return { ok: false, reason: 'too_small', size: sz };
      }
      return { ok: true, size: sz };
    } catch (e) { return { ok: false, reason: 'error', error: e.message }; }
  });

  ipcMain.handle('toggle-mod', (_, installationId, filename) => {
    if (_cloud) _cloud.touch();
    const gameDir = getInstallGameDir(installationId);
    const modsDir = path.join(gameDir, 'mods');
    const filePath = path.join(modsDir, filename);

    try {
      if (!fs.existsSync(filePath)) return { error: 'File not found' };

      let newPath;
      if (filename.endsWith('.jar.disabled')) {
        newPath = path.join(modsDir, filename.replace('.jar.disabled', '.jar'));
      } else if (filename.endsWith('.jar')) {
        newPath = filePath + '.disabled';
      } else {
        return { error: 'Not a mod file' };
      }

      fs.renameSync(filePath, newPath);
      const newFilename = path.basename(newPath);
      if (newFilename.endsWith('.jar')) _forgetInGameModSwitch(gameDir, newFilename);
      log('info', 'Toggled mod: ' + filename + ' -> ' + newFilename);
      return { success: true, filename: newFilename };
    } catch (e) {
      log('error', 'Failed to toggle mod ' + filename + ': ' + e.message);
      return { error: 'Failed to toggle: ' + e.message };
    }
  });

  // Iris Shaders install via Modrinth API
  ipcMain.handle('install-iris', async (_, mcVersion, installationId) => {
    const no = _refuseVanilla(installationId);
    if (no) return no;
    const gameDir = installationId ? getInstallGameDir(installationId) : getDefaultMcDir();
    try {
      // Find Iris versions compatible with this MC version
      const versionsData = await new Promise((resolve, reject) => {
        https.get(`https://api.modrinth.com/v2/project/YL57xq9U/version?game_versions=["${mcVersion}"]&loaders=["fabric"]`, {
          headers: { 'User-Agent': 'IceyClient/1.0.0' }
        }, (res) => {
          let data = '';
          res.on('data', (chunk) => data += chunk);
          res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
          res.on('error', reject);
        }).on('error', reject);
      });

      if (!versionsData || versionsData.length === 0) {
        return { error: 'Iris is not available for ' + mcVersion };
      }

      const version = versionsData[0];
      const file = version.files.find(f => f.primary) || version.files[0];
      if (!file) return { error: 'No download file found for Iris' };

      const modsDir = path.join(gameDir, 'mods');
      fs.mkdirSync(modsDir, { recursive: true });
      const destPath = path.join(modsDir, file.filename);
      await downloadFile(file.url, destPath);
      log('info', 'Iris Shaders installed: ' + file.filename);

      // Also install Sodium (required dependency for Iris)
      try {
        const sodiumVersions = await new Promise((resolve, reject) => {
          https.get(`https://api.modrinth.com/v2/project/AANobbMI/version?game_versions=["${mcVersion}"]&loaders=["fabric"]`, {
            headers: { 'User-Agent': 'IceyClient/1.0.0' }
          }, (res) => {
            let data = '';
            res.on('data', (chunk) => data += chunk);
            res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
            res.on('error', reject);
          }).on('error', reject);
        });

        if (sodiumVersions && sodiumVersions.length > 0) {
          const sodiumFile = sodiumVersions[0].files.find(f => f.primary) || sodiumVersions[0].files[0];
          if (sodiumFile) {
            const sodiumDest = path.join(modsDir, sodiumFile.filename);
            await downloadFile(sodiumFile.url, sodiumDest);
            log('info', 'Sodium installed (Iris dependency): ' + sodiumFile.filename);
          }
        }
      } catch (e) {
        log('warn', 'Could not install Sodium (Iris dependency): ' + e.message);
      }

      // Create shaderpacks directory
      const shaderpacksDir = path.join(gameDir, 'shaderpacks');
      fs.mkdirSync(shaderpacksDir, { recursive: true });

      return { success: true };
    } catch (e) {
      log('error', 'Iris install error: ' + e.message);
      return { error: e.message };
    }
  });

  // Ensures Iris + Sodium are present in the installation's mods/ folder.
  // Returns which ones (if any) were newly installed so the UI can toast.
  ipcMain.handle('ensure-shader-deps', async (_, installationId, mcVersion) => {
    try {
      if (!installationId) return { error: 'No installation selected' };
      const no = _refuseVanilla(installationId);
      if (no) return no;
      const gameDir = getInstallGameDir(installationId);
      const modsDir = path.join(gameDir, 'mods');
      fs.mkdirSync(modsDir, { recursive: true });

      const existing = fs.existsSync(modsDir) ? fs.readdirSync(modsDir) : [];
      const hasIris = existing.some(f => /^iris.*\.jar$/i.test(f));
      const hasSodium = existing.some(f => /^sodium.*\.jar$/i.test(f));

      const installed = [];
      const fetchLatest = (projectId) => new Promise((resolve, reject) => {
        https.get(`https://api.modrinth.com/v2/project/${projectId}/version?game_versions=["${mcVersion}"]&loaders=["fabric"]`, {
          headers: { 'User-Agent': 'IceyClient/1.0.0' }
        }, (res) => {
          let data = '';
          res.on('data', (c) => data += c);
          res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
          res.on('error', reject);
        }).on('error', reject);
      });

      if (!hasIris) {
        const v = await fetchLatest('YL57xq9U');
        if (v && v.length > 0) {
          const file = v[0].files.find(f => f.primary) || v[0].files[0];
          if (file) {
            await downloadFile(file.url, path.join(modsDir, file.filename));
            log('info', 'Iris auto-installed for shader: ' + file.filename);
            installed.push('Iris');
          }
        }
      }
      if (!hasSodium) {
        const v = await fetchLatest('AANobbMI');
        if (v && v.length > 0) {
          const file = v[0].files.find(f => f.primary) || v[0].files[0];
          if (file) {
            await downloadFile(file.url, path.join(modsDir, file.filename));
            log('info', 'Sodium auto-installed for shader: ' + file.filename);
            installed.push('Sodium');
          }
        }
      }

      const shaderpacksDir = path.join(gameDir, 'shaderpacks');
      fs.mkdirSync(shaderpacksDir, { recursive: true });
      return { success: true, installed };
    } catch (e) {
      log('error', 'ensure-shader-deps error: ' + e.message);
      return { error: e.message };
    }
  });

  // Shaderpacks management
  ipcMain.handle('get-installed-shaderpacks', (_, installationId) => {
    const gameDir = installationId ? getInstallGameDir(installationId) : getDefaultMcDir();
    const shaderpacksDir = path.join(gameDir, 'shaderpacks');
    const packs = [];

    if (fs.existsSync(shaderpacksDir)) {
      for (const file of fs.readdirSync(shaderpacksDir)) {
        if (file.startsWith('.')) continue;
        const filePath = path.join(shaderpacksDir, file);
        try {
          const stats = fs.statSync(filePath);
          if (stats.isFile() && (file.endsWith('.zip') || file.endsWith('.jar'))) {
            packs.push({ filename: file, name: file.replace(/\.(zip|jar)$/, '').replace(/-/g, ' '), size: stats.size });
          }
        } catch (_) {}
      }
    }
    return packs;
  });

  ipcMain.handle('delete-shaderpack', (_, installationId, filename) => {
    const gameDir = installationId ? getInstallGameDir(installationId) : getDefaultMcDir();
    const filePath = path.join(gameDir, 'shaderpacks', filename);
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      return { success: true };
    } catch (e) {
      return { error: e.message };
    }
  });

  // Downloads
  ipcMain.handle('download-file', async (_, url, dest) => {
    const no = _refuseVanillaPath(dest);
    if (no) return no;
    try {
      await downloadFile(url, dest);
      if (_cloud) _cloud.touch();
      return { success: true, path: dest };
    } catch (e) {
      return { error: e.message };
    }
  });

  ipcMain.handle('register-resourcepack', (_, installationId, filename) => {
    try {
      const gameDir = getInstallGameDir(installationId);
      const optionsPath = path.join(gameDir, 'options.txt');

      let lines = [];
      if (fs.existsSync(optionsPath)) {
        lines = fs.readFileSync(optionsPath, 'utf-8').split('\n');
      }

      const packEntry = 'file/' + filename;
      let found = false;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].startsWith('resourcePacks:')) {
          found = true;
          try {
            const packs = JSON.parse(lines[i].slice('resourcePacks:'.length));
            if (!packs.includes(packEntry)) {
              packs.push(packEntry);
              lines[i] = 'resourcePacks:' + JSON.stringify(packs);
            }
          } catch (_) {
            lines[i] = 'resourcePacks:' + JSON.stringify(['vanilla', packEntry]);
          }
          break;
        }
      }
      if (!found) {
        lines.push('resourcePacks:' + JSON.stringify(['vanilla', packEntry]));
      }

      fs.mkdirSync(gameDir, { recursive: true });
      fs.writeFileSync(optionsPath, lines.join('\n'), 'utf-8');
      log('info', 'Registered resource pack in options.txt: ' + packEntry);
      return { success: true };
    } catch (e) {
      log('warn', 'Failed to register resource pack: ' + e.message);
      return { error: e.message };
    }
  });

  // Panoramas
  ipcMain.handle('get-panoramas', () => {
    return listPanoramaFiles().map(filename => ({
      filename,
      name: filename.replace(/\.zip$/i, '').replace(/\s+V\d+\b/i, m => ' ' + m.trim())
    }));
  });

  // Panoramas for the launcher's own background (see _bgPanoramaSources).
  ipcMain.handle('get-bg-panoramas', async () => {
    try {
      const all = [...(await _bgPanoramaSources()).values()];
      // One panorama picked for the title screen: the launcher shows that one. Shuffle: all of them.
      const picked = readSettings().selectedPanorama || 'Nether Panorama.zip';
      const one = picked === 'shuffle' ? [] : all.filter(s => s.file === picked);
      return (one.length ? one : all).map(s => ({ id: s.id, name: s.name, source: s.source }));
    }
    catch (e) { log('warn', 'get-bg-panoramas: ' + e.message); return []; }
  });
  ipcMain.handle('get-bg-panorama', (_, id) => {
    const key = String(id || '');
    if (_bgPanoLoading.has(key)) return _bgPanoLoading.get(key);
    const job = _bgPanoramaFaces(key)
      .catch((e) => { log('warn', 'get-bg-panorama: ' + e.message); return null; })
      .finally(() => _bgPanoLoading.delete(key));
    _bgPanoLoading.set(key, job);
    return job;
  });

  ipcMain.handle('get-panorama-preview', (_, filename) => {
    try {
      if (!filename) return null;
      const file = path.join(getPanoramasDir(), filename);
      if (!fs.existsSync(file)) return null;
      const zipBuf = fs.readFileSync(file);
      // Minecraft panorama packs have 6 faces; panorama_1.png is usually north-facing
      const preview = _extractFileFromZip(zipBuf, 'assets/minecraft/textures/gui/title/background/panorama_1.png')
                   || _extractFileFromZip(zipBuf, 'assets/minecraft/textures/gui/title/background/panorama_0.png');
      if (!preview) return null;
      return 'data:image/png;base64,' + preview.toString('base64');
    } catch (_) {
      return null;
    }
  });

  // Java
  ipcMain.handle('auto-detect-java', () => {
    // macOS has a /usr/bin/java that is no Java at all, so it has to answer.
    const found = autoDetectJava();
    return found && _javaMajorOf(found) ? found : '';
  });
  ipcMain.handle('download-java', async () => {
    try { return { path: await ensureJavaForVersion('', 21) }; }
    catch (e) { return { error: e.message }; }
  });

  // Identifies this copy of the app on disk, so Setup can be offered
  // again after every install: the version, plus the identity of the
  // program file, which is new whenever the app is installed again
  // (also the same version). Launching again leaves it alone.
  ipcMain.handle('get-install-stamp', () => { _updateAdoptSetup(); return _installStamp(); });

  // App version
  // "Using Icey Client right now" on iceymc.com (see usingHello).
  usingHello('/using');
  setInterval(() => usingHello('/using'), 20_000).unref();
  app.on('before-quit', () => usingHello('/using/leave'));

  // Feedback form in Settings: one short text to the Icey service.
  ipcMain.handle('send-feedback', async (_, text) => {
    const body = String(text || '').trim().slice(0, 1500);
    if (body.length < 3) return { error: 'EMPTY' };
    let name = '';
    try { const a = readAuth(); if (a && a.username) name = String(a.username); } catch (_) {}
    try {
      const res = await fetch(SOCIAL_BASE + '/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: body, name, version: String(app.getVersion()), system: process.platform + ' ' + process.arch }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.status === 429) return { error: 'SLOW_DOWN' };
      return res.ok ? { ok: true } : { error: 'FAILED' };
    } catch (_) { return { error: 'NETWORK' }; }
  });

  ipcMain.handle('get-app-version', () => {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf-8'));
      return pkg.version || '1.0.0';
    } catch (_) {
      return '1.0.0';
    }
  });

  // Check for updates via GitHub releases API
  ipcMain.handle('check-update', async () => {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf-8'));
      const current = pkg.version || '1.0.0';
      const res = await new Promise((resolve, reject) => {
        const req = https.get('https://api.github.com/repos/FoxFlame27/iceyclient/releases/latest', {
          headers: { 'User-Agent': 'IceyClient-Updater' }
        }, (r) => {
          let data = '';
          r.on('data', c => data += c);
          r.on('end', () => resolve({ status: r.statusCode, body: data }));
        });
        req.on('error', reject);
        req.setTimeout(10000, () => { req.destroy(); reject(new Error('timeout')); });
      });
      if (res.status !== 200) return { error: 'HTTP ' + res.status };
      const json = JSON.parse(res.body);
      const latest = (json.tag_name || '').replace(/^v/, '');
      if (!latest) return { error: 'no release found' };
      const cmp = (a, b) => {
        const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
        for (let i = 0; i < 3; i++) {
          if ((pa[i] || 0) > (pb[i] || 0)) return 1;
          if ((pa[i] || 0) < (pb[i] || 0)) return -1;
        }
        return 0;
      };
      return {
        current,
        latest,
        updateAvailable: cmp(latest, current) > 0,
        url: json.html_url,
        notes: json.body || ''
      };
    } catch (e) {
      return { error: e.message };
    }
  });

  // In-app update: where it stands, and "install now".
  ipcMain.handle('update-state', () => _updatePublic());
  ipcMain.handle('update-install', () => _updateInstall(true));
  // "Continue without updating" (offered when the download hangs): the update goes in at the next quit instead.
  ipcMain.handle('update-skip', () => { _update.skipped = true; _updateSet({ blocking: false }); return true; });
  setTimeout(() => { _updateRun().catch((e) => log('warn', '[UPDATE] ' + e.message)); }, 500);
  // A launcher that stays open for days still finds the next version.
  setInterval(() => { _updateRun().catch(() => {}); }, 30 * 60 * 1000);

  // Get data directory
  ipcMain.handle('get-data-dir', () => DATA_DIR);

  // Get installations directory
  ipcMain.handle('get-installations-dir', () => INSTALLATIONS_DIR);

  // Install Fabric (via Fabric Meta API — no Java required)
  const installFabricLoader = async (installationId, mcVersion) => {
    const installations = readInstallations();
    const installation = installations.find(i => i.id === installationId);
    if (!installation) return { error: 'Installation not found' };

    // Find the default .minecraft directory (where the official launcher looks)
    let mcDir;
    if (process.platform === 'win32') {
      mcDir = path.join(process.env.APPDATA || '', '.minecraft');
    } else if (process.platform === 'darwin') {
      mcDir = path.join(os.homedir(), 'Library', 'Application Support', 'minecraft');
    } else {
      mcDir = path.join(os.homedir(), '.minecraft');
    }

    try {
      // Step 1: Get latest stable Fabric loader version
      if (mainWindow) broadcast('mc-event', { type: 'fabric-progress', message: 'Fetching Fabric loader versions...' });

      // Fabric itself starts at 1.14. Older versions (1.8.9 above all) are
      // served by Legacy Fabric, whose service answers in the same form.
      const metaBase = _isLegacyFabricVersion(mcVersion) ? 'https://meta.legacyfabric.net' : 'https://meta.fabricmc.net';
      const loaderVersions = await new Promise((resolve, reject) => {
        https.get(`${metaBase}/v2/versions/loader/${mcVersion}`, { headers: { 'User-Agent': 'IceyClient/1.0.0' } }, (res) => {
          let data = '';
          res.on('data', (chunk) => data += chunk);
          res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
          res.on('error', reject);
        }).on('error', reject);
      });

      if (!loaderVersions || loaderVersions.length === 0) {
        return { error: 'No Fabric loader available for ' + mcVersion };
      }

      // Pick the first (latest) loader version
      const loaderVersion = loaderVersions[0].loader.version;
      log('info', `Installing Fabric: MC ${mcVersion} + Loader ${loaderVersion}`);

      // Step 2: Get the profile JSON
      if (mainWindow) broadcast('mc-event', { type: 'fabric-progress', message: 'Downloading Fabric profile...' });

      const profileJson = await new Promise((resolve, reject) => {
        https.get(`${metaBase}/v2/versions/loader/${mcVersion}/${loaderVersion}/profile/json`, { headers: { 'User-Agent': 'IceyClient/1.0.0' } }, (res) => {
          let data = '';
          res.on('data', (chunk) => data += chunk);
          res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
          res.on('error', reject);
        }).on('error', reject);
      });

      const versionId = profileJson.id; // e.g. "fabric-loader-0.16.14-1.21.4"

      // Step 3: Save the version JSON to .minecraft/versions/<id>/<id>.json
      const versionDir = path.join(mcDir, 'versions', versionId);
      fs.mkdirSync(versionDir, { recursive: true });
      const jsonPath = path.join(versionDir, versionId + '.json');
      fs.writeFileSync(jsonPath, JSON.stringify(profileJson, null, 2), 'utf-8');
      log('info', 'Saved Fabric profile JSON to ' + jsonPath);

      // Step 4: Download all Fabric libraries
      if (mainWindow) broadcast('mc-event', { type: 'fabric-progress', message: 'Downloading Fabric libraries...' });

      const libDir = path.join(mcDir, 'libraries');
      const libs = profileJson.libraries || [];
      let downloaded = 0;

      for (const lib of libs) {
        if (lib.name) {
          // Parse maven coordinate: group:artifact:version
          const parts = lib.name.split(':');
          if (parts.length >= 3) {
            const groupPath = parts[0].replace(/\./g, '/');
            const artifactId = parts[1];
            const version = parts[2];
            const jarName = `${artifactId}-${version}.jar`;
            const mavenPath = `${groupPath}/${artifactId}/${version}/${jarName}`;
            const destPath = path.join(libDir, mavenPath.replace(/\//g, path.sep));

            if (!fs.existsSync(destPath)) {
              // Determine download URL
              let url;
              if (lib.url) {
                url = lib.url + mavenPath;
              } else {
                url = 'https://maven.fabricmc.net/' + mavenPath;
              }

              try {
                await downloadFile(url, destPath);
                downloaded++;
              } catch (e) {
                // Try alternative maven repos
                const altUrls = [
                  'https://maven.fabricmc.net/' + mavenPath,
                  'https://libraries.minecraft.net/' + mavenPath,
                  'https://repo.maven.apache.org/maven2/' + mavenPath,
                ];
                let success = false;
                for (const altUrl of altUrls) {
                  if (altUrl === url) continue;
                  try {
                    await downloadFile(altUrl, destPath);
                    downloaded++;
                    success = true;
                    break;
                  } catch (_) { /* try next */ }
                }
                if (!success) {
                  log('warn', 'Failed to download Fabric lib: ' + lib.name);
                }
              }
            } else {
              downloaded++;
            }
          }
        }

        if (mainWindow) {
          broadcast('mc-event', {
            type: 'fabric-progress',
            message: `Downloading Fabric libraries (${downloaded}/${libs.length})...`
          });
        }
      }

      // Step 5: Add Fabric profile to launcher_profiles.json
      const profilesPath = path.join(mcDir, 'launcher_profiles.json');
      try {
        let profiles = {};
        if (fs.existsSync(profilesPath)) {
          profiles = JSON.parse(fs.readFileSync(profilesPath, 'utf-8'));
        }
        if (!profiles.profiles) profiles.profiles = {};

        const profileKey = 'icey-fabric-' + mcVersion;
        profiles.profiles[profileKey] = {
          name: installation.name || ('Fabric ' + mcVersion),
          type: 'custom',
          lastVersionId: versionId,
          icon: 'Furnace',
          created: new Date().toISOString(),
          lastUsed: new Date().toISOString(),
        };

        fs.writeFileSync(profilesPath, JSON.stringify(profiles, null, 2), 'utf-8');
        log('info', 'Added Fabric profile to launcher_profiles.json');
      } catch (e) {
        log('warn', 'Could not update launcher_profiles.json: ' + e.message);
      }

      // Also save into our own installation directory for reference
      const ownInstallDir = path.join(INSTALLATIONS_DIR, installationId, '.minecraft', 'versions', versionId);
      fs.mkdirSync(ownInstallDir, { recursive: true });
      fs.writeFileSync(path.join(ownInstallDir, versionId + '.json'), JSON.stringify(profileJson, null, 2), 'utf-8');

      log('info', `Fabric installed: ${versionId} (${downloaded} libraries)`);
      return { success: true, versionId };
    } catch (e) {
      log('error', 'Fabric install error: ' + e.message);
      return { error: 'Fabric installation failed: ' + e.message };
    }
  };
  _installFabricLoader = installFabricLoader;
  ipcMain.handle('install-fabric', (_, installationId, mcVersion) => installFabricLoader(installationId, mcVersion));
  // Why the Icey mod would be missing from this game: 'vanilla', 'no-build'
  // (none for that Minecraft version), or null when it is there or was
  // switched off on purpose.
  ipcMain.handle('icey-mod-missing', (_, installationId) => {
    const inst = readInstallations().find(i => i.id === installationId);
    if (!inst || readSettings().iceyModsEnabled === false) return null;
    const build = !!_pickIceyJar('client', inst.version);
    const reason = inst.platform !== 'fabric' ? 'vanilla' : build ? null : 'no-build';
    return reason && { reason, build, name: inst.name, version: inst.version };
  });
  // A vanilla installation becomes a Fabric one; worlds and settings stay.
  ipcMain.handle('make-fabric', async (_, installationId) => {
    const find = () => readInstallations().find(i => i.id === installationId);
    const inst = find();
    if (!inst) return { error: 'Installation not found' };
    if (Array.from(mcProcesses.values()).some(p => p.installationId === installationId)) return { error: 'Close that game first' };
    try {
      await _ensureVersionFiles(inst.version);
      const r = await installFabricLoader(inst.id, inst.version);
      if (r && r.error) return r;
    } catch (e) { return { error: e.message }; }
    const now = find();
    if (!now) return { error: 'Installation not found' };
    _saveInstallation({ ...now, platform: 'fabric', fabricActive: true });
    return { success: true };
  });

  // The game itself (version file and jar), when it is not here yet.
  async function _ensureVersionFiles(version) {
    const vDir = path.join(getDefaultMcDir(), 'versions', version);
    const jsonPath = path.join(vDir, version + '.json'), jarPath = path.join(vDir, version + '.jar');
    if (fs.existsSync(jsonPath) && fs.existsSync(jarPath)) return;
    const manifest = await httpGet('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
    const entry = ((manifest && manifest.versions) || []).find(v => v.id === version);
    if (!entry) throw new Error('Minecraft ' + version + ' is not a version that can be downloaded');
    fs.mkdirSync(vDir, { recursive: true });
    const detail = await httpGet(entry.url);
    const client = detail && detail.downloads && detail.downloads.client;
    if (!client || !client.url) throw new Error('No game download for Minecraft ' + version);
    if (!fs.existsSync(jarPath)) await downloadFile(client.url, jarPath);
    if (!fs.existsSync(jsonPath)) await downloadFile(entry.url, jsonPath);
  }

  // ── The same launcher on every computer of one account (cloud-sync.js) ──
  _cloud = require('./cloud-sync').makeCloudSync({
    log, dataDir: DATA_DIR, getInstallGameDir,
    call: _socialCall,
    activeUuid: () => { const a = readAuth(); return a && a.type !== 'offline' && a.uuid ? a.uuid : null; },
    hasAccount: (uuid) => readAuthStore().accounts.some(a => a.uuid === uuid),
    gameRunning: () => mcProcesses.size > 0,
    readInstallations, saveInstallation: _saveInstallation, deletedIds: readDeletedIds,
    readSettings, writeSettings,
    readServers: _readServersDatRaw, writeServers: _writeServersDat,
    readRecent: _readRecentServers, writeRecent: (list) => _writeJsonSafe(RECENT_SERVERS_FILE, list),
    readPlaytime: _readPlaytime, writePlaytime: (all) => _writeJsonSafe(PLAYTIME_FILE, all),
    readModId: (buf) => { try { const m = _readFabricModMetaFromBuffer(buf, 0); return (m && m.id) || null; } catch (_) { return null; } },
    modrinthByHash: (hashes) => _modrinthPostJson('https://api.modrinth.com/v2/version_files', { hashes, algorithm: 'sha1' }),
    fetchFile: _installResolvedFile,
    prepareInstallation: async (id, version, platform) => {
      await _ensureVersionFiles(version);
      if (platform !== 'fabric') return;
      const r = await installFabricLoader(id, version);
      if (r && r.error) throw new Error(r.error);
    },
    cosmeticsChanged: (c) => { _cosmeticsFromCloud(c).catch(() => {}); },
    changed: (what) => { try { broadcast('cloud-synced', what); } catch (_) {} },
  });
  ipcMain.handle('cloud-status', () => _cloud.status());
  ipcMain.handle('cloud-sync-now', () => _cloud.sync());
  ipcMain.handle('cloud-forget', () => _cloud.forget());
  _cloud.touch(4000);
  setInterval(() => _cloud.touch(1), 3 * 60 * 1000).unref();

  // ── Import from other clients (mods, servers, settings, accounts) ──
  // A new Fabric installation for one game folder of another client; an
  // earlier import of the same folder is used again instead.
  async function _ensureImportedInstallation(source, select) {
    const version = source.mcVersion;
    let installations = readInstallations();
    let inst = installations.find(i => i.importedFrom === source.path && i.version === version);
    if (!inst) {
      await _ensureVersionFiles(version);
      const taken = new Set(installations.map(i => String(i.name).toLowerCase()));
      let name = source.name === source.client ? source.client + ' ' + version : source.name;
      if (taken.has(name.toLowerCase())) name = source.client + ': ' + source.name;
      for (let n = 2; taken.has(name.toLowerCase()); n++) name = source.name + ' ' + n;
      inst = {
        id: name.toLowerCase().replace(/[^a-z0-9]/g, '-') + '-' + Date.now(),
        name, version, platform: 'fabric', fabricActive: false, selected: false,
        image: null, createdAt: Date.now(), importedFrom: source.path,
      };
      _saveInstallation(inst);
    }
    if (!inst.fabricActive) {
      const r = await installFabricLoader(inst.id, version);
      if (r && r.error) throw new Error(r.error);
      inst.fabricActive = true; inst.platform = 'fabric';
      _saveInstallation(inst);
    }
    if (select) {
      // One write for all of them: reading the list picks a selected one
      // by itself when none is, which must not end up saved next to ours.
      const all = readInstallations();
      for (const other of all) other.selected = other.id === inst.id;
      writeInstallations(all);
      inst.selected = true;
    }
    return inst;
  }

  const _clientImporter = require('./import-clients')({
    log, getDefaultMcDir, getInstallGameDir,
    readServers: _readServersDatRaw,
    mergeServers: _mergeServersDat,
    listAccounts: () => _readOfficialLauncherAccounts().map(a => a.username),
    importAccounts: () => importOfficialLauncherAccounts(),
    ensureInstallation: _ensureImportedInstallation,
    copyMods: _copyModsBetween,
    defaultGameDir: () => {
      const list = readInstallations();
      const inst = list.find(i => i.selected) || list[0];
      return inst ? getInstallGameDir(inst.id) : null;
    },
  });
  const _importPicked = new Map();   // id → a folder the player chose by hand
  let _importRunning = false;
  ipcMain.handle('import-clients-scan', () => {
    try {
      const r = _clientImporter.scan();
      for (const s of _importPicked.values()) if (!r.sources.some(x => x.id === s.id)) r.sources.push(s);
      return r;
    } catch (e) { log('warn', 'import-clients-scan: ' + e.message); return { sources: [], accounts: [] }; }
  });
  ipcMain.handle('import-clients-pick-folder', async () => {
    const result = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow() || mainWindow, {
      title: 'Choose a Minecraft folder', properties: ['openDirectory'],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    const sources = _clientImporter.scanFolderAll(result.filePaths[0]);
    if (!sources.length) return { error: 'No mods or servers in that folder' };
    for (const s of sources) _importPicked.set(s.id, s);
    return { sources };
  });
  ipcMain.handle('import-clients-run', async (_, ids, opts) => {
    if (_importRunning) return { error: 'An import is already running' };
    _importRunning = true;
    try {
      const all = _clientImporter.scan().sources.concat(Array.from(_importPicked.values()));
      const want = new Set(Array.isArray(ids) ? ids : []);
      const seen = new Set();
      const sources = all.filter(s => want.has(s.id) && !seen.has(s.id) && seen.add(s.id));
      const send = (payload) => { try { broadcast('import-clients-progress', payload); } catch (_) {} };
      return await _clientImporter.run(sources, { accounts: !!(opts && opts.accounts) }, send);
    } catch (e) {
      log('warn', 'import-clients-run: ' + e.message);
      return { error: e.message };
    } finally { _importRunning = false; }
  });

  // Download vanilla libraries from version JSON
  ipcMain.handle('download-libraries', async (_, installationId, versionJsonUrl) => {
    const installations = readInstallations();
    const installation = installations.find(i => i.id === installationId);
    if (!installation) return { error: 'Installation not found' };

    const installDir = path.join(INSTALLATIONS_DIR, installationId, '.minecraft');
    const libDir = path.join(installDir, 'libraries');

    try {
      // Fetch version JSON
      const jsonData = await new Promise((resolve, reject) => {
        const proto = versionJsonUrl.startsWith('https') ? https : http;
        proto.get(versionJsonUrl, { headers: { 'User-Agent': 'IceyClient/1.0.0' } }, (res) => {
          let data = '';
          res.on('data', (chunk) => data += chunk);
          res.on('end', () => {
            try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
          });
          res.on('error', reject);
        }).on('error', reject);
      });

      if (!jsonData.libraries || !Array.isArray(jsonData.libraries)) {
        return { error: 'No libraries found in version JSON' };
      }

      // Also download asset index
      if (jsonData.assetIndex) {
        const assetsDir = path.join(installDir, 'assets', 'indexes');
        const assetIndexPath = path.join(assetsDir, jsonData.assetIndex.id + '.json');
        if (!fs.existsSync(assetIndexPath)) {
          try {
            await downloadFile(jsonData.assetIndex.url, assetIndexPath);
          } catch (e) {
            log('warn', 'Failed to download asset index: ' + e.message);
          }
        }
      }

      const total = jsonData.libraries.length;
      let completed = 0;
      let failed = 0;

      for (const lib of jsonData.libraries) {
        // Check rules (some libraries are OS-specific)
        if (lib.rules) {
          let allowed = false;
          for (const rule of lib.rules) {
            if (rule.action === 'allow') {
              if (!rule.os) allowed = true;
              else if (rule.os.name === 'windows' && process.platform === 'win32') allowed = true;
              else if (rule.os.name === 'osx' && process.platform === 'darwin') allowed = true;
              else if (rule.os.name === 'linux' && process.platform === 'linux') allowed = true;
            }
            if (rule.action === 'disallow') {
              if (rule.os && rule.os.name === 'windows' && process.platform === 'win32') allowed = false;
              else if (rule.os && rule.os.name === 'osx' && process.platform === 'darwin') allowed = false;
              else if (rule.os && rule.os.name === 'linux' && process.platform === 'linux') allowed = false;
            }
          }
          if (!allowed) { completed++; continue; }
        }

        // Get artifact download info
        const artifact = lib.downloads?.artifact;
        if (artifact && artifact.url && artifact.path) {
          const destPath = path.join(libDir, artifact.path);
          if (!fs.existsSync(destPath)) {
            try {
              await downloadFile(artifact.url, destPath);
            } catch (e) {
              log('warn', 'Failed to download library: ' + (lib.name || artifact.path) + ' - ' + e.message);
              failed++;
            }
          }
        } else if (lib.name) {
          // Construct path from maven-style name (group:artifact:version)
          const parts = lib.name.split(':');
          if (parts.length >= 3) {
            const groupPath = parts[0].replace(/\./g, '/');
            const artifactId = parts[1];
            const version = parts[2];
            const jarName = `${artifactId}-${version}.jar`;
            const mavenPath = `${groupPath}/${artifactId}/${version}/${jarName}`;
            const destPath = path.join(libDir, mavenPath);
            if (!fs.existsSync(destPath)) {
              // Try Mojang's library repo
              const url = `https://libraries.minecraft.net/${mavenPath}`;
              try {
                await downloadFile(url, destPath);
              } catch (e) {
                log('warn', 'Failed to download library from maven: ' + lib.name + ' - ' + e.message);
                failed++;
              }
            }
          }
        }

        // Download natives if this library has them
        if (lib.downloads?.classifiers || lib.natives) {
          const nativesDir = path.join(installDir, 'versions', jsonData.id || 'unknown', 'natives');
          try {
            await downloadAndExtractNatives(lib, libDir, nativesDir);
          } catch (e) {
            log('warn', 'Native extraction failed: ' + (lib.name || '') + ' - ' + e.message);
          }
        }

        completed++;
        if (mainWindow) {
          broadcast('mc-event', {
            type: 'lib-progress',
            completed,
            total,
            name: lib.name || 'unknown'
          });
        }
      }

      log('info', `Libraries downloaded: ${completed - failed}/${total} (${failed} failed)`);
      return { success: true, total, failed };
    } catch (e) {
      log('error', 'Library download error: ' + e.message);
      return { error: e.message };
    }
  });

  // Get cache dir
  ipcMain.handle('get-cache-dir', () => CACHE_DIR);

  // Get real .minecraft directory (shared libraries/assets)
  ipcMain.handle('get-mc-dir', () => getDefaultMcDir());

  // Get per-installation game dir (isolated mods/config/saves)
  ipcMain.handle('get-install-game-dir', (_, installationId) => {
    const dir = getInstallGameDir(installationId);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  });

  // Microsoft Auth
  ipcMain.handle('ms-login', async () => {
    const existing = readAuthStore();
    if (existing.accounts.length >= MAX_ACCOUNTS) {
      // Allow only if we'd just be updating an existing account (same uuid after login)
      // — we only know after login, so just return the friendly error up-front.
      return { error: 'Max ' + MAX_ACCOUNTS + ' accounts saved. Remove one first.' };
    }
    try {
      const auth = await microsoftLogin();
      _cloud.touch(500);
      return auth;
    } catch (e) {
      // Closing the login window with X: drop accounts that can't be used
      // anyway (session gone, no refresh path) instead of leaving them in
      // the list marked "expired".
      const removed = [];
      if (/cancel/i.test(e.message || '')) {
        try {
          const store = readAuthStore();
          const keep = [];
          for (const a of store.accounts) {
            if (a.type !== 'offline' && !canRefreshAccount(a)) removed.push(a.username); else keep.push(a);
          }
          if (removed.length) {
            store.accounts = keep;
            if (!keep.find(a => a.uuid === store.activeUuid)) store.activeUuid = keep[0]?.uuid || null;
            writeAuthStore(store);
            log('info', '[AUTH] login cancelled — removed expired account(s): ' + removed.join(', '));
          }
        } catch (_) {}
      }
      return { error: e.message, removed };
    }
  });

  ipcMain.handle('ms-logout', () => {
    // Legacy endpoint: remove the currently-active account only
    const store = readAuthStore();
    if (!store.activeUuid) { try { if (fs.existsSync(AUTH_FILE)) fs.unlinkSync(AUTH_FILE); } catch (_) {} return { success: true }; }
    store.accounts = store.accounts.filter(a => a.uuid !== store.activeUuid);
    store.activeUuid = store.accounts[0]?.uuid || null;
    writeAuthStore(store);
    return { success: true };
  });

  ipcMain.handle('import-launcher-accounts', () => {
    try { const r = importOfficialLauncherAccounts(); _cloud.touch(500); return { success: true, ...r }; } catch (e) { return { error: e.message }; }
  });
  ipcMain.handle('open-official-launcher', async () => {
    try { return await openOfficialLauncher(); } catch (e) { return { error: e.message }; }
  });

  ipcMain.handle('get-auth', async () => {
    try { importOfficialLauncherAccounts(); } catch (_) {}
    const auth = readAuth();
    if (!auth) return null;
    if (auth.type === 'offline') return auth;
    // Silent refresh when needed — null means the chain is truly dead
    // and the UI should treat the account as expired (re-login required).
    return await ensureFreshAuth(auth);
  });

  // Multi-account support. The "expired" badge here reflects whether
  // the account has a viable refresh path, NOT whether the current
  // accessToken is still inside its 24h window. That way an account
  // shows as launchable as long as we can silently refresh it.
  ipcMain.handle('get-account-faces', async () => {
    try { return await _accountFaces(); } catch (_) { return {}; }
  });

  ipcMain.handle('get-accounts', () => {
    try { importOfficialLauncherAccounts(); } catch (_) {}
    const store = readAuthStore();
    return {
      activeUuid: store.activeUuid,
      maxAccounts: MAX_ACCOUNTS,
      accounts: store.accounts.map(a => ({
        username: a.username,
        uuid: a.uuid,
        skinUrl: a.skinUrl || null,
        type: a.type || 'microsoft',
        expired: a.type === 'offline' ? false : !canRefreshAccount(a)
      }))
    };
  });

  ipcMain.handle('add-offline-account', (_, username) => {
    // Cracked accounts were removed in 1.87.16; the channel stays so an
    // old page asking for one gets an answer instead of hanging.
    return { error: 'Cracked accounts are no longer supported' };
  });

  ipcMain.handle('switch-account', (_, uuid) => {
    const store = readAuthStore();
    if (!store.accounts.find(a => a.uuid === uuid)) return { error: 'Account not found' };
    store.activeUuid = uuid;
    writeAuthStore(store);
    _cloud.touch(500);
    const active = store.accounts.find(a => a.uuid === uuid);
    return { success: true, active: { username: active.username, uuid: active.uuid, skinUrl: active.skinUrl || null } };
  });

  ipcMain.handle('remove-account', (_, uuid) => {
    const store = readAuthStore();
    store.accounts = store.accounts.filter(a => a.uuid !== uuid);
    if (store.activeUuid === uuid) store.activeUuid = store.accounts[0]?.uuid || null;
    writeAuthStore(store);
    return { success: true, activeUuid: store.activeUuid };
  });

  // Skin wardrobe (Info page, "Change my skin").
  {
    const wardrobe = makeWardrobe({
      dir: path.join(DATA_DIR, 'wardrobe'),
      installationsDir: INSTALLATIONS_DIR,
      getAuth: async () => { try { return await ensureFreshAuth(readAuth()); } catch (_) { return null; } },
      fetchImpl: (url, opts) => fetch(url, opts),
    });
    ipcMain.handle('wardrobe-list', () => wardrobe.list());
    ipcMain.handle('wardrobe-wear', async (_, id) => {
      const r = await wardrobe.wear(id);
      _skinTextureCache.clear(); // the worn skin just changed: look it up fresh
      return r;
    });
    ipcMain.handle('wardrobe-remove', (_, id) => wardrobe.remove(id));
    ipcMain.handle('wardrobe-edit', (_, id, change) => wardrobe.edit(id, change));
    ipcMain.handle('wardrobe-add-player', (_, name) => wardrobe.addPlayer(name));
    ipcMain.handle('wardrobe-add-file', async () => {
      const sel = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow() || mainWindow, {
        properties: ['openFile'], filters: [{ name: 'Skin PNG', extensions: ['png'] }],
      });
      if (sel.canceled || !sel.filePaths.length) return { canceled: true };
      return wardrobe.addFile(sel.filePaths[0]);
    });
  }

  ipcMain.handle('upload-skin', async (_, skinPath, variant) => {
    const auth = readAuth();
    if (!auth || !auth.accessToken) return { error: 'Not logged in' };
    try {
      const skinData = fs.readFileSync(skinPath);
      const boundary = '----IceyClient' + Date.now();
      const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="variant"\r\n\r\n${variant || 'classic'}\r\n`),
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="skin.png"\r\nContent-Type: image/png\r\n\r\n`),
        skinData,
        Buffer.from(`\r\n--${boundary}--\r\n`)
      ]);
      const result = await new Promise((resolve, reject) => {
        const req = https.request({
          hostname: 'api.minecraftservices.com', path: '/minecraft/profile/skins', method: 'POST',
          headers: { 'Authorization': 'Bearer ' + auth.accessToken, 'Content-Type': 'multipart/form-data; boundary=' + boundary, 'Content-Length': body.length }
        }, (res) => {
          let data = '';
          res.on('data', c => data += c);
          res.on('end', () => {
            if (res.statusCode >= 200 && res.statusCode < 300) resolve({ success: true });
            else resolve({ error: 'Upload failed (HTTP ' + res.statusCode + ')' });
          });
        });
        req.on('error', e => reject(e));
        req.write(body);
        req.end();
      });
      return result;
    } catch (e) {
      return { error: e.message };
    }
  });

  ipcMain.handle('upload-skin-from-url', async (_, skinUsername, variant) => {
    const auth = readAuth();
    if (!auth || !auth.accessToken) return { error: 'Not logged in' };
    try {
      // Step 1: Get UUID from Mojang
      const profileData = await new Promise((resolve, reject) => {
        https.get(`https://api.mojang.com/users/profiles/minecraft/${skinUsername}`, (res) => {
          let data = '';
          res.on('data', c => data += c);
          res.on('end', () => {
            if (res.statusCode !== 200) { reject(new Error('Player not found')); return; }
            try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
          });
        }).on('error', reject);
      });

      // Step 2: Get session profile with skin texture URL
      const sessionData = await new Promise((resolve, reject) => {
        https.get(`https://sessionserver.mojang.com/session/minecraft/profile/${profileData.id}`, (res) => {
          let data = '';
          res.on('data', c => data += c);
          res.on('end', () => {
            if (res.statusCode !== 200) { reject(new Error('Could not fetch profile')); return; }
            try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
          });
        }).on('error', reject);
      });

      // Step 3: Decode texture URL from base64 property
      const texProp = sessionData.properties?.find(p => p.name === 'textures');
      if (!texProp) return { error: 'No skin found for this player' };
      const textures = JSON.parse(Buffer.from(texProp.value, 'base64').toString());
      const skinUrl = textures.textures?.SKIN?.url;
      if (!skinUrl) return { error: 'No skin found for this player' };

      // Step 4: Use Mojang API to set skin by URL (simpler, no file upload needed)
      const payload = JSON.stringify({ variant: variant || 'classic', url: skinUrl });
      const result = await new Promise((resolve, reject) => {
        const req = https.request({
          hostname: 'api.minecraftservices.com', path: '/minecraft/profile/skins', method: 'POST',
          headers: {
            'Authorization': 'Bearer ' + auth.accessToken,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload)
          }
        }, (res) => {
          let data = '';
          res.on('data', c => data += c);
          res.on('end', () => {
            log('info', 'Skin change response: HTTP ' + res.statusCode + ' ' + data);
            if (res.statusCode >= 200 && res.statusCode < 300) resolve({ success: true });
            else resolve({ error: 'Skin change failed (HTTP ' + res.statusCode + '): ' + data });
          });
        });
        req.on('error', e => reject(e));
        req.write(payload);
        req.end();
      });
      return result;
    } catch (e) {
      log('error', 'Skin change error: ' + e.message);
      return { error: e.message };
    }
  });

  ipcMain.handle('get-mc-profile', async () => {
    const auth = readAuth();
    if (!auth || !auth.accessToken) return null;
    try {
      return await httpGet('https://api.minecraftservices.com/minecraft/profile', { Authorization: 'Bearer ' + auth.accessToken });
    } catch (_) { return null; }
  });

  // Info page — download a player's 64x64 raw skin PNG via Save dialog.
  // Uses Mojang's session profile endpoint to resolve the texture URL,
  // then streams the PNG to the user's chosen path.
  ipcMain.handle('download-skin-png', async (_, username) => {
    try {
      const name = String(username || '').trim();
      if (!name) return { error: 'No username' };
      // 1) Resolve UUID
      const profileResp = await httpGet('https://api.mojang.com/users/profiles/minecraft/' + encodeURIComponent(name));
      const uuid = profileResp && profileResp.id;
      if (!uuid) return { error: 'No Minecraft account found for ' + name };
      // 2) Get session profile (contains textures payload)
      const sessProfile = await httpGet('https://sessionserver.mojang.com/session/minecraft/profile/' + uuid);
      const propValue = sessProfile?.properties?.find(p => p.name === 'textures')?.value;
      if (!propValue) return { error: 'No texture data for ' + name };
      const textures = JSON.parse(Buffer.from(propValue, 'base64').toString('utf8'));
      const skinUrl = textures?.textures?.SKIN?.url;
      if (!skinUrl) return { error: 'No skin URL for ' + name };
      // 3) Save dialog
      const win = BrowserWindow.getFocusedWindow() || mainWindow;
      const sel = await dialog.showSaveDialog(win, {
        title: 'Save ' + name + " skin as 64x64 PNG",
        defaultPath: name + '.png',
        filters: [{ name: 'PNG image', extensions: ['png'] }]
      });
      if (sel.canceled || !sel.filePath) return { canceled: true };
      // 4) Download PNG
      await new Promise((resolve, reject) => {
        const proto = skinUrl.startsWith('https') ? https : http;
        proto.get(skinUrl, { headers: { 'User-Agent': 'IceyClient/1.0' } }, (res) => {
          if (res.statusCode !== 200) { reject(new Error('HTTP ' + res.statusCode)); return; }
          const out = fs.createWriteStream(sel.filePath);
          res.pipe(out);
          out.on('finish', () => out.close(resolve));
          out.on('error', reject);
        }).on('error', reject);
      });
      return { success: true, savedTo: sel.filePath };
    } catch (e) {
      log('warn', 'download-skin-png failed: ' + e.message);
      return { error: e.message };
    }
  });

  // Info page — install a user-uploaded cape PNG.
  //
  // The launcher uses per-installation game dirs (each install
  // launches with --gameDir ~/.iceyclient/installations/<id>/game),
  // NOT the global ~/.minecraft. Writing only to the global
  // .minecraft/assets/skins would put the file in a folder MC isn't
  // even reading from when launching through Icey Client.
  //
  // Strategy: write the cape to a known iceymod-conventional path
  // under EVERY installation's game dir:
  //     <gameDir>/config/iceyclient/cape.png
  // The (upcoming) iceymod mixin reads from this path and injects it
  // as the local player's cape texture client-side. Writing to all
  // installs means whichever one the user launches, the cape is
  // already there — no per-install selector UI needed.
  //
  // Also still drops a copy in the global .minecraft/assets/skins/
  // for users who launch through the vanilla launcher and want to
  // try the "rename to a vanilla cache hash" trick manually.
  ipcMain.handle('install-custom-cape', async (_, bytes, originalName) => {
    try {
      if (!bytes || !bytes.length) return { error: 'Empty file' };
      const buf = Buffer.from(bytes);

      // Sanitize filename — strip path separators, force .png ext.
      let safe = String(originalName || 'iceyclient-cape.png')
                   .replace(/[\\/]/g, '_')
                   .replace(/[^A-Za-z0-9._-]/g, '_');
      if (!/\.png$/i.test(safe)) safe = safe.replace(/\.[^.]*$/, '') + '.png';

      const installs = readInstallations();
      const written = [];

      // 1) Per-installation iceymod cape path (the one that will
      //    actually drive the in-game render via the mixin).
      for (const inst of installs) {
        try {
          const capeDir = path.join(INSTALLATIONS_DIR, inst.id, 'game', 'config', 'iceyclient');
          fs.mkdirSync(capeDir, { recursive: true });
          const dest = path.join(capeDir, 'cape.png');
          fs.writeFileSync(dest, buf);
          // Also keep the user's original-named copy alongside in case
          // they want multiple cape options.
          if (safe !== 'cape.png') {
            try { fs.writeFileSync(path.join(capeDir, safe), buf); } catch (_) {}
          }
          written.push(dest);
        } catch (e) {
          log('warn', 'cape install for installation ' + inst.id + ' failed: ' + e.message);
        }
      }

      // 2) Global .minecraft/assets/skins/ — manual-rename escape
      //    hatch for users who know the cape-hash trick.
      try {
        const skinsDir = path.join(getDefaultMcDir(), 'assets', 'skins');
        fs.mkdirSync(skinsDir, { recursive: true });
        const dest = path.join(skinsDir, safe);
        fs.writeFileSync(dest, buf);
        written.push(dest);
      } catch (e) {
        log('warn', 'cape install to global .minecraft failed: ' + e.message);
      }

      if (written.length === 0) return { error: 'No installations to write to' };

      // Fire-and-forget upload to the Icey network so other Icey
      // Client players can see this cape. Use the currently
      // signed-in account's UUID — if no auth, skip.
      try {
        const auth = readAuth();
        if (auth && auth.uuid) {
          uploadCapeToNetwork(auth.uuid, buf);
        }
      } catch (_) {}

      return {
        success: true,
        savedTo: written[0],
        installCount: installs.length,
        copies: written.length
      };
    } catch (e) {
      log('warn', 'install-custom-cape failed: ' + e.message);
      return { error: e.message };
    }
  });

  // Info page — open the per-installation cape folder so the user
  // can see / rename their cape PNG. Prefers the active installation;
  // falls back to the first one.
  // Cosmetics page: what the player wears ({ cape, hat, pet }, ids or
  // null). Written to every installation as
  //     <gameDir>/config/iceyclient/cosmetics.json
  // where the mod reads it. capePng is the cape picture when the cape
  // changed (bytes), null when it was taken off, undefined when it did
  // not change; a cape goes to the same cape.png as before.
  ipcMain.handle('set-cosmetics', async (_, wear, capePng) => {
    try {
      const capeBuf = Array.isArray(capePng) && capePng.length ? Buffer.from(capePng) : null;
      return _applyCosmetics(wear, capeBuf, capePng !== undefined);
    } catch (e) {
      log('warn', 'set-cosmetics failed: ' + e.message);
      return { error: e.message };
    }
  });

  // Cosmetics page: the emotes on the player's wheel (eight ids or null).
  ipcMain.handle('set-emotes', (_, em) => { _emotesAt = Date.now(); _writeEmotes(em || {}); return { success: true }; });

  // What a friend wears: { hat, pet, cape, capeUrl } or null.
  ipcMain.handle('get-cosmetics-of', async (_, uuid) => {
    try {
      if (!/^[0-9a-f-]{32,36}$/i.test(String(uuid))) return null;
      const res = await fetch(`${ICEY_NETWORK_BASE_URL}/cosmetics?uuids=${uuid}`);
      if (!res.ok) return null;
      const w = Object.values((await res.json()).cosmetics || {})[0] || null;
      if (w && w.cape === 'custom') {
        const c = await fetch(`${ICEY_NETWORK_BASE_URL}/capes/${uuid}`);
        if (c.ok) w.capeUrl = 'data:image/png;base64,' + Buffer.from(await c.arrayBuffer()).toString('base64');
      }
      return w;
    } catch (_) { return null; }
  });

  ipcMain.handle('open-cape-folder', () => {
    try {
      const installs = readInstallations();
      if (!installs.length) return { error: 'No installations' };
      const target = installs.find(i => i.selected) || installs[0];
      const capeDir = path.join(INSTALLATIONS_DIR, target.id, 'game', 'config', 'iceyclient');
      try { fs.mkdirSync(capeDir, { recursive: true }); } catch (_) {}
      shell.openPath(capeDir);
      return { success: true, path: capeDir };
    } catch (e) {
      return { error: e.message };
    }
  });

  // Info page — proxy mcsrvstat.us so renderer can query any IP for
  // live player count + icon without CORS / fetch trouble. Returns
  // the parsed JSON, an error, or null on network failure.
  ipcMain.handle('query-server-status', async (_, address) => {
    const ip = String(address || '').trim();
    if (!ip) return { error: 'Empty IP' };
    try {
      const data = await new Promise((resolve, reject) => {
        https.get('https://api.mcsrvstat.us/3/' + encodeURIComponent(ip), {
          headers: { 'User-Agent': 'IceyClient/1.0' }
        }, (res) => {
          let body = '';
          res.on('data', c => body += c);
          res.on('end', () => { try { resolve(JSON.parse(body)); } catch (e) { reject(e); } });
        }).on('error', reject);
      });
      return data;
    } catch (e) {
      return { error: e.message };
    }
  });

  // Download libraries into real .minecraft/libraries from version JSON URL
  ipcMain.handle('download-mc-libraries', async (_, versionJsonUrl) => {
    const mcDir = getDefaultMcDir();
    const libDir = path.join(mcDir, 'libraries');

    try {
      const jsonData = await new Promise((resolve, reject) => {
        const proto = versionJsonUrl.startsWith('https') ? https : http;
        proto.get(versionJsonUrl, { headers: { 'User-Agent': 'IceyClient/1.0.0' } }, (res) => {
          let data = '';
          res.on('data', (chunk) => data += chunk);
          res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
          res.on('error', reject);
        }).on('error', reject);
      });

      if (!jsonData.libraries) return { error: 'No libraries in version JSON' };

      const total = jsonData.libraries.length;
      let completed = 0;

      for (const lib of jsonData.libraries) {
        if (lib.rules) {
          let allowed = false;
          for (const rule of lib.rules) {
            if (rule.action === 'allow') {
              if (!rule.os) allowed = true;
              else if (rule.os.name === 'windows' && process.platform === 'win32') allowed = true;
              else if (rule.os.name === 'osx' && process.platform === 'darwin') allowed = true;
              else if (rule.os.name === 'linux' && process.platform === 'linux') allowed = true;
            }
            if (rule.action === 'disallow') {
              if (rule.os?.name === 'windows' && process.platform === 'win32') allowed = false;
              if (rule.os?.name === 'osx' && process.platform === 'darwin') allowed = false;
              if (rule.os?.name === 'linux' && process.platform === 'linux') allowed = false;
            }
          }
          if (!allowed) { completed++; continue; }
        }

        const artifact = lib.downloads?.artifact;
        if (artifact?.url && artifact?.path) {
          const destPath = path.join(libDir, artifact.path);
          if (!fs.existsSync(destPath)) {
            try { await downloadFile(artifact.url, destPath); } catch (e) {
              log('warn', 'Lib download failed: ' + (lib.name || '') + ' - ' + e.message);
            }
          }
        }

        completed++;
        if (mainWindow) {
          broadcast('mc-event', { type: 'lib-progress', completed, total });
        }
      }

      return { success: true, total, completed };
    } catch (e) {
      return { error: e.message };
    }
  });
});

// ── The fast graphics card, on a laptop that has two ──────────────────
// A Windows laptop with built-in graphics next to an NVIDIA or AMD card
// decides per program which one draws it, and for a Java that did not
// come with the official launcher it usually picks the slow, built-in
// one: Minecraft then runs at a third of the frame rate the machine can
// do. Windows keeps that choice per program under "Graphics settings";
// this writes "High performance" there for the Java that starts the game.
// A choice the player made there themselves is left alone.
const _gpuPrefDone = new Set();
function _preferFastGpu(javaPath) {
  if (process.platform !== 'win32') return;
  try {
    if (!javaPath || !path.isAbsolute(javaPath)) return;
    const dir = path.dirname(javaPath);
    const key = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences';
    for (const exe of ['javaw.exe', 'java.exe']) {
      const full = path.join(dir, exe);
      if (_gpuPrefDone.has(full) || !fs.existsSync(full)) continue;
      _gpuPrefDone.add(full);
      let has = false;
      try { execFileSync('reg', ['query', key, '/v', full], { stdio: 'ignore', windowsHide: true, timeout: 4000 }); has = true; } catch (_) {}
      if (has) continue;
      execFileSync('reg', ['add', key, '/v', full, '/t', 'REG_SZ', '/d', 'GpuPreference=2;', '/f'], { stdio: 'ignore', windowsHide: true, timeout: 4000 });
      log('info', '[LAUNCH] Graphics preference set to high performance for ' + full);
    }
  } catch (e) {
    log('warn', '[LAUNCH] graphics preference: ' + e.message);
  }
}

// ── In-app update ──────────────────────────────────────────────────────
// A new version used to mean going to the website and installing by hand.
// Now the launcher downloads the installer of the newest release in the
// background, checks it against the checksum GitHub publishes for it, and
// swaps itself: on Windows by running the installer silently, on macOS by
// copying the app out of the disk image over this one once it has quit.
// "Restart to update" does it at once; otherwise it happens when the
// launcher is quit, so the next start is the new version. Linux (an .rpm
// needs the system password) and an app that cannot write to its own
// folder keep the old way: a note with the version number.
const UPDATE_REPO = 'FoxFlame27/iceyclient';
const _update = { state: 'idle', latest: null, percent: 0, file: null, error: null, installing: false, startup: true, blocking: false, skipped: false };

function _updatePublic() {
  return { state: _update.state, latest: _update.latest, percent: _update.percent, error: _update.error, current: app.getVersion(), blocking: !!_update.blocking };
}
// An update found when the launcher is opened goes in right away: the
// window shows "Updating Icey Client" with a bar, and the launcher starts
// again as the new version by itself. Not twice for one version (a swap
// that failed would otherwise restart the launcher for ever; the update
// then waits for the next quit as before), and never while a game runs.
const _UPDATE_ATTEMPT = path.join(DATA_DIR, 'update-attempt.json');
function _updateMayForce(latest) {
  if (_update.skipped) return false;
  if (typeof mcProcesses !== 'undefined' && mcProcesses.size > 0) return false;
  const a = _readJsonSafe(_UPDATE_ATTEMPT);
  if (a && String(a.version) === String(latest) && Date.now() - Number(a.at || 0) < 12 * 3600 * 1000) return false;
  return true;
}
function _updateSet(patch) {
  Object.assign(_update, patch);
  broadcast('update-state', _updatePublic());
}
function _updateNewer(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  }
  return false;
}
// The app this process runs from, when it is one this process may replace.
function _updateTarget() {
  if (!app.isPackaged) return null;
  if (process.platform === 'win32') return { kind: 'win' };
  if (process.platform !== 'darwin') return null;
  const bundle = path.resolve(process.execPath, '..', '..', '..');
  if (!/\.app$/.test(bundle)) return null;
  // Started from the disk image, or from the random folder macOS runs a
  // quarantined app in: there is nothing lasting to replace.
  if (bundle.startsWith('/Volumes/') || bundle.includes('/AppTranslocation/')) return null;
  try { fs.accessSync(bundle, fs.constants.W_OK); fs.accessSync(path.dirname(bundle), fs.constants.W_OK); } catch (_) { return null; }
  return { kind: 'mac', bundle };
}
function _updateAsset(release) {
  let want = null;
  if (process.platform === 'win32') want = /^Icey\.Client\.Setup\.exe$/i;
  else if (process.platform === 'darwin') {
    const arm = process.arch === 'arm64' || app.runningUnderARM64Translation;
    want = arm ? /^Icey\.Client-arm64\.dmg$/i : /^Icey\.Client-x64\.dmg$/i;
  }
  if (!want) return null;
  const a = (release.assets || []).find(x => want.test(x.name || ''));
  if (!a || !a.size || !String(a.browser_download_url || '').startsWith('https://github.com/' + UPDATE_REPO + '/releases/download/')) return null;
  const m = /^sha256:([0-9a-f]{64})$/i.exec(a.digest || '');
  return { name: a.name, url: a.browser_download_url, size: a.size, sha256: m ? m[1].toLowerCase() : null };
}
function _updateSha256(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('data', d => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}
function _updateDownload(url, dest, size, onPercent) {
  return new Promise((resolve, reject) => {
    const part = dest + '.part';
    const go = (u, hops) => {
      if (hops > 6) return reject(new Error('Too many redirects'));
      const req = https.get(u, { headers: { 'User-Agent': 'IceyClient-Updater' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const next = new URL(res.headers.location, u).toString();
          if (!next.startsWith('https://')) return reject(new Error('Insecure redirect'));
          return go(next, hops + 1);
        }
        if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
        const out = fs.createWriteStream(part);
        let got = 0, last = -1;
        res.on('data', (c) => {
          got += c.length;
          const pct = Math.min(99, Math.floor(got / size * 100));
          if (pct !== last) { last = pct; onPercent(pct); }
        });
        res.pipe(out);
        out.on('finish', () => out.close(() => {
          if (got !== size) { try { fs.unlinkSync(part); } catch (_) {} return reject(new Error('Download ended early')); }
          try { fs.renameSync(part, dest); resolve(dest); } catch (e) { reject(e); }
        }));
        const fail = (e) => { try { out.destroy(); fs.unlinkSync(part); } catch (_) {} reject(e); };
        res.on('error', fail); out.on('error', fail);
      });
      req.on('error', reject);
      req.setTimeout(30000, () => req.destroy(new Error('timeout')));
    };
    go(url, 0);
  });
}
let _updateBusy = false;
async function _updateRun() {
  if (_updateBusy || _update.installing || _update.state === 'ready') return;
  // The Microsoft Store version is updated by the Store: its folder is read-only
  // and running our own installer would put a second copy next to it.
  if (process.windowsStore) return;
  _updateBusy = true;
  try {
    _updateAdoptSetup();          // before the folder with the note and the installer is cleared below
    const release = await _fetchJson('https://api.github.com/repos/' + UPDATE_REPO + '/releases/latest');
    const latest = String((release && release.tag_name) || '').replace(/^v/, '');
    const dir = path.join(DATA_DIR, 'updates');
    if (!latest || !_updateNewer(latest, app.getVersion())) {
      // Up to date: the installer that got us here is not needed any more.
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
      try { fs.unlinkSync(_UPDATE_ATTEMPT); } catch (_) {}
      _updateSet({ state: 'none', latest: latest || null, blocking: false });
      return;
    }
    const target = _updateTarget();
    if (!target) { _updateSet({ state: app.isPackaged ? 'manual' : 'none', latest }); return; }
    const force = _update.startup && _updateMayForce(latest);
    // A release appears before its installers have finished uploading:
    // nothing to fetch yet, the next check finds it.
    const asset = _updateAsset(release);
    if (!asset) { _updateSet({ state: 'none', latest }); return; }
    const file = path.join(dir, latest, asset.name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // Older downloads make room for this one.
    for (const d of fs.readdirSync(dir)) if (d !== latest) { try { fs.rmSync(path.join(dir, d), { recursive: true, force: true }); } catch (_) {} }
    let have = false;
    try { have = fs.statSync(file).size === asset.size; } catch (_) {}
    if (!have) {
      _updateSet({ state: 'downloading', latest, percent: 0, error: null, blocking: force });
      log('info', '[UPDATE] downloading ' + asset.name + ' of v' + latest);
      await _updateDownload(asset.url, file, asset.size, (pct) => _updateSet({ percent: pct }));
    }
    if (asset.sha256) {
      const sum = await _updateSha256(file);
      if (sum !== asset.sha256) {
        try { fs.unlinkSync(file); } catch (_) {}
        throw new Error('the download does not match its checksum');
      }
    }
    log('info', '[UPDATE] v' + latest + ' is ready to install');
    const now = force && _updateMayForce(latest);
    _updateSet({ state: 'ready', latest, percent: 100, file, error: null, blocking: now });
    if (now) {
      _writeJsonSafe(_UPDATE_ATTEMPT, { version: latest, at: Date.now() });
      // A moment for the window to show that it is going in, then swap and start again.
      setTimeout(() => {
        let r = false;
        try { r = _updateMayForce('') ? _updateInstall(true) : false; } catch (e) { log('warn', '[UPDATE] ' + e.message); }
        if (r !== true) _updateSet({ blocking: false });
      }, 900);
    }
  } catch (e) {
    log('warn', '[UPDATE] ' + e.message);
    // Not shown as an error: the next check (in half an hour, or at the
    // next start) tries again.
    _updateSet({ state: 'idle', error: e.message, blocking: false });
  } finally {
    _updateBusy = false;
    _update.startup = false;
  }
}
const _UPDATE_MAC_SCRIPT = `#!/bin/sh
# Icey Client: swaps the app for the one inside a downloaded disk image.
# Arguments: pid of the running app, the .dmg, the .app to replace, 1 to start it again, log file.
PID="$1"; DMG="$2"; APP="$3"; RELAUNCH="$4"; LOG="$5"
exec >>"$LOG" 2>&1
echo "$(date) update from $DMG"
i=0
while kill -0 "$PID" 2>/dev/null && [ $i -lt 150 ]; do sleep 0.2; i=$((i+1)); done
MNT=$(mktemp -d /tmp/icey-update.XXXXXX)
# One update at a time: two of these at once took each other's copy away
# and left an empty app (9 December 2026).
LOCK="$APP.updating"
if ! mkdir "$LOCK" 2>/dev/null; then
  if [ -n "$(find "$LOCK" -maxdepth 0 -mmin +10 2>/dev/null)" ]; then rmdir "$LOCK" 2>/dev/null; mkdir "$LOCK" 2>/dev/null || exit 0
  else echo "$(date) another update is running, leaving it to that one"; exit 0; fi
fi
trap 'rmdir "$LOCK" 2>/dev/null' EXIT
NEW="$APP.new.$$"; OLD="$APP.old.$$"
rm -rf "$NEW" "$OLD" "$APP.new" "$APP.old"
if hdiutil attach "$DMG" -nobrowse -readonly -noautoopen -mountpoint "$MNT" >/dev/null; then
  SRC=$(ls -d "$MNT"/*.app 2>/dev/null | head -1)
  if [ -n "$SRC" ] && ditto "$SRC" "$NEW" && [ -f "$NEW/Contents/Info.plist" ] && [ -f "$NEW/Contents/Resources/app.asar" ] && [ -n "$(ls "$NEW/Contents/MacOS" 2>/dev/null)" ]; then
    xattr -dr com.apple.quarantine "$NEW" 2>/dev/null
    if pgrep -f "$APP/Contents/MacOS/" >/dev/null 2>&1; then
      # Started again while this was copying: taking the app away from
      # under it would break it. The next quit installs the update.
      echo "$(date) the app is running again, left for the next quit"
    elif mv "$APP" "$OLD" && mv "$NEW" "$APP"; then
      rm -rf "$OLD"; touch "$APP"; echo "$(date) swapped"
    else
      echo "$(date) swap failed"
      [ -d "$OLD" ] && [ ! -d "$APP" ] && mv "$OLD" "$APP"
    fi
  else
    echo "$(date) copy failed"
  fi
  rm -rf "$NEW"
  hdiutil detach "$MNT" -quiet || hdiutil detach "$MNT" -force -quiet
else
  echo "$(date) could not open the disk image"
fi
rmdir "$MNT" 2>/dev/null
[ "$RELAUNCH" = "1" ] && open "$APP"
exit 0
`;
// Identifies this copy of the app on disk, so Setup can be offered again
// after it has been installed anew: the version, plus the identity of the
// program file, which is new whenever the app is installed again (also the
// same version). Launching again leaves it alone.
function _installStamp() {
  let version = '0';
  try { version = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf-8')).version || '0'; } catch (_) {}
  // macOS runs an app that was never moved out of Downloads from a
  // throwaway location that changes per launch; go by version there.
  if (process.execPath.includes('/AppTranslocation/')) return version;
  try {
    const st = fs.statSync(process.execPath, { bigint: true });
    const when = process.platform === 'win32' ? st.birthtimeMs : process.platform === 'linux' ? st.ctimeMs : 0n;
    return `${version}:${st.ino}:${when}`;
  } catch (_) {
    return version;
  }
}

// Setup comes back after an install, which is right for someone who put
// the app on by hand. An update the launcher installed by itself is not
// that: the player set everything up already and only got a new version.
// So the updater leaves a note before it swaps the app, and the first
// start of that new version takes the note as "Setup is still done".
const _UPDATE_NOTE = path.join(DATA_DIR, 'updates', 'installed-by-app.json');
let _updateAdopted = false;
function _updateAdoptSetup() {
  if (_updateAdopted) return;
  _updateAdopted = true;
  try {
    const version = String(app.getVersion());
    const recent = (ms) => Date.now() - Number(ms || 0) < 3 * 24 * 3600 * 1000;
    const note = _readJsonSafe(_UPDATE_NOTE);
    let ours = !!note && String(note.version) === version && recent(note.at);
    // Versions before 1.87.32 left no note. Their updater kept the installer
    // it downloaded in updates/<version>: finding the one for the version
    // that is running now says the same thing.
    if (!ours) {
      try {
        const dir = path.join(DATA_DIR, 'updates', version);
        ours = fs.readdirSync(dir).some(f => /\.(dmg|exe)$/i.test(f) && recent(fs.statSync(path.join(dir, f)).mtimeMs));
      } catch (_) {}
    }
    if (ours) {
      const settings = readSettings();
      const stamp = _installStamp();
      if (settings.setupCompleted && settings.setupInstallStamp !== stamp) {
        settings.setupInstallStamp = stamp;
        writeSettings(settings);
        log('info', '[UPDATE] v' + version + ' was installed by the app: Setup stays done');
      }
    }
    if (note && (String(note.version) === version || !recent(note.at))) { try { fs.unlinkSync(_UPDATE_NOTE); } catch (_) {} }
  } catch (e) { log('warn', '[UPDATE] setup note: ' + e.message); }
}

// relaunch: true from the "Restart to update" button, false when the
// launcher is being quit anyway. Returns false when nothing was started.
function _updateInstall(relaunch) {
  if (_update.installing || _update.state !== 'ready' || !_update.file || !fs.existsSync(_update.file)) return false;
  // A game that is running keeps running, but the launcher that started
  // it must not vanish from under it while the player presses a button.
  if (relaunch && typeof mcProcesses !== 'undefined' && mcProcesses.size > 0) return { error: 'Close Minecraft first, then update' };
  const target = _updateTarget();
  if (!target) return false;
  try {
    // For the first start of the new version: this install is ours, do not offer Setup again.
    _writeJsonSafe(_UPDATE_NOTE, { version: String(_update.latest || '').replace(/^v/, ''), at: Date.now() });
    if (target.kind === 'win') {
      spawn(_update.file, relaunch ? ['--updated', '/S', '--force-run'] : ['--updated', '/S'], { detached: true, stdio: 'ignore' }).unref();
    } else {
      const script = path.join(DATA_DIR, 'updates', 'install.sh');
      fs.writeFileSync(script, _UPDATE_MAC_SCRIPT, { mode: 0o755 });
      spawn('/bin/sh', [script, String(process.pid), _update.file, target.bundle, relaunch ? '1' : '0', path.join(DATA_DIR, 'logs', 'update.log')],
        { detached: true, stdio: 'ignore' }).unref();
    }
  } catch (e) {
    log('warn', '[UPDATE] install: ' + e.message);
    return { error: e.message };
  }
  _update.installing = true;
  log('info', '[UPDATE] installing v' + _update.latest + (relaunch ? ' and restarting' : ' on quit'));
  if (relaunch) {
    _updateSet({ state: 'installing' });
    setTimeout(() => { app.isQuitting = true; app.quit(); }, 600);
  }
  return true;
}

app.on('before-quit', () => {
  app.isQuitting = true;
  // An update that is downloaded goes in now, so the next start is the new version.
  try { _updateInstall(false); } catch (_) {}
  // Friends see this player go offline at once, not a minute later.
  try { for (const token of _socialTokens.values()) fetch(SOCIAL_BASE + '/social/leave', { method: 'POST', headers: { authorization: 'Bearer ' + token } }).catch(() => {}); } catch (_) {}
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  // macOS can send this while the app is still starting (a click on the Dock
  // icon); the window is made by the start-up code then, not here.
  if (!app.isReady()) return;
  if (mainWindow) {
    mainWindow.show();
  } else if (!BrowserWindow.getAllWindows().some((w) => !w.isDestroyed())) {
    mainWindow = createWindow();
  }
});
