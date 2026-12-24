// The emotes: what the body does, as a function of time. Shown on the
// Emotes page (emotes.js) and played in the game by the mod, which gets the
// same movements sampled (tools/export-cosmetics.js). Run that tool after
// every change here.
//
// Angles are in degrees, lengths in skin pixels, seen from the player: x to
// the player's left, y up, z to the front. An arm or leg hangs down at 0;
//   x: negative swings it to the front (-90 straight ahead, -180 up)
//   z: lifts it sideways (the right one with negative, the left with positive)
//   y: turns it around the upright axis after that
// Channels of a pose:
//   pos    the whole body moved          turn   the whole body turned about its middle
//   torso  bent at the hips (head and arms follow)
//   head, ra, la, rl, ll                 head, arms and legs on top of that
(function () {
  const TAU = Math.PI * 2;
  const S = (t, p, ph) => Math.sin(TAU * (t / p + (ph || 0)));
  const C = (t, p, ph) => Math.cos(TAU * (t / p + (ph || 0)));
  const hop = (t, p) => Math.abs(Math.sin(Math.PI * t / p));
  const mix = (a, b, k) => Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k;
  const soft = (k) => k * k * (3 - 2 * k);
  // Between keys [time, value], softly; a third entry 'l' goes there evenly.
  const K = (t, keys) => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const a = keys[i - 1], b = keys[i];
      if (t <= b[0]) { const k = (t - a[0]) / Math.max(1e-6, b[0] - a[0]); return mix(a[1], b[1], b[2] === 'l' ? k : soft(k)); }
    }
    return keys[keys.length - 1][1];
  };
  // The left limb doing what the right one does.
  const M = (v) => [v[0], -v[1], -v[2]];
  const both = (v) => ({ ra: v, la: M(v) });

  // len: seconds of one round. loop: goes on until the player ends it.
  // move: the player can walk, jump and fly meanwhile. 'legs': the legs walk
  //   as always; 'glide': they do what the emote says;
  //   'back': that, and the body faces away from where it goes. Without it a step ends the emote.
  // floor: the lowest corner always touches the ground, whatever the body does.
  // at: the moment shown on the card. yaw: how the card is turned.
  const list = [
    { id: 'wave', name: 'Wave', desc: 'Hello there!', len: 2.6, move: 'legs', at: 0.62,
      f: t => ({ ra: [0, 0, -152 + 20 * S(t, 0.52)], la: [0, 0, 6], head: [0, 0, 7 * S(t, 1.04)], torso: [0, 0, 3] }) },
    { id: 'clap', name: 'Clap', desc: 'Well played.', len: 0.5, move: 'legs', loop: true, at: 0.36, yaw: -0.5,
      f: t => ({ ...both([-78, 13 + 11 * C(t, 0.5), 0]), head: [4 + 2 * C(t, 0.5), 0, 0], torso: [2, 0, 0] }) },
    { id: 'cheer', name: 'Cheer', desc: 'We won! Jump for it.', len: 0.62, move: 'legs', loop: true, at: 0.31,
      f: t => ({ pos: [0, 5 * hop(t, 0.62), 0], ...both([0, 0, -150 + 14 * C(t, 0.62)]), head: [-12, 0, 0], rl: [0, 0, -8 * hop(t, 0.62)], ll: [0, 0, 8 * hop(t, 0.62)] }) },
    { id: 'bow', name: 'Bow', desc: 'Thank you, thank you.', len: 2.8, at: 1.3, yaw: -0.9,
      f: t => { const k = K(t, [[0, 0], [0.7, 1], [1.8, 1], [2.6, 0]]); return { torso: [58 * k, 0, 0], head: [16 * k, 0, 0], ra: [-52 * k, 42 * k, 0], la: [6 * k, 0, 16 * k] }; } },
    { id: 'salute', name: 'Salute', desc: 'Yes, captain.', len: 2.6, move: 'legs', at: 1.2,
      f: t => { const k = K(t, [[0, 0], [0.3, 1], [2.1, 1], [2.5, 0]]); return { ra: [-138 * k, 24 * k, -14 * k], la: [0, 0, 2], head: [-4 * k, 0, 0], torso: [-3 * k, 0, 0] }; } },
    { id: 'point', name: 'Point', desc: 'Over there! Look!', len: 2.6, move: 'legs', at: 0.9, yaw: -0.8,
      f: t => { const k = K(t, [[0, 0], [0.3, 1], [2.2, 1], [2.6, 0]]); return { ra: [(-90 + 5 * S(t, 0.4)) * k, -6 * k, 0], la: [0, 0, 6], torso: [6 * k, 8 * k, 0], head: [0, -6 * k, 0], ll: [14 * k, 0, 0] }; } },
    { id: 'shrug', name: 'Shrug', desc: 'No idea.', len: 2.2, move: 'legs', at: 1,
      f: t => { const k = K(t, [[0, 0], [0.35, 1], [1.6, 1], [2.1, 0]]); return { ...both([-34 * k, -30 * k, -44 * k]), head: [6 * k, 0, 15 * k], torso: [-4 * k, 0, 0] }; } },
    { id: 'nope', name: 'Nope', desc: 'Not today.', len: 2.2, move: 'legs', at: 0.7,
      f: t => { const k = K(t, [[0, 0], [0.25, 1], [1.8, 1], [2.2, 0]]); return { ra: [-128 * k, 0, (-8 + 15 * S(t, 0.44)) * k], la: [-14 * k, 30 * k, 26 * k], head: [0, 26 * S(t, 0.72) * k, 0] }; } },
    { id: 'facepalm', name: 'Facepalm', desc: 'Why would you do that?', len: 3, move: 'legs', at: 1.4,
      f: t => { const k = K(t, [[0, 0], [0.35, 1], [2.6, 1], [3, 0]]); return { ra: [-116 * k, 34 * k, 0], la: [0, 0, 5], head: [24 * k, 11 * S(t, 1) * k, 0], torso: [9 * k, 0, 0] }; } },
    { id: 'think', name: 'Hmm', desc: 'Let me think about it.', len: 4, move: 'legs', loop: true, at: 1,
      f: t => ({ ra: [-112 + 3 * S(t, 1), 32, 0], la: [-58, -52, 0], head: [8 + 4 * S(t, 2), 12 * S(t, 4), 7], torso: [3, 0, 0] }) },
    { id: 'laugh', name: 'Laugh', desc: 'Look at you! Too funny.', len: 2.4, move: 'legs', loop: true, at: 1.7, yaw: -0.7,
      f: t => { const k = (1 + S(t, 2.4)) / 2, h = S(t, 0.3);          // head thrown back, then bent over, pointing, a hand on the belly
        return { pos: [0, 0.8 * hop(t, 0.3), 0], torso: [-13 + 30 * k + 2 * h, 0, 0], head: [-24 + 20 * k + 5 * h, 0, 6 * S(t, 1.2)], ra: [-86 - 14 * k + 6 * h, -4, 0], la: [-38 - 4 * h, -40, 0] }; } },
    { id: 'cry', name: 'Cry', desc: 'My diamonds…', len: 1.6, move: 'legs', loop: true, at: 0.4,
      f: t => ({ torso: [13 + 2 * S(t, 0.4), 0, 0], head: [25, 5 * S(t, 1.6), 0], ra: [-122 + 5 * S(t, 0.4), 29, 0], la: [-122 - 5 * S(t, 0.4), -29, 0] }) },
    { id: 'hug', name: 'Hug', desc: 'Come here, you.', len: 2.4, loop: true, at: 0.1, yaw: -0.5,
      f: t => { const k = K(t, [[0, 0], [0.5, 0], [1, 1], [1.7, 1], [2.4, 0]]); return { ...both([-82, -48 + 82 * k, 0]), torso: [4 + 6 * k, 0, 4 * S(t, 2.4)], head: [2 + 6 * k, 0, 9 * S(t, 2.4)] }; } },
    { id: 'pump', name: 'Fist Pump', desc: 'Yes! Yes! Yes!', len: 0.55, move: 'legs', loop: true, at: 0.12, yaw: -0.6,
      f: t => ({ ra: [-150 + 26 * S(t, 0.55), 6, 0], la: [-24, -20, 10], torso: [4 * S(t, 0.55), 8, 0], head: [-10 + 5 * S(t, 0.55), 0, 0], pos: [0, 1.4 * hop(t, 0.55), 0], rl: [8, 0, 0], ll: [-8, 0, 0] }) },

    // Dances
    { id: 'groove', name: 'Groove', desc: 'Step, step, and one more.', len: 1.2, loop: true, at: 0.15,
      f: t => ({ pos: [1.7 * S(t, 1.2), 1.1 * hop(t, 0.6), 0], torso: [5, 14 * S(t, 1.2), 7 * S(t, 1.2)], head: [5 * C(t, 0.6), -10 * S(t, 1.2), -5 * S(t, 1.2)],
        ra: [-62 + 34 * S(t, 1.2), 14, -16], la: [-62 - 34 * S(t, 1.2), -14, 16], rl: [Math.min(0, 22 * S(t, 1.2)), 0, -4], ll: [Math.min(0, -22 * S(t, 1.2)), 0, 4] }) },
    { id: 'swing', name: 'Hip Swing', desc: 'Arms left, hips right, faster!', len: 1.6, loop: true, at: 0.2,
      f: t => { const s = Math.tanh(2.2 * S(t, 0.8)) / 0.976, q = C(t, 1.6) >= 0 ? 1 : -1, a = 46 * s, d = K(((t % 0.8) + 0.8) % 0.8, [[0, 0], [0.12, 1], [0.68, 1], [0.8, 0]]) * q;
        return { pos: [-1.5 * s, 0, 0], torso: [0, 0, -7 * s], ra: [-26 * d, 0, a - 4], la: [26 * d, 0, a + 4], head: [0, 0, 5 * s], rl: [0, 0, 5 * s - 3], ll: [0, 0, 5 * s + 3] }; } },
    { id: 'disco', name: 'Disco', desc: 'Saturday night, every night.', len: 1.4, loop: true, at: 0.35,
      f: t => { const k = (1 + S(t, 1.4)) / 2; return { ra: mix([-42, 44, 0], [0, 0, -140], soft(k)), la: [-10, 30, 38], torso: [0, 12 * S(t, 1.4), -8 * S(t, 1.4)], head: [-8 * k, -22 * S(t, 1.4), 0], pos: [-1.3 * S(t, 1.4), 0, 0], rl: [0, 0, -9], ll: [-10 * (1 - k), 0, 9] }; } },
    { id: 'robot', name: 'Robot', desc: 'Beep. Boop.', len: 3.2, move: 'legs', loop: true, at: 0.6,
      f: t => { const j = (a) => K(t, [[0, a[0]], [0.16, a[1]], [0.8, a[1]], [0.96, a[2]], [1.6, a[2]], [1.76, a[3]], [2.4, a[3]], [2.56, a[0]], [3.2, a[0]]]);
        return { ra: j([[0, 0, -8], [-90, 0, 0], [-90, 40, 0], [0, 0, -90]]), la: j([[-90, 0, 0], [0, 0, 8], [0, 0, 90], [-90, -40, 0]]), head: j([[0, 0, 0], [0, 35, 0], [0, -35, 0], [12, 0, 0]]), torso: j([[0, 0, 0], [0, 15, 0], [0, -15, 0], [8, 0, 0]]) }; } },
    { id: 'kicks', name: 'Squat Kicks', desc: 'Low and fast.', len: 0.72, loop: true, at: 0.18, yaw: -0.7,
      f: t => { const k = S(t, 0.72); return { pos: [0, -3.2 + 1.8 * hop(t + 0.18, 0.36), 0], ra: [-72, 50, 0], la: [-64, -50, 0], rl: [k > 0 ? -78 * k : -46 * k, 0, -5], ll: [k < 0 ? 78 * k : 46 * k, 0, 5], torso: [-5, 0, 0], head: [0, 0, 6 * k] }; } },
    { id: 'moonwalk', name: 'Moonwalk', desc: 'Walk forward, slide backward.', len: 1.2, move: 'back', loop: true, at: 0.3, yaw: -1.2,
      f: t => ({ torso: [9, 0, 0], head: [6 + 5 * S(t, 0.6), 0, 0], ra: [24 * S(t, 1.2), 0, -5], la: [-24 * S(t, 1.2), 0, 5], rl: [-24 * S(t, 1.2), 0, 0], ll: [24 * S(t, 1.2), 0, 0], pos: [0, -0.7 * Math.abs(S(t, 1.2)), 1.2 * S(t, 0.6)] }) },
    { id: 'giddyup', name: 'Giddy Up', desc: 'Ride the invisible horse.', len: 0.9, move: 'glide', loop: true, at: 0.2, yaw: -0.6,
      f: t => ({ pos: [0, 1.8 * hop(t, 0.45), 0], ra: [-66 + 12 * S(t, 0.45), 30, 0], la: [-58 + 12 * S(t, 0.45), -30, 0], torso: [8, 0, 4 * S(t, 0.9)], head: [4 * S(t, 0.45), 0, -4 * S(t, 0.9)], rl: [-26 * Math.max(0, S(t, 0.9)), 0, -11], ll: [-26 * Math.max(0, -S(t, 0.9)), 0, 11] }) },
    { id: 'chicken', name: 'Chicken', desc: 'Bawk bawk bawk.', len: 0.8, move: 'legs', loop: true, at: 0.1, yaw: -0.6,
      f: t => ({ ...both([22, 0, -52 + 26 * S(t, 0.4)]), torso: [24, 0, 0], head: [-18 + 16 * S(t, 0.8), 0, 0], pos: [0, 0.7 * hop(t, 0.4), 0], rl: [-20 * Math.max(0, S(t, 0.8)), 0, -3], ll: [-20 * Math.max(0, -S(t, 0.8)), 0, 3] }) },
    { id: 'twirl', name: 'Twirl', desc: 'Like a music box.', len: 1.4, move: 'glide', loop: true, at: 0.12,
      f: t => ({ turn: [0, 360 * t / 1.4, 0], ...both([0, 0, -176]), rl: [0, 0, -34], ll: [0, 0, 0], pos: [0, 0.8 + 0.6 * S(t, 0.7), 0], head: [-6, 0, 0] }) },
    { id: 'headbang', name: 'Air Guitar', desc: 'The solo starts now.', len: 0.8, move: 'legs', loop: true, at: 0.3, yaw: -0.6,
      f: t => ({ torso: [12 + 12 * S(t, 0.4), 6, 0], head: [12 + 22 * S(t, 0.4), 0, 0], ra: [-38 + 13 * S(t, 0.2), 40, 0], la: [-72, -4 + 7 * S(t, 0.8), 34], rl: [-8, 0, -13], ll: [10, 0, 13] }) },

    // Tricks
    { id: 'dab', name: 'Dab', desc: 'Still cool? Still cool.', len: 1.7, move: 'legs', at: 0.8,
      f: t => { const k = K(t, [[0, 0], [0.22, 1], [1.3, 1], [1.6, 0]]); return { ra: [-116 * k, 62 * k, 0], la: [0, 0, 122 * k], head: [30 * k, 34 * k, -8 * k], torso: [5 * k, 0, 8 * k], ll: [0, 0, 7 * k], rl: [0, 0, -4 * k] }; } },
    { id: 'backflip', name: 'Backflip', desc: 'Nailed it.', len: 1.7, move: 'glide', at: 0.62, yaw: -1.1,
      f: t => ({ pos: [0, K(t, [[0, 0], [0.3, -1.6]]) + (t > 0.3 && t < 1.1 ? 1.6 * Math.min(1, (t - 0.3) / 0.1) + 17 * (1 - Math.pow((t - 0.7) / 0.4, 2)) : t >= 1.1 ? K(t, [[1.1, 1.6], [1.2, 0.2], [1.5, 1.6]]) : 0), 0], turn: [K(t, [[0.36, 0], [1.06, -360]]), 0, 0],
        ...both(K(t, [[0, [0, 0, 0]], [0.28, [48, 0, -8]], [0.46, [-165, 0, 0]], [0.75, [-60, 0, 0]], [1.05, [-30, 0, -20]], [1.25, [-40, 0, -30]], [1.65, [0, 0, 0]]])), torso: [K(t, [[0, 0], [0.28, 20], [0.45, 0], [1.05, 0], [1.2, 22], [1.6, 0]]), 0, 0],
        rl: [K(t, [[0, 0], [0.28, -16], [0.45, 10], [0.72, -72], [1.05, -8], [1.2, -18], [1.6, 0]]), 0, 0], ll: [K(t, [[0, 0], [0.28, 16], [0.45, 10], [0.72, -72], [1.05, -8], [1.2, 14], [1.6, 0]]), 0, 0] }) },
    { id: 'cartwheel', name: 'Cartwheel', desc: 'Round and round.', len: 1.5, move: 'glide', at: 0.42,
      f: t => { const a = K(t, [[0.2, 0], [1.2, 360]]), k = K(t, [[0, 0], [0.22, 1], [1.2, 1], [1.45, 0]]); return { turn: [0, 0, a], pos: [0, 8 * (1 - Math.cos(a * Math.PI / 180)) / 2, 0], ...both([0, 0, -156 * k]), rl: [0, 0, -30 * k], ll: [0, 0, 30 * k] }; } },
    { id: 'jacks', name: 'Jumping Jacks', desc: 'Warm up first.', len: 0.9, loop: true, at: 0.45,
      f: t => { const k = (1 - C(t, 0.9)) / 2; return { pos: [0, 2.6 * hop(t, 0.45) - 0.7 * k, 0], ...both([0, 0, -8 - 158 * k]), rl: [0, 0, -24 * k], ll: [0, 0, 24 * k] }; } },
    { id: 'pushups', name: 'Push-ups', desc: 'Only ninety-eight to go.', len: 1.3, loop: true, at: 0.02, yaw: -1.2,
      f: t => { const k = (1 - C(t, 1.3)) / 2, a = 67 + 13 * k, r = a * Math.PI / 180, up = 12 * Math.cos(r) + 2 + 10 * Math.cos(r); const b = Math.acos(Math.min(1, Math.max(0, (up - 1) / 10.5))) * 180 / Math.PI;
        return { turn: [a, 0, 0], pos: [0, 12 * Math.cos(r) + 2 - 12, -1], ...both([-a - b, 0, 0]), head: [-24, 0, 0] }; } },
    { id: 'helicopter', name: 'Helicopter', desc: 'Ready for take-off.', len: 3, move: 'glide', loop: true, at: 0.72,
      f: t => ({ turn: [0, 360 * 5 * t / 3, 0], ...both([0, 0, -90]), pos: [0, 6 * (1 - C(t, 3)) / 2, 0], head: [0, 0, 0] }) },
    { id: 'hero', name: 'Super Flight', desc: 'Up, up and away.', len: 3, move: 'glide', loop: true, at: 0.7, yaw: -1.1,
      f: t => ({ turn: [76 + 4 * S(t, 3), 0, 10 * S(t, 3)], pos: [0, 2 + 1.8 * S(t, 1.5), 0], ra: [-174, 0, 0], la: [8, 0, 10], head: [-52, 0, 0], rl: [4 * S(t, 0.5), 0, 0], ll: [-4 * S(t, 0.5), 0, 0] }) },
    { id: 'zombie', name: 'Zombie', desc: 'Braaains…', len: 2.4, move: 'legs', loop: true, at: 0.5, yaw: -0.7,
      f: t => ({ ra: [-88 + 6 * S(t, 1.2), 0, 0], la: [-80 - 6 * S(t, 1.2), 0, 0], torso: [7, 6 * S(t, 2.4), 6 * S(t, 2.4)], head: [6, 0, 20 + 5 * S(t, 2.4)], rl: [15 * S(t, 2.4), 0, 0], ll: [-15 * S(t, 2.4), 0, 0], pos: [0.8 * S(t, 2.4), 0, 0] }) },
    { id: 'tpose', name: 'T-Pose', desc: 'Assert dominance.', len: 2, move: 'legs', loop: true, at: 0,
      f: () => ({ ...both([0, 0, -90]) }) },

    // Out and about
    { id: 'ninja', name: 'Ninja Run', desc: 'Faster than arrows.', len: 0.6, move: 'legs', loop: true, at: 0.1, yaw: -1.1,
      f: t => ({ torso: [32 + 2 * S(t, 0.3), 0, 0], head: [-26, 0, 0], ra: [40 + 4 * S(t, 0.3), 0, -10], la: [40 - 4 * S(t, 0.3), 0, 10], rl: [-16, 0, 0], ll: [18, 0, 0], pos: [0, -0.6 + 0.6 * hop(t, 0.3), 0] }) },
    { id: 'boxing', name: 'Shadow Boxing', desc: 'Left, right, left. You should see the shadow.', len: 1.2, move: 'legs', loop: true, at: 0.15, yaw: -0.7,
      f: t => { const j = (p) => Math.pow(Math.max(0, S(t, 0.6, p)), 1.5), a = j(0), b = j(0.5);
        return { torso: [8, -26 * a + 26 * b, 0], head: [2, 22 * a - 22 * b, 0], ra: [-58 - 34 * a, 28 - 30 * a, 0], la: [-58 - 34 * b, -28 + 30 * b, 0], rl: [16, 0, -5], ll: [-14, 0, 5], pos: [0, 0.8 * hop(t, 0.3), 0] }; } },
    { id: 'lasso', name: 'Lasso', desc: 'Yeehaw! Come here, cow.', len: 0.6, move: 'legs', loop: true, at: 0.05, yaw: -0.4,
      f: t => ({ ra: [-172 + 28 * S(t, 0.6), 0, 20 + 24 * C(t, 0.6)], la: [-24, 0, 24], torso: [-4 + 3 * C(t, 0.6), 0, 4 * S(t, 0.6)], head: [-6, 0, 4 * S(t, 0.6)], rl: [0, 0, -9], ll: [0, 0, 9], pos: [0, 0.8 * hop(t, 0.3), 0] }) },
    { id: 'penguin', name: 'Penguin', desc: 'Waddle waddle.', len: 0.9, move: 'legs', loop: true, at: 0.22,
      f: t => ({ turn: [0, 6 * C(t, 0.9), 11 * S(t, 0.9)], ra: [10, 0, -34 - 9 * S(t, 0.45)], la: [10, 0, 34 + 9 * S(t, 0.45)], head: [-6, 0, -9 * S(t, 0.9)], torso: [-4, 0, 0], pos: [0, 0.9 * hop(t, 0.45), 0] }) },
    { id: 'handstand', name: 'Handstand', desc: 'The world looks better this way.', len: 1.6, move: 'glide', loop: true, at: 0.35, yaw: -0.5,
      f: t => ({ turn: [4 * S(t, 1.6), 0, 180 + 3 * C(t, 1.6)], pos: [0, 8.8 + 0.4 * hop(t, 0.8), 0], ra: [-180 + 14 * S(t, 1.6), 0, 24], la: [-180 - 14 * S(t, 1.6), 0, -24], head: [-34, 0, 0], rl: [-30 + 8 * S(t, 1.6), 0, -12], ll: [26 + 8 * S(t, 1.6), 0, 12] }) },
    { id: 'headspin', name: 'Headspin', desc: 'Do not try this without a helmet.', len: 0.9, move: 'glide', loop: true, at: 0.08,
      f: t => ({ turn: [0, 360 * t / 0.9, 180], pos: [0, 8, 0], ra: [0, 0, -118], la: [0, 0, 118], rl: [-14, 0, -42], ll: [14, 0, 42] }) },
    { id: 'crab', name: 'Crab Walk', desc: 'Belly up. Pinch, pinch.', len: 0.6, move: 'glide', loop: true, at: 0.1, yaw: -0.9,
      f: t => ({ turn: [-78, 0, 3 * S(t, 0.6)], pos: [0, -2.3 + 0.5 * hop(t, 0.3), 3], ra: [70 + 12 * S(t, 0.6), 0, -16], la: [70 - 12 * S(t, 0.6), 0, 16], rl: [28 - 9 * S(t, 0.6), 0, -14], ll: [28 + 9 * S(t, 0.6), 0, 14], head: [52, 0, 0] }) },
    { id: 'rowboat', name: 'Row Boat', desc: 'Gently down the stream.', len: 1.8, move: 'glide', loop: true, at: 0.3, yaw: -0.9,
      f: t => ({ pos: [0, -9.6, 0], rl: [-86, 5, 0], ll: [-86, -5, 0], torso: [6 + 24 * S(t, 1.8), 0, 0], head: [-4 - 14 * S(t, 1.8), 0, 0], ...both([-74 - 12 * S(t, 1.8) + 14 * C(t, 1.8), 12, 0]) }) },
    { id: 'worm', name: 'The Worm', desc: 'Wiggle wiggle wiggle.', len: 1, move: 'glide', floor: true, loop: true, at: 0.1, yaw: -0.9,
      f: t => ({ turn: [90 + 13 * S(t, 1), 0, 0], torso: [-24 * S(t, 1, -0.1), 0, 0], head: [-34 + 12 * S(t, 1, -0.2), 0, 0], ...both([8 + 10 * S(t, 1, 0.2), 0, -12]), rl: [18 * S(t, 1, 0.3), 0, -2], ll: [18 * S(t, 1, 0.3), 0, 2] }) },
    { id: 'zerog', name: 'Zero Gravity', desc: 'Somebody turned it off.', len: 6, move: 'glide', loop: true, at: 0.9, yaw: -0.5,
      f: t => ({ turn: [22 * S(t, 6), 14 * S(t, 6, 0.3), 360 * t / 6], pos: [0, 10 + 2 * S(t, 3), 0], ...both([-30 + 14 * S(t, 3), 0, -62 + 12 * S(t, 2)]), head: [-10 + 8 * S(t, 3), 8 * S(t, 6), 0], rl: [18 + 10 * S(t, 3), 0, -14], ll: [-20 + 10 * S(t, 3, 0.4), 0, 14] }) },

    // Resting
    { id: 'sit', name: 'Sit', desc: 'Take a break.', len: 4, loop: true, at: 0.5, yaw: -0.7,
      f: t => ({ pos: [0, -10, 0], rl: [-88, 9, 0], ll: [-88, -9, 0], torso: [-8 + S(t, 4), 0, 0], ra: [30, 0, -16], la: [30, 0, 16], head: [6, 10 * S(t, 4), 0] }) },
    { id: 'meditate', name: 'Meditate', desc: 'Inner peace, high off the ground.', len: 4, move: 'glide', loop: true, at: 1, yaw: -0.5,
      f: t => ({ pos: [0, 6 + 1.6 * S(t, 4), 0], rl: [-82, 42, 0], ll: [-76, -42, 0], ra: [-38, -10, -22], la: [-38, 10, 22], head: [8 + 2 * S(t, 4), 0, 0] }) },
    { id: 'nap', name: 'Nap', desc: 'Five more minutes.', len: 5, loop: true, at: 1, yaw: -1.1,
      f: t => ({ turn: [-88, 0, 0], pos: [0, -9.8, 0], ra: [-172, 0, -38], la: [-172, 0, 38], head: [16 + 2 * S(t, 5), 0, 0], rl: [0, 0, -3], ll: [-14 - 3 * S(t, 2.5), 0, -9] }) },
  ];

  const REST = [0, 0, 0], CH = ['pos', 'turn', 'torso', 'head', 'ra', 'la', 'rl', 'll'];
  const byId = new Map(list.map(e => [e.id, e]));

  // ── From a pose to the six parts ── turns are z · y · x, the game's own order.
  const D = Math.PI / 180;
  const rot = (v) => { const [a, b, c, d, e, f] = [Math.cos(v[0] * D), Math.sin(v[0] * D), Math.cos(v[1] * D), Math.sin(v[1] * D), Math.cos(v[2] * D), Math.sin(v[2] * D)];
    return [e * c, e * d * b - f * a, e * d * a + f * b, f * c, f * d * b + e * a, f * d * a - e * b, -d, c * b, c * a]; };
  const mul = (a, b) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]); return o; };
  const ap = (m, v) => [0, 1, 2].map(r => m[r * 3] * v[0] + m[r * 3 + 1] * v[1] + m[r * 3 + 2] * v[2]);
  // Where each part hangs, measured from the neck.
  const PIVOT = { head: [0, 0, 0], body: [0, 0, 0], ra: [-5, -2, 0], la: [5, -2, 0], rl: [-1.9, -12, 0], ll: [1.9, -12, 0] };
  const HIP = -12, FLOOR = -24;
  const partsOf = (q) => {
    const R = rot(q.turn), T = rot(q.torso), out = {};
    for (const k in PIVOT) {
      const upper = k !== 'rl' && k !== 'll', v = PIVOT[k];
      let p = [v[0], v[1] - HIP, v[2]], m = k === 'body' ? T : rot(q[k]);
      if (upper) { p = ap(T, p); if (k !== 'body') m = mul(T, m); }
      p = ap(R, p);
      out[k] = { p: [p[0] + q.pos[0], p[1] + HIP + q.pos[1], p[2] + q.pos[2]], r: mul(R, m) };
    }
    return out;
  };
  // Each part's box around its pivot, and how low the lowest corner of a pose is.
  const BOX = { head: [-4, 4, 0, 8, -4, 4], body: [-4, 4, -12, 0, -2, 2], ra: [-3, 1, -10, 2, -2, 2], la: [-1, 3, -10, 2, -2, 2], rl: [-2, 2, -12, 0, -2, 2], ll: [-2, 2, -12, 0, -2, 2] };
  const lowest = (parts) => Math.min(...Object.keys(BOX).map(k => { const b = BOX[k], { p, r } = parts[k]; return p[1] + Math.min(r[3] * b[0], r[3] * b[1]) + Math.min(r[4] * b[2], r[4] * b[3]) + Math.min(r[5] * b[4], r[5] * b[5]); }));

  window.EMOTES = {
    list, CHANNELS: CH, WHEEL: 8,
    DEFAULT_WHEEL: ['wave', 'clap', 'laugh', 'facepalm', 'groove', 'swing', 'backflip', 'sit'],
    byId: (id) => byId.get(id) || null,
    // The channels at a moment, all of them filled in.
    pose(e, t) {
      const p = e.f(e.loop ? ((t % e.len) + e.len) % e.len : Math.max(0, Math.min(e.len, t))), o = {};
      for (const c of CH) o[c] = p[c] || REST;
      if (e.floor) o.pos = [o.pos[0], o.pos[1] + FLOOR - lowest(partsOf(o)), o.pos[2]];
      return o;
    },
    // { head, body, ra, la, rl, ll } → { p: place from the neck, r: turn as a 3x3 matrix }.
    parts(e, t) { return partsOf(this.pose(e, t)); },
    // The three angles (radians, z · y · x) of such a matrix.
    angles(m) {
      const y = Math.asin(Math.max(-1, Math.min(1, -m[6])));
      if (Math.abs(m[6]) > 0.99999) return [Math.atan2(-m[5], m[4]), y, 0];
      return [Math.atan2(m[7], m[8]), y, Math.atan2(m[3], m[0])];
    },
  };
})();
