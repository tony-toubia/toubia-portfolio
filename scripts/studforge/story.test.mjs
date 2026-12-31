import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storyProgress } from '../../src/app/studforge/scroll.js';
import { cameraMount } from '../../src/app/studforge/prints.js';
import { Matrix4, Euler, Vector3, Box3 } from '../../public/studforge/vendor/three.module.js';
import { createJourney } from '../../src/app/studforge/journey.js';
import {
  blue,
  citadel,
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

test('the featured blue brick follows a continuous, reversible path from the bin through the entire story', () => {
  const capture = captureJourney();
  const key = [...capture(5).keys()].find((p) => p.c === blue && p.w === 4 && p.d === 2);
  assert.ok(key);
  const samples = [];
  for (let tick = 64; tick <= 16 * 16; tick++) {
    const position = tick / 16;
    const m = capture(position).get(key);
    assert.ok(m && Math.hypot(...m.slice(0, 3)) > 0.1, 'visible at ' + position);
    samples.push([position, m]);
  }
  for (const [position, m] of samples.reverse()) assert.deepEqual(capture(position).get(key), m);
  for (let chapter = 5; chapter < 16; chapter++) {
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
  assert.equal(fort.size, citadel().length + 1);
  for (const p of [8.25, 8.5, 8.75, 9]) {
    const guide = capture(p);
    assert.equal(guide.size, fort.size);
    for (const piece of fort.keys()) assert.ok(guide.has(piece));
  }
  const complete = capture(13);
  assert.equal(complete.size, kits[0].length);
  assert.ok([...capture(10).keys()].some((p) => p.shape === 'missing'));
  assert.ok(![...complete.keys()].some((p) => p.shape === 'missing'));
  const city = capture(16);
  assert.equal(city.size, complete.size + town().length + kits[4].length);
  for (const piece of complete.keys()) assert.ok(city.has(piece));
});

test('both printed adapters line up with the four center studs on the same blue brick', () => {
  const capture = captureJourney();
  const blueBrick = [...capture(13).keys()].find(
    (p) => p.c === blue && p.w === 4 && p.d === 2 && p.h === 1.14,
  );
  for (const frame of [14, 15]) {
    const poses = capture(frame);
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
  }
});


test('the explorer reassembles all the car parts and reveals castle layers in order', () => {
  const capture = captureJourney();
  const demo = {frame:6,yaw:0,pitch:0,explode:0};
  const car = capture(6,demo);
  assert.equal(car.size,kits[0].length);
  const rotated = capture(6,{...demo,yaw:1.1});
  const mid = capture(6,{...demo,explode:.5});
  const loose = capture(6,{...demo,explode:1});
  assert.equal(loose.size,capture(6).size);
  for(const [piece,m] of car){
    assert.ok(rotated.has(piece) && loose.has(piece));
    assert.notDeepEqual(rotated.get(piece),m);
    for(const i of [12,13,14])
      assert.ok(Math.abs((loose.get(piece)[i]+m[i])/2-mid.get(piece)[i])<1e-6);
  }
  assert.deepEqual(capture(7,demo),capture(7));
  const original = capture(8);
  const redRoof = capture(8,{...demo,frame:8,roof:1});
  assert.equal(original.size,redRoof.size);
  assert.ok([...redRoof.keys()].filter(p=>!original.has(p)&&p.c===0xe92314).length>5);
  assert.deepEqual(capture(8),original);
  let seen=new Map();
  for(let step=1;step<=14;step++){
    const stage=capture(9,{...demo,frame:9,step});
    assert.ok(stage.size>seen.size);
    for(const piece of seen.keys())assert.ok(stage.has(piece));
    seen=stage;
  }
  assert.equal(seen.size,capture(9).size);
});

test('chapter easing is reversible and only settles near a chapter',()=>{
  for(const settled of [false,true]){
    let last=0;
    for(let i=0;i<=1600;i++){
      const raw=i/100, value=storyProgress(raw,settled);
      assert.ok(Number.isFinite(value)&&value>=last&&value-last<.04);
      assert.ok(Math.abs(16-value-storyProgress(16-raw,settled))<1e-8);
      last=value;
    }
    assert.equal(storyProgress(6.5,settled),6.5);
  }
  assert.equal(storyProgress(6.15,true),6);
  assert.ok(storyProgress(6.15,false)>6);
  assert.equal(storyProgress(6.39,true),storyProgress(6.39,false));
});

test('the HERO13 camera envelope uses millimeters at the same pitch as the brick',()=>{
  const envelope=new Box3();
  for(const part of cameraMount().filter(p=>p.solid)){
    const {x,y,z,w,h,d,rot}=part;
    const transform=new Matrix4().makeRotationFromEuler(new Euler(...rot)).setPosition(x,y,z);
    const half=new Vector3(w,h,d).multiplyScalar(.5);
    envelope.union(new Box3(half.clone().negate(),half).applyMatrix4(transform));
  }
  const mm=envelope.getSize(new Vector3()).multiplyScalar(8).toArray();
  assert.deepEqual(mm.map(x=>Number(x.toFixed(1))),[71.8,50.8,33.6]);
});
