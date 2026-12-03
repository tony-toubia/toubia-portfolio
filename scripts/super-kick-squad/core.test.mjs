import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FIELD,
  PLAYERS,
  TEAMS,
  DEFAULT_SQUAD,
  FREE_KICK_LEVELS,
  TOTAL_KICKS,
  getPlayer,
  validateSquad,
  makeView,
  project,
  unprojectToGoal,
  applyAimAssist,
  swipeToShot,
  makeShot,
  ballPos,
  classifyArrival,
  keeperCanSave,
  goalPoints,
  starRating,
  rushWave,
} from '../../public/super-kick-squad/core.mjs';

const view = makeView(390, 844, 0, 14);
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('roster: six players, unique supers, four teams', () => {
  assert.equal(PLAYERS.length, 6);
  assert.equal(new Set(PLAYERS.map((p) => p.superId)).size, 6);
  assert.equal(TEAMS.length, 4);
  for (const p of PLAYERS) {
    for (const k of ['power', 'curve', 'aim']) assert.ok(p.stats[k] >= 1 && p.stats[k] <= 5);
  }
});

test('validateSquad always gives three distinct known players', () => {
  assert.deepEqual(validateSquad(null), DEFAULT_SQUAD);
  assert.deepEqual(validateSquad(['nova', 'nova', 'bogus']), ['nova', 'blaze', 'sparky']);
  assert.deepEqual(validateSquad(['frosty', 'boomer', 'nova', 'blaze']), ['frosty', 'boomer', 'nova']);
});

test('project and unprojectToGoal round-trip on the goal plane', () => {
  for (const camX of [0, -3.5, 4]) {
    const v = makeView(390, 844, camX, 16);
    const p = project(v, 2.5, 16, 1.9);
    const back = unprojectToGoal(v, p.sx, p.sy);
    near(back.x, 2.5);
    near(back.z, 1.9);
  }
});

test('the ball starts centred on screen wherever the kick is taken from', () => {
  const v = makeView(390, 844, -4, 15);
  near(project(v, -4, 0, 0).sx, 195);
});

test('a tap on the goal shoots at that spot', () => {
  const spot = project(view, 2, 14, 1.5);
  const shot = swipeToShot({ points: [{ x: spot.sx, y: spot.sy, t: 0 }], view, ballX: 0, player: getPlayer('nova') });
  near(shot.tx, 2);
  near(shot.tz, 1.5);
  assert.equal(shot.bend, 0);
});

test('a swipe that ends in the goal shoots where the finger stopped', () => {
  const ball = project(view, 0, 0, FIELD.BALL_R);
  const end = project(view, -3, 14, 2);
  const shot = swipeToShot({
    points: [{ x: ball.sx, y: ball.sy, t: 0 }, { x: end.sx, y: end.sy, t: 200 }],
    view, ballX: 0, player: getPlayer('blaze'),
  });
  near(shot.tx, -3);
  near(shot.tz, 2);
});

test('a short straight-up flick goes down the middle; faster flies higher', () => {
  const ball = project(view, 0, 0, FIELD.BALL_R);
  const flick = (ms) => swipeToShot({
    points: [{ x: ball.sx, y: ball.sy, t: 0 }, { x: ball.sx, y: ball.sy - 90, t: ms }],
    view, ballX: 0, player: getPlayer('blaze'),
  });
  const slow = flick(300);
  const fast = flick(70);
  near(slow.tx, 0);
  assert.ok(fast.tz > slow.tz);
  assert.ok(fast.speed > slow.speed);
});

test('downward drags are not shots; curved swipes bend toward the bulge', () => {
  const player = getPlayer('ziggy');
  assert.equal(swipeToShot({ points: [{ x: 200, y: 500, t: 0 }, { x: 200, y: 600, t: 100 }], view, ballX: 0, player }), null);
  const curved = swipeToShot({
    points: [{ x: 195, y: 560, t: 0 }, { x: 250, y: 450, t: 80 }, { x: 195, y: 340, t: 160 }],
    view, ballX: 0, player,
  });
  assert.ok(curved.bend > 1);
});

test('aim assist pulls wild shots toward the frame but never past it', () => {
  const a = applyAimAssist(9, 6, 5);
  assert.ok(a.tx < 9 && a.tx > FIELD.GOAL_HALF - 0.45);
  assert.ok(a.tz < 6);
  assert.deepEqual(applyAimAssist(1, 1, 5), { tx: 1, tz: 1 });
});

test('ball path starts at the spot and ends on target', () => {
  const shot = makeShot(-2, { tx: 3, tz: 2, bend: 2, speed: 22 }, 15);
  const a = ballPos(shot, 0);
  const b = ballPos(shot, 1);
  near(a.x, -2); near(a.y, 0); near(a.z, FIELD.BALL_R);
  near(b.x, 3); near(b.y, 15); near(b.z, 2);
  assert.ok(ballPos(shot, 0.5).x > 0.5 + 1.9, 'bend bows the path out');
});

test('arrival classification and goalie reach', () => {
  assert.equal(classifyArrival(0, 1), 'goal');
  assert.equal(classifyArrival(4, 1), 'post');
  assert.equal(classifyArrival(0, 3), 'bar');
  assert.equal(classifyArrival(5, 1), 'wide');
  assert.equal(classifyArrival(0, 4), 'over');
  assert.equal(keeperCanSave(0, 0.2, 1), true);
  assert.equal(keeperCanSave(0, 0.8, 2.4), false);
  assert.equal(keeperCanSave(0, 2, 0.5), false);
  assert.equal(keeperCanSave(0, 0.8, 1, true), false);
});

test('scoring and stars', () => {
  assert.equal(goalPoints({ streak: 1 }), 100);
  assert.equal(goalPoints({ streak: 9 }), 500);
  assert.equal(goalPoints({ streak: 2, targetHit: true, topBins: true }), 400);
  assert.equal(goalPoints({ streak: 1, superId: 'meteor' }), 300);
  assert.equal(starRating('freekick', 0), 0);
  assert.equal(starRating('rush', 10000), 3);
});

test('levels are well formed', () => {
  assert.equal(FREE_KICK_LEVELS.length, TOTAL_KICKS);
  const levels = [...FREE_KICK_LEVELS, ...Array.from({ length: 30 }, (_, n) => rushWave(n))];
  for (const l of levels) {
    assert.ok(l.dist >= 11 && l.dist <= 21);
    assert.ok(Math.abs(l.x) <= 4.5);
    assert.ok(l.keeper.speed > 0 && l.keeper.react > 0);
    for (const b of l.blockers) assert.ok(b.y > 3 && b.y < l.dist - 1);
  }
  assert.deepEqual(rushWave(0).blockers, []);
});
