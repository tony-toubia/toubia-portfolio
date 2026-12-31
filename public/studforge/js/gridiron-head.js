// Each player is one custom part, built once in StudForge coordinates. All
// colored details stay with the same base in the guide, inspector and parts list.
(() => {
  // All head profiles use this same seat plane. Fit the socket to the stud,
  // never to a lock of hair. Dimensions in studs (8 mm).
  const mount = Object.freeze({
    y: 8.79,
    radius: 0.3,
    height: 0.2,
    half: 0.56,
    corner: 0.15,
    rim: 0.17,
    recess: 0.32,
    gap: 0.03,
  });
  function register(player = window.StudForgeGridiron.players[0]) {
    const id = player.part;
    const kelce = player.id === 'kelce',
      walker = player.id === 'walker';
    if (BrickBuilder.bakedCache.get(id)) return;
    const seat = BrickBuilder.bakedCache.get('3020');
    if (!seat?.geometry) throw Error('Missing 2 x 4 base');
    const T = THREE;
    const colors = {
      RESIN: ['Custom resin', '#cf8859'],
      CURL: ['Chestnut', '#66341b'],
      SHADE: ['Dark chestnut', '#421e0c'],
      TIP: ['Chestnut highlight', '#68341a'],
      LIP: ['Smile', '#57251b'],
      EAR: ['Inner ear', '#af613e'],
      INK: ['Iris', '#1d1010'],
    };
    if (kelce)
      Object.assign(colors, {
        RESIN: ['Kelce resin', '#edab78'],
        EAR: ['Inner ear', '#cb7750'],
        SHADE: ['Walnut', '#462214'],
        CURL: ['Warm brown', '#64321c'],
        TIP: ['Sienna', '#763f26'],
      });
    if (walker)
      Object.assign(colors, {
        RESIN: ['Walker resin', '#a45d39'],
        EAR: ['Inner ear', '#804129'],
        SHADE: ['Ebony', '#191314'],
        CURL: ['Soft black', '#241d1e'],
        TIP: ['Charcoal', '#30292a'],
        STUD: ['Silver', '#dedfe9'],
        LIP: ['Smile', '#492018'],
      });
    // The inspector caches parts and materials separately. Keep each finish stable
    // even when another player is selected or a cached head is opened again.
    function finish(key) {
      if (key === 'SF_RESIN') return player.color;
      return !key.startsWith('SF_') || player.color === 'SF_RESIN' ? key : player.color + '_' + key.slice(3);
    }
    for (const [key, [name, hex]] of Object.entries(colors)) {
      // Keep custom finishes out of standard part recoloring and stock filters.
      Object.defineProperty(window.LEGO_COLORS, finish('SF_' + key), {
        value: { name, hex, category: 'Custom' },
        configurable: true,
      });
    }
    const layers = new Map();
    const add = (color, geo) => {
      if (!layers.has(color)) layers.set(color, []);
      layers.get(color).push(geo);
      return geo;
    };
    function oval(color, x, y, z, w, h, d, tilt = 0, k = 18) {
      return add(
        color,
        new T.SphereGeometry(1, k, Math.ceil(k * 0.67)).scale(w, h, d).rotateZ(tilt).translate(x, y, z),
      );
    }
    function line(color, r, points) {
      const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
      add(color, new T.TubeGeometry(curve, Math.max(10, points.length * 3), r, 8, false));
      // Slight inset avoids coincident tube edges when fusing the longer locks.
      const end = r * 0.97;
      for (const p of [points[0], points.at(-1)]) oval(color, ...p, end, end, end, 0, 8);
    }
    function contour(color, rings) {
      const shell = new T.LatheGeometry(
        rings.map(([y, r]) => new T.Vector2(r, y)),
        color === 'SF_RESIN' ? 24 : 56,
      );
      return add(color, shell.scale(1, 1, 0.87));
    }
    // The same socket as the catalog mounting plate. The head snaps over the
    // eight exposed studs at y=44.8, with a solid neck above the top of the plate.
    add('DARK_RED', seat.geometry.clone().translate(0, 0.4, 0));
    add('DARK_RED', new T.BoxGeometry(3.98, 0.23, 1.98).translate(0, 0.51, 0));
    contour('SF_RESIN', [
      [0.4, 0],
      [0.4, 1.84],
      [0.76, 1.83],
      [1.22, 1.8],
      [1.4, 2.25],
      [1.76, 2.69],
      [2.28, 2.99],
      [3.07, 3.09],
      [3.95, 3.19],
      [4.95, 3.16],
      [5.8, 3.05],
      [6.5, 2.63],
      [7, 1.91],
      [7.4, 0],
    ]);
    if (kelce || walker) {
      contour('SF_SHADE', [
        [5.78, 3.07],
        [6.12, 3.1],
        [6.56, 2.97],
        [7.15, 2.69],
        [7.73, 2.12],
        [8.27, 1.8],
        [8.62, 1.41],
        [8.78, 1.16],
        [8.48, 0.86],
        [8.35, 0.53],
        [8.29, 0],
      ]);
    } else
      contour('SF_SHADE', [
        [5.29, 3.14],
        [5.41, 3.29],
        [6.17, 3.27],
        [6.86, 3.12],
        [7.65, 2.37],
        [8.12, 0.5],
        [8.15, 0],
      ]);
    for (const s of [-1, 1]) {
      oval('SF_RESIN', s * 3.13, 3.62, 0, 0.65, 0.83, 0.52, -s * 0.17);
      oval('SF_EAR', s * 3.38, 3.65, 0.39, 0.29, 0.46, 0.14, -s * 0.21);
      oval('SF_RESIN', s * 3.22, 3.48, 0.45, 0.18, 0.27, 0.11);
      oval(
        'SF_SHADE',
        s * 3.05,
        kelce || walker ? 5.06 : 4.72,
        0.36,
        0.24,
        kelce || walker ? 1.12 : 0.72,
        0.53,
        -s * 0.1,
      );
      if (walker) {
        oval('SF_STUD', s * 3.4, 3.22, 0.48, 0.225, 0.225, 0.17);
        oval('WHITE', s * 3.4 - 0.055, 3.295, 0.625, 0.072, 0.072, 0.042);
      }
      oval('WHITE', s * 1.13, 3.97, 2.545, 0.423, 0.223, 0.175, s * 0.055, 24);
      oval('SF_INK', s * 1.11, 3.965, 2.636, 0.211, 0.22, 0.133, 0, 24);
      line('SF_INK', 0.053, [
        [0.76 * s, 4.04, 2.706],
        [1.1 * s, 4.16, 2.665],
        [1.52 * s, 4.088, 2.52],
      ]);
      oval('WHITE', s * 1.11 - 0.051, 4.036, 2.75, 0.047, 0.047, 0.029);
      line('SF_SHADE', kelce || walker ? 0.136 : 0.103, [
        [0.65 * s, 4.53, 2.685],
        [1.09 * s, 4.67, 2.59],
        [1.46 * s, 4.7, 2.45],
        [1.79 * s, 4.58, 2.27],
      ]);
    }
    oval('SF_RESIN', 0, 3.63, 2.68, 0.21, 0.49, 0.25, 0, 12);
    oval('SF_RESIN', 0, 3.39, 2.765, 0.32, 0.2, 0.31, 0, 10);
    line('SF_LIP', 0.065, [
      [-0.88, 2.89, 2.62],
      [-0.55, 2.65, 2.63],
      [0, 2.56, 2.65],
      [0.55, 2.65, 2.63],
      [0.88, 2.89, 2.62],
    ]);
    if (kelce) {
      // Rounded beard below the jaw and a pair of continuous cheek lines.
      contour('SF_SHADE', [
        [1.05, 1.57],
        [1.22, 2.11],
        [1.64, 2.62],
        [2.04, 2.89],
        [2.32, 2.94],
      ]);
      for (let i = -8; i <= 8; i++) {
        const a = i * 0.178;
        oval(
          i % 3 === 0 ? 'SF_CURL' : 'SF_SHADE',
          2.64 * Math.sin(a),
          1.81 + 0.71 * Math.abs(a),
          2.295 * Math.cos(a),
          0.36,
          0.76,
          0.42,
          -a * 0.14,
        );
      }
      for (const s of [-1, 1]) {
        line('SF_CURL', 0.188, [
          [s * 0.08, 3.025, 2.72],
          [s * 0.74, 3.05, 2.625],
          [s * 1.27, 2.94, 2.46],
          [s * 1.55, 2.44, 2.21],
          [s * 1.67, 2.07, 1.94],
        ]);
        line('SF_SHADE', 0.265, [
          [s * 1.96, 2.39, 1.94],
          [s * 2.67, 2.91, 1.37],
          [s * 2.98, 3.45, 0.84],
          [s * 3.12, 4.39, 0.43],
        ]);
      }
      // Swept, close-cut ridges, with the front tips tucked into the temples.
      for (let i = -4; i <= 4; i++) {
        const t = i / 4,
          u = Math.abs(t);
        line(i % 3 === 0 ? 'SF_TIP' : 'SF_CURL', 0.415, [
          [t * 2.49, 6.04 + 0.2 * u, 2.32 - 1.2 * t * t],
          [t * 2.55 + 0.12, 6.59 + 0.18 * u, 2.58 - 1.39 * t * t],
          [t * 2.29 + 0.46, 7.58 - 0.54 * u, 2.17 - 1.0 * t * t],
          [t * 1.94 + 0.57, 8.21 - 0.81 * u, 1.68 - 0.56 * u],
          [t * 1.69 + 0.63, 8.43 - 0.72 * u, 1.31 - 0.37 * u],
        ]);
      }
      for (let i = 0; i < 12; i++) {
        const a = (2 * Math.PI * i) / 12;
        oval('SF_CURL', 1.39 * Math.sin(a), 8.12, 1.26 * Math.cos(a), 0.65, 0.55, 0.62, -0.5);
      }
    } else {
      oval('SF_SHADE', 0, 1.98, 2.26, 0.85, 0.34, 0.26, 0, 28);
      for (let i = -4; i <= 4; i++) {
        const x = i * 0.154;
        oval('SF_CURL', x, 1.94 + 0.24 * x * x, 2.405 - 0.13 * x * x, 0.13, 0.29, 0.118, x * 0.31, 10);
      }
    }
    if (walker) {
      // Twists sweep away from a center part and hang lower behind the ears.
      // Keep the tips of the fringe above the brows.
      for (const s of [-1, 1]) {
        for (let i = 0; i < 13; i++) {
          const a = ((i + 0.45) * Math.PI) / 13;
          const y = 5.99 - 1.08 * (1 - Math.cos(a)) + 0.24 * Math.sin(3 * i + s);
          const strand = (r, h, offset = 0) => [
            s * r * Math.sin(a + offset),
            h,
            0.87 * r * Math.cos(a + offset),
          ];
          const end = strand(3.46, y, 0.025);
          const color = ['SF_CURL', 'SF_TIP', 'SF_CURL', 'SF_SHADE'][i % 4];
          line(color, 0.333, [
            strand(1.36, 8.48, 0.13),
            strand(2.04, 7.98, 0.09),
            strand(2.83, 7.28, 0.052),
            strand(3.25, 6.35),
            strand(3.42, (6.35 + y) * 0.5, -0.016),
            end,
          ]);
          oval(color, ...end, 0.345, 0.39, 0.347, -s * 0.16);
          const phase = 0.24 * Math.cos(4 * i + s);
          oval(color, ...strand(2.51 - phase, 7.63 + phase, 0.068), 0.358, 0.4, 0.358, -s * 0.23, 12);
          oval(color, ...strand(3.15 - 0.37 * phase, 6.79 + phase, 0.012), 0.36, 0.385, 0.36, -s * 0.23, 12);
          if (i >= 7) {
            const point = strand(3.13, y - 0.86, 0.068);
            line('SF_CURL', 0.355, [end, strand(3.37, y - 0.48, 0.045), point]);
          }
        }
      }
    }
    if (!walker && !kelce) {
      contour('WHITE', [
        [5.17, 3.12],
        [5.21, 3.32],
        [5.27, 3.39],
        [5.91, 3.4],
        [6.03, 3.34],
        [6.07, 3.18],
      ]);
      // Overlapping locks in staggered rings. Angles and colors are deterministic
      // so that the part thumbnail and the full model use precisely the same sculpt.
      for (const [j, [count, radius, y, r]] of [
        [17, 3.02, 6.34, 0.83],
        [15, 2.72, 7.08, 0.88],
        [11, 2.07, 7.77, 0.83],
        [6, 1.41, 8.23, 0.73],
      ].entries()) {
        for (let i = 0; i < count; i++) {
          const a = (i * 2 * Math.PI) / count + j * 0.36,
            tilt = 0.5 * Math.sin(7 * a + 2 * j);
          const x = radius * Math.sin(a),
            z = 0.87 * radius * Math.cos(a),
            h = y + 0.16 * Math.cos(4 * a + j) + 0.18 * Math.sin(i * 27 + j);
          const color = ['SF_CURL', 'SF_SHADE', 'SF_CURL', 'SF_TIP', 'SF_CURL'][(i + 2 * j) % 5];
          oval(
            color,
            x,
            h,
            z,
            r * (1 + 0.11 * Math.sin(3 * a)),
            r * (0.88 + 0.13 * Math.cos(7 * a)),
            r * 0.94,
            tilt,
            18,
          );
          oval(
            color,
            x + 0.36 * Math.sin(a + 0.61),
            h + 0.19,
            z + 0.36 * Math.cos(a + 0.61),
            r * 0.64,
            r * 0.73,
            r * 0.62,
            -tilt,
            12,
          );
        }
      }
    }
    // Scale the sculpt independently of the standard 2 × 4 socket.
    for (const [color, geos] of layers)
      if (color !== 'DARK_RED') for (const g of geos) g.scale(1.11, 1.02, 1.11);
    // Keep the entire insertion channel clear, even on a tall curly sculpt.
    // Move locks radially by the minimum amount needed for the square key.
    const { y, radius, height, half, corner, rim, recess } = mount;
    for (const key of ['SF_CURL', 'SF_SHADE', 'SF_TIP']) {
      for (const g of layers.get(key)) {
        if (g.type !== 'SphereGeometry') continue;
        g.computeBoundingBox();
        if (g.boundingBox.max.y < y - 0.08) continue;
        const c = g.boundingBox.getCenter(new T.Vector3());
        const u = new T.Vector3(c.x, 0, c.z).normalize();
        const required = (half + 0.04) * (Math.abs(u.x) + Math.abs(u.z));
        const a = g.attributes.position;
        let nearest = Infinity;
        for (let i = 0; i < a.count; i++) nearest = Math.min(nearest, a.getX(i) * u.x + a.getZ(i) * u.z);
        if (nearest < required) g.translate(u.x * (required - nearest), 0, u.z * (required - nearest));
      }
    }
    function square(path, s, r) {
      path.moveTo(-s + r, -s);
      path.lineTo(s - r, -s);
      path.absarc(s - r, -s + r, r, -Math.PI / 2, 0, false);
      path.lineTo(s, s - r);
      path.absarc(s - r, s - r, r, 0, Math.PI / 2, false);
      path.lineTo(-s + r, s);
      path.absarc(-s + r, s - r, r, Math.PI / 2, Math.PI, false);
      path.lineTo(-s, -s + r);
      path.absarc(-s + r, -s + r, r, Math.PI, 1.5 * Math.PI, false);
      return path;
    }
    const outline = () => square(new T.Shape(), half + rim, corner + rim);
    const lip = outline();
    lip.holes.push(square(new T.Path(), half, corner));
    for (const [shape, bottom, depth] of [
      [outline(), 7.85, y - 7.85],
      [lip, y, recess],
    ]) {
      add(
        'SF_SHADE',
        new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 })
          .rotateX(-Math.PI / 2)
          .translate(0, bottom, 0),
      );
    }
    add('SF_CURL', new T.CylinderGeometry(radius, radius, height, 64).translate(0, y + height / 2, 0));
    const merged = (geos) => BrickBuilder.bounded(BrickBuilder.protos().helper.merge(geos));
    const geometry = merged(layers.get('SF_RESIN'));
    layers.delete('SF_RESIN');
    const details = Array.from(layers, ([colorKey, geos]) => ({
      colorKey: finish(colorKey),
      geometry: merged(geos),
    }));
    const bounds = geometry.boundingBox.clone();
    for (const d of details) bounds.union(d.geometry.boundingBox);
    geometry.boundingBox.copy(bounds);
    geometry.boundingSphere = bounds.getBoundingSphere(new T.Sphere());
    BrickBuilder.bakedCache.set(id, {
      geometry,
      liteGeometry: geometry,
      details,
      name: player.name + ' • recessed stud and 2 × 4 base',
      size: bounds.getSize(new T.Vector3()).toArray(),
      bbox: [...bounds.min.toArray(), ...bounds.max.toArray()],
    });
  }
  // Read the same one-piece STL supplied for test prints, in mm, Z up.
  async function registerPrint(file) {
    const key = 'sf-kc-' + file;
    const shell = file === 'shell',
      ball = file === 'football';
    if (BrickBuilder.bakedCache.get(key)) return;
    const response = await fetch('designs/kc-' + file + '.stl?v=1');
    if (!response.ok) throw Error('Could not load ' + file);
    const data = new DataView(await response.arrayBuffer());
    const count = data.getUint32(80, true);
    if (!count || count * 50 + 84 !== data.byteLength) throw Error('Invalid part mesh');
    const maskCount = Number(
      /mask=(\d+)/.exec(new TextDecoder().decode(new Uint8Array(data.buffer, 0, 80)))?.[1],
    );
    if (!(maskCount > 0 && maskCount < count)) throw Error('Missing color group');
    const body = [],
      accent = [];
    for (let i = 0; i < count; i++) {
      const at = 84 + i * 50;
      const points = [];
      for (let j = at + 12; j < at + 48; j += 12) {
        points.push(
          data.getFloat32(j, true) / 8,
          data.getFloat32(j + 8, true) / 8 + (shell ? 0.935 : 0),
          -data.getFloat32(j + 4, true) / 8,
        );
      }
      const mask = i >= count - maskCount;
      (mask ? accent : body).push(...points);
    }
    function finish(vertices) {
      return BrickBuilder.creaseGeometry(
        vertices,
        Array.from({ length: vertices.length / 3 }, (_, i) => i),
        Array.from({ length: vertices.length / 9 }, (_, i) => i),
      );
    }
    const geometry = finish(body);
    const details = [{ colorKey: shell || ball ? 'WHITE' : 'RED', geometry: finish(accent) }];
    if (shell) {
      const { paintDecal } = await import('./kc-decal.js');
      // Wrap the same two marks used on the homepage around the cheek panels.
      // Their edges follow the wall taper in gridiron-print.py.
      for (const side of [-1, 1]) {
        const map = new THREE.CanvasTexture(paintDecal(side > 0));
        map.colorSpace = THREE.SRGBColorSpace;
        const decal = new THREE.PlaneGeometry(4.2, 4.2, 36, 36);
        const pos = decal.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const y = 6.29 + pos.getY(i),
            angle = (-side * pos.getX(i)) / 4.42;
          const r =
            y <= 6.4
              ? 4.88
              : y <= 7.52
                ? 4.88 - (0.05 * (y - 6.4)) / 1.12
                : y < 8.19
                  ? 4.83 - (0.25 * (y - 7.52)) / 0.67
                  : 4.58 - (0.39 * (y - 8.19)) / 0.56;
          pos.setXYZ(i, side * (r + 0.025) * Math.cos(angle), y, 0.885 * (r + 0.025) * Math.sin(angle));
        }
        decal.computeVertexNormals();
        details.push({ colorKey: 'WHITE', geometry: BrickBuilder.bounded(decal), map });
      }
    }
    const bounds = geometry.boundingBox.union(details[0].geometry.boundingBox);
    geometry.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
    BrickBuilder.bakedCache.set(key, {
      geometry,
      liteGeometry: geometry,
      details,
      name: shell
        ? 'Printed helmet • recessed crown fit'
        : ball
          ? 'Textured football • two sockets'
          : file === 'glove-right'
            ? 'Right glove • two ball studs'
            : 'Left glove • curled fingers',
      size: bounds.getSize(new THREE.Vector3()).toArray(),
      bbox: [...bounds.min.toArray(), ...bounds.max.toArray()],
    });
  }
  // Keep labels on their own tile through guide steps and explosion. Inventory
  // continues to count the real, undecorated tile under each print.
  function artwork(b) {
    const { label, style } = b.ink;
    const w = b.partId === '87079' ? 4 : 2,
      h = b.partId === '3069b' ? 1 : 2;
    const canvas = document.createElement('canvas');
    canvas.width = w * 96;
    canvas.height = h * 96;
    const ctx = canvas.getContext('2d');
    const split = style === 'first' || style === 'last';
    const numeral = /^(upper|lower)/.test(style);
    const width = canvas.width * (split || numeral ? 2 : 1),
      height = canvas.height * (numeral ? 2 : 1);
    if (style === 'last' || style.endsWith('Right')) ctx.translate(-canvas.width, 0);
    if (style.startsWith('lower')) ctx.translate(0, -canvas.height);
    ctx.fillStyle = style === 'gold' || style === 'city' ? '#ffcf56' : '#fffdf6';
    ctx.font = '900 ' + Math.floor(height * (split ? (b.color === 'BLACK' ? 0.85 : 0.7) : 0.98)) + 'px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const span = width * (split ? 0.96 : 0.83);
    if (numeral || style === 'number') {
      ctx.lineWidth = height * 0.065;
      ctx.strokeStyle = '#f3ad26';
      ctx.lineJoin = 'round';
      ctx.strokeText(label, width / 2, height * 0.55, span);
    }
    ctx.fillText(label, width / 2, height * 0.55, span);
    return { canvas, w, h };
  }

  function dress(model) {
    for (const b of model.bricks) {
      if (!b.ink || BrickBuilder.bakedCache.has(b.geometryId)) continue;
      const tile = BrickBuilder.bakedCache.get(b.partId);
      const { canvas, w, h } = artwork(b);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      // Separate the lettering from its tile by more than a depth step at phone zoom.
      const face = new THREE.PlaneGeometry(w - 0.025, h - 0.025)
        .rotateZ((b.ink.turn * Math.PI) / 2)
        .rotateX(-Math.PI / 2)
        .translate(0, 0.036, 0);
      BrickBuilder.bakedCache.set(b.geometryId, {
        ...tile,
        details: [...tile.details, { geometry: BrickBuilder.bounded(face), colorKey: 'WHITE', map }],
      });
    }
  }

  // Millimeter output at actual size. Use the same clipped artwork as the
  // viewport, ordered left to right as viewed from outside the jersey.
  function printSheet(model) {
    // Keep the paired name and number labels together, in reading order from behind.
    const region = (b) => (b.z > 10 ? 0 : b.z < 0 ? 1 : b.x === 0 ? 2 : 3);
    const rows = model.bricks
      .filter((b) => b.ink)
      .sort((a, b) => region(a) - region(b) || b.y - a.y || (a.z < 0 ? b.x - a.x : a.x - b.x));
    const art = rows.map((b, i) => {
      const { canvas, w, h } = artwork(b);
      const x = 8 + (i % 4) * 38,
        y = 18 + Math.floor(i / 4) * 25;
      const name = ['Base', 'Back', 'Collar', 'Sleeve'][region(b)] + ' · ' + b.partId;
      return (
        '<g transform="translate(' +
        x +
        ' ' +
        y +
        ')"><text font-size="3">' +
        name +
        '</text><rect y="2" width="' +
        (w * 8 - 0.3) +
        '" height="' +
        (h * 8 - 0.3) +
        '" fill="' +
        (b.color === 'BLACK' ? '#141414' : '#ab1424') +
        '"/><image y="2" preserveAspectRatio="none" width="' +
        (w * 8 - 0.3) +
        '" height="' +
        (h * 8 - 0.3) +
        '" href="' +
        canvas.toDataURL() +
        '"/></g>'
      );
    });
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="164mm" height="137mm" viewBox="0 0 164 137" font-family="Arial,sans-serif"><text x="8" y="9" font-size="4">KC Gridiron · ' +
      (model.player?.name || 'Brick kit') +
      ' · Print at 100%</text>' +
      art.join('') +
      '<path d="M8 121v3h50v-3" fill="none" stroke="black" stroke-width=".25"/><text x="8" y="130" font-size="3">50 mm scale check · Cut each label separately</text></svg>';
    const anchor = document.createElement('a');
    anchor.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    anchor.download = 'kc-' + (model.player?.id || 'brick') + '-labels.svg';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
  }
  async function equipment(model) {
    const files = model.resin ? ['glove-left', 'glove-right', 'football'] : [];
    if (model.fitted) files.push('shell');
    await Promise.all(files.map(registerPrint));
  }
  window.StudForgeResin = { register, equipment, dress, printSheet, mount };
})();
