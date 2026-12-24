// The same installations, settings and servers on every computer the player
// signs in on. One document per Minecraft account is kept by the Icey
// server (backend-server, /social/cloud); this decides what goes into it and
// what a computer takes out of it.
//
// How two computers are brought together: next to the live state each
// computer remembers the document as it last saw it (the "base"). Whatever
// differs from the base here was changed here, and is sent; everything else
// follows the server. On a computer that has never synced there is no base:
// there the server's settings win and installations are added to what exists.
//
// What is never done: worlds are not sent, and an installation deleted on
// one computer is not deleted on another (its worlds are only there). Mods
// are sent as fingerprints and fetched from Modrinth again; a jar Modrinth
// does not know stays where it is. A mod removed on the other computer is
// moved to <game>/.icey-removed, not erased.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const Options = require('./game-options');

// Launcher settings that travel. Everything about the machine itself stays:
// Java, memory, JVM arguments, sign-in, whether Setup was done here.
const SETTINGS = new Set(['theme', 'accentColor', 'homeBackgroundOpacity', 'showSessionTimer', 'closeLauncherOnStart', 'language', 'languageChosen',
  'uiSounds', 'volume', 'iceyNetworkCapeShare', 'iceyNetworkPresence', 'iceyNetworkShowBadges', 'layoutTheme', 'launcherBackground', 'selectedPanorama',
  'panoramaBeforeShuffle', 'titleMenu', 'hudMenuStyle', 'hudMenuGridDefault', 'hudMenuColor', 'skiflameMode', 'glassButtons', 'performanceModsEnabled',
  'skinChangerEnabled', 'scrollBindsEnabled', 'iceyShadersEnabled', 'iceyModsEnabled', 'healthIndicatorsEnabled', 'architecturyEnabled',
  'featuredServers', 'customServers', 'serverPrefs', 'homeDeckMode', 'character', 'cosmetics', 'emotes']);
const MAX_SETTING = 200 * 1024;          // a cape picture of one's own can be large
const MAX_SENT = 700 * 1024;             // the server takes no more

const ID = /^(?!\.+$)[A-Za-z0-9._-]{1,120}$/;
const VERSION = /^[A-Za-z0-9._ -]{1,40}$/;
const FILE = /^(?:mods\/[^/\\:*?"<>|\x00-\x1f]{1,180}\.jar|(?:resourcepacks|shaderpacks)\/[^/\\:*?"<>|\x00-\x1f]{1,180}\.zip)$/;
const SHA1 = /^[0-9a-f]{40}$/;
const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const same = (a, b) => a === b || stable(a) === stable(b);
function stable(v) {
  if (v === undefined) return 'undefined';
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  return JSON.stringify(v);
}

// Three-way, key by key: changed here → ours, else theirs. Without a base
// theirs wins where both have the key. keep: a key missing here was not
// removed, it just isn't written (options.txt, settings).
function merge3(base, local, remote, keep) {
  const out = {};
  local = obj(local); remote = obj(remote);
  for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const l = local[k], r = remote[k];
    let v;
    if (!base) v = r !== undefined ? r : l;
    else if (l === undefined && keep) v = r;
    else v = same(l, base[k]) ? r : l;
    if (v !== undefined) out[k] = v;
  }
  return out;
}

const SECTIONS = ['files', 'options', 'packs', 'hud', 'servers'];
function emptyDoc() { return { v: 1, settings: {}, installations: {}, files: {}, options: {}, packs: {}, hud: {}, servers: {}, recent: {}, played: {}, deleted: {} }; }

// Whatever the server hands back is checked before anything is made of it.
function cleanDoc(raw) {
  const d = emptyDoc();
  raw = obj(raw);
  for (const [k, v] of Object.entries(obj(raw.settings))) if (SETTINGS.has(k)) d.settings[k] = v;
  if (raw.settings === undefined) delete d.settings;
  const str = (v, n) => typeof v === 'string' && v.length <= n;
  for (const [id, i] of Object.entries(obj(raw.installations))) {
    if (!ID.test(id) || RESERVED.has(id) || !i || !str(i.name, 100) || !str(i.version, 40) || !VERSION.test(i.version)) continue;
    d.installations[id] = { name: i.name, version: i.version, platform: i.platform === 'fabric' ? 'fabric' : 'vanilla', createdAt: Number(i.createdAt) || 0 };
    const files = {};
    for (const [k, f] of Object.entries(obj(obj(raw.files)[id]))) {
      if (!FILE.test(k) || !f || !SHA1.test(f.h)) continue;
      files[k] = { h: f.h, ...(str(f.m, 80) ? { m: f.m } : {}), ...(f.off ? { off: 1 } : {}) };
    }
    d.files[id] = files;
    const line = (v, n) => str(v, n) && !/[\r\n]/.test(v);
    const pick = (src, ok) => Object.fromEntries(Object.entries(obj(src)).filter(([k, v]) => !RESERVED.has(k) && ok(k, v)));
    d.options[id] = pick(obj(raw.options)[id], (k, v) => line(k, 120) && !k.includes(':') && line(v, 4000) && !Options.OWN.test(k));
    d.packs[id] = pick(obj(raw.packs)[id], (k, v) => /^file\/[^/\\]{1,180}$/.test(k) && v === 1);
    d.servers[id] = pick(obj(raw.servers)[id], (k, v) => line(k, 260) && line(v, 200));
    if (str(obj(raw.hud)[id], 128 * 1024)) d.hud[id] = raw.hud[id];
  }
  const nums = (src, ok) => Object.fromEntries(Object.entries(obj(src)).filter(([k, v]) => ok.test(k) && !RESERVED.has(k) && Number.isFinite(v)));
  d.recent = nums(raw.recent, /^[A-Za-z0-9._:-]{1,260}$/);
  d.played = nums(raw.played, ID);
  d.deleted = nums(raw.deleted, ID);
  return d;
}

// Two computers that already had the same installation before their first
// sync: the server's mods, plus those of ours it has no version of.
function firstFiles(local, remote) {
  const ids = new Set(Object.values(remote).map(f => f.m).filter(Boolean));
  const out = { ...remote };
  for (const [k, f] of Object.entries(local)) if (!out[k] && !(f.m && ids.has(f.m))) out[k] = f;
  return out;
}

// local:   the document as this computer would write it, `absent` listing for
//          an installation the sections that have no file here
// flags:   { deletedHere: Set, skip: {id:1}, pending: {id:1}, full: bool }
//          full: this account's settings and server list apply here too
// Returns { doc, restore: [ids to make here], skip: {id:1} }.
function mergeDocs(base, local, remote, flags) {
  const doc = emptyDoc();
  const skip = { ...flags.skip };
  const restore = [];
  const now = Date.now();
  doc.deleted = { ...remote.deleted };
  const take = (id, from) => { doc.installations[id] = from.installations[id]; for (const s of SECTIONS) if (from[s][id] !== undefined) doc[s][id] = from[s][id]; };
  for (const id of new Set([...Object.keys(remote.installations), ...Object.keys(local.installations)])) {
    const L = local.installations[id], R = remote.installations[id], B = base && base.installations[id];
    if (skip[id] || flags.pending[id]) { if (R) take(id, remote); continue; }
    if (!L) {
      if (!flags.deletedHere.has(id)) { take(id, remote); restore.push(id); }
      else if (B) doc.deleted[id] = now;                         // deleted here since the last sync
      else { skip[id] = 1; take(id, remote); }                   // deleted here long ago: leave it to the others
      continue;
    }
    if (!R) {
      if (B || remote.deleted[id]) skip[id] = 1;                 // deleted elsewhere: ours stays, only here
      else take(id, local);
      continue;
    }
    doc.installations[id] = merge3(B || null, L, R, true);
    for (const s of SECTIONS) {
      const b = B ? (base[s][id] === undefined && s !== 'hud' ? {} : base[s][id]) : null;
      const l = local[s][id], r = remote[s][id];
      if ((local.absent[id] || []).includes(s)) { if (r !== undefined) doc[s][id] = r; continue; }
      if (s === 'hud') { const v = l === undefined ? r : !B ? (r !== undefined ? r : l) : l === b ? r : l; if (v !== undefined) doc.hud[id] = v; }
      else if (s === 'files' && !B) doc.files[id] = firstFiles(l || {}, r || {});
      else doc[s][id] = merge3(b, l, r, s === 'options');
    }
  }
  if (!flags.full) {
    if (remote.settings) doc.settings = remote.settings; else delete doc.settings;
    doc.recent = remote.recent; doc.played = remote.played;
    return { doc, restore, skip };
  }
  const known = !!(base && base.settings);
  const theirs = remote.settings || {};
  doc.settings = merge3(known ? base.settings : null, local.settings, theirs, true);
  if (!known) {
    // Servers and card order of both computers, not only one's.
    const list = (v) => (Array.isArray(v) ? v : []);
    const addr = (s) => String((s && s.address) || '').toLowerCase();
    const have = new Set(list(theirs.customServers).map(addr));
    const more = list(local.settings.customServers).filter(s => addr(s) && !have.has(addr(s)));
    if (more.length) doc.settings.customServers = list(theirs.customServers).concat(more);
    if (local.settings.serverPrefs) doc.settings.serverPrefs = { ...obj(local.settings.serverPrefs), ...obj(theirs.serverPrefs) };
  }
  doc.recent = merge3(known ? base.recent : {}, local.recent, remote.recent);
  for (const k of Object.keys(doc.recent)) doc.recent[k] = Math.max(doc.recent[k], local.recent[k] || 0, remote.recent[k] || 0);
  for (const k of new Set([...Object.keys(local.played), ...Object.keys(remote.played)])) {
    if (doc.installations[k]) doc.played[k] = Math.max(local.played[k] || 0, remote.played[k] || 0);
  }
  return { doc, restore, skip };
}

const pack = (doc) => zlib.deflateRawSync(Buffer.from(JSON.stringify(doc))).toString('base64');
const unpack = (z) => cleanDoc(JSON.parse(zlib.inflateRawSync(Buffer.from(String(z), 'base64'), { maxOutputLength: 24 * 1024 * 1024 }).toString('utf8')));

// ── The launcher's side ──
// deps: see main.js, where this is made.
function makeCloudSync(deps) {
  const { log, dataDir } = deps;
  const STATE = path.join(dataDir, 'cloud-state.json');
  const HASHES = path.join(dataDir, 'cache', 'cloud-hashes.json');
  const baseFile = (uuid) => path.join(dataDir, 'cloud-base-' + String(uuid).replace(/[^0-9a-f]/gi, '') + '.json');
  const read = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf-8')); } catch (_) { return null; } };
  const write = (p, v) => {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p + '.tmp', JSON.stringify(v));
    try { fs.renameSync(p + '.tmp', p); } catch (_) { fs.writeFileSync(p, JSON.stringify(v)); }
  };
  const gameDir = (id) => deps.getInstallGameDir(id);
  const text = (p) => { try { return fs.readFileSync(p, 'utf-8'); } catch (_) { return null; } };
  const put = (p, v) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, v); };

  // primary: the account whose settings this computer follows (the first to
  // sync here). owners: which account an installation belongs to, so two
  // people sharing a computer don't end up in each other's list.
  // want: files still to be fetched. pending: installations being made.
  let state = null;
  const load = () => {
    if (state) return state;
    const s = obj(read(STATE));
    state = { primary: s.primary || null, owners: obj(s.owners), skip: obj(s.skip), want: obj(s.want), pending: obj(s.pending) };
    return state;
  };
  const save = () => write(STATE, state);

  let hashes = null, hashesDirty = false;
  async function fingerprint(file, st, isJar) {
    if (!hashes) hashes = obj(read(HASHES));
    const have = hashes[file];
    if (have && have.s === st.size && have.t === st.mtimeMs) return have;
    const buf = await fs.promises.readFile(file);
    const out = { s: st.size, t: st.mtimeMs, h: crypto.createHash('sha1').update(buf).digest('hex') };
    if (isJar) { const m = deps.readModId(buf); if (m) out.m = m; }
    hashes[file] = out; hashesDirty = true;
    return out;
  }

  // The player's own mods and packs of one installation. What the launcher
  // puts in itself is left out: every computer gets its own.
  async function filesOf(id) {
    const dir = gameDir(id), out = {};
    const managed = new Set();
    for (const mf of ['.icey-managed-mods.json', '.icey-javastuff.json']) {
      const m = obj(read(path.join(dir, mf)));
      for (const f of Array.isArray(m.files) ? m.files : []) managed.add(String(f).replace(/^mods\//, ''));
      for (const f of Object.keys(m)) managed.add(f);
    }
    for (const [folder, ext] of [['mods', '.jar'], ['resourcepacks', '.zip'], ['shaderpacks', '.zip']]) {
      let names = [];
      try { names = await fs.promises.readdir(path.join(dir, folder)); } catch (_) { continue; }
      for (const name of names) {
        const off = folder === 'mods' && name.endsWith('.jar.disabled');
        const plain = off ? name.slice(0, -'.disabled'.length) : name;
        const key = folder + '/' + plain;
        if (!plain.endsWith(ext) || !FILE.test(key) || managed.has(plain) || managed.has(key)) continue;
        if (/^Icey/.test(plain) || (folder === 'mods' && /^(iceymod|iceyscroll|iceysmp|fabric-api)/i.test(plain))) continue;
        if (off && out[key]) continue;
        try {
          const full = path.join(dir, folder, name);
          const st = await fs.promises.stat(full);
          if (!st.isFile() || st.size > 400 * 1024 * 1024) continue;
          const f = await fingerprint(full, st, folder === 'mods');
          out[key] = { h: f.h, ...(f.m ? { m: f.m } : {}), ...(off ? { off: 1 } : {}) };
        } catch (_) {}
      }
    }
    return out;
  }

  function packsOf(options) {
    try { const a = JSON.parse(options.resourcePacks || '[]'); return Array.isArray(a) ? a.filter(e => typeof e === 'string' && /^file\/[^/\\]+$/.test(e) && !/^file\/Icey/i.test(e)) : []; } catch (_) { return []; }
  }

  // Everything of this computer, as a document. The mod folders are read
  // first (that takes a moment), all the rest in one go right before merging.
  async function readFiles(uuid, base) {
    const out = {};
    for (const inst of mine(uuid, base)) out[inst.id] = await filesOf(inst.id);
    if (hashesDirty) {
      for (const f of Object.keys(hashes)) if (!fs.existsSync(f)) delete hashes[f];
      write(HASHES, hashes); hashesDirty = false;
    }
    return out;
  }
  function mine(uuid, base) {
    const s = load();
    return deps.readInstallations().filter((i) => {
      if (!ID.test(i.id) || RESERVED.has(i.id) || s.skip[i.id] || s.pending[i.id]) return false;
      if (s.owners[i.id] && s.owners[i.id] !== uuid) return false;
      if (base && base.installations[i.id]) return true;
      // Versions merely found in the Minecraft Launcher's folder count once they were played here.
      return !i.fromMcLauncher || fs.existsSync(path.join(gameDir(i.id), 'options.txt'));
    });
  }
  // Installations here that belong to another account of this computer.
  function others(uuid) { return Object.fromEntries(Object.entries(load().owners).filter(([, o]) => o !== uuid).map(([id]) => [id, 1])); }
  function snapshot(uuid, base, files, full) {
    const s = load(), d = emptyDoc();
    d.absent = {};
    for (const i of mine(uuid, base)) {
      if (!files[i.id]) continue;                                    // made while the folders were read: next time
      const dir = gameDir(i.id), had = base && base.installations[i.id];
      // Its folder is gone, and there was something in it: made again below.
      if (had && !fs.existsSync(dir) && (Object.keys(base.files[i.id] || {}).length || Object.keys(base.options[i.id] || {}).length)) continue;
      s.owners[i.id] = uuid;
      d.installations[i.id] = { name: String(i.name || i.id).slice(0, 100), version: String(i.version), platform: i.platform === 'fabric' ? 'fabric' : 'vanilla', createdAt: Number(i.createdAt) || 0 };
      const absent = d.absent[i.id] = [];
      const f = d.files[i.id] = { ...files[i.id] };
      const want = obj(s.want[i.id]);
      for (const [k, w] of Object.entries(want)) { if (f[k]) delete want[k]; else f[k] = w; }
      const raw = text(path.join(dir, 'options.txt'));
      if (raw === null) absent.push('options', 'packs');
      else {
        const o = Options.parse(raw), packs = packsOf(o);
        d.packs[i.id] = Object.fromEntries(packs.map(p => [p, 1]));
        // On there, but the file never made it here: still on, as far as the others go.
        for (const p of Object.keys((had && base.packs[i.id]) || {})) if (!fs.existsSync(path.join(dir, 'resourcepacks', p.slice(5)))) d.packs[i.id][p] = 1;
        for (const k of Object.keys(o)) if (Options.OWN.test(k)) delete o[k];
        d.options[i.id] = o;
      }
      const hud = text(path.join(dir, 'config', 'iceymod.json'));
      if (hud === null) absent.push('hud'); else if (hud.length <= 128 * 1024) d.hud[i.id] = hud;
      const dat = path.join(dir, 'servers.dat');
      if (!fs.existsSync(dat)) absent.push('servers');
      else d.servers[i.id] = Object.fromEntries(deps.readServers(dat).map(e => [e.ip.trim().slice(0, 260), String(e.name || '').replace(/[\r\n]/g, ' ').slice(0, 200)]));
    }
    if (full) {
      for (const [k, v] of Object.entries(deps.readSettings())) if (SETTINGS.has(k) && v !== undefined && JSON.stringify(v).length <= MAX_SETTING) d.settings[k] = v;
      d.recent = Object.fromEntries(deps.readRecent().map(e => [e.address, Number(e.lastPlayed) || 0]));
      d.played = deps.readPlaytime();
    }
    // Through the same check as what comes from the server, so both sides
    // drop the same things and nothing looks changed when it isn't.
    const clean = cleanDoc(d);
    clean.absent = d.absent;
    return clean;
  }

  // ── Making this computer match the merged document ──
  function applyOptions(id, opts, packs, before) {
    const file = path.join(gameDir(id), 'options.txt');
    const old = text(file), have = Options.parse(old || '');
    let changed = false;
    for (const [k, v] of Object.entries(opts || {})) if (have[k] !== v) { have[k] = v; changed = true; }
    const on = packsOf(have), there = (p) => fs.existsSync(path.join(gameDir(id), 'resourcepacks', p.slice(5)));
    const add = Object.keys(packs || {}).filter(p => !on.includes(p) && there(p));
    const drop = before ? on.filter(p => before[p] && !packs[p]) : [];
    if (add.length || drop.length) {
      let all; try { all = JSON.parse(have.resourcePacks); } catch (_) {}
      if (!Array.isArray(all)) all = ['vanilla'];
      have.resourcePacks = JSON.stringify(all.filter(p => !drop.includes(p)).concat(add));
      changed = true;
    }
    if (changed) put(file, Options.format(have));
  }
  function applyServers(id, servers) {
    const file = path.join(gameDir(id), 'servers.dat');
    const raw = deps.readServers(file);
    const have = new Set(raw.map(e => e.ip.trim()));
    const next = raw.filter(e => servers[e.ip.trim()] !== undefined || e.ip.trim().length > 260);
    let changed = next.length !== raw.length;
    for (const e of next) { const n = servers[e.ip.trim()]; if (n !== undefined && n !== String(e.name || '').replace(/[\r\n]/g, ' ').slice(0, 200)) { e.name = n; changed = true; } }
    for (const [ip, name] of Object.entries(servers)) if (!have.has(ip)) { next.push({ name, ip }); changed = true; }
    if (changed) deps.writeServers(file, next);
  }
  function applyFiles(id, before, after) {
    const s = load(), dir = gameDir(id), want = s.want[id] = obj(s.want[id]);
    const spot = (key, off) => path.join(dir, key + (off ? '.disabled' : ''));
    for (const [k, f] of Object.entries(before)) {
      const n = after[k];
      if (want[k]) { if (!n) delete want[k]; else want[k] = n; continue; }
      if (n && n.h === f.h) {
        if (!!n.off !== !!f.off) { try { fs.renameSync(spot(k, f.off), spot(k, n.off)); } catch (e) { log('warn', '[SYNC] ' + k + ': ' + e.message); } }
        continue;
      }
      try {
        const to = path.join(dir, '.icey-removed', k);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.rmSync(to, { force: true });
        fs.renameSync(spot(k, f.off), to);
      } catch (e) { log('warn', '[SYNC] ' + k + ' not removed: ' + e.message); continue; }
      if (n) want[k] = n;
    }
    for (const [k, n] of Object.entries(after)) if (!before[k]) want[k] = n;
    if (!Object.keys(want).length) delete s.want[id];
  }
  function apply(local, doc, restore, full) {
    const s = load(), did = { settings: false, installations: false, servers: false };
    for (const [id, i] of Object.entries(doc.installations)) {
      const was = local.installations[id];
      if (!was || s.skip[id]) continue;
      try {
        if (was.name !== i.name || was.version !== i.version || was.platform !== i.platform) {
          const inst = deps.readInstallations().find(x => x.id === id);
          // Another version or platform needs its game files: made ready like a new one.
          if (was.version !== i.version || (i.platform === 'fabric' && was.platform !== 'fabric')) s.pending[id] = 1;
          if (inst) deps.saveInstallation({ ...inst, name: i.name, version: i.version, platform: i.platform });
          did.installations = true;
        }
        if (!same(local.files[id], doc.files[id])) applyFiles(id, local.files[id] || {}, doc.files[id] || {});
        if (!same(local.options[id], doc.options[id]) || !same(local.packs[id], doc.packs[id])) applyOptions(id, doc.options[id], doc.packs[id] || {}, local.packs[id]);
        if (doc.hud[id] !== undefined && doc.hud[id] !== local.hud[id]) put(path.join(gameDir(id), 'config', 'iceymod.json'), doc.hud[id]);
        if (!same(local.servers[id], doc.servers[id])) { applyServers(id, doc.servers[id] || {}); did.servers = true; }
      } catch (e) { log('warn', '[SYNC] ' + id + ': ' + e.message); }
    }
    for (const id of restore) {
      const i = doc.installations[id];
      const old = deps.readInstallations().find(x => x.id === id);
      s.pending[id] = 1;
      s.owners[id] = current;
      deps.saveInstallation({ image: null, selected: false, ...(old || {}), id, name: i.name, version: i.version, platform: i.platform, fabricActive: i.platform === 'fabric', createdAt: i.createdAt || Date.now(), fromMcLauncher: undefined });
      did.installations = true;
    }
    if (full) {
      const change = {};
      for (const [k, v] of Object.entries(doc.settings)) if (!same(v, local.settings[k])) change[k] = v;
      if (Object.keys(change).length) {
        const now = deps.readSettings();
        if (!fs.existsSync(path.join(dataDir, 'settings.before-sync.json'))) write(path.join(dataDir, 'settings.before-sync.json'), now);
        deps.writeSettings({ ...now, ...change });
        did.settings = true;
        if (change.cosmetics) deps.cosmeticsChanged(change.cosmetics);
      }
      if (!same(doc.recent, local.recent)) {
        const old = new Map(deps.readRecent().map(e => [e.address, e]));
        deps.writeRecent(Object.entries(doc.recent).map(([address, at]) => ({ ...(old.get(address) || {}), address, lastPlayed: at })).sort((a, b) => b.lastPlayed - a.lastPlayed).slice(0, 40));
        did.servers = true;
      }
      if (!same(doc.played, local.played)) deps.writePlaytime({ ...deps.readPlaytime(), ...doc.played });
    }
    return did;
  }

  // ── Fetching: installations being made, and mods still missing ──
  let working = null, current = null;
  const tried = new Map();                    // fingerprint → when Modrinth last did not know it
  async function fetchFiles(id) {
    const s = load(), want = obj(s.want[id]);
    const keys = Object.keys(want).filter(k => !(Date.now() - (tried.get(want[k].h) || 0) < 6 * 3600 * 1000));
    if (!keys.length) return 0;
    const found = await deps.modrinthByHash([...new Set(keys.map(k => want[k].h))]);
    let got = 0;
    for (const k of keys) {
      const w = want[k], v = obj(found)[w.h];
      const file = v && (v.files || []).find(f => f.hashes && f.hashes.sha1 === w.h);
      if (!file || !/^https:\/\//.test(file.url)) { tried.set(w.h, Date.now()); continue; }
      try {
        await deps.fetchFile({ filename: path.basename(k), url: file.url, sha1: w.h }, path.join(gameDir(id), k + (w.off ? '.disabled' : '')));
        delete want[k]; got++;
        save();
      } catch (e) { log('warn', '[SYNC] ' + k + ': ' + e.message); }
    }
    if (!Object.keys(want).length) delete s.want[id];
    save();
    return got;
  }
  async function work(uuid, doc) {
    const s = load(), made = [];
    let fetched = 0;
    for (const id of Object.keys(s.pending)) {
      const i = doc.installations[id];
      if (s.owners[id] !== uuid) continue;
      const inst = deps.readInstallations().find(x => x.id === id);
      if (!i || !inst) { delete s.pending[id]; save(); continue; }
      try {
        await deps.prepareInstallation(id, i.version, i.platform);
        fs.mkdirSync(gameDir(id), { recursive: true });
        const have = await filesOf(id);
        s.want[id] = Object.fromEntries(Object.entries(doc.files[id] || {}).filter(([k]) => !have[k]));
        await fetchFiles(id);
        applyOptions(id, doc.options[id], doc.packs[id] || {}, null);
        if (doc.hud[id] !== undefined && text(path.join(gameDir(id), 'config', 'iceymod.json')) === null) put(path.join(gameDir(id), 'config', 'iceymod.json'), doc.hud[id]);
        applyServers(id, { ...Object.fromEntries(deps.readServers(path.join(gameDir(id), 'servers.dat')).map(e => [e.ip.trim(), String(e.name || '')])), ...(doc.servers[id] || {}) });
        delete s.pending[id]; save();
        made.push(i.name);
      } catch (e) { log('warn', '[SYNC] ' + i.name + ' could not be set up yet: ' + e.message); }
    }
    for (const id of Object.keys(s.want)) {
      if (s.pending[id] || (s.owners[id] && s.owners[id] !== uuid)) continue;
      try { fetched += await fetchFiles(id); } catch (e) { log('warn', '[SYNC] mods of ' + id + ': ' + e.message); }
    }
    if (made.length) deps.cosmeticsChanged(obj(deps.readSettings()).cosmetics);
    if (made.length || fetched) deps.changed({ installations: true, servers: made.length > 0, made });
  }

  let busy = false, again = false, timer = null;
  const status = { state: 'idle', at: 0, error: null };
  const enabled = () => deps.readSettings().cloudSync !== false;

  async function sync() {
    if (busy) { again = true; return status; }
    if (!enabled()) { status.state = 'off'; return status; }
    if (deps.gameRunning()) return status;                          // its files are in use; the end of the game calls again
    const uuid = deps.activeUuid();
    if (!uuid) { status.state = 'signed-out'; return status; }
    busy = true; current = uuid;
    status.state = 'busy';
    try {
      const s = load();
      if (!s.primary || !deps.hasAccount(s.primary)) s.primary = uuid;
      const full = s.primary === uuid;
      let done = false;
      for (let round = 0; round < 4 && !done; round++) {
        const saved = obj(read(baseFile(uuid)));
        let base = saved.rev ? cleanDoc(saved.doc) : null;
        let r = await deps.call('GET', '/social/cloud' + (saved.rev ? '?rev=' + saved.rev : ''));
        if (!r.ok) throw new Error(r.error || (r.status === 404 ? 'NOT_THERE' : 'HTTP ' + r.status));
        if (String(obj(r.data).uuid).replace(/-/g, '') !== uuid.replace(/-/g, '')) throw new Error('ACCOUNT_CHANGED');
        const rev = Number(r.data.rev) || 0;
        if (!rev) base = null;
        const remote = r.data.same && base ? base : rev ? unpack(r.data.z) : cleanDoc({});
        if (!rev) delete remote.settings;
        const files = await readFiles(uuid, base);
        if (deps.gameRunning() || deps.activeUuid() !== uuid || !enabled()) { status.state = 'idle'; return status; }
        // From here to the last write nothing waits, so nothing changes in between.
        const local = snapshot(uuid, base, files, full);
        const m = mergeDocs(base, local, remote, { deletedHere: deps.deletedIds(), skip: s.skip, pending: { ...s.pending, ...others(uuid) }, full });
        s.skip = m.skip;
        const did = apply(local, m.doc, m.restore, full);
        save();
        if (rev) write(baseFile(uuid), { rev, doc: remote });
        if (did.settings || did.installations || did.servers) deps.changed(did);
        if (rev && same(m.doc, remote)) { done = true; }
        else {
          const z = pack(m.doc);
          if (z.length > MAX_SENT) throw new Error('TOO_LARGE');
          r = await deps.call('POST', '/social/cloud', { base: rev, z });
          if (r.ok) { write(baseFile(uuid), { rev: r.data.rev, doc: m.doc }); done = true; }
          else if (r.status !== 409) throw new Error(r.error || 'HTTP ' + r.status);      // 409: another computer was first, once more
        }
        if (done) {
          working = work(uuid, m.doc);
          await working;
        }
      }
      status.state = 'ok'; status.at = Date.now(); status.error = null;
    } catch (e) {
      status.state = 'error'; status.error = e.message;
      log('info', '[SYNC] not synced: ' + e.message);
    } finally {
      busy = false; working = null;
      if (again) { again = false; touch(); }
    }
    return status;
  }

  // Something changed here: sync once things have been quiet for a moment.
  function touch(ms) {
    clearTimeout(timer);
    timer = setTimeout(() => { sync().catch(() => {}); }, ms || 6000);
    if (timer.unref) timer.unref();
  }
  // Play was pressed on an installation that is still being made.
  async function ready(id) {
    const s = load();
    if (!s.pending[id] && !s.want[id]) return;
    if (!working && s.pending[id]) sync().catch(() => {});
    const until = Date.now() + (s.pending[id] ? 10 * 60 * 1000 : 60 * 1000);
    while (Date.now() < until && busy && (s.pending[id] || s.want[id])) await new Promise(r => setTimeout(r, 300));
    if (s.pending[id]) throw new Error('This installation is still being set up from your other computer. Check your internet connection and try again.');
  }
  // Sync switched off: the copy on the server goes too.
  async function forget() {
    const uuid = deps.activeUuid();
    status.state = 'off';
    const r = await deps.call('POST', '/social/cloud/delete', {});
    if (r.ok && uuid) { try { fs.unlinkSync(baseFile(uuid)); } catch (_) {} }
    return r.ok ? { success: true } : { error: r.error || 'HTTP ' + r.status };
  }

  return { sync, touch, ready, forget, status: () => ({ ...status }) };
}

module.exports = { makeCloudSync, mergeDocs, merge3, cleanDoc, emptyDoc, pack, unpack };
