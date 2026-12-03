// Super Kick Squad — a one-finger, behind-the-ball soccer shooting game.
// Swipe (or tap the goal) to shoot. Two modes: Goal Rush and Free Kicks.

import {
  FIELD, PLAYERS, TEAMS, RUSH_SECONDS, GOALS_PER_WAVE, TOTAL_KICKS, FREE_KICK_LEVELS, TARGET_SPOTS,
  getPlayer, getTeam, validateSquad, clamp, makeView, project, swipeToShot, makeShot, ballPos,
  classifyArrival, keeperCanSave, isTopBins, comboMultiplier, goalPoints, starRating, rushWave,
} from './core.mjs';
import { SoundFX } from './audio.mjs';

const TAU = Math.PI * 2;
const { GOAL_HALF, GOAL_H, NET_DEPTH, BALL_R, BLOCKER_H, BLOCKER_HALF } = FIELD;
const STORAGE_KEY = 'super-kick-squad-v2';
const $ = (id) => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);

const canvas = $('game-canvas');
const ctx = canvas.getContext('2d');
const sfx = new SoundFX();

// ---------- Saved settings ----------
function loadSave() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}
const saved = loadSave();
const app = {
  screen: 'menu',
  teamId: getTeam(saved.teamId).id,
  squadIds: validateSquad(saved.squadIds),
  best: { rush: 0, freekick: 0, ...(saved.best || {}) },
  muted: Boolean(saved.muted),
  hintSeen: Boolean(saved.hintSeen),
  paused: false,
};
function persist() {
  try {
    const { teamId, squadIds, best, muted, hintSeen } = app;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ teamId, squadIds, best, muted, hintSeen }));
  } catch {
    // Private mode / storage full: the game still works, it just won't remember.
  }
}
sfx.setMuted(app.muted);

let W = 0;
let H = 0;
let DPR = 1;
let G = null; // the current match (also used as the backdrop behind the menu)

const CROWD = Array.from({ length: 150 }, () => ({
  u: Math.random(), v: Math.random(), p: Math.random() * TAU,
  c: ['#f87171', '#fbbf24', '#34d399', '#60a5fa', '#f472b6', '#e2e8f0', '#a78bfa'][Math.floor(Math.random() * 7)],
}));

// ==================== MATCH STATE ====================

function newMatch(mode, attract = false) {
  const g = {
    mode, attract, team: getTeam(app.teamId), time: 0,
    phase: attract ? 'attract' : 'intro', phaseT: 1.0,
    clock: RUSH_SECONDS, kickNo: 0, kickWait: 0, wave: 0, waveGoals: 0, waveAdvance: false,
    score: 0, goals: 0, streak: 0, bestStreak: 0, supers: 0,
    squad: app.squadIds.map((id) => ({ def: getPlayer(id), meter: 34 })), active: 0,
    level: null, cam: { x: 0, dist: 12 }, settle: false, ready: false, readyT: 0,
    balls: [], blockers: [], target: null,
    keeper: { x: 0, lean: 0, ko: 0, koDir: 1, cheer: 0 },
    freeze: 0, freezeKicks: 0, kickAnim: 0,
    particles: [], texts: [], banner: null, shake: 0, ripple: null, crowdHype: 0, swipe: null,
  };
  loadLevel(g, mode === 'rush' ? rushWave(0) : FREE_KICK_LEVELS[0], true);
  return g;
}

function loadLevel(g, level, snap = false) {
  g.level = level;
  g.blockers = level.blockers.map((b) => ({ ...b, x: 0, clock: 0, down: 0 }));
  g.target = level.target ? { ...level.target } : g.mode === 'rush' ? pickTarget(null) : null;
  g.keeper.ko = 0;
  if (snap) {
    g.cam.x = level.x;
    g.cam.dist = level.dist;
  }
  g.settle = true;
  g.ready = false;
  placeBlockers(g, 0);
  showTip(g.attract ? '' : level.tip || '');
}

function pickTarget(prev) {
  const options = TARGET_SPOTS.filter((s) => !prev || s.x !== prev.x || s.z !== prev.z);
  return { ...options[Math.floor(Math.random() * options.length)] };
}

const isFrozen = (g) => g.freeze > 0 || g.freezeKicks > 0;
const view = () => makeView(W, H, G.cam.x, G.cam.dist);

function placeBlockers(g, dt) {
  const frozen = isFrozen(g);
  for (const b of g.blockers) {
    if (!frozen) b.clock += dt;
    if (b.down > 0 && g.mode === 'rush') b.down -= dt;
    b.x = g.level.x * (1 - b.y / g.level.dist) + b.off + Math.sin(b.clock * b.speed + b.phase) * b.amp;
  }
}

// ==================== SHOOTING ====================

function shoot(params) {
  const g = G;
  const kicker = g.squad[g.active];
  const superId = kicker.meter >= 100 ? kicker.def.superId : null;
  const k = g.keeper;
  let shots = [params];

  if (superId) {
    kicker.meter = 0;
    g.supers++;
    sfx.superShot(superId);
    setBanner(`${kicker.def.emoji} ${kicker.def.superName.toUpperCase()}!`, kicker.def.superColor, 1.1);
    g.shake = 8;
    const inFrame = { tx: clamp(params.tx, -3.4, 3.4), tz: clamp(params.tz, 0.4, 2.5) };
    if (superId === 'meteor') shots = [{ ...params, ...inFrame, bend: 0, speed: params.speed * 1.5 }];
    if (superId === 'giant') shots = [{ ...params, tx: inFrame.tx, tz: 1.1, bend: 0, speed: params.speed * 0.85 }];
    if (superId === 'triple') {
      shots = [-2.4, 0, 2.4].map((o) => ({ ...params, tx: clamp(inFrame.tx + o, -3.5, 3.5), tz: Math.min(params.tz, 2.5) }));
    }
    if (superId === 'tornado') {
      const side = k.x > 0 ? -1 : 1;
      shots = [{ ...params, tx: side * 3.3, tz: 2.45, bend: side * 4.5, speed: params.speed * 0.8 }];
    }
    if (superId === 'homing') {
      const t = g.target || { x: (k.x > 0 ? -1 : 1) * 3.2, z: 2.3 };
      shots = [{ ...params, tx: t.x, tz: t.z, bend: -Math.sign(t.x || 1) * 2.5, speed: params.speed * 0.85 }];
    }
    if (superId === 'freeze') {
      if (g.mode === 'rush') g.freeze = 7;
      else g.freezeKicks = 2;
      const v = view();
      for (const p of [{ x: k.x, y: g.level.dist }, ...g.blockers]) {
        const s = project(v, p.x, p.y, 1);
        burst(s.sx, s.sy, '#bae6fd', 14, 160);
      }
    }
  } else {
    sfx.kick(params.norm);
  }

  const group = { pending: shots.length, goals: 0 };
  for (const p of shots) {
    g.balls.push({
      shot: makeShot(g.level.x, p, g.level.dist), t: 0, state: 'fly',
      x: g.level.x, y: 0, z: BALL_R, vx: 0, vy: 0, vz: 0,
      r: superId === 'giant' ? BALL_R * 3 : BALL_R,
      superId, color: superId ? kicker.def.superColor : null, kicker: g.active, group,
      life: 1, spin: 0, inNet: false, trail: [],
    });
  }
  g.kickAnim = 0.3;
  g.ready = false;
  g.readyT = g.mode === 'rush' ? 0.3 : Infinity;
  showTip('');
  if (!app.hintSeen) {
    app.hintSeen = true;
    persist();
  }
}

function shotVelocity(shot) {
  const a = ballPos(shot, 0.97);
  const b = ballPos(shot, 1);
  const dt = 0.03 * shot.T;
  return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt, z: (b.z - a.z) / dt };
}

function toLoose(b, vx, vy, vz, life = 1.1) {
  b.state = 'loose';
  b.vx = vx;
  b.vy = vy;
  b.vz = vz;
  b.life = life;
}

function updateBall(g, b, dt) {
  b.spin += dt * 14;
  if (b.state === 'fly') {
    const prevY = b.y;
    b.t += dt / b.shot.T;
    Object.assign(b, ballPos(b.shot, b.t));
    if (b.superId === 'tornado') b.x += Math.sin(b.t * TAU * 3) * 0.6 * (1 - b.t);
    const unstoppable = b.superId === 'meteor' || b.superId === 'giant';
    const ghost = b.superId === 'tornado' || b.superId === 'homing';
    for (const bl of g.blockers) {
      if (bl.down > 0 || ghost || prevY >= bl.y || b.y < bl.y) continue;
      if (Math.abs(b.x - bl.x) > BLOCKER_HALF + b.r || b.z > BLOCKER_H + 0.1) continue;
      const s = project(view(), bl.x, bl.y, 1);
      if (unstoppable) {
        bl.down = 4;
        burst(s.sx, s.sy, b.color, 12, 200);
        sfx.block();
        g.shake = 6;
      } else {
        sfx.block();
        toLoose(b, rand(-3, 3), -rand(3, 6), rand(3, 6));
        resolve(g, b, false, 'BLOCKED!');
        return;
      }
    }
    if (b.t >= 1) arrive(g, b);
    return;
  }
  // Loose: simple bouncing ball.
  b.vz -= 18 * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  if (b.z < BALL_R) {
    b.z = BALL_R;
    b.vz = -b.vz * 0.5;
    b.vx *= 0.8;
    b.vy *= 0.8;
  }
  if (b.inNet) {
    const back = g.level.dist + NET_DEPTH - 0.3;
    if (b.y > back) {
      b.y = back;
      b.vy = 0;
      b.vx *= 0.5;
    }
    b.x = clamp(b.x, -GOAL_HALF + 0.3, GOAL_HALF - 0.3);
  }
  b.life -= dt;
}

function arrive(g, b) {
  const kind = classifyArrival(b.x, b.z);
  const v = shotVelocity(b.shot);
  const k = g.keeper;
  const unstoppable = b.superId === 'meteor' || b.superId === 'giant';
  const ghost = b.superId === 'tornado' || b.superId === 'homing';

  if (kind === 'goal') {
    if (unstoppable && k.ko <= 0 && Math.abs(b.x - k.x) < 0.9 + b.r) {
      k.ko = 1.6;
      k.koDir = b.x >= k.x ? -1 : 1;
    }
    if (!unstoppable && !ghost && k.ko <= 0 && keeperCanSave(k.x, b.x, b.z, isFrozen(g))) {
      sfx.block();
      k.cheer = 0.9;
      toLoose(b, (b.x - k.x) * 4 + rand(-2, 2), -v.y * 0.25, rand(3, 5));
      resolve(g, b, false, 'SAVED!');
    } else {
      scoreGoal(g, b, v);
    }
  } else if (kind === 'post' || kind === 'bar') {
    sfx.postClang();
    g.shake = 7;
    toLoose(b, kind === 'post' ? -Math.sign(b.x) * 4 : v.x * 0.5, -v.y * 0.35, kind === 'bar' ? 4 : 2);
    resolve(g, b, false, kind === 'post' ? 'OFF THE POST!' : 'CROSSBAR!');
  } else {
    toLoose(b, v.x, v.y, v.z, 0.7);
    resolve(g, b, false, kind === 'wide' ? 'WIDE!' : 'OVER!');
  }
}

function scoreGoal(g, b, v) {
  b.inNet = true;
  toLoose(b, v.x * 0.25, v.y * 0.3, Math.min(v.z, 0) * 0.3, 0.9);

  g.streak++;
  g.bestStreak = Math.max(g.bestStreak, g.streak);
  g.goals++;
  const t = g.target;
  const targetHit = Boolean(t) && (b.superId === 'homing' || Math.hypot(b.x - t.x, b.z - t.z) < 0.8);
  const topBins = isTopBins(b.x, b.z);
  let pts = goalPoints({ streak: g.streak, targetHit, topBins, superId: b.superId });
  if (g.level.golden) pts *= 2;
  g.score += pts;

  const s = project(view(), b.x, g.level.dist, b.z);
  addText(s.sx, s.sy - 10, `+${pts}`, '#fde047', 30);
  if (targetHit) addText(s.sx, s.sy - 44, '⭐ STAR BONUS!', '#f9a8d4', 20);
  else if (topBins) addText(s.sx, s.sy - 44, 'TOP CORNER!', '#7dd3fc', 20);
  burst(s.sx, s.sy, b.color || g.team.primary, 26, 320, true);
  setBanner(g.streak >= 3 ? `GOAL! x${comboMultiplier(g.streak)}` : 'GOAL!', g.team.secondary, 0.7);
  g.shake = Math.max(g.shake, 6);
  g.ripple = { x: b.x, z: b.z, t: 0 };
  g.crowdHype = 1;
  if (g.time - (g.lastFanfare || -9) > 1.2) {
    sfx.goalFanfare();
    g.lastFanfare = g.time;
  } else {
    sfx.pop(700);
  }
  if (targetHit) sfx.starPickup();

  if (!b.superId) g.squad.forEach((p, i) => { p.meter = Math.min(100, p.meter + (i === b.kicker ? 34 : 17)); });

  if (g.mode === 'rush') {
    if (targetHit) {
      g.clock += 2;
      addText(W / 2, 96 * (H / 700), '+2 SECONDS', '#86efac', 18);
      g.target = pickTarget(t);
    }
    if (++g.waveGoals >= GOALS_PER_WAVE && g.phase === 'play') g.waveAdvance = true;
  } else if (targetHit) {
    g.target = null;
  }
  resolve(g, b, true);
}

// Every ball from one kick shares a group; the streak only breaks when the whole kick misses.
function resolve(g, b, scored, label) {
  if (label) {
    const s = project(view(), b.x, b.y, b.z);
    addText(s.sx, s.sy - 20, label, '#fff', 22);
  }
  if (!scored && !b.superId) {
    const p = g.squad[b.kicker];
    p.meter = Math.min(100, p.meter + 8);
  }
  b.group.pending--;
  if (scored) b.group.goals++;
  if (b.group.pending > 0) return;
  if (b.group.goals === 0) g.streak = 0;
  if (g.mode === 'freekick') g.kickWait = b.group.goals ? 1.5 : 1.1;
}

// ==================== UPDATE ====================

function update(dt) {
  const g = G;
  g.time += dt;

  // Camera glides to the new shooting spot.
  if (g.settle) {
    const k = Math.min(1, dt * 7);
    g.cam.x += (g.level.x - g.cam.x) * k;
    g.cam.dist += (g.level.dist - g.cam.dist) * k;
    if (Math.abs(g.level.x - g.cam.x) < 0.03 && Math.abs(g.level.dist - g.cam.dist) < 0.03) {
      g.cam.x = g.level.x;
      g.cam.dist = g.level.dist;
      g.settle = false;
    }
  }

  if (g.phase === 'intro') {
    g.phaseT -= dt;
    if (g.phaseT <= 0) {
      g.phase = 'play';
      setBanner('GO!', '#86efac', 0.6);
      sfx.whistle();
    }
  } else if (g.phase === 'play') {
    if (g.mode === 'rush') {
      g.clock -= dt;
      if (g.freeze > 0) g.freeze -= dt;
      if (g.clock <= 0) {
        g.clock = 0;
        endMatch(g, "TIME'S UP!");
      } else if (g.waveAdvance && g.balls.length === 0) {
        g.waveAdvance = false;
        g.waveGoals = 0;
        g.wave++;
        loadLevel(g, rushWave(g.wave));
        addText(W / 2, H * 0.5, `WAVE ${g.wave + 1}`, '#fff', 30);
        sfx.pop(440);
      }
    } else if (g.kickWait > 0) {
      g.kickWait -= dt;
      if (g.kickWait <= 0) {
        g.kickNo++;
        if (g.freezeKicks > 0) g.freezeKicks--;
        if (g.kickNo >= TOTAL_KICKS) endMatch(g, 'FULL TIME!');
        else loadLevel(g, FREE_KICK_LEVELS[g.kickNo]);
      }
    }
    // Put the next ball down.
    if (g.phase === 'play' && !g.ready && !g.settle && !g.waveAdvance && g.kickWait <= 0) {
      const waiting = g.mode === 'freekick' ? g.balls.length > 0 : (g.readyT -= dt) > 0;
      if (!waiting) g.ready = true;
    }
  } else if (g.phase === 'ending') {
    g.phaseT -= dt;
    if (g.phaseT <= 0) showSummary(g);
  }

  placeBlockers(g, dt);
  updateKeeper(g, dt);
  for (const b of g.balls) updateBall(g, b, dt);
  g.balls = g.balls.filter((b) => b.life > 0 && b.y > -3);

  g.kickAnim = Math.max(0, g.kickAnim - dt);
  g.shake = Math.max(0, g.shake - dt * 30);
  g.crowdHype = Math.max(0, g.crowdHype - dt * 0.8);
  if (g.ripple && (g.ripple.t += dt) > 1) g.ripple = null;
  if (g.banner && (g.banner.t += dt) > g.banner.dur) g.banner = null;
  for (const p of g.particles) {
    p.vy += p.g * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    p.life -= dt;
  }
  g.particles = g.particles.filter((p) => p.life > 0);
  for (const t of g.texts) {
    t.y -= 38 * dt;
    t.life -= dt;
  }
  g.texts = g.texts.filter((t) => t.life > 0);
}

function updateKeeper(g, dt) {
  const k = g.keeper;
  const L = g.level.keeper;
  k.cheer = Math.max(0, k.cheer - dt);
  if (k.ko > 0) {
    k.ko -= dt;
    return;
  }
  if (isFrozen(g)) return;
  let inc = null;
  for (const b of g.balls) if (b.state === 'fly' && (!inc || b.t > inc.t)) inc = b;
  let target = Math.sin(g.time * L.swaySpeed) * L.sway;
  let speed = L.speed * 0.5 + 0.6;
  let diving = false;
  if (inc) {
    target = k.x;
    if (inc.t * inc.shot.T > L.react) {
      // Trick shots send the goalie the wrong way.
      const fooled = inc.superId === 'tornado' || inc.superId === 'homing';
      target = clamp(fooled ? -Math.sign(inc.shot.tx) * 2.5 : inc.shot.tx, -3.4, 3.4);
      speed = L.speed;
      diving = true;
    }
  }
  const d = target - k.x;
  k.x += clamp(d, -speed * dt, speed * dt);
  k.lean += ((diving ? clamp(d / 1.2, -1, 1) : 0) - k.lean) * Math.min(1, dt * 12);
}

function endMatch(g, text) {
  g.phase = 'ending';
  g.phaseT = 1.8;
  g.ready = false;
  g.swipe = null;
  setBanner(text, '#fde047', 1.8);
  sfx.whistle();
}

// ==================== EFFECTS ====================

function burst(x, y, color, count, speed, confetti = false) {
  const colors = confetti ? [color, '#fff', '#fde047', '#f472b6', '#38bdf8'] : [color || '#fff'];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * TAU;
    const v = speed * rand(0.3, 1);
    G.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (confetti ? 120 : 0), g: confetti ? 500 : 200,
      size: rand(3, 7), color: colors[i % colors.length], life: rand(0.5, 1.1), rot: rand(0, TAU), vr: rand(-10, 10), confetti,
    });
  }
}
function addText(x, y, text, color, size) {
  const margin = Math.min(W / 2, text.length * size * 0.36);
  G.texts.push({ x: clamp(x, margin, W - margin), y, text, color, size, life: 1.1 });
}
function setBanner(text, color, dur) {
  G.banner = { text, color, dur, t: 0 };
}

// ==================== RENDER ====================

function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
function dot(x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, TAU);
}
function oval(x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, TAU);
}
function path3(v, pts) {
  ctx.beginPath();
  pts.forEach(([x, y, z], i) => {
    const p = project(v, x, y, z || 0);
    if (i) ctx.lineTo(p.sx, p.sy);
    else ctx.moveTo(p.sx, p.sy);
  });
}

function render() {
  const g = G;
  const v = view();
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.save();
  if (g.shake > 0) ctx.translate(rand(-1, 1) * g.shake, rand(-1, 1) * g.shake);

  drawBackdrop(g, v);
  drawNet(g, v);
  if (g.target) drawTarget(g, v);

  // Everything else, far to near.
  const gy = g.cam.dist;
  const items = [
    { y: gy - 0.3, draw: () => drawKeeper(g, v) },
    { y: gy, draw: () => drawFrame(v, gy) },
    ...g.blockers.map((b) => ({ y: b.y, draw: () => drawBlocker(g, v, b) })),
    ...g.balls.map((b) => ({ y: b.y, draw: () => drawBall(v, b, b.x, b.y, b.z) })),
    { y: -0.6, draw: () => drawKicker(g, v) },
  ];
  if (g.ready || g.attract) {
    const kicker = g.squad[g.active];
    const armed = kicker.meter >= 100 && !g.attract;
    items.push({
      y: 0,
      draw: () => drawBall(v, {
        r: armed && kicker.def.superId === 'giant' ? BALL_R * 1.6 : BALL_R, spin: 0, trail: [],
        superId: armed ? kicker.def.superId : null, color: armed ? kicker.def.superColor : null, life: 1,
      }, g.level.x, 0, BALL_R),
    });
  }
  items.sort((a, b) => b.y - a.y).forEach((it) => it.draw());

  if (g.freeze > 0) drawFreezeTimer(g, v);
  drawSwipe(g);
  drawParticles(g);
  ctx.restore();
  drawTexts(g, v);
  if (g.phase === 'play' && g.ready && !app.hintSeen) drawHint(g, v);
}

function drawBackdrop(g, v) {
  const sc = v.scale;
  const gy = g.cam.dist;
  const far = project(v, 0, gy + 9, 0).sy;
  const boardTop = project(v, 0, gy + 9, 1.4).sy;
  const standTop = boardTop - 130 * sc;

  const sky = ctx.createLinearGradient(0, 0, 0, far);
  sky.addColorStop(0, '#0284c7');
  sky.addColorStop(1, '#bae6fd');
  ctx.fillStyle = sky;
  ctx.fillRect(-20, -20, W + 40, far + 20);

  ctx.fillStyle = '#1e1b4b';
  ctx.fillRect(-20, standTop, W + 40, boardTop - standTop);
  ctx.fillStyle = '#4338ca';
  ctx.fillRect(-20, standTop - 8 * sc, W + 40, 8 * sc);
  for (const c of CROWD) {
    const hop = g.crowdHype > 0 ? Math.abs(Math.sin(g.time * 14 + c.p)) * 7 * sc * g.crowdHype : Math.sin(g.time * 2 + c.p) * sc;
    ctx.fillStyle = c.c;
    dot(c.u * W, standTop + 14 * sc + c.v * (boardTop - standTop - 22 * sc) - hop, 4.5 * sc);
    ctx.fill();
  }
  const boards = ['#f97316', '#fde047', '#22d3ee', '#f472b6', '#a3e635'];
  const bw = 96 * sc;
  for (let i = 0; i * bw < W + 40; i++) {
    ctx.fillStyle = boards[i % boards.length];
    ctx.fillRect(-20 + i * bw, boardTop, bw - 2, far - boardTop);
  }

  ctx.fillStyle = '#16a34a';
  ctx.fillRect(-20, far, W + 40, H - far + 20);
  ctx.fillStyle = '#15963f';
  for (let y = -3.6, i = 0; y < gy + 9; y += 3, i++) {
    if (i % 2) continue;
    const a = project(v, 0, y, 0).sy;
    const b = project(v, 0, Math.min(y + 3, gy + 9), 0).sy;
    ctx.fillRect(-20, b, W + 40, a - b);
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = Math.max(1.5, 0.1 * (v.F / (gy + FIELD.CAM_BACK)));
  ctx.lineJoin = 'round';
  path3(v, [[-40, gy], [40, gy]]);
  ctx.stroke();
  path3(v, [[-9, gy], [-9, gy - 8], [9, gy - 8], [9, gy]]);
  ctx.stroke();
  path3(v, [[-5.5, gy], [-5.5, gy - 2.8], [5.5, gy - 2.8], [5.5, gy]]);
  ctx.stroke();
}

function drawNet(g, v) {
  const gy = g.cam.dist;
  const back = (x, z) => {
    let y = gy + NET_DEPTH;
    if (g.ripple) {
      const d2 = (x - g.ripple.x) ** 2 + (z - g.ripple.z) ** 2;
      y += 1.1 * Math.exp(-d2 / 1.5) * Math.exp(-g.ripple.t * 3) * (0.6 + 0.4 * Math.cos(g.ripple.t * 20));
    }
    return [x * 0.95, y, z];
  };
  const topZ = 2.5;
  path3(v, [[-GOAL_HALF, gy, 0], [-GOAL_HALF, gy, GOAL_H], [GOAL_HALF, gy, GOAL_H], [GOAL_HALF, gy, 0]]);
  ctx.fillStyle = 'rgba(15,23,42,0.28)';
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = Math.max(0.75, v.scale);
  for (let x = -GOAL_HALF; x <= GOAL_HALF + 0.01; x += 0.5) {
    const pts = [];
    for (let z = 0; z <= topZ + 0.01; z += 0.5) pts.push(back(x, z));
    pts.push([x, gy, GOAL_H]);
    path3(v, pts);
    ctx.stroke();
  }
  for (let z = 0.5; z <= topZ + 0.01; z += 0.5) {
    const pts = [[-GOAL_HALF, gy, z * (GOAL_H / topZ)]];
    for (let x = -GOAL_HALF; x <= GOAL_HALF + 0.01; x += 0.5) pts.push(back(x, z));
    pts.push([GOAL_HALF, gy, z * (GOAL_H / topZ)]);
    path3(v, pts);
    ctx.stroke();
  }
}

function drawFrame(v, gy) {
  const s = v.F / (gy + FIELD.CAM_BACK);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  path3(v, [[-GOAL_HALF, gy, 0], [-GOAL_HALF, gy, GOAL_H], [GOAL_HALF, gy, GOAL_H], [GOAL_HALF, gy, 0]]);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = Math.max(4, 0.2 * s);
  ctx.stroke();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = Math.max(2.5, 0.13 * s);
  ctx.stroke();
}

function star(x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  ctx.closePath();
}

function drawTarget(g, v) {
  const p = project(v, g.target.x, g.cam.dist, g.target.z);
  const r = 0.6 * p.s * (1 + 0.08 * Math.sin(g.time * 6));
  ctx.fillStyle = 'rgba(253,224,71,0.35)';
  dot(p.sx, p.sy, r * 1.25);
  ctx.fill();
  ctx.fillStyle = '#ef4444';
  dot(p.sx, p.sy, r);
  ctx.fill();
  ctx.fillStyle = '#fff';
  dot(p.sx, p.sy, r * 0.72);
  ctx.fill();
  ctx.fillStyle = '#f59e0b';
  star(p.sx, p.sy, r * 0.62);
  ctx.fill();
}

// A chunky cartoon kid, feet at (sx, sy), `s` pixels per metre.
function drawKid(sx, sy, s, o) {
  const h = (o.h || 1.3) * s;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  oval(0, 0, h * 0.3, h * 0.07);
  ctx.fill();
  if (o.hop) ctx.translate(0, -o.hop * s);
  if (o.lean) ctx.rotate(o.lean);
  ctx.lineCap = 'round';

  // Legs and boots
  const legs = [[-1, o.legL || 0], [1, o.legR || 0]];
  for (const [side, swing] of legs) {
    const fx = side * h * 0.11 + swing * h * 0.25;
    const fy = -h * 0.04 - Math.abs(swing) * h * 0.12;
    ctx.strokeStyle = o.skin;
    ctx.lineWidth = h * 0.1;
    ctx.beginPath();
    ctx.moveTo(side * h * 0.1, -h * 0.32);
    ctx.lineTo(fx, fy);
    ctx.stroke();
    ctx.fillStyle = '#111827';
    oval(fx + side * h * 0.01, fy + h * 0.01, h * 0.085, h * 0.05);
    ctx.fill();
  }
  ctx.fillStyle = o.shorts;
  rr(-h * 0.21, -h * 0.44, h * 0.42, h * 0.17, h * 0.05);
  ctx.fill();

  // Arms
  const hand = { down: [0.31, -0.42], up: [0.3, -1.0], wide: [0.46, -0.66], cover: [0.07, -0.34] }[o.arms || 'down'];
  for (const side of [-1, 1]) {
    ctx.strokeStyle = o.jersey;
    ctx.lineWidth = h * 0.1;
    ctx.beginPath();
    ctx.moveTo(side * h * 0.2, -h * 0.64);
    ctx.lineTo(side * hand[0] * h, hand[1] * h);
    ctx.stroke();
    ctx.fillStyle = o.gloves || o.skin;
    dot(side * hand[0] * h, hand[1] * h, h * (o.gloves ? 0.085 : 0.06));
    ctx.fill();
  }

  // Shirt
  ctx.fillStyle = o.jersey;
  rr(-h * 0.23, -h * 0.72, h * 0.46, h * 0.33, h * 0.1);
  ctx.fill();
  ctx.fillStyle = o.trim;
  ctx.fillRect(-h * 0.23, -h * 0.47, h * 0.46, h * 0.045);
  if (o.number != null) {
    ctx.fillStyle = o.trim;
    ctx.font = `900 ${h * 0.2}px ui-rounded, 'Trebuchet MS', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(o.number, 0, -h * 0.58);
  }

  // Head
  const cy = -h * 0.88;
  const r = h * 0.21;
  const back = o.facing === 'back';
  ctx.fillStyle = o.hair;
  if (o.hairStyle === 'afro') {
    dot(0, cy - r * 0.15, r * 1.35);
    ctx.fill();
  }
  if (o.hairStyle === 'ponytail') {
    oval(back ? 0 : r * 0.9, cy + r * 0.6, r * 0.3, r * 0.75);
    ctx.fill();
  }
  ctx.fillStyle = o.skin;
  dot(0, cy, r);
  ctx.fill();
  dot(-r, cy + r * 0.1, r * 0.2);
  ctx.fill();
  dot(r, cy + r * 0.1, r * 0.2);
  ctx.fill();
  ctx.fillStyle = o.hair;
  if (back) {
    dot(0, cy - r * 0.08, r * 1.02);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(0, cy, r * 1.04, Math.PI * 1.02, Math.PI * 1.98);
    ctx.quadraticCurveTo(0, cy - r * 0.55, -r * 1.02, cy - r * 0.06);
    ctx.fill();
    ctx.fillStyle = '#111827';
    if (o.shades) {
      rr(-r * 0.78, cy - r * 0.12, r * 1.56, r * 0.42, r * 0.15);
      ctx.fill();
    } else {
      dot(-r * 0.38, cy + r * 0.12, r * 0.13);
      ctx.fill();
      dot(r * 0.38, cy + r * 0.12, r * 0.13);
      ctx.fill();
    }
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = Math.max(1, r * 0.1);
    ctx.beginPath();
    if (o.mouth === 'o') ctx.arc(0, cy + r * 0.55, r * 0.14, 0, TAU);
    else ctx.arc(0, cy + r * 0.4, r * 0.28, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  }
  ctx.fillStyle = o.hair;
  if (o.hairStyle === 'spiky' || o.hairStyle === 'mohawk' || o.hairStyle === 'swept') {
    const n = o.hairStyle === 'mohawk' ? 3 : 5;
    const spread = o.hairStyle === 'mohawk' ? 0.35 : 0.9;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i / (n - 1) - 0.5) * 2 * spread + (o.hairStyle === 'swept' ? 0.25 : 0);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - 0.28) * r * 0.9, cy + Math.sin(a - 0.28) * r * 0.9);
      ctx.lineTo(Math.cos(a) * r * 1.5, cy + Math.sin(a) * r * 1.5);
      ctx.lineTo(Math.cos(a + 0.28) * r * 0.9, cy + Math.sin(a + 0.28) * r * 0.9);
      ctx.fill();
    }
  }
  if (o.hairStyle === 'curly') {
    for (let i = 0; i < 6; i++) {
      const a = Math.PI + (i / 5) * Math.PI;
      dot(Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95, r * 0.3);
      ctx.fill();
    }
  }

  if (o.frozen) {
    ctx.fillStyle = 'rgba(186,230,253,0.6)';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(1.5, h * 0.025);
    rr(-h * 0.36, -h * 1.16, h * 0.72, h * 1.18, h * 0.08);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-h * 0.24, -h * 1.0);
    ctx.lineTo(-h * 0.08, -h * 0.8);
    ctx.stroke();
  }
  ctx.restore();
}

function drawKicker(g, v) {
  const d = g.squad[g.active].def;
  const p = project(v, g.level.x - 0.7, -0.6, 0);
  const k = g.kickAnim / 0.3; // 1 -> 0 after a kick
  const cheer = g.crowdHype > 0.55 && g.kickAnim === 0;
  drawKid(p.sx, p.sy, p.s, {
    h: 1.05, facing: 'back', skin: d.skin, hair: d.hair, hairStyle: d.hairStyle,
    jersey: g.team.primary, trim: g.team.secondary, shorts: g.team.shorts, number: d.number,
    lean: k * 0.22, legR: Math.sin(k * Math.PI) * 0.9, arms: cheer ? 'up' : k > 0 ? 'wide' : 'down',
    hop: cheer ? Math.abs(Math.sin(g.time * 12)) * 0.12 : 0,
  });
}

function drawKeeper(g, v) {
  const k = g.keeper;
  const gy = g.cam.dist;
  const frozen = isFrozen(g) && k.ko <= 0;
  let x = k.x;
  let y = gy - 0.3;
  let lean = k.lean * 1.05;
  let hop = Math.abs(k.lean) * 0.5;
  let arms = Math.abs(k.lean) > 0.15 ? 'up' : 'wide';
  let mouth = null;
  if (k.ko > 0) {
    const t = 1.6 - k.ko;
    x += k.koDir * Math.min(1.5, t * 6);
    y = gy + Math.min(1.2, t * 5);
    lean = k.koDir * Math.min(1.5, t * 8);
    hop = Math.max(0, 0.9 - Math.abs(t - 0.3) * 2);
    arms = 'up';
    mouth = 'o';
  } else if (k.cheer > 0) {
    arms = 'up';
    hop = Math.abs(Math.sin(g.time * 14)) * 0.15;
  }
  const p = project(v, x, y, 0);
  drawKid(p.sx, p.sy, p.s, {
    h: 1.5, facing: 'front', skin: '#f1c27d', hair: '#422006', hairStyle: 'swept',
    jersey: '#a3e635', trim: '#3f6212', shorts: '#1f2937', gloves: '#fff', lean, hop, arms, mouth, frozen,
  });
}

function drawBlocker(g, v, b) {
  const p = project(v, b.x, b.y, 0);
  const moving = b.amp > 0 && !isFrozen(g);
  drawKid(p.sx, p.sy, p.s, {
    h: 1.62, facing: 'front', skin: '#d6a77a', hair: '#0f172a', hairStyle: 'spiky', shades: true,
    jersey: '#475569', trim: '#f43f5e', shorts: '#0f172a', arms: 'cover',
    lean: b.down > 0 ? Math.PI / 2 : 0, mouth: b.down > 0 ? 'o' : null,
    legL: moving ? Math.sin(b.clock * 9) * 0.3 : 0, legR: moving ? -Math.sin(b.clock * 9) * 0.3 : 0,
    frozen: isFrozen(g) && b.down <= 0,
  });
}

function drawBall(v, b, x, y, z) {
  const zz = z + (b.r - BALL_R);
  const sh = project(v, x, y, 0);
  const p = project(v, x, y, zz);
  const R = b.r * p.s;
  const alpha = clamp(b.life * 3, 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha * 0.25;
  ctx.fillStyle = '#000';
  oval(sh.sx, sh.sy, R * 1.1, R * 0.35);
  ctx.fill();

  // Trail
  if (b.state === 'fly') {
    b.trail.push({ x: p.sx, y: p.sy, R });
    if (b.trail.length > (b.superId ? 12 : 6)) b.trail.shift();
  } else if (b.trail.length) {
    b.trail.shift();
  }
  b.trail.forEach((t, i) => {
    ctx.globalAlpha = alpha * (i / b.trail.length) * (b.superId ? 0.5 : 0.22);
    ctx.fillStyle = b.color || '#fff';
    dot(t.x, t.y, t.R * (b.superId ? 1.15 : 0.9));
    ctx.fill();
  });

  ctx.globalAlpha = alpha;
  if (b.superId) {
    const glow = ctx.createRadialGradient(p.sx, p.sy, R * 0.6, p.sx, p.sy, R * 2.3);
    glow.addColorStop(0, b.color);
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    dot(p.sx, p.sy, R * (2.1 + 0.2 * Math.sin(performance.now() / 70)));
    ctx.fill();
  }
  ctx.fillStyle = '#fff';
  dot(p.sx, p.sy, R);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.translate(p.sx, p.sy);
  ctx.rotate(b.spin);
  ctx.fillStyle = '#1e293b';
  for (let i = -1; i < 5; i++) {
    const a = (i * TAU) / 5;
    const d = i < 0 ? 0 : R * 0.82;
    ctx.beginPath();
    for (let j = 0; j < 5; j++) {
      const q = a + (j * TAU) / 5;
      ctx.lineTo(Math.cos(a) * d + Math.cos(q) * R * 0.33, Math.sin(a) * d + Math.sin(q) * R * 0.33);
    }
    ctx.fill();
  }
  ctx.restore();
  if (b.superId) {
    ctx.globalAlpha = alpha * 0.4;
    ctx.fillStyle = b.color;
    dot(p.sx, p.sy, R);
    ctx.fill();
    ctx.globalAlpha = alpha;
  }
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = Math.max(1, R * 0.09);
  dot(p.sx, p.sy, R);
  ctx.stroke();
  ctx.restore();
}

function drawFreezeTimer(g, v) {
  const p = project(v, 0, g.cam.dist, GOAL_H + 0.7);
  const w = 120 * v.scale;
  ctx.fillStyle = 'rgba(15,23,42,0.7)';
  rr(p.sx - w / 2, p.sy - 5, w, 10, 5);
  ctx.fill();
  ctx.fillStyle = '#7dd3fc';
  rr(p.sx - w / 2, p.sy - 5, Math.max(10, w * (g.freeze / 7)), 10, 5);
  ctx.fill();
}

function drawSwipe(g) {
  const pts = g.swipe;
  if (!pts || pts.length < 2) return;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.stroke();
}

function drawParticles(g) {
  for (const p of g.particles) {
    ctx.globalAlpha = clamp(p.life * 2, 0, 1);
    ctx.fillStyle = p.color;
    if (p.confetti) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillRect(-p.size, -p.size / 2, p.size * 2, p.size);
      ctx.restore();
    } else {
      dot(p.x, p.y, p.size / 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function outlined(text, x, y, size, color) {
  ctx.font = `900 ${size}px ui-rounded, 'Trebuchet MS', sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, size * 0.16);
  ctx.strokeStyle = 'rgba(15,23,42,0.9)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function drawTexts(g, v) {
  const sc = Math.max(0.75, v.scale);
  for (const t of g.texts) {
    ctx.globalAlpha = clamp(t.life * 2.5, 0, 1);
    outlined(t.text, t.x, t.y, t.size * sc, t.color);
  }
  ctx.globalAlpha = 1;
  let banner = g.banner;
  if (g.phase === 'intro') banner = { text: 'READY?', color: '#fff', t: 1 - g.phaseT, dur: 1 };
  if (banner) {
    const pop = Math.min(1, banner.t / 0.15);
    ctx.globalAlpha = clamp((banner.dur - banner.t) * 4, 0, 1);
    let size = 56 * sc * (0.5 + 0.5 * pop);
    ctx.font = `900 ${size}px ui-rounded, 'Trebuchet MS', sans-serif`;
    size *= Math.min(1, (W * 0.92) / ctx.measureText(banner.text).width);
    outlined(banner.text, W / 2, v.horizon + 150 * v.scale, size, banner.color);
    ctx.globalAlpha = 1;
  }
}

// A finger showing first-time players how to shoot.
function drawHint(g, v) {
  const t = (g.time * 0.8) % 1;
  const a = project(v, g.level.x, 0, BALL_R);
  const b = project(v, 2.2, g.cam.dist, 1.8);
  const e = Math.min(1, t / 0.7);
  const x = a.sx + (b.sx - a.sx) * e;
  const y = a.sy + (b.sy - a.sy) * e;
  ctx.globalAlpha = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(a.sx, a.sy);
  ctx.lineTo(x, y);
  ctx.stroke();
  ctx.font = `${44 * v.scale}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('👆', x, y - 4);
  ctx.globalAlpha = 1;
  outlined('SWIPE TO SHOOT!', W / 2, a.sy - 92 * v.scale, 24 * Math.max(0.75, v.scale), '#fde047');
}

// ==================== UI ====================

const el = {
  hud: $('hud'), dock: $('dock'), menu: $('menu'), summary: $('summary'), tip: $('tip'), streak: $('hud-streak'),
  score: $('hud-score'), goals: $('hud-goals'), clock: $('hud-clock'), clockLabel: $('hud-clock-label'),
};
const setText = (node, text) => {
  if (node.textContent !== String(text)) node.textContent = text;
};

function showTip(text) {
  el.tip.textContent = text;
  el.tip.classList.toggle('hidden', !text);
}

function buildDock() {
  el.dock.innerHTML = '';
  G.squad.forEach((p, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.style.setProperty('--c', p.def.superColor);
    b.innerHTML = `<div class="chip-fill"></div><span class="chip-emoji">${p.def.emoji}</span>` +
      `<span class="chip-name">${p.def.name}</span><span class="chip-super"></span>`;
    b.addEventListener('click', () => setActive(i));
    el.dock.appendChild(b);
  });
}

function setActive(i) {
  if (!G || G.attract || i >= G.squad.length || i === G.active) return;
  G.active = i;
  sfx.pop(600);
}

function updateHud() {
  const g = G;
  if (g.attract) return;
  setText(el.score, g.score);
  setText(el.goals, g.goals);
  if (g.mode === 'rush') {
    setText(el.clockLabel, 'TIME');
    setText(el.clock, Math.ceil(g.clock));
    el.clock.parentElement.classList.toggle('low', g.clock <= 10 && g.phase === 'play');
  } else {
    setText(el.clockLabel, 'KICK');
    setText(el.clock, `${Math.min(g.kickNo + 1, TOTAL_KICKS)}/${TOTAL_KICKS}`);
  }
  const showStreak = g.streak >= 2 && !el.tip.textContent;
  el.streak.classList.toggle('hidden', !showStreak);
  if (showStreak) setText(el.streak, `🔥 ${g.streak} in a row!  x${comboMultiplier(g.streak + 1)} next`);
  g.squad.forEach((p, i) => {
    const chip = el.dock.children[i];
    if (!chip) return;
    const ready = p.meter >= 100;
    chip.classList.toggle('active', i === g.active);
    chip.classList.toggle('ready', ready);
    chip.firstChild.style.height = `${p.meter}%`;
    setText(chip.lastChild, ready ? 'SUPER READY!' : p.def.superName);
  });
}

function startMatch(mode) {
  sfx.unlock();
  app.screen = 'play';
  G = newMatch(mode);
  buildDock();
  el.menu.classList.add('hidden');
  el.summary.classList.add('hidden');
  el.hud.classList.remove('hidden');
  el.dock.classList.remove('hidden');
  updateHud();
}

function showMenu() {
  app.screen = 'menu';
  G = newMatch('rush', true);
  for (const node of [el.hud, el.dock, el.summary, el.tip, el.streak]) node.classList.add('hidden');
  el.menu.classList.remove('hidden');
  refreshMenu();
}

function showSummary(g) {
  app.screen = 'summary';
  g.phase = 'done';
  const prev = app.best[g.mode] || 0;
  const isBest = g.score > prev;
  if (isBest) {
    app.best[g.mode] = g.score;
    persist();
  }
  const stars = starRating(g.mode, g.score);
  $('sum-title').textContent = stars === 3 ? 'SUPERSTAR!' : stars === 2 ? 'GREAT GAME!' : stars === 1 ? 'NICE KICKING!' : 'GOOD TRY!';
  $('sum-stars').innerHTML = [1, 2, 3].map((n) => `<span class="${n <= stars ? '' : 'off'}">⭐</span>`).join('');
  $('sum-score').textContent = g.score;
  $('sum-best').textContent = isBest && g.score > 0 ? '🎉 NEW BEST SCORE!' : `Best: ${Math.max(prev, g.score)}`;
  $('sum-best').classList.toggle('new', isBest && g.score > 0);
  $('sum-goals').textContent = g.goals;
  $('sum-streak').textContent = g.bestStreak;
  $('sum-supers').textContent = g.supers;
  for (const node of [el.hud, el.dock, el.tip, el.streak]) node.classList.add('hidden');
  el.summary.classList.remove('hidden');
  if (stars > 0) sfx.goalFanfare();
}

// ----- Menu -----
function buildMenu() {
  const teamRow = $('team-row');
  for (const t of TEAMS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'team-btn';
    b.dataset.id = t.id;
    b.innerHTML = `<span class="shirt" style="background:${t.primary}">${t.emoji}</span>${t.name.split(' ')[1]}`;
    b.addEventListener('click', () => {
      app.teamId = t.id;
      G.team = t;
      sfx.pop(520);
      persist();
      refreshMenu();
    });
    teamRow.appendChild(b);
  }
  const roster = $('roster');
  for (const p of PLAYERS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'player';
    b.dataset.id = p.id;
    const bar = (label, val) => `<div class="stat">${label}<div class="bar"><i style="width:${val * 20}%"></i></div></div>`;
    b.innerHTML = `<span class="pick"></span><span class="face" style="background:${p.hair}">${p.emoji}</span>` +
      `<span class="name">${p.name}</span><span class="super" style="color:${p.superColor}">${p.superName}</span>` +
      `<div class="stats">${bar('POWER', p.stats.power)}${bar('CURVE', p.stats.curve)}${bar('AIM', p.stats.aim)}</div>`;
    b.addEventListener('click', () => togglePlayer(p));
    roster.appendChild(b);
  }
  $('btn-rush').addEventListener('click', () => startMatch('rush'));
  $('btn-freekick').addEventListener('click', () => startMatch('freekick'));
}

function togglePlayer(p) {
  sfx.unlock();
  const ids = app.squadIds;
  const at = ids.indexOf(p.id);
  if (at >= 0) ids.splice(at, 1);
  else {
    if (ids.length >= 3) ids.shift();
    ids.push(p.id);
  }
  sfx.pop(at >= 0 ? 380 : 640);
  $('super-info').innerHTML = `${p.emoji} <b style="color:${p.superColor}">${p.superName}:</b> ${p.superDesc}`;
  if (ids.length === 3) persist();
  refreshMenu();
}

function refreshMenu() {
  for (const b of $('team-row').children) b.classList.toggle('selected', b.dataset.id === app.teamId);
  for (const b of $('roster').children) {
    const at = app.squadIds.indexOf(b.dataset.id);
    b.classList.toggle('selected', at >= 0);
    b.firstChild.textContent = at >= 0 ? at + 1 : '';
  }
  const full = app.squadIds.length === 3;
  $('squad-count').textContent = full ? '3 / 3 ✓' : `Pick ${3 - app.squadIds.length} more`;
  $('squad-count').classList.toggle('short', !full);
  $('btn-rush').disabled = !full;
  $('btn-freekick').disabled = !full;
  $('best-rush').textContent = app.best.rush ? `🏆 Best: ${app.best.rush}` : '';
  $('best-freekick').textContent = app.best.freekick ? `🏆 Best: ${app.best.freekick}` : '';
  if (!$('super-info').textContent) {
    $('super-info').innerHTML = 'Score goals to charge each player’s <b>Super Shot</b>. Tap a player to see theirs!';
  }
}

function syncMute() {
  $('btn-mute').textContent = app.muted ? '🔇' : '🔊';
}

// ==================== INPUT ====================

function pointerPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() };
}
let activePointer = null;

canvas.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  if (app.screen !== 'play' || G.phase !== 'play' || !G.ready || activePointer !== null) return;
  activePointer = e.pointerId;
  canvas.setPointerCapture?.(e.pointerId);
  G.swipe = [pointerPos(e)];
  e.preventDefault();
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== activePointer || !G.swipe) return;
  G.swipe.push(pointerPos(e));
  // Only the last part of a long, slow drag counts as the flick.
  const now = performance.now();
  while (G.swipe.length > 2 && now - G.swipe[0].t > 450) G.swipe.shift();
});
function endSwipe(e, cancelled) {
  if (e.pointerId !== activePointer) return;
  activePointer = null;
  const pts = G.swipe;
  G.swipe = null;
  if (cancelled || !pts || G.phase !== 'play' || !G.ready) return;
  pts.push(pointerPos(e));
  const params = swipeToShot({ points: pts, view: view(), ballX: G.level.x, player: G.squad[G.active].def });
  if (params) shoot(params);
}
canvas.addEventListener('pointerup', (e) => endSwipe(e, false));
canvas.addEventListener('pointercancel', (e) => endSwipe(e, true));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  if (app.screen !== 'play') return;
  if (e.key >= '1' && e.key <= '3') setActive(Number(e.key) - 1);
  if (e.key === 'Escape') showMenu();
});

$('btn-home').addEventListener('click', showMenu);
$('btn-menu').addEventListener('click', showMenu);
$('btn-again').addEventListener('click', () => startMatch(G.mode));
$('btn-mute').addEventListener('click', () => {
  app.muted = !app.muted;
  sfx.setMuted(app.muted);
  if (!app.muted) sfx.unlock();
  persist();
  syncMute();
});

// ==================== BOOT ====================

function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = Math.max(1, window.innerWidth);
  H = Math.max(1, window.innerHeight);
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => {
  lastTs = 0;
});

let lastTs = 0;
function frame(ts) {
  const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0;
  lastTs = ts;
  if (!document.hidden) {
    if (app.screen !== 'summary') update(dt);
    updateHud();
    render();
  }
  requestAnimationFrame(frame);
}

resize();
buildMenu();
syncMute();
showMenu();
requestAnimationFrame(frame);

// Handy for automated play-testing.
window.__sks = { get game() { return G; }, app, shoot };
