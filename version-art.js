// The art Mojang drew for each Minecraft update, for the cards and the
// background of the launcher. It is not part of Icey: the update's official
// wallpaper pack is fetched from minecraft.net the first time a version
// needs it, and only its picture is kept on this computer. A version newer
// than the list below shows the picture above its article until its pack
// is added here.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SITE = 'https://www.minecraft.net';
const PACKS = SITE + '/content/dam/minecraftnet/games/minecraft/software/';
const ARTICLE = SITE + '/en-us/article/minecraft-java-edition-';
const FEED = 'https://launchercontent.mojang.com/v2/javaPatchNotes.json';
const HOSTS = new Set(['www.minecraft.net', 'launchercontent.mojang.com']);
const DAY = 24 * 3600 * 1000;
const MAX = 120e6;

// First version of each update → its wallpaper pack (minecraft.net/collectibles).
// Newest first; a version belongs to the first line it is not older than.
const UPDATES = [
  ['26.4', 'deep-freeze', 'wallpapers_deep_freeze_drop'],
  ['26.3', 'wilderness-bound', 'wallpapers_wilderness_bound_drop'],
  ['26.2', 'chaos-cubed', 'wallpapers_chaos_cubed_drop'],
  ['26.1', 'tiny-takeover', 'wallpapers_tiny_takeover_drop'],
  ['1.21.11', 'mounts-of-mayhem', 'wallpapers_mounts_of_mayhem_drop'],
  ['1.21.9', 'copper-age', 'wallpapers_the_copper_age_drop-1'],
  ['1.21.6', 'chase-the-skies', 'wallpapers_chase_the_skies_update'],
  ['1.21.5', 'spring-to-life', 'wallpapers_spring_to_life_update'],
  ['1.21.4', 'garden-awakens', 'wallpapers_the_garden_awakens_update'],
  ['1.21.2', 'bundles-of-bravery', 'wallpapers_bundles_of_bravery'],
  ['1.21', 'tricky-trials', 'wallpapers_tricky_trials_update2'],
  ['1.20', 'trails-and-tales', 'Minecraft_Trails_and_Tales_.Net'],
  ['1.19', 'wild-update', 'wallpaper_minecraft_wild_update'],
  ['1.18', 'caves-and-cliffs-2', 'wallpapers_minecraft_caves_cliffs(part2)'],
  ['1.17', 'caves-and-cliffs-1', 'wallpapers_minecraft_caves_cliffs(part1)'],
  ['1.16', 'nether-update', 'wallpapers_minecraft_nether_update'],
  ['1.15', 'buzzy-bees', 'wallpapers_minecraft_buzzybees'],
  ['1.14', 'village-and-pillage', 'wallpapers_minecraft_village_pillage'],
  ['1.13', 'update-aquatic', 'wallpapers_minecraft_update_aquatic'],
  ['1.12', 'world-of-color', 'wallpapers_minecraft_world_color'],
  // These updates have no pack of their own: general Minecraft art.
  ['1.11', 'island', 'wallpapers_minecraft_island'],
  ['1.9', 'java-edition', 'wallpapers_minecraft_java_edition'],
  ['1.8', 'ocean-monument', 'wallpapers_minecraft_ocean_monument_'],
  ['0', 'mineshaft', 'wallpapers_minecraft_mineshaft'],
];
const NEWEST = '26.4';

const compare = (a, b) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; }
  return 0;
};
const numberOf = (v) => (v.match(/^\d+\.\d+(\.\d+)?/) || [])[0];
function updateOf(v) {
  const n = numberOf(v);
  if (!n || compare(n.split('.').slice(0, 2).join('.'), NEWEST) > 0) return null;
  return UPDATES.find(u => compare(n, u[0]) >= 0) || null;
}

// The files of a zip: [{ name, read() }].
function unzip(buf) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip');
  const files = [];
  let at = buf.readUInt32LE(end + 16);
  for (let i = buf.readUInt16LE(end + 10); i > 0; i--) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error('damaged zip');
    const method = buf.readUInt16LE(at + 10), size = buf.readUInt32LE(at + 20), start = buf.readUInt32LE(at + 42);
    const nameLen = buf.readUInt16LE(at + 28);
    files.push({
      name: buf.toString('utf-8', at + 46, at + 46 + nameLen),
      read() {
        const from = start + 30 + buf.readUInt16LE(start + 26) + buf.readUInt16LE(start + 28);
        const data = buf.subarray(from, from + size);
        return method === 0 ? data : zlib.inflateRawSync(data, { maxOutputLength: MAX });
      },
    });
    at += 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return files.filter(f => !f.name.startsWith('__MACOSX/'));
}
// The wide picture of a pack. Tiny Takeover also has plain ones of single
// animals, the Wild Update has packs inside its pack.
function pictureIn(buf, pack) {
  const files = unzip(buf);
  const inner = files.find(f => f.name === pack + '.zip');
  if (inner) return pictureIn(inner.read(), '');
  for (const size of ['2560x1440', '2058x1440', '1920x1080']) {
    const f = files.find(x => x.name.endsWith(size + '.png') && !/wallpaper_baby/.test(x.name));
    if (f) return f.read();
  }
  return null;
}

// dir: where they are kept. fetch: the one to use. jpeg(buffer, width)
// gives a JPEG no wider than that, or null when it is not a picture.
module.exports = function createVersionArt({ dir, fetch, jpeg, log }) {
  const missing = new Map();      // name → when Mojang had nothing for it
  const running = new Map();
  let feed = null, busy = 0;
  const queue = [];

  // null when there is no such page; throws when there is no connection.
  async function get(url, ms = 30000) {
    if (!url.startsWith('https:') || !HOSTS.has(new URL(url).hostname)) return null;
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 IceyClient' }, signal: AbortSignal.timeout(ms) });
    if (res.status === 404 || res.status === 410) return null;
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (+res.headers.get('content-length') > MAX) return null;
    return Buffer.from(await res.arrayBuffer());
  }
  async function fromPack(pack) {
    const zip = await get(PACKS + pack + '.zip', 10 * 60000);
    return zip && pictureIn(zip, pack);
  }
  async function fromArticle(v) {
    const page = /^\d+\.\d+(\.\d+)?$/.test(v) && await get(ARTICLE + v.replace(/\./g, '-'));
    const m = page && page.toString('utf-8').match(/property="og:image"\s+content="([^"]+)"/);
    return m ? get(new URL(m[1].replace(/&amp;/g, '&'), SITE).href) : null;
  }
  async function fromFeed(v) {
    feed = feed || get(FEED).then(b => JSON.parse(b.toString('utf-8')).entries || []);
    feed.catch(() => { feed = null; });
    const e = (await feed).find(x => x && x.version === v && x.image && x.image.url);
    return e ? get(new URL(e.image.url, FEED).href) : null;
  }

  // Two at a time: a pack is 5 to 60 MB.
  async function slot(job) {
    if (busy >= 2) await new Promise(go => queue.push(go)); else busy++;
    try { return await job(); } finally { const next = queue.shift(); if (next) next(); else busy--; }
  }
  const write = (file, data) => { fs.writeFileSync(file + '.tmp', data); fs.renameSync(file + '.tmp', file); };

  // { full, card }: the files with the picture of a version, or null.
  return function versionArt(version) {
    const v = String(version || '').trim();
    if (!/^[\w.\- ]{1,60}$/.test(v)) return Promise.resolve(null);
    const update = updateOf(v);
    const name = update ? update[1] : 'version-' + v.toLowerCase().replace(/[^a-z0-9.]+/g, '-');
    const files = { full: path.join(dir, name + '.jpg'), card: path.join(dir, name + '-card.jpg') };
    if (fs.existsSync(files.full) && fs.existsSync(files.card)) return Promise.resolve(files);
    if (Date.now() - (missing.get(name) || 0) < DAY) return Promise.resolve(null);
    if (running.has(name)) return running.get(name);
    const job = slot(async () => {
      try {
        const pic = update ? await fromPack(update[2]) : (await fromArticle(v)) || (await fromFeed(v));
        const full = pic && jpeg(pic, 2560), card = full && jpeg(pic, 960);
        if (!card) { missing.set(name, Date.now()); return null; }
        fs.mkdirSync(dir, { recursive: true });
        write(files.card, card);
        write(files.full, full);
        return files;
      } catch (e) {
        if (log) log('warn', '[ART] ' + v + ': ' + e.message);
        return null;
      }
    }).finally(() => running.delete(name));
    running.set(name, job);
    return job;
  };
};
