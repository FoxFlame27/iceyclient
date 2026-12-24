// Draws the cosmetics of cosmetics-data.js: as 3D models on the skin
// viewer (hats on the head, pets beside the player, with their movement
// and particles), as small pictures for the gallery, and capes as PNGs.
//
// The 3D viewer bundle exposes no THREE classes, so every class used
// here is taken from an object the viewer already made (the same trick
// as in character-rig.js).
const Cosmetics = {
  SLOTS: ['cape', 'hat', 'wings', 'pet'],
  items() { return (window.COSMETICS && window.COSMETICS.items) || []; },
  byId(id) { return this.items().find(i => i.id === id) || null; },

  // What the player wears: { cape, hat, pet }, each an id or null.
  // `cape` may also be 'custom' (their own PNG, kept in customCape).
  get() {
    const saved = (typeof SettingsManager !== 'undefined' && SettingsManager.get('cosmetics')) || {};
    const out = { cape: null, hat: null, wings: null, pet: null, customCape: typeof saved.customCape === 'string' ? saved.customCape : null };
    // The fish bowl used to be a hat; now the fish rides in a backpack.
    if (saved.hat === 'fishbowl' && !saved.wings && !saved.cape) saved.wings = 'aquarium_pack';
    for (const s of this.SLOTS) {
      const it = saved[s] && this.byId(saved[s]);
      if (it && it.slot === s) out[s] = it.id;
    }
    if (saved.cape === 'custom' && out.customCape) out.cape = 'custom';
    if (out.cape) out.wings = null;
    return out;
  },
  // Puts an item on: a cape and wings share the back, so one takes the
  // other off. Returns the slot that was emptied for it, if any.
  wear(cfg, slot, id) {
    cfg[slot] = id;
    const other = { cape: 'wings', wings: 'cape' }[slot];
    if (!id || !other || !cfg[other]) return null;
    cfg[other] = null;
    return other;
  },
  async save(cfg) { await SettingsManager.set('cosmetics', { ...cfg }); },

  // ── Colours ──
  _rgb(hex) { return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]; },
  _hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; },

  // One 16x16 tile per colour, mottled like a block texture, so a model
  // has one texel per pixel just as the game's own models do.
  _atlas(colours) {
    const cols = 8, rows = Math.max(1, Math.ceil(colours.length / cols));
    const c = document.createElement('canvas');
    c.width = cols * 16; c.height = rows * 16;
    const g = c.getContext('2d');
    const img = g.createImageData(c.width, c.height);
    colours.forEach((hex, i) => {
      const [r, gg, b] = this._rgb(hex);
      const ox = (i % cols) * 16, oy = Math.floor(i / cols) * 16;
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const n = this._hash(x, y, i + 7);
        const k = 0.9 + n * 0.17 + (this._hash(x >> 1, y >> 1, i + 91) - 0.5) * 0.08;
        const p = ((oy + y) * c.width + ox + x) * 4;
        img.data[p] = Math.min(255, r * k); img.data[p + 1] = Math.min(255, gg * k); img.data[p + 2] = Math.min(255, b * k); img.data[p + 3] = 255;
      }
    });
    g.putImageData(img, 0, 0);
    return { canvas: c, cols, rows, index: new Map(colours.map((h, i) => [h, i])) };
  },

  // Box faces: normal, four corners (counter-clockwise from outside) as
  // picks of the box's min/max, and which two sizes the face spans.
  _FACES: [
    { n: [1, 0, 0],  v: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], d: [5, 4] },
    { n: [-1, 0, 0], v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], d: [5, 4] },
    { n: [0, 1, 0],  v: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], d: [3, 5] },
    { n: [0, -1, 0], v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], d: [3, 5] },
    { n: [0, 0, 1],  v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], d: [3, 4] },
    { n: [0, 0, -1], v: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], d: [3, 4] },
  ],

  // Boxes of a baked model (see cosmetics-data.js) as one geometry.
  _bakedGeometry(viewer, boxes, W, H, flipY) {
    const pos = [], nor = [], uv = [], idx = [];
    for (const b of boxes) {
      const lo = b.p, hi = [b.p[0] + b.p[3], b.p[1] + b.p[4], b.p[2] + b.p[5]];
      this._FACES.forEach((f, fi) => {
        const r = b.uv[fi];
        if (!r) return;
        const base = pos.length / 3, V = (y) => flipY ? 1 - y / H : y / H;
        f.v.forEach(c => { pos.push(c[0] ? hi[0] : lo[0], c[1] ? hi[1] : lo[1], c[2] ? hi[2] : lo[2]); nor.push(f.n[0], f.n[1], f.n[2]); });
        const u0 = r[0] / W, u1 = (r[0] + r[2]) / W, v0 = V(r[1] + r[3]), v1 = V(r[1]);
        uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      });
    }
    return this._toGeometry(viewer, pos, nor, uv, idx);
  },
  _toGeometry(viewer, pos, nor, uv, idx) {
    const box = viewer.playerObject.skin.head.innerLayer.geometry;
    const Geometry = Object.getPrototypeOf(box.constructor);
    const Attribute = box.attributes.position.constructor;
    const geometry = new Geometry();
    geometry.setAttribute('position', new Attribute(pos, 3));
    geometry.setAttribute('normal', new Attribute(nor, 3));
    geometry.setAttribute('uv', new Attribute(uv, 2));
    geometry.setIndex(idx);
    return geometry;
  },

  _geometry(viewer, boxes, atlas, flipY) {
    const pos = [], nor = [], uv = [], idx = [];
    const W = atlas.canvas.width, H = atlas.canvas.height;
    boxes.forEach((b, bi) => {
      const ci = atlas.index.get(b[6]) || 0;
      const tx = (ci % atlas.cols) * 16, ty = Math.floor(ci / atlas.cols) * 16;
      const lo = [b[0], b[1], b[2]], hi = [b[0] + b[3], b[1] + b[4], b[2] + b[5]];
      this._FACES.forEach((f, fi) => {
        const a = Math.min(16, Math.max(0.5, b[f.d[0]])), h = Math.min(16, Math.max(0.5, b[f.d[1]]));
        const ox = Math.floor(this._hash(bi, fi, 3) * (16 - a + 0.999)), oy = Math.floor(this._hash(fi, bi, 5) * (16 - h + 0.999));
        const u0 = (tx + ox) / W, u1 = (tx + ox + a) / W;
        const y0 = ty + oy + h, y1 = ty + oy;                       // canvas rows: bottom and top of the face
        const v0 = flipY ? 1 - y0 / H : y0 / H, v1 = flipY ? 1 - y1 / H : y1 / H;
        const base = pos.length / 3;
        f.v.forEach(c => { pos.push(c[0] ? hi[0] : lo[0], c[1] ? hi[1] : lo[1], c[2] ? hi[2] : lo[2]); nor.push(f.n[0], f.n[1], f.n[2]); });
        uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      });
    });
    const box = viewer.playerObject.skin.head.innerLayer.geometry;
    const Geometry = Object.getPrototypeOf(box.constructor);
    const Attribute = box.attributes.position.constructor;
    const geometry = new Geometry();
    geometry.setAttribute('position', new Attribute(pos, 3));
    geometry.setAttribute('normal', new Attribute(nor, 3));
    geometry.setAttribute('uv', new Attribute(uv, 2));
    geometry.setIndex(idx);
    return geometry;
  },

  _material(viewer, texture, glow, alpha) {
    const m = viewer.playerObject.skin.head.innerLayer.material.clone();
    m.map = texture;
    m.alphaTest = 0.1;
    m.transparent = alpha != null;
    if (alpha != null) { m.opacity = alpha; m.depthWrite = false; m.alphaTest = 0.01; }
    m.side = 2;
    // Glowing parts show their own colour whatever the light, not brighter than it.
    if (glow && m.emissive) { m.color.setScalar(0.18); m.emissive.setRGB(1, 1, 1); m.emissiveMap = texture; m.emissiveIntensity = 0.85; }
    return m;
  },

  // ── A model on the viewer ──
  _build(viewer, item) {
    const skin = viewer.playerObject.skin;
    const Group = Object.getPrototypeOf(skin.head.constructor);
    const Mesh = skin.head.innerLayer.constructor;
    const baked = window.COSMETICS.bake(item);
    const c = document.createElement('canvas');
    c.width = baked.w; c.height = baked.h;
    const g2 = c.getContext('2d'), img = g2.createImageData(baked.w, baked.h);
    img.data.set(baked.px); g2.putImageData(img, 0, 0);
    const texture = CharacterRig._texture(viewer, c);
    texture.generateMipmaps = false;
    const trash = [texture];
    const root = new Group();
    const parts = [];
    for (const p of baked.parts) {
      const g = new Group();
      g.rotation.order = 'YXZ';
      g.position.set(p.pivot[0], p.pivot[1], p.pivot[2]);
      for (const glow of [false, true]) {
        const boxes = p.boxes.filter(b => b.glow === glow);
        if (!boxes.length) continue;
        const geometry = this._bakedGeometry(viewer, boxes, baked.w, baked.h, texture.flipY);
        const material = this._material(viewer, texture, glow, p.alpha);
        const mesh = new Mesh(geometry, material);
        if (p.alpha != null) mesh.renderOrder = 2;
        g.add(mesh);
        trash.push(geometry, material);
      }
      (p.parent < 0 ? root : parts[p.parent].group).add(g);
      parts.push({ group: g, pivot: p.pivot, rot: p.rot, anim: p.anim });
    }
    (item.mount === 'head' ? skin.head : skin).add(root);
    return { item, root, parts, trash, emit: (item.particles || []).map(e => ({ ...e, acc: 0 })) };
  },

  _place(model, t) {
    const it = model.item, r = model.root, s = it.scale || 1;
    r.scale.set(s, s, s);
    if (it.mount === 'float') {
      const o = it.offset || [11.5, 5, 1.5];
      r.position.set(o[0], o[1], o[2]);
      r.rotation.y = -0.35 + Math.sin(t * 0.7) * 0.12;
    } else if (it.mount === 'shoulder') {
      r.position.set(7, 0, 0.5);
      r.rotation.y = -0.15;
    } else if (it.mount === 'orbit') {
      const a = t * 1.5;
      const o = it.offset || [11, 6];
      r.position.set(Math.sin(a) * o[0], o[1] + Math.sin(t * 2.3) * 1.3, Math.cos(a) * o[0]);
      r.rotation.y = a + Math.PI / 2;
    } else if (it.mount === 'ground') {
      let y = -24;
      if (it.hop) {
        const k = Math.abs(Math.sin(t * it.hop.speed));
        y += k * it.hop.h;
        const squash = 1 - 0.26 * Math.pow(1 - k, 4);
        r.scale.set(s * (2 - squash), s * squash, s * (2 - squash));
      }
      r.position.set(12, y, 1);
      r.rotation.y = -0.3;
    }
    for (const p of model.parts) {
      const g = p.group;
      let y = p.pivot[1], sc = 1, vis = true;
      g.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
      for (const a of p.anim) {
        const ph = a.phase || 0;
        if (a.t === 'spin') g.rotation[a.axis] += t * a.speed + ph;
        else if (a.t === 'swing') g.rotation[a.axis] += Math.sin(t * a.speed + ph) * a.amp;
        else if (a.t === 'bob') y += Math.sin(t * a.speed + ph) * a.amp;
        else if (a.t === 'pulse') sc = 1 + Math.sin(t * a.speed + ph) * a.amp;
        else if (a.t === 'hopstretch') y += Math.pow(Math.abs(Math.sin(t * it.hop.speed)), 2) * a.amp;
        else if (a.t === 'blink') vis = ((t + ph) % a.period) < a.on;
      }
      g.position.y = y;
      g.scale.set(sc, sc, sc);
      g.visible = vis;
    }
  },

  // ── Particles ── the game's kinds, drawn as small cubes of light.
  // v: speed in pixels a second, spread: how far they scatter, life in seconds.
  _FX: {
    flame:           { c: ['#ffd75a', '#ff9a14', '#ff5a14'], glow: 1, v: [0, 5, 0], spread: 1.2, life: 0.7, size: 0.9 },
    soul_fire_flame: { c: ['#5ff0ff', '#22c7dc', '#d8ffff'], glow: 1, v: [0, 5, 0], spread: 1.2, life: 0.8, size: 0.9 },
    smoke:           { c: ['#4a4a4a', '#6a6a6a', '#2e2e2e'], v: [0, 4, 0], spread: 1, life: 1.3, size: 1.1 },
    cloud:           { c: ['#ffffff', '#e2e2e2'], v: [0, -1.5, 0], spread: 1.6, life: 1.2, size: 0.9 },
    portal:          { c: ['#b44dff', '#7a1fd6', '#e0b3ff'], glow: 1, v: [0, -2.5, 0], spread: 5, life: 0.9, size: 0.6 },
    dragon_breath:   { c: ['#d24dff', '#a11fd6', '#f0a3ff'], glow: 1, v: [0, 1, 0], spread: 2.6, life: 1.1, size: 0.8 },
    witch:           { c: ['#a64dff', '#d9a3ff', '#7a1fd6'], glow: 1, v: [0, 3, 0], spread: 2, life: 0.9, size: 0.6 },
    end_rod:         { c: ['#ffffff', '#fff3d6'], glow: 1, v: [0, 1.2, 0], spread: 1.4, life: 1.3, size: 0.5 },
    cherry_leaves:   { c: ['#ffb7d5', '#ff8fc0', '#ffd6e8'], v: [0, -4, 0], spread: 2.4, life: 1.9, size: 0.8 },
    snowflake:       { c: ['#ffffff', '#e6f3ff'], v: [0, -3.5, 0], spread: 2.2, life: 1.8, size: 0.6 },
    dust:            { c: ['#ff2b2b', '#c81e1e'], glow: 1, v: [0, -1.5, 0], spread: 2.6, life: 0.9, size: 0.6 },
    electric_spark:  { c: ['#fff7a8', '#ffffff'], glow: 1, v: [0, 0, 0], spread: 10, life: 0.22, size: 0.5 },
    rain:            { c: ['#5a8dff', '#8fb4ff'], v: [0, -17, 0], spread: 0.3, life: 0.8, size: [0.3, 1.5, 0.3] },
    note:            { c: ['#ff4d4d', '#4dff6a', '#4da6ff', '#ffd24d', '#d24dff'], glow: 1, v: [0, 4, 0], spread: 1.4, life: 1.2, size: 0.9 },
    heart:           { c: ['#ff4d6d'], glow: 1, v: [0, 3, 0], spread: 0.8, life: 1.5, size: 1.1 },
    honey:           { c: ['#f6a81c', '#ffcf5a'], v: [0, -9, 0], spread: 0.2, life: 0.9, size: 0.6 },
    enchant:         { c: ['#e6dcff', '#b9a6ff', '#ffffff'], glow: 1, v: [0, -4, 0], spread: 5, life: 0.9, size: 0.55 },
    sculk_soul:      { c: ['#2fe0d4', '#8ffff5', '#0f8f95'], glow: 1, v: [0, 4, 0], spread: 1.4, life: 1.3, size: 1 },
    item_slime:      { c: ['#7fd66a', '#5fae4c'], v: [0, 1, 0], spread: 5, life: 0.6, size: 0.7 },
    soul:            { c: ['#7fe9f0', '#d8ffff'], glow: 1, v: [0, 3, 0], spread: 1.5, life: 1.5, size: 0.7 },
  },

  _fx(viewer) {
    if (viewer.__cosFx) return viewer.__cosFx;
    const colours = [...new Set(Object.values(this._FX).flatMap(f => f.c))];
    const atlas = this._atlas(colours);
    const texture = CharacterRig._texture(viewer, atlas.canvas);
    const fx = { atlas, texture, geo: new Map(), mat: [this._material(viewer, texture, 0), this._material(viewer, texture, 1)], live: [], pool: [] };
    return (viewer.__cosFx = fx);
  },

  _spawn(viewer, model, emitter) {
    const spec = this._FX[emitter.type];
    if (!spec) return;
    const fx = this._fx(viewer);
    const skin = viewer.playerObject.skin;
    const colour = spec.c[Math.floor(Math.random() * spec.c.length)];
    let geometry = fx.geo.get(colour);
    if (!geometry) { geometry = this._geometry(viewer, [[-0.5, -0.5, -0.5, 1, 1, 1, colour, 0]], fx.atlas, fx.texture.flipY); fx.geo.set(colour, geometry); }
    const pt = emitter.pts[Math.floor(Math.random() * emitter.pts.length)];
    const v = new skin.position.constructor(pt[0], pt[1], pt[2]);
    model.root.updateWorldMatrix(true, false);
    model.root.localToWorld(v);
    skin.worldToLocal(v);
    let p = fx.pool.pop();
    if (!p) { p = { mesh: new skin.head.innerLayer.constructor(geometry, fx.mat[0]) }; }
    p.mesh.geometry = geometry;
    p.mesh.material = fx.mat[spec.glow ? 1 : 0];
    const jitter = () => (Math.random() - 0.5) * 0.9;
    p.mesh.position.set(v.x + jitter(), v.y + jitter(), v.z + jitter());
    const sp = spec.spread;
    p.vx = spec.v[0] + (Math.random() - 0.5) * sp; p.vy = spec.v[1] + (Math.random() - 0.5) * sp * 0.5; p.vz = spec.v[2] + (Math.random() - 0.5) * sp;
    p.age = 0; p.life = spec.life * (0.75 + Math.random() * 0.5); p.size = spec.size; p.sway = (emitter.type === 'cherry_leaves' || emitter.type === 'snowflake') ? Math.random() * 6.3 : -1;
    skin.add(p.mesh);
    fx.live.push(p);
  },

  _stepFx(viewer, dt) {
    const fx = viewer.__cosFx;
    if (!fx) return;
    for (let i = fx.live.length - 1; i >= 0; i--) {
      const p = fx.live[i];
      p.age += dt;
      if (p.age >= p.life) { if (p.mesh.parent) p.mesh.parent.remove(p.mesh); fx.pool.push(p); fx.live.splice(i, 1); continue; }
      const m = p.mesh;
      m.position.x += (p.vx + (p.sway >= 0 ? Math.sin(p.age * 4 + p.sway) * 3 : 0)) * dt;
      m.position.y += p.vy * dt;
      m.position.z += p.vz * dt;
      const k = 1 - p.age / p.life, fade = Math.min(1, k * 2.2);
      if (Array.isArray(p.size)) m.scale.set(p.size[0], p.size[1], p.size[2]);
      else m.scale.set(p.size * fade * 1.4, p.size * fade * 1.4, p.size * fade * 1.4);
    }
  },

  // ── Putting cosmetics on a viewer ── { cape, hat, pet } → ids or null.
  // Safe to call again with another choice.
  async apply(viewer, wear, customCape) {
    if (!viewer || !viewer.playerObject) return;
    this._removeModels(viewer);
    viewer.__cos = [];
    for (const slot of ['hat', 'wings', 'pet']) {
      const it = wear[slot] && this.byId(wear[slot]);
      if (!it) continue;
      try { viewer.__cos.push(this._build(viewer, it)); } catch (e) { console.warn('[cosmetics] model failed:', it.id, e); }
    }
    viewer.playerObject.__cosBack = viewer.__cos.filter(m => m.item.mount === 'back');      // an emote moves these with the body
    if (!viewer.__cosFrame) {
      let last = performance.now();
      const t0 = last;
      const loop = (now) => {
        if (!viewer.playerObject) { viewer.__cosFrame = 0; return; }
        viewer.__cosFrame = requestAnimationFrame(loop);
        const dt = Math.min(0.05, (now - last) / 1000); last = now;
        if (viewer.renderPaused) return;            // nobody sees it
        const t = (now - t0) / 1000;
        for (const m of viewer.__cos || []) {
          this._place(m, t);
          for (const e of m.emit) { e.acc += e.rate * dt; while (e.acc >= 1) { e.acc -= 1; this._spawn(viewer, m, e); } }
        }
        this._stepFx(viewer, dt);
      };
      viewer.__cosFrame = requestAnimationFrame(loop);
    }
    const capeKey = wear.cape === 'custom' ? 'custom:' + (customCape || '').length : (wear.cape || '');
    if (viewer.__cosCape !== capeKey) {
      viewer.__cosCape = capeKey;
      try {
        const url = wear.cape === 'custom' ? customCape : (wear.cape && this.byId(wear.cape) ? this.capeCanvas(this.byId(wear.cape)).toDataURL('image/png') : null);
        if (url) await viewer.loadCape(url, { backEquipment: 'cape' }); else viewer.loadCape(null);
      } catch (e) { console.warn('[cosmetics] cape failed:', e); }
    }
  },

  _removeModels(viewer) {
    for (const m of (viewer && viewer.__cos) || []) {
      try { if (m.root.parent) m.root.parent.remove(m.root); m.trash.forEach(x => x.dispose && x.dispose()); } catch (_) {}
    }
    if (viewer) viewer.__cos = [];
  },

  clear(viewer) {
    if (!viewer) return;
    if (viewer.__cosFrame) { cancelAnimationFrame(viewer.__cosFrame); viewer.__cosFrame = 0; }
    this._removeModels(viewer);
    const fx = viewer.__cosFx;
    if (fx) {
      try {
        fx.live.forEach(p => p.mesh.parent && p.mesh.parent.remove(p.mesh));
        fx.geo.forEach(g => g.dispose()); fx.mat.forEach(m => m.dispose()); fx.texture.dispose();
      } catch (_) {}
      viewer.__cosFx = null;
    }
  },

  // ── Capes ──
  // The 20x32 drawing of a cape (40x64 for an `hd` one), one fillStyle per pixel.
  capePixels(item) {
    const px = [], k = item.hd ? 2 : 1;
    for (let y = 0; y < 32 * k; y++) { const row = []; for (let x = 0; x < 20 * k; x++) row.push(item.bg(x, y)); px.push(row); }
    const [ax, ay] = item.at || [0, 0];
    (item.art || []).forEach((line, j) => { for (let i = 0; i < line.length; i++) { const c = item.pal[line[i]]; if (c && px[ay + j] && ax + i < 20) px[ay + j][ax + i] = c; } });
    return px;
  },

  // The cape as the game wants it: 128x64, twice the classic layout, and twice that again for an `hd` one.
  capeCanvas(item) {
    if (item.__canvas) return item.__canvas;
    const px = this.capePixels(item), k = item.hd ? 2 : 1, W = 20 * k, H = 32 * k, E = 2 * k;
    const c = document.createElement('canvas');
    c.width = 128 * k; c.height = 64 * k;
    const g = c.getContext('2d');
    const dark = (hex, m) => { const [r, gg, b] = this._rgb(hex); return `rgb(${Math.round(r * m)},${Math.round(gg * m)},${Math.round(b * m)})`; };
    // Cloth everywhere first (the elytra part of the sheet uses it too).
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { g.fillStyle = dark(item.bg(x % W, y % H), 0.82); g.fillRect(x, y, 1, 1); }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      g.fillStyle = px[y][x]; g.fillRect(E + x, E + y, 1, 1);                               // outside
      g.fillStyle = dark(item.bg(x, y), 0.6); g.fillRect(W + E * 2 + x, E + y, 1, 1);       // lining
    }
    for (let y = 0; y < H; y++) { g.fillStyle = dark(px[y][0], 0.8); g.fillRect(0, E + y, E, 1); g.fillStyle = dark(px[y][W - 1], 0.8); g.fillRect(W + E, E + y, E, 1); }
    for (let x = 0; x < W; x++) { g.fillStyle = dark(px[0][x], 0.9); g.fillRect(E + x, 0, 1, E); g.fillStyle = dark(px[H - 1][x], 0.7); g.fillRect(W + E + x, 0, 1, E); }
    return (item.__canvas = c);
  },

  async capeBytes(item) {
    const blob = await new Promise(r => this.capeCanvas(item).toBlob(r, 'image/png'));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  },

  // ── Gallery pictures ──
  // A cape is its drawing; a model is drawn from the front-right, three
  // faces a box, far boxes first.
  thumb(item, canvas) {
    const g = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    g.clearRect(0, 0, W, H);
    g.imageSmoothingEnabled = false;
    if (item.slot === 'cape') {
      const px = this.capePixels(item);
      const w = px[0].length, h = px.length, s = Math.floor(Math.min(W / 20, H / 32)) * 20 / w;
      const ox = Math.round((W - w * s) / 2), oy = Math.round((H - h * s) / 2), at = (v) => Math.round(v * s);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { g.fillStyle = px[y][x]; g.fillRect(ox + at(x), oy + at(y), at(x + 1) - at(x), at(y + 1) - at(y)); }
      return;
    }
    const url = this._pics.get(item.id);
    if (!url) return;
    const img = new Image();
    img.onload = () => { g.clearRect(0, 0, W, H); g.drawImage(img, 0, 0, W, H); };
    img.src = url;
  },

  // Pictures of the hats and pets, made once with a small 3D view of
  // their own: the real model from the front-left, fitted to the frame.
  _pics: new Map(),
  // A few at a time, so the page never stands still while they are made;
  // each(item) is called as soon as an item's picture is there.
  async makePictures(size, each) {
    const todo = this.items().filter(i => i.slot !== 'cape' && !this._pics.has(i.id));
    if (!todo.length || !window.skinview3d) return;
    const canvas = document.createElement('canvas');
    const v = new skinview3d.SkinViewer({ canvas, width: size, height: size, renderPaused: true, pixelRatio: 1 });
    try {
      const skin = document.createElement('canvas'); skin.width = skin.height = 64;
      const sg = skin.getContext('2d');
      for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) { const k = this._hash(x, y, 4); sg.fillStyle = k < 0.25 ? '#55617a' : k > 0.8 ? '#647190' : '#5d6984'; sg.fillRect(x, y, 1, 1); }
      await v.loadSkin(skin, { model: 'default' });
      v.globalLight.intensity = 2.6; v.cameraLight.intensity = 1.1;
      let since = performance.now();
      for (const it of todo) {
        if (!this._pics.has(it.id)) {
          this.renderItem(v, it, it.mount === 'back' ? Math.PI - 0.35 : 0.6);
          this._pics.set(it.id, canvas.toDataURL('image/png'));
        }
        if (each) each(it);
        if (performance.now() - since > 14) { await new Promise(r => setTimeout(r, 0)); since = performance.now(); }
      }
    } finally { v.dispose(); }
  },

  // One still of an item, filling the view. yaw: which way it is turned.
  renderItem(v, it, yaw, time) {
    const s = v.playerObject.skin;
    for (const n of ['body', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg']) s[n].visible = false;
    s.head.innerLayer.visible = false; s.head.outerLayer.visible = false;
    if (v.playerObject.cape) v.playerObject.cape.visible = false;
    const m = this._build(v, it);
    try {
      this._place(m, time == null ? 0.05 : time);
      const k = it.scale || 1;
      m.root.position.set(0, 0, 0); m.root.rotation.set(0, 0, 0); m.root.scale.set(k, k, k);
      v.fov = 9;                                   // nearly flat, like the game's inventory pictures
      const w = v.playerWrapper;
      w.position.set(0, 0, 0); w.scale.set(1, 1, 1); w.rotation.set(0.36, yaw, 0);
      w.updateMatrixWorld(true);
      const lo = [1e9, 1e9], hi = [-1e9, -1e9], V = s.position.constructor;
      const add = (o, x, y, z) => { const p = o.localToWorld(new V(x, y, z)); lo[0] = Math.min(lo[0], p.x); hi[0] = Math.max(hi[0], p.x); lo[1] = Math.min(lo[1], p.y); hi[1] = Math.max(hi[1], p.y); };
      const baked = window.COSMETICS.bake(it);
      baked.parts.forEach((p, i) => p.boxes.forEach(b => { for (let c = 0; c < 8; c++) add(m.parts[i].group, b.p[0] + (c & 1 ? b.p[3] : 0), Math.min(b.p[1] + (c & 2 ? b.p[4] : 0), 14), b.p[2] + (c & 4 ? b.p[5] : 0)); }));
      const view = 2 * v.camera.position.length() * Math.tan(v.fov * Math.PI / 360);
      const f = view * 0.94 / Math.max(hi[0] - lo[0], hi[1] - lo[1]);
      w.scale.set(f, f, f);
      w.position.set(-(lo[0] + hi[0]) / 2 * f, -(lo[1] + hi[1]) / 2 * f, 0);
      v.render();
    } finally {
      if (m.root.parent) m.root.parent.remove(m.root);
      m.trash.forEach(x => x.dispose && x.dispose());
    }
  },
};
