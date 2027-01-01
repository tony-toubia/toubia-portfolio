import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { players, kitArt, gridironFrame, clubFrame, chapterStart } from '../../src/app/studforge/gridiron-story.js';
import { nextPose, storyProgress } from '../../src/app/studforge/scroll.js';
import { storyModels, batchWriter } from '../../src/app/studforge/scene.js';
import { cameraMount } from '../../src/app/studforge/prints.js';
import { Matrix4, Euler, Vector3, Box3, Scene } from '../../public/studforge/vendor/three.module.js';
import { createJourney } from '../../src/app/studforge/journey.js';
import {
  blue,
  citadel,
  schoolhouse,
  fanStand,
  town,
  racer,
  rocket,
  robot,
  castle,
  plane,
  matchPieces,
} from '../../src/app/studforge/models.js';

const kits = [racer(), rocket(), robot(), castle(), plane()];

test('the story carries every identical copy exactly once between neighboring builds', () => {
  for (let step = 1; step < kits.length; step++) {
    const from = kits[step - 1],
      to = kits[step];
    const { pairs, usedFrom, usedTo } = matchPieces(from, to);
    assert.ok(pairs.length >= 10);
    assert.equal(usedFrom.size, pairs.length);
    assert.equal(usedTo.size, pairs.length);
    for (const { i, j, turn } of pairs) {
      const a = from[i],
        b = to[j];
      assert.deepEqual(
        [a.shape, a.studs, a.c, a.h, a.w, a.d],
        [b.shape, b.studs, b.c, b.h, turn ? b.d : b.w, turn ? b.w : b.d],
      );
    }
    const leftover = matchPieces(
      from.filter((_, i) => !usedFrom.has(i)),
      to.filter((_, j) => !usedTo.has(j)),
    );
    assert.equal(leftover.pairs.length, 0);
    assert.deepEqual(matchPieces(from, to).pairs, pairs);
  }
});

test('a rotated brick can transfer, but color, height and smooth tiles are distinct', () => {
  const piece = { shape: 'box', w: 1, d: 2, h: 1, studs: true, c: 0xff0000 };
  const turned = { ...piece, w: 2, d: 1 };
  const candidates = [{ ...piece, c: 0xff8800 }, { ...piece, h: 0.3 }, { ...piece, studs: false }, turned];
  assert.deepEqual(matchPieces([piece, piece], candidates).pairs, [{ i: 0, j: 3, turn: true }]);
});

function captureJourney() {
  const draw = createJourney(kits[0], kits[4], []);
  return (progress, demo = null) => {
    const poses = new Map();
    draw(
      progress,
      0,
      0,
      (m, p) => {
        assert.ok(!poses.has(p), 'One part cannot occupy two places');
        assert.ok(m.elements.every(Number.isFinite));
        // The renderer reuses its matrix between calls.
        poses.set(p, m.elements.slice());
      },
      () => {},
      demo,
    );
    return poses;
  };
}

test('every opening model reaches the actual instanced renderer, including both rocket windows', () => {
  // Only the decal painter needs a DOM. Exercise the same geometry dispatch
  // as WebGL without starting a browser or needing a graphics context.
  const scene = new Scene();
  const batch = batchWriter(scene, () => null);
  const matrix = new Matrix4();
  try {
    for (const kit of kits) {
      batch.begin();
      for (const piece of kit) batch.piece(matrix, piece);
      batch.end();
      assert.ok(scene.children.some((mesh) => mesh.visible));
      for (const mesh of scene.children) assert.ok(mesh.count <= mesh.instanceMatrix.count);
    }
    const windows = kits[1].filter((p) => p.shape === 'porthole');
    assert.equal(windows.length, 2);
    for (const tile of windows) {
      batch.begin();
      batch.piece(matrix, tile.host);
      // Four side studs in addition to the two on the top.
      assert.equal(scene.getObjectByName('stud').count, 6);
      batch.piece(matrix, tile);
      for (const name of ['disc', 'ring', 'tube']) assert.equal(scene.getObjectByName(name).count, 1);
    }
  } finally {
    batch.dispose();
  }
});

test('the scroll path seats all three towers, then the helmet, before the lineup appears', () => {
  const capture = captureJourney();
  const settled = capture(15);
  const pieces = [...settled.keys()];
  const caps = pieces.filter((p) => p.cap);
  assert.equal(caps.length, 3);
  const shell = pieces.find((p) => p.shape === 'shell');
  assert.ok(shell);
  const seated = (poses, piece) =>
    poses.has(piece) && poses.get(piece).every((n, i) => Math.abs(n - settled.get(piece)[i]) < 1e-6);
  const middle = capture(14.5);
  assert.ok(caps.some((p) => !seated(middle, p)));
  assert.ok(!middle.has(shell));
  const mounting = capture(14.875);
  assert.ok(caps.every((p) => seated(mounting, p)));
  assert.ok(mounting.has(shell) && !seated(mounting, shell));
  for (const delta of [-1 / 32, 1 / 32]) {
    const complete = capture(15 + delta);
    assert.equal(complete.size, settled.size);
    for (const piece of pieces) assert.ok(seated(complete, piece), piece.shape);
  }
});

test('the featured blue brick follows a continuous, reversible path from the bin through the entire story', () => {
  const capture = captureJourney();
  const key = [...capture(5).keys()].find((p) => p.c === blue && p.w === 4 && p.d === 2);
  assert.ok(key);
  const samples = [];
  for (let tick = 64; tick <= 20 * 16; tick++) {
    const position = tick / 16;
    const m = capture(position).get(key);
    assert.ok(m && Math.hypot(...m.slice(0, 3)) > 0.1, 'visible at ' + position);
    samples.push([position, m]);
  }
  for (const [position, m] of samples.reverse()) assert.deepEqual(capture(position).get(key), m);
  for (let chapter = 5; chapter < 20; chapter++) {
    const before = capture(chapter - 0.00001).get(key),
      after = capture(chapter + 0.00001).get(key);
    assert.ok(
      before.every((v, i) => Math.abs(v - after[i]) < 0.0001),
      'continuous at ' + chapter,
    );
  }
});

test('the guide separates the actual castle and the completed racer stays on the bridge', () => {
  const capture = captureJourney();
  const fort = capture(8);
  assert.equal(fort.size, citadel().length);
  for (const p of [8.25, 8.5, 8.75, 9]) {
    const guide = capture(p);
    assert.equal(guide.size, fort.size);
    for (const piece of fort.keys()) assert.ok(guide.has(piece));
  }
  const complete = capture(13);
  assert.equal(complete.size, kits[0].length);
  assert.ok([...capture(10).keys()].some((p) => p.shape === 'missing'));
  assert.ok(![...complete.keys()].some((p) => p.shape === 'missing'));
  const club = capture(19);
  assert.equal(club.size, schoolhouse().length);
  assert.ok([...complete.keys()].some((p) => club.has(p) && p.c === blue && p.w === 4 && p.d === 2));
  const city = capture(20);
  assert.equal(city.size, complete.size + town().length + kits[4].length);
  for (const piece of complete.keys()) assert.ok(city.has(piece));
});

test('the camera adapter fits the four center studs on the blue brick', () => {
  const capture = captureJourney();
  const blueBrick = [...capture(13).keys()].find(
    (p) => p.c === blue && p.w === 4 && p.d === 2 && p.h === 1.2,
  );
  const poses = capture(14);
  const base = new Matrix4().fromArray(poses.get(blueBrick)).invert();
  const contacts = [];
  for (const [piece, transform] of poses) {
    if (piece.shape !== 'socket') continue;
    const socket = new Matrix4().fromArray(transform).premultiply(base);
    const [x, y, z] = socket.elements.slice(12);
    // Both faces sit flush on top of the brick; socket axes point along the studs.
    assert.ok(Math.abs(y - piece.h / 2 - blueBrick.h / 2) < 0.00001);
    assert.ok(Math.abs(socket.elements[5] - 1) < 0.00001);
    contacts.push([Number(x.toFixed(4)), Number(z.toFixed(4))]);
  }
  assert.deepEqual(contacts.sort(), [
    [-0.5, -0.5],
    [-0.5, 0.5],
    [0.5, -0.5],
    [0.5, 0.5],
  ]);
});

test('the blue brick rides the track below the helmet in both display views', () => {
  const capture = captureJourney();
  const key = [...capture(5).keys()].find((p) => p.c === blue && p.w === 4 && p.d === 2);
  for (const fullStand of [false, true]) {
    const stand = fanStand(fullStand);
    const seats = stand.filter((p) => p.slot || p.c === blue);
    assert.equal(seats.length, 1);
    const [seat] = seats;
    assert.ok(seat.slot && seat.c === blue && seat.layer === 2);
    const poses = capture(15, { frame: 15, yaw: 0, pitch: 0, fullStand });
    const shell = [...poses.keys()].find((p) => p.shape === 'shell');
    const relative = new Matrix4()
      .fromArray(poses.get(key))
      .invert()
      .multiply(new Matrix4().fromArray(poses.get(shell)));
    const [x, y, z] = relative.elements.slice(12);
    assert.ok(Math.abs(x) < 1e-6 && Math.abs(z) < 1e-6 && y > 4);
  }
});

test('the lineup uses stepped 2 × 4 figure bases and captures both fixed hinges in the first tower', () => {
  const stand = fanStand(true);
  const caps = stand.filter((p) => p.cap);
  assert.equal(caps.length, 3);
  for (const [i, p] of caps.entries()) {
    assert.deepEqual([p.w, p.d, p.studs, p.open], [4, 2, false, true]);
    const support = stand.find(
      (q) => q.x === p.x && q.z === p.z && q.studs && Math.abs(q.y + q.h / 2 - p.y + p.h / 2) < 0.00001,
    );
    assert.deepEqual([support.w, support.d], [4, 2]);
    if (i) assert.ok(caps[i - 1].y > p.y);
  }
  const fixed = stand.filter((p) => p.shape === 'dualFinger');
  assert.equal(fixed.length, 2);
  for (const hinge of fixed) {
    for (const sign of [-1, 1])
      assert.ok(
        stand.some(
          (p) =>
            p.x === 0 &&
            p.c === hinge.c &&
            p.w === 4 &&
            p.d === 2 &&
            p.studs &&
            Math.abs(p.y - hinge.y - (sign * (p.h + hinge.h)) / 2) < 1e-6,
        ),
      );
  }
});
test('the two locking hinge axes coincide and each socket follows its own stud through a click', () => {
  const capture = captureJourney();
  for (const fullStand of [false, true]) {
    let first;
    for (const hinge of [0, 11.25, 22.5]) {
      const poses = capture(15, { frame: 15, yaw: 0.61, pitch: 0.13, hinge, fullStand });
      assert.equal([...poses.keys()].filter((p) => p.cap).length, fullStand ? 3 : 1);
      const shapes = (name) => [...poses.keys()].filter((p) => p.shape === name);
      const joint = shapes('dualFinger'),
        moving = shapes('singleFinger');
      assert.deepEqual([joint.length, moving.length, shapes('socket').length], [2, 2, 4]);
      const point = (part, x, y, z = 0) =>
        new Vector3(x, y, z).applyMatrix4(new Matrix4().fromArray(poses.get(part)));
      const contacts = shapes('socket').map((p) => point(p, 0, -p.h / 2));
      for (const p of moving) {
        const fixed = joint.find((q) => q.z === p.z);
        // CAD axis on both leaves is 30 LDU out and 2 LDU down from the top.
        assert.ok(point(fixed, 1.5, 0.1).distanceTo(point(p, 1.5, 0.1)) < 1e-6);
        for (const x of [-0.5, 0.5]) {
          const index = contacts.findIndex((q) => q.distanceTo(point(p, x, 0.2)) < 1e-6);
          assert.ok(index >= 0, 'one unique socket at each stud');
          contacts.splice(index, 1);
        }
      }
      const shell = shapes('shell')[0];
      const pos = point(shell, 0, 0);
      const axis = point(joint[0], 1.5, 0.1, joint[0].z);
      if (!first) first = { axis, pos };
      assert.ok(axis.distanceTo(first.axis) < 1e-6);
      assert.ok(Math.abs(first.pos.distanceTo(axis) - pos.distanceTo(axis)) < 1e-6);
      const angle = pos.clone().sub(axis).angleTo(first.pos.clone().sub(axis));
      assert.ok(Math.abs(angle - (hinge * Math.PI) / 180) < 1e-6);
    }
  }
});

test('the explorer reassembles all the car parts and reveals castle layers in order', () => {
  const capture = captureJourney();
  const demo = { frame: 6, yaw: 0, pitch: 0, explode: 0 };
  const car = capture(6, demo);
  assert.equal(car.size, kits[0].length);
  const rotated = capture(6, { ...demo, yaw: 1.1 });
  const mid = capture(6, { ...demo, explode: 0.29 });
  const loose = capture(6, { ...demo, explode: 1 });
  assert.equal(loose.size, capture(6).size);
  for (const [piece, m] of car) {
    assert.ok(rotated.has(piece) && loose.has(piece));
    assert.notDeepEqual(rotated.get(piece), m);
    // The initial movement must be exactly along the local attachment axis.
    const relative = new Matrix4()
      .fromArray(m)
      .invert()
      .multiply(new Matrix4().fromArray(mid.get(piece)));
    const [x, y, z] = relative.elements.slice(12);
    assert.ok(Math.abs(x) < 1e-6 && Math.abs(z) < 1e-6);
    if (piece.host) assert.ok(y > 0.8);
    else assert.ok(Math.abs(y - (piece.layer ?? kits[0].find((p) => p.slot).layer) * 0.29) < 1e-6);
  }
  assert.deepEqual(capture(7, demo), capture(7));
  const original = capture(8);
  const redRoof = capture(8, { ...demo, frame: 8, roof: 1 });
  assert.equal(original.size, redRoof.size);
  assert.ok([...redRoof.keys()].filter((p) => !original.has(p) && p.c === 0xe92314).length > 5);
  assert.deepEqual(capture(8), original);
  let seen = new Map();
  for (let step = 1; step <= 14; step++) {
    const stage = capture(9, { ...demo, frame: 9, step });
    assert.ok(stage.size > seen.size);
    for (const piece of seen.keys()) assert.ok(stage.has(piece));
    seen = stage;
  }
  assert.equal(seen.size, capture(9).size);
});

test('chapter easing is reversible and only settles near a chapter', () => {
  for (const settled of [false, true]) {
    let last = 0;
    for (let i = 0; i <= 2000; i++) {
      const raw = i / 100,
        value = storyProgress(raw, settled);
      assert.ok(Number.isFinite(value) && value >= last && value - last < 0.04);
      assert.ok(Math.abs(20 - value - storyProgress(20 - raw, settled)) < 1e-8);
      last = value;
    }
    assert.equal(storyProgress(6.5, settled), 6.5);
  }
  assert.equal(storyProgress(6.15, true), 6);
  assert.ok(storyProgress(6.15, false) > 6);
  assert.equal(storyProgress(6.39, true), storyProgress(6.39, false));
});

test('the HERO13 camera envelope uses millimeters at the same pitch as the brick', () => {
  const envelope = new Box3();
  for (const part of cameraMount().filter((p) => p.solid)) {
    const { x, y, z, w, h, d, rot } = part;
    const transform = new Matrix4().makeRotationFromEuler(new Euler(...rot)).setPosition(x, y, z);
    const half = new Vector3(w, h, d).multiplyScalar(0.5);
    envelope.union(new Box3(half.clone().negate(), half).applyMatrix4(transform));
  }
  const mm = envelope.getSize(new Vector3()).multiplyScalar(8).toArray();
  assert.deepEqual(
    mm.map((x) => Number(x.toFixed(1))),
    [71.8, 50.8, 33.6],
  );
});

test('every model is one stud-connected assembly with clear space for the side fittings', () => {
  for (const make of [
    racer,
    rocket,
    robot,
    castle,
    plane,
    citadel,
    schoolhouse,
    town,
    fanStand,
    function lineup() {
      return fanStand(true);
    },
  ]) {
    const kit = make();
    const blocks = kit.filter((p) => !p.host);
    const grid = new Map();
    const links = new Map(kit.map((p) => [p, new Set()]));
    const key = (x, y, z) => [x, y, z].join('/');
    function join(a, b) {
      links.get(a).add(b);
      links.get(b).add(a);
    }
    for (const p of blocks) {
      assert.ok([0.4, 1.2, 2].includes(p.h));
      const x0 = p.x - p.w / 2,
        z0 = p.z - p.d / 2;
      assert.ok([x0, z0, p.w, p.d, p.layer].every(Number.isInteger));
      const y0 = p.y - p.h / 2;
      assert.ok(
        Math.abs(y0 - p.layer * 0.4 - (blocks[0].y - blocks[0].h / 2 - blocks[0].layer * 0.4)) < 1e-6,
      );
      for (let x = x0; x < x0 + p.w; x++)
        for (let z = z0; z < z0 + p.d; z++) {
          for (let y = p.layer; y < p.layer + Math.round(p.h / 0.4); y++) {
            const cell = key(x, y, z);
            assert.ok(!grid.has(cell), make.name + ' overlap at ' + cell);
            grid.set(cell, p);
          }
        }
    }
    for (const [cell, part] of grid) {
      const [x, y, z] = cell.split('/').map(Number);
      if (y !== part.layer) continue;
      const lower = grid.get(key(x, y - 1, z));
      if (!lower) continue;
      assert.ok(lower.studs && lower.order < part.order, make.name + ' bad seat at ' + cell);
      join(part, lower);
    }
    for (const p of kit.filter((p) => p.host)) {
      const h = p.host;
      const axis = new Vector3(0, 1, 0).applyEuler(new Euler(...p.rot));
      if (h.fit === 'side') {
        const out = new Vector3(...h.out);
        assert.ok(axis.distanceTo(out) < 1e-6);
        const center = new Vector3(h.x, h.y + (h.w === 2 ? 0 : 0.1), h.z).addScaledVector(out, 0.5 + p.h / 2);
        assert.ok(center.distanceTo(new Vector3(p.x, p.y, p.z)) < 1e-6);
        assert.equal(h.w, p.w);
        for (let x = h.x - h.w / 2; x < h.x + h.w / 2; x++)
          for (let layer = h.layer; layer < h.layer + Math.round(h.h / 0.4); layer++)
            assert.ok(!grid.has(key(x + out.x, layer, h.z - 0.5 + out.z)));
      } else {
        assert.equal(h.fit, 'axle');
        assert.equal(p.shape, 'tire');
        assert.equal(p.x, h.x);
        assert.equal(p.y, h.y);
        assert.ok(Math.abs(axis.z - Math.sign(p.z)) < 1e-6);
        assert.ok(Math.abs(p.z) - p.h / 2 < h.d / 2 + 0.8);
        for (const b of blocks) {
          if (Math.abs(p.z - b.z) >= (p.h + b.d) / 2) continue;
          const dx = Math.max(0, Math.abs(p.x - b.x) - b.w / 2);
          const dy = Math.max(0, Math.abs(p.y - b.y) - b.h / 2);
          assert.ok(Math.hypot(dx, dy) >= p.w / 2 - 1e-6, make.name + ' obstructed wheel');
        }
      }
      join(h, p);
    }
    const reached = new Set([kit[0]]);
    for (const p of reached) for (const neighbor of links.get(p)) reached.add(neighbor);
    assert.equal(reached.size, kit.length, make.name + ' detached group');
  }
});
test('both robot eyes have dedicated forward studs and smooth outer faces', () => {
  const eyes = robot().filter((p) => p.c === 0x17c5c9);
  assert.equal(eyes.length, 2);
  for (const eye of eyes) {
    assert.equal(eye.studs, false);
    assert.equal(eye.host.fit, 'side');
    assert.deepEqual(eye.host.out, [0, 0, 1]);
    assert.equal(matchPieces([eye.host], [{ ...eye.host, fit: undefined, out: undefined }]).pairs.length, 0);
  }
});
test('the explorer and the finished car use the same fitted poses including the blue engine cover', () => {
  const capture = captureJourney();
  for (const poses of [capture(6, { frame: 6, explode: 0, yaw: 0, pitch: 0 }), capture(13), capture(20)]) {
    const rootPiece = kits[0][0];
    const root = new Matrix4()
      .fromArray(poses.get(rootPiece))
      .multiply(new Matrix4().makeTranslation(-rootPiece.x, -rootPiece.y, -rootPiece.z));
    for (const p of kits[0]) {
      const part = p.slot
        ? [...poses.keys()].find((q) => q.c === blue && q.w === 4 && q.h === 1.2 && q.d === 2)
        : p;
      const actual = new Matrix4().fromArray(poses.get(part));
      const expected = new Matrix4()
        .makeRotationFromEuler(new Euler(...p.rot))
        .setPosition(p.x, p.y, p.z)
        .premultiply(root);
      assert.ok(actual.elements.every((v, i) => Math.abs(v - expected.elements[i]) < 1e-6));
    }
  }
});

test('fast forward and reverse swipes visit every assembled chapter', () => {
  for (const [a, b] of [
    [0, 20],
    [20, 0],
  ]) {
    const seen = [], poses = new Set([a * 16]);
    let p = a;
    for (let i = 0; i < 550 && p !== b; i++) {
      const next = nextPose(p, b, 0.86);
      assert.ok(Math.abs(next - p) <= 1 / 16);
      poses.add(Math.round(next * 16));
      if (Number.isInteger(next)) seen.push(next);
      p = next;
    }
    assert.equal(poses.size, 321);
    assert.deepEqual(
      seen,
      Array.from({ length: 20 }, (_, i) => a + Math.sign(b - a) * (i + 1)),
    );
  }
});

test('all 321 mobile poses fit real GPU buffers, stay finite and rewind exactly', () => {
  const scene = new Scene(),
    batch = batchWriter(scene, () => null);
  const draw = storyModels(batch, { position: new Vector3(), scale: new Vector3() });
  const stats = [];
  try {
    for (const direction of [1, -1])
      for (let i = 0; i <= 320; i++) {
        const index = direction > 0 ? i : 320 - i;
        draw(index / 16);
        const counts = [];
        for (const mesh of scene.children) {
          if (!mesh.count) continue;
          assert.ok(mesh.count <= mesh.instanceMatrix.count, mesh.name + ' at ' + index);
          const data = mesh.instanceMatrix.array.subarray(0, mesh.count * 16);
          assert.ok(data.every(Number.isFinite), mesh.name + ' at ' + index);
          counts.push(
            mesh.name,
            mesh.count,
            data.reduce((a, b) => a + b, 0),
          );
        }
        assert.ok(counts.length);
        if (direction > 0) stats.push(counts);
        else assert.deepEqual(counts, stats[index]);
      }
  } finally {
    batch.dispose();
  }
});

test('a blue 2 × 4 has a single outer shell with a recessed underside and three tubes', () => {
  const scene = new Scene(),
    batch = batchWriter(scene, () => null);
  try {
    const key = [...captureJourney()(12).keys()].find((p) => p.open && p.c === blue && p.w === 4);
    batch.begin();
    batch.piece(new Matrix4(), key);
    batch.end();
    const shell = scene.getObjectByName('openShell');
    assert.equal(shell.count, 1);
    assert.equal(scene.getObjectByName('tube').count, 3);
    assert.equal(scene.getObjectByName('stud').count, 8);
    const { position } = shell.geometry.attributes;
    const ys = new Set();
    for (let i = 0; i < position.count; i++) if (position.getZ(i) === 0.5) ys.add(position.getY(i));
    for (const y of ys) assert.ok(Math.abs(y) > 0.44);
  } finally {
    batch.dispose();
  }
});

test('step 14 leaves all 406 citadel parts in their fitted poses', () => {
  const capture = captureJourney(),
    before = capture(8);
  const after = capture(9, { frame: 9, step: 14, pitch: 0, yaw: 0 });
  const local = (poses) => {
    const anchor = new Matrix4().fromArray(poses.get(before.keys().next().value)).invert();
    return [...before.keys()].map((p) =>
      new Vector3().setFromMatrixPosition(new Matrix4().fromArray(poses.get(p)).premultiply(anchor)),
    );
  };
  const a = local(before),
    b = local(after);
  assert.equal(a.length, 406);
  assert.ok(a.every((p, i) => p.distanceTo(b[i]) < 1e-5));
});

test('each player stop links to the matching posed builder model and has a full mobile rendering', async () => {
  await import('../../public/studforge/js/articulation-core.js');
  globalThis.window = globalThis;
  await import('../../public/studforge/js/gridiron.js');
  const exists = (path) => existsSync(new URL('../../public' + path, import.meta.url));
  assert.deepEqual(players.map((p) => p.pose), ['Throw', 'Catch', 'Run']);
  for (const p of players) {
    const link = new URL(p.href, 'https://example.org');
    assert.equal(link.pathname, '/studforge/app');
    assert.equal(link.searchParams.get('idea'), 'KC Gridiron');
    const kit = StudForgeGridiron.fromVariant(Number(link.searchParams.get('v')));
    assert.equal(kit.player.id, p.id);
    assert.equal(kit.player.number, p.number);
    assert.equal(kit.motion.openingPose, p.pose);
    assert.equal(kit.motion.controls.length, 12);
    assert.equal(kit.pieces, p.count);
    assert.ok(exists(kitArt(p.id)));
    assert.ok(exists(kitArt(p.id, true)));
    assert.equal(gridironFrame(p.frame).tile, 15);
    assert.equal(gridironFrame(chapterStart(p.frame, false)).tile, 0);
    assert.equal(chapterStart(p.frame, true), p.frame);
    assert.equal(chapterStart(p.frame + 0.35, false), p.frame + 0.35);
  }
  for (let n = 15; n <= clubFrame + 1; n++) {
    assert.ok(exists('/studforge/story/' + n + '.webp'));
    if (n <= clubFrame) assert.ok(exists('/studforge/story/journey-' + n + '.webp'));
  }
});

test('each player builds and unbuilds through every tile in both scroll directions', () => {
  for (const [from, to] of [[15, clubFrame], [clubFrame, 15]]) {
    let position = from;
    const visited = new Map(players.map((p) => [p.id, []]));
    for (let i = 0; i < 300 && position !== to; i++) {
      position = nextPose(position, to, 0.86);
      const kit = gridironFrame(position);
      if (!kit) continue;
      const tiles = visited.get(kit.player.id);
      if (tiles.at(-1) !== kit.tile) tiles.push(kit.tile);
    }
    assert.equal(position, to);
    for (const tiles of visited.values()) {
      assert.deepEqual(tiles, Array.from({ length: 31 }, (_, i) => 15 - Math.abs(i - 15)));
    }
  }
});
