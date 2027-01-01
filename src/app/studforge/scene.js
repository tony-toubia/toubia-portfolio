import { paintDecal } from '../../../public/studforge/js/kc-decal.js';
import { printGeometries } from './prints.js';
import { hinges } from './hinges.js';
import { createJourney } from './journey.js';
import { looseness } from './hero.js';
import * as T from '../../../public/studforge/vendor/three.module.js';
import {
  matchPieces,
  racer,
  rocket,
  robot,
  castle,
  plane,
  red,
  blue,
  yellow,
  white,
  random,
  colors,
} from './models.js';

const pi = Math.PI;
const smooth = (x) => T.MathUtils.smoothstep(x, 0, 1);
const mix = T.MathUtils.lerp;
const between = (p, start, end) => smooth((p - start) / (end - start));
const point = () => new T.Vector3();
const angles = new T.Euler();

// Remap the vertices of a unit box onto a fillet. Only the edges need subdivisions.
function rounded(radius) {
  const geo = new T.BoxGeometry(1, 1, 1, 5, 5, 5);
  const { position, normal } = geo.attributes;
  const half = 0.5 - radius,
    axis = [-0.5, -0.5 + radius * 0.42, -half, half, 0.5 - radius * 0.42, 0.5];
  const center = point(),
    v = point();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    for (const k of ['x', 'y', 'z']) v[k] = axis[Math.round((v[k] + 0.5) * 5)];
    center.copy(v).clampScalar(-half, half);
    v.sub(center).normalize();
    normal.setXYZ(i, v.x, v.y, v.z);
    v.multiplyScalar(radius).add(center);
    position.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}

// A single continuous outer wall from the stud face to the bottom bevel.
// Remove only the flat underside and turn its perimeter back inside the shell.
function openShell() {
  const radius = 0.048,
    edge = 0.5 - radius;
  const shell = rounded(radius);
  const { position, normal } = shell.attributes;
  const xyz = Array.from(position.array),
    normals = Array.from(normal.array);
  const indices = [];
  for (let i = 0; i < shell.index.count; i += 3) {
    const tri = [0, 1, 2].map((k) => shell.index.getX(i + k));
    if (!tri.every((j) => position.getY(j) === -0.5)) indices.push(...tri);
  }
  const quad = (a, b, c, d, n) => {
    const i = xyz.length / 3;
    xyz.push(...a, ...b, ...c, ...d);
    normals.push(...n, ...n, ...n, ...n);
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  const ring = (w, d, y) => [
    [-w, y, -d],
    [w, y, -d],
    [w, y, d],
    [-w, y, d],
  ];
  const outside = ring(edge, edge, -0.5),
    inside = ring(0.44, 0.414, -0.5),
    roof = ring(0.44, 0.414, 0.32);
  const faces = [
    [0, 0, 1],
    [-1, 0, 0],
    [0, 0, -1],
    [1, 0, 0],
  ];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad(outside[i], outside[j], inside[j], inside[i], [0, -1, 0]);
    quad(inside[i], inside[j], roof[j], roof[i], faces[i]);
  }
  quad(...roof, [0, -1, 0]);
  shell.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  shell.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  shell.deleteAttribute('uv');
  shell.clearGroups();
  shell.setIndex(indices);
  return shell;
}

function lathe(profile, segments) {
  return new T.LatheGeometry(
    profile.map(([r, y]) => new T.Vector2(r, y)),
    segments,
  );
}

// Mesh positions use the plate's stud plane as zero in LDraw.
// The story positions parts at their midpoints, 0.2 studs below.
function hinge([length, encoded]) {
  const data = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
  const bytes = new DataView(data.buffer);
  const positions = new Float32Array(length);
  for (let i = 0; i < length; i++) positions[i] = bytes.getInt16(i * 2, true) / 10000;
  const indices = new Uint16Array(data.length / 2 - length);
  for (let i = 0; i < indices.length; i++) indices[i] = bytes.getUint16((i + length) * 2, true);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(positions, 3));
  geo.setIndex(new T.BufferAttribute(indices, 1));
  const faces = geo.toNonIndexed().translate(0, 0.2, 0);
  faces.computeVertexNormals();
  return faces;
}
function geometries() {
  return {
    ...printGeometries(),
    singleFinger: hinge(hinges.singleFinger),
    dualFinger: hinge(hinges.dualFinger),
    box: rounded(0.048),
    // Open-bottom skirts and clutch tubes on the close-up models.
    tube: lathe(
      [
        [0.31, 0.5],
        [0.407, 0.5],
        [0.407, -0.5],
        [0.31, -0.5],
        [0.31, 0.5],
      ],
      12,
    ),
    post: lathe(
      [
        [0, -0.5],
        [0.2, -0.5],
        [0.2, 0.5],
      ],
      12,
    ),
    openShell: openShell(),
    missing: rounded(0.06),
    lip: rounded(0.12),
    disc: lathe(
      [
        [0, -0.5],
        [0.46, -0.5],
        [0.5, -0.48],
        [0.5, 0.48],
        [0.46, 0.5],
        [0, 0.5],
      ],
      32,
    ),
    stud: lathe(
      [
        [0.5, -0.5],
        [0.5, 0.37],
        [0.485, 0.49],
        [0.46, 0.5],
        [0, 0.5],
      ],
      16,
    ),
    tire: lathe(
      [
        [0.13, 0.5],
        [0.13, -0.5],
        [0.42, -0.5],
        [0.476, -0.462],
        [0.499, -0.39],
        [0.5, 0.39],
        [0.476, 0.46],
        [0.42, 0.5],
        [0.13, 0.5],
      ],
      48,
    ),
    ring: new T.TorusGeometry(0.485, 0.013, 8, 56).rotateX(pi / 2),
    ball: new T.SphereGeometry(0.5, 24, 16),
  };
}

// Soft boxes reflected in the plastic, without fetching an HDR environment.
function studio() {
  const image = document.createElement('canvas');
  image.width = 512;
  image.height = 256;
  const ctx = image.getContext('2d');
  ctx.fillStyle = '#484650';
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#c8c4be';
  ctx.fillRect(0, 0, 512, 128);
  for (const [x, y, w, h] of [
    [0, 82, 65, 54],
    [130, 37, 103, 49],
    [292, 50, 12, 103],
    [321, 83, 102, 15],
    [461, 38, 42, 69],
  ]) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, w, h);
  }
  const env = new T.CanvasTexture(image);
  env.colorSpace = T.SRGBColorSpace;
  env.mapping = T.EquirectangularReflectionMapping;
  return env;
}

function shadow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(48,28,20,.45)');
  gradient.addColorStop(0.55, 'rgba(64,45,20,.23)');
  gradient.addColorStop(1, 'rgba(70,40,20,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(canvas);
}

export function batchWriter(scene, decal = paintDecal) {
  const meshes = {},
    owners = {},
    paint = new T.Color(),
    m = new T.Matrix4(),
    stud = new T.Matrix4();
  const plastic = new T.MeshStandardMaterial({ roughness: 0.215, metalness: 0.035, envMapIntensity: 0.44 });
  const ghost = new T.MeshStandardMaterial({
    color: 0xeb3721,
    transparent: true,
    opacity: 0.19,
    depthWrite: false,
  });
  const rubber = new T.MeshStandardMaterial({ roughness: 0.58, envMapIntensity: 0.21 });
  const enamel = new T.MeshStandardMaterial({ roughness: 0.155, metalness: 0.12, envMapIntensity: 0.58 });
  const decals = {};
  for (const side of ['left', 'right']) {
    const map = new T.CanvasTexture(decal(side === 'right'));
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    decals[side + 'Crest'] = new T.MeshStandardMaterial({
      map,
      alphaTest: 0.45,
      roughness: 0.27,
      envMapIntensity: 0.38,
    });
  }
  const capacity = {
    box: 1152,
    stud: 7168,
    openShell: 512,
    tube: 1024,
    post: 1024,
    guard: 2,
    shell: 2,
    leftCrest: 1,
    rightCrest: 1,
    socket: 8,
    singleFinger: 2,
    dualFinger: 2,
  };
  for (const [name, geo] of Object.entries(geometries())) {
    const mesh = new T.InstancedMesh(
      geo,
      decals[name] ??
        (name === 'shell' ? enamel : name === 'missing' ? ghost : name === 'tire' ? rubber : plastic),
      capacity[name] ?? 512,
    );
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.receiveShadow = name !== 'missing';
    mesh.castShadow = mesh.receiveShadow && !['tube', 'post'].includes(name);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    meshes[name] = mesh;
    owners[name] = [];
    scene.add(mesh);
  }
  let current = null;
  function put(shape, matrix, w, h, d, c) {
    const mesh = meshes[shape];
    if (!mesh) throw new Error('Unknown story geometry: ' + shape);
    if (mesh.count >= mesh.instanceMatrix.count)
      throw new Error('Story instance limit exceeded for ' + shape);
    const idx = mesh.count++;
    owners[shape][idx] = current;
    m.copy(matrix);
    const e = m.elements;
    for (let j = 0; j < 3; j++) {
      e[j] *= w;
      e[j + 4] *= h;
      e[j + 8] *= d;
    }
    mesh.setMatrixAt(idx, m);
    mesh.setColorAt(idx, paint.setHex(c));
  }
  // The wheel and propeller are each one part. Their detailing travels
  // with the hub, not as loose rings, labels or floating spokes.
  function offset(matrix, x, y, z, rz = 0, rx = 0) {
    return stud
      .makeRotationFromEuler(angles.set(rx, 0, rz))
      .setPosition(x, y, z)
      .premultiply(matrix);
  }
  function wheel(matrix, w, h, c) {
    put('tire', matrix, w, h, w, c);
    put('disc', offset(matrix, 0, h / 2, 0), w * 0.65, 0.03, w * 0.65, 0x393e48);
    put('disc', offset(matrix, 0, h / 2, 0), w * 0.53, 0.06, w * 0.53, 0x1a1b21);
    put('ring', offset(matrix, 0, h / 2, 0), w * 0.78, w, w * 0.78, yellow);
    for (let i = 0; i < 6; i++) {
      const a = (i * pi) / 3;
      put(
        'disc',
        offset(matrix, w * 0.182 * Math.sin(a), h / 2 + 0.035, w * 0.182 * Math.cos(a)),
        w * 0.1,
        0.04,
        w * 0.1,
        0x383840,
      );
    }
    put('disc', offset(matrix, 0, h / 2, 0), w * 0.24, 0.15, w * 0.24, 0xb8bfc9);
    put('disc', offset(matrix, 0, h / 2 + 0.1, 0), w * 0.15, 0.09, w * 0.15, red);
  }
  function hollow(matrix, w, h, d, c) {
    const recess = h * 0.82;
    put('openShell', matrix, w - 0.018, h - 0.01, d - 0.018, c);
    const y = (recess - h) / 2;
    if (w === 1 && d === 1) return;
    for (let x = 0; x < Math.max(1, w - 1); x++)
      for (let z = 0; z < Math.max(1, d - 1); z++)
        put(
          w === 1 || d === 1 ? 'post' : 'tube',
          offset(matrix, w === 1 ? 0 : x + 1 - w / 2, y, d === 1 ? 0 : z + 1 - d / 2),
          1,
          recess,
          1,
          c,
        );
  }
  // The rocket has a round 2 × 2 tile. Its rim and center tube leave
  // room for all four side studs and stay with the tile as it lifts.
  function porthole(matrix, color) {
    put('disc', offset(matrix, 0, 0.1, 0), 1.98, 0.2, 1.98, color);
    put('ring', offset(matrix, 0, 0.201, 0), 1.77, 1.8, 1.77, 0x9ad9f3);
    put('tube', offset(matrix, 0, -0.1, 0), 1, 0.2, 1, color);
  }
  function prop(matrix, c) {
    for (const k of [-1, 1]) put('lip', offset(matrix, 1.93 * k, 0, 0), 2.62, 0.32, 0.81, c);
    put('socket', offset(matrix, 0, -0.1, 0), 1, 0.2, 1, c);
    put('disc', offset(matrix, 0, 0.1, 0), 1.55, 0.2, 1.55, c);
    put('disc', offset(matrix, 0, 0.48, 0), 1.16, 0.66, 1.16, yellow);
  }
  return {
    begin() {
      for (const mesh of Object.values(meshes)) mesh.count = 0;
    },
    /** The part drawn by one instance, for picking. */
    owner(mesh, index) {
      return owners[mesh.name]?.[index] ?? null;
    },
    piece(matrix, part) {
      current = part;
      const { w, h, d, c, shape, studs } = part;
      if (shape === 'singleFinger' || shape === 'dualFinger') return put(shape, matrix, 1, 1, 1, c);
      if (shape === 'tire') return wheel(matrix, w, h, c);
      if (shape === 'prop') return prop(matrix, c);
      if (shape === 'porthole') return porthole(matrix, c);
      if (part.host?.fit === 'side') {
        put(shape, offset(matrix, 0, 0.1, 0), 0.985, 0.2, 0.985, c);
        put('socket', offset(matrix, 0, -0.1, 0), 1, 0.2, 1, c);
        return;
      }
      if (part.fit === 'side') {
        const [x, , z] = part.out;
        if (w === 2) {
          for (const dx of [-0.5, 0.5])
            for (const dy of [-0.5, 0.5])
              put('stud', offset(matrix, dx, dy, z * 0.6, 0, (z * pi) / 2), 0.6, 0.2, 0.6, c);
        } else
          put('stud', offset(matrix, x * 0.6, 0.1, z * 0.6, (-x * pi) / 2, (z * pi) / 2), 0.6, 0.2, 0.6, c);
      }
      if (part.fit === 'axle') put('disc', offset(matrix, 0, 0, 0, 0, pi / 2), 0.38, d + 1.6, 0.38, c);
      if (shape === 'box' && part.open) hollow(matrix, w, h, d, c);
      else if (part.solid) put(shape, matrix, w, h, d, c);
      else put(shape, matrix, w - 0.018, h - 0.01, d - 0.018, c);
      if (!studs) return;
      const rows = Math.floor(w),
        cols = Math.floor(d);
      for (let i = 0; i < rows; i++)
        for (let j = 0; j < cols; j++) {
          stud.makeTranslation(i - (rows - 1) / 2, h * 0.5 + 0.1, j - (cols - 1) / 2).premultiply(matrix);
          put('stud', stud, 0.6, 0.2, 0.6, c);
        }
    },
    end() {
      for (const mesh of Object.values(meshes)) {
        mesh.visible = mesh.count > 0;
        if (!mesh.visible) continue;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      }
    },
    dispose() {
      for (const mesh of Object.values(meshes)) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      plastic.dispose();
      enamel.dispose();
      for (const material of Object.values(decals)) {
        material.map.dispose();
        material.dispose();
      }
      rubber.dispose();
      ghost.dispose();
    },
  };
}

function storage() {
  const parts = [],
    rand = random(101);
  const box = (x, y, z, w, h, d, c, rot = [0, 0, 0], studs = false, shape = 'lip') =>
    parts.push({ x, y, z, w, h, d, c, rot, studs, shape });
  const porcelain = 0xf9f6ee;
  box(0, -1.93, 0, 13, 0.6, 8, porcelain);
  for (const k of [-1, 1]) {
    box(0, 0, k * 4.03, 13.31, 4.19, 0.52, porcelain, [k * 0.084, 0, 0]);
    box(k * 6.57, 0, 0, 0.56, 4.21, 8.52, porcelain, [0, 0, -k * 0.08]);
    box(0, 2.12, k * 4.26, 14.36, 0.6, 0.93, white);
    box(k * 6.84, 2.12, 0, 0.82, 0.59, 8.94, white);
    box(0, 0.86, k * 4.37, 4.4, 0.71, 0.19, 0xccc8be);
    box(0, 0.89, k * 4.49, 4.08, 0.47, 0.09, 0x504640);
    box(0, 1.19, k * 4.51, 4.65, 0.29, 0.36, white);
  }
  for (let i = 0; i < 76; i++) {
    const x = rand() * 10.5 - 5.25,
      z = rand() * 5.5 - 2.75;
    box(
      x,
      0.47 + i * 0.025 - 0.028 * x * x,
      z,
      rand() > 0.55 ? 3 : 2,
      1.2,
      rand() > 0.48 ? 2 : 1,
      colors[i % colors.length],
      [rand() - 0.5, rand() * pi, rand() - 0.5],
      true,
      'box',
    );
  }
  return parts;
}

const block = (color, w = 2, d = 1) => ({ shape: 'box', w, h: 1.2, d, c: color, studs: true });
const loose = [
  [-10.65, 7.5, 3, red, 2, 2],
  [-6.5, 10.9, -3, yellow, 2, 1],
  [10.55, 8.16, -3, blue, 2, 1],
  [10.9, 1.2, 1, yellow, 2, 2],
  [-9.6, -3.6, 2, blue, 2, 1],
  [8.8, -5, 3, red, 2, 1],
  [-6.5, -3.4, -4, yellow, 1, 1],
  [5.14, -1.01, 1, white, 2, 1],
  [1.44, -2.52, 2, red, 2, 1],
  [-2, -3, 3, 0x009560, 1, 1],
].map(([x, y, z, c, w, d]) => ({ x, y, z, ...block(c, w, d) }));

export function createScene(canvas, lightweight = false) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-13, 13, 13, -13, 0.1, 130);
  camera.position.z = 65;
  const env = studio();
  scene.environment = env;
  const key = new T.DirectionalLight(0xfff7ed, 1.78);
  key.position.set(-11, 23, 15);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -19, right: 19, top: 19, bottom: -19, near: 0.1, far: 61 });
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 0.035;
  key.shadow.bias = -0.00028;
  renderer.shadowMap.enabled = !lightweight;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const rim = new T.DirectionalLight(0xfff9ef, 1.82);
  rim.position.set(12, 9, -11);
  scene.add(key, rim, new T.HemisphereLight(0xfffaff, 0xdec4ba, 1.04));
  const blob = shadow();
  const floor = new T.Mesh(
    new T.PlaneGeometry(19, 3.3),
    new T.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }),
  );
  floor.position.z = -14;
  scene.add(floor);
  const batch = batchWriter(scene);
  const car = new Map();
  const drawModels = storyModels(batch, floor, car);
  const ray = new T.Raycaster(),
    aim = new T.Vector2();
  return {
    // x and y run from -1 to 1 across the canvas, y up.
    pick(x, y) {
      ray.setFromCamera(aim.set(x, y), camera);
      const meshes = scene.children.filter((m) => m.isInstancedMesh && m.visible && m.name !== 'missing');
      for (const m of meshes) m.boundingSphere = null;
      for (const hit of ray.intersectObjects(meshes, false)) {
        const part = batch.owner(hit.object, hit.instanceId);
        if (part && car.has(part)) return { part, index: car.get(part) };
      }
      return null;
    },
    /** @param {Parameters<typeof drawModels>[3]} demo */
    draw(p, mouseX = 0, mouseY = 0, demo = null) {
      drawModels(p, mouseX, mouseY, demo);
      renderer.render(scene, camera);
    },
    resize() {
      const size = Math.min(
        lightweight ? 640 : 1440,
        Math.round(canvas.clientWidth * Math.min(2, Math.max(1.33, devicePixelRatio))),
      );
      if (size > 0 && canvas.width !== size) renderer.setSize(size, size, false);
    },
    dispose() {
      batch.dispose();
      floor.material.dispose();
      floor.geometry.dispose();
      key.shadow.dispose();
      env.dispose();
      blob.dispose();
      renderer.dispose();
    },
  };
}

// Exercise the same complete draw path in regression tests without a GPU.
export function storyModels(batch, floor, pickable = null) {
  const car = racer(),
    bin = storage();
  const kits = [car, rocket(), robot(), castle(), plane()];
  const rand = random(178);
  const seeds = Array.from({ length: 256 }, () => Array.from({ length: 7 }, () => rand()));
  const journey = createJourney(car, kits[4], loose);
  // The blue engine cover is the one piece the builder is short of.
  const cover = car.find((p) => p.w === 4 && p.h > 1);
  const blueCover = { ...cover, c: blue };
  const coverSocket = { ...cover, shape: 'missing', studs: false, c: 0xffffff };
  car.forEach((p, i) => pickable?.set(p === cover ? blueCover : p, i));
  const group = new T.Matrix4(),
    local = new T.Matrix4(),
    pos = point(),
    scale = point(),
    quat = new T.Quaternion();
  function transform(matrix, x, y, z, rx, ry, rz, size = 1) {
    return matrix.compose(pos.set(x, y, z), quat.setFromEuler(angles.set(rx, ry, rz)), scale.setScalar(size));
  }
  function part(p, x, y, z, rx, ry, rz, size = 1) {
    if (size < 0.008) return;
    transform(local, x, y, z, rx, ry, rz, size);
    batch.piece(local.premultiply(group), p);
  }
  function solid(p) {
    part(p, p.x, p.y, p.z, ...p.rot);
  }
  const rotations = [
    [0.39, 0.63, 0.12, 1.02],
    [0.2, -0.55, -0.49, 0.86],
    [0.19, -0.52, -0.13, 0.94],
    [0.31, -0.55, -0.06, 0.85],
    [0.4, 0.82, 0.16, 1],
  ];

  const transitions = kits.slice(1).map((kit, i) => matchPieces(kits[i], kit));
  const start = point(),
    end = point(),
    scaleA = point(),
    scaleB = point();
  const qA = new T.Quaternion(),
    qB = new T.Quaternion();
  const turn = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 2);
  const poseA = new T.Matrix4(),
    poseB = new T.Matrix4();

  // First disengage along each connector's axis. A high layer departs
  // earlier and lands later. Reverse scrolling uses exactly the same path.
  function lift(piece, delta) {
    const t = free(piece) - 0.065;
    return (piece.shape === 'tire' ? 1.15 : 0.86 + piece.order * 2) * between(delta, t, t + 0.065);
  }
  function dock(piece, matrix, delta) {
    const rise = lift(piece, delta);
    transform(local, piece.x, piece.y, piece.z, ...piece.rot);
    if (rise) {
      const e = local.elements;
      e[12] += e[4] * rise;
      e[13] += e[5] * rise;
      e[14] += e[6] * rise;
    }
    return local.premultiply(matrix);
  }
  // While the car is apart, the brick under the pointer grows a little.
  function drawHero(demo, mouseX, mouseY, hold) {
    const [rx, ry, rz, zoom] = rotations[0];
    const k = Math.max(0, demo.explode) * hold;
    const open = looseness(k, 0);
    transform(group, 0, 4.23 - open * 0.5, 0, rx + mouseY * 0.08 + demo.pitch * hold, ry + mouseX * 0.15 + demo.yaw * hold, rz,
      zoom * (1 - 0.27 * open));
    const away = demo.missing ?? 0;
    for (const [i, piece] of car.entries()) {
      const t = looseness(k, 1 - piece.order);
      const clear = piece.host ? 2.2 : 1.3;
      transform(
        local,
        piece.x * (1 + 0.2 * t),
        piece.y + t * ((piece.y + 1.4) * 1.3 + piece.order * 0.6 - 3.1),
        piece.z * (1 + (clear - 1) * t),
        ...piece.rot,
        i === demo.focus && open > 0.5 ? 1.16 : 1,
      );
      if (piece !== cover) {
        batch.piece(local.premultiply(group), piece);
        continue;
      }
      if (!away) {
        batch.piece(local.premultiply(group), k > 0.3 || demo.found ? blueCover : cover);
        continue;
      }
      local.premultiply(group);
      batch.piece(local, coverSocket);
      if (away >= 1) continue;
      // Found: the brick rises out of the bin and drops onto its studs.
      local.decompose(pos, quat, scale);
      const t2 = smooth(away);
      batch.piece(
        local.compose(
          pos.set(mix(pos.x, 0, t2), mix(pos.y, -4.6, t2) + Math.sin(pi * t2) * 3.4, mix(pos.z, 5, t2)),
          quat,
          scale,
        ),
        blueCover,
      );
    }
  }
  function free(piece) {
    return piece.host?.fit ? 0.09 : 0.17 + 0.12 * (1 - piece.order);
  }

  function moveShared(index, progress, mx, my) {
    const { pairs } = transitions[index];
    const pose = (matrix, n) => {
      const [rx, ry, rz, zoom] = rotations[n];
      return transform(matrix, 0, 4.23, 0, rx + my * 0.08, ry + mx * 0.15, rz, zoom);
    };
    pose(poseA, index);
    pose(poseB, index + 1);
    pairs.forEach(({ i, j, turn: rotate }, order) => {
      const a = kits[index][i],
        b = kits[index + 1][j];
      const t = between(progress, free(a), 1 - free(b));
      dock(a, poseA, progress).decompose(start, qA, scaleA);
      dock(b, poseB, 1 - progress).decompose(end, qB, scaleB);
      if (rotate) qB.multiply(turn);
      // Keep the shared stock in front, fanning out to separate paths at mid-flight.
      const arc = Math.sin(t * pi);
      const phase = order * 2.39996 + t * 1.1;
      const radius = Math.sqrt((order + 0.6) / pairs.length);
      pos.lerpVectors(start, end, t);
      pos.x = mix(pos.x, Math.cos(phase) * radius * 9, arc);
      pos.y = mix(pos.y, 4 + Math.sin(phase) * radius * 6.5, arc);
      pos.z = mix(pos.z, 6 + seeds[i][3] * 4, arc);
      quat.slerpQuaternions(qA, qB, t);
      scale.lerpVectors(scaleA, scaleB, t);
      batch.piece(local.compose(pos, quat, scale), a);
    });
  }
  function drawBin(x, y, scale, rx, ry) {
    floor.visible = true;
    floor.position.set(x, y - 3.8 * scale, -14);
    floor.scale.setScalar(scale);
    transform(group, x, y, 0, rx, ry, 0, scale);
    bin.forEach(solid);
  }
  /** @param {{frame:number, yaw:number, pitch:number, explode:number, step:number, roof:number, hinge?:number, fullStand?:boolean, missing?:number, found?:boolean, focus?:number} | null} demo */
  function draw(p, mouseX = 0, mouseY = 0, demo = null) {
    const hero = demo?.frame === 0 && p < 0.12;
    batch.begin();
    floor.visible = false;
    if (p >= 4) journey(p, mouseX, mouseY, batch.piece, drawBin, demo);
    else {
      drawBin(0, -7.58, 1, 0.329, -0.308 + 0.07 * mouseX);
      const sway = 1 - between(p, 3.65, 4);
      mouseX *= sway;
      mouseY *= sway;
      const kit = Math.round(p);
      // Only unmatched pieces take the path through the bin.
      const delta = Math.abs(kit - p);
      const previous = Math.min(kits.length - 1, Math.floor(p));
      const transition = transitions[previous];
      const shared = previous === kit ? transition?.usedFrom : transition?.usedTo;
      if (transition && !hero) moveShared(previous, p - previous, mouseX, mouseY);
      const [rx, ry, rz, zoom] = rotations[kit];
      transform(group, 0, 4.23, 0, rx + mouseY * 0.08, ry + mouseX * 0.15, rz, zoom);
      const goal = point();
      if (hero) drawHero(demo, mouseX, mouseY, 1 - between(p, 0, 0.12));
      else kits[kit].forEach((piece, i) => {
        if (shared?.has(i)) return;
        const [a, b, c, e, f, g] = seeds[i];
        const t = between(delta, free(piece), 0.425 + 0.074 * b);
        if (t >= 1) return;
        dock(piece, group, delta);
        goal.setFromMatrixPosition(local);
        const arc = Math.sin(t * pi);
        if (t > 0) {
          local.decompose(pos, quat, scale);
          angles.setFromQuaternion(quat);
          transform(
            local,
            mix(goal.x, (c - 0.5) * 9, t) + arc * (e - 0.5) * 8,
            mix(goal.y, -6.62, t) + arc * (a * 5 + 1),
            mix(goal.z, (g - 0.5) * 4, t) + arc * (f - 0.5) * 6,
            angles.x + t * 5 * b,
            angles.y - t * 5 * e,
            angles.z + t * 6 * c,
            zoom * (1 - smooth((t - 0.52) / 0.48)),
          );
        }
        batch.piece(local, piece);
      });
      group.identity();
      loose.forEach((q, i) => {
        const t = between(delta, 0.19 + seeds[i][3] * 0.09, 0.52);
        part(
          q,
          mix(q.x, q.x * 0.48, t) + mouseX * q.z * 0.2,
          mix(q.y, -5.8, t) + mouseY * q.z * 0.18,
          q.z,
          0.51 + i + t * 3,
          0.51 + i * 1.36 + 0.23 * mouseX,
          i * 0.61 + 0.46 + t * 5,
          1 - t,
        );
      });
    }

    batch.end();
  }
  return draw;
}
