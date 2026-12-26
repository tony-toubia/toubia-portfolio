// Super Kick Squad — a one-finger, behind-the-ball soccer shooting game.
// Swipe (or tap the goal) to shoot. Two modes: Goal Rush and Free Kicks.
// Rules live in core.mjs, the 3D picture in stage.mjs; this file runs the match,
// the menus and the 2D overlay (banners, points, swipe trail).

import {
  FIELD, PLAYERS, TEAMS, RUSH_SECONDS, GOALS_PER_WAVE, TOTAL_KICKS, FREE_KICK_LEVELS, TARGET_SPOTS,
  getPlayer, getTeam, validateSquad, clamp, makeView, swipeToShot, makeShot, ballPos,
  classifyArrival, keeperCanSave, isTopBins, comboMultiplier, goalPoints, starRating, rushWave,
} from './core.mjs';
import { SoundFX } from './audio.mjs';
import { createStage } from './stage.mjs';
import { loadModels } from './models.mjs';

const TAU = Math.PI * 2;
const { GOAL_HALF, NET_DEPTH, BALL_R, BLOCKER_H, BLOCKER_HALF } = FIELD;
const FONT = "'Lilita One', ui-rounded, 'Trebuchet MS', sans-serif";
const STORAGE_KEY = 'super-kick-squad-v2';
const $ = (id) => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);

const canvas = $('overlay-canvas'); // 2D layer on top of the 3D stage; takes the swipes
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

let stage = null;
let faces = {}; // player id -> rendered head shot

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
    texts: [], banner: null, shake: 0, crowdHype: 0, mood: 0, swipe: null,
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
      for (const p of [{ x: k.x, y: g.level.dist }, ...g.blockers]) {
        stage.burst(p.x, p.y - 0.3, 1, g.level.dist, '#a5e8ff', 26, { size: 0.2 });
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
      life: 1, inNet: false,
    });
  }
  stage.kick(g, superId ? kicker.def.superColor : null);
  g.mood = 0;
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
      if (unstoppable) {
        bl.down = 4;
        stage.burst(bl.x, bl.y, 1, g.level.dist, b.color, 20, { size: 0.22 });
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

  const s = at(g, b.x, g.level.dist, b.z);
  addText(s.sx, s.sy - 10, `+${pts}`, '#fde047', 30);
  if (targetHit) addText(s.sx, s.sy - 44, '⭐ STAR BONUS!', '#f9a8d4', 20);
  else if (topBins) addText(s.sx, s.sy - 44, 'TOP CORNER!', '#7dd3fc', 20);
  stage.goal(g, b, v);
  sfx.net();
  sfx.cheer(g.streak >= 3 ? 1 : 0.7);
  setBanner(g.streak >= 3 ? `GOAL! x${comboMultiplier(g.streak)}` : 'GOAL!', g.team.secondary, 0.7);
  g.shake = Math.max(g.shake, 6);
  g.mood = 1.1;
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
    const s = at(g, b.x, b.y, b.z);
    addText(s.sx, s.sy - 20, label, '#fff', 22);
  }
  if (!scored && !b.superId) {
    const p = g.squad[b.kicker];
    p.meter = Math.min(100, p.meter + 8);
  }
  b.group.pending--;
  if (scored) b.group.goals++;
  if (b.group.pending > 0) return;
  if (b.group.goals === 0) {
    g.streak = 0;
    if (g.mode === 'freekick') g.mood = -1.1;
    sfx.aww();
  }
  if (g.mode === 'freekick') g.kickWait = b.group.goals ? 1.5 : 1.1;
}

// ==================== UPDATE ====================

function update(dt) {
  const g = G;
  // Free kicks: a beat of slow motion as a super shot reaches the goal.
  if (g.mode === 'freekick' && g.balls.some((b) => b.superId && b.state === 'fly' && b.t > 0.55)) dt *= 0.42;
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
  g.mood = g.mood > 0 ? Math.max(0, g.mood - dt) : Math.min(0, g.mood + dt);
  if (g.banner && (g.banner.t += dt) > g.banner.dur) g.banner = null;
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

// Screen position of a spot in the match.
const at = (g, x, y, z) => stage.screenOf(x, y, z, g.level.dist);

function addText(x, y, text, color, size) {
  const margin = Math.min(W / 2, text.length * size * 0.36);
  G.texts.push({ x: clamp(x, margin, W - margin), y, text, color, size, life: 1.1 });
}
function setBanner(text, color, dur) {
  G.banner = { text, color, dur, t: 0 };
}

// ==================== 2D OVERLAY ====================

function renderOverlay() {
  const g = G;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (app.screen !== 'play') return;
  const v = view();
  if (g.freeze > 0) drawFreezeTimer(g, v);
  drawSwipe(g);
  drawTexts(g, v);
  if (g.phase === 'play' && g.ready && !g.banner && !app.hintSeen) drawHint(g, v);
}

function drawFreezeTimer(g, v) {
  const p = at(g, 0, g.level.dist, FIELD.GOAL_H + 0.65);
  const w = 130 * v.scale;
  const bar = (len, color) => {
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.sx - w / 2, p.sy);
    ctx.lineTo(p.sx - w / 2 + len, p.sy);
    ctx.stroke();
  };
  ctx.lineWidth = 13;
  bar(w, 'rgba(8,15,40,0.75)');
  ctx.lineWidth = 8;
  bar(w * (g.freeze / 7), '#7dd3fc');
}

// A comet that follows the finger, in the kicker's colour.
function drawSwipe(g) {
  const pts = g.swipe;
  if (!pts || pts.length < 2) return;
  const color = g.squad[g.active].def.superColor;
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighter';
  for (const [width, alpha, col] of [[26, 0.16, color], [13, 0.45, color], [5, 0.95, '#ffffff']]) {
    ctx.strokeStyle = col;
    for (let i = 1; i < pts.length; i++) {
      const k = i / (pts.length - 1);
      ctx.globalAlpha = alpha * (0.25 + 0.75 * k);
      ctx.lineWidth = width * (0.2 + 0.8 * k);
      ctx.beginPath();
      ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
      ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function outlined(text, x, y, size, color) {
  ctx.font = `${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(4, size * 0.2);
  ctx.strokeStyle = 'rgba(8,15,40,0.92)';
  ctx.strokeText(text, x, y + size * 0.07); // chunky drop edge
  ctx.strokeText(text, x, y);
  const fill = ctx.createLinearGradient(0, y - size * 0.45, 0, y + size * 0.45);
  fill.addColorStop(0.1, '#ffffff');
  fill.addColorStop(0.75, color);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

function drawTexts(g, v) {
  const sc = Math.max(0.75, v.scale);
  for (const t of g.texts) {
    const pop = Math.min(1, (1.1 - t.life) / 0.12);
    ctx.globalAlpha = clamp(t.life * 2.5, 0, 1);
    outlined(t.text, t.x, t.y, t.size * sc * (0.5 + 0.5 * pop), t.color);
  }
  ctx.globalAlpha = 1;
  let banner = g.banner;
  if (g.phase === 'intro') banner = { text: 'READY?', color: '#a5d8ff', t: 1 - g.phaseT, dur: 1 };
  if (!banner) return;
  // Overshoot, then settle, with a slight tilt.
  const t = Math.min(1, banner.t / 0.24);
  const pop = 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
  let size = 66 * sc;
  ctx.font = `${size}px ${FONT}`;
  size *= Math.min(1, (W * 0.88) / ctx.measureText(banner.text).width) * Math.max(0.05, pop);
  ctx.save();
  ctx.globalAlpha = clamp((banner.dur - banner.t) * 5, 0, 1);
  // On tall screens there is empty grass below the ball; keep clear of the goal.
  ctx.translate(W / 2, H > W ? H * 0.765 : v.horizon + 165 * v.scale);
  ctx.rotate(-0.045);
  outlined(banner.text, 0, 0, size, banner.color);
  ctx.restore();
}

// A finger showing first-time players how to shoot.
function drawHint(g, v) {
  const t = (g.time * 0.8) % 1;
  const a = at(g, g.level.x, 0, BALL_R);
  const b = at(g, 2.2, g.level.dist, 1.8);
  const e = Math.min(1, t / 0.7);
  const x = a.sx + (b.sx - a.sx) * e;
  const y = a.sy + (b.sy - a.sy) * e;
  const fade = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
  const line = ctx.createLinearGradient(a.sx, a.sy, x, y + 0.01);
  line.addColorStop(0, 'rgba(255,255,255,0)');
  line.addColorStop(1, 'rgba(255,255,255,0.95)');
  ctx.globalAlpha = fade;
  ctx.strokeStyle = line;
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(a.sx, a.sy);
  ctx.lineTo(x, y);
  ctx.stroke();
  ctx.font = `${50 * v.scale}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('👆', x, y - 4);
  ctx.globalAlpha = 1;
  outlined('SWIPE TO SHOOT!', W / 2, H > W ? H * 0.765 : a.sy - 120 * v.scale, 32 * Math.max(0.75, v.scale), '#fde047');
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
    b.innerHTML = `<div class="chip-fill"></div><img class="chip-face" alt="" src="${faces[p.def.id]}">` +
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
  stage.setTeam(getTeam(app.teamId));
  stage.setTheme(mode === 'rush' ? 'sunset' : 'night');
  stage.newMatch();
  sfx.ambience(true);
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
  stage.setTheme('sunset');
  sfx.ambience(false);
  G = newMatch('rush', true);
  for (const node of [el.hud, el.dock, el.summary, el.tip, el.streak]) node.classList.add('hidden');
  el.menu.classList.remove('hidden');
  refreshMenu();
}

function showSummary(g) {
  app.screen = 'summary';
  app.stars = starRating(g.mode, g.score);
  g.phase = 'done';
  const prev = app.best[g.mode] || 0;
  const isBest = g.score > prev;
  if (isBest) {
    app.best[g.mode] = g.score;
    persist();
  }
  const stars = app.stars;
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
      stage.setTeam(t);
      app.squadIds.forEach((id) => stage.wave(id));
      takePortraits();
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
    b.innerHTML = `<span class="pick"></span><span class="face" style="--c:${p.superColor}"><img alt=""></span>` +
      `<span class="name">${p.name}</span><span class="super" style="color:${p.superColor}">${p.superName}</span>` +
      `<div class="stats">${bar('PWR', p.stats.power)}${bar('CRV', p.stats.curve)}${bar('AIM', p.stats.aim)}</div>`;
    b.addEventListener('click', () => togglePlayer(p));
    roster.appendChild(b);
  }
  $('btn-rush').addEventListener('click', () => startMatch('rush'));
  $('btn-freekick').addEventListener('click', () => startMatch('freekick'));
}

function takePortraits() {
  faces = stage.portraits();
  for (const b of $('roster').children) b.querySelector('img').src = faces[b.dataset.id];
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
  if (at < 0) stage.wave(p.id);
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
  stage.resize(W, H);
}

// The part of the screen the menu or results card leaves open for the squad.
function openArea() {
  const r = (app.screen === 'menu' ? el.menu : el.summary).querySelector('.card').getBoundingClientRect();
  if (r.left > W * 0.3) return { x: 0, y: 0, w: r.left, h: H };
  const top = app.screen === 'menu' ? 62 : 20;
  return { x: 0, y: top, w: W, h: Math.max(60, r.top - top) };
}

let lastTs = 0;
function frame(ts) {
  const ms = lastTs ? ts - lastTs : 16;
  const dt = lastTs ? Math.min(0.05, ms / 1000) : 0;
  lastTs = ts;
  if (!document.hidden) {
    const playing = app.screen === 'play';
    if (playing) update(dt);
    updateHud();
    const hero = app.screen === 'play' ? null : { ids: app.squadIds, mood: app.screen === 'summary' && app.stars > 1 ? 'win' : 'menu', free: openArea() };
    stage.render({ g: G, hero, dt, frameMs: ms });
    renderOverlay();
  }
  requestAnimationFrame(frame);
}

async function boot() {
  const models = loadModels();
  models.catch(() => {}); // reported below
  // Shirts, boards and banners are drawn with this font, so wait for it briefly.
  await Promise.race([document.fonts.load("40px 'Lilita One'"), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  try {
    await models;
  } catch (err) {
    console.error(err);
    $('loading').textContent = 'The players could not be loaded. Check your connection and try again.';
    return;
  }
  try {
    stage = createStage($('stage-canvas'), getTeam(app.teamId));
  } catch (err) {
    console.error(err);
    $('loading').textContent = 'This game needs 3D graphics (WebGL), and this browser has them switched off.';
    return;
  }
  resize();
  buildMenu();
  syncMute();
  takePortraits();
  showMenu();
  stage.warmUp();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    lastTs = 0;
    sfx.ambience(!document.hidden && app.screen === 'play');
  });
  requestAnimationFrame((ts) => {
    frame(ts);
    $('loading').classList.add('gone');
  });
  // Handy for automated play-testing.
  window.__sks = { get game() { return G; }, app, shoot, stage };
}
boot();
