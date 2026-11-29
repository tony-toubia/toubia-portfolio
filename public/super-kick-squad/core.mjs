// Super Kick Squad — Core game data, squad definitions, and pure physics helpers.

export const PITCH = {
  W: 600,
  H: 820,
  FIELD_LEFT: 36,
  FIELD_RIGHT: 564,
  FIELD_TOP: 128,
  FIELD_BOTTOM: 774,
  GOAL_Y: 128,
  GOAL_TOP_Y: 64,
  GOAL_LEFT: 178,
  GOAL_RIGHT: 422,
  GOAL_W: 244,
  GOAL_CROSSBAR_Z: 92,
  PENALTY_LEFT: 112,
  PENALTY_RIGHT: 488,
  PENALTY_BOTTOM: 336,
  BALL_RADIUS: 14,
  PLAYER_RADIUS: 22,
};

export const TEAM_PRESETS = [
  {
    id: 'lions',
    name: 'Lightning Lions',
    emoji: '🦁',
    primary: '#f59e0b',
    secondary: '#fef08a',
    shorts: '#1e293b',
    trim: '#ffffff',
  },
  {
    id: 'sharks',
    name: 'Cosmic Sharks',
    emoji: '🦈',
    primary: '#0ea5e9',
    secondary: '#67e8f9',
    shorts: '#0f172a',
    trim: '#ffffff',
  },
  {
    id: 'tigers',
    name: 'Turbo Tigers',
    emoji: '🐯',
    primary: '#ef4444',
    secondary: '#fdba74',
    shorts: '#1c1917',
    trim: '#fde047',
  },
  {
    id: 'rockets',
    name: 'Rainbow Rockets',
    emoji: '🚀',
    primary: '#8b5cf6',
    secondary: '#f472b6',
    shorts: '#1e1b4b',
    trim: '#38bdf8',
  },
];

export const PLAYERS = [
  {
    id: 'blaze',
    name: 'Blaze',
    number: 9,
    role: 'Fire Striker',
    emoji: '🔥',
    skin: '#f4c29f',
    hair: '#dc2626',
    hairStyle: 'spiky',
    accessory: 'headband',
    accentColor: '#f97316',
    stats: { speed: 4, power: 5, curve: 3 },
    passiveName: 'Rocket Boots',
    passiveDesc: 'Extra shot power & fast burst',
    superId: 'meteor',
    superName: 'Meteor Cannon',
    superEmoji: '🔥',
    superColor: '#ff5722',
    superDesc: 'Blazing fireball that blasts straight through blockers!',
  },
  {
    id: 'sparky',
    name: 'Sparky',
    number: 7,
    role: 'Speedster',
    emoji: '⚡',
    skin: '#8d5524',
    hair: '#facc15',
    hairStyle: 'mohawk',
    accessory: 'goggles',
    accentColor: '#eab308',
    stats: { speed: 5, power: 3, curve: 4 },
    passiveName: 'Turbo Dribble',
    passiveDesc: 'Fastest runner & quick super charge',
    superId: 'triple',
    superName: 'Triple Split',
    superEmoji: '⚡',
    superColor: '#facc15',
    superDesc: 'Splits into 3 electric soccer balls at once!',
  },
  {
    id: 'ziggy',
    name: 'Ziggy',
    number: 10,
    role: 'Curve Wizard',
    emoji: '🌀',
    skin: '#e0ac69',
    hair: '#06b6d4',
    hairStyle: 'curly',
    accessory: 'visor',
    accentColor: '#06b6d4',
    stats: { speed: 4, power: 3, curve: 5 },
    passiveName: 'Banana Bend',
    passiveDesc: 'Super curvable shots around the wall',
    superId: 'tornado',
    superName: 'Tornado Curve',
    superEmoji: '🌀',
    superColor: '#22d3ee',
    superDesc: 'Wild spinning cyclone that bends into the corner!',
  },
  {
    id: 'boomer',
    name: 'Boomer',
    number: 4,
    role: 'Power Tank',
    emoji: '💥',
    skin: '#c68642',
    hair: '#7c3aed',
    hairStyle: 'afro',
    accessory: 'wristbands',
    accentColor: '#a855f7',
    stats: { speed: 3, power: 5, curve: 2 },
    passiveName: 'Big Bounce',
    passiveDesc: 'Shrugs off tackles & booms rebounds',
    superId: 'giant',
    superName: 'Mega Giant Ball',
    superEmoji: '💥',
    superColor: '#c084fc',
    superDesc: 'Turns the ball GIANT and bowls over everyone!',
  },
  {
    id: 'nova',
    name: 'Nova',
    number: 11,
    role: 'Star Jumper',
    emoji: '🌟',
    skin: '#ffdbac',
    hair: '#ec4899',
    hairStyle: 'ponytail',
    accessory: 'starband',
    accentColor: '#ec4899',
    stats: { speed: 4, power: 4, curve: 4 },
    passiveName: 'Magnet Touch',
    passiveDesc: 'Wide ball pickup & smart aiming',
    superId: 'homing',
    superName: 'Starburst Homing',
    superEmoji: '🌟',
    superColor: '#f472b6',
    superDesc: 'Rainbow star-ball that steers away from the goalie!',
  },
  {
    id: 'frosty',
    name: 'Frosty',
    number: 2,
    role: 'Chill Trickster',
    emoji: '❄️',
    skin: '#f1c27d',
    hair: '#38bdf8',
    hairStyle: 'swept',
    accessory: 'beanie',
    accentColor: '#38bdf8',
    stats: { speed: 4, power: 4, curve: 4 },
    passiveName: 'Ice Control',
    passiveDesc: 'Crisp dribble & chills defenders on pass',
    superId: 'freeze',
    superName: 'Freeze Ray Shot',
    superEmoji: '❄️',
    superColor: '#38bdf8',
    superDesc: 'Freezes the goalie & defenders in ice cubes!',
  },
];

export const DEFAULT_SQUAD = ['blaze', 'sparky', 'ziggy'];

export const GAME_MODES = {
  blitz: {
    id: 'blitz',
    name: 'Half-Field Blitz',
    emoji: '⚽',
    durationSec: 60,
    tagline: 'Dribble, pass, smash rebounds & fire Super Shots!',
  },
  freekick: {
    id: 'freekick',
    name: 'Free Kick Frenzy',
    emoji: '🎯',
    totalShots: 10,
    tagline: 'Swipe to bend it past the wall & hit bonus targets!',
  },
};

export const FREE_KICK_SPOTS = [
  { x: 300, y: 470, wallCount: 0, label: 'Center Spot' },
  { x: 210, y: 455, wallCount: 2, label: 'Left Arc' },
  { x: 390, y: 455, wallCount: 2, label: 'Right Arc' },
  { x: 300, y: 520, wallCount: 3, label: 'Long Range' },
  { x: 170, y: 420, wallCount: 2, label: 'Left Wing' },
  { x: 430, y: 420, wallCount: 2, label: 'Right Wing' },
  { x: 260, y: 495, wallCount: 3, label: 'Curver Lane' },
  { x: 340, y: 495, wallCount: 3, label: 'Power Alley' },
  { x: 300, y: 555, wallCount: 3, label: 'Super Distance' },
  { x: 300, y: 440, wallCount: 4, label: 'Championship Kick!' },
];

export function getPlayerById(id) {
  return PLAYERS.find((p) => p.id === id) || PLAYERS[0];
}

export function getTeamById(id) {
  return TEAM_PRESETS.find((t) => t.id === id) || TEAM_PRESETS[0];
}

export function validateSquad(ids) {
  const validIds = new Set(PLAYERS.map((p) => p.id));
  const picked = [];
  if (Array.isArray(ids)) {
    for (const id of ids) {
      if (validIds.has(id) && !picked.includes(id)) {
        picked.push(id);
      }
      if (picked.length === 3) break;
    }
  }
  for (const fallback of DEFAULT_SQUAD) {
    if (picked.length === 3) break;
    if (!picked.includes(fallback)) picked.push(fallback);
  }
  return picked;
}

export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

/**
 * Computes initial 3D shot velocity and spin for a kick.
 * @param {object} opts
 */
export function computeShotVelocity({
  fromX,
  fromY,
  targetX,
  targetY,
  power = 0.8, // 0.2 .. 1.0
  curve = 0,   // -1 .. 1 (negative curves left, positive curves right)
  player,
  isSuper = false,
}) {
  const dx = targetX - fromX;
  const dy = targetY - fromY;
  const len = Math.hypot(dx, dy) || 1;
  const nx = dx / len;
  const ny = dy / len;

  const powerStat = player ? player.stats.power : 3;
  const curveStat = player ? player.stats.curve : 3;

  const clampedPower = clamp(power, 0.25, 1);
  let speed = 520 + clampedPower * 420 + (powerStat - 3) * 42;
  let vz = 135 + clampedPower * 160;
  let spin = clamp(curve, -1.2, 1.2) * (180 + curveStat * 55);

  if (isSuper && player) {
    switch (player.superId) {
      case 'meteor':
        speed *= 1.38;
        vz = 155;
        spin *= 0.3;
        break;
      case 'tornado':
        speed *= 1.08;
        vz = 185;
        // Exaggerate curve toward the open side if curve is near 0
        if (Math.abs(curve) < 0.2) {
          spin = (fromX < PITCH.W / 2 ? -1 : 1) * 560;
        } else {
          spin = Math.sign(curve) * 620;
        }
        break;
      case 'giant':
        speed *= 1.15;
        vz = 140;
        spin *= 0.4;
        break;
      case 'homing':
        speed *= 1.14;
        vz = 170;
        break;
      case 'freeze':
        speed *= 1.2;
        vz = 150;
        break;
      case 'triple':
        speed *= 1.16;
        vz = 165;
        break;
      default:
        speed *= 1.2;
    }
  }

  return {
    vx: nx * speed,
    vy: ny * speed,
    vz,
    spin,
    speed,
  };
}

/**
 * Checks if a ball has crossed the goal line between the posts and beneath the crossbar.
 */
export function checkGoalScored(ball) {
  const insideWidth =
    ball.x > PITCH.GOAL_LEFT + ball.radius * 0.35 &&
    ball.x < PITCH.GOAL_RIGHT - ball.radius * 0.35;
  const crossedLine = ball.y < PITCH.GOAL_Y - ball.radius * 0.2;
  const underCrossbar = ball.z <= PITCH.GOAL_CROSSBAR_Z + ball.radius * 0.4;
  return insideWidth && crossedLine && underCrossbar;
}

/**
 * Advances a single ball by dt seconds, returning collision events.
 * Pure helper usable in both runtime and Node unit tests.
 */
export function stepBallPhysics(ball, dt, context = {}) {
  const events = [];
  const gravity = 640;
  const keeperX = typeof context.keeperX === 'number' ? context.keeperX : PITCH.W / 2;

  // Homing steering (Nova's Starburst Homing)
  if (ball.superId === 'homing' && ball.vy < -60 && ball.y > PITCH.GOAL_Y) {
    // Pick the corner furthest from the goalkeeper
    const leftCorner = PITCH.GOAL_LEFT + 34;
    const rightCorner = PITCH.GOAL_RIGHT - 34;
    const aimX = Math.abs(keeperX - leftCorner) > Math.abs(keeperX - rightCorner)
      ? leftCorner
      : rightCorner;
    const desiredDx = aimX - ball.x;
    const desiredDy = (PITCH.GOAL_Y - 26) - ball.y;
    const desiredLen = Math.hypot(desiredDx, desiredDy) || 1;
    const curSpeed = Math.hypot(ball.vx, ball.vy) || 680;
    const targetVx = (desiredDx / desiredLen) * curSpeed;
    const targetVy = (desiredDy / desiredLen) * curSpeed;
    const steer = Math.min(1, dt * 6.5);
    ball.vx += (targetVx - ball.vx) * steer;
    ball.vy += (targetVy - ball.vy) * steer;
  }

  // Magnus curve force perpendicular to velocity (mostly lateral x bend)
  if (Math.abs(ball.spin) > 1) {
    const speedRatio = clamp(Math.hypot(ball.vx, ball.vy) / 550, 0, 1.5);
    ball.vx += ball.spin * speedRatio * dt;
    ball.spin *= Math.pow(0.45, dt);
  }

  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;

  // Vertical gravity & ground bounce
  if (ball.z > 0 || ball.vz > 0) {
    ball.vz -= gravity * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      if (Math.abs(ball.vz) > 95) {
        ball.vz = -ball.vz * 0.56;
        events.push('bounce');
      } else {
        ball.vz = 0;
      }
    }
  }

  // Rolling/air drag
  const drag = ball.z > 2 ? 0.86 : 0.42;
  const factor = Math.pow(drag, dt);
  ball.vx *= factor;
  ball.vy *= factor;

  // Spin visual rotation
  const horizSpeed = Math.hypot(ball.vx, ball.vy);
  ball.rot = (ball.rot || 0) + (horizSpeed * dt) / Math.max(8, ball.radius);

  // Goalpost circular collisions at (GOAL_LEFT, GOAL_Y) and (GOAL_RIGHT, GOAL_Y)
  const posts = [
    { x: PITCH.GOAL_LEFT, y: PITCH.GOAL_Y },
    { x: PITCH.GOAL_RIGHT, y: PITCH.GOAL_Y },
  ];
  const postRadius = 9;
  for (const post of posts) {
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const d = Math.hypot(dx, dy);
    const minD = ball.radius + postRadius;
    if (d < minD && d > 0.001 && ball.z < PITCH.GOAL_CROSSBAR_Z + 12) {
      const nx = dx / d;
      const ny = dy / d;
      ball.x = post.x + nx * minD;
      ball.y = post.y + ny * minD;
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) {
        ball.vx = (ball.vx - 2 * dot * nx) * 0.78;
        ball.vy = (ball.vy - 2 * dot * ny) * 0.78;
        events.push('post');
      }
    }
  }

  // Inside goal net containment (back and sides of net)
  const inGoalMouth = ball.x > PITCH.GOAL_LEFT && ball.x < PITCH.GOAL_RIGHT;
  if (ball.y < PITCH.GOAL_Y && inGoalMouth) {
    if (ball.y < PITCH.GOAL_TOP_Y + ball.radius) {
      ball.y = PITCH.GOAL_TOP_Y + ball.radius;
      ball.vy = Math.abs(ball.vy) * 0.25;
      ball.vx *= 0.45;
      events.push('net');
    }
    if (ball.x < PITCH.GOAL_LEFT + ball.radius) {
      ball.x = PITCH.GOAL_LEFT + ball.radius;
      ball.vx = Math.abs(ball.vx) * 0.35;
      events.push('net');
    }
    if (ball.x > PITCH.GOAL_RIGHT - ball.radius) {
      ball.x = PITCH.GOAL_RIGHT - ball.radius;
      ball.vx = -Math.abs(ball.vx) * 0.35;
      events.push('net');
    }
  } else {
    // Field boundary walls (bouncy arcade walls so the ball stays live and high-octane!)
    if (ball.x < PITCH.FIELD_LEFT + ball.radius) {
      ball.x = PITCH.FIELD_LEFT + ball.radius;
      ball.vx = Math.abs(ball.vx) * 0.76;
      events.push('wall');
    } else if (ball.x > PITCH.FIELD_RIGHT - ball.radius) {
      ball.x = PITCH.FIELD_RIGHT - ball.radius;
      ball.vx = -Math.abs(ball.vx) * 0.76;
      events.push('wall');
    }

    if (ball.y > PITCH.FIELD_BOTTOM - ball.radius) {
      ball.y = PITCH.FIELD_BOTTOM - ball.radius;
      ball.vy = -Math.abs(ball.vy) * 0.76;
      events.push('wall');
    }

    // Backline outside the goal mouth bounces back into play for rebound chaos!
    if (ball.y < PITCH.FIELD_TOP + ball.radius && !inGoalMouth) {
      ball.y = PITCH.FIELD_TOP + ball.radius;
      ball.vy = Math.abs(ball.vy) * 0.72;
      events.push('wall');
    }
  }

  return events;
}

export function computeSuperChargeGain(eventType, player) {
  const base =
    eventType === 'shot' ? 28
    : eventType === 'pass' ? 14
    : eventType === 'target' ? 45
    : eventType === 'goal' ? 35
    : eventType === 'rebound' ? 20
    : eventType === 'star' ? 40
    : 10;
  // Sparky's passive charges super 25% faster
  const mult = player && player.id === 'sparky' ? 1.25 : 1.0;
  return Math.round(base * mult);
}

export function computeStarRating(mode, goals, score) {
  if (mode === 'freekick') {
    if (goals >= 7 || score >= 1400) return 3;
    if (goals >= 4 || score >= 700) return 2;
    return 1;
  }
  // Half-Field Blitz
  if (goals >= 8 || score >= 1600) return 3;
  if (goals >= 4 || score >= 800) return 2;
  return 1;
}
