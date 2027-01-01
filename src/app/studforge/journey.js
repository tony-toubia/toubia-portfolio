import { players, clubFrame } from './gridiron-story.js';
import { atLineup } from './scroll.js';
import { cameraMount, chiefsHelmet } from './prints.js';
import * as T from '../../../public/studforge/vendor/three.module.js';
import {
  blue,
  yellow,
  white,
  red,
  random,
  matchPieces,
  citadel,
  schoolhouse,
  town,
  fanStand,
} from './models.js';

const ease = (x, a = 0, b = 1) => T.MathUtils.smoothstep(x, a, b);
const mix = T.MathUtils.lerp;
const pi = Math.PI;
const turn = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), pi / 2);
const brick = (c, w = 2, d = 1, h = 1.2) => ({ shape: 'box', studs: true, c, w, d, h });
const focus = { ...brick(blue, 4, 2), open: true };
const matrix = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) =>
  new T.Matrix4()
    .makeRotationFromEuler(new T.Euler(rx, ry, rz))
    .scale(new T.Vector3(s, s, s))
    .setPosition(x, y, z);
const placement = (p) => matrix(p.x, p.y, p.z, ...p.rot);

function pose(piece, transform, family = 'stock') {
  const pos = new T.Vector3(),
    q = new T.Quaternion(),
    size = new T.Vector3();
  transform.decompose(pos, q, size);
  return { piece, pos, q, scale: size.x, family };
}

// Each chapter is a destination for physical parts. Reuse references when an
// assembly moves as a unit; otherwise match the actual inventory one-to-one.
function connect(left, right) {
  const targets = new Map(right.map((b) => [b.piece, b]));
  const paths = [],
    remaining = [];
  for (const a of left) {
    const b = targets.get(a.piece);
    if (b) {
      paths.push({ a, b });
      targets.delete(a.piece);
    } else remaining.push(a);
  }
  const incoming = [...targets.values()];
  const { pairs, usedFrom, usedTo } = matchPieces(
    remaining.map((a) => a.piece),
    incoming.map((b) => b.piece),
  );
  for (const { i, j, turn: rotate } of pairs) {
    const b = incoming[j];
    paths.push({ a: remaining[i], b: rotate ? { ...b, q: b.q.clone().multiply(turn), fitted: b } : b });
  }
  remaining.forEach((a, i) => {
    if (!usedFrom.has(i)) paths.push({ a });
  });
  incoming.forEach((b, i) => {
    if (!usedTo.has(i)) paths.push({ b });
  });
  return paths;
}

const bins = [
  [0, -7.58, 1],
  [0, -11, 0],
  [0, -11, 0],
  [0, -1.24, 1.26],
  [0, -11, 0],
  [0, -11, 0],
  [8, -9, 0],
  [1, -1, 1.14],
  [6.3, -4.7, 0.47],
  [6.4, -3.2, 0.63],
  [8, -9, 0],
  [8, -9, 0],
  [8, -9, 0],
  [8, -9, 0],
  ...players.map(() => [8, -9, 0]),
];

// In both 44301b and 44302b the pin is 30 LDU from the plate
// center and 2 LDU below the stud plane. Use the actual CAD pivot.
function helmetRig(stand) {
  const fixed = stand.find((p) => p.shape === 'dualFinger');
  const shaft = fixed.x - 1.5,
    height = fixed.y + 0.1;
  const leaves = [-0.5, 0.5].map((z) => ({
    shape: 'singleFinger',
    c: 0x252a31,
    w: 2,
    h: 0.4,
    d: 1,
    studs: true,
    x: shaft - 1.5,
    y: fixed.y,
    z,
    rot: [0, 0, 0],
  }));
  // Turn the helmet to face left. Its four sockets center at
  // (0, -0.4, -5) in print coordinates, on the two moving plates.
  const seat = matrix(leaves[0].x - 5, fixed.y + 0.6, 0, 0, -pi / 2);
  const helmet = chiefsHelmet().map((piece) => ({ piece, local: placement(piece).premultiply(seat) }));
  const base = leaves.map((piece) => ({ piece, local: placement(piece) }));
  const pivot = matrix(shaft, height, 0),
    inverse = pivot.clone().invert();
  const tilt = new T.Matrix4(),
    joint = new T.Matrix4(),
    out = new T.Matrix4(),
    lift = new T.Matrix4();
  return (emit, root, angle, away = 0) => {
    joint.multiplyMatrices(root, pivot).multiply(tilt.makeRotationZ(-angle)).multiply(inverse);
    for (const p of base) emit(out.multiplyMatrices(joint, p.local), p.piece);
    // Disengage the print along the moving studs before lifting it clear.
    if (away > 0) joint.multiply(lift.makeTranslation(0, away * 5, 0));
    for (const p of helmet) emit(out.multiplyMatrices(joint, p.local), p.piece);
  };
}
// Inspection is opt-in. The regular scroll path builds the entire display.
function inspectionStand(full) {
  const stand = fanStand(full);
  const pieces = stand.map((p) => ({ piece: p.slot ? focus : p, local: placement(p) }));
  const helmet = helmetRig(stand),
    out = new T.Matrix4();
  return (emit, root, angle) => {
    for (const p of pieces) emit(out.multiplyMatrices(root, p.local), p.piece);
    helmet(emit, root, angle);
  };
}

export function createJourney(car, plane, loose) {
  const frames = Array.from({ length: bins.length }, () => []);
  const rand = random(442);
  const at = (n, p, m, group) => frames[n - 4].push(pose(p, m, group));
  const model = (n, parts, root, group) => {
    for (const p of parts) at(n, p, placement(p).premultiply(root), group);
  };
  // The biplane feeds the spiral. Its red and white wing tips end up in
  // the car and the vault. The same blue 2 x 4 travels all the way to town.
  model(4, plane, matrix(0, 4.23, 0, 0.4, 0.82, 0.16), 'plane');
  loose.forEach((p, i) => at(4, p, matrix(p.x, p.y, p.z, 0.51 + i, 0.51 + i * 1.36, i * 0.61 + 0.46)));
  const roof = citadel();
  const slot = car.find((p) => p.slot);
  const lintel = roof.find((p) => p.slot);
  const colors = [
    [blue, 0x103473],
    [red, 0x941318],
    [0x008864, 0x004b42],
  ];
  const roofColors = colors.map(
    ([light, dark]) =>
      new Map(
        roof
          .filter((p) => !p.slot && p.y > 2 && p.shape === 'box' && (p.c === blue || p.c === 0x103473))
          .map((p) => [p, { ...p, c: p.c === blue ? light : dark }]),
      ),
  );
  const load = [
    ...plane.filter((p) => p.studs && p.w <= 2),
    ...loose,
    ...car.filter((p) => p.studs && p.w <= 3 && p.d <= 3),
    ...roof.filter((p) => p.studs && p.w === 2 && p.d === 1).slice(0, 20),
    ...Array.from({ length: 32 }, (_, i) => brick([yellow, blue, red, white, 0x008758][i % 5], 1 + (i % 2))),
  ];
  load.forEach((p, i) => {
    const a = i * 2.39996,
      r = 4.8 + 5.85 * rand();
    at(
      5,
      p,
      matrix(
        Math.cos(a) * r,
        Math.sin(a) * r,
        (rand() - 0.5) * 11,
        rand() * pi,
        rand() * pi,
        a,
        0.58 + rand() * 0.51,
      ),
    );
  });
  const scans = [brick(yellow), brick(red), brick(white), brick(red)];
  scans.forEach((p, i) => {
    const side = i < 2 ? -1 : 1;
    at(6, p, matrix(side * (7.4 + (i % 2) * 2), side * (i % 2 ? 2.3 : 7), 4, 0.61, 0.58, i * 0.6, 0.92));
    at(7, p, matrix([-8.9, -5.2, 5.2, 8.9][i], 7.3, 1, 0.48, 0.62, side * 0.15, 1.31));
  });
  // Loose masonry above the scanner is already the castle's real stock.
  const masonry = roof.filter((p) => p.studs && p.w === 2 && p.d === 1);
  masonry.slice(0, 16).forEach((p, i) => {
    const x = ((i % 8) - 3.5) * 2.12;
    at(7, p, matrix(x, 3.3 + Math.floor(i / 8) * 1.28, 2, 0.36, 0.19, 0, 0.96));
  });

  for (const n of [8, 9]) {
    const guide = n === 9;
    const root = matrix(0, guide ? -3.28 : -2.12, 0, 0.21, guide ? 0.27 : -0.44, 0, guide ? 0.69 : 0.78);
    roof.forEach((p) => {
      const m = placement(p);
      at(n, p.slot ? focus : p, m.premultiply(root), 'fort');
    });
  }

  // A translucent socket marks the exact missing part. The other pieces stay
  // assembled as we pan to the seller and close in on the bounty.
  const socket = { ...focus, shape: 'missing', studs: false, c: 0xffffff };
  const pieces = car.filter((p) => !p.slot);
  const wing = pieces.filter((p) => p.wing);
  const ghostWing = wing.map((p) => ({ ...p, shape: 'missing', studs: false, c: 0xffffff }));
  const carPoses = [
    [6, matrix(0, 0, 0, 0.39, 0.59, 0.08, 0.76)],
    [10, matrix(0, 1.4, 0, 0.4, 0.61, 0.08, 1)],
    [11, matrix(-7, 6.8, -5, 0.35, 0.57, 0.09, 0.41)],
    [12, matrix(-7, -3.5, -5, 0.35, 0.57, 0.06, 0.38)],
    [13, matrix(-4.34, 2.3, 0, 0.37, 0.63, 0.12, 0.67)],
    [
      clubFrame + 1,
      matrix(-0.4, -3.4 + 0.24 * 2.76, 4, 0, 0, 0, 0.24).premultiply(
        matrix(0, -1.47, 0, 0.26, -0.33, 0, 0.714),
      ),
    ],
  ];
  for (const [n, root] of carPoses) {
    pieces.forEach((p) => {
      const m = placement(p);
      if (n === 6) m.setPosition(p.x * 1.18, p.y * 3.1, p.z * (p.host ? 2.35 : 1.35));
      if (p.wing && n >= 10 && n < 13) {
        at(n, ghostWing[wing.indexOf(p)], m.premultiply(root), 'car');
        if (n === 11 || n === 12)
          at(n, p, matrix(3 + rand() * 3, n === 11 ? 1.4 + rand() : -4, 1, 0.5, 0.14, rand() * 0.3, 0.57));
      } else at(n, p, m.premultiply(root), 'car');
    });
    if (n >= 10) at(n, n < 13 ? socket : focus, placement(slot).premultiply(root), 'car');
  }
  at(4, focus, matrix(0, -7.9, 0, 0.23, 0.74, 0, 0.5));
  at(5, focus, matrix(0, 0, 3, 0.54, 0.48, -0.2, 1.64));
  at(6, focus, matrix(slot.x * 1.18, 6, 0).premultiply(carPoses[0][1]));
  at(7, focus, matrix(0, 7.43, 1, 0.52, 0.55, 0, 1.46));
  at(10, focus, matrix(9.27, -4.27, 3, 0.49, 0.55, -0.27, 0.91));
  at(11, focus, matrix(1, 6.43, 4, 0.55, 0.68, 0.13, 1.51));
  at(12, focus, matrix(0.4, 3.41, 4, 0.55, 0.54, 0.14, 3.51));
  for (const k of [-1, 1])
    at(11, brick(k < 0 ? red : yellow, 2, 2), matrix(1 + 6 * k, 5.43, 3, 0.57, 0.58, -k * 0.25, 1.29));
  const school = matrix(0, 0, 0, 0.24, -0.45, 0, 1.03);
  for (const p of schoolhouse()) at(clubFrame, p.slot ? focus : p, placement(p).premultiply(school), 'school');
  const city = matrix(0, -1.47, 0, 0.26, -0.33, 0, 0.714);
  model(clubFrame + 1, town(), city, 'city');
  model(clubFrame + 1, plane, matrix(5.28, 8.09, 2, 0.37, 0.68, -0.15, 0.51), 'plane');

  // The same blue engine cover forms the base of the camera, then
  // sits on the track below the helmet before going to school.
  const mountRoot = matrix(0, -7.34, 0, 0.22, -0.48, -0.055, 1.94);
  at(14, focus, mountRoot);
  const cameraParts = cameraMount().map((piece) => ({ piece, local: placement(piece) }));
  const inspectors = new Map();
  const wideRoot = matrix(0, 0, 0, 0.31, 0.31, 0, 0.9);
  const closeRoot = matrix(0, -1.25, 0, 0.18, 0.26, 0, 1.44).multiply(matrix(5.45, 0, 0));
  // Keep the final camera aligned with the static lineup artwork.
  const stand = fanStand(true),
    helmet = helmetRig(stand);
  const standRoot = matrix(0.28, -2.36, 0, 0.145, 0, 0, 0.93);
  for (const p of stand) at(15, p.slot ? focus : p, placement(p).premultiply(standRoot), 'stand');
  // The blue brick travels beside the three static displays. The actual
  // field and kit inventories stay unchanged, including the number boards.
  players.forEach(({ frame }, i) => {
    at(frame, focus, matrix(-9.25, [3, 5, 2][i], 2, 0.48, 0.56, -0.2, 0.82), 'sideline');
  });
  // The explorer uses the real car, including the blue cover. Each part
  // interpolates from its fitted pose to its own endpoint from the storyboard.
  const built = new Map(),
    exploded = new Map();
  const carRoot = carPoses[0][1];
  for (const p of pieces) built.set(p, pose(p, placement(p).premultiply(carRoot)));
  built.set(focus, pose(focus, placement(slot).premultiply(carRoot)));
  for (const p of frames[2]) exploded.set(p.piece, p);
  // Reveal successive groups from the lowest undersides upward, including
  // the base and the last spire even when the model's bounds change.
  const guide = frames[9 - 4];
  const underside = ({ piece: p }) => (p === focus ? lintel.y : p.y) - p.h / 2;
  const layers = new Map(
    guide
      .slice()
      .sort((a, b) => underside(a) - underside(b))
      .map(({ piece }, i) => [piece, 1 + Math.floor((14 * i) / guide.length)]),
  );
  // Keep complete cars rigid while moving between marketplace examples.
  const carRoots = new Map(carPoses.map(([n, m]) => [n, pose(null, m)]));
  const carView = new T.Matrix4();
  const legs = frames.slice(1).map((frame, i) =>
    connect(frames[i], frame).map((path) => {
      const { a, b } = path,
        p = a || b;
      // A staged construction wave keeps the foundation ahead of the spires.
      const layer = ease(p.pos.y, -10, 11);
      const delay =
        p.family === 'fort' || p.family === 'school' || p.family === 'city'
          ? (p.piece.order ?? layer) * 0.48
          : p.family === 'stand'
            ? 0.06 + (p.piece.order ?? layer) * 0.45
            : (p.piece.order ?? rand()) * 0.17;
      return { ...path, delay, side: rand() - 0.5, depth: rand(), phase: rand() * 2 * pi };
    }),
  );
  const pos = new T.Vector3(),
    q = new T.Quaternion(),
    size = new T.Vector3(),
    axis = new T.Vector3(0, 1, 0);
  const spin = new T.Quaternion(),
    view = new T.Matrix4(),
    local = new T.Matrix4();
  const rot = new T.Euler(),
    localPos = new T.Vector3(),
    pull = new T.Vector3(),
    localQ = new T.Quaternion();
  // Move each printed assembly along its attachment axis. Precompute the
  // local transforms to keep the lens, face mask and fasteners rigid.
  const printView = new T.Matrix4(),
    flight = new T.Matrix4();
  function drawPrints(progress, emit, angle) {
    const offset = progress - 14;
    const away = offset < 0 ? 1 - ease(offset, -0.69, -0.03) : ease(offset, 0.015, 0.58);
    if (away < 1) {
      const scale = 1 - ease(away, 0.13, 1);
      flight
        .makeRotationY(ease(away, 0.2, 1) * 1.22)
        .setPosition(2.13 * ease(away, 0.2, 1), 3.65 * away, -1.42 * ease(away, 0.2, 1));
      printView.multiplyMatrices(view, mountRoot).multiply(flight.scale(size.setScalar(scale)));
      for (const part of cameraParts) emit(local.multiplyMatrices(printView, part.local), part.piece);
    }
    const distance = Math.abs(progress - 15);
    if (distance < 0.32) {
      // Bring the print in as the upper courses lock the fixed leaves in place.
      const lift = ease(distance, 0.04, 0.32);
      const scale = 1 - ease(lift, 0.23, 1);
      flight.makeScale(scale, scale, scale).setPosition(-2.5 * (1 - scale) - 3 * lift, 1.8 * lift, 0);
      helmet(emit, printView.multiplyMatrices(view, standRoot).multiply(flight), angle, lift);
    }
  }

  function draw(progress, mx, my, emit, drawBin, demo = null) {
    // Hold the terminal pose for the same half-step as the mobile poster.
    // The stand stays level while the print seats on its studs.
    if (atLineup(progress)) progress = 15;
    // Clear the stand before the first field arrives and let the final
    // field clear before the school starts to build.
    if (progress > 15 && progress < 16) progress = 15 + Math.min(1, (progress - 15 - 1 / 32) * 32 / 15);
    if (progress > clubFrame - 1 && progress < clubFrame)
      progress = clubFrame - 1 + Math.max(0, (progress - clubFrame + 0.5) * 2);
    const lineupMotion = ease(Math.abs(progress - 15), 0.14, 0.5);
    const index = Math.min(legs.length - 1, Math.floor(progress) - 4);
    const frame = index + 4;
    const u = progress - frame,
      f = ease(u),
      curve = Math.sin(pi * f) * lineupMotion;
    const from = bins[index],
      to = bins[index + 1];
    const bx = mix(from[0], to[0], f),
      by = mix(from[1], to[1], f),
      bs = mix(from[2], to[2], f);
    const sway = ease(progress, 4, 4.7) * lineupMotion;
    view.makeRotationFromEuler(
      rot.set(my * 0.074 * sway, mx * 0.13 * sway + 0.16 * curve * (index % 2 ? 1 : -1), 0.033 * curve),
    );
    const strength = demo ? 1 - ease(Math.abs(progress - demo.frame), 0.02, 0.42) : 0;
    if (strength)
      view.multiply(flight.makeRotationFromEuler(rot.set(demo.pitch * strength, demo.yaw * strength, 0)));
    if (progress > 13) {
      const angle = strength && demo.frame === 15 ? (((demo.hinge ?? 0) * pi) / 180) * strength : 0;
      if (demo?.frame === 15 && progress === 15) {
        const full = !!demo.fullStand;
        if (!inspectors.has(full)) inspectors.set(full, inspectionStand(full));
        inspectors.get(full)(emit, printView.multiplyMatrices(view, full ? wideRoot : closeRoot), angle);
        return;
      }
      drawPrints(progress, emit, angle);
    }
    const panCar = frame >= 10 && frame < 13;
    if (panCar) {
      const a = carRoots.get(frame),
        b = carRoots.get(frame + 1);
      carView
        .compose(
          pos.lerpVectors(a.pos, b.pos, f),
          q.slerpQuaternions(a.q, b.q, f),
          size.setScalar(mix(a.scale, b.scale, f)),
        )
        .premultiply(view);
    }
    if (bs > 0.005) drawBin(bx, by, bs, 0.329 + ease(bs, 1, 1.26) * 0.138, -0.308 + 0.07 * mx + 0.22 * curve);
    for (const { a, b, delay, phase, side, depth } of legs[index]) {
      const pose = a || b;
      if (panCar && a?.family === 'car' && b?.family === 'car' && a.piece === b.piece) {
        const p = a.piece;
        const mount = p === socket ? slot : p;
        local.makeRotationFromEuler(rot.set(...mount.rot)).setPosition(mount.x, mount.y, mount.z);
        emit(local.premultiply(carView), p);
        continue;
      }
      let s;
      if (a && b) {
        const key = a.piece === focus;
        const together = a.family !== 'stock' && a.family === b.family;
        const sideline = a.family === 'sideline' || b.family === 'sideline';
        // Set the base down before the adapter lands. Allow the adapter
        // to lift off before turning the studs toward the helmet.
        let t = together ? f : ease(u, 0.13 + delay * 0.24, 0.78 + (b.piece.order ?? 0.55) * 0.1);
        if (key && frame === 13) t = ease(u, 0.14, 0.7);
        if (key && frame === 14) t = ease(u, 0.17, 0.64);
        if (sideline) t = f;
        const arc = Math.sin(pi * t);
        pos.lerpVectors(a.pos, b.pos, t);
        q.slerpQuaternions(a.q, b.q, t);
        s = mix(a.scale, b.scale, t);
        if (sideline) {
          pos.y += arc * 1.6;
          q.multiply(spin.setFromAxisAngle(axis, arc * 0.75));
        } else if (key && frame === 14) {
          pos.x += arc * 1.32;
          pos.z += arc * 3;
        } else if (key && !together) {
          pos.y += arc * (index === 8 ? 4 : 2.4);
          pos.z += arc * 6;
          q.multiply(spin.setFromAxisAngle(axis, arc * (index === 7 ? 0.66 : 1.36)));
        } else if (!together) {
          pos.x += side * arc * 4.8;
          pos.y += arc * (1.3 + depth * 2.6);
          pos.z += arc * (depth * 6 + 1);
          q.multiply(spin.setFromAxisAngle(axis, arc * side * pi));
        }
        if (!together) {
          if (a.family !== 'stock')
            pos.addScaledVector(
              localPos.copy(axis).applyQuaternion(a.q),
              a.scale * (1 - t) * ease(u, a.family === 'stand' ? 0.17 : 0, a.family === 'stand' ? 0.3 : 0.12),
            );
          if (b.family !== 'stock')
            pos.addScaledVector(
              localPos.copy(axis).applyQuaternion(b.q),
              b.scale *
                t *
                (1 - ease(u, b.family === 'stand' ? 0.64 : 0.88, b.family === 'stand' ? 0.73 : 0.99)),
            );
        }
      } else {
        const incoming = !!b;
        const t = incoming ? u : 1 - u;
        const built =
          pose.family === 'stand' ||
          pose.family === 'fort' ||
          pose.family === 'school' ||
          pose.family === 'city';
        const finish = pose.family === 'stand' ? 0.32 + delay : built ? 0.43 + delay : 0.79 + delay;
        const fitted = pose.family !== 'stock';
        const land = ease(t, delay, finish - (fitted ? 0.08 : 0));
        if (land < 0.001) continue;
        const arc = Math.sin(pi * land);
        const bin = incoming ? from : to;
        const fromBin = bin[2] > 0;
        const x = fromBin ? bin[0] + side * 6 : built ? pose.pos.x * 1.16 : Math.cos(phase) * 11;
        const y = fromBin ? bin[1] + 0.4 : built ? pose.pos.y + 5 : Math.sin(phase) * 10;
        const destination = pose.pos;
        pos.set(
          mix(x, destination.x, land) + arc * side * (built ? 3 : 6),
          mix(y, destination.y, land) + arc * (built ? 3 : 2 + depth * 4),
          mix(fromBin ? 0 : -5, destination.z, land) + arc * depth * 5,
        );
        const radius = Math.max(pose.piece.w, pose.piece.d, pose.piece.h);
        s = pose.scale * mix(Math.min(1, 1.8 / radius) * ease(land, 0, 0.54), 1, ease(land, 0.66, 1));
        q.copy(pose.q).multiply(spin.setFromAxisAngle(axis, (1 - land) * side * 6));
        if (fitted)
          pos.addScaledVector(
            localPos.copy(axis).applyQuaternion(pose.q),
            0.95 * pose.scale * land * (1 - ease(t, finish - 0.08, finish)),
          );
      }
      // Show the modules separating in transit. Finish and step 14 must
      // leave each course on the one below, with no air gaps.
      if (frame === 8 && a?.family === 'fort') {
        const height = a.piece === focus ? lintel.y : a.piece.y;
        const lift = height > 7 ? 4.3 : height > 2 ? 2.3 : height > -0.7 ? 0.9 : 0;
        pos.addScaledVector(localPos.copy(axis).applyQuaternion(q), s * lift * Math.sin(pi * f));
      }
      if (strength && demo.frame === 6) {
        const anchor = (frame === 6 ? a : b)?.piece;
        const home = built.get(anchor),
          apart = exploded.get(anchor);
        if (home && apart) {
          const k = demo.explode;
          // Keep studs aligned until the neighbouring plates clear each
          // other. Wheels slide straight along their pins before fanning out.
          const spread = ease(k, 0.29, 1);
          const step = anchor === focus ? slot : anchor;
          const target = localPos.lerpVectors(home.pos, apart.pos, spread);
          const clearance = step.host ? 1.04 : step.layer * 0.29;
          target.addScaledVector(
            pull.copy(axis).applyQuaternion(home.q),
            home.scale * clearance * (1 - spread) * ease(k, step.host ? 0 : 0.1, step.host ? 0.1 : 0.29),
          );
          pos.lerp(target, strength);
          q.slerp(localQ.slerpQuaternions(home.q, apart.q, k), strength);
          s = mix(s, mix(home.scale, apart.scale, k), strength);
        } else if (scans.includes(anchor)) {
          // The four extra pieces belong to the scanner in the next chapter.
          s *= 1 - strength * (1 - ease(demo.explode, 0.65, 1));
        }
      }
      if (strength && demo.frame === 9) {
        const brick = frame === 9 ? a : b;
        if (brick) {
          const layer = layers.get(brick.piece);
          if (layer > demo.step) s *= 1 - strength;
        }
      }
      // The last chapter has no outgoing leg. Use its original stock
      // identities and orientations when the transfer has fully settled.
      let display = pose.piece;
      if (u === 1 && b) {
        display = b.piece;
        if (b.fitted) q.copy(b.fitted.q);
      }
      if (strength && demo.frame === 8 && demo.roof) {
        const brick = (frame === 8 ? a : b)?.piece;
        display = roofColors[demo.roof]?.get(brick) ?? display;
      }
      if (s > 0.001) emit(local.compose(pos, q, size.setScalar(s)).premultiply(view), display);
    }
  }
  return draw;
}
