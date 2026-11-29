import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PITCH,
  PLAYERS,
  TEAM_PRESETS,
  DEFAULT_SQUAD,
  getPlayerById,
  validateSquad,
  computeShotVelocity,
  checkGoalScored,
  stepBallPhysics,
  computeSuperChargeGain,
  computeStarRating,
} from '../../public/super-kick-squad/core.mjs';

test('roster has 6 distinct players with unique super shots', () => {
  assert.equal(PLAYERS.length, 6);
  const superIds = new Set(PLAYERS.map((p) => p.superId));
  assert.equal(superIds.size, 6);
  assert.ok(TEAM_PRESETS.length >= 4);
});

test('validateSquad enforces 3 unique valid players and fills defaults', () => {
  assert.deepEqual(validateSquad(['frosty', 'nova', 'boomer']), ['frosty', 'nova', 'boomer']);
  assert.deepEqual(validateSquad(['frosty', 'frosty', 'invalid']), ['frosty', 'blaze', 'sparky']);
  assert.deepEqual(validateSquad([]), DEFAULT_SQUAD);
});

test('computeShotVelocity boosts Meteor Cannon speed over normal shot', () => {
  const blaze = getPlayerById('blaze');
  const normal = computeShotVelocity({
    fromX: 300,
    fromY: 460,
    targetX: 300,
    targetY: PITCH.GOAL_Y,
    power: 0.9,
    curve: 0,
    player: blaze,
    isSuper: false,
  });
  const superShot = computeShotVelocity({
    fromX: 300,
    fromY: 460,
    targetX: 300,
    targetY: PITCH.GOAL_Y,
    power: 0.9,
    curve: 0,
    player: blaze,
    isSuper: true,
  });
  assert.ok(superShot.speed > normal.speed * 1.25);
  assert.ok(superShot.vy < 0);
});

test('stepBallPhysics steers Nova Starburst Homing away from goalkeeper', () => {
  const ball = {
    x: 300,
    y: 420,
    z: 10,
    vx: 0,
    vy: -620,
    vz: 120,
    spin: 0,
    rot: 0,
    radius: PITCH.BALL_RADIUS,
    superId: 'homing',
  };
  // Keeper is standing on the right side, so homing ball should steer left (negative vx)
  for (let i = 0; i < 15; i++) {
    stepBallPhysics(ball, 0.016, { keeperX: PITCH.GOAL_RIGHT - 20 });
  }
  assert.ok(ball.vx < -40, `Expected homing ball to curve left away from keeper, got vx=${ball.vx}`);
});

test('checkGoalScored detects valid goals and rejects wide or too-high shots', () => {
  assert.equal(
    checkGoalScored({ x: 300, y: PITCH.GOAL_Y - 12, z: 20, radius: PITCH.BALL_RADIUS }),
    true
  );
  assert.equal(
    checkGoalScored({ x: PITCH.GOAL_LEFT - 20, y: PITCH.GOAL_Y - 12, z: 20, radius: PITCH.BALL_RADIUS }),
    false
  );
  assert.equal(
    checkGoalScored({ x: 300, y: PITCH.GOAL_Y - 12, z: PITCH.GOAL_CROSSBAR_Z + 40, radius: PITCH.BALL_RADIUS }),
    false
  );
});

test('Sparky passive charges super meter faster and star rating scales with goals', () => {
  const sparky = getPlayerById('sparky');
  const blaze = getPlayerById('blaze');
  assert.ok(computeSuperChargeGain('shot', sparky) > computeSuperChargeGain('shot', blaze));
  assert.equal(computeStarRating('blitz', 9, 1800), 3);
  assert.equal(computeStarRating('blitz', 5, 900), 2);
  assert.equal(computeStarRating('freekick', 8, 1500), 3);
});
