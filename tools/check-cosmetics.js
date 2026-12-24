// Looks for wings that cut into the head, the hats or the pets: takes every
// drawn pixel of every wing at many moments and counts the ones that lie
// inside a box of something else. Run after changing cosmetics-data.js;
// with ids behind it, only those are looked at.
const path = require('path'); global.window = {}; require(path.join(__dirname, '..', 'src', 'utils', 'cosmetics-data.js'));
const C = window.COSMETICS, S = Math.sin, K = Math.cos;
const mul = (a, b) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o.push(a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0)); return o; };
const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z], Sc = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0];
const RX = a => [1, 0, 0, 0, 0, K(a), -S(a), 0, 0, S(a), K(a), 0], RY = a => [K(a), 0, S(a), 0, 0, 1, 0, 0, -S(a), 0, K(a), 0], RZ = a => [K(a), -S(a), 0, 0, S(a), K(a), 0, 0, 0, 0, 1, 0];
const at = (m, p) => [0, 1, 2].map(r => m[r * 4] * p[0] + m[r * 4 + 1] * p[1] + m[r * 4 + 2] * p[2] + m[r * 4 + 3]);
const inv = (m) => { const [a, b, c, tx, d, e, f, ty, g, h, i, tz] = m, D = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g); const n = [(e * i - f * h) / D, (c * h - b * i) / D, (b * f - c * e) / D, 0, (f * g - d * i) / D, (a * i - c * g) / D, (c * d - a * f) / D, 0, (d * h - e * g) / D, (b * g - a * h) / D, (a * e - b * d) / D, 0]; const t = at(n, [-tx, -ty, -tz]); n[3] = t[0]; n[7] = t[1]; n[11] = t[2]; return n; };
function place(it, t) { const s = it.scale || 1, o = it.offset; if (it.mount === 'float') return mul(mul(T(...o), RY(-0.35 + S(t * 0.7) * 0.12)), Sc(s, s, s)); if (it.mount === 'shoulder') return mul(mul(T(7, 0, 0.5), RY(-0.15)), Sc(s, s, s)); if (it.mount === 'orbit') { const a = t * 1.5, q = o || [11, 6]; return mul(mul(T(S(a) * q[0], q[1] + S(t * 2.3) * 1.3, K(a) * q[0]), RY(a + Math.PI / 2)), Sc(s, s, s)); } if (it.mount === 'ground') { const k = it.hop ? Math.abs(S(t * it.hop.speed)) * it.hop.h : 0; return mul(mul(T(12, -24 + k, 1), RY(-0.3)), Sc(s, s, s)); } return Sc(s, s, s); }
const LEAN = +process.env.LEAN || 0.7, BACK = 5; // CosmeticRenderer.lean: wings
const lift = (fold) => mul(mul(T(0, -2 + fold * 6.5, -2 - fold * 3.3), RX(fold * 0.16)), T(0, 2, 2)); // CosmeticRenderer.lift: swords on something still
function pose(it, t, fold) { const b = C.bake(it), out = []; b.parts.forEach((p, i) => { const r = p.rot.slice(); const f0 = fold; if (it.still && !p.lean) fold = 0; if (it.still && fold) r[2] *= 1 - fold * 0.32; if (fold && p.parent < 0 && !it.still) r[1] += Math.sign(p.pivot[0]) * fold; let y = p.pivot[1], sc = 1; for (const a of p.anim) { const ph = a.phase || 0, x = 'xyz'.indexOf(a.axis || 'y'); if (a.t === 'spin') r[x] += t * a.speed + ph; else if (a.t === 'swing') r[x] += S(t * a.speed + ph) * a.amp * (fold && !it.still ? 1 - fold : 1); else if (a.t === 'bob') y += S(t * a.speed + ph) * a.amp; else if (a.t === 'pulse') sc = 1 + S(t * a.speed + ph) * a.amp; } out[i] = mul(mul(mul(mul(mul(p.parent < 0 ? (fold ? (it.still ? mul(lift(fold), place(it, t)) : mul(mul(T(0, -2, -2 - fold * BACK), RX(fold * LEAN)), mul(T(0, 2, 2), place(it, t)))) : place(it, t)) : out[p.parent], T(p.pivot[0], y, p.pivot[2])), RY(r[1])), RX(r[0])), RZ(r[2])), Sc(sc, sc, sc)); fold = f0; }); return out; }
const HEAD = { name: 'head', boxes: () => [[T(0, 0, 0), [-4.5, 0, -4.5, 9, 8.5, 9]]] };
// The body with its clothes layer; the arms and legs swing by `k` radians (walking).
const limb = (px, py, x, w, k) => [mul(T(px, py, 0), RX(k)), [x - 0.25, -10.25 - (py > -5 ? 0 : 2), -2.25, w + 0.5, 12.5, 4.5]];
const BODY = (k) => ({ name: 'body', boxes: () => [[T(0, 0, 0), [-4.25, -12.25, -2.25, 8.5, 12.5, 4.5]]] });
const LIMBS = (k) => [{ name: 'arms', boxes: () => [limb(-5, -2, -3, 4, k), limb(5, -2, -1, 4, k)] }, { name: 'legs', boxes: () => [limb(-2, -12, -2, 4, k * 1.3), limb(2, -12, -2, 4, k * 1.3)] }];
const things = [HEAD, BODY(), ...C.items.filter(i => i.slot === 'hat' || i.slot === 'pet').map(it => ({ name: it.id, boxes: (t) => { const m = pose(it, t); return C.bake(it).parts.flatMap((p, i) => p.boxes.map(b => [m[i], b.p])); } }))];
// Standing, walking and sprinting: how far the arms swing back, and how far the game folds the wings for it (CosmeticRenderer.fold).
const GAITS = [['standing', 0.08, 0], ['walking', 0.7, 0.5], ['sprinting', 1.0, 0.62]];
// (The arms may brush the ends of a sword while running: that far out it would hang in the air behind the back.)
let bad = 0;
for (const w of C.items.filter(i => i.slot === 'wings' && (process.argv.length < 3 || process.argv.includes(i.id)))) { const bk = C.bake(w), hit = {}; let n = 0;
  for (const [gait, swing, fold] of GAITS) for (let q = 0; q < 14; q++) { const t = q * 0.61, m = pose(w, t, fold), pts = [];
    // (The joint in the middle of wings is meant to go into the back.)
    bk.parts.forEach((p, i) => (!w.still && p.parent < 0 && !p.pivot[0] ? [] : p.boxes).forEach(b => b.uv.forEach((uv, f) => { if (!uv) return; for (let y = 0; y < uv[3]; y++) for (let x = 0; x < uv[2]; x++) if (bk.px[((uv[1] + y) * bk.w + uv[0] + x) * 4 + 3]) { const a = (x + 0.5) / uv[2], c = 1 - (y + 0.5) / uv[3];
      const k = [[1, c, 1 - a], [0, c, a], [a, 1, 1 - c], [a, 0, c], [a, c, 1], [1 - a, c, 0]][f]; pts.push(at(m[i], [0, 1, 2].map(j => b.p[j] + k[j] * b.p[3 + j]))); } })));
    n += pts.length;
    for (const th of [...(fold ? [HEAD, BODY()] : things), ...LIMBS(swing).filter(l => !(fold && l.name === 'arms' && w.still && bk.parts.some(p => p.lean)))]) for (const [mm, b] of th.boxes(t)) { const iv = inv(mm); for (const p of pts) { const l = at(iv, p); if (l[0] > b[0] && l[0] < b[0] + b[3] && l[1] > b[1] && l[1] < b[1] + b[4] && l[2] > b[2] && l[2] < b[2] + b[5]) { const key = th.name + (/arms|legs/.test(th.name) ? ' ' + gait : ''); hit[key] = (hit[key] || 0) + 1; } } } }
  bad += Object.keys(hit).length; console.log(w.id.padEnd(14), Object.keys(hit).length ? JSON.stringify(hit) : 'clear', '(' + n + ' points)'); }
process.exitCode = bad ? 1 : 0;
