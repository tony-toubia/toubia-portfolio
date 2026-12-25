// Super Kick Squad — game data and pure helpers (no DOM), shared with the tests.
//
// World units are metres. The ball sits at y = 0, the goal line is at y = dist,
// x is left/right (0 = middle of the goal) and z is height.

export const FIELD = {
  GOAL_HALF: 4, // half the goal width
  GOAL_H: 3,
  NET_DEPTH: 1.8,
  BALL_R: 0.22,
  CAM_BACK: 5.2, // camera sits this far behind the ball
  CAM_H: 2.35,
  FOCAL: 670, // focal length in px on a 400 x 700 screen
  BLOCKER_H: 1.75,
  BLOCKER_HALF: 0.33,
};

export const RUSH_SECONDS = 60;
export const GOALS_PER_WAVE = 3;
export const TOTAL_KICKS = 10;

export const TEAMS = [
  { id: 'lions', name: 'Lightning Lions', emoji: '🦁', primary: '#f59e0b', secondary: '#fef08a', shorts: '#1e293b' },
  { id: 'sharks', name: 'Cosmic Sharks', emoji: '🦈', primary: '#0ea5e9', secondary: '#cffafe', shorts: '#0f172a' },
  { id: 'tigers', name: 'Turbo Tigers', emoji: '🐯', primary: '#ef4444', secondary: '#fde047', shorts: '#1c1917' },
  { id: 'rockets', name: 'Rainbow Rockets', emoji: '🚀', primary: '#8b5cf6', secondary: '#f9a8d4', shorts: '#1e1b4b' },
];

// Stats are 1–5. power = ball speed, curve = how far a curved swipe bends,
// aim = how much a wild shot gets pulled back on target.
export const PLAYERS = [
  {
    id: 'blaze', name: 'Blaze', number: 9, emoji: '🔥', skin: '#f4c29f', hair: '#dc2626', hairStyle: 'spiky',
    stats: { power: 5, curve: 2, aim: 3 },
    superId: 'meteor', superName: 'Meteor Cannon', superColor: '#fb923c',
    superDesc: 'A fireball that smashes through everyone. Triple points!',
  },
  {
    id: 'sparky', name: 'Sparky', number: 7, emoji: '⚡', skin: '#8d5524', hair: '#facc15', hairStyle: 'mohawk',
    stats: { power: 3, curve: 3, aim: 4 },
    superId: 'triple', superName: 'Triple Split', superColor: '#fde047',
    superDesc: 'One kick, three balls — score with all of them!',
  },
  {
    id: 'ziggy', name: 'Ziggy', number: 10, emoji: '🌀', skin: '#e0ac69', hair: '#06b6d4', hairStyle: 'curly',
    stats: { power: 3, curve: 5, aim: 3 },
    superId: 'tornado', superName: 'Tornado Curve', superColor: '#22d3ee',
    superDesc: 'Spins around the wall and into the top corner.',
  },
  {
    id: 'boomer', name: 'Boomer', number: 4, emoji: '💥', skin: '#c68642', hair: '#7c3aed', hairStyle: 'afro',
    stats: { power: 5, curve: 1, aim: 2 },
    superId: 'giant', superName: 'Mega Giant Ball', superColor: '#c084fc',
    superDesc: 'A GIANT ball that bowls everybody over. Double points!',
  },
  {
    id: 'nova', name: 'Nova', number: 11, emoji: '🌟', skin: '#ffdbac', hair: '#ec4899', hairStyle: 'ponytail',
    stats: { power: 3, curve: 4, aim: 5 },
    superId: 'homing', superName: 'Star Chaser', superColor: '#f472b6',
    superDesc: 'Chases the bonus star for a mega star bonus!',
  },
  {
    id: 'frosty', name: 'Frosty', number: 2, emoji: '❄️', skin: '#f1c27d', hair: '#38bdf8', hairStyle: 'swept',
    stats: { power: 4, curve: 3, aim: 4 },
    superId: 'freeze', superName: 'Freeze Ray', superColor: '#7dd3fc',
    superDesc: 'Freezes the goalie and defenders into ice blocks!',
  },
];

export const DEFAULT_SQUAD = ['blaze', 'sparky', 'ziggy'];

export const getPlayer = (id) => PLAYERS.find((p) => p.id === id) || PLAYERS[0];
export const getTeam = (id) => TEAMS.find((t) => t.id === id) || TEAMS[0];

// Always returns exactly three distinct, known player ids.
export function validateSquad(ids) {
  const out = [];
  for (const id of Array.isArray(ids) ? ids : []) {
    if (PLAYERS.some((p) => p.id === id) && !out.includes(id)) out.push(id);
    if (out.length === 3) break;
  }
  for (const id of [...DEFAULT_SQUAD, ...PLAYERS.map((p) => p.id)]) {
    if (out.length === 3) break;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---------- Camera ----------

// The camera stands behind the ball, on the line from the middle of the goal
// through the ball. It looks level; the horizon is placed with a lens shift.
// stage.mjs builds its 3D camera from this same view, so a swipe always lands
// where the picture says it does.
export function makeView(w, h, camX, dist) {
  const scale = Math.min(w / 400, h / 700);
  const len = Math.hypot(camX, dist);
  const dir = { x: -camX / len, y: dist / len };
  return {
    w, h, scale, F: FIELD.FOCAL * scale, cx: w / 2, horizon: h * 0.36, dist, dir,
    px: camX - dir.x * FIELD.CAM_BACK, py: -dir.y * FIELD.CAM_BACK, pz: FIELD.CAM_H,
  };
}

export function project(view, x, y, z) {
  const rx = x - view.px;
  const ry = y - view.py;
  const depth = Math.max(0.35, rx * view.dir.x + ry * view.dir.y);
  const side = rx * view.dir.y - ry * view.dir.x;
  const s = view.F / depth;
  return { sx: view.cx + side * s, sy: view.horizon + (view.pz - z) * s, s };
}

// Screen point -> the spot on the goal plane (y = dist) it is over.
export function unprojectToGoal(view, sx, sy) {
  const a = (sx - view.cx) / view.F;
  const depth = (view.dist - view.py) / (view.dir.y - view.dir.x * a);
  return {
    x: view.px + depth * (view.dir.x + view.dir.y * a),
    z: view.pz - (depth * (sy - view.horizon)) / view.F,
  };
}

// ---------- Shooting ----------

// Pulls a wild shot back toward the goal frame. Better aim = stronger pull.
export function applyAimAssist(tx, tz, aim) {
  const pull = clamp(0.35 + aim * 0.1, 0, 0.9);
  const limX = FIELD.GOAL_HALF - 0.45;
  const limZ = FIELD.GOAL_H - 0.4;
  let x = tx;
  let z = tz;
  if (Math.abs(x) > limX) x = Math.sign(x) * (limX + (Math.abs(x) - limX) * (1 - pull));
  if (z > limZ) z = limZ + (z - limZ) * (1 - pull);
  return { tx: x, tz: Math.max(FIELD.BALL_R, z) };
}

// Turns a finger path ([{x, y, t}] in screen px / ms) into a shot, or null if
// the gesture was not a shot (e.g. a downward drag).
//  - A tap on the goal shoots at that spot.
//  - A swipe that ends up at the goal shoots where the finger stopped.
//  - A short flick shoots along the flick; a faster flick flies higher.
//  - A curved swipe bends the ball.
export function swipeToShot({ points, view, ballX, player }) {
  if (!points || points.length === 0) return null;
  const p0 = points[0];
  const p1 = points[points.length - 1];
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy);
  const sc = view.scale;
  const groundSy = project(view, 0, view.dist, 0).sy;
  const { power, curve, aim } = player.stats;

  let tx;
  let tz;
  let norm = 0.5;
  let bend = 0;

  if (len < 14 * sc) {
    if (p1.y > groundSy + 40 * sc) return null;
    ({ x: tx, z: tz } = unprojectToGoal(view, p1.x, p1.y));
  } else {
    if (dy > -10 * sc) return null;
    const dt = Math.max(16, p1.t - p0.t);
    norm = clamp((len / dt / sc - 0.25) / 1.6, 0, 1);
    if (p1.y <= groundSy + 6 * sc) {
      ({ x: tx, z: tz } = unprojectToGoal(view, p1.x, p1.y));
    } else {
      const ball = project(view, ballX, 0, FIELD.BALL_R);
      const midSy = project(view, 0, view.dist, 1.2).sy;
      const sx = ball.sx + (dx / -dy) * (ball.sy - midSy);
      tx = unprojectToGoal(view, sx, midSy).x;
      tz = 0.3 + norm * 2.6;
    }
    // Biggest sideways bulge of the path away from the straight line.
    let dev = 0;
    for (const p of points) {
      const d = -((p.x - p0.x) * dy - (p.y - p0.y) * dx) / len;
      if (Math.abs(d) > Math.abs(dev)) dev = d;
    }
    const bendNorm = clamp((Math.abs(dev) - 8 * sc) / (45 * sc), 0, 1) * Math.sign(dev);
    bend = bendNorm * (0.8 + curve * 0.75);
  }

  const assisted = applyAimAssist(tx, tz, aim);
  return { tx: assisted.tx, tz: assisted.tz, bend, norm, speed: (17 + power * 2) * (0.85 + 0.3 * norm) };
}

export function makeShot(x0, { tx, tz, bend = 0, speed }, dist) {
  return { x0, tx, tz, bend, dist, T: Math.hypot(dist, tx - x0) / speed, arc: 0.35 + dist * 0.035 };
}

// Ball position along a shot, t in 0..1.
export function ballPos(shot, t) {
  const u = clamp(t, 0, 1);
  return {
    x: shot.x0 + (shot.tx - shot.x0) * u + shot.bend * Math.sin(Math.PI * u),
    y: shot.dist * u,
    z: Math.max(FIELD.BALL_R, FIELD.BALL_R + (shot.tz - FIELD.BALL_R) * u + shot.arc * 4 * u * (1 - u)),
  };
}

// What a ball does when it reaches the goal line at (x, z).
export function classifyArrival(x, z) {
  const r = FIELD.BALL_R;
  if (z > FIELD.GOAL_H + r) return 'over';
  if (Math.abs(x) > FIELD.GOAL_HALF + r) return 'wide';
  if (Math.abs(x) > FIELD.GOAL_HALF - r) return 'post';
  if (z > FIELD.GOAL_H - r) return 'bar';
  return 'goal';
}

// The goalie catches what is close; top corners and far dives beat them.
export function keeperCanSave(keeperX, x, z, frozen = false) {
  const dx = Math.abs(x - keeperX);
  if (frozen) return dx < 0.55 && z < 1.7;
  if (dx < 0.45) return z < 2.55;
  if (dx < 1.0) return z < 2.0;
  return false;
}

export const isTopBins = (x, z) => Math.abs(x) > 2.8 && z > 2.0;

export const comboMultiplier = (streak) => clamp(streak, 1, 5);

export function goalPoints({ streak, targetHit = false, topBins = false, superId = null }) {
  let pts = 100 * comboMultiplier(streak);
  if (superId === 'meteor') pts *= 3;
  if (superId === 'giant') pts *= 2;
  if (targetHit) pts += superId === 'homing' ? 500 : 150;
  if (topBins) pts += 50;
  return pts;
}

export const STAR_THRESHOLDS = {
  rush: [1500, 5000, 10000],
  freekick: [600, 1800, 3200],
};

export function starRating(mode, score) {
  const t = STAR_THRESHOLDS[mode] || STAR_THRESHOLDS.rush;
  return score >= t[2] ? 3 : score >= t[1] ? 2 : score >= t[0] ? 1 : 0;
}

// ---------- Levels ----------
// A blocker's x is: (the line from ball to goal centre at its depth) + off,
// plus a side-to-side slide of `amp` metres if it moves. In the tables below a
// blocker's y is a fraction of the way to goal; withDepths() turns it into metres.

const wall = (n, off = 0, extra = {}) =>
  Array.from({ length: n }, (_, i) => ({
    off: off + (i - (n - 1) / 2) * 0.68, y: 0.5, amp: 0, speed: 0, phase: 0, ...extra,
  }));
const mover = (amp, speed, y = 0.5, phase = 0, off = 0) => ({ off, y, amp, speed, phase });
const keeper = (speed, react, sway, swaySpeed = 1.3) => ({ speed, react, sway, swaySpeed });
const withDepths = (level) => ({ ...level, blockers: level.blockers.map((b) => ({ ...b, y: b.y * level.dist })) });

export const FREE_KICK_LEVELS = [
  { dist: 12, x: 0, keeper: keeper(2.4, 0.4, 0.5), blockers: [], target: null, tip: 'Swipe up at the goal to shoot!' },
  { dist: 13, x: -2, keeper: keeper(2.8, 0.36, 1.2), blockers: [], target: { x: 3, z: 2.2 }, tip: 'Hit the star for bonus points!' },
  { dist: 14, x: 2, keeper: keeper(3, 0.34, 0.8), blockers: wall(2), target: null, tip: 'Curve your swipe to bend it round the wall!' },
  { dist: 15, x: 0, keeper: keeper(3.1, 0.32, 1), blockers: wall(3), target: { x: -3, z: 2.3 }, tip: 'Swipe fast to chip it over the wall!' },
  { dist: 15, x: -3.5, keeper: keeper(3.2, 0.3, 1.5), blockers: [mover(2.2, 1.6)], target: null, tip: 'Wait for a gap…' },
  { dist: 16, x: 3, keeper: keeper(3.3, 0.28, 1.2), blockers: wall(3, 0.5), target: { x: -3.1, z: 0.8 } },
  { dist: 17, x: 0, keeper: keeper(3.4, 0.27, 1.6), blockers: [mover(2.4, 1.5), mover(2.4, 1.9, 0.68, 2)], target: null },
  { dist: 18, x: -4, keeper: keeper(3.5, 0.26, 1.5), blockers: wall(4), target: { x: 3.1, z: 2.3 } },
  { dist: 16, x: 4, keeper: keeper(3.6, 0.25, 1.8), blockers: wall(3, 0, { amp: 1.4, speed: 1.4 }), target: { x: -3, z: 2.2 } },
  {
    dist: 20, x: 0, keeper: keeper(3.8, 0.24, 2), blockers: [...wall(4), mover(3, 1.8, 0.7, 1)],
    target: { x: 3.1, z: 2.4 }, golden: true, tip: 'GOLDEN KICK — double points!',
  },
].map(withDepths);

export const TARGET_SPOTS = [
  { x: -3.1, z: 2.3 }, { x: 3.1, z: 2.3 }, { x: -3.1, z: 0.7 }, { x: 3.1, z: 0.7 }, { x: 0, z: 2.4 }, { x: -1.8, z: 1.4 }, { x: 1.8, z: 1.4 },
];

// Goal Rush gets a new shooting spot and a tougher defence every wave.
export function rushWave(n, rnd = Math.random) {
  const lvl = Math.min(n, 12);
  const level = {
    dist: n === 0 ? 12 : 12 + Math.min(5, lvl * 0.5) + rnd() * 2,
    x: n === 0 ? 0 : (rnd() * 2 - 1) * Math.min(4.5, 1.5 + lvl * 0.5),
    keeper: keeper(Math.min(4.6, 2.4 + lvl * 0.22), Math.max(0.2, 0.38 - lvl * 0.015), Math.min(2.2, 0.6 + lvl * 0.2), 1.2 + lvl * 0.1),
    blockers: [],
    target: null,
  };
  const side = rnd() < 0.5 ? -1 : 1;
  const pattern = n <= 4 ? n : 1 + Math.floor(rnd() * 5);
  if (pattern === 1) level.blockers = [mover(2 + lvl * 0.1, 1.4 + lvl * 0.08)];
  else if (pattern === 2) level.blockers = wall(2, side * 0.6);
  else if (pattern === 3) level.blockers = [mover(2.4, 1.6), mover(2.4, 2, 0.68, 2)];
  else if (pattern === 4) level.blockers = wall(3);
  else if (pattern === 5) level.blockers = wall(3, 0, { amp: 1.5, speed: 1.3 + lvl * 0.05 });
  return withDepths(level);
}
