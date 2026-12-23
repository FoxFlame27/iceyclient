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
      mount: 'float', scale: 1, offset: [14, 4.9, 1],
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
  // The leather that holds them: a plate with stitches and rivets on the back; nothing shows in front.
  const STITCH = grid(10, 10, (x, y) => (x === 0 || y === 0 || x === 9 || y === 9 ? 'd' : (x === 1 || y === 1 || x === 8 || y === 8) && (x + y) % 2 ? 's' : (x * 5 + y * 3) % 11 === 0 ? 'l' : 'c'));
  const harness = (c, d, l, m) => [
    B(-5, -17, -6, 10, 10, 1.5, c, 'plain', { pal: { c, d, l, s: '#d8b98a' }, k: STITCH, f: STITCH, s: ['d'], t: ['d'], b: ['d'] }),
    B(-3, -15, -6.9, 6, 6, 1, d, 'cloth'), B(-3.4, -12.8, -7.1, 6.8, 1.6, 1.2, m, 'metal'),
    ...[[-4.4, -8.6], [3.2, -8.6], [-4.4, -16.4], [3.2, -16.4]].map(([x, y]) => B(x, y, -6.4, 1.2, 1.2, 0.6, m, 'metal')),
  ];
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
      parts: [P(harness('#6b4326', '#46290f', '#83552f', '#f0c23c')),
        slung([...blade(5, 25, 7, { h: '#e9ffff', w: '#c4fbff', a: '#5fe6ee', b: '#33bfd0', g: '#17808f', d: '#1e93a3' }, { rune: '#eaffff', rune2: '#8ffcff' }), ...guard(8, 8, '#f0c23c', '#b9811a', '#2fe0f0', -0.9), ...grip(10.6, 7, '#5a3218', '#3b1f0d', '#f0c23c', '#f0c23c'), ...pommel(17.4, '#f0c23c', '#2fe0f0')], 0, -13.4, -8.3, 0.86),
        slung([...blade(5, 25, 7, { h: '#fff0d8', w: '#ffc48a', a: '#e8683a', b: '#c0402a', g: '#6e1a1c', d: '#8c2620' }, { rune: '#ffd23a', rune2: '#fff6c0' }), ...guard(8, 8, '#4a4652', '#2c2933', '#ff5a2a', 0.9), ...grip(10.6, 7, '#2a2630', '#15131a', '#ff8a3a', '#4a4652'), ...pommel(17.4, '#4a4652', '#ff5a2a')], 0, -13.8, -10.9, -0.9)],
    },
    {
      id: 'king_sword', name: "King's Greatsword", desc: 'Too heavy to swing. Perfect to carry around.', ...half,
      parts: [P(harness('#7a1f2b', '#4d1019', '#96303c', '#ffd23a')),
        slung([...blade(7, 32, 7, STEEL, { rune: '#ffd23a', rune2: '#fff6c0' }), B(-2.5, 1, -1.5, 5, 6, 3, '#f0c23c', 'metal', { pal: { g: '#f0c23c', h: '#fff0a8', d: '#b9811a', r: '#d92a3a' }, k: ['ghhhg', 'gdrdg', 'grrrg', '.grg.', '.ghg.', '..g..'], f: ['ghhhg', 'gdrdg', 'grrrg', '.grg.', '.ghg.', '..g..'] }),
          ...guard(8, 10, '#ffd23a', '#c98d16', '#e0243c', 0.5), ...both(s => [B(at2(s, 5, 3), 9.8, -0.8, 3, 1.4, 1.6, '#fff0a8', 'metal'), B(at2(s, 6.6, 1.6), 6.8, -0.8, 1.6, 1.6, 1.6, '#c98d16', 'metal')]),
          ...grip(10.8, 9, '#8c1f2e', '#5c101b', '#ffe27a', '#ffd23a'), ...pommel(19.6, '#ffd23a', '#e0243c'), ...[-1.8, -0.4, 1].map((x, i) => B(x, 23.6, -0.5, 0.8, i === 1 ? 2 : 1.4, 1, '#ffd23a', 'metal'))], 0, -17.8, -10, 0.88)],
      particles: [{ type: 'end_rod', rate: 1.2, pts: [[5, -12, -5], [8, -16, -5]] }],
    },
    {
      id: 'twin_katanas', name: 'Twin Katanas', desc: 'Folded a thousand times. The laundry was not.', ...half,
      parts: [P(harness('#2a2630', '#141218', '#3b3644', '#d9a92f')),
        { lean: true, ...katana('#16141c', '#4a4658', '#c4202f', '#e3b23c'), pivot: [0, -14.4, -8.4], rot: [0, 0, 0.72] }, { lean: true, ...katana('#5c0f1a', '#a8303f', '#23202b', '#e3b23c'), pivot: [0, -15.2, -11.2], rot: [0, 0, -0.84] }],
    },
    {
      id: 'frost_blade', name: 'Frostbrand', desc: 'The Icey Client sword. Do not lick it.', ...half,
      parts: [P(harness('#24476b', '#142b45', '#33608c', '#dff6ff')),
        slung([...blade(7, 29, 7, FROSTY, { rune: '#eaffff', rune2: '#9af0ff' }),
          ...[[3, 0, 5], [3, -9, 4], [2.6, -17, 3]].flatMap(([x, y, h], i) => both(s => [B(at2(s, x, 1.4), y - h - (s > 0 ? 0 : 3), -0.7, 1.4, h, 1.4, '#bdeeff', 'crystal'), B(at2(s, x + 1.2, 1), y - h + 2 - (s > 0 ? 0 : 3), -0.5, 1, h - 1.6, 1, '#e9fbff', 'crystal')])),
          ...guard(8, 9, '#cfeaf7', '#7fb4d6', '#2f9bff', 0.6), ...both(s => [B(at2(s, 5, 1.4), 9.6, -0.7, 1.4, 4, 1.4, '#bdeeff', 'crystal'), B(at2(s, 7.6, 1.6), 10.4, -0.8, 1.6, 5.4, 1.6, '#a8e6ff', 'crystal'), B(at2(s, 3.4, 1.2), 4.4, -0.6, 1.2, 3.4, 1.2, '#e9fbff', 'crystal')]),
          ...grip(10.6, 9, '#2f5f8c', '#1c3d5e', '#dff6ff', '#cfeaf7'), ...pommel(19.4, '#cfeaf7', '#2f9bff'), B(-0.7, 23, -0.7, 1.4, 2.6, 1.4, '#e9fbff', 'crystal')], 0, -17.8, -10, 0.88)],
      particles: [{ type: 'snowflake', rate: 4, pts: [[4, -11, -6], [8, -16, -6], [0, -6, -6], [-5, 0, -6]] }],
    },
    {
      id: 'magma_cleaver', name: 'Magma Cleaver', desc: 'Forged in a lava lake. The smith wants his arm back.', ...half,
      parts: [P(harness('#3a2a26', '#1f1512', '#52392f', '#8a8078')),
        slung([B(-4.5, -23, -0.8, 9, 30, 1.6, '#2a2430', 'obsidian'), B(-4.5, -26, -0.8, 6, 3, 1.6, '#2a2430', 'obsidian'), B(-4.5, -28, -0.8, 3, 2, 1.6, '#2a2430', 'obsidian'),
          // The ground edge, chipped, and the lava that shows through the stone.
          B(4.5, -20, -0.4, 1, 9, 0.8, '#8a8296', 'metal'), B(4.5, -9, -0.4, 1, 6, 0.8, '#8a8296', 'metal'), B(4.5, -1, -0.4, 1, 6, 0.8, '#8a8296', 'metal'), B(5.2, -17, -0.3, 0.8, 4, 0.6, '#b9b2c4', 'metal'), B(5.2, -7, -0.3, 0.8, 3, 0.6, '#b9b2c4', 'metal'),
          B(-4.5, -23, -1, 9, 30, 2, '#ff8a1a', 'glow', { pal: { y: '#fff0a0', o: '#ff9a1f', r: '#e0461a' }, f: LAVAEDGE, k: mirrored(LAVAEDGE), l: null, r: null, t: null, b: null }),
          B(-5.4, -12, -1.2, 2.4, 2.4, 2.4, '#3a3340', 'obsidian'), B(-5.4, -4, -1.2, 2.4, 2.4, 2.4, '#3a3340', 'obsidian'),
          B(-6, 7, -1.8, 12, 2.6, 3.6, '#4a4652', 'metal'), ...both(s => [B(at2(s, 5, 2.4), 5.4, -1.4, 2.4, 3.4, 2.8, '#2c2933', 'metal'), B(at2(s, 6, 1.4), 3.6, -0.9, 1.4, 2, 1.8, '#e8dcc4', 'horn')]), B(-1.4, 7.2, -2.3, 2.8, 2.2, 4.6, '#ff9a1f', 'lava'),
          ...grip(9.6, 10, '#e0d2b4', '#a8946c', '#6b5130', '#4a4652'), B(-1.8, 19.2, -1.8, 3.6, 3, 3.6, '#4a4652', 'metal'), B(-1, 20, -2.1, 2, 1.4, 4.2, '#ff9a1f', 'lava')], 0, -13.4, -8.5, 0.82)],
      particles: [{ type: 'flame', rate: 3, pts: [[3, -10, -6], [7, -15, -6], [0, -5, -6]] }, { type: 'smoke', rate: 2, pts: [[5, -12, -6]] }],
    },
    {
      id: 'void_blade', name: 'Void Blade', desc: 'Cuts yesterday. The wound shows up tomorrow.', ...half,
      parts: [P(harness('#2b1f40', '#170f26', '#3f2e5c', '#c9a0ff')),
        slung([
          // Two halves with a gap that shines.
          ...both(s => [B(at2(s, 1, 2.6), -16, -0.7, 2.6, 23, 1.4, '#2a1f4a', 'plain', { pal: { h: '#b98cff', a: '#3a2a66', b: '#24193f', w: '#6a4cc0' }, f: grid(3, 23, (x, y) => ((s > 0 ? x === 2 : x === 0) ? 'h' : (x + y * 2) % 9 === 0 ? 'w' : y % 2 ? 'a' : 'b')), k: grid(3, 23, (x, y) => ((s > 0 ? x === 0 : x === 2) ? 'h' : (x + y * 2) % 9 === 0 ? 'w' : y % 2 ? 'a' : 'b')) }), B(at2(s, 1, 1.6), -19, -0.6, 1.6, 3, 1.2, '#3a2a66', 'crystal')]),
          B(-0.5, -15, -0.5, 1, 21, 1, '#d9a8ff', 'glow'), B(-1.4, 4, -1, 2.8, 3, 2, '#24193f', 'metal'),
          ...both(s => [B(at2(s, 2, 4), 8, -1.1, 4, 1.8, 2.2, '#4a3a78', 'metal'), B(at2(s, 5.4, 2), 6.4, -1, 2, 3, 2, '#4a3a78', 'metal'), B(at2(s, 6.6, 1.4), 3.4, -0.7, 1.4, 3.6, 1.4, '#b98cff', 'crystal')]),
          B(-2.5, 6.8, -2, 5, 4, 4, '#2f8f7a', 'plain', EYE()), ...grip(10.8, 9, '#33254a', '#1c1230', '#c9a0ff', '#4a3a78'), ...pommel(19.6, '#4a3a78', '#d9a8ff')], 0, -13.4, -8.5, 0.82, {
          kids: [[0, -21.5, 2, 2.6], [-1.6, -25.5, 1.4, 2], [1.4, -28, 1, 1.6]].map(([x, y, w, h], i) => P([B(-w / 2, -h / 2, -0.6, w, h, 1.2, i ? '#b98cff' : '#6a4cc0', 'crystal')], { pivot: [x, y, 0], anim: [bob(0.8, 1.6, i * 1.3), spin(0.8 + i * 0.4)] })) })],
      particles: [{ type: 'portal', rate: 7, pts: [[4, -12, -6], [8, -17, -6], [0, -6, -6]] }],
    },
    {
      id: 'sword_shield', name: 'Sword and Shield', desc: 'For people who press right click first.', ...half,
      parts: [P(harness('#6b4326', '#46290f', '#83552f', '#c9d3de')),
        slung([...blade(5, 28, 7, STEEL, { rune: '#8fe3ff', rune2: '#ffffff' }), ...guard(8, 8, '#c9d3de', '#7d8a98', '#2f9bff', -0.8), ...grip(10.6, 8, '#24476b', '#142b45', '#c9d3de', '#c9d3de'), ...pommel(18.4, '#c9d3de', '#2f9bff')], 0, -14.8, -8.3, 0.86),
        P([B(-9, -11, -0.7, 18, 22, 1.4, '#2f6fc4', 'plain', { pal: { m: '#c9d3de', h: '#ffffff', n: '#76838f', b: '#2f78d0', c: '#2460ac', w: '#eafaff' }, k: SHIELD, f: SHIELD, l: null, r: null, t: null, b: null }), B(-7, -7, -1.3, 14, 14, 1, '#2f6fc4', 'plain', { pal: { m: '#c9d3de', h: '#ffffff', n: '#76838f', b: '#3a86e0', c: '#2a6cbe', w: '#ffffff' }, k: SHIELD.slice(3, 17).map(r => r.slice(2, 16)), f: null, s: ['c'], t: ['b'], b: ['c'] }), B(-1.5, -0.4, -2.2, 3, 3, 1.4, '#e9f4fb', 'metal'), B(-0.7, 0.4, -2.6, 1.4, 1.4, 0.8, '#2f9bff', 'gem'),
          ...[[-7.6, 8.4], [6.2, 8.4], [-7.6, -1], [6.2, -1], [-0.7, -9]].map(([x, y]) => B(x, y, -1.3, 1.4, 1.4, 1, '#eef5fa', 'metal'))], { lean: true, pivot: [0, -16, -12] })],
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
  );

  // ── The pets ── the animals have more head than body, big shiny eyes and pink cheeks; monsters and made-up ones look plain. Drawn at about
  // twice the size and shrunk, so there is room for detail. Kept as they were: the allay (the game's own), the baby blaze, and the
  // wolf pup, red panda, raccoon and lamb, which this look comes from.
  {
  const INK = { k: '#2a1a1c', g: '#ffffff', n: '#7a4a3c', p: '#ff9fae' };
  // A face: '-' is the skin, `draw` puts strings on it at [x, y].
  const mug = (w, h, draw) => { const g = Array.from({ length: h }, () => Array(w).fill('-')); for (const [x, y, s] of draw || []) [...s].forEach((c, i) => { if (c !== ' ' && g[y] && x + i >= 0 && x + i < w) g[y][x + i] = c; }); return g.map(r => r.join('')); };
  const eyes = (l, r, y) => [l, r].flatMap(x => [[x, y, 'gk'], [x, y + 1, 'kk'], [x, y + 2, 'kn']]);
  const cute = (w, y) => [...eyes(1, w - 3, y), [0, y + 3, 'pp'], [w - 2, y + 3, 'pp']];
  const A = (x, y, z, w, h, d, c, m, fx) => B(x, y, z, w, h, d, c, m || 'plain', fx);
  const flat = (x, y, z, w, h, d, c, draw, pal, more) => B(x, y, z, w, h, d, c, 'plain', { pal: { ...INK, '-': c, ...pal }, f: mug(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), draw), s: ['-'], k: ['-'], t: ['-'], b: ['-'], ...(more || {}) });
  // A box with its edges taken off.
  const blob = (x, y, z, w, h, d, c, m) => [A(x + 0.9, y, z + 0.9, w - 1.8, h, d - 1.8, c, m), A(x, y + 0.9, z + 0.9, w, h - 1.8, d - 1.8, c, m), A(x + 0.9, y + 0.9, z, w - 1.8, h - 1.8, d, c, m)];
  // A head from its pivot: the face looks out at z = d - 1.
  const head = (w, h, d, c, draw, pal, more, m) => [flat(-w / 2, -1, -1, w, h, d, c, draw, pal, more), A(-w / 2 + 0.9, h - 1, -0.2, w - 1.8, 0.8, d - 1.6, c, m), A(-w / 2 - 0.5, 0, -0.2, w + 1, h - 2.4, d - 1.8, c, m), A(-w / 2 + 0.9, -0.2, -1.6, w - 1.8, h - 1.6, 1, c, m)];
  const muzzle = (w, h, z, c, nose, line) => [flat(-w / 2, -0.7, z, w, h, 1.5, c, [[w / 2 - 1, h - 2, 'xx']], { x: line || '#d09a90' }), flat(-1, h - 1.7, z + 1.1, 2, 1.1, 0.8, nose)];
  const paws = (x, zs, w, h, c, tip) => both(s => zs.flatMap(z => [A(at2(s, x, w), 1, z, w, h - 1, w, c), A(at2(s, x - 0.1, w + 0.2), 0, z - 0.1, w + 0.2, 1.2, w + 0.2, tip)]));
  const ears = (x, y, z, w, h, c, inner, tilt, tip) => both(s => [P([A(-w / 2, 0, -0.6, w, h, 1.2, c), A(-w / 2 + 0.7, h, -0.5, w - 1.4, 1, 1, tip || c), ...(inner ? [flat(-w / 2 + 0.7, 0.3, 0.45, w - 1.4, h - 1.1, 0.3, inner)] : [])], { pivot: [s * x, y, z], rot: [0, 0, -s * tilt], anim: [swing('z', 0.07, 2.6, s)] })]);
  // Ears that hang.
  const flops = (x, y, z, w, h, c, inner, drop) => both(s => [P([A(at2(s, 0, w), -h / 2, -0.6, w, h, 1.2, c), A(at2(s, w - 0.2, 0.9), -h / 2 + 0.5, -0.5, 0.9, h - 1, 1, c), flat(at2(s, 0.8, w - 1.4), -h / 2 + 0.7, 0.45, w - 1.4, h - 1.4, 0.3, inner)], { pivot: [s * x, y, z], rot: [0, -s * 0.25, -s * drop], anim: [swing('z', 0.14, 4.6, s > 0 ? 0 : Math.PI)] })]);
  const nod = (pivot, kids, more) => ({ pivot, anim: [swing('z', 0.1, 1.3), swing('y', 0.14, 0.7)], kids: kids || [], ...(more || {}) });
  const bell = (y, z, c) => [A(-3.4, y, z - 4, 6.8, 1.2, 5, c), A(-1, y - 1.6, z - 0.2, 2, 2, 2, '#ffd23a', 'plain', { pal: { y: '#ffd23a', h: '#fff2a8', d: '#a8761a' }, f: ['hy', 'yd'] })];
  const bloom = (x, y, z, c, m) => [...[[0, 1.1], [0, -1.1], [1.1, 0], [-1.1, 0]].map(([a, b]) => flat(x + a, y + b, z, 1.2, 1.2, 0.6, c)), flat(x, y, z + 0.15, 1.2, 1.2, 0.8, m || '#ffc93a')];
  // Standing on four feet.
  const four = (o) => [P([...blob(-4.6, 3, -5.8, 9.2, 7.6, 10, o.c, o.m), ...paws(1.2, [1.2, -5], 2.8, 4, o.leg || o.c, o.hoof), ...(o.more || [])], { kids: [P(o.head, nod(o.neck || [0, 9.2, 3], o.kids)), ...(o.tail || [])] })];
  // Sitting up, belly to the front.
  const sits = (o) => [P([...blob(-4.2, 0, -4, 8.4, 9, 7.6, o.c, o.m), flat(-2.6, 0.9, 3.3, 5.2, 6.6, 0.6, o.belly), ...both(s => [A(at2(s, 1.6, 3.2), 0, 0.8, 3.2, 2.4, 4.6, o.foot || o.c), ...(o.pad ? [flat(at2(s, 2.2, 2), 0.4, 5.2, 2, 1.4, 0.4, o.pad)] : [])]), ...(o.more || [])], { kids: [P(o.head, nod(o.neck || [0, 8.6, -1.6], o.kids)), ...(o.tail || [])] })];
  const arms = (y, z, h, c, tip, out, fwd) => both(s => [P([A(-1.1, -h, -1.1, 2.2, h, 2.2, c), A(-1.2, -h - 0.4, -1.2, 2.4, 1.6, 2.4, tip)], { pivot: [s * 3.9, y, z], rot: [-fwd, 0, s * out], anim: [swing('x', 0.1, 2.2, s)] })]);
  const beat = (s, amp, speed, lag) => swing('z', amp, speed, (s > 0 ? 0 : Math.PI) - (lag || 0));

  // The ones that are no pets by nature have plain faces and a mottled skin: `speck` scatters a skin's colours over a side.
  const speck = (w, h, seed, keys, draw) => { const g = grid(w, h, (x, y) => keys[Math.floor(Math.abs(Math.sin(x * 12.9898 + y * 78.233 + seed * 3.717) * 43758.5453) % 1 * keys.length)]).map(r => [...r]);
    for (const [x, y, s] of draw || []) [...s].forEach((q, i) => { if (q !== ' ' && g[y] && x + i < w) g[y][x + i] = q; }); return g.map(r => r.join('')); };
  const sk = (x, y, z, w, h, d, seed, [keys, pal], face) => { const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h)), D = Math.max(1, Math.round(d)); return B(x, y, z, w, h, d, pal.a, 'plain', { pal, f: speck(W, H, seed, keys, face), k: speck(W, H, seed + 3, keys), s: speck(D, H, seed + 5, keys), t: speck(W, D, seed + 7, keys), b: speck(W, D, seed + 9, keys) }); };
  const GHAST = ['aaaaabbbcd', { a: '#f1f1f4', b: '#e6e6eb', c: '#d9d9e0', d: '#fbfbfd', k: '#3c3c44', n: '#6d6d78', t: '#b4b9c6' }];
  const CRUST = ['aaaabbbcco', { a: '#4a170e', b: '#3a110a', c: '#5e2013', o: '#a8421a', x: '#2a0b06', y: '#ffc83a', r: '#e0461a' }];
  const GOURD = ['aabbaacaab', { a: '#dd8420', b: '#cc7318', c: '#ea9a38', x: '#2a1608', z: '#6b3a10' }];
  const NIGHT = ['aaaabbbccd', { a: '#46569c', b: '#3c4a8a', c: '#526299', d: '#6b7cc0' }];
  const SQUID = ['aaaaabbbbccccao', { a: '#2fa79c', b: '#2a998f', c: '#36b3a7', o: '#8ffbe0', k: '#0f3338', g: '#ffffff', n: '#5fe0cc', p: '#ff9fc0', x: '#125a55' }];
  const SAUR = ['aaaabbbccd', { a: '#3f8f5a', b: '#357d4e', c: '#4ca268', d: '#6fb87e', x: '#1d4a2e' }];
  const SHEET = ['aaaaaabbbc', { a: '#eceef8', b: '#dfe2f0', c: '#d0d4e6', k: '#23232f', v: '#55566e' }];
  // Two boxes with a surface in the same place would flicker: the later one grows by a hair.
  const steady = (p) => {
    p.boxes.forEach((b, j) => { for (let n = 0; n < 5 && p.boxes.slice(0, j).some(o => [0, 1, 2].some(i => Math.abs(o[i] - b[i]) < 0.02 || Math.abs(o[i] + o[i + 3] - b[i] - b[i + 3]) < 0.02)); n++) for (let i = 0; i < 3; i++) { b[i] -= 0.03; b[i + 3] += 0.06; } });
    (p.kids || []).forEach(steady);
  };
  const pets = [
    {
      id: 'mini_dragon', name: 'Mini Dragon', desc: 'The Ender Dragon, pocket size. Still thinks it owns the End.', mount: 'float', scale: 0.44, offset: [16, 7, -1],
      parts: [P([...blob(-4.2, -3, -5.6, 8.4, 7.4, 10, '#2c2a36', 'plain'), flat(-2.8, -2.4, 3.9, 5.6, 5.4, 0.8, '#6a5a86', [[0, 1, 'dddddd'], [0, 3, 'dddddd']], { d: '#58497a' }), ...paws(1.4, [0.6, -5], 2.6, 3, '#2c2a36', '#8d8a9c').map(b => [b[0], b[1] - 5, ...b.slice(2)]), ...[-4, -0.8].map(z => A(-0.7, 4, z, 1.4, 1.8, 2, '#9b6bd6'))], { anim: [bob(0.8, 1.7)], kids: [
        P([...head(10, 8.6, 7.4, '#33303f', [...eyes(1, 7, 3), [0, 6, 'pp'], [8, 6, 'pp'], [2, 0, 'l'], [6, 1, 'l']], { k: '#7a1fd0', n: '#e9a0ff', p: '#c46ad6', l: '#454154' }), flat(-2.4, -0.8, 5.8, 4.8, 3.2, 2.2, '#454154', [[1, 0, 'k'], [4, 0, 'k'], [2, 2, 'x']], { k: '#17151d', x: '#2a2733' }), A(-0.7, 7.6, 3.4, 1.4, 1.6, 1.8, '#9b6bd6'), A(-0.7, 7.6, 0.4, 1.4, 1.8, 1.8, '#9b6bd6')], nod([0, 3.6, 2.6],
          both(s => [P([A(-0.9, 0, -0.9, 1.8, 2.6, 1.8, '#a9a6b8', 'horn'), A(-0.6, 2.4, -1.7, 1.2, 2, 1.4, '#cfcddb', 'horn')], { pivot: [s * 3.2, 7, 0.4], rot: [-0.5, 0, -s * 0.3] }), P([A(at2(s, 0, 2.8), -0.9, -0.4, 2.8, 1.8, 0.8, '#4a4460'), A(at2(s, 2.6, 1), -0.5, -0.3, 1, 1, 0.6, '#9b6bd6')], { pivot: [s * 5.2, 4, 1.4], rot: [0, 0, s * 0.35], anim: [swing('z', 0.15, 3, s)] })]))),
        TAIL(4, (i) => [A(-1.7 + i * 0.3, -1.7 + i * 0.3, -3.4, 3.4 - i * 0.6, 3.4 - i * 0.6, 3.6, '#2c2a36'), i < 3 ? A(-0.5, 1.4 - i * 0.3, -2.6, 1, 1.3, 1.6, '#9b6bd6') : A(-2, -0.5, -5.2, 4, 1, 2.6, '#9b6bd6')], [0, 0.4, -5], 3.1, 0.22, 0.16),
        ...both(s => [P([A(at2(s, 0, 8), -0.6, 0, 8, 1.3, 1.3, '#a9a6b8', 'horn'), A(at2(s, 0, 8), -0.3, -6.4, 8, 0.6, 6.6, '#7a4fb8', 'membrane')], { pivot: [s * 2.4, 3.6, 0.6], rot: [0, 0, s * 0.35], anim: [beat(s, 0.4, 5)], kids: [P([A(at2(s, 0, 8), -0.5, 0, 8, 1.1, 1.1, '#a9a6b8', 'horn'), A(at2(s, 0, 7), -0.25, -5.2, 7, 0.5, 5.4, '#9566d6', 'membrane'), A(at2(s, 0, 4), -0.25, -6.4, 4, 0.5, 1.4, '#9566d6', 'membrane')], { pivot: [s * 7.8, 0, 0], rot: [0, 0, -s * 0.3], anim: [beat(s, 0.45, 5, 0.9)] })] })]),
      ] })],
      particles: [{ type: 'dragon_breath', rate: 3, pts: [[0, 4, 12]] }],
    },
    {
      id: 'bee', name: 'Bee', desc: 'Circles your head. Has not found a flower yet.', mount: 'orbit', scale: 0.5, offset: [13.4, 13],
      parts: [P([
        flat(-5, -4.4, -5, 10, 8.8, 10.4, '#ffcb3d', [...cute(10, 3), [4, 6, 'k  '], [5, 6, 'k'], [2, 0, 'YY']], { p: '#ff9a7a', Y: '#ffe07a', b: '#4a2c1e' }, { s: Array(9).fill('bbyybbyyyy'), l: Array(9).fill('bbyybbyyyy'), r: Array(9).fill('yyyybbyybb'), t: ['----------', '----------', '----------', '----------', 'bbbbbbbbbb', 'bbbbbbbbbb', '----------', '----------', 'bbbbbbbbbb', 'bbbbbbbbbb'], b: ['----------', '----------', '----------', '----------', 'bbbbbbbbbb', 'bbbbbbbbbb', '----------', '----------', 'bbbbbbbbbb', 'bbbbbbbbbb'], k: ['b'], pal: { ...INK, '-': '#ffcb3d', y: '#ffcb3d', p: '#ff9a7a', Y: '#ffe07a', b: '#4a2c1e' } }),
        A(-4, 4.2, -4, 8, 0.8, 1.9, '#4a2c1e'), A(-4, 4.2, -2.1, 8, 0.8, 1.9, '#ffd75e'), A(-4, 4.2, -0.2, 8, 0.8, 2, '#4a2c1e'), A(-4, 4.2, 1.8, 8, 0.8, 2.6, '#ffd75e'),
        A(-3.6, -3.4, -6, 7.2, 6.8, 1.2, '#ffcb3d'), A(-0.6, -0.8, -7.6, 1.2, 1.2, 1.8, '#3a2218'),
        ...[2, -0.6, -3.2].flatMap(z => both(s => [A(at2(s, 1.8, 1.2), -5.6, z, 1.2, 1.4, 1.2, '#4a2c1e')])),
      ], { anim: [bob(0.6, 3.4)], kids: [
        ...both(s => [P([A(-0.4, 0, -0.4, 0.8, 2.4, 0.8, '#4a2c1e'), A(-0.8, 2.2, 0, 1.6, 1.5, 1.6, '#4a2c1e')], { pivot: [s * 2.2, 4.4, 4], rot: [0.4, 0, -s * 0.3], anim: [swing('x', 0.15, 6, s)] })]),
        ...both(s => [P([A(at2(s, 0, 6.6), 0, -3.4, 6.6, 0.4, 4.8, '#e2f5ff', 'wing'), A(at2(s, 5.4, 2), 0, -2.6, 2, 0.4, 3.2, '#e2f5ff', 'wing'), A(at2(s, 0, 4.4), 0.1, -6, 4.4, 0.4, 3, '#d3ecfb', 'wing')], { pivot: [s * 1.6, 5, 0.4], rot: [0, s * 0.2, s * 0.25], alpha: 0.75, anim: [beat(s, 0.6, 40)] })]),
      ] })],
      particles: [{ type: 'honey', rate: 1, pts: [[0, -6, -3]] }],
    },
    {
      id: 'mini_ghast', name: 'Mini Ghast', desc: 'Small, sad and floating. Do not reflect its fireballs.', mount: 'float', scale: 0.46, offset: [13, 8, 0],
      parts: [P([sk(-6, -5, -5.5, 12, 11, 11, 31, GHAST, [[1, 4, 'k'], [2, 3, 'kkk'], [2, 4, 'nnn'], [7, 3, 'kkk'], [7, 4, 'nnn'], [10, 4, 'k'], [2, 5, 't'], [2, 6, 't'], [2, 7, 't'], [4, 5, 't'], [4, 6, 't'], [7, 5, 't'], [7, 6, 't'], [9, 5, 't'], [9, 6, 't'], [9, 7, 't'], [5, 7, 'kk'], [4, 8, 'knnk']]), sk(-5, 5.8, -4.5, 10, 0.9, 9, 32, GHAST), sk(-6.5, -4, -4.5, 13, 9, 9, 33, GHAST), sk(-5, -4, -6, 10, 9, 1, 34, GHAST)], { anim: [bob(1, 1.4), swing('z', 0.04, 1.1)], kids:
        [[-3.8, 3], [0, 3.4], [3.8, 3], [-3.8, -0.4], [0, -0.2], [3.8, -0.4], [-2.4, -3.6], [2.4, -3.6]].map(([x, z], i) => P([sk(-1.1, -3.6, -1.1, 2.2, 4, 2.2, 40 + i, GHAST)], { pivot: [x, -4.8, z], anim: [swing('x', 0.2, 2, i * 1.3)], kids: [P([sk(-0.9, -3 - i % 3, -0.9, 1.8, 3.2 + i % 3, 1.8, 50 + i, GHAST)], { pivot: [0, -3.4, 0], anim: [swing('x', 0.32, 2, i * 1.3 - 0.8)] })] })),
      })],
      particles: [{ type: 'cloud', rate: 1.2, pts: [[0, -16, 0], [4, -14, 3]] }],
    },
    {
      id: 'magma_cube', name: 'Magma Cube', desc: 'Hops beside you. Do not pet it.', mount: 'ground', scale: 0.52, hop: { h: 6, speed: 2.2 },
      parts: [
        P([A(-5, 0.4, -5, 10, 11.4, 10, '#ff9a1f', 'lava')]),
        // Plates of crust that come apart when it jumps.
        ...[0, 1, 2, 3].map(i => P([sk(-6 + (i === 3 ? 0.4 : 0), i * 3.1, -6 + (i === 3 ? 0.4 : 0), i === 3 ? 11.2 : 12, 2.6, i === 3 ? 11.2 : 12, 60 + i, CRUST, i === 2 ? [[1, 1, 'yry'], [8, 1, 'yry'], [1, 0, 'xxx'], [8, 0, 'xxx']] : [])], { anim: [{ t: 'hopstretch', amp: 0.25 + i * 0.35 }] })),
      ],
      particles: [{ type: 'flame', rate: 3, pts: [[0, 14, 0], [6, 6, 3], [-6, 6, -3]] }],
    },
    {
      id: 'mini_wither', name: 'Mini Wither', desc: 'Three heads, one bad mood. Mostly harmless at this size.', mount: 'float', scale: 0.46, offset: [13.5, 4, 0],
      parts: (() => {
        // Skulls go from charcoal on top to black at the jaw; the skeleton is black with a few pale chips.
        const pal = { a: '#2b2b2c', b: '#343435', c: '#222223', d: '#3f4040', e: '#1b1b1c', f: '#19191a', k: '#0b0b0c', m: '#565957', n: '#414a49', w: '#dfe3e3', v: '#b4baba' };
        const skull = (x, y, z, w, h, d, seed, face) => { const top = speck(w, d, seed, 'aabbccd'), side = (n, q) => speck(n, h, seed + q, 'aabbcc').map((r, i) => [...r].map((c, j) => (i > h - 3 ? 'ffe'[(j + i) % 3] : i > h / 2 - 1 ? 'ecee'[(j * 3 + i + q) % 4] : c)).join(''));
          return B(x, y, z, w, h, d, pal.a, 'plain', { pal, f: face, k: side(w, 3), s: side(d, 5), t: top, b: speck(w, d, seed + 9, 'ffe') }); };
        const bone = (x, y, z, w, h, d, seed) => sk(x, y, z, w, h, d, seed, ['ffffefffcffeffffeffn', { ...pal, a: pal.f }]);
        const FACE = ['abcabbca', 'cabdacba', 'cnmammnc', 'kkkmnkkk', 'mwwnmwwn', 'nnmmmmnn', 'eevwwvee', 'fekkkkef'], SMALL = ['nmbmmn', 'kkmnkk', 'wwnmww', 'nmmmmn', 'evwwve', 'fkkkkf'];
        return [P([bone(-10, -3, -1.5, 20, 3, 3, 70)], { anim: [bob(0.8, 1.5)], kids: [
          P([skull(-4, 0, -4, 8, 8, 8, 76, FACE)], { pivot: [0, 0.1, 0], anim: [swing('y', 0.16, 0.7), swing('x', 0.05, 1.3)] }),
          ...both(s => [P([skull(-3, 0, -3, 6, 6, 6, 80 + s, SMALL)], { pivot: [s * 9, -2.1, 0.2], anim: [swing('y', 0.24, 1.6, s), swing('x', 0.1, 2.1, s)] })]),
          P([bone(-1.5, -10, -1.5, 3, 10.4, 3, 71), ...[-3.4, -5.9, -8.4].map((y, i) => bone(-5.5, y, -1, 11, 1.8, 2.4, 72 + i))], { pivot: [0, -3, 0], rot: [0.16, 0, 0], anim: [swing('x', 0.06, 1.5)], kids: [
            P([bone(-1.4, -6, -1.4, 2.8, 6.4, 2.8, 82)], { pivot: [0, -9.8, 0], rot: [0.5, 0, 0], anim: [swing('x', 0.14, 1.5, -0.7)] })] }),
        ] })];
      })(),
      particles: [{ type: 'smoke', rate: 4, pts: [[0, -18, -4], [-9, 5, 0], [9, 5, 0]] }],
    },
    {
      id: 'fox', name: 'Fox', desc: 'Sits on your shoulder and steals your sweet berries.', mount: 'shoulder', scale: 0.42,
      parts: sits({ c: '#ef8a35', belly: '#fff6ea', foot: '#5a3324', neck: [0, 8.4, -1.4],
        more: both(s => [A(at2(s, 0.7, 2.1), 0, 3.4, 2.1, 6, 2, '#5a3324')]),
        head: [...head(10, 8.6, 7, '#f29440', [...eyes(1, 7, 3), [0, 5, 'w'], [9, 5, 'w'], [0, 6, 'pww    wwp'], [0, 7, 'wwww  wwww'], [3, 4, ''], [4, 0, 'oo'], [4, 1, 'oo']], { w: '#fff6ea', o: '#ffab5c' }, { s: mug(7, 9, [[0, 7, '      '], [4, 6, 'www'], [3, 7, 'wwww']]), l: mug(7, 9, [[4, 6, 'www'], [3, 7, 'wwww']]), r: mug(7, 9, [[0, 6, 'www'], [0, 7, 'wwww']]) }), ...muzzle(4, 3, 5.6, '#fff6ea', '#33201c'),
          // One sweet berry, for later.
          A(2.4, -1.4, 6.2, 2, 2, 2, '#d8283e', 'gem'), A(1.6, -0.2, 6.6, 1.2, 0.6, 0.6, '#4f8a34')],
        kids: ears(3.2, 7.2, 1.6, 3.4, 3, '#ef8a35', '#ffd9c4', 0.16, '#33201c'),
        tail: [P([], { pivot: [2, 1.6, -2.6], rot: [0.2, 0.9 + Math.PI, 0], kids: [TAIL(3, (i) => [...blob(-2 - (i === 1 ? 0.5 : 0), -1.8, -3.8, 4 + (i === 1 ? 1 : 0), 4 + (i === 1 ? 0.6 : 0), 4.4, i === 2 ? '#fff6ea' : '#ef8a35')], [0, 0.6, 0], 3.4, 0.14, 0.2)] })].map(p => ({ ...p, rot: [0, -2.2, 0] })) }),
      particles: [{ type: 'heart', rate: 0.4, pts: [[0, 21, 3]] }],
    },
    {
      id: 'snow_golem', name: 'Snow Golem', desc: 'Stands beside you and leaves snow wherever you stop.', mount: 'ground', scale: 0.56,
      parts: [
        P(blob(-6, 0, -6, 12, 9.4, 12, '#f0f7fa', 'snow')),
        P([...blob(-4.8, 0, -4.8, 9.6, 8, 9.6, '#f7fcfe', 'snow'), ...[5.2, 3, 0.8].map(y => A(-0.7, y, 4.6, 1.4, 1.3, 0.8, '#2e2826', 'stone'))], { pivot: [0, 8.8, 0], anim: [swing('y', 0.1, 1.2)], kids: [
          P([sk(-5.5, 0, -5, 11, 9, 10, 90, GOURD, [[2, 1, 'x'], [8, 1, 'x'], [1, 2, 'xxx'], [7, 2, 'xxx'], [1, 3, 'xzx'], [7, 3, 'xzx'], [5, 4, 'x'], [1, 5, 'x'], [9, 5, 'x'], [1, 6, 'xxxxxxxxx'], [2, 7, 'zx xzx xz']]), sk(-4.5, 8.8, -4, 9, 0.9, 8, 91, GOURD), A(-1, 9.4, -1, 2, 2.2, 2, '#5d7a34', 'bark')], { pivot: [0, 7.8, 0], anim: [swing('y', 0.25, 1.2)] }),
          ...both(s => [P([A(at2(s, 0, 8), -0.6, -0.6, 8, 1.2, 1.2, '#6b4d2e', 'bark'), A(at2(s, 5.2, 1), 0.4, -0.5, 1, 2.6, 1, '#7a5a38', 'bark'), A(at2(s, 7.2, 2), 0.2, -0.4, 2, 0.9, 0.9, '#7a5a38', 'bark'), A(at2(s, 7, 0.9), -0.5, 0.4, 0.9, 0.9, 1.8, '#7a5a38', 'bark')], { pivot: [s * 4, 5.4, 0], rot: [0, 0, s * 0.35], anim: [beat(s, 0.12, 2)] })]),
        ] }),
      ],
      particles: [{ type: 'snowflake', rate: 5, pts: [[0, 32, 0], [-7, 18, 3], [7, 18, -3]] }],
    },
    {
      id: 'parrot', name: 'Parrot', desc: 'Dances to any disc. Repeats what the creeper said.', mount: 'shoulder', scale: 0.44,
      parts: [P([...blob(-3.9, 1.4, -3.6, 7.8, 8.4, 7.4, '#e8352e'), flat(-2.4, 2, 3.5, 4.8, 6, 0.5, '#ff6a52'), ...both(s => [A(at2(s, 1, 1.4), 0, 0.4, 1.4, 1.6, 1.4, '#8d8a86'), A(at2(s, 0.7, 2), 0, 0.6, 2, 0.7, 2.6, '#a8a5a0')])], { kids: [
        P([...head(9, 8.4, 7.4, '#f0403a', [[0, 2, 'www   www'], [0, 3, 'www   www'], [0, 4, 'www   www'], [0, 5, 'www   www'], ...eyes(1, 6, 2), [0, 6, 'pp     pp']], { w: '#fff8f0', p: '#ff9a8a' }), A(-1.6, 0.6, 6, 3.2, 3, 2, '#fff0d2'), A(-1.2, 2.2, 7.4, 2.4, 1.2, 1.2, '#fff0d2'), A(-1, -0.4, 5.8, 2, 1.4, 1.6, '#3a3230')], nod([0, 8.8, -2.4], [P([A(-0.9, 0, -1, 1.8, 2.4, 1.8, '#ff6a52'), A(-0.7, 1.4, -2.2, 1.4, 2, 1.6, '#ffb03a')], { pivot: [0, 7.4, 3.2], rot: [-0.25, 0, 0], anim: [swing('x', 0.2, 3)] })])),
        ...both(s => [P([A(at2(s, 0, 1.3), -3.4, -2.6, 1.3, 3.6, 5.4, '#e8352e'), A(at2(s, 0, 1.3), -5, -3, 1.3, 1.8, 5, '#ffc93a'), A(at2(s, 0, 1.2), -7, -3.4, 1.2, 2.2, 4.4, '#2f7fe0')], { pivot: [s * 3.8, 8.6, 0], rot: [0.15, 0, s * 0.14], anim: [beat(s, 0.12, 4)] })]),
        P([A(-1.6, -0.6, -6, 3.2, 1, 6, '#2f7fe0'), A(-1, -0.2, -7.6, 2, 0.9, 7, '#e8352e')], { pivot: [0, 2.6, -2.8], rot: [0.55, 0, 0], anim: [swing('x', 0.1, 2.6)] }),
      ] })],
      particles: [{ type: 'note', rate: 1.5, pts: [[0, 20, 2]] }],
    },
    {
      id: 'axolotl', name: 'Axolotl', desc: 'Swims through air. Plays dead when you do.', mount: 'float', scale: 0.46, offset: [13, 3, 0],
      parts: [P([...blob(-3.6, -2.6, -8, 7.2, 5.2, 9, '#ffb3d4'), A(-0.4, 2.2, -8, 0.8, 1.6, 8, '#f07ab4')], { anim: [bob(0.7, 1.6)], kids: [
        P([...head(12, 8, 7.4, '#ffc0dc', [...eyes(1, 9, 2), [0, 5, 'pp'], [10, 5, 'pp'], [4, 5, 'x  x'], [5, 6, 'xx']], { p: '#ff86b4', x: '#c2558c' })], nod([0, -1.8, 0.6], both(s => [[6, 0.75], [4, 0.15], [1.8, -0.4]].map(([y, a], i) => P([A(at2(s, 0, 4), -0.5, -0.5, 4, 1.1, 1, '#f07ab4'), ...[0.6, 2, 3.2].flatMap(x => [A(at2(s, x, 0.8), 0.5, -0.4, 0.8, 1.1, 0.8, '#e0529c'), A(at2(s, x, 0.8), -1.5, -0.4, 0.8, 1.1, 0.8, '#e0529c')])], { pivot: [s * 5.8, y, 0.4], rot: [0, s * 0.35, s * a], anim: [swing('z', 0.14, 2.2, i + (s > 0 ? 0 : 3))] }))))),
        ...both(s => [1.4, -5.4].map((z, i) => P([A(at2(s, 0, 3), -1, -1, 3, 1.3, 1.8, '#ffb3d4'), A(at2(s, 2.4, 1), -0.9, -1.2, 1, 1, 2.2, '#f07ab4')], { pivot: [s * 3.2, -1.8, z - 1.4], rot: [0, s * 0.3, -s * 0.5], anim: [swing('y', 0.35, 3, i * 2)] }))),
        TAIL(4, (i) => [A(-1.3 + i * 0.2, -1.8 + i * 0.3, -3.6, 2.6 - i * 0.4, 3.4 - i * 0.5, 3.8, '#ffb3d4'), A(-0.35, 1.2 - i * 0.2, -3.6, 0.7, 1.8, 3.8, '#f07ab4'), A(-0.35, -3 + i * 0.4, -3.6, 0.7, 1.5, 3.8, '#f07ab4')], [0, 0.2, -7.6], 3.4, 0.24, 0),
      ] })],
      particles: [{ type: 'rain', rate: 2, pts: [[0, -5, -4], [3, -5, 2]] }],
    },
    {
      // A creeper as it is in the game: mottled, unsmiling, and always a little about to go off.
      id: 'mini_creeper', name: 'Mini Creeper', desc: 'Follows you home. Swells up when it is happy.', mount: 'ground', scale: 0.54,
      parts: (() => {
        const pal = { a: '#4f9e3f', b: '#5fb54c', c: '#3f8433', d: '#82cc70', e: '#a9dc9a', f: '#326b29', k: '#0d120b', m: '#1d2a19' };
        const skin = (w, h, seed, draw) => { const g = grid(w, h, (x, y) => { const n = (x * 37 + y * 71 + seed * 53 + x * y * 13 + ((x * x + seed) % 7) * 5) % 19; return n < 5 ? 'a' : n < 10 ? 'b' : n < 13 ? 'c' : n < 16 ? 'd' : n < 17 ? 'e' : 'f'; }).map(r => [...r]);
          for (const [x, y, s] of draw || []) [...s].forEach((q, i) => { if (q !== ' ') g[y][x + i] = q; }); return g.map(r => r.join('')); };
        const box = (x, y, z, w, h, d, seed, f) => B(x, y, z, w, h, d, '#5fb54c', 'plain', { pal, f: skin(w, h, seed, f), k: skin(w, h, seed + 3), s: skin(d, h, seed + 5), t: skin(w, d, seed + 7), b: skin(w, d, seed + 9) });
        const FACE = [[1, 2, 'kk  kk'], [1, 3, 'km  mk'], [3, 4, 'kk'], [2, 5, 'kkkk'], [2, 6, 'kkkk'], [2, 7, 'k  k']];
        return [
          ...[[-2, 3], [2, 3], [-2, -3], [2, -3]].map(([x, z], i) => P([box(-2, -5, -2, 4, 5, 4, i, [[0, 4, 'kfkf']])], { pivot: [x, 5, z], anim: [swing('x', 0.2, 3, i % 3 ? Math.PI : 0)] })),
          P([box(-4, 5, -2, 8, 10, 4, 11)], { anim: [{ t: 'pulse', amp: 0.04, speed: 2 }] }),
          P([box(-4, 0, -4, 8, 8, 8, 21, FACE)], { pivot: [0, 15, 0], rot: [0.06, 0, 0], anim: [swing('y', 0.3, 0.9), { t: 'pulse', amp: 0.04, speed: 2 }] }),
        ];
      })(),
      particles: [{ type: 'smoke', rate: 2.5, pts: [[0, 24, 0]] }],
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
      id: 'phantom', name: 'Mini Phantom', desc: 'Go to sleep. It has been three days.', mount: 'orbit', scale: 0.42, offset: [15, 11],
      parts: [P([sk(-3, -2, -7, 6, 3.6, 9, 100, NIGHT), ...[-6, -4, -2, 0].map(z => A(-0.6, 1.4, z, 1.2, 0.9, 1.2, '#8f93b8', 'horn')), ...both(s => [-5.4, -3, -0.6].map(z => A(at2(s, 1.6, 1.6), -2.3, z, 1.6, 0.6, 1, '#8f93b8', 'horn')))], { anim: [bob(1, 2), swing('x', 0.08, 2)], kids: [
        P([sk(-3.8, -1.4, -0.6, 7.6, 3.8, 6, 101, NIGHT), sk(-3, -2.2, 0.4, 6, 1, 4.8, 102, NIGHT), ...both(s => [A(at2(s, 1.2, 2.2), 0.1, 5, 2.2, 1, 0.8, '#7dff4a', 'glow'), A(at2(s, 1, 2.8), 1.1, 4.6, 2.8, 0.8, 1.2, '#2c376e')]), ...[-1.6, 0.8].map(x => A(x, -1.9, 5, 0.8, 0.9, 0.6, '#cfd3e6'))], { pivot: [0, -0.4, 2], anim: [swing('y', 0.14, 0.8), swing('x', 0.06, 2)] }),
        ...both(s => [P([sk(at2(s, 0, 6), -0.5, -6, 6, 1, 7, 103, NIGHT), A(at2(s, 0, 6), -0.7, 0.4, 6, 1.3, 1, '#8f93b8', 'horn'), A(at2(s, 3, 0.7), -0.65, -5.6, 0.7, 1.3, 6, '#7a7fa6', 'horn')], { pivot: [s * 2.6, 0.8, 0], rot: [0, 0, s * 0.12], anim: [beat(s, 0.4, 3.4)], kids: [P([sk(at2(s, 0, 7.4), -0.4, -5.2, 7.4, 0.8, 6, 104, NIGHT), A(at2(s, 0, 7.4), -0.6, 0.2, 7.4, 1.1, 0.9, '#8f93b8', 'horn'), A(at2(s, 3.4, 0.7), -0.55, -5, 0.7, 1.1, 5.4, '#7a7fa6', 'horn')], { pivot: [s * 5.8, 0, 0], anim: [beat(s, 0.5, 3.4, 0.9)] })] })]),
        TAIL(3, (i) => [sk(-1.1 + i * 0.25, -0.9 + i * 0.2, -4, 2.2 - i * 0.5, 1.8 - i * 0.4, 4.2, 105 + i, NIGHT)], [0, 0, -6.6], 3.8, 0.18, 0.08),
      ] })],
      particles: [{ type: 'smoke', rate: 2, pts: [[13, 0, -4], [-13, 0, -4]] }],
    },
    {
      id: 'cat', name: 'Cat', desc: 'Keeps creepers away. Brings you a rabbit foot instead.', mount: 'ground', scale: 0.44,
      parts: four({ c: '#2f2e3a', hoof: '#ffffff', more: [flat(-2.6, 3.6, 3.7, 5.2, 5, 0.7, '#ffffff'), flat(-2.4, 2.8, -4, 4.8, 0.5, 7, '#ffffff')],
        head: [...head(10, 9, 7, '#353442', [[1, 2, 'www  www'], [0, 3, 'wwwwwwwwww'], [0, 4, 'wwwwwwwwww'], [0, 5, 'wwwwwwwwww'], [0, 6, 'wwwwwwwwww'], [0, 7, 'wwwwwwwwww'], [0, 8, 'wwwwwwwwww'], [4, 3, '--'], [1, 3, 'gkk  gkk'], [1, 4, 'kkk  kkk'], [1, 5, 'kkn  kkn'], [0, 6, 'pp'], [8, 6, 'pp']], { k: '#1d1b22', g: '#a9d8ff', n: '#6a5a78', w: '#ffffff' }), ...muzzle(4, 3, 5.6, '#ffffff', '#ff8fa3'), ...both(s => [A(at2(s, 2.4, 3.4), 0.6, 5.9, 3.4, 0.35, 0.35, '#e8e6ef'), A(at2(s, 2.4, 3), -0.4, 5.9, 3, 0.35, 0.35, '#e8e6ef')]), ...bell(-2, 4.6, '#ff5a72')],
        kids: ears(3.2, 7.6, 1.8, 3.4, 2.8, '#353442', '#ff9fae', 0.12),
        tail: [P([A(-0.9, 0, -0.9, 1.8, 5, 1.8, '#2f2e3a')], { pivot: [0, 9, -5], rot: [-0.7, 0, 0], anim: [swing('z', 0.3, 1.8)], kids: [P([A(-0.9, 0, -0.9, 1.8, 4.4, 1.8, '#2f2e3a')], { pivot: [0, 4.6, 0], rot: [0.5, 0, 0], anim: [swing('z', 0.35, 1.8, -0.8)], kids: [P([A(-1, 0, -1, 2, 2.8, 2, '#ffffff')], { pivot: [0, 4.2, 0], rot: [0.6, 0, 0], anim: [swing('z', 0.4, 1.8, -1.6)] })] })] })] }),
    },
    {
      id: 'chicken', name: 'Chicken', desc: 'No jockey. The seat is free.', mount: 'shoulder', scale: 0.44,
      parts: [P([...blob(-4.2, 1.4, -4.6, 8.4, 7.4, 8.8, '#fffdf6'), ...both(s => [A(at2(s, 1.2, 1), 0, 0, 1, 1.8, 1, '#ffab2e'), A(at2(s, 0.6, 2.2), 0, 0.2, 2.2, 0.7, 2.8, '#ffab2e')])], { kids: [
        P([...head(9, 8.4, 7, '#ffffff', [...eyes(1, 6, 2), [0, 5, 'pp'], [7, 5, 'pp']], { g: '#b4cdf0' }), A(-1.6, 1, 5.6, 3.2, 1.9, 2.2, '#ffab2e'), A(-1.2, 0.4, 5.6, 2.4, 0.8, 1.6, '#e88c1a'), A(-0.9, -1.6, 5.7, 1.8, 2, 1, '#ef3b46'), A(-0.8, 7.6, 3.4, 1.6, 1.8, 1.8, '#ef3b46'), A(-0.8, 7.6, 1.4, 1.6, 2.6, 2, '#ef3b46'), A(-0.8, 7.6, -0.6, 1.6, 1.6, 2, '#ef3b46')], nod([0, 7.6, -1.2])),
        ...both(s => [P([A(at2(s, 0, 1.3), -4.4, -3, 1.3, 4.6, 5.6, '#f3efe4'), A(at2(s, 0, 1.2), -5.2, -3.8, 1.2, 2, 4, '#e4dfd2')], { pivot: [s * 4.1, 7.4, 0], rot: [0, 0, s * 0.12], anim: [beat(s, 0.16, 5)] })]),
        P([A(-2, 0, -2, 4, 3.4, 2.4, '#f3efe4'), A(-1.2, 2.6, -2.8, 2.4, 2, 2, '#ffffff')], { pivot: [0, 6, -3.8], rot: [-0.35, 0, 0], anim: [swing('x', 0.12, 4)] }),
      ] })],
    },
    {
      id: 'panda', name: 'Panda', desc: 'Sneezed once. Has been apologising with bamboo ever since.', mount: 'ground', scale: 0.46,
      parts: sits({ c: '#fbfaf6', belly: '#ffffff', foot: '#2c2b33', pad: '#ffb0bc', more: [A(-4.4, 5.6, -4.2, 8.8, 3, 8.5, '#2c2b33')] /* chest */,
        head: [...head(12, 9.6, 8, '#ffffff', [[2, 4, 'kkk'], [7, 4, 'kkk'], [1, 5, 'kkgk'], [7, 5, 'kgkk'], [1, 6, 'kkk'], [8, 6, 'kkk'], [0, 7, 'pp'], [10, 7, 'pp']], { k: '#1d1b22' }), ...muzzle(4, 3, 6.6, '#ffffff', '#2c2b33')],
        neck: [0, 8.8, -3], kids: both(s => [P(blob(-1.9, 0, -1, 3.8, 3.4, 2.4, '#2c2b33'), { pivot: [s * 4.6, 7, 2], rot: [0, 0, -s * 0.35], anim: [swing('z', 0.08, 2.4, s)] })]),
        tail: [...arms(7.4, 1.6, 4.6, '#2c2b33', '#2c2b33', -0.15, 0.95), P([A(-0.7, -3, -0.7, 1.4, 8.6, 1.4, '#7ac943', 'plain', { pal: { a: '#7ac943', b: '#4f9a2c' }, s: ['a', 'a', 'b', 'a', 'a', 'b', 'a', 'a'], f: ['a', 'a', 'b', 'a', 'a', 'b', 'a', 'a'] }), A(0.5, 3.4, -0.4, 2.6, 0.9, 1, '#9be05e'), A(-2.8, 1.4, -0.4, 2.2, 0.9, 1, '#9be05e')], { pivot: [3.4, 4.2, 6.2], rot: [0.1, 0, -0.35], anim: [swing('z', 0.1, 2.2)] }), P(blob(-1.4, -1.2, -1.4, 2.8, 2.6, 2.4, '#ffffff'), { pivot: [0, 1.6, -4.2] })] }),
    },
    {
      id: 'bat', name: 'Bat', desc: 'Useless, says everyone. Adorable, says the bat.', mount: 'float', scale: 0.46, offset: [13.5, 5, 0],
      parts: [P([...blob(-3.2, -6.4, -2.4, 6.4, 6.4, 5, '#7a5640'), flat(-2, -5.6, 2.3, 4, 4.8, 0.5, '#d9b48c'), ...both(s => [A(at2(s, 0.6, 1.8), -7.6, 0, 1.8, 1.6, 2, '#5a3d2c')])], { anim: [bob(1, 3)], kids: [
        P([...head(10, 8.6, 7, '#8a6249', [...cute(10, 2), [2, 0, 'll']], { l: '#a37a5e' }), ...muzzle(3.4, 2.6, 5.6, '#e3c09a', '#ff8fa3')], nod([0, -0.4, -2.6], ears(3, 7.2, 1.8, 4.4, 5.4, '#7a5640', '#ffb0bc', 0.3))),
        ...both(s => [P([A(at2(s, 0, 7), -0.6, -0.5, 7, 1.2, 1, '#5a3d2c'), A(at2(s, 0, 7), -5.4, -0.3, 7, 5, 0.6, '#9a6f55'), A(at2(s, 1, 2), -6.4, -0.3, 2, 1.2, 0.6, '#9a6f55'), A(at2(s, 4.6, 2), -6.4, -0.3, 2, 1.2, 0.6, '#9a6f55')], { pivot: [s * 3, -1.6, -0.6], rot: [0, s * 0.2, s * 0.1], anim: [swing('y', 0.45, 9, s > 0 ? 0 : Math.PI)], kids: [P([A(at2(s, 0, 7), -0.5, -0.4, 7, 1, 0.9, '#5a3d2c'), A(at2(s, 0, 5), -4.6, -0.3, 5, 4.4, 0.6, '#ad8064'), A(at2(s, 5, 1.6), -2.6, -0.3, 1.6, 2.4, 0.6, '#ad8064'), A(at2(s, 1.4, 2), -5.6, -0.3, 2, 1.2, 0.6, '#ad8064')], { pivot: [s * 6.8, 0, 0], anim: [swing('y', 0.5, 9, (s > 0 ? 0 : Math.PI) - 0.8)] })] })]),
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
      id: 'glow_squid', name: 'Glow Squid', desc: 'Won one vote, never stopped shining about it.', mount: 'float', scale: 0.46, offset: [13.5, 6, 0],
      parts: [P([sk(-5, -5, -4.8, 10, 11, 9.6, 110, SQUID, [[0, 3, 'aaaaaaaaaa'], [0, 4, 'aaaaaaaaaa'], [0, 5, 'aaaaaaaaaa'], [0, 6, 'aaaaaaaaaa'], [0, 7, 'aaaaaaaaaa'], [0, 8, 'aaaaaaaaaa'], ...eyes(1, 7, 4), [0, 7, 'pp'], [8, 7, 'pp'], [3, 7, 'x  x'], [4, 8, 'xx']]), sk(-5.5, -4, -3.8, 11, 9, 7.6, 111, SQUID), sk(-4, 5.8, -3.8, 8, 1.4, 7.6, 112, SQUID), sk(-2.4, 7, -2.4, 4.8, 1, 4.8, 113, SQUID), sk(-4, -4, -5.4, 8, 9, 0.8, 114, SQUID)], { anim: [bob(1, 1.7), swing('z', 0.07, 1.2)], kids: [
        // Two soft fins, always waving.
        ...both(s => [P([A(at2(s, 0, 2.6), -1.6, -0.6, 2.6, 3.2, 1.2, '#48d1c3'), A(at2(s, 2.4, 1), -0.9, -0.5, 1, 1.9, 1, '#a9ffe9', 'glow')], { pivot: [s * 5.2, 3.4, -0.6], rot: [0, 0, s * 0.35], anim: [beat(s, 0.3, 3.2)] })]),
        ...Array.from({ length: 8 }, (_, i) => { const a = i / 8 * TAU; return P([sk(-0.9, -4.4, -0.9, 1.8, 4.6, 1.8, 115 + i, SQUID)], { pivot: [Math.sin(a) * 3.5, -4.8, Math.cos(a) * 3.4], rot: [Math.cos(a) * -0.18, 0, Math.sin(a) * 0.18], anim: [swing('x', 0.16, 2.6, i)], kids: [P([sk(-0.8, -3, -0.8, 1.6, 3.2, 1.6, 125 + i, SQUID), A(-0.9, -4, -0.9, 1.8, 1.3, 1.8, '#a9ffe9', 'glow')], { pivot: [0, -4.2, 0], anim: [swing('x', 0.26, 2.6, i - 0.8)] })] }); })] })],
      particles: [{ type: 'end_rod', rate: 2.5, pts: [[7, 2, 6], [-7, 5, 6], [0, -14, 0]] }],
    },
    {
      id: 'piglet', name: 'Piglet', desc: 'Follows anyone with a carrot. You have no carrot.', mount: 'ground', scale: 0.44,
      parts: four({ c: '#ffb6c4', hoof: '#c4667c', more: [flat(at2(1, 4.5, 0.4), 5, -3.4, 0.4, 3, 3.4, '#ffb6c4', [], {}, { l: null, r: ['-bb', 'bbb', 'bb-'], pal: { '-': '#ffb6c4', b: '#a8755a' } })],
        head: [...head(10, 9, 7, '#ffc2ce', cute(10, 3), { p: '#ff86a0' }), flat(-2.5, 0.2, 5.6, 5, 3.4, 1.9, '#ff93a8', [[1, 1, 'n'], [3, 1, 'n']], { n: '#b04a66' }), A(-1, -0.5, 5.8, 2, 0.6, 0.5, '#c4667c'), ...bloom(-4.2, 7, 5.7, '#ffffff'), ...bell(-2, 4.6, '#6fb7ff')],
        kids: flops(3.4, 8, 3, 3.6, 3.2, '#ffa6b8', '#ff86a0', 0.7),
        tail: [P([A(-0.6, 0, -1.4, 1.2, 1.2, 1.6, '#ff93a8'), A(-0.6, 1, -2.4, 1.2, 1.6, 1.2, '#ff93a8'), A(0.4, 1.6, -2.4, 1.2, 1.2, 1.2, '#ff93a8'), A(0.4, 0.4, -3, 1.2, 1.2, 1, '#ff93a8')], { pivot: [0, 8, -5.8], anim: [swing('z', 0.5, 7)] })] }),
    },
    {
      id: 'calf', name: 'Calf', desc: 'Moos at doors until somebody opens them.', mount: 'ground', scale: 0.44,
      parts: four({ c: '#fffaf2', leg: '#fffaf2', hoof: '#4a332a', more: [...both(s => [A(at2(s, 4.4, 0.5), 5.6, s > 0 ? -4 : -1.6, 0.5, 4, 4.2, '#7a4c36')]), A(-2.6, 10.3, -4.4, 5, 0.6, 5, '#7a4c36'), A(-3.4, 5, -6.1, 4, 4, 0.5, '#7a4c36')],
        head: [...head(10, 9, 7, '#8a583f', [[3, 0, 'wwww'], [4, 1, 'ww'], [4, 2, 'ww'], [4, 3, 'ww'], [4, 4, 'ww'], ...cute(10, 3)], { w: '#fffaf2', p: '#ff9f98' }), flat(-3, -0.8, 5.6, 6, 3.4, 1.9, '#ffc2b8', [[1, 0, 'n'], [4, 0, 'n'], [2, 2, 'xx']], { n: '#b0605c', x: '#d98a84' }), A(-1.6, 7.8, 2.6, 3.2, 1.8, 3.4, '#fffaf2'), A(-1, 6.6, 5.6, 2, 1.8, 0.8, '#fffaf2'), ...bell(-2, 4.6, '#ffb03a')],
        kids: [...both(s => [P([A(-0.8, 0, -0.8, 1.6, 1.6, 1.6, '#f3e2c4'), A(-0.5, 1.4, -0.5, 1, 1, 1, '#cbb088')], { pivot: [s * 3.2, 7.8, 2.4], rot: [0, 0, -s * 0.2] })]), ...flops(4.9, 5.8, 1.6, 4, 2.6, '#8a583f', '#ffb6ac', 0.25)],
        tail: [P([A(-0.5, -4, -0.6, 1, 4.2, 1, '#fffaf2'), A(-0.9, -6, -1, 1.8, 2.4, 1.8, '#7a4c36')], { pivot: [0, 9.6, -6], rot: [0.35, 0, 0], anim: [swing('z', 0.4, 3)] })] }),
    },
    {
      id: 'bunny', name: 'Bunny', desc: 'Ate your carrots. Regrets nothing.', mount: 'ground', scale: 0.44, hop: { speed: 3.2, h: 3 },
      parts: sits({ c: '#e3bd93', belly: '#fff4e4', foot: '#fff4e4', pad: '#ffb0bc',
        head: [...head(10, 8.8, 7, '#ecc9a0', [...cute(10, 3), [3, 7, 'wwww'], [3, 8, 'wwww'], [4, 0, 'ww'], [4, 1, 'ww']], { w: '#fff4e4' }), ...muzzle(4, 3, 5.6, '#fff4e4', '#ff8fa3'), flat(-0.9, -1.1, 6, 1.8, 0.9, 0.7, '#ffffff'), ...bloom(-3.6, 6.6, 5.8, '#a9d4ff')],
        kids: both(s => [P([A(-1.4, 0, -0.6, 2.8, 5, 1.2, '#e3bd93'), flat(-0.7, 0.4, 0.45, 1.4, 4.6, 0.3, '#ffb0bc')], { pivot: [s * 2.2, 7.6, 1.6], rot: [-0.12, 0, -s * 0.14], anim: [swing('x', 0.12, 4, s)], kids: [P([A(-1.3, 0, -0.6, 2.6, 3.8, 1.2, '#e3bd93'), A(-0.8, 3.6, -0.5, 1.6, 0.9, 1, '#e3bd93'), flat(-0.7, 0, 0.45, 1.4, 3, 0.3, '#ffb0bc')], { pivot: [0, 4.8, 0], rot: [s > 0 ? 1.7 : 0.1, 0, 0], anim: [swing('x', 0.16, 4, s - 0.6)] })] })]),
        tail: [...arms(5.6, 2.6, 3.4, '#ecc9a0', '#fff4e4', -0.1, 0.5), P(blob(-2, -1.6, -2.6, 4, 3.8, 3.4, '#ffffff'), { pivot: [0, 2.6, -4], anim: [swing('y', 0.3, 9)] })] }),
    },
    {
      id: 'tortoise', name: 'Tortoise', desc: 'Will arrive shortly. Has been arriving since Tuesday.', mount: 'ground', scale: 0.48,
      parts: [P([A(-5.6, 2, -6.4, 11.2, 1.8, 11.4, '#f0dfa6'), flat(-5.2, 3.4, -6, 10.4, 3.4, 10.6, '#7aa84a', ['--------', 'd--dd--d', 'd--dd--d'].flatMap((r, i) => [[1, i, r]]), { d: '#5b8a36', l: '#a5cf6a' }, { s: ['-ll--ll--ll', 'd--dd--dd--', 'd--dd--dd--'], k: ['-ll--ll--', 'd--dd--dd', 'd--dd--dd'] }), flat(-4.2, 6.6, -5, 8.4, 2, 8.6, '#8cba58', [], { d: '#5b8a36', l: '#b7dd7e' }, { t: ['dddddddd', 'd-ll-lld', 'd-------', 'dddddddd', 'd-ll-lld', 'd------d', 'd-ll-lld', 'dddddddd'] }), A(-2.6, 8.4, -3.4, 5.2, 0.9, 5.4, '#a5cf6a'),
        // Somebody planted something.
        A(-0.3, 9, -0.9, 0.6, 2.4, 0.6, '#4f9a3c'), ...both(s => [A(at2(s, 0.2, 1.8), 9.8, -1, 1.8, 0.5, 1, '#6fc052')]), ...[[0, 1.2], [0, -1.2], [1.2, 0], [-1.2, 0]].map(([a, b]) => flat(-0.7 + a, 11.2, -1.3 + b, 1.4, 0.7, 1.4, '#ff9ec4')), flat(-0.7, 11.4, -1.3, 1.4, 0.8, 1.4, '#ffd23a'),
        ...both(s => [2, -5.4].flatMap(z => [A(at2(s, 3, 3), 0, z, 3, 3, 3, '#b3cc7a'), flat(at2(s, 3.3, 2.4), 0, z + 2.8, 2.4, 0.8, 0.5, '#f3efd0')])), A(-0.7, 2.2, -7.6, 1.4, 1.2, 1.6, '#b3cc7a')], { kids: [
        P([...head(9, 7.8, 6.6, '#c3da8a', [...eyes(1, 6, 2), [0, 5, 'pp'], [7, 5, 'pp'], [3, 5, 'x x'], [4, 6, 'x']], { x: '#7a9448' })], { pivot: [0, 3, 5.6], anim: [swing('y', 0.22, 0.6), swing('x', 0.08, 0.9)] }),
      ] })],
    },
    {
      id: 'tree_frog', name: 'Tree Frog', desc: 'One lime green opinion, repeated all night.', mount: 'shoulder', scale: 0.46,
      parts: [P([...blob(-5, 0.6, -4.6, 10, 5.4, 8.8, '#6fd84a'), flat(-4.6, 0.4, -4, 9.2, 2, 8.3, '#fdf8d0'),
        flat(-5, 2.4, 3.4, 10, 3.8, 1.2, '#7fe45a', [[0, 1, 'pp'], [8, 1, 'pp'], [2, 1, 'x    x'], [3, 2, 'xxxx']], { x: '#2f7a24', p: '#ff9a9a' }),
        ...both(s => [A(at2(s, 4, 2.4), 0.6, -4.4, 2.4, 3.6, 4.6, '#58c23a'), A(at2(s, 4.2, 2.3), 0.4, -4.2, 2.3, 1.6, 4, '#4a9cf0'), flat(at2(s, 3.4, 3.4), 0, -1, 3.4, 0.9, 2, '#ff9a3a'), flat(at2(s, 2.6, 3.2), 0, 3.6, 3.2, 0.9, 2.2, '#ff9a3a'), A(at2(s, 3.2, 1.8), 0.6, 2.4, 1.8, 2.4, 1.8, '#58c23a'),
          flat(at2(s, 1.3, 3.6), 5.2, 0.4, 3.6, 3.8, 3.8, '#ff5a40', [[0, 0, '----'], [0, 1, 'gkk-'], [0, 2, 'kkk-'], [0, 3, 'kkn-']], { '-': '#ff5a40', k: '#1c1012', n: '#8a3020' }), A(at2(s, 1.1, 4), 8.4, 0.2, 4, 0.9, 3.6, '#6fd84a')]),
      ], { anim: [{ t: 'pulse', amp: 0.035, speed: 3.4 }], kids: [P([A(-0.4, 0, -0.4, 0.8, 1.2, 0.8, '#4f9a2c'), ...both(s => [A(at2(s, 0, 2), 1, -0.8, 2, 0.5, 1.6, '#8fd84a')])], { pivot: [0, 6, -1.4], anim: [swing('z', 0.2, 2)] })] })],
    },
    {
      id: 'penguin', name: 'Penguin', desc: 'Overdressed for every occasion.', mount: 'ground', scale: 0.48,
      parts: [P([...blob(-4.6, 0.6, -4, 9.2, 9.4, 7.8, '#39405a'), flat(-3.2, 1, 3.5, 6.4, 8, 0.6, '#ffffff'), ...both(s => [A(at2(s, 0.7, 3.4), 0, 1, 3.4, 1.2, 4.6, '#ffa636')]), A(-1.6, 1.4, -5, 3.2, 1.4, 1.6, '#2c3247')], { kids: [
        P([...head(11, 9.4, 8, '#424a68', [[1, 2, 'wwww'], [6, 2, 'wwww'], [1, 3, 'wwwwwwwww'], [1, 4, 'wwwwwwwww'], [1, 5, 'wwwwwwwww'], [1, 6, 'wwwwwwwww'], [2, 7, 'wwwwwww'], [3, 8, 'wwwww'], ...eyes(2, 7, 3), [1, 6, 'pp'], [8, 6, 'pp']], { w: '#ffffff' }), A(-1.5, 1.4, 6.6, 3, 1.7, 2, '#ffa636'), A(-1.1, 1, 6.6, 2.2, 0.7, 1.4, '#e8861a'),
          A(-5, -1.8, -0.6, 10, 1.9, 7.8, '#ef4a58', 'cloth'), A(1.6, -5.4, 6.4, 2.4, 4.2, 1, '#ef4a58', 'cloth'), A(1.6, -6, 6.4, 2.4, 0.8, 0.9, '#ffd6da', 'cloth')], nod([0, 10.4, -2.8], [P([A(-0.5, 0, -0.5, 1, 1.8, 1, '#424a68'), A(0.3, 0.8, -0.4, 1.4, 1, 0.8, '#424a68')], { pivot: [0, 8.8, 2.8], anim: [swing('z', 0.25, 3)] })])),
        ...both(s => [P([A(at2(s, 0, 1.4), -5.4, -1.9, 1.4, 5.8, 3.8, '#39405a'), A(at2(s, 0.2, 1.2), -6.4, -1.4, 1.2, 1.4, 2.8, '#2c3247')], { pivot: [s * 4.4, 8.6, 0], rot: [0, 0, s * 0.35], anim: [beat(s, 0.25, 5)] })]),
      ] })],
    },
    {
      id: 'hedgehog', name: 'Hedgehog', desc: 'Please admire from one block away.', mount: 'ground', scale: 0.46,
      parts: [P([A(-4, 1, -4.6, 8, 6, 8.8, '#f6dfc0'), ...blob(-5, 2.4, -6, 10, 7.4, 9, '#8a6046'), ...both(s => [2, -4].map(z => A(at2(s, 1.6, 2.2), 0, z, 2.2, 1.6, 2.4, '#e3b894')))], { kids: [
        // Rows of spines, leaning back.
        ...[[2.4, -0.2, 4], [0, 0.1, 5], [-2.6, 0.45, 4], [-5, 0.9, 5]].flatMap(([z, a, n], r) => Array.from({ length: n }, (_, i) => { const x = (i - (n - 1) / 2) * 2.2; return P([A(-0.7, 0, -0.7, 1.4, 1.8, 1.4, '#6b4632'), A(-0.4, 1.6, -0.4, 0.8, 1.2, 0.8, '#f3d9b0')], { pivot: [x, r === 3 ? 7.4 : 9.4, z], rot: [-0.35 - a, 0, -x * 0.09] }); })),
        ...both(s => [-3.6, -0.2].map(z => P([A(-0.7, 0, -0.7, 1.4, 1.8, 1.4, '#6b4632'), A(-0.4, 1.6, -0.4, 0.8, 1.2, 0.8, '#f3d9b0')], { pivot: [s * 4.6, 6.6, z], rot: [-0.4, 0, -s * 1.1] }))),
        P([...head(9, 7.6, 6.4, '#fbe6c8', [...eyes(1, 6, 2), [0, 5, 'pp'], [7, 5, 'pp']], {}), A(-4.8, 5.8, -1.4, 9.6, 1.6, 5, '#8a6046'), flat(-1.6, 0, 5, 3.2, 2.4, 2, '#fff2dc', [[1, 1, 'x']], { x: '#d8a88a' }), A(-1, 1.5, 6.6, 2, 1.4, 1.1, '#33201c')], nod([0, 2.6, 3], both(s => [P([A(-1.2, 0, -0.5, 2.4, 2.2, 1, '#e3b894'), flat(-0.6, 0.3, 0.4, 1.2, 1.3, 0.3, '#ffb0bc')], { pivot: [s * 3.8, 5.8, 3.4], rot: [0, 0, -s * 0.4], anim: [swing('z', 0.1, 3, s)] })]))),
        // It carries an apple home.
        P([...blob(-1.5, 0, -1.5, 3, 2.8, 3, '#ef3b46'), A(-0.3, 2.6, -0.3, 0.6, 1.2, 0.6, '#5a3d2c'), A(0.2, 3, -0.4, 1.6, 0.5, 0.9, '#6fc052')], { pivot: [0.8, 10.8, -1.6], rot: [0, 0, -0.2], anim: [swing('z', 0.08, 3)] }),
      ] })],
    },
    {
      id: 'duckling', name: 'Duckling', desc: 'Imprinted on you. There is no undo.', mount: 'ground', scale: 0.46,
      parts: [P([...blob(-4.2, 1.2, -4.8, 8.4, 6.8, 9, '#ffe06a'), ...both(s => [A(at2(s, 0.6, 3), 0, 0, 3, 1.3, 3.6, '#ff9c33')])], { kids: [
        P([...head(10, 8.6, 7.4, '#ffe884', cute(10, 2), { p: '#ffa07a' }), A(-2, 1, 6, 4, 1, 2.4, '#ffb04a'), A(-1.7, 0.4, 6, 3.4, 0.7, 1.9, '#f08a24'),
          // Half the egg came along.
          flat(-4.6, 6.4, -0.6, 9.2, 2.2, 7, '#fffaf0', [[0, 0, '---------'], [0, 1, '-.-.-.-.-']], {}, { s: ['-------', '.-.-.-.'], k: ['---------', '-.-.-.-.-'], b: null }), A(-3.8, 8.4, 0.2, 7.6, 1.4, 5.4, '#fffaf0'), A(-2.4, 9.6, 1.2, 4.8, 0.8, 3.4, '#fffaf0'), A(1.2, 8, 5, 1.2, 1.2, 0.8, '#ffd9b0')], nod([0, 7.6, -1])),
        ...both(s => [P([A(at2(s, 0, 1.3), -3.2, -2.6, 1.3, 3.6, 4.8, '#ffd04a'), A(at2(s, 0, 1.2), -2.6, -3.6, 1.2, 2, 1.4, '#ffd04a')], { pivot: [s * 4.1, 6.6, 0], rot: [0, 0, s * 0.15], anim: [beat(s, 0.3, 8)] })]),
        P([A(-1.6, -0.6, -2, 3.2, 2.2, 2.2, '#ffd04a'), A(-0.9, 1, -2.6, 1.8, 1.4, 1.4, '#ffe06a')], { pivot: [0, 5.6, -4.6], anim: [swing('y', 0.5, 9)] }),
      ] })],
    },
    {
      id: 'koala', name: 'Koala', desc: 'Asleep. This is the awake version.', mount: 'shoulder', scale: 0.42,
      parts: sits({ c: '#a3a8b8', belly: '#f7f6fa', foot: '#8d92a4', pad: '#ffb0bc', neck: [0, 8.4, -2],
        head: [...head(10, 8.8, 7, '#b0b5c4', cute(10, 3), {}), A(-1.4, 0.6, 5.8, 2.8, 3.8, 1.6, '#3a3844'), A(-1, 3.4, 6.8, 1, 0.7, 0.8, '#7a7888'), flat(-1.6, -0.6, 5.8, 3.2, 1.2, 0.8, '#f7f6fa')],
        kids: both(s => [P([...blob(at2(s, 0, 4.4), -2, -0.9, 4.4, 4.8, 1.9, '#a3a8b8'), flat(at2(s, 0.9, 2.6), -1, 0.9, 2.6, 2.8, 0.4, '#ffc2cc'), A(at2(s, 1, 2.8), -2.6, -0.4, 2.8, 0.9, 1, '#f7f6fa')], { pivot: [s * 4.2, 6.6, 1.6], rot: [0, -s * 0.15, s * 0.15], anim: [swing('z', 0.08, 2.2, s)] })]),
        tail: [...arms(6.8, 2.2, 3.8, '#a3a8b8', '#8d92a4', -0.2, 0.7), P([A(-0.35, -1, -0.35, 0.7, 5, 0.7, '#7a5a38'), ...[[0.2, 3, 0.5], [-2.2, 1.8, -0.3], [0.2, 0.8, 0.4]].map(([x, y]) => A(x, y, -0.5, 2.2, 1.1, 1, '#7fc06a'))], { pivot: [1, 4.6, 5.2], rot: [0.2, 0, -0.5], anim: [swing('z', 0.12, 2.4)] })] }),
    },
    {
      id: 'owl', name: 'Owl', desc: 'Awake at 3 a.m. too. No judgement.', mount: 'shoulder', scale: 0.44,
      parts: [P([...blob(-4.2, 1, -3.8, 8.4, 7.8, 7.6, '#a3784e'), flat(-3, 1.4, 3.3, 6, 6.6, 0.6, '#f6e2be', [[0, 1, 'v v v '], [1, 3, 'v v v'], [0, 5, 'v v v ']], { v: '#c79a68' }), ...both(s => [A(at2(s, 0.7, 2.4), 0, 1.4, 2.4, 1.2, 3, '#ffb03a')])], { kids: [
        P([...head(11, 8.8, 7.4, '#b58757', [[0, 1, 'wwwww wwwww'], [0, 2, 'wyyyw wyyyw'], [0, 3, 'wygky wygky'], [0, 4, 'wykky wykky'], [0, 5, 'wykny wykny'], [0, 6, 'wyyyw wyyyw'], [0, 7, 'pwwww wwwwp']], { w: '#fbeacb', y: '#ffd04a' }), A(-1, 1.4, 6.2, 2, 2.2, 1.5, '#ff9c33'), A(-0.6, 0.8, 6.2, 1.2, 0.8, 1, '#e0801e'), A(-1, 6.8, 5.8, 2, 1.2, 0.9, '#8a6040')], nod([0, 8.4, -2.6], both(s => [P([A(-1.2, 0, -0.8, 2.4, 2.2, 1.6, '#8a6040'), A(-0.7, 2, -0.6, 1.4, 1.2, 1.2, '#8a6040')], { pivot: [s * 3.8, 7.2, 3], rot: [0, 0, -s * 0.45], anim: [swing('z', 0.12, 2.4, s)] })]), { anim: [swing('y', 0.4, 0.6), swing('z', 0.14, 1.1)] })),
        ...both(s => [P([A(at2(s, 0, 1.3), -5, -2.8, 1.3, 5.4, 5.4, '#8a6040'), A(at2(s, 0, 1.2), -6, -3, 1.2, 1.4, 3.6, '#6f4b30')], { pivot: [s * 4.1, 7.8, 0], rot: [0, 0, s * 0.1], anim: [beat(s, 0.12, 3)] })]),
        P([A(-1.8, -1, -2.6, 3.6, 1, 3, '#6f4b30')], { pivot: [0, 2.4, -3.4], rot: [0.5, 0, 0] }),
      ] })],
    },
    {
      id: 'seal_pup', name: 'Seal Pup', desc: 'Shaped like a loaf. Claps like a fan.', mount: 'ground', scale: 0.48,
      parts: [P([...blob(-4.4, 0, -6, 8.8, 7, 10, '#fbfcff'), A(-3.2, 0, -8.6, 6.4, 5, 3.4, '#fbfcff'), A(-2, 0.2, -10.4, 4, 3, 2.4, '#eef2fa')], { kids: [
        P([...head(11, 9, 8, '#ffffff', [...eyes(1, 8, 3), [0, 6, 'pp'], [9, 6, 'pp'], [2, 1, 'ss'], [7, 1, 'ss']], { k: '#1c1a26', g: '#b4cdf0', n: '#4a5078', s: '#dfe5f2' }), flat(-2.6, -0.6, 6.6, 5.2, 3.2, 1.6, '#ffffff', [[0, 1, 's'], [4, 1, 's'], [2, 2, 'x']], { s: '#aab4c8', x: '#c79a98' }), A(-1, 1.6, 7.8, 2, 1.3, 0.9, '#33303c'), ...both(s => [A(at2(s, 2.4, 3), 0.6, 7, 3, 0.35, 0.35, '#cfd6e4'), A(at2(s, 2.4, 2.6), -0.2, 7, 2.6, 0.35, 0.35, '#cfd6e4')])], nod([0, 3.4, 1.4])),
        ...both(s => [P([A(at2(s, 0, 4.6), -0.6, -1.6, 4.6, 1.2, 3.2, '#eef2fa'), A(at2(s, 4.2, 1.4), -0.5, -1.8, 1.4, 1, 2.6, '#dfe5f2')], { pivot: [s * 3.8, 1.2, 0], rot: [0, s * 0.35, -s * 0.12], anim: [beat(s, 0.22, 4)] })]),
        ...both(s => [P([A(at2(s, 0, 2), -0.5, -4, 2, 1, 4.2, '#dfe5f2')], { pivot: [s * 0.4, 1.6, -9.8], rot: [0.15, s * 0.4, 0], anim: [swing('x', 0.3, 4)] })]),
      ] })],
    },
    {
      id: 'snail', name: 'Snail', desc: 'Moved in with its own house. Efficient.', mount: 'shoulder', scale: 0.44,
      parts: [P([A(-3, 0, -7, 6, 2, 11, '#ffdcae'), A(-2.2, 0, -8.6, 4.4, 1.3, 2, '#ffdcae'), A(-3.4, 0, -5.6, 6.8, 0.9, 9, '#ffcf96')], { kids: [
        P([flat(-3, 0, -4.6, 6, 8.6, 8.6, '#ff9ec0', [], { d: '#e86a9a', l: '#ffc9dc' }, { l: ['-dddddd-', 'd------d', 'd-llll-d', 'd-l--l-d', 'd-l-dl-d', 'd-lddd-d', 'd------d', '-dddddd-'], r: ['-dddddd-', 'd------d', 'd-llll-d', 'd-l--l-d', 'd-ld-l-d', 'd-dddl-d', 'd------d', '-dddddd-'], f: ['d--d--'], k: ['--d--d'], t: ['--------', 'dddddddd', '--------', '--------'].map(r => r.slice(0, 6)) }), A(-2.2, 8, -3.6, 4.4, 1.2, 6.6, '#ffb4ce'), A(-2.4, 1, -5.6, 4.8, 6.4, 1.2, '#ffb4ce'), A(-3.6, 1.6, -2.8, 7.2, 5.2, 5, '#ff9ec0').map((v, i) => (i === 8 ? { pal: { '-': '#ff9ec0', d: '#e86a9a', l: '#ffc9dc' }, l: ['-ddd-', 'd-l-d', 'dl-ld', 'd-dld', '-ddd-'], r: ['-ddd-', 'd-l-d', 'dl-ld', 'dld-d', '-ddd-'] } : v)), ...bloom(-0.6, 7.6, 3.6, '#ffffff')], { pivot: [0, 1.6, -1.6], anim: [swing('z', 0.05, 1.4)] }),
        P([flat(-3.4, 0, -1, 6.8, 5.8, 4.6, '#ffe6c2', [[0, 2, 'p     p'], [2, 2, 'x x'], [3, 3, 'x']], { x: '#c98a5a' }), A(-2.6, 5.4, -0.4, 5.2, 0.8, 3.4, '#ffe6c2')], { pivot: [0, 0.8, 3.6], anim: [swing('y', 0.18, 0.9), swing('x', 0.06, 1.2)], kids: both(s => [P([A(-0.6, 0, -0.6, 1.2, 2.8, 1.2, '#ffdcae'), flat(-1.6, 2.4, -1.4, 3.2, 3.4, 2.8, '#ffffff', [[0, 0, '-kk'], [0, 1, 'gkk'], [0, 2, '-kn']], { g: '#ffffff' }), A(-1.6, 5.4, -1.4, 3.2, 0.7, 2.8, '#ffdcae')], { pivot: [s * 2, 5.4, 1.2], rot: [0.1, 0, -s * 0.22], anim: [swing('z', 0.16, 1.7, s)] })]) }),
      ] })],
    },
    {
      id: 'hamster', name: 'Hamster', desc: 'Both cheeks are full. Do not ask of what.', mount: 'shoulder', scale: 0.44,
      parts: [P([...blob(-4.8, 0.6, -4.4, 9.6, 10, 8.4, '#f2b364'), flat(-3, 0.8, 3.7, 6, 4.4, 0.7, '#fffaf0'), ...both(s => [A(at2(s, 1, 2.6), 0, 2, 2.6, 1.1, 3.2, '#ffb0b4')]), A(-1.2, 1.4, -5.4, 2.4, 1.6, 1.6, '#ffb0b4')], { anim: [{ t: 'pulse', amp: 0.02, speed: 4 }], kids: [
        P([flat(-5, 0, -1, 10, 7.6, 6, '#f7bd70', [[4, 0, 'ww'], [4, 1, 'ww'], [4, 2, 'ww'], ...eyes(1, 7, 2), [0, 5, 'wwwwwwwwww'], [0, 6, 'wwwwwwwwww'], [0, 7, 'wwwwwwwwww'], [3, 4, 'wwww'], [3, 3, ' ww ']], { w: '#fffaf0' }), A(-4, 7.4, -0.4, 8, 0.8, 4.6, '#f7bd70'), flat(-0.7, 3, 4.8, 1.4, 1, 0.7, '#ff8fa3'), flat(-0.8, 1, 4.8, 1.6, 1.2, 0.5, '#ffffff')], { pivot: [0, 4.6, -0.2], anim: [swing('z', 0.05, 2)], kids: [
          // Both cheeks are full.
          ...both(s => [P([...blob(at2(s, 0, 3.4), -1.7, -1.6, 3.4, 3.4, 3.4, '#fffaf0'), flat(at2(s, 0.8, 1.8), -0.6, 1.5, 1.8, 1, 0.5, '#ffb0b4')], { pivot: [s * 2.3, 1.7, 3.8], anim: [{ t: 'pulse', amp: 0.07, speed: 7 }] })]),
          ...both(s => [P([...blob(-1.5, 0, -0.6, 3, 2.8, 1.3, '#d99648'), flat(-0.8, 0.5, 0.5, 1.6, 1.5, 0.4, '#ffb0b4')], { pivot: [s * 3.4, 7, 1.6], rot: [0, 0, -s * 0.3], anim: [swing('z', 0.12, 4, s)] })]),
        ] }),
        P([A(-1.2, -1.6, -0.6, 2.4, 3.2, 1.2, '#4a4048', 'plain', { pal: { a: '#4a4048', w: '#f3efe6' }, f: ['aw', 'wa', 'aw'], k: ['aw'] }), ...both(s => [A(at2(s, 1, 1.4), -1.2, -1, 1.4, 1.6, 2, '#ffc4c4')])], { pivot: [0, 3.8, 5.6], anim: [swing('x', 0.14, 9)] }),
      ] })],
    },
    {
      id: 'fawn', name: 'Fawn', desc: 'Four legs and no idea how any of them work.', mount: 'ground', scale: 0.44,
      parts: four({ c: '#c98350', hoof: '#4a3028', neck: [0, 9.8, 3], more: [A(-3, 3, -4.6, 6, 0.8, 8, '#fff0da'), ...[[4.5, 8, -3.6], [4.5, 6.4, -1], [4.5, 8.4, 1.2]].flatMap(([x, y, z]) => both(s => [flat(at2(s, x, 0.4), y, z, 0.4, 1.2, 1.2, '#fff0da')])), ...[[-2.4, -3], [1, -4], [-0.6, -0.6], [2, 0.4]].map(([x, z]) => flat(x, 10.4, z, 1.2, 0.4, 1.2, '#fff0da'))],
        head: [...head(10, 9, 7, '#d8935e', [...cute(10, 3), [2, 0, 'w'], [7, 0, 'w'], [4, 1, 'w'], [3, 7, 'wwww'], [3, 8, 'wwww']], { w: '#fff0da' }), ...muzzle(4, 3.2, 5.6, '#fff0da', '#4a2c26'), ...bloom(2.8, 7, 5.8, '#ff9ec4')],
        kids: [...flops(4.4, 6.6, 1.4, 5, 3, '#c98350', '#ffc4b4', -0.25), ...both(s => [P([A(-0.6, 0, -0.6, 1.2, 2.2, 1.2, '#8a5f42'), A(-0.8, 2, -0.8, 1.6, 1, 1.6, '#b58a62')], { pivot: [s * 2, 7.8, 2.2], rot: [0, 0, -s * 0.2] })])],
        tail: [P([A(-1.3, -0.4, -1.4, 2.6, 3, 1.6, '#c98350'), A(-1.1, -1, -1.9, 2.2, 3, 0.8, '#ffffff')], { pivot: [0, 8.6, -5.8], rot: [-0.35, 0, 0], anim: [swing('y', 0.5, 9)] })] }),
    },
    {
      id: 'tiny_dino', name: 'Tiny Dino', desc: 'Sixty five million years late and still hungry.', mount: 'ground', scale: 0.46,
      parts: [P([sk(-3.6, 2.6, -3.8, 7.2, 7.4, 7.4, 140, SAUR), flat(-2.4, 2.8, 3.2, 4.8, 6.4, 0.7, '#d9c98c', [[0, 1, 'dddddd'], [0, 3, 'dddddd'], [0, 5, 'dddddd']], { d: '#bfae72' }), ...both(s => [sk(at2(s, 1.6, 3.4), 0.6, -2.4, 3.4, 4.4, 4.4, 141, SAUR), sk(at2(s, 1.5, 3.4), 0, -1.6, 3.4, 1.4, 5.2, 142, SAUR), ...[0, 1.2, 2.4].map(x => A(at2(s, 1.6 + x, 0.7), 0, 3.4, 0.7, 0.8, 0.9, '#efe6cf'))]), ...[8, 4.8].map((y, i) => A(-0.7, y, -5 - i * 0.4, 1.4, 1.9, 1.8, '#c9682e', 'horn'))], { kids: [
        P([sk(-4, 0.6, -1.4, 8, 6.6, 7, 143, SAUR), sk(-3.2, 1.8, 5.2, 6.4, 3, 5, 144, SAUR, [[1, 0, 'x'], [4, 0, 'x']]), sk(-3, -0.4, 2, 6, 1.6, 7.6, 145, SAUR), A(-2.8, 1, 4.8, 5.6, 1, 4.8, '#6e2a30'), ...both(s => [...[0, 1.5, 3].map(z => A(at2(s, 2.3, 0.7), 1, 6 + z, 0.7, 1, 0.7, '#f4eeda')), A(at2(s, 1.9, 1.7), 4.6, 4.9, 1.7, 1.5, 0.9, '#f0c23c', 'plain', { pal: { y: '#f0c23c', k: '#15100a' }, f: s > 0 ? ['ky', 'ky'] : ['yk', 'yk'] }), A(at2(s, 1.5, 2.6), 6, 4.2, 2.6, 0.9, 2, '#2c6a42')]), ...[4, 1.4, -1.2].map((z, i) => A(-0.8, 7, z, 1.6, 2 - i * 0.2, 1.8, '#c9682e', 'horn'))], { pivot: [0, 9.2, -2.2], anim: [swing('y', 0.16, 0.8), swing('x', 0.05, 1.6)] }),
        ...both(s => [P([sk(-0.9, -2.8, -0.9, 1.8, 3, 1.8, 146, SAUR), ...[-0.7, 0.3].map(x => A(x, -3.4, -0.2, 0.5, 0.8, 0.8, '#efe6cf'))], { pivot: [s * 3.6, 7.2, 2.4], rot: [-0.9, 0, s * 0.15], anim: [swing('x', 0.2, 3, s)] })]),
        TAIL(4, (i) => [sk(-2 + i * 0.4, -1.8 + i * 0.35, -3, 4 - i * 0.8, 3.6 - i * 0.7, 3.4, 150 + i, SAUR), A(-0.6, 1.6 - i * 0.35, -2.4, 1.2, 1.4 - i * 0.15, 1.6, '#c9682e', 'horn')], [0, 4, -3.4], 2.9, 0.2, 0.1),
      ] })],
    },
    {
      id: 'little_ghost', name: 'Little Ghost', desc: 'Says boo. Apologises straight after.', mount: 'float', scale: 0.46, offset: [13.5, 6, 0],
      parts: [P([sk(-5, -5.4, -4.4, 10, 11.4, 8.8, 160, SHEET, [[2, 3, 'kk'], [2, 4, 'kk'], [2, 5, 'kv'], [6, 3, 'kk'], [6, 4, 'kk'], [6, 5, 'vk'], [4, 7, 'kk'], [4, 8, 'kk'], [4, 9, 'vv']]), sk(-5.5, -4.6, -3.4, 11, 9.4, 6.8, 161, SHEET), sk(-4, 5.8, -3.4, 8, 1, 6.8, 162, SHEET), sk(-4, -4.6, -5, 8, 9.4, 1, 163, SHEET)], { anim: [bob(1, 1.8), swing('z', 0.05, 1.3)], kids: [
        ...[[-3.4, 2.6], [0, 2.9], [3.4, 2.6], [-3.4, -2.4], [0, -2.7], [3.4, -2.4]].map(([x, z], i) => P([sk(-1.6, -2.4 - (i % 2) * 1.2, -1.5, 3.2, 2.8 + (i % 2) * 1.2, 3, 164 + i, SHEET), A(-1, -3.6 - (i % 2) * 1.4, -1, 2, 1.4, 2, '#c3c6de')], { pivot: [x, -5, z], anim: [swing('x', 0.2, 2.6, i * 1.1)] })),
        ...both(s => [P([sk(at2(s, 0, 3), -1.1, -1.1, 3, 2.2, 2.2, 172, SHEET), A(at2(s, 2.6, 1), -0.8, -0.8, 1, 1.6, 1.6, '#d3d6ea')], { pivot: [s * 5, -0.6, 1.4], rot: [0, -s * 0.5, -s * 0.25], anim: [beat(s, 0.18, 2)] })]),
      ] })],
      particles: [{ type: 'end_rod', rate: 1, pts: [[0, -9, 0], [7, 4, 0]] }],
    },
    {
      id: 'helper_bot', name: 'Helper Bot', desc: 'Beeps with confidence. Helps with nothing.', mount: 'float', scale: 0.46, offset: [13.5, 5.5, 0],
      parts: [P([...blob(-3.8, -8, -3, 7.6, 6.6, 6, '#e6ebf4'), flat(-2.4, -6.6, 2.8, 4.8, 3.8, 0.6, '#39405a', [[0, 0, 'h h h'], [0, 1, 'h h h'], [0, 2, '  h h'], [0, 3, 'r   g']], { h: '#5fe8ff', r: '#ff5a5a', g: '#6fe08a' }), A(-2.4, -9.2, -1.8, 4.8, 1.4, 3.6, '#8d97b0')], { anim: [bob(0.9, 2)], kids: [
        P([flat(-6, -1, -1, 12, 9, 8.4, '#f2f5fb', [[1, 1, 'ssssssssss'], [1, 2, 'ssssssssss'], [1, 3, 'ssssssssss'], [1, 4, 'ssssssssss'], [1, 5, 'ssssssssss'], [1, 6, 'ssssssssss'], [1, 7, 'ssssssssss'], [2, 3, 'eee'], [2, 4, 'eee'], [7, 3, 'eee'], [7, 4, 'eee'], [4, 6, 'eeee'], [1, 1, 'z'], [10, 7, 'z']], { s: '#232a42', e: '#5fe8ff', z: '#3a4568' }), A(-5, 7.8, 0, 10, 0.8, 6.4, '#ffffff'), A(-5, -0.2, -1.7, 10, 7.4, 1, '#cfd6e6'), ...both(s => [A(at2(s, 5.8, 1.4), 1.4, 1.2, 1.4, 4, 4, '#ffa64a'), A(at2(s, 7, 0.6), 2.4, 2.2, 0.6, 2, 2, '#ffd08a')])], nod([0, -1, -3.2], [P([A(-0.5, 0, -0.5, 1, 2.4, 1, '#8d97b0'), A(-1.2, 2.2, -1.2, 2.4, 2.4, 2.4, '#ff5a72', 'glow')], { pivot: [0, 8.4, 3.2], anim: [swing('z', 0.18, 3.6)] })])),
        ...both(s => [P([A(-1, -3, -1, 2, 3, 2, '#cfd6e6'), A(-1.3, -4.8, -1.3, 2.6, 2, 2.6, '#ffa64a')], { pivot: [s * 4.8, -3, 0], rot: [0, 0, s * (s > 0 ? 2.3 : 0.25)], anim: [swing('z', 0.3, s > 0 ? 6 : 2)] })]),
        P([A(-1.6, -2, -1.6, 3.2, 2, 3.2, '#aef4ff', 'glow'), A(-1, -3.8, -1, 2, 2, 2, '#5fe8ff', 'glow')], { pivot: [0, -9, 0], anim: [{ t: 'pulse', amp: 0.16, speed: 14 }] }),
      ] })],
    },
    {
      id: 'cactus_buddy', name: 'Cactus Buddy', desc: 'Free hugs. Nobody has asked twice.', mount: 'ground', scale: 0.48,
      parts: [P([A(-4, 0, -4, 8, 3.6, 8, '#e88a5a'), A(-4.8, 3.4, -4.8, 9.6, 1.9, 9.6, '#f29a6a'), A(-3.9, 5, -3.9, 7.8, 0.6, 7.8, '#6b4a34'), flat(-3, 1, 3.8, 6, 1.6, 0.5, '#fff0d8', [[0, 0, '-t-t-t']], { t: '#5fc7c0' })]),
        P([flat(-4.4, 0, -3.8, 8.8, 11, 7.6, '#63c25a', [[2, 0, 'l'], [6, 0, 'l'], [1, 3, 'kk'], [1, 4, 'kk'], [6, 3, 'kk'], [6, 4, 'kk'], [3, 6, 'xxx'], [2, 9, 'l'], [6, 8, 'l'], [4, 10, 'l']], { l: '#c9f0a8', x: '#1d4a22', k: '#16240f' }, { s: mug(8, 11, [[1, 1, 'l'], [5, 3, 'l'], [2, 6, 'l'], [6, 8, 'l']]), k: mug(9, 11, [[1, 2, 'l'], [6, 4, 'l'], [3, 7, 'l']]) }), A(-3.6, 10.8, -3, 7.2, 0.9, 6, '#74d06a'), A(-4.9, 1, -2.8, 9.8, 9, 5.6, '#63c25a')], { pivot: [0, 5.4, 0], anim: [swing('z', 0.07, 1.8)], kids: [
          ...both(s => [P([A(at2(s, 0, 3), -1.2, -1.2, 3, 2.4, 2.4, '#63c25a'), A(at2(s, 1.6, 2.4), 0.8, -1.2, 2.4, 3.4, 2.4, '#74d06a'), flat(at2(s, 2, 1.6), 4, -0.8, 1.6, 0.8, 1.6, '#ffd0e0')], { pivot: [s * 4.6, s > 0 ? 5 : 3.6, 0], anim: [beat(s, 0.16, 2.6)] })]),
          P([...Array.from({ length: 5 }, (_, i) => { const a = i / 5 * TAU; return flat(Math.sin(a) * 1.7 - 0.9, 0.3, Math.cos(a) * 1.7 - 0.9, 1.8, 1.2, 1.8, '#ff8ab8'); }), flat(-0.9, 0.6, -0.9, 1.8, 1.5, 1.8, '#ffd84a')], { pivot: [1, 11.4, 0], rot: [0, 0, -0.15], anim: [swing('y', 0.3, 1.2)] }),
        ] })],
    },
    {
      id: 'snow_sprite', name: 'Snow Sprite', desc: 'The flake that refused to land.', mount: 'float', scale: 0.48, offset: [13.5, 6, 0],
      parts: [
        P([], { anim: [bob(0.9, 1.6)], kids: [
          P([flat(-4.6, -4.2, -3.4, 9.2, 8.6, 7.4, '#e6f7ff', [[2, 3, 'k'], [2, 4, 'k'], [6, 3, 'k'], [6, 4, 'k'], [1, 1, 'n'], [7, 6, 'n'], [3, 7, 'n']], { k: '#1f4a7a', n: '#bfe6fa' }), A(-5.1, -3.2, -2.4, 10.2, 6.6, 5.4, '#e6f7ff'), A(-3.6, 4.2, -2.4, 7.2, 0.8, 5.4, '#ffffff'), A(-3.6, -5, -2.4, 7.2, 1, 5.4, '#d3eefb'), A(-1.6, 4.8, -1, 3.2, 1.4, 2.4, '#ffffff')], { anim: [swing('z', 0.1, 1.4)] }),
          // The crystal turns behind the face.
          P([], { pivot: [0, 0, -1.4], anim: [spin(0.5, 'z')], kids: Array.from({ length: 6 }, (_, i) => P([A(-0.9, 4.4, -0.8, 1.8, 7, 1.6, '#9fdcff', 'crystal'), A(-2.8, 7.4, -0.6, 5.6, 1.4, 1.2, '#c9efff', 'crystal'), A(-1.8, 9.6, -0.6, 3.6, 1.2, 1.2, '#c9efff', 'crystal'), A(-0.6, 11.2, -0.6, 1.2, 1.2, 1.2, '#ffffff', 'crystal')], { rot: [0, 0, i / 6 * TAU] })) }),
        ] }),
      ],
      particles: [{ type: 'snowflake', rate: 5, pts: [[0, 0, 0], [8, 6, 0], [-8, -6, 0]] }],
    },
    {
      id: 'star_friend', name: 'Star Friend', desc: 'Wished on once. Decided to stay and check.', mount: 'orbit', scale: 0.46, offset: [15, 13],
      parts: [P([], { rot: [0, Math.PI / 2, 0], anim: [bob(0.8, 2)], kids: [P([
        ...((f) => [flat(-4, -3.8, -1.8, 8, 7.6, 3.6, '#ffdc5a', f, { x: '#5a3510', h: '#fff0a0', d: '#eebf3a' }, { k: mug(8, 8, f) })])([[2, 3, 'x'], [2, 4, 'x'], [5, 3, 'x'], [5, 4, 'x'], [1, 1, 'h'], [6, 6, 'd'], [0, 6, 'd'], [4, 0, 'h']]),
      ], { anim: [swing('z', 0.22, 1.6)], kids: [
        ...Array.from({ length: 5 }, (_, i) => P([A(-2.4, 2.4, -1.5, 4.8, 2.6, 3, '#ffdc5a'), A(-1.6, 4.8, -1.3, 3.2, 1.6, 2.6, '#ffe57e'), A(-0.8, 6.2, -1, 1.6, 1.4, 2, '#fff3b8', 'glow')], { rot: [0, 0, i / 5 * TAU] })),
      ] })] })],
      particles: [{ type: 'end_rod', rate: 4, pts: [[0, 0, 0], [-4, 0, 0]] }],
    },
  ];
  pets.forEach(p => p.parts.forEach(steady));
  PETS.push(...pets);
  }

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


  // ── Capes in fine print ── `hd` capes are 40x64 (a 256x128 sheet) and painted with shapes instead of typed.
  // `draw` works top to bottom on one sheet of paper; bg(x, y) then reads a pixel of it.
  {
  const W = 40, H = 64;
  const paper = (draw) => { let g; return (x, y) => {
    if (!g) {
      g = Array.from({ length: H }, () => Array(W).fill('#000000'));
      const p = {
        all: (f) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = f(x, y, g[y][x]); if (c) g[y][x] = c; } },
        // Everything where `inside` holds gets `fill`; what touches it from outside gets `line`.
        shape: (inside, fill, line) => { const m = (x, y) => inside(x + 0.5, y + 0.5); const out = [];
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (m(x, y)) { const c = typeof fill === 'function' ? fill(x, y, g[y][x]) : fill; if (c) out.push([x, y, c]); } else if (line && (m(x - 1, y) || m(x + 1, y) || m(x, y - 1) || m(x, y + 1))) out.push([x, y, line]); }
          out.forEach(([x, y, c]) => { g[y][x] = c; }); },
        glow: (cx, cy, r, c, a) => p.all((x, y, o) => { const d = dist(x, y, cx, cy); return d < r ? mix(o, c, Math.round((1 - d / r) * 5) / 5 * a) : null; }),
        dots: (list, c) => list.forEach(([x, y]) => { if (g[y] && x >= 0 && x < W) g[y][x] = c; }),
      };
      draw(p);
    }
    return g[y][x]; }; };
  const oval = (cx, cy, rx, ry, a) => { const c = Math.cos(a || 0), s = Math.sin(a || 0); return (x, y) => { const u = (x - cx) * c + (y - cy) * s, v = (y - cy) * c - (x - cx) * s; return (u / rx) ** 2 + (v / ry) ** 2 <= 1; }; };
  const poly = (pts) => (x, y) => { let r = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [a, b] = pts[i], [c, d] = pts[j]; if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) r = !r; } return r; };
  const stroke = (x0, y0, x1, y1, w) => (x, y) => { const dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - x0 - dx * t, y - y0 - dy * t) <= w / 2; };
  const any = (...s) => (x, y) => s.some(f => f(x, y));
  const but = (a, b) => (x, y) => a(x, y) && !b(x, y);
  const box = (a, b, c, d) => (x, y) => x > a && x < c && y > b && y < d;
  // Flat steps from top to bottom, dithered where two meet.
  const ramp = (stops, n, h) => (x, y) => { const q = Math.max(0, Math.min(0.999, y / (h || H))) * n, i = Math.floor(q) + (q % 1 > 0.7 && (x + y) % 2 ? 1 : 0), t = Math.min(1, i / n) * (stops.length - 1), k = Math.min(stops.length - 2, Math.floor(t)); return mix(stops[k], stops[k + 1], t - k); };
  const fold = (x) => Math.round((Math.sin(x * 0.62 + 0.6) + Math.sin(x * 0.27 + 2) * 0.7) * 1.6) / 1.6;
  const drape = (p, a) => p.all((x, y, o) => lit(o, fold(x) * (a || 0.05) * (0.6 + y / H * 0.6)));
  const weave = (stops, n) => (x, y) => { const c = ramp(stops, n || 7)(x, y); return hash(x, y, 7) < 0.12 ? lit(c, -0.05) : (x + y * 2) % 5 === 0 ? lit(c, 0.035) : c; };
  // A woven border with a seam next to it.
  const braid = (p, c, seam) => p.all((x, y) => { const e = Math.min(x, W - 1 - x, y, H - 1 - y); return e === 0 ? lit(c, -0.3) : e === 1 ? ((x + y) % 4 < 2 ? lit(c, 0.35) : c) : e === 2 ? lit(c, -0.12) : e === 4 && seam && (x + y) % 3 ? seam : null; });
  const stars = (p, s, n, y1) => p.all((x, y) => { if (y >= (y1 || H)) return null; const r = hash(x, y, s); return r < n * 0.25 ? '#ffffff' : r < n * 0.6 ? '#b9c8ff' : r < n ? '#6f7fc4' : null; });
  const fir = (p, cx, top, base, c, l, snow) => p.shape((x, y) => y >= top && y <= base && Math.abs(x - cx) <= ((y - top) % 5 + 1.6 + (y - top) / 3.4) / 1.9, (x, y) => { const k = Math.floor(y - top) % 5; return snow && k === 0 && y > top ? snow : x < cx - 1 && k < 3 ? l : k === 4 ? lit(c, -0.25) : c; });
  const HEART = (cx, cy, r) => (x, y) => { const u = (x - cx) / r, v = (cy - y) / r + 0.15; return (u * u + v * v - 0.72) ** 3 - u * u * v * v * v * 1.15 <= 0; };

  const HD = {
    cape_plain: (p) => { p.all(weave(['#c12632', '#ac1d29', '#8a1520', '#74101a'])); drape(p, 0.075);
      p.all((x, y, o) => { const e = Math.min(x, W - 1 - x); return e === 0 || y === H - 1 ? lit(o, -0.35) : (e === 2 && y % 3 < 2) || ((y === 58 || y === 60) && x > 2 && x < 37 && x % 3 < 2) ? '#e8707a' : y > 58 && y < 60 ? lit(o, -0.14) : y < 3 ? lit(o, -0.18) : null; }); },
    cape_checker: (p) => p.all((x, y) => { const v = y + Math.sin(x * 0.17 + 0.5) * 2.2, c = (Math.floor(x / 5) + Math.floor((v + 8) / 5)) % 2, s = Math.round(Math.cos(x * 0.17 + 0.5) * 5) / 5; const e = Math.min(x, W - 1 - x, y, H - 1 - y); return e === 0 ? (c ? '#a9aebc' : '#08080c') : e === 2 && (x + y) % 3 ? (c ? '#c9cdd8' : '#4a4c5a') : lit(hash(x, y, 5) < 0.1 ? (c ? '#eef0f5' : '#262731') : c ? '#fbfcfe' : '#1b1c23', c ? -0.13 + s * 0.12 : 0.05 + s * 0.07); }),
    cape_watermelon: (p) => { p.all((x, y) => { const d = Math.hypot((x - 19.5) * 1.05, y + 14) + (hash(x >> 1, 1, 3) - 0.5) * 0.8; if (d > 70) { const s = Math.sin(x * 0.9 + Math.sin(y * 0.8) * 1.1); return s > 0.25 ? '#1f5f25' : s > -0.2 ? '#2f7d2e' : d > 74 ? '#48a33e' : '#63bf4d'; } if (d > 67.6) return '#cfeaa0'; if (d > 65) return '#f4fbdc'; if (d > 62.5) return '#ffc2bd'; const n = hash(x, y, 9); return lit(n < 0.1 ? '#d9304a' : n > 0.93 ? '#ff9aa2' : ramp(['#ff5f6e', '#f2455a', '#e33550'], 6)(x, y), fold(x) * 0.03); });
      for (const [cx, cy, a] of [[8, 9, 0.3], [20, 6, 0], [32, 10, -0.3], [14, 19, 0.2], [27, 21, -0.2], [6, 28, 0.35], [20, 31, 0], [34, 30, -0.35], [13, 41, 0.2], [27, 42, -0.2]]) { p.shape(oval(cx, cy, 1.4, 2.4, a), '#2a1210', '#c4283f'); p.dots([[Math.floor(cx) - 1, cy - 1]], '#8a5a4a'); } p.dots([[24, 13], [24, 12], [10, 34], [30, 36], [30, 35]], '#ffe0e0'); },
    cape_lava: (p) => { const c = []; for (let j = 0; j < 9; j++) for (let i = 0; i < 6; i++) c.push([i * 8 - 1 + (j % 2) * 4 + hash(i, j, 21) * 5, j * 8 - 2 + hash(i, j, 22) * 5, hash(i, j, 23)]);
      p.all((x, y) => { let a = 99, b = 99, k = 0, w = 0; c.forEach(([u, v, r]) => { const d = Math.hypot(x - u, (y - v) * 0.95); if (d < a) { b = a; a = d; k = r; w = u + v; } else if (d < b) b = d; }); const e = b - a - y * 0.012; if (e < 0.7) return '#fff6b8'; if (e < 1.4) return '#ffc22e'; if (e < 2.1) return '#ff7a1a'; if (e < 2.8) return '#a82a10'; if (e < 3.5) return '#4a1a18'; const up = x + y < w - 1; return hash(x, y, 24) < 0.09 ? '#5a4a52' : up ? (k > 0.5 ? '#46393f' : '#3c3138') : (k > 0.5 ? '#2c242a' : '#241d24'); }); },
    cape_tnt: (p) => { p.all((x, y) => { const k = x % 8, r = [-0.42, -0.1, 0.16, 0.3, 0.12, 0, -0.14, -0.3][k], n = hash(x, y >> 1, 31); return y % 32 === 0 ? '#5a1208' : lit(n < 0.12 ? '#c93620' : '#dd3f24', r); });
      for (const y of [6, 55]) p.shape(box(0, y, 40, y + 3), (x, v) => (x + v * 2) % 6 < 2 ? '#8a6236' : v === y + 2 ? '#a87c48' : '#d2a766', '#5a1208');
      p.shape(box(0, 21, 40, 43), (x, y) => y === 21 || y === 42 ? '#b3aaa0' : y === 23 || y === 40 ? '#d23a22' : hash(x, y, 33) < 0.1 ? '#e2dacf' : lit('#f6f1e8', fold(x) * 0.05), '#5a1208');
      const T = (a) => any(box(a, 26, a + 10, 29), box(a + 3.4, 26, a + 6.6, 38)), N = any(box(15, 26, 18, 38), box(22, 26, 25, 38), stroke(16.5, 27, 23.5, 37, 3)); p.shape(any(T(3), N, T(27)), (x, y) => y > 35 ? '#4a4040' : y === 26 ? '#5c5350' : '#1c1716');
      p.dots([[19, 2], [20, 2], [20, 3], [21, 4], [21, 5]], '#d8d0c0'); p.glow(19, 1, 6, '#ffd23a', 0.8); p.dots([[18, 0], [19, 1], [18, 1], [16, 2], [21, 0]], '#fff6c0'); },
    cape_enderman: (p) => { p.all((x, y) => { const n = hash(x >> 1, y >> 1, 83), m = hash(x, y, 84); return lit(n > 0.82 ? '#2c2c34' : n > 0.35 ? '#1b1b20' : '#111114', m < 0.15 ? -0.2 : m > 0.92 ? 0.05 : 0); });
      for (const s of [0, 1]) { const f = (x) => (s ? 39 - x : x); p.glow(s ? 31 : 9, 21, 12, '#a030e0', 0.45); p.shape((x, y) => box(2, 18, 15, 25)(s ? 40 - x : x, y), (x, y) => { const u = f(x); return u < 3 || u > 13 || y === 18 || y === 24 ? '#7a1cb4' : u > 5 && u < 12 && y > 19 && y < 23 ? (y === 20 && u < 10 ? '#ffffff' : u > 9 ? '#f3a8ff' : '#ffd8ff') : '#d04cff'; }, '#3a0a5c'); }
      p.shape(any(box(10, 33, 30, 34), box(8, 32, 10, 33), box(30, 32, 32, 33)), '#050507');
      for (let i = 0; i < 30; i++) { const x = Math.floor(hash(i, 1, 85) * 38), y = 36 + Math.floor(hash(i, 2, 85) * 26), big = hash(i, 3, 85) > 0.6; p.dots(big ? [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]] : [[x, y]], ['#e07bff', '#a93ce0', '#6a1fa0'][i % 3]); if (big) p.dots([[x, y]], '#ffd8ff'); } },
    cape_mountain: (p) => { p.all((x, y) => ramp(['#3f62cc', '#7f8fe6', '#c3a8e8', '#ffc4b4', '#ffe0b8'], 12, 40)(x, y)); p.glow(30, 11, 13, '#fff0b0', 0.6); p.shape(oval(30, 11, 4.4, 4.4), (x, y) => x + y < 40 ? '#fffbe0' : '#ffeaa0');
      for (const [x, y, r] of [[7, 9, 6], [13, 11, 5], [33, 20, 6]]) p.shape(any(oval(x, y, r, 1.7), oval(x + 1, y - 1.4, r * 0.5, 1.6)), (u, v) => v < y ? '#ffffff' : '#dfe0f8');
      const far = (x) => 27 - 5 * Math.sin(x * 0.22 + 4) - 2 * Math.abs((x % 9) - 4.5) * 0.5; p.shape((x, y) => y > far(x), (x, y) => y < far(x) + 3 ? '#cfd6f2' : '#8f9ccb');
      const peak = (cx, top, k, s) => { const e = (x) => top + Math.abs(x - cx) * k + (hash(Math.floor(x), s, 41) - 0.5) * 1.6; p.shape((x, y) => y > e(x), (x, y) => { const lightSide = x + 0.5 < cx + Math.sin(y * 0.5) * 1.6 + (y - top) * 0.1, snow = y < e(x) + 7 - Math.abs(x - cx) * 0.12 + ((x * 3) % 4) * 1.4 && y < top + 19; const crack = (x * 2 + y) % 9 === 0; return snow ? (lightSide ? '#ffffff' : crack ? '#a9bfe0' : '#c9dbf2') : lightSide ? (crack ? '#8a98ba' : '#7484a8') : (crack ? '#3c4968' : '#4c5a7e'); }); }; peak(31, 26, 1.5, 2); peak(14, 16, 1.55, 1);
      p.shape((x, y) => y > 47 + Math.sin(x * 0.3) * 1.2, (x, y) => (x + y * 3) % 7 === 0 ? '#2f6a52' : '#23543f'); p.shape(oval(21, 57, 13, 4), (x, y) => (y % 3 === 0 && x % 7 < 4) ? '#d6ecff' : y < 56 ? '#7fb0e6' : '#5a8ccc', '#1a4038');
      for (const [x, t, b] of [[4, 39, 56], [10, 44, 57], [35, 40, 57], [30, 46, 59], [1, 48, 63], [38, 50, 63], [16, 53, 63]]) fir(p, x + 0.5, t, b, '#16382f', '#2a6148'); },
    cape_wave: (p) => { p.all((x, y) => { const c = ramp(['#f7dfb4', '#fdecc8', '#fff6e0'], 6, 40)(x, y); return hash(x, y, 51) < 0.06 ? lit(c, -0.05) : c; }); p.shape(oval(9, 10, 5, 5), (x, y) => x + y < 18 ? '#ff7f5e' : '#ee5f48');
      p.shape(poly([[21, 42], [31, 29], [34, 29], [42, 40], [42, 44]]), (x, y) => y < 33 + (x % 3) ? '#ffffff' : '#7d93bd');
      const crest = but(oval(17, 32, 18, 19), oval(25, 34, 13, 12.5)), sea = (x, y) => y > 45 + Math.sin(x * 0.33 + 1) * 2.4, body = (x, y) => (crest(x, y) && y < 52) || sea(x, y) || (x < 9 && y > 28);
      p.shape(body, (x, y) => { const d = dist(x, y, 25, 34), k = y > 47 ? y + Math.sin(x * 0.4) * 2.4 : d * 1.35 + y * 0.25, q = ((Math.floor(k) % 6) + 6) % 6; return q === 0 ? '#e4f5fb' : q === 1 ? '#8fcbe6' : q < 4 ? '#2f7fbd' : '#17508f'; }, '#0d2f5e');
      // The claws of the foam.
      for (let i = 0; i < 15; i++) { const a = -2.75 + i * 0.185, x = 19 + Math.cos(a) * (15 - i * 0.1), y = 31 + Math.sin(a) * (15.5); p.shape(oval(x, y, 2.1 + (i % 3) * 0.5, 1.9), (u, v) => v > y + 0.6 ? '#d3ebf7' : '#ffffff'); p.dots([[Math.round(x + 2.5), Math.round(y + 3)], [Math.round(x + 1), Math.round(y + 4 + i % 2)]], '#ffffff'); }
      p.all((x, y, o) => { const w = 45 + Math.sin(x * 0.33 + 1) * 2.4; return y > w - 1.4 && y < w + 1.2 ? '#ffffff' : y > w + 9 && (x * 3 + y * 7) % 23 === 0 ? '#e4f5fb' : null; }); p.dots([[33, 22], [36, 26], [31, 25], [35, 31], [27, 11], [33, 15], [22, 9]], '#ffffff'); },
    cape_whale: (p) => { p.all((x, y) => y < 15 ? ramp(['#ffd3a0', '#ff9f98', '#d673ac', '#8a5fb8'], 8, 15)(x, y) : ramp(['#3fb4dc', '#1f86c0', '#135a96', '#0b3868', '#072446'], 11, 50)(x, y - 15)); p.glow(29, 8, 9, '#fff4c0', 0.7); p.shape(oval(29, 8, 3.4, 3.4), '#fffbe2');
      p.all((x, y, o) => { const w = 15 + Math.sin(x * 0.45) * 1.3; if (y > w - 1 && y < w + 1) return '#eafaff'; if (y > 14 && y <= w) return '#c86aa8'; const r = (x + y * 0.45) % 13; return y > w && y < 44 && r < 3 ? lit(o, 0.1 * (1 - (y - 15) / 32)) : null; });
      const top = '#4a78ae', dk = '#2f5588';
      p.shape(any(poly([[4, 25], [9, 33], [12, 40], [16, 36], [11, 29]]), oval(4, 24, 4.5, 2, 0.5), oval(10, 23, 4.5, 2, -0.9)), (x, y) => x + y < 32 ? '#6b9ad0' : top, '#10294c');
      p.shape(any(oval(24, 40, 13, 7.6), oval(15, 39, 7, 4.6, 0.5)), (x, y) => { if (y > 42 + (x > 20 ? (x - 20) * 0.02 : (20 - x) * 0.1)) return x % 3 === 0 ? '#a9c4d8' : y > 45 ? '#cfe0ec' : '#eef6fb'; return y < 35 ? '#7aa8dc' : hash(x, y, 61) < 0.06 ? '#8fb8e6' : y < 39 ? top : dk; }, '#10294c');
      p.shape(oval(22, 47, 6, 2, 0.6), (x, y) => y < 47 ? top : dk, '#10294c'); p.dots([[31, 39], [32, 39], [31, 40], [32, 40]], '#0d1522'); p.dots([[31, 39]], '#ffffff'); p.dots([[33, 43], [34, 43], [35, 42], [32, 43], [30, 44], [31, 44]], '#10294c'); p.dots([[29, 42], [30, 42]], '#f79fb0');
      for (const [x, y] of [[33, 29], [35, 25], [32, 22], [36, 20]]) p.shape(oval(x, y, 1.5, 1.5), (u, v) => (u < x && v < y ? '#ffffff' : null), '#a9e4f7');
      for (const [x, y, c] of [[7, 51, '#ffb347'], [12, 54, '#ff7f5e'], [31, 53, '#ffe04a']]) p.dots([[x, y], [x + 1, y], [x + 2, y], [x - 1, y - 1], [x - 1, y + 1], [x + 1, y - 1]], c);
      for (const [x, h, c] of [[2, 6, '#e86a9a'], [5, 4, '#ff9a6a'], [35, 7, '#b06ae0'], [38, 5, '#e86a9a'], [20, 3, '#3fae8a'], [25, 4, '#3fae8a']]) p.shape(any(stroke(x, 64, x, 63 - h, 1.6), stroke(x, 62, x + 2, 60 - h * 0.4, 1.3), stroke(x, 61, x - 2, 60 - h * 0.6, 1.3)), (u, v) => v < 62 - h + 1 ? lit(c, 0.3) : c); },
    cape_xmas: (p) => { p.all((x, y) => ramp(['#0b1640', '#152c68', '#2a5098', '#5a86c8'], 10, 54)(x, y)); stars(p, 71, 0.05, 40); p.glow(20, 9, 13, '#ffe88a', 0.6);
      p.shape((x, y) => y > 53 + Math.sin(x * 0.25 + 1) * 1.6, (x, y) => (x * 5 + y * 3) % 13 === 0 ? '#c3dcf5' : y > 60 ? '#dbeafa' : '#ffffff'); p.shape(box(17.5, 48, 22.5, 56), (x) => x < 19 ? '#8a5c34' : '#5c3a1e', '#2b1810');
      for (const [t, b, w] of [[34, 50, 15], [25, 40, 12.4], [17, 31, 9.6], [10, 22, 6.6]]) p.shape((x, y) => y > t && y < b + Math.cos(x * 1.5) * 1.1 && Math.abs(x - 20) < (y - t) / (b - t) * w, (x, y) => { const e = b - y; return e < 2.4 && (x + y) % 3 ? '#eaf6ff' : (x * 3 + y * 5) % 11 === 0 ? '#55b86a' : x < 18 - (y - t) * 0.1 ? '#3a9a54' : x > 24 ? '#1a5c30' : '#287a42'; }, '#0f3a20');
      // Garland and baubles.
      for (const [y, w] of [[21, 4.5], [30, 7.5], [39, 10], [47, 12]]) for (let x = Math.ceil(20 - w); x < 20 + w; x++) p.dots([[x, Math.round(y - 3 + (x - 20 + w) / (2 * w) * 3)]], x % 3 ? '#ffd23a' : '#fff6c0');
      [[16, 25], [23, 23], [13, 34], [20, 34], [27, 33], [10, 45], [17, 44], [25, 42], [30, 46], [20, 17]].forEach(([x, y], i) => { p.shape(oval(x + 0.5, y + 0.5, 1.7, 1.7), ['#ff4a4a', '#4ab8ff', '#ff8ad0', '#ffb02e'][i % 4]); p.dots([[x, y - 1 + (i % 2 ? 1 : 0)]], '#ffffff'); });
      p.shape((x, y) => { const u = x - 20, v = y - 8, a = Math.atan2(u, -v), r = Math.hypot(u, v); return r < 3.2 + 2 * Math.cos(a * 5); }, (x, y) => x + y < 28 ? '#fffbd0' : '#ffd23a', '#c98d14');
      for (const [x, y, w, h, c, r] of [[6, 53, 8, 7, '#d9364a', '#ffe27a'], [27, 54, 9, 6, '#4a7ae0', '#ffffff'], [15, 57, 6, 5, '#3fae5a', '#ff5a5a']]) { p.shape(box(x, y, x + w, y + h), (u, v) => Math.abs(u + 0.5 - x - w / 2) < 1 || v === y + 1 ? r : u > x + w - 3 ? lit(c, -0.2) : c, lit(c, -0.55)); p.dots([[x + (w >> 1) - 2, y - 1], [x + (w >> 1) + 1, y - 1], [x + (w >> 1) - 1, y - 1], [x + (w >> 1) - 2, y - 2], [x + (w >> 1) + 1, y - 2]], r); } },
    cape_clover: (p) => { p.all(weave(['#0d4526', '#17663a', '#0f5230', '#0a3a20'])); const leaf = (cx, cy, r) => (x, y) => [0, 1, 2, 3].some(i => { const a = i * Math.PI / 2 + Math.PI / 4 * 0, c = Math.cos(a), s = Math.sin(a), u = (x - cx) * c + (y - cy) * s, v = (y - cy) * c - (x - cx) * s; return HEART(0, -r * 0.98, r)(u, v); });
      p.all((x, y, o) => { const k = Math.floor(y / 12), u = (x + (k % 2) * 6) % 12, v = y % 12; return leaf(6, 6, 1.8)(u + 0.5, v + 0.5) ? lit(o, 0.09) : null; }); drape(p, 0.05); p.glow(20, 28, 19, '#7df08a', 0.35);
      p.shape((x, y) => Math.abs(x - 20 - ((y - 28) ** 2) * 0.011) < 1.3 && y > 28 && y < 53, (x, y) => (x < 20.5 + ((y - 28) ** 2) * 0.011 ? '#6fdc84' : '#2f9a4a'), '#06301a');
      p.shape(leaf(20, 28, 7.6), (x, y) => { const u = x + 0.5 - 20, v = y + 0.5 - 28, d = Math.hypot(u, v), m = Math.min(Math.abs(u), Math.abs(v)); if (m < 0.6 && d > 1.5) return '#c4f7b8'; if (Math.abs(d - 9) < 0.8) return '#a5f0a0'; if ((Math.round(d * 1.2) + Math.round(m)) % 4 === 0) return '#3aa856'; return u + v < -3 ? '#6ee384' : u + v > 6 ? '#2f9a4a' : '#4fc968'; }, '#06301a');
      p.dots([[12, 24], [13, 24], [12, 25], [26, 19], [27, 19]], '#ffffff'); braid(p, '#e8b82e', '#ffe27a'); },
    cape_heart: (p) => { p.all(weave(['#2a0712', '#4f0d1f', '#7a1430', '#4a0c1e'])); p.all((x, y, o) => ((x + y) % 10 === 0 || (x - y + 100) % 10 === 0) ? lit(o, 0.07) : null); drape(p, 0.06); p.glow(20, 26, 20, '#ff4d6a', 0.45);
      p.shape(HEART(20, 27, 13.5), (x, y) => { const u = x - 20, v = y - 25, s = u * 0.8 + v; if (oval(12.6, 19.6, 3.2, 2.2, -0.7)(x, y)) return '#ffffff'; if (oval(13.4, 20.6, 5, 3.8, -0.7)(x, y)) return '#ff9aa8'; if (oval(27.4, 18.4, 2.6, 1.2, 0.5)(x, y)) return '#ff8a98'; return s > 12 ? '#8a0a20' : s > 6.5 ? '#b80f28' : s > 0 ? '#dd1c35' : s > -9 ? '#ff2f46' : '#ff4d62'; }, '#14020a');
      p.dots([[5, 11], [6, 12], [5, 13], [4, 12], [34, 39], [35, 40], [34, 41], [33, 40], [35, 9], [6, 40]], '#ffd0d8'); braid(p, '#ff8fa3', null);
      // Ten of them, the last one empty.
      for (let i = 0; i < 10; i++) { const x = 7.5 + (i % 5) * 6.25, y = i < 5 ? 50 : 56; p.shape(HEART(x, y, 2.7), (u, v) => i === 9 ? '#3a0a18' : u + v < x + y - 1.6 ? '#ff9aa8' : '#ff2b3f', '#14020a'); } },
    cape_pirate: (p) => { p.all(weave(['#26252d', '#1b1a21', '#24232c', '#121116'])); drape(p, 0.09); p.glow(20, 27, 20, '#6a6880', 0.25);
      for (const s of [-1, 1]) { p.shape(any(stroke(20 - s * 12, 42, 20 + s * 12, 55, 3.6), oval(20 - s * 13, 40.6, 2.4, 2.4), oval(20 - s * 14.4, 43, 2.4, 2.4), oval(20 + s * 13, 56.4, 2.4, 2.4), oval(20 + s * 14.4, 54, 2.4, 2.4)), (x, y) => (x * 3 + y) % 11 === 0 ? '#cfc7b4' : y - s * (x - 20) * 0.54 > 49 ? '#bdb39c' : '#f1ece0', '#09080c'); }
      p.shape(any(oval(20, 22, 12.5, 11.5), box(12.4, 28, 27.6, 38)), (x, y) => { if (y > 34) return (x - 12) % 4 === 0 ? '#1a1820' : y > 36 ? '#cfc7b4' : '#f1ece0'; const s = (x - 20) * 0.7 + (y - 22); return s > 9 ? '#bdb39c' : s > 5 ? '#ddd5c2' : s < -11 ? '#ffffff' : '#f1ece0'; }, '#09080c');
      p.shape(any(oval(14.4, 25.4, 3.7, 3.5), oval(25.6, 25.4, 3.7, 3.5)), (x, y) => y < 23.5 ? '#050409' : '#17131f', '#a89f8a'); p.dots([[14, 26], [25, 26]], '#ff4a4a'); p.shape(poly([[20, 28], [17.6, 32.4], [22.4, 32.4]]), '#0c0a10');
      p.dots([[27, 14], [26, 15], [27, 16], [26, 17], [25, 18], [29, 31], [28, 32]], '#8a8272');
      p.shape((x, y) => oval(20, 21.6, 13, 12)(x, y) && y < 19.5 - Math.abs(x - 20) * 0.08, (x, y) => (x % 6 === 2 && y % 5 === 2) ? '#ffffff' : y > 16.5 ? '#8f1720' : x < 15 ? '#e2454e' : '#c22a34', '#4a0a10'); p.shape(any(poly([[32, 17], [38, 15], [36, 20]]), poly([[32, 19], [38, 24], [34, 25]])), '#a81f2a', '#4a0a10');
      braid(p, '#5a5866', '#8a8898'); },
    cape_music: (p) => { p.all(weave(['#1c0e40', '#3f1a78', '#7a2a9a', '#c23a9a'], 9)); drape(p, 0.05); p.glow(20, 26, 21, '#ff8ae8', 0.4);
      p.all((x, y, o) => { for (let i = 0; i < 5; i++) if (Math.abs(y - (17 + i * 4 + Math.sin(x * 0.2 + 1) * 2)) < 0.6) return mix(o, '#ffd0f4', 0.4); return null; });
      p.shape(any(poly([[14, 12], [31, 8], [31, 14], [14, 18]]), box(14, 12, 16.6, 37), box(28.4, 9, 31, 33), oval(12, 37, 4.8, 3.7, -0.35), oval(26.4, 33, 4.8, 3.7, -0.35)), (x, y) => { if (oval(12, 37, 4.8, 3.7, -0.35)(x, y) || oval(26.4, 33, 4.8, 3.7, -0.35)(x, y)) return y < 32 || (y < 36 && x < 17) ? '#d9fbff' : (y > 38 || (x > 20 && y > 34)) ? '#38b8e0' : '#7df0ff'; return x === 14 || x === 28 || y < 12 - (x - 14) * 0.2 ? '#ffffff' : '#e6dcff'; }, '#12062a');
      for (const [x, y] of [[7, 21], [32.6, 43]]) { p.shape(any(oval(x, y, 1.8, 1.4), box(x + 0.8, y - 6, x + 1.8, y), box(x + 0.8, y - 6, x + 3.4, y - 4.6)), '#ffe27a', '#12062a'); }
      for (let i = 0; i < 11; i++) { const h = 4 + Math.round(5 * Math.abs(Math.sin(i * 1.27 + 0.6)) + (i % 3)); for (let y = 0; y < h; y++) if (y % 2 === 0) p.shape(box(4 + i * 3, 59 - y, 6 + i * 3, 60 - y), y > 7 ? '#ff5a7a' : y > 4 ? '#ffd23a' : '#7df0ff'); } braid(p, '#ff9ae0', null); },
    cape_moon: (p) => { p.all((x, y) => ramp(['#070c26', '#101c48', '#1c3270', '#355a9c'], 12, 56)(x, y)); stars(p, 57, 0.06, 44); p.glow(23, 19, 22, '#7f9ce8', 0.55);
      p.shape(oval(23, 19, 11.5, 11.5), (x, y) => { const s = (x - 23) * 0.7 + (y - 19); for (const [a, b, r] of [[19, 14, 3], [27, 22, 3.6], [19.5, 24, 2.3], [27.5, 13, 1.9], [15, 20, 1.6], [23, 28, 1.5], [23, 18, 1.2]]) { const d = dist(x, y, a, b); if (d < r) return x + y < a + b - r * 0.5 ? '#a3adca' : d > r - 1 ? '#e2e7f5' : '#bcc5dc'; } return s > 10 ? '#cdd5ea' : hash(x, y, 58) < 0.08 ? '#e6eaf6' : s > 4 ? '#eef1fa' : '#ffffff'; }, '#c3d0f5');
      for (const [x, y, w] of [[6, 27, 10], [33, 32, 11], [16, 36, 9]]) p.shape(any(oval(x, y, w, 1.6), oval(x + 2, y - 1.2, w * 0.5, 1.5)), (u, v, o) => mix(o, v < y - 0.5 ? '#a9bdf0' : '#5f7cc0', 0.55));
      for (const [x, y] of [[8, 14], [33, 6], [12, 7]]) p.dots([[x, y], [x - 1, y - 1], [x - 2, y - 1], [x + 1, y - 1], [x + 2, y - 1], [x - 3, y], [x + 3, y]], '#0a0f22');
      p.shape((x, y) => y > 50 + Math.sin(x * 0.2 + 2) * 3, '#26417e'); for (const [x, t] of [[5, 42], [12, 46], [21, 45], [29, 43], [36, 40]]) fir(p, x + 0.5, t, 60, '#1c3268', '#1c3268'); p.shape((x, y) => y > 58 + Math.sin(x * 0.3) * 1.4, '#070d20'); for (const [x, t] of [[1, 46], [9, 51], [17, 53], [26, 52], [33, 49], [39, 47]]) fir(p, x + 0.5, t, 63, '#070d20', '#070d20'); p.dots([[16, 60], [18, 60], [30, 58], [32, 58]], '#ffe27a'); },
  };
  for (const c of CAPES) if (HD[c.id]) Object.assign(c, { hd: true, bg: paper(HD[c.id]), pal: {}, art: [], at: [0, 0] });
  }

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
