// Super Kick Squad — Full interactive Canvas 2D arcade soccer game.
// Supports Half-Field Blitz & Free Kick Frenzy on mobile, tablet, and desktop.

import {
  PITCH,
  PLAYERS,
  TEAM_PRESETS,
  DEFAULT_SQUAD,
  GAME_MODES,
  FREE_KICK_SPOTS,
  getPlayerById,
  getTeamById,
  validateSquad,
  clamp,
  dist,
  computeShotVelocity,
  checkGoalScored,
  stepBallPhysics,
  computeSuperChargeGain,
  computeStarRating,
} from './core.mjs';
import { SoundFX } from './audio.mjs';

const STORAGE_KEY = 'super-kick-squad-v1';

// ==================== PERSISTENCE ====================
function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

function writeSave(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

// ==================== MAIN GAME CLASS ====================
class SuperKickSquadGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.sfx = new SoundFX();

    // DOM elements
    this.elHud = document.getElementById('hud');
    this.elHint = document.getElementById('game-hint');
    this.elControls = document.getElementById('controls-bar');
    this.elSetup = document.getElementById('setup-screen');
    this.elSummary = document.getElementById('summary-screen');
    this.elSquadDock = document.getElementById('squad-dock');

    this.elGoals = document.getElementById('hud-goals');
    this.elClock = document.getElementById('hud-clock');
    this.elClockLabel = document.getElementById('hud-clock-label');
    this.elScore = document.getElementById('hud-score');
    this.elCombo = document.getElementById('hud-combo');

    this.elSuperFill = document.getElementById('super-meter-fill');
    this.elBtnSuper = document.getElementById('btn-super');
    this.elBtnSuperEmoji = document.getElementById('btn-super-emoji');
    this.elBtnSuperLabel = document.getElementById('btn-super-label');
    this.elBtnPass = document.getElementById('btn-pass');
    this.elBtnShoot = document.getElementById('btn-shoot');

    // Saved preferences
    const save = loadSave();
    this.mode = save.mode === 'freekick' ? 'freekick' : 'blitz';
    this.teamId = getTeamById(save.teamId).id;
    this.squadIds = validateSquad(save.squadIds || DEFAULT_SQUAD);
    this.bestScores = save.bestScores || { blitz: 0, freekick: 0 };
    this.muted = Boolean(save.muted);
    this.sfx.setMuted(this.muted);

    // Viewport transform
    this.view = { width: 800, height: 600, scale: 1, offsetX: 0, offsetY: 0, dpr: 1 };

    // High-level state: 'setup' | 'playing' | 'summary'
    this.screen = 'setup';
    this.time = 0;

    // Match state
    this.goals = 0;
    this.score = 0;
    this.combo = 0;
    this.supersUsed = 0;
    this.superMeter = 45; // Start nearly halfway charged so kids feel the magic fast!
    this.clockRemaining = GAME_MODES.blitz.durationSec;
    this.freeKickIndex = 0;
    this.freeKickPhase = 'ready'; // 'ready' | 'flight' | 'rebound' | 'celebrate' | 'next'
    this.freeKickTimer = 0;

    // Entities
    this.squad = [];
    this.activeIdx = 0;
    this.balls = [];
    this.keeper = null;
    this.defenders = [];
    this.targets = [];
    this.powerStars = [];
    this.particles = [];
    this.confetti = [];
    this.floatingTexts = [];
    this.crowd = this._generateCrowd();

    // Juice / effects
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.hitstop = 0;
    this.goalBanner = null; // { text, subtext, color, timer, maxTimer }
    this.netRipple = { timer: 0, x: PITCH.W / 2, strength: 0 };
    this.celebrateTimer = 0;
    this.starSpawnTimer = 4.5;

    // Input state
    this.keys = new Set();
    this.shootCharging = false;
    this.shootCharge = 0;
    this.joystick = { active: false, pointerId: null, originX: 0, originY: 0, dx: 0, dy: 0 };
    this.swipe = { active: false, pointerId: null, points: [], startX: 0, startY: 0, curX: 0, curY: 0 };

    // Init UI & Listeners
    this._buildSetupUI();
    this._bindEvents();
    this._resize();
    this._initAttractScene();

    // Start main loop
    this._lastTs = performance.now();
    requestAnimationFrame((ts) => this._loop(ts));
  }

  _persist() {
    writeSave({
      mode: this.mode,
      teamId: this.teamId,
      squadIds: this.squadIds,
      bestScores: this.bestScores,
      muted: this.muted,
    });
  }

  _generateCrowd() {
    const colors = ['#facc15', '#ef4444', '#38bdf8', '#a855f7', '#fb923c', '#ffffff', '#4ade80', '#f472b6'];
    const spectators = [];
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 28; i++) {
        spectators.push({
          x: 20 + i * 21 + (row % 2) * 10,
          y: 16 + row * 17,
          color: colors[(i * 7 + row * 3) % colors.length],
          phase: Math.random() * Math.PI * 2,
        });
      }
    }
    return spectators;
  }

  // ==================== SETUP UI ====================
  _buildSetupUI() {
    // Mode buttons
    const modeCards = document.querySelectorAll('.mode-card');
    modeCards.forEach((card) => {
      card.classList.toggle('selected', card.dataset.mode === this.mode);
      card.addEventListener('click', () => {
        this.sfx.unlock();
        this.sfx.pop(540);
        this.mode = card.dataset.mode;
        modeCards.forEach((c) => c.classList.toggle('selected', c.dataset.mode === this.mode));
        this._persist();
      });
    });

    this._updateBestBadges();

    // Team Jersey row
    const teamRow = document.getElementById('team-row');
    teamRow.innerHTML = '';
    TEAM_PRESETS.forEach((team) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'team-pill' + (team.id === this.teamId ? ' selected' : '');
      btn.dataset.team = team.id;
      btn.innerHTML = `
        <span class="team-swatch" style="background:${team.primary}"></span>
        <span>${team.emoji} ${team.name.split(' ')[1]}</span>
      `;
      btn.addEventListener('click', () => {
        this.sfx.unlock();
        this.sfx.pop(600);
        this.teamId = team.id;
        teamRow.querySelectorAll('.team-pill').forEach((el) =>
          el.classList.toggle('selected', el.dataset.team === this.teamId)
        );
        this._persist();
      });
      teamRow.appendChild(btn);
    });

    // Roster Grid (6 players, pick 3)
    const rosterGrid = document.getElementById('roster-grid');
    rosterGrid.innerHTML = '';
    PLAYERS.forEach((p) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'player-card';
      card.dataset.player = p.id;
      card.innerHTML = `
        <div class="player-check">✓</div>
        <div class="player-top">
          <div class="player-avatar" style="background:${p.accentColor}33; border-color:${p.accentColor}">${p.emoji}</div>
          <div class="player-meta">
            <div class="player-name">${p.name} <span style="opacity:.7;font-size:11px">#${p.number}</span></div>
            <div class="player-role">${p.role}</div>
          </div>
        </div>
        <div class="player-super">${p.superEmoji} ${p.superName}</div>
        <div class="player-super-desc">${p.superDesc}</div>
        <div class="player-stats">
          <span>SPD <b>${'★'.repeat(p.stats.speed)}</b></span>
          <span>PWR <b>${'★'.repeat(p.stats.power)}</b></span>
        </div>
      `;
      card.addEventListener('click', () => {
        this.sfx.unlock();
        this._toggleSquadPlayer(p.id);
      });
      rosterGrid.appendChild(card);
    });

    this._refreshRosterSelection();
    this._syncMuteButtons();
  }

  _toggleSquadPlayer(playerId) {
    const idx = this.squadIds.indexOf(playerId);
    if (idx !== -1) {
      // Keep at least 1 player selected while swapping, or allow deselect if >1
      if (this.squadIds.length > 1) {
        this.squadIds.splice(idx, 1);
        this.sfx.pop(420);
      }
    } else {
      if (this.squadIds.length >= 3) {
        // Replace oldest picked player so kids never get stuck!
        this.squadIds.shift();
      }
      this.squadIds.push(playerId);
      this.sfx.pop(660);
    }
    this._refreshRosterSelection();
    if (this.squadIds.length === 3) {
      this._persist();
    }
  }

  _refreshRosterSelection() {
    const cards = document.querySelectorAll('.player-card');
    cards.forEach((c) => {
      c.classList.toggle('selected', this.squadIds.includes(c.dataset.player));
    });
    const pill = document.getElementById('squad-count-pill');
    const playBtn = document.getElementById('btn-play');
    if (this.squadIds.length === 3) {
      pill.textContent = '3 / 3 Ready!';
      pill.style.borderColor = '#4ade80';
      pill.style.color = '#bbf7d0';
      playBtn.disabled = false;
    } else {
      pill.textContent = `Pick ${3 - this.squadIds.length} more`;
      pill.style.borderColor = '#facc15';
      pill.style.color = '#fef08a';
      playBtn.disabled = false; // Still clickable — auto-fills remaining slots!
    }
  }

  _updateBestBadges() {
    const b1 = document.getElementById('best-blitz');
    const b2 = document.getElementById('best-freekick');
    b1.textContent = this.bestScores.blitz > 0 ? `🏆 ${this.bestScores.blitz}` : '';
    b2.textContent = this.bestScores.freekick > 0 ? `🏆 ${this.bestScores.freekick}` : '';
  }

  _syncMuteButtons() {
    const icon = this.muted ? '🔇' : '🔊';
    document.getElementById('btn-mute').textContent = icon;
    document.getElementById('btn-setup-mute').textContent = icon;
  }

  // ==================== EVENTS & INPUT ====================
  _bindEvents() {
    window.addEventListener('resize', () => this._resize());

    // Setup buttons
    document.getElementById('btn-play').addEventListener('click', () => {
      this.sfx.unlock();
      this.squadIds = validateSquad(this.squadIds);
      this._persist();
      this.startMatch();
    });

    const toggleMute = () => {
      this.muted = !this.muted;
      this.sfx.setMuted(this.muted);
      if (!this.muted) {
        this.sfx.unlock();
        this.sfx.pop(580);
      }
      this._syncMuteButtons();
      this._persist();
    };
    document.getElementById('btn-mute').addEventListener('click', toggleMute);
    document.getElementById('btn-setup-mute').addEventListener('click', toggleMute);

    document.getElementById('btn-home').addEventListener('click', () => {
      this.sfx.pop(440);
      this.showSetup();
    });

    document.getElementById('btn-rematch').addEventListener('click', () => {
      this.sfx.unlock();
      this.startMatch();
    });

    document.getElementById('btn-change-squad').addEventListener('click', () => {
      this.sfx.pop(480);
      this.showSetup();
    });

    // Action Buttons (Touch + Mouse friendly)
    this.elBtnShoot.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.sfx.unlock();
      if (this.screen !== 'playing') return;
      if (this.mode === 'freekick') {
        this._autoFreeKickShoot(false);
      } else {
        this.shootCharging = true;
        this.shootCharge = 0.25;
        this.elBtnShoot.classList.add('charging', 'pressed');
      }
    });

    const releaseShoot = (e) => {
      if (!this.shootCharging) return;
      if (e) e.preventDefault();
      this.shootCharging = false;
      this.elBtnShoot.classList.remove('charging', 'pressed');
      if (this.screen === 'playing' && this.mode === 'blitz') {
        this._performBlitzShoot(this.shootCharge, false);
      }
      this.shootCharge = 0;
    };
    window.addEventListener('pointerup', releaseShoot);
    window.addEventListener('pointercancel', releaseShoot);

    this.elBtnPass.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.sfx.unlock();
      if (this.screen !== 'playing') return;
      this.elBtnPass.classList.add('pressed');
      if (this.mode === 'blitz') {
        this._passToNextTeammate();
      } else {
        this._switchActivePlayer((this.activeIdx + 1) % this.squad.length);
      }
    });
    this.elBtnPass.addEventListener('pointerup', () => this.elBtnPass.classList.remove('pressed'));
    this.elBtnPass.addEventListener('pointercancel', () => this.elBtnPass.classList.remove('pressed'));

    this.elBtnSuper.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.sfx.unlock();
      if (this.screen !== 'playing' || this.superMeter < 100) return;
      this._triggerSuperShot();
    });

    // Canvas Pointer Events (Joystick / Swipe-to-Shoot / Tap Teammate)
    this.canvas.addEventListener('pointerdown', (e) => this._onCanvasDown(e));
    this.canvas.addEventListener('pointermove', (e) => this._onCanvasMove(e));
    this.canvas.addEventListener('pointerup', (e) => this._onCanvasUp(e));
    this.canvas.addEventListener('pointercancel', (e) => this._onCanvasUp(e));

    // Keyboard controls for desktop play
    window.addEventListener('keydown', (e) => {
      if (this.screen !== 'playing') return;
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Tab', 'ShiftLeft', 'ShiftRight'].includes(code)) {
        e.preventDefault();
      }
      this.sfx.unlock();
      this.keys.add(code);

      if (code === 'Space' && !e.repeat) {
        if (this.mode === 'freekick') {
          this._autoFreeKickShoot(false);
        } else {
          this.shootCharging = true;
          this.shootCharge = 0.25;
          this.elBtnShoot.classList.add('charging');
        }
      }
      if ((code === 'KeyQ' || code === 'Tab') && !e.repeat) {
        if (this.mode === 'blitz') this._passToNextTeammate();
        else this._switchActivePlayer((this.activeIdx + 1) % this.squad.length);
      }
      if ((code === 'KeyE' || code === 'ShiftLeft' || code === 'ShiftRight') && !e.repeat) {
        if (this.superMeter >= 100) this._triggerSuperShot();
      }
      if (code === 'Digit1') this._selectOrPassTo(0);
      if (code === 'Digit2') this._selectOrPassTo(1);
      if (code === 'Digit3') this._selectOrPassTo(2);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space' && this.shootCharging) {
        this.shootCharging = false;
        this.elBtnShoot.classList.remove('charging');
        if (this.screen === 'playing' && this.mode === 'blitz') {
          this._performBlitzShoot(this.shootCharge, false);
        }
        this.shootCharge = 0;
      }
    });
  }

  _screenToPitch(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - this.view.offsetX) / this.view.scale,
      y: (sy - this.view.offsetY) / this.view.scale,
    };
  }

  _onCanvasDown(e) {
    if (this.screen !== 'playing') return;
    e.preventDefault();
    this.sfx.unlock();
    this.canvas.setPointerCapture(e.pointerId);

    const pt = this._screenToPitch(e.clientX, e.clientY);

    if (this.mode === 'freekick') {
      if (this.freeKickPhase === 'ready' || this.freeKickPhase === 'rebound') {
        this.swipe = {
          active: true,
          pointerId: e.pointerId,
          startX: pt.x,
          startY: pt.y,
          curX: pt.x,
          curY: pt.y,
          points: [{ x: pt.x, y: pt.y, t: performance.now() }],
        };
      }
      return;
    }

    // Half-Field Blitz:
    // 1) Did the player tap a teammate? Pass to them!
    for (let i = 0; i < this.squad.length; i++) {
      if (i === this.activeIdx) continue;
      const mate = this.squad[i];
      if (dist(pt.x, pt.y, mate.x, mate.y) < 42) {
        this._selectOrPassTo(i);
        return;
      }
    }

    // 2) Did the player start touching near the ball to flick-shoot?
    const mainBall = this.balls[0];
    const active = this.squad[this.activeIdx];
    if (mainBall && active && dist(pt.x, pt.y, mainBall.x, mainBall.y) < 52 && dist(active.x, active.y, mainBall.x, mainBall.y) < 90) {
      this.swipe = {
        active: true,
        pointerId: e.pointerId,
        startX: pt.x,
        startY: pt.y,
        curX: pt.x,
        curY: pt.y,
        points: [{ x: pt.x, y: pt.y, t: performance.now() }],
      };
      return;
    }

    // 3) Otherwise, start floating virtual joystick!
    if (!this.joystick.active) {
      this.joystick = {
        active: true,
        pointerId: e.pointerId,
        originX: pt.x,
        originY: pt.y,
        dx: 0,
        dy: 0,
      };
    }
  }

  _onCanvasMove(e) {
    if (this.screen !== 'playing') return;
    const pt = this._screenToPitch(e.clientX, e.clientY);

    if (this.swipe.active && this.swipe.pointerId === e.pointerId) {
      this.swipe.curX = pt.x;
      this.swipe.curY = pt.y;
      this.swipe.points.push({ x: pt.x, y: pt.y, t: performance.now() });
      if (this.swipe.points.length > 24) this.swipe.points.shift();
      return;
    }

    if (this.joystick.active && this.joystick.pointerId === e.pointerId) {
      const dx = pt.x - this.joystick.originX;
      const dy = pt.y - this.joystick.originY;
      const maxR = 62;
      const d = Math.hypot(dx, dy);
      if (d > maxR) {
        this.joystick.dx = (dx / d) * maxR;
        this.joystick.dy = (dy / d) * maxR;
      } else {
        this.joystick.dx = dx;
        this.joystick.dy = dy;
      }
    }
  }

  _onCanvasUp(e) {
    if (this.swipe.active && this.swipe.pointerId === e.pointerId) {
      const pts = this.swipe.points;
      this.swipe.active = false;
      this.swipe.pointerId = null;

      if (pts.length >= 2) {
        const first = pts[0];
        const last = pts[pts.length - 1];
        const dx = last.x - first.x;
        const dy = last.y - first.y;
        const swipeDist = Math.hypot(dx, dy);

        if (swipeDist > 26) {
          // Estimate curve from midpoint deviation
          const mid = pts[Math.floor(pts.length / 2)];
          const lineMidX = (first.x + last.x) / 2;
          const curveRaw = (mid.x - lineMidX) / 55;
          const curve = clamp(curveRaw, -1.1, 1.1);
          const power = clamp(swipeDist / 185, 0.45, 1.0);

          if (this.mode === 'freekick') {
            this._executeFreeKickSwipe(dx, dy, power, curve, false);
          } else if (dy < -18) {
            // Flick toward goal in Blitz!
            const mainBall = this.balls[0];
            if (mainBall) {
              const targetX = clamp(mainBall.x + dx * 2.2, PITCH.GOAL_LEFT - 20, PITCH.GOAL_RIGHT + 20);
              this._launchShotAt(mainBall, targetX, PITCH.GOAL_Y - 24, power, curve, false);
            }
          }
        } else if (this.mode === 'freekick' && this.freeKickPhase === 'rebound') {
          // Quick tap on rebound blasts it toward goal!
          this._autoFreeKickShoot(false);
        }
      }
    }

    if (this.joystick.active && this.joystick.pointerId === e.pointerId) {
      this.joystick.active = false;
      this.joystick.pointerId = null;
      this.joystick.dx = 0;
      this.joystick.dy = 0;
    }
  }

  _resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * dpr));

    const padTop = 58;
    const padBottom = 86;
    const availW = Math.max(240, rect.width - 12);
    const availH = Math.max(300, rect.height - padTop - padBottom);
    const scale = Math.min(availW / PITCH.W, availH / PITCH.H);

    this.view = {
      width: rect.width,
      height: rect.height,
      dpr,
      scale,
      offsetX: (rect.width - PITCH.W * scale) / 2,
      offsetY: padTop + (availH - PITCH.H * scale) / 2,
    };
  }

  // ==================== MATCH LIFECYCLE ====================
  _initAttractScene() {
    this._spawnSquadEntities();
    this._spawnKeeper();
    this._spawnBalls(PITCH.W / 2, 460);
    this.defenders = [];
    this.targets = [];
    this.powerStars = [];
  }

  showSetup() {
    this.screen = 'setup';
    this.elSetup.classList.remove('hidden');
    this.elSummary.classList.add('hidden');
    this.elHud.classList.add('hidden');
    this.elHint.classList.add('hidden');
    this.elControls.classList.add('hidden');
    this._updateBestBadges();
  }

  startMatch() {
    this.screen = 'playing';
    this.goals = 0;
    this.score = 0;
    this.combo = 0;
    this.supersUsed = 0;
    this.superMeter = 45;
    this.celebrateTimer = 0;
    this.goalBanner = null;
    this.particles = [];
    this.confetti = [];
    this.floatingTexts = [];
    this.powerStars = [];
    this.activeIdx = 0;
    this.shootCharging = false;
    this.shootCharge = 0;

    this.elSetup.classList.add('hidden');
    this.elSummary.classList.add('hidden');
    this.elHud.classList.remove('hidden');
    this.elControls.classList.remove('hidden');

    this._buildSquadDock();
    this._spawnSquadEntities();
    this._spawnKeeper();

    if (this.mode === 'blitz') {
      this.clockRemaining = GAME_MODES.blitz.durationSec;
      this.elClockLabel.textContent = 'TIME';
      this.elBtnPass.classList.remove('hidden');
      this.elBtnShoot.querySelector('.btn-text').textContent = 'SHOOT';
      this._setupBlitzKickoff();
      this._showHint('⚽ Drag to dribble • Tap SHOOT or swipe up to blast!');
    } else {
      this.freeKickIndex = 0;
      this.elClockLabel.textContent = 'KICK';
      this.elBtnPass.classList.add('hidden');
      this.elBtnShoot.querySelector('.btn-text').textContent = 'KICK!';
      this._setupFreeKickRound();
      this._showHint('🎯 Swipe toward the goal to bend your shot!');
    }

    this._updateHUD();
    this.sfx.whistle();
  }

  _showHint(text) {
    this.elHint.textContent = text;
    this.elHint.classList.remove('hidden');
    clearTimeout(this._hintTimeout);
    this._hintTimeout = setTimeout(() => {
      this.elHint.classList.add('hidden');
    }, 5200);
  }

  _finishMatch() {
    this.screen = 'summary';
    this.sfx.whistle();
    this._spawnConfetti(PITCH.W / 2, 260, 75);

    const prevBest = this.bestScores[this.mode] || 0;
    const isNewBest = this.score > prevBest && this.score > 0;
    if (isNewBest) {
      this.bestScores[this.mode] = this.score;
      this._persist();
    }

    const stars = computeStarRating(this.mode, this.goals, this.score);
    const team = getTeamById(this.teamId);

    document.getElementById('summary-stars').textContent = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);
    document.getElementById('summary-headline').textContent =
      stars === 3 ? 'SUPER CHAMPION!' : stars === 2 ? 'AWESOME STRIKER!' : 'GREAT EFFORT!';
    document.getElementById('summary-team').textContent = `${team.emoji} ${team.name}`;
    document.getElementById('sum-goals').textContent = String(this.goals);
    document.getElementById('sum-score').textContent = String(this.score);
    document.getElementById('sum-supers').textContent = String(this.supersUsed);
    document.getElementById('summary-new-best').classList.toggle('hidden', !isNewBest);

    this.elHud.classList.add('hidden');
    this.elHint.classList.add('hidden');
    this.elControls.classList.add('hidden');
    this.elSummary.classList.remove('hidden');
  }

  // ==================== ENTITY SPAWNING ====================
  _buildSquadDock() {
    this.elSquadDock.innerHTML = '';
    this.squadIds.forEach((id, idx) => {
      const p = getPlayerById(id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dock-player' + (idx === this.activeIdx ? ' active' : '');
      btn.innerHTML = `
        <span class="dock-num">#${p.number}</span>
        <span class="dock-emoji">${p.emoji}</span>
        <span class="dock-name">${p.name}</span>
      `;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.sfx.unlock();
        this._selectOrPassTo(idx);
      });
      this.elSquadDock.appendChild(btn);
    });
    this._updateSuperButtonUI();
  }

  _refreshSquadDock() {
    const btns = this.elSquadDock.querySelectorAll('.dock-player');
    btns.forEach((b, idx) => b.classList.toggle('active', idx === this.activeIdx));
    this._updateSuperButtonUI();
  }

  _updateSuperButtonUI() {
    const active = this.squad[this.activeIdx] ? this.squad[this.activeIdx].def : getPlayerById(this.squadIds[0]);
    const pct = clamp(this.superMeter, 0, 100);
    this.elSuperFill.style.width = `${pct}%`;
    this.elBtnSuperEmoji.textContent = active.superEmoji;
    this.elBtnSuperLabel.textContent = pct >= 100 ? 'SUPER!' : `${Math.floor(pct)}%`;
    const ready = pct >= 100;
    this.elBtnSuper.disabled = !ready;
    this.elBtnSuper.classList.toggle('ready', ready);
  }

  _spawnSquadEntities() {
    const startPositions = [
      { x: 300, y: 545 },
      { x: 148, y: 455 },
      { x: 452, y: 455 },
    ];
    this.squad = this.squadIds.map((id, idx) => {
      const def = getPlayerById(id);
      return {
        def,
        x: startPositions[idx].x,
        y: startPositions[idx].y,
        vx: 0,
        vy: 0,
        facing: -Math.PI / 2,
        stride: 0,
        kickAnim: 0,
        jumpPhase: 0,
        stunTimer: 0,
      };
    });
  }

  _spawnKeeper() {
    this.keeper = {
      x: PITCH.W / 2,
      y: PITCH.GOAL_Y + 26,
      vx: 0,
      diveTimer: 0,
      diveDir: 0,
      freezeTimer: 0,
      stunTimer: 0,
      radius: 24,
    };
  }

  _spawnBalls(x, y) {
    this.balls = [
      {
        x,
        y,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        spin: 0,
        rot: 0,
        radius: PITCH.BALL_RADIUS,
        ownerIdx: this.mode === 'blitz' ? this.activeIdx : -1,
        pickupCooldown: 0,
        superId: null,
        superColor: null,
        scored: false,
        trail: [],
      },
    ];
  }

  _setupBlitzKickoff() {
    const spots = [
      { x: 300, y: 545 },
      { x: 145, y: 430 },
      { x: 455, y: 430 },
    ];
    this.squad.forEach((p, idx) => {
      const slot = idx === this.activeIdx ? 0 : idx < this.activeIdx ? idx + 1 : idx;
      p.x = spots[slot].x;
      p.y = spots[slot].y;
      p.vx = 0;
      p.vy = 0;
      p.stunTimer = 0;
    });

    this._spawnBalls(this.squad[this.activeIdx].x, this.squad[this.activeIdx].y - 24);
    this.balls[0].ownerIdx = this.activeIdx;

    // Reset keeper
    this.keeper.x = PITCH.W / 2;
    this.keeper.y = PITCH.GOAL_Y + 26;
    this.keeper.diveTimer = 0;
    this.keeper.stunTimer = 0;
    this.keeper.freezeTimer = 0;

    // 2 friendly arcade defenders patrolling the top third
    this.defenders = [
      { x: 215, y: 295, homeX: 215, homeY: 295, vx: 0, vy: 0, speed: 125, tackleCd: 0, freezeTimer: 0, stunTimer: 0, num: 5 },
      { x: 385, y: 360, homeX: 385, homeY: 360, vx: 0, vy: 0, speed: 135, tackleCd: 0, freezeTimer: 0, stunTimer: 0, num: 8 },
    ];

    // Ensure at least 1 power star on the field
    if (this.powerStars.length === 0) {
      this._spawnPowerStar();
    }
  }

  _spawnPowerStar() {
    if (this.powerStars.length >= 2) return;
    this.powerStars.push({
      x: 110 + Math.random() * 380,
      y: 280 + Math.random() * 340,
      pulse: Math.random() * Math.PI * 2,
      radius: 19,
    });
  }

  _setupFreeKickRound() {
    if (this.freeKickIndex >= FREE_KICK_SPOTS.length) {
      this._finishMatch();
      return;
    }

    const spot = FREE_KICK_SPOTS[this.freeKickIndex];
    this.freeKickPhase = 'ready';
    this.freeKickTimer = 0;

    // Position active player behind the ball, teammates cheering on sidelines
    this.squad.forEach((p, idx) => {
      if (idx === this.activeIdx) {
        p.x = spot.x;
        p.y = spot.y + 42;
        p.facing = -Math.PI / 2;
      } else {
        const side = idx % 2 === 0 ? 78 : 522;
        p.x = side;
        p.y = 560 + idx * 35;
        p.facing = -Math.PI / 2;
      }
      p.vx = 0;
      p.vy = 0;
    });

    this._spawnBalls(spot.x, spot.y);
    this.balls[0].ownerIdx = -1;

    // Keeper reset
    this.keeper.x = PITCH.W / 2;
    this.keeper.y = PITCH.GOAL_Y + 26;
    this.keeper.diveTimer = 0;
    this.keeper.freezeTimer = 0;
    this.keeper.stunTimer = 0;

    // Build defender wall between ball and goal
    this.defenders = [];
    if (spot.wallCount > 0) {
      const wallY = spot.y - (spot.y - PITCH.GOAL_Y) * 0.44;
      const wallCenterX = spot.x + (PITCH.W / 2 - spot.x) * 0.45;
      const spacing = 42;
      const startX = wallCenterX - ((spot.wallCount - 1) * spacing) / 2;
      for (let i = 0; i < spot.wallCount; i++) {
        this.defenders.push({
          x: clamp(startX + i * spacing, PITCH.FIELD_LEFT + 40, PITCH.FIELD_RIGHT - 40),
          y: wallY,
          homeX: startX + i * spacing,
          homeY: wallY,
          vx: 0,
          vy: 0,
          speed: 0,
          tackleCd: 0,
          freezeTimer: 0,
          stunTimer: 0,
          jumpPhase: 0,
          num: 12 + i,
          isWall: true,
        });
      }
    }

    // Spawn 2 spinning golden corner targets in the goal!
    this.targets = [
      { x: PITCH.GOAL_LEFT + 38, y: PITCH.GOAL_Y + 2, radius: 24, hit: false, spin: 0 },
      { x: PITCH.GOAL_RIGHT - 38, y: PITCH.GOAL_Y + 2, radius: 24, hit: false, spin: Math.PI },
    ];

    this._updateHUD();
  }

  // ==================== ACTIONS (PASS, SHOOT, SUPER) ====================
  _switchActivePlayer(idx) {
    if (idx < 0 || idx >= this.squad.length) return;
    const prevIdx = this.activeIdx;
    this.activeIdx = idx;
    this._refreshSquadDock();
    this.sfx.pop(620);

    if (this.mode === 'freekick' && this.freeKickPhase === 'ready') {
      // Swap positions so the chosen star steps up to the ball!
      const prev = this.squad[prevIdx];
      const next = this.squad[idx];
      const tx = prev.x;
      const ty = prev.y;
      prev.x = next.x;
      prev.y = next.y;
      next.x = tx;
      next.y = ty;
    }
  }

  _selectOrPassTo(targetIdx) {
    if (targetIdx === this.activeIdx) return;
    if (this.mode === 'freekick') {
      this._switchActivePlayer(targetIdx);
      return;
    }

    // In Blitz: if active player has the ball, pass it cleanly to teammate & switch!
    const mainBall = this.balls[0];
    const fromP = this.squad[this.activeIdx];
    const toP = this.squad[targetIdx];

    if (mainBall && mainBall.ownerIdx === this.activeIdx) {
      mainBall.ownerIdx = -1;
      mainBall.pickupCooldown = 0.12;
      const dx = toP.x - mainBall.x;
      const dy = toP.y - mainBall.y;
      const d = Math.hypot(dx, dy) || 1;
      const passSpeed = clamp(d * 2.5, 420, 680);
      mainBall.vx = (dx / d) * passSpeed;
      mainBall.vy = (dy / d) * passSpeed;
      mainBall.vz = 40;
      fromP.kickAnim = 0.2;
      this.sfx.pass();
      this._addSuperCharge(computeSuperChargeGain('pass', fromP.def));

      // Frosty's passive: passing briefly chills nearby defenders!
      if (fromP.def.id === 'frosty') {
        this.defenders.forEach((def) => {
          if (dist(def.x, def.y, fromP.x, fromP.y) < 160) {
            def.freezeTimer = Math.max(def.freezeTimer, 1.2);
          }
        });
      }
    }

    this.activeIdx = targetIdx;
    this._refreshSquadDock();
  }

  _passToNextTeammate() {
    this._selectOrPassTo((this.activeIdx + 1) % this.squad.length);
  }

  _addSuperCharge(amount) {
    const wasReady = this.superMeter >= 100;
    this.superMeter = clamp(this.superMeter + amount, 0, 100);
    if (!wasReady && this.superMeter >= 100) {
      this.sfx.starPickup();
      this._addFloatingText(PITCH.W / 2, PITCH.H - 170, '⚡ SUPER READY! ⚡', '#fde047', 22);
    }
    this._updateSuperButtonUI();
  }

  _performBlitzShoot(power, isSuper) {
    const active = this.squad[this.activeIdx];
    const mainBall = this.balls[0];
    if (!active || !mainBall) return;

    // Allow shooting if owning the ball OR close enough for a quick one-timer rebound smash!
    const nearBall = dist(active.x, active.y, mainBall.x, mainBall.y) < (isSuper ? 120 : 78);
    if (mainBall.ownerIdx !== this.activeIdx && !nearBall) {
      // If far away, just dash toward the ball!
      const dx = mainBall.x - active.x;
      const dy = mainBall.y - active.y;
      const d = Math.hypot(dx, dy) || 1;
      active.vx = (dx / d) * 420;
      active.vy = (dy / d) * 420;
      return;
    }

    // Aim smartly toward the open corner of the goal, biased by player input direction!
    const moveDir = this._getMoveInput();
    let aimX = PITCH.W / 2;
    if (Math.abs(moveDir.x) > 0.15) {
      aimX = PITCH.W / 2 + moveDir.x * (PITCH.GOAL_W * 0.44);
    } else if (active.def.id === 'nova' || isSuper) {
      // Pick the corner furthest from the goalkeeper
      aimX = this.keeper.x > PITCH.W / 2 ? PITCH.GOAL_LEFT + 38 : PITCH.GOAL_RIGHT - 38;
    } else {
      // Slight natural aim opposite the keeper
      aimX = this.keeper.x > PITCH.W / 2 ? PITCH.GOAL_LEFT + 55 : PITCH.GOAL_RIGHT - 55;
    }

    const curve = moveDir.x * 0.75;
    this._launchShotAt(mainBall, aimX, PITCH.GOAL_Y - 26, power, curve, isSuper);
  }

  _executeFreeKickSwipe(dx, dy, power, curve, isSuper) {
    const mainBall = this.balls[0];
    if (!mainBall) return;
    // Project swipe direction toward the goal line
    const aimScale = Math.abs(dy) > 10 ? Math.abs((mainBall.y - PITCH.GOAL_Y) / Math.min(-25, dy)) : 2.5;
    const rawTargetX = mainBall.x + dx * clamp(aimScale, 1.1, 3.8);
    const targetX = clamp(rawTargetX, PITCH.GOAL_LEFT - 45, PITCH.GOAL_RIGHT + 45);
    this._launchShotAt(mainBall, targetX, PITCH.GOAL_Y - 26, power, curve, isSuper);
    this.freeKickPhase = 'flight';
    this.freeKickTimer = 0;
  }

  _autoFreeKickShoot(isSuper) {
    if (this.freeKickPhase !== 'ready' && this.freeKickPhase !== 'rebound') return;
    const mainBall = this.balls[0];
    if (!mainBall) return;
    // Aim for the corner opposite the goalkeeper!
    const targetX = this.keeper.x > PITCH.W / 2 ? PITCH.GOAL_LEFT + 38 : PITCH.GOAL_RIGHT - 38;
    const curve = mainBall.x < PITCH.W / 2 ? 0.55 : -0.55;
    this._launchShotAt(mainBall, targetX, PITCH.GOAL_Y - 26, 0.9, curve, isSuper);
    this.freeKickPhase = 'flight';
    this.freeKickTimer = 0;
  }

  _triggerSuperShot() {
    if (this.superMeter < 100) return;
    if (this.mode === 'freekick') {
      if (this.freeKickPhase !== 'ready' && this.freeKickPhase !== 'rebound') return;
      this._autoFreeKickShoot(true);
    } else {
      this._performBlitzShoot(1.0, true);
    }
  }

  _launchShotAt(ball, targetX, targetY, power, curve, isSuper) {
    const active = this.squad[this.activeIdx];
    const player = active.def;

    // Snap ball slightly in front of kicker if super or close
    ball.ownerIdx = -1;
    ball.pickupCooldown = 0.24;
    ball.scored = false;
    active.kickAnim = 0.28;

    const shot = computeShotVelocity({
      fromX: ball.x,
      fromY: ball.y,
      targetX,
      targetY,
      power,
      curve,
      player,
      isSuper,
    });

    ball.vx = shot.vx;
    ball.vy = shot.vy;
    ball.vz = shot.vz;
    ball.spin = shot.spin;
    ball.radius = PITCH.BALL_RADIUS;
    ball.superId = isSuper ? player.superId : null;
    ball.superColor = isSuper ? player.superColor : null;

    if (isSuper) {
      this.superMeter = 0;
      this.supersUsed += 1;
      this.hitstop = 0.085;
      this.shakeTime = 0.28;
      this.shakeMag = 10;
      this.sfx.superShot(player.superId);
      this._updateSuperButtonUI();
      this._addFloatingText(
        active.x,
        active.y - 36,
        `${player.superEmoji} ${player.superName.toUpperCase()}!`,
        player.superColor,
        20
      );
      this._spawnBurst(ball.x, ball.y, player.superColor, 26, 280);

      // Special Super Shot Effects!
      if (player.superId === 'giant') {
        ball.radius = PITCH.BALL_RADIUS * 2.25;
      } else if (player.superId === 'freeze') {
        // Instantly send a frost wave that freezes keeper & defenders!
        this.keeper.freezeTimer = 2.6;
        this.defenders.forEach((d) => {
          d.freezeTimer = 2.6;
        });
        this._spawnBurst(this.keeper.x, this.keeper.y, '#7dd3fc', 22, 180);
      } else if (player.superId === 'triple') {
        // Spawn 2 extra electrified soccer balls fanning left & right!
        const angles = [-0.24, 0.24];
        const baseAngle = Math.atan2(ball.vy, ball.vx);
        const speed = Math.hypot(ball.vx, ball.vy);
        for (const offset of angles) {
          this.balls.push({
            x: ball.x,
            y: ball.y,
            z: ball.z + 4,
            vx: Math.cos(baseAngle + offset) * speed,
            vy: Math.sin(baseAngle + offset) * speed,
            vz: ball.vz,
            spin: offset * 240,
            rot: 0,
            radius: PITCH.BALL_RADIUS,
            ownerIdx: -1,
            pickupCooldown: 0.3,
            superId: 'triple',
            superColor: player.superColor,
            scored: false,
            trail: [],
          });
        }
      }
    } else {
      this.sfx.kick(power);
      this._spawnBurst(ball.x, ball.y, '#dcfce7', 10, 140);
      this._addSuperCharge(computeSuperChargeGain('shot', player));
    }

    // Trigger defender wall jump in Free Kick mode
    if (this.mode === 'freekick') {
      this.defenders.forEach((d) => {
        if (d.isWall && d.freezeTimer <= 0) d.jumpPhase = 0.55;
      });
    }
  }

  // ==================== UPDATE LOOP ====================
  _loop(ts) {
    const rawDt = Math.min(0.05, Math.max(0.001, (ts - this._lastTs) / 1000));
    this._lastTs = ts;
    this.time += rawDt;

    if (this.hitstop > 0) {
      this.hitstop -= rawDt;
    } else {
      this._update(rawDt);
    }

    this._render();
    requestAnimationFrame((nextTs) => this._loop(nextTs));
  }

  _getMoveInput() {
    let x = 0;
    let y = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) x -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) x += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) y -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) y += 1;

    if (this.joystick.active) {
      const mag = Math.hypot(this.joystick.dx, this.joystick.dy);
      if (mag > 6) {
        x = this.joystick.dx / 62;
        y = this.joystick.dy / 62;
      }
    }

    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  _update(dt) {
    // Always animate particles, confetti, banners & net ripple
    this._updateEffects(dt);

    if (this.screen !== 'playing') {
      // Gentle attract-mode idle bounce on setup screen
      if (this.keeper) {
        this.keeper.x = PITCH.W / 2 + Math.sin(this.time * 2.1) * 70;
      }
      return;
    }

    // Shoot charge bar
    if (this.shootCharging) {
      this.shootCharge = clamp(this.shootCharge + dt * 1.15, 0.25, 1.0);
    }

    // Celebration pause after a goal
    if (this.celebrateTimer > 0) {
      this.celebrateTimer -= dt;
      this.squad.forEach((p) => {
        p.jumpPhase += dt * 12;
      });
      if (this.celebrateTimer <= 0) {
        if (this.mode === 'blitz') {
          this._setupBlitzKickoff();
        } else {
          this.freeKickIndex += 1;
          this._setupFreeKickRound();
        }
      }
      // Still let balls settle inside the net
      this._updateBalls(dt);
      return;
    }

    // Mode timer / state
    if (this.mode === 'blitz') {
      this.clockRemaining -= dt;
      if (this.clockRemaining <= 0) {
        this.clockRemaining = 0;
        this._updateHUD();
        this._finishMatch();
        return;
      }
      // Passive trickle super charge + star spawns
      this._addSuperCharge(dt * 3.2);
      this.starSpawnTimer -= dt;
      if (this.starSpawnTimer <= 0) {
        this._spawnPowerStar();
        this.starSpawnTimer = 5.5;
      }
      this._updateBlitzPlayers(dt);
      this._updateDefenders(dt);
      this._updatePowerStars(dt);
    } else {
      this._updateFreeKickState(dt);
    }

    this._updateKeeper(dt);
    this._updateBalls(dt);
    this._updateHUD();
  }

  _updateBlitzPlayers(dt) {
    const move = this._getMoveInput();
    const active = this.squad[this.activeIdx];
    const mainBall = this.balls[0];

    this.squad.forEach((p, idx) => {
      if (p.kickAnim > 0) p.kickAnim -= dt;
      if (p.stunTimer > 0) p.stunTimer -= dt;

      const baseSpeed = 215 + p.def.stats.speed * 26;

      if (idx === this.activeIdx) {
        if (p.stunTimer <= 0) {
          p.vx = move.x * baseSpeed;
          p.vy = move.y * baseSpeed;
        } else {
          p.vx *= 0.85;
          p.vy *= 0.85;
        }
      } else {
        // Smart AI teammates make fun attacking support runs!
        const laneX = idx === 1 ? 150 : idx === 2 ? 450 : 300;
        const desiredX = clamp(laneX + Math.sin(this.time * 1.4 + idx * 2) * 55, 85, PITCH.W - 85);
        const desiredY = clamp((active ? active.y : 450) - 90 + Math.cos(this.time * 1.2 + idx) * 45, 225, 620);
        const dx = desiredX - p.x;
        const dy = desiredY - p.y;
        const d = Math.hypot(dx, dy);
        if (d > 16) {
          p.vx = (dx / d) * (baseSpeed * 0.68);
          p.vy = (dy / d) * (baseSpeed * 0.68);
        } else {
          p.vx *= 0.8;
          p.vy *= 0.8;
        }
      }

      p.x = clamp(p.x + p.vx * dt, PITCH.FIELD_LEFT + 20, PITCH.FIELD_RIGHT - 20);
      p.y = clamp(p.y + p.vy * dt, PITCH.FIELD_TOP + 38, PITCH.FIELD_BOTTOM - 22);

      const spd = Math.hypot(p.vx, p.vy);
      if (spd > 15) {
        p.facing = Math.atan2(p.vy, p.vx);
        p.stride += dt * (spd / 22);
      }

      // Ball pickup (dribble magnet!)
      if (mainBall && mainBall.ownerIdx === -1 && mainBall.pickupCooldown <= 0 && p.stunTimer <= 0) {
        const pickupR = p.def.id === 'nova' ? 46 : 36;
        if (dist(p.x, p.y, mainBall.x, mainBall.y) < pickupR && mainBall.z < 28) {
          mainBall.ownerIdx = idx;
          mainBall.superId = null;
          mainBall.superColor = null;
          mainBall.radius = PITCH.BALL_RADIUS;
          if (idx !== this.activeIdx) {
            this.activeIdx = idx;
            this._refreshSquadDock();
          }
        }
      }
    });
  }

  _updateDefenders(dt) {
    const mainBall = this.balls[0];
    this.defenders.forEach((d) => {
      if (d.tackleCd > 0) d.tackleCd -= dt;
      if (d.freezeTimer > 0) {
        d.freezeTimer -= dt;
        return;
      }
      if (d.stunTimer > 0) {
        d.stunTimer -= dt;
        return;
      }
      if (d.isWall) {
        if (d.jumpPhase > 0) d.jumpPhase = Math.max(0, d.jumpPhase - dt);
        return;
      }

      // Patrol toward ball if ball is in their half, else return near home
      let tx = d.homeX + Math.sin(this.time * 1.8 + d.num) * 58;
      let ty = d.homeY;
      if (mainBall && mainBall.y < 540) {
        const distToBall = dist(d.x, d.y, mainBall.x, mainBall.y);
        if (distToBall < 230) {
          tx = mainBall.x;
          ty = clamp(mainBall.y, 195, 520);
        }
      }

      const dx = tx - d.x;
      const dy = ty - d.y;
      const len = Math.hypot(dx, dy);
      if (len > 10) {
        d.vx = (dx / len) * d.speed;
        d.vy = (dy / len) * d.speed;
      } else {
        d.vx = 0;
        d.vy = 0;
      }
      d.x = clamp(d.x + d.vx * dt, PITCH.FIELD_LEFT + 34, PITCH.FIELD_RIGHT - 34);
      d.y = clamp(d.y + d.vy * dt, PITCH.FIELD_TOP + 62, 540);

      // Check tackle on ball carrier (fair & bouncy!)
      if (mainBall && mainBall.ownerIdx >= 0 && d.tackleCd <= 0) {
        const carrier = this.squad[mainBall.ownerIdx];
        if (carrier && dist(d.x, d.y, carrier.x, carrier.y) < 36) {
          d.tackleCd = 1.4;
          if (carrier.def.id === 'boomer') {
            // Boomer's Big Bounce passive shrugs off tackles!
            d.stunTimer = 1.1;
            this.sfx.block();
            this._spawnBurst(d.x, d.y, '#c084fc', 12, 160);
            this._addFloatingText(carrier.x, carrier.y - 30, 'BOUNCE! 💥', '#c084fc', 15);
          } else {
            mainBall.ownerIdx = -1;
            mainBall.pickupCooldown = 0.28;
            const angle = Math.atan2(carrier.y - d.y, carrier.x - d.x);
            mainBall.vx = Math.cos(angle) * 280;
            mainBall.vy = Math.sin(angle) * 280 + 80;
            mainBall.vz = 75;
            carrier.stunTimer = 0.35;
            this.sfx.block();
            this._spawnBurst(mainBall.x, mainBall.y, '#ffffff', 10, 120);
          }
        }
      }
    });
  }

  _updatePowerStars(dt) {
    const active = this.squad[this.activeIdx];
    for (let i = this.powerStars.length - 1; i >= 0; i--) {
      const s = this.powerStars[i];
      s.pulse += dt * 4.5;
      let collected = false;
      if (active && dist(active.x, active.y, s.x, s.y) < s.radius + 24) {
        collected = true;
      }
      for (const b of this.balls) {
        if (dist(b.x, b.y, s.x, s.y) < s.radius + b.radius + 4) {
          collected = true;
        }
      }
      if (collected) {
        this.powerStars.splice(i, 1);
        this.score += 50;
        this._addSuperCharge(computeSuperChargeGain('star', active ? active.def : null));
        this.sfx.starPickup();
        this._spawnBurst(s.x, s.y, '#fde047', 16, 170);
        this._addFloatingText(s.x, s.y - 12, '+SUPER! ⭐', '#fde047', 16);
      }
    }
  }

  _updateFreeKickState(dt) {
    // Animate targets
    this.targets.forEach((t) => {
      t.spin += dt * 3;
    });
    // Animate wall jump
    this.defenders.forEach((d) => {
      if (d.freezeTimer > 0) d.freezeTimer -= dt;
      if (d.jumpPhase > 0) d.jumpPhase = Math.max(0, d.jumpPhase - dt);
    });

    if (this.freeKickPhase === 'flight') {
      this.freeKickTimer += dt;
      const allSlow = this.balls.every((b) => Math.hypot(b.vx, b.vy) < 85);
      if (this.freeKickTimer > 2.3 || (this.freeKickTimer > 0.7 && allSlow)) {
        // Check if ball is still in front of goal for a fun rebound shot!
        const mainBall = this.balls[0];
        if (mainBall && mainBall.y > PITCH.GOAL_Y + 12 && mainBall.y < 620) {
          this.freeKickPhase = 'rebound';
          this.freeKickTimer = 1.65;
          this._addFloatingText(mainBall.x, mainBall.y - 26, 'REBOUND! KICK IT!', '#fde047', 17);
        } else {
          this._advanceFreeKickMiss();
        }
      }
    } else if (this.freeKickPhase === 'rebound') {
      this.freeKickTimer -= dt;
      if (this.freeKickTimer <= 0) {
        this._advanceFreeKickMiss();
      }
    }
  }

  _advanceFreeKickMiss() {
    this.combo = 0;
    this.freeKickIndex += 1;
    this._setupFreeKickRound();
  }

  _updateKeeper(dt) {
    const k = this.keeper;
    if (!k) return;
    if (k.freezeTimer > 0) {
      k.freezeTimer -= dt;
      return;
    }
    if (k.stunTimer > 0) {
      k.stunTimer -= dt;
      return;
    }
    if (k.diveTimer > 0) {
      k.diveTimer -= dt;
      k.x = clamp(k.x + k.diveDir * 250 * dt, PITCH.GOAL_LEFT + 26, PITCH.GOAL_RIGHT - 26);
      return;
    }

    // Track the fastest incoming ball heading toward the goal
    let threat = null;
    for (const b of this.balls) {
      if (b.vy < -140 && b.y > PITCH.GOAL_Y - 10 && b.y < 520) {
        if (!threat || b.y < threat.y) threat = b;
      }
    }

    const patrolSpeed = this.mode === 'freekick' ? 165 : 180;
    let targetX = PITCH.W / 2 + Math.sin(this.time * 2.2) * 65;

    if (threat) {
      // Predict where ball crosses goal line
      const timeToGoal = clamp((PITCH.GOAL_Y - threat.y) / threat.vy, 0, 0.9);
      targetX = clamp(threat.x + threat.vx * timeToGoal * 0.72, PITCH.GOAL_LEFT + 30, PITCH.GOAL_RIGHT - 30);

      // Trigger a dramatic dive when the ball gets close!
      if (threat.y < 290 && Math.abs(targetX - k.x) > 36) {
        k.diveTimer = 0.36;
        k.diveDir = Math.sign(targetX - k.x);
      }
    }

    const dx = targetX - k.x;
    if (Math.abs(dx) > 4) {
      k.x += clamp(dx, -patrolSpeed * dt, patrolSpeed * dt);
    }
    k.x = clamp(k.x, PITCH.GOAL_LEFT + 26, PITCH.GOAL_RIGHT - 26);
  }

  _updateBalls(dt) {
    for (const ball of this.balls) {
      if (ball.pickupCooldown > 0) ball.pickupCooldown -= dt;

      // Attached to dribbling player
      if (ball.ownerIdx >= 0 && this.squad[ball.ownerIdx]) {
        const p = this.squad[ball.ownerIdx];
        const dribbleDist = 26 + Math.sin(p.stride * 2) * 3;
        ball.x = p.x + Math.cos(p.facing) * dribbleDist;
        ball.y = p.y + Math.sin(p.facing) * dribbleDist;
        ball.z = 0;
        ball.vx = p.vx;
        ball.vy = p.vy;
        ball.vz = 0;
        ball.rot += Math.hypot(p.vx, p.vy) * dt * 0.08;
        ball.trail = [];
        continue;
      }

      // Record visual trail
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed > 180 || ball.superId) {
        ball.trail.push({ x: ball.x, y: ball.y - ball.z * 0.55, r: ball.radius, color: ball.superColor || '#ffffff' });
        if (ball.trail.length > (ball.superId ? 16 : 9)) ball.trail.shift();
      } else if (ball.trail.length > 0) {
        ball.trail.shift();
      }

      // Emit super shot particles while flying
      if (ball.superId && speed > 160 && Math.random() < 0.75) {
        this.particles.push({
          x: ball.x + (Math.random() - 0.5) * 14,
          y: ball.y - ball.z * 0.5 + (Math.random() - 0.5) * 14,
          vx: (Math.random() - 0.5) * 70,
          vy: (Math.random() - 0.5) * 70 + 30,
          life: 0.32,
          maxLife: 0.32,
          size: ball.superId === 'giant' ? 8 : 5,
          color: ball.superColor || '#fde047',
        });
      }

      // Step physics
      const events = stepBallPhysics(ball, dt, { keeperX: this.keeper ? this.keeper.x : PITCH.W / 2 });
      if (events.includes('post')) {
        this.sfx.postClang();
        this.shakeTime = 0.14;
        this.shakeMag = 5;
        this._spawnBurst(ball.x, ball.y, '#ffffff', 12, 160);
      }
      if (events.includes('net')) {
        this.netRipple = { timer: 0.45, x: ball.x, strength: 1.0 };
      }

      // Check Defender Wall / Defender collisions with flying ball
      for (const def of this.defenders) {
        if (def.stunTimer > 0) continue;
        const d = dist(ball.x, ball.y, def.x, def.y);
        const minD = ball.radius + 20;
        const blockHeight = def.isWall && def.jumpPhase > 0 ? 58 : 34;
        if (d < minD && ball.z < blockHeight) {
          if (ball.superId === 'meteor' || ball.superId === 'giant') {
            // Super power shots BLAST straight through defenders!
            def.stunTimer = 1.4;
            this.sfx.block();
            this._spawnBurst(def.x, def.y, ball.superColor, 18, 220);
            this._addFloatingText(def.x, def.y - 24, 'SMASH! 💥', ball.superColor, 16);
          } else if (ball.vy < -60) {
            // Deflect!
            const nx = (ball.x - def.x) / (d || 1);
            const ny = (ball.y - def.y) / (d || 1);
            ball.x = def.x + nx * (minD + 2);
            ball.y = def.y + ny * (minD + 2);
            ball.vx = nx * 280 + (Math.random() - 0.5) * 90;
            ball.vy = Math.abs(ny) * 260 + 110;
            ball.vz = 95;
            ball.superId = null;
            this.sfx.block();
            this._spawnBurst(ball.x, ball.y, '#e2e8f0', 10, 140);
          }
        }
      }

      // Check Goalkeeper save / block
      if (this.keeper && this.keeper.freezeTimer <= 0 && this.keeper.stunTimer <= 0 && !ball.scored) {
        const k = this.keeper;
        const reach = k.diveTimer > 0 ? k.radius + 14 : k.radius + 4;
        const d = dist(ball.x, ball.y, k.x, k.y);
        if (d < ball.radius + reach && ball.z < 76 && ball.vy < 40) {
          if (ball.superId === 'meteor' || ball.superId === 'giant') {
            // Meteor & Giant blast the goalie right back!
            k.stunTimer = 1.2;
            this.shakeTime = 0.2;
            this.shakeMag = 8;
            this.sfx.block();
            this._spawnBurst(k.x, k.y, ball.superColor, 20, 240);
            this._addFloatingText(k.x, k.y - 28, 'UNSTOPPABLE!', '#fde047', 16);
          } else {
            // Dramatic save producing a juicy live rebound!
            const nx = (ball.x - k.x) / (d || 1);
            ball.x = k.x + nx * (ball.radius + reach + 3);
            ball.y = k.y + ball.radius + 22;
            ball.vx = nx * 260 + (Math.random() - 0.5) * 140;
            ball.vy = 250 + Math.random() * 110;
            ball.vz = 110;
            ball.superId = null;
            this.sfx.block();
            this._spawnBurst(k.x, k.y, '#38bdf8', 14, 180);
            this._addFloatingText(k.x, k.y - 28, 'SAVED! REBOUND!', '#38bdf8', 15);
            this._addSuperCharge(computeSuperChargeGain('rebound', this.squad[this.activeIdx]?.def));
          }
        }
      }

      // Check Free Kick Bonus Targets
      if (this.mode === 'freekick') {
        for (const t of this.targets) {
          if (!t.hit && dist(ball.x, ball.y, t.x, t.y) < ball.radius + t.radius + 6) {
            t.hit = true;
            this.score += 150;
            this._addSuperCharge(computeSuperChargeGain('target', this.squad[this.activeIdx]?.def));
            this.sfx.starPickup();
            this._spawnBurst(t.x, t.y, '#facc15', 22, 220);
            this._addFloatingText(t.x, t.y - 16, 'BULLSEYE +150! 🎯', '#fde047', 18);
          }
        }
      }

      // Check GOAL SCORED!
      if (!ball.scored && this.celebrateTimer <= 0 && checkGoalScored(ball)) {
        ball.scored = true;
        this._onGoalScored(ball);
      }
    }
  }

  _onGoalScored(ball) {
    this.goals += 1;
    this.combo += 1;

    const isSuperGoal = Boolean(ball.superId);
    const basePoints = isSuperGoal ? 200 : 100;
    const comboBonus = (this.combo - 1) * 50;
    const totalPts = basePoints + comboBonus;
    this.score += totalPts;

    if (!isSuperGoal) {
      this._addSuperCharge(computeSuperChargeGain('goal', this.squad[this.activeIdx]?.def));
    }

    // Celebrate!
    this.celebrateTimer = 1.25;
    this.shakeTime = 0.3;
    this.shakeMag = isSuperGoal ? 11 : 7;
    this.netRipple = { timer: 0.7, x: ball.x, strength: isSuperGoal ? 1.5 : 1.0 };

    this.sfx.goalFanfare();
    this._spawnConfetti(PITCH.GOAL_LEFT + 20, PITCH.GOAL_Y, 28);
    this._spawnConfetti(PITCH.GOAL_RIGHT - 20, PITCH.GOAL_Y, 28);
    this._spawnBurst(ball.x, PITCH.GOAL_Y - 12, '#fde047', 24, 240);

    const activeName = this.squad[this.activeIdx]?.def.name || 'STRIKER';
    const headline = isSuperGoal
      ? 'SUPER GOAL!! ⚡'
      : this.combo >= 3
        ? `${this.combo}x ON FIRE!! 🔥`
        : 'GOAL!! ⚽';
    const subtext = `${activeName} +${totalPts} PTS`;

    this.goalBanner = {
      text: headline,
      subtext,
      color: isSuperGoal ? '#fde047' : '#4ade80',
      timer: 1.25,
      maxTimer: 1.25,
    };

    if (this.mode === 'freekick') {
      this.freeKickPhase = 'celebrate';
    }

    this._updateHUD();
  }

  _updateEffects(dt) {
    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
    if (this.netRipple.timer > 0) this.netRipple.timer = Math.max(0, this.netRipple.timer - dt);
    if (this.goalBanner) {
      this.goalBanner.timer -= dt;
      if (this.goalBanner.timer <= 0) this.goalBanner = null;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += 320 * dt;
      c.rot += c.vrot * dt;
      c.life -= dt;
      if (c.life <= 0) this.confetti.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= 42 * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  _spawnBurst(x, y, color, count = 14, speed = 180) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.85) * speed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.32 + Math.random() * 0.25,
        maxLife: 0.55,
        size: 3.5 + Math.random() * 4.5,
        color,
      });
    }
  }

  _spawnConfetti(x, y, count = 30) {
    const colors = ['#facc15', '#ef4444', '#38bdf8', '#4ade80', '#ec4899', '#a855f7', '#ffffff'];
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
      const spd = 160 + Math.random() * 280;
      this.confetti.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 60,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 12,
        w: 6 + Math.random() * 5,
        h: 4 + Math.random() * 4,
        color: colors[i % colors.length],
        life: 1.0 + Math.random() * 0.7,
      });
    }
  }

  _addFloatingText(x, y, text, color = '#ffffff', size = 18) {
    this.floatingTexts.push({ x, y, text, color, size, life: 1.05, maxLife: 1.05 });
  }

  _updateHUD() {
    this.elGoals.textContent = String(this.goals);
    this.elScore.textContent = String(this.score);

    if (this.mode === 'blitz') {
      const secs = Math.ceil(this.clockRemaining);
      const m = Math.floor(secs / 60);
      const s = secs % 60;
      this.elClock.textContent = `${m}:${String(s).padStart(2, '0')}`;
      this.elClock.style.color = secs <= 10 ? '#f87171' : '#ffffff';
    } else {
      const kickNum = Math.min(this.freeKickIndex + 1, FREE_KICK_SPOTS.length);
      this.elClock.textContent = `${kickNum}/${FREE_KICK_SPOTS.length}`;
      this.elClock.style.color = '#ffffff';
    }

    if (this.combo >= 2) {
      this.elCombo.textContent = `🔥 ${this.combo}x`;
      this.elCombo.classList.remove('hidden');
    } else {
      this.elCombo.classList.add('hidden');
    }

    this._updateSuperButtonUI();
  }

  // ==================== RENDERING ====================
  _render() {
    const ctx = this.ctx;
    const { width, height, dpr, scale, offsetX, offsetY } = this.view;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Seamless full-bleed lush green stadium surround
    ctx.fillStyle = '#15803d';
    ctx.fillRect(0, 0, width, height);

    // Subtle outer grass stripes across whole viewport
    ctx.fillStyle = '#166534';
    const outerStripe = 44 * scale;
    for (let y = (offsetY % (outerStripe * 2)) - outerStripe * 2; y < height + outerStripe; y += outerStripe * 2) {
      ctx.fillRect(0, y, width, outerStripe);
    }

    // Apply camera transform + screen shake
    let sx = 0;
    let sy = 0;
    if (this.shakeTime > 0) {
      sx = (Math.random() - 0.5) * 2 * this.shakeMag;
      sy = (Math.random() - 0.5) * 2 * this.shakeMag;
    }

    ctx.translate(offsetX + sx * scale, offsetY + sy * scale);
    ctx.scale(scale, scale);

    this._drawStadiumAndPitch(ctx);
    this._drawGoalNet(ctx, 'back');
    this._drawTargets(ctx);
    this._drawPowerStars(ctx);

    // Sort ground entities by Y so closer characters overlap cleanly
    const drawables = [];
    if (this.keeper) drawables.push({ y: this.keeper.y, fn: () => this._drawKeeper(ctx) });
    this.defenders.forEach((d) => drawables.push({ y: d.y, fn: () => this._drawDefender(ctx, d) }));
    this.squad.forEach((p, idx) => drawables.push({ y: p.y, fn: () => this._drawPlayer(ctx, p, idx === this.activeIdx) }));
    this.balls.forEach((b) => drawables.push({ y: b.y + 4, fn: () => this._drawBall(ctx, b) }));

    drawables.sort((a, b) => a.y - b.y);
    drawables.forEach((item) => item.fn());

    this._drawGoalNet(ctx, 'frame');
    this._drawAimGuides(ctx);
    this._drawParticlesAndConfetti(ctx);
    this._drawFloatingTexts(ctx);
    this._drawGoalBanner(ctx);

    ctx.restore();
  }

  _drawStadiumAndPitch(ctx) {
    // Stadium spectator stand along top
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(12, 4, PITCH.W - 24, 54, 14);
    ctx.fill();

    // Cheerful bobbing cartoon crowd
    const cheerBoost = this.celebrateTimer > 0 ? 5.5 : 1.5;
    for (const spec of this.crowd) {
      const bob = Math.abs(Math.sin(this.time * (this.celebrateTimer > 0 ? 11 : 3.2) + spec.phase)) * cheerBoost;
      ctx.fillStyle = spec.color;
      ctx.beginPath();
      ctx.arc(spec.x, spec.y + 8 - bob, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Advertising / Stadium ribbon boards
    const team = getTeamById(this.teamId);
    ctx.fillStyle = team.primary;
    ctx.fillRect(24, 54, PITCH.W - 48, 10);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`★ ${team.name.toUpperCase()} ARENA ★ SUPER KICK SQUAD ★`, PITCH.W / 2, 62);

    // Mowed pitch grass
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(PITCH.FIELD_LEFT - 12, PITCH.FIELD_TOP - 10, PITCH.FIELD_RIGHT - PITCH.FIELD_LEFT + 24, PITCH.FIELD_BOTTOM - PITCH.FIELD_TOP + 22, 16);
    ctx.clip();

    const stripeCount = 12;
    const stripeH = (PITCH.FIELD_BOTTOM - PITCH.FIELD_TOP + 32) / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#22c55e' : '#16a34a';
      ctx.fillRect(PITCH.FIELD_LEFT - 14, PITCH.FIELD_TOP - 12 + i * stripeH, PITCH.W, stripeH + 1);
    }
    ctx.restore();

    // Crisp white chalk lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = 4;
    ctx.strokeRect(
      PITCH.FIELD_LEFT,
      PITCH.FIELD_TOP,
      PITCH.FIELD_RIGHT - PITCH.FIELD_LEFT,
      PITCH.FIELD_BOTTOM - PITCH.FIELD_TOP
    );

    // Penalty Box
    ctx.strokeRect(
      PITCH.PENALTY_LEFT,
      PITCH.GOAL_Y,
      PITCH.PENALTY_RIGHT - PITCH.PENALTY_LEFT,
      PITCH.PENALTY_BOTTOM - PITCH.GOAL_Y
    );

    // 6-Yard Goal Box
    ctx.strokeRect(PITCH.GOAL_LEFT - 16, PITCH.GOAL_Y, PITCH.GOAL_W + 32, 82);

    // Penalty Spot
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(PITCH.W / 2, 265, 5, 0, Math.PI * 2);
    ctx.fill();

    // Penalty Arc
    ctx.beginPath();
    ctx.arc(PITCH.W / 2, 265, 84, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();

    // Halfway line & center circle near bottom
    ctx.beginPath();
    ctx.arc(PITCH.W / 2, PITCH.FIELD_BOTTOM, 95, Math.PI, Math.PI * 2);
    ctx.stroke();

    // Fluttering Corner Flags
    const corners = [
      { x: PITCH.FIELD_LEFT, y: PITCH.FIELD_TOP },
      { x: PITCH.FIELD_RIGHT, y: PITCH.FIELD_TOP },
    ];
    for (const c of corners) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(c.x, c.y - 22);
      ctx.stroke();

      const wave = Math.sin(this.time * 7) * 3;
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - 22);
      ctx.lineTo(c.x + 15, c.y - 17 + wave);
      ctx.lineTo(c.x, c.y - 12);
      ctx.closePath();
      ctx.fill();
    }
  }

  _drawGoalNet(ctx, pass) {
    const gx = PITCH.GOAL_LEFT;
    const gw = PITCH.GOAL_W;
    const gy = PITCH.GOAL_Y;
    const topY = PITCH.GOAL_TOP_Y;

    if (pass === 'back') {
      // Shaded net interior
      ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
      ctx.fillRect(gx, topY, gw, gy - topY);

      // Animated rippling net mesh
      const rip = this.netRipple.timer > 0 ? Math.sin(this.netRipple.timer * 32) * 8 * this.netRipple.strength : 0;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1.5;

      // Vertical mesh lines
      for (let x = gx + 14; x < gx + gw; x += 16) {
        const proximity = Math.max(0, 1 - Math.abs(x - this.netRipple.x) / 90);
        const bulge = rip * proximity;
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.quadraticCurveTo(x + bulge * 0.5, (gy + topY) / 2 - Math.abs(bulge), x, topY);
        ctx.stroke();
      }
      // Horizontal mesh lines
      for (let y = topY + 10; y < gy; y += 13) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.quadraticCurveTo(this.netRipple.x, y - Math.abs(rip), gx + gw, y);
        ctx.stroke();
      }
    } else {
      // Crisp 3D white goalposts & crossbar
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx, topY);
      ctx.lineTo(gx + gw, topY);
      ctx.lineTo(gx + gw, gy);
      ctx.stroke();

      // Bright post caps on the goal line
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      for (const px of [gx, gx + gw]) {
        ctx.beginPath();
        ctx.arc(px, gy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  _drawTargets(ctx) {
    if (this.mode !== 'freekick') return;
    for (const t of this.targets) {
      if (t.hit) continue;
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate(t.spin);

      // Outer red/gold bullseye ring
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, t.radius * 0.68, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(0, 0, t.radius * 0.38, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  _drawPowerStars(ctx) {
    for (const s of this.powerStars) {
      const scale = 1 + Math.sin(s.pulse) * 0.14;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.scale(scale, scale);

      // Glow ring
      ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, s.radius + 7, 0, Math.PI * 2);
      ctx.fill();

      // 5-point star
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? s.radius : s.radius * 0.45;
        const a = (i * Math.PI) / 5 - Math.PI / 2 + s.pulse * 0.25;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  _drawPlayer(ctx, p, isActive) {
    const team = getTeamById(this.teamId);
    const jump = this.celebrateTimer > 0 ? Math.abs(Math.sin(p.jumpPhase)) * 16 : 0;

    ctx.save();
    ctx.translate(p.x, p.y);

    // Active indicator ring + glowing super aura
    if (isActive) {
      const superReady = this.superMeter >= 100;
      ctx.strokeStyle = superReady ? '#facc15' : 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = superReady ? 4.5 : 3;
      ctx.beginPath();
      ctx.ellipse(0, 8, 28 + (superReady ? Math.sin(this.time * 10) * 3 : 0), 18, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Floating overhead arrow
      const arrowBob = Math.sin(this.time * 7) * 3;
      ctx.fillStyle = superReady ? '#facc15' : '#4ade80';
      ctx.beginPath();
      ctx.moveTo(0, -42 - jump + arrowBob);
      ctx.lineTo(-7, -52 - jump + arrowBob);
      ctx.lineTo(7, -52 - jump + arrowBob);
      ctx.closePath();
      ctx.fill();
    }

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 18, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, -jump);

    // Animated running cleats
    const strideOff = Math.sin(p.stride) * 6;
    const kickOff = p.kickAnim > 0 ? -9 : 0;
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(-7, 9 + strideOff, 5, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(7, 9 - strideOff + kickOff, 5, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Jersey torso
    ctx.fillStyle = team.primary;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-14, -8, 28, 20, 9);
    ctx.fill();
    ctx.stroke();

    // Jersey stripe / number
    ctx.fillStyle = team.trim;
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(p.def.number), 0, 6);

    // Cartoon head
    ctx.fillStyle = p.def.skin;
    ctx.beginPath();
    ctx.arc(0, -16, 13.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hair style
    ctx.fillStyle = p.def.hair;
    ctx.beginPath();
    if (p.def.hairStyle === 'spiky') {
      ctx.moveTo(-13, -18);
      ctx.lineTo(-10, -32);
      ctx.lineTo(-3, -25);
      ctx.lineTo(2, -34);
      ctx.lineTo(8, -25);
      ctx.lineTo(14, -29);
      ctx.lineTo(13, -17);
      ctx.closePath();
    } else if (p.def.hairStyle === 'mohawk') {
      ctx.roundRect(-5, -34, 10, 16, 4);
    } else if (p.def.hairStyle === 'afro') {
      ctx.arc(0, -21, 16, Math.PI, Math.PI * 2);
      ctx.arc(-9, -20, 7, 0, Math.PI * 2);
      ctx.arc(9, -20, 7, 0, Math.PI * 2);
    } else if (p.def.hairStyle === 'ponytail') {
      ctx.arc(0, -20, 13, Math.PI, Math.PI * 2);
      ctx.arc(13, -22, 6, 0, Math.PI * 2);
    } else {
      ctx.arc(0, -20, 14, Math.PI * 0.95, Math.PI * 2.05);
    }
    ctx.fill();

    // Headband / goggles accent
    ctx.fillStyle = p.def.accentColor;
    ctx.fillRect(-13, -22, 26, 4);

    // Expressive eyes
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-4.5, -14, 2, 0, Math.PI * 2);
    ctx.arc(4.5, -14, 2, 0, Math.PI * 2);
    ctx.fill();

    // Happy smile
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, -11, 4, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    // Name tag underneath
    ctx.font = '900 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.beginPath();
    ctx.roundRect(-22, 16, 44, 14, 6);
    ctx.fill();
    ctx.fillStyle = isActive ? '#fde047' : '#ffffff';
    ctx.fillText(p.def.name, 0, 26);

    ctx.restore();
  }

  _drawDefender(ctx, d) {
    const jump = d.jumpPhase > 0 ? Math.sin((d.jumpPhase / 0.55) * Math.PI) * 20 : 0;
    ctx.save();
    ctx.translate(d.x, d.y);

    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 17, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, -jump);

    // Rival defender jersey (dark navy/crimson)
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-14, -8, 28, 20, 8);
    ctx.fill();
    ctx.stroke();

    // Stripe
    ctx.fillStyle = '#f43f5e';
    ctx.fillRect(-13, -1, 26, 5);

    // Head
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(0, -15, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Determined eyebrows / visor
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-7, -17, 14, 4);

    // Stunned stars
    if (d.stunTimer > 0) {
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('💫', Math.sin(this.time * 12) * 8, -32);
    }

    // Frozen ice block!
    if (d.freezeTimer > 0) {
      this._drawIceCube(ctx, 22);
    }

    ctx.restore();
  }

  _drawKeeper(ctx) {
    const k = this.keeper;
    if (!k) return;

    ctx.save();
    ctx.translate(k.x, k.y);

    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 22, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tilt when diving
    if (k.diveTimer > 0) {
      ctx.rotate(k.diveDir * 0.55);
    }

    // Bright neon keeper jersey
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-16, -9, 32, 22, 9);
    ctx.fill();
    ctx.stroke();

    // Big goalie gloves!
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.arc(-20, -2, 8, 0, Math.PI * 2);
    ctx.arc(20, -2, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Head + keeper cap
    ctx.fillStyle = '#f4c29f';
    ctx.beginPath();
    ctx.arc(0, -17, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.arc(0, -21, 13, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-14, -22, 28, 4);

    // Eyes
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-4.5, -14, 2, 0, Math.PI * 2);
    ctx.arc(4.5, -14, 2, 0, Math.PI * 2);
    ctx.fill();

    if (k.stunTimer > 0) {
      ctx.font = '16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('💫', Math.sin(this.time * 14) * 10, -36);
    }

    if (k.freezeTimer > 0) {
      this._drawIceCube(ctx, 26);
    }

    ctx.restore();
  }

  _drawIceCube(ctx, size) {
    ctx.fillStyle = 'rgba(125, 211, 252, 0.52)';
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-size, -size - 10, size * 2, size * 2 + 6, 8);
    ctx.fill();
    ctx.stroke();

    // Frost shine
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.moveTo(-size + 6, -size);
    ctx.lineTo(-size + 14, -size - 4);
    ctx.stroke();
  }

  _drawBall(ctx, ball) {
    // Draw glowing motion trail
    if (ball.trail.length > 1) {
      for (let i = 0; i < ball.trail.length; i++) {
        const pt = ball.trail[i];
        const frac = (i + 1) / ball.trail.length;
        ctx.save();
        ctx.globalAlpha = frac * (ball.superId ? 0.55 : 0.25);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r * frac * 0.95, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Ground shadow scales slightly smaller as ball rises
    const shadowScale = clamp(1 - ball.z / 260, 0.45, 1);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(ball.x, ball.y + 6, ball.radius * shadowScale, ball.radius * 0.55 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Elevated ball position
    const drawY = ball.y - ball.z * 0.62;
    const drawR = ball.radius * (1 + ball.z / 340);

    ctx.save();
    ctx.translate(ball.x, drawY);

    // Super aura glow
    if (ball.superId) {
      ctx.fillStyle = ball.superColor || '#facc15';
      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      ctx.arc(0, 0, drawR * 1.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    ctx.rotate(ball.rot || 0);

    // Classic white soccer ball
    ctx.fillStyle = ball.superId === 'meteor' ? '#fef08a' : '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, drawR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Center pentagon
    ctx.fillStyle = ball.superId ? (ball.superColor || '#1e293b') : '#1e293b';
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const px = Math.cos(a) * (drawR * 0.42);
      const py = Math.sin(a) * (drawR * 0.42);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // Outer seam spokes
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (drawR * 0.42), Math.sin(a) * (drawR * 0.42));
      ctx.lineTo(Math.cos(a) * drawR, Math.sin(a) * drawR);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawAimGuides(ctx) {
    // Floating virtual joystick indicator in Blitz
    if (this.joystick.active) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(this.joystick.originX, this.joystick.originY, 52, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.beginPath();
      ctx.arc(this.joystick.originX + this.joystick.dx, this.joystick.originY + this.joystick.dy, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Power charge ring when holding SHOOT
    if (this.shootCharging && this.squad[this.activeIdx]) {
      const p = this.squad[this.activeIdx];
      ctx.save();
      ctx.strokeStyle = this.shootCharge > 0.8 ? '#f97316' : '#fde047';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 38, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * this.shootCharge);
      ctx.stroke();
      ctx.restore();
    }

    // Swipe trajectory preview in Free Kick (or flick-shot)
    if (this.swipe.active && this.swipe.points.length >= 2) {
      ctx.save();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(this.swipe.points[0].x, this.swipe.points[0].y);
      for (let i = 1; i < this.swipe.points.length; i++) {
        ctx.lineTo(this.swipe.points[i].x, this.swipe.points[i].y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Gentle animated swipe prompt arrow in Free Kick ready state
    if (this.screen === 'playing' && this.mode === 'freekick' && this.freeKickPhase === 'ready' && !this.swipe.active && this.balls[0]) {
      const b = this.balls[0];
      const pulse = (this.time * 1.4) % 1;
      ctx.save();
      ctx.globalAlpha = (1 - pulse) * 0.75;
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - 24);
      ctx.lineTo(b.x, b.y - 24 - pulse * 78);
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - 34 - pulse * 78);
      ctx.lineTo(b.x - 9, b.y - 18 - pulse * 78);
      ctx.lineTo(b.x + 9, b.y - 18 - pulse * 78);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  _drawParticlesAndConfetti(ctx) {
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const c of this.confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.globalAlpha = clamp(c.life, 0, 1);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }
  }

  _drawFloatingTexts(ctx) {
    for (const ft of this.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.font = `900 ${ft.size}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  _drawGoalBanner(ctx) {
    if (!this.goalBanner) return;
    const b = this.goalBanner;
    const progress = 1 - b.timer / b.maxTimer;
    const popScale = progress < 0.18 ? 0.6 + (progress / 0.18) * 0.5 : 1.05;

    ctx.save();
    ctx.translate(PITCH.W / 2, 340);
    ctx.scale(popScale, popScale);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(-210, -56, 420, 108, 24);
    ctx.fill();
    ctx.stroke();

    ctx.font = '900 44px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = b.color;
    ctx.fillText(b.text, 0, 4);

    ctx.font = '800 18px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(b.subtext, 0, 34);

    ctx.restore();
  }
}

// Boot the game!
new SuperKickSquadGame();
