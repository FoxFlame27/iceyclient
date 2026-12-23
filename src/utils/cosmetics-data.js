// Every cosmetic of Icey Client, as data. The launcher draws them from
// this (Cosmetics page) and the mod gets the same models and textures
// (tools/export-cosmetics.js), so a hat looks the same in the preview
// and in the game.
//
// They are built the way Minecraft builds its own: plain boxes, one
// texture pixel per model pixel, vanilla mob sizes shrunk with `scale`.
// Units are pixels (16 to a block). Hats are measured from the neck
// joint: the head is x and z from -4 to 4, y from 0 to 8, and the face
// looks to +z. Pets are measured from their own middle and placed by
// `mount`:
//   head      on the head, turns with it
//   shoulder  sits on the shoulder
//   float     hovers beside the head
//   orbit     circles the head (offset: radius, height)
//   back      on the body, behind it (wings)
//   ground    stands beside the feet (hop: it jumps)
//
// A model is a list of parts. A part has a pivot, an angle `rot` (rad,
// turned y, then x, then z), boxes, and `kids` that hang on it. It moves:
//   spin   { t:'spin', axis, speed }                turns for ever (rad/s)
//   swing  { t:'swing', axis, amp, speed, phase }   back and forth (rad)
//   bob    { t:'bob', amp, speed, phase }           up and down (pixels)
//   pulse  { t:'pulse', amp, speed }                grows and shrinks
//   blink  { t:'blink', on, period, phase }         shown `on` seconds per period
// A box is [x, y, z, w, h, d, colour, material, faces]. `faces` paints a
// side by hand: { f, k, l, r, t, b, s: rows of letters, pal }, for front,
// back, left, right, top, bottom, both sides. `alpha` makes a part
// see-through. `particles` are the game's own particle kinds.
(function () {
  const B = (x, y, z, w, h, d, c, m, faces) => [x, y, z, w, h, d, c, m || 'plain', faces || null];
  const P = (boxes, o) => ({ boxes, ...(o || {}) });
  const TAU = Math.PI * 2;
  // n copies around the y axis; fn(i, angle) gives a part's boxes (facing +z).
  const around = (n, y, fn, o) => Array.from({ length: n }, (_, i) => P(fn(i), { pivot: [0, y, 0], rot: [0, i / n * TAU + ((o && o.start) || 0), 0], ...(o && o.part ? o.part(i) : {}) }));
  const swing = (axis, amp, speed, phase) => ({ t: 'swing', axis, amp, speed, phase: phase || 0 });
  const spin = (speed, axis) => ({ t: 'spin', axis: axis || 'y', speed });
  const bob = (amp, speed, phase) => ({ t: 'bob', amp, speed, phase: phase || 0 });
  const square = (y, h, half, t, c, m) => [
    B(-half, y, half - t, half * 2, h, t, c, m), B(-half, y, -half, half * 2, h, t, c, m),
    B(-half, y, -half + t, t, h, half * 2 - t * 2, c, m), B(half - t, y, -half + t, t, h, half * 2 - t * 2, c, m),
  ];
  const LOG_END = { pal: { a: '#6b5130', b: '#b8945f', c: '#9a7849' }, s: ['aaa', 'aba', 'aaa'] };

  // One drawing for both sides, written back to front, so the face ends up in front on each.
  const sides = (rows) => ({ l: rows, r: rows.map(q => q.split('').reverse().join('')) });

  const HATS = [
    {
      id: 'blaze_crown', name: 'Blaze Crown', desc: 'Gold from the Nether, with blaze rods circling above it.',
      parts: [
        P([
          ...square(7, 3, 5, 1, '#f7c22f', 'metal'),
          // Crenellations, like the game's own gold armor.
          B(-5, 10, 4, 2, 2, 1, '#f7c22f', 'metal'), B(3, 10, 4, 2, 2, 1, '#f7c22f', 'metal'), B(-1, 10, 4, 2, 3, 1, '#f7c22f', 'metal'),
          B(-5, 10, -5, 2, 2, 1, '#f7c22f', 'metal'), B(3, 10, -5, 2, 2, 1, '#f7c22f', 'metal'), B(-1, 10, -5, 2, 2, 1, '#f7c22f', 'metal'),
          B(-5, 10, -1, 1, 2, 2, '#f7c22f', 'metal'), B(4, 10, -1, 1, 2, 2, '#f7c22f', 'metal'),
          B(-5, 10, 3, 1, 2, 1, '#e3a71e', 'metal'), B(4, 10, 3, 1, 2, 1, '#e3a71e', 'metal'), B(-5, 10, -4, 1, 2, 1, '#e3a71e', 'metal'), B(4, 10, -4, 1, 2, 1, '#e3a71e', 'metal'),
          B(-1, 8, 4.5, 2, 2, 1, '#e0342c', 'gem'), B(-4, 8, 4.4, 1, 1, 1, '#17dd62', 'gem'), B(3, 8, 4.4, 1, 1, 1, '#17dd62', 'gem'),
          B(4.4, 8, -1, 1, 1, 2, '#e0342c', 'gem'), B(-5.4, 8, -1, 1, 1, 2, '#e0342c', 'gem'),
        ]),
        P([], { pivot: [0, 13, 0], anim: [spin(1.6)], kids: around(4, 0, () => [B(-1, -3, 6, 2, 7, 2, '#ffb21e', 'rod')], { part: i => ({ anim: [bob(1, 2.4, i * 1.6)] }) }) }),
      ],
      particles: [{ type: 'flame', rate: 6, pts: [[-6, 13, 6], [6, 13, 6], [-6, 13, -6], [6, 13, -6]] }, { type: 'smoke', rate: 2, pts: [[0, 14, 0]] }],
    },
    {
      id: 'witch_hat', name: 'Witch Hat', desc: 'Borrowed from a swamp hut. She wants it back.',
      parts: [
        P([
          B(-6, 8, -6, 12, 1, 12, '#33254a', 'cloth'), B(-7, 8, -4, 1, 1, 8, '#2b1f40', 'cloth'), B(6, 8, -4, 1, 1, 8, '#2b1f40', 'cloth'), B(-4, 8, -7, 8, 1, 1, '#2b1f40', 'cloth'), B(-4, 8, 6, 8, 1, 1, '#2b1f40', 'cloth'),
          B(-4, 9, -4, 8, 4, 8, '#33254a', 'cloth'),
          B(-4.25, 9, -4.25, 8.5, 2, 8.5, '#4f7a2c', 'cloth'),
          B(-1.5, 8.5, 3.6, 3, 3, 1, '#f7c22f', 'metal', { pal: { g: '#f7c22f', h: '#ffe98a', d: '#b9811a', k: '#33254a' }, f: ['hgg', 'gkg', 'gdd'] }),
        ], { kids: [
          P([B(-2.5, 0, -2.5, 5, 4, 5, '#3a2a54', 'cloth')], { pivot: [0, 13, -0.5], rot: [-0.14, 0, 0.05], anim: [swing('x', 0.03, 1.7)], kids: [
            P([B(-1.5, 0, -1.5, 3, 3, 3, '#3f2e5c', 'cloth')], { pivot: [0, 3.6, -0.5], rot: [-0.3, 0, 0.12], anim: [swing('x', 0.07, 1.7, 0.6)], kids: [
              P([B(-0.5, 0, -0.5, 1, 3, 1, '#4a376b', 'cloth')], { pivot: [0, 2.6, -0.4], rot: [-0.55, 0, 0.18], anim: [swing('x', 0.16, 1.7, 1.2)] }),
            ] }),
          ] }),
        ] }),
        // A red mushroom on the brim.
        P([B(-0.5, 0, -0.5, 1, 2, 1, '#e6dccb', 'plain'), B(-1.5, 1.5, -1.5, 3, 2, 3, '#c92b2b', 'plain', { pal: { r: '#c92b2b', d: '#9e1c1c', w: '#f3ece4' }, s: ['rwr', 'drd'], f: ['rrw', 'wdr'], k: ['wrr', 'rdw'], t: ['rwr', 'rrr', 'wrr'] })], { pivot: [5, 9, 3], rot: [0, 0.4, 0] }),
      ],
      particles: [{ type: 'witch', rate: 5, pts: [[-5, 10, 5], [5, 10, -5], [0, 21, -4], [5, 10, 5], [-5, 10, -5]] }],
    },
    {
      id: 'ender_halo', name: 'Ender Halo', desc: 'Twelve eyes, one portal. It never stops turning.',
      parts: [
        P([], { pivot: [0, 13, 0], rot: [0.1, 0, 0.06], anim: [bob(0.6, 1.6)], kids: [
          P([], { anim: [spin(0.8)], kids: around(12, 0, (i) => i % 3 === 0
            ? [B(-1.5, -1.5, 5, 3, 3, 3, '#2f8f7a', 'plain', EYE())]
            : [B(-1, -1, 5.5, 2, 2, 2, i % 3 === 1 ? '#d9dc9c' : '#c5c98a', 'stone')]) }),
          P([], { anim: [spin(-1.8)], kids: around(8, 0, (i) => [B(-0.5, -0.5, 3.5, 1, 1, 1, i % 2 ? '#c55bff' : '#8a2be2', 'glow')]) }),
        ] }),
      ],
      particles: [{ type: 'portal', rate: 14, pts: [[-6, 13, 0], [6, 13, 0], [0, 13, 6], [0, 13, -6]] }],
    },
    {
      id: 'soul_campfire', name: 'Soul Campfire', desc: 'Keeps your head warm. Piglins keep their distance.',
      parts: [
        P([
          B(-5, 8, -4.5, 3, 3, 9, '#6b5130', 'bark', { ...LOG_END, f: LOG_END.s, k: LOG_END.s, s: null }), B(2, 8, -4.5, 3, 3, 9, '#6b5130', 'bark', { ...LOG_END, f: LOG_END.s, k: LOG_END.s, s: null }),
          B(-4.5, 10, 1.5, 9, 3, 3, '#5f4729', 'bark', LOG_END), B(-4.5, 10, -4.5, 9, 3, 3, '#5f4729', 'bark', LOG_END),
          B(-2, 8, -4, 4, 1, 8, '#3a322b', 'soulbed'),
        ]),
        // Two crossed flame sheets, like the game's campfire.
        ...[0.785, -0.785].map((a, i) => P([B(-5, 0, 0, 10, 10, 0.05, '#4fe3e8', 'flame', { pal: { a: '#2aa5b5', b: '#4fe3e8', c: '#a9f7f5', w: '#ffffff' }, f: FLAME(), k: FLAME() })], { pivot: [0, 9, 0], rot: [0, a, 0], anim: [{ t: 'pulse', amp: 0.05, speed: 8 + i }] })),
      ],
      particles: [{ type: 'soul_fire_flame', rate: 5, pts: [[0, 16, 0], [-2, 13, 1], [2, 13, -1]] }, { type: 'smoke', rate: 3, pts: [[0, 19, 0]] }],
    },
    {
      id: 'dragon_horns', name: 'Dragon Horns', desc: 'Off the Ender Dragon. She has not noticed yet.',
      parts: [
        ...[1, -1].map(s => P([B(-1.5, -1, -1.5, 3, 3, 3, '#2a2a2e', 'scale')], { pivot: [s * 3.6, 7.5, 0], rot: [-0.25, 0, -s * 0.65], kids: [
          P([B(-1.5, 0, -1.5, 3, 3, 3, '#6f6f78', 'horn')], { pivot: [0, 1.8, 0], rot: [-0.1, 0, -s * 0.12], kids: [
            P([B(-1, 0, -1, 2, 3, 2, '#83838d', 'horn')], { pivot: [0, 2.6, 0], rot: [-0.32, 0, s * 0.4], kids: [
              P([B(-1, 0, -1, 2, 3, 2, '#9a9aa5', 'horn')], { pivot: [0, 2.6, 0], rot: [-0.34, 0, s * 0.42], kids: [
                P([B(-0.5, 0, -0.5, 1, 3, 1, '#d9d9e2', 'horn')], { pivot: [0, 2.7, 0], rot: [0.3, 0, s * 0.2] }),
              ] }),
            ] }),
          ] }),
        ] })),
        // The dragon's back plates, front to back.
        P([B(-1, 8, 2, 2, 2, 2, '#6f6f78', 'horn'), B(-1, 8, -1, 2, 3, 2, '#83838d', 'horn'), B(-1, 8, -4, 2, 2, 2, '#6f6f78', 'horn'), B(-1, 5, -5.5, 2, 2, 2, '#6f6f78', 'horn')]),
      ],
      particles: [{ type: 'dragon_breath', rate: 5, pts: [[5, 18, -5], [-5, 18, -5]] }],
    },
    {
      id: 'cherry_crown', name: 'Cherry Crown', desc: 'Picked in a cherry grove. The petals keep falling.',
      parts: [
        P([
          ...square(7, 1, 5, 1, '#3b2030', 'bark'),
          B(-5.5, 7.5, 3.5, 4, 3, 2, '#f4b6d2', 'blossom'), B(-1, 7.5, 4, 3, 2, 2, '#ef9cc4', 'blossom'), B(2.5, 7, 3.5, 3, 3, 2, '#f7c9de', 'blossom'),
          B(3.8, 7.5, -0.5, 2, 3, 3, '#ef9cc4', 'blossom'), B(4, 7, -5, 2, 2, 4, '#f4b6d2', 'blossom'),
          B(-5.8, 7, -1, 2, 2, 4, '#f7c9de', 'blossom'), B(-6, 7.5, -5, 2, 3, 3, '#ef9cc4', 'blossom'),
          B(-3, 7.5, -6, 4, 2, 2, '#f4b6d2', 'blossom'), B(1.5, 7, -5.8, 3, 3, 2, '#f7c9de', 'blossom'),
          ...[[-3.5, 9, 5.2], [3.5, 8.5, 5.2]].map(([x, y, z]) => B(x - 1.5, y - 1.5, z, 3, 3, 1, '#ffd9ea', 'plain', { pal: { p: '#ffd9ea', q: '#f08cba', y: '#ffd84a', g: '#5b8f3a' }, f: ['pqp', 'qyq', 'pqp'] })),
          B(-1, 9, 4.6, 1, 1, 1, '#6d9c3b', 'plain'), B(2, 7, 5, 1, 1, 1, '#6d9c3b', 'plain'), B(5, 9.5, 2, 1, 1, 1, '#6d9c3b', 'plain'), B(-6, 9, 2, 1, 1, 1, '#6d9c3b', 'plain'),
        ]),
        P([B(-0.5, -3, -0.5, 1, 3, 1, '#f4b6d2', 'blossom')], { pivot: [5, 7, -4], anim: [swing('z', 0.18, 2)] }),
        P([B(-0.5, -4, -0.5, 1, 4, 1, '#ef9cc4', 'blossom')], { pivot: [-5, 7, -4], anim: [swing('z', 0.18, 2, 1.4)] }),
        P([B(-0.5, -2, -0.5, 1, 2, 1, '#f7c9de', 'blossom')], { pivot: [-5, 7, 1.500], anim: [swing('z', 0.18, 2, 2.6)] }),
      ],
      particles: [{ type: 'cherry_leaves', rate: 4, pts: [[-5, 9, 4], [5, 9, 4], [-5, 9, -4], [5, 9, -4]] }],
    },
    {
      id: 'amethyst_crown', name: 'Amethyst Crown', desc: 'Budding amethyst, cut from a geode. It rings when you walk.',
      parts: [
        P(square(7, 2, 5, 1, '#7b56b8', 'crystalblock')),
        ...[[-3.4, 4.2, 4, 0.1, 0.25], [0, 4.5, 7, 0.12, 0], [3.4, 4.2, 5, 0.1, -0.25], [4.5, 0.6, 5, -0.05, -0.28], [4.4, -3, 4, -0.15, -0.3], [-4.5, 0.6, 5, -0.05, 0.28], [-4.4, -3, 4, -0.15, 0.3], [0, -4.5, 6, -0.2, 0], [2.2, -4.4, 3, -0.2, -0.15], [-2.2, -4.4, 3, -0.2, 0.15]].map(([x, z, h, rx, rz], i) =>
          P([B(-1, 0, -1, 2, h, 2, i % 2 ? '#b38ef3' : '#9a6fe0', 'crystal'), B(-0.5, h, -0.5, 1, 1, 1, '#e6b8ff', 'crystal')], { pivot: [x, 8.5, z], rot: [rx, 0, rz] })),
        P([], { pivot: [0, 14, 0], anim: [spin(1)], kids: around(3, 0, () => [B(-0.5, -1, 6.5, 1, 2, 1, '#cfa0f3', 'crystal')], { part: i => ({ anim: [bob(0.8, 1.9, i * 2)] }) }) }),
      ],
      particles: [{ type: 'end_rod', rate: 3, pts: [[0, 16, 5], [-5, 14, 1], [5, 14, 1], [0, 15, -5]] }],
    },
    {
      id: 'redstone_tophat', name: 'Redstone Top Hat', desc: 'Formal wear for engineers. The torch is always on.',
      parts: [
        P([
          B(-6, 8, -6, 12, 1, 12, '#26262b', 'cloth'),
          B(-4, 9, -4, 8, 8, 8, '#2c2c32', 'cloth'),
          B(-4.25, 9, -4.25, 8.5, 2, 8.5, '#a12722', 'cloth'),
          B(-4, 17, -4, 8, 1, 8, '#8f8f8f', 'slab'),
          // Redstone dust on the slab, running to the torch.
          B(-3, 18, -0.5, 6, 0.1, 1, '#e2130b', 'glow'), B(-0.5, 18, 0.5, 1, 0.1, 2.5, '#e2130b', 'glow'), B(-0.5, 18, -3, 1, 0.1, 2.5, '#a80d07', 'glow'),
          B(-1, 18, -1, 2, 5, 2, '#7a5d34', 'plain', { pal: { a: '#8a6a3c', b: '#6b5130' }, s: ['ab', 'ba', 'ab', 'ab', 'bb'], f: ['ab', 'ab', 'ba', 'ab', 'bb'], k: ['ab', 'ba', 'ab', 'ab', 'bb'] }),
        ]),
        P([B(-1, -1, -1, 2, 2, 2, '#ff2a1a', 'glow', { pal: { r: '#ff2a1a', w: '#ffb7a8', d: '#c9160b' }, s: ['rw', 'dr'], f: ['wr', 'rd'], k: ['rw', 'dr'], t: ['wr', 'rw'] })], { pivot: [0, 23.5, 0] }),
        P([B(-2, -2, -2, 4, 4, 4, '#ff2a1a', 'glow')], { pivot: [0, 23.5, 0], alpha: 0.22, anim: [{ t: 'pulse', amp: 0.12, speed: 4 }] }),
      ],
      particles: [{ type: 'dust', rate: 5, pts: [[0, 24.5, 0]] }],
    },
    {
      id: 'storm_cloud', name: 'Storm Cloud', desc: 'Your own bad weather, with a lightning rod to be safe.',
      parts: [
        P([
          B(-2, 8, -2, 4, 1, 4, '#c0674c', 'metal'), B(-0.5, 9, -0.5, 1, 4, 1, '#c0674c', 'metal'), B(-1.5, 13, -1.5, 3, 3, 3, '#d07b5b', 'metal'),
        ]),
        P([
          B(-7, 0, -4, 14, 3, 8, '#8a93a3', 'cloud'), B(-5, 3, -3, 8, 2, 6, '#a6afbd', 'cloud'), B(-8, 1, -2, 1, 2, 5, '#8a93a3', 'cloud'), B(7, 0, -3, 2, 2, 5, '#8a93a3', 'cloud'), B(-4, 0, 4, 7, 3, 2, '#97a0b0', 'cloud'), B(-2, 0, -6, 7, 2, 2, '#97a0b0', 'cloud'),
        ], { pivot: [0, 20, 0], anim: [bob(0.5, 1.3)] }),
        P([B(1, 18, -0.5, 1, 2, 1, '#ffffff', 'glow'), B(0, 17, -0.5, 1, 2, 1, '#e4f2ff', 'glow'), B(-1, 16, -0.5, 1, 2, 1, '#ffffff', 'glow')], { anim: [{ t: 'blink', on: 0.16, period: 2.1 }] }),
        P([B(-2, 12.5, -2, 4, 4, 4, '#ffffff', 'glow')], { alpha: 0.35, anim: [{ t: 'blink', on: 0.16, period: 2.1 }] }),
      ],
      particles: [{ type: 'rain', rate: 16, pts: [[-6, 19.5, 0], [6, 19.5, 0], [-3, 19.5, 3], [3, 19.5, -3], [4, 19.5, 3], [-4, 19.5, -3]] }, { type: 'electric_spark', rate: 2, pts: [[0, 16.5, 0]] }],
    },
    {
      id: 'beacon', name: 'Beacon', desc: 'A full beacon, powered by you. The beam is real.',
      parts: [
        P([B(-4, 8, -4, 8, 2, 8, '#1b1429', 'obsidian'), B(-2, 10, -2, 4, 4, 4, '#7cf0e4', 'glow', { pal: { a: '#7cf0e4', b: '#c9fffa', c: '#3fc6bd' }, s: ['cabc', 'abba', 'bbaa', 'caac'], f: ['cabc', 'abba', 'bbaa', 'caac'], k: ['cabc', 'abba', 'bbaa', 'caac'], t: ['cabc', 'abba', 'bbaa', 'caac'] })]),
        P(square(10, 6, 4, 1, '#cfeff2', 'glass').concat([B(-4, 16, -4, 8, 1, 8, '#cfeff2', 'glass')]).map(b => b), { alpha: 0.4 }),
        P([
          ...[[-4, -4], [3, -4], [-4, 3], [3, 3]].map(([x, z]) => B(x - 0.02, 10, z - 0.02, 1.04, 7, 1.04, '#e3fbfd', 'plain')),
          B(-4, 16, 3.05, 8, 1, 1, '#e3fbfd', 'plain'), B(-4, 16, -4.05, 8, 1, 1, '#e3fbfd', 'plain'), B(-4.05, 16, -3, 1, 1, 6, '#e3fbfd', 'plain'), B(3.05, 16, -3, 1, 1, 6, '#e3fbfd', 'plain'),
        ]),
        P([B(-1, 0, -1, 2, 24, 2, '#e9ffff', 'glow')], { pivot: [0, 14, 0], anim: [spin(0.9)] }),
        P([B(-2, 0, -2, 4, 24, 4, '#a5f6f4', 'glow')], { pivot: [0, 14, 0], alpha: 0.3 }),
      ],
      particles: [{ type: 'end_rod', rate: 3, pts: [[0, 24, 0], [0, 32, 0], [0, 38, 0]] }],
    },
  ];

  function EYE() {
    const face = ['geg', 'eke', 'geg'];
    return { pal: { g: '#1f6e5c', e: '#4fd6ac', k: '#0c2a26' }, f: face, k: face, s: face, t: ['geg', 'ege', 'geg'], b: ['geg', 'ege', 'geg'] };
  }
  function FLAME() {
    return ['....a.....', '....a..a..', '.a..ab.a..', '.a.abb....', '.ab.bba.a.', '..abbbbab.', '.abbccbba.', '.abcccbba.', 'abbcwccbba', 'abccwwccba'];
  }

  const YB = { Y: '#fff78a', y: '#f7d43a', o: '#e8a51c', O: '#c97a12', K: '#3b1c06', k: '#6e3f0c' };
  const FOX = { o: '#e37c24', O: '#c8651a', w: '#f2ece4', g: '#d5ccc2', k: '#1b1512', b: '#4a2c1c' };
  const WI = { a: '#1f1f1f', b: '#2b2b2b', c: '#141414', w: '#eaf6ff', g: '#8f9aa3', m: '#4d4d4d' };
  const WFUR = { a: '#17171b', b: '#222228' };

  const PETS = [
    {
      id: 'baby_blaze', name: 'Baby Blaze', desc: 'Hatched next to a spawner. Follows you and keeps you lit.',
      mount: 'float', scale: 0.62, offset: [12, 5, 0],
      parts: [
        P([B(-4, -4, -4, 8, 8, 8, '#f0b429', 'blazeskin', { pal: YB,
          f: ['yYyyYyyY', 'YyoYyyoy', 'yooyoYyo', 'KKKyyKKK', 'oKKooKKo', 'yooOOooy', 'OokkkkoO', 'oOoooOoo'] })], { anim: [bob(0.6, 2.2)] }),
        ...[[9, 0, 1.5, 0], [7, -8, -1.9, 0.785], [5, -16, 2.3, 0.3]].map(([r, y, sp, st], ring) => P([], { pivot: [0, y, 0], anim: [spin(sp)], kids: around(4, 0, () => [B(-1, -4, r - 1, 2, 8, 2, '#f7b52a', 'rod')], { start: st, part: i => ({ anim: [bob(1, 2.6, i * 1.57 + ring)] }) }) })),
      ],
      particles: [{ type: 'flame', rate: 5, pts: [[0, 5, 0], [5, -4, 0], [-5, -8, 0], [0, -14, 4]] }, { type: 'smoke', rate: 3, pts: [[0, 6, 0]] }],
    },
    {
      id: 'allay', name: 'Allay', desc: 'Brings you things. Mostly it just wants to dance.',
      mount: 'float', scale: 1, offset: [12.2, 4.9, 1],
      parts: [
        P([
          // The game's own proportions: a tiny chest with a torn hem, two short arms at its sides.
          B(-1.5, -4, -1, 3, 4, 2, '#3487c0', 'glow', { pal: { a: '#28b3e8', b: '#1ea7db', c: '#3487c0', d: '#4a9fdc' }, f: ['aba', 'bab', 'cac', 'd.c'], k: ['cbc', 'bab', 'cbd', '.d.'], s: ['cb', 'dc', 'cd', 'd.'], t: ['aba', 'aba'], b: ['...', '...'] }),
        ], { anim: [bob(0.6, 2.4)], kids: [
          // The see-through robe under it, longer and just as torn.
          P([B(-1.3, -5.2, -0.8, 2.6, 5, 1.6, '#2983d1', 'glow', { pal: { a: '#2983d1', b: '#388cd9' }, f: ['aaa', 'aaa', 'aaa', 'bab', 'a.b'], k: ['aaa', 'aaa', 'aaa', 'aba', '.b.'], s: ['aa', 'aa', 'aa', 'ab', 'b.'], t: ['...', '...'], b: ['...', '...'] })], { alpha: 0.6 }),
          // The head: plain light blue, paler at the brow, two small white eyes.
          P([B(-2.5, 0, -2.5, 5, 5, 5, '#3de0f7', 'glow', { pal: { a: '#3de0f7', b: '#80fcff', c: '#1fc4f2', d: '#28b3e8', p: '#4ce9ff', w: '#ffffff' },
            f: ['pbbbp', 'baaab', 'awawa', 'pwpwp', 'caaac'], ...sides(['ppppp', 'dcapp', 'cddcp', 'dcccp', 'cdccc']), k: ['ppppp', 'pacap', 'acdca', 'cdddc', 'cdcdc'], t: ['papap', 'abbba', 'pbbbp', 'abbba', 'pbbbp'], b: ['ddddd', 'dcccd', 'dcccd', 'dcccd', 'ddddd'] })], { anim: [swing('z', 0.14, 2.4)] }),
          ...[1, -1].map(s => P([B(-0.5, -3.5, -1, 1, 4, 2, '#1fc4f2', 'glow', { pal: { a: '#1fc4f2', b: '#28c7ff', c: '#10c1ff', d: '#50d9ff' }, s: ['bd', 'cb', 'ac', 'ba'], f: ['d', 'b', 'c', 'a'], k: ['a', 'c', 'b', 'c'] })], { pivot: [s * 2.05, -0.5, 0], rot: [-0.3, 0, s * 0.08], anim: [swing('x', 0.12, 2.4)] })),
          // Ribbon wings: a thin arm out from the back with torn ends hanging off it.
          ...[1, -1].map(s => P([B(s > 0 ? 0 : -8, -5, 0, 8, 5, 0.05, '#22cfff', 'glow', { pal: { a: '#4ce9ff', b: '#22cfff', c: '#419cda', d: '#28b3e8' }, f: (s > 0 ? r => r : r => r.map(q => q.split('').reverse().join('')))(['bba.....', '.bbabaaa', '.cb.db..', '..c..db.', '...c....']), k: null })],
            { pivot: [s * 0.5, -0.6, -1.05], rot: [0, s * 0.6, s * 0.12], anim: [swing('y', 0.3, 9, s > 0 ? 0 : Math.PI)] })),
        ] }),
      ],
      particles: [{ type: 'note', rate: 1.2, pts: [[0, 6, 0]] }],
    },
    {
      id: 'mini_dragon', name: 'Mini Dragon', desc: 'The Ender Dragon, pocket size. Still thinks it owns the End.',
      mount: 'float', scale: 0.34, offset: [18, 9, -2],
      parts: [
        P([
          B(-4, 0, -8, 8, 8, 16, '#1e1e22', 'scale'), B(-1, 8, -6, 2, 2, 3, '#6f6f78', 'horn'), B(-1, 8, -1, 2, 2, 3, '#6f6f78', 'horn'), B(-1, 8, 4, 2, 2, 3, '#6f6f78', 'horn'),
          ...[-5, 3].flatMap(x => [B(x, -2, 3, 2, 4, 3, '#17171a', 'scale'), B(x, -2, 6, 2, 1, 2, '#6f6f78', 'horn'), B(x - (x < 0 ? 0.5 : -0.5), -2, -7, 2, 5, 4, '#17171a', 'scale'), B(x, -2, -3, 2, 1, 2, '#6f6f78', 'horn')]),
        ], { kids: [
          P([B(-2.5, -2.5, 0, 5, 5, 5, '#1e1e22', 'scale'), B(-0.5, 2.5, 1, 1, 2, 3, '#6f6f78', 'horn')], { pivot: [0, 6, 7], rot: [-0.45, 0, 0], anim: [swing('y', 0.1, 1.4)], kids: [
            P([B(-2.5, -2.5, 0, 5, 5, 4, '#1e1e22', 'scale'), B(-0.5, 2.5, 0.5, 1, 2, 3, '#6f6f78', 'horn')], { pivot: [0, 0, 4.4], rot: [0.1, 0, 0], anim: [swing('y', 0.12, 1.4, 0.7)], kids: [
              P([
                B(-4, -2, 0, 8, 7, 8, '#1e1e22', 'scale', { pal: { a: '#1e1e22', b: '#2b2b30', c: '#141417', p: '#e079fa', q: '#cc00fa' }, f: ['abaabaab', 'aabaabaa', 'cccaaccc', 'pqcaacqp', 'abaaaaba', 'baabbaab', 'cacaacac'], ...sides(['abaabaab', 'aabaabaa', 'abaaaccc', 'aabaacqp', 'abaabaca', 'baabaaba', 'cacacaca']) }),
                B(-3, -1, 8, 6, 3, 7, '#232328', 'scale'), B(-3, 2, 13, 2, 1, 2, '#6f6f78', 'horn'), B(1, 2, 13, 2, 1, 2, '#6f6f78', 'horn'),
                B(-3, 5, 1, 1, 3, 3, '#6f6f78', 'horn'), B(2, 5, 1, 1, 3, 3, '#6f6f78', 'horn'),
              ], { pivot: [0, 0.5, 3.4], rot: [0.4, 0, 0], anim: [swing('x', 0.06, 1.9)], kids: [
                P([B(-3, -2, 0, 6, 2, 7, '#19191d', 'scale')], { pivot: [0, -1, 8], rot: [0.14, 0, 0], anim: [swing('x', 0.12, 1.9)] }),
              ] }),
            ] }),
          ] }),
          TAIL(5, (i) => [B(-2 + i * 0.25, -2 + i * 0.25, -5, 4 - i * 0.5, 4 - i * 0.5, 5.2, '#1e1e22', 'scale'), B(-0.5, 2 - i * 0.25, -4, 1, 2, 3, '#6f6f78', 'horn')], [0, 5, -7.5], 4.7, 0.2, -0.12),
          ...[1, -1].map(s => {
            const m = (b) => s > 0 ? b : B(-(b[0] + b[3]), b[1], b[2], b[3], b[4], b[5], b[6], b[7]);
            return P([m(B(0, -1, -1, 14, 2, 2, '#6f6f78', 'horn')), m(B(0, 0, -11, 14, 0.1, 10, '#3a3a42', 'membrane'))], { pivot: [s * 4, 7, 4], rot: [0, 0, s * 0.45], anim: [swing('z', 0.4, 3.2, s > 0 ? 0 : Math.PI)], kids: [
              P([m(B(0, -0.5, -0.5, 14, 1, 1, '#6f6f78', 'horn')), m(B(0, 0, -11, 14, 0.1, 10.5, '#3a3a42', 'membrane'))], { pivot: [s * 14, 0, 0], rot: [0, 0, -s * 0.5], anim: [swing('z', 0.45, 3.2, s > 0 ? -1 : Math.PI - 1)] }),
            ] });
          }),
        ] }),
      ],
      particles: [{ type: 'dragon_breath', rate: 4, pts: [[0, 9, 30]] }],
    },
    {
      id: 'bee', name: 'Bee', desc: 'Circles your head. Has not found a flower yet.',
      mount: 'orbit', scale: 0.62, offset: [12.5, 11],
      parts: [
        P([
          B(-3.5, -3.5, -5, 7, 7, 10, '#edb93c', 'fur', (() => {
            const side = ['yykkyykkyy', 'yykkyykkyy', 'YykkYykkyy', 'yykkyykkky', 'yykkyykkky', 'oykkoykkyo', 'oykkoykkoo'];
            return { pal: { y: '#edb93c', Y: '#f8d565', o: '#cf9a26', k: '#43251a', w: '#cfe7ee', e: '#1f1310', p: '#e8896b' },
              f: ['yyyyyyy', 'yYyyyYy', 'yyyyyyy', 'eeyyyee', 'eweyewe', 'oyyyyyo', 'ooyyyoo'], r: side.map(r => r.split('').reverse().join('')), l: side, t: ['yyyyyyy', 'yyyyyyy', 'kkkkkkk', 'kkkkkkk', 'yyYYyyy', 'yyyyyyy', 'kkkkkkk', 'kkkkkkk', 'yyyyyyy', 'yyyyyyy'] };
          })()),
          B(-0.5, -0.5, -7, 1, 1, 2, '#2a1610', 'plain'),
          B(1.5, 1.5, 5, 1, 2, 3, '#43251a', 'plain'), B(-2.5, 1.5, 5, 1, 2, 3, '#43251a', 'plain'),
          ...[2, 0, -2].flatMap(z => [B(-2.5, -5.5, z, 1, 2, 0.6, '#2a1610', 'plain'), B(1.5, -5.5, z, 1, 2, 0.6, '#2a1610', 'plain')]),
        ], { anim: [bob(0.6, 3.4)] }),
        ...[1, -1].map(s => P([s > 0 ? B(0, 0, -5, 9, 0.1, 6, '#d9ecf5', 'wing') : B(-9, 0, -5, 9, 0.1, 6, '#d9ecf5', 'wing')], { pivot: [s * 1.5, 3.6, 2], rot: [0, s * 0.26, 0], alpha: 0.72, anim: [swing('z', 0.6, 40, s > 0 ? 0 : Math.PI)] })),
      ],
      particles: [{ type: 'honey', rate: 1, pts: [[0, -5, -3]] }],
    },
    {
      id: 'mini_ghast', name: 'Mini Ghast', desc: 'Small, sad and floating. Do not reflect its fireballs.',
      mount: 'float', scale: 0.42, offset: [13, 8, 0],
      parts: [
        P([B(-8, -8, -8, 16, 16, 16, '#f0f0f0', 'ghastskin', { pal: { a: '#f0f0f0', b: '#dfdfdf', c: '#c9c9c9', k: '#4a4a4a', d: '#8a8a8a', w: '#ffffff', t: '#b9c4cf' }, f: [
          'aawaaaabaaawaaaa', 'awaaabaaaaaaabaa', 'aaaaaaaawaaaaaaa', 'abaaaaaaaaaabaaa', 'aaaaaaaaaaaaaaaa', 'aadddaaaaaadddaa', 'aakkkkaaaakkkkaa', 'aaakkaaaaaakkaaa', 'aaattaaaaaattaaa', 'baattaaaaaattaab', 'aaataakkkkaataaa', 'aaataakddkaataaa', 'aabaaadddaaaabaa', 'babbaaaaaaabbabb', 'bbcbbabbabbbcbbc', 'cbccbbcbbcbccbcc'] })],
          { anim: [bob(1.4, 1.3)], kids: [[-5, 5, 9], [0, 5, 12], [5, 5, 8], [-4, 0, 11], [4, 0, 13], [-6, -5, 8], [-1, -5, 12], [4, -5, 10], [0, 0, 9]].map(([x, z, len], i) =>
            P([B(-1, -len / 2, -1, 2, len / 2, 2, '#e6e6e6', 'ghastskin')], { pivot: [x, -8, z], anim: [swing('x', 0.2, 1.8, i * 0.9)], kids: [P([B(-1, -len / 2, -1, 2, len / 2, 2, '#d6d6d6', 'ghastskin')], { pivot: [0, -len / 2, 0], anim: [swing('x', 0.35, 1.8, i * 0.9 - 0.9)] })] })) }),
      ],
      particles: [{ type: 'cloud', rate: 1.5, pts: [[0, -18, 0], [4, -16, 3]] }],
    },
    {
      id: 'magma_cube', name: 'Magma Cube', desc: 'Hops beside you. Do not pet it.',
      mount: 'ground', scale: 0.8, hop: { h: 6, speed: 2.2 },
      parts: [
        P([B(-2, 2, -2, 4, 4, 4, '#ff9a1f', 'lava')]),
        // Eight slices, like the real one: they come apart as it jumps.
        ...Array.from({ length: 8 }, (_, i) => {
          const rows = { 5: 'dLddddLd', 4: 'yryddyry', 3: 'dLdddLdd' };
          const f = rows[i] ? [rows[i]] : null;
          return P([B(-4, i, -4, 8, 1, 8, i % 3 === 1 ? '#4a130b' : '#360d08', 'magma', f ? { pal: { d: '#360d08', L: '#5e1a0e', y: '#ffd83d', r: '#e8501a' }, f } : null)], { anim: [{ t: 'hopstretch', amp: 0.32 * i }] });
        }),
        P([B(-3.5, 0.3, -3.5, 7, 7.4, 7, '#ff7a14', 'lava')]),
      ],
      particles: [{ type: 'flame', rate: 4, pts: [[0, 9, 0], [4, 4, 2], [-4, 4, -2]] }],
    },
    {
      id: 'mini_wither', name: 'Mini Wither', desc: 'Three heads, one bad mood. Mostly harmless at this size.',
      mount: 'float', scale: 0.5, offset: [13.5, 4, 0],
      parts: [
        P([B(-10, -2, -1.5, 20, 3, 3, '#1f1f1f', 'witherbone'), B(-1.5, -12, -1.5, 3, 10, 3, '#242424', 'witherbone'),
          B(-5.5, -4.5, 0, 11, 2, 2, '#2b2b2b', 'witherbone'), B(-5.5, -7.5, 0, 11, 2, 2, '#2b2b2b', 'witherbone'), B(-5.5, -10.5, 0, 11, 2, 2, '#2b2b2b', 'witherbone')], { anim: [bob(0.8, 1.6)], kids: [
          P([B(-1.5, -6, -1.5, 3, 6, 3, '#1f1f1f', 'witherbone')], { pivot: [0, -12, 0], rot: [0.35, 0, 0], anim: [swing('x', 0.2, 1.6)] }),
          P([B(-4, 0, -4, 8, 8, 8, '#232323', 'witherbone', { pal: WI, f: ['abaababa', 'babaabab', 'aabbabaa', 'wwcaacww', 'gwcaacwg', 'abaccaba', 'cggggggc', 'acccccca'] })], { pivot: [0, 1, 0], anim: [swing('y', 0.22, 1.1), swing('x', 0.08, 1.7)] }),
          ...[1, -1].map(s => P([B(-3, 0, -3, 6, 6, 6, '#262626', 'witherbone', { pal: WI, f: ['ababab', 'baabba', 'wwccww', 'abccba', 'cggggc', 'acccca'] })], { pivot: [s * 8.5, 0, 0], rot: [0, s * 0.25, 0], anim: [swing('y', 0.35, 1.4, s), swing('x', 0.12, 1.9, s)] })),
        ] }),
      ],
      particles: [{ type: 'smoke', rate: 5, pts: [[0, -14, 0], [-8, 5, 0], [8, 5, 0]] }],
    },
    {
      id: 'fox', name: 'Fox', desc: 'Sits on your shoulder and steals your sweet berries.',
      mount: 'shoulder', scale: 0.55,
      parts: [
        // Sitting: body upright, front legs straight, tail round the back.
        P([B(-3, 0, -5.5, 6, 11, 6, '#e37c24', 'fur', { pal: FOX, f: ['owwwwo', 'owwwwo', 'owwwwo', 'owwwwo', 'oowwoo', 'oowwoo', 'oowwoo', 'ooooOo', 'oOoooo', 'oooooo', 'OoooOO'] })], { rot: [0.42, 0, 0], pivot: [0, 0, 0] }),
        P([B(-3.1, 0, 1.3, 2, 7, 2, '#4a2c1c', 'fur'), B(1.1, 0, 1.3, 2, 7, 2, '#4a2c1c', 'fur'), B(-4, 0, -4, 2, 2, 6, '#4a2c1c', 'fur'), B(2, 0, -4, 2, 2, 6, '#4a2c1c', 'fur'), B(-4, 1, -4, 2, 4, 4, '#d8741f', 'fur'), B(2, 1, -4, 2, 4, 4, '#d8741f', 'fur')]),
        P([
          B(-4, 0, -2, 8, 6, 6, '#e37c24', 'fur', { pal: FOX, f: ['ooOooOoo', 'oooooooo', 'okwooowk', 'wwwoowww', 'wwwwwwww', 'gwwwwwwg'], r: ['oooOoo', 'ooooOo', 'oooooo', 'wooOoo', 'wwoooo', 'gwwooo'], l: ['ooOooo', 'oOoooo', 'oooooo', 'ooOoow', 'ooooww', 'ooowwg'] }),
          B(-2, 0, 4, 4, 2, 3, '#f2ece4', 'fur', { pal: FOX, f: ['wkkw', 'gwwg'], t: ['okko', 'oooo', 'oooo'] }),
          B(-4, 6, 0, 2, 2, 1, '#e37c24', 'fur', { pal: FOX, f: ['kk', 'ow'], k: ['kk', 'oo'] }), B(2, 6, 0, 2, 2, 1, '#e37c24', 'fur', { pal: FOX, f: ['kk', 'wo'], k: ['kk', 'oo'] }),
        ], { pivot: [0, 9.5, 1.5], anim: [swing('z', 0.12, 1.1), swing('y', 0.2, 0.7)], kids: [
          P([B(-3, -0.5, -0.5, 5, 1, 1, '#4f7a2c', 'plain'), B(-4, -1, -1, 2, 2, 2, '#b3202c', 'plain'), B(1, -1, -1, 2, 2, 2, '#8f1620', 'plain')], { pivot: [0, 0.2, 7.2] }),
        ] }),
        P([], { pivot: [2, 2, -2.5], rot: [0, -1.75, 0], kids: [TAIL(3, (i) => [B(-2, -2, -4, 4, 4, 4.2, i === 2 ? '#f2ece4' : '#e37c24', 'fur')], [0, 0, 0], 3.8, 0.16, 0.18)] }),
      ],
      particles: [{ type: 'heart', rate: 0.4, pts: [[0, 18, 3]] }],
    },
    {
      id: 'snow_golem', name: 'Snow Golem', desc: 'Stands beside you and leaves snow wherever you stop.',
      mount: 'ground', scale: 0.6,
      parts: [
        P([B(-6, 0, -6, 12, 12, 12, '#f3fafa', 'snow')]),
        P([B(-5, 0, -5, 10, 10, 10, '#f8ffff', 'snow', { pal: { a: '#f8ffff', b: '#e3f0f2', k: '#3a3230' }, f: ['aaaabaaaaa', 'aabaaaaaba', 'aaaakkaaaa', 'abaakkaaaa', 'aaaaaaaaba', 'aaaaaaabaa', 'aaaakkaaaa', 'abaakkaaba', 'aaaaaaaaaa', 'babaabaabb'] })], { pivot: [0, 11.5, 0], anim: [swing('y', 0.1, 1.2)], kids: [
          P([B(-5, 0, -5, 10, 10, 10, '#d9801e', 'pumpkin', { pal: { o: '#d9801e', O: '#c06a14', l: '#eb9a34', k: '#33200c', d: '#7a4410' }, f: ['OoloOOoloO', 'OoloOOoloO', 'OkklOOlkkO', 'OkkkOOkkkO', 'OdkklokkdO', 'OolodkdloO', 'OkdkdkdkdO', 'OkkkkkkkkO', 'OodkdkkdoO', 'OoloOOoloO'], t: ['OolooooloO', 'oloOoOoolo', 'ololoololo', 'oOloddolOo', 'oooddddooo', 'oooddddooo', 'oOloddolOo', 'ololoololo', 'oloOoOoolo', 'OolooooloO'] }), B(-1, 10, -1, 2, 2, 2, '#5d7a2a', 'bark')], { pivot: [0, 9.5, 0], anim: [swing('y', 0.25, 1.2), swing('z', 0.05, 2)] }),
          ...[1, -1].map(s => P([s > 0 ? B(0, -1, -1, 12, 2, 2, '#6b5130', 'bark') : B(-12, -1, -1, 12, 2, 2, '#6b5130', 'bark'), B(s * 9 - 0.5, 1, -0.5, 1, 3, 1, '#6b5130', 'bark')], { pivot: [s * 4, 7, 0], rot: [0, 0, s * 0.35], anim: [swing('z', 0.2, 2.6, s > 0 ? 0 : Math.PI)] })),
        ] }),
      ],
      particles: [{ type: 'snowflake', rate: 5, pts: [[0, 32, 0], [-7, 18, 3], [7, 18, -3]] }],
    },
  ];

  // A chain of n segments hanging backwards, each swinging a little later.
  function TAIL(n, boxes, pivot, step, amp, bend) {
    let part = null;
    for (let i = n - 1; i >= 0; i--) part = P(boxes(i), { pivot: i ? [0, 0, -step] : pivot, rot: [i ? bend : bend * 1.5, 0, 0], anim: [swing('y', amp, 2.4, -i * 0.7)], kids: part ? [part] : [] });
    return part;
  }

  const rnd = (x, y, s) => { let h = (Math.imul(x + 11, 374761393) + Math.imul(y + 7, 668265263) + Math.imul(s + 3, 974634777)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  // ── Capes ── a 20x32 picture (twice the game's cape, so it has room
  // for a real drawing), painted here and turned into a 128x64 cape PNG.
  // `bg(x, y)` gives the colour of a cloth pixel; `art` is a pixel drawing
  // laid over it, one letter per pixel, coloured by `pal`. Most drawings
  // are the same left and right, so only their left half is written down.
  const mix = (a, b, t) => { const p = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16); return '#' + [0, 1, 2].map(i => Math.max(0, Math.min(255, Math.round(p(a, i) + (p(b, i) - p(a, i)) * t))).toString(16).padStart(2, '0')).join(''); };
  const hash = (x, y, s) => rnd(x, y, s);
  const lit = (c, n) => n > 0 ? mix(c, '#ffffff', n) : mix(c, '#000000', -n);
  const FOLD = [-2, 0, 1, 2, 1, 0, -1, -2, -1, 0, 0, 1, 2, 1, 0, -1, -2, -1, 0, -1];
  // Top to bottom through the stops in flat steps, with a checkered row where two steps meet.
  const steps = (stops, n) => (x, y) => { const q = y / 31 * n, i = Math.floor(q) + (q % 1 > 0.66 && (x + y) % 2 ? 1 : 0), t = Math.min(1, i / n) * (stops.length - 1), k = Math.min(stops.length - 2, Math.floor(t)); return mix(stops[k], stops[k + 1], t - k); };
  // Cloth that hangs in folds, with a trim round the edge.
  const cloth = (stops, trim, hem) => { const base = steps(stops, 6); return (x, y) => {
    if (trim && (x === 0 || x === 19 || y === 0 || y === 31)) return lit(trim, y === 31 || x === 19 ? -0.22 : x === 0 ? 0 : 0.14);
    if (hem && y >= 27) { const h = hem[y - 27], c = h && h[x % h.length]; if (c && c !== '.') return c; }
    return lit(base(x, y), FOLD[x] * 0.035); }; };
  const half = (rows) => rows.map(r => r + r.split('').reverse().join(''));
  const dist = (x, y, cx, cy) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
  const starAt = (x, y, s, chance) => { const r = hash(x, y, s); return r < chance ? (r < chance * 0.3 ? '#ffffff' : r < chance * 0.65 ? '#b9c8ff' : '#7f8fd0') : null; };
  const pine = (x, y, cx, top, base) => y >= top && y <= base && Math.abs(x - cx) <= Math.floor(((y - top) % 4 + 1 + (y - top) / 4) / 1.7);

  const CAPES = [
    { id: 'cape_plain', name: 'Plain Red', desc: 'A normal cape. No picture, no story.',
      bg: cloth(['#b3202c', '#a51c28', '#8c1621'], null), pal: {}, art: [] },
    { id: 'cape_frost', name: 'Frost', desc: 'The Icey Client cape. Cold to the touch.',
      bg: cloth(['#0b2447', '#14508a', '#2f8fd0', '#7fd4f7'], '#e6f7ff'), pal: { w: '#ffffff', a: '#c4ecff', b: '#7fd0f5' }, at: [1, 6],
      art: half(['.......ww', '.....w.wa', '......wwa', '..w....wa', '..ww.w.wa', '.wwaw..wa', '...wawwwa', '....wawaa', 'wwwwwaaab', 'waaaaaabb', '....wawaa', '...wawwwa', '.wwaw..wa', '..ww.w.wa', '..w....wa', '......wwa', '.....w.wa', '.......ww']) },
    { id: 'cape_creeper', name: 'Creeper', desc: 'That hiss behind you is only the cape.',
      bg: (x, y) => { const n = hash(x >> 1, y >> 1, 3), c = n < 0.18 ? '#3f9a35' : n < 0.42 ? '#4caf40' : n < 0.8 ? '#58c04b' : '#83d877'; return x === 0 || x === 19 || y === 31 ? lit(c, -0.28) : c; }, pal: { k: '#0b1a09', d: '#1d3f19' }, at: [2, 7],
      art: half(['.kkkkk..', '.kkkkk..', '.kkkkk..', '.kkkkd..', '.kkkdd..', '......kk', '......kk', '....kkkk', '....kkkk', '....kkkk', '....kkkk', '....kkdd', '....kk..', '....kd..']) },
    { id: 'cape_ender', name: 'Eye of Ender', desc: 'Thrown once, never broke. It watches back.',
      bg: (() => { const c = cloth(['#0d0716', '#1d0f33', '#341a5c', '#1d0f33'], '#7a35c9'); return (x, y) => { const d = dist(x, y, 10, 14); if (d < 8.2 && x && x < 19) { const sl = Math.abs(x + 0.5 - 10) / 1.7 + Math.abs(y + 0.5 - 14) / 5.4; if (sl < 1) return sl < 0.55 ? '#04110e' : '#0b2a24'; if (d > 7.2) return '#0a3b33'; if (dist(x, y, 7, 10.5) < 1.3) return '#e6fff7'; return d > 5.8 ? '#14705c' : d > 4.2 ? '#1fa583' : x + y < 21 ? '#7df0c4' : '#43cfa0'; } const s = hash(x, y, 9); return x && x < 19 && y && y < 31 && s < 0.05 ? (s < 0.02 ? '#e9b8ff' : '#a45cf0') : c(x, y); }; })(), pal: {}, art: [] },
    { id: 'cape_dragon', name: 'Ender Dragon', desc: 'Free the End, wear the End.',
      bg: cloth(['#1a0b2b', '#3b1763', '#7a2fb8', '#c65cf0'], '#0d0716'), pal: { k: '#0e0e12', d: '#1d1d24', g: '#34343f', h: '#8f8f9e', w: '#c9c9d6', p: '#ff7bff', q: '#c81fe0' }, at: [1, 6],
      art: half(['.hw......', '.hhw.....', '..hhw....', '..ghh....', '...ghh.kk', '....ggkkd', '....kkkdg', '...kkdddg', '..kkdddgg', '..kddddgg', '.kkqqqddg', '.kkppqqdd', '.kkkpppdd', '..kkkkddd', '...kkdddg', '....kddgg', '....kddgg', '....kdkdg', '....kdkdd', '....kkddd', '.....kkkk', '......w.w']) },
    { id: 'cape_portal', name: 'Nether Portal', desc: 'Step through. Mind the ghast on the other side.',
      bg: (x, y) => { if (x < 3 || x > 16 || y < 3 || y > 28) { const e = (x % 4 === 3 && x < 16) || (y % 4 === 3), n = hash(x, y, 23); return e ? '#0b0714' : n > 0.86 ? '#4a3178' : n > 0.6 ? '#1e1532' : '#150e24'; } const a = Math.atan2(y - 15.5, x - 9.5), d = dist(x, y, 10, 16), v = Math.sin(a * 2 + d * 0.75) + Math.sin(d * 0.9 - a) * 0.4; return v > 0.95 ? '#e3b0ff' : v > 0.45 ? '#b45cf5' : v > -0.2 ? '#8a2be0' : v > -0.8 ? '#6418b5' : '#430d82'; }, pal: {}, art: [] },
    { id: 'cape_nether', name: 'Ghast', desc: 'It is not crying about you.',
      bg: (x, y) => { const s = 24 + Math.round(Math.sin(x * 0.7) * 0.8); if (y >= s) { const k = y - s; return k === 0 ? '#fff0a0' : (hash(x >> 1, y, 25) > 0.6) ? '#ffc02e' : k < 3 ? '#ff8a1a' : '#e8520e'; } const roof = 3 + Math.round(hash(x >> 1, 1, 26) * 4); if (y < roof) return y === roof - 1 ? '#3b0c0c' : hash(x, y, 27) > 0.7 ? '#7a2222' : '#5c1616'; return steps(['#2a0808', '#6b1410', '#c23c14'], 6)(x, y); }, pal: { w: '#ffffff', a: '#e6e6ea', b: '#bfc0ca', k: '#3a3a44', r: '#8a8a98' }, at: [3, 8],
      art: half(['.wwwwww', 'wwwwwww', 'wwwwwww', 'wwkkkww', 'wakkkaw', 'aaarraa', 'aaaraaa', 'aaaaakk', 'aaaaakk', 'baaaaaa', '.bbbbbb', '.b.b.bb', '.b.b..b', '.b....b', '...b...']) },
    { id: 'cape_blaze', name: 'Inferno', desc: 'Woven from blaze powder. Wash cold.',
      bg: (x, y) => { const h = [15, 11, 13, 8, 10, 14, 11, 6, 9, 12, 12, 8, 5, 9, 13, 10, 7, 12, 10, 14][x], k = (y - h) / (32 - h); if (y < h) return hash(x, y, 29) < 0.035 ? '#ff9a2e' : steps(['#1a0a0a', '#3b0f0c', '#5c160e'], 5)(x, y); const w = k + (x % 3 === 1 ? 0.07 : 0); return w < 0.1 ? '#c22a0c' : w < 0.32 ? '#ea4c10' : w < 0.58 ? '#ff8a1a' : w < 0.82 ? '#ffc22e' : '#fff0a0'; }, pal: {}, art: [] },
    { id: 'cape_royal', name: 'Royal', desc: 'For whoever owns the most beds.',
      bg: (() => { const c = cloth(['#7a0f1e', '#a31529', '#c21f35', '#8a1222']); return (x, y) => { if (y > 25 || y < 3) { const s = (x % 5 === 2 && (y === 28 || y === 1)) || (x % 5 === 4 && y === 30); return y === 26 || y === 2 ? '#c9ced8' : s ? '#1b1b22' : (x + y) % 7 === 0 ? '#e3e7ee' : '#ffffff'; } if (x < 2 || x > 17) return x === 0 || x === 18 ? '#ffd84a' : '#c98d14'; return c(x, y); }; })(), pal: { y: '#ffe278', g: '#f7c22f', o: '#c98d14', r: '#ff3b4d', b: '#4fb0ff', w: '#fffbe0' }, at: [3, 8],
      art: half(['......w', '..w..yy', 'w.yy.gg', 'yygg.gg', 'gygggyg', 'gggggyg', 'ggggggy', 'yyyyyyy', 'gbbggrr', 'gbbggrr', 'ooooooo']) },
    { id: 'cape_emerald', name: 'Emerald', desc: 'Worth one enchanted book, or a stick.',
      bg: cloth(['#4a3524', '#6b4c30', '#543a25'], '#17b04f', [['#17b04f'], ['#0e7a36', '#0e7a36', '#5cf08c', '#0e7a36'], ['#0e7a36', '#5cf08c', '#d9ffe5', '#5cf08c'], ['#0e7a36', '#0e7a36', '#5cf08c', '#0e7a36']]), pal: { k: '#0a3a1a', w: '#e2ffec', l: '#7df5a5', d: '#22c55e', e: '#128a3f' }, at: [4, 6],
      art: ['....kkkk....', '...kwwlek...', '..kwwllddk..', '.kwwlllddek.', '.kwlkkkkdek.', '.kwlkwdkdek.', '.kwlkwdkdek.', '.kllkwdkdek.', '.kllkwdkeek.', '.kldkwdkeek.', '.kldkwdkeek.', '.kddkkkkeek.', '.kdddeeeeek.', '..kddeeeek..', '...kdeeek...', '....kkkk....'] },
    { id: 'cape_heart', name: 'Hearts', desc: 'Ten hearts. One is always missing.',
      bg: cloth(['#2a0712', '#4f0d1f', '#7a1430'], '#ff8fa3', [['.'], ['.', '#ff4d62', '.', '#ff4d62', '.'], ['#ff4d62', '#ff4d62', '#ff4d62', '.', '.'].map((c, i) => i === 3 ? '.' : c)]), pal: { k: '#14020a', w: '#ffffff', p: '#ff9aa8', r: '#ff2b3f', d: '#c20f28', e: '#8a0a20' }, at: [2, 7],
      art: ['..kkkk....kkkk..', '.krrrrk..krrrrk.', 'krwwprrkkrrrrrdk', 'krwprrrrrrrrrrdk', 'krprrrrrrrrrrrdk', 'krrrrrrrrrrrrddk', 'krrrrrrrrrrrrddk', '.krrrrrrrrrrddk.', '..krrrrrrrrddk..', '...krrrrrrddk...', '....krrrrdek....', '.....krrdek.....', '......kdek......', '.......kk.......'] },
    { id: 'cape_redstone', name: 'Redstone', desc: 'It does something. Nobody remembers what.',
      bg: (x, y) => { const on = (x === 4 && y > 3 && y < 14) || (y === 13 && x > 3 && x < 10) || (x === 15 && y > 6 && y < 27) || (y === 7 && x > 8 && x < 16) || (x === 9 && y > 6 && y < 14) || (y === 26 && x > 5 && x < 16) || (x === 6 && y > 18 && y < 27) || (y === 19 && x > 1 && x < 7); if (on) return (x + y) % 4 === 0 ? '#ff8a78' : '#ff2414'; if (((x === 3 || x === 5) && y > 3 && y < 13) || ((x === 14 || x === 16) && y > 7 && y < 26)) return '#6e1512'; const e = x % 5 === 0 || y % 5 === 1; return e ? '#26282e' : hash(x, y, 33) > 0.75 ? '#4b4e57' : '#3e4149'; }, pal: { k: '#1b1c20', b: '#8a6a3c', c: '#6b5130', r: '#ff3a26', w: '#ffe0d6', p: '#ff8a78', s: '#a9adb8', t: '#7d818d' }, at: [2, 14],
      art: ['......kkkk......', '.....kpwwpk.....', '.....kwwwrk.....', '.....kpwrrk.....', '......kbck......', '......kbck......', '......kbck......', '......kbck......', '......kbck......', '.....kssttk.....', '.....kkkkkk.....'].map(r => r.slice(1, 15)) },
    { id: 'cape_tnt', name: 'TNT', desc: 'Keep it away from the campfire hat.',
      bg: (x, y) => { const band = y > 10 && y < 21; if (band) return y === 11 || y === 20 ? '#bdb6ae' : '#f2ede6'; const k = x % 5; return y === 10 || y === 21 ? '#7a1508' : k === 4 ? '#8f1c0c' : k === 0 ? '#f0563a' : y < 2 || y > 29 ? '#b32a14' : '#d93a20'; }, pal: { k: '#1c1716', d: '#5c5350' }, at: [1, 13],
      art: ['kkkkk.kk..kk.kkkkk', 'kkkkk.kkk.kk.kkkkk', '..kk..kkkkkk..kk..', '..kk..kk.kkk..kk..', '..kk..kk..kk..kk..', '..dd..dd..dd..dd..'] },
    { id: 'cape_lightning', name: 'Thunder', desc: 'Charged once. Never discharged.',
      bg: (() => { const c = cloth(['#141a33', '#26305c', '#4a4f8f'], '#ffd23a'); return (x, y) => { const cloud = 5 + Math.round(1.6 * Math.sin(x * 0.9) + 1.2 * Math.sin(x * 0.37 + 2)); if (y > 0 && y <= cloud && x && x < 19) return y === cloud ? '#5c6380' : y > cloud - 3 ? '#8088a6' : '#a9b0c9'; if (x && x < 19 && y > cloud && y < 31 && (x * 3 + y) % 11 < 2 && x % 3 === 0) return '#7fa0e0'; return c(x, y); }; })(), pal: { k: '#1a1430', w: '#ffffff', y: '#fff07a', g: '#ffd23a', o: '#e8961a' }, at: [4, 6],
      art: ['.....kkkkkk.', '....kwyyggk.', '....kwyygk..', '...kwyygk...', '...kwyygk...', '..kwyygk....', '..kwyyggkkk.', '.kwyyyyyggk.', '.kkkkwyygk..', '....kwygk...', '...kwyygk...', '...kwygk....', '..kwygk.....', '..kwyok.....', '.kwgok......', '.kgok.......', 'kgok........', 'kok.........', 'kk..........'] },
    { id: 'cape_galaxy', name: 'Galaxy', desc: 'Every star on it is a chunk you have not loaded.',
      bg: (x, y) => { const dx = x + 0.5 - 10, dy = y + 0.5 - 15, d = Math.hypot(dx, dy), u = dx * 0.94 + dy * -0.34, v = dx * 0.34 + dy * 0.94, ring = Math.hypot(u / 9, v / 2.5); if (d < 5.6 && !(ring > 0.78 && ring < 1.05 && v > 0)) { const l = (-dx - dy) / 5.6 + Math.sin(v * 1.7) * 0.25; return l > 0.75 ? '#ffe0b0' : l > 0.2 ? '#ffb070' : l > -0.45 ? '#ee7a5a' : l > -0.95 ? '#b8456a' : '#6a2560'; } if (ring > 0.78 && ring < 1.05) return ring > 0.93 ? '#8f7fe0' : '#d9ccff'; const n = Math.sin((x + y) * 0.22) + Math.sin(x * 0.3 - y * 0.17); return starAt(x, y, 53, 0.075) || (n > 1.1 ? '#4a2a86' : n > 0.4 ? '#30206a' : n > -0.4 ? '#1c164a' : '#0e0c2e'); }, pal: {}, art: [] },
    { id: 'cape_moon', name: 'Full Moon', desc: 'More slimes, more phantoms, better cape.',
      bg: (x, y) => { if (pine(x, y, 3, 17, 31) || pine(x, y, 16, 15, 31) || pine(x, y, 10, 22, 31)) return '#060b18'; if (y > 28) return '#0a1224'; const d = dist(x, y, 11, 10); if (d < 6.2) { const c = [[9, 8, 1.6], [13, 11, 1.9], [9.5, 13, 1.2], [13, 6.5, 1]].some(([a, b, r]) => dist(x, y, a, b) < r); return c ? '#c3c9dc' : d > 5.3 ? '#dfe4f2' : '#fbfcff'; } if (d < 7.6) return '#38508f'; if (d < 9.2 && (x + y) % 2) return '#2a3f7a'; return starAt(x, y, 57, 0.06) || steps(['#0c1433', '#1a2a5c', '#2c4a86'], 6)(x, y); }, pal: {}, art: [] },
    { id: 'cape_sunset', name: 'Sunset', desc: 'The last minute before the mobs come out.',
      bg: (x, y) => { const d = dist(x, y, 10, 14); const h1 = 19 - Math.round(2.6 * Math.sin(x * 0.42 + 0.4) + 1.2 * Math.sin(x * 0.95)), h2 = 23 - Math.round(1.8 * Math.sin(x * 0.5 + 3)); if (y > 26) { const g = Math.abs(x - 9.5) < 5 - (y - 27) * 0.5 && y % 2; return g ? '#ffd06a' : y === 27 ? '#7a3a7a' : '#3a2060'; } if (y >= h2) return '#241542'; if (y >= h1) return y === h1 ? '#8a3f86' : '#54286e'; if (d < 6) return y > 13 && y % 3 === 0 ? '#ff9a4a' : d > 5 ? '#ffe08a' : '#fff6c8'; return steps(['#2b1b66', '#7a2f8f', '#e0507a', '#ff9a52', '#ffd27a'], 10)(x, y); }, pal: { k: '#2b1b46' }, at: [2, 4], art: ['k.k..............', '.k..........k.k..', '.............k...'] },
    { id: 'cape_aurora', name: 'Aurora', desc: 'Best seen from an ice spike.',
      bg: (x, y) => { if (pine(x, y, 2, 20, 28) || pine(x, y, 17, 18, 28) || pine(x, y, 13, 23, 28)) return '#04101c'; if (y > 27 - Math.round(Math.sin(x * 0.5))) return y > 29 ? '#a9cdea' : '#e6f4ff'; for (const [o, a, f, c, e] of [[4, 2.2, 0.42, '#5cffb8', 7], [10, 2, 0.5, '#38d6ff', 6], [15, 1.6, 0.45, '#a878ff', 5]]) { const d = y - Math.round(o + Math.sin(x * f + o) * a); if (d >= 0 && d < e) return d === 0 ? lit(c, 0.55) : mix(c, '#0a1a38', (d + (x % 2) * 0.8) / e); } return starAt(x, y, 61, 0.06) || steps(['#050c20', '#0a1a38', '#12305c'], 5)(x, y); }, pal: {}, art: [] },
    { id: 'cape_ocean', name: 'Trident', desc: 'Riptide III. Only fun in the rain.',
      bg: (x, y) => { if (x === 0 || x === 19 || y === 0 || y === 31) return '#d9c48a'; const r = Math.floor(y / 4), cx = (r % 2 ? 0 : 4), k = ((x + cx) % 8) - 3.5, d = Math.hypot(k, (y % 4) - 4.2); const b = steps(['#1fa6c9', '#1673ab', '#0f4584'], 5)(x, y); return d > 3.7 && d < 4.7 ? lit(b, 0.34) : d > 2 && d < 2.8 ? lit(b, 0.14) : b; }, pal: { k: '#06263a', w: '#d6fff4', l: '#7fe6cf', d: '#35ac9a', e: '#1b7470' }, at: [3, 3],
      art: half(['.k....k', 'kwk..kw', 'kwk..kw', 'kwk..kw', 'kwk..kw', 'klk..kw', 'klk..kl', 'klk..kl', 'kldkkkl', '.kddddl', '..kkked', '....kkl', '.....kl', '.....kl', '.....kd', '.....kl', '.....kl', '.....kd', '.....kl', '.....kl', '.....kd', '.....kl', '.....kd', '....kde', '.....kk']) },
    { id: 'cape_sculk', name: 'Warden', desc: 'It heard you equip it.',
      bg: cloth(['#04141a', '#082a33', '#0c424c'], '#1c7f86'), pal: { k: '#020a0d', b: '#d9d3ac', c: '#a39c76', t: '#38f5e6', w: '#e0fffb', d: '#12808a' }, at: [1, 5],
      art: half(['..t......', '.td.....b', '.dd...kbb', '..ddkkkbc', 'kbbbbk.kb', 'bcccck.kc', '......kkb', '.kbbbbk.b', 'kbcccck.c', 'k....kttk', 'kbbbkdtww', 'bccckdtww', '....kdtww', '.kbbbkttt', 'kbcccckdt', 'k......kd', '..kbbbk.b', '.kbcccckb', '.k.....kc', '...kbbbkb', '..kbccckc', '..k....kb']) },
    { id: 'cape_amethyst', name: 'Amethyst', desc: 'Grown, not dyed.',
      bg: (() => { const c = cloth(['#1c0f33', '#331a5c', '#4f2a8a'], '#caa2ff'); return (x, y) => { if (!x || x === 19 || !y || y === 31) return c(x, y); for (const [cx, top, w, tilt] of [[10, 6, 3, 0], [5, 13, 2.4, 0.12], [15, 11, 2.4, -0.1], [2.5, 20, 2, 0.16], [17.5, 19, 2, -0.16], [8, 18, 2, 0.05], [12.5, 19, 2, -0.05]].reverse()) { const u = x + 0.5 - cx - (31 - y) * -tilt * 0.6, k = y - top, ww = Math.min(w, k * 0.75 + 0.4); if (k >= 0 && Math.abs(u) < ww) return u < -ww * 0.33 ? (k < 5 ? '#f3e3ff' : '#d9b8ff') : u < ww * 0.33 ? (k < 4 ? '#d9b8ff' : '#b184f5') : '#7a49c9'; } return hash(x, y, 71) < 0.03 ? '#f3e3ff' : c(x, y); }; })(), pal: {}, art: [] },
    { id: 'cape_enderman', name: 'Enderman', desc: 'Do not look at it. Too late.',
      bg: (x, y) => { if (y > 8 && y < 14 && x > 0 && x < 19 && (x < 8 || x > 11)) { const e = x < 8 ? x - 1 : 18 - x; if (y === 9 || y === 13 || e === 0 || e === 6) return '#5a1288'; if (e > 1 && e < 5 && y > 10 && y < 13) return y === 11 ? '#ffe6ff' : '#f0a8ff'; return '#c43cf5'; } const p = hash(x, y, 81); if (y > 15 && p < 0.02 + (y - 15) * 0.006) return p < 0.02 ? '#e07bff' : '#7a22b0'; const n = hash(x >> 1, y >> 1, 83); return n > 0.8 ? '#24242a' : n > 0.35 ? '#19191d' : '#101013'; }, pal: {}, art: [] },
    { id: 'cape_bee', name: 'Beehive', desc: 'Sticky on the inside.',
      bg: (x, y) => { const drip = [5, 7, 8, 7, 4, 3, 4, 9, 11, 9, 5, 3, 3, 6, 7, 6, 4, 8, 10, 7][x]; if (y < drip) return y === drip - 1 ? '#d97a0c' : (x === 2 || x === 8 || x === 18) && y > drip - 5 ? '#fff0b0' : '#ffae1e'; const r = Math.floor(y / 6), hx = (x + (r % 2) * 4) % 8, hy = y % 6, e = hx === 0 || (hy === 0 && hx > 1 && hx < 7) || (hy === 5 && (hx === 1 || hx === 7)); const cell = (r * 3 + Math.floor((x + (r % 2) * 4) / 8)) % 4; return e ? '#8f5208' : cell === 1 ? '#6e3f0c' : cell === 3 ? '#ffd45a' : hy < 2 ? '#f7b52e' : '#e89a18'; }, pal: { k: '#2b160c', y: '#ffd84a', o: '#eaa41e', w: '#f2fbff', c: '#b9dcec', e: '#ffffff', p: '#ff8f7a' }, at: [2, 14],
      art: ['...kkk..kkk.....', '..kwwwkkwwwk....', '..kwwcwkwwck....', '...kwwckwck.....', '..kkkkkkkkkkk...', '.kyyykkyykkyyk..', 'kyyyykkyykkyyyk.', 'kyekykkyykkyyykk', 'kykkykkyykkyyyk.', 'kpyyykkookkoook.', '.kooookookkook..', '..kkkkkkkkkkk...'] },
    { id: 'cape_cherry', name: 'Cherry Grove', desc: 'Petals fall off it and are never fewer.',
      bg: (() => { const c = cloth(['#ffe9f3', '#ffd0e4', '#f9a8cc', '#e67fb0'], '#ffffff'); return (x, y) => { const tr = Math.abs(x - 9.5 - Math.sin(y * 0.35) * 1.4) < 0.9 + (y > 26 ? (y - 26) * 0.55 : 0); const cr = [[10, 10, 5.4], [5.5, 13, 3.9], [14.5, 12.5, 4], [7, 7.5, 3.4], [13.5, 7.5, 3.3]].some(([a, b, r]) => dist(x, y, a, b) < r); if (cr) { const n = hash(x, y, 91) + (18 - y) * 0.025 - (x > 13 ? 0.1 : 0); return n > 0.95 ? '#fff0f7' : n > 0.6 ? '#ffa6d0' : n > 0.28 ? '#f07fb6' : '#cf5594'; } if (tr && y > 9 && y < 31) return x < 9.5 + Math.sin(y * 0.35) ? '#6b3a48' : '#43222e'; if (y > 28 && y < 31) return hash(x, y, 93) > 0.6 ? '#ff9ccb' : '#6fa84a'; if (x && x < 19 && y > 15 && hash(x, y, 95) < 0.07) return '#ffffff'; return c(x, y); }; })(), pal: {}, art: [] },
    { id: 'cape_mooshroom', name: 'Mooshroom', desc: 'Milk it with a bowl.',
      bg: (x, y) => { const s = Math.sin(x * 0.55 + 1) + Math.sin(y * 0.36 + x * 0.2) + Math.sin((x - y) * 0.27); if (x === 0 || x === 19 || y === 31) return s > 0.9 ? '#bcb3ac' : '#6b0d0f'; return s > 1.15 ? '#ffffff' : s > 0.9 ? '#e0d8d2' : hash(x >> 1, y >> 1, 97) > 0.75 ? '#b81c1e' : '#a01316'; }, pal: { k: '#2b0a0a', r: '#e82e2a', d: '#b0181a', w: '#ffffff', p: '#ffd9d0', s: '#f2e6cf', t: '#cdb894' }, at: [3, 8],
      art: ['....kkkkkk....', '..kkrrwwrrkk..', '.krrrrwwrrrdk.', '.kwwrrrrrrrdk.', 'krwwrrrrrwwrdk', 'krrrrrwrrwwrdk', 'krrrrrrrrrrddk', 'kdrwwrrrrwrddk', '.kkddddddddkk.', '...kksssskk...', '....kssstk....', '....kssstk....', '....kssstk....', '...kssssttk...', '...kkkkkkkk...'] },
    { id: 'cape_axolotl', name: 'Axolotl', desc: 'Smiles through everything.',
      bg: (() => { const c = cloth(['#0f5f7a', '#1787a3', '#3bb8c9'], '#ffc4e6'); return (x, y) => [[3, 5, 1.6], [16, 4, 1.2], [15.5, 26, 1.8], [4.5, 27, 1.2], [10, 3, 0.9]].some(([a, b, r]) => { const d = dist(x, y, a, b); return d < r && d > r - 1; }) ? '#c9f7ff' : c(x, y); })(), pal: { k: '#6b2048', p: '#ffc4e6', q: '#f79fd0', m: '#e85aa8', d: '#b8357f', e: '#1a1024', w: '#ffffff', c: '#ff7fb8' }, at: [1, 8],
      art: half(['.m....m..', 'mdm..mdmm', '.dmm.kdkd', 'm..dkkkkk', 'dmmkppppp', '.ddkppppp', 'm.kpppppp', 'dmkpeeppp', '.dkpewppp', 'm.kpeeppp', 'dmkccpppk', '.dkqcpppp', '...kqqqqk', '....kkkqq', '....kpppp', '...kqkppp', '...kk.kkk']) },
    { id: 'cape_rainbow', name: 'jeb_', desc: 'Name a sheep. You know the one.',
      bg: (x, y) => { const c = ['#ff4d4d', '#ff9a3a', '#ffe04a', '#5ce05c', '#3ac9f0', '#5a78ff', '#b45cf5'], k = Math.floor((y + Math.abs(x - 9.5) * 0.7) / 3.2) % 7; return lit(c[k], x === 0 || x === 19 ? -0.3 : FOLD[x] * 0.03); }, pal: { k: '#2a2230', w: '#ffffff', a: '#e3e3ee', b: '#bdbdd0', s: '#f0c9ac', d: '#d1a284', e: '#1b1512', p: '#ef9a9a' }, at: [3, 9],
      art: half(['...kkkk', '..kwwww', '.kwwwww', 'kwwwaww', 'kwakkkk', 'kakssss', '.kkssss', '.kwsess', '.kwsess', '.kkssss', '..kdspp', '..kkddd', '.kwwkkk', '.kwwaaw', '..kabbb', '...kkkk']) },
  ];

  // ── The second batch ──
  // Rows of letters from a function, for shapes that are easier to work out than to type.
  const grid = (w, h, fn) => Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => fn(x, y) || '.').join(''));
  const flip = (rows) => rows.map(r => r.split('').reverse().join(''));
  // A flat sheet standing upright, from the body outwards to side s, seen from both sides.
  const sheet = (s, rows, pal, c, m, y, z) => { const w = rows[0].length, h = rows.length; return B(s > 0 ? 0 : -w, y - h, z || 0, w, h, 0.05, c, m, { pal, f: s > 0 ? rows : flip(rows), k: null }); };
  // A pair of wings on the back. o: y, sweep (how far back), amp, speed; boxes(s) and kids(s) give one side.
  // `joint` is the colour of the piece they grow from: it goes right through into the back, so they
  // stay attached when the game swings them back and away from the legs of someone who runs.
  const wings = (o, boxes, kids) => [P([B(-1.7, o.y - (o.low ? 4.6 : 1.3), (o.z || -3.3) - 0.6, 3.4, o.low ? 5 : 2.8, 4.4, o.joint, o.jm || 'plain')]), ...[1, -1].map(s => P(boxes(s), { pivot: [s * 1.2, o.y, o.z || -3.3], rot: [0, s * (o.sweep || 0.85), 0], alpha: o.alpha, anim: [swing('y', o.amp || 0.22, o.speed || 1.8, s > 0 ? 0 : Math.PI)], kids: kids ? kids(s) : [] }))];

  const PUMPKIN = ['OoloOOoloO', 'OoloOOoloO', 'OkklOOlkkO', 'OkkkOOkkkO', 'OdkklokkdO', 'OolodkdloO', 'OkdkdkdkdO', 'OkkkkkkkkO', 'OodkdkkdoO', 'OoloOOoloO'];
  const TNT = ['rRrRrRrRrRrR', 'rRrRrRrRrRrR', 'rRrRrRrRrRrR', 'kkkwkwwkwkkk', 'wkwwkkwkwwkw', 'wkwwkwkkwwkw', 'wkwwkwwkwwkw', 'rRrRrRrRrRrR', 'rRrRrRrRrRrR', 'dRdRdRdRdRdR'];
  const CHEST = ['kkkkkkkkkk', 'kaabaaabak', 'kabaaabaak', 'kaaabaaaak', 'kkkkkkkkkk'];
  const ANTLER = ['t......t.', 'dt..t.td.', '.dt.dtd..', '.ddddd..t', '..dddd.td', '...ddddd.', '..ddddd..', '.dddd....', 'ddd......'];
  const only = (rows, ch) => rows.map(r => r.split('').map(c => c === ch ? c : '.').join(''));

  HATS.push(
    {
      id: 'santa_hat', name: 'Santa Hat', desc: 'Straight from the coldest biome. It brings its own snow.',
      parts: [P([...square(7.4, 3, 5.2, 1.4, '#f3fafa', 'snow'), B(-4.4, 9.5, -4.4, 8.8, 3, 8.8, '#b3202c', 'cloth')], { kids: [
        P([B(-3.2, 0, -3.2, 6.4, 3, 6.4, '#bd2430', 'cloth')], { pivot: [0, 12.2, 0], rot: [-0.12, 0, -0.18], kids: [
          P([B(-2, 0, -2, 4, 3, 4, '#c62a36', 'cloth')], { pivot: [0, 2.6, 0], rot: [-0.1, 0, -0.55], anim: [swing('z', 0.06, 1.8)], kids: [
            P([B(-1, 0, -1, 2, 4, 2, '#c62a36', 'cloth'), B(-1.5, 3.5, -1.5, 3, 3, 3, '#f8ffff', 'snow')], { pivot: [0, 2.5, 0], rot: [0, 0, -0.95], anim: [swing('z', 0.16, 1.8, 0.7)] }),
          ] }),
        ] }),
      ] })],
      particles: [{ type: 'snowflake', rate: 7, pts: [[-6, 14, 4], [6, 15, 4], [0, 17, -5], [6, 13, -4], [-6, 15, -3]] }],
    },
    {
      id: 'tnt_hat', name: 'TNT Hat', desc: 'The fuse is lit. It has been lit for a while now.',
      parts: [
        P([B(-6, 8, -6, 12, 10, 12, '#db4022', 'plain', { pal: { r: '#db4022', R: '#b52d15', d: '#8c1f0d', w: '#eeeeee', k: '#26201f' }, s: TNT, f: TNT, k: TNT, t: grid(12, 12, (x, y) => (x % 4 === 3 || y % 4 === 3 ? 'd' : (x + y) % 3 ? 'r' : 'w')) }), B(-0.5, 18, -0.5, 1, 3, 1, '#8f8f8f', 'cloth')]),
        P([B(-1, -1, -1, 2, 2, 2, '#ffd75a', 'glow')], { pivot: [0, 21.6, 0], anim: [{ t: 'pulse', amp: 0.35, speed: 14 }] }),
      ],
      particles: [{ type: 'smoke', rate: 6, pts: [[0, 23, 0]] }, { type: 'flame', rate: 3, pts: [[0, 22, 0]] }],
    },
    {
      id: 'jack_o_lantern', name: "Jack o'Lantern", desc: 'Endermen cannot tell you are looking. Nobody can.',
      parts: [
        P([B(-4.75, -0.5, -4.75, 9.5, 9.5, 9.5, '#d9801e', 'pumpkin', { pal: { o: '#d9801e', O: '#c06a14', l: '#eb9a34', k: '#7a4410', d: '#7a4410' }, f: PUMPKIN }), B(-1, 9, -1, 2, 2, 2, '#5d7a2a', 'bark'), B(-1, 10.5, 0.5, 1, 1, 2, '#6d8c33', 'bark')]),
        P([B(-4.75, -0.5, 4.8, 9.5, 9.5, 0.05, '#ffd84a', 'glow', { pal: { k: '#ffd84a' }, f: only(PUMPKIN, 'k'), k: grid(10, 10, () => '.') })]),
      ],
      particles: [{ type: 'flame', rate: 3, pts: [[-2, 5, 5.5], [2, 5, 5.5], [0, 2, 5.5]] }, { type: 'smoke', rate: 2, pts: [[0, 12, 0]] }],
    },
    {
      id: 'mimic_chest', name: 'Mimic Chest', desc: 'You opened it. Now it lives on your head.',
      parts: [
        P([
          B(-5, 8, -5, 10, 5, 10, '#a0702e', 'bark', { pal: { k: '#3f2a12', a: '#a0702e', b: '#8a5e24' }, s: CHEST, f: CHEST, k: CHEST }),
          B(-4, 12.6, -4, 8, 0.6, 8, '#2a0f12', 'cloth'), B(-1.5, 12.8, -1, 3, 0.8, 7, '#c9384a', 'soft'), B(-1.5, 11, 5.4, 3, 2.4, 0.8, '#c9384a', 'soft'),
          ...[-4.4, -2.6, 1.6, 3.4].map(x => B(x, 13, 4, 1, 1.4, 0.8, '#f3ece4', 'plain')),
        ]),
        P([B(-3, 13.4, -2.5, 2, 2, 2, '#ff5a3c', 'glow'), B(1, 13.4, -2.5, 2, 2, 2, '#ff5a3c', 'glow')], { anim: [{ t: 'blink', on: 3.1, period: 3.3 }] }),
        P([
          B(-5, 0, 0, 10, 4, 10, '#a0702e', 'bark', { pal: { k: '#3f2a12', a: '#ad7b35', b: '#8a5e24' }, s: CHEST.slice(1), f: CHEST.slice(1), k: CHEST.slice(1), t: ['kkkkkkkkkk', 'kaaaabaaak', 'kbaaaaaaak', 'kkkkkkkkkk', 'kaabaaabak', 'kaaaaaaaak', 'kkkkkkkkkk', 'kabaaaabak', 'kaaabaaaak', 'kkkkkkkkkk'] }),
          B(-1, -1.2, 10, 2, 3, 1, '#c9ced4', 'metal'), ...[-3.6, -1.8, 0.8, 2.6].map(x => B(x, -1.3, 9, 1, 1.4, 0.8, '#f3ece4', 'plain')),
        ], { pivot: [0, 13.2, -5], rot: [-0.42, 0, 0], anim: [swing('x', 0.2, 2.6)] }),
      ],
      particles: [{ type: 'enchant', rate: 4, pts: [[0, 15, 2], [-3, 15, 0], [3, 15, 0]] }],
    },
    {
      id: 'end_crystal', name: 'End Crystal', desc: 'Taken from a tower. The dragon is still healing from it.',
      parts: [
        P([], { pivot: [0, 17, 0], anim: [bob(1, 1.8), spin(1.1)], kids: [
          P([B(-1.75, -1.75, -1.75, 3.5, 3.5, 3.5, '#ff5ad6', 'crystal')], { rot: [0.6, 0, 0.6], anim: [spin(1.7)] }),
          P([B(-3, -3, -3, 6, 6, 6, '#f3d9ff', 'glass')], { rot: [0.61, 0, 0.61], alpha: 0.42, anim: [spin(-1.2)] }),
          P([B(-4, -4, -4, 8, 8, 8, '#d9e8ff', 'glass')], { rot: [0.61, 0, 0.61], alpha: 0.3 }),
        ] }),
      ],
      particles: [{ type: 'end_rod', rate: 4, pts: [[0, 17, 0], [3, 19, 0], [-3, 15, 0]] }],
    },
    {
      id: 'warden_antlers', name: 'Warden Antlers', desc: 'They hear a sneeze from forty blocks away.',
      parts: [1, -1].map(s => P([sheet(s, ANTLER, { d: '#12404a', t: '#2fe0d4' }, '#12404a', 'plain', 9), B(s > 0 ? -0.5 : -1.5, -1, -1, 2, 3, 2, '#0d2b33', 'scale')], { pivot: [s * 3.8, 6, 0], rot: [-0.1, s * 0.35, s * 0.08], anim: [swing('y', 0.12, 6, s)], kids: [
        P([sheet(s, only(ANTLER, 't'), { t: '#5ffff0' }, '#5ffff0', 'glow', 9, 0.12), sheet(s, only(ANTLER, 't'), { t: '#5ffff0' }, '#5ffff0', 'glow', 9, -0.12)], { anim: [{ t: 'blink', on: 0.7, period: 1.4 }] }),
      ] })),
      particles: [{ type: 'sculk_soul', rate: 1.5, pts: [[10, 14, 0], [-10, 14, 0]] }],
    },
    {
      id: 'birthday_cake', name: 'Birthday Cake', desc: 'Seven slices. Nobody is getting one.',
      parts: [
        P([B(-5, 8, -5, 10, 5, 10, '#b3653a', 'plain', (() => { const s = ['wwwwwwwwww', 'wwrwwwwrww', 'wbwwbwwwbw', 'bbbbbbbbbb', 'bdbbbdbbdb'], t = ['wwwwwwwwww', 'wrwwwwwwrw', 'wwwwwrwwww', 'wwrwwwwwww', 'wwwwwwwwrw', 'wrwwwwwwww', 'wwwwwwrwww', 'wwwwwwwwww', 'wrwwrwwwrw', 'wwwwwwwwww']; return { pal: { w: '#f8f1ea', r: '#d8302f', b: '#b3653a', d: '#8f4a26' }, s, f: s, k: s, t }; })())]),
        ...[[0, 0], [-3, 2.5], [3, -2.5], [3, 2.5], [-3, -2.5]].flatMap(([x, z], i) => [
          P([B(x - 0.5, 13, z - 0.5, 1, i ? 3 : 4, 1, ['#e8d9a0', '#7fc4f0', '#f29ac0', '#8fd67a', '#c79bff'][i], 'horn')]),
          P([B(-0.5, -0.5, -0.5, 1, 1.6, 1, '#ffd75a', 'glow')], { pivot: [x, i ? 17 : 18, z], anim: [{ t: 'pulse', amp: 0.25, speed: 11 + i }] }),
        ]),
      ],
      particles: [{ type: 'flame', rate: 1.5, pts: [[-3, 18, 2.5], [3, 18, -2.5], [0, 19, 0]] }, { type: 'heart', rate: 0.4, pts: [[0, 20, 0]] }],
    },
    {
      id: 'enchanted_book', name: 'Enchanted Book', desc: 'Mending, finally. It refuses to go in the anvil.',
      parts: [P([], { pivot: [0, 12.5, 0], rot: [0.5, 0, 0], anim: [bob(0.8, 1.7), swing('y', 0.5, 0.8)], kids: [
        P([B(-0.6, -0.4, -5, 1.2, 1, 10, '#5a2417', 'cloth')]),
        ...[1, -1].flatMap(s => [
          P([B(s > 0 ? 0 : -7, 0, -5, 7, 0.8, 10, '#7a2f1e', 'cloth'), B(s > 0 ? 0 : -6, 0.8, -4, 6, 1.2, 8, '#f0e6c8', 'plain', { pal: { p: '#f0e6c8', q: '#d9cba2', i: '#6a5a8a' }, t: ['pppppp', 'piiipp', 'pppppp', 'piipip', 'pppppp', 'pipiip', 'piiipp', 'pppppp'] })], { rot: [0, 0, s * 0.32], anim: [swing('z', 0.07, 1.7, s > 0 ? 0 : Math.PI)] }),
        ]),
        P([B(0, 0, -4, 6, 0.05, 8, '#fff8e0', 'plain')], { pivot: [0, 1.6, 0], rot: [0, 0, 1.57], anim: [swing('z', 1, 1.3)] }),
      ] })],
      particles: [{ type: 'enchant', rate: 12, pts: [[0, 18, 0], [-5, 17, 0], [5, 17, 0], [0, 17, 4]] }],
    },
  );

  // ── Wings ── hang on the body, so they lean when the player sneaks.
  const FEATHER = grid(19, 21, (x, y) => { const top = Math.round(Math.abs(x - 11) * 0.45), len = 20 - Math.round(x * 0.35) - (x % 3 === 2 ? 2 : x % 3 === 0 ? 1 : 0); if (y < top || y > len || (x < 4 && y > 11 + x)) return '.'; if (y < top + 2) return 'w'; if (y > len - 2) return 'c'; return x % 3 === 2 ? 'b' : y > top + 7 && y < top + 9 ? 'b' : 'a'; });
  const DRAGON = grid(22, 19, (x, y) => { const top = x < 9 ? 5 - Math.round(x * 0.55) : Math.round((x - 9) * 0.3), seg = (x % 7) / 7, len = 17 - Math.round(4.5 * Math.sin(seg * Math.PI)) - Math.round(x * 0.25); if (y < top || y > len) return '.'; if (y < top + 2) return 'h'; if (x % 7 === 0) return 'h'; return (x + y * 3) % 7 === 0 ? 'n' : 'm'; });
  const FIRE = grid(20, 20, (x, y) => { const top = Math.round(Math.abs(x - 10) * 0.5) + (x * 7 % 3), len = 18 - Math.round(x * 0.4) - [0, 5, 2, 6, 1, 4][x % 6]; if (y < top || y > len) return '.'; const k = (y - top) / Math.max(1, len - top) + (x / 20) * 0.25; return k < 0.2 ? 'w' : k < 0.45 ? 'y' : k < 0.75 ? 'o' : 'r'; });
  const FAIRY = grid(17, 20, (x, y) => { const a = Math.hypot((x - 8) / 8.6, (y - 6) / 6.4), b = Math.hypot((x - 5) / 5.6, (y - 14.5) / 5.4), d = Math.min(a, b); if (d > 1) return '.'; if (d > 0.82) return 'e'; return (x * 2 + y) % 6 === 0 ? 'v' : (x + y) % 9 === 0 ? 'w' : 'a'; });
  const SCULK = grid(20, 18, (x, y) => { const top = Math.round(Math.abs(x - 7) * 0.4), len = 16 - Math.round(x * 0.35) - [0, 1, 3, 4, 3, 1][x % 6]; if (y < top || y > len) return '.'; if ((x * 5 + y * 3) % 17 === 0 || (x % 6 === 0 && y % 4 !== 0)) return 't'; return (x + y) % 3 ? 'd' : 'k'; });
  const WINGS = [
    {
      id: 'angel_wings', name: 'Angel Wings', desc: 'Real feathers. The chickens were paid.',
      parts: wings({ joint: '#f4f8fb', jm: 'snow', y: -3, amp: 0.2, speed: 1.6 }, s => [sheet(s, FEATHER, { w: '#ffffff', a: '#eef3f7', b: '#cfd9e2', c: '#b4c2cf' }, '#eef3f7', 'plain', 4), B(s > 0 ? 0 : -11, 0, -0.5, 11, 2, 1, '#ffffff', 'snow')],
        s => [P([sheet(s, FEATHER.slice(0, 12).map(r => r.slice(0, 14)), { w: '#ffffff', a: '#f8fbff', b: '#dde6ee', c: '#cfd9e2' }, '#ffffff', 'plain', 4)], { pivot: [0, 0, 0.6] })]),
      particles: [{ type: 'end_rod', rate: 2, pts: [[14, -4, -9], [-14, -4, -9]] }],
    },
    {
      id: 'dragon_wings', name: 'Dragon Wings', desc: 'She has another pair. Probably.',
      parts: wings({ joint: '#5a5a64', jm: 'horn', y: -3, amp: 0.24, speed: 1.5 }, s => [sheet(s, DRAGON, { h: '#8d8d99', m: '#2c2c34', n: '#4a3a5c' }, '#2c2c34', 'plain', 4), B(s > 0 ? 0 : -9, 0.6, -0.7, 9, 1.6, 1.5, '#6f6f78', 'horn'), B(s > 0 ? 8.4 : -10.4, 3, -0.8, 2, 3, 1.6, '#d9d9e2', 'horn')]),
      particles: [{ type: 'dragon_breath', rate: 5, pts: [[16, -8, -10], [-16, -8, -10], [8, -10, -6], [-8, -10, -6]] }],
    },
    {
      id: 'blaze_wings', name: 'Blaze Wings', desc: 'They burn without getting smaller.',
      parts: wings({ joint: '#ffb21e', jm: 'rod', y: -3.5, amp: 0.2, speed: 2.4 }, s => [sheet(s, FIRE, { w: '#fff3b0', y: '#ffd23a', o: '#ff8a14', r: '#d9380e' }, '#ff8a14', 'flame', 4)],
        s => [P([sheet(s, FIRE.slice(0, 13).map(r => r.slice(0, 13)), { w: '#ffffff', y: '#fff3b0', o: '#ffd23a', r: '#ff8a14' }, '#ffd23a', 'flame', 3)], { pivot: [0, 0, 0.7], anim: [{ t: 'pulse', amp: 0.06, speed: 9 }] }), P([B(s > 0 ? 0 : -8, 1, -0.6, 8, 1.4, 1.4, '#ffb21e', 'rod')])]),
      particles: [{ type: 'flame', rate: 9, pts: [[14, 0, -9], [-14, 0, -9], [8, -8, -6], [-8, -8, -6], [11, -5, -8], [-11, -5, -8]] }, { type: 'smoke', rate: 3, pts: [[10, 4, -7], [-10, 4, -7]] }],
    },
    {
      id: 'fairy_wings', name: 'Allay Wings', desc: 'Light as a note block tune.',
      parts: wings({ low: true, z: -3.6, joint: '#8fe6ff', jm: 'plain', y: -2.6, amp: 0.26, speed: 5, alpha: 0.78 }, s => [sheet(s, FAIRY, { e: '#8fe6ff', a: '#c5f3ff', v: '#5fd0f5', w: '#ffffff' }, '#c5f3ff', 'glow', 4)]),
      particles: [{ type: 'end_rod', rate: 4, pts: [[12, 0, -7], [-12, 0, -7], [7, -10, -5], [-7, -10, -5]] }],
    },
    {
      id: 'sculk_wings', name: 'Sculk Wings', desc: 'Quiet when they flap. Everything else is not.',
      parts: wings({ joint: '#0d2b33', jm: 'scale', y: -3.4, amp: 0.2, speed: 1.4 }, s => [sheet(s, SCULK, { d: '#0b2a33', k: '#06171c', t: '#12606a' }, '#0b2a33', 'plain', 4), B(s > 0 ? 0 : -7, 1.2, -0.7, 7, 1.6, 1.5, '#0d2b33', 'scale')],
        s => [P([sheet(s, only(SCULK, 't'), { t: '#3df5e6' }, '#3df5e6', 'glow', 4, 0.2), sheet(s, only(SCULK, 't'), { t: '#3df5e6' }, '#3df5e6', 'glow', 4, -0.2)], { anim: [{ t: 'blink', on: 1.5, period: 2.1 }] })]),
      particles: [{ type: 'sculk_soul', rate: 2, pts: [[12, -2, -8], [-12, -2, -8]] }],
    },
    {
      id: 'frost_wings', name: 'Frost Wings', desc: 'The Icey Client wings. Grown from packed ice.',
      parts: wings({ joint: '#5bc8f5', jm: 'crystal', y: -4, z: -4.1, amp: 0.14, speed: 1.5 }, s => [B(-1, -2, -1, 2, 4, 2, '#5bc8f5', 'crystal')],
        s => [[14, 0.8, 0], [18, 0.46, -0.3], [16, 0.12, 0], [13, -0.22, -0.3], [10, -0.58, 0]].map(([len, a, z], i) => P([
          B(s > 0 ? 1 : -len, -1, -0.6, len - 1, 2, 1.2, ['#bfeaff', '#8fdcff', '#6fcdf7', '#8fdcff', '#bfeaff'][i], 'crystal'), B(s > 0 ? len : -len - 2, -0.5, -0.4, 2, 1, 0.8, '#ffffff', 'crystal'),
        ], { pivot: [0, 0, z], rot: [0, 0, s * a], anim: [swing('z', 0.05, 1.5, i * 0.5 + (s > 0 ? 0 : Math.PI))] }))),
      particles: [{ type: 'snowflake', rate: 8, pts: [[13, 8, -8], [-13, 8, -8], [15, 2, -9], [-15, 2, -9], [9, -6, -6], [-9, -6, -6]] }],
    },
  ];

  const CREEP = ['gGgggGgg', 'ggGggggG', 'gkkggkkg', 'gkkGgkkg', 'GggkkggG', 'ggkkkkgg', 'gGkkkkgg', 'ggkggkgG'];
  PETS.push(
    {
      id: 'parrot', name: 'Parrot', desc: 'Dances to any disc. Repeats what the creeper said.',
      mount: 'shoulder', scale: 0.9,
      parts: [
        P([B(-1.5, 0, -1.5, 3, 6, 3, '#c9231b', 'fur')], { pivot: [0, 1.4, -0.5], rot: [0.35, 0, 0], kids: [
          ...[1, -1].map(s => P([B(s > 0 ? 0 : -1, -5, -1.5, 1, 5, 3, '#c9231b', 'fur', { pal: { r: '#c9231b', y: '#f2c02e', b: '#2f5fd0' }, s: ['rrr', 'rrr', 'yyy', 'bbb', 'bbb'] })], { pivot: [s * 1.5, 5.6, 0], anim: [swing('z', 0.22, 5, s > 0 ? 0 : Math.PI)], rot: [0, 0, s * 0.22] })),
          P([B(-1.5, -5, -0.5, 3, 5, 1, '#2f5fd0', 'fur', { pal: { r: '#c9231b', b: '#2f5fd0' }, k: ['rrr', 'rbr', 'bbb', 'bbb', 'b.b'], f: ['rrr', 'rbr', 'bbb', 'bbb', 'b.b'] })], { pivot: [0, 1, -1.5], rot: [0.5, 0, 0], anim: [swing('x', 0.12, 5)] }),
        ] }),
        P([
          B(-2, 0, -2, 4, 4, 4, '#d42a20', 'fur', { pal: { r: '#d42a20', R: '#e8453a', w: '#f6efe6', k: '#14100e' }, ...sides(['RrRr', 'rrrr', 'rrkw', 'rrww']), f: ['rRRr', 'rrrr', 'wrrw', 'wrrw'], t: ['RrrR', 'rRRr', 'rRRr', 'rrrr'] }),
          B(-1, 1, 2, 2, 1.6, 1.4, '#eadfc8', 'plain', { pal: { a: '#f7efdc', b: '#d8caa8' }, f: ['aa', 'bb'], ...sides(['ba', 'bb']) }), B(-0.5, 0.1, 2, 1, 1, 1.9, '#2a2523', 'plain'),
          B(-0.5, 4, -2.6, 1, 1, 3, '#e8453a', 'fur'),
        ], { pivot: [0, 6.6, 1.2], anim: [bob(0.4, 5), swing('z', 0.2, 2.5)] }),
        P([B(-1.2, 0, 0, 0.8, 1.8, 0.8, '#6d6a66', 'plain'), B(0.4, 0, 0, 0.8, 1.8, 0.8, '#6d6a66', 'plain')]),
      ],
      particles: [{ type: 'note', rate: 1.5, pts: [[0, 12, 1]] }],
    },
    {
      id: 'axolotl', name: 'Axolotl', desc: 'Swims through air. Plays dead when you do.',
      mount: 'float', scale: 0.62, offset: [13, 3, 0],
      parts: [P([B(-4, -2, -9, 8, 4, 10, '#fbb8df', 'soft'), B(-0.02, 2, -9, 0.05, 1, 9, '#e25ba6', 'plain')], { anim: [bob(0.9, 1.8), swing('z', 0.08, 1.8)], kids: [
        P([B(-4, -2.5, 0, 8, 5, 5, '#fbc1e3', 'soft', { pal: { p: '#fbc1e3', q: '#f59fd0', k: '#2a1a2e', m: '#d9609f' }, f: ['pppppppp', 'pppppppp', 'pkppppkp', 'qppmmppq', 'pppppppp'] })], { pivot: [0, 0, 1], anim: [swing('y', 0.14, 1.8)], kids: [
          P([B(-4, 0, 0, 8, 3, 0.05, '#e25ba6', 'plain', { pal: { m: '#e25ba6', d: '#b83a80' }, f: ['m..mm..m', 'dm.mm.md', 'dmmddmmd'], k: ['m..mm..m', 'dm.mm.md', 'dmmddmmd'] })], { pivot: [0, 2.5, 1], anim: [swing('x', 0.2, 2.4)] }),
          ...[1, -1].map(s => P([sheet(s, ['.m.m', 'mm.d', 'dmmm', 'mmdd', 'dmmm', 'mm.d', '.m.m'], { m: '#e25ba6', d: '#b83a80' }, '#e25ba6', 'plain', 4)], { pivot: [s * 4, 0, 1], rot: [0, s * 0.5, 0], anim: [swing('y', 0.25, 2.4, s > 0 ? 0 : Math.PI)] })),
        ] }),
        P([B(-0.02, -2.5, -9, 0.05, 5, 9, '#f59fd0', 'plain', { pal: { m: '#e25ba6', p: '#f59fd0' }, ...sides(['..mmmmmm.', '.mmpppppm', 'mmppppppp', '..mmppppp', '....mmmmm']) })], { pivot: [0, 0.3, -9], anim: [swing('y', 0.45, 2.6)] }),
        ...[[4, -1], [-4, -1], [4, -7], [-4, -7]].map(([x, z], i) => P([B(-0.5, -3.5, -1, 1, 3.5, 2, '#f59fd0', 'soft')], { pivot: [x, -1, z], rot: [0.9, 0, x > 0 ? 0.6 : -0.6], anim: [swing('x', 0.4, 2.6, i * 1.5)] })),
      ] })],
      particles: [{ type: 'rain', rate: 2, pts: [[0, -4, -4], [3, -4, 2]] }],
    },
    {
      id: 'mini_creeper', name: 'Mini Creeper', desc: 'Follows you home. Swells up when it is happy.',
      mount: 'ground', scale: 0.52,
      parts: [
        ...[[-2, 2.9], [2, 2.9], [-2, -2.9], [2, -2.9]].map(([x, z], i) => P([B(-2, -6, -2, 4, 6, 4, '#4fae3e', 'fur', { pal: { g: '#5fbf4a', G: '#3f9632', k: '#1c3318' }, f: ['gGgg', 'ggGg', 'Gggg', 'ggGg', 'gggg', 'kgkg'] })], { pivot: [x, 6, z], anim: [swing('x', 0.18, 3, i % 3 ? Math.PI : 0)] })),
        P([B(-4, 6, -2, 8, 12, 4, '#56b545', 'snow'), B(-4, 6, -2.01, 8, 12, 0.05, '#4fa83e', 'fur')], { anim: [{ t: 'pulse', amp: 0.05, speed: 2 }] }),
        P([B(-4, 0, -4, 8, 8, 8, '#5fbf4a', 'fur', { pal: { g: '#5fbf4a', G: '#4aa53a', k: '#12240f' }, f: CREEP })], { pivot: [0, 18, 0], anim: [swing('y', 0.3, 0.9), { t: 'pulse', amp: 0.05, speed: 2 }] }),
      ],
      particles: [{ type: 'smoke', rate: 2.5, pts: [[0, 27, 0]] }],
    },
    {
      id: 'slime', name: 'Slime', desc: 'Found in a swamp at full moon. Bounces for no reason.',
      mount: 'ground', scale: 0.95, hop: { h: 7, speed: 2 },
      parts: [
        P([B(-3, 1, -3, 6, 6, 6, '#5fae4c', 'snow'), B(-3.2, 4, 2, 2, 2, 1.4, '#1f3a1a', 'plain'), B(1.2, 4, 2, 2, 2, 1.4, '#1f3a1a', 'plain'), B(0, 2, 2.4, 1, 1, 1, '#1f3a1a', 'plain')]),
        P([B(-4, 0, -4, 8, 8, 8, '#8be073', 'soft')], { alpha: 0.52 }),
      ],
      particles: [{ type: 'item_slime', rate: 3, pts: [[3, 1, 3], [-3, 1, 3], [0, 1, -3]] }],
    },
    {
      id: 'phantom', name: 'Mini Phantom', desc: 'Go to sleep. It has been three days.',
      mount: 'orbit', scale: 0.36, offset: [15, 11],
      parts: [P([B(-2.5, -1.5, -8, 5, 3, 9, '#46589c', 'fur'), B(-3.5, -1.5, 1, 7, 3, 5, '#5468b0', 'fur'), B(-1.5, -1, -14, 3, 2, 6, '#3d4d8a', 'fur'), B(-0.5, -0.5, -20, 1, 1, 6, '#34427a', 'fur')], { anim: [bob(1, 2), swing('x', 0.1, 2)], kids: [
        P([B(-3.2, -0.6, 5.7, 2, 1.2, 0.6, '#9dff6a', 'glow'), B(1.2, -0.6, 5.7, 2, 1.2, 0.6, '#9dff6a', 'glow')]),
        ...[1, -1].map(s => P([B(s > 0 ? 0 : -7, -0.6, -8, 7, 1.2, 9, '#4a5ca4', 'membrane')], { pivot: [s * 2.5, 0.6, 0], rot: [0, 0, s * 0.1], anim: [swing('z', 0.4, 3.4, s > 0 ? 0 : Math.PI)], kids: [
          P([B(s > 0 ? 0 : -12, -0.4, -8, 12, 0.8, 9, '#3d4d8a', 'membrane')], { pivot: [s * 7, 0, 0], anim: [swing('z', 0.5, 3.4, (s > 0 ? 0 : Math.PI) - 0.9)] }),
        ] })),
      ] })],
      particles: [{ type: 'smoke', rate: 3, pts: [[16, 0, -4], [-16, 0, -4]] }],
    },
  );


  // ── The third batch ──
  const face = (pal, f, more) => ({ pal, f, ...(more || {}) });
  const MONARCH = grid(18, 21, (x, y) => { const d = Math.min(Math.hypot((x - 8.5) / 9.2, (y - 6.5) / 6.9), Math.hypot((x - 5.5) / 6.2, (y - 15.5) / 5.6)); if (d > 1) return '.'; if (d > 0.78) return (x * 3 + y * 5) % 8 === 0 ? 'w' : 'k'; return (x + y * 2) % 9 === 0 || (y === 12 && x < 12) ? 'k' : d < 0.42 ? 'y' : 'o'; });
  const PHANTOM = grid(22, 14, (x, y) => { const top = x < 12 ? 3 - Math.round(x * 0.25) : Math.round((x - 12) * 0.45), len = 13 - Math.round(x * 0.3) - [0, 1, 2, 3, 2, 1][x % 6]; if (y < top || y > len) return '.'; return y < top + 2 ? 'h' : x % 6 === 0 ? 'b' : (x * 3 + y * 5) % 11 === 0 ? 'l' : y > len - 2 ? 'd' : 'm'; });
  const PETALS = grid(19, 22, (x, y) => { let best = 9, k = 0; [[8.4, 5, 8.8, 4.2, -0.25], [7.4, 12, 7.8, 3.8, 0.3], [4.4, 17.5, 5.6, 3.6, 0.6]].forEach(([cx, cy, rx, ry, a], i) => { const u = (x - cx) * Math.cos(a) + (y - cy) * Math.sin(a), v = (y - cy) * Math.cos(a) - (x - cx) * Math.sin(a), d = Math.hypot(u / rx, v / ry); if (d < best) { best = d; k = Math.abs(v) < 0.6 ? 1 : 0; } }); return best > 1 ? '.' : best > 0.8 ? 'w' : k ? 'd' : best > 0.45 ? 'p' : 'q'; });

  HATS.push(
    {
      id: 'backwards_cap', name: 'Backwards Cap', desc: 'Black wool, worn the wrong way round on purpose.',
      parts: [P([
        B(-4.8, 5.4, -4.8, 9.6, 4.2, 9.6, '#1d1d22', 'plain', face({ k: '#1d1d22', d: '#121216', l: '#2b2b33' }, ['kklkkkklkk', 'kk......kk', 'dddddddddd', 'kkkkkkkkkk'])),
        B(-1, 9.4, -1, 2, 0.6, 2, '#2b2b33', 'plain'), B(-4, 5.4, -8.6, 8, 0.9, 4, '#17171b', 'plain'), B(-3, 5.4, -9.4, 6, 0.9, 1, '#17171b', 'plain'),
      ])],
    },
    {
      id: 'propeller_cap', name: 'Propeller Cap', desc: 'Not enough lift. Yet.',
      parts: [
        P([
          B(-4.8, 5.6, -4.8, 9.6, 3.6, 9.6, '#d8342c', 'cloth', { pal: { r: '#d8342c', y: '#f5c52c', b: '#2f6fd8', g: '#3fae4a' }, f: ['rrryyyybbb', 'rrryyyybbb', 'rrryyyybbb'], k: ['bbbyyyyrrr', 'bbbyyyyrrr', 'bbbyyyyrrr'], ...sides(['bbbggggrrr', 'bbbggggrrr', 'bbbggggrrr']) }),
          B(-3.6, 9.2, -3.6, 7.2, 1.2, 7.2, '#f5c52c', 'cloth'), B(-4, 5.6, 4.8, 8, 0.9, 3, '#2f6fd8', 'cloth'), B(-0.5, 10.4, -0.5, 1, 2.4, 1, '#8f949c', 'metal'),
        ]),
        P([B(-6.5, -0.2, -1, 6, 0.6, 2, '#d8342c', 'plain'), B(0.5, -0.2, -1, 6, 0.6, 2, '#2f6fd8', 'plain'), B(-0.8, -0.4, -0.8, 1.6, 1.2, 1.6, '#f5c52c', 'metal')], { pivot: [0, 13, 0], anim: [spin(9)] }),
      ],
    },
    {
      id: 'frog_hat', name: 'Frog Hat', desc: 'It ate a small magma cube. Now it glows with pride.',
      parts: [
        P([
          B(-5, 5.2, -5, 10, 4.6, 10, '#6fae3c', 'soft', { pal: { g: '#6fae3c', l: '#8cc94f', d: '#4f8a2a', m: '#2f5a1c', c: '#e6dfa8' }, f: ['lllllllllll', 'ggggggggggg', 'mggggggggm', 'cmmmmmmmmc', 'cccccccccc'] }),
          ...[1, -1].map(s => B(s > 0 ? 1.6 : -5, 9.2, 1, 3.4, 3.4, 3.4, '#7dbd45', 'soft', { pal: { g: '#7dbd45', y: '#f0c93a', k: '#1a1610' }, f: ['ggg', 'yky', 'yky'] })),
        ]),
        ...[1, -1].map(s => P([B(-1.4, 0, -1.6, 2.8, 1.2, 3.2, '#5f9c33', 'soft')], { pivot: [s * 5.6, 5.2, 3], rot: [0, s * 0.4, 0], anim: [swing('z', 0.12, 2, s > 0 ? 0 : Math.PI)] })),
      ],
    },
    {
      id: 'miner_helmet', name: 'Miner Helmet', desc: 'Never dig straight down without one.',
      parts: [
        P([
          B(-5, 6, -5, 10, 3, 10, '#f2b51f', 'metal'), B(-4, 9, -4, 8, 1.4, 8, '#f7c43a', 'metal'), B(-0.8, 9.4, -4.6, 1.6, 1.6, 9.4, '#d8980f', 'metal'),
          B(-6, 5.6, -6, 12, 0.9, 12, '#d8980f', 'metal'), B(-1.8, 6.8, 5, 3.6, 3.2, 1.2, '#6b6f78', 'metal'),
        ]),
        P([B(-1.2, 7.3, 6, 2.4, 2.2, 0.5, '#fff3b0', 'glow')]), P([B(-2.4, 6.2, 6.2, 4.8, 4.4, 3, '#fff3b0', 'glow')], { alpha: 0.2, anim: [{ t: 'pulse', amp: 0.03, speed: 7 }] }),
      ],
    },
    {
      id: 'viking_helmet', name: 'Viking Helmet', desc: 'Real vikings had no horns. This one insists.',
      parts: [
        P([
          B(-4.9, 5.8, -4.9, 9.8, 3.2, 9.8, '#b4b9c2', 'metal'), B(-4, 9, -4, 8, 1.6, 8, '#c6cbd4', 'metal'), B(-5.1, 5.6, -5.1, 10.2, 1.2, 10.2, '#a9782e', 'metal'),
          B(-0.8, 6, -5.2, 1.6, 4.9, 10.4, '#a9782e', 'metal'), B(-0.7, 3.4, 4.7, 1.4, 3, 0.8, '#a9782e', 'metal'),
        ]),
        ...[1, -1].map(s => P([B(s > 0 ? 0 : -3, -1.4, -1.4, 3, 2.8, 2.8, '#d9cfb4', 'horn')], { pivot: [s * 4.8, 7.6, 0], rot: [0, 0, s * 0.15], kids: [
          P([B(s > 0 ? 0 : -3, -1.1, -1.1, 3, 2.2, 2.2, '#e8dfc6', 'horn')], { pivot: [s * 2.4, 0.2, 0], rot: [0, 0, s * 0.7], kids: [P([B(s > 0 ? 0 : -3, -0.7, -0.7, 3, 1.4, 1.4, '#f6f0de', 'horn')], { pivot: [s * 2.6, 0.2, 0], rot: [0, 0, s * 0.6] })] }),
        ] })),
      ],
    },
    {
      id: 'chef_hat', name: 'Chef Hat', desc: 'Suspicious stew is a speciality of the house.',
      parts: [P([B(-4.8, 5.8, -4.8, 9.6, 3.6, 9.6, '#f4f4f1', 'cloth')], { kids: [
        P([B(-5.6, 0, -5.6, 11.2, 4.4, 11.2, '#ffffff', 'cloth'), B(-4.4, 4.4, -4.4, 8.8, 1.8, 8.8, '#f7f7f4', 'cloth'), B(-6.2, 1, -2, 1, 2.6, 4, '#ecece8', 'cloth'), B(5.2, 1, -2, 1, 2.6, 4, '#ecece8', 'cloth')], { pivot: [0, 9.2, 0], rot: [-0.06, 0, 0.05], anim: [swing('z', 0.035, 1.9), swing('x', 0.03, 1.4)] }),
      ] })],
    },
    {
      id: 'straw_hat', name: 'Straw Hat', desc: 'Nine wheat, one poppy, a whole summer.',
      parts: [P([
        B(-7.5, 6, -5, 15, 0.9, 10, '#d9b64c', 'bark'), B(-5, 6, -7.5, 10, 0.9, 15, '#d9b64c', 'bark'), B(-6.5, 6.02, -6.5, 13, 0.86, 13, '#cfa93e', 'bark'),
        B(-4.8, 6.8, -4.8, 9.6, 3.4, 9.6, '#e2c25c', 'bark'), B(-3.6, 10, -3.6, 7.2, 0.9, 7.2, '#d9b64c', 'bark'), B(-5, 6.9, -5, 10, 1.4, 10, '#b3302a', 'cloth'),
        B(2.4, 7.4, 4.8, 3, 3, 1, '#e23a2e', 'plain', { pal: { r: '#e23a2e', d: '#a81f18', k: '#1d1612' }, f: ['rrd', 'rkr', 'drr'] }), B(1.6, 7, 4.9, 1, 1, 0.8, '#4f8a2a', 'plain'),
      ])],
    },
    {
      id: 'headphones', name: 'Headphones', desc: 'Pigstep, on repeat, since the Bastion.',
      parts: [
        P([B(-5.4, 9, -1, 10.8, 1.2, 2, '#26262c', 'plain'), ...[1, -1].flatMap(s => [B(s > 0 ? 4.8 : -5.8, 5.6, -0.8, 1, 3.6, 1.6, '#26262c', 'plain'), B(s > 0 ? 4.6 : -6, 2, -2.2, 1.4, 4.4, 4.4, '#33333b', 'plain')])]),
        ...[1, -1].map(s => P([B(s > 0 ? 6 : -6.9, 2.5, -1.7, 0.9, 3.4, 3.4, '#46d3ff', 'glow', { pal: { c: '#46d3ff', w: '#e0f8ff', d: '#1e8fc0' }, ...sides(['dccd', 'cwwc', 'cwwc', 'dccd']) })], { anim: [{ t: 'pulse', amp: 0.03, speed: 8 }] })),
      ],
      particles: [{ type: 'note', rate: 1.8, pts: [[7, 7, 0], [-7, 7, 0]] }],
    },
  );

  // How low a hat sits: [pixels down, how much wider], so it goes over the hair instead of standing on it.
  const FIT = { witch_hat: [2.2, 1.18], redstone_tophat: [2.2, 1.18], santa_hat: [1.7, 1.08], tnt_hat: [2.6, 0.95], birthday_cake: [2.2, 1.02], mimic_chest: [2.4, 1.02], blaze_crown: [1.5, 1.04], cherry_crown: [1, 1.03], amethyst_crown: [1.2, 1.04] };
  const grow = (p, k) => ({ ...p, boxes: p.boxes.map(b => b.map((v, i) => i < 6 ? (i > 2 && v < 0.2 ? v : v * k) : v)), pivot: (p.pivot || [0, 0, 0]).map(v => v * k), kids: (p.kids || []).map(q => grow(q, k)) });
  for (const h of HATS) if (FIT[h.id]) {
    const [down, k] = FIT[h.id], dy = 8 - 8 * k - down;
    h.parts = h.parts.map(p => { const q = grow(p, k); q.pivot[1] += dy; return q; });
    h.particles = (h.particles || []).map(e => ({ ...e, pts: e.pts.map(([x, y, z]) => [x * k, y * k + dy, z * k]) }));
  }

  WINGS.push(
    {
      id: 'butterfly_wings', name: 'Butterfly Wings', desc: 'Flew all the way from a flower forest.',
      parts: wings({ low: true, joint: '#241a1a', jm: 'plain', y: -3, amp: 0.3, speed: 3 }, s => [sheet(s, MONARCH, { k: '#1b1414', w: '#ffffff', o: '#f07a1c', y: '#ffb52e' }, '#f07a1c', 'plain', 4)]),
      particles: [{ type: 'end_rod', rate: 1.5, pts: [[12, 0, -7], [-12, 0, -7]] }],
    },
    {
      id: 'phantom_wings', name: 'Phantom Wings', desc: 'For people who never sleep.',
      parts: wings({ joint: '#5a6ab8', jm: 'scale', y: -3.4, amp: 0.26, speed: 2 }, s => [sheet(s, PHANTOM, { h: '#7f8fd6', m: '#46559e', d: '#33407c', l: '#5f70c0', b: '#c9cfe8' }, '#46559e', 'plain', 2), B(s > 0 ? 0 : -12, -0.6, -0.6, 12, 1.6, 1.2, '#5a6ab8', 'scale'), B(s > 0 ? 11 : -13, -0.8, -0.8, 2, 2, 1.6, '#c9cfe8', 'horn')]),
      particles: [{ type: 'smoke', rate: 2, pts: [[14, -4, -9], [-14, -4, -9]] }],
    },
    {
      id: 'blossom_wings', name: 'Blossom Wings', desc: 'Three petals a side. Do not water.',
      parts: wings({ low: true, joint: '#d9669f', jm: 'plain', y: -3, amp: 0.22, speed: 2 }, s => [sheet(s, PETALS, { w: '#fff0f7', p: '#f9b3d3', q: '#ef8fbd', d: '#d9669f' }, '#f9b3d3', 'plain', 4)]),
      particles: [{ type: 'cherry_leaves', rate: 4, pts: [[12, 0, -8], [-12, 0, -8], [7, -8, -6], [-7, -8, -6]] }],
    },
    {
      id: 'copper_wings', name: 'Copper Wings', desc: 'Never waxed. You can tell which feather is oldest.',
      parts: wings({ joint: '#a8563e', jm: 'metal', y: -3.6, amp: 0.16, speed: 1.3 }, s => [
        B(s > 0 ? 0 : -14, -0.4, -0.8, 14, 2, 1.6, '#c0674c', 'metal'), B(s > 0 ? 14 : -15.4, -0.9, -1, 1.4, 3, 2, '#e08a68', 'metal'),
        ...[[1, 7, '#c0674c'], [3.6, 10, '#b97a5c'], [6.2, 11, '#93906f'], [8.8, 10, '#66a586'], [11.4, 8, '#4fab90']].flatMap(([x, h, c]) => [B(s > 0 ? x : -x - 2.2, -h, -0.4, 2.2, h, 0.8, c, 'metal'), B(s > 0 ? x + 0.6 : -x - 1.6, -h - 1, -0.3, 1, 1, 0.6, c, 'metal')]),
      ]),
    },
  );

  const eyes = (c) => ({ k: '#15120f', w: '#ffffff', ...c });
  PETS.push(
    {
      id: 'cat', name: 'Cat', desc: 'Keeps creepers away. Brings you a rabbit foot instead.',
      mount: 'ground', scale: 0.85,
      parts: [P([
        B(-2, 2.6, -5, 4, 4, 9, '#26242a', 'fur'), B(-1.6, 2.4, -3, 3.2, 0.6, 7, '#f1eee9', 'fur'),
        ...[[-1.9, 2.4], [0.4, 2.4], [-1.9, -4.8], [0.4, -4.8]].flatMap(([x, z]) => [B(x, 0.8, z, 1.5, 2.4, 1.6, '#26242a', 'fur'), B(x, 0, z, 1.5, 0.9, 1.8, '#f1eee9', 'fur')]),
      ], { kids: [
        P([
          B(-2.5, -1.5, 0, 5, 4, 4.4, '#26242a', 'fur', face(eyes({ b: '#26242a', g: '#7ee06a', o: '#f1eee9' }), ['bbbbb', 'gkbkg', 'bbobb', 'booob'])),
          B(-1.2, -1.5, 4.2, 2.4, 1.6, 1.2, '#f1eee9', 'fur', face({ p: '#e98aa0', o: '#f1eee9' }, ['opo', 'ooo'])), B(-2.3, 2.4, 1.4, 1.5, 1.3, 1, '#26242a', 'fur'), B(0.8, 2.4, 1.4, 1.5, 1.3, 1, '#26242a', 'fur'), B(-1.6, -1.8, 0.2, 3.2, 0.7, 1.6, '#e0342c', 'cloth'),
        ], { pivot: [0, 6, 3.6], anim: [swing('y', 0.25, 0.9), swing('z', 0.08, 1.7)] }),
        P([B(-0.5, -0.5, -4.5, 1, 1, 4.5, '#26242a', 'fur')], { pivot: [0, 6, -4.8], rot: [0.7, 0, 0], anim: [swing('y', 0.3, 1.8)], kids: [P([B(-0.5, -0.5, -4, 1, 1, 4, '#26242a', 'fur'), B(-0.55, -0.55, -5, 1.1, 1.1, 1.2, '#f1eee9', 'fur')], { pivot: [0, 0, -4.3], rot: [0.5, 0, 0], anim: [swing('y', 0.45, 1.8, -0.8)] })] }),
      ] })],
    },
    {
      id: 'wolf_pup', name: 'Wolf Pup', desc: 'Tamed with one bone. Sat down once and liked it.',
      mount: 'ground', scale: 0.85,
      parts: [P([
        // Sitting, mostly head: small round body, cream chest, two short front legs and the soles of the back paws.
        B(-2.4, 0, -2.6, 4.8, 4.6, 4.6, '#cfc6bd', 'plain'), B(-1.7, 0.8, 1.8, 3.4, 3.8, 0.9, '#fbf5ec', 'plain'),
        ...[1, -1].flatMap(s => [
          B(s > 0 ? 0.3 : -1.7, 0, 2.2, 1.4, 3, 1.4, '#e4dcd3', 'plain'), B(s > 0 ? 0.2 : -1.8, 0, 2.4, 1.6, 0.9, 1.7, '#fffaf2', 'plain'),
          B(s > 0 ? 1.9 : -3.5, 0, -1.4, 1.6, 2.4, 3, '#c2b8ae', 'plain'), B(s > 0 ? 1.8 : -3.6, 0, 1.4, 1.8, 1.7, 1.4, '#fffaf2', 'plain', { pal: { o: '#fffaf2', p: '#f2a3b0' }, f: ['pop', 'opo'] }),
        ]),
        B(-2.1, 4.1, -2, 4.2, 1, 4.4, '#e2403a', 'cloth'), B(-0.6, 3.2, 2.3, 1.2, 1.2, 0.7, '#ffd24a', 'metal'),
      ], { kids: [
        P([
          B(-3.6, 0, -2.6, 7.2, 6.2, 5.6, '#d6cdc4', 'plain', { pal: { b: '#d6cdc4', d: '#b9aea3', c: '#fffaf2', k: '#2a1d18', w: '#ffffff', h: '#8a5a34', p: '#ffb3ba' },
            f: ['bbdbdbb', 'bcbdbcb', 'bwkbwkb', 'bkhbkhb', 'pcccccp', 'bcccccb'], ...sides(['bbbbbb', 'bbbbbb', 'bbbbbb', 'bbbbbb', 'bbbbcc', 'bbbccc']), t: ['bbbbbbb', 'bbbdbbb', 'bbbdbbb', 'bbbdbbb', 'bbbdbbb', 'bbdddbb'] }),
          B(-1.4, 0.3, 2.9, 2.8, 1.9, 1.3, '#fffaf2', 'plain', { pal: { c: '#fffaf2', k: '#2a1d18', p: '#f08a98' }, f: ['ckkc', 'cppc'] }), B(-0.7, 1.7, 3.6, 1.4, 0.9, 0.9, '#2a1d18', 'plain'), B(-0.5, -0.5, 3.3, 1, 1, 0.7, '#f58a9c', 'plain'),
        ], { pivot: [0, 4.9, 0.3], anim: [swing('z', 0.2, 1.5), swing('y', 0.16, 0.8)], kids:
          // Ears too big for it: up a little, then the tips flop over.
          [1, -1].map(s => P([B(-1.1, -0.4, -0.6, 2.2, 1.8, 1.2, '#b9aea3', 'plain')], { pivot: [s * 2.7, 6.2, -0.4], rot: [0, 0, -s * 0.35], anim: [swing('z', 0.06, 3, s)], kids: [
            P([B(-1, -2.2, 0, 2, 2.4, 0.8, '#a3978b', 'plain', { pal: { d: '#a3978b', p: '#f2b0b4' }, f: ['dd', 'pd', 'dd'] })], { pivot: [s * 0.4, 1.4, 0.5], rot: [-0.35, 0, s * 0.25], anim: [swing('x', 0.12, 3, s)] }),
          ] })) }),
        P([B(-0.9, -0.8, -3.6, 1.8, 1.7, 3.8, '#cfc6bd', 'plain'), B(-1, -0.9, -4.8, 2, 1.9, 1.6, '#fffaf2', 'plain')], { pivot: [0, 1.2, -2.3], rot: [0.6, 0, 0], anim: [swing('y', 0.7, 12)] }),
      ] })],
      particles: [{ type: 'heart', rate: 0.5, pts: [[0, 12, 4]] }],
    },
    {
      id: 'chicken', name: 'Chicken', desc: 'No jockey. The seat is free.',
      mount: 'shoulder', scale: 0.72,
      parts: [
        P([B(-2.5, 2, -3, 5, 5, 6, '#f4f2ee', 'fur'), B(-1.5, 5, -4.2, 3, 2, 1.6, '#f4f2ee', 'fur')]),
        P([B(-2, 0, -1.2, 4, 5, 3, '#f8f6f2', 'fur', face(eyes({ b: '#f8f6f2' }), ['bbbb', 'kbbk', 'bbbb', 'bbbb', 'bbbb'], sides(['bbb', 'bbk', 'bbb', 'bbb', 'bbb']))), B(-2, 1.4, 1.8, 4, 1.8, 1.8, '#e8a92c', 'plain'), B(-1, 0, 1.8, 2, 1.6, 1, '#d8302a', 'plain'), B(-0.5, 5, -0.8, 1, 1, 2, '#d8302a', 'plain')], { pivot: [0, 6, 2.6], anim: [swing('x', 0.12, 4), bob(0.25, 4)] }),
        ...[1, -1].map(s => P([B(s > 0 ? 0 : -1, -4, -2.4, 1, 4, 5, '#e6e2dc', 'fur')], { pivot: [s * 2.5, 6.8, 0], anim: [swing('z', 0.35, 8, s > 0 ? 0 : Math.PI)] })),
        P([B(-1.7, 0, -0.5, 0.9, 2, 0.9, '#e8a92c', 'plain'), B(0.8, 0, -0.5, 0.9, 2, 0.9, '#e8a92c', 'plain'), B(-2, 0, 0, 1.5, 0.4, 1.5, '#e8a92c', 'plain'), B(0.5, 0, 0, 1.5, 0.4, 1.5, '#e8a92c', 'plain')]),
      ],
    },
    {
      id: 'panda', name: 'Panda', desc: 'Sneezed once. Has been apologising with bamboo ever since.',
      mount: 'ground', scale: 0.78,
      parts: [P([
        B(-3.5, 0, -3, 7, 5, 6, '#f1efe9', 'fur'), B(-3.6, 5, -2.8, 7.2, 3, 5.6, '#26242a', 'fur'),
        ...[1, -1].map(s => B(s > 0 ? 1 : -3.6, 0, 2.4, 2.6, 2.6, 3.4, '#26242a', 'fur', { pal: { k: '#26242a', p: '#8a7f86' }, f: ['kpk', 'ppp', 'kpk'] })),
      ], { kids: [
        P([
          B(-4, 0, -2.6, 8, 6, 5.6, '#f6f4ee', 'fur', face(eyes({ o: '#f6f4ee', d: '#26242a' }), ['oooooooo', 'oooooooo', 'oddooddo', 'odwoowdo', 'oooooooo', 'oooooooo'])),
          B(-1.6, 0.3, 2.8, 3.2, 2.2, 1.2, '#e9e5dc', 'fur', face({ k: '#26242a', o: '#e9e5dc' }, ['okko', 'oooo'])), B(-4.6, 4.6, -1, 2.4, 2.4, 1.2, '#26242a', 'fur'), B(2.2, 4.6, -1, 2.4, 2.4, 1.2, '#26242a', 'fur'),
        ], { pivot: [0, 7.6, 0.4], anim: [swing('z', 0.07, 1.6), swing('x', 0.07, 6)] }),
        P([B(-1.2, -4.4, -1.2, 2.4, 4.6, 2.4, '#26242a', 'fur')], { pivot: [-3.4, 7, 1.4], rot: [-1.1, 0.5, 0], anim: [swing('x', 0.14, 6)] }),
        P([B(-1.2, -4.4, -1.2, 2.4, 4.6, 2.4, '#26242a', 'fur'), B(-0.6, -5, -4, 1.2, 1.2, 9, '#6fae3c', 'bark'), B(-0.2, -4.2, -4.6, 2, 0.3, 2, '#8cc94f', 'plain')], { pivot: [3.4, 7, 1.4], rot: [-1.1, -0.5, 0], anim: [swing('x', 0.14, 6)] }),
      ] })],
    },
    {
      id: 'bat', name: 'Bat', desc: 'Useless, says everyone. Adorable, says the bat.',
      mount: 'float', scale: 0.75, offset: [13.5, 5, 0],
      parts: [P([
        // Upright and round, with a pale belly and two little feet.
        B(-2, -5, -1, 4, 5, 3, '#6a4d38', 'plain', { pal: { b: '#6a4d38', c: '#a98763', d: '#94744f' }, f: ['bccb', 'bccb', 'bcdb', 'bccb', 'bbbb'] }),
        B(-2, -6, 0, 1, 1, 1, '#3a2a20', 'plain'), B(1, -6, 0, 1, 1, 1, '#3a2a20', 'plain'),
      ], { anim: [bob(0.9, 5)], kids: [
        P([
          B(-3, 0, -2, 6, 5, 5, '#775840', 'plain', { pal: { b: '#775840', d: '#5f4532', c: '#b08e69', k: '#15100d', w: '#ffffff' }, f: ['bbddbb', 'bbbbbb', 'wkbbwk', 'kkcckk', 'bccccb'] }),
          B(-1, 1, 3, 2, 1, 1, '#e59a98', 'plain'),
        ], { anim: [swing('y', 0.18, 1.3), swing('z', 0.08, 1.9)], kids:
          [1, -1].map(s => P([B(-1.5, 0, -0.5, 3, 3, 1, '#5f4532', 'plain', { pal: { b: '#5f4532', p: '#d99a94' }, f: ['bpb', 'bpb', 'bpb'] }), B(-0.5, 3, -0.5, 1, 1, 1, '#5f4532', 'plain')], { pivot: [s * 2, 4.6, 0], rot: [0, 0, -s * 0.22], anim: [swing('z', 0.07, 4, s)] })) }),
        // Wings in two pieces, so the tip follows a moment later.
        ...[1, -1].map(s => P([sheet(s, ['bbbbbb', 'mmbmmb', 'mmbmmb', 'mmbmmb', 'mmbmmb', '.mbm.b'], { b: '#3f2d22', m: '#8a6248' }, '#8a6248', 'plain', 0)], { pivot: [s * 2, -0.4, 0.4], rot: [0, s * 0.25, s * 0.18], anim: [swing('y', 0.42, 10, s > 0 ? 0 : Math.PI)], kids: [
          P([sheet(s, ['bbb..', 'mmbb.', 'mmbmb', 'mmbmb', 'm.bm.', '..b..'], { b: '#3f2d22', m: '#7a553e' }, '#7a553e', 'plain', 0)], { pivot: [s * 6, 0, 0], anim: [swing('y', 0.4, 10, s > 0 ? -0.9 : Math.PI - 0.9)] }),
        ] })),
      ] })],
    },
    {
      id: 'copper_golem', name: 'Copper Golem', desc: 'Presses every button it can find. Please hide yours.',
      mount: 'ground', scale: 0.85,
      parts: [P([
        B(-3, 0, -1, 2, 2, 3, '#a5563c', 'plain'), B(1, 0, -1, 2, 2, 3, '#a5563c', 'plain'),
        B(-3, 2, -2, 6, 4, 4, '#c56a4c', 'plain', { pal: { c: '#c56a4c', d: '#a5563c', l: '#e08c6a', g: '#5fae93' }, f: ['llllll', 'cccccc', 'cddddc', 'gccccd'], k: ['llllll', 'cddddc', 'cddddc', 'dccccg'] }),
      ], { kids: [
        P([
          // Wide flat head: eyes far apart under a brow, a big nose, a patch of green where the rain sits.
          B(-4, 0, -3, 8, 5, 6, '#cf7354', 'plain', { pal: { c: '#cf7354', l: '#ec9d7a', d: '#a5563c', k: '#2b1610', w: '#d8fff2', g: '#5fae93', G: '#7cc9ac' }, f: ['llllllll', 'cddccddc', 'ckwcckwc', 'ckkcckkc', 'cccccccc'], ...sides(['llllll', 'cccccc', 'cccccc', 'gccccc', 'Ggcccc']), k: ['llllllll', 'cccccccc', 'cccccccc', 'ccccccgc', 'cccccgGg'], t: ['llllllll', 'lccccccl', 'lccddccl', 'lccddccl', 'lGcccccl', 'gGllllll'] }),
          B(-1, 0, 3, 2, 3, 1, '#e08c6a', 'plain'),
          B(-0.5, 5, -0.5, 1, 2, 1, '#a5563c', 'plain'),
        ], { pivot: [0, 6, 0], anim: [swing('y', 0.45, 1.1)], kids: [
          P([B(-1.5, 0, -1.5, 3, 3, 3, '#e08c6a', 'plain', { pal: { c: '#e08c6a', l: '#ffc2a2', d: '#c56a4c' }, f: ['llc', 'lcc', 'ccd'], s: ['llc', 'lcc', 'ccd'], k: ['llc', 'lcc', 'ccd'], t: ['lll', 'llc', 'lcc'] })], { pivot: [0, 7, 0], anim: [swing('z', 0.12, 3)] }),
        ] }),
        // Long arms with green hands, held a little away from the body.
        ...[1, -1].map(s => P([B(s > 0 ? 0 : -2, -5, -1, 2, 6, 2, '#b86046', 'plain', { pal: { l: '#e08c6a', c: '#b86046', g: '#5fae93', G: '#7cc9ac' }, s: ['ll', 'cc', 'cc', 'cc', 'Gg', 'gg'], f: ['ll', 'cc', 'cc', 'cc', 'gG', 'gg'], k: ['ll', 'cc', 'cc', 'cc', 'gG', 'gg'] })], { pivot: [s * 3, 5, 0], rot: [0, 0, s * 0.14], anim: [swing('x', 0.4, 3, s > 0 ? 0 : Math.PI)] })),
      ] })],
    },
    {
      id: 'glow_squid', name: 'Glow Squid', desc: 'Won one vote, never stopped shining about it.',
      mount: 'float', scale: 0.62, offset: [13.5, 6, 0],
      parts: [P([B(-3.5, -3, -3.5, 7, 9, 7, '#1f8f86', 'soft', { pal: { a: '#1f8f86', b: '#36c9b0', c: '#8ff5d6', k: '#0c2f33', w: '#e9fff8' }, f: ['abaabba', 'babcaab', 'abaabaa', 'aabaacb', 'awkakwa', 'akkakka', 'abaabab', 'aacabaa', 'abbaaba'], k: ['abaacba', 'babaaab', 'acaabaa', 'aabaacb', 'abaaaba', 'aacaaaa', 'abaabab', 'aabacaa', 'abbaaba'], s: ['abaacba', 'babaaab', 'acaabaa', 'aabaacb', 'abaaaba', 'aacaaaa', 'abaabab', 'aabacaa', 'abbaaba'] })], { anim: [bob(1.3, 1.7), swing('z', 0.1, 1.2)], kids:
        around(8, -3, (i) => [B(-0.7, -6, 2, 1.4, 6, 1.4, i % 2 ? '#2aa898' : '#1f8f86', 'soft'), B(-0.5, -7.4, 2.2, 1, 1.6, 1, '#8ff5d6', 'glow')], { part: i => ({ anim: [swing('x', 0.16, 2.6, i * 0.8)] }) }) })],
      particles: [{ type: 'end_rod', rate: 3, pts: [[4, 2, 4], [-4, 4, 4], [0, -8, 0]] }],
    },
  );


  // ── The third batch ──
  const LIGHTS = ['#ff4d4d', '#ffd23a', '#4db8ff', '#5ce05c', '#ff7ad1'];
  const both = (fn) => [1, -1].flatMap(fn);
  const at2 = (s, x, w) => (s > 0 ? x : -x - w);                       // the same box on the other side
  HATS.push(
    {
      id: 'pirate_hat', name: 'Pirate Hat', desc: 'The map was a lie. The hat was worth it.',
      parts: [P([
        B(-5.5, 7.6, -5.5, 11, 1, 11, '#1d1b22', 'cloth'), B(-4.2, 8.6, -4.2, 8.4, 3, 8.4, '#24222b', 'cloth'),
        B(-6.5, 8.4, 4.4, 13, 5, 1.2, '#1d1b22', 'cloth', { pal: { y: '#e5b83a', w: '#f4efe4', k: '#0c0b10' }, f: ['..kyyyyyyyk..', '.kykwwwwwkyk.', 'kykkwkwkwkkyk', 'ykkkkwwwkkkky', 'yyyykwkwkyyyy'], k: ['..kkkkkkkkk..', '.kkkkkkkkkkk.', 'kkkkkkkkkkkkk', 'kkkkkkkkkkkkk', 'kkkkkkkkkkkkk'], t: ['.............'], s: ['.', '.', 'k', 'k', 'y'] }),
        B(-6.2, 8.4, -5.8, 1.2, 3, 10.2, '#1d1b22', 'cloth'), B(5, 8.4, -5.8, 1.2, 3, 10.2, '#1d1b22', 'cloth'), B(-5, 8.4, -5.8, 10, 3, 1.2, '#1d1b22', 'cloth'),
      ], { kids: [P([B(-0.5, 0, -1, 1, 5, 2, '#d8402f', 'fur'), B(-0.5, 4, -2.4, 1, 2, 2.4, '#ef6a4a', 'fur')], { pivot: [5, 11, -2], rot: [-0.3, 0, -0.35], anim: [swing('x', 0.12, 2)] })] })],
    },
    {
      id: 'cowboy_hat', name: 'Cowboy Hat', desc: 'This server is big enough for the both of us.',
      parts: [P([
        B(-4.4, 8, -4.8, 8.8, 0.9, 9.6, '#8a5a30', 'soft'), B(-4.2, 8.8, -4.2, 8.4, 1.4, 8.4, '#3b2414', 'cloth'), B(-4, 10.2, -4, 8, 2.6, 8, '#9a673a', 'soft'),
        B(-4, 12.8, -4, 2.8, 1.2, 8, '#a87344', 'soft'), B(1.2, 12.8, -4, 2.8, 1.2, 8, '#a87344', 'soft'), B(-1, 8.7, 4.1, 2, 1.7, 0.6, '#f0c23c', 'metal'),
      ], { kids: both(s => [P([B(s > 0 ? 0 : -3.4, 0, -4.4, 3.4, 0.9, 8.8, '#94623a', 'soft')], { pivot: [s * 4.3, 8, 0], rot: [0, 0, s * 0.5] })]) })],
    },
    {
      id: 'ice_crown', name: 'Ice Crown', desc: 'It does not melt. It does drip a little on purpose.',
      parts: [
        P([...square(7.4, 2, 5, 1, '#8fdcff', 'crystal'), B(-1, 7.2, 4.6, 2, 2.4, 1, '#2f7fe0', 'gem')]),
        ...around(8, 9, (i) => [B(-1, 0, 4, 2, i % 2 ? 3 : i ? 4.4 : 6.4, 1, i % 2 ? '#c5f1ff' : '#6fcdf7', 'crystal'), B(-0.5, i % 2 ? 3 : i ? 4.4 : 6.4, 4.2, 1, 1.2, 0.6, '#ffffff', 'crystal')]),
      ],
      particles: [{ type: 'snowflake', rate: 6, pts: [[-5, 13, 4], [5, 13, 4], [0, 15, 5], [0, 13, -5]] }],
    },
    {
      id: 'bunny_ears', name: 'Bunny Ears', desc: 'One ear is always listening. The other one gave up.',
      parts: [P([B(-4.6, 7.4, -0.8, 9.2, 1.2, 1.6, '#f4f1ee', 'fur'), B(-4.7, 3.5, -0.8, 0.8, 4.2, 1.6, '#f4f1ee', 'fur'), B(3.9, 3.5, -0.8, 0.8, 4.2, 1.6, '#f4f1ee', 'fur')]),
        ...[1, -1].map(s => P([B(-1.5, 0, -0.6, 3, 5, 1.2, '#f7f4f1', 'fur', { pal: { p: '#f3a9b8' }, f: ['.', '.', '.'].map(() => '-p-') })], { pivot: [s * 2.4, 8.4, 0], rot: [0, 0, -s * 0.16], anim: [swing('z', 0.06, 2.2, s)], kids: [
          P([B(-1.5, 0, -0.6, 3, 4.5, 1.2, '#f7f4f1', 'fur', { pal: { p: '#f3a9b8' }, f: ['---', '-p-', '-p-', '-p-'] })], { pivot: [0, 4.8, 0], rot: s > 0 ? [1.5, 0, 0] : [0.1, 0, 0], anim: [swing('x', 0.1, 2.2, s)] })] }))],
    },
    {
      id: 'cat_ears', name: 'Cat Ears', desc: 'With bells, so the birds know.',
      parts: [P([B(-4.6, 7.6, -0.7, 9.2, 1, 1.4, '#2a2730', 'plain'), B(-4.7, 3.5, -0.7, 0.8, 4.4, 1.4, '#2a2730', 'plain'), B(3.9, 3.5, -0.7, 0.8, 4.4, 1.4, '#2a2730', 'plain')]),
        ...[1, -1].map(s => P([B(-2, 0, -0.7, 4, 4, 1.4, '#2f2b36', 'fur', { pal: { p: '#f08aa6' }, f: ['.--.', '.pp-', '-pp-', '-pp-'], k: ['.--.', '.---', '----', '----'], s: ['.', '-', '-', '-'], t: ['....'] }), B(-0.7, -0.4, 0.8, 1.4, 1.4, 1.2, '#ffd24a', 'metal')], { pivot: [s * 2.8, 8.4, 0], rot: [0, 0, -s * 0.18], anim: [swing('z', 0.08, 4, s)] }))],
    },
    {
      id: 'reindeer_antlers', name: 'Reindeer', desc: 'The nose is a navigation light. It is the law.',
      parts: [P([B(-4.6, 7.6, -0.8, 9.2, 1, 1.6, '#b3202c', 'cloth')]),
        ...[1, -1].map(s => P([B(-0.7, 0, -0.7, 1.4, 6, 1.4, '#8a5f3a', 'horn'), B(at2(s, 0.5, 3), 2, -0.6, 3, 1.2, 1.2, '#8a5f3a', 'horn'), B(at2(s, 2.6, 1.2), 3, -0.6, 1.2, 3, 1.2, '#a5774c', 'horn')], { pivot: [s * 2.6, 8.4, 0], rot: [0, 0, -s * 0.35], anim: [swing('z', 0.04, 2, s)], kids: [
          P([B(-0.6, 0, -0.6, 1.2, 4, 1.2, '#a5774c', 'horn'), B(at2(s, 0.4, 2), 1.6, -0.5, 2, 1, 1, '#a5774c', 'horn')], { pivot: [0, 5.6, 0], rot: [0, 0, s * 0.5] })] })),
        P([B(-1.2, -1.2, -0.4, 2.4, 2.4, 2, '#ff2e2e', 'glow')], { pivot: [0, 2.6, 4.6], anim: [{ t: 'pulse', amp: 0.1, speed: 3 }] })],
    },
    {
      id: 'tree_hat', name: 'Christmas Tree', desc: 'Up since October. Staying up until March.',
      parts: [P([B(-1.5, 8, -1.5, 3, 2, 3, '#6b4a2c', 'bark'), ...[[5, 10], [4, 12.5], [2.8, 15], [1.5, 17.5]].flatMap(([r, y], i) => [B(-r, y, -r, r * 2, 2.5, r * 2, i % 2 ? '#2f7d3b' : '#256b32', 'fur'), B(-r - 0.15, y, -r - 0.15, r * 2 + 0.3, 0.6, r * 2 + 0.3, '#e9f7ff', 'snow')])]),
        ...[[4.6, 11.4, 5], [-3, 11.4, 5], [1, 13.8, 4], [-2.6, 13.8, 4], [1.6, 16.2, 2.8], [5, 11.4, -2], [-5, 11.6, 1], [-4, 13.8, -1], [4, 14, 1.4], [2, 11.4, -5], [-1.6, 13.8, -4]].map(([x, y, z], i) => P([B(x - 0.6, y - 0.6, z - 0.6, 1.2, 1.2, 1.2, LIGHTS[i % 5], 'glow')], { anim: [{ t: 'blink', on: 0.9, period: 1.3, phase: i * 0.37 }] })),
        P([B(-0.6, -2, -0.6, 1.2, 4, 1.2, '#ffe04a', 'glow'), B(-2, -0.6, -0.6, 4, 1.2, 1.2, '#ffe04a', 'glow')], { pivot: [0, 21.6, 0], anim: [spin(1.2)] })],
      particles: [{ type: 'snowflake', rate: 4, pts: [[-6, 16, 3], [6, 17, 0], [0, 21, -4]] }],
    },
    {
      id: 'gift_hat', name: 'Gift Box', desc: 'To: you. From: you. Do not shake.',
      parts: [P([B(-4.5, 8, -4.5, 9, 6, 9, '#2c6fd1', 'cloth'), B(-1, 7.9, -4.65, 2, 6.1, 9.3, '#ffd84a', 'soft'), B(-4.65, 7.9, -1, 9.3, 6.1, 2, '#ffd84a', 'soft')]),
        P([B(-5, 0, 0, 10, 1.8, 10, '#3a80e6', 'cloth'), B(-1, 0, -0.15, 2, 1.95, 10.3, '#ffe27a', 'soft'), B(-5.15, 0, 4, 10.3, 1.95, 2, '#ffe27a', 'soft')], { pivot: [0, 14, -5], anim: [swing('x', -0.06, 5)], kids: [1, -1].map(s => P([B(at2(s, 0, 3.4), 0, -1, 3.4, 2, 2, '#ffd84a', 'soft')], { pivot: [0, 1.8, 5], rot: [0, 0.3, s * 0.45] })) })],
      particles: [{ type: 'end_rod', rate: 1.5, pts: [[0, 16, 5], [4, 15, 4], [-4, 15, 4]] }],
    },
    {
      id: 'golden_halo', name: 'Halo', desc: 'Earned, bought or stolen. Nobody checks.',
      parts: [P([...square(0, 1, 4, 1.2, '#ffe884', 'glow')], { pivot: [0, 12.5, 0], rot: [0.12, 0, 0], anim: [bob(0.5, 1.8), spin(0.4)] })],
      particles: [{ type: 'end_rod', rate: 1.5, pts: [[4, 13, 0], [-4, 13, 0]] }],
    },
    {
      id: 'devil_horns', name: 'Devil Horns', desc: 'For people who place lava at spawn.',
      parts: [...[1, -1].map(s => P([B(-1.2, 0, -1.2, 2.4, 3, 2.4, '#8f1420', 'horn')], { pivot: [s * 3, 7.4, 1.6], rot: [0, 0, -s * 0.5], kids: [P([B(-0.9, 0, -0.9, 1.8, 2.6, 1.8, '#c02030', 'horn')], { pivot: [0, 2.8, 0], rot: [0, 0, s * 0.5], kids: [P([B(-0.5, 0, -0.5, 1, 2.2, 1, '#ff5a3c', 'glow')], { pivot: [0, 2.4, 0], rot: [0, 0, s * 0.35] })] })] }))],
      particles: [{ type: 'flame', rate: 2, pts: [[4.4, 14, 1.6], [-4.4, 14, 1.6]] }],
    },
    {
      id: 'shell_hat', name: 'Shell Hat', desc: 'Slow and steady wins. Have you tried sprinting?',
      parts: [P([B(-5, 6.6, -5.4, 10, 1.4, 10.8, '#d9c88a', 'soft'), B(-4.8, 8, -5, 9.6, 2, 10, '#4d8a3a', 'scale', { pal: { a: '#4d8a3a', b: '#6fae52', d: '#35662a' }, s: ['abbdabbdab', 'dabbdabbda'], t: grid(10, 10, (x, y) => x % 4 === 3 || y % 4 === 3 ? 'd' : (x + y) % 3 ? 'a' : 'b') }), B(-3.4, 10, -3.6, 6.8, 1.6, 7.2, '#5c9c46', 'scale', { pal: { a: '#5c9c46', b: '#82c264', d: '#3c7030' }, t: ['adadada', 'dbbdbbd', 'abbdbba', 'ddddddd', 'abbdbba', 'dbbdbbd', 'adadada'] })])],
    },
    {
      id: 'graduation_cap', name: 'Graduation Cap', desc: 'Majored in redstone. Minored in excuses.',
      parts: [P([B(-4.4, 6.6, -4.4, 8.8, 2.4, 8.8, '#1f2436', 'cloth')]), P([B(-6, 9, -6, 12, 0.9, 12, '#272d44', 'cloth'), B(-0.7, 9.9, -0.7, 1.4, 0.6, 1.4, '#ffd24a', 'metal'), B(0, 9.95, -0.3, 6.2, 0.4, 0.6, '#ffd24a', 'cloth')], { rot: [0, 0.4, 0], kids: [P([B(-0.3, -4, -0.3, 0.6, 4, 0.6, '#ffd24a', 'cloth'), B(-0.7, -6, -0.7, 1.4, 2.2, 1.4, '#f2b632', 'fur')], { pivot: [6.3, 10.2, 0], anim: [swing('x', 0.2, 2.6), swing('z', 0.1, 1.9)] })] })],
    },
    {
      id: 'party_hat', name: 'Party Hat', desc: 'Somebody has to be the fun one.',
      parts: [P([[3.4, 8, 2.4], [2.6, 10.4, 2.4], [1.8, 12.8, 2.4], [1, 15.2, 2.2]].map(([r, y, h], i) => B(-r, y, -r, r * 2, h, r * 2, ['#ff5aa0', '#ffd23a', '#4db8ff', '#8f6bff'][i], 'cloth')), { rot: [0, 0, -0.1], kids: [P([B(-1.4, -0.6, -1.4, 2.8, 2.8, 2.8, '#ffffff', 'snow')], { pivot: [0, 17.6, 0], anim: [{ t: 'pulse', amp: 0.08, speed: 5 }] })] })],
      particles: [{ type: 'note', rate: 1.2, pts: [[0, 20, 0], [4, 16, 0], [-4, 16, 0]] }],
    },
    {
      id: 'samurai_helmet', name: 'Samurai Helmet', desc: 'The crescent is real gold. The honour is negotiable.',
      parts: [P([
        B(-4.6, 6, -4.6, 9.2, 4, 9.2, '#7a1622', 'metal'), B(-3.6, 10, -3.6, 7.2, 1.6, 7.2, '#8f1c2a', 'metal'), B(-1, 11.6, -1, 2, 1, 2, '#f0c23c', 'metal'), B(-5, 6, 4.4, 10, 1, 1.8, '#24222b', 'metal'),
        B(-4.9, 5.4, -4.9, 9.8, 0.8, 9.4, '#f0c23c', 'metal'), B(-1, 8, 4.5, 2, 2, 0.8, '#f0c23c', 'metal'),
        ...both(s => [B(at2(s, 1, 2.4), 9, 4.7, 2.4, 1.3, 0.6, '#ffd84a', 'metal'), B(at2(s, 3, 1.4), 10, 4.7, 1.4, 3, 0.6, '#ffd84a', 'metal'), B(at2(s, 4, 1), 12.4, 4.7, 1, 2.4, 0.6, '#ffe98a', 'metal')]),
      ], { kids: [...[1, -1].map(s => P([B(at2(s, 0, 1), -4, -4.6, 1, 4.4, 7, '#7a1622', 'scale')], { pivot: [s * 4.6, 5.6, 0], rot: [0, 0, s * 0.35] })), P([B(-4.6, -4, -1, 9.2, 4.4, 1, '#7a1622', 'scale')], { pivot: [0, 5.6, -4.6], rot: [0.35, 0, 0] })] })],
    },
    {
      id: 'rubber_duck', name: 'Rubber Duck', desc: 'Explain your bug to it. It has heard worse.',
      parts: [P([B(-3, 0, -3.6, 6, 3.6, 7.4, '#ffd42e', 'soft'), B(-1.6, 2.6, -5.2, 3.2, 2, 2, '#ffd42e', 'soft'), B(-3.7, 1, -2, 0.8, 2, 4, '#f2bd1c', 'soft'), B(2.9, 1, -2, 0.8, 2, 4, '#f2bd1c', 'soft')], { pivot: [0, 8, 0], anim: [swing('z', 0.07, 2.4)], kids: [
        P([B(-2.2, 0, -2, 4.4, 4.2, 4.2, '#ffdc4a', 'soft', { pal: { k: '#15120f', w: '#ffffff' }, f: ['----', 'k--k', '----', '----'], ...sides(['----', '---k', '----', '----']) }), B(-1.5, 0.8, 2.1, 3, 1.1, 1.8, '#ff8a1e', 'soft')], { pivot: [0, 3.4, 1.8], anim: [swing('y', 0.2, 1.1)] })] })],
    },
    {
      id: 'mushroom_hat', name: 'Mushroom Hat', desc: 'Grew overnight. You should wash your hair.',
      parts: [P([B(-4.4, 7.6, -4.4, 8.8, 1.2, 8.8, '#f1e4cc', 'soft'), B(-6, 8.6, -6, 12, 3, 12, '#d9692c', 'soft', { pal: { w: '#fff3dc' }, s: ['---ww------w', 'w--ww--ww---', '-------ww--w'], t: grid(12, 12, (x, y) => ((x - 3) ** 2 + (y - 4) ** 2 < 3 || (x - 9) ** 2 + (y - 8) ** 2 < 3) ? 'w' : '-') }), B(-4.4, 11.6, -4.4, 8.8, 2, 8.8, '#e8803a', 'soft', { pal: { w: '#fff3dc' }, t: grid(9, 9, (x, y) => ((x - 5) ** 2 + (y - 3) ** 2 < 4 || (x === 1 && y === 7)) ? 'w' : '-') })]),
        P([B(-0.6, 0, -0.6, 1.2, 2, 1.2, '#f1e4cc', 'soft'), B(-1.5, 2, -1.5, 3, 1.4, 3, '#ffb060', 'glow')], { pivot: [3, 13.4, -2], rot: [0, 0, -0.2], anim: [{ t: 'pulse', amp: 0.06, speed: 2 }] })],
    },
    {
      id: 'ski_goggles', name: 'Ski Goggles', desc: 'Fog proof. Mostly. In summer.',
      parts: [P([B(-4.6, 6.2, -4.6, 9.2, 2.6, 9.2, '#2456a8', 'cloth'), B(-4.7, 5.4, -4.7, 9.4, 1.4, 9.4, '#f2f6fa', 'fur'), B(-4.5, 2.9, -4.5, 9, 1.6, 9, '#2a2d38', 'cloth'), B(-4.2, 2.2, 4.1, 8.4, 3, 1.3, '#ff8a1e', 'glow', { pal: { k: '#23252e', a: '#ff8a1e', b: '#ffd23a', p: '#e0457e' }, f: ['kkkkkkkk', 'kbbaaapk', 'kbaaappk'], k: ['kkkkkkkk'], s: ['k'], t: ['kkkkkkkk'], b: ['kkkkkkkk'] })]), P([B(-1.5, 0, -1.5, 3, 2.8, 3, '#f2f6fa', 'fur')], { pivot: [0, 8.6, 0], anim: [swing('z', 0.12, 3)] })],
    },
    {
      id: 'winter_hat', name: 'Ear Flap Hat', desc: 'Warm to minus forty. Loud to plus ten.',
      parts: [P([B(-4.7, 6.2, -4.7, 9.4, 3.8, 9.4, '#7a5a40', 'cloth'), B(-3.2, 5.8, 4.5, 6.4, 3.2, 1.2, '#d9c4a4', 'fur'), B(-4.9, 5.8, -5.4, 9.8, 2.4, 1.2, '#d9c4a4', 'fur')], { kids: [1, -1].map(s => P([B(at2(s, 0, 1), -5, -2.4, 1, 5.4, 4.8, '#d9c4a4', 'fur'), B(at2(s, 0.2, 0.5), -7, -0.3, 0.5, 2, 0.6, '#4a3222', 'cloth')], { pivot: [s * 4.6, 6.4, 0], rot: [0, 0, s * 0.12], anim: [swing('z', 0.08, 2.4, s)] })) })],
    },
    {
      id: 'planet_ring', name: 'Tiny Solar System', desc: 'You are finally the centre of it.',
      parts: [P([B(-1.8, -1.8, -1.8, 3.6, 3.6, 3.6, '#ffc02e', 'lava')], { pivot: [0, 13.5, 0], anim: [spin(0.6)] }),
        ...[[4.4, 1.4, '#c98a5a', 1.9], [6.6, 2, '#3f8fe0', 1.2], [9, 2.4, '#e0a86a', 0.7]].map(([r, d, c, v], i) => P([B(r - d / 2, -d / 2, -d / 2, d, d, d, c, 'soft'), ...(i === 2 ? [B(r - 2.2, -0.2, -2.2, 4.4, 0.4, 4.4, '#f0d6a8', 'soft')] : [])], { pivot: [0, 13.5, 0], rot: [0.1 * i, i * 2, 0], anim: [spin(v)] }))],
      particles: [{ type: 'end_rod', rate: 1.5, pts: [[0, 16, 0], [6, 14, 0], [-6, 13, 0]] }],
    },
  );

  // Leather wing with a scalloped lower edge between its fingers.
  const DEMON = grid(21, 19, (x, y) => { const top = x < 7 ? 6 - x : Math.round((x - 7) * 0.45), seg = (x % 5) / 5, len = 17 - Math.round(4 * Math.sin(seg * Math.PI)) - Math.round(x * 0.3); if (y < top || y > len) return '.'; return y < top + 2 || x % 5 === 0 ? 'h' : (x * 3 + y) % 8 === 0 ? 'n' : 'm'; });
  const LEAFY = grid(19, 20, (x, y) => { let d = 9; for (const [a, b, r] of [[4, 6, 5], [10, 5, 5], [15, 4, 3.6], [6, 12, 4.6], [11, 11, 4], [5, 17, 2.8]]) d = Math.min(d, Math.hypot(x - a, y - b) / r); if (d > 1) return '.'; return d > 0.86 ? 'd' : (x * 7 + y * 5) % 19 === 0 ? 'p' : (x + y * 2) % 5 === 0 ? 'l' : 'g'; });
  const RAIN = grid(19, 21, (x, y) => { const c = FEATHER[y] && FEATHER[y][x]; return !c || c === '.' ? '.' : 'abcdefg'[Math.min(6, Math.floor(Math.max(0, y - Math.round(Math.abs(x - 11) * 0.45)) / 2.9))]; });
  const STARRY = grid(20, 20, (x, y) => { const top = Math.round(Math.abs(x - 13) * 0.5), len = 18 - Math.round(x * 0.45) - (x % 4 === 3 ? 3 : x % 2); if (y < top || y > len) return '.'; if (y === top || y === len) return 'e'; const h = (x * 31 + y * 17) % 29; return h === 0 ? 'w' : h === 7 ? 'c' : (x + y) % 7 < 2 ? 'v' : 'k'; });
  const PIXIE = grid(15, 17, (x, y) => { const a = Math.hypot((x - 8) / 7, (y - 5) / 5), b = Math.hypot((x - 5) / 4.6, (y - 12.5) / 4), d = Math.min(a, b); return d > 1 ? '.' : d > 0.8 ? 'e' : (x + y) % 5 === 0 ? 'v' : 'a'; });
  WINGS.push(
    {
      id: 'demon_wings', name: 'Demon Wings', desc: 'Second hand. The first owner wants them back.',
      parts: wings({ joint: '#5c0f1a', jm: 'horn', y: -3, amp: 0.22, speed: 1.6 }, s => [sheet(s, DEMON, { h: '#3a0a12', m: '#a81c2c', n: '#d8402f' }, '#a81c2c', 'plain', 4), B(s > 0 ? 0 : -8, 0.4, -0.7, 8, 1.5, 1.4, '#3a0a12', 'horn'), B(s > 0 ? 6.4 : -7.6, 3, -0.6, 1.2, 2.6, 1.2, '#f0e0c8', 'horn')]),
      particles: [{ type: 'flame', rate: 2, pts: [[13, -4, -8], [-13, -4, -8]] }],
    },
    {
      id: 'golden_wings', name: 'Golden Wings', desc: 'Heavy. You only pretend to flap them.',
      parts: wings({ joint: '#e3a71e', jm: 'metal', y: -3, amp: 0.16, speed: 1.3 }, s => [sheet(s, FEATHER, { w: '#fff0a8', a: '#ffd23a', b: '#d9981a', c: '#b87414' }, '#ffd23a', 'plain', 4), B(s > 0 ? 0 : -11, 0, -0.5, 11, 2, 1, '#ffe27a', 'metal')],
        s => [P([sheet(s, FEATHER.slice(0, 12).map(r => r.slice(0, 14)), { w: '#ffffff', a: '#ffe27a', b: '#f0b62c', c: '#d9981a' }, '#ffe27a', 'plain', 4)], { pivot: [0, 0, 0.6] })]),
      particles: [{ type: 'end_rod', rate: 2, pts: [[14, -4, -9], [-14, -4, -9]] }],
    },
    {
      id: 'rainbow_wings', name: 'Rainbow Wings', desc: 'Every colour of wool, none of the sheep.',
      parts: wings({ joint: '#ffffff', jm: 'snow', y: -3, amp: 0.22, speed: 2 }, s => [sheet(s, RAIN, { a: '#ff5a5a', b: '#ff9a3a', c: '#ffe04a', d: '#5ce05c', e: '#3ac9f0', f: '#5a78ff', g: '#b45cf5' }, '#ffe04a', 'plain', 4), B(s > 0 ? 0 : -11, 0, -0.5, 11, 1.6, 1, '#ffffff', 'snow')]),
    },
    {
      id: 'leaf_wings', name: 'Garden Wings', desc: 'Water twice a week. Prune before flying.',
      parts: wings({ joint: '#6b4a2c', jm: 'bark', y: -3, amp: 0.16, speed: 1.4 }, s => [sheet(s, LEAFY, { d: '#2f6b2a', g: '#4a9a3c', l: '#7cc45a', p: '#ff9ad0' }, '#4a9a3c', 'plain', 5), B(s > 0 ? 0 : -9, -0.2, -0.6, 9, 1.2, 1.2, '#6b4a2c', 'bark')]),
      particles: [{ type: 'happy_villager', rate: 1.5, pts: [[12, 0, -8], [-12, 0, -8], [7, -8, -5]] }],
    },
    {
      id: 'starry_wings', name: 'Night Sky Wings', desc: 'Make a wish. It takes about four business days.',
      parts: wings({ joint: '#1a1440', jm: 'soft', y: -3, amp: 0.2, speed: 1.4 }, s => [sheet(s, STARRY, { k: '#16123a', v: '#2c2168', e: '#6a5ce0', w: '#16123a', c: '#2c2168' }, '#16123a', 'plain', 4)],
        s => [P([sheet(s, STARRY.map(r => r.replace(/[^wc.]/g, '.')), { w: '#ffffff', c: '#9ad0ff' }, '#ffffff', 'glow', 4, 0.15), sheet(s, STARRY.map(r => r.replace(/[^wc.]/g, '.')), { w: '#ffffff', c: '#9ad0ff' }, '#ffffff', 'glow', 4, -0.15)])]),
      particles: [{ type: 'end_rod', rate: 3, pts: [[13, -2, -8], [-13, -2, -8], [8, -8, -6], [-8, -8, -6]] }],
    },
    {
      id: 'pixie_wings', name: 'Pixie Wings', desc: 'Tiny, fast and completely against the rules of flight.',
      parts: wings({ joint: '#c9a0ff', jm: 'soft', y: -3.4, amp: 0.4, speed: 14, alpha: 0.75 }, s => [sheet(s, PIXIE, { e: '#c48aff', a: '#ecd6ff', v: '#ffb0e6' }, '#ecd6ff', 'glow', 4)]),
      particles: [{ type: 'end_rod', rate: 2, pts: [[9, 0, -6], [-9, 0, -6]] }],
    },
    {
      id: 'jetpack', name: 'Jetpack', desc: 'No fuel, no licence, no problem.', still: true,
      parts: [P([B(-1.4, -7, -6, 2.8, 5.6, 3.4, '#3a3f4c', 'metal'), B(-0.7, -4, -6.4, 1.4, 1.4, 0.6, '#5cff8a', 'glow'),
        ...both(s => [B(at2(s, 0.5, 3), -7.4, -8.5, 3, 7.4, 3, '#d8dde6', 'metal'), B(at2(s, 0.4, 3.2), -4.6, -8.6, 3.2, 1.4, 3.2, '#e0342c', 'metal'), B(at2(s, 1, 2), 0, -8, 2, 1.4, 2, '#e0342c', 'metal'), B(at2(s, 0.8, 2.4), -8.4, -8.5, 2.4, 1.6, 2.4, '#4a4f5c', 'metal')])]),
        ...[1, -1].map(s => P([B(-0.8, -2, -0.8, 1.6, 2, 1.6, '#ffb21e', 'flame', { pal: { y: '#fff0a0', o: '#ffb21e', r: '#ff5a14' }, f: ['yy', 'oo', 'r.'], k: ['yy', 'oo', '.r'], s: ['yy', 'oo', 'r.'] })], { pivot: [s * 2, -8.2, -7.5], anim: [{ t: 'pulse', amp: 0.22, speed: 17 }] }))],
      particles: [{ type: 'smoke', rate: 5, pts: [[2, -13, -6.3], [-2, -13, -6.3]] }, { type: 'flame', rate: 4, pts: [[2, -12, -6.3], [-2, -12, -6.3]] }],
    },
    {
      id: 'backpack', name: 'Adventure Backpack', desc: 'Has a lantern, a blanket and forty loose seeds.', still: true,
      parts: [P([
        B(-3.7, -10, -7.6, 7.4, 9, 4.8, '#a0522d', 'cloth'), B(-3.75, -4.2, -8, 7.5, 3.3, 5.2, '#b8683c', 'cloth'), B(-0.8, -5.2, -8.4, 1.6, 1.8, 0.7, '#f0c23c', 'metal'), B(-3, -9.6, -9.2, 6, 4, 1.8, '#8a4524', 'cloth'), B(-3.1, -6.4, -9.4, 6.2, 1.1, 2, '#a85a32', 'cloth'), ...both(s => [B(at2(s, 2.2, 0.8), -9.8, -8.2, 0.8, 8.6, 0.7, '#4a2c18', 'cloth')]),
        B(-4.2, -0.8, -8.7, 8.4, 2.6, 2.8, '#3f7fc4', 'cloth'), B(-2.8, -0.9, -8.8, 0.9, 2.8, 3, '#4a2c18', 'cloth'), B(1.9, -0.9, -8.8, 0.9, 2.8, 3, '#4a2c18', 'cloth'),
      ], { kids: [P([B(-0.9, -3, -0.9, 1.8, 2.2, 1.8, '#ffc94a', 'glow'), B(-1, -0.9, -1, 2, 0.7, 2, '#3a3f4c', 'metal'), B(-0.2, -0.3, -0.2, 0.4, 0.8, 0.4, '#3a3f4c', 'metal')], { pivot: [2.4, -3.2, -9.2], anim: [swing('x', 0.14, 2.6)] })] })],
    },
  );

  // ── Swords and backpacks ── drawn at twice the size and shrunk to half
  // (scale 0.5), so they carry twice the detail: the back of the body is at
  // z -4.5, the neck at y 0, the belt at y -24.
  const mirrored = (rows) => rows.map(q => q.split('').reverse().join(''));
  {
  const both2 = (rows, pal) => ({ pal, f: rows, k: mirrored(rows) });
  // A blade of `w` pixels pointing down from y `top`: lit edge, darker edge, a groove, glints, and a tip that narrows.
  const blade = (w, len, top, pal, o) => {
    o = o || {};
    const mid = (w - 1) / 2, art = (ww, hh, off) => grid(ww, hh, (x, y) => {
      const c = x + (w - ww) / 2, yy = y + off;
      if (x === 0) return yy % 9 === 4 ? 'w' : 'h';
      if (x === ww - 1) return 'd';
      if (Math.abs(c - mid) < 0.6) return 'g';
      return (yy + c * 2) % 13 < 2 ? 'w' : c < mid ? 'a' : 'b';
    });
    const out = [B(-w / 2, top - len, -0.6, w, len, 1.2, pal.a, 'plain', { ...both2(art(w, len, 0), pal), s: ['b', 'a', 'a'] })];
    let y = top - len, ww = w - 2, off = len;
    while (ww > 0) { const hh = ww === 1 ? 3 : 2; out.push(B(-ww / 2, y - hh, -0.6, ww, hh, 1.2, pal.a, 'plain', { ...both2(art(ww, hh, off), pal), s: ['a'], b: ['h'] })); y -= hh; off += hh; ww -= 2; }
    // The ridge on both sides, and runes that glow in the groove.
    if (!o.flat) out.push(B(-w / 2 + 1, top - len + 1, -0.9, w - 2, len - 1, 1.8, pal.b, 'plain', { ...both2(grid(w - 2, len - 1, (x, yy) => Math.abs(x - (w - 3) / 2) < 0.6 ? 'g' : (yy + x * 2) % 11 < 2 ? 'w' : x < (w - 3) / 2 ? 'a' : 'b'), pal) }));
    if (o.rune) out.push(B(-0.5, top - len + 2, -1.05, 1, len - 5, 2.1, o.rune, 'glow', { pal: { r: o.rune, l: o.rune2 || '#ffffff' }, f: grid(1, len - 5, (x, yy) => 'rrl.r.rlr..'[yy % 11]), k: grid(1, len - 5, (x, yy) => 'rrl.r.rlr..'[yy % 11]), s: null, l: null, r: null, t: null, b: null }));
    return out;
  };
  // Leather wound round a grip with a bright wire, a ferrule at both ends.
  const grip = (y, len, c1, c2, wire, m) => [
    B(-1, y, -1, 2, len, 2, c1, 'plain', { pal: { a: c1, b: c2, w: wire }, f: grid(2, len, (x, yy) => 'awbab'[(yy + x) % 5]), k: grid(2, len, (x, yy) => 'awbab'[(yy + 1 - x) % 5]), s: grid(2, len, (x, yy) => 'abwba'[(yy + x) % 5]) }),
    B(-1.3, y - 0.2, -1.3, 2.6, 1, 2.6, m, 'metal'), B(-1.3, y + len - 0.8, -1.3, 2.6, 1, 2.6, m, 'metal'),
  ];
  const pommel = (y, m, gem) => [B(-1.5, y, -1.5, 3, 1, 3, m, 'metal'), B(-2, y + 1, -1.2, 4, 2, 2.4, m, 'metal'), B(-1.2, y + 3, -1.2, 2.4, 1, 2.4, m, 'metal'), B(-0.5, y + 1.5, -1.6, 1, 1, 3.2, gem, 'gem')];
  // A guard whose arms step up or down towards the ends (`bend`), with a set stone in the middle.
  const guard = (y, half, m, dark, gem, bend) => [
    B(-2.5, y - 0.8, -1.7, 5, 3.6, 3.4, m, 'metal'), B(-1.5, y - 1.8, -1.3, 3, 1, 2.6, dark, 'metal'), B(-1, y, -2.1, 2, 2, 4.2, gem, 'gem'), B(-1.5, y - 0.4, -1.9, 3, 0.4, 3.8, '#fff3b8', 'metal'),
    ...both(s => [B(at2(s, 2.5, half - 4), y + 0.2, -1.1, half - 4, 1.8, 2.2, m, 'metal'), B(at2(s, half - 2, 2), y + 0.2 + bend, -1.1, 2, 2, 2.2, m, 'metal'), B(at2(s, half - 0.4, 1.6), y + bend * 2, -1.4, 1.6, 2.4, 2.8, dark, 'metal'), B(at2(s, 3.6, 1), y + 0.6, -1.3, 1, 1, 2.6, dark, 'metal')]),
  ];
  // The leather that holds them: a plate with stitches and rivets, and a belt across the chest.
  const STITCH = grid(10, 10, (x, y) => (x === 0 || y === 0 || x === 9 || y === 9 ? 'd' : (x === 1 || y === 1 || x === 8 || y === 8) && (x + y) % 2 ? 's' : (x * 5 + y * 3) % 11 === 0 ? 'l' : 'c'));
  const harness = (c, d, l, m) => [
    B(-5, -17, -6, 10, 10, 1.5, c, 'plain', { pal: { c, d, l, s: '#d8b98a' }, k: STITCH, f: STITCH, s: ['d'], t: ['d'], b: ['d'] }),
    B(-3, -15, -9, 6, 6, 3, d, 'cloth'), B(-3.4, -12.8, -9.2, 6.8, 1.6, 3, m, 'metal'),
    ...[[-4.4, -8.6], [3.2, -8.6], [-4.4, -16.4], [3.2, -16.4]].map(([x, y]) => B(x, y, -6.4, 1.2, 1.2, 0.6, m, 'metal')),
  ];
  const sash = (c, d, m, s) => P([B(-1.5, -12, 0, 3, 24, 0.9, c, 'plain', { pal: { c, d, s: '#d8b98a' }, f: grid(3, 24, (x, y) => (x === 1 ? 'c' : y % 3 === 1 ? 's' : 'd')) }), B(-2, 1, -0.1, 4, 4, 1.3, m, 'metal', { pal: { m, k: d, h: '#fff3b8' }, f: ['hmmm', 'mkkm', 'mkkm', 'mmmm'] })], { pivot: [0, -12.8, 4.7], rot: [0, 0, s * 0.5] });
  const STEEL = { h: '#ffffff', w: '#f2f7fb', a: '#c9d3de', b: '#a3afbd', g: '#6f7c8c', d: '#76838f' };
  const slung = (boxes, x, y, z, a, o) => P(boxes, { lean: true, pivot: [x, y, z], rot: [0, 0, a], ...(o || {}) });
  const half = { still: true, scale: 0.5 };

  const FROSTY = { h: '#ffffff', w: '#ffffff', a: '#a8e6ff', b: '#6fc4f2', g: '#2f86cf', d: '#4a9fde' };
  const LAVAEDGE = grid(9, 30, (x, y) => { const crack = Math.round(4 + 2.4 * Math.sin(y * 0.7) + (y % 7 === 3 ? 1 : 0)); return x === crack ? 'y' : Math.abs(x - crack) === 1 && (x * 3 + y * 5) % 4 !== 0 ? 'o' : (y % 9 === 4 && x > crack && x < 8) ? 'r' : '.'; });
  const SHIELD = grid(18, 22, (x, y) => {
    const dx = Math.abs(x - 8.5), lim = y < 11 ? 9 : 9 - Math.pow((y - 10) / 11, 1.7) * 8.4; if (dx > lim) return '.';
    if (dx > lim - 1.4 || y === 0 || (y > 19 && dx > lim - 2)) return (x + y) % 7 === 0 ? 'h' : 'm';
    if (dx > lim - 2.4 || y === 1) return 'n';
    // A snow crystal, six arms with a barb each.
    const cy = Math.abs(y - 9.5), cx = dx; if ((cx < 0.6 && cy < 7) || (Math.abs(cy - cx * 0.6) < 0.55 && cx < 6)) return 'w'; if ((cy > 3.6 && cy < 5.6 && Math.abs(cx - (cy - 3)) < 0.6)) return 'w';
    return x < 9 ? (y < 10 ? 'b' : 'c') : (y < 10 ? 'c' : 'b');
  });
  // A katana in its scabbard, bent a little at every third.
  const katana = (lac, shine, ito, gold) => {
    const saya = (len, cap) => [B(-1.5, -len, -1, 3, len, 2, lac, 'plain', { pal: { k: lac, s: shine, d: '#08080c', g: gold }, f: grid(3, len, (x, y) => (x === 0 ? 's' : x === 2 ? 'd' : (y * 7) % 10 === 3 ? 's' : 'k')), k: grid(3, len, (x, y) => (x === 2 ? 's' : x === 0 ? 'd' : (y * 7) % 10 === 5 ? 's' : 'k')), s: ['k', 'k', 'd'] }), B(-1.8, cap ? -len - 0.4 : -len + 3, -1.3, 3.6, cap ? 2.4 : 1.2, 2.6, gold, 'metal')];
    return P([
      B(-1.9, 7, -1.4, 3.8, 1.6, 2.8, gold, 'metal'), B(-3, 8.6, -2, 6, 1, 4, '#3a3540', 'metal'), B(-2, 8.4, -1.6, 4, 1.4, 3.2, gold, 'metal'), B(-1.3, 9.6, -1.2, 2.6, 1, 2.4, gold, 'metal'),
      B(-1, 10.6, -1, 2, 11, 2, ito, 'plain', { pal: { r: ito, w: '#f3ece0', d: '#1a1218' }, f: grid(2, 11, (x, y) => ['rw', 'rr', 'wr', 'rr'][y % 4][x]), k: grid(2, 11, (x, y) => ['wr', 'rr', 'rw', 'rr'][y % 4][x]), s: grid(2, 11, (x, y) => ['rd', 'rr', 'dr', 'rr'][y % 4][x]) }),
      B(-1.3, 21.4, -1.3, 2.6, 1.6, 2.6, gold, 'metal'),
    ], { kids: [P(saya(12), { pivot: [0, 7.2, 0], kids: [P(saya(11), { pivot: [0, -11.8, 0], rot: [0, 0, 0.09], kids: [P(saya(9, true), { pivot: [0, -10.8, 0], rot: [0, 0, 0.09] })] })] }),
      // The cord on the scabbard, with two loose ends.
      P([B(-1.9, -0.5, -1.5, 3.8, 2.4, 3, ito, 'cloth')], { pivot: [0, 1, 0], kids: [P([B(-0.4, -5, -0.3, 0.8, 5, 0.6, ito, 'cloth')], { pivot: [1.2, 0, -1.6], anim: [swing('x', 0.12, 2)] }), P([B(-0.4, -4, -0.3, 0.8, 4, 0.6, ito, 'cloth')], { pivot: [-0.6, 0, -1.6], anim: [swing('x', 0.14, 2.3, 1)] })] })] });
  };

  // Backpacks: the straps in front, and what they hang on.
  const straps = (c, d, m) => both(s => [B(at2(s, 4.4, 2), -18, 5, 2, 16.4, 0.8, c, 'plain', { pal: { c, d, s: '#e6cfa4' }, f: grid(2, 16, (x, y) => (y % 3 === 1 && x === 0 ? 's' : x ? 'd' : 'c')) }), B(at2(s, 3.9, 3), -10, 4.9, 3, 2, 1.2, m, 'metal')]);
  // The pack itself is one group behind the straps. No wider than 8.1 and not below the belt: arms and legs swing past it.
  // They are big to the back and upwards instead: what stands still is stretched, what moves only changes place,
  // and `top` goes on the lid, behind the head (z < -12.5) and under the rim of a helmet (y < 3.6).
  const DEEP = 1.42, TALL = 1.1, upY = (y) => (y + 22) * TALL - 22, outZ = (z) => (z + 4.6) * DEEP - 4.6;
  const pack = (st, parts, top) => [P(st), P([], { pivot: [0, -0.4, -0.4], kids: [
    ...parts.map(q => (q.pivot ? { ...q, pivot: [q.pivot[0], upY(q.pivot[1]), outZ(q.pivot[2])] } : { ...q, boxes: q.boxes.map(([x, y, z, w, h, d, ...more]) => [x, upY(y), outZ(z), w, h * TALL, d * DEEP, ...more]) })),
    ...(top || []),
  ] })];
  // Something rolled up and strapped on top.
  const roll = (x, w, y, z, d, c, c2, belt) => [B(x, y, z, w, d, d, c, 'cloth', { pal: { a: c, b: c2 }, s: ['aaaa', 'abba', 'abaa', 'aabb'] }), B(x + 0.4, y - 0.3, z + 0.6, w - 0.8, d + 0.6, d - 1.2, c, 'cloth'), B(x + 0.4, y + 0.6, z - 0.3, w - 0.8, d - 1.2, d + 0.6, c, 'cloth'), ...[x + 1.6, x + w - 2.8].map(q => B(q, y - 0.5, z - 0.5, 1.2, d + 1, d + 1, belt, 'cloth')), ...[x + 1.8, x + w - 2.6].map(q => B(q, y + d / 2 - 0.6, z - 0.8, 0.8, 1.4, 0.5, '#ffd23a', 'metal'))];
  const worn = { still: true, scale: 0.46 };
  const FISH = { pal: { o: '#ff7f1f', d: '#d95a10', w: '#ffffff', k: '#15120f', y: '#ffb347' }, l: ['kooow', 'oywoo', 'odwdo'], r: ['wooko', 'oowyo', 'odwdo'] };
  const CREEP = grid(16, 18, (x, y) => {
    const eye = (y >= 4 && y < 8) && ((x >= 2 && x < 6) || (x >= 10 && x < 14)), mouth = (y >= 8 && y < 10 && x >= 6 && x < 10) || (y >= 10 && y < 14 && x >= 4 && x < 12) || (y >= 14 && y < 16 && ((x >= 4 && x < 6) || (x >= 10 && x < 12)));
    if (eye || mouth) return (x + y) % 5 === 0 ? 'j' : 'k'; const n = (x * 7 + y * 13 + (x >> 1) * (y >> 1) * 5) % 9; return n < 2 ? 'l' : n < 4 ? 'd' : n === 5 ? 'p' : 'g';
  });
  const BRICKS = grid(16, 18, (x, y) => (y % 4 === 3 || (x + (Math.floor(y / 4) % 2) * 4) % 8 === 7 ? 'm' : (x * 3 + y * 7) % 10 === 0 ? 'l' : (x + y) % 6 === 0 ? 'd' : 'c'));
  const HIVE = grid(16, 16, (x, y) => { const r = y % 5; if (r === 4) return 'd'; if (r === 0) return 'l'; return (x * 5 + y * 3) % 13 === 0 ? 'l' : 'c'; });
  const DRIP = grid(16, 8, (x, y) => { const len = [3, 5, 6, 4, 2, 2, 4, 7, 8, 6, 3, 2, 3, 5, 5, 3][x]; return y >= len ? '.' : y === len - 1 ? 'd' : y === 0 ? 'h' : (x * 3 + y) % 6 === 0 ? 'h' : 'c'; });

  WINGS.push(
    {
      id: 'crossed_swords', name: 'Crossed Swords', desc: 'One for the fight, one for the pose.', ...half,
      parts: [P(harness('#6b4326', '#46290f', '#83552f', '#f0c23c')), sash('#6b4326', '#46290f', '#f0c23c', 1),
        slung([...blade(5, 25, 7, { h: '#e9ffff', w: '#c4fbff', a: '#5fe6ee', b: '#33bfd0', g: '#17808f', d: '#1e93a3' }, { rune: '#eaffff', rune2: '#8ffcff' }), ...guard(8, 8, '#f0c23c', '#b9811a', '#2fe0f0', -0.9), ...grip(10.6, 7, '#5a3218', '#3b1f0d', '#f0c23c', '#f0c23c'), ...pommel(17.4, '#f0c23c', '#2fe0f0')], 0, -13.4, -11, 0.86),
        slung([...blade(5, 25, 7, { h: '#fff0d8', w: '#ffc48a', a: '#e8683a', b: '#c0402a', g: '#6e1a1c', d: '#8c2620' }, { rune: '#ffd23a', rune2: '#fff6c0' }), ...guard(8, 8, '#4a4652', '#2c2933', '#ff5a2a', 0.9), ...grip(10.6, 7, '#2a2630', '#15131a', '#ff8a3a', '#4a4652'), ...pommel(17.4, '#4a4652', '#ff5a2a')], 0, -13.8, -15.8, -0.9)],
    },
    {
      id: 'king_sword', name: "King's Greatsword", desc: 'Too heavy to swing. Perfect to carry around.', ...half,
      parts: [P(harness('#7a1f2b', '#4d1019', '#96303c', '#ffd23a')), sash('#7a1f2b', '#4d1019', '#ffd23a', -1),
        slung([...blade(7, 32, 7, STEEL, { rune: '#ffd23a', rune2: '#fff6c0' }), B(-2.5, 1, -1.5, 5, 6, 3, '#f0c23c', 'metal', { pal: { g: '#f0c23c', h: '#fff0a8', d: '#b9811a', r: '#d92a3a' }, k: ['ghhhg', 'gdrdg', 'grrrg', '.grg.', '.ghg.', '..g..'], f: ['ghhhg', 'gdrdg', 'grrrg', '.grg.', '.ghg.', '..g..'] }),
          ...guard(8, 10, '#ffd23a', '#c98d16', '#e0243c', 0.5), ...both(s => [B(at2(s, 5, 3), 9.8, -0.8, 3, 1.4, 1.6, '#fff0a8', 'metal'), B(at2(s, 6.6, 1.6), 6.8, -0.8, 1.6, 1.6, 1.6, '#c98d16', 'metal')]),
          ...grip(10.8, 9, '#8c1f2e', '#5c101b', '#ffe27a', '#ffd23a'), ...pommel(19.6, '#ffd23a', '#e0243c'), ...[-1.8, -0.4, 1].map((x, i) => B(x, 23.6, -0.5, 0.8, i === 1 ? 2 : 1.4, 1, '#ffd23a', 'metal'))], 0, -13.8, -11.8, 0.88)],
      particles: [{ type: 'end_rod', rate: 1.2, pts: [[5, -12, -5], [8, -16, -5]] }],
    },
    {
      id: 'twin_katanas', name: 'Twin Katanas', desc: 'Folded a thousand times. The laundry was not.', ...half,
      parts: [P(harness('#2a2630', '#141218', '#3b3644', '#d9a92f')), sash('#a81c2c', '#6e0f1b', '#d9a92f', 1),
        { lean: true, ...katana('#16141c', '#4a4658', '#c4202f', '#e3b23c'), pivot: [0, -13, -10.8], rot: [0, 0, 0.8] }, { lean: true, ...katana('#5c0f1a', '#a8303f', '#23202b', '#e3b23c'), pivot: [0, -13.8, -16.4], rot: [0, 0, -0.92] }],
    },
    {
      id: 'frost_blade', name: 'Frostbrand', desc: 'The Icey Client sword. Do not lick it.', ...half,
      parts: [P(harness('#24476b', '#142b45', '#33608c', '#dff6ff')), sash('#24476b', '#142b45', '#dff6ff', -1),
        slung([...blade(7, 29, 7, FROSTY, { rune: '#eaffff', rune2: '#9af0ff' }),
          ...[[3, 0, 5], [3, -9, 4], [2.6, -17, 3]].flatMap(([x, y, h], i) => both(s => [B(at2(s, x, 1.4), y - h - (s > 0 ? 0 : 3), -0.7, 1.4, h, 1.4, '#bdeeff', 'crystal'), B(at2(s, x + 1.2, 1), y - h + 2 - (s > 0 ? 0 : 3), -0.5, 1, h - 1.6, 1, '#e9fbff', 'crystal')])),
          ...guard(8, 9, '#cfeaf7', '#7fb4d6', '#2f9bff', 0.6), ...both(s => [B(at2(s, 5, 1.4), 9.6, -0.7, 1.4, 4, 1.4, '#bdeeff', 'crystal'), B(at2(s, 7.6, 1.6), 10.4, -0.8, 1.6, 5.4, 1.6, '#a8e6ff', 'crystal'), B(at2(s, 3.4, 1.2), 4.4, -0.6, 1.2, 3.4, 1.2, '#e9fbff', 'crystal')]),
          ...grip(10.6, 9, '#2f5f8c', '#1c3d5e', '#dff6ff', '#cfeaf7'), ...pommel(19.4, '#cfeaf7', '#2f9bff'), B(-0.7, 23, -0.7, 1.4, 2.6, 1.4, '#e9fbff', 'crystal')], 0, -13.8, -11.8, 0.88)],
      particles: [{ type: 'snowflake', rate: 4, pts: [[4, -11, -6], [8, -16, -6], [0, -6, -6], [-5, 0, -6]] }],
    },
    {
      id: 'magma_cleaver', name: 'Magma Cleaver', desc: 'Forged in a lava lake. The smith wants his arm back.', ...half,
      parts: [P(harness('#3a2a26', '#1f1512', '#52392f', '#8a8078')), sash('#3a2a26', '#1f1512', '#8a8078', 1),
        slung([B(-4.5, -23, -0.8, 9, 30, 1.6, '#2a2430', 'obsidian'), B(-4.5, -26, -0.8, 6, 3, 1.6, '#2a2430', 'obsidian'), B(-4.5, -28, -0.8, 3, 2, 1.6, '#2a2430', 'obsidian'),
          // The ground edge, chipped, and the lava that shows through the stone.
          B(4.5, -20, -0.4, 1, 9, 0.8, '#8a8296', 'metal'), B(4.5, -9, -0.4, 1, 6, 0.8, '#8a8296', 'metal'), B(4.5, -1, -0.4, 1, 6, 0.8, '#8a8296', 'metal'), B(5.2, -17, -0.3, 0.8, 4, 0.6, '#b9b2c4', 'metal'), B(5.2, -7, -0.3, 0.8, 3, 0.6, '#b9b2c4', 'metal'),
          B(-4.5, -23, -1, 9, 30, 2, '#ff8a1a', 'glow', { pal: { y: '#fff0a0', o: '#ff9a1f', r: '#e0461a' }, f: LAVAEDGE, k: mirrored(LAVAEDGE), l: null, r: null, t: null, b: null }),
          B(-5.4, -12, -1.2, 2.4, 2.4, 2.4, '#3a3340', 'obsidian'), B(-5.4, -4, -1.2, 2.4, 2.4, 2.4, '#3a3340', 'obsidian'),
          B(-6, 7, -1.8, 12, 2.6, 3.6, '#4a4652', 'metal'), ...both(s => [B(at2(s, 5, 2.4), 5.4, -1.4, 2.4, 3.4, 2.8, '#2c2933', 'metal'), B(at2(s, 6, 1.4), 3.6, -0.9, 1.4, 2, 1.8, '#e8dcc4', 'horn')]), B(-1.4, 7.2, -2.3, 2.8, 2.2, 4.6, '#ff9a1f', 'lava'),
          ...grip(9.6, 10, '#e0d2b4', '#a8946c', '#6b5130', '#4a4652'), B(-1.8, 19.2, -1.8, 3.6, 3, 3.6, '#4a4652', 'metal'), B(-1, 20, -2.1, 2, 1.4, 4.2, '#ff9a1f', 'lava')], 0, -13.4, -11.6, 0.82)],
      particles: [{ type: 'flame', rate: 3, pts: [[3, -10, -6], [7, -15, -6], [0, -5, -6]] }, { type: 'smoke', rate: 2, pts: [[5, -12, -6]] }],
    },
    {
      id: 'void_blade', name: 'Void Blade', desc: 'Cuts yesterday. The wound shows up tomorrow.', ...half,
      parts: [P(harness('#2b1f40', '#170f26', '#3f2e5c', '#c9a0ff')), sash('#2b1f40', '#170f26', '#c9a0ff', -1),
        slung([
          // Two halves with a gap that shines.
          ...both(s => [B(at2(s, 1, 2.6), -16, -0.7, 2.6, 23, 1.4, '#2a1f4a', 'plain', { pal: { h: '#b98cff', a: '#3a2a66', b: '#24193f', w: '#6a4cc0' }, f: grid(3, 23, (x, y) => ((s > 0 ? x === 2 : x === 0) ? 'h' : (x + y * 2) % 9 === 0 ? 'w' : y % 2 ? 'a' : 'b')), k: grid(3, 23, (x, y) => ((s > 0 ? x === 0 : x === 2) ? 'h' : (x + y * 2) % 9 === 0 ? 'w' : y % 2 ? 'a' : 'b')) }), B(at2(s, 1, 1.6), -19, -0.6, 1.6, 3, 1.2, '#3a2a66', 'crystal')]),
          B(-0.5, -15, -0.5, 1, 21, 1, '#d9a8ff', 'glow'), B(-1.4, 4, -1, 2.8, 3, 2, '#24193f', 'metal'),
          ...both(s => [B(at2(s, 2, 4), 8, -1.1, 4, 1.8, 2.2, '#4a3a78', 'metal'), B(at2(s, 5.4, 2), 6.4, -1, 2, 3, 2, '#4a3a78', 'metal'), B(at2(s, 6.6, 1.4), 3.4, -0.7, 1.4, 3.6, 1.4, '#b98cff', 'crystal')]),
          B(-2.5, 6.8, -2, 5, 4, 4, '#2f8f7a', 'plain', EYE()), ...grip(10.8, 9, '#33254a', '#1c1230', '#c9a0ff', '#4a3a78'), ...pommel(19.6, '#4a3a78', '#d9a8ff')], 0, -13.4, -11.4, 0.82, {
          kids: [[0, -21.5, 2, 2.6], [-1.6, -25.5, 1.4, 2], [1.4, -28, 1, 1.6]].map(([x, y, w, h], i) => P([B(-w / 2, -h / 2, -0.6, w, h, 1.2, i ? '#b98cff' : '#6a4cc0', 'crystal')], { pivot: [x, y, 0], anim: [bob(0.8, 1.6, i * 1.3), spin(0.8 + i * 0.4)] })) })],
      particles: [{ type: 'portal', rate: 7, pts: [[4, -12, -6], [8, -17, -6], [0, -6, -6]] }],
    },
    {
      id: 'sword_shield', name: 'Sword and Shield', desc: 'For people who press right click first.', ...half,
      parts: [P(harness('#6b4326', '#46290f', '#83552f', '#c9d3de')), sash('#6b4326', '#46290f', '#c9d3de', 1),
        slung([...blade(5, 28, 7, STEEL, { rune: '#8fe3ff', rune2: '#ffffff' }), ...guard(8, 8, '#c9d3de', '#7d8a98', '#2f9bff', -0.8), ...grip(10.6, 8, '#24476b', '#142b45', '#c9d3de', '#c9d3de'), ...pommel(18.4, '#c9d3de', '#2f9bff')], 0, -13.4, -11, 0.86),
        P([B(-9, -11, -0.7, 18, 22, 1.4, '#2f6fc4', 'plain', { pal: { m: '#c9d3de', h: '#ffffff', n: '#76838f', b: '#2f78d0', c: '#2460ac', w: '#eafaff' }, k: SHIELD, f: SHIELD, l: null, r: null, t: null, b: null }), B(-7, -7, -1.3, 14, 14, 1, '#2f6fc4', 'plain', { pal: { m: '#c9d3de', h: '#ffffff', n: '#76838f', b: '#3a86e0', c: '#2a6cbe', w: '#ffffff' }, k: SHIELD.slice(3, 17).map(r => r.slice(2, 16)), f: null, s: ['c'], t: ['b'], b: ['c'] }), B(-1.5, -0.4, -2.2, 3, 3, 1.4, '#e9f4fb', 'metal'), B(-0.7, 0.4, -2.6, 1.4, 1.4, 0.8, '#2f9bff', 'gem'),
          ...[[-7.6, 8.4], [6.2, 8.4], [-7.6, -1], [6.2, -1], [-0.7, -9]].map(([x, y]) => B(x, y, -1.3, 1.4, 1.4, 1, '#eef5fa', 'metal'))], { lean: true, pivot: [0, -14, -14.6] })],
    },
    {
      id: 'aquarium_pack', name: 'Aquarium Backpack', desc: 'He thinks you are the pet.', ...worn,
      parts: pack(straps('#2c7a8c', '#1c5666', '#e3b23c'), [P([
        B(-8.1, -21, -15.5, 16.2, 2.4, 10.9, '#c98d3a', 'metal'), B(-8.1, -5.4, -15.5, 16.2, 2, 10.9, '#c98d3a', 'metal'), B(-7.5, -3.4, -14.5, 15, 0.6, 9, '#8a5a24', 'metal'),
        ...both(s => [-15.5, -6.2].map(z => B(at2(s, 6.5, 1.5), -18.6, z, 1.5, 13.2, 1.5, '#e3b23c', 'metal'))), B(-7, -18.6, -5.4, 14, 13.2, 0.8, '#1c5666', 'plain'),
        // Sand with pebbles, a rock, coral and a little chest.
        B(-7, -18.8, -14.2, 14, 1.8, 8.8, '#e8d49a', 'snow'), B(3.4, -17, -13.4, 3, 2, 2.6, '#7d8a98', 'stone'), B(4.2, -15, -12.8, 1.6, 1, 1.6, '#93a0ae', 'stone'), B(-6.2, -17, -13.4, 1, 3.4, 1, '#ff6f9a', 'soft'), B(-5.2, -15.6, -13.4, 1.4, 1, 1, '#ff6f9a', 'soft'), B(-6.2, -13.8, -13.4, 1, 1, 1, '#ffb0c8', 'soft'), B(-3.6, -17, -8.6, 3.4, 1.6, 2.2, '#8a5a24', 'bark'), B(-3.6, -15.4, -8.6, 3.4, 1, 2.2, '#a87234', 'bark'), B(-2.3, -15.8, -8.9, 0.8, 1, 0.5, '#ffd23a', 'metal'),
        // The light in the lid.
        B(-5, -5.8, -12, 10, 0.6, 4, '#eafcff', 'glow')]),
        ...[[5.2, -8.4, 7, '#3fae5a'], [3.6, -7.4, 5, '#58c874'], [-5.6, -8, 6, '#3fae5a']].map(([x, z, h, c], i) => P([B(-0.5, 0, -0.5, 1, h, 1, c, 'soft'), B(0.3, h * 0.4, -0.4, 1, 1, 0.8, c, 'soft'), B(-1.2, h * 0.65, -0.4, 1, 1, 0.8, c, 'soft')], { pivot: [x, -17, z], anim: [swing('z', 0.14, 1.4, i * 1.7)] })),
        // The fish goes round and round, tail first to last.
        P([], { pivot: [0, -11, -9.9], anim: [spin(-0.8), bob(0.9, 1.3)], kids: [P([B(-0.9, -1.5, -2.5, 1.8, 3, 5, '#ff7f1f', 'plain', { ...FISH, t: ['d', 'o'], f: ['yy', 'yo', 'oo'] }), B(-0.4, 1.5, -1.2, 0.8, 1.2, 2.6, '#ff9a3a', 'soft'), B(-0.3, -2.4, -0.6, 0.6, 1, 1.6, '#ff9a3a', 'soft'), ...both(s => [B(at2(s, 0.9, 0.7), -0.8, -0.4, 0.7, 0.8, 1.4, '#ffb347', 'soft')])], { pivot: [2.3, 0, 0], kids: [P([B(-0.3, -1.7, -2.2, 0.6, 3.4, 2.2, '#ffb347', 'soft')], { pivot: [0, 0, -2.3], anim: [swing('y', 0.5, 7)] })] })] }),
        P([], { pivot: [0, -14.4, -10], anim: [spin(1.2, 'y'), bob(0.6, 1.9)], kids: [P([B(-0.5, -0.7, -1.3, 1, 1.4, 2.4, '#5a8cff', 'soft'), B(-0.2, -0.8, -2.2, 0.4, 1.6, 1, '#ffe04a', 'soft')], { pivot: [-2.6, 0, 0] })] }),
        ...[[4.6, 0], [4.9, 2.1], [4.3, 4.2]].map(([x, ph], i) => P([B(-0.4, -0.4, -0.4, 0.8, 0.8, 0.8, '#eafcff', 'glow')], { pivot: [x, -10.5 + i, -12], anim: [bob(2.6, 1.1, ph)] })),
        P([B(-7.1, -18.6, -14.9, 14.2, 13.2, 9.4, '#6fcff0', 'glass')], { alpha: 0.3 })], [
        // Upstairs lives a yellow one, with its own plant.
        P([B(-6, -1.6, -19.4, 12, 0.8, 6.4, '#c98d3a', 'metal'), B(-6, 2.8, -19.4, 12, 0.7, 6.4, '#c98d3a', 'metal'), ...both(s => [-19.4, -14].map(z => B(at2(s, 5, 1), -0.8, z, 1, 3.6, 1, '#e3b23c', 'metal'))), B(-5, -0.9, -18.6, 10, 0.8, 5, '#e8d49a', 'snow'), B(3, -0.4, -17, 0.8, 2.6, 0.8, '#3fae5a', 'soft'), B(2.4, 0.8, -16.8, 0.8, 0.8, 0.8, '#58c874', 'soft')]),
        P([], { pivot: [0, 1, -16.2], anim: [{ t: 'swing', axis: 'y', amp: 0.7, speed: 1.1, phase: 0 }], kids: [P([B(-1.6, -0.9, -0.5, 3, 1.8, 1, '#ffd83a', 'soft'), B(1.4, -0.8, -0.3, 1, 1.6, 0.6, '#ffb21e', 'soft'), B(-1.2, 0.1, -0.7, 0.6, 0.6, 1.4, '#15120f', 'plain')], { pivot: [-1, 0, 0] })] }),
        P([B(-5.4, -0.9, -18.9, 10.8, 3.8, 5.4, '#6fcff0', 'glass')], { alpha: 0.3 }),
      ]),
      particles: [{ type: 'bubble_pop', rate: 1.5, pts: [[1, -0.6, -5], [-1, -0.6, -5]] }],
    },
    {
      id: 'creeper_pack', name: 'Creeper Backpack', desc: 'Please stand one block away from my homework.', ...worn,
      parts: pack(straps('#3a5c33', '#243d20', '#7d8a98'), [P([
        B(-8, -21, -13, 16, 18, 8.4, '#4f9a45', 'plain', { pal: { g: '#57a84c', l: '#7cc96a', d: '#3f8238', p: '#9adf88', k: '#0f1a0d', j: '#1e2f1a' }, k: CREEP, s: grid(8, 18, (x, y) => { const n = (x * 7 + y * 13 + (x >> 1) * (y >> 1) * 5) % 9; return n < 2 ? 'l' : n < 4 ? 'd' : n === 5 ? 'p' : 'g'; }), t: grid(16, 8, (x, y) => (y === 4 ? (x % 2 ? 'z' : 'k') : (x * 5 + y * 11) % 9 < 3 ? 'd' : 'g')) }),
        // The zip over the top with its puller, side pockets, a handle and a pocket for the bottle.
        B(-6, -3.1, -9.4, 12, 0.4, 1.4, '#c9d3de', 'metal'), B(-2, -3.1, -6.6, 4, 0.4, 1, '#243d20', 'cloth'), B(-3, -3.2, -12.6, 6, 0.8, 1, '#3f8238', 'cloth'),
        B(4, -5.8, -15.4, 2.6, 6, 2.6, '#e0342c', 'plain', { pal: { r: '#e0342c', w: '#f3ece4', k: '#1a1512' }, s: ['rrr', 'rrr', 'www', 'wkw', 'rrr', 'rrr'], f: ['r'], k: ['r', 'r', 'w', 'w', 'r', 'r'] })],
        { kids: [P([B(-0.4, -3, -0.3, 0.8, 3, 0.6, '#eef5fa', 'metal'), B(-0.8, -4.2, -0.5, 1.6, 1.4, 1, '#ffd23a', 'metal')], { pivot: [-5.6, -3.2, -13.2], anim: [swing('z', 0.3, 2.4)] }), P([B(-0.3, 0, -0.3, 0.6, 1.6, 0.6, '#d8d0c0', 'cloth')], { pivot: [5.3, 0.2, -14.1], rot: [0.2, 0, -0.2], kids: [P([B(-0.6, -0.2, -0.6, 1.2, 1.2, 1.2, '#ffb21e', 'glow')], { pivot: [0, 1.6, 0], anim: [{ t: 'pulse', amp: 0.3, speed: 9 }] })] })] })], [
        P(roll(-7.6, 10.8, -1.2, -17.6, 4.2, '#c0342c', '#8c2220', '#243d20')),
      ]),
      particles: [{ type: 'smoke', rate: 1.5, pts: [[2.4, 2.4, -6.2]] }],
    },
    {
      id: 'furnace_pack', name: 'Furnace Backpack', desc: 'Smelts eight items per coal and one jacket.', ...worn,
      parts: pack(straps('#5a3a22', '#3b2412', '#8a8f9a'), [P([
        B(-7.8, -21.5, -14, 15.6, 17.5, 9.4, '#7d7d80', 'plain', { pal: { c: '#85858a', l: '#a5a5aa', d: '#6c6c71', m: '#4a4a4f' }, k: BRICKS, s: BRICKS.map(r => r.slice(0, 9)), t: BRICKS.slice(0, 9) }),
        B(-8.1, -6.3, -15.8, 16.2, 2.4, 11.2, '#5c5c61', 'metal'), B(-7.6, -21.6, -14.4, 15.2, 1.6, 9.8, '#5c5c61', 'metal'),
        // The mouth: a frame, the coals and the fire behind three bars.
        B(-5, -20, -14.6, 10, 7, 1, '#2a2a2e', 'metal'), B(-4, -19.4, -14.9, 8, 1.6, 0.8, '#ff6a14', 'lava'), B(-4, -17.8, -14.8, 8, 4, 0.6, '#ff9a1f', 'glow', { pal: { y: '#fff0a0', o: '#ff9a1f', r: '#e0461a', k: '#2a1410' }, k: ['kkykkokk', 'koyokkok', 'ooyyoroo', 'oyyyyooy'], f: null, l: null, r: null, t: null, b: null }), ...[-3, -0.5, 2].map(x => B(x, -19.6, -15.5, 1, 6.2, 0.8, '#4a4a4f', 'metal')), B(-4.6, -13.4, -15.6, 9.2, 1, 1.4, '#6c6c71', 'metal'),
        // A gauge, a valve and the chimney.
        B(-5.6, -11.4, -14.8, 4, 4, 1, '#e3b23c', 'metal', { pal: { g: '#e3b23c', w: '#f6f2e6', r: '#e0342c', k: '#2a2a2e' }, k: ['gggg', 'gwrg', 'gkwg', 'gggg'] }), B(2, -10.6, -15, 3.4, 3.4, 0.8, '#c0402a', 'metal', { pal: { r: '#c0402a', d: '#8c2620', '.': '' }, k: ['rrr', 'r.r', 'rrr'] }), B(3.2, -9.4, -15.4, 1, 1, 1.4, '#e3b23c', 'metal')]),
        P([B(-1.6, 0, -1.6, 3.2, 5.6, 3.2, '#4a4a4f', 'metal'), B(-2, 5, -2, 4, 1.6, 4, '#5c5c61', 'metal'), B(-2, 0, -2, 4, 1, 4, '#5c5c61', 'metal'), B(-1, 6, -1, 2, 0.8, 2, '#ff6a14', 'lava')], { pivot: [4.7, -4.6, -14.8] }),
        P([B(-2, -4, -1.6, 4, 4, 3.2, '#8a8f9a', 'metal'), B(-1.6, -0.4, -1.2, 3.2, 1.2, 2.4, '#1f1d24', 'stone'), B(-2, 0, -0.2, 0.5, 2, 0.4, '#5c5c61', 'metal'), B(1.5, 0, -0.2, 0.5, 2, 0.4, '#5c5c61', 'metal'), B(-2, 2, -0.2, 4, 0.5, 0.4, '#5c5c61', 'metal')], { pivot: [0.5, 0, -14.4], rot: [0, 0.2, 0] })], [
        // A crate of coal between the two.
        P([B(-7.4, -1.6, -19.2, 3.6, 3.4, 5.6, '#7a5230', 'bark'), B(-7, 1.4, -18.8, 2.8, 1, 4.8, '#1f1d24', 'stone'), B(-6.6, 2.2, -17.6, 1.4, 0.8, 1.6, '#2b2932', 'stone')]),
      ]),
      particles: [{ type: 'smoke', rate: 6, pts: [[2.3, 2.2, -6.4]] }, { type: 'flame', rate: 1, pts: [[0, -8, -8], [1.5, -8, -8]] }],
    },
    {
      id: 'terrarium_pack', name: 'Garden Backpack', desc: 'A whole biome, and it fits under a plane seat.', ...worn,
      parts: pack(straps('#7a5230', '#52351c', '#e3b23c'), [P([
        B(-8, -22, -15, 16, 4, 10.4, '#8a5f38', 'bark'), B(-8.1, -18.6, -15.4, 16.2, 1.2, 10.8, '#a87848', 'bark'), B(-7.6, -18, -14.4, 15.2, 1.6, 9.4, '#6b4a2c', 'fur'), B(-7.6, -16.6, -14.4, 15.2, 1, 9.4, '#6fb24a', 'fur'),
        ...both(s => [-15, -6.2].map(z => B(at2(s, 6.8, 1.2), -17.4, z, 1.2, 13.4, 1.2, '#e3b23c', 'metal'))), B(-8.1, -4.4, -15, 16.2, 1.2, 10.2, '#e3b23c', 'metal'), B(-5.4, -3.2, -13, 10.8, 0.5, 6.4, '#e3b23c', 'metal'),
        // Pond, stepping stones, flowers.
        B(-6.6, -15.8, -13.6, 5, 0.3, 4, '#4aa8f0', 'glow'), B(-1, -15.7, -13, 1.4, 0.5, 1.4, '#a5a5aa', 'stone'), B(1, -15.7, -13.6, 1.4, 0.5, 1.4, '#a5a5aa', 'stone'),
        ...[[5.6, -13.4, '#ff5a5a'], [3.6, -13.8, '#ffe04a'], [6, -10, '#b48aff'], [-6.4, -8, '#ff9ad0']].flatMap(([x, z, c]) => [B(x - 0.2, -15.6, z - 0.2, 0.4, 1.6, 0.4, '#3f8238', 'plain'), B(x - 0.6, -14.2, z - 0.6, 1.2, 1, 1.2, c, 'soft')]),
        // The tree.
        B(1, -15.6, -9.6, 1.8, 5, 1.8, '#5c4030', 'bark'), B(-0.4, -12, -9.2, 1.6, 1, 1, '#5c4030', 'bark')]),
        P([B(-4, 0, -2.8, 7.4, 2.6, 5.8, '#ffb0d2', 'blossom'), B(-2.8, 2.4, -2.2, 5.4, 1.8, 4.4, '#ffc4de', 'blossom'), B(-4.6, -0.8, -1.8, 2.2, 1.6, 2.6, '#f79cc4', 'blossom')], { pivot: [2, -10.8, -9.4], anim: [swing('z', 0.04, 1.3)] }),
        // A bee on its rounds.
        P([], { pivot: [-2.6, -9.4, -10], anim: [spin(1.5), bob(0.8, 2.4)], kids: [P([B(-0.8, -0.8, -1.2, 1.6, 1.6, 2.4, '#ffcf3a', 'plain', { pal: { y: '#ffcf3a', k: '#2a1c10' }, s: ['yk', 'yk'], t: ['yy', 'kk'] }), ...both(s => [B(at2(s, 0.4, 1.4), 0.8, -0.6, 1.4, 0.3, 1, '#f2fbff', 'snow')])], { pivot: [2.6, 0, 0] })] }),
        P([B(-7.2, -16, -14.6, 14.4, 11.6, 9.2, '#cfeefc', 'glass')], { alpha: 0.24 })], [
        // A flower box on the roof.
        P([B(-6.8, -1.4, -19, 13.6, 2.2, 5.6, '#8a5f38', 'bark'), B(-7.1, 0.4, -19.3, 14.2, 0.8, 6.2, '#a87848', 'bark'), B(-6.2, 0.8, -18.6, 12.4, 0.8, 4.8, '#6fb24a', 'fur'),
          ...[[-5, -18, '#ff5a5a', 1.4], [-2.8, -16, '#ffe04a', 1], [-0.6, -18.2, '#b48aff', 1.5], [1.6, -15.8, '#ff9ad0', 1.1], [3.8, -17.8, '#ffffff', 1.4], [5, -15.4, '#ffa53a', 0.9]].flatMap(([x, z, c, l]) => [B(x - 0.2, 1.4, z - 0.2, 0.4, l, 0.4, '#3f8238', 'plain'), B(x - 0.7, 1 + l, z - 0.7, 1.4, 1, 1.4, c, 'soft')]), ...both(s => [B(at2(s, 5.4, 1.4), -2.6, -19.6, 1.4, 3, 0.7, '#58a83e', 'fur'), B(at2(s, 3.4, 1), -1, -19.6, 1, 1.6, 0.7, '#6fb24a', 'fur')])]),
      ]),
      particles: [{ type: 'cherry_leaves', rate: 1, pts: [[1, -2, -6]] }],
    },
    {
      id: 'honey_pack', name: 'Honey Backpack', desc: 'Sticky straps, happy bees, no refunds.', ...worn,
      parts: pack(straps('#c98d2f', '#8f5f1a', '#fff0c0'), [P([
        B(-8, -21, -14, 16, 16, 9.4, '#dca04a', 'plain', { pal: { c: '#dca04a', l: '#f0bd6c', d: '#a86f28' }, k: HIVE, s: HIVE.map(r => r.slice(0, 9)), t: HIVE.map(r => r.slice(0, 16)).slice(0, 9) }),
        B(-8.1, -5, -14.8, 16.2, 2, 10.2, '#b87c30', 'bark'), B(-7, -3, -13.4, 14, 0.3, 8, '#cf9340', 'bark'), B(-7.6, -21.8, -14.6, 15.2, 1.4, 10, '#b87c30', 'bark'),
        // The door, and honey running down over the front.
        B(-3, -18.4, -14.6, 6, 4, 1, '#3a2412', 'plain', { pal: { k: '#2a180a', h: '#ffb21e', b: '#8f5f1a' }, k: ['bbbbbb', 'bkkkkb', 'bkkkkb', 'bhhhhb'] }), B(-3.4, -19.4, -15.8, 6.8, 1, 2, '#b87c30', 'bark'),
        B(-8, -13, -14.5, 16, 8, 0.6, '#ffb21e', 'glow', { pal: { c: '#ffa51e', h: '#ffe07a', d: '#e07f0c' }, k: DRIP, f: null, l: null, r: null, t: null, b: null })]),
        ...[[2.4, 2, 0, 9.6], [-1.6, -3, 2.4, 8.4]].map(([sp, h, ph, rad], i) => P([], { pivot: [0, -10 + h, -10], anim: [{ t: 'swing', axis: 'y', amp: 0.42, speed: sp * 0.5, phase: ph }, bob(1, 2.7, ph)], kids: [P([B(-1.2, -1, -1.7, 2.4, 2, 3.4, '#ffcf3a', 'plain', { pal: { y: '#ffcf3a', k: '#2a1c10', w: '#ffffff' }, s: ['yky', 'yky'], t: ['yy', 'kk', 'yy'], k: ['yy', 'kk'] }), ...both(s => [B(at2(s, 0.8, 0.8), -0.2, 1.2, 0.8, 0.8, 0.7, '#1a120a', 'plain')])], { pivot: [i ? -3 : 3, 0, -rad], rot: [0, Math.PI / 2, 0], kids: both(s => [P([B(at2(s, 0, 2.2), 0, -0.7, 2.2, 0.3, 1.5, '#f2fbff', 'snow')], { pivot: [s * 0.6, 1, 0], anim: [swing('z', 0.6, 30)] })]) })] }))], [
        // Two jars, one for each bee.
        ...both(s => [P([B(-2.4, 0, -2.4, 4.8, 3.4, 4.8, '#ffb21e', 'glow'), B(-2, 3.2, -2, 4, 0.6, 4, '#c0342c', 'cloth'), B(-2.6, 2.6, -2.6, 5.2, 0.7, 5.2, '#c0342c', 'cloth'), B(-1.4, 0.8, -2.7, 2.8, 1.4, 0.5, '#fff3d6', 'plain')], { pivot: [s * 3.5, -1.6, -16.8], rot: [0, s * 0.12, 0] })]),
      ]),
      particles: [{ type: 'honey', rate: 1.2, pts: [[0, -7, -7.6], [-2, -5, -7.6], [3, -6, -7.6]] }],
    },
    {
      id: 'ender_pack', name: 'Ender Backpack', desc: 'Same stuff in every one of them. Mostly dirt.', ...worn,
      parts: pack(straps('#1f3a3a', '#122424', '#4fe0b8'), [P([
        B(-8, -21, -14, 16, 11, 9.4, '#22313a', 'obsidian'), ...both(s => [B(at2(s, 6.7, 1.4), -21.3, -14.4, 1.4, 11.4, 1.4, '#3a5560', 'metal'), B(at2(s, 6.7, 1.4), -21.3, -5.9, 1.4, 11.4, 1.2, '#3a5560', 'metal')]), B(-7, -21.3, -14.3, 14, 1.4, 1, '#3a5560', 'metal'),
        // Glyphs on the sides of the front, and the light that shows while the lid is up.
        B(-6, -18.6, -14.2, 12, 6, 0.6, '#4fe0b8', 'glow', { pal: { g: '#4fe0b8', d: '#2f9a86' }, k: ['g.g......g.g', '.d........d.', 'gg.g....g.gg', '..d......d..', 'g.gg....gg.g', '.g........g.'], f: null, l: null, r: null, t: null, b: null }), B(-7, -10.6, -13.4, 14, 0.8, 8.2, '#7dffd9', 'glow')]),
        P([B(-8, 0.0, -13.3, 16, 6.0, 13.3, '#22313a', 'obsidian'), B(-8.1, -0.4, -13.8, 16.2, 1.4, 1.4, '#3a5560', 'metal'), B(-8.1, 5.0, -13.8, 16.2, 1.4, 1.4, '#3a5560', 'metal'), ...both(s => [B(at2(s, 6.7, 1.4), 0.0, -13.9, 1.4, 6.2, 1.7, '#3a5560', 'metal')]), B(-2.5, -2.9, -15.1, 5, 6.0, 1.9, '#2f8f7a', 'plain', EYE())], { pivot: [0, -9.8, -6], anim: [swing('x', 0.09, 1.4)], rot: [0.12, 0, 0] })]),
      particles: [{ type: 'portal', rate: 8, pts: [[4, -5, -7], [-4, -5, -7], [0, -4, -7.5]] }],
    },
  );
  }


  // A four-legged animal: legs, body and a head that looks round.
  const beast = (o) => P([
    B(-o.w / 2, o.leg, -o.len / 2, o.w, o.h, o.len, o.c, o.m || 'fur', o.coat || null),
    ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([s, f]) => { const t = o.lw || 1.6, x = at2(s, o.w / 2 - t, t), z = f > 0 ? o.len / 2 - t - 0.2 : -o.len / 2 + 0.2; return [B(x, 0.8, z, t, o.leg, t, o.lc || o.c, o.m || 'fur'), B(x - 0.05, 0, z - 0.05, t + 0.1, 0.9, t + 0.2, o.hoof || o.lc || o.c, 'plain')]; }),
    ...(o.more || []),
  ], { kids: [P(o.head, { pivot: [0, o.leg + o.h * (o.hy == null ? 0.7 : o.hy), o.len / 2 - (o.hz || 0.6)], anim: [swing('y', 0.22, 0.9), swing('z', 0.07, 1.6)], kids: o.headKids || [] }), ...(o.kids || [])] });
  const E2 = { k: '#1a1512', w: '#ffffff' };
  const wag = (boxes, pivot, rot, amp, speed) => P(boxes, { pivot, rot, anim: [swing('y', amp || 0.4, speed || 5)] });
  PETS.push(
    {
      id: 'piglet', name: 'Piglet', desc: 'Follows anyone with a carrot. You have no carrot.', mount: 'ground', scale: 0.9,
      parts: [beast({ w: 5, h: 4.4, len: 7, leg: 1.8, c: '#f2a5ae', m: 'soft', hoof: '#b0656e', head: [
        B(-2.7, -1.6, 0, 5.4, 4.8, 4.2, '#f5afb7', 'soft', face(E2, ['-----', 'kw-wk', '-----', '-----'])), B(-1.4, -1.2, 4.2, 2.8, 1.9, 1, '#e8848f', 'soft', face({ d: '#9a4550' }, ['---', 'd-d'])),
        ...both(s => [B(at2(s, 1.3, 1.6), 2.8, 1.4, 1.6, 1.5, 0.8, '#e8848f', 'soft')])], kids: [wag([B(-0.4, 0, -1.6, 0.8, 0.8, 1.6, '#e8848f', 'soft'), B(-0.4, 0.6, -1.6, 0.8, 1.2, 0.8, '#e8848f', 'soft')], [0, 4.6, -3.4], [0, 0, 0], 0.6, 8)] })],
    },
    {
      id: 'calf', name: 'Calf', desc: 'Moos at doors until somebody opens them.', mount: 'ground', scale: 0.88,
      parts: [beast({ w: 5, h: 4.4, len: 7.4, leg: 2.6, c: '#f3efe8', m: 'soft', hoof: '#4a3a34', coat: { pal: { b: '#5a3b2a' }, s: ['bb----bb', 'bbb---b-', '-b--bb--', '----bb--'], t: ['--bbb', '-bbbb', '-bbb-', '-----', '---b-', 'b-bb-', 'bb---'], k: ['--bb-', '--bbb', '-----', '-----'] }, head: [
        B(-2.5, -1.4, 0, 5, 5, 4.2, '#5a3b2a', 'soft', face(E2, ['--www', '--ww-', 'kw-wk', '-www-', '-www-'].map(r => r))), B(-1.7, -1.6, 4, 3.4, 2.2, 1.2, '#f0b8a8', 'soft', face({ d: '#8a4a44' }, ['d-d', '---'])),
        ...both(s => [B(at2(s, 2.4, 1.8), 1.8, 1, 1.8, 1.2, 0.8, '#5a3b2a', 'soft'), B(at2(s, 1.2, 0.8), 3.5, 1.2, 0.8, 1, 0.8, '#e9dcc4', 'horn')])], kids: [wag([B(-0.4, -3.4, -0.6, 0.8, 3.6, 0.8, '#f3efe8', 'soft'), B(-0.6, -4.4, -0.8, 1.2, 1.4, 1.2, '#5a3b2a', 'fur')], [0, 6.4, -3.6], [0.2, 0, 0], 0.3, 3)] })],
    },
    {
      // A baby one: more head than body, drawn at twice the detail.
      id: 'lamb', name: 'Lamb', desc: 'Softer than wool. Is wool.', mount: 'ground', scale: 0.44, hop: { speed: 2.6, h: 1.8 },
      parts: (() => {
        const W = { w: '#fffaf3', s: '#f1e7dd', h: '#ffffff', c: '#fde3d3', p: '#ff9fae', k: '#2a1a1c', g: '#ffffff', n: '#7a4a3c' };
        // Little curls, every second row moved over.
        const curl = (w, h) => grid(w, h, (x, y) => { const a = (x + (Math.floor(y / 3) % 2) * 2) % 4, b = y % 3; return (b === 2 && (a === 1 || a === 2)) || (b === 1 && a === 0) ? 's' : b === 0 && a === 1 ? 'h' : 'w'; });
        const wool = (x, y, z, w, h, d) => { const n = Math.ceil(w), m = Math.ceil(h), e = Math.ceil(d); return B(x, y, z, w, h, d, W.w, 'plain', { pal: W, f: curl(n, m), k: curl(n, m), s: curl(e, m), t: curl(n, e), b: ['s'] }); };
        const cheek = ['wwwwwww', 'wwwwwww', 'wwwwwcc', 'wwwwccc', 'wwwcccc', 'wwwcccc', 'wwwcccp', 'wwwwccc', 'wwwwccc'];
        return [P([
          wool(-5, 3.6, -6, 10, 8, 10.6), wool(-5.8, 4.8, -4.8, 11.6, 5.4, 8.2), wool(-3.8, 4.6, -6.9, 7.6, 5.8, 12.6), wool(-4, 11, -4.8, 8, 1.2, 7.6), wool(-3.6, 2.8, -4.6, 7.2, 1, 7.8),
          ...[[1, 1.6], [1, -5], [-1, 1.6], [-1, -5]].flatMap(([s, z]) => [B(at2(s, 1.3, 3), 1, z, 3, 3, 3, W.c, 'plain', { pal: W, s: ['c'], f: ['c'], k: ['c'] }), B(at2(s, 1.2, 3.2), 0, z - 0.1, 3.2, 1.2, 3.2, '#8f6555', 'plain')]),
        ], { kids: [
          P([
            B(-5, -1, -1, 10, 9, 7, W.c, 'plain', { pal: W, f: ['wwwwwwwwww', 'wwcwwwwcww', 'cccccccccc', 'cgkccccgkc', 'ckkcccckkc', 'cknccccknc', 'ppccccccpp', 'cccccccccc', 'cccccccccc'], k: curl(10, 9), ...sides(cheek), t: ['w'] }),
            // Muzzle: a pink nose and a small smile.
            B(-2, -0.7, 5.6, 4, 3, 1.5, '#fff1e8', 'plain', { pal: { m: '#fff1e8', p: '#f5798d', x: '#e0a09c' }, f: ['mmmm', 'mxxm', 'mmmm'] }), B(-1, 1.3, 6.7, 2, 1.1, 0.7, '#f5798d', 'plain', { pal: { p: '#f5798d' }, s: ['p'], f: ['p'], t: ['p'], b: ['p'] }),
            wool(-5.5, 6.6, -1.7, 11, 2.6, 7.2), wool(-4, 9, -0.9, 8, 1.4, 5.4), wool(-1.8, 7, 5.1, 3.6, 2.6, 1.2), wool(-3.8, 8, 4.4, 2.6, 1.8, 1.6), wool(-0.2, 8.6, 4.2, 2.6, 1.4, 1.4), wool(-1.2, 10.2, 0.8, 2.6, 1.1, 2.4),
            // A ribbon with a bell.
            B(-3.4, -2, 0.4, 6.8, 1.2, 5, '#ff6f8e', 'plain'), B(-1.1, -3.7, 4.2, 2.2, 2.2, 2.2, '#ffd23a', 'plain', { pal: { y: '#ffd23a', h: '#fff2a8', d: '#a8761a' }, f: ['hy', 'yd'] }),
            // And a daisy behind one ear.
            ...[[0, 1.1], [0, -1.1], [1.1, 0], [-1.1, 0]].map(([x, y]) => B(3.3 + x, 7 + y, 5.6, 1.2, 1.2, 0.6, '#ffc2d6', 'plain')), B(3.3, 7, 5.7, 1.2, 1.2, 0.8, '#ffc93a', 'plain'),
          ], { pivot: [0, 10.4, 3.2], anim: [swing('z', 0.11, 1.3), swing('y', 0.16, 0.7)], kids: both(s => [
            P([B(at2(s, 0, 4.6), -1.7, -0.6, 4.6, 2.8, 1.2, W.c, 'plain', { pal: W, f: s > 0 ? ['ccccc', 'cpppc', 'ccccc'] : ['ccccc', 'cpppc', 'ccccc'], k: ['c'], t: ['c'], b: ['c'], s: ['c'] }), B(at2(s, 4.4, 1), -1.2, -0.5, 1, 1.8, 1, W.c, 'plain', { pal: W, s: ['c'], f: ['c'], k: ['c'], t: ['c'], b: ['c'] })], { pivot: [s * 4.8, 5.4, 1.6], rot: [0, -s * 0.25, -s * 0.5], anim: [swing('z', 0.16, 5.2, s > 0 ? 0 : Math.PI)] }),
          ]) }),
          P([wool(-1.5, -2.2, -2.2, 3, 3.6, 2.6), wool(-1, -3, -1.9, 2, 1, 1.8)], { pivot: [0, 9.6, -6.8], rot: [0.3, 0, 0], anim: [swing('y', 0.55, 10)] }),
        ] })];
      })(),
      particles: [{ type: 'heart', rate: 0.35, pts: [[0, 11, 1]] }],
    },
    {
      id: 'bunny', name: 'Bunny', desc: 'Ate your carrots. Regrets nothing.', mount: 'ground', scale: 0.85, hop: { speed: 3.2, h: 3 },
      parts: [P([
        B(-2.2, 0.6, -3, 4.4, 4.2, 5.2, '#c9a27a', 'fur'), B(-1.4, 0.7, 1.6, 2.8, 3, 1, '#f3e6d4', 'fur'), B(-1, 1.6, -4.2, 2, 2, 1.6, '#ffffff', 'snow'),
        ...both(s => [B(at2(s, 1.2, 1.5), 0, -2, 1.5, 1.4, 4, '#b78e66', 'fur'), B(at2(s, 0.4, 1.2), 0, 1.6, 1.2, 1.8, 1.2, '#f3e6d4', 'fur')]),
      ], { kids: [P([B(-2.2, -0.6, -1, 4.4, 4, 4, '#d1ab84', 'fur', face({ ...E2, p: '#ef8fa0', c: '#f3e6d4' }, ['----', 'kwwk', 'cppc', 'cccc'].map((r, i) => i === 1 ? 'k--k' : r)))], { pivot: [0, 4.4, 1.6], anim: [swing('z', 0.08, 1.7)], kids: [1, -1].map(s => P([B(-0.8, 0, -0.4, 1.6, 4.6, 0.9, '#c9a27a', 'fur', { pal: { p: '#f0b0b8' }, f: ['--', 'p-', 'p-', 'p-'] })], { pivot: [s * 1.2, 3.2, 0.2], rot: [-0.2, 0, -s * 0.18], anim: [swing('x', 0.14, 4, s)] })) })] })],
    },
    {
      id: 'tortoise', name: 'Tortoise', desc: 'Will arrive shortly. Has been arriving since Tuesday.', mount: 'ground', scale: 0.95,
      parts: [P([
        B(-3.4, 1, -3.8, 6.8, 1.2, 7.6, '#d9c88a', 'soft'), B(-3.2, 2, -3.6, 6.4, 1.8, 7.2, '#6b7a34', 'scale', { pal: { a: '#6b7a34', b: '#94a34c', d: '#475222' }, s: ['dabbdab', 'abbdabb'], t: grid(6, 7, (x, y) => (x % 3 === 2 || y % 3 === 2) ? 'd' : 'ab'[(x + y) % 2]) }), B(-2.2, 3.8, -2.4, 4.4, 1.4, 4.8, '#7d8c3e', 'scale'),
        ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([s, f]) => B(at2(s, 2, 1.8), 0, f > 0 ? 1.8 : -3.6, 1.8, 1.8, 1.8, '#8a9a5a', 'soft')),
      ], { kids: [P([B(-1.4, -1, -0.6, 2.8, 2.8, 3.4, '#9aaa66', 'soft', { pal: E2, f: ['---', 'k-k', '---'], ...sides(['---', '--k', '---']) })], { pivot: [0, 2.6, 3.8], anim: [swing('y', 0.3, 0.6), swing('x', 0.14, 0.9)] })] })],
    },
    {
      id: 'tree_frog', name: 'Tree Frog', desc: 'One lime green opinion, repeated all night.', mount: 'shoulder', scale: 0.85,
      parts: [P([B(-2.4, 0.4, -2.4, 4.8, 2.6, 5, '#5cc83c', 'soft'), B(-2.2, 0.2, -2.2, 4.4, 1, 5, '#f4f0c4', 'soft'), B(-2.5, 1.2, 2.3, 5, 0.5, 0.5, '#2f7a24', 'plain'),
        ...both(s => [B(at2(s, 1.8, 1.6), 0, -2.4, 1.6, 2, 2.8, '#48ac30', 'soft'), B(at2(s, 1.4, 1.8), 0, 1.6, 1.8, 0.6, 1.6, '#ff9a2e', 'plain'), B(at2(s, 0.7, 1.8), 2.6, 0.8, 1.8, 1.8, 1.8, '#6cd84a', 'soft', { pal: { r: '#ff4a2e', k: '#15120f' }, f: ['rr', 'kk'], s: ['rr', 'rk'] })]),
      ], { anim: [{ t: 'pulse', amp: 0.035, speed: 3.4 }] })],
    },
    {
      id: 'penguin', name: 'Penguin', desc: 'Overdressed for every occasion.', mount: 'ground', scale: 0.95,
      parts: [P([
        B(-2.4, 0.6, -2, 4.8, 5.4, 4.2, '#23262f', 'soft', { pal: { w: '#f7f9fb' }, f: ['-www-', 'wwwww', 'wwwww', 'wwwww', '-www-'] }), ...both(s => [B(at2(s, 0.4, 1.7), 0, -0.4, 1.7, 0.7, 3.2, '#ff9a1e', 'plain')]), B(-0.8, 0.6, -2.8, 1.6, 1, 1, '#23262f', 'soft'),
      ], { anim: [swing('z', 0.09, 3)], kids: [
        P([B(-2.2, 0, -2, 4.4, 3.8, 4, '#23262f', 'soft', { pal: { w: '#f7f9fb', k: '#1a1512', y: '#ffd24a' }, f: ['----', 'w--w', 'kwwk', 'wwww'], ...sides(['----', '--yy', '--y-', '----']) }), B(-0.8, 0.8, 2, 1.6, 1, 1.4, '#ff9a1e', 'plain')], { pivot: [0, 6, 0], anim: [swing('y', 0.3, 1)] }),
        P([B(-2.3, -0.6, -2.1, 4.6, 1.2, 4.4, '#d8302a', 'cloth'), B(0.6, -3, 2.1, 1.4, 3, 0.6, '#e8453c', 'cloth')], { pivot: [0, 6.1, 0] }),
        ...[1, -1].map(s => P([B(at2(s, 0, 0.8), -4, -1.2, 0.8, 4.2, 2.4, '#2d313c', 'soft')], { pivot: [s * 2.4, 5.4, 0], rot: [0, 0, s * 0.3], anim: [swing('z', 0.22, 6, s > 0 ? 0 : Math.PI)] }))] })],
    },
    {
      id: 'hedgehog', name: 'Hedgehog', desc: 'Please admire from one block away.', mount: 'ground', scale: 0.95,
      parts: [P([B(-2.6, 0.8, -3.4, 5.2, 4, 6, '#6b4c34', 'bark'), B(-2, 0.6, 1.8, 4, 3, 2.4, '#e8cfa8', 'soft', { pal: E2, f: ['----', 'k--k', '----'] }), B(-0.7, 0.9, 4.2, 1.4, 1.2, 1.4, '#d9b888', 'soft'), B(-0.4, 1.6, 5.4, 0.8, 0.8, 0.6, '#1a1512', 'plain'),
        ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([s, f]) => B(at2(s, 1, 1.2), 0, f > 0 ? 1.4 : -2.6, 1.2, 1, 1.2, '#d9b888', 'soft')),
        ...grid(5, 6, () => 'x').flatMap((r, z) => r.split('').map((_, x) => B(-2.3 + x + (z % 2) * 0.3, 4.6, -3.3 + z, 0.5, x === 0 || x === 4 ? 0.9 : 1.5, 0.5, (x + z) % 2 ? '#e3cba2' : '#4a3322', 'plain'))).filter((_, i) => i % 2 === 0),
        ...both(s => [B(at2(s, 1.3, 1), 3.4, 2, 1, 1.2, 0.7, '#b08a5e', 'soft')])], { anim: [swing('y', 0.12, 1.2)] })],
    },
    {
      id: 'duckling', name: 'Duckling', desc: 'Imprinted on you. There is no undo.', mount: 'ground', scale: 0.9,
      parts: [P([B(-2.2, 1.4, -2.8, 4.4, 3.4, 5.4, '#ffe06a', 'fur'), B(-1, 3.4, -4, 2, 1.4, 1.6, '#f5cc48', 'fur'), ...both(s => [B(at2(s, 0.5, 0.7), 0.4, -0.4, 0.7, 1.2, 0.7, '#ff9a1e', 'plain'), B(at2(s, 0.2, 1.4), 0, -0.4, 1.4, 0.5, 1.8, '#ff9a1e', 'plain'), B(at2(s, 2.1, 0.6), 2, -1.8, 0.6, 2, 3.4, '#f5cc48', 'fur')])], { anim: [swing('z', 0.1, 6)], kids: [
        P([B(-1.9, 0, -1.6, 3.8, 3.8, 3.6, '#ffe680', 'fur', { pal: E2, f: ['----', 'k--k', '----', '----'], ...sides(['----', '--k-', '----', '----']) }), B(-1.2, 0.8, 2, 2.4, 0.9, 1.5, '#ff9a1e', 'plain'), B(-0.3, 3.8, -0.4, 0.6, 1.2, 0.6, '#ffe680', 'fur')], { pivot: [0, 4.4, 2], anim: [swing('y', 0.35, 1.4)] })] })],
    },
    {
      id: 'red_panda', name: 'Red Panda', desc: 'Stands up to look scary. Fails adorably.', mount: 'ground', scale: 0.85,
      parts: [P([
        // Up on its back legs, arms in the air: rust back, dark belly and legs.
        B(-2.7, 0.6, -2.2, 5.4, 6, 4.4, '#b9532a', 'plain', { pal: { r: '#b9532a', d: '#3a2019', e: '#472820' }, f: ['rddddr', 'rdeddr', 'dddedd', 'dddddd', 'dedded', 'dddddd'] }),
        ...[1, -1].flatMap(s => [B(s > 0 ? 0.5 : -2.9, 0, -1.8, 2.4, 2.2, 3.4, '#3a2019', 'plain'), B(s > 0 ? 0.6 : -2.8, 0, 1.2, 2.2, 1.2, 1.6, '#2c1712', 'plain')]),
      ], { kids: [
        P([
          B(-4, 0, -2.6, 8, 6, 5.4, '#c8602f', 'plain', { pal: { r: '#c8602f', o: '#d8743c', w: '#fff3e2', t: '#9c3f1c', k: '#1c1110', g: '#ffffff' },
            f: ['rroooorr', 'rwwrrwwr', 'rgkrrgkr', 'wkkrrkkw', 'wttwwttw', 'wwtwwtww'], ...sides(['rrrrr', 'rrrrr', 'rrrrr', 'rrrrw', 'rrrww', 'rrrww']), t: ['rroooorr', 'rroooorr', 'rrroorrr', 'rrrrrrrr', 'rrrrrrrr'] }),
          B(-1.6, 0.2, 2.7, 3.2, 2.1, 1.3, '#fff3e2', 'plain'), B(-0.8, 1.5, 3.5, 1.6, 1, 0.8, '#1c1110', 'plain'),
          ...[1, -1].map(s => B(s > 0 ? 3.7 : -4.7, 0.3, -0.2, 1, 2.4, 2, '#fff3e2', 'plain')),
        ], { pivot: [0, 6.3, 0.2], anim: [swing('z', 0.12, 1.5), swing('y', 0.14, 0.8)], kids:
          [1, -1].map(s => P([B(-1.3, 0, -0.5, 2.6, 2.4, 1, '#fff3e2', 'plain', { pal: { w: '#fff3e2', t: '#9c3f1c' }, f: ['www', 'wtw', 'ttt'] }), B(-0.7, 2.3, -0.5, 1.4, 0.8, 1, '#fff3e2', 'plain')], { pivot: [s * 2.9, 5.5, -0.2], rot: [0, 0, -s * 0.3], anim: [swing('z', 0.08, 2.6, s)] })) }),
        // Arms up, paws open.
        ...[1, -1].map(s => P([B(-0.9, 0, -0.9, 1.8, 3.4, 1.8, '#3a2019', 'plain'), B(-1, 2.8, -1, 2, 1.6, 2, '#2c1712', 'plain', { pal: { d: '#2c1712', p: '#c98a7c' }, f: ['pp', 'dp'] })], { pivot: [s * 2.6, 4.4, 0.8], rot: [0.3, 0, -s * 1.05], anim: [swing('z', 0.18, 3, s > 0 ? 0 : Math.PI)] })),
        P([], { pivot: [0, 1.6, -1.6], rot: [0, -1.2, 0], kids: [TAIL(4, (i) => [B(-1.6, -1.5, -1.5, 3.2, 3.2, 1.6, i === 3 ? '#8c3a1a' : '#e09a5c', 'plain'), B(-1.65, -1.55, -3, 3.3, 3.3, 1.6, i === 3 ? '#4a2318' : '#a8451f', 'plain')], [0, 0, 0], 2.9, 0.16, 0.16)] }),
      ] })],
    },
    {
      id: 'raccoon', name: 'Raccoon', desc: 'It is not stealing if the chest was open.', mount: 'ground', scale: 0.85,
      parts: [P([
        // Sitting, with something round and shiny in its paws.
        B(-3, 0, -3, 6, 5.6, 5.2, '#868a93', 'plain', { pal: { g: '#868a93', h: '#969aa3', b: '#c9ccd2' }, f: ['gbbbbg', 'gbbbbg', 'hbbbbh', 'gbbbbg', 'gbbbbg', 'ggbbgg'], k: ['gghhgg', 'gghhgg', 'gghhgg', 'gghhgg', 'gghhgg', 'gggggg'] }),
        ...[1, -1].flatMap(s => [B(s > 0 ? 1.5 : -3.7, 0, -1.2, 2.2, 2.2, 3.4, '#7a7e87', 'plain'), B(s > 0 ? 1.4 : -3.4, 0, 1.8, 2, 1.2, 1.9, '#2b2c33', 'plain')]),
        B(-0.9, 2.3, 3.4, 1.8, 1.8, 0.7, '#ffd24a', 'metal'),
      ], { kids: [
        ...[1, -1].map(s => P([B(-0.7, -2.8, -0.7, 1.4, 3, 1.4, '#868a93', 'plain'), B(-0.75, -3.7, -0.75, 1.5, 1.3, 1.5, '#2b2c33', 'plain')], { pivot: [s * 2.5, 4.9, 1.4], rot: [-0.8, 0, -s * 0.45], anim: [swing('x', 0.1, 3, s)] })),
        P([
          B(-4, 0, -2.6, 8, 6, 5.4, '#8f939c', 'plain', { pal: { g: '#8f939c', d: '#41444f', w: '#f7f8fa', k: '#08080a', e: '#ffffff', h: '#7d818a' },
            f: ['gghddhgg', 'wwwddwww', 'dddddddd', 'dekddekd', 'dkkwwkkd', 'gwwwwwwg'], ...sides(['ggggg', 'ggggw', 'ggddd', 'gdddd', 'ggddd', 'ggggw']), t: ['gghddhgg', 'gghddhgg', 'ggghhggg', 'gggggggg', 'gggggggg'] }),
          B(-1.6, 0.1, 2.7, 3.2, 2, 1.7, '#f7f8fa', 'plain'), B(-0.8, 1.4, 3.9, 1.6, 1, 0.8, '#15151a', 'plain'),
          ...[1, -1].map(s => B(s > 0 ? 3.7 : -4.8, 0.2, -0.4, 1.1, 2, 2, '#e7e9ed', 'plain')),
        ], { pivot: [0, 5.3, 0.2], anim: [swing('z', 0.12, 1.3), swing('y', 0.2, 0.7)], kids:
          [1, -1].map(s => P([B(-1.2, 0, -0.5, 2.4, 1.8, 1, '#7d818a', 'plain', { pal: { w: '#f7f8fa', d: '#30323a' }, f: ['ddd', 'ddd'] }), B(-0.9, 1.6, -0.6, 1.8, 0.8, 1.2, '#f7f8fa', 'plain')], { pivot: [s * 2.7, 5.6, -0.2], rot: [0, 0, -s * 0.2], anim: [swing('z', 0.1, 3.1, s)] })) }),
        P([], { pivot: [0, 1.6, -2.4], rot: [0, -1.2, 0], kids: [TAIL(4, (i) => [B(-1.6, -1.5, -1.5, 3.2, 3.2, 1.6, '#a9adb6', 'plain'), B(-1.65, -1.55, -3, 3.3, 3.3, 1.6, '#2b2c33', 'plain')], [0, 0, 0], 2.9, 0.16, 0.16)] }),
      ] })],
    },
    {
      id: 'koala', name: 'Koala', desc: 'Asleep. This is the awake version.', mount: 'shoulder', scale: 0.8,
      parts: [P([B(-2.3, 0, -1.8, 4.6, 4.4, 4, '#8f959e', 'fur', { pal: { w: '#eceff2' }, f: ['-ww-', 'wwww', 'wwww', '-ww-'] }), ...both(s => [B(at2(s, 1.6, 1.4), 1.6, 1, 1.4, 1.6, 2.4, '#7f858e', 'fur'), B(at2(s, 1, 1.8), 0, 1.4, 1.8, 1.4, 1.8, '#7f858e', 'fur')])], { kids: [
        P([B(-2.9, 0, -2, 5.8, 4.6, 4.2, '#9aa0a9', 'fur', face(E2, ['------', 'k----k', '------', '------'])), B(-0.8, 0.8, 2.1, 1.6, 2, 0.8, '#2a2c33', 'soft')], { pivot: [0, 4.2, 0.4], anim: [swing('z', 0.12, 0.9), swing('x', 0.08, 0.9)], kids: [1, -1].map(s => P([B(at2(s, -0.4, 2.8), -1.4, -0.5, 2.8, 2.8, 1, '#8f959e', 'fur', { pal: { w: '#eceff2', p: '#f0c4c8' }, f: ['---', '-p-', 'wpw'] })], { pivot: [s * 2.8, 3.8, 0], anim: [swing('z', 0.06, 3, s)] })) })] })],
    },
    {
      id: 'owl', name: 'Owl', desc: 'Awake at 3 a.m. too. No judgement.', mount: 'shoulder', scale: 0.8,
      parts: [P([B(-2.4, 0.6, -2, 4.8, 5, 4.2, '#8a6440', 'fur', { pal: { c: '#e8d2ac', d: '#a87c50' }, f: ['-cdc-', 'cdcdc', 'dcdcd', 'cdcdc', '-cdc-'] }), ...both(s => [B(at2(s, 0.5, 1.2), 0, 0.8, 1.2, 0.8, 1.6, '#e8a92c', 'plain')]), B(-1.4, 0.4, -3.2, 2.8, 2, 1.4, '#6b4a2c', 'fur')], { kids: [
        P([B(-2.7, 0, -2.2, 5.4, 4.4, 4.4, '#96704a', 'fur', face({ k: '#1a1512', y: '#ffc62e', c: '#e8d2ac' }, ['-c-c-', 'yycyy'.replace('c', '-'), 'yk-ky', 'cc-cc'])), B(-0.5, 1, 2.2, 1, 1.4, 0.8, '#e8a92c', 'plain'), ...both(s => [B(at2(s, 1.6, 1.2), 4, 0.4, 1.2, 1.4, 1, '#6b4a2c', 'fur')])], { pivot: [0, 5.4, 0], anim: [swing('y', 0.9, 0.7)] }),
        ...[1, -1].map(s => P([B(at2(s, 0, 0.9), -4, -2, 0.9, 4.4, 4, '#6b4a2c', 'fur')], { pivot: [s * 2.4, 5, 0], anim: [swing('z', 0.1, 2, s)] }))] })],
    },
    {
      id: 'seal_pup', name: 'Seal Pup', desc: 'Shaped like a loaf. Claps like a fan.', mount: 'ground', scale: 0.95,
      parts: [P([B(-2.4, 0, -4, 4.8, 3.6, 7, '#e9eef3', 'soft'), B(-1.6, 0.2, -6, 3.2, 2.2, 2.2, '#dfe6ec', 'soft')], { kids: [
        P([B(-2.2, -0.6, -0.6, 4.4, 4, 3.8, '#f4f7fa', 'soft', face(E2, ['----', 'k--k', '----', '----'])), B(-1.3, -0.4, 3.1, 2.6, 1.6, 1, '#ffffff', 'soft', face(E2, ['-k-', '---']))], { pivot: [0, 2.6, 2.6], rot: [-0.12, 0, 0], anim: [swing('y', 0.25, 1), swing('x', 0.08, 1.7)] }),
        ...[1, -1].map(s => P([B(at2(s, 0, 2.6), -0.4, -0.8, 2.6, 0.7, 1.8, '#cfd8e0', 'soft')], { pivot: [s * 2.2, 0.7, 1], anim: [swing('z', 0.28, 5, s > 0 ? 0 : Math.PI)] })),
        ...[1, -1].map(s => P([B(-0.8, -0.3, -2.4, 1.6, 0.6, 2.4, '#cfd8e0', 'soft')], { pivot: [s * 0.8, 1, -5.8], rot: [0, -s * 0.35, 0], anim: [swing('x', 0.16, 3)] }))] })],
    },
    {
      id: 'snail', name: 'Snail', desc: 'Moved in with its own house. Efficient.', mount: 'shoulder', scale: 0.85,
      parts: [P([B(-1.3, 0, -3.6, 2.6, 1.4, 7.6, '#d9b27a', 'soft'), B(-1.2, 1, 2.6, 2.4, 2.4, 2, '#e3c08c', 'soft'), B(-1.7, 1.2, -3.4, 3.4, 5, 5, '#c4603c', 'soft', { pal: { a: '#c4603c', b: '#e88a5c', d: '#7e3420' }, ...sides(['.ddd.', 'dbaad', 'dadbd', 'dabbd', '.ddd.']), k: ['-d-', 'bdb', '-d-', 'bdb', '-d-'], t: ['-d-', 'bdb', '-d-', 'bdb', '-d-'], f: ['-d-', 'bdb', '-d-', 'bdb', '-d-'] })], { kids:
        [1, -1].map(s => P([B(-0.3, 0, -0.3, 0.6, 2.2, 0.6, '#e3c08c', 'soft'), B(-0.5, 2, -0.5, 1, 1, 1, '#1a1512', 'plain')], { pivot: [s * 0.8, 3.2, 4], rot: [0.2, 0, -s * 0.25], anim: [swing('x', 0.18, 1.4, s)] })) })],
    },
    {
      id: 'hamster', name: 'Hamster', desc: 'Both cheeks are full. Do not ask of what.', mount: 'shoulder', scale: 0.82,
      parts: [P([B(-2.8, 0.4, -2.6, 5.6, 5, 5.2, '#e8a860', 'fur', { pal: { ...E2, c: '#fff4e4', p: '#f29aa8' }, f: ['--cc--', '-kcck-', 'cccccc', 'ccppcc', 'cccccc'] }), ...both(s => [B(at2(s, 1.4, 1.6), 2.2, 2.2, 1.6, 1.6, 0.8, '#fff4e4', 'fur'), B(at2(s, 1.3, 1.5), 5, 0.4, 1.5, 1.3, 0.8, '#d08c48', 'fur'), B(at2(s, 0.8, 1), 0, 1.6, 1, 0.6, 1.4, '#f29aa8', 'plain'), B(at2(s, 0.3, 0.9), 1.6, 2.4, 0.9, 0.9, 1, '#f29aa8', 'plain')]), B(-0.8, 1.6, 3, 1.6, 1.6, 0.7, '#3a3029', 'horn')], { anim: [{ t: 'pulse', amp: 0.03, speed: 7 }] })],
    },
    {
      id: 'fawn', name: 'Fawn', desc: 'Four legs and no idea how any of them work.', mount: 'ground', scale: 0.85,
      parts: [beast({ w: 3.8, h: 3.8, len: 6.4, leg: 3.8, lw: 1.1, c: '#b87a48', hoof: '#3a2a20', coat: { pal: { w: '#fbeede' }, s: ['-w--w-w', '--w-w--', '-------'], t: ['----', 'w--w', '-ww-', 'w--w', '-ww-', '----'] }, hy: 1.1, head: [
        B(-1.9, -0.6, -0.4, 3.8, 3.8, 3.4, '#c48854', 'fur', face(E2, ['----', 'k--k', '----', '-ww-'].map(r => r))), B(-0.9, -0.4, 3, 1.8, 1.5, 1.6, '#e3b888', 'fur', face(E2, ['-k-', '---'])), B(-1.2, -2.2, -0.6, 2.4, 2, 2, '#b87a48', 'fur')],
        headKids: [1, -1].map(s => P([B(at2(s, 0, 2.6), -0.6, -0.4, 2.6, 1.4, 0.8, '#b87a48', 'fur', { pal: { p: '#f0c4b0' }, f: ['---', 'pp-'] })], { pivot: [s * 1.7, 2.6, 0.8], rot: [0, 0, s * 0.35], anim: [swing('z', 0.14, 3, s)] })), kids: [wag([B(-0.7, 0, -1.2, 1.4, 1.6, 1.4, '#fbeede', 'fur')], [0, 6.4, -3], [0, 0, 0], 0.5, 9)] })],
    },
    {
      id: 'tiny_dino', name: 'Tiny Dino', desc: 'Sixty five million years late and still hungry.', mount: 'ground', scale: 0.85,
      parts: [P([B(-1.9, 3, -2.6, 3.8, 4, 5, '#3fae7a', 'scale'), B(-1.3, 3, 1.8, 2.6, 3.4, 0.9, '#e6f2b8', 'soft'), ...both(s => [B(at2(s, 0.7, 1.7), 1, -1.6, 1.7, 3, 2.4, '#349668', 'scale'), B(at2(s, 0.7, 1.8), 0, -1, 1.8, 1, 2.8, '#349668', 'scale'), B(at2(s, 1, 0.8), 4.4, 2, 0.8, 0.8, 1.8, '#349668', 'scale')]), ...[-2, 0].map(z => B(-0.4, 7, z, 0.8, 1.2, 1.2, '#ff8a4a', 'plain'))], { kids: [
        P([B(-2.3, 0, -1.4, 4.6, 4, 4.6, '#48bc86', 'scale', { pal: { ...E2, d: '#1f6b48' }, f: ['----', '-d-d', '----', '----'].map(() => '----'), ...sides(['----', '--kw', '----', 'dddd'].map((r, i) => i === 1 ? '-wk-' : r)) }), B(-1.9, -0.6, -0.6, 3.8, 0.8, 3.6, '#e6f2b8', 'soft'), B(-2, 0.7, 3.1, 4, 2, 1.4, '#48bc86', 'scale', face({ k: '#1f6b48' }, ['k--k', '----'])), ...[-1.6, 0.6].map(x => B(x, 0, 3.5, 0.9, 0.9, 0.7, '#ffffff', 'plain')), B(-0.4, 4, -0.6, 0.8, 1.2, 1.2, '#ff8a4a', 'plain')], { pivot: [0, 6.4, 1.4], anim: [swing('y', 0.24, 1.1), swing('x', 0.08, 2)] }),
        TAIL(3, (i) => [B(-1.3 + i * 0.3, -1.2 + i * 0.3, -2.4, 2.6 - i * 0.6, 2.4 - i * 0.6, 2.6, '#3fae7a', 'scale'), B(-0.3, 1.1 - i * 0.3, -1.6, 0.6, 0.9, 0.9, '#ff8a4a', 'plain')], [0, 4.8, -2.4], 2.2, 0.2, 0.06)] })],
    },
    {
      id: 'little_ghost', name: 'Little Ghost', desc: 'Says boo. Apologises straight after.', mount: 'float', scale: 0.9, offset: [13.5, 6, 0],
      parts: [P([B(-2.6, -2, -2.4, 5.2, 6, 4.8, '#f2f6ff', 'glow', { pal: { k: '#2a2c44', p: '#ffb0c8' }, f: ['-----', '-k-k-', '-k-k-', 'p-k-p', '-----', '-----'] })], { alpha: 0.88, anim: [bob(0.9, 2)], kids: [
        ...[-2, 0, 2].map((x, i) => P([B(x - 0.7, -1.8, -2.2, 1.4, 2, 4.4, '#e3eaff', 'glow')], { pivot: [0, -1.9, 0], anim: [swing('x', 0.16, 4, i * 1.4)] })), ...[1, -1].map(s => P([B(at2(s, 0, 1.8), -0.7, -0.7, 1.8, 1.4, 1.4, '#f2f6ff', 'glow')], { pivot: [s * 2.5, 0.6, 0.8], anim: [swing('z', 0.4, 4, s)] }))] })],
      particles: [{ type: 'end_rod', rate: 1, pts: [[0, -4, 0], [3, 2, 0]] }],
    },
    {
      id: 'helper_bot', name: 'Helper Bot', desc: 'Beeps with confidence. Helps with nothing.', mount: 'float', scale: 0.85, offset: [13.5, 5.5, 0],
      parts: [P([B(-2.2, -4.4, -1.6, 4.4, 3.6, 3.4, '#c9d2dc', 'metal'), B(-1, -3.6, 1.7, 2, 1.4, 0.4, '#5cff8a', 'glow'), B(-1.4, -5.4, -1.1, 2.8, 1, 2.4, '#5a6270', 'metal')], { anim: [bob(0.7, 2.2)], kids: [
        P([B(-3, 0, -2.2, 6, 4.4, 4.6, '#e3eaf0', 'metal', face({ k: '#1b2430', c: '#4de0ff' }, ['kkkkkk', 'kckkck', 'kckkck', 'kkcckk'])), B(-3.6, 1.2, -0.8, 0.8, 1.8, 1.8, '#ff9a2e', 'metal'), B(2.8, 1.2, -0.8, 0.8, 1.8, 1.8, '#ff9a2e', 'metal'), B(-0.3, 4.4, -0.3, 0.6, 1.8, 0.6, '#5a6270', 'metal')], { pivot: [0, -0.6, 0], anim: [swing('y', 0.35, 1.2), swing('z', 0.08, 1.9)], kids: [P([B(-0.7, -0.7, -0.7, 1.4, 1.4, 1.4, '#ff4d4d', 'glow')], { pivot: [0, 6.6, 0], anim: [{ t: 'blink', on: 0.7, period: 1.2 }] })] }),
        ...[1, -1].map(s => P([B(at2(s, 0, 1), -2.6, -0.5, 1, 3, 1, '#8a94a2', 'metal'), B(at2(s, -0.2, 1.4), -3.8, -0.7, 1.4, 1.3, 1.4, '#ff9a2e', 'metal')], { pivot: [s * 2.3, -1.2, 0], anim: [swing('x', 0.4, 2.2, s)] })),
        P([B(-0.9, -2.2, -0.9, 1.8, 2.2, 1.8, '#4de0ff', 'flame', { pal: { w: '#e6fcff', c: '#4de0ff' }, s: ['ww', 'c.'], f: ['ww', 'c.'], k: ['ww', '.c'] })], { pivot: [0, -5.4, 0], anim: [{ t: 'pulse', amp: 0.25, speed: 15 }] })] })],
    },
    {
      id: 'cactus_buddy', name: 'Cactus Buddy', desc: 'Free hugs. Nobody has asked twice.', mount: 'ground', scale: 0.9,
      parts: [P([B(-2.4, 0, -2.4, 4.8, 2.6, 4.8, '#c4693c', 'soft'), B(-2.8, 2.2, -2.8, 5.6, 1.2, 5.6, '#d87c4c', 'soft')], { kids: [P([B(-1.9, 0, -1.9, 3.8, 7, 3.8, '#4a9a3c', 'pumpkin', { pal: { ...E2, p: '#ff9ab0', a: '#4a9a3c' }, f: ['----', '----', 'k--k', 'pkkp', '----', '----', '----'] }), B(-1, 7, -1, 2, 1.2, 2, '#ff7ab8', 'blossom')], { pivot: [0, 3.2, 0], anim: [swing('z', 0.12, 2.4), swing('x', 0.05, 1.7)], kids:
        [1, -1].map(s => P([B(at2(s, 0, 2.2), -0.7, -0.7, 2.2, 1.4, 1.4, '#4a9a3c', 'soft'), B(at2(s, 1.2, 1.4), 0.4, -0.7, 1.4, 2.4, 1.4, '#58ac48', 'soft')], { pivot: [s * 1.8, 3 + s * 0.6, 0], anim: [swing('z', 0.18, 2.4, s)] })) })] })],
    },
    {
      id: 'snow_sprite', name: 'Snow Sprite', desc: 'The flake that refused to land.', mount: 'float', scale: 0.9, offset: [13.5, 6, 0],
      parts: [P([B(-2.2, -2.2, -2.2, 4.4, 4.4, 4.4, '#dff5ff', 'snow', face({ k: '#1c4a7a', p: '#ffb8d0' }, ['----', 'k--k', 'p--p', '----']))], { anim: [bob(0.8, 2.1), swing('y', 0.2, 1)], kids: [
        P([0, 1, 2, 3, 4, 5].map(i => 0).slice(0, 0), { pivot: [0, 0, -1.4], anim: [spin(0.6, 'z')], kids: Array.from({ length: 6 }, (_, i) => P([B(-0.5, 2.4, -0.5, 1, 4.2, 1, '#8fdcff', 'crystal'), B(-1.5, 4.2, -0.5, 3, 1, 1, '#bfeaff', 'crystal'), B(-0.4, 6.4, -0.4, 0.8, 1, 0.8, '#ffffff', 'crystal')], { rot: [0, 0, i / 6 * TAU] })) })] })],
      particles: [{ type: 'snowflake', rate: 5, pts: [[0, 0, 0], [4, 3, 0], [-4, -3, 0]] }],
    },
    {
      id: 'star_friend', name: 'Fallen Star', desc: 'Wished on once. Decided to stay and check.', mount: 'orbit', scale: 0.7, offset: [15, 13],
      parts: [P([B(-2, -2, -1, 4, 4, 2, '#ffd84a', 'glow', { pal: { k: '#5a3a10', p: '#ff9a7a' }, r: ['--', '--', '--', '--'], f: ['----', 'k--k', 'p--p', '----'] }), ...[0, 1, 2, 3, 4].map(() => 0).slice(0, 0)], { rot: [0, -1.57, 0], anim: [swing('z', 0.3, 2.2)], kids: Array.from({ length: 5 }, (_, i) => P([B(-1.3, 1.4, -0.8, 2.6, 1.6, 1.6, '#ffd84a', 'glow'), B(-0.7, 3, -0.7, 1.4, 1.5, 1.4, '#ffec9a', 'glow')], { rot: [0, 0, i / 5 * TAU] })) })],
      particles: [{ type: 'end_rod', rate: 5, pts: [[0, 0, 0], [-2, 0, 0]] }],
    },
  );

  // Rows typed as the left half of a 20 wide cape.
  CAPES.push(
    { id: 'cape_watermelon', name: 'Watermelon', desc: 'Seeds included. Spit responsibly.',
      bg: (x, y) => { const d = Math.hypot((x - 9.5) * 1.05, y + 6); if (d > 34) return (x >> 1) % 2 ? '#2f7d2e' : '#4fae42'; if (d > 31.5) return '#eaf7c8'; const s = (x % 6 === 2 && y % 7 === 4) || (x % 6 === 5 && y % 7 === 1); return s ? '#26120f' : lit('#f2455a', FOLD[x] * 0.035 - y * 0.004); }, pal: {}, art: [] },
    { id: 'cape_pirate', name: 'Black Flag', desc: 'Raised it once. Lost two boats.',
      bg: cloth(['#1b1a20', '#23222a', '#141318'], '#4a4854'), pal: { w: '#f1ece0', a: '#cfc7b4', k: '#0c0b10', r: '#c22a30' }, at: [2, 6],
      art: half(['...wwwww', '..wwwwww', '.wwwwwww', '.rrrrrrr', '.wwwwwww', '.wkkkwww', '.wkkkwww', '.akkkwwk', '..wwwwwk', '...wwwww', '...wkwkw', '...akaka', 'ww......', 'wwww....', '..wwww..', '....wwww', '....wwww', '..wwww..', 'wwww....', 'ww......']) },
    { id: 'cape_xmas', name: 'Winter Tree', desc: 'Lights on a cape. The cable is very long.',
      bg: (x, y) => { if (y > 26) return y === 27 ? '#dcefff' : '#ffffff'; if (x > 8 && x < 11 && y > 23) return '#6b4526'; if (pine(x, y, 9.5, 6, 23)) { const l = (x * 7 + y * 5) % 17; return l === 0 ? '#ff5a4a' : l === 6 ? '#ffd84a' : l === 11 ? '#5ac8ff' : (y - 6) % 4 === 3 ? '#1f6b34' : '#2f8f48'; } if (dist(x, y, 10, 5) < 1.9) return '#ffe45a'; return hash(x, y, 201) < 0.05 ? '#ffffff' : steps(['#0f1c48', '#1c3a7a', '#3a6ab0'], 6)(x, y); }, pal: {}, art: [] },
    { id: 'cape_lava', name: 'Lava Flow', desc: 'Do not lean on anything wooden.',
      bg: (x, y) => { const v = Math.sin(x * 0.7 + Math.sin(y * 0.4) * 2) + Math.sin(y * 0.5 + x * 0.25); return v > 1.15 ? '#fff0a0' : v > 0.65 ? '#ffb02e' : v > 0.2 ? '#f2681a' : v > -0.1 ? '#8a2412' : hash(x, y, 211) > 0.8 ? '#3a3038' : '#241d24'; }, pal: {}, art: [] },
    { id: 'cape_checker', name: 'Race Flag', desc: 'You won. Nobody else was racing.',
      bg: (x, y) => { const c = ((x >> 2) + (y >> 2)) % 2; return lit(c ? '#f4f5f7' : '#1c1d24', FOLD[x] * 0.045); }, pal: {}, art: [] },
    { id: 'cape_music', name: 'Encore', desc: 'Always one note ahead of the beat.',
      bg: cloth(['#2a1450', '#5a1f8a', '#c23a9a'], '#ff9ae0'), pal: { w: '#ffffff', c: '#7df0ff', k: '#1a0a30' }, at: [3, 7],
      art: ['....kkkkkkkkk.', '....kwwwwwwwk.', '....kwwwwwwwk.', '....kwkkkkkwk.', '....kwk...kwk.', '....kwk...kwk.', '....kwk...kwk.', '....kwk...kwk.', '....kwk...kwk.', '.kkkkwk.kkkwk.', 'kcccwwkkcccwk.', 'kccccwkkccccwk', 'kccccwkkccccwk', '.kccck..kccck.', '..kkk....kkk..'] },
    { id: 'cape_ribs', name: 'Bare Bones', desc: 'Nothing to hide. Literally.',
      bg: cloth(['#16161c', '#22222b', '#16161c'], '#3a3a48'), pal: { w: '#efece2', a: '#bcb7a6' }, at: [2, 4],
      art: half(['.......w', '..wwwwww', '.wwaaaaw', '.wa....w', '..wwwwww', '.wwaaaaw', '.wa....w', '..wwwwww', '.wwaaaaw', '.wa....w', '...wwwww', '..wwaaaw', '..wa...w', '.......w', '.......a', '.......w', '.......a', '..www..w', '.wwwwwww', '.wwawwww', '.wwa.aww', '..ww..ww', '...ww.aa']) },
    { id: 'cape_whale', name: 'Whale Song', desc: 'Big, calm and slightly off key.',
      bg: (x, y) => { const s = 9 + Math.round(Math.sin(x * 0.65)); if (y < s) return dist(x, y, 15, 4) < 2.4 ? '#fff4c0' : steps(['#ffb98a', '#ff8f9a', '#c86aa8'], 6)(x, y * 3); if (y === s) return '#d6f4ff'; return hash(x, y, 231) < 0.02 ? '#9fe4ff' : steps(['#1f7fb8', '#145a94', '#0b2f5c'], 6)(x, y); }, pal: { b: '#3a5f8f', d: '#274468', w: '#e9f2f8', k: '#0d1522', a: '#a9c4d8' }, at: [2, 13],
      art: ['bb..........bb..', '.bbb......bbb...', '..bbbb..bbbb....', '....bbbbbb......', '.....bbbb.......', '.....bbbb.......', '....bbbbbbbb....', '...bbbbbbbbbbb..', '..dbbbbbbbbbbbb.', '..dbbbbbbbbbkbb.', '..ddbbbbbbbbbbbb', '...dwwwwwwwwwwww', '....awawawawaww.', '......aaaaaa....'] },
    { id: 'cape_mountain', name: 'Summit', desc: 'The view is great. The way down is quicker.',
      bg: (x, y) => { const a = 8 + Math.abs(x - 7) * 1.5, b = 14 + Math.abs(x - 15) * 1.3; if (y >= 26) return pine(x, y + 0, (Math.floor(x / 4) * 4) + 2, 24, 31) || y > 29 ? '#0f2a2a' : '#1a4038'; if (pine(x, y, 3, 20, 27) || pine(x, y, 17, 21, 27)) return '#0f2a2a'; if (y >= a) return y < a + 4 + (x % 3) ? (x < 7 ? '#ffffff' : '#cfe0f2') : x < 7 ? '#6a7a9a' : '#4a5878'; if (y >= b) return y < b + 2 + (x % 2) ? '#e3edf8' : '#5a688a'; return dist(x, y, 15, 5) < 2.6 ? '#fff2b0' : steps(['#5a78d8', '#9a9ae8', '#ffc0b0'], 6)(x, y * 1.4); }, pal: {}, art: [] },
    { id: 'cape_wave', name: 'Big Wave', desc: 'Hold your breath. And your items.',
      bg: (x, y) => { const c = 13 + Math.round(6 * Math.sin(x * 0.28 + 2.4)); if (y < c) return dist(x, y, 14, 7) < 3 ? '#ff7a5a' : '#ffeccc'; const k = y - c; return k < 2 ? '#ffffff' : k < 3 ? '#bfe6f5' : ((k + Math.round(Math.sin(x * 0.6) * 1.5)) % 5 === 0) ? '#8fd0ea' : steps(['#2f8fc4', '#1a5f9a', '#0e3566'], 6)(x, y); }, pal: {}, art: [] },
    { id: 'cape_clover', name: 'Lucky', desc: 'Four leaves. Zero rare drops.',
      bg: cloth(['#0f4a2a', '#1a6b3a', '#0f4a2a'], '#ffd84a'), pal: { k: '#08281a', g: '#4fd06a', l: '#9af0a0', d: '#2a9a48' }, at: [3, 7],
      art: ['...kkk..kkk...', '..kllgkkllgk..', '.klgggkklgggk.', '.kgggggggggdk.', '.kggggddggggk.', '..kkggddggkk..', '..kkggddggkk..', '.klgggddggggk.', '.klgggggggggk.', '.kggggkkggggk.', '..kggdkkggdk..', '...kkkddkkk...', '......kdk.....', '......kddk....', '.......kddk...', '........kkk...'] },
    { id: 'cape_retro', name: 'Retro Sun', desc: 'From a future that was cancelled in 1986.',
      bg: (x, y) => { if (y > 19) { const g = y === 20 || y === 22 || y === 25 || y === 29 || Math.abs((x - 9.5) / (y - 16)) % 0.42 < 0.09; return g ? '#ff5ad6' : '#1a0a3a'; } const d = dist(x, y, 10, 12); if (d < 7.4) return y > 10 && y % 3 === 0 ? '#2a0f55' : y < 8 ? '#ffe45a' : y < 12 ? '#ffa04a' : y < 16 ? '#ff5f7a' : '#e0389a'; return hash(x, y, 241) < 0.05 ? '#ffffff' : steps(['#12082e', '#2a0f55', '#5a1a7a'], 6)(x, y * 1.5); }, pal: {}, art: [] },
  );


  // ── Baking ── every side of every box gets its own pixels in one
  // texture per model, one texture pixel per model pixel, shaded in a few
  // flat steps like the game's textures. Plain arithmetic, no canvas, so
  // the mod's export uses the very same pixels.
  const GLOW = { glow: 1, rod: 1, flame: 1, lava: 1, crystal: 1 };
  const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const FACES = ['r', 'l', 't', 'b', 'f', 'k'];
  const SPAN = [[5, 4], [5, 4], [3, 5], [3, 5], [3, 4], [3, 4]];     // which sizes a side spans: across, up
  // One step darker leans to blue, one lighter to yellow: the usual pixel-art ramp.
  const tone = (c, n) => (n > 0 ? [c[0] + (255 - c[0]) * n * 0.11, c[1] + (248 - c[1]) * n * 0.085, c[2] + (225 - c[2]) * n * 0.075] : c.map((v, i) => v * (1 + n * 0.095) - (i === 2 ? n * 2 : 0))).map(v => Math.max(0, Math.min(255, Math.round(v))));
  function pixel(mat, c, x, y, w, h, side, seed) {
    const n = rnd(x, y, seed), up = side === 2, long = w > h;
    const edge = (w > 2 || h > 2) ? ((y === 0 || (x === 0 && w > 2)) ? 1 : (y === h - 1 || (x === w - 1 && w > 2)) ? -1 : 0) : 0;
    const low = n < 0.22 ? -1 : n > 0.82 ? 1 : 0;
    switch (mat) {
      case 'metal': return tone(c, edge * 2 + ((x + y) % 5 === 1 && edge === 0 ? 1.6 : n < 0.15 ? -1 : 0));
      case 'gem': return tone(c, (x + y === 0 ? 5 : x + y >= w + h - 2 ? -2 : 0));
      case 'glow': return tone(c, n > 0.75 ? 1.5 : n < 0.2 ? -0.8 : 0);
      case 'rod': { const col = up || side === 3 ? 1 : x % 2 === 0 ? 1.6 : -1.2; const k = rnd(0, y, seed); return tone(c, col + (k < 0.25 ? -2.2 : k > 0.75 ? 1 : 0)); }
      case 'flame': return c;
      case 'lava': return n < 0.3 ? tone(c, -2) : n > 0.7 ? [255, 214, 74] : c;
      case 'magma': return n < 0.12 ? [214, 84, 20] : tone(c, n < 0.35 ? -1.6 : n > 0.8 ? 2.6 : 0);
      case 'crystal': return tone(c, up ? 2 : (x === 0 ? 2.4 : -1) + (y < h * 0.3 ? 1.5 : y > h * 0.75 ? -2 : 0) + (n > 0.88 ? 2 : 0));
      case 'crystalblock': return tone(c, (((x >> 1) + (y >> 1)) % 2 ? 1 : -1) + low);
      case 'cloth': return tone(c, ((x + y) % 2 ? 0.6 : -0.6) + low * 1.1 + (edge > 0 && y === 0 ? 0.8 : 0));
      case 'bark': { const k = long ? rnd(x >> 2, y, seed) : rnd(x, y >> 2, seed); return tone(c, k < 0.35 ? -2 : k > 0.72 ? 1.6 : 0); }
      case 'scale': return tone(c, ((x + (y % 2 ? 2 : 0)) % 4 === 0 ? 3.4 : 0) + low * 1.5);
      case 'horn': return tone(c, (y % 2 ? -1.1 : 0.8) + low);
      case 'membrane': return x % 5 === 0 ? tone(c, 3) : tone(c, low * 1.4 - 0.5);
      case 'witherbone': return tone(c, low * 2.2 + (edge > 0 ? 1.6 : edge < 0 ? -1.4 : 0));
      case 'obsidian': return n > 0.86 ? [74, 48, 118] : n < 0.3 ? tone(c, -3) : c;
      case 'blossom': return n < 0.2 ? tone(c, -2) : n > 0.8 ? tone(c, 1.4) : n > 0.68 ? [226, 118, 168] : c;
      case 'soulbed': return n > 0.72 ? [79, 227, 232] : tone(c, low * 2);
      case 'slab': return tone(c, edge > 0 ? 1.6 : edge < 0 ? -2 : low * 0.7);
      case 'snow': case 'ghastskin': case 'cloud': return tone(c, n < 0.14 ? -0.6 : n < 0.2 ? -1.1 : n > 0.9 ? 0.5 : 0);
      case 'soft': return tone(c, y < h * 0.34 ? 1 : y > h * 0.8 ? -1 : low * 0.5);
      case 'fur': return tone(c, rnd(x, y >> 1, seed) < 0.25 ? -1 : n > 0.8 ? 0.9 : 0);
      case 'pumpkin': { const col = x % 5; return tone(c, (col === 0 || col === 4 ? -1.6 : col === 2 ? 1.4 : 0) + low * 0.4); }
      case 'blazeskin': return n < 0.2 ? [201, 122, 18] : n > 0.72 ? [255, 233, 110] : tone(c, low);
      case 'wing': return x === 0 || y === 0 || x === w - 1 || y === h - 1 ? tone(c, -2) : n > 0.7 ? tone(c, 1) : c;
      case 'glass': return (x + y) % 5 === 1 && n > 0.4 ? [255, 255, 255] : c;
      default: return tone(c, low);
    }
  }
  function bake(item) {
    if (item.__baked) return item.__baked;
    const parts = [], rects = [];
    const walk = (p, parent) => {
      const me = parts.length;
      const out = { parent, pivot: p.pivot || [0, 0, 0], rot: p.rot || [0, 0, 0], anim: p.anim || [], alpha: p.alpha, lean: p.lean, boxes: [] };
      parts.push(out);
      for (const b of p.boxes) {
        const box = { p: b.slice(0, 6), glow: !!GLOW[b[7]], uv: [] };
        FACES.forEach((name, fi) => {
          const w = Math.max(1, Math.round(b[SPAN[fi][0]])), h = Math.max(1, Math.round(b[SPAN[fi][1]]));
          const fx = b[8] || {}, art = fx[name] || ((name === 'l' || name === 'r') && fx.s) || null;
          const thin = Math.min(b[SPAN[fi][0]], b[SPAN[fi][1]]) < 0.2;
          if (thin || fx[name] === null) { box.uv.push(null); return; }             // the rim of a flat sheet, or a side left out
          const r = { w, h, art, pal: fx.pal, c: hex(b[6]), mat: b[7], side: fi, seed: rects.length * 17 + 5 };
          rects.push(r); box.uv.push(r);
        });
        out.boxes.push(box);
      }
      for (const k of p.kids || []) walk(k, me);
    };
    item.parts.forEach(p => walk(p, -1));
    // Shelf packing, tallest first.
    const order = rects.slice().sort((a, b) => b.h - a.h || b.w - a.w);
    const W = 128; let x = 0, y = 0, shelf = 0;
    for (const r of order) { if (x + r.w > W) { x = 0; y += shelf; shelf = 0; } r.x = x; r.y = y; x += r.w; shelf = Math.max(shelf, r.h); }
    let H = 16; while (H < y + shelf) H *= 2;
    const px = new Uint8Array(W * H * 4);
    for (const r of rects) for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) {
      let c = pixel(r.mat, r.c, i, j, r.w, r.h, r.side, r.seed), a = 255;
      if (r.art) {
        const row = r.art[Math.min(r.art.length - 1, Math.floor(j * r.art.length / r.h))], ch = row[Math.min(row.length - 1, Math.floor(i * row.length / r.w))];
        if (ch === '.') a = 0; else if (r.pal[ch]) c = hex(r.pal[ch]);
      }
      const o = ((r.y + j) * W + r.x + i) * 4;
      px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = a;
    }
    for (const p of parts) for (const b of p.boxes) b.uv = b.uv.map(r => r && [r.x, r.y, r.w, r.h]);
    return (item.__baked = { w: W, h: H, px, parts });
  }

  window.COSMETICS = {
    bake,
    slots: ['cape', 'hat', 'wings', 'pet'],
    slotName: { cape: 'Capes', hat: 'Hats', wings: 'Wings', pet: 'Pets' },
    items: [
      ...HATS.map(h => ({ slot: 'hat', mount: 'head', ...h })),
      ...WINGS.map(w => ({ slot: 'wings', mount: 'back', ...w })),
      ...PETS.map(p => ({ slot: 'pet', ...p })),
      ...CAPES.map(c => ({ slot: 'cape', ...c })),
    ],
  };
})();
