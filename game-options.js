// Minecraft's options.txt: reading it as keys and values, and carrying one
// installation's settings into another, also between Minecraft versions.
//
// Up to 1.12.2 a key bind is a number (LWJGL 2: W is 17, the left mouse
// button -100); since 1.13 it is a name ("key.keyboard.w"). One bind in the
// wrong form makes the game throw away the whole file, so binds are
// translated and, across that line, only settings both sides know go along.

const LWJGL2 = {
  escape: 1, 1: 2, 2: 3, 3: 4, 4: 5, 5: 6, 6: 7, 7: 8, 8: 9, 9: 10, 0: 11, minus: 12, equal: 13, backspace: 14, tab: 15,
  q: 16, w: 17, e: 18, r: 19, t: 20, y: 21, u: 22, i: 23, o: 24, p: 25, 'left.bracket': 26, 'right.bracket': 27, enter: 28, 'left.control': 29,
  a: 30, s: 31, d: 32, f: 33, g: 34, h: 35, j: 36, k: 37, l: 38, semicolon: 39, apostrophe: 40, 'grave.accent': 41, 'left.shift': 42, backslash: 43,
  z: 44, x: 45, c: 46, v: 47, b: 48, n: 49, m: 50, comma: 51, period: 52, slash: 53, 'right.shift': 54, 'keypad.multiply': 55, 'left.alt': 56, space: 57, 'caps.lock': 58,
  f1: 59, f2: 60, f3: 61, f4: 62, f5: 63, f6: 64, f7: 65, f8: 66, f9: 67, f10: 68, 'num.lock': 69, 'scroll.lock': 70,
  'keypad.7': 71, 'keypad.8': 72, 'keypad.9': 73, 'keypad.subtract': 74, 'keypad.4': 75, 'keypad.5': 76, 'keypad.6': 77, 'keypad.add': 78,
  'keypad.1': 79, 'keypad.2': 80, 'keypad.3': 81, 'keypad.0': 82, 'keypad.decimal': 83, f11: 87, f12: 88, f13: 100, f14: 101, f15: 102,
  'keypad.enter': 156, 'right.control': 157, 'keypad.divide': 181, 'right.alt': 184, pause: 197, home: 199, up: 200, 'page.up': 201, left: 203, right: 205,
  end: 207, down: 208, 'page.down': 209, insert: 210, delete: 211, 'left.win': 219, 'right.win': 220,
};
const OLD_TO_NEW = new Map(Object.entries(LWJGL2).map(([name, code]) => [String(code), 'key.keyboard.' + name]));
const NEW_TO_OLD = new Map(Object.entries(LWJGL2).map(([name, code]) => ['key.keyboard.' + name, String(code)]));
OLD_TO_NEW.set('0', 'key.keyboard.unknown'); NEW_TO_OLD.set('key.keyboard.unknown', '0');
[['left', 0], ['right', 1], ['middle', 2], ['4', 3], ['5', 4], ['6', 5], ['7', 6], ['8', 7]].forEach(([name, n]) => {
  OLD_TO_NEW.set(String(n - 100), 'key.mouse.' + name); NEW_TO_OLD.set('key.mouse.' + name, String(n - 100));
});

// Settings that mean the same before and after 1.13.
const SHARED = /^(fov|mouseSensitivity|invertYMouse|gamma|renderDistance|guiScale|maxFps|enableVsync|bobView|particles|fullscreen|soundCategory_[a-z]+)$/;
// Never carried over: they name files, servers or hardware of one place.
const OWN = /^(version|resourcePacks|incompatibleResourcePacks|lastServer|fullscreenResolution|overrideWidth|overrideHeight|soundDevice)$/;

function isOldEra(version) { return /^1\.(\d|1[0-2])(\.|$)/.test(String(version || '')); }

function parse(text) {
  const out = {};
  for (const line of String(text || '').split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) out[line.slice(0, i)] = line.slice(i + 1);
  }
  return out;
}
function format(map) { return Object.entries(map).map(([k, v]) => k + ':' + v).join('\n') + '\n'; }

// One installation's options.txt as another version wants it.
function carry(text, fromVersion, toVersion) {
  const from = parse(text), out = {};
  const wasOld = isOldEra(fromVersion), isOld = isOldEra(toVersion);
  // The stamp says which version wrote the file; a newer game updates from it.
  // Between the eras the values are translated here instead, so it is left
  // out and the launcher adds the new version's own at the first start.
  if (wasOld === isOld && from.version) out.version = from.version;
  for (const [k, v] of Object.entries(from)) {
    if (OWN.test(k)) continue;
    if (wasOld === isOld) { out[k] = v; continue; }
    if (k.startsWith('key_')) {
      const [name] = v.split(':');                                   // ":CONTROL" and the like is a Forge addition
      const next = (wasOld ? OLD_TO_NEW : NEW_TO_OLD).get(name);
      if (next) out[k] = next;
    } else if (SHARED.test(k)) out[k] = v;
  }
  return format(out);
}

module.exports = { parse, format, carry, isOldEra, OWN };
