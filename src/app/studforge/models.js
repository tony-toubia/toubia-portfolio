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
    const part = { x, y, z, w, h, d, c, studs, rot, shape };
    parts.push(part);
    return part;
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
    b(5.18, 1.78, 0, 4, 0.57, 2, red, true, [0, 0, -0.33]).slot = true;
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

// Small facade details use the low-poly tile batch. Reserve studs and bevels for
// the silhouette, the masonry, exposed floors and the pieces seen close up.
function landscape(draw) {
  return model((b, t, d) => {
    const tile = (x, y, z, w, h, depth, c, angle = 0) =>
      b(x, y, z, w, h, depth, c, false, [0, 0, angle], 'tile');
    const tree = (x, y, z, size) => {
      tile(x, y + 0.5 * size, z, 0.4 * size, size, 0.4 * size, 0x78442a);
      for (let i = 0; i < 3; i++)
        d(
          x,
          y + (1 + i * 0.69) * size,
          z,
          (2.2 - 0.58 * i) * size,
          0.86 * size,
          i === 1 ? 0x008758 : 0x005740,
        );
    };
    const sea = (width, depth, y) => {
      t(0, y - 0.48, 0, width, 0.6, depth, 0x102742);
      t(0, y, 0, width, 0.42, depth, 0x058cb5);
      const rand = random(327);
      for (let i = 0; i < 32; i++)
        tile(
          (rand() - 0.5) * (width - 2),
          y + 0.23,
          depth / 2 - 0.4 - rand() * 3,
          rand() + 0.52,
          0.1,
          0.27,
          i % 4 ? teal : white,
        );
    };
    draw(b, t, d, tile, tree, sea);
  });
}

export function citadel() {
  return landscape((b, t, d, tile, tree, sea) => {
    const rand = random(64);
    const cream = 0xf5e5c4,
      trim = 0xb39776,
      navy = 0x103473,
      slate = 0x4f6273;
    sea(24, 17, -10);
    // Staggered basalt columns, topped with patches of turf.
    for (let i = -5; i <= 5; i++)
      for (let j = -3; j <= 2; j++) {
        if (Math.abs(i) + Math.abs(j) > 7) continue;
        const h = 5 - Math.max(0, Math.abs(i) - 3) * 1.2 - (j === 2 ? 1.4 : 0) + rand();
        b(i * 2, -9.8 + h / 2, 2 * j, 2, h, 2, [slate, steel, 0x80929e][Math.floor(rand() * 3)]);
        b(i * 2, -9.8 + h, 2 * j, 2, 0.48, 2, green);
      }
    b(0, -4.55, -1, 17, 0.69, 10, slate, false);
    const slit = (x, y, z, h) => {
      tile(x, y, z, 0.8, h, 0.25, navy);
      tile(x, y, z + 0.15, 0.39, h * 0.76, 0.09, yellow);
      tile(x, y - h * 0.51, z, 1.05, 0.21, 0.43, white);
    };
    const spire = (x, z, top, w, flag) => {
      for (let y = -3.65; y < top; y++) b(x, y, z, w, 1, w, Math.round(y) % 3 ? cream : white, false);
      for (const s of sides) {
        tile(x + s * (w / 2 - 0.2), top - 2.7, z + w / 2, 0.42, 4.9, 0.4, trim);
        tile(x + (s * w) / 2, top - 1.93, z, 0.15, 1.9, 0.74, navy);
      }
      slit(x, top - 2, z + w / 2, 1.98);
      b(x, top - 0.14, z, w + 0.62, 0.54, w + 0.62, trim, false);
      b(x, top + 0.36, z, w + 1, 0.53, w + 1, white);
      const layers = w + 1;
      for (let k = 0; k < layers; k++)
        b(x, top + 1 + k * 0.76, z, layers - k, 0.84, layers - k, k % 2 ? blue : navy);
      const peak = top + 1 + layers * 0.76;
      d(x, peak, z, 0.78, 0.73, yellow);
      if (flag) {
        d(x, peak + 1.21, z, 0.16, 2.4, ink);
        b(x + 1, peak + 1.7, z, 2, 1, 1, red);
        tile(x + 2.21, peak + 1.82, z, 0.56, 0.69, 0.55, red);
      }
    };
    // Great hall and lantern tower
    for (let row = 0; row < 11; row++) b(0, -3.7 + row, -2, 8, 1, 5, row % 4 ? cream : white, false);
    for (const x of [-2.6, 0, 2.6]) for (const y of [1.8, 5.03]) slit(x, y, 0.56, 2.22);
    for (let i = 0; i < 4; i++) b(0, 7.27 + i * 0.72, -2, 9 - i * 1.5, 0.82, 6 - i, i % 2 ? navy : blue);
    spire(0, -2.45, 10, 3, true);
    spire(-5.7, -3.5, 5, 4, true);
    spire(5.7, -3.5, 6, 4, true);
    for (const k of sides) {
      spire(k * 7, 2, 1, 3, false);
      spire(k * 3.92, 1.55, 3, 2, false);
      for (let i = 0; i < 4; i++)
        for (const dx of sides)
          for (const dz of sides) b(4 * k + dx, i - 3.73, 3.36 + dz * 0.5, 2, 1, 1, i % 2 ? white : cream);
      for (let i = 0; i < 2; i++) b(k * (3 + i * 2), 0.25, 3.36, 1, 1, 2, white);
      b(k * 2, -1.52, 4.32, 1, 5.44, 1, trim);
      tile(k * 2, -1.37, 4.9, 0.94, 2.88, 0.22, red);
      tile(k * 2, -1.1, 5.07, 0.54, 0.54, 0.16, yellow, pi / 4);
      for (let i = 0; i < 3; i++)
        tree(k * (8.85 - i * 0.93), -7.4 + i * 0.35, 3.1 + i * 0.9, 0.95 + i * 0.17);
    }
    // Drawbridge, raised gate and gilt lintel
    for (let i = -2; i <= 2; i++) tile(i * 0.56, -2.47, 4, 0.55, 3.7 - Math.abs(i) * 0.42, 0.7, 0x612f20);
    for (const y of [-3.5, -1.93]) tile(0, y, 4.41, 2.85, 0.24, 0.24, ink);
    b(0, 0.36, 4, 4, 1, 2, white);
    d(0, 0.36, 5.1, 0.8, 0.27, yellow, 'z');
    for (let i = 0; i < 5; i++) {
      b(0, -4.4 - i * 0.46, 4.57 + i * 0.8, 3, 0.49, 1, 0x9b5533);
      for (const k of sides) b(k * 1.84, -4.2 - i * 0.46, 4.57 + i * 0.8, 0.59, 0.89, 1, white);
    }
  });
}

export function town() {
  return landscape((b, t, d, tile, tree, sea) => {
    const rand = random(752);
    const coral = 0xe34226,
      sky = 0x3ca7d5,
      slate = 0x193557,
      sand = 0xffce86;
    sea(28, 19, -9);
    t(0, -7.78, -3.87, 27, 2, 10.6, slate);
    b(0, -6.67, -3.87, 27, 0.51, 10.6, green);
    t(0, -6.4, 1.4, 27, 0.8, 0.54, white);
    function tower(x, z, width, floors, color, setbacks = 0) {
      let y = -6.4;
      for (let j = 0; j < floors; j++) {
        if (setbacks && j >= floors - setbacks) width -= 0.65;
        const n = Math.max(1, Math.floor(width));
        tile(x, y + 0.84, z, width, 1.62, width, color);
        for (let i = 0; i < n; i++) {
          const offset = width * ((i + 0.5) / n - 0.5);
          for (const side of [-1, 0, 1]) {
            const shade = rand() < 0.23 ? sand : color === slate ? sky : glass;
            tile(
              side ? x + (side * width) / 2 : x + offset,
              y + 0.86,
              side ? z + offset : z + width / 2,
              side ? 0.1 : 0.55,
              1.04,
              side ? 0.58 : 0.12,
              shade,
            );
          }
        }
        tile(x, y + 1.61, z, width + 0.21, 0.19, width + 0.21, color === slate ? steel : white);
        y += 1.69;
      }
      b(x, y + 0.22, z, width + 0.25, 0.4, width + 0.25, color);
      if (setbacks) {
        d(x, y + 1.04, z, 1.04, 1.33, yellow);
        d(x, y + 2.86, z, 0.25, 3.14, steel);
        d(x, y + 4.49, z, 0.38, 0.38, red);
      } else b(x + 0.29, y + 0.77, z, 1, 0.67, 1, steel);
    }
    tower(-10, -5, 3, 6, sky);
    tower(-5.55, -5, 4.4, 10, 0xf5cc88, 3);
    tower(-0.8, -6, 4, 7, slate, 2);
    tower(3.72, -5, 4, 9, blue);
    tower(9.21, -5, 4.5, 5, coral);
    for (let i = 0; i < 6; i++)
      tower(i * 4.1 - 10, -0.84, 3, 2 + (i % 3), [white, red, slate, yellow, teal, white][i]);
    for (let i = -3; i <= 3; i++) tree(i * 4 - 1.66, -6.23, 1.22, 0.7);
    // The racing line is continuous across the suspension bridge.
    t(0, -4.31, 5, 28, 0.64, 4, ink);
    for (let i = -6; i <= 6; i++) tile(i * 2, -3.96, 5, 1.25, 0.1, 0.21, white);
    for (const k of sides) {
      b(k * 8, -6.7, 5, 2, 4, 5, steel);
      for (const z of [3, 7]) {
        b(k * 8, -1.3, z, 1, 7, 1, coral);
        b(k * 8, 2.45, z, 1, 0.58, 1, white);
        t(0, -4.3, z, 28, 0.6, 0.26, red);
      }
      for (const y of [1, 2.1]) tile(k * 8, y, 5, 1, 0.5, 5, coral);
    }
    const cable = (x) => (x < -8 || x > 8 ? 2 - (Math.abs(x) - 8) * 0.88 : (x * x) / 16 - 2);
    for (let i = -14; i < 14; i++) {
      const y = cable(i),
        dy = cable(i + 1) - y;
      tile(i + 0.5, y + dy / 2, 3, Math.hypot(1, dy) + 0.1, 0.22, 0.26, red, Math.atan(dy));
      if (i % 2 === 0) tile(i, (y - 4) / 2, 3, 0.12, y + 4, 0.15, red);
    }
  });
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
