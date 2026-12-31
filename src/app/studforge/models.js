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

// Coordinates are the lower corner in whole studs (x,z) and plates (layer).
// Stud pitch, brick, plate and stud heights are 20, 24, 8 and 4 LDraw units.
// A part's local +Y is its pull-off axis, including face tiles and wheels.
function build(floor, draw, open = true) {
  const parts = [];
  function add(x, y, z, w, h, d, c, studs = true, shape = 'box', rot = [0, 0, 0]) {
    const part = { x, y, z, w, h, d, c, studs, shape, rot };
    parts.push(part);
    return part;
  }
  function put(x, layer, z, w, d, c, height = 1, studs = true, shape = 'box') {
    const part = add(
      x + w / 2,
      floor + (layer + height / 2) * 0.4,
      z + d / 2,
      w,
      Number((height * 0.4).toFixed(1)),
      d,
      c,
      studs,
      shape,
    );
    part.layer = layer;
    part.open = open;
    return part;
  }
  const brick = (x, y, z, w, d, c) => put(x, y, z, w, d, c, 3);
  const round = (x, y, z, size, c, height = 1) => put(x, y, z, size, size, c, height, true, 'disc');
  // Modified 1x1 brick (87087). The side stud is half a stud below
  // the top face, not centered vertically. Its tile unplugs horizontally.
  function face(x, y, z, c, color, dx = 0, dz = 1, shape = 'box') {
    // 22885 spans five plates and carries a 2 x 2 array on its long face.
    const size = shape === 'porthole' ? 2 : 1;
    const host = put(x, y, z, size, 1, c, size === 2 ? 5 : 3);
    host.fit = 'side';
    host.out = [dx, 0, dz];
    const cap = add(
      host.x + 0.7 * dx,
      host.y + (size === 2 ? 0 : 0.1),
      host.z + 0.7 * dz,
      size,
      0.4,
      size,
      color,
      false,
      shape,
      dx ? [0, 0, (-dx * pi) / 2] : [(dz * pi) / 2, 0, 0],
    );
    cap.host = host;
    return cap;
  }
  function axle(x, y, span, diameter, width) {
    const bearing = put(x, y, -span / 2, 2, span, ink);
    bearing.fit = 'axle';
    for (const k of sides) {
      const wheel = add(
        x + 1,
        bearing.y,
        k * (span / 2 + 0.1 + width / 2),
        diameter,
        width,
        diameter,
        tire,
        false,
        'tire',
        [(k * pi) / 2, 0, 0],
      );
      wheel.host = bearing;
    }
  }
  draw(put, brick, round, face, axle);
  const levels = [...new Set(parts.map((p) => p.layer).filter(Number.isFinite))].sort((a, b) => a - b);
  for (const p of parts) p.order = p.host ? 1 : levels.indexOf(p.layer) / levels.length;
  return parts;
}

function racer() {
  return build(-1.4, (p, b, r, face, axle) => {
    // Two axle plates, captured between the floor and longitudinal spine.
    p(-7, 0, -1, 8, 2, ink);
    p(1, 0, -1, 8, 2, ink);
    for (const x of [-7, 5]) axle(x, 1, 4, 3.92, 2.45);
    p(-5, 1, -1, 3, 2, red);
    p(-2, 1, -3, 6, 6, ink);
    p(7, 1, -1, 2, 2, ink);
    p(-9, 2, -1, 8, 2, red);
    p(-1, 2, -1, 8, 2, red);
    p(4, 1, -1, 1, 2, ink);
    p(-7, 3, -1, 6, 2, red);
    p(-5, 4, -1, 4, 2, red);
    p(-3, 5, -1, 2, 2, red);
    p(-3, 6, -1, 2, 2, white, 1, false, 'disc');
    p(-9, 3, -1, 2, 2, red);
    p(-9, 4, -1, 1, 2, yellow);
    // Removable nose assembly. Keep the tyres clear of both end plates.
    p(-10, 1, -4, 2, 8, ink).wing = true;
    for (const k of sides) {
      const z = k < 0 ? -4 : 1;
      p(-10, 2, z, 2, 3, red).wing = true;
      p(-9, 3, z, 1, 3, white).wing = true;
      p(-10, 3, k < 0 ? -4 : 3, 1, 1, red).wing = true;
      p(-10, 4, k < 0 ? -4 : 3, 2, 1, red).wing = true;
      const side = k < 0 ? -3 : 1;
      p(-2, 2, side, 6, 2, red);
      for (const x of [-2, 0, 2]) p(x, 3, side, 2, 2, white);
      for (const x of [-2, 0, 2]) p(x, 4, side, 2, 2, red);
      p(-1, 5, side, 4, 2, red);
      p(-1, 6, k < 0 ? -2 : 1, 4, 1, red);
      p(-1, 7, k < 0 ? -2 : 1, 2, 1, white, 1, false);
      p(1, 7, k < 0 ? -2 : 1, 2, 1, red);
      b(7, 2, k < 0 ? -1 : 0, 2, 1, ink);
      b(7, 5, k < 0 ? -1 : 0, 2, 1, ink);
      b(7, 9, k < 0 ? -4 : 3, 2, 1, red);
    }
    p(7, 8, -4, 2, 8, ink);
    p(7, 9, -3, 2, 6, red);
    p(7, 10, -3, 1, 6, red);
    p(7, 11, -3, 1, 6, red);
    b(-1, 3, -1, 2, 2, ink);
    r(-1, 6, -1, 2, yellow, 3);
    r(-1, 9, -1, 2, glass);
    r(-1, 10, -1, 2, yellow);
    b(1, 3, -1, 2, 2, red);
    b(1, 6, -1, 2, 2, red);
    p(1, 9, -1, 2, 2, red);
    p(3, 3, -1, 4, 2, red);
    b(3, 4, -1, 4, 2, red).slot = true;
  });
}

function rocket() {
  return build(-8, (p, b, r, face) => {
    for (const k of sides) {
      for (const h of sides) {
        const x = k - 1,
          z = h - 1;
        b(x, 0, z, 2, 2, yellow);
        b(x, 3, z, 2, 2, orange);
        p(x, 6, z, 2, 2, dark);
      }
      // The feet step inward, locking into the lower fuselage.
      for (let i = 0; i < 3; i++) {
        const offset = 4 - i;
        b(k === 1 ? offset : -offset - 2, 6 + 3 * i, -1, 2, 2, red);
        b(-1, 6 + 3 * i, k === 1 ? offset : -offset - 2, 2, 2, red);
      }
      p(k === 1 ? 4 : -6, 5, -1, 2, 2, ink);
      p(-1, 5, k === 1 ? 4 : -6, 2, 2, ink);
    }
    p(-2, 7, -2, 4, 4, ink);
    b(-2, 8, -2, 2, 4, white);
    b(0, 8, -2, 2, 4, white);
    p(-2, 11, -2, 4, 4, red);
    b(-2, 12, -2, 4, 2, blue);
    b(-2, 12, 0, 4, 2, blue);
    for (const k of sides) {
      p(-3, 15, k === 1 ? 0 : -1, 6, 1, white);
      p(-1, 16, k === 1 ? 0 : -3, 2, 3, white);
      for (const x of [-2, 1]) {
        p(x, 15, k === 1 ? 1 : -2, 1, 1, white);
        p(x, 16, k === 1 ? 0 : -2, 1, 2, white);
      }
    }
    p(-1, 15, 1, 2, 2, white);
    p(-1, 15, -3, 2, 2, white);
    for (const y of [17, 20, 23]) {
      b(-2, y, -1, 4, 2, white);
      for (const z of [-2, 1]) {
        if (y === 17) b(-2, y, z, 4, 1, white);
        else {
          b(-2, y, z, 1, 1, white);
          if (y === 20) face(-1, y, z, white, glass, 0, Math.sign(z), 'porthole');
          else p(-1, 25, z, 2, 1, white);
          b(1, y, z, 1, 1, white);
        }
      }
    }
    for (const x of [-2, 0]) for (const z of [-2, 0]) p(x, 26, z, 2, 2, white);
    for (const x of [-2, 0]) for (const z of [-2, 0]) p(x, 27, z, 2, 2, red);
    for (const x of [-2, 0]) for (const z of [-2, 0]) p(x, 28, z, 2, 2, red);
    for (const x of [-1, 0]) for (const z of [-1, 0]) b(x, 29, z, 1, 1, red);
    r(-1, 32, -1, 2, red);
    r(-1, 33, -1, 2, red, 3);
    r(-1, 36, -1, 2, red);
  });
}

function robot() {
  return build(-6.7, (p, b, r, face) => {
    for (const k of sides) {
      const x = k === 1 ? 1 : -3;
      p(x, 0, -1, 2, 4, ink);
      b(x, 1, -1, 2, 3, yellow);
      p(x, 4, -1, 2, 2, red);
      p(x, 4, 1, 2, 1, red);
      r(x, 5, -1, 2, dark, 3);
    }
    p(-3, 8, -1, 6, 2, white);
    for (const x of [-2, 0]) p(x, 9, -1, 2, 3, white);
    b(-2, 10, -1, 4, 2, yellow);
    for (const x of [-2, -1, 0, 1]) {
      if (x === -1) face(x, 10, 1, white, red, 0, 1, 'disc');
      else b(x, 10, 1, 1, 1, x === 0 ? ink : white);
    }
    for (let x = -2; x < 2; x++) p(x, 13, 1, 1, 1, white);
    p(-2, 13, -1, 4, 2, yellow);
    for (const k of sides) {
      // Arms share a through-plate with the shoulders. Opposing claws
      // wrap around a wrist plate, one opening up and the other down.
      p(k === 1 ? 0 : -6, 14, -1, 6, 2, ink);
      r(k === 1 ? 2 : -4, 15, -1, 2, yellow);
      const x = k === 1 ? 4 : -6;
      r(x, k === 1 ? 15 : 11, -1, 2, yellow, 3);
      p(x, k === 1 ? 18 : 10, -1, 2, 2, dark);
      for (const i of [0, 1]) b(x + i, k === 1 ? 19 : 7, i - 1, 1, 1, ink);
    }
    r(-1, 15, -1, 2, dark, 3);
    p(-3, 18, -2, 6, 4, yellow);
    p(-4, 19, -2, 8, 4, yellow);
    for (const x of [-4, 0]) p(x, 20, -2, 4, 4, yellow);
    for (const x of [-4, 0]) p(x, 21, -2, 4, 4, ink);
    {
      const y = 22;
      b(-4, y, -2, 2, 3, yellow);
      b(-2, y, -2, 4, 2, yellow);
      b(-2, y, 0, 4, 1, yellow);
      b(2, y, -2, 2, 3, yellow);
      for (let x = -4; x < 4; x++) {
        if (x === -2 || x === 1) face(x, y, 1, ink, teal);
        else b(x, y, 1, 1, 1, x === -4 || x === 3 ? yellow : ink);
      }
    }
    for (const x of [-4, 0]) {
      p(x, 25, -2, 4, 4, ink);
      p(x, 26, -2, 4, 4, yellow);
    }
    p(-3, 27, -2, 6, 4, yellow);
    r(1, 28, -1, 1, ink, 3);
    r(1, 31, -1, 1, red, 3);
  });
}

const stone = 0xd5d8da;
function flag(p, b, r, x, y, z) {
  r(x, y, z, 1, dark, 3);
  b(x, y + 3, z, 2, 1, red);
  p(x, y + 6, z, 1, 1, red);
}
function castle() {
  return build(-6, (p, b, r) => {
    for (const x of [-8, 0]) p(x, 0, -5, 8, 8, green);
    for (const x of [-8, 0]) p(x, 0, 3, 8, 2, green);
    for (const x of [-7, 3]) {
      for (const z of [-4, 1]) {
        for (let i = 0; i < 5; i++) {
          const y = 1 + 3 * i,
            c = i % 2 ? steel : stone;
          b(x, y, z, 4, 2, c);
          b(x, y, z + 2, 4, 1, c);
          if (i === 3) {
            b(x, y, z + 3, 1, 1, c);
            b(x + 1, y, z + 3, 2, 1, glass);
            b(x + 3, y, z + 3, 1, 1, c);
          } else b(x, y, z + 3, 4, 1, c);
        }
        p(x, 16, z < 0 ? z : 2, 4, 2, white);
        p(x, 16, z < 0 ? -2 : 4, 4, 1, white);
        p(x, 16, z < 0 ? -1 : 1, 1, 1, white);
        p(x + 3, 16, z < 0 ? -1 : 1, 1, 1, white);
        for (const i of [0, 3])
          for (const j of [0, 3]) {
            b(x + i, 17, z + j, 1, 1, steel);
            p(x + i, 20, z + j, 1, 1, white);
          }
      }
      for (let i = 0; i < 5; i++) b(x, 1 + 3 * i, 0, 4, 1, steel);
      p(x + 1, 16, -1, 2, 3, white);
    }
    for (let i = 0; i < 4; i++) {
      const y = 1 + i * 3;
      for (const x of [-3, 2]) b(x, y, 3, 1, 2, white);
      b(-2, y, 3, 4, 1, 0x713b26);
      b(-2, y, 4, 4, 1, i % 2 ? 0x81442c : dark);
    }
    p(-3, 13, 3, 6, 2, white);
    for (const x of [-3, 1]) {
      p(x, 14, 3, 2, 2, red);
      p(x, 15, 3, 2, 2, red);
      p(x, 16, 3, 2, 2, red);
    }
    for (let i = 0; i < 7; i++) {
      const y = 1 + i * 3,
        c = i % 2 ? white : stone;
      b(-2, y, -3, 4, 2, c);
      b(-2, y, -1, 4, 1, c);
      if (i >= 5) for (let x = -2; x < 2; x++) b(x, y, 0, 1, 1, x % 2 ? glass : c);
      else b(-2, y, 0, 4, 1, c);
    }
    p(-3, 22, -4, 6, 6, blue);
    p(-2, 23, -3, 4, 4, blue);
    p(-2, 24, -3, 4, 4, blue);
    b(-1, 25, -2, 2, 2, blue);
    flag(p, b, r, -1, 28, -2);
  });
}

function plane() {
  return build(-3, (p, b, r, face, axle) => {
    axle(-3, -2, 2, 2.24, 1.15);
    p(-3, -1, -1, 2, 2, dark);
    p(-3, 0, -1, 2, 2, dark);
    p(-4, 1, -1, 6, 2, ink);
    for (const z of [-8, 0]) {
      p(-2, 2, z, 4, 8, yellow);
      p(-2, 11, z, 4, 8, yellow);
    }
    for (const k of sides) {
      const tip = k === 1 ? 7 : -8;
      for (const y of [3, 12]) {
        p(-2, y, tip, 4, 1, red);
        for (let x = -2; x < 2; x++) p(x, y, tip - k, 1, 1, white);
        p(-1, y, k === 1 ? 4 : -6, 2, 2, white, 1, true, 'disc');
        p(-1, y + 1, k === 1 ? 4 : -6, 2, 2, red, 1, false, 'disc');
      }
      for (const x of [-2, 1]) {
        const z = k === 1 ? 4 : -5;
        r(x, 3, z, 1, ink, 3);
        r(x, 6, z, 1, ink, 3);
        r(x, 9, z, 1, ink);
        r(x, 10, z, 1, ink);
      }
    }
    p(-4, 2, -1, 2, 2, red);
    p(2, 2, -1, 6, 2, yellow);
    b(-4, 3, -1, 8, 2, yellow);
    b(4, 3, -1, 4, 2, yellow);
    p(6, 6, -4, 2, 8, red);
    p(6, 7, -1, 2, 2, red);
    b(6, 8, -1, 2, 1, red);
    p(7, 11, -1, 1, 1, red);
    p(6, 11, -1, 1, 1, red);
    p(7, 12, -1, 1, 1, red);
    p(-4, 6, -1, 6, 2, yellow);
    b(2, 6, -1, 2, 2, glass);
    b(-2, 7, -1, 4, 2, yellow);
    p(-2, 10, -1, 4, 2, yellow);
    p(-2, 12, -1, 4, 2, yellow);
    for (const z of [-1, 0]) {
      b(-5, 3, z, 1, 1, red);
      p(-5, 6, z, 1, 1, red);
      p(-5, 2, z, 1, 1, red);
    }
    p(-5, 7, -1, 2, 2, red);
    p(-5, 1, -1, 1, 2, red);
    // Front-facing shaft on a modified brick, with a single moulded propeller.
    const prop = face(-6, 3, 0, red, ink, -1, 0, 'prop');
    b(-6, 3, -1, 1, 1, red);
    p(-6, 6, -1, 1, 2, red);
    p(-6, 2, -1, 1, 2, red);
    p(-6, 1, -1, 1, 2, red);
    p(-6, 7, -1, 1, 2, red);
    p(-6, 8, -1, 2, 2, red);
    p(-6, 0, -1, 2, 2, red);
    prop.rot[0] = 0.5;
  });
}

function sea(p) {
  // Crossing seams lock the two courses of water plates together.
  for (let x = -12; x < 12; x += 4) for (const z of [-8, 0]) p(x, 0, z, 4, 8, 0x102742);
  for (const z of [-8, 4]) for (let x = -12; x < 12; x += 8) p(x, 1, z, 8, 4, 0x058cb5);
  for (const [x, width] of [
    [-12, 2],
    [-10, 8],
    [-2, 8],
    [6, 4],
    [10, 2],
  ])
    p(x, 1, -4, width, 8, 0x058cb5);
  for (const x of [-10, -6, 3, 8]) p(x, 2, 7, 2, 1, x === 3 ? white : teal, 1, false);
}
function citadel() {
  return build(
    -10,
    (p, b, r) => {
      const cream = 0xf5e5c4,
        trim = 0xb39776,
        navy = 0x103473,
        slate = 0x4f6273;
      sea(p);
      for (const x of [-10, -6, -2, 2, 6]) {
        for (const z of [-6, 2]) {
          for (let i = 0; i < 4; i++) {
            const h = 2 + i * 3;
            b(x, h, z, 4, 2, i % 2 ? steel : slate);
            if (z === 2) {
              for (const offset of [0, 2])
                b(x + offset, h, z + 2, 2, 2, (x / 2 + offset / 2 + i) % 3 === 0 ? steel : slate);
            }
          }
        }
        p(x, 14, -6, 4, 8, green);
        p(x, 14, 2, 4, 4, green);
        if (x !== -2) {
          for (let i = 0; i < 3; i++) b(x, 2 + i * 3, 6, 2, 1, i === 1 ? steel : slate);
          p(x, 11, 6, 2, 1, green);
        }
      }

      for (const k of sides) {
        const x = k < 0 ? -10 : 6;
        for (let i = 0; i < 4; i++) {
          b(x, 2 + i * 3, -4, 4, 2, i % 2 ? slate : steel);
          b(x, 2 + i * 3, 0, 4, 2, i % 2 ? steel : slate);
        }
      }
      for (const x of [-10, -6, -2, 2, 6]) p(x, 15, -6, 4, 8, slate);
      for (const x of [-9, -3, 3]) p(x, 15, 2, 6, 2, slate);
      function spire(x, z, n, pennant) {
        for (let i = 0; i < n; i++) {
          const y = 16 + 3 * i,
            c = i % 3 ? cream : white;
          b(x, y, z, 4, 2, c);
          b(x, y, z + 2, 4, 1, c);
          if (i === n - 2 || i === n - 3) {
            b(x, y, z + 3, 1, 1, trim);
            b(x + 1, y, z + 3, 2, 1, glass);
            b(x + 3, y, z + 3, 1, 1, trim);
          } else b(x, y, z + 3, 4, 1, c);
        }
        const top = 16 + 3 * n;
        p(x, top, z, 4, 4, trim);
        p(x - 1, top + 1, z - 1, 6, 6, white);
        p(x - 1, top + 2, z - 1, 6, 6, navy);
        p(x, top + 3, z, 4, 4, blue);
        p(x, top + 4, z, 4, 4, navy);
        b(x + 1, top + 5, z + 1, 2, 2, blue);
        r(x + 1, top + 8, z + 1, 1, yellow);
        if (pennant) flag(p, b, r, x + 1, top + 9, z + 1);
      }
      spire(-2, -5, 11, true);
      for (const k of sides) {
        spire(k * 6 - 2, -5, k === 1 ? 8 : 7, true);
        spire(k * 7 - 2, 0, 4, false);
        for (let i = 0; i < 7; i++) b(k === 1 ? 2 : -4, 16 + 3 * i, -5, 2, 4, i % 3 ? cream : white);
        for (let i = 0; i < 6; i++) {
          const y = 16 + i * 3;
          b(k === 1 ? 2 : -4, y, 0, 2, 3, cream);
          b(k === 1 ? 2 : -3, y, 3, 1, 1, i === 4 ? yellow : red);
          b(k === 1 ? 3 : -4, y, 3, 1, 1, white);
        }
        p(k === 1 ? 2 : -4, 34, 0, 2, 4, white);
        b(k === 1 ? 2 : -4, 35, 1, 2, 2, navy);
        r(k === 1 ? 3 : -4, 38, 1, 1, yellow);
        for (let j = 0; j < 2; j++) {
          const x = k === 1 ? 4 + 2 * j : -6 - 2 * j;
          r(x, 15, 4, 2, green, 3);
          r(x, 18, 4, 2, 0x005740, 3);
          r(x, 21, 4, 1, green, 3);
        }
      }
      for (let i = 0; i < 4; i++) b(-2, 16 + 3 * i, 2, 4, 2, i % 2 ? 0x743d20 : dark);
      b(-2, 28, 2, 4, 2, white);
      b(-2, 31, 2, 4, 2, blue).slot = true;
      p(-2, 34, 2, 4, 2, navy);
      for (const x of [-2, 0]) {
        p(x, 15, 4, 2, 3, 0x964c1f);
        for (const z of [4, 5, 6]) p(x, 16, z, 2, 1, 0xbf8150, 1, false);
      }
    },
    false,
  );
}

function town() {
  return build(
    -9,
    (p, b, r) => {
      const rand = random(752);
      const coral = 0xe34226,
        sky = 0x3ca7d5,
        slate = 0x193557,
        sand = 0xffce86;
      sea(p);
      for (let x = -12; x < 12; x += 4) {
        for (const z of [-8, -2]) b(x, 2, z, 4, 2, slate);
        p(x, 5, -8, 4, 8, green);
      }
      for (const x of [-12, -4, 4]) p(x, 6, -8, 8, 8, green);
      function tower(x, z, floors, c, spire) {
        let y = 7;
        for (let i = 0; i < floors; i++, y += 4) {
          const pane = () => (rand() < 0.19 ? sand : c === slate ? sky : glass);
          b(x, y, z, 4, 1, c);
          for (const k of [0, 3]) {
            b(x + k, y, z + 1, 1, 2, pane());
            b(x + k, y, z + 3, 1, 1, c);
          }
          b(x + 1, y, z + 3, 2, 1, pane());
          p(x, y + 3, z, 4, 4, c === slate ? steel : white);
        }
        p(x, y, z, 4, 4, c);
        b(x + 1, y + 1, z + 1, 2, 2, spire ? yellow : c);
        if (spire) {
          r(x + 1, y + 4, z + 1, 1, steel, 3);
          r(x + 1, y + 7, z + 1, 1, steel, 3);
          r(x + 1, y + 10, z + 1, 1, red);
        }
      }
      const palette = [sky, sand, slate, blue, coral];
      for (let i = 0; i < 5; i++) tower(i * 5 - 12, -8, [6, 10, 7, 9, 5][i], palette[i], i === 1 || i === 2);
      for (let i = 0; i < 6; i++)
        tower(i * 4 - 12, -4, 2 + (i % 3), [white, red, slate, yellow, teal, white][i], false);
      // Bridge piers, overlapping deck plates and a flush tiled road.
      for (const x of [-9, -1, 7])
        for (const z of [1, 3, 5]) for (let i = 0; i < 3; i++) b(x, 2 + 3 * i, z, 2, 2, steel);
      for (const x of [-12, -4, 4]) p(x, 11, 1, 8, 6, ink);
      for (const x of [-12, -6, 0, 6]) p(x, 12, 1, 6, 6, ink);
      for (let x = -12; x < 12; x += 4) {
        for (const z of [2, 4]) p(x, 13, z, 4, 2, dark, 1, false);
        for (const z of [1, 6]) p(x, 13, z, 4, 1, coral);
      }
      for (const k of sides)
        for (const z of [1, 6]) {
          for (let i = 0; i < 3; i++) {
            const x = k > 0 ? 1 + 2 * i : -3 - 2 * i;
            for (let j = 0; j <= i; j++) b(x, 14 + 3 * j, z, 1, 1, coral);
            p(x, 17 + 3 * i, z, 1, 1, white);
          }
        }
      for (const x of [-9, 7]) {
        for (const z of [1, 6]) for (let i = 0; i < 4; i++) b(x, 14 + 3 * i, z, 2, 1, coral);
        p(x, 26, 1, 2, 6, coral);
        for (const z of [1, 6]) p(x, 27, z, 2, 1, white);
      }
    },
    false,
  );
}

// Two classroom wings, a central bell tower and a tree on either side.
function schoolhouse() {
  return build(-7.2, (p, b, r) => {
    const slate = 0x193650,
      brickRed = 0xb32819,
      sky = 0x56c4e8;
    for (const x of [-10, -4, 4])
      for (const z of [-5, 1]) p(x, 0, z, x === -4 ? 8 : 6, z === -5 ? 6 : 4, green);
    for (const x of [-8, 0]) p(x, 1, -4, 8, 6, white);
    p(-3, 1, 2, 6, 2, steel);
    p(-3, 1, 4, 6, 1, steel);
    p(-2, 2, 2, 4, 2, stone);
    p(-2, 3, 2, 4, 1, white);
    for (const k of sides) {
      const x = k === 1 ? 2 : -8;
      // Contrasting window frames, transoms and deep eaves.
      for (const y of [2, 5, 8, 11, 14]) {
        b(x, y, -4, 6, 2, brickRed);
        for (const j of [0, 2, 4]) b(x + j, y, -2, 2, 3, brickRed);
        const window = y !== 2 && y !== 14;
        b(x, y, 1, 1, 1, brickRed);
        b(x + 5, y, 1, 1, 1, brickRed);
        for (const j of [1, 4]) b(x + j, y, 1, 1, 1, window ? white : brickRed);
        b(x + 2, y, 1, 2, 1, window ? sky : brickRed);
      }
      p(x, 17, -4, 6, 6, white);
      p(x, 18, -5, 6, 8, slate);
      p(x, 19, -4, 6, 6, blue);
      p(x, 20, -3, 6, 4, slate);
      p(x, 21, -2, 6, 2, blue);
      const trunk = k === 1 ? 7 : -9;
      r(trunk, 1, 2, 2, 0x763a23, 3);
      r(trunk, 4, 2, 2, 0x035c44, 3);
      r(trunk, 7, 2, 2, 0x009456, 3);
      r(trunk, 10, 2, 2, 0xa8cb27);
    }
    for (const y of [2, 5, 8, 11, 14, 17, 20]) {
      b(-2, y, -4, 4, 2, brickRed);
      b(-2, y, -2, 4, 2, brickRed);
      if (y === 17) {
        b(-2, y, 0, 4, 2, blue).slot = true;
        continue;
      }
      for (const x of [-2, 1]) b(x, y, 0, 1, 2, white);
      b(-1, y, 0, 2, 2, y === 14 || y === 20 ? brickRed : y === 11 ? yellow : slate);
    }
    p(-3, 23, -4, 6, 6, white);
    for (const x of [-2, 1]) for (const z of [-2, 1]) b(x, 24, z, 1, 1, white);
    r(-1, 24, -1, 2, yellow, 3);
    p(-2, 27, -2, 4, 4, white);
    p(-3, 28, -3, 6, 6, slate);
    p(-2, 29, -2, 4, 4, blue);
    b(-1, 30, -1, 2, 2, slate);
    flag(p, b, r, -1, 33, -1);
  });
}

// Layers 0 and 1 bridge each other's seams. In the 3D inspection view
// only the first tower is needed, with a shorter base under the helmet.
function fanStand(lineup = false) {
  return build(-5.2, (p, b) => {
    const slate = 0x393f49,
      stone = 0xadb3ba;
    for (const row of [0, 1]) {
      let x = lineup ? -13 : -12;
      const lengths = lineup ? (row ? [4, 6, 8, 8] : [6, 8, 6, 6]) : row ? [6, 8] : [8, 6];
      for (const w of lengths) {
        p(x, row, -2, w, 4, row ? slate : ink);
        x += w;
      }
    }
    // The traveling 2 × 4 bridges the track under the center of the helmet.
    b(-11, 2, -1, 4, 2, blue).slot = true;
    for (const x of lineup ? [0, 5, 10] : [0]) {
      b(x - 2, 2, -1, 4, 2, ink);
      p(x - 2, 5, -1, 4, 2, yellow);
      for (const i of [-2, 0]) b(x + i, 6, -1, 2, 2, red);
      b(x - 2, 9, -1, 4, 2, stone);
      if (x !== 10) p(x - 2, 12, -1, 4, 2, stone);
      if (x === 0) {
        b(-2, 13, -1, 4, 2, stone);
        // Two 44302b leaves facing left. A full brick clamps both
        // between courses. The mating leaves share their Z axis.
        for (const z of [-1, 0]) {
          const leaf = p(-2, 16, z, 2, 1, stone, 1, true, 'dualFinger');
          leaf.rot = [0, pi, 0];
        }
        p(0, 16, -1, 2, 2, stone);
      } else if (x === 5) p(x - 2, 13, -1, 4, 2, stone);
      const top = x === 0 ? 23 : x === 5 ? 17 : 12;
      for (let y = x === 0 ? 17 : 14; y < top; y += 3) b(x - 2, y, -1, 4, 2, stone);
      // The black 2 × 4 foot is the socketed base of the custom
      // resin figure. Its top is flush with the bottom of the jersey.
      p(x - 2, top, -1, 4, 2, ink, 1, false).cap = true;
    }
  });
}

// Pair copies once. The source and target indices are also used for reverse scrolling.
// A quarter-turn changes a brick's pose, not its inventory identity.
export function matchPieces(from, to) {
  const key = (p) =>
    [p.shape, p.fit, p.out, p.c, p.studs, p.h, Math.min(p.w, p.d), Math.max(p.w, p.d)].join('/');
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

export { racer, rocket, robot, castle, plane, citadel, schoolhouse, town, fanStand };
