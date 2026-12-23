// The picture Mojang made for a Minecraft version, for the cards and the
// background of the launcher. They are not part of Icey: each one is
// fetched from Mojang the first time it is needed (the big picture above
// the version's article on minecraft.net, else the smaller one the
// official launcher shows) and kept on this computer.
const fs = require('fs');
const path = require('path');

const FEED = 'https://launchercontent.mojang.com/v2/javaPatchNotes.json';
const ARTICLE = 'https://www.minecraft.net/en-us/article/';
const HOSTS = new Set(['www.minecraft.net', 'launchercontent.mojang.com']);
const DAY = 24 * 3600 * 1000;

// Articles that are not called "minecraft-java-edition-<version>".
const NAMED = {
  '1.20.1': 'minecraft--java-edition-1-20-1',
  '1.20': 'trails-tales-update-out-today-java',
  '1.19': 'the-wild-update-out-today-java',
  '1.18': 'caves---cliffs--part-ii-out-today-java',
  '1.17': 'caves---cliffs--part-i-out-today-java',
  '1.16': 'nether-update-java',
  '1.13': 'update-aquatic-out-java',
  '1.12.2': 'minecraft-1122-released',
};

const isRelease = (v) => /^\d+\.\d+(\.\d+)?$/.test(v);
const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9.]+/g, '-');
const patch = (v) => +(v.split('.')[2] || 0);

// dir: where they are kept. fetch: the one to use. shrink(buffer) gives a
// JPEG no wider than a screen needs, or null when it is not a picture.
module.exports = function createVersionArt({ dir, fetch, shrink, log }) {
  const indexFile = path.join(dir, 'index.json');
  let index = null, feed = null;
  const running = new Map();

  const load = () => {
    if (!index) { try { index = JSON.parse(fs.readFileSync(indexFile, 'utf-8')) || {}; } catch (_) { index = {}; } }
    return index;
  };
  const save = () => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(indexFile + '.tmp', JSON.stringify(index));
    fs.renameSync(indexFile + '.tmp', indexFile);
  };

  // null when Mojang has no such page; throws when there is no connection.
  async function get(url, max) {
    if (!HOSTS.has(new URL(url).hostname) || !url.startsWith('https:')) return null;
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 IceyClient' }, signal: AbortSignal.timeout(20000) });
    if (res.status === 404 || res.status === 410) return null;
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > max ? null : buf;
  }

  function getFeed() {
    if (!feed) {
      feed = get(FEED, 8e6).then(b => new Map((JSON.parse(b.toString('utf-8')).entries || [])
        .filter(e => e && e.version && e.image && e.image.url)
        .map(e => [norm(e.version), new URL(e.image.url, FEED).href])));
      feed.catch(() => { feed = null; });
    }
    return feed;
  }

  async function fromArticle(v) {
    if (!isRelease(v)) return null;
    const page = await get(ARTICLE + (NAMED[v] || 'minecraft-java-edition-' + v.replace(/\./g, '-')), 8e6);
    const m = page && page.toString('utf-8').match(/property="og:image"\s+content="([^"]+)"/);
    if (!m) return null;
    const pic = await get(new URL(m[1].replace(/&amp;/g, '&'), ARTICLE).href, 25e6);
    return pic && shrink(pic);
  }
  async function fromFeed(v) {
    const url = (await getFeed()).get(norm(v));
    const pic = url && await get(url, 25e6);
    return pic ? shrink(pic) : null;
  }

  // Versions without a picture of their own take that of the closest
  // update they belong to: 1.14.4 that of 1.14, 1.12 that of 1.12.2.
  async function relatives(v) {
    const m = v.match(/^(\d+\.\d+)/);
    if (!m) return [];
    const at = isRelease(v) ? patch(v) : 0;
    const all = new Set([...(await getFeed()).keys(), ...Object.keys(NAMED)]);
    return [...all].filter(x => isRelease(x) && x !== v && (x === m[1] || x.startsWith(m[1] + '.')))
      .sort((a, b) => Math.abs(patch(a) - at) - Math.abs(patch(b) - at)).slice(0, 3);
  }

  async function find(v) {
    let failed = null;
    const attempt = async (f, x) => { try { return await f(x); } catch (e) { failed = e; return null; } };
    let jpg = await attempt(fromArticle, v) || await attempt(fromFeed, v);
    if (!jpg) for (const r of (await attempt(relatives, v)) || []) { jpg = await attempt(fromArticle, r) || await attempt(fromFeed, r); if (jpg) break; }
    if (!jpg && failed) throw failed;     // no connection: ask again next time
    return jpg;
  }

  // The file with the picture of a version, or null when there is none.
  return function versionArt(version) {
    const v = String(version || '').trim();
    if (!/^[\w.\- ]{1,60}$/.test(v)) return Promise.resolve(null);
    const known = load()[v];
    if (known && known.file && fs.existsSync(path.join(dir, known.file))) return Promise.resolve(path.join(dir, known.file));
    if (known && !known.file && Date.now() - known.at < DAY) return Promise.resolve(null);
    if (running.has(v)) return running.get(v);
    const job = (async () => {
      try {
        const jpg = await find(v);
        const file = jpg ? norm(v) + '.jpg' : null;
        fs.mkdirSync(dir, { recursive: true });
        if (file) { fs.writeFileSync(path.join(dir, file + '.tmp'), jpg); fs.renameSync(path.join(dir, file + '.tmp'), path.join(dir, file)); }
        load()[v] = { file, at: Date.now() };
        save();
        return file && path.join(dir, file);
      } catch (e) {
        if (log) log('warn', '[ART] ' + v + ': ' + e.message);
        return null;
      } finally { running.delete(v); }
    })();
    running.set(v, job);
    return job;
  };
};
