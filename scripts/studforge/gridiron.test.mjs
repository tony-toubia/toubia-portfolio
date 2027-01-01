import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { connections } from '../../public/studforge/js/technic-bench.mjs';
import { frame, signature, validateGuide, inventory } from '../../public/studforge/js/assembly-core.mjs';
import '../../public/studforge/js/articulation-core.js';
globalThis.window = globalThis;
await import('../../public/studforge/js/gridiron.js');
const catalog = JSON.parse(
  readFileSync(new URL('../../public/studforge/data/ldraw/manifest.json', import.meta.url)),
).parts;

// Nominal collision boxes in studs, with connector protrusions removed.
// Keep these independent of the remote mesh packs so CI can check the rig offline.
const envelopes = {};
function parts(ids, width, height, depth, bottom = -height, back = -depth / 2) {
  for (const id of ids.split(' '))
    envelopes[id] = [-width / 2, bottom, back, width / 2, bottom + height, back + depth];
}
parts('3700 3004 11211', 2, 1.2, 1);
parts('3701 3010 30414', 4, 1.2, 1);
parts('3005 87087', 1, 1.2, 1);
parts('3622', 3, 1.2, 1);
parts('3009', 6, 1.2, 1);
parts('3003', 2, 1.2, 2);
parts('3002', 3, 1.2, 2);
parts('3001', 4, 1.2, 2);
parts('2456', 6, 1.2, 2);
parts('3007', 8, 1.2, 2);
parts('3006', 10, 1.2, 2);
parts('3024 3070b 98138', 1, 0.4, 1);
parts('2412b 3069b', 2, 0.4, 1);
parts('63864', 3, 0.4, 1);
parts('3710 2431', 4, 0.4, 1);
parts('3666', 6, 0.4, 1);
parts('3022 3068b 4150 4032', 2, 0.4, 2);
parts('3021', 3, 0.4, 2);
parts('3020 87079', 4, 0.4, 2);
parts('3795', 6, 0.4, 2);
parts('3034', 8, 0.4, 2);
parts('3031', 4, 0.4, 4);
parts('3032', 6, 0.4, 4);
parts('3035', 8, 0.4, 4);
parts('3030', 10, 0.4, 4);
parts('3958', 6, 0.4, 6);
parts('3036', 8, 0.4, 6);
parts('15068', 2, 0.8, 2, 0);
parts('11477', 1, 0.8, 2, 0);
parts('50950', 1, 1.2, 3);
parts('2486', 7.4, 2.4, 0.8);
parts('4176', 6, 2.4, 2, -2.4, -0.5);
parts('3029', 12, 0.4, 4);
parts('3033', 10, 0.4, 6);
parts('3403', 4, 1.2, 4);
parts('3680', 2, 0.4, 2);
parts('3665', 1, 1.2, 2, -1.2, -0.5);
parts('93273', 1, 0.8, 4, 0);
parts('61678', 1, 1.2, 4);
parts('3008', 8, 1.2, 1);
parts('4162', 8, 0.4, 1);
parts('3023', 2, 0.4, 1);
// Axis-aligned limits measured on the STL bodies, excluding mating studs.
envelopes['sf-kc-football'] = [-2.56, -2.9, -1.45, 0, 2.9, 1.45];
envelopes['sf-kc-glove-right'] = [-2, -2.88, -1.34, 1.81, 0, 1.34];
envelopes['sf-kc-glove-left'] = [-1.81, -2.88, -1.34, 2, 0, 1.34];
const core = StudForgeArticulation,
  model = StudForgeGridiron.build(),
  rig = core.resolve(model);
const owner = new Map();
for (const c of rig.controls) for (const i of c.joints[0].members) owner.set(i, c);
function vector(Matrix, v) {
  return [0, 3, 6].map((k) => Matrix[k] * v[0] + Matrix[k + 1] * v[1] + Matrix[k + 2] * v[2]);
}
function volume(b, i, control = owner.get(i)) {
  // Pins and turntable disks occupy matching sockets checked separately.
  if (['2780', '3679', '3404'].includes(b.partId)) return null;
  const [l, bottom, back, r, h, d] = envelopes[b.partId];
  const ext = vector(b.matrix, [(r - l) / 2, (h - bottom) / 2, (d - back) / 2]).map(Math.abs);
  const center = vector(b.matrix, [(l + r) / 2, (bottom + h) / 2, (back + d) / 2]).map(
    (n, j) => n + [b.x, b.y, b.z][j],
  );
  return { i, ext, center, c: control };
}
const home = model.bricks.map((b, i) => volume(b, i)).filter(Boolean);
// The upper arm turns around a different axis from the elbow. Rotate each
// box using the same child-to-parent order as the viewer, then use the
// separating axis test for 3D oriented boxes (six faces and nine edge pairs).
const axes = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const radius = (box, axis) =>
  box.ext[0] * Math.abs(dot(box.basis[0], axis)) +
  box.ext[1] * Math.abs(dot(box.basis[1], axis)) +
  box.ext[2] * Math.abs(dot(box.basis[2], axis));
function advance(v, angles) {
  let center = v.center,
    basis = axes;
  if (v.c)
    for (const c of [v.c, ...core.ancestors(rig, v.c)]) {
      const j = c.joints[0],
        degrees = (angles[c.id] || 0) * j.factor;
      if (!degrees) continue;
      center = core.rotatePoint(center, j.pivot, j.axis, degrees);
      basis = basis.map((a) => core.rotatePoint(a, [0, 0, 0], j.axis, degrees));
    }
  const box = { ...v, center, basis };
  box.half = axes.map((a) => radius(box, a));
  box.left = center[0] - box.half[0];
  box.right = center[0] + box.half[0];
  return box;
}
function intersects(a, b) {
  for (const i of [1, 2])
    if (Math.abs(a.center[i] - b.center[i]) >= a.half[i] + b.half[i] - 0.001) return false;
  if (a.basis === axes && b.basis === axes) return true;
  const delta = a.center.map((v, i) => v - b.center[i]);
  const separated = (n) => Math.abs(dot(delta, n)) >= radius(a, n) + radius(b, n) - 0.001;
  if (a.basis.some(separated) || b.basis.some(separated)) return false;
  for (const u of a.basis)
    for (const v of b.basis) {
      const n = cross(u, v);
      if (dot(n, n) > 1e-10 && separated(n)) return false;
    }
  return true;
}
function conflicts(angles) {
  const dynamic = Object.keys(angles).length > 0;
  const now = home.map((v) => advance(v, angles)).sort((a, b) => a.left - b.left),
    errors = [];
  for (const [i, a] of now.entries())
    for (let j = i + 1; j < now.length && now[j].left < a.right - 0.001; j++) {
      const b = now[j];
      if (dynamic && a.c === b.c) continue;
      if (intersects(a, b)) errors.push([a.i, b.i]);
    }
  return errors;
}
test('the catalog, independent sections, and guide account for every piece once', () => {
  const { bricks } = model;
  assert.equal(bricks.length, StudForgeGridiron.template.pieces);
  assert.equal(signature(StudForgeGridiron.build().bricks), signature(bricks));
  const plan = validateGuide(StudForgeGridiron.guide(model, signature), model.id, bricks);
  assert.equal(plan.modules.length, 6);
  assert.equal(plan.modules.at(-1).start, model.headStart);
  assert.equal(plan.steps.length, model.stages.length + 5);
  const order = plan.steps.flatMap((s) => inventory(plan, s));
  assert.deepEqual(
    order,
    bricks.map((_, i) => i),
  );
  assert.equal(frame(plan, plan.steps.length - 1).visible.length, bricks.length);
  for (const b of bricks) {
    assert.ok(b.baked && Object.hasOwn(catalog, b.partId));
    const [a, b1, c, d, e, f, g, h, i] = b.matrix;
    assert.equal(a * (e * i - h * f) - b1 * (d * i - g * f) + c * (d * h - g * e), 1);
  }
});
test('each flexion joint has a friction pin with one socket on each side', () => {
  const { rods } = connections(model.bricks);
  assert.equal(rods.length, 8);
  const bends = rig.controls.filter((c) => c.joints[0].axis[0] === 1);
  assert.equal(bends.length, 8);
  for (const c of bends) {
    const j = c.joints[0];
    const pin = rods.find((r) => r.origin.every((n, i) => Math.abs(n - j.pivot[i]) < 0.001));
    assert.equal(pin.id, '2780');
    assert.equal(pin.reach, 2);
    assert.deepEqual(pin.concerns, []);
    assert.deepEqual(pin.axis, j.axis);
    assert.deepEqual(
      pin.hits.map((h) => h.type),
      ['round', 'round'],
    );
    const sockets = pin.hits.map((h) => owner.get(h.i)?.id || null);
    assert.ok(sockets.includes(c.id) && sockets.includes(c.parent));
    assert.equal(owner.get(pin.i)?.id ?? null, c.parent);
    if (c.id.endsWith('Knee') || c.id.endsWith('Elbow')) {
      const [a, b] = pin.hits.map((h) => model.bricks[h.i].layer).sort((x, y) => x - y);
      const inserted = model.bricks[pin.i].layer;
      assert.ok(a < inserted && inserted < b);
    }
  }
});
test('each swivel has one fixed frame and an independently rotating disk at its pivot', () => {
  const turns = rig.controls.filter((c) => c.joints[0].axis[1] === 1);
  assert.deepEqual(
    turns.map((c) => c.id),
    ['waist', 'helmet', 'rightTwist', 'leftTwist'],
  );
  assert.equal(rig.controls.length, StudForgeGridiron.template.motionCount);
  for (const c of turns) {
    const j = c.joints[0];
    const [disk, frame] = c.id === 'waist' ? ['3404', '3403'] : ['3679', '3680'];
    for (const id of [disk, frame]) {
      const index = model.bricks.findIndex(
        (b) => b.partId === id && [b.x, b.y, b.z].every((v, k) => v === j.pivot[k]),
      );
      assert.ok(index >= 0);
      // Shoulder disks turn with the upper arm. Waist and neck disks
      // drive the stack above them on a base carried by the parent.
      const inverted = c.id.endsWith('Twist');
      assert.equal(owner.get(index)?.id ?? null, (id === disk) !== inverted ? c.id : c.parent);
    }
  }
});
test('elbows and knees follow their parent, including the drag pivot', () => {
  for (const c of rig.controls.filter((c) => c.parent)) {
    const joint = c.joints[0];
    const p = core.ancestors(rig, c)[0].joints[0];
    const global = core.globalJoint(rig, c, joint, { [c.parent]: 40, [c.id]: 10 });
    assert.deepEqual(global.pivot, core.rotatePoint(joint.pivot, p.pivot, p.axis, 40 * p.factor));
    if (c.id.endsWith('Elbow')) assert.notDeepEqual(global.axis, joint.axis);
    else if (c.id === 'helmet') assert.deepEqual(global.axis, joint.axis);
    else assert.notDeepEqual(global.pivot, joint.pivot);
  }
  const bad = structuredClone(model);
  bad.motion.controls[0].parent = bad.motion.controls[1].id;
  bad.motion.controls[1].parent = bad.motion.controls[0].id;
  assert.equal(core.resolve(bad), null);
  bad.motion.controls[1].parent = null;
  bad.motion.controls[0].parent = 'unknown';
  assert.equal(core.resolve(bad), null);
});
test('join the legs before the waist and keep the field fixed under the upper body', () => {
  const plan = StudForgeGridiron.guide(model, signature);
  const bearing = model.bricks.findIndex((b) => b.partId === '3403');
  const seat = plan.steps.findIndex((s) => s.add?.includes(bearing));
  assert.equal(plan.steps[seat].at, 0);
  const placed = new Set(frame(plan, seat - 1).visible);
  for (const m of plan.modules.slice(1, 3)) {
    assert.match(m.name, / leg$/);
    for (let i = m.start; i < m.end; i++) assert.ok(placed.has(i));
  }
  assert.ok(model.bricks.slice(0, model.bodyStart).every((_, i) => !owner.has(i)));
  assert.equal(owner.has(bearing), false);
  for (const side of ['right', 'left']) {
    const path = (id) => core.ancestors(rig, rig.controls.find((c) => c.id === id)).map((c) => c.id);
    assert.deepEqual(path(side + 'Knee'), [side + 'Hip']);
    assert.deepEqual(path(side + 'Elbow'), [side + 'Twist', side + 'Shoulder', 'waist']);
    assert.deepEqual(path('helmet'), ['waist']);
  }
});

test('each opening stance places the cleats and ball with the same rig under either head option', () => {
  assert.equal(rig.openingPose, 'Ready');
  assert.deepEqual(Object.keys(rig.poses), ['Ready', 'Throw', 'Catch', 'Run', 'Celebrate']);
  for (const [v, name] of [[1, 'Throw'], [3, 'Catch'], [5, 'Run']]) {
    for (const id of [v, v + 1]) {
      const m = StudForgeGridiron.fromVariant(id), profile = core.resolve(m);
      assert.equal(profile.openingPose, name);
      assert.deepEqual(profile.poses, rig.poses);
      const pose = profile.poses[name];
      const boxes = (joint, part) => profile.controls.find((c) => c.id === joint).joints[0].members
        .filter((i) => m.bricks[i].partId === part)
        .map((i) => advance(volume(m.bricks[i], i, rig.controls.find((c) => c.id === joint)), pose));
      const sole = (side) => {
        const cleats = boxes(side + 'Knee', '3024');
        assert.equal(cleats.length, 4);
        return Math.min(...cleats.map((v) => v.center[1] - v.half[1]));
      };
      assert.ok(sole('right') > -1 && sole('right') < 0);
      assert.ok(name === 'Run' ? sole('left') > 4 : Math.abs(sole('left')) < 1);
      const [ball] = boxes('rightElbow', 'sf-kc-football');
      const [glove] = boxes('leftElbow', 'sf-kc-glove-left');
      const [x, y, z] = ball.center;
      if (name === 'Throw') assert.ok(y > 51 && x < -10 && glove.center[2] > z + 12);
      if (name === 'Catch') {
        assert.ok(Math.abs(x) < 2 && y > 39 && z > 11);
        assert.ok(Math.hypot(...glove.center.map((v, i) => v - ball.center[i])) < 5.5);
        assert.ok(!intersects(glove, ball));
      }
      if (name === 'Run') assert.ok(x < -6 && y < 37 && glove.center[2] < 0);
      const guide = StudForgeGridiron.guide(m, signature);
      assert.ok(guide.steps.at(-1).help.includes(m.player.stance));
    }
  }
});

test('separate limbs clear the torso, each other, and the ball through the pose ranges', () => {
  assert.deepEqual(conflicts({}), []);
  for (const [name, pose] of Object.entries(rig.poses)) {
    for (const c of rig.controls) assert.equal(core.clamp(pose[c.id] || 0, c), pose[c.id] || 0);
    for (let k = 1; k <= 10; k++) {
      const partial = Object.fromEntries(Object.entries(pose).map(([id, v]) => [id, (k * v) / 10]));
      assert.deepEqual(conflicts(partial), [], name);
    }
  }
  for (const c of rig.controls) {
    const samples = new Set([c.min, c.max]);
    for (let i = c.min; i < c.max; i += 5) samples.add(i);
    for (const i of samples) assert.deepEqual(conflicts({ [c.id]: i }), [], c.label + ' ' + i);
  }
});

test('editable LDraw submodels reproduce the installed bricks, colors and transforms', () => {
  const source = readFileSync(
    new URL('../../public/studforge/designs/kc-gridiron.mpd', import.meta.url),
    'utf8',
  );
  const files = new Map();
  let file;
  for (const line of source.split(/\r?\n/)) {
    if (line.startsWith('0 FILE ')) {
      file = line.slice(7);
      files.set(file, []);
    }
    if (line.startsWith('1 ')) files.get(file).push(line.split(' '));
  }
  const colors = {
    RED: 4,
    GOLD: 297,
    GREEN: 288,
    YELLOW: 14,
    BLACK: 0,
    WHITE: 15,
    BROWN: 70,
    DARK_GREY: 72,
    DARK_RED: 320,
    TRANS_BLUE: 43,
  };
  assert.equal(new Set([...files.keys()].map((name) => name.toLowerCase())).size, files.size);
  const actual = [],
    visited = new Set();
  function visit(id, offset) {
    assert.ok(!visited.has(id));
    visited.add(id);
    for (const row of files.get(id)) {
      assert.equal(row.length, 15);
      const [x, y, z] = row.slice(2, 5).map((v, i) => Number(v) + offset[i]);
      const rotation = row.slice(5, 14).map(Number);
      if (row[14].endsWith('.ldr')) {
        assert.deepEqual(rotation, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
        visit(row[14], [x, y, z]);
      } else {
        // Same basis change as scripts/ldraw/omr-convert.mjs.
        const matrix = rotation.map((v, i) => ([1, 2, 3, 6].includes(i) ? -v : v));
        actual.push([row[14], row[1], x / 20, -y / 20, -z / 20, ...matrix].join());
      }
    }
  }
  visit('KC-Gridiron.ldr', [0, 0, 0]);
  assert.equal(visited.size, rig.controls.length + 3);
  const expected = model.bricks.map((b) =>
    [b.partId + '.dat', colors[b.color], b.x, b.y, b.z, ...b.matrix].join(),
  );
  assert.deepEqual(actual.sort(), expected.sort());
});

test('the resin head uses the same joint and mounting plate as the brick helmet', () => {
  const alt = StudForgeGridiron.build(true);
  assert.equal(alt.resin, true);
  assert.equal(alt.fitted, false);
  assert.deepEqual(core.resolve(alt).poses, rig.poses);
  const body = (m) =>
    m.bricks
      .slice(m.bodyStart, m.headStart)
      .filter(
        (b) =>
          b.layer < m.stages.findIndex((s) => s.includes('glove •')) &&
          !b.ink &&
          !(b.z === 2.8 && b.y >= 35.9 && b.y <= 40.9),
      );
  assert.deepEqual(body(alt), body(model));
  assert.equal(alt.bricks.length, alt.headStart + 1);
  const head = alt.bricks.at(-1);
  const neck = alt.bricks.find((b) => b.partId === '3020' && b.y === 44.8 && b.x === 0);
  assert.ok(neck);
  assert.equal(head.partId, 'sf-kc-resin');
  assert.equal(head.custom, true);
  assert.deepEqual([head.x, head.y, head.z], [neck.x, neck.y, neck.z]);
  assert.ok(Math.abs(model.bricks[model.headStart].y - 0.4 - neck.y) < 1e-6);
  const plan = validateGuide(StudForgeGridiron.guide(alt, signature), alt.id, alt.bricks);
  assert.notEqual(plan.revision, StudForgeGridiron.guide(model, signature).revision);
  assert.match(plan.steps.at(-1).title, /resin head/);
  assert.equal(frame(plan, plan.steps.length - 1).visible.length, alt.pieces);
});

test('thigh pads engage all four rows of side studs on the plate grid', () => {
  for (const side of [-1, 1]) {
    const x = 3 * side;
    const plate = model.bricks.find((b) => b.partId === '3035' && b.z === 2.4 && b.x === x);
    assert.ok(plate);
    const mounts = model.bricks.filter((b) => b.partId === '30414' && b.x === x && b.z === 1.5 && b.y < 24);
    assert.equal(mounts.length, 4);
    for (const mount of mounts) {
      // The row is 10 LDU below the brick top and the plate is 8 LDU thick.
      const row = mount.y * 20 - 10;
      assert.ok([-70, -50, -30, -10, 10, 30, 50, 70].includes(row - plate.y * 20));
      assert.equal(mount.z * 20 + 10, plate.z * 20 - 8);
      assert.deepEqual(vector(mount.matrix, [0, 0, 1]), vector(plate.matrix, [0, 1, 0]));
    }
  }
});

test('saved KC player variants preserve the rig and carry matching uniform and display graphics', () => {
  const digits = {
    1: ['.W.', 'WW.', '.W.', '.W.', 'WWW'],
    5: ['WWWW', 'W...', 'WWWW', '...W', 'WWWW'],
    8: ['WWW', 'W.W', 'WWW', 'W.W', 'WWW'],
    7: ['WWWW', '...W', '..W.', '.W..', '.W..'],
    9: ['WWWW', 'W..W', 'WWWW', '...W', 'WWWW'],
  };
  const sizes = { '3070b': 1, '3069b': 2, 63864: 3, 2431: 4 };
  const inPanel = (b) => b.z === 2.8 && b.y >= 35.9 && b.y <= 40.9;
  const body = (m) => m.bricks.slice(m.bodyStart, m.headStart).filter((b) => !inPanel(b) && !b.ink);
  const { fromVariant } = StudForgeGridiron;
  assert.deepEqual(fromVariant(0).bricks, model.bricks);
  const revisions = new Set();
  for (const [v, name, number, file] of [
    [1, 'Mahomes', 15, 'head'],
    [3, 'Kelce', 87, 'kelce'],
    [5, 'Walker', 9, 'walker'],
  ]) {
    const m = fromVariant(v),
      fitted = fromVariant(v + 1);
    assert.equal(m.player.name, name);
    assert.equal(m.player.number, number);
    assert.equal(m.player.file, file);
    const labels = m.bricks.filter((b) => b.ink);
    assert.equal(labels.length, 13);
    assert.deepEqual(
      labels.filter((b) => b.z > 10).map((b) => b.ink.label),
      ['KC', name.toUpperCase(), name.toUpperCase(), String(number)],
    );
    assert.equal(labels.filter((b) => b.ink.label === String(number)).length, 7);
    assert.equal(labels.filter((b) => b.ink.label === name.toUpperCase()).length, 4);
    assert.equal(new Set(labels.map((b) => b.geometryId)).size, 13);
    assert.ok(labels.every((b) => catalog[b.partId] && !b.custom));
    assert.ok(m.bricks.slice(0, m.bodyStart).every((b) => !b.custom));
    assert.ok(core.resolve(m).controls.every((c) => c.joints[0].members.every((i) => i >= m.bodyStart)));
    const hand = core.resolve(m).controls.find((c) => c.id === 'rightElbow').joints[0];
    assert.deepEqual(
      hand.members
        .map((i) => m.bricks[i])
        .filter((b) => b.custom)
        .map((b) => b.partId),
      ['sf-kc-glove-right', 'sf-kc-football'],
    );
    assert.ok(m.stages.includes('Tile the jersey number ' + number));
    assert.deepEqual(body(m), body(fromVariant(1)));
    assert.deepEqual(fitted.bricks.slice(0, -1), m.bricks);
    assert.equal(fitted.bricks.at(-1).partId, 'sf-kc-shell');
    for (const design of [m, fitted]) revisions.add(StudForgeGridiron.guide(design, signature).revision);
    const tiles = m.bricks.filter(inPanel);
    for (let row = 0; row < 5; row++) {
      const actual = tiles
        .filter((b) => b.y === 40.9 - row)
        .sort((a, b) => a.x - b.x)
        .map((b) => (b.color === 'WHITE' ? 'W' : '.').repeat(sizes[b.partId]))
        .join('');
      const expected = String(number)
        .split('')
        .map((d) => digits[d][row])
        .join('.');
      assert.equal(actual, expected.padStart((8 + expected.length) / 2, '.').padEnd(8, '.'));
    }
  }
  assert.equal(revisions.size, 6);
});

test('the interchangeable head and shell stay on the neck through all 12 controls', () => {
  for (const player of StudForgeGridiron.players)
    for (const fitted of [false, true]) {
      const m = StudForgeGridiron.build(player.id, fitted),
        motion = core.resolve(m);
      assert.deepEqual(
        motion.controls.map((c) => c.id),
        rig.controls.map((c) => c.id),
      );
      const neck = motion.controls.find((c) => c.id === 'helmet').joints[0];
      const attached = neck.members.map((i) => m.bricks[i].partId);
      assert.deepEqual(attached, ['3679', '3022', '3020', player.part, ...(fitted ? ['sf-kc-shell'] : [])]);
      assert.deepEqual(
        m.bricks.filter((b) => b.custom).map((b) => b.partId),
        ['sf-kc-glove-right', 'sf-kc-football', 'sf-kc-glove-left', ...attached.slice(3)],
      );
      assert.equal(neck.pivot[1], 44);
      assert.ok(m.bricks.slice(m.headStart).every((b) => b.x === 0 && b.z === 0 && b.y === 44.8));
      const plan = validateGuide(StudForgeGridiron.guide(m, signature), m.id, m.bricks);
      assert.equal(plan.steps.length, m.stages.length + (fitted ? 6 : 5));
      assert.deepEqual(
        plan.steps.flatMap((s) => inventory(plan, s)),
        m.bricks.map((_, i) => i),
      );
      assert.equal(frame(plan, plan.steps.length - 1).visible.length, m.pieces);
      if (fitted) assert.match(plan.steps.at(-1).help, /square key/);
    }
});

test('the printable solids have paired edges, a recessed stud and a matching key', () => {
  function points(file) {
    const data = readFileSync(new URL('../../public/studforge/designs/kc-' + file + '.stl', import.meta.url));
    const n = data.readUInt32LE(80),
      vertices = [],
      edges = new Set();
    assert.equal(data.length, 84 + 50 * n);
    if (file === 'shell') assert.match(data.toString('ascii', 0, 80), /mask=[1-9]/);
    for (let i = 0; i < n; i++) {
      const corners = [0, 1, 2].map((j) =>
        [0, 1, 2].map((k) => data.readFloatLE(96 + 50 * i + 12 * j + 4 * k)),
      );
      for (const [j, a] of corners.entries()) {
        const b = corners[(j + 1) % 3];
        const from = a.join(),
          to = b.join();
        assert.ok(a.every(Number.isFinite) && from !== to);
        if (!edges.delete(to + '>' + from)) edges.add(from + '>' + to);
        vertices.push(a);
      }
    }
    assert.equal(edges.size, 0);
    return vertices;
  }
  const shell = points('shell');
  points('fit');
  points('football');
  points('glove-right');
  points('glove-left');
  const matches = (v, x, y, z) =>
    v.some(([a, b, c]) => Math.abs(a - x) < 0.01 && Math.abs(b - y) < 0.01 && Math.abs(c - z) < 0.01);
  for (const player of StudForgeGridiron.players) {
    const head = points(player.file);
    // Millimeters. The cylindrical stud ends 0.96 mm below the square rim.
    assert.ok(matches(head, 2.4, 0, 8.99 * 8));
    // A slicer may simplify the segment at the tangent to the corner.
    const innerWall = head.filter(([x, y, z]) => Math.abs(z - 9.11 * 8) < 0.01 && Math.abs(y) < 3.5 && x > 0);
    assert.ok(Math.abs(Math.min(...innerWall.map(([x]) => x)) - 4.48) < 0.02);
  }
  assert.ok(matches(shell, 4.24, 3.28, (8.79 - 0.935) * 8));
  assert.ok(matches(shell, 2.48, 0, (8.79 + 0.24 - 0.935) * 8));
});

test('printed gloves and ball clear the wrist, field and other limbs in all display poses', () => {
  const m = StudForgeGridiron.fromVariant(2);
  const volumes = [],
    moving = new Map();
  for (const c of m.motion.controls) {
    const control = rig.controls.find((standard) => standard.id === c.id);
    for (const i of c.joints[0].members) moving.set(i, control);
  }
  for (const [i, b] of m.bricks.slice(0, m.headStart).entries()) {
    const control = moving.get(i) ?? null;
    const box = volume(b, i, control);
    if (box) volumes.push(box);
  }
  const poses = [{}, ...Object.values(rig.poses)];
  for (const pose of poses)
    for (let step = 1; step <= 10; step++) {
      const angles = Object.fromEntries(Object.entries(pose).map(([id, v]) => [id, (v * step) / 10]));
      const boxes = volumes.map((box) => advance(box, angles));
      for (const a of boxes.filter((box) => m.bricks[box.i].custom)) {
        for (const b of boxes) {
          if (a.i === b.i || a.right <= b.left || b.right <= a.left) continue;
          assert.ok(!intersects(a, b), 'overlap ' + a.i + ' ' + b.i + ' ' + JSON.stringify(angles));
        }
      }
    }
});

test('the taller fitted shell clears the shoulder pads, ball and arms through the presets', () => {
  const c = rig.controls.find((c) => c.id === 'helmet');
  // Conservative swept bounds. The mask and ear tabs sit lower than the dome.
  const shell = [
    { center: [0, 50.8, 0], ext: [4.96, 4.1, 4.35], c },
    { center: [0, 47.2, 3.15], ext: [4.84, 1.47, 1.93], c },
    { center: [0, 46, 0], ext: [2.9, 1.2, 2.3], c },
  ];
  for (const pose of Object.values(rig.poses)) {
    for (let k = 0; k <= 10; k++) {
      const partial = Object.fromEntries(Object.entries(pose).map(([id, v]) => [id, (v * k) / 10]));
      const guards = shell.map((v) => advance(v, partial));
      for (const v of home.filter((v) => v.c && v.c !== c && v.center[1] > 19)) {
        const b = advance(v, partial);
        for (const guard of guards)
          if (guard.left < b.right && b.left < guard.right)
            assert.equal(
              intersects(guard, b),
              false,
              'part ' + v.i + ' ' + v.c.id + ' at ' + JSON.stringify(partial),
            );
      }
    }
  }
});
