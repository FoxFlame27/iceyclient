// Writes the emotes of src/utils/emotes-data.js and the hats and pets of src/utils/cosmetics-data.js for the mod: the
// models as one JSON and one texture PNG each, the same pixels the
// launcher shows. Run after every change to that file:
//   ELECTRON_RUN_AS_NODE=1 "<Icey Client binary>" tools/export-cosmetics.js
const fs = require('fs'), path = require('path'), zlib = require('zlib');
global.window = {};
require(path.join(__dirname, '..', 'src', 'utils', 'cosmetics-data.js'));
require(path.join(__dirname, '..', 'src', 'utils', 'emotes-data.js'));
const assets = path.join(__dirname, '..', 'mod', 'src', 'main', 'resources', 'assets', 'iceymod');
const texDir = path.join(assets, 'textures', 'cosmetics');
fs.mkdirSync(texDir, { recursive: true });
const r = (n) => Math.round(n * 1000) / 1000;
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8 + d.length + 4); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), 8 + d.length); return o; };
function png(w, h, px) {
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) Buffer.from(px.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
// The game menus draw a model box by box, without depth. What of a side lies
// inside another solid box of the same part would then cover things (the eyes
// of pets came and went), so it is left out there: `cut` has, for such a side,
// the pieces that can be seen, [u0,v0,u1,v1] in 0..1 from its top left corner.
const SIDE = [[[1, 1, 1], 2, 1], [[0, 1, 0], 2, 1], [[0, 1, 0], 0, 2], [[0, 0, 1], 0, 2], [[0, 1, 1], 0, 1], [[1, 1, 0], 0, 1]];
function solidBox(b, x) {
  return x.uv.every(uv => { if (!uv) return false; for (let y = 0; y < uv[3]; y++) for (let i = 0; i < uv[2]; i++) if (b.px[((uv[1] + y) * b.w + uv[0] + i) * 4 + 3] < 250) return false; return true; });
}
function cuts(b, p) {
  if (p.alpha != null && p.alpha >= 0) return p.boxes.map(() => undefined);
  const solid = p.boxes.map(x => solidBox(b, x));
  return p.boxes.map((x, me) => {
    let cut;
    if (x.uv[4] && !x.uv[5]) return undefined;                 // a flat sheet
    SIDE.forEach(([from, U, V], f) => {
      if (!x.uv[f]) return;
      const a = f >> 1, E = x.p, plane = E[a] + (f % 2 ? 0 : E[a + 3]);
      let left = [[0, 0, 1, 1]];
      p.boxes.forEach((o, i) => {
        const q = o.p;
        if (i === me || !solid[i] || !(q[a] + 0.02 < plane && plane < q[a] + q[a + 3] - 0.02)) return;
        const span = (k) => { const s = E[k] + from[k] * E[k + 3], d = from[k] ? -E[k + 3] : E[k + 3], m = (q[k] - s) / d, n = (q[k] + q[k + 3] - s) / d; return [Math.min(m, n), Math.max(m, n)]; };
        const [a0, a1] = span(U), [b0, b1] = span(V), next = [];
        for (const c of left) {
          const x0 = Math.max(c[0], a0), x1 = Math.min(c[2], a1), y0 = Math.max(c[1], b0), y1 = Math.min(c[3], b1);
          if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4) { next.push(c); continue; }
          if (y0 - c[1] > 1e-3) next.push([c[0], c[1], c[2], y0]);
          if (c[3] - y1 > 1e-3) next.push([c[0], y1, c[2], c[3]]);
          if (x0 - c[0] > 1e-3) next.push([c[0], y0, x0, y1]);
          if (c[2] - x1 > 1e-3) next.push([x1, y0, c[2], y1]);
        }
        left = next;
      });
      if (left.length !== 1 || left[0].some((n, i) => n !== (i > 1 ? 1 : 0))) (cut = cut || {})[f] = left.map(c => c.map(r));
    });
    return cut;
  });
}
const items = window.COSMETICS.items.filter(i => i.slot !== 'cape').map(i => {
  const b = window.COSMETICS.bake(i);
  fs.writeFileSync(path.join(texDir, i.id + '.png'), png(b.w, b.h, b.px));
  return {
    id: i.id, slot: i.slot, mount: i.mount, offset: i.offset, scale: i.scale, hop: i.hop, still: i.still, tw: b.w, th: b.h, particles: i.particles || [],
    parts: b.parts.map(p => [p, cuts(b, p)]).map(([p, cut]) => ({ parent: p.parent, pivot: p.pivot.map(r), rot: p.rot.map(r), alpha: p.alpha, lean: p.lean, anim: p.anim.map(a => ({ ...a, phase: r(a.phase || 0) })),
      boxes: p.boxes.map((x, k) => ({ p: x.p.map(r), g: x.glow ? 1 : 0, uv: x.uv, cut: cut[k] })) })),
  };
});

// ── Pictures ── for the cards of the in-game Cosmetics screen: the model
// from the front (wings from behind), without perspective, 96x96.
const SZ = 96, OS = 3;
const CORN = [[[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]];
const NRM = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const mul = (a, b) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) o.push(a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + (j === 3 ? a[i * 4 + 3] : 0)); return o; };
const rot = (x, y, z) => { const [a, b, c, d, e, f] = [Math.cos(y), Math.sin(y), Math.cos(x), Math.sin(x), Math.cos(z), Math.sin(z)]; return mul(mul([a, 0, b, 0, 0, 1, 0, 0, -b, 0, a, 0], [1, 0, 0, 0, 0, c, -d, 0, 0, d, c, 0]), [e, -f, 0, 0, f, e, 0, 0, 0, 0, 1, 0]); };
const pt = (m, p) => [0, 1, 2].map(i => m[i * 4] * p[0] + m[i * 4 + 1] * p[1] + m[i * 4 + 2] * p[2] + m[i * 4 + 3]);
function picture(it) {
  const b = window.COSMETICS.bake(it), view = mul(rot(0.36, 0, 0), rot(0, it.mount === 'back' ? Math.PI - 0.35 : 0.6, 0)), quads = [], lo = [1e9, 1e9], hi = [-1e9, -1e9], ms = [];
  b.parts.forEach((p, i) => { const t = 0.05, r3 = p.rot.slice(); let y = p.pivot[1];
    for (const a of p.anim) { const ax = 'xyz'.indexOf(a.axis || 'y'), ph = a.phase || 0; if (a.t === 'spin') r3[ax] += t * a.speed + ph; else if (a.t === 'swing') r3[ax] += Math.sin(t * a.speed + ph) * a.amp; else if (a.t === 'bob') y += Math.sin(t * a.speed + ph) * a.amp; }
    const m = ms[i] = mul(mul(p.parent < 0 ? view : ms[p.parent], [1, 0, 0, p.pivot[0], 0, 1, 0, y, 0, 0, 1, p.pivot[2]]), rot(...r3));
    for (const x of p.boxes) CORN.forEach((c, f) => { if (!x.uv[f]) return;
      const q = c.map(k => pt(m, [x.p[0] + k[0] * x.p[3], x.p[1] + k[1] * x.p[4], x.p[2] + k[2] * x.p[5]])), n = pt(m, NRM[f]).map((v, k) => v - m[k * 4 + 3]);
      const flat = f === 4 && !x.uv[5];
      c.map(k2 => pt(m, [x.p[0] + k2[0] * x.p[3], k2[1] && x.p[4] > 9 && x.p[1] < 14 && it.slot === 'hat' ? Math.min(x.p[1] + x.p[4], Math.max(14, x.p[1] + 4)) : x.p[1] + k2[1] * x.p[4], x.p[2] + k2[2] * x.p[5]])).forEach(v => { for (let k = 0; k < 2; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); } });
      if (n[2] <= 0 && !flat) return;
      const l = x.glow ? 1 : 0.6 + 0.3 * Math.max(0, n[0] * -0.35 + n[1] * 0.35 + Math.abs(n[2]) * 0.87) + 0.14 * Math.max(0, n[1]);
      quads.push({ q, uv: x.uv[f], l, al: p.alpha == null ? 1 : p.alpha }); }); });
  const N = SZ * OS, k = N * 0.94 / Math.max(hi[0] - lo[0], hi[1] - lo[1]), Z = new Float32Array(N * N).fill(-1e9), C = new Float32Array(N * N * 4);
  quads.sort((x, y) => y.al - x.al || (x.q[0][2] + x.q[2][2]) - (y.q[0][2] + y.q[2][2]));
  for (const { q, uv, l, al } of quads) {
    const s2 = q.map(v => [N / 2 + (v[0] - (lo[0] + hi[0]) / 2) * k, N / 2 - (v[1] - (lo[1] + hi[1]) / 2) * k, v[2]]), [o, r1, , u1] = s2, ax = r1[0] - o[0], ay = r1[1] - o[1], bx = u1[0] - o[0], by = u1[1] - o[1], D = ax * by - ay * bx;
    if (Math.abs(D) < 1e-6) continue;
    const xs = s2.map(v => v[0]), ys = s2.map(v => v[1]);
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(N - 1, Math.max(...ys)); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(N - 1, Math.max(...xs)); x++) {
      const px = x + 0.5 - o[0], py = y + 0.5 - o[1], a = (px * by - py * bx) / D, c = (ax * py - ay * px) / D; if (a < 0 || a >= 1 || c < 0 || c >= 1) continue;
      const z = o[2] + a * (r1[2] - o[2]) + c * (u1[2] - o[2]), i = y * N + x; if (z < Z[i]) continue;
      const t = ((uv[1] + Math.floor((1 - c) * uv[3] - 1e-6)) * b.w + uv[0] + Math.floor(a * uv[2])) * 4, ta = b.px[t + 3] / 255 * al; if (!ta) continue;
      for (let h = 0; h < 3; h++) C[i * 4 + h] = Math.min(255, b.px[t + h] * l) * ta + C[i * 4 + h] * (1 - ta);
      C[i * 4 + 3] = ta + C[i * 4 + 3] * (1 - ta); if (al === 1) Z[i] = z;
    } }
  const out = new Uint8Array(SZ * SZ * 4);
  for (let y = 0; y < SZ; y++) for (let x = 0; x < SZ; x++) { const s4 = [0, 0, 0, 0]; for (let v = 0; v < OS; v++) for (let u = 0; u < OS; u++) for (let h = 0; h < 4; h++) s4[h] += C[((y * OS + v) * N + x * OS + u) * 4 + h]; const i = (y * SZ + x) * 4; if (s4[3]) for (let h = 0; h < 3; h++) out[i + h] = s4[h] / s4[3]; out[i + 3] = s4[3] / OS / OS * 255; }
  return out;
}
const iconDir = path.join(texDir, 'icon'), capeDir = path.join(texDir, 'cape');
fs.mkdirSync(iconDir, { recursive: true }); fs.mkdirSync(capeDir, { recursive: true });
for (const i of window.COSMETICS.items) if (i.slot !== 'cape') fs.writeFileSync(path.join(iconDir, i.id + '.png'), png(SZ, SZ, picture(i)));

// ── Capes ── the same sheet the launcher hands to the game: 128x64, twice that for an `hd` one
// (capeCanvas in src/utils/cosmetics.js, which has to stay the same).
for (const it of window.COSMETICS.items.filter(i => i.slot === 'cape')) {
  const k = it.hd ? 2 : 1, W = 20 * k, H = 32 * k, E = 2 * k, SW = 128 * k, SH = 64 * k;
  const px = [], C = new Uint8Array(SW * SH * 4), [ax, ay] = it.at || [0, 0];
  for (let y = 0; y < H; y++) px.push(Array.from({ length: W }, (_, x) => it.bg(x, y)));
  it.art.forEach((line, j) => { for (let i = 0; i < line.length; i++) { const c = it.pal[line[i]]; if (c && px[ay + j] && ax + i < W) px[ay + j][ax + i] = c; } });
  const put = (x, y, h, m, w = 1, hh = 1) => { for (let v = 0; v < hh; v++) for (let u = 0; u < w; u++) { const o = ((y + v) * SW + x + u) * 4; for (let c = 0; c < 3; c++) C[o + c] = Math.round(parseInt(h.slice(1 + c * 2, 3 + c * 2), 16) * m); C[o + 3] = 255; } };
  for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) put(x, y, it.bg(x % W, y % H), 0.82);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { put(E + x, E + y, px[y][x], 1); put(W + E * 2 + x, E + y, it.bg(x, y), 0.6); }
  for (let y = 0; y < H; y++) { put(0, E + y, px[y][0], 0.8, E); put(W + E, E + y, px[y][W - 1], 0.8, E); }
  for (let x = 0; x < W; x++) { put(E + x, 0, px[0][x], 0.9, 1, E); put(W + E + x, 0, px[H - 1][x], 0.7, 1, E); }
  fs.writeFileSync(path.join(capeDir, it.id + '.png'), png(SW, SH, C));
}
// Pictures of things that are gone.
const ids = new Set(window.COSMETICS.items.map(i => i.id + '.png'));
for (const d of [texDir, iconDir, capeDir]) for (const f of fs.readdirSync(d)) if (f.endsWith('.png') && !ids.has(f)) { fs.unlinkSync(path.join(d, f)); console.log('removed ' + f); }
const list = window.COSMETICS.items.map(i => ({ id: i.id, slot: i.slot, name: i.name, desc: i.desc }));

const out = path.join(assets, 'cosmetics.json');
fs.writeFileSync(out, JSON.stringify({ list, items }));
console.log(items.length + ' models, ' + fs.statSync(out).size + ' bytes, ' + items.reduce((n, i) => n + i.parts.reduce((m, p) => m + p.boxes.length, 0), 0) + ' boxes');

// ── Emotes ── every channel of the movement 24 times a second; one that
// never changes is written once, one that is never used not at all.
const emotes = window.EMOTES.list.map(e => {
  const n = Math.max(2, Math.round(e.len * 24)), ch = {}, r2 = (v) => Math.round(v * 100) / 100 + 0;
  const all = Array.from({ length: n + 1 }, (_, i) => window.EMOTES.pose(e, Math.min(e.len * i / n, e.len - 1e-6)));
  for (const c of window.EMOTES.CHANNELS) {
    const rows = all.map(p => p[c].map(r2));
    if (rows.every(v => v.every(x => x === 0))) continue;
    ch[c] = rows.every(v => v.every((x, i) => x === rows[0][i])) ? rows[0] : rows.flat();
  }
  return { id: e.id, name: e.name, desc: e.desc, len: e.len, loop: !!e.loop, move: [undefined, 'legs', 'glide', 'back'].indexOf(e.move), at: e.at, yaw: e.yaw == null ? -0.35 : e.yaw, ch };
});
fs.writeFileSync(path.join(assets, 'emotes.json'), JSON.stringify({ wheel: window.EMOTES.DEFAULT_WHEEL, list: emotes }));
console.log(emotes.length + ' emotes, ' + fs.statSync(path.join(assets, 'emotes.json')).size + ' bytes');
