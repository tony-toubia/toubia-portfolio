import * as T from '../../../public/studforge/vendor/three.module.js';
import {
  matchPieces,
  racer,
  rocket,
  robot,
  castle,
  plane,
  town,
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
const windowAt = (p, start, end, edge = 0.5) =>
  between(p, start - edge, start) * (1 - between(p, end, end + edge));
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

function lathe(profile, segments) {
  return new T.LatheGeometry(
    profile.map(([r, y]) => new T.Vector2(r, y)),
    segments,
  );
}

function geometries() {
  return {
    box: rounded(0.048),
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
        [0, -0.5],
        [0.42, -0.5],
        [0.476, -0.462],
        [0.499, -0.39],
        [0.5, 0.39],
        [0.476, 0.46],
        [0.42, 0.5],
        [0, 0.5],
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

function batchWriter(scene) {
  const meshes = {},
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
  for (const [name, geo] of Object.entries(geometries())) {
    const mesh = new T.InstancedMesh(
      geo,
      name === 'missing' ? ghost : name === 'tire' ? rubber : plastic,
      name === 'stud' ? 1800 : 512,
    );
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = name !== 'missing';
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    meshes[name] = mesh;
    scene.add(mesh);
  }
  function put(shape, matrix, w, h, d, c) {
    const mesh = meshes[shape],
      idx = mesh.count++;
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
  return {
    begin() {
      for (const mesh of Object.values(meshes)) mesh.count = 0;
    },
    piece(matrix, part) {
      const { w, h, d, c, shape, studs } = part;
      put(shape, matrix, w * 0.985, h * 0.98, d * 0.985, c);
      if (!studs) return;
      const rows = Math.floor(w),
        cols = Math.floor(d);
      for (let i = 0; i < rows; i++)
        for (let j = 0; j < cols; j++) {
          stud.makeTranslation(i - (rows - 1) / 2, h * 0.5 + 0.1, j - (cols - 1) / 2).premultiply(matrix);
          put('stud', stud, 0.61, 0.23, 0.61, c);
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
      1,
      rand() > 0.48 ? 2 : 1,
      colors[i % colors.length],
      [rand() - 0.5, rand() * pi, rand() - 0.5],
      true,
      'box',
    );
  }
  return parts;
}

const block = (color, w = 2, d = 1) => ({ shape: 'box', w, h: 1.14, d, c: color, studs: true });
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

export function createScene(canvas) {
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
  renderer.shadowMap.enabled = true;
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
  const car = racer(),
    tower = castle(true),
    bin = storage(),
    city = town();
  const kits = [car, rocket(), robot(), castle(), plane()];
  const rand = random(178);
  const seeds = Array.from({ length: 256 }, () => Array.from({ length: 7 }, () => rand()));
  const cloud = seeds
    .slice(0, 105)
    .map(([x, y], i) => block(colors[i % colors.length], x > 0.62 ? 2 : 1, y > 0.8 ? 2 : 1));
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
      const t = between(progress, 0.06 + 0.12 * seeds[i][0], 0.84 + 0.1 * seeds[j][1]);
      transform(local, a.x, a.y, a.z, ...a.rot)
        .premultiply(poseA)
        .decompose(start, qA, scaleA);
      transform(local, b.x, b.y, b.z, ...b.rot)
        .premultiply(poseB)
        .decompose(end, qB, scaleB);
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
  function draw(p, mouseX = 0, mouseY = 0) {
    batch.begin();
    const kit = Math.min(4, Math.round(p));
    const store = windowAt(p, 7, 7, 0.77) + windowAt(p, 11, 11, 0.8);
    const sales = windowAt(p, 11, 11, 0.8);
    const intro = 1 - between(p, 4.25, 4.96);
    const handoff = windowAt(p, 13, 13, 0.69);
    const binSize = intro + store * 1.36 + handoff * 0.59;
    const binY = -7.58 * intro - store * 0.54 - handoff * 3.89;
    floor.visible = binSize > 0.01;
    if (floor.visible) {
      const x = handoff * 6.28;
      floor.position.set(x, binY - 3.8 * binSize, -14);
      floor.scale.setScalar(binSize);
      transform(group, x, binY, 0, 0.329 + store * 0.16, -0.308 + 0.07 * mouseX, 0, binSize);
      bin.forEach(solid);
    }

    if (p < 4.98) {
      // Only unmatched pieces take the path through the bin.
      const delta = Math.abs(kit - p);
      const previous = Math.min(kits.length - 1, Math.floor(p));
      const transition = transitions[previous];
      const shared = previous === kit ? transition?.usedFrom : transition?.usedTo;
      if (transition) moveShared(previous, p - previous, mouseX, mouseY);
      const [rx, ry, rz, zoom] = rotations[kit];
      transform(group, 0, 4.23, 0, rx + mouseY * 0.08, ry + mouseX * 0.15 + (p - kit) * 0.63, rz, zoom);
      const goal = point();
      kits[kit].forEach((piece, i) => {
        if (shared?.has(i)) return;
        const [a, b, c, e, f, g] = seeds[i];
        const t = between(delta, 0.07 + 0.17 * a, 0.38 + 0.119 * b);
        if (t >= 1) return;
        goal.set(piece.x, piece.y, piece.z).applyMatrix4(group);
        const arc = Math.sin(t * pi);
        const [u, v, w] = piece.rot;
        // Interpolate orientation in world space so the landing pose is exact.
        transform(local, piece.x, piece.y, piece.z, u, v, w);
        local.premultiply(group);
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
          (1 - t) * intro,
        );
      });
    }

    if (p > 4.27 && p < 5.73) {
      const reveal = windowAt(p, 5, 5, 0.73);
      // A vortex of the same stock, left open at the centre.
      group.identity();
      cloud.forEach((brick, i) => {
        const [a, b, c, e, f, g] = seeds[i];
        const angle = i * 2.4 + (p - 5) * 4 + mouseX * 0.15;
        const r = (3.4 + 7 * a) * reveal;
        part(
          brick,
          Math.cos(angle) * r,
          Math.sin(angle) * r - (1 - reveal) * 6,
          (b - 0.5) * 13,
          c * 6 + p,
          e * 5,
          angle + g,
          (0.45 + f * 0.68) * reveal,
        );
      });
    }

    const exploded = windowAt(p, 6, 6, 0.79),
      buy = windowAt(p, 10, 10, 0.73);
    const carSize = exploded * 0.8 + buy * 0.99 + handoff * 0.56;
    if (carSize > 0.01) {
      transform(
        group,
        -5.35 * handoff,
        2.31 * handoff + buy * 1.3,
        0,
        0.38 + mouseY * 0.1,
        0.59 + mouseX * 0.14,
        0.08,
        carSize,
      );
      car.forEach((piece, i) => {
        const [a, b, c] = seeds[i];
        const gap = exploded * (0.69 + 0.16 * mouseX + 0.21 * Math.sin((p - 6) * pi));
        // The front wing arrives in pieces, from the seller to the empty sockets.
        if (i >= 1 && i <= 10 && carSize > 0 && !exploded) {
          const t = buy
            ? between(p, 10.03 + i * 0.012, 10.39 + i * 0.014)
            : between(p, 12.58 + i * 0.013, 13.04 + i * 0.022);
          if (t < 1) solid({ ...piece, shape: 'missing', c: 0xffffff, studs: false });
          const arc = Math.sin(t * pi);
          const startX = buy ? (i - 5) * 1.8 : 15;
          const startY = buy ? -9 : -6;
          part(
            piece,
            mix(startX, piece.x, t),
            mix(startY, piece.y, t) + arc * (buy ? 1 : 6 + a * 4),
            mix(buy ? 2 : 10, piece.z, t) + arc * 5,
            arc * b * 5,
            arc * a * 6,
            arc * c * 4,
            t,
          );
          return;
        }
        part(
          piece,
          piece.x * (1 + gap * 0.34) + gap * (a - 0.5) * 2,
          piece.y * (1 + gap * 1.4) + (b - 0.5) * gap * 6,
          piece.z * (1 + gap * 0.74) + (c - 0.5) * gap * 3,
          ...piece.rot,
        );
      });
    }
    const inventory = windowAt(p, 7, 7, 0.8);
    if (inventory > 0.01) {
      group.identity();
      for (let i = 0; i < 5; i++) {
        part(
          block([blue, yellow, red, white, red][i]),
          (i - 2) * 4,
          store * 8,
          0,
          0.5,
          0.52,
          (i - 2) * 0.13,
          1.29 * inventory,
        );
      }
    }
    const design = windowAt(p, 8, 9, 0.8);
    if (design > 0.01) {
      transform(group, 0, -0.94, 0, 0.24 + mouseY * 0.09, -0.65 + (p - 8) * 0.43 + mouseX * 0.18, 0, design);
      tower.forEach((q) => {
        const assemble = between(p, 7.24, 7.93);
        const rise = between(assemble, (0.32 * (q.y + 6)) / 16, 0.69 + (0.3 * (q.y + 6)) / 16);
        const gap = windowAt(p, 9, 9, 0.69);
        const lift = gap * (q.y > 2 ? 3 : q.y > 0 ? 1.4 : 0);
        part(q, q.x * (1 + 0.25 * gap), mix(-5, q.y + lift - gap, rise), q.z, 0, (1 - rise) * pi, 0, rise);
      });
    }
    if (sales > 0.01) {
      group.identity();
      for (let i = 0; i < 3; i++) {
        const offset = i - 1;
        part(
          block([red, blue, yellow][i], i === 1 ? 4 : 2, 2),
          offset * 7,
          5.85 + Math.sin(i * 1.7 + (p - 11) * 4) * 1.6,
          0,
          0.52,
          0.71 + 0.25 * mouseX,
          -0.35 * offset,
          sales * 1.4,
        );
      }
    }
    const bounty = windowAt(p, 12, 12, 0.76);
    if (bounty > 0.01) {
      transform(group, 0, 2, 0, 0.5 + mouseY * 0.22, 0.55 + (p - 12) * 2 + mouseX * 0.37, 0.15, bounty * 3.2);
      part(block(blue, 4, 2), 0, 0, 0, 0, 0, 0);
    }
    if (handoff > 0.01) {
      // The blue bounty piece settles into the bin as the two builders meet.
      const t = between(p, 12.54, 13.02);
      group.identity();
      part(
        block(blue, 4, 2),
        mix(0, 6, t),
        mix(1, -3, t) + 4 * Math.sin(t * pi),
        0,
        0.38,
        t * 4,
        0.14 + t * pi,
        (1 - t) * handoff,
      );
    }
    const finale = between(p, 13.24, 14);
    if (finale > 0.01) {
      transform(group, 0, 0, 0, 0.42 + mouseY * 0.1, -0.42 + mouseX * 0.16 + (p - 14), 0, finale * 0.9);
      city.forEach((piece, i) => {
        const start = seeds[i][0] * 0.28;
        const t = between(finale, start, 0.73 + start * 0.96);
        part(piece, piece.x, mix(-5, piece.y, t), piece.z, ...piece.rot, t);
      });
      const t = (p - 13.24) / 0.76;
      transform(group, -12 + 16 * t, 7.31, 0, 0.24, 0.52, -0.12, finale * 0.44);
      kits[4].forEach(solid);
    }
    batch.end();
    renderer.render(scene, camera);
  }
  return {
    draw,
    resize() {
      const size = Math.min(
        1440,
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
