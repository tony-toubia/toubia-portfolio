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

export function printGeometries() {
  // A continuous visor opening, with the shell wrapping lower around the ears.
  const shell = new T.SphereGeometry(0.5, 64, 32, 0, 2 * pi, 0, pi / 2);
  const v = shell.attributes.position;
  for (let i = 0; i < v.count; i++) {
    const z = v.getZ(i),
      y = v.getY(i);
    const drop = 1 - T.MathUtils.smoothstep(z, 0.09, 0.33);
    v.setY(i, y - (1 - 2 * y) * (0.02 + 0.31 * drop));
  }
  shell.computeVertexNormals();
  const rail = (points, radius) =>
    new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), 40, radius, 10, false);
  return {
    shell,
    guard: rail(
      [
        [-2.3, 0, 0.61],
        [-2.2, 0, 2],
        [-1.63, 0, 2.94],
        [0, 0, 3.26],
        [1.63, 0, 2.94],
        [2.2, 0, 2],
        [2.3, 0, 0.61],
      ],
      0.097,
    ),
    stripe: rail(
      Array.from({ length: 29 }, (_, i) => {
        const a = (i * pi) / 28;
        return [0, 0.05 + 2.42 * Math.sin(a), 2.48 * Math.cos(a)];
      }),
      0.105,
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
  // A little action camera. The front display mirrors the blue sky and peaks.
  box(0, 4.05, 0, 5.32, 3.34, 2.05, graphite);
  box(0, 4.05, 0.94, 5.2, 3.19, 0.35, 0x303741);
  box(1.05, 4.31, 1.13, 2.58, 2.52, 0.55, ink);
  for (const [z, d, c] of [
    [1.46, 2.29, graphite],
    [1.54, 2.07, silver],
    [1.62, 2.01, ink],
    [1.7, 1.66, 0x254e75],
    [1.76, 1.45, 0x082546],
    [1.82, 0.95, ink],
  ])
    disc(1.05, 4.31, z, d, 0.11, c);
  round(0.68, 4.78, 1.9, 0.46, 0.22, 0.07, 0x83dafa, [0, 0, 0.66]);
  round(1.37, 3.99, 1.9, 0.18, 0.18, 0.07, white);
  box(-1.28, 4.05, 1.13, 1.92, 1.72, 0.23, ink);
  box(-1.28, 4.05, 1.25, 1.64, 1.44, 0.06, 0x52cbec);
  disc(-1.7, 4.4, 1.3, 0.33, 0.04, yellow);
  box(-1.29, 3.56, 1.3, 1.64, 0.46, 0.05, 0x056392);
  for (const [x, y, w, c] of [
    [-1.53, 3.94, 0.56, 0x0c7799],
    [-1.02, 4.1, 0.68, white],
    [-1.02, 3.94, 0.68, 0x17385d],
  ])
    box(x, y, 1.34 + (4.12 - y) * 0.33, w, w, 0.045, c, [0, 0, pi / 4]);
  disc(-2, 5.25, 1.15, 0.21, 0.08, red);
  disc(-1.5, 5.74, 0, 0.89, 0.2, ink, [0, 0, 0]);
  disc(-1.5, 5.84, 0, 0.66, 0.06, red, [0, 0, 0]);
  for (let i = 0; i < 5; i++) box(2.67, 4.01, i * 0.19 - 0.38, 0.06, 0.72, 0.095, ink);
  for (let i = 0; i < 3; i++) box(1.77 + 0.21 * i, 2.88, 1.14, 0.15, 0.15, 0.04, i === 2 ? white : 0x35bafd);
  return parts;
}

export function duckHelmet() {
  const { parts, add, box, disc, round } = assembly();
  // A duck in a miniature gridiron helmet. No team marks or team lettering.
  round(0, -0.49, 0.23, 4.43, 4.21, 4.38, yellow);
  add('shell', 0, 0.62, 0, 5.06, 4.84, 4.96, red);
  add('stripe', 0, 0.62, 0, 1, 1, 1, white);
  for (const k of sides) {
    round(k * 2.15, -0.12, 0.27, 0.81, 2.83, 2.39, red);
    disc(k * 2.54, -0.08, 0.25, 0.86, 0.13, white, side);
    disc(k * 2.62, -0.08, 0.25, 0.62, 0.13, graphite, side);
    disc(k * 2.7, -0.08, 0.25, 0.35, 0.09, ink, side);
    round(k * 0.94, -0.18, 2.21, 0.46, 0.68, 0.33, ink);
    round(k * 0.94 - 0.06, -0.04, 2.375, 0.13, 0.16, 0.06, white);
    box(k * 2.33, -1.46, 0.67, 0.24, 1.53, 0.34, white, [0.01, 0, 0]);
    box(k * 2.39, -0.9, 0.73, 0.34, 0.67, 0.54, white, [0.18, 0, 0]);
    for (let i = 0; i < 3; i++) disc(k * (2.52 - 0.04 * i), 0.57, -0.36 - i * 0.21, 0.12, 0.14, ink, side);
    disc(k * 2.56, -0.85, 0.73, 0.23, 0.08, silver, side);
    box(k * 1.8, -1.76, 2.79, 0.17, 0.98, 0.17, white, [-0.14, 0, 0]);
  }
  round(0, -1.07, 2.74, 2.69, 0.45, 1.89, 0xc34300);
  round(0, -0.91, 2.73, 2.79, 0.54, 1.98, orange);
  for (const k of sides) round(k * 0.32, -0.65, 2.88, 0.12, 0.052, 0.23, 0x973208);
  for (const y of [-1.42, -2.15]) add('guard', 0, y, 0, 1, 1, 1, white, [0.05, 0, 0]);
  box(0, 0, -2.44, 2, 2, 0.42, red);
  for (const x of sides)
    for (const y of sides) add('socket', x * 0.5, y * 0.5, -2.8, 1, 0.34, 1, white, front);
  return parts;
}
