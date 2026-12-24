/**
 * Icey Client network — self-hosted Node.js server.
 *
 * Drop-in alternative to the Cloudflare Worker in ../backend. Same
 * endpoint surface, different runtime:
 *   PUT  /capes/:uuid           upload PNG (raw body, content-type image/png, <=512KB)
 *   GET  /capes/:uuid           fetch PNG, 404 if none
 *   DELETE /capes/:uuid         delete
 *   POST /presence/:uuid        heartbeat — recorded in-memory with 90s TTL
 *   GET  /presence?uuids=a,b,c  batch lookup -> { presence: { uuid: bool, ... } }
 *   POST /social/emote          what the signed-in player is doing ({ id } or { id: null })
 *   GET  /emotes?uuids=&since=  waits up to 25s for news of these players' emotes
 *
 * Storage:
 *   - Capes: filesystem under DATA_DIR/capes/<uuid>.png. Survives restarts.
 *   - Presence: in-memory Map. Resets on restart. Acceptable — the
 *     launcher heartbeats every 60s so the map repopulates within ~1min.
 *
 * Env:
 *   PORT      default 8787
 *   DATA_DIR  default ./data (relative to this file)
 *
 * Auth posture: open. Worst case from an open upload is a stranger's
 * cape getting overwritten, which is annoying not catastrophic.
 * Signed-token flow against Mojang sessions is a follow-up.
 */
const express = require('express');
const fs = require('fs');
const path = require('path');

const PORT = parseInt(process.env.PORT, 10) || 8787;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const CAPES_DIR = path.join(DATA_DIR, 'capes');
const PRESENCE_TTL_MS = 90_000;
const CAPE_MAX_BYTES = 512 * 1024;       // as much as the launcher takes for an own cape
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

fs.mkdirSync(CAPES_DIR, { recursive: true });

function normalizeUuid(s) {
  if (!s || typeof s !== 'string') return null;
  const stripped = s.replace(/-/g, '').toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(stripped)) return null;
  return `${stripped.slice(0, 8)}-${stripped.slice(8, 12)}-${stripped.slice(12, 16)}-${stripped.slice(16, 20)}-${stripped.slice(20)}`;
}

const presence = new Map(); // uuid -> lastPing ms
// The visitor's address. nginx hands it over in X-Real-IP, which is only
// believed when the request really comes from nginx on this machine.
function addressOf(req) {
  const peer = String(req.socket.remoteAddress || '');
  const ip = /^(::ffff:)?127\.|^::1$/.test(peer) ? String(req.headers['x-real-ip'] || peer) : peer;
  return ip.replace(/^::ffff:/, '');
}

const app = express();

// One-line request log so journalctl shows live traffic — every
// PUT /capes, POST /presence, GET /presence shows up as a tagged
// line we can grep / tail.
app.use((req, _res, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.originalUrl}`);
  next();
});

// CORS for the launcher (Electron renderer issues fetch from a
// file:// origin — without the wildcard the browser blocks the
// response even though Electron doesn't actually need it for IPC,
// but the mod uses Java HttpClient which is unaffected anyway).
app.use((req, res, next) => {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET, PUT, POST, DELETE, OPTIONS');
  res.setHeader('access-control-allow-headers', 'content-type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});

app.put('/capes/:uuid',
  express.raw({ type: 'image/png', limit: CAPE_MAX_BYTES + 1024 }),
  (req, res) => {
    const uuid = normalizeUuid(req.params.uuid);
    if (!uuid) return res.status(400).json({ error: 'bad uuid' });
    const buf = req.body;
    if (!buf || buf.length === 0) return res.status(400).json({ error: 'empty body' });
    if (buf.length > CAPE_MAX_BYTES) return res.status(413).json({ error: 'too large' });
    for (let i = 0; i < 8; i++) {
      if (buf[i] !== PNG_SIG[i]) return res.status(400).json({ error: 'not a PNG' });
    }
    fs.writeFileSync(path.join(CAPES_DIR, `${uuid}.png`), buf);
    res.json({ ok: true, uuid, size: buf.length });
  }
);

app.get('/capes/:uuid', (req, res) => {
  const uuid = normalizeUuid(req.params.uuid);
  if (!uuid) return res.status(400).json({ error: 'bad uuid' });
  const p = path.join(CAPES_DIR, `${uuid}.png`);
  if (!fs.existsSync(p)) return res.status(404).send('not found');
  res.setHeader('content-type', 'image/png');
  res.setHeader('cache-control', 'public, max-age=60');
  res.sendFile(p);
});

app.delete('/capes/:uuid', (req, res) => {
  const uuid = normalizeUuid(req.params.uuid);
  if (!uuid) return res.status(400).json({ error: 'bad uuid' });
  try { fs.unlinkSync(path.join(CAPES_DIR, `${uuid}.png`)); } catch (_) {}
  res.json({ ok: true, uuid });
});

app.post('/presence/:uuid', (req, res) => {
  const uuid = normalizeUuid(req.params.uuid);
  if (!uuid) return res.status(400).json({ error: 'bad uuid' });
  presence.set(uuid, Date.now());
  res.json({ ok: true, uuid, ttl: PRESENCE_TTL_MS / 1000 });
});

app.get('/presence', (req, res) => {
  const raw = String(req.query.uuids || '').split(',').slice(0, 200);
  const now = Date.now();
  const out = {};
  for (const r of raw) {
    const u = normalizeUuid(r);
    if (!u) continue;
    const ts = presence.get(u);
    out[u] = ts != null && (now - ts) < PRESENCE_TTL_MS;
  }
  res.json({ presence: out });
});

// Periodic cleanup so the presence Map can't grow unbounded.
setInterval(() => {
  const now = Date.now();
  for (const [uuid, ts] of presence) {
    if ((now - ts) > PRESENCE_TTL_MS) presence.delete(uuid);
  }
}, 60_000).unref();

// ── Downloads, counted per device ─────────────────────────────────
// The download buttons on iceymc.com point at /dl/<system>. Each request
// is passed straight on to the newest release file on GitHub; before that
// the device is noted, once. GitHub's own numbers count every download,
// so one person fetching fifty versions shows as fifty: here that person
// is one.
//
// A device is the visitor's address plus their browser, kept only as a
// salted hash (the address itself is never stored, and the salt never
// leaves this machine). Crawlers are passed on without being counted.
const crypto = require('crypto');
const DL_FILE = path.join(DATA_DIR, 'downloads.json');
const DL_SALT_FILE = path.join(DATA_DIR, 'downloads.salt');
const DL_TARGETS = {
  'win':       'Icey.Client.Setup.exe',
  'mac-arm':   'Icey.Client-arm64.dmg',
  'mac-intel': 'Icey.Client-x64.dmg',
  'linux':     'Icey.Client-aarch64.rpm',
};
const DL_RELEASE = 'https://github.com/FoxFlame27/iceyclient/releases/latest/download/';
const DL_BOTS = /bot|crawl|spider|slurp|preview|monitor|curl|wget|python|httpclient|headless|facebookexternalhit|whatsapp|discord|telegram|scan/i;

let dlSalt;
try { dlSalt = fs.readFileSync(DL_SALT_FILE, 'utf8'); }
catch (_) { dlSalt = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(DL_SALT_FILE, dlSalt, { mode: 0o600 }); }

// { since, devices: { <key>: { first, last, n, systems: [..] } }, alias: { <hash>: <key> } }
// A computer is recognised by a cookie the first download sets (kept as a
// hash), and as a fallback by its address and browser. Both point at the
// same entry through "alias", so a new address on the same computer, or a
// browser update, is not a new device.
let dl = { since: new Date().toISOString(), devices: {} };
let dlDirty = false;
try {
  const saved = JSON.parse(fs.readFileSync(DL_FILE, 'utf8'));
  if (saved && saved.devices) dl = saved;
} catch (_) { dlDirty = true; }      // first run: write the file, so "since" stays the same across restarts
function dlSave() {
  if (!dlDirty) return;
  dlDirty = false;
  try {
    fs.writeFileSync(DL_FILE + '.tmp', JSON.stringify(dl));
    fs.renameSync(DL_FILE + '.tmp', DL_FILE);
  } catch (e) { console.error('downloads.json not saved: ' + e.message); }
}
setInterval(dlSave, 15_000).unref();
process.on('SIGTERM', () => { dlSave(); if (typeof socialSave === 'function') socialSave(); process.exit(0); });
process.on('SIGINT', () => { dlSave(); if (typeof socialSave === 'function') socialSave(); process.exit(0); });

app.get('/dl/:system', (req, res) => {
  const file = DL_TARGETS[req.params.system];
  if (!file) return res.status(404).json({ error: 'unknown system' });
  const ua = String(req.headers['user-agent'] || '');
  // nginx hands the visitor's address over in X-Real-IP. That header is
  // only believed when the request really comes from nginx on this
  // machine: this port is also open to the outside (the launcher uses it),
  // and anyone could send a made-up address there to inflate the count.
  const peer = String(req.socket.remoteAddress || '');
  const fromNginx = /^(::ffff:)?127\.|^::1$/.test(peer);
  const ip = fromNginx ? String(req.headers['x-real-ip'] || peer) : peer;
  // Only a click on the site's own download button counts. Crawlers that
  // disguise themselves as a phone fetch these links directly, without the
  // page as referrer; and no phone installs a desktop launcher.
  const fromSite = /^https:\/\/(www\.)?iceymc\.com\//.test(String(req.headers['referer'] || ''));
  const phone = /iphone|ipad|ipod|android|mobile/i.test(ua);
  if (ua && ip && fromSite && !phone && !DL_BOTS.test(ua)) {
    const byAddress = crypto.createHash('sha256').update(dlSalt + '|' + ip + '|' + ua).digest('hex').slice(0, 32);
    const m = /(?:^|;\s*)icey_dl=([a-f0-9]{32})(?:;|$)/.exec(String(req.headers.cookie || ''));
    const cookie = m ? m[1] : crypto.randomBytes(16).toString('hex');
    if (!m) res.setHeader('set-cookie', 'icey_dl=' + cookie + '; Max-Age=315360000; Path=/dl; Secure; HttpOnly; SameSite=Lax');
    const byCookie = 'c' + crypto.createHash('sha256').update(dlSalt + '|cookie|' + cookie).digest('hex').slice(0, 31);
    if (!dl.alias) dl.alias = {};
    const known = (k) => (dl.alias[k] && dl.devices[dl.alias[k]]) ? dl.alias[k] : (dl.devices[k] ? k : null);
    const id = known(byCookie) || known(byAddress) || byCookie;
    dl.alias[byCookie] = id;
    dl.alias[byAddress] = id;
    const now = new Date().toISOString();
    const d = dl.devices[id] || (dl.devices[id] = { first: now, last: now, n: 0, systems: [] });
    d.last = now;
    d.n += 1;
    if (!d.systems.includes(req.params.system)) d.systems.push(req.params.system);
    // What the browser itself runs on, so the device can be counted under
    // its real system even when it fetches another system's build.
    if (!d.os) d.os = /windows/i.test(ua) ? 'win' : /macintosh|mac os x/i.test(ua) ? 'mac' : /linux|x11|cros/i.test(ua) ? 'linux' : '';
    // iceymc.com/?from=tiktok hands "tiktok" on with the download link:
    // the first source a device arrives with is the one that is kept.
    const from = String(req.query.from || '').toLowerCase();
    if (!d.from && /^[a-z0-9-]{1,24}$/.test(from)) d.from = from;
    dlDirty = true;
  }
  res.setHeader('cache-control', 'no-store');
  res.redirect(302, DL_RELEASE + file);
});

// Numbers only: how many different devices, in total and per system.
app.get('/dl-stats', (_req, res) => {
  const out = { since: dl.since, devices: 0, systems: { 'win': 0, 'mac-arm': 0, 'mac-intel': 0, 'linux': 0 }, sources: {}, leftOut: 0 };
  for (const d of Object.values(dl.devices)) {
    // Nobody installs on three systems: a "device" that fetched three or
    // four different builds is a crawler in a real browser, or someone
    // clicking through every button. It is left out.
    if (d.systems.length >= 3) { out.leftOut += 1; continue; }
    out.devices += 1;
    // One device, one system: its own (Windows and Linux browsers say so;
    // a Mac browser does not say which chip, so there the build decides),
    // else the first build it downloaded.
    const first = d.systems.find(x => x in out.systems);
    const sys = d.os === 'win' ? 'win' : d.os === 'linux' ? 'linux'
      : d.os === 'mac' ? (d.systems.find(x => x === 'mac-arm' || x === 'mac-intel') || 'mac-arm') : first;
    if (sys) out.systems[sys] += 1;
    const src = d.from || 'direct';
    out.sources[src] = (out.sources[src] || 0) + 1;
  }
  res.setHeader('cache-control', 'no-store');
  res.json(out);
});

// ── Using Icey Client right now ───────────────────────────────────
// Every open launcher says hello once a minute with a random id made up
// for that one run (nothing is kept between runs or written to disk).
// Launchers from before this existed are seen through the two older
// signals instead: the in-game heartbeat and the friends sync. A launcher
// that sends its account's uuid along is not counted a second time there.
const USING_TTL_MS = 50_000;         // the launcher says hello every 20 seconds
const SOCIAL_SEEN_MS = 80_000;        // older launchers: a background one syncs about once a minute
const USING_PER_ADDRESS = 4;
const using = new Map(); // id -> { at, uuid, ip }
function usingNow() {
  const now = Date.now();
  const covered = new Set();
  let n = 0;
  for (const [id, u] of using) {
    if (now - u.at > USING_TTL_MS) { using.delete(id); continue; }
    n += 1;
    if (u.uuid) covered.add(u.uuid);
  }
  const older = new Set();
  for (const [uuid, ts] of presence) if (now - ts < PRESENCE_TTL_MS && !covered.has(uuid)) older.add(uuid);
  for (const [uuid, o] of socialOnline) if (now - o.at < SOCIAL_SEEN_MS && !covered.has(uuid)) older.add(uuid);
  return n + older.size;
}
app.post('/using', express.json({ limit: '1kb' }), (req, res) => {
  const id = String((req.body && req.body.id) || '');
  if (!/^[a-f0-9]{32}$/.test(id)) return res.status(400).json({ error: 'bad id' });
  const ip = addressOf(req);
  const now = Date.now();
  if (!using.has(id)) {
    let same = 0;
    for (const u of using.values()) if (u.ip === ip && now - u.at <= USING_TTL_MS) same += 1;
    if (same >= USING_PER_ADDRESS) return res.status(429).json({ error: 'too many' });
  }
  using.set(id, { at: now, uuid: normalizeUuid((req.body && req.body.uuid) || ''), ip });
  res.json({ ok: true });
});
app.post('/using/leave', express.json({ limit: '1kb' }), (req, res) => {
  using.delete(String((req.body && req.body.id) || ''));
  res.json({ ok: true });
});
// The owner's pages (iceymc.com/feedback) sit behind a password. It is in
// data/who-password on this machine, never in the code. Wrong tries are
// limited per address and in total, because a short password could
// otherwise simply be tried out.
const WHO_PASSWORD_FILE = path.join(DATA_DIR, 'who-password');
const whoWrong = new Map(); // address -> times of wrong tries
let whoWrongAll = [];
// True when the request carries the owner's password; otherwise it has
// already been answered (wrong, locked, or no password set up).
function ownerOk(req, res) {
  res.setHeader('cache-control', 'no-store');
  let password = '';
  try { password = fs.readFileSync(WHO_PASSWORD_FILE, 'utf8').trim(); } catch (_) {}
  if (!password) { res.status(503).json({ error: 'not set up' }); return false; }
  const ip = addressOf(req);
  const now = Date.now();
  const mine = (whoWrong.get(ip) || []).filter(t => now - t < 15 * 60_000);
  whoWrongAll = whoWrongAll.filter(t => now - t < 3600_000);
  if (mine.length >= 5 || whoWrongAll.length >= 20) { res.status(429).json({ error: 'locked' }); return false; }
  const given = crypto.createHash('sha256').update(String((req.body && req.body.password) || '')).digest();
  const want = crypto.createHash('sha256').update(password).digest();
  if (!crypto.timingSafeEqual(given, want)) {
    mine.push(now); whoWrong.set(ip, mine); whoWrongAll.push(now);
    if (whoWrong.size > 2000) whoWrong.clear();
    res.status(401).json({ error: 'wrong' });
    return false;
  }
  return true;
}
app.get('/using', (_req, res) => {
  res.setHeader('cache-control', 'no-store');
  res.json({ now: usingNow() });
});

// ── Friends and messages ──────────────────────────────────────────
// Who is who: a player proves their Minecraft account the way a game
// server does. The launcher asks for a challenge, tells Mojang's session
// server "I am joining <challenge>" with its own access token (which
// never comes here), and this server asks Mojang whether that player
// really did. Then it hands out a token of its own for the calls below.
//
// Friends are mutual: one asks, the other accepts. Only friends see each
// other online and can write to each other. Everything is kept in one
// JSON file; messages are capped per pair.
const SOCIAL_FILE = path.join(DATA_DIR, 'social.json');
const SOCIAL_ONLINE_MS = 60_000;
const SOCIAL_MAX_TEXT = 500;
const SOCIAL_KEEP_PER_PAIR = 300;

let social = { nextId: 1, users: {}, friends: {}, requests: {}, messages: {}, unread: {}, tokens: {} };
try {
  const saved = JSON.parse(fs.readFileSync(SOCIAL_FILE, 'utf8'));
  if (saved && saved.users) social = Object.assign(social, saved);
} catch (_) {}
let socialDirty = false;
function socialSave() {
  if (!socialDirty) return;
  socialDirty = false;
  try {
    fs.writeFileSync(SOCIAL_FILE + '.tmp', JSON.stringify(social), { mode: 0o600 });
    fs.renameSync(SOCIAL_FILE + '.tmp', SOCIAL_FILE);
  } catch (e) { console.error('social.json not saved: ' + e.message); }
}
setInterval(socialSave, 10_000).unref();

const socialOnline = new Map();      // uuid -> { at, inGame }
const socialChallenges = new Map();  // serverId -> created ms
const socialSendTimes = new Map();   // uuid -> [ms, ...] for the rate limit

const sha = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
const pairKey = (a, b) => (a < b ? a + ':' + b : b + ':' + a);
const listOf = (obj, key) => obj[key] || (obj[key] = []);
const areFriends = (a, b) => (social.friends[a] || []).includes(b);
const nameOf = (uuid) => (social.users[uuid] && social.users[uuid].name) || 'Player';
const isOnline = (uuid) => { const o = socialOnline.get(uuid); return !!o && Date.now() - o.at < SOCIAL_ONLINE_MS; };
function socialIssueToken(uuid, name) {
  const token = crypto.randomBytes(32).toString('hex');
  social.tokens[sha(token)] = { uuid, at: Date.now() };
  social.users[uuid] = Object.assign(social.users[uuid] || {}, { name, lastSeen: Date.now() });
  // One player, a handful of devices: drop that player's oldest tokens.
  const mine = Object.entries(social.tokens).filter(([, t]) => t.uuid === uuid).sort((x, y) => y[1].at - x[1].at);
  for (const [h] of mine.slice(5)) delete social.tokens[h];
  socialDirty = true;
  return token;
}

const socialJson = express.json({ limit: '8kb' });

// No swearing or slurs in messages. Words are compared after undoing the
// usual disguises (f*ck, sh1t, fuuuck, f u c k); a word counts when it is
// one of these or starts with one, so "class" or "Scunthorpe" pass.
const SOCIAL_RUDE = ['fuck', 'fuk', 'fck', 'phuck', 'motherfuck', 'shit', 'sht', 'bullshit', 'bitch', 'biatch', 'cunt', 'dick', 'cock',
  'pussy', 'asshole', 'arsehole', 'bastard', 'slut', 'whore', 'wanker', 'twat', 'prick', 'jerkoff', 'dumbass', 'jackass', 'dipshit',
  'nigg', 'nigga', 'faggot', 'fag', 'retard', 'tranny', 'kike', 'spic', 'chink', 'kys', 'stfu', 'porn', 'penis', 'vagina', 'boob',
  'scheiss', 'scheis', 'arschloch', 'fotze', 'hurensohn', 'hure', 'wichser', 'schlampe', 'missgeburt', 'spast', 'fick', 'schwuchtel',
  'puta', 'puto', 'mierda', 'pendejo', 'cabron', 'merde', 'putain', 'salope', 'connard', 'kurwa', 'blyat', 'suka', 'cyka', 'pizda'];
const SOCIAL_RUDE_EXACT = new Set(['ass', 'arse', 'cum', 'hoe', 'tit', 'tits', 'wtf', 'af', 'pissoff', 'sex', 'nazi', 'hitler', 'rape', 'anal']);
const SOCIAL_FINE = new Set(['dickens', 'cockpit', 'cocktail', 'cockatoo', 'cockroach', 'shitake', 'shiitake', 'spice', 'spicy', 'fickle', 'putative', 'boobytrap']);
function socialIsRude(text) {
  const plain = String(text).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss').replace(/[@4]/g, 'a').replace(/[3€]/g, 'e').replace(/[1!|]/g, 'i').replace(/0/g, 'o').replace(/[5$]/g, 's').replace(/7/g, 't')
    .replace(/[*#_~^.\-]+(?=[a-z])/g, (m, i, all) => (i > 0 && /[a-z]/.test(all[i - 1]) ? '' : ' '));
  const words = plain.split(/[^a-z]+/).filter(Boolean);
  // "f u c k": single letters in a row are one word
  const joined = [];
  let run = '';
  for (const w of words) {
    if (w.length === 1) { run += w; continue; }
    if (run) { joined.push(run); run = ''; }
    joined.push(w);
  }
  if (run) joined.push(run);
  for (const raw of joined) {
    for (const w of new Set([raw, raw.replace(/(.)\1+/g, '$1'), raw.replace(/(.)\1{2,}/g, '$1$1')])) {
      if (SOCIAL_FINE.has(w)) continue;
      if (SOCIAL_RUDE_EXACT.has(w)) return true;
      if (SOCIAL_RUDE.some(b => w.startsWith(b) || (b.length >= 5 && w.includes(b)))) return true;
    }
  }
  return false;
}

app.post('/social/auth/challenge', (_req, res) => {
  const now = Date.now();
  for (const [id, at] of socialChallenges) if (now - at > 120_000) socialChallenges.delete(id);
  if (socialChallenges.size > 5000) return res.status(503).json({ error: 'busy' });
  const serverId = crypto.randomBytes(15).toString('hex');
  socialChallenges.set(serverId, now);
  res.json({ serverId });
});

app.post('/social/auth/verify', socialJson, async (req, res) => {
  try {
    const username = String((req.body && req.body.username) || '');
    const serverId = String((req.body && req.body.serverId) || '');
    if (!/^[A-Za-z0-9_]{1,16}$/.test(username) || !socialChallenges.has(serverId)) return res.status(400).json({ error: 'bad request' });
    socialChallenges.delete(serverId);
    const r = await fetch('https://sessionserver.mojang.com/session/minecraft/hasJoined?username=' + encodeURIComponent(username) + '&serverId=' + serverId);
    if (r.status !== 200) return res.status(403).json({ error: 'not verified' });
    const profile = await r.json();
    const uuid = normalizeUuid(profile && profile.id);
    if (!uuid) return res.status(403).json({ error: 'not verified' });
    res.json({ token: socialIssueToken(uuid, profile.name || username), uuid, name: profile.name || username });
  } catch (e) {
    res.status(502).json({ error: 'verification unavailable' });
  }
});

// For testing on a spare port only: never set SOCIAL_TEST on the real service.
if (process.env.SOCIAL_TEST === '1') {
  app.post('/social/auth/test', socialJson, (req, res) => {
    const uuid = normalizeUuid(req.body && req.body.uuid);
    if (!uuid) return res.status(400).json({ error: 'bad uuid' });
    res.json({ token: socialIssueToken(uuid, String(req.body.name || 'Tester')), uuid });
  });
}

function socialAuth(req, res, next) {
  const m = /^Bearer ([0-9a-f]{64})$/.exec(String(req.headers.authorization || ''));
  const t = m && social.tokens[sha(m[1])];
  if (!t) return res.status(401).json({ error: 'sign in again' });
  req.me = t.uuid;
  next();
}

// ── Cosmetics ── what each player wears: { hat, wings, pet, cape }, ids of the
// launcher's own list or null. Set with the friends sign-in, so nobody can
// dress someone else; readable by every Icey Client, which draws them.
const COSMETICS_FILE = path.join(DATA_DIR, 'cosmetics.json');
let cosmetics = {};
try { cosmetics = JSON.parse(fs.readFileSync(COSMETICS_FILE, 'utf8')) || {}; } catch (_) {}
let cosmeticsTimer = null;
function saveCosmetics() {
  if (cosmeticsTimer) return;
  cosmeticsTimer = setTimeout(() => {
    cosmeticsTimer = null;
    try { fs.writeFileSync(COSMETICS_FILE + '.tmp', JSON.stringify(cosmetics)); fs.renameSync(COSMETICS_FILE + '.tmp', COSMETICS_FILE); }
    catch (e) { console.error('cosmetics not saved:', e.message); }
  }, 2000);
}
app.post('/social/cosmetics', socialJson, socialAuth, (req, res) => {
  const b = req.body || {}, one = (v) => (typeof v === 'string' && /^[a-z0-9_]{1,40}$/.test(v) ? v : null);
  const wear = { hat: one(b.hat), wings: one(b.wings), pet: one(b.pet), cape: one(b.cape), capeAt: Date.now() };
  if (wear.cape) wear.wings = null;        // both sit on the back
  const before = cosmetics[req.me];
  if (before && before.cape === wear.cape && !b.capeChanged) wear.capeAt = before.capeAt;
  if (wear.hat || wear.wings || wear.pet || wear.cape) cosmetics[req.me] = wear; else delete cosmetics[req.me];
  if (!wear.cape && b.capeChanged) { try { fs.unlinkSync(path.join(CAPES_DIR, `${req.me}.png`)); } catch (_) {} }
  saveCosmetics();
  res.json({ ok: true });
});
app.get('/cosmetics', (req, res) => {
  const out = {};
  for (const r of String(req.query.uuids || '').split(',').slice(0, 120)) { const u = normalizeUuid(r); if (u && cosmetics[u]) out[u] = cosmetics[u]; }
  res.setHeader('cache-control', 'no-store');
  res.json({ cosmetics: out });
});

// ── Emotes ── what a player is doing right now, in memory only: { id, at, seq }.
// seq only ever grows (also over a restart), so a game can ask for what is
// new. Games of players nearby wait here until something happens, which
// shows an emote at once without asking every second.
const EMOTE_HOLD_MS = 25_000, EMOTE_KEEP_MS = 10 * 60_000, EMOTE_MAX_WAITING = 4000;
const emotes = new Map();
const emoteWaiting = new Set();
let emoteSeq = Date.now();
function emoteNews(uuids, since) {
  const out = {}, now = Date.now();
  let any = false;
  for (const u of uuids) {
    const e = emotes.get(u);
    if (!e || e.seq <= since || (!e.id && !since)) continue;
    out[u] = { id: e.id, ago: now - e.at, seq: e.seq };
    any = true;
  }
  return any ? out : null;
}
app.post('/social/emote', socialJson, socialAuth, (req, res) => {
  const id = req.body && req.body.id;
  if (id != null && !(typeof id === 'string' && /^[a-z0-9_]{1,40}$/.test(id))) return res.status(400).json({ error: 'bad emote' });
  const now = Date.now(), before = emotes.get(req.me);
  if (id && before && before.id && now - before.at < 300) return res.status(429).json({ error: 'too fast' });
  if (!id && !before) return res.json({ ok: true });
  emotes.set(req.me, { id: id || null, at: now, seq: emoteSeq = Math.max(emoteSeq + 1, now) });
  for (const w of [...emoteWaiting]) if (w.uuids.has(req.me)) w.answer();
  res.json({ ok: true });
});
app.get('/emotes', (req, res) => {
  const uuids = new Set(String(req.query.uuids || '').split(',').slice(0, 120).map(normalizeUuid).filter(Boolean));
  const since = Math.max(0, Number(req.query.since) || 0);
  res.setHeader('cache-control', 'no-store');
  const send = () => res.json({ seq: emoteSeq, emotes: emoteNews(uuids, since) || {} });
  if (!uuids.size) return res.status(400).json({ error: 'nobody asked for' });
  if (!since || emoteNews(uuids, since) || emoteWaiting.size >= EMOTE_MAX_WAITING) return send();
  const w = { uuids, answer: () => { clearTimeout(w.timer); emoteWaiting.delete(w); send(); } };
  w.timer = setTimeout(w.answer, EMOTE_HOLD_MS);
  emoteWaiting.add(w);
  res.on('close', () => { clearTimeout(w.timer); emoteWaiting.delete(w); });
});
setInterval(() => { const now = Date.now(); for (const [u, e] of emotes) if (now - e.at > (e.id ? EMOTE_KEEP_MS : 60_000)) emotes.delete(u); }, 60_000).unref();

// ── Cloud ── a player's installations, settings and servers, so another
// computer signed in with the same Minecraft account gets them too. The
// launcher packs them into one compressed text; it is kept as it comes, one
// file per account, and only that account can read, replace or delete it.
// rev: a computer says which copy its change is based on. When another one
// was faster it gets that newer copy back (409) and merges again.
const CLOUD_DIR = path.join(DATA_DIR, 'cloud');
const CLOUD_MAX = 700 * 1024;
fs.mkdirSync(CLOUD_DIR, { recursive: true });
const cloudFile = (uuid) => path.join(CLOUD_DIR, `${uuid}.json`);
const cloudRead = (uuid) => { try { const c = JSON.parse(fs.readFileSync(cloudFile(uuid), 'utf8')); return c && c.rev ? c : null; } catch (_) { return null; } };
app.get('/social/cloud', socialAuth, (req, res) => {
  const c = cloudRead(req.me);
  res.setHeader('cache-control', 'no-store');
  if (!c) return res.json({ uuid: req.me, rev: 0 });
  if (Number(req.query.rev) === c.rev) return res.json({ uuid: req.me, rev: c.rev, same: true });
  res.json({ uuid: req.me, rev: c.rev, z: c.z });
});
// Signed in first, read second: nobody unknown gets to send this much.
app.post('/social/cloud', socialAuth, express.json({ limit: '800kb' }), (req, res) => {
  const b = req.body || {};
  if (typeof b.z !== 'string' || !b.z || b.z.length > CLOUD_MAX || !/^[A-Za-z0-9+/]+={0,2}$/.test(b.z)) return res.status(400).json({ error: 'bad request' });
  const c = cloudRead(req.me);
  if ((Number(b.base) || 0) !== (c ? c.rev : 0)) return res.status(409).json({ uuid: req.me, rev: c ? c.rev : 0 });
  const rev = Math.max(Date.now(), (c ? c.rev : 0) + 1);
  try {
    fs.writeFileSync(cloudFile(req.me) + '.tmp', JSON.stringify({ rev, z: b.z }), { mode: 0o600 });
    fs.renameSync(cloudFile(req.me) + '.tmp', cloudFile(req.me));
  } catch (e) { console.error('cloud not saved:', e.message); return res.status(500).json({ error: 'not saved' }); }
  res.json({ ok: true, rev });
});
app.post('/social/cloud/delete', socialAuth, (req, res) => {
  try { fs.unlinkSync(cloudFile(req.me)); } catch (e) { if (e.code !== 'ENOENT') return res.status(500).json({ error: 'not deleted' }); }
  res.json({ ok: true });
});

function socialState(me, since) {
  const person = (u) => ({ uuid: u, name: nameOf(u) });
  const mineUnread = social.unread[me] || {};
  const friends = (social.friends[me] || []).map((u) => {
    const o = socialOnline.get(u);
    const online = isOnline(u);
    return { uuid: u, name: nameOf(u), online, inGame: online && !!o.inGame, lastSeen: (social.users[u] && social.users[u].lastSeen) || 0, unread: mineUnread[u] || 0 };
  });
  // Messages to or from me that the caller has not seen yet.
  const fresh = [];
  if (since >= 0) {
    for (const u of social.friends[me] || []) {
      for (const msg of social.messages[pairKey(me, u)] || []) if (msg.id > since) fresh.push(msg);
    }
    fresh.sort((x, y) => x.id - y.id);
  }
  return {
    me: person(me),
    friends,
    incoming: (social.requests[me] || []).map(person),
    outgoing: Object.keys(social.requests).filter(to => social.requests[to].includes(me)).map(person),
    messages: fresh.slice(-100),
    lastId: social.nextId - 1,
  };
}

// The launcher calls this every few seconds: "I am here", and what is new?
app.post('/social/sync', socialJson, socialAuth, (req, res) => {
  const me = req.me;
  socialOnline.set(me, { at: Date.now(), inGame: !!(req.body && req.body.inGame) });
  if (social.users[me]) social.users[me].lastSeen = Date.now();
  const since = Number.isFinite(Number(req.body && req.body.since)) ? Number(req.body.since) : -1;
  res.json(socialState(me, since));
});

// Leaving (the launcher closes): offline at once instead of a minute later.
app.post('/social/leave', socialAuth, (req, res) => {
  socialOnline.delete(req.me);
  res.json({ ok: true });
});

app.post('/social/friends/add', socialJson, socialAuth, async (req, res) => {
  const me = req.me;
  const name = String((req.body && req.body.name) || '').trim();
  if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) return res.status(400).json({ status: 'unknown' });
  // Someone already seen here, else ask Mojang who carries that name.
  let other = Object.keys(social.users).find(u => social.users[u].name.toLowerCase() === name.toLowerCase());
  if (!other) {
    try {
      const r = await fetch('https://api.mojang.com/users/profiles/minecraft/' + encodeURIComponent(name));
      if (r.status === 200) {
        const p = await r.json();
        other = normalizeUuid(p && p.id);
        if (other && !social.users[other]) social.users[other] = { name: p.name || name, lastSeen: 0 };
      }
    } catch (_) { return res.status(502).json({ status: 'unavailable' }); }
  }
  if (!other) return res.json({ status: 'unknown' });
  if (other === me) return res.json({ status: 'self' });
  if (areFriends(me, other)) return res.json({ status: 'friends', name: nameOf(other) });
  if ((social.friends[me] || []).length >= 200) return res.json({ status: 'full' });
  if ((social.requests[me] || []).includes(other)) {
    // They had asked already: that makes it mutual.
    social.requests[me] = social.requests[me].filter(u => u !== other);
    listOf(social.friends, me).push(other);
    listOf(social.friends, other).push(me);
    socialDirty = true;
    return res.json({ status: 'friends', name: nameOf(other) });
  }
  const theirs = listOf(social.requests, other);
  if (!theirs.includes(me)) {
    if (theirs.length >= 100) return res.json({ status: 'full' });
    theirs.push(me);
    socialDirty = true;
  }
  res.json({ status: 'requested', name: nameOf(other) });
});

app.post('/social/friends/respond', socialJson, socialAuth, (req, res) => {
  const me = req.me;
  const other = normalizeUuid(req.body && req.body.uuid);
  if (!other || !(social.requests[me] || []).includes(other)) return res.status(404).json({ error: 'no such request' });
  social.requests[me] = social.requests[me].filter(u => u !== other);
  if (req.body.accept && !areFriends(me, other)) {
    listOf(social.friends, me).push(other);
    listOf(social.friends, other).push(me);
  }
  socialDirty = true;
  res.json({ ok: true });
});

// Unfriend, or take back a request that was not answered yet.
app.post('/social/friends/remove', socialJson, socialAuth, (req, res) => {
  const me = req.me;
  const other = normalizeUuid(req.body && req.body.uuid);
  if (!other) return res.status(400).json({ error: 'bad uuid' });
  social.friends[me] = (social.friends[me] || []).filter(u => u !== other);
  social.friends[other] = (social.friends[other] || []).filter(u => u !== me);
  if (social.requests[other]) social.requests[other] = social.requests[other].filter(u => u !== me);
  if (social.unread[me]) delete social.unread[me][other];
  socialDirty = true;
  res.json({ ok: true });
});

// A conversation: the last messages with one friend. Opening it reads it.
app.get('/social/messages', socialAuth, (req, res) => {
  const me = req.me;
  const other = normalizeUuid(req.query.with);
  if (!other || !areFriends(me, other)) return res.status(403).json({ error: 'not friends' });
  if (social.unread[me] && social.unread[me][other]) { delete social.unread[me][other]; socialDirty = true; }
  res.json({ messages: (social.messages[pairKey(me, other)] || []).slice(-100) });
});

app.post('/social/messages', socialJson, socialAuth, (req, res) => {
  const me = req.me;
  const other = normalizeUuid(req.body && req.body.to);
  const text = String((req.body && req.body.text) || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, SOCIAL_MAX_TEXT);
  if (!other || !areFriends(me, other)) return res.status(403).json({ error: 'not friends' });
  if (!text) return res.status(400).json({ error: 'empty' });
  if (socialIsRude(text)) return res.status(422).json({ error: 'rude' });
  const now = Date.now();
  const times = (socialSendTimes.get(me) || []).filter(t => now - t < 60_000);
  if (times.length >= 40) return res.status(429).json({ error: 'slow down' });
  times.push(now);
  socialSendTimes.set(me, times);
  const msg = { id: social.nextId++, from: me, to: other, text, at: now };
  const list = listOf(social.messages, pairKey(me, other));
  list.push(msg);
  if (list.length > SOCIAL_KEEP_PER_PAIR) list.splice(0, list.length - SOCIAL_KEEP_PER_PAIR);
  const u = social.unread[other] || (social.unread[other] = {});
  u[me] = (u[me] || 0) + 1;
  socialDirty = true;
  res.json({ message: msg });
});

app.post('/social/read', socialJson, socialAuth, (req, res) => {
  const other = normalizeUuid(req.body && req.body.with);
  if (other && social.unread[req.me] && social.unread[req.me][other]) { delete social.unread[req.me][other]; socialDirty = true; }
  res.json({ ok: true });
});

// Feedback from the launcher: a short text, kept in one JSON file. Anyone
// can send (no account needed); reading needs the key in data/feedback-key.
const FEEDBACK_FILE = path.join(DATA_DIR, 'feedback.json');
const FEEDBACK_KEY_FILE = path.join(DATA_DIR, 'feedback-key');
const FEEDBACK_MAX_TEXT = 1500;
const FEEDBACK_KEEP = 3000;
let feedbackKey;
try { feedbackKey = fs.readFileSync(FEEDBACK_KEY_FILE, 'utf8').trim(); } catch (_) {}
if (!feedbackKey) { feedbackKey = crypto.randomBytes(18).toString('hex'); fs.writeFileSync(FEEDBACK_KEY_FILE, feedbackKey, { mode: 0o600 }); }
let feedback = [];
try { const saved = JSON.parse(fs.readFileSync(FEEDBACK_FILE, 'utf8')); if (Array.isArray(saved)) feedback = saved; } catch (_) {}
const feedbackTimes = new Map(); // address -> send times
const feedbackClean = (v, max) => String(v || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max);

app.post('/feedback', express.json({ limit: '8kb' }), (req, res) => {
  const b = req.body || {};
  const text = feedbackClean(b.text, FEEDBACK_MAX_TEXT);
  if (text.length < 3) return res.status(400).json({ error: 'empty' });
  const peer = String(req.socket.remoteAddress || '');
  const ip = /^(::ffff:)?127\.|^::1$/.test(peer) ? String(req.headers['x-real-ip'] || peer) : peer;
  const now = Date.now();
  const times = (feedbackTimes.get(ip) || []).filter(t => now - t < 3600_000);
  if (times.length >= 5) return res.status(429).json({ error: 'slow down' });
  times.push(now);
  feedbackTimes.set(ip, times);
  if (feedbackTimes.size > 5000) feedbackTimes.clear();
  feedback.push({ at: now, text, name: feedbackClean(b.name, 32), version: feedbackClean(b.version, 20), system: feedbackClean(b.system, 30) });
  if (feedback.length > FEEDBACK_KEEP) feedback.splice(0, feedback.length - FEEDBACK_KEEP);
  try {
    fs.writeFileSync(FEEDBACK_FILE + '.tmp', JSON.stringify(feedback), { mode: 0o600 });
    fs.renameSync(FEEDBACK_FILE + '.tmp', FEEDBACK_FILE);
  } catch (e) { console.error('feedback.json not saved: ' + e.message); return res.status(500).json({ error: 'not saved' }); }
  res.json({ ok: true });
});

// iceymc.com/feedback: everything people sent, behind the owner's
// password, with search and filters done in the browser.
app.post('/feedback/list', express.json({ limit: '1kb' }), (req, res) => {
  if (ownerOk(req, res)) res.json({ items: feedback, at: Date.now() });
});
app.get('/feedback', (_req, res) => {
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-robots-tag', 'noindex');
  res.type('html').send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Icey Client: feedback</title>
<style>body{font:15px/1.5 system-ui,sans-serif;background:#0d1117;color:#e6edf3;max-width:760px;margin:32px auto;padding:0 16px}h1{font-size:20px}
article{border-top:1px solid #263041;padding:12px 0}article p{margin:0 0 4px;overflow-wrap:anywhere;white-space:pre-wrap}small,a{color:#8b98a9}
input,button,select{font:inherit;padding:8px 10px;border-radius:6px;border:1px solid #263041;background:#161b22;color:#e6edf3}button{cursor:pointer}
#msg{color:#f0a0a0;min-height:22px}#bar{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0}#q{flex:1 1 220px;min-width:0}mark{background:#5bc8f5;color:#04070f;border-radius:2px}</style>
<h1 id="head">Feedback</h1>
<form id="form"><input id="pw" type="password" inputmode="numeric" autocomplete="off" placeholder="Password" autofocus> <button>Show</button><p id="msg"></p></form>
<div id="main" hidden>
  <div id="bar">
    <input id="q" type="search" placeholder="Search text or player">
    <select id="f-system"><option value="">All systems</option><option value="win32">Windows</option><option value="darwin">Mac</option><option value="linux">Linux</option></select>
    <select id="f-version"><option value="">All versions</option></select>
    <select id="f-when"><option value="">Any time</option><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select>
    <select id="f-who"><option value="">Everyone</option><option value="named">With a player name</option><option value="anon">Without a name</option></select>
    <select id="f-sort"><option value="new">Newest first</option><option value="old">Oldest first</option></select>
  </div>
  <div id="list"></div>
</div>
<script>
(function () {
  var pw = '', items = [];
  try { pw = sessionStorage.getItem('icey-who') || ''; } catch (e) {}
  var $ = function (id) { return document.getElementById(id); };
  function stop(text) { pw = ''; try { sessionStorage.removeItem('icey-who'); } catch (e) {} $('form').hidden = false; $('main').hidden = true; $('head').textContent = 'Feedback'; $('msg').textContent = text; }
  function marked(parent, text, q) {
    var low = text.toLowerCase(), at = 0, i;
    while (q && (i = low.indexOf(q, at)) >= 0) {
      parent.appendChild(document.createTextNode(text.slice(at, i)));
      var m = document.createElement('mark'); m.textContent = text.slice(i, i + q.length); parent.appendChild(m);
      at = i + q.length;
    }
    parent.appendChild(document.createTextNode(text.slice(at)));
  }
  function draw() {
    var q = $('q').value.trim().toLowerCase(), sys = $('f-system').value, ver = $('f-version').value, days = Number($('f-when').value), who = $('f-who').value;
    var now = Date.now();
    var shown = items.filter(function (f) {
      if (q && (f.text + ' ' + (f.name || '')).toLowerCase().indexOf(q) < 0) return false;
      if (sys && String(f.system || '').indexOf(sys) !== 0) return false;
      if (ver && f.version !== ver) return false;
      if (days && now - f.at > days * 86400000) return false;
      if (who === 'named' && !f.name) return false;
      if (who === 'anon' && f.name) return false;
      return true;
    });
    shown.sort(function (a, b) { return $('f-sort').value === 'old' ? a.at - b.at : b.at - a.at; });
    $('head').textContent = 'Feedback: ' + (shown.length === items.length ? items.length : shown.length + ' of ' + items.length);
    var box = $('list'); box.textContent = '';
    if (!shown.length) { box.textContent = items.length ? 'Nothing matches.' : 'Nothing yet.'; return; }
    shown.forEach(function (f) {
      var a = document.createElement('article'), p = document.createElement('p'), s = document.createElement('small');
      marked(p, f.text, q);
      var sysName = /^win/.test(f.system || '') ? 'Windows' : /^darwin/.test(f.system || '') ? 'Mac' : /^linux/.test(f.system || '') ? 'Linux' : (f.system || '');
      var when = new Date(f.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      marked(s, [when, f.name, f.version ? 'v' + f.version : '', sysName].filter(Boolean).join(' · '), q);
      a.appendChild(p); a.appendChild(s); box.appendChild(a);
    });
  }
  function ask() {
    fetch('/net/feedback/list', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: pw }), cache: 'no-store' }).then(function (r) {
      if (r.status === 401) return stop('Wrong password.');
      if (r.status === 429) return stop('Too many wrong tries. Locked for a while.');
      if (!r.ok) return stop('Not available right now.');
      return r.json().then(function (d) {
        try { sessionStorage.setItem('icey-who', pw); } catch (e) {}
        items = d.items || [];
        var keep = $('f-version').value, sel = $('f-version'), seen = {};
        while (sel.options.length > 1) sel.remove(1);
        items.map(function (f) { return f.version; }).filter(function (v) { return v && !seen[v] && (seen[v] = 1); })
          .sort(function (a, b) { return b.localeCompare(a, 'en', { numeric: true }); })
          .forEach(function (v) { var o = document.createElement('option'); o.value = v; o.textContent = 'v' + v; sel.appendChild(o); });
        sel.value = keep; if (sel.value !== keep) sel.value = '';
        $('form').hidden = true; $('main').hidden = false;
        draw();
      });
    }).catch(function () {});
  }
  ['q', 'f-system', 'f-version', 'f-when', 'f-who', 'f-sort'].forEach(function (id) { $(id).addEventListener('input', draw); });
  $('form').addEventListener('submit', function (e) { e.preventDefault(); pw = $('pw').value; $('pw').value = ''; $('msg').textContent = ''; if (pw) ask(); });
  if (pw) ask();
})();
</script></html>`);
});

app.get('/feedback/view', (req, res) => {
  const given = Buffer.from(String(req.query.key || ''));
  const want = Buffer.from(feedbackKey);
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return res.status(404).end();
  const esc = (v) => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const rows = feedback.slice().reverse().map(f =>
    `<article><p>${esc(f.text).replace(/\n/g, '<br>')}</p><small>${esc(new Date(f.at).toISOString().slice(0, 16).replace('T', ' '))} UTC` +
    `${f.name ? ' · ' + esc(f.name) : ''}${f.version ? ' · v' + esc(f.version) : ''}${f.system ? ' · ' + esc(f.system) : ''}</small></article>`).join('');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('x-robots-tag', 'noindex');
  res.type('html').send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Icey Client feedback</title>' +
    '<style>body{font:15px/1.5 system-ui,sans-serif;background:#0d1117;color:#e6edf3;max-width:720px;margin:32px auto;padding:0 16px}h1{font-size:20px}' +
    'article{border-top:1px solid #263041;padding:12px 0}p{margin:0 0 4px;overflow-wrap:anywhere}small{color:#8b98a9}</style>' +
    `<h1>Icey Client feedback (${feedback.length})</h1>${rows || '<p>Nothing yet.</p>'}`);
});

app.get('/', (_req, res) => res.json({ ok: true, service: 'icey-client-network' }));
app.get('/health', (_req, res) => res.json({ ok: true, service: 'icey-client-network' }));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Icey network listening on :${PORT}`);
  console.log(`Capes stored under ${CAPES_DIR}`);
});
