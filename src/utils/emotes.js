// Plays the emotes of emotes-data.js on the 3D skin viewer, and keeps the
// player's wheel: the eight emotes the emote key offers in the game.
const Emotes = {
  items() { return (window.EMOTES && window.EMOTES.list) || []; },
  byId(id) { return window.EMOTES ? window.EMOTES.byId(id) : null; },

  // Eight places, each an id or null.
  wheel() {
    const saved = (typeof SettingsManager !== 'undefined' && SettingsManager.get('emotes')) || null;
    const from = saved && Array.isArray(saved.wheel) ? saved.wheel : window.EMOTES.DEFAULT_WHEEL;
    const seen = new Set();
    return Array.from({ length: window.EMOTES.WHEEL }, (_, i) => {
      const id = from[i];
      if (!this.byId(id) || seen.has(id)) return null;
      seen.add(id);
      return id;
    });
  },
  saveWheel(wheel) { return this._save({ wheel: [...wheel] }); },
  async _save(change) {
    const em = { wheel: this.wheel(), key: this.key(), ...change, at: Date.now() };
    await SettingsManager.set('emotes', em);
    try { await window.icey.setEmotes(em); } catch (e) { console.warn('[emotes] not handed to the game:', e); }
  },

  // The key that opens the wheel, by the game's name for it. Like the game's
  // it stands for a place on the keyboard; the label is what is printed there.
  key() {
    const saved = (typeof SettingsManager !== 'undefined' && SettingsManager.get('emotes')) || {};
    return saved.key || 'key.keyboard.z';
  },
  saveKey(key) { return this._save({ key }); },
  KEYS: { Comma: 'comma', Period: 'period', Slash: 'slash', Semicolon: 'semicolon', Quote: 'apostrophe', BracketLeft: 'left.bracket', BracketRight: 'right.bracket', Backslash: 'backslash',
    Minus: 'minus', Equal: 'equal', Backquote: 'grave.accent', Space: 'space', Tab: 'tab', Enter: 'enter', Backspace: 'backspace', Insert: 'insert', Delete: 'delete', Home: 'home', End: 'end',
    PageUp: 'page.up', PageDown: 'page.down', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', CapsLock: 'caps.lock',
    ShiftLeft: 'left.shift', ShiftRight: 'right.shift', ControlLeft: 'left.control', ControlRight: 'right.control', AltLeft: 'left.alt', AltRight: 'right.alt' },
  keyOf(code) {
    const m = /^(?:Key([A-Z])|Digit(\d)|(F(?:[1-9]|1[0-2]))|Numpad(\d))$/.exec(code);
    const n = m ? (m[4] ? 'keypad.' + m[4] : (m[1] || m[2] || m[3]).toLowerCase()) : this.KEYS[code];
    return n ? 'key.keyboard.' + n : null;
  },
  async keyLabel(key) {
    const n = String(key).replace(/^key\.(keyboard|mouse)\./, '');
    if (/^key\.mouse/.test(key)) return 'Mouse ' + n;
    if (n === 'unknown') return 'None';
    const code = /^[a-z]$/.test(n) ? 'Key' + n.toUpperCase() : /^\d$/.test(n) ? 'Digit' + n : Object.keys(this.KEYS).find(c => this.KEYS[c] === n);
    try {
      const here = (await navigator.keyboard.getLayoutMap()).get(code);
      if (here && here.trim()) return here.toUpperCase();
    } catch (_) {}
    return n.split('.').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
  },

  // The viewer's parts are placed directly; `weight` fades in from standing.
  // What sits on the back goes with the body, a pet stays where it is.
  pose(player, e, t, weight) {
    const s = player.skin, w = weight == null ? 1 : weight;
    const parts = window.EMOTES.parts(e, t);
    const put = (o, part, off, rest) => {
      const m = part.r, a = window.EMOTES.angles(m);
      const p = [0, 1, 2].map(r => part.p[r] + m[r * 3] * off[0] + m[r * 3 + 1] * off[1] + m[r * 3 + 2] * off[2]);
      o.rotation.order = 'ZYX';
      o.rotation.set(a[0] * w, a[1] * w, a[2] * w);
      o.position.set(rest[0] + (p[0] - rest[0]) * w, rest[1] + (p[1] - rest[1]) * w, rest[2] + (p[2] - rest[2]) * w);
    };
    put(s.head, parts.head, [0, 0, 0], [0, 0, 0]);
    put(s.body, parts.body, [0, -6, 0], [0, -6, 0]);
    put(s.rightArm, parts.ra, [0, 0, 0], [-5, -2, 0]);
    put(s.leftArm, parts.la, [0, 0, 0], [5, -2, 0]);
    put(s.rightLeg, parts.rl, [0, 0, 0], [-1.9, -12, 0]);
    put(s.leftLeg, parts.ll, [0, 0, 0], [1.9, -12, 0]);
    for (const m of player.__cosBack || []) put(m.root, parts.body, [0, 0, 0], [0, 0, 0]);
    const cape = player.cape;
    if (cape) {
      // The cape hangs at (0, 8, -2) of the player, its neck line; the skin's neck is at 8 as well.
      const m = parts.body.r, c = Math.cos(0.12), n = Math.sin(0.12);
      const back = [-1, 0, 0, 0, c, n, 0, n, -c];                       // turned round, hanging a little away
      const q = [0, 1, 2].flatMap(r => [0, 1, 2].map(j => m[r * 3] * back[j] + m[r * 3 + 1] * back[3 + j] + m[r * 3 + 2] * back[6 + j]));
      cape.rotation.order = 'ZYX';
      cape.rotation.set(...window.EMOTES.angles(q));
      const p = [0, 1, 2].map(r => parts.body.p[r] - 2 * m[r * 3 + 2]);
      cape.position.set(p[0], p[1] + 8, p[2]);
    }
  },

  // Back to standing: what skinview3d itself resets, and what it does not know about.
  rest(player) {
    const s = player.skin;
    for (const o of [s.head, s.body, s.rightArm, s.leftArm, s.rightLeg, s.leftLeg]) { o.rotation.order = 'XYZ'; o.position.x = 0; o.position.z = 0; }
    if (player.cape) { player.cape.rotation.order = 'XYZ'; player.cape.rotation.set(0, Math.PI, 0); player.cape.position.x = 0; }
    for (const m of player.__cosBack || []) { m.root.position.set(0, 0, 0); m.root.rotation.set(0, 0, 0); }
    player.resetJoints();
  },
};
