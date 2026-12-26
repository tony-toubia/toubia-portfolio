// Super Kick Squad — draws the match in 3D. The game owns the rules and state;
// this file only reads that state each frame and shows it.

import {
  Color, DirectionalLight, EffectComposer, FogExp2, Group, HalfFloatType, HemisphereLight, Mesh, MeshBasicMaterial, NeutralToneMapping, OutputPass,
  PCFShadowMap, PerspectiveCamera, PMREMGenerator, PointLight, RenderPass, Scene, SphereGeometry, UnrealBloomPass, Vector2, Vector3,
  WebGLRenderer, WebGLRenderTarget, MeshStandardMaterial, CylinderGeometry,
} from './vendor/three.min.mjs';
import { FIELD, PLAYERS, clamp, makeView } from './core.mjs';
import { POSES, applyPose, makeKeeper, makePlayer, makeRival } from './characters.mjs';
import { THEMES, buildStadium, makeBallFactory, makeStar, shaded } from './stadium.mjs';
import { Confetti, Particles, Trail } from './fx.mjs';

const { BALL_R, GOAL_HALF } = FIELD;
const rand = (a, b) => a + Math.random() * (b - a);
const HERO_Z = 11;

const TIERS = [
  { name: 'high', dpr: 2, bloom: true, shadow: 2048, grass: 62000, crowd: 0.9 },
  { name: 'mid', dpr: 1.5, bloom: true, shadow: 1024, grass: 34000, crowd: 0.8 },
  { name: 'low', dpr: 1.15, bloom: false, shadow: 1024, grass: 14000, crowd: 0.7 },
  { name: 'min', dpr: 0.85, bloom: false, shadow: 0, grass: 0, crowd: 0.6 },
];

function firstTier() {
  const forced = TIERS.findIndex((t) => t.name === new URLSearchParams(location.search).get('quality'));
  if (forced >= 0) return { tier: forced, auto: false };
  const weak = (navigator.deviceMemory || 8) <= 3 || (navigator.hardwareConcurrency || 8) <= 3;
  return { tier: weak ? 1 : 0, auto: true };
}

export function createStage(canvas, team) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  let { tier: level, auto } = firstTier();
  let tier = TIERS[level];
  let W = 1;
  let H = 1;
  let time = 0;

  const scene = new Scene();
  scene.fog = new FogExp2('#000', 0.0065);
  const camera = new PerspectiveCamera(50, 1, 0.3, 320);
  const stadium = buildStadium(tier);
  scene.add(stadium.root);

  // ---------- Lights ----------
  const hemi = new HemisphereLight('#fff', '#333', 1);
  const key = new DirectionalLight('#fff', 3);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 15, bottom: -13, near: 1, far: 60 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 2.5;
  const rim = new DirectionalLight('#fff', 2);
  rim.position.set(9, 9, -18);
  const flash = new PointLight('#fff', 0, 14, 1.6);
  scene.add(hemi, key, key.target, rim, flash);

  const pmrem = new PMREMGenerator(renderer);
  const envs = {};
  function setTheme(name) {
    if (setTheme.now === name) return;
    setTheme.now = name;
    const t = THEMES[name];
    stadium.setTheme(t);
    scene.fog.color.set(t.fog);
    key.color.set(t.key);
    key.intensity = t.keyI;
    rim.color.set(t.rim);
    rim.intensity = t.rimI;
    hemi.color.set(t.hemiTop);
    hemi.groundColor.set(t.hemiLow);
    hemi.intensity = t.hemiI;
    if (!envs[name]) { // reflections: the sky plus banks of floodlights
      const s = new Scene();
      s.add(stadium.sky);
      const lamp = new MeshBasicMaterial({ color: new Color(9, 8.6, 7.8) });
      const lampGeo = new SphereGeometry(1, 12, 8);
      for (const [x, y, z] of [[-12, 12, 8], [12, 12, 8], [-12, 12, -14], [12, 12, -14]]) {
        const m = new Mesh(lampGeo, lamp);
        m.position.set(x, y, z);
        m.scale.set(3, 1.6, 1);
        s.add(m);
      }
      const floor = new Mesh(new CylinderGeometry(60, 60, 0.1), new MeshBasicMaterial({ color: '#2f6b2a' }));
      floor.position.y = -2;
      s.add(floor);
      envs[name] = pmrem.fromScene(s, 0.02, 0.1, 200).texture;
      stadium.root.add(stadium.sky);
    }
    scene.environment = envs[name];
    scene.environmentIntensity = t.env;
  }

  // ---------- Cast ----------
  const cast = {}; // player id -> rig
  let castTeam = null;
  function setTeam(next) {
    if (castTeam === next.id) return;
    castTeam = next.id;
    stadium.setTeam(next);
    for (const def of PLAYERS) {
      if (cast[def.id]) {
        scene.remove(cast[def.id].root);
        cast[def.id].dispose();
      }
      cast[def.id] = makePlayer(def, next);
      cast[def.id].root.visible = false;
      scene.add(cast[def.id].root);
    }
  }
  const keeper = makeKeeper();
  keeper.root.scale.setScalar(1.12);
  const rivals = Array.from({ length: 5 }, (_, i) => makeRival(i));
  scene.add(keeper.root, ...rivals.map((r) => r.root));

  const newBall = makeBallFactory();
  const ballPool = Array.from({ length: 14 }, () => {
    const mesh = newBall();
    const trail = new Trail();
    mesh.visible = false;
    scene.add(mesh, trail.mesh);
    return { mesh, trail, owner: null, last: new Vector3(), glow: 0 };
  });
  const spotBall = newBall();
  const star = makeStar();
  scene.add(spotBall, star);

  const dust = new Particles(900);
  const confetti = new Confetti(420);
  scene.add(dust.points, confetti.mesh);

  // Trophy for a three-star result
  const trophy = new Group();
  {
    const cup = new Mesh(shaded('prop_trophy'), new MeshStandardMaterial({ color: '#ffc531', metalness: 1, roughness: 0.2, vertexColors: true, emissive: '#7a4a00', emissiveIntensity: 0.3, envMapIntensity: 1.4 }));
    const plinth = new Mesh(shaded('prop_plinth'), new MeshStandardMaterial({ color: '#22307a', roughness: 0.25, vertexColors: true }));
    for (const m of [cup, plinth]) {
      m.castShadow = m.receiveShadow = true;
      m.position.y = 0.25;
      trophy.add(m);
    }
    trophy.visible = false;
    scene.add(trophy);
  }

  // ---------- Output ----------
  let composer = null;
  let bloom = null;
  function buildOutput() {
    if (composer) {
      composer.renderTarget1.dispose();
      composer.renderTarget2.dispose();
      composer = null;
    }
    const pr = Math.min(tier.dpr, window.devicePixelRatio || 1);
    renderer.setPixelRatio(pr);
    renderer.setSize(W, H, false);
    if (tier.bloom) {
      composer = new EffectComposer(renderer, new WebGLRenderTarget(W * pr, H * pr, { type: HalfFloatType, samples: 4 }));
      bloom = new UnrealBloomPass(new Vector2(W * pr, H * pr), 0.42, 0.55, 1.0);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      composer.setPixelRatio(pr);
      composer.setSize(W, H);
    }
    key.castShadow = tier.shadow > 0;
    if (tier.shadow && key.shadow.mapSize.x !== tier.shadow) {
      key.shadow.mapSize.set(tier.shadow, tier.shadow);
      key.shadow.map?.dispose();
      key.shadow.map = null;
    }
    // Enough grass to fill the view, whatever the shape of the screen.
    const F = FIELD.FOCAL * Math.min(W / 400, H / 700);
    stadium.setGrass(tier.grass, clamp((W / F) * 13 + 3, 10, 26), 26);
  }

  // ---------- Automatic quality ----------
  const pace = { n: 0, sum: 0, skip: 30, before: 0 };
  function watchPace(ms) {
    if (!auto) return;
    if (pace.skip > 0) {
      pace.skip--;
      return;
    }
    pace.sum += Math.min(ms, 120);
    if (++pace.n < 50) return;
    const avg = pace.sum / pace.n;
    pace.n = pace.sum = 0;
    if (pace.before) {
      // Dropping quality did not help, so something else caps the frame rate
      // (battery saver, say). Put it back and stop trying.
      if (avg > pace.before * 0.92 && pace.before < 40) {
        auto = false;
        setTier(level - 1);
        return;
      }
      pace.before = 0;
    }
    if (avg > 23 && level < TIERS.length - 1) {
      pace.before = avg;
      pace.skip = 15;
      setTier(level + 1);
    }
  }
  function setTier(i) {
    level = i;
    tier = TIERS[i];
    buildOutput();
  }

  // ---------- Camera ----------
  const eye = new Vector3();
  function aimCamera({ F, cx, horizon, x, y, z, yaw = 0, roll = 0 }) {
    const n = camera.near;
    camera.projectionMatrix.makePerspective((-cx / F) * n, ((W - cx) / F) * n, (horizon / F) * n, (-(H - horizon) / F) * n, n, camera.far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.position.set(x, y, z);
    camera.rotation.set(0, yaw, roll);
    camera.updateMatrixWorld();
    eye.copy(camera.position);
    dust.mat.uniforms.px.value = F * renderer.getPixelRatio();
  }

  let punch = 0; // quick zoom on big moments
  let dolly = 0; // free kicks: the camera chases the ball
  function matchCamera(g, dt) {
    const v = makeView(W, H, g.cam.x, g.cam.dist);
    punch = Math.max(0, punch - dt * 2.4);
    const chase = g.mode === 'freekick' && g.phase === 'play' && !g.ready && !g.settle && g.balls.length > 0;
    dolly += ((chase ? 1 : 0) - dolly) * (1 - Math.exp(-dt * (chase ? 2.2 : 7)));
    const fwd = dolly * 1.7;
    const sh = g.shake * 0.006;
    aimCamera({
      F: v.F * (1 + 0.05 * punch), cx: v.cx, horizon: v.horizon,
      x: v.px + v.dir.x * fwd + rand(-sh, sh), y: v.pz + dolly * 0.35 + rand(-sh, sh), z: v.dist - v.py - v.dir.y * fwd,
      yaw: -Math.atan2(v.dir.x, v.dir.y), roll: rand(-sh, sh) * 0.12,
    });
  }

  // `free` is the part of the screen not covered by the menu card.
  function heroCamera(free) {
    const depth = 5;
    const s = Math.max(40, Math.min(free.h / 1.95, free.w / 2.75));
    const y = 1.0;
    const sway = Math.sin(time * 0.35) * 0.05;
    aimCamera({
      F: s * depth, cx: free.x + free.w / 2, horizon: free.y + free.h - free.h * 0.05 - y * s,
      x: Math.sin(sway) * depth, y, z: HERO_Z + Math.cos(sway) * depth, yaw: sway,
    });
  }

  // ---------- Ball looks ----------
  const tmp = new Vector3();
  const axis = new Vector3();
  const vel = (x, y, z) => new Vector3(x, y, z);
  function roll(mesh, from, to, r) {
    tmp.subVectors(to, from);
    const d = tmp.length();
    if (d < 1e-4) return;
    axis.set(tmp.z, 0, -tmp.x).normalize();
    if (axis.lengthSq() > 0.5) mesh.rotateOnWorldAxis(axis, (d / r) * 0.55);
  }
  function dressBall(mesh, superId, color) {
    mesh.material.emissive.set(superId ? color : '#000');
    mesh.material.emissiveIntensity = superId ? 0.75 : 0;
  }
  function superSparks(id, p, r, color, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const at = tmp.set(p.x + Math.cos(a) * r * rand(0.2, 1), p.y + Math.sin(a) * r * rand(0.2, 1), p.z + rand(-r, r));
      if (id === 'meteor') {
        dust.add({ pos: at, vel: vel(rand(-0.6, 0.6), rand(0.2, 1.6), rand(0, 2)), color: i % 3 ? '#ff7a1a' : '#ffd23d', boost: 2, size: r * 2.2, grow: -r * 2.5, life: rand(0.25, 0.55), alpha: 0.7 });
        if (i % 3 === 0) dust.add({ pos: at, vel: vel(0, 0.7, 0.5), color: '#3a2b2b', size: r * 1.6, grow: 1.2, life: 0.8, glow: 0, alpha: 0.28 });
      } else if (id === 'freeze') {
        dust.add({ pos: at, vel: vel(rand(-0.5, 0.5), rand(-0.6, 0.3), rand(0, 1)), color: i % 2 ? '#c9f1ff' : '#5cc8ff', boost: 1.7, size: rand(0.05, 0.16), life: rand(0.4, 0.9), gravity: 0.6 });
      } else if (id === 'tornado') {
        const w = time * 24 + i * 2.1;
        dust.add({ pos: at.set(p.x + Math.cos(w) * r * 2.4, p.y + Math.sin(w) * r * 2.4, p.z), vel: vel(Math.cos(w) * 1.6, Math.sin(w) * 1.6, 0.6), color, boost: 1.6, size: 0.17, grow: 0.25, life: 0.5, alpha: 0.7 });
      } else {
        dust.add({ pos: at, vel: vel(rand(-1.4, 1.4), rand(-0.6, 1.4), rand(0, 1.2)), color: i % 3 ? color : '#ffffff', boost: 1.8, size: rand(0.06, 0.2), life: rand(0.3, 0.7), gravity: 1 });
      }
    }
  }

  // ---------- Match ----------
  const spot = new Vector3();
  const pos = new Vector3();
  const shown = { id: null, pop: 1 };
  let sparkDebt = 0;
  let flames = 0;
  const fireworks = [];
  const flashes = []; // photographers' camera flashes

  function syncMatch(g, dt) {
    const L = g.level.dist;
    const v = makeView(W, H, g.level.x, L);
    const frozen = g.freeze > 0 || g.freezeKicks > 0;
    spot.set(g.level.x, 0, L);

    // Kicker
    const me = g.squad[g.active];
    for (const id in cast) cast[id].root.visible = id === me.def.id;
    const rig = cast[me.def.id];
    if (shown.id !== me.def.id) {
      shown.id = me.def.id;
      shown.pop = 0;
    }
    shown.pop = Math.min(1, shown.pop + dt * 5);
    const back = 0.52;
    const side = 0.5;
    rig.root.position.set(g.level.x - v.dir.x * back - v.dir.y * side, Math.sin(shown.pop * Math.PI) * 0.25, L + v.dir.y * back - v.dir.x * side);
    rig.root.rotation.y = Math.PI - Math.atan2(v.dir.x, v.dir.y) - 0.22;
    rig.root.scale.setScalar(0.95 * (0.6 + 0.4 * shown.pop));
    rig.time = time;
    let pose = POSES.idle(time);
    let rate = 12;
    if (g.kickAnim > 0) {
      pose = POSES.strike(time, clamp(g.kickAnim / 0.22, 0, 1));
      rate = 45;
    } else if (g.swipe) {
      pose = POSES.windup(time, 1);
      rate = 26;
    } else if (g.mood > 0 && !(g.mode === 'rush' && g.ready && g.mood < 0.5)) {
      pose = POSES.cheer(time);
    } else if (g.mood < 0) pose = POSES.sad();
    applyPose(rig, pose, dt, rate);

    // Goalie
    const k = g.keeper;
    keeper.root.visible = true;
    keeper.ice.visible = frozen && k.ko <= 0;
    keeper.root.position.set(k.x, 0, 0.32);
    if (k.ko > 0) {
      const t = 1.6 - k.ko;
      keeper.root.position.set(k.x + k.koDir * Math.min(1.1, t * 5), Math.max(0, Math.sin(Math.min(1, t * 2.6) * Math.PI)) * 0.8, 0.3 - Math.min(1.1, t * 5));
      applyPose(keeper, POSES.knocked(time), dt, 16);
    } else if (!frozen) {
      const a = Math.abs(k.lean);
      if (k.cheer > 0) applyPose(keeper, POSES.cheer(time), dt, 14);
      else if (a > 0.12) {
        keeper.root.position.x -= k.lean * 0.45;
        applyPose(keeper, POSES.dive(time, clamp(k.lean * 1.15, -1, 1)), dt, 26);
      } else applyPose(keeper, g.phase === 'play' || g.attract ? POSES.ready(time) : POSES.idle(time), dt, 10);
    }

    // Defenders
    rivals.forEach((r, i) => {
      const b = g.blockers[i];
      r.root.visible = Boolean(b);
      if (!b) return;
      r.root.position.set(b.x, 0, L - b.y);
      r.root.rotation.y = Math.atan2(g.level.x - b.x, b.y) * 0.8;
      r.root.scale.setScalar(1.2);
      r.ice.visible = frozen && b.down <= 0;
      if (r.ice.visible) return;
      const drift = b.amp > 0 ? Math.cos(b.clock * b.speed + b.phase) : 0;
      if (b.down > 0) applyPose(r, POSES.knocked(time + i), dt, 12);
      else if (g.kickWait > 0 && g.mood < 0) applyPose(r, POSES.cheer(time + i * 0.4), dt, 10);
      else applyPose(r, b.amp > 0 ? POSES.shuffle(time + i, Math.sign(drift)) : POSES.wall(time + i), dt, 12);
    });

    // Balls in play
    for (const s of ballPool) {
      if (s.owner && !g.balls.includes(s.owner)) {
        s.owner = null;
        s.mesh.visible = false;
      }
    }
    sparkDebt += dt * 170;
    const sparks = Math.min(12, Math.floor(sparkDebt));
    sparkDebt -= sparks;
    let lit = null;
    for (const b of g.balls) {
      pos.set(b.x, b.z + (b.r - BALL_R), L - b.y);
      let s = ballPool.find((q) => q.owner === b);
      if (!s) {
        s = ballPool.find((q) => !q.owner);
        if (!s) continue;
        s.owner = b;
        s.last.copy(pos);
        s.trail.reset();
        s.trail.color.set(b.color || '#ffffff');
        s.trail.mesh.material.uniforms.amt.value = b.superId ? 1.1 : 0.42;
        s.mesh.quaternion.copy(spotBall.quaternion);
        dressBall(s.mesh, b.superId, b.color);
      }
      s.mesh.visible = true;
      s.mesh.position.copy(pos);
      s.mesh.scale.setScalar((b.r / BALL_R) * clamp(b.life * 5, 0, 1));
      roll(s.mesh, s.last, pos, b.r);
      s.last.copy(pos);
      const flying = b.state === 'fly';
      if (flying && b.superId) {
        superSparks(b.superId, pos, b.r, b.color, sparks);
        lit = b;
      }
    }
    for (const s of ballPool) s.trail.update(s.owner && s.owner.state === 'fly' ? s.last : null, s.owner ? s.owner.r * (s.owner.superId ? 1 : 0.7) : 0.1, eye);

    // The ball waiting on the spot, charged up if a super is armed
    const armed = me.meter >= 100 && !g.attract;
    spotBall.visible = g.ready || g.phase === 'intro';
    if (spotBall.visible) {
      const big = armed && me.def.superId === 'giant' ? 1.6 : 1;
      spotBall.scale.setScalar(big);
      spotBall.position.set(g.level.x, BALL_R * big, L);
      dressBall(spotBall, armed ? me.def.superId : null, me.def.superColor);
      if (armed) {
        spotBall.material.emissiveIntensity = 0.45 + 0.35 * Math.sin(time * 9);
        superSparks(me.def.superId, spotBall.position, BALL_R * big, me.def.superColor, Math.ceil(sparks / 3));
        lit = lit || { armed: true, color: me.def.superColor };
      }
    }
    if (lit) {
      flash.color.set(lit.color);
      flash.intensity = lit.armed ? 5 : 24;
      if (lit.armed) flash.position.set(spot.x, 0.6, spot.z);
      else flash.position.set(lit.x, lit.z + 0.3, L - lit.y + 0.2);
    } else flash.intensity *= Math.exp(-dt * 7);

    star.visible = Boolean(g.target);
    if (g.target) {
      star.position.set(g.target.x, g.target.z, -0.12);
      star.scale.setScalar(1 + 0.06 * Math.sin(time * 5));
      star.userData.star.rotation.y = Math.sin(time * 2.2) * 0.75;
      star.userData.ring.material.emissiveIntensity = 0.7 + 0.5 * Math.sin(time * 5);
    }

    const hype = g.crowdHype;
    if (hype > 0.35) stadium.screen.userData.show('GOAL!', g.streak > 1 ? `${g.streak} IN A ROW` : me.def.name.toUpperCase(), g.team.primary, '#ffffff');
    else if (g.phase === 'intro') stadium.screen.userData.show('READY?', g.mode === 'rush' ? 'GOAL RUSH' : 'FREE KICKS', g.team.primary, '#ffffff');
    else if (g.mode === 'rush') stadium.screen.userData.show(String(g.score), `WAVE ${g.wave + 1}`, '#1e3a8a', '#fde047');
    else stadium.screen.userData.show(String(g.score), g.level.golden ? 'GOLDEN KICK' : `KICK ${Math.min(g.kickNo + 1, 10)}`, g.level.golden ? '#b45309' : '#1e3a8a', '#fde047');
  }

  // ---------- Menu and results line-up ----------
  function syncHero(ids, mood, dt) {
    for (const r of [keeper, ...rivals]) r.root.visible = false;
    for (const s of ballPool) {
      s.owner = null;
      s.mesh.visible = false;
      s.trail.reset();
      s.trail.update(null, 0, eye);
    }
    star.visible = false;
    flash.intensity = 0;
    for (const id in cast) cast[id].root.visible = ids.includes(id);
    ids.forEach((id, i) => {
      const r = cast[id];
      const x = [0, -0.84, 0.84][i];
      r.root.position.set(x, 0, HERO_Z + (i ? -0.22 : 0.12));
      r.root.rotation.y = -x * 0.22;
      r.root.scale.setScalar(1);
      r.time = time;
      let pose = POSES.hero(time + i, i);
      if (mood === 'win') pose = POSES.cheer(time + i * 0.3);
      if (r.wave > 0) {
        r.wave -= dt;
        pose = POSES.cheer(time);
      }
      applyPose(r, { ...pose, y: (pose.y || 0) + Math.sin(time * 2.2 + i) * 0.005 }, dt, 10);
    });
    trophy.visible = mood === 'win';
    trophy.position.set(0, 0, HERO_Z + 0.85);
    trophy.scale.setScalar(0.72);
    trophy.rotation.y = Math.sin(time * 0.8) * 0.5;
    spotBall.visible = mood !== 'win';
    spotBall.scale.setScalar(1);
    dressBall(spotBall, null);
    spotBall.position.set(0.36, BALL_R, HERO_Z + 0.5);
    spot.set(0.36, 0, HERO_Z + 0.5);
    stadium.screen.userData.show('SUPER KICK', 'SQUAD', '#7c3aed', '#fde047');
    if (mood === 'win' && Math.random() < dt * 2.5) confetti.shoot(tmp.set(rand(-1.6, 1.6), 2.4, HERO_Z + rand(-0.6, 0.6)), 14, ['#fde047', '#f472b6', '#38bdf8', '#4ade80', '#fff'], 1.2, 1.4);
  }

  function party(dt) {
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i];
      if ((f.t -= dt) > 0) continue;
      flashes.splice(i, 1);
      dust.add({ pos: tmp.set(f.x * 0.98, 0.99, f.z + 0.35), vel: vel(0, 0, 0), color: '#ffffff', boost: 5, size: 0.9, grow: 1.5, life: 0.12 });
    }
    if (flames > 0) {
      flames -= dt;
      for (const x of [-GOAL_HALF - 1.7, GOAL_HALF + 1.7]) {
        for (let i = 0; i < 2; i++) {
          dust.add({ pos: tmp.set(x + rand(-0.12, 0.12), 0.15, -0.8), vel: vel(rand(-0.4, 0.4), rand(5, 8), 0), color: Math.random() < 0.6 ? '#ff7a1a' : '#ffd23d', boost: 2, size: 0.65, grow: -0.7, life: rand(0.35, 0.6), drag: 1.5, alpha: 0.75 });
        }
      }
    }
    for (let i = fireworks.length - 1; i >= 0; i--) {
      const f = fireworks[i];
      if ((f.t -= dt) > 0) continue;
      fireworks.splice(i, 1);
      dust.burst(f.at, f.color, 46, 7.5, { size: 0.42, life: 1.25, gravity: 2.4, drag: 1.5, boost: 2.4 });
      dust.burst(f.at, '#ffffff', 12, 3, { size: 0.34, life: 0.6, gravity: 1, boost: 2.4 });
    }
  }

  // ---------- Public ----------
  setTeam(team);
  setTheme('sunset');

  // Head shots for the roster cards, rendered with the real models.
  function portraits() {
    const size = 220;
    const s = new Scene();
    s.environment = scene.environment;
    s.environmentIntensity = 0.7;
    const a = new DirectionalLight('#fff4e0', 3);
    a.position.set(-2, 2.4, 4);
    const b = new DirectionalLight('#9ec5ff', 3);
    b.position.set(3, 2, -3);
    s.add(a, b, new HemisphereLight('#dfe9ff', '#7a5a4a', 1.3));
    const cam = new PerspectiveCamera(23, 1, 0.1, 20);
    cam.position.set(0, 1.12, 2.45);
    cam.lookAt(0, 1.1, 0);
    renderer.setPixelRatio(1);
    renderer.setSize(size, size, false);
    renderer.setClearColor(0x000000, 0);
    const out = {};
    for (const def of PLAYERS) {
      const r = cast[def.id];
      const was = r.root.visible;
      r.root.visible = true;
      r.root.position.set(0, 0, 0);
      r.root.scale.setScalar(1);
      r.root.rotation.y = 0.28;
      r.cur = null;
      applyPose(r, { headX: 0.02, headY: -0.12, headZ: 0.05 }, 1);
      s.add(r.root);
      renderer.render(s, cam);
      out[def.id] = canvas.toDataURL('image/png');
      scene.add(r.root);
      r.root.visible = was;
      r.cur = null;
    }
    if (W > 1) {
      renderer.setPixelRatio(Math.min(tier.dpr, window.devicePixelRatio || 1));
      renderer.setSize(W, H, false);
    }
    return out;
  }

  const world = (x, y, z, L) => new Vector3(x, z, L - y);
  return {
    setTeam, setTheme, portraits,
    get quality() { return tier.name; },
    info: renderer.info,
    resize(w, h) {
      W = w;
      H = h;
      buildOutput();
    },
    wave(id) {
      if (cast[id]) cast[id].wave = 0.7;
    },
    newMatch() {
      shown.id = null;
      for (const r of [keeper, ...rivals, ...Object.values(cast)]) r.cur = null;
    },
    // Where a match position (metres) appears on screen.
    screenOf(x, y, z, L) {
      const p = world(x, y, z, L).project(camera);
      return { sx: ((p.x + 1) / 2) * W, sy: ((1 - p.y) / 2) * H };
    },
    kick(g, superColor) {
      const at = tmp.set(g.level.x, 0.05, g.level.dist).clone();
      dust.burst(at, '#4f8f2a', 14, 2.6, { size: 0.09, up: 1.2, gravity: 9, glow: 0, boost: 0.8, life: 0.7 });
      dust.burst(at, '#cfd8c0', 6, 0.9, { size: 0.35, grow: 0.8, gravity: 0, glow: 0, boost: 0.8, alpha: 0.22, life: 0.6 });
      punch = Math.max(punch, superColor ? 1 : 0.35);
      if (superColor) {
        dust.burst(at.setY(0.3), superColor, 40, 5.5, { size: 0.3, gravity: 2, boost: 2.2 });
        flash.color.set(superColor);
        flash.intensity = 40;
        flash.position.copy(at);
      }
    },
    goal(g, b, v) {
      const at = world(b.x, g.level.dist + 0.6, b.z, g.level.dist);
      const c = b.color || g.team.primary;
      dust.burst(at, c, 30, 5, { size: 0.24, boost: 2 });
      stadium.net.hit(b.x, b.z, clamp(v.y * 0.62, 6, 20) * (b.superId ? 1.35 : 1));
      const cols = [g.team.primary, g.team.secondary, '#ffffff', '#fde047', '#f472b6', '#38bdf8'];
      for (const s of [-1, 1]) confetti.shoot(tmp.set(s * 5.4, 0.4, 0.4), b.superId || g.streak >= 3 ? 46 : 24, cols, 3.4, 9);
      flames = 0.45;
      for (const [x, z] of stadium.photoSpots) if (Math.random() < 0.75) flashes.push({ t: rand(0, 0.7), x, z });
      const n = b.superId || g.streak >= 3 ? 4 : 1;
      for (let i = 0; i < n; i++) fireworks.push({ t: i * 0.18 + 0.05, at: new Vector3(rand(-9, 9), rand(13, 17), -20), color: cols[Math.floor(rand(0, 6))] });
      punch = 1;
    },
    burst(x, y, z, L, color, n = 14, o = {}) {
      dust.burst(world(x, y, z, L), color, n, o.speed || 3.4, o);
    },
    render({ g, hero, dt, frameMs }) {
      time += dt;
      const hype = hero ? (hero.mood === 'win' ? 0.6 : 0.12) : g.crowdHype;
      if (hero) {
        syncHero(hero.ids, hero.mood, dt);
        heroCamera(hero.free);
      } else {
        trophy.visible = false;
        syncMatch(g, dt);
        matchCamera(g, dt);
      }
      party(dt);
      dust.update(dt);
      confetti.update(dt, time);
      key.target.position.set(0, 0, hero ? HERO_Z : g.level.dist * 0.45);
      key.position.copy(key.target.position).add(tmp.set(-10, 17, 13));
      tmp.set(eye.x, 0, eye.z - 11);
      stadium.update(dt, time, hype, tmp, spot);
      if (composer) composer.render(dt);
      else renderer.render(scene, camera);
      watchPace(frameMs);
    },
    // Compile every material up front so the first super shot does not stutter.
    warmUp() {
      const hidden = [];
      scene.traverse((o) => {
        if (!o.visible) {
          hidden.push(o);
          o.visible = true;
        }
      });
      renderer.compile(scene, camera);
      for (const o of hidden) o.visible = false;
    },
  };
}
