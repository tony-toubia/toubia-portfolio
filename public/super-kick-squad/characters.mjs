// Super Kick Squad — the 3D people. The parts are sculpted in Blender (see
// scripts/super-kick-squad/blender) and stored in models/squad.glb. This file
// picks parts for each player, colours them, hangs them on a skeleton and moves
// them with simple poses.
//
// A rig faces +Z and stands about 1.4 units tall at scale 1.

import {
  Bone, BoxGeometry, BufferAttribute, CanvasTexture, Color, Group, Mesh, MeshStandardMaterial, RepeatWrapping, Skeleton, SkinnedMesh,
  SRGBColorSpace, mergeGeometries,
} from './vendor/three.min.mjs';
import { jointNames, parts } from './models.mjs';

const FONT = "'Lilita One', 'Trebuchet MS', sans-serif";
const shade = (hex, k) => `#${new Color(hex).multiplyScalar(k).getHexString()}`;

// ---------- Materials ----------

// Roughness and skin glow come from the vertices, so one material (and one draw
// call) covers skin, cloth, hair, boots and eyes.
function characterMaterial(extra = {}) {
  const m = new MeshStandardMaterial({ vertexColors: true, metalness: 0, ...extra });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 surf; varying vec2 vSurf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSurf;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;')
      .replace('#include <emissivemap_fragment>', `
        float edge = 1. - saturate(dot(normal, normalize(vViewPosition)));
        totalEmissiveRadiance += diffuseColor.rgb * (edge * edge * edge * .30 + vSurf.y * vec3(.085, .020, .010));`);
  };
  m.customProgramCacheKey = () => 'character';
  return m;
}
const bodyMat = characterMaterial();
const iceMat = new MeshStandardMaterial({
  color: '#9be3ff', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.5, emissive: '#1b6fa8', emissiveIntensity: 0.35,
});

let knit = null;
function knitTexture() { // the tiny V stitches of a football shirt
  if (knit) return knit;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 32;
  const c = cv.getContext('2d');
  c.fillStyle = '#555';
  c.fillRect(0, 0, 32, 32);
  c.strokeStyle = '#ddd';
  c.lineWidth = 7;
  c.lineCap = 'round';
  for (const y of [-16, 0, 16, 32]) {
    c.beginPath();
    c.moveTo(4, y);
    c.lineTo(16, y + 11);
    c.lineTo(28, y);
    c.stroke();
  }
  knit = new CanvasTexture(cv);
  knit.wrapS = knit.wrapT = RepeatWrapping;
  knit.repeat.set(110, 70);
  knit.anisotropy = 4;
  return knit;
}

// Copies a part and paints it. Baked shadow darkens strong colour channels less,
// which keeps creases warm rather than grey.
function paint(name, base, { rough = 0.7, glow = 0, g = null, b = null } = {}, far = false) {
  const geo = ((far && parts[`${name}_far`]) || parts[name]).clone();
  const c0 = new Color(base);
  const cg = g && new Color(g);
  const cb = b && new Color(b);
  const c = new Color();
  const col = geo.attributes.color;
  const surf = new Float32Array(col.count * 2);
  for (let i = 0; i < col.count; i++) {
    const ao = Math.max(0.02, col.getX(i));
    c.copy(c0);
    if (cg) c.lerp(cg, col.getY(i));
    if (cb) c.lerp(cb, col.getZ(i));
    col.setXYZ(i, c.r * ao ** (1.25 - 0.6 * c.r), c.g * ao ** (1.25 - 0.6 * c.g), c.b * ao ** (1.25 - 0.6 * c.b));
    surf[i * 2] = rough;
    surf[i * 2 + 1] = glow;
  }
  geo.setAttribute('surf', new BufferAttribute(surf, 2));
  if (name !== 'shirt') geo.deleteAttribute('uv');
  return geo;
}

// ---------- Jersey ----------
// 1024 x 640. The top 512 rows wrap round the body with the chest centred at
// x = 256 and the back at x = 768; the bottom 128 rows are the sleeves.

const PATTERNS = {
  lions(c, k) { // lightning bolts down the sides
    c.fillStyle = k.secondary;
    for (const x of [24, 488, 536, 1000]) {
      c.beginPath();
      [[-10, 222], [36, 222], [16, 330], [46, 330], [-30, 500], [-8, 368], [-40, 368]].forEach(([a, b]) => c.lineTo(x + a, b));
      c.fill();
    }
  },
  sharks(c, k) { // waves
    c.strokeStyle = k.secondary;
    for (let i = 0; i < 4; i++) {
      c.lineWidth = 12 + i * 5;
      c.beginPath();
      for (let x = -8; x <= 1032; x += 8) c.lineTo(x, 372 + i * 40 + Math.sin((x / 1024) * Math.PI * 20 + i * 0.9) * 13);
      c.stroke();
    }
  },
  tigers(c, k) { // claw stripes from the sides
    c.fillStyle = k.shorts;
    for (const [x, dir] of [[0, 1], [512, -1], [512, 1], [1024, -1]]) {
      for (let i = 0; i < 5; i++) {
        const y = 214 + i * 56;
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + dir * 70, y + 4, x + dir * (118 - (i % 2) * 34), y + 46);
        c.quadraticCurveTo(x + dir * 60, y + 36, x, y + 34);
        c.fill();
      }
    }
  },
  rockets(c, k) { // rainbow hoops and stars
    ['#f472b6', '#fbbf24', '#34d399', '#38bdf8'].forEach((col, i) => {
      c.fillStyle = col;
      c.fillRect(0, 384 + i * 25, 1024, 25);
    });
    c.fillStyle = k.secondary;
    for (let i = 0; i < 46; i++) {
      const x = (i * 197) % 1024;
      const y = 60 + ((i * 113) % 300);
      const r = 3 + (i % 3) * 2;
      c.beginPath();
      for (let j = 0; j < 10; j++) c.lineTo(x + Math.sin((j * Math.PI) / 5) * (j % 2 ? r * 0.45 : r), y - Math.cos((j * Math.PI) / 5) * (j % 2 ? r * 0.45 : r));
      c.fill();
    }
  },
  keeper(c, k) { // big chevrons
    for (let i = 0; i < 3; i++) {
      c.strokeStyle = i % 2 ? k.secondary : shade(k.primary, 0.62);
      c.lineWidth = 26;
      for (const x of [256, 768]) {
        c.beginPath();
        c.moveTo(x - 256, 330 + i * 52);
        c.lineTo(x, 410 + i * 52);
        c.lineTo(x + 256, 330 + i * 52);
        c.stroke();
      }
    }
  },
  rival(c, k) { // sash
    c.strokeStyle = k.secondary;
    c.lineWidth = 46;
    for (const x of [256, 768]) {
      c.beginPath();
      c.moveTo(x - 190, 150);
      c.lineTo(x + 230, 480);
      c.stroke();
    }
  },
};

function jerseyTexture(kit, number, name) {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 640;
  const c = cv.getContext('2d');
  c.fillStyle = kit.primary;
  c.fillRect(0, 0, 1024, 640);
  c.save();
  c.beginPath();
  c.rect(0, 0, 1024, 512);
  c.clip();
  (PATTERNS[kit.id] || PATTERNS.keeper)(c, kit);
  c.restore();
  // Stitching along the hem and shoulders
  c.setLineDash([7, 6]);
  c.lineWidth = 2.5;
  c.strokeStyle = 'rgba(0,0,0,0.28)';
  for (const y of [478, 488, 516]) {
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(1024, y);
    c.stroke();
  }
  c.setLineDash([]);
  if (number != null) {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    const write = (t, x, y, size) => {
      c.save();
      c.translate(x, y);
      c.scale(0.88, 1);
      c.font = `${size}px ${FONT}`;
      c.lineWidth = size * 0.17;
      c.strokeStyle = kit.shorts;
      c.strokeText(t, 0, size * 0.03);
      c.strokeText(t, 0, 0);
      c.fillStyle = '#fff';
      c.fillText(t, 0, 0);
      c.restore();
    };
    write(String(number), 256, 262, 150);
    write(String(number), 768, 300, 226);
    if (name) write(name.toUpperCase(), 768, 142, 58);
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.flipY = false;
  t.anisotropy = 8;
  return t;
}

// ---------- Rig ----------

const ARM = 0.75; // how the arms and legs were held when sculpted (shapes.py)
const LEG = 0.1;
const MOUTHS = ['grin', 'cheer', 'gasp', 'grit', 'sad', 'grumpy'];

export function buildCharacter(o) {
  const root = new Group(); // feet on the ground
  const body = new Group(); // moves and tilts around the hips
  body.position.y = 0.5;
  root.add(body);
  const bones = {};
  const joint = (name, parent, x, y, z) => {
    const b = new Bone();
    b.name = name;
    b.position.set(x, y, z);
    parent.add(b);
    bones[name] = b;
    return b;
  };
  const hips = joint('hips', body, 0, 0, 0);
  const torso = joint('torso', hips, 0, 0, 0);
  const head = joint('head', torso, 0, 0.6, 0.012);
  const tail = joint('tail', head, 0, 0.245, -0.12);
  const arms = [];
  const legs = [];
  const eyes = [];
  for (const [s, n] of [[-1, 'R'], [1, 'L']]) { // side -1 is the character's own right
    const shoulder = joint(`arm${n}`, torso, s * 0.166, 0.318, 0);
    const elbow = joint(`elbow${n}`, shoulder, 0, -0.17, 0);
    const hip = joint(`leg${n}`, hips, s * 0.082, -0.03, 0);
    const knee = joint(`knee${n}`, hip, 0, -0.215, 0);
    shoulder.rotation.z = s * ARM;
    hip.rotation.z = s * LEG;
    arms.push({ shoulder, elbow, s });
    legs.push({ hip, knee, s });
    eyes.push({
      s, eye: joint(`eye${n}`, head, s * 0.082, 0.02, 0.122), lid: joint(`lid${n}`, head, s * 0.082, 0.02, 0.122), brow: joint(`brow${n}`, head, s * 0.082, 0.12, 0.17),
    });
  }
  root.updateMatrixWorld(true);
  const skeleton = new Skeleton(jointNames.map((n) => bones[n])); // remembers the sculpted pose

  const { kit, skin, hair } = o;
  const skinC = new Color(skin);
  const flush = new Color(skin).lerp(new Color('#ff3d3d'), 0.32);
  const lash = new Color(skin).multiplyScalar(0.10);
  const lip = new Color(skin).multiplyScalar(0.55).lerp(new Color('#b3262e'), 0.35);
  const isSkin = { rough: 0.52, glow: 1, g: flush, b: lash };
  const cloth = { rough: 0.82 };
  const hairy = { rough: 0.42, g: new Color(hair).multiplyScalar(1.35).lerp(new Color('#ffffff'), 0.07) };
  const hairC = new Color(hair).multiplyScalar(0.72);
  const boot = o.boots || '#f43f5e';
  const add = (name, base, look) => paint(name, base, look, o.far);
  const list = [
    add('legs', skinC, isSkin), add('shorts', kit.shorts, cloth), add('shorts_trim', kit.secondary, cloth),
    add('socks', o.socks || kit.primary, cloth), add('sock_trim', kit.secondary, cloth), add('collar', kit.secondary, cloth), add('sleeve_trim', kit.secondary, cloth),
    add('boots', boot, { rough: 0.28 }), add('boot_marks', '#ffffff', { rough: 0.45 }), add('soles', '#f1f5f9', { rough: 0.5 }),
    add(`hair_${o.hairStyle}`, hairC, hairy), add('brows', new Color(hair).multiplyScalar(0.4), { rough: 0.7 }),
  ];
  if (o.hairStyle === 'mohawk') list.push(add('buzz', '#2a1a0e', { rough: 0.85 }));
  if (o.hairStyle === 'ponytail') list.push(add('tail', hairC, hairy), add('hair_tie', '#fde047', cloth));
  if (o.headband) list.push(add('headband', o.headband, cloth));
  if (o.gloves) {
    list.push(add('arms_long', o.sleeves, cloth), add('gloves', o.gloves, { rough: 0.6 }), add('glove_cuffs', kit.secondary, cloth));
  } else {
    list.push(add('arms', skinC, isSkin));
    if (o.wristband) list.push(add('wristbands', o.wristband, cloth));
  }
  if (o.shades) {
    list.push(add('head_grumpy', skinC, isSkin), add('shades', '#0a0d18', { rough: 0.08 }));
  } else {
    const iris = new Color(o.eyes || '#5b3216');
    list.push(
      add('head', skinC, isSkin), add('lids', skinC, isSkin), add('eyes', '#fbfcff', { rough: 0.12 }),
      add('iris', iris.clone().multiplyScalar(0.55), { rough: 0.1, g: iris.clone().lerp(new Color('#ffffff'), 0.22), b: iris.clone().multiplyScalar(0.10) }),
      add('pupil', '#04050a', { rough: 0.06 }), add('glint', new Color(2.2, 2.2, 2.2), { rough: 0.3 }),
    );
  }

  const skinned = (geo, material) => {
    const m = new SkinnedMesh(geo, material);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    body.parent.add(m);
    m.bind(skeleton);
    return m;
  };
  const merge = (l) => {
    const g = mergeGeometries(l);
    l.forEach((x) => x.dispose());
    return g;
  };
  skinned(merge(list), bodyMat);
  const shirtTex = jerseyTexture(kit, o.number, o.name || '');
  const shirt = skinned(add('shirt', '#ffffff', { rough: 0.78 }), characterMaterial({ map: shirtTex, bumpMap: knitTexture(), bumpScale: 0.25 }));

  // Expressions: one mouth is shown at a time.
  const mouths = {};
  const look = { in: ['#4a0a16', 0.5], teeth: ['#ffffff', 0.25], tongue: ['#ee6a78', 0.35], lip: [lip, 0.45] };
  for (const name of MOUTHS) {
    const geos = Object.keys(look).filter((k) => parts[`mouth_${name}_${k}`]).map((k) => paint(`mouth_${name}_${k}`, look[k][0], { rough: look[k][1] }));
    const m = skinned(merge(geos), bodyMat);
    m.castShadow = false;
    m.visible = false;
    mouths[name] = m;
  }

  // Block of ice shown while frozen
  const ice = new Mesh(new BoxGeometry(0.72, 1.5, 0.56, 3, 5, 3), iceMat);
  const ip = ice.geometry.attributes.position;
  for (let i = 0; i < ip.count; i++) { // chip the corners a bit
    const k = Math.sin(ip.getX(i) * 91 + ip.getY(i) * 47 + ip.getZ(i) * 73) * 0.035;
    ip.setXYZ(i, ip.getX(i) + k, ip.getY(i), ip.getZ(i) - k);
  }
  ice.geometry = ice.geometry.toNonIndexed();
  ice.geometry.computeVertexNormals();
  ice.position.y = 0.72;
  ice.visible = false;
  root.add(ice);

  return {
    root, body, hips, torso, head, arms, legs, eyes, tail, ice, mouths, cur: null, clock: Math.random() * 10, blink: 1 + Math.random() * 3,
    fierce: Boolean(o.fierce), grumpy: Boolean(o.shades),
    dispose() {
      root.traverse((m) => {
        if (m.isMesh) m.geometry.dispose();
      });
      skeleton.dispose();
      shirt.material.dispose();
      shirtTex.dispose();
    },
  };
}

// ---------- Poses ----------
// Angles in radians. arm = [forward swing, sideways lift, elbow bend],
// leg = [forward swing, sideways, knee bend]. R is the character's own right.
// face = mouth to show, lid = how far the eyes close (0 open, 1 shut),
// brow = eyebrow height, frown = eyebrow angle.

const REST = {
  y: 0, x: 0, lid: 0, brow: 0, frown: 0, lean: 0, twist: 0, roll: 0, headX: 0, headY: 0, headZ: 0,
  armR: [0, 0.22, 0.25], armL: [0, 0.22, 0.25], legR: [0, 0.06, 0.05], legL: [0, 0.06, 0.05],
};

export const POSES = {
  idle: (t) => ({
    y: -0.008 + Math.sin(t * 2.4) * 0.006, lean: 0.05, headY: Math.sin(t * 0.8) * 0.12, headX: 0.04,
    armR: [0.1, 0.3 + Math.sin(t * 2.4) * 0.03, 0.55], armL: [-0.05, 0.3 + Math.sin(t * 2.4) * 0.03, 0.55],
    legR: [-0.12, 0.13, 0.2], legL: [0.12, 0.13, 0.16],
  }),
  windup: (t, k = 1) => ({
    face: 'grit', lid: 0.22, frown: 0.7, brow: -0.4, y: -0.02, lean: 0.16 * k, twist: -0.4 * k, headX: 0.12, headY: 0.35 * k,
    armR: [-0.5 * k, 0.6, 0.6], armL: [0.7 * k, 1.1, 0.4], legR: [-1.0 * k, 0.1, 1.35 * k], legL: [0.1, 0.1, 0.25],
  }),
  // k runs 1 -> 0 after the ball is struck
  strike: (t, k) => ({
    face: 'grit', lid: 0.1, frown: 0.5, y: 0.05 * Math.sin(k * Math.PI), lean: -0.22 * k, twist: 0.5 * k, headX: 0.1,
    armR: [-0.9 * k, 0.75, 0.3], armL: [0.9 * k, 1.15, 0.3], legR: [1.55 * k, 0.05, 0.1], legL: [-0.2 * k, 0.1, 0.12],
  }),
  cheer: (t) => {
    const j = Math.abs(Math.sin(t * 6.5));
    return {
      face: 'cheer', lid: 0.18, brow: 1, y: j * 0.2, lean: -0.08, headX: -0.2, headZ: Math.sin(t * 6.5) * 0.1,
      armR: [0.15, 2.6 + Math.sin(t * 13) * 0.2, 0.3], armL: [0.15, 2.6 - Math.sin(t * 13) * 0.2, 0.3],
      legR: [0.1, 0.22, 0.25 + j * 0.8], legL: [-0.1, 0.22, 0.25 + j * 0.8],
    };
  },
  hero: (t, k = 0) => [
    { lean: -0.03, headY: 0.1, armR: [-0.25, 0.75, 1.75], armL: [-0.25, 0.75, 1.75], legR: [0, 0.22, 0.02], legL: [0, 0.22, 0.02], y: -0.012 },
    { face: 'cheer', brow: 0.8, lean: 0.02, headZ: 0.12, armR: [0.25, 2.55 + Math.sin(t * 5) * 0.16, 0.25], armL: [-0.2, 0.7, 1.7], legR: [0, 0.1, 0.02], legL: [0.12, 0.2, 0.25] },
    { lean: -0.04, headZ: -0.1, headY: -0.1, armR: [1.0, 0.1, 2.0], armL: [1.0, 0.1, 2.0], legR: [0.1, 0.12, 0.1], legL: [-0.05, 0.16, 0.05] },
  ][k],
  ready: (t) => ({ // goalie crouch
    face: 'grit', frown: 0.5, y: -0.075 + Math.sin(t * 5) * 0.012, lean: 0.24, headX: -0.2,
    armR: [0.35, 0.95, 0.75], armL: [0.35, 0.95, 0.75], legR: [0.55, 0.3, 0.95], legL: [0.55, 0.3, 0.95],
  }),
  dive: (t, k) => { // k = -1..1, towards +x when positive
    const a = Math.abs(k);
    const hi = k > 0 ? 'armL' : 'armR';
    const lo = k > 0 ? 'armR' : 'armL';
    return {
      face: 'gasp', brow: 1, y: 0.22 * a, x: k * 0.12, roll: -k * 1.15, headX: -0.15,
      [hi]: [0.25, 2.9, 0.05], [lo]: [0.45, 2.45, 0.2], legR: [k > 0 ? 0.5 : -0.1, 0.25, 0.7], legL: [k > 0 ? -0.1 : 0.5, 0.25, 0.7],
    };
  },
  wall: (t) => ({ // hands down, bracing
    y: Math.sin(t * 2.6) * 0.004, lean: 0.03, headX: 0.06, headZ: Math.sin(t * 1.4) * 0.05,
    armR: [0.42, -0.2, 0.62], armL: [0.42, -0.2, 0.62], legR: [0, 0.07, 0.04], legL: [0, 0.07, 0.04],
  }),
  shuffle: (t, dir) => {
    const s = Math.sin(t * 10);
    return {
      y: -0.03 + Math.abs(s) * 0.035, lean: 0.12, roll: -dir * 0.07, headX: 0,
      armR: [0.3, 0.95 + s * 0.15, 0.7], armL: [0.3, 0.95 - s * 0.15, 0.7],
      legR: [0.25, 0.16 + Math.max(0, s) * 0.3, 0.5 + Math.max(0, -s) * 0.4], legL: [0.25, 0.16 + Math.max(0, -s) * 0.3, 0.5 + Math.max(0, s) * 0.4],
    };
  },
  sad: () => ({ face: 'sad', lid: 0.35, frown: -0.9, brow: 0.4, y: -0.02, lean: 0.24, headX: 0.5, armR: [0.2, 0.05, 0.15], armL: [0.2, 0.05, 0.15], legR: [0, 0.08, 0.1], legL: [0, 0.08, 0.1] }),
  knocked: (t) => ({ // flat on the back, wobbling
    face: 'gasp', lid: 0.45, brow: 0.8, frown: -0.6, y: -0.36, lean: -1.5, headX: 0.2, armR: [0.2, 1.7 + Math.sin(t * 9) * 0.15, 0.2], armL: [0.2, 1.7 - Math.sin(t * 9) * 0.15, 0.2],
    legR: [0.55 + Math.sin(t * 12) * 0.25, 0.3, 0.5], legL: [0.55 - Math.sin(t * 12) * 0.25, 0.3, 0.5],
  }),
};

const mix = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k);

// Ease the rig toward a pose. `rate` is how snappy it is (per second).
export function applyPose(rig, pose, dt, rate = 14) {
  const k = rig.cur ? 1 - Math.exp(-rate * dt) : 1;
  const cur = rig.cur || (rig.cur = { ...REST });
  for (const key in REST) cur[key] = mix(cur[key], pose[key] ?? REST[key], k);
  const c = cur;
  rig.body.position.set(c.x, 0.5 + c.y, 0);
  rig.body.rotation.set(c.lean < -0.5 ? c.lean : 0, 0, c.roll); // big leans tip the whole body
  rig.torso.rotation.set(c.lean < -0.5 ? 0 : c.lean, c.twist, 0);
  rig.head.rotation.set(c.headX, c.headY, c.headZ);
  for (const { shoulder, elbow, s } of rig.arms) {
    const a = s < 0 ? c.armR : c.armL;
    shoulder.rotation.set(-a[0], 0, s * a[1]);
    elbow.rotation.set(-a[2], 0, 0);
  }
  for (const { hip, knee, s } of rig.legs) {
    const l = s < 0 ? c.legR : c.legL;
    hip.rotation.set(-l[0], 0, s * l[1]);
    knee.rotation.set(l[2], 0, 0);
  }
  rig.tail.rotation.set(0.1 - c.y * 2.2, 0, Math.sin((rig.time || 0) * 3) * 0.1 - c.headY * 0.6);

  // Face: blinks, small glances, eyebrows, mouth
  rig.clock += dt;
  rig.blink -= dt;
  if (rig.blink < -0.16) rig.blink = 1.2 + Math.random() * 3.6;
  const shut = Math.max(c.lid, rig.blink < 0 ? Math.sin((-rig.blink / 0.16) * Math.PI) : 0);
  const glance = Math.sin(Math.floor(rig.clock / 1.7) * 12.9898) * 0.16;
  const frown = c.frown + (rig.fierce ? 0.45 : 0);
  for (const { s, eye, lid, brow } of rig.eyes) {
    eye.rotation.set(-c.headX * 0.35, glance - c.headY * 0.3, 0);
    lid.rotation.set(-0.98 + shut * 1.38 + (rig.fierce ? 0.14 : 0), 0, s * frown * 0.16);
    brow.position.set(s * 0.082, 0.12 + c.brow * 0.014 - shut * 0.006 - Math.max(0, frown) * 0.004, rig.grumpy ? 0.186 : 0.17);
    brow.rotation.z = s * (frown * 0.34 + (rig.grumpy ? 0.3 : 0));
  }
  const mouth = pose.face || (rig.grumpy ? 'grumpy' : 'grin');
  for (const name in rig.mouths) rig.mouths[name].visible = name === mouth;
}

// ---------- Casting ----------

const LOOKS = {
  blaze: { headband: '#ffffff', eyes: '#7a3b12', fierce: true, wristband: '#ffffff' },
  sparky: { eyes: '#4a2c14', wristband: '#38bdf8' },
  ziggy: { eyes: '#0e7490', wristband: '#f472b6' },
  boomer: { wristband: '#fde047', eyes: '#5b21b6', headband: '#fde047', fierce: true },
  nova: { eyes: '#be185d', wristband: '#fde047' },
  frosty: { wristband: '#ffffff', eyes: '#0369a1', headband: '#0ea5e9' },
};
export const makePlayer = (def, team) => buildCharacter({ ...def, ...LOOKS[def.id], kit: team, boots: def.superColor });

// The goalie and defenders are far from the camera, so they use lighter models.
export const makeKeeper = () => buildCharacter({
  far: true,
  skin: '#eab98a', hair: '#7c3f14', hairStyle: 'swept', eyes: '#166534', number: 1, name: 'Mitts', gloves: '#f8fafc', sleeves: '#a3e635', boots: '#fb923c',
  kit: { id: 'keeper', primary: '#a3e635', secondary: '#1a2e05', shorts: '#1f2937' },
});

const RIVALS = [
  { skin: '#d6a77a', hair: '#1c1917', hairStyle: 'spiky' },
  { skin: '#8d5524', hair: '#0c0a09', hairStyle: 'curly' },
  { skin: '#f1c9a5', hair: '#b45309', hairStyle: 'swept' },
  { skin: '#c68642', hair: '#1c1917', hairStyle: 'mohawk' },
  { skin: '#f4c29f', hair: '#78716c', hairStyle: 'spiky' },
];
export const makeRival = (i) => buildCharacter({
  ...RIVALS[i % RIVALS.length], far: true, shades: true, number: 20 + i, name: 'Rival', wristband: '#fb7185', boots: '#e11d48',
  kit: { id: 'rival', primary: '#334155', secondary: '#fb7185', shorts: '#0f172a' },
});
