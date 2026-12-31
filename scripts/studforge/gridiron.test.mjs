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
const core = StudForgeArticulation,
  model = StudForgeGridiron.build(),
  rig = core.resolve(model);
const owner = new Map();
for (const c of rig.controls) for (const i of c.joints[0].members) owner.set(i, c);
function vector(Matrix, v) {
  return [0, 3, 6].map((k) => Matrix[k] * v[0] + Matrix[k + 1] * v[1] + Matrix[k + 2] * v[2]);
}
function volume(b, i) {
  if (b.partId === '2780') return null;
  const [l, bottom, back, r, h, d] = envelopes[b.partId];
  const ext = vector(b.matrix, [(r - l) / 2, (h - bottom) / 2, (d - back) / 2]).map(Math.abs);
  const center = vector(b.matrix, [(l + r) / 2, (bottom + h) / 2, (back + d) / 2]).map(
    (n, j) => n + [b.x, b.y, b.z][j],
  );
  return { i, ext, center, c: owner.get(i) };
}
const home = model.bricks.map(volume).filter(Boolean);
function advance(v, angles) {
  let center = v.center,
    angle = 0;
  if (v.c)
    for (const c of [v.c, ...core.ancestors(rig, v.c)]) {
      const j = c.joints[0],
        degrees = (angles[c.id] || 0) * j.factor;
      center = core.rotatePoint(center, j.pivot, j.axis, degrees);
      angle += (degrees * Math.PI) / 180;
    }
  return { ...v, center, angle };
}
function intersects(a, b) {
  const [x, y, z] = a.center,
    [u, v, w] = b.center;
  if (Math.abs(x - u) >= a.ext[0] + b.ext[0] - 0.001) return false;
  const delta = a.angle - b.angle,
    c = Math.abs(Math.cos(delta)),
    s = Math.abs(Math.sin(delta));
  for (const [p, q] of [
    [a, b],
    [b, a],
  ]) {
    const cos = Math.cos(p.angle),
      sin = Math.sin(p.angle);
    if (
      Math.abs((y - v) * cos + (z - w) * sin) >= p.ext[1] + c * q.ext[1] + s * q.ext[2] - 0.001 ||
      Math.abs((z - w) * cos - (y - v) * sin) >= p.ext[2] + c * q.ext[2] + s * q.ext[1] - 0.001
    )
      return false;
  }
  return true;
}
function conflicts(angles) {
  const dynamic = Object.keys(angles).length > 0;
  const now = home.map((v) => advance(v, angles)),
    errors = [];
  for (const [i, a] of now.entries())
    for (let j = 0; j < i; j++) {
      const b = now[j];
      if (dynamic && a.c === b.c) continue;
      if (intersects(a, b)) errors.push([b.i, a.i]);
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
test('every joint passes through a real friction pin with one socket on each side', () => {
  const { rods } = connections(model.bricks);
  assert.equal(rods.length, 8);
  assert.equal(rig.controls.length, 8);
  for (const c of rig.controls) {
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
    if (c.parent) {
      const [a, b] = pin.hits.map((h) => model.bricks[h.i].layer).sort((x, y) => x - y);
      const inserted = model.bricks[pin.i].layer;
      assert.ok(a < inserted && inserted < b);
      assert.equal(owner.get(pin.i).id, c.parent);
    }
  }
});
test('elbows and knees follow their parent, including the drag pivot', () => {
  for (const c of rig.controls.filter((c) => c.parent)) {
    const joint = c.joints[0];
    const p = core.ancestors(rig, c)[0].joints[0];
    const global = core.globalJoint(rig, c, joint, { [c.parent]: 40, [c.id]: 10 });
    assert.deepEqual(global.pivot, core.rotatePoint(joint.pivot, p.pivot, p.axis, 40 * p.factor));
    assert.notDeepEqual(global.pivot, joint.pivot);
  }
  const bad = structuredClone(model);
  bad.motion.controls[0].parent = bad.motion.controls[1].id;
  assert.equal(core.resolve(bad), null);
  bad.motion.controls[0].parent = 'unknown';
  assert.equal(core.resolve(bad), null);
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
    YELLOW: 14,
    BLACK: 0,
    WHITE: 15,
    BROWN: 70,
    DARK_GREY: 72,
    DARK_RED: 320,
    TRANS_BLUE: 43,
  };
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
  assert.equal(visited.size, rig.controls.length + 2);
  const expected = model.bricks.map((b) =>
    [b.partId + '.dat', colors[b.color], b.x, b.y, b.z, ...b.matrix].join(),
  );
  assert.deepEqual(actual.sort(), expected.sort());
});

test('the static display uses one custom head on the same socket and shares the helmet kit body', () => {
  const alt = StudForgeGridiron.build(true);
  assert.equal(core.resolve(alt), null);
  assert.ok(alt.displayOnly && !model.displayOnly);
  const body = (m) =>
    m.bricks.slice(0, m.headStart).filter((b) => !(b.z === 2.8 && b.y >= 24.7 && b.y <= 29.7));
  assert.deepEqual(body(alt), body(model));
  assert.equal(alt.bricks.length, alt.headStart + 1);
  const head = alt.bricks.at(-1);
  const neck = alt.bricks.find((b) => b.partId === '3001' && b.y === 34 && b.x === 0);
  assert.ok(neck);
  assert.equal(head.partId, 'sf-kc-resin');
  assert.equal(head.custom, true);
  assert.deepEqual([head.x, head.y, head.z], [neck.x, neck.y, neck.z]);
  assert.equal(model.bricks[model.headStart].y - 0.4, neck.y);
  const plan = validateGuide(StudForgeGridiron.guide(alt, signature), alt.id, alt.bricks);
  assert.notEqual(plan.revision, StudForgeGridiron.guide(model, signature).revision);
  assert.match(plan.steps.at(-1).title, /resin head/);
  assert.equal(frame(plan, plan.steps.length - 1).visible.length, alt.pieces);
});

test('thigh pads engage both rows of side studs on the plate grid', () => {
  for (const side of [-1, 1]) {
    const x = 3 * side;
    const plate = model.bricks.find((b) => b.partId === '3031' && b.z === 2.4 && b.x === x);
    assert.ok(plate);
    const mounts = model.bricks.filter((b) => b.partId === '30414' && b.x === x && b.z === 1.5 && b.y < 20);
    assert.equal(mounts.length, 2);
    for (const mount of mounts) {
      // The row is 10 LDU below the brick top and the plate is 8 LDU thick.
      const row = mount.y * 20 - 10;
      assert.ok([-30, -10, 10, 30].includes(row - plate.y * 20));
      assert.equal(mount.z * 20 + 10, plate.z * 20 - 8);
      assert.deepEqual(vector(mount.matrix, [0, 0, 1]), vector(plate.matrix, [0, 1, 0]));
    }
  }
});
