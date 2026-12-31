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

// Low-relief arrowhead and interlocking letters on the curved ear panel.
function plaque(points) {
  const outline = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
  return new T.ExtrudeGeometry(outline, { depth: 0.035, bevelEnabled: false });
}
function emblem() {
  return plaque([
    [-1.15, 0],
    [-0.55, 0.29],
    [-0.48, 0.26],
    [-0.24, 0.42],
    [0.08, 0.49],
    [0.17, 0.46],
    [0.6, 0.63],
    [0.95, 0.67],
    [0.86, 0.42],
    [0.93, 0.32],
    [0.78, 0.14],
    [0.93, 0],
    [0.78, -0.14],
    [0.93, -0.32],
    [0.86, -0.42],
    [0.95, -0.67],
    [0.6, -0.63],
    [0.17, -0.46],
    [0.08, -0.49],
    [-0.24, -0.42],
    [-0.48, -0.26],
    [-0.55, -0.29],
  ]);
}
function lettering() {
  const k = [
    [-0.51, 0.24],
    [-0.2, 0.24],
    [-0.2, 0.18],
    [-0.29, 0.18],
    [-0.29, 0.03],
    [-0.04, 0.18],
    [-0.11, 0.18],
    [-0.11, 0.24],
    [0.19, 0.24],
    [0.19, 0.18],
    [0.11, 0.18],
    [-0.14, 0.025],
    [0.13, -0.16],
    [0.2, -0.16],
    [0.2, -0.22],
    [-0.14, -0.22],
    [-0.14, -0.16],
    [-0.06, -0.16],
    [-0.26, -0.045],
    [-0.29, -0.065],
    [-0.29, -0.16],
    [-0.2, -0.16],
    [-0.2, -0.22],
    [-0.51, -0.22],
    [-0.51, -0.16],
    [-0.43, -0.16],
    [-0.43, 0.18],
    [-0.51, 0.18],
  ];
  const c = new T.Shape();
  c.absellipse(0.32, -0.068, 0.34, 0.24, 0.55, 2 * Math.PI - 0.55, false, 0);
  c.absellipse(0.32, -0.068, 0.204, 0.169, 2 * Math.PI - 0.5, 0.5, true, 0);
  c.closePath();
  return new T.ExtrudeGeometry([new T.Shape(k.map(([x, y]) => new T.Vector2(x, y))), c], {
    depth: 0.022,
    bevelEnabled: false,
  });
}

// A single curved shell from the crown to a variable rim. The brow
// rises over the opening and the skirt tapers around the ears and nape.
const smooth = T.MathUtils.smoothstep;
function helmetPoint(angle, v) {
  const f = Math.cos(angle);
  const rim = -1.77 + 0.72 * smooth(-f, 0.1, 0.96) + 2.55 * smooth(f, 0.29, 0.61);
  const a = v * Math.acos((rim - 0.24) / 3.02);
  return new T.Vector3(
    2.61 * Math.sin(a) * Math.sin(angle),
    0.24 + 3.02 * Math.cos(a),
    -0.14 + 2.91 * Math.sin(a) * f,
  );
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
  const symmetric = (points, radius) =>
    rail(
      [
        ...points
          .slice(1)
          .reverse()
          .map(([x, y, z]) => [-x, y, z]),
        ...points,
      ],
      radius,
    );
  // Project the crest and lettering onto the shell. Mirroring the
  // outline points the arrow forward on both ears without reversing KC.
  // Subdivide the broad faces before wrapping. A single triangle spanning
  // the crest would cut a chord through the shell and disappear into it.
  function refine(geometry) {
    const v = geometry.attributes.position;
    const vertices = [];
    const midpoint = (a, b) => a.clone().lerp(b, 0.5);
    function triangle(a, b, c) {
      if (Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) < 0.12) {
        vertices.push(...a.toArray(), ...b.toArray(), ...c.toArray());
        return;
      }
      const ab = midpoint(a, b),
        bc = midpoint(b, c),
        ca = midpoint(c, a);
      triangle(a, ab, ca);
      triangle(ab, b, bc);
      triangle(ca, bc, c);
      triangle(ab, bc, ca);
    }
    const at = (i) => new T.Vector3().fromBufferAttribute(v, i);
    for (let i = 0; i < v.count; i += 3) triangle(at(i), at(i + 1), at(i + 2));
    const mesh = new T.BufferGeometry();
    mesh.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    geometry.dispose();
    return mesh;
  }
  function decal(geometry, scale, depth, mirror = false) {
    geometry = refine(geometry);
    const v = geometry.attributes.position;
    for (let i = 0; i < v.count; i++) {
      const x = v.getX(i) * scale * (mirror ? -1 : 1),
        y = v.getY(i) * scale;
      const z = Math.sqrt(Math.max(0, 1 - (x / 2.91) ** 2 - ((y + 0.66) / 3.02) ** 2));
      v.setXYZ(i, x, y, z * 2.61 + v.getZ(i) * 0.25 + depth);
    }
    if (mirror) {
      for (const attr of Object.values(geometry.attributes)) {
        const tmp = attr.clone();
        for (let i = 0; i < v.count; i += 3) {
          attr.copyAt(i, tmp, i + 1);
          attr.copyAt(i + 1, tmp, i);
        }
      }
    }
    geometry.computeVertexNormals();
    return geometry;
  }
  return {
    shell,
    liner,
    trim: rail(
      Array.from({ length: 128 }, (_, i) => helmetPoint((i * pi) / 64, 1).toArray()),
      0.1,
      true,
    ),
    brow: symmetric(
      [
        [0, 0.78, 2.74],
        [0.84, 0.78, 2.59],
        [1.48, 0.78, 2.23],
      ],
      0.15,
    ),
    guard: symmetric(
      [
        [0, -0.44, 3.88],
        [1.48, -0.43, 3.57],
        [2.22, -0.44, 2.72],
        [2.55, -0.57, 1.4],
        [2.56, -0.76, 0.64],
      ],
      0.109,
    ),
    chin: symmetric(
      [
        [0, -2.62, 3.45],
        [1.46, -2.45, 3.09],
        [2.13, -2.16, 2.3],
        [2.46, -1.46, 1.31],
        [2.56, -0.76, 0.64],
      ],
      0.112,
    ),
    cross: symmetric(
      [
        [0, -1.63, 3.74],
        [1.48, -1.54, 3.33],
        [2.18, -1.31, 2.6],
        [2.5, -1.02, 1.38],
      ],
      0.095,
    ),
    cage: rail(
      [
        [1.48, 0.78, 2.23],
        [1.52, 0.47, 2.89],
        [1.48, -0.43, 3.57],
        [1.48, -1.54, 3.33],
        [1.46, -2.45, 3.09],
      ],
      0.113,
    ),
    bar: rail(
      [
        [0.52, -0.44, 3.84],
        [0.54, -1.63, 3.69],
        [0.58, -2.6, 3.4],
      ],
      0.09,
    ),
    ridge: rail(
      [
        [0.68, 1.28, 2.5],
        [0.69, 2.84, 1.12],
        [0.69, 3.13, -0.76],
        [0.68, 2.38, -2.04],
      ],
      0.07,
    ),
    badge: decal(emblem(), 1.28, 0.018),
    badgeFill: decal(emblem(), 1.15, 0.039),
    backBadge: decal(emblem(), 1.28, 0.018, true),
    backFill: decal(emblem(), 1.15, 0.039, true),
    kc: decal(lettering(), 1.24, 0.059),
    kcFill: decal(lettering(), 1.13, 0.077),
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
  const scarlet = 0xbf0923;
  const mesh = (name, c, s = 1) => add(name, 0, 0, 0, s, 1, 1, c);
  mesh('shell', scarlet);
  add('liner', 0, -0.03, 0, 0.96, 0.967, 0.96, ink);
  mesh('trim', scarlet);
  for (const name of ['guard', 'cross', 'chin', 'brow']) mesh(name, white);
  for (const k of sides) {
    mesh('ridge', scarlet, k);
    mesh('cage', white, k);
    mesh('bar', white, k);
    round(k * 1.81, -0.73, 0.26, 0.83, 2.24, 2.29, ink);
    const badge = (name, c) => add(name, 0, 0.9, -0.14, 1, 1, 1, c, [0, (k * pi) / 2, 0]);
    badge(k > 0 ? 'badge' : 'backBadge', ink);
    badge(k > 0 ? 'badgeFill' : 'backFill', white);
    badge('kc', ink);
    badge('kcFill', scarlet);
    disc(k * 2.46, -0.58, -0.06, 0.53, 0.13, ink, side);
    disc(k * 2.53, -0.58, -0.06, 0.33, 0.07, graphite, side);
    box(k * 2.49, -0.79, 0.71, 0.41, 0.5, 0.48, white, [0.2, 0, 0]);
    disc(k * 2.69, -0.76, 0.71, 0.21, 0.08, silver, side);
    box(k * 1.54, 0.76, 2.24, 0.45, 0.34, 0.48, white);
    for (let i = 0; i < 3; i++) disc(k * (2.35 - 0.12 * i), -0.25, -1.2 - 0.27 * i, 0.15, 0.14, ink, side);
  }
  box(0, -2.48, 3.36, 1.67, 0.42, 0.37, white);
  // A horizontal arm on four socket rings reaches the back of the shell.
  // The tower itself is assembled separately from standard bricks.
  box(0, 0.04, -4.16, 2, 0.4, 3.68, ink);
  box(0, 0, -2.99, 1.73, 1.52, 0.49, graphite);
  for (const x of sides) for (const z of sides) add('socket', x * 0.5, -0.28, -5 + z * 0.5, 1, 0.24, 1, ink);
  for (const part of parts) part.solid = true;
  return parts;
}
