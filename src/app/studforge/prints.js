// Illustrative assemblies in stud units. The orange socket and the helmet
// connector share the stud pitch of the blue 2 × 4 in the rest of the story.
import * as T from '../../../public/studforge/vendor/three.module.js';
import { red, white, yellow } from './models.js';

const pi = Math.PI,
  front = [pi / 2, 0, 0],
  side = [0, 0, pi / 2];
const graphite = 0x222830,
  ink = 0x0c1118,
  silver = 0xc4cbd4,
  orange = 0xff6a10;
const sides = [-1, 1];

// Parameterize both the shell and the decal from the same sections so
// the two stay flush right through the turn from temple to crown.
const smooth = T.MathUtils.smoothstep;
function shellRadius(y) {
  const v = (y - 0.1) / 3.13;
  return Math.sqrt(Math.max(0, 1 - v * v)) + 0.18 * smooth(-y, 0, 2.34);
}
function surface(angle, y) {
  const r = shellRadius(y);
  return new T.Vector3(2.62 * Math.sin(angle) * r, y, 2.9 * r * Math.cos(angle) - 0.14);
}
function helmetPoint(angle, v) {
  const f = Math.cos(angle);
  const rim = -2.41 + 0.92 * smooth(-f, 0.12, 0.98) + 3.31 * smooth(f, 0.33, 0.63);
  const a = v * Math.acos((rim - 0.1) / 3.13);
  return surface(angle, 0.1 + 3.13 * Math.cos(a));
}
function crest(k) {
  const geo = new T.PlaneGeometry(1, 1, 36, 28);
  const { position } = geo.attributes;
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i),
      v = position.getY(i);
    const z = -0.63 - k * u * 3.36;
    const y = 0.98 + v * 3.22 + 0.12 * (z + 0.63);
    const a = k * Math.acos(T.MathUtils.clamp((z + 0.14) / (2.9 * shellRadius(y)), -1, 1));
    const point = surface(a, y);
    position.setXYZ(i, point.x + k * 0.018, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}
export function printGeometries() {
  const shell = new T.SphereGeometry(1, 128, 48, 0, pi * 2, 0, pi / 2);
  const { position } = shell.attributes;
  for (let i = 0; i < position.count; i++) {
    const p = helmetPoint((2 * pi * (i % 129)) / 128, Math.floor(i / 129) / 48);
    position.setXYZ(i, p.x, p.y, p.z);
  }
  shell.computeVertexNormals();
  const liner = shell.clone();
  const idx = liner.index.array;
  for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
  liner.computeVertexNormals();
  const rail = (points, radius, closed = false) =>
    new T.TubeGeometry(
      new T.CatmullRomCurve3(
        points.map((p) => new T.Vector3(...p)),
        closed,
      ),
      96,
      radius,
      10,
      closed,
    );
  const both = (pts, radius) =>
    rail(
      [
        ...pts
          .slice(1)
          .reverse()
          .map(([x, y, z]) => [-x, y, z]),
        ...pts,
      ],
      radius,
    );
  // Side rails are built independently. A negative instance scale would
  // turn the tube normals inside out on the far side.
  const paired = (pts, radius) =>
    sides.map((k) =>
      rail(
        pts.map(([x, y, z]) => [x * k, y, z]),
        radius,
      ),
    );
  const [left, right] = paired(
    [
      [1.27, 0.85, 2.5],
      [1.61, 0.68, 2.53],
      [2.16, 0.44, 1.94],
      [2.45, -0.58, 1.37],
      [2.45, -1.05, 1.79],
      [2.29, -1.35, 2.32],
    ],
    0.094,
  );
  const [leftUpright, rightUpright] = paired(
    [
      [1.65, 0.65, 2.54],
      [1.8, 0.18, 2.8],
      [1.83, -1.17, 3.27],
      [1.79, -1.6, 3.16],
      [1.67, -2.41, 2.92],
    ],
    0.095,
  );
  const [leftBar, rightBar] = paired(
    [
      [0.66, -1.08, 3.81],
      [0.66, -1.54, 3.74],
      [0.62, -2.55, 3.39],
    ],
    0.08,
  );
  const [leftStrap, rightStrap] = paired(
    [
      [2.59, -0.33, -0.97],
      [2.72, -0.67, 0.24],
      [2.68, -1.42, 1.21],
      [2.25, -2.13, 2.19],
      [1.04, -2.45, 3.03],
      [0.57, -2.48, 3.23],
    ],
    0.085,
  );
  const [leftBelt, rightBelt] = paired(
    [
      [1.91, -1.81, -1.74],
      [2.19, -2.04, -1.21],
      [2.31, -2.16, -0.36],
      [2.13, -2.44, 0.85],
      [1.07, -2.62, 2.81],
      [0.58, -2.57, 3.15],
    ],
    0.095,
  );
  const [leftRidge, rightRidge] = paired(
    [
      [0.84, 1.22, 2.42],
      [0.95, 2.4, 1.53],
      [0.94, 2.91, 0.7],
      [0.88, 3.06, -0.48],
      [0.72, 2.63, -1.71],
      [0.59, 2.1, -2.31],
    ],
    0.048,
  );
  return {
    shell,
    liner,
    leftCrest: crest(-1),
    rightCrest: crest(1),
    left,
    right,
    leftUpright,
    rightUpright,
    leftBar,
    rightBar,
    leftStrap,
    rightStrap,
    leftBelt,
    rightBelt,
    leftRidge,
    rightRidge,
    trim: rail(
      Array.from({ length: 128 }, (_, i) => helmetPoint((i * pi) / 64, 1).toArray()),
      0.066,
      true,
    ),
    brow: both(
      [
        [0, 0.89, 2.83],
        [0.88, 0.87, 2.73],
        [1.35, 0.81, 2.49],
      ],
      0.102,
    ),
    browBase: both(
      [
        [0, 0.57, 2.86],
        [0.87, 0.56, 2.74],
        [1.66, 0.53, 2.49],
      ],
      0.086,
    ),
    guard: both(
      [
        [0, -1.02, 3.88],
        [0.66, -1.08, 3.81],
        [1.83, -1.17, 3.27],
        [2.29, -1.35, 2.32],
        [2.45, -1.42, 1.5],
        [2.34, -1.39, 0.8],
      ],
      0.098,
    ),
    cross: both(
      [
        [0, -1.49, 3.8],
        [0.66, -1.54, 3.74],
        [1.79, -1.6, 3.16],
        [2.29, -1.4, 2.32],
      ],
      0.09,
    ),
    chin: both(
      [
        [0, -2.58, 3.48],
        [0.62, -2.55, 3.39],
        [1.67, -2.41, 2.92],
        [2.2, -2.11, 1.73],
        [2.34, -1.92, 0.92],
        [2.34, -1.39, 0.8],
      ],
      0.103,
    ),
    socket: new T.LatheGeometry(
      [
        [0.32, 0.5],
        [0.44, 0.5],
        [0.45, 0.46],
        [0.45, -0.5],
        [0.32, -0.5],
        [0.32, 0.5],
      ].map(([x, y]) => new T.Vector2(x, y)),
      32,
    ),
  };
}
function assembly() {
  const parts = [];
  function add(shape, x, y, z, w, h, d, c, rot = [0, 0, 0]) {
    parts.push({ shape, x, y, z, w, h, d, c, rot, studs: false });
  }
  const round = (x, y, z, w, h, d, c, rot) => add('ball', x, y, z, w, h, d, c, rot);
  const box = (x, y, z, w, h, d, c, rot) => add('lip', x, y, z, w, h, d, c, rot);
  const disc = (x, y, z, diameter, h, c, rot = front) => add('disc', x, y, z, diameter, h, diameter, c, rot);
  return { parts, add, round, box, disc };
}

export function cameraMount() {
  const { parts, add, box, disc, round } = assembly();
  // Socket plate, three orange fork tabs, two black ears and a thumb screw.
  box(0, 0.95, 0, 2, 0.33, 2, orange);
  for (const x of sides) for (const z of sides) add('socket', x * 0.5, 0.69, z * 0.5, 1, 0.24, 1, orange);
  for (let i = -2; i <= 2; i++) {
    const fixed = i % 2 === 0,
      color = fixed ? orange : graphite;
    box(i * 0.35, fixed ? 1.45 : 2.14, 0, 0.315, 0.9, 1.2, color);
    disc(i * 0.35, 1.79, 0, 1.2, 0.32, color, side);
  }
  disc(0, 1.79, 0, 0.49, 2.5, silver, side);
  disc(-1, 1.79, 0, 0.85, 0.23, graphite, side);
  disc(1.3, 1.79, 0, 1.08, 0.73, ink, side);
  for (let k = 0; k < 12; k++) {
    const a = (k * pi) / 6;
    box(1.32, 1.79 + 0.54 * Math.cos(a), 0.54 * Math.sin(a), 0.67, 0.1, 0.13, graphite, [a, 0, 0]);
  }
  disc(1.67, 1.79, 0, 0.65, 0.08, silver, side);
  disc(1.73, 1.79, 0, 0.35, 0.06, ink, side);
  // HERO13 Black outer envelope, 71.8 × 50.8 × 33.6 mm. Model units are
  // 8 mm studs. Include the lens rim and shutter in the specified envelope.
  const mm = 1 / 8,
    w = 71.8 * mm,
    h = 50.8 * mm,
    d = 33.6 * mm;
  const y0 = 2.42,
    bodyH = h - 0.19,
    y = y0 + bodyH / 2,
    zFront = 1.48;
  const shell = 0x23272b;
  const cameraStart = parts.length;
  box(0, y, 0, w, bodyH, 3, shell);
  box(0, y, 1.38, w - 0.14, bodyH - 0.16, 0.3, 0x31363c);
  box(0, y, -1.49, w - 0.42, bodyH - 0.42, 0.2, ink);
  box(0, y, -1.585, w - 0.91, bodyH - 0.91, 0.03, 0x192836);
  const lensX = 2.09,
    lensY = y + 0.77;
  box(lensX, lensY, 1.78, 4.04, 4, 0.68, ink);
  box(lensX, lensY, 2.04, 3.97, 3.9, 0.34, 0x31363b);
  for (const [z, r, c] of [
    [2.19, 3.66, ink],
    [2.25, 3.53, 0x59636a],
    [2.3, 3.44, ink],
    [2.35, 3.18, 0x1d3046],
    [2.4, 2.95, 0x0d1728],
    [2.45, 2.37, 0x25456c],
    [2.5, 2.12, 0x0d203a],
    [2.55, 1.48, 0x060e17],
  ])
    disc(lensX, lensY, z, r, 0.1, c);
  round(1.6, lensY + 0.74, d - 1.63, 0.76, 0.28, 0.05, 0x87c6e5, [0, 0, 0.56]);
  round(2.65, lensY - 0.57, d - 1.63, 0.22, 0.2, 0.05, white);
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 3; j++) disc(1.18 + i * 0.245, y - 2.19 + j * 0.21, 1.55, 0.114, 0.065, ink);
  box(-2.12, y + 0.15, zFront, 3.73, 3.86, 0.28, ink);
  box(-2.12, y + 0.15, 1.634, 3.21, 3.23, 0.045, 0x369ad4);
  disc(-3.04, y + 0.96, 1.68, 0.54, 0.055, 0xffd560);
  for (const [x, dy, r, c] of [
    [-2.69, 0.01, 1.37, 0x145585],
    [-1.67, 0.35, 1.36, white],
    [-1.67, 0.12, 1.36, 0x2d6d9a],
  ])
    box(x, y + dy, 1.69 + (1 - dy) * 0.06, r, r, 0.048, c, [0, 0, pi / 4]);
  box(-2.12, y - 0.975, 1.82, 3.2, 0.96, 0.06, 0x103454);
  box(-3.89, y + 2.49, 1.55, 0.45, 0.14, 0.08, red);
  disc(-2.39, y0 + bodyH, 0, 1.56, 0.21, ink, [0, 0, 0]);
  disc(-2.39, y0 + h - 0.088, 0, 1.18, 0.14, 0x992225, [0, 0, 0]);
  disc(-2.39, y0 + h - 0.036, 0, 0.99, 0.072, graphite, [0, 0, 0]);
  for (let i = 0; i < 4; i++)
    box(-3.56 + i * 0.49, y - 2.35, 1.55, 0.44, 0.32, 0.058, [0x009ad6, 0x1775b7, 0x034778, white][i]);
  for (const k of sides) {
    box(k * (w / 2 - 0.07), y, 0, 0.14, bodyH - 1, 2.21, graphite);
    box(k * (w / 2 - 0.044), y + 0.6, 0, 0.08, 1.6, 1.53, ink);
  }
  // Prevent the renderer's tiny construction gaps on the rigid camera.
  for (const part of parts.slice(cameraStart)) part.solid = true;
  for (const part of parts) part.y += 0.03;
  return parts;
}

export function chiefsHelmet() {
  const { parts, add, box, disc, round } = assembly();
  const scarlet = 0xbe0215;
  const mesh = (name, c) => add(name, 0, 0, 0, 1, 1, 1, c);
  mesh('shell', scarlet);
  add('liner', 0, -0.025, 0, 0.96, 0.967, 0.96, 0x2d2022);
  mesh('trim', scarlet);
  for (const name of ['brow', 'browBase', 'guard', 'cross', 'chin']) mesh(name, white);
  for (const k of sides) {
    const half = k === 1 ? 'right' : 'left';
    mesh(half + 'Crest', 0xffffff);
    mesh(half + 'Ridge', scarlet);
    for (const name of ['', 'Upright', 'Bar', 'Strap', 'Belt']) mesh(half + name, white);
    // Fitted cheek padding, dark oval ear ports and mask retainers.
    round(k * 1.83, -1.09, 0.36, 0.82, 1.93, 1.52, 0x353135, [0.36, 0, -k * 0.23]);
    round(k * 1.75, 0.59, -0.48, 0.91, 2.04, 2.78, graphite);
    round(k * 2.51, -1.04, -0.77, 0.16, 0.69, 1.17, 0x881023, [0.46, -k * 0.26, k * 0.21]);
    round(k * 2.55, -1.04, -0.77, 0.16, 0.53, 1.04, ink, [0.46, -k * 0.26, k * 0.21]);
    round(k * 1.14, 2.84, -0.56, 0.44, 0.15, 0.94, 0x790e1e, [0.17, 0, -k * 0.47]);
    round(k * 1.15, 2.876, -0.56, 0.32, 0.12, 0.77, ink, [0.17, 0, -k * 0.47]);
    box(k * 2.33, -1.4, 0.82, 0.42, 0.51, 0.7, white, [0.25, 0, 0]);
    disc(k * 2.56, -1.4, 0.82, 0.34, 0.08, silver, side);
    disc(k * 2.61, -1.4, 0.82, 0.19, 0.035, graphite, side);
    box(k * 2.636, -1.4, 0.82, 0.03, 0.05, 0.19, silver, [0.68, 0, 0]);
    box(k * 2.56, -0.35, -0.94, 0.25, 0.31, 0.56, white, [0.22, k * 0.24, 0]);
    box(k * 2.69, -0.35, -0.94, 0.18, 0.38, 0.12, silver, [0.22, k * 0.24, 0]);
    box(k * 1.93, -1.81, -1.74, 0.32, 0.28, 0.45, silver, [0.25, k * 0.65, 0]);
    box(k * 0.82, 0.84, 2.7, 0.4, 0.59, 0.43, white, [0.14, k * 0.24, 0]);
    disc(k * 0.82, 0.94, 2.94, 0.24, 0.08, silver);
    disc(k * 0.82, 0.94, 2.99, 0.11, 0.04, graphite);
  }
  box(0, 0.88, 2.69, 1.52, 0.49, 0.35, white);
  round(0, -2.4, 3.15, 1.91, 0.94, 0.67, white, [0.14, 0, 0]);
  round(0, -2.39, 3.32, 1.54, 0.71, 0.46, 0xe8e1d9);
  // Each socket seats on a stud of one of the two 44301b leaves.
  // The stepped arm rises into the back of the shell.
  box(0, 0.04, -4.16, 2, 0.4, 3.68, ink);
  box(0, 0, -2.99, 1.73, 1.52, 0.49, graphite);
  for (const x of sides) for (const z of sides) add('socket', x * 0.5, -0.28, -5 + z * 0.5, 1, 0.24, 1, ink);
  for (const part of parts) part.solid = true;
  return parts;
}
