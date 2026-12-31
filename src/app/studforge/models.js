// Show models, in stud units. Each record flies as one piece, including its studs.
export const red = 0xe92314,
  yellow = 0xffbb00,
  blue = 0x0766ca,
  white = 0xfffaf0;
const ink = 0x1a1b21,
  tire = 0x18171b,
  dark = 0x393e48,
  steel = 0x9cabb5;
const orange = 0xff6400,
  glass = 0x0b3e57,
  teal = 0x17c5c9,
  green = 0x018360;
const sides = [-1, 1],
  pi = Math.PI;
export const colors = [red, blue, yellow, white, red, orange, teal, yellow, green];

export function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function model(draw) {
  const parts = [];
  function block(x, y, z, w, h, d, c, studs = true, rot = [0, 0, 0], shape = 'box') {
    parts.push({ x, y, z, w, h, d, c, studs, rot, shape });
  }
  const tile = (...args) => block(...args, false);
  const disc = (x, y, z, size, h, c, axis = 'y', shape = 'disc') => {
    const r = axis === 'z' ? [pi / 2, 0, 0] : axis === 'x' ? [0, 0, pi / 2] : [0, 0, 0];
    block(x, y, z, size, h, size, c, false, r, shape);
  };
  const ball = (x, y, z, w, h, d, c) => block(x, y, z, w, h, d, c, false, [0, 0, 0], 'ball');
  draw(block, tile, disc, ball);
  return parts;
}

export function racer() {
  return model((b, t, d, sphere) => {
    // Low slung chassis, front wing with two stacked foils and end plates
    t(0, -1.22, 0, 16, 0.45, 4, ink);
    b(-8.95, -1.58, 0, 2, 0.36, 9, ink);
    b(-9.63, -1.27, 0, 1, 0.28, 9, red);
    t(-8.72, -1.14, 0, 1, 0.38, 9, white);
    for (const side of sides) {
      b(-8.45, -0.81, side * 2.5, 1, 0.36, 3, red);
      b(-9, -1.11, side * 4.5, 2.6, 1.18, 0.4, red);
      t(-8.98, -1.73, side * 4.5, 2.7, 0.15, 0.55, ink);
    }
    b(-5.3, -0.74, 0, 8, 0.55, 2, red);
    b(-4.4, -0.21, 0, 7, 0.5, 2, red);
    b(-3, 0.23, 0, 5, 0.4, 2, red);
    b(-1.85, 0.63, 0, 3, 0.4, 2, red);
    b(-8.62, -0.3, 0, 1, 0.35, 2, yellow);
    b(-5.35, 0.04, 0, 6, 0.37, 2, red, true, [0, 0, 0.205]);
    // White roundel and a brick-built number 7 on the bonnet
    d(-3.32, 0.7, 0, 1.6, 0.17, white);
    t(-3, 0.83, 0, 0.23, 0.1, 0.83, ink);
    b(-3.36, 0.83, 0.1, 0.92, 0.1, 0.21, ink, false, [0, -0.41, 0]);
    for (let row = 0; row < 4; row++)
      for (let col = 0; col < 3; col++) b(-0.65 + col * 2, -0.63, row - 1.5, 2, 1, 1, red);
    t(1, 0.02, 0, 6, 0.4, 4, ink);
    for (const side of sides) {
      const z = side * 2.5;
      t(1.55, -1.31, z, 7, 0.36, 2, ink);
      b(1.24, -0.83, z, 6, 0.62, 2, red);
      t(1.34, -0.37, z, 6, 0.28, 2, white);
      b(1.24, 0.05, z, 6, 0.55, 2, red);
      t(-1.79, -0.12, z, 0.18, 0.66, 1.5, ink);
      b(1.36, 0.62, side * 1.5, 6, 0.75, 1, red);
      t(-0.53, 1.09, side * 1.5, 2, 0.24, 1, white);
      b(2.33, 1.12, side * 1.5, 3, 0.36, 1, red);
      b(-0.8, 1.14, side * 2.09, 0.32, 0.3, 1.15, ink, false, [0, 0, 0.23]);
      t(-0.9, 1.33, side * 2.6, 0.54, 0.55, 1, red);
      for (let i = 0; i < 3; i++) t(2 + i * 0.5, 0.36, z, 0.25, 0.08, 1.35, ink);
    }
    // Helmet, visor and air intake
    d(0.48, 0.52, 0, 1.92, 0.52, ink);
    sphere(0.46, 1.34, 0, 2.02, 2.1, 1.94, yellow);
    sphere(0.09, 1.49, 0, 1.92, 1.05, 1.96, glass);
    d(0.48, 2.34, 0, 0.85, 0.21, yellow);
    b(2.43, 1.22, 0, 2, 2.13, 2, red);
    t(1.39, 1.91, 0, 0.18, 0.67, 1.55, ink);
    b(2.39, 2.49, 0, 2, 0.38, 2, red);
    for (const side of sides)
      for (const col of sides)
        for (const row of sides) b(5.38 + col, 0.27 + 0.5 * row, side * 0.5, 2, 1, 1, red);
    b(5.18, 1.78, 0, 4, 0.57, 2, red, true, [0, 0, -0.33]);
    b(6.34, -0.73, 0, 5, 0.73, 4, ink);
    d(8.88, -0.53, 0, 1, 1.41, dark, 'x');
    d(9.62, -0.53, 0, 0.7, 0.08, ink, 'x');
    // Rear spoiler
    for (const side of sides) {
      t(8.54, 0.44, side, 1, 2.55, 0.55, ink);
      b(8.59, 2.04, side * 3, 2.79, 1.84, 0.4, red);
      t(8.59, 1.77, side * 3.21, 2.78, 0.32, 0.05, white);
    }
    b(8.56, 1.54, 0, 2, 0.4, 6, ink);
    b(8.64, 2.35, 0, 2, 0.5, 6, red, true, [0, 0, 0.18]);
    // Independent slicks, sidewall inlays, recessed hubs and axle caps
    for (const x of [-5.61, 5.99]) {
      d(x, -0.51, 0, 0.58, 9, ink, 'z');
      const width = x > 0 ? 2.95 : 2.37,
        size = x > 0 ? 4.64 : 4.12;
      for (const side of sides) {
        const z = side * (4.2 + width / 2);
        d(x, -0.38, side * 4.2, size, width, tire, 'z', 'tire');
        d(x, -0.38, z, size * 0.86, 0.06, yellow, 'z', 'ring');
        d(x, -0.38, z, size * 0.63, 0.14, dark, 'z');
        d(x, -0.38, z + side * 0.07, size * 0.54, 0.1, ink, 'z');
        for (let k = 0; k < 6; k++) {
          const a = (k * pi) / 3;
          d(x + 0.74 * Math.cos(a), -0.38 + 0.74 * Math.sin(a), z + side * 0.14, 0.4, 0.12, 0x06070a, 'z');
        }
        d(x, -0.38, z + side * 0.18, 0.91, 0.3, steel, 'z');
        d(x, -0.38, z + side * 0.37, 0.58, 0.18, red, 'z');
      }
    }
  });
}

export function rocket() {
  return model((b, t, d, s) => {
    for (let i = 0; i < 10; i++) {
      const width = [4, 5, 5, 5, 5, 5, 5, 4, 3, 2][i];
      const c = i === 1 || i >= 7 ? red : i === 2 ? blue : white;
      d(0, -4.7 + i * 1.12, 0, width, 1.11, c);
      for (const a of [0, pi / 2, pi, pi * 1.5])
        d(
          (Math.sin(a) * width) / 2,
          -4.7 + i * 1.12,
          (Math.cos(a) * width) / 2,
          0.57,
          0.24,
          c,
          Math.abs(Math.cos(a)) > 0.1 ? 'z' : 'x',
        );
    }
    d(0, 6.46, 0, 1, 1.1, red);
    d(0, 7.12, 0, 0.56, 0.3, red);
    for (const k of sides) {
      d(0, 1.05, k * 2.41, 2.95, 0.45, blue, 'z');
      d(0, 1.05, k * 2.65, 2.45, 0.28, white, 'z');
      s(0, 1.05, k * 2.79, 2.11, 2.11, 0.85, glass);
      for (let j = 0; j < 5; j++) {
        b(k * (2.55 + j * 0.46), -1.89 - j, 0, 2, 1, 1, red);
        if (j < 4) b(0, -1.89 - j, k * (2.32 + j * 0.46), 1, 1, 2, red);
      }
      d(k * 4.56, -6.59, 0, 1.55, 0.42, ink);
    }
    d(0, -5.7, 0, 3, 0.86, dark);
    d(0, -6.44, 0, 3.62, 0.63, ink);
    for (let x = -1; x <= 1; x++)
      for (let z = -1; z <= 1; z++) {
        const n = 2.6 - 0.72 * (Math.abs(x) + Math.abs(z));
        b(x, -6.85 - n / 2, z, 1, n, 1, orange);
        b(x, -7.45 - n, z, 1, 1, 1, yellow);
      }
  });
}

export function robot() {
  return model((b, t, d) => {
    d(0, 6.39, 0, 0.3, 1.9, ink);
    d(0, 7.42, 0, 0.97, 0.81, red);
    b(0, 5.23, 0, 6, 0.64, 4, yellow);
    b(0, 3.14, 0, 8, 3.6, 4, yellow);
    b(0, 1.09, 0, 7, 0.52, 4, yellow);
    t(0, 3.38, 2.12, 7, 2.67, 0.42, ink);
    for (const k of sides) {
      t(1.77 * k, 3.5, 2.37, 0.62, 1.36, 0.22, teal);
      d(4.22 * k, 3, 0, 2.1, 0.67, dark, 'x');
      d(4.62 * k, 3, 0, 1.45, 0.43, red, 'x');
      d(2.84 * k, -1.95, 0, 2, 1.21, ink, 'x');
      for (let i = 0; i < 3; i++) {
        const sign = k === 1 ? 1 : -1;
        d(
          k * (3.75 + i * 0.92),
          -1.96 + (i === 0 ? 0 : sign * (i - 1) * 1.25),
          0,
          1.98,
          0.85,
          yellow,
          i === 2 ? 'y' : 'x',
        );
      }
      const y = -1.96 + k * 2.44;
      d(k * 5.59, y, 0, 1.41, 0.85, dark);
      for (const f of sides) b(k * 5.59 + f * 0.67, y + k * 0.61, 0, 0.48, 1.22, 1.24, ink);
      d(1.5 * k, -4.83, 0, 1.84, 2.89, dark);
      for (let x = 0; x < 2; x++)
        for (let z = -1; z <= 1; z++) b(1.5 * k + x - 0.5, -6.14, z, 1, 1, 1, yellow);
      for (let z = -1; z <= 1; z++) b(1.5 * k, -5.16, z, 2, 1, 1, red);
      b(1.5 * k, -6.97, 0.47, 2, 0.54, 4, ink);
    }
    d(0, 0.46, 0, 2, 0.9, dark);
    b(0, -1.24, 0, 5, 2.34, 3, yellow);
    for (const x of sides) for (let z = -1; z <= 1; z++) b(x, -2.89, z, 2, 1, 1, white);
    t(0, -1.67, 1.52, 3.75, 2, 0.47, white);
    d(-0.77, -1.6, 1.82, 1.3, 0.34, red, 'z');
    for (let i = 0; i < 3; i++) t(0.78, -1.12 - i * 0.52, 1.8, 1.12, 0.22, 0.2, ink);
  });
}

export function castle(tall = false) {
  return model((b, t, d) => {
    const rand = random(89);
    b(0, -5.72, 0, 16, 0.6, 10, green);
    for (const k of sides) {
      for (const z of sides) {
        const x = 5 * k,
          depth = 3 * z;
        for (let i = 0; i < 6; i++) {
          b(x, i - 4.97, depth, 3, 1, 3, i % 2 === 0 ? steel : 0xd5d8da);
          if (i === 4) t(x, -0.98, depth + z * 1.53, 0.72, 1.48, 0.11, ink);
        }
        for (const side of sides)
          for (let i = 0; i < 4; i++) b(x + side, 0.54, depth + i - 1.5, 2, 1, 1, white);
        for (const f of sides) for (const g of sides) b(x + f * 1.5, 1.5, depth + g * 1.5, 1, 1, 1, steel);
      }
      b(5 * k, -3, 0, 2, 4, 4, steel);
      if (k === 1)
        for (let row = 0; row < 5; row++) {
          for (let i = 0; i < 3; i++)
            b((i - 1) * 2.1, row - 4.95, 3, 2.1, 1, 1, rand() > 0.5 ? 0xcbced3 : steel);
        }
      b(k * 1.66, -3.39, 3.55, 0.57, 4.2, 0.52, white);
    }
    t(0, -3.47, 3.58, 2.7, 3.89, 0.41, 0x704033);
    for (const i of [-4.46, -2.76]) t(0, i, 3.85, 2.82, 0.35, 0.21, dark);
    const extra = tall ? 2 : 0;
    for (let i = 0; i < 8 + extra; i++) b(0, -4.98 + i, -0.8, 5, 1, 4, i % 2 ? white : 0xd5d8da);
    for (const k of sides) t(k, 1.27 + extra, 1.24, 0.74, 1.75, 0.25, glass);
    for (let j = 0; j < 4; j++) b(0, 2.86 + j * 0.8 + extra, -0.8, 6 - j * 1.36, 0.84, 5 - j, blue);
    d(0, 6.81 + extra, -0.8, 0.24, 3, dark);
    for (const k of sides) for (const y of [0, 1]) b(k * 5, -3.65 + y, 5, 2, 1, 1, red);
    for (const y of [0, 1]) b(1.06, 6.96 + extra + y, -0.8, 2, 1, 1, red);
  });
}

export function plane() {
  return model((b, t, d) => {
    for (const z of sides) {
      b(0, 1.86, 3.5 * z, 4, 0.65, 7, yellow);
      b(0, -1.27, 3.5 * z, 4, 0.65, 7, yellow);
      for (const y of [1.86, -1.27]) {
        for (const k of sides) {
          b(k, y, 8.5 * z, 2, 1, 1, red);
          b(k, y, 7.5 * z, 2, 1, 1, white);
        }
        d(0, y + 0.42, 5.5 * z, 2.4, 0.25, white);
        d(0, y + 0.58, 5.5 * z, 1.55, 0.19, red);
      }
      for (const x of [-1, 1]) d(x, 0.33, 6 * z, 0.35, 3.1, ink);
      d(-2, -2.49, 1.46 * z, 0.48, 2.41, dark);
      d(-2, -3.54, 1.46 * z, 2.3, 1.12, tire, 'z', 'tire');
      d(-2, -3.54, 2 * z, 1.26, 0.19, white, 'z');
    }
    b(0, 0, 0, 10, 2.14, 3, yellow);
    b(6, 0.22, 0, 4, 1.52, 2, yellow);
    b(7, 1.47, 0, 3, 2, 1, red);
    b(7.55, 2.8, 0, 2, 0.65, 1, red);
    b(6.82, 0.43, 0, 2, 0.51, 7, red);
    b(3.52, 1.1, 0, 2, 1, 2, glass);
    d(-5, 0, 0, 3.7, 1.82, red, 'x');
    d(-6, 0, 0, 2.88, 0.43, dark, 'x');
    b(-6.57, 0, 0, 0.62, 8, 1, ink, false, [0.44, 0, 0]);
    d(-7.1, 0, 0, 1.55, 1.1, yellow, 'x');
  });
}

export function town() {
  const rand = random(313);
  const city = model((b, t, d) => {
    b(0, -4.51, 0, 22, 0.74, 16, green);
    for (const z of [-5, 4])
      for (let i = 0; i < 5; i++) {
        const levels = 1 + Math.floor(rand() * (z < 0 ? 6 : 2));
        const x = (i - 2) * 4,
          color = [white, red, blue, orange, yellow][i];
        for (let j = 0; j < levels; j++) {
          b(x, -3 + j * 2, z, 3, 1.96, 4, color);
          for (const k of sides) t(x + k * 0.73, -3 + j * 2, z + 2, 0.93, 1.2, 0.25, glass);
        }
        b(x, -4 + levels * 2, z, 3, 0.54, 4, white);
      }
    b(0, -4.1, 0, 22, 0.34, 4, dark);
    for (let i = -5; i <= 5; i++) t(i * 2, -3.89, 0, 1, 0.18, 0.32, white);
    for (const k of sides) {
      d(k * 9.5, -2, 0, 0.47, 4, 0x72452c);
      d(k * 9.5, -0.55, 0, 2.6, 3, green);
    }
  });
  return city;
}

// Pair copies once. The source and target indices are also used for reverse scrolling.
// A quarter-turn changes a brick's pose, not its inventory identity.
export function matchPieces(from, to) {
  const key = (p) => [p.shape, p.c, p.studs, p.h, Math.min(p.w, p.d), Math.max(p.w, p.d)].join('/');
  const stock = new Map();
  to.forEach((piece, index) => {
    const id = key(piece);
    if (!stock.has(id)) stock.set(id, []);
    stock.get(id).push(index);
  });
  const pairs = [];
  const usedFrom = new Set(),
    usedTo = new Set();
  from.forEach((piece, i) => {
    const j = stock.get(key(piece))?.shift();
    if (j === undefined) return;
    pairs.push({ i, j, turn: piece.w !== to[j].w });
    usedFrom.add(i);
    usedTo.add(j);
  });
  return { pairs, usedFrom, usedTo };
}
