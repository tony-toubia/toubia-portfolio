// Super Kick Squad — the 3D stadium: sky, stands, crowd, pitch, goal and ball.
//
// 3D space: the middle of the goal line is the origin, +X is right, +Y is up
// and the pitch runs toward +Z. A ball on the spot sits at z = level.dist.

import {
  AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide,
  Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry,
  RepeatWrapping, ShaderMaterial, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3, ExtrudeGeometry, Shape, CircleGeometry, mergeGeometries,
} from './vendor/three.min.mjs';
import { FIELD } from './core.mjs';
import { parts } from './models.mjs';

const { GOAL_HALF, GOAL_H, NET_DEPTH, BALL_R } = FIELD;
const FONT = "'Lilita One', 'Trebuchet MS', sans-serif";
const rand = (a, b) => a + Math.random() * (b - a);
const TONE = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

// Goal Rush is played at sunset, Free Kicks at night.
export const THEMES = {
  sunset: {
    top: '#1d4fa8', mid: '#f08a5d', low: '#ffd08a', stars: 0.15, cloud: '#ffc9a3', fog: '#c98a7a',
    key: '#ffe2b8', keyI: 3.1, rim: '#ff9a5a', rimI: 1.7, hemiTop: '#a9c8ff', hemiLow: '#3f7a35', hemiI: 0.95, beams: 0.1, crowd: 0.95, env: 0.55,
  },
  night: {
    top: '#050a24', mid: '#1c2f7a', low: '#5a3fa0', stars: 1, cloud: '#33418c', fog: '#1b2458',
    key: '#eaf2ff', keyI: 3.2, rim: '#7aa8ff', rimI: 2.2, hemiTop: '#7f9cff', hemiLow: '#1f5a35', hemiI: 0.75, beams: 0.24, crowd: 0.72, env: 0.5,
  },
};

function canvasTexture(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const NOISE = `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return noise(p) * .5 + noise(p * 2.1 + 7.) * .27 + noise(p * 4.3 + 3.) * .15 + noise(p * 8.9) * .08; }`;

// Pitch colour at a world position, shared by the ground and the grass blades.
const PITCH = `${NOISE}
float band(float d, float w, float aa){ return 1. - smoothstep(w - aa, w + aa, abs(d)); }
float seg(float v, float lo, float hi, float aa){ return smoothstep(lo - aa, lo + aa, v) * (1. - smoothstep(hi - aa, hi + aa, v)); }
float box(vec2 p, float hw, float depth, float aa){
  return max(band(p.y - depth, .06, aa) * seg(p.x, -hw - .06, hw + .06, aa), band(abs(p.x) - hw, .06, aa) * seg(p.y, 0., depth, aa)); }
float lines(vec2 p, float aa){
  float l = band(p.y, .06, aa);
  l = max(l, box(p, 9., 8., aa));
  l = max(l, box(p, 5.5, 2.8, aa));
  l = max(l, band(length(p - vec2(0., 5.6)), .11, aa));
  l = max(l, band(length(p - vec2(0., 5.6)) - 4.4, .06, aa) * step(8., p.y));
  l = max(l, band(length(p - vec2(0., 34.)) - 6., .06, aa));
  l = max(l, band(abs(p.x) - 13., .06, aa) * step(0., p.y));
  return l; }
vec3 pitchColor(vec2 p, float aa, float lineAmt){
  float s = smoothstep(-.12, .12, sin(p.y * 1.5708));
  float c = smoothstep(-.12, .12, sin(p.x * 1.5708 + .785));
  vec3 g = mix(vec3(.036, .185, .020), vec3(.098, .345, .034), s * .74 + c * .26);
  g *= .8 + .42 * fbm(p * .55);
  g *= .86 + .28 * noise(p * 9.);
  float wear = smoothstep(2.6, .2, length((p - vec2(0., .55)) * vec2(.62, 1.7))) * (.35 + .65 * noise(p * 5.));
  g = mix(g, vec3(.20, .155, .06), wear * .5);
  return mix(g, vec3(.86, .92, .84), lines(p, aa) * lineAmt * (.82 + .18 * noise(p * 22.))); }`;

// ---------- Sky ----------

function makeSky() {
  const mat = new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new Color() }, mid: { value: new Color() }, low: { value: new Color() }, cloud: { value: new Color() }, stars: { value: 1 }, time: { value: 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `${NOISE}
      varying vec3 vD; uniform vec3 top, mid, low, cloud; uniform float stars, time;
      void main(){
        vec3 d = normalize(vD); float h = max(d.y, 0.);
        vec3 c = mix(low, mid, smoothstep(.12, .3, h)); c = mix(c, top, smoothstep(.26, .62, h));
        vec2 uv = d.xz / (h + .22);
        float cl = smoothstep(.46, .8, fbm(uv * 1.7 + time * .006));
        c = mix(c, cloud, cl * .55 * smoothstep(.1, .3, h));
        vec2 sp = d.xy * 90. / (1. + abs(d.z)); vec2 id = floor(sp);
        float r = hash(id); float tw = .6 + .4 * sin(time * 2. + r * 40.);
        c += stars * tw * step(.955, r) * smoothstep(.16, 0., length(fract(sp) - .5)) * (1. - cl) * smoothstep(.2, .4, h) * 1.4;
        gl_FragColor = vec4(c, 1.); ${TONE}
      }`,
  });
  const m = new Mesh(new SphereGeometry(140, 32, 20), mat);
  m.renderOrder = -10;
  return m;
}

// ---------- Stands ----------

// The front edge of the stands: a U around the goal end, as points with
// outward normals. Row n is this line pushed outward.
function standPath() {
  const pts = [];
  const X = 17;
  const Z = -7.5;
  const R = 6;
  for (let z = 32; z > Z + R; z -= 2.5) pts.push([-X, z, -1, 0]);
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI + (i / 8) * (Math.PI / 2);
    pts.push([-X + R + Math.cos(a) * R, Z + R + Math.sin(a) * R, Math.cos(a), Math.sin(a)]);
  }
  for (let x = -X + R + 2; x < X - R; x += 2) pts.push([x, Z, 0, -1]);
  for (let i = 0; i <= 8; i++) {
    const a = -Math.PI / 2 + (i / 8) * (Math.PI / 2);
    pts.push([X - R + Math.cos(a) * R, Z + R + Math.sin(a) * R, Math.cos(a), Math.sin(a)]);
  }
  for (let z = Z + R + 2.5; z <= 33; z += 2.5) pts.push([X, z, 1, 0]);
  return pts;
}

// A Blender part with its baked shading, optionally tinted, ready to merge.
export function shaded(name, color = '#ffffff') {
  const g = parts[name].clone();
  const c = new Color(color);
  const col = g.attributes.color;
  for (let i = 0; i < col.count; i++) {
    const ao = 0.12 + 0.88 * col.getX(i);
    col.setXYZ(i, c.r * ao, c.g * ao, c.b * ao);
  }
  return g;
}

const VIEW_Z = 13; // nothing in the stands beyond this is ever on screen

// Sweeps a profile ([outward, height] points) along the path.
function sweep(path, profile, uLen = 1) {
  const pos = [];
  const uv = [];
  const idx = [];
  let run = 0;
  path.forEach((p, i) => {
    if (i) run += Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]);
    profile.forEach(([o, h], j) => {
      pos.push(p[0] + p[2] * o, h, p[1] + p[3] * o);
      uv.push(run / uLen, j / (profile.length - 1));
      if (i && j) {
        const n = profile.length;
        const a = (i - 1) * n + j - 1;
        idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
      }
    });
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

const ROWS = 12;
const ROW_D = 0.86;
const ROW_H = 0.56;
const TIER = 6; // a walkway splits the stand after this row
const rowAt = (r) => {
  const up = r >= TIER;
  return { o: 1.4 + r * ROW_D + (up ? 1.1 : 0), h: 1.35 + r * ROW_H + (up ? 1.2 : 0) };
};

function makeStands(path) {
  const g = new Group();
  const profile = [[0, 0], [0, 1.3], [0.9, 1.3]];
  for (let r = 0; r < ROWS; r++) {
    const { o, h } = rowAt(r);
    profile.push([o - 0.35, h], [o - 0.35 + ROW_D, h]);
  }
  const topRow = rowAt(ROWS);
  profile.push([topRow.o, topRow.h + 2]);
  g.add(new Mesh(sweep(path, profile), new MeshStandardMaterial({ color: '#39437a', roughness: 0.9, side: DoubleSide })));

  // Roof canopy with a lit underside
  const roofY = topRow.h + 1.9;
  const back = topRow.o + 0.4;
  g.add(new Mesh(sweep(path, [[back, roofY - 0.2], [back - 2.4, roofY + 0.5], [back - 5, roofY + 0.75], [back - 5.1, roofY + 0.35], [back - 2.4, roofY + 0.1], [back, roofY - 0.6]]),
    new MeshStandardMaterial({ color: '#8e9bd0', roughness: 0.7, envMapIntensity: 0.3, side: DoubleSide })));
  const led = new MeshBasicMaterial({ color: '#ffffff', side: DoubleSide });
  g.add(new Mesh(sweep(path, [[back - 5.13, roofY + 0.33], [back - 5.13, roofY + 0.77]]), led));
  const lamp = new MeshBasicMaterial({ color: new Color(1.5, 1.4, 1.2), side: DoubleSide });
  g.add(new Mesh(sweep(path, [[back - 4.2, roofY + 0.18], [back - 3.9, roofY + 0.14]]), lamp));

  return { group: g, led, roofY, roofFront: back - 5.1 };
}

// ---------- Crowd ----------
// Thousands of little fans in one draw call, animated on the GPU.

// What each fan is made of. `kind` tells the shader how to colour a part.
const KIND = { shirt: 0, skin: 1, hair: 2, sleeve: 3, dark: 4, scarf: 5, foam: 6 };
const OUTFITS = [
  { hair: 'prop_hair_short' }, { hair: 'prop_hair_long', scarf: true }, { hair: 'prop_beanie', scarf: true, hat: true }, { hair: 'prop_cap', hat: true, foam: true },
];

function fanGeometry(outfit, near) {
  const list = [];
  const tag = (name, kind, limb = 0, x = 0) => {
    const g = ((!near && parts[`${name}_far`]) || parts[name]).clone().toNonIndexed();
    const n = g.attributes.position.count;
    const info = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) info.set([kind, limb, g.attributes.color.getX(i)], i * 3);
    if (x) g.translate(x, 0.475, 0);
    g.setAttribute('info', new BufferAttribute(info, 3));
    g.deleteAttribute('color');
    list.push(g);
  };
  tag('prop_fan_body', KIND.shirt);
  tag('prop_fan_head', KIND.skin);
  tag(outfit.hair, outfit.hat ? KIND.scarf : KIND.hair);
  if (near) tag('prop_fan_face', KIND.dark);
  if (near && outfit.scarf) tag('prop_scarf', KIND.scarf);
  for (const s of [-1, 1]) {
    tag('prop_fan_arm', KIND.sleeve, s, s * 0.125);
    if (outfit.foam && s > 0) tag('prop_foam_finger', KIND.foam, s, s * 0.125);
    else if (near) tag('prop_fan_hand', KIND.skin, s, s * 0.125);
  }
  return mergeGeometries(list);
}

function makeCrowd(path, density) {
  const seats = [];
  const groups = Array.from({ length: OUTFITS.length * 2 }, () => ({ place: [], shirt: [], look: [] }));
  const skins = ['#f4c29f', '#8d5524', '#e0ac69', '#c68642', '#ffdbac', '#5c3a1e'].map((c) => new Color(c));
  const shirts = ['#f8fafc', '#ef4444', '#3b82f6', '#fbbf24', '#22c55e', '#a855f7', '#f472b6', '#0f172a'].map((c) => new Color(c));
  for (let r = 0; r < ROWS; r++) {
    const { o, h } = rowAt(r);
    let carry = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      const ax = a[0] + a[2] * o;
      const az = a[1] + a[3] * o;
      const bx = b[0] + b[2] * o;
      const bz = b[1] + b[3] * o;
      const len = Math.hypot(bx - ax, bz - az);
      for (; carry < len; carry += 0.58) {
        const k = carry / len;
        if (az + (bz - az) * k > VIEW_Z) continue;
        const nx = a[2] + (b[2] - a[2]) * k;
        const nz = a[3] + (b[3] - a[3]) * k;
        const x = ax + (bx - ax) * k;
        const z = az + (bz - az) * k;
        const facing = Math.atan2(-nx, -nz);
        seats.push(new Matrix4().makeRotationY(facing).setPosition(x + nx * 0.1, h, z + nz * 0.1));
        if (Math.random() > density) continue;
        // Detailed fans only in the lower rows behind the goal
        const near = r < TIER && Math.abs(x) < 15 && z < -4;
        const { place, shirt, look } = groups[Math.floor(Math.random() * OUTFITS.length) + (near ? 0 : OUTFITS.length)];
        place.push(ax + (bx - ax) * k + rand(-0.07, 0.07), h, az + (bz - az) * k, Math.atan2(-nx, -nz) + rand(-0.25, 0.25));
        // A negative red channel means "wears the home shirt".
        const c = shirts[Math.floor(Math.random() * shirts.length)];
        if (Math.random() < 0.42) shirt.push(-1, 0, 0);
        else shirt.push(c.r, c.g, c.b);
        const s = skins[Math.floor(Math.random() * skins.length)];
        look.push(s.r, s.g, s.b, Math.random());
      }
      carry -= len;
    }
  }
  const mat = new ShaderMaterial({
    uniforms: { time: { value: 0 }, hype: { value: 0 }, home: { value: new Color() }, home2: { value: new Color() }, lit: { value: 1 }, tint: { value: new Color('#ffffff') } },
    vertexShader: `
      attribute vec3 info; attribute vec4 place; attribute vec3 shirt; attribute vec4 look;
      uniform float time, hype, lit; uniform vec3 home, home2, tint; varying vec3 vC;
      void main(){
        float ph = look.w, kind = info.x, limb = info.y; vec3 p = position; vec3 n = normal;
        float excited = clamp(hype * 1.5 - ph * .35 + step(.93, ph) * .5, 0., 1.);
        float beat = abs(sin(time * (5. + ph * 4.) + ph * 20.));
        if (limb != 0.) { // arms: hang down, or go up and wave
          vec3 joint = vec3(limb * .125, .475, 0.);
          float a = mix(2.62, .2 + .45 * beat, excited) * -limb;
          float ca = cos(a), sa = sin(a);
          p -= joint;
          p = vec3(p.x * ca - p.y * sa, p.x * sa + p.y * ca, p.z) + joint;
          n = vec3(n.x * ca - n.y * sa, n.x * sa + n.y * ca, n.z);
        }
        p.x += sin(time * 1.3 + ph * 30.) * .03 * p.y;
        p.y += excited * beat * .24;
        p *= .94 + .2 * fract(ph * 7.3);
        float c = cos(place.w), sn = sin(place.w);
        p = vec3(c * p.x + sn * p.z, p.y, -sn * p.x + c * p.z) + place.xyz;
        n = vec3(c * n.x + sn * n.z, n.y, -sn * n.x + c * n.z);
        vec3 sh = shirt.r < 0. ? (fract(ph * 13.) > .3 ? home : home2) : shirt;
        vec3 hair = mix(vec3(.025, .015, .01), vec3(.36, .17, .05), step(.6, fract(ph * 5.)));
        vec3 club = fract(ph * 23.) > .35 ? home : home2;
        vec3 col = sh;
        if (kind > .5) col = look.rgb;
        if (kind > 1.5) col = hair;
        if (kind > 2.5) col = fract(ph * 3.) > .4 ? sh : look.rgb;
        if (kind > 3.5) col = vec3(.02, .01, .015);
        if (kind > 4.5) col = mix(club, home2 + home - club, step(0., sin(position.y * 95.)) * step(position.y, .62));
        if (kind > 5.5) col = club;
        float l = .30 + .55 * max(dot(n, normalize(vec3(-.35, .75, .6))), 0.) + .22 * max(n.y, 0.);
        vC = col * tint * l * (info.z * .85 + .15) * lit * mix(1.12, .66, clamp((place.y - 1.) / 8., 0., 1.));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); ${TONE} }`,
  });
  const group = new Group();
  groups.forEach(({ place, shirt, look }, i) => {
    const merged = fanGeometry(OUTFITS[i % OUTFITS.length], i < OUTFITS.length);
    const geo = new InstancedBufferGeometry();
    for (const k of ['position', 'normal', 'info']) geo.setAttribute(k, merged.attributes[k]);
    geo.setAttribute('place', new InstancedBufferAttribute(new Float32Array(place), 4));
    geo.setAttribute('shirt', new InstancedBufferAttribute(new Float32Array(shirt), 3));
    geo.setAttribute('look', new InstancedBufferAttribute(new Float32Array(look), 4));
    geo.instanceCount = place.length / 4;
    const m = new Mesh(geo, mat);
    m.frustumCulled = false;
    group.add(m);
  });
  const seatMat = new MeshStandardMaterial({ color: '#3b5bdb', roughness: 0.5, vertexColors: true });
  const seatMesh = new InstancedMesh(shaded('prop_seat'), seatMat, seats.length);
  seats.forEach((m, i) => seatMesh.setMatrixAt(i, m));
  seatMesh.frustumCulled = false;
  group.add(seatMesh);
  return { group, material: mat, seatMat };
}

// ---------- Pitch-side photographers ----------

const PHOTO_SPOTS = [[-7.3, -1.5], [-5.7, -1.1], [5.6, -1.2], [7.1, -1.6]];
function makePhotographers() {
  const vests = ['#f59e0b', '#22c55e', '#38bdf8', '#f472b6'];
  const skins = ['#8d5524', '#f4c29f', '#c68642', '#ffdbac'];
  const all = PHOTO_SPOTS.flatMap(([x, z], i) => {
    const bits = [
      shaded('prop_photo_body', vests[i]), shaded('prop_photo_legs', '#27324f'), shaded('prop_photo_head', skins[i]), shaded('prop_photo_camera', '#1a1d29'),
      // The crowd's hats fit, once moved to the photographer's head
      shaded(['prop_cap', 'prop_hair_short', 'prop_beanie', 'prop_hair_long'][i], ['#1e293b', '#3b2314', '#ef4444', '#5b2c12'][i]).rotateY(i ? 0 : Math.PI).translate(0, 0.21, 0.045),
    ];
    return bits.map((b) => b.rotateY(Math.atan2(-x, 14 - z)).translate(x, 0, z));
  });
  const m = new Mesh(mergeGeometries(all), new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

// ---------- Boards and big screen ----------

function boardTexture(goal) {
  const words = goal ? ['GOAL!', '⚽', 'GOAL!', '🔥', 'GOAL!', '⚽', 'GOAL!', '🎉'] : ['SUPER KICK SQUAD', '⚽', 'SWIPE IT!', '⚡', 'BEND IT!', '🌀', 'TOP CORNER!', '⭐'];
  const cols = goal ? ['#facc15', '#ef4444'] : ['#1d4ed8', '#db2777', '#059669', '#ea580c'];
  return canvasTexture(2048, 128, (c, w, h) => {
    const cell = w / 4;
    for (let i = 0; i < 4; i++) {
      const g = c.createLinearGradient(i * cell, 0, (i + 1) * cell, h);
      g.addColorStop(0, cols[i % cols.length]);
      g.addColorStop(1, cols[(i + 1) % cols.length]);
      c.fillStyle = g;
      c.fillRect(i * cell, 0, cell, h);
      c.fillStyle = '#fff';
      c.textBaseline = 'middle';
      c.textAlign = 'center';
      let size = 84;
      c.font = `${size}px ${FONT}`;
      size = Math.min(size, (size * (cell - 150)) / c.measureText(words[i * 2]).width);
      c.font = `${size}px ${FONT}`;
      c.fillText(words[i * 2], i * cell + (cell - 100) / 2, h / 2 + 4);
      c.font = '70px sans-serif';
      c.fillText(words[i * 2 + 1], (i + 1) * cell - 58, h / 2 + 4);
    }
    c.fillStyle = 'rgba(0,0,0,0.16)'; // LED rows
    for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1.4);
  });
}

function makeScreen() {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 224;
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  const g = new Group();
  const w = 8.6;
  const h = 3.76;
  g.add(new Mesh(new BoxGeometry(w + 0.5, h + 0.5, 0.5), new MeshStandardMaterial({ color: '#141a33', roughness: 0.5, metalness: 0.5 })));
  const face = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map: tex }));
  face.position.z = 0.27;
  g.add(face);
  let last = '';
  g.userData.show = (title, line, bg, fg) => {
    const key = title + line + bg;
    if (key === last) return;
    last = key;
    const c = cv.getContext('2d');
    const gr = c.createLinearGradient(0, 0, 512, 224);
    gr.addColorStop(0, bg);
    gr.addColorStop(1, '#0b1030');
    c.fillStyle = gr;
    c.fillRect(0, 0, 512, 224);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = fg;
    const fit = (t, y, size) => {
      c.font = `${size}px ${FONT}`;
      c.font = `${Math.min(size, (size * 470) / c.measureText(t).width)}px ${FONT}`;
      c.fillText(t, 256, y);
    };
    fit(title, line ? 88 : 116, 118);
    c.fillStyle = '#fff';
    if (line) fit(line, 178, 46);
    c.fillStyle = 'rgba(0,0,0,0.2)';
    for (let y = 0; y < 224; y += 4) c.fillRect(0, y, 512, 1.3);
    tex.needsUpdate = true;
  };
  return g;
}

// ---------- Floodlights ----------

function makeFloodlights() {
  const g = new Group();
  const beams = [];
  const glowTex = canvasTexture(128, 128, (c) => {
    const r = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.18, 'rgba(255,250,235,0.55)');
    r.addColorStop(0.5, 'rgba(220,230,255,0.12)');
    r.addColorStop(1, 'rgba(200,220,255,0)');
    c.fillStyle = r;
    c.fillRect(0, 0, 128, 128);
  });
  const steel = new MeshStandardMaterial({ color: '#7480a8', roughness: 0.5, metalness: 0.5 });
  const bulb = new MeshBasicMaterial({ color: new Color(3, 2.9, 2.6) });
  const glow = new MeshBasicMaterial({ map: glowTex, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false });
  const beamMat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    uniforms: { amt: { value: 0.2 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN, vV; void main(){ vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.);
      vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vN, vV; uniform float amt;
      void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); float a = e * pow(vUv.y, 1.6) * amt; gl_FragColor = vec4(vec3(.85, .92, 1.) * a, a); ${TONE} }`,
  });
  for (const [x, z, y] of [[-15, -23, 21], [15, -23, 21], [-30, 4, 21], [30, 4, 21]]) {
    const t = new Group();
    t.position.set(x, 0, z);
    t.add(new Mesh(new CylinderGeometry(0.28, 0.5, y, 10).translate(0, y / 2, 0), steel));
    const head = new Group();
    head.position.y = y;
    head.lookAt(new Vector3(-x * 0.9, -y * 0.8, 9 - z)); // aim at the pitch
    head.add(new Mesh(new BoxGeometry(5, 3, 0.35), steel));
    const bulbs = [];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) bulbs.push(new CylinderGeometry(0.36, 0.36, 0.12, 14).rotateX(Math.PI / 2).translate((i - 2) * 0.93, (j - 1) * 0.92, 0.22));
    head.add(new Mesh(mergeGeometries(bulbs), bulb));
    const halo = new Mesh(new PlaneGeometry(12, 12), glow);
    halo.position.z = 0.6;
    head.add(halo);
    const beam = new Mesh(new CylinderGeometry(1.5, 7.5, 34, 28, 1, true).translate(0, -17, 0).rotateX(-Math.PI / 2), beamMat);
    head.add(beam);
    beams.push(beam);
    t.add(head);
    g.add(t);
  }
  return { group: g, beamMat, beams };
}

// ---------- Pitch ----------

function makeGround() {
  const mat = new MeshStandardMaterial({ roughness: 0.95, metalness: 0, envMapIntensity: 0.35 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (modelMatrix * vec4(position, 1.)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vP;\n${PITCH}`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = pitchColor(vP, max(fwidth(vP.x), fwidth(vP.y)) * .6 + .004, 1.);');
  };
  const m = new Mesh(new PlaneGeometry(70, 90).rotateX(-Math.PI / 2).translate(0, 0, 25), mat);
  m.receiveShadow = true;
  return m;
}

// Real blades of grass. A square patch wraps around the camera, so a fixed
// number of blades covers wherever we are looking.
function makeGrass(count, patchW, patchD) {
  const geo = new InstancedBufferGeometry();
  const w = 0.5;
  geo.setAttribute('position', new BufferAttribute(new Float32Array([-w, 0, 0, w, 0, 0, -w * 0.7, 0.5, 0, w * 0.7, 0.5, 0, 0, 1, 0]), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(15).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  geo.setAttribute('seed', new InstancedBufferAttribute(seed, 4));
  geo.instanceCount = count;
  const u = { time: { value: 0 }, center: { value: new Vector3() }, spot: { value: new Vector3() }, patch_: { value: new Vector3(patchW, 0, patchD) } };
  const mat = new MeshStandardMaterial({ roughness: 0.8, side: DoubleSide, envMapIntensity: 0.4 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 seed; uniform float time; uniform vec3 center, spot, patch_; varying vec3 vCol;\n${PITCH}`)
      .replace('#include <begin_vertex>', `
        vec2 cell = seed.xy * patch_.xz;
        vec2 g = center.xz + mod(cell - center.xz + patch_.xz * .5, patch_.xz) - patch_.xz * .5;
        float far = smoothstep(.5, .3, abs(g.y - center.z) / patch_.z) * smoothstep(.5, .42, abs(g.x - center.x) / patch_.x);
        float near = smoothstep(.12, .5, length(g - spot.xz)); // pressed down under the ball
        float h = (.045 + .05 * seed.z) * far * mix(.45, 1., near);
        float a = seed.w * 6.283; float t = position.y;
        float wind = sin(time * 1.8 + g.x * 1.3 + g.y * .9) * .5 + sin(time * 3.1 + g.x * 3.7) * .25;
        vec2 bend = (vec2(cos(a * 3.), sin(a * 3.)) * .5 + vec2(wind * .5, wind * .2)) * t * t * h;
        vec3 transformed = vec3(g.x + cos(a) * position.x * .02 + bend.x, t * h, g.y + sin(a) * position.x * .02 + bend.y);
        vec3 base = pitchColor(g, .02, 1.);
        vCol = base * mix(.78, 1.42, t) * (.84 + .34 * seed.z);
        transformed.y *= 1. - .55 * lines(g, .06);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vCol;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  const m = new Mesh(geo, mat);
  m.frustumCulled = false;
  m.receiveShadow = true;
  m.userData.u = u;
  return m;
}

// ---------- Goal ----------

const NX = 26;
const NY = 18;

// The net is a cloth: every knot is a spring tied to its neighbours.
class Net {
  constructor() {
    // Side view, front to back: from the crossbar, over the top, down the back.
    const prof = [];
    for (let j = 0; j <= NY; j++) {
      const k = j / NY;
      if (k < 0.34) prof.push([GOAL_H - (k / 0.34) * 0.35, (-k / 0.34) * NET_DEPTH * 0.86]);
      else prof.push([(GOAL_H - 0.35) * (1 - (k - 0.34) / 0.66), -NET_DEPTH * (0.86 + 0.14 * ((k - 0.34) / 0.66))]);
    }
    this.rest = [];
    const uv = [];
    const idx = [];
    for (let j = 0; j <= NY; j++) {
      for (let i = 0; i <= NX; i++) {
        const u = i / NX;
        const sag = Math.sin(u * Math.PI * 4) ** 2 * 0.05;
        this.rest.push(new Vector3((u * 2 - 1) * GOAL_HALF, prof[j][0] - (j < 7 ? sag : 0), prof[j][1]));
        uv.push(u * 56, (j / NY) * 32);
        if (i && j) {
          const a = (j - 1) * (NX + 1) + i - 1;
          idx.push(a, a + 1, a + NX + 1, a + 1, a + NX + 2, a + NX + 1);
        }
      }
    }
    this.off = this.rest.map(() => new Vector3());
    this.vel = this.rest.map(() => new Vector3());
    this.energy = 0;
    this.geo = new BufferGeometry();
    this.pos = new Float32Array(this.rest.length * 3);
    this.rest.forEach((p, i) => p.toArray(this.pos, i * 3));
    this.geo.setAttribute('position', new BufferAttribute(this.pos, 3));
    this.geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    this.geo.setIndex(idx);
    const tex = canvasTexture(64, 64, (c) => {
      c.strokeStyle = '#fff';
      c.lineWidth = 8;
      c.strokeRect(0, 0, 64, 64);
    });
    tex.wrapS = tex.wrapT = RepeatWrapping;
    const mat = new MeshBasicMaterial({ map: tex, transparent: true, side: DoubleSide, depthWrite: false, opacity: 0.9, color: '#e8eefc' });
    this.group = new Group();
    const main = new Mesh(this.geo, mat);
    main.frustumCulled = false;
    this.group.add(main);
    // Side panels
    for (const s of [-1, 1]) {
      const sh = new BufferGeometry();
      const p = [];
      const v = [];
      const ix = [];
      prof.forEach(([y, z], j) => {
        p.push(s * GOAL_HALF, y, z, s * GOAL_HALF, 0, z);
        v.push(-z * 7, y * 7, -z * 7, 0);
        if (j) ix.push(j * 2 - 2, j * 2 - 1, j * 2, j * 2, j * 2 - 1, j * 2 + 1);
      });
      sh.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
      sh.setAttribute('uv', new BufferAttribute(new Float32Array(v), 2));
      sh.setIndex(ix);
      this.group.add(new Mesh(sh, mat));
    }
  }

  hit(x, y, power) {
    this.rest.forEach((r, i) => {
      if (r.z > -NET_DEPTH * 0.7) return;
      const d2 = (r.x - x) ** 2 + (r.y - y) ** 2;
      this.vel[i].z -= power * Math.exp(-d2 / 0.55);
      this.vel[i].y += power * 0.12 * Math.exp(-d2 / 1.4);
    });
    this.energy = 1;
  }

  update(dt) {
    if (this.energy <= 0) return;
    this.energy -= dt * 0.45;
    const steps = 2;
    const h = Math.min(dt, 0.033) / steps;
    const W = NX + 1;
    for (let s = 0; s < steps; s++) {
      for (let j = 1; j < NY; j++) {
        for (let i = 1; i < NX; i++) {
          const n = j * W + i;
          const o = this.off[n];
          const v = this.vel[n];
          for (const ax of ['y', 'z']) {
            const lap = this.off[n - 1][ax] + this.off[n + 1][ax] + this.off[n - W][ax] + this.off[n + W][ax] - 4 * o[ax];
            v[ax] += (lap * 420 - o[ax] * 34) * h;
            v[ax] *= 1 - 3.4 * h;
          }
        }
      }
      for (let n = 0; n < this.off.length; n++) {
        const j = Math.floor(n / W);
        const i = n % W;
        if (j === 0 || j === NY || i === 0 || i === NX) this.vel[n].set(0, 0, 0);
        this.off[n].addScaledVector(this.vel[n], h);
      }
    }
    const settle = Math.min(1, Math.max(0, this.energy) * 5);
    this.rest.forEach((r, i) => {
      if (settle < 1) this.off[i].multiplyScalar(0.8 + settle * 0.2);
      this.pos[i * 3 + 1] = r.y + this.off[i].y;
      this.pos[i * 3 + 2] = r.z + Math.max(-1.3, this.off[i].z);
    });
    this.geo.attributes.position.needsUpdate = true;
  }
}

function makeGoalFrame() {
  const g = new Group();
  const R = 0.075;
  const white = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.22, metalness: 0.05, emissive: '#8fa3c8', emissiveIntensity: 0.16 });
  const steel = new MeshStandardMaterial({ color: '#aab4cc', roughness: 0.4, metalness: 0.5 });
  const post = [];
  for (const s of [-1, 1]) {
    post.push(new CylinderGeometry(R, R, GOAL_H + R, 18).translate(s * (GOAL_HALF + R * 0.5), (GOAL_H + R) / 2, 0));
    post.push(new SphereGeometry(R, 14, 10).translate(s * (GOAL_HALF + R * 0.5), GOAL_H + R, 0));
  }
  post.push(new CylinderGeometry(R, R, GOAL_HALF * 2 + R, 18).rotateZ(Math.PI / 2).translate(0, GOAL_H + R, 0));
  const frame = new Mesh(mergeGeometries(post), white);
  frame.castShadow = true;
  const back = [];
  for (const s of [-1, 1]) {
    const len = NET_DEPTH * 0.86;
    back.push(new CylinderGeometry(0.03, 0.03, Math.hypot(len, 0.35), 8).rotateX(Math.PI / 2 - Math.atan2(0.35, len)).translate(s * GOAL_HALF, GOAL_H - 0.17, -len / 2));
    back.push(new CylinderGeometry(0.03, 0.03, 2.68, 8).rotateX(0.095).translate(s * GOAL_HALF, 1.33, -NET_DEPTH * 0.93));
    back.push(new CylinderGeometry(0.03, 0.03, NET_DEPTH, 8).rotateX(Math.PI / 2).translate(s * GOAL_HALF, 0.03, -NET_DEPTH / 2));
  }
  back.push(new CylinderGeometry(0.03, 0.03, GOAL_HALF * 2, 8).rotateZ(Math.PI / 2).translate(0, 0.03, -NET_DEPTH));
  g.add(frame, new Mesh(mergeGeometries(back), steel));
  return g;
}

// ---------- Ball ----------

// Bakes a classic 32-panel ball (colour and seam height) for a sphere's UVs.
function ballTextures(accent, w = 1024, h = 512) {
  const phi = (1 + Math.sqrt(5)) / 2;
  const pent = [];
  for (const a of [-1, 1]) for (const b of [-phi, phi]) pent.push([0, a, b], [a, b, 0], [b, 0, a]);
  const hex = [];
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) {
    const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 2.1;
    if (d(pent[i], pent[j]) && d(pent[j], pent[k]) && d(pent[i], pent[k])) hex.push([0, 1, 2].map((c) => pent[i][c] + pent[j][c] + pent[k][c]));
  }
  const unit = (p) => {
    const l = Math.hypot(...p);
    return p.map((v) => v / l);
  };
  const P = pent.map(unit);
  const Hx = hex.map(unit);
  const col = document.createElement('canvas');
  const bmp = document.createElement('canvas');
  col.width = bmp.width = w;
  col.height = bmp.height = h;
  const cc = col.getContext('2d');
  const bc = bmp.getContext('2d');
  const ci = cc.createImageData(w, h);
  const bi = bc.createImageData(w, h);
  const ac = new Color(accent);
  const A = [ac.r, ac.g, ac.b].map((v) => Math.pow(v, 1 / 2.2) * 255);
  for (let y = 0; y < h; y++) {
    const th = ((y + 0.5) / h) * Math.PI;
    for (let x = 0; x < w; x++) {
      const ph = ((x + 0.5) / w) * Math.PI * 2;
      const d = [-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th)];
      let best = -9;
      let second = -9;
      let isPent = false;
      const test = (list, bias, p) => {
        for (const q of list) {
          const v = d[0] * q[0] + d[1] * q[1] + d[2] * q[2] + bias;
          if (v > best) {
            second = best;
            best = v;
            isPent = p;
          } else if (v > second) second = v;
        }
      };
      test(P, 0.0195, true); // the bias makes pentagons the right size
      test(Hx, 0, false);
      const gap = best - second;
      const seam = Math.min(1, gap / 0.02);
      const puff = Math.min(1, gap / 0.12);
      const o = (y * w + x) * 4;
      const ring = isPent && gap > 0.055 && gap < 0.085; // coloured ring inside the dark panels
      const base = ring ? A : isPent ? [24, 28, 44] : [250, 251, 255];
      const dim = seam < 0.5 ? 0.35 : 0.93 + puff * 0.07;
      for (let c = 0; c < 3; c++) {
        ci.data[o + c] = base[c] * dim;
        bi.data[o + c] = 90 + 120 * Math.sqrt(seam) + 40 * puff;
      }
      ci.data[o + 3] = bi.data[o + 3] = 255;
    }
  }
  cc.putImageData(ci, 0, 0);
  bc.putImageData(bi, 0, 0);
  const map = new CanvasTexture(col);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return { map, bump: new CanvasTexture(bmp) };
}

export function makeBallFactory() {
  const { map, bump } = ballTextures('#f43f5e');
  const geo = new SphereGeometry(BALL_R, 40, 28);
  const base = new MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 2.2, roughness: 0.3, metalness: 0, envMapIntensity: 1.3 });
  return () => {
    const m = new Mesh(geo, base.clone());
    m.castShadow = true;
    return m;
  };
}

// ---------- Bonus star ----------

export function makeStar() {
  const s = new Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 0.21 : 0.42;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  const geo = new ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.06, bevelSegments: 4 });
  geo.center();
  const g = new Group();
  const star = new Mesh(geo, new MeshStandardMaterial({ color: '#ffb800', roughness: 0.25, metalness: 0.3, emissive: '#ff8a00', emissiveIntensity: 0.4 }));
  star.castShadow = true;
  const ring = new Mesh(new TorusGeometry(0.64, 0.05, 12, 48), new MeshStandardMaterial({ color: '#ff3b5c', roughness: 0.3, emissive: '#ff1f4b', emissiveIntensity: 0.9 }));
  const disc = new Mesh(new CircleGeometry(0.62, 40), new MeshBasicMaterial({ color: '#ffe27a', transparent: true, opacity: 0.14, depthWrite: false }));
  disc.position.z = -0.3;
  g.add(star, ring, disc);
  g.userData = { star, ring };
  return g;
}

// ---------- Everything together ----------

export function buildStadium(tier) {
  const root = new Group();
  const path = standPath();
  const sky = makeSky();
  const stands = makeStands(path);
  const crowd = makeCrowd(path, tier.crowd);
  const lights = makeFloodlights();
  const ground = makeGround();
  const net = new Net();
  const texNormal = boardTexture(false);
  const texGoal = boardTexture(true);
  for (const t of [texNormal, texGoal]) t.wrapS = RepeatWrapping;
  const boardMat = new MeshBasicMaterial({ map: texNormal, side: DoubleSide });
  const boards = new Mesh(sweep(path, [[-1.7, 0], [-1.6, 0.95]], 15), boardMat);
  const boardCap = new Mesh(sweep(path, [[-1.6, 0.95], [-1.45, 0.98], [-1.4, 0]]), new MeshStandardMaterial({ color: '#1b2140', roughness: 0.6, side: DoubleSide }));
  boards.castShadow = true;
  const screen = makeScreen();
  screen.position.set(0, stands.roofY + 0.75, -7.5 - stands.roofFront + 0.7);
  screen.scale.setScalar(0.74);
  screen.rotation.x = 0.13;

  // Waving flags along the walkway
  const flagCv = document.createElement('canvas');
  flagCv.width = 192;
  flagCv.height = 128;
  const flagTex = new CanvasTexture(flagCv);
  flagTex.colorSpace = SRGBColorSpace;
  const flagMat = new MeshStandardMaterial({ map: flagTex, side: DoubleSide, roughness: 0.8 });
  const flagU = { time: { value: 0 } };
  flagMat.onBeforeCompile = (s) => {
    s.uniforms.time = flagU.time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float time;')
      .replace('#include <begin_vertex>', `vec3 transformed = position;
        transformed.y += sin(time * 6. + uv.x * 6. + position.x * 2.) * .16 * uv.x; transformed.z += cos(time * 5. + uv.x * 7. + position.x * 2.) * .3 * uv.x;`);
  };
  // Cloth banners along the upper tier
  const bannerCv = document.createElement('canvas');
  bannerCv.width = 1024;
  bannerCv.height = 128;
  const bannerTex = new CanvasTexture(bannerCv);
  bannerTex.colorSpace = SRGBColorSpace;
  bannerTex.anisotropy = 4;
  const banners = new Mesh(mergeGeometries([-1, 0, 1].map((i) => new PlaneGeometry(7.6, 0.95).translate(i * 8.6, rowAt(TIER).h - 0.52, -7.5 - rowAt(TIER).o + 1.52))),
    new MeshStandardMaterial({ map: bannerTex, roughness: 0.85 }));
  const flags = [];
  const poles = [];
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 5.2;
    const z = -7.5 - rowAt(TIER).o + 0.6;
    const y = rowAt(TIER).h - 0.6;
    poles.push(new CylinderGeometry(0.035, 0.035, 2.6, 6).translate(x, y + 1.3, z));
    flags.push(new PlaneGeometry(1.5, 0.95, 10, 4).translate(x + 0.75, y + 2.05, z));
  }
  root.add(sky, stands.group, crowd.group, makePhotographers(), banners, lights.group, ground, makeGoalFrame(), net.group, boards, boardCap, screen,
    new Mesh(mergeGeometries(flags), flagMat), new Mesh(mergeGeometries(poles), new MeshStandardMaterial({ color: '#dbe2f3', roughness: 0.4 })));

  let grass = null;
  return {
    root, net, sky, screen, photoSpots: PHOTO_SPOTS,
    setGrass(count, w, d) {
      if (grass) {
        root.remove(grass);
        grass.geometry.dispose();
        grass.material.dispose();
      }
      grass = count ? makeGrass(count, w, d) : null;
      if (grass) root.add(grass);
    },
    setTheme(t) {
      const u = sky.material.uniforms;
      for (const k of ['top', 'mid', 'low', 'cloud']) u[k].value.set(t[k]);
      u.stars.value = t.stars;
      crowd.material.uniforms.lit.value = t.crowd * 1.5;
      crowd.material.uniforms.tint.value.set('#ffffff').lerp(new Color(t.key), 0.6);
      lights.beamMat.uniforms.amt.value = t.beams;
    },
    setTeam(team) {
      crowd.material.uniforms.home.value.set(team.primary);
      crowd.material.uniforms.home2.value.set(team.secondary);
      crowd.seatMat.color.set(team.primary).lerp(new Color('#24336e'), 0.45);
      const b = bannerCv.getContext('2d');
      b.fillStyle = team.shorts;
      b.fillRect(0, 0, 1024, 128);
      b.fillStyle = team.primary;
      b.fillRect(0, 10, 1024, 108);
      b.textAlign = 'center';
      b.textBaseline = 'middle';
      b.lineJoin = 'round';
      b.font = `78px ${FONT}`;
      b.lineWidth = 12;
      b.strokeStyle = team.shorts;
      const cry = `${team.emoji}  GO ${team.name.toUpperCase()}!  ${team.emoji}`;
      b.strokeText(cry, 512, 68);
      b.fillStyle = '#fff';
      b.fillText(cry, 512, 68);
      bannerTex.needsUpdate = true;
      stands.led.color.set(team.primary).multiplyScalar(1.8);
      const c = flagCv.getContext('2d');
      c.fillStyle = team.primary;
      c.fillRect(0, 0, 192, 128);
      c.fillStyle = team.secondary;
      c.fillRect(0, 0, 192, 22);
      c.fillRect(0, 106, 192, 22);
      c.font = '74px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(team.emoji, 96, 70);
      flagTex.needsUpdate = true;
    },
    update(dt, time, hype, center, spot) {
      sky.material.uniforms.time.value = time;
      crowd.material.uniforms.time.value = time;
      crowd.material.uniforms.hype.value = hype;
      flagU.time.value = time;
      const party = hype > 0.35;
      boardMat.map = party ? texGoal : texNormal;
      boardMat.map.offset.x = (time * (party ? 0.12 : 0.025)) % 1;
      if (grass) {
        grass.userData.u.time.value = time;
        grass.userData.u.center.value.copy(center);
        grass.userData.u.spot.value.copy(spot);
      }
      net.update(dt);
    },
  };
}
