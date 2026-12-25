// Super Kick Squad — the 3D people. Everything is modelled in code: each rig is
// about a dozen joint meshes with baked vertex colours, driven by simple poses.
//
// A rig faces +Z and stands about 1.4 units tall at scale 1.

import {
  BufferAttribute, CanvasTexture, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, Euler, Group, LatheGeometry, Matrix4, Mesh,
  MeshStandardMaterial, Quaternion, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2, Vector3, BoxGeometry, mergeGeometries,
} from './vendor/three.min.mjs';

const FONT = "'Lilita One', 'Trebuchet MS', sans-serif";
const UP = new Vector3(0, 1, 0);

// ---------- Building helpers ----------

// Collects coloured shapes and merges them into one geometry.
class Parts {
  constructor() {
    this.list = [];
  }

  add(geo, color, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
    const q = Array.isArray(rot) ? new Quaternion().setFromEuler(new Euler(...rot)) : rot;
    geo.applyMatrix4(new Matrix4().compose(new Vector3(...pos), q, new Vector3(...scale)));
    const c = new Color(color);
    const n = geo.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
    geo.setAttribute('color', new BufferAttribute(arr, 3));
    geo.deleteAttribute('uv');
    this.list.push(geo.index ? geo.toNonIndexed() : geo);
    return this;
  }

  mesh(material) {
    const m = new Mesh(mergeGeometries(this.list), material);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
}

const ball = (r, w = 20, h = 14) => new SphereGeometry(r, w, h);
// Profiles must run bottom to top or the surface comes out inside-out.
const lathe = (pts, seg = 24) => new LatheGeometry((pts[0][1] > pts[pts.length - 1][1] ? [...pts].reverse() : pts).map(([r, y]) => new Vector2(r, y)), seg);
const shade = (hex, k) => `#${new Color(hex).multiplyScalar(k).getHexString()}`;

const matte = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 });
const hairMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0 });
const glossy = new MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0 });
const iceMat = new MeshStandardMaterial({
  color: '#9be3ff', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.5, emissive: '#1b6fa8', emissiveIntensity: 0.35,
});

// ---------- Jersey ----------

const PATTERNS = {
  lions(c, k) { // lightning bolts
    c.fillStyle = k.secondary;
    for (const x of [84, 172, 340, 428]) {
      c.beginPath();
      [[-6, 30], [20, 30], [8, 112], [26, 112], [-18, 246], [-6, 142], [-24, 142]].forEach(([a, b]) => c.lineTo(x + a, b));
      c.fill();
    }
  },
  sharks(c, k) { // waves
    c.strokeStyle = k.secondary;
    c.lineWidth = 15;
    for (let y = 150; y < 260; y += 38) {
      c.beginPath();
      for (let x = -8; x <= 520; x += 8) c.lineTo(x, y + Math.sin((x / 512) * Math.PI * 16) * 9);
      c.stroke();
    }
  },
  tigers(c, k) { // claw stripes
    c.fillStyle = k.shorts;
    for (let i = 0; i < 12; i++) {
      const x = (i * 512) / 12;
      c.beginPath();
      c.moveTo(x, i % 2 ? 60 : 256);
      c.quadraticCurveTo(x + 30, 150, x + 8, i % 2 ? 170 : 130);
      c.quadraticCurveTo(x + 12, 170, x + 22, i % 2 ? 60 : 256);
      c.fill();
    }
  },
  rockets(c, k) { // rainbow hoops
    ['#f472b6', '#fbbf24', '#34d399', '#38bdf8'].forEach((col, i) => {
      c.fillStyle = col;
      c.fillRect(0, 168 + i * 15, 512, 15);
    });
    c.fillStyle = k.secondary;
    for (let i = 0; i < 40; i++) c.fillRect((i * 97) % 512, 30 + ((i * 53) % 120), 4, 4);
  },
  plain(c, k) {
    c.fillStyle = k.secondary;
    c.fillRect(0, 176, 512, 22);
    c.fillStyle = shade(k.primary, 1.5);
    c.fillRect(0, 204, 512, 8);
  },
};

function jerseyTexture(kit, number, name) {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = kit.primary;
  c.fillRect(0, 0, 512, 256);
  (PATTERNS[kit.id] || PATTERNS.plain)(c, kit);
  // Soft folds and shading under the arms.
  for (const x of [128, 384]) {
    const g = c.createLinearGradient(x - 70, 0, x + 70, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.26)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(x - 70, 0, 140, 256);
  }
  for (let i = 0; i < 16; i++) {
    c.strokeStyle = i % 2 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.09)';
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(i * 32 + 8, 256);
    c.quadraticCurveTo(i * 32 + 20, 200, i * 32 + ((i * 7) % 11), 158);
    c.stroke();
  }
  c.fillStyle = kit.secondary;
  c.fillRect(0, 0, 512, 24); // collar
  c.fillStyle = 'rgba(0,0,0,0.3)';
  c.fillRect(0, 24, 512, 4);
  c.fillRect(0, 246, 512, 10);
  if (number != null) {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    const write = (t, x, y, size, sx) => {
      c.save();
      c.translate(x, y);
      c.scale(sx, 1);
      c.font = `${size}px ${FONT}`;
      c.lineWidth = size * 0.17;
      c.strokeStyle = kit.shorts;
      c.strokeText(t, 0, 0);
      c.fillStyle = '#fff';
      c.fillText(t, 0, 0);
      c.restore();
    };
    // The texture is wider than it is tall once wrapped, so squeeze letters.
    write(String(number), 256, 160, 124, 0.62);
    write(name.toUpperCase(), 256, 68, 34, 0.72);
    for (const x of [0, 512]) write(String(number), x, 132, 66, 0.62);
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---------- Hair ----------

const HEAD_R = 0.215;

// Points spread over the hair-bearing part of the head.
function scalpPoints(n, front = 0.35) {
  const out = [];
  for (let i = 0; i < n * 2 && out.length < n; i++) {
    const y = 1 - ((i + 0.5) / (n * 2)) * 2;
    const a = i * 2.39996;
    const r = Math.sqrt(1 - y * y);
    const p = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    if (p.y > -0.35 && p.y - Math.max(0, p.z) * 0.85 > -front + (p.z > 0 ? 0.35 : 0)) out.push(p);
  }
  return out;
}

function addHair(parts, style, color) {
  const dark = shade(color, 0.72);
  const light = shade(color, 1.25);
  const cap = (r = HEAD_R * 1.05, sweep = 1.72) =>
    parts.add(new SphereGeometry(r, 26, 16, 0, Math.PI * 2, 0, sweep), dark, [0, 0.012, -0.012], [-0.5, 0, 0]);
  const spike = (dir, len, width, col, lean = [0, 0, 0]) => {
    const d = dir.clone().add(new Vector3(...lean)).normalize();
    const at = dir.clone().multiplyScalar(HEAD_R * 0.86).add(d.clone().multiplyScalar(len * 0.5));
    parts.add(new ConeGeometry(width, len, 9, 3), col, at.toArray(), new Quaternion().setFromUnitVectors(UP, d), [1, 1, 0.8]);
  };
  if (style === 'spiky') {
    cap();
    scalpPoints(30).forEach((p, i) => spike(p, 0.15 + (i % 3) * 0.028 + Math.max(0, p.y) * 0.05, 0.068, i % 3 ? color : light, [0, 0.55, -0.1]));
  } else if (style === 'mohawk') {
    parts.add(new SphereGeometry(HEAD_R * 1.025, 24, 14, 0, Math.PI * 2, 0, 1.6), '#33210f', [0, 0.008, -0.01], [-0.45, 0, 0]);
    for (let i = 0; i < 9; i++) {
      const a = 0.95 - i * 0.33;
      spike(new Vector3(0, Math.cos(a), Math.sin(a)), 0.2 - Math.abs(i - 3) * 0.013, 0.07, i % 2 ? color : light, [0, 0.12, -0.25]);
    }
  } else if (style === 'afro' || style === 'curly') {
    const big = style === 'afro';
    cap(HEAD_R * (big ? 1.22 : 1.07));
    scalpPoints(big ? 64 : 52).forEach((p, i) => {
      const r = big ? 0.066 : 0.046 + (i % 4) * 0.006;
      parts.add(ball(r, 9, 7), [color, color, light, dark][i % 4], p.multiplyScalar(HEAD_R * (big ? 1.27 : 1.08)).toArray());
    });
  } else if (style === 'ponytail') {
    cap(HEAD_R * 1.075);
    for (let i = 0; i < 7; i++) { // side-swept fringe
      const a = -0.85 + i * 0.27;
      parts.add(ball(0.062, 10, 8), i % 2 ? color : light, [Math.sin(a) * 0.17, 0.125 - Math.abs(a) * 0.035, Math.cos(a) * 0.165], [0.3, 0, a * 0.8], [1, 0.62, 0.75]);
    }
    scalpPoints(24, 0.1).forEach((p, i) => {
      if (p.z < 0.3) parts.add(ball(0.075, 9, 7), i % 2 ? color : dark, p.multiplyScalar(HEAD_R * 0.86).toArray());
    });
    parts.add(new TorusGeometry(0.042, 0.02, 8, 16), '#fde047', [0, 0.215, -0.1], [Math.PI / 2 - 0.5, 0, 0]);
  } else { // swept
    cap();
    scalpPoints(26).forEach((p, i) => spike(p, 0.15 + (i % 3) * 0.02, 0.075, i % 3 ? color : light, [0.75, 0.3, 0.1]));
  }
}

// ---------- Rig ----------

const limb = (r, len) => new CapsuleGeometry(r, len, 6, 14);

export function buildCharacter(o) {
  const root = new Group(); // feet on the ground
  const body = new Group(); // moves and tilts around the hips
  root.add(body);
  const joint = (parent, x, y, z) => {
    const g = new Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  const put = (parent, parts, material = matte) => {
    const m = parts.mesh(material);
    parent.add(m);
    return m;
  };
  const { kit, skin } = o;
  const skinDark = shade(skin, 0.78);

  // Hips and shirt
  const hips = joint(body, 0, 0.5, 0);
  put(hips, new Parts().add(lathe([[0, -0.09], [0.1, -0.085], [0.155, -0.04], [0.152, 0.03], [0, 0.04]]), kit.shorts, [0, 0, 0], [0, 0, 0], [1, 1, 0.8]));
  const torso = joint(hips, 0, 0, 0);
  const shirtTex = jerseyTexture(kit, o.number, o.name || '');
  const shirt = new Mesh(
    lathe([[0, -0.012], [0.165, -0.025], [0.178, -0.015], [0.176, 0.06], [0.169, 0.15], [0.172, 0.25], [0.166, 0.32], [0.13, 0.37], [0.082, 0.392], [0.07, 0.4], [0, 0.4]], 36),
    new MeshStandardMaterial({ map: shirtTex, roughness: 0.72 }),
  );
  shirt.scale.z = 0.76;
  shirt.castShadow = true;
  shirt.receiveShadow = true;
  torso.add(shirt);
  put(torso, new Parts()
    .add(new CylinderGeometry(0.056, 0.064, 0.1, 14), skinDark, [0, 0.42, 0])
    .add(new TorusGeometry(0.074, 0.016, 8, 20), kit.secondary, [0, 0.397, 0], [Math.PI / 2, 0, 0], [1, 0.8, 1]));

  // Head
  const head = joint(torso, 0, 0.6, 0.012);
  const face = new Parts()
    .add(ball(HEAD_R, 32, 24), skin, [0, 0, 0], [0, 0, 0], [1, 0.98, 0.96])
    .add(ball(0.15, 24, 18), skin, [0, -0.082, 0.042], [0, 0, 0], [1.16, 0.84, 1]) // jaw
    .add(ball(0.03, 12, 10), shade(skin, 0.94), [0, -0.028, 0.212]); // nose
  for (const s of [-1, 1]) {
    face.add(ball(0.048, 12, 10), skin, [s * 0.212, -0.02, -0.005], [0, 0, 0], [0.55, 1, 0.85]);
    face.add(ball(0.026, 10, 8), skinDark, [s * 0.226, -0.02, 0.006], [0, 0, 0], [0.5, 1, 0.8]);
    face.add(ball(0.04, 12, 10), new Color(skin).lerp(new Color('#ff5a5a'), 0.16), [s * 0.128, -0.066, 0.145], [0, s * 0.65, 0], [1, 0.8, 0.45]);
    if (!o.shades) {
      face.add(limb(0.0145, 0.056), shade(o.hair, 0.42), [s * 0.08, 0.112, 0.184], [0, s * 0.35, Math.PI / 2 - s * (o.fierce ? -0.3 : 0.16)]);
    }
  }
  if (o.grumpy) {
    face.add(new TorusGeometry(0.05, 0.011, 8, 16, Math.PI * 0.7), '#5b1f1f', [0, -0.15, 0.176], [0.25, 0, Math.PI * 0.15]);
  } else {
    // Big open grin: half a bowl, with teeth along the top and turned-up corners
    const bowl = (r) => new SphereGeometry(r, 24, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    face.add(bowl(0.072), '#5e0f1c', [0, -0.074, 0.181], [0.12, 0, 0], [1, 0.86, 0.42]);
    face.add(limb(0.0115, 0.092), '#ffffff', [0, -0.085, 0.201], [0, 0, Math.PI / 2], [1, 1, 0.7]);
    face.add(ball(0.034, 14, 8), '#f0707c', [0, -0.117, 0.193], [0.1, 0, 0], [1, 0.45, 0.5]);
    for (const s of [-1, 1]) face.add(limb(0.007, 0.018), skinDark, [s * 0.077, -0.069, 0.188], [0, s * 0.4, s * 0.7]);
  }
  put(head, face);

  const shine = new Parts();
  for (const s of [-1, 1]) {
    if (o.shades) {
      shine.add(new BoxGeometry(0.15, 0.078, 0.03, 4, 2, 1), '#0b0f1a', [s * 0.085, 0.03, 0.194], [0, s * 0.36, s * -0.08]);
      shine.add(new BoxGeometry(0.012, 0.018, 0.2), '#0b0f1a', [s * 0.205, 0.045, 0.09]);
    } else {
      shine.add(ball(0.052, 20, 16), '#ffffff', [s * 0.08, 0.024, 0.171], [0, s * 0.36, 0], [0.92, 1.18, 0.5]);
      shine.add(ball(0.033, 18, 14), o.eyes || '#3b2412', [s * 0.078, 0.02, 0.1885], [0, s * 0.3, 0], [0.95, 1.18, 0.4]);
      shine.add(ball(0.021, 14, 10), '#05060a', [s * 0.077, 0.02, 0.1965], [0, s * 0.3, 0], [0.95, 1.18, 0.4]);
      shine.add(ball(0.0105, 10, 8), '#ffffff', [s * 0.077 + 0.012, 0.042, 0.2], [0, 0, 0], [1, 1, 0.5]);
    }
  }
  if (o.shades) shine.add(new BoxGeometry(0.05, 0.022, 0.02), '#0b0f1a', [0, 0.045, 0.216]);
  put(head, shine, glossy);

  const hair = new Parts();
  addHair(hair, o.hairStyle, o.hair);
  if (o.headband) hair.add(new TorusGeometry(HEAD_R * 1.02, 0.02, 8, 36), o.headband, [0, 0.088, 0], [Math.PI / 2 - 0.12, 0, 0], [0.93, 0.93, 1.6]);
  put(head, hair, hairMat);

  let tail = null;
  if (o.hairStyle === 'ponytail') {
    tail = joint(head, 0, 0.235, -0.12);
    const p = new Parts();
    for (let i = 0; i < 9; i++) {
      const a = (i / 8) * 2.5; // up, over and down the back
      p.add(ball(0.085 * (1 - i * 0.07) + 0.012, 14, 10), i % 2 ? o.hair : shade(o.hair, 1.2), [0, Math.sin(a) * 0.12 + 0.02 - i * i * 0.0042, -0.015 - i * 0.026]);
    }
    put(tail, p, hairMat);
  }

  // Arms. side -1 is the character's own right.
  const arms = [];
  const legs = [];
  const boot = o.boots || '#f43f5e';
  const sock = o.socks || kit.primary;
  for (const s of [-1, 1]) {
    const shoulder = joint(torso, s * 0.166, 0.318, 0);
    put(shoulder, new Parts()
      .add(limb(0.043, 0.13), skin, [0, -0.09, 0])
      .add(lathe([[0, 0.052], [0.04, 0.045], [0.062, 0.015], [0.069, -0.04], [0.074, -0.1], [0.06, -0.1], [0, -0.07]], 18), kit.primary)
      .add(new TorusGeometry(0.069, 0.011, 8, 18), kit.secondary, [0, -0.095, 0], [Math.PI / 2, 0, 0]));
    const elbow = joint(shoulder, 0, -0.17, 0);
    const fore = new Parts().add(limb(0.039, 0.1), o.sleeves || skin, [0, -0.06, 0]);
    if (o.gloves) {
      fore.add(new CylinderGeometry(0.052, 0.046, 0.06, 14), kit.secondary, [0, -0.11, 0]);
      fore.add(ball(0.074, 14, 12), o.gloves, [0, -0.185, 0], [0, 0, 0], [1, 1.05, 0.62]);
      for (let f = 0; f < 4; f++) fore.add(limb(0.0225, 0.05), o.gloves, [(f - 1.5) * 0.036, -0.26 + Math.abs(f - 1.5) * 0.009, 0], [0, 0, (f - 1.5) * 0.14]);
      fore.add(limb(0.024, 0.04), o.gloves, [-s * 0.075, -0.18, 0.01], [0, 0, -s * 0.8]);
    } else {
      fore.add(ball(0.05, 14, 12), skin, [0, -0.155, 0], [0, 0, 0], [0.85, 1.05, 0.95]);
      fore.add(limb(0.0165, 0.03), skin, [-s * 0.02, -0.15, 0.044], [0.5, 0, 0]);
      if (o.wristband) fore.add(new CylinderGeometry(0.046, 0.046, 0.045, 16), o.wristband, [0, -0.1, 0]);
    }
    put(elbow, fore);
    arms.push({ shoulder, elbow, s });

    const hip = joint(hips, s * 0.082, -0.03, 0);
    put(hip, new Parts()
      .add(limb(0.055, 0.13), skin, [0, -0.11, 0])
      .add(lathe([[0, 0.03], [0.075, 0.02], [0.085, -0.03], [0.094, -0.135], [0.08, -0.135], [0, -0.1]], 20), kit.shorts)
      .add(new TorusGeometry(0.087, 0.0085, 8, 20), kit.secondary, [0, -0.13, 0], [Math.PI / 2, 0, 0]));
    const knee = joint(hip, 0, -0.215, 0);
    put(knee, new Parts()
      .add(ball(0.053, 14, 10), skin)
      .add(limb(0.052, 0.12), sock, [0, -0.105, 0])
      .add(new TorusGeometry(0.053, 0.013, 8, 18), kit.secondary, [0, -0.045, 0], [Math.PI / 2, 0, 0])
      .add(new TorusGeometry(0.052, 0.007, 8, 18), kit.secondary, [0, -0.08, 0], [Math.PI / 2, 0, 0])
      .add(ball(0.066, 18, 12), boot, [0, -0.205, 0.01], [0, 0, 0], [0.9, 0.8, 1.05])
      .add(ball(0.066, 18, 12), boot, [0, -0.218, 0.075], [0.12, 0, 0], [0.92, 0.6, 1.35])
      .add(ball(0.066, 18, 8), '#f8fafc', [0, -0.243, 0.05], [0, 0, 0], [1, 0.26, 1.85])
      .add(limb(0.008, 0.05), '#ffffff', [0, -0.178, 0.095], [0.35, 0, Math.PI / 2]));
    legs.push({ hip, knee, s });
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
    root, body, hips, torso, head, arms, legs, tail, ice, seed: Math.random() * 10, cur: null,
    dispose() {
      root.traverse((m) => {
        if (m.isMesh) m.geometry.dispose();
      });
      shirt.material.dispose();
      shirtTex.dispose();
    },
  };
}

// ---------- Poses ----------
// Angles in radians. arm = [forward swing, sideways lift, elbow bend],
// leg = [forward swing, sideways, knee bend]. R is the character's own right.

const REST = {
  y: 0, x: 0, lean: 0, twist: 0, roll: 0, headX: 0, headY: 0, headZ: 0,
  armR: [0, 0.22, 0.25], armL: [0, 0.22, 0.25], legR: [0, 0.06, 0.05], legL: [0, 0.06, 0.05],
};

export const POSES = {
  idle: (t) => ({
    y: -0.008 + Math.sin(t * 2.4) * 0.006, lean: 0.05, headY: Math.sin(t * 0.8) * 0.12, headX: 0.04,
    armR: [0.1, 0.3 + Math.sin(t * 2.4) * 0.03, 0.55], armL: [-0.05, 0.3 + Math.sin(t * 2.4) * 0.03, 0.55],
    legR: [-0.12, 0.13, 0.2], legL: [0.12, 0.13, 0.16],
  }),
  windup: (t, k = 1) => ({
    y: -0.02, lean: 0.16 * k, twist: -0.4 * k, headX: 0.12, headY: 0.35 * k,
    armR: [-0.5 * k, 0.6, 0.6], armL: [0.7 * k, 1.1, 0.4], legR: [-1.0 * k, 0.1, 1.35 * k], legL: [0.1, 0.1, 0.25],
  }),
  // k runs 1 -> 0 after the ball is struck
  strike: (t, k) => ({
    y: 0.05 * Math.sin(k * Math.PI), lean: -0.22 * k, twist: 0.5 * k, headX: 0.1,
    armR: [-0.9 * k, 0.75, 0.3], armL: [0.9 * k, 1.15, 0.3], legR: [1.55 * k, 0.05, 0.1], legL: [-0.2 * k, 0.1, 0.12],
  }),
  cheer: (t) => {
    const j = Math.abs(Math.sin(t * 6.5));
    return {
      y: j * 0.2, lean: -0.08, headX: -0.2, headZ: Math.sin(t * 6.5) * 0.1,
      armR: [0.15, 2.6 + Math.sin(t * 13) * 0.2, 0.3], armL: [0.15, 2.6 - Math.sin(t * 13) * 0.2, 0.3],
      legR: [0.1, 0.22, 0.25 + j * 0.8], legL: [-0.1, 0.22, 0.25 + j * 0.8],
    };
  },
  hero: (t, k = 0) => [
    { lean: -0.03, headY: 0.1, armR: [-0.25, 0.75, 1.75], armL: [-0.25, 0.75, 1.75], legR: [0, 0.22, 0.02], legL: [0, 0.22, 0.02], y: -0.012 },
    { lean: 0.02, headZ: 0.12, armR: [0.25, 2.55 + Math.sin(t * 5) * 0.16, 0.25], armL: [-0.2, 0.7, 1.7], legR: [0, 0.1, 0.02], legL: [0.12, 0.2, 0.25] },
    { lean: -0.04, headZ: -0.1, headY: -0.1, armR: [1.0, 0.1, 2.0], armL: [1.0, 0.1, 2.0], legR: [0.1, 0.12, 0.1], legL: [-0.05, 0.16, 0.05] },
  ][k],
  ready: (t) => ({ // goalie crouch
    y: -0.075 + Math.sin(t * 5) * 0.012, lean: 0.24, headX: -0.2,
    armR: [0.35, 0.95, 0.75], armL: [0.35, 0.95, 0.75], legR: [0.55, 0.3, 0.95], legL: [0.55, 0.3, 0.95],
  }),
  dive: (t, k) => { // k = -1..1, towards +x when positive
    const a = Math.abs(k);
    const hi = k > 0 ? 'armL' : 'armR';
    const lo = k > 0 ? 'armR' : 'armL';
    return {
      y: 0.22 * a, x: k * 0.12, roll: -k * 1.15, headX: -0.15,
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
  sad: () => ({ y: -0.02, lean: 0.24, headX: 0.5, armR: [0.2, 0.05, 0.15], armL: [0.2, 0.05, 0.15], legR: [0, 0.08, 0.1], legL: [0, 0.08, 0.1] }),
  knocked: (t) => ({ // flat on the back, wobbling
    y: -0.36, lean: -1.5, headX: 0.2, armR: [0.2, 1.7 + Math.sin(t * 9) * 0.15, 0.2], armL: [0.2, 1.7 - Math.sin(t * 9) * 0.15, 0.2],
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
  rig.hips.position.set(0, 0, 0);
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
  if (rig.tail) rig.tail.rotation.set(-0.15 - c.y * 2.2, 0, Math.sin((rig.time || 0) * 3) * 0.12 - c.headY);
}

// ---------- Casting ----------

const LOOKS = {
  blaze: { headband: '#ffffff', eyes: '#7a3b12', fierce: true, wristband: '#ffffff' },
  sparky: { eyes: '#4a2c14', wristband: '#38bdf8' },
  ziggy: { eyes: '#0e7490', wristband: '#f472b6' },
  boomer: { eyes: '#5b21b6', headband: '#fde047', fierce: true },
  nova: { eyes: '#be185d', wristband: '#fde047' },
  frosty: { eyes: '#0369a1', headband: '#0ea5e9' },
};
export const makePlayer = (def, team) => buildCharacter({ ...def, ...LOOKS[def.id], kit: team, boots: def.superColor });

export const makeKeeper = () => buildCharacter({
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
  ...RIVALS[i % RIVALS.length], shades: true, grumpy: true, number: 20 + i, name: 'Rival', boots: '#e11d48',
  kit: { id: 'rival', primary: '#334155', secondary: '#fb7185', shorts: '#0f172a' },
});
