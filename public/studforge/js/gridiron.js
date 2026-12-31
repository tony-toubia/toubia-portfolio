// Original StudForge equipment study. Coordinates are in studs. Vertical
// courses count plates from the sole. Matrices use the baked CAD axes.
(() => {
  const template = {
    id: 'gridiron',
    name: 'KC Gridiron',
    category: 'Chiefs football',
    pieces: 759,
    icon: '🏈',
    prompt: 'KC Gridiron',
    thumb: 'story/gridiron.png?v=3',
    motionCount: 11,
  };
  const I = [1, 0, 0, 0, 1, 0, 0, 0, 1],
    side = [0, 0, 1, 0, 1, 0, -1, 0, 0],
    front = [1, 0, 0, 0, 0, -1, 0, 1, 0];
  const back = [-1, 0, 0, 0, 1, 0, 0, 0, -1],
    left = [0, 0, -1, 0, 1, 0, 1, 0, 0];
  const red = 'RED',
    gold = 'YELLOW',
    white = 'WHITE',
    black = 'BLACK',
    grey = 'DARK_GREY',
    wine = 'DARK_RED';
  const n = (x) => Math.round(x * 1000) / 1000;

  // Saved links use each player's base variant, plus one for the common helmet.
  // Keep the original brick kit (0) and Mahomes (1, 2) links stable.
  const players = [
    {
      id: 'mahomes',
      name: 'Mahomes',
      number: 15,
      variant: 1,
      part: 'sf-kc-resin',
      color: 'SF_RESIN',
      file: 'head',
    },
    {
      id: 'kelce',
      name: 'Kelce',
      number: 87,
      variant: 3,
      part: 'sf-kc-kelce',
      color: 'SF_KELCE',
      file: 'kelce',
    },
    {
      id: 'walker',
      name: 'Walker',
      number: 9,
      variant: 5,
      part: 'sf-kc-walker',
      color: 'SF_WALKER',
      file: 'walker',
    },
  ];
  const jerseys = {
    15: ['.W..WWWW', 'WW..W...', '.W..WWWW', '.W.....W', 'WWW.WWWW'],
    87: ['WWW.WWWW', 'W.W....W', 'WWW...W.', 'W.W..W..', 'WWW..W..'],
    9: ['..WWWW..', '..W..W..', '..WWWW..', '.....W..', '..WWWW..'],
    kc: ['W..W.WWW', 'W.W..W..', 'WW...W..', 'W.W..W..', 'W..W.WWW'],
  };
  function fromVariant(v) {
    const player = players.find((p) => p.variant === v || p.variant + 1 === v);
    return build(player?.id, !!player && v === player.variant + 1);
  }
  function build(selection = false, fitted = false) {
    const player = selection === true ? players[0] : players.find((p) => p.id === selection);
    const resin = !!player;
    fitted = resin && fitted;
    const bricks = [],
      controls = [],
      stages = [],
      sections = {},
      tips = {},
      soles = [];
    let group = null;
    const stage = (title) => stages.push(title);
    const add = (id, color, x, y, z, matrix = I) => {
      const brick = {
        partId: String(id),
        baked: true,
        color,
        x: n(x),
        y: n(y),
        z: n(z),
        matrix,
        layer: stages.length - 1,
      };
      if (group) group.joints[0].members.push(bricks.length);
      bricks.push(brick);
    };
    const put = (id, color, x, level, z, matrix) => add(id, color, x, level * 0.4, z, matrix);
    const panel = (id, color, x, y, z) => add(id, color, x, y, z, front);
    // 3700 and 3701 have their pin axes 10 LDU below the top.
    const joint = (id, label, parent, x, top, min, max, factor) => {
      const pivot = [x, n(top * 0.4 - 0.5), 0];
      const c = { id, label, parent, min, max, joints: [{ axis: [1, 0, 0], pivot, factor, members: [] }] };
      controls.push(c);
      return c;
    };
    const pin = (x, top) => add(2780, black, x, top * 0.4 - 0.5, 0);
    const sides = [-1, 1];
    const frontUp = [-1, 0, 0, 0, 0, 1, 0, 1, 0];
    const toSide = (s) => [0, s, 0, 0, 0, s, 1, 0, 0];
    // Courses 68, 108 and 113 are the hip pin, shoulder pin and head mount.
    const swivel = (id, label, parent, x, level, limit, factor) => {
      const c = {
        id,
        label,
        parent,
        min: -limit,
        max: limit,
        joints: [{ pivot: [x, n(level * 0.4), 0], axis: [0, 1, 0], factor, members: [] }],
      };
      controls.push(c);
      return c;
    };
    // A two-stud fork leaves clearance for both rotating hip cheeks.
    stage('Lock the hip fork together');
    for (const s of sides) put(3700, black, s * 0.5, 68, 0, side);
    put(3022, white, 0, 69, 0);
    put(11211, white, 0, 72, 0.5);
    put(3004, white, 0, 72, -0.5);
    panel(3022, white, 0, 27.8, 1.4);
    panel(15068, white, 0, 27.8, 1.4);
    stage('Bridge the waist and seat the belt');
    put(3035, white, 0, 73, 0);
    for (const s of sides) {
      put(3710, white, s * 3.5, 74, 0, side);
      put(3710, white, s * 3.5, 75, 0, side);
      put(2431, black, s * 3.5, 76, 0, side);
    }
    put(30414, black, 0, 76, 1.5);
    for (const s of sides) put(87087, white, s * 2.5, 76, 1.5);
    put(2456, white, 0, 76, 0);
    put(3009, black, 0, 76, -1.5);
    put(3032, white, 0, 77, 0);
    put(3032, wine, 0, 78, 0);
    panel(3034, black, 0, 30.4, 2.4);
    for (const s of sides) panel('3069b', white, 3 * s, 29.9, 2.8);
    panel('2412b', gold, 0, 29.9, 2.8);
    panel('3069b', gold, 0, 30.9, 2.8);
    for (const s of sides) {
      panel('3070b', white, 1.5 * s, 29.9, 2.8);
      panel(63864, black, 2.5 * s, 30.9, 2.8);
    }
    // The lumbar core carries four separate skins. Keep the sides inside
    // the six-stud shoulder line, including the curve of each slope.
    stage('Build the core above the belt');
    for (const h of [81, 86]) {
      for (const s of sides) {
        put(30414, wine, 2.5 * s, h, 0, s > 0 ? side : left);
        put(30414, s > 0 ? red : wine, 0, h, 1.5 * s, s > 0 ? I : back);
      }
      put(3001, red, 0, h, 0);
      put(3032, red, 0, h + 1, 0);
      put(3032, h === 81 ? wine : red, 0, h + 2, 0);
    }
    const rear = [1, 0, 0, 0, 0, 1, 0, -1, 0];
    const rearDown = [-1, 0, 0, 0, 0, -1, 0, -1, 0];
    // Panels on a side wall have local Z pointing along the length of a limb.
    const vertical = (s) => [0, s, 0, 0, 0, 1, s, 0, 0];
    stage('Wrap the ribs and taper the flanks');
    for (const s of sides) {
      add(3031, wine, s * 3.4, 32.4, 0, vertical(s));
      for (const i of [-1.5, -0.5, 0.5, 1.5]) add(93273, red, s * 3.4, 32.4, i, vertical(s));
    }
    for (const [d, face] of [
      [1, front],
      [-1, rear],
    ]) {
      add(3032, red, 0, 33.4, 2.4 * d, face);
      for (const s of sides) {
        add(93273, wine, 2.5 * s, 33.4, 2.4 * d, face);
        add(15068, red, s, 32.4, 2.4 * d, face);
        add(15068, red, s, 34.4, 2.4 * d, d > 0 ? frontUp : rearDown);
      }
    }
    stage('Raise the chest and back mounts');
    const mounts = (level) => {
      for (const s of sides) {
        put(30414, red, 2 * s, level, 1.5);
        put(30414, wine, 2 * s, level, -1.5, back);
      }
      put(3007, red, 0, level, 0);
    };
    mounts(91);
    put(3035, red, 0, 92, 0);
    for (const s of sides) put(3010, wine, 3.5 * s, 95, 0, side);
    for (const z of [-1, 1]) put(2456, red, 0, 95, z);
    for (const h of [96, 97, 98]) put(3035, red, 0, h, 0);
    stage('Close the rib cage and bridge the shoulders');
    mounts(101);
    put(3030, red, 0, 102, 0);
    for (const z of [-1, 1]) put(3007, red, 0, 105, z);
    for (const s of sides)
      for (const z of [-1.5, -0.5, 0.5, 1.5]) put(3665, red, s * 4.5, 105, z, s > 0 ? side : left);
    stage('Box in the shoulder bearings');
    for (const s of sides) {
      put(3701, black, s * 5.5, 108, 0, side);
      put(30414, red, 2 * s, 108, 1.5);
      put(30414, wine, 2 * s, 108, -1.5, back);
    }
    put(3007, red, 0, 108, 0);
    for (const s of sides) put(3010, red, s * 4.5, 108, 0, side);
    put(3029, red, 0, 109, 0);
    stage('Fit the collar and sloped shoulder seams');
    for (const s of sides) {
      for (const d of sides) {
        put(15068, red, s * 3, 109, d, d > 0 ? I : back);
        put(15068, wine, s * 5, 109, d, d > 0 ? I : back);
      }
      put('3069b', gold, s, 110, 1.5);
      put('3069b', red, s, 110, -1.5);
    }
    put(3020, black, 0, 110, 0);
    for (const s of sides) put('3069b', wine, 1.5 * s, 111, 0, side);
    stage('Seat the neck and fit its 2 × 4 adapter');
    put(3680, black, 0, 111, 0);
    // The disk and frame occupy the same course, per LDraw 3680c01.
    group = swivel('helmet', resin ? 'Head turn' : 'Helmet turn', null, 0, 111, 40, 1);
    put(3679, grey, 0, 111, 0);
    tips[stages.length - 1] =
      'Press the turntable disk into its frame. Check that the neck adapter turns freely.';
    put(3022, black, 0, 112, 0);
    put(3020, wine, 0, 113, 0);
    group = null;
    stage('Build the back protector and spine');
    add(3036, wine, 0, 38.4, -2.4, rear);
    for (const s of sides) {
      for (const t of sides) {
        add(15068, red, s * 2, 38.4 + t, -2.4, t > 0 ? rear : rearDown);
        add(11477, wine, s * 3.5, 38.4 + t, -2.4, t > 0 ? rear : rearDown);
      }
      add(2431, wine, s * 2, 35.9, -2.8, rear);
      add(2431, red, s * 2, 40.9, -2.8, rear);
    }
    for (let i = 0; i < 4; i++) add('2412b', i === 3 ? gold : wine, 0, 36.9 + i, -2.8, rear);
    add(3034, red, 0, 43.2, -2.4, rear);
    for (const x of [-3, -1, 1, 3]) add(15068, red, x, 43.2, -2.4, rear);
    stage('Attach the jersey and V collar');
    panel(3033, red, 0, 38.4, 2.4);
    for (const s of sides)
      for (const dh of sides) {
        add(50950, red, s * 4.5, 38.4 + dh * 1.5, 3.6, dh > 0 ? frontUp : front);
      }
    panel(3034, red, 0, 43.2, 2.4);
    for (const s of sides) {
      panel(15068, red, 3 * s, 43.2, 2.4);
      panel('3070b', gold, s * 1.5, 43.7, 2.8);
      panel('3070b', red, s * 1.5, 42.7, 2.8);
    }
    panel('3069b', gold, 0, 42.7, 2.8);
    panel('3069b', wine, 0, 43.7, 2.8);
    const badge = [...jerseys[player?.number ?? 'kc'], '..YYYY..'];
    for (const [row, str] of badge.entries()) {
      if (row === 0) stage(resin ? `Tile the jersey number ${player.number}` : 'Tile the KC monogram');
      if (row === 3) stage('Finish the jersey and gold trim');
      for (let i = 0; i < 8; ) {
        let run = 1;
        while (run < 4 && str[i + run] === str[i]) run++;
        panel(
          ['', '3070b', '3069b', '63864', '2431'][run],
          { W: white, Y: gold, '.': red }[str[i]],
          i + run / 2 - 4,
          40.9 - row,
          2.8,
        );
        i += run;
      }
    }
    // The outside cheeks on the thighs and the inner cheeks on the shins
    // pass each other in separate planes. No leg pieces cross the centre.
    for (const s of sides) {
      const name = s === 1 ? 'Left' : 'Right',
        tag = name.toLowerCase(),
        x = 3 * s;
      const hip = joint(tag + 'Hip', name + ' hip', null, s, 68, -22, 52, -1);
      const knee = joint(tag + 'Knee', name + ' knee', hip.id, x, 32, 0, 68, 1);
      group = knee;
      sections[stages.length] = name + ' leg';
      stage(name + ' cleat • stack the sole and toe');
      soles.push(bricks.length);
      put(3032, black, x, 1, 1, side);
      put(3032, white, x, 2, 1, side);
      put(3031, red, x, 3, 0);
      for (const i of [-1, 1]) put(15068, red, x + i, 2, 3);
      for (const s of sides) {
        put(11211, red, x + s * 1.5, 6, -1, s > 0 ? side : left);
        add('2412b', gold, x + s * 2.4, 1.9, -1, toSide(s));
      }
      put(3003, red, x, 6, -1);
      put(3020, black, x, 4, 1);
      for (const offset of [-1, 1]) {
        put(11211, black, x + offset, 7, 1.5);
        put(3004, black, x + offset, 7, 0.5);
        panel('2412b', white, x + offset, 2.3, 2.4);
      }
      stage(name + ' ankle • stack the striped sock');
      put(3020, red, x, 7, -1);
      for (const i of sides) put('3069b', white, x + i, 8, 1.5);
      put(3002, red, x - 0.5 * s, 10, 0);
      for (const h of [11, 12, 13, 14])
        put(3021, h === 12 ? gold : h === 14 ? white : red, x - 0.5 * s, h, 0);
      stage(name + ' shin • build the tapered calf');
      for (const h of [17, 22]) {
        for (const d of sides) {
          put(11211, white, x, h, d * 0.5, d === 1 ? I : back);
          put(87087, white, x - 1.5 * s, h, d * 0.5, d === 1 ? I : back);
        }
        put(3021, white, x - 0.5 * s, h + 1, 0);
        put(3021, white, x - 0.5 * s, h + 2, 0);
      }
      put(3002, white, x - 0.5 * s, 27, 0);
      stage(name + ' shin • fit the long curved shells');
      for (const d of sides) {
        const face = d === 1 ? front : rear;
        add(
          3795,
          white,
          x,
          7.8,
          d * 1.4,
          d > 0 ? [0, 0, 1, 1, 0, 0, 0, 1, 0] : [0, 0, -1, 1, 0, 0, 0, -1, 0],
        );
        add(
          3666,
          white,
          x - 1.5 * s,
          7.8,
          d * 1.4,
          d > 0 ? [0, 0, 1, 1, 0, 0, 0, 1, 0] : [0, 0, -1, 1, 0, 0, 0, -1, 0],
        );
        for (const dx of [-1.5, -0.5, 0.5]) {
          add(50950, white, x + s * dx, 6.3, 2.6 * d, face);
          add(50950, white, x + s * dx, 9.3, 2.6 * d, d === 1 ? frontUp : rearDown);
        }
      }
      stage(name + ' inner knee cheek');
      put(3022, grey, x - s, 28, 0);
      put(3022, black, x - s, 29, 0);
      put(3700, grey, x - 0.5 * s, 32, 0, side);
      put(3004, black, x - 1.5 * s, 32, 0, side);
      put('3068b', black, x - s, 33, 0);
      group = hip;
      stage(name + ' knee • insert the friction pin');
      tips[stages.length - 1] =
        'Push the pin halfway into the exposed hole from the outside. Leave one stud of pin showing.';
      pin(x, 32);
      stage(name + ' outer knee cheek');
      tips[stages.length - 1] =
        'Build the outer half separately. Press its hole onto the exposed pin. Check that the knee turns.';
      put(3022, black, x + s, 29, 0);
      put(3700, grey, x + 0.5 * s, 32, 0, side);
      put(11211, red, x + 1.5 * s, 32, 0, s > 0 ? side : left);
      add(4150, black, x + s * 2.4, 12.8, 0, toSide(s));
      put(11211, red, x + s, 35, 0.5);
      put(3004, white, x + s, 35, -0.5);
      panel(3022, white, x + s, 13, 1.4);
      panel(3020, red, x, 13, 1.8);
      for (const dx of sides) panel(15068, white, x + dx, 13, 1.8);
      put(3022, white, x + s, 36, 0);
      stage(name + ' thigh • build the inner rails');
      put(3031, white, x, 37, 0);
      for (const h of [40, 45, 50, 55]) {
        if (h === 50) stage(name + ' thigh • bridge the upper rails');
        for (const d of sides) {
          put(30414, white, x, h, d * 1.5, d === 1 ? I : back);
          put(3004, d > 0 ? red : white, x + d * 1.5 * s, h, 0, side);
        }
        put(3003, white, x, h, 0);
        put(3031, white, x, h + 1, 0);
        put(3031, white, x, h + 2, 0);
      }
      stage(name + ' thigh • curve the front and back');
      for (const d of sides) {
        const face = d === 1 ? front : rear;
        add(3035, white, x, 19, d * 2.4, d > 0 ? [0, 0, 1, 1, 0, 0, 0, 1, 0] : [0, 0, -1, 1, 0, 0, 0, -1, 0]);
        for (const dx of [-1.5, -0.5, 0.5, 1.5]) {
          const c = dx * s > 1 ? red : white;
          add(61678, c, x + dx, 17, d * 3.6, face);
          add(61678, c, x + dx, 21, d * 3.6, d > 0 ? frontUp : rearDown);
        }
      }
      stage(name + ' thigh • close the hip cradle');
      put(3031, white, x, 58, 0);
      put(3031, white, x, 59, 0);
      put(3031, white, x, 60, 0);
      stage(name + ' hip • fit the top pin');
      put(3001, white, x, 63, 0);
      for (const d of sides)
        for (const dx of [-1.5, -0.5, 0.5, 1.5])
          put(11477, dx * s > 1 ? red : white, x + dx, 60, d * 2, d > 0 ? I : back);
      put(3020, white, x, 64, 0);
      put(3020, grey, x, 65, 0);
      put(3700, black, s * 1.5, 68, 0, side);
      put(11211, white, 3 * s, 68, 0.5);
      put(3004, white, 3 * s, 68, -0.5);
      put(3004, white, 4.5 * s, 68, 0, side);
      panel(3020, white, x, 26.2, 1.4);
      for (const dx of sides) panel(15068, white, x + dx, 26.2, 1.4);
      put(3020, white, x, 69, 0);
      put(87079, white, x, 70, 0);
      group = null;
      pin(s, 68);
    }

    for (const s of sides) {
      const name = s === 1 ? 'Left' : 'Right',
        tag = name.toLowerCase(),
        x = 8 * s;
      const shoulder = joint(tag + 'Shoulder', name + ' shoulder', null, s * 6, 108, -60, 120, -1);
      const twist = swivel(tag + 'Twist', name + ' bicep turn', shoulder.id, x, 97, 64, -s);
      const elbow = joint(tag + 'Elbow', name + ' elbow', twist.id, x, 83, 0, 82, -1);
      group = twist;
      sections[stages.length] = name + ' arm';
      stage(name + ' upper arm • elbow hinge');
      put(3022, black, x - s, 80, 0);
      put(3700, grey, x - 0.5 * s, 83, 0, side);
      put(3004, black, x - 1.5 * s, 83, 0, side);
      stage(name + ' upper arm • wrap the compression sleeve');
      put(3003, black, x - s, 86, 0);
      put(3022, black, x - s, 87, 0);
      put(3020, black, x, 88, 0);
      for (const d of sides) {
        put(30414, black, x, 91, d * 0.5, d > 0 ? I : back);
        const face = d > 0 ? front : rear;
        add(3031, black, x, 36.4, d * 1.4, face);
        for (const dx of [-1.5, -0.5, 0.5, 1.5]) add(93273, black, x + dx, 36.4, d * 1.4, face);
      }
      put(3001, black, x, 94, 0);
      put(3020, red, x, 95, 0);
      put(3022, black, x, 96, 0);
      stage(name + ' shoulder • add the bicep swivel');
      put(3680, black, x, 97, 0);
      group = shoulder;
      put(3679, grey, x, 97, 0);
      tips[stages.length - 1] =
        'Snap the round disk into the black frame before fitting the sleeve. Leave the sleeve free to turn.';
      stage(name + ' sleeve • layer the white and gold bands');
      for (const [h, c] of [
        [98, white],
        [99, gold],
        [100, white],
        [101, red],
        [102, red],
      ]) {
        put(3031, c, x, h, 0);
      }
      put(30414, red, x, 105, 1.5);
      put(30414, wine, x, 105, -1.5, back);
      put(3001, red, x, 105, 0);
      stage(name + ' shoulder • curve the pads over the stripes');
      for (const d of sides) {
        const face = d === 1 ? front : rear;
        add(3031, red, x, 42, d * 2.4, face);
        for (const dx of [-1.5, -0.5, 0.5, 1.5]) add(93273, d === 1 ? red : wine, x + dx, 42, d * 2.4, face);
      }
      stage(name + ' shoulder • pin the joint and fit the cap');
      put(3701, red, x - 1.5 * s, 108, 0, side);
      put(3001, red, x, 108, 0, side);
      put(30414, red, x + 1.5 * s, 108, 0, s > 0 ? side : left);
      add(3031, red, 10.4 * s, 42.2, 0, vertical(s));
      for (const z of [-1.5, 1.5]) add(93273, red, 10.4 * s, 42.2, z, vertical(s));
      for (const dh of sides) add('3069b', dh === 1 ? red : gold, s * 10.8, 42.2 + 1.5 * dh, 0, toSide(s));
      add(4150, white, s * 10.8, 42.2, 0, toSide(s));
      put(3031, red, x, 109, 0);
      for (const dz of [-1.5, -0.5, 0.5, 1.5]) put(61678, red, x, 112, dz, s > 0 ? side : left);
      group = null;
      pin(s * 6, 108);
      stage(name + ' elbow • insert the friction pin');
      tips[stages.length - 1] =
        'Push the pin halfway into the exposed lower hole from the outside of the sleeve.';
      group = twist;
      pin(x, 83);
      group = elbow;
      stage(name + ' glove • curve the knuckles and thumb');
      put(3021, black, x + 0.5 * s, 56, 0);
      for (const d of sides) {
        put(11211, white, x, 59, d * 0.5, d > 0 ? I : back);
        const face = d > 0 ? front : rear;
        add(3022, white, x, 22.6, d * 1.4, face);
        for (const dx of sides) add(11477, white, x + dx * 0.5, 22.6, d * 1.4, face);
      }
      put(s < 0 ? 11211 : 3004, white, x + 1.5 * s, 59, 0, s < 0 ? left : side);
      put(3020, white, x, 60, 0);
      put(3004, white, x - 1.5 * s, 63, 0, side);
      put('3069b', white, x - 1.5 * s, 64, 0, side);
      put(3021, red, x + 0.5 * s, 61, 0);
      put(3021, white, x + 0.5 * s, 62, 0);
      stage(name + ' wrist • wrap the tape and cuff');
      put(3002, white, x + 0.5 * s, 65, 0);
      put(3021, red, x + 0.5 * s, 66, 0);
      put(3021, wine, x + 0.5 * s, 67, 0);
      stage(name + ' forearm • clip the sleeve over the core');
      for (const h of [70, 75]) {
        for (const d of sides) {
          put(h === 70 ? 11211 : 3004, black, x, h, d * 0.5, d > 0 ? I : back);
          put(3005, black, x + 1.5 * s, h, d * 0.5);
        }
        put(3021, black, x + 0.5 * s, h + 1, 0);
        put(3021, black, x + 0.5 * s, h + 2, 0);
      }
      for (const d of sides) {
        const face = d > 0 ? front : rear;
        add(3020, black, x, 28, d * 1.4, d > 0 ? [0, 0, 1, 1, 0, 0, 0, 1, 0] : [0, 0, -1, 1, 0, 0, 0, -1, 0]);
        for (const dx of sides) add(93273, d > 0 && s > 0 ? white : black, x + 0.5 * dx, 28, d * 1.4, face);
      }
      stage(name + ' elbow • secure the forearm');
      tips[stages.length - 1] = 'Slide the outer elbow hole over the pin on the upper arm.';
      put(3003, black, x + s, 80, 0);
      put(3700, grey, x + 0.5 * s, 83, 0, side);
      put(11211, black, x + 1.5 * s, 83, 0, s > 0 ? side : left);
      add(4150, wine, x + 2.4 * s, 33.2, 0, toSide(s));
      put('3068b', black, x + s, 84, 0);
      if (s === -1) {
        stage('Attach the laced football to the glove');
        // The football mounts to the side studs of the right glove.
        // Its plate spans two horizontal studs. The white grille forms the laces.
        const out = [0, -1, 0, 1, 0, 0, 0, 0, 1];
        add(3795, 'BROWN', -10.4, 23.6, 0, out);
        // Build the leather shell on three faces of a pair of side-stud bricks.
        for (const d of sides) {
          add(30414, 'BROWN', -11.6, 23.6, 0.5 * d, d > 0 ? out : [0, -1, 0, -1, 0, 0, 0, 0, -1]);
          add('3069b', white, -10.8, 23.6 + d * 2.5, 0, toSide(-1));
          add(
            3020,
            'BROWN',
            -11.6,
            23.6,
            d * 1.4,
            d > 0 ? [0, 0, 1, 1, 0, 0, 0, 1, 0] : [0, 0, -1, 1, 0, 0, 0, -1, 0],
          );
          for (const dh of sides)
            add(
              15068,
              'BROWN',
              -11.6,
              23.6 + dh,
              d * 1.4,
              d > 0 ? (dh > 0 ? frontUp : front) : dh > 0 ? rear : rearDown,
            );
        }
        add(3020, 'BROWN', -12, 23.6, 0, out);
        for (const d of sides) add('3069b', 'BROWN', -12.4, 23.6 + 1.5 * d, 0, toSide(-1));
        add('2412b', white, -12.4, 23.6, 0.5, out);
        add('3069b', 'BROWN', -12.4, 23.6, -0.5, out);
      }
      group = null;
    }
    const headStart = bricks.length;
    group = controls.find((c) => c.id === 'helmet');
    sections[stages.length] = resin ? 'Resin head' : 'Helmet';
    if (resin) {
      stage('Check the custom head and its 2 × 4 socket');
      tips[stages.length - 1] =
        'The 2 × 4 socket fits the neck. Find the single stud inside the square recess at the crown.';
      put(player.part, player.color, 0, 113, 0);
      bricks.at(-1).custom = true;
      if (fitted) {
        sections[stages.length] = 'Slip-on helmet';
        stage('Check the square key inside the helmet');
        tips[stages.length - 1] = 'Flip the shell to see the socket in its rounded square key.';
        put('sf-kc-shell', red, 0, 113, 0);
        bricks.at(-1).custom = true;
      }
    } else {
      stage('Start the helmet with the dark red plate');
      put(3036, wine, 0, 114, 0);
      stage('Build the chin guard and helmet rim');
      put(3034, white, 0, 115, 3);
      put(3034, red, 0, 115, 1);
      put(3034, red, 0, 115, -1);
      for (const s of sides) put(3710, red, s * 2, 115, -2.5);

      stage('Fit the face mask and chin bar');
      put(2486, white, 0, 121, 3.5);
      for (const s of sides) put(3005, red, s * 3.5, 118, 2.5);
      put(3009, black, 0, 118, 2.5);
      put(2456, red, 0, 118, -2);
      put(2456, red, 0, 118, 0);
      for (const s of sides) put(30414, red, 3.5 * s, 118, -1, s > 0 ? side : left);
      for (const s of sides) put(3010, black, s * 2, 118, 1.5);
      put(3666, red, 0, 119, 2.5);
      for (const s of sides) put(3024, red, s * 3.5, 119, 2.5);
      put(3035, red, 0, 119, -1);
      for (const s of sides) put(3710, red, s * 2, 119, 1.5);
      for (const x of [-2.5, 2.5]) put('98138', grey, x, 122, 3.5);

      stage('Recess the visor between the ear guards');
      for (const y of [122, 125]) {
        put(2456, red, 0, y, -2);
        put(2456, black, 0, y, 0);
        for (const s of sides) {
          put(3010, red, 3.5 * s, y, -1, s > 0 ? side : left);
          put(y === 122 ? 11211 : 3004, red, 3.5 * s, y, 2, s > 0 ? side : left);
          if (y === 122)
            add(
              4150,
              white,
              4.4 * s,
              48.8,
              2,
              s > 0 ? [0, 1, 0, 0, 0, 1, 1, 0, 0] : [0, -1, 0, 0, 0, -1, 1, 0, 0],
            );
        }
        if (y === 125) put(4176, 'TRANS_BLUE', 0, 125, 1.5);
      }
      stage('Shape the ear covers with curved slopes');
      for (const s of sides) {
        add(3031, red, 4.4 * s, 48.2, -1, vertical(s));
        for (const dz of [-1.5, -0.5, 0.5, 1.5]) add(93273, red, s * 4.4, 48.2, -1 + dz, vertical(s));
      }
      put(3036, red, 0, 126, 0);
      stage('Bridge the visor with a red brow');
      for (const z of [-2, 0, 2]) put(2456, red, 0, 129, z);
      for (const s of sides) for (const z of [-1.5, 1.5]) put(50950, red, 3.5 * s, 129, z, z > 0 ? I : back);
      put(3958, red, 0, 130, 0);
      stage('Round off the crown with paired slopes');
      for (const d of sides) {
        for (const z of [-1.5, -0.5, 0.5, 1.5]) put(50950, red, d * 1.5, 133, z, d > 0 ? side : left);
        for (const x of [-2, 0, 2]) put('3069b', red, x, 131, d * 2.5);
      }
      group = null;
    }
    const poses = {
      Ready: {
        helmet: -20,
        rightShoulder: 24,
        rightTwist: 45,
        rightElbow: 81,
        leftShoulder: 17,
        leftTwist: 40,
        leftElbow: 62,
        rightHip: -9,
        rightKnee: 4,
        leftHip: 13,
        leftKnee: 13,
      },
      Run: {
        helmet: -12,
        rightTwist: 0,
        leftTwist: 18,
        leftShoulder: 54,
        leftElbow: 52,
        rightShoulder: -22,
        rightElbow: 63,
        leftHip: -14,
        leftKnee: 45,
        rightHip: 38,
        rightKnee: 20,
      },
      Catch: {
        helmet: 12,
        leftTwist: 21,
        rightTwist: 18,
        leftShoulder: 68,
        leftElbow: 27,
        rightShoulder: 68,
        rightElbow: 27,
        leftHip: 14,
        leftKnee: 18,
        rightHip: -10,
        rightKnee: 6,
      },
      Celebrate: {
        rightShoulder: 96,
        rightElbow: 34,
        leftShoulder: 88,
        leftElbow: 44,
        rightHip: 8,
        rightKnee: 10,
      },
    };
    const motion = {
      controls,
      openingPose: 'Ready',
      poses,
      soles,
      lift: 0,
      fingerprint: window.StudForgeArticulation.fingerprint(bricks),
    };
    return {
      ...template,
      kind: 'mechanism',
      pieces: bricks.length,
      name: player ? `KC Gridiron · ${player.name}${fitted ? ' + helmet' : ''}` : template.name,
      player,
      resin,
      fitted,
      description: resin
        ? fitted
          ? 'The square key seats over the center stud. Turn the head or remove the shell to inspect the fit.'
          : 'Drag the head or limbs to pose the player. Choose + Helmet to fit the printed helmet into the recessed stud mount.'
        : 'Drag the helmet to turn it or grab a limb to change the stance. Pick a player to swap the head and jersey number. Check fit and balance before ordering bricks.',
      difficulty: 'Advanced',
      estTime: '135 mins',
      dims: { w: 24, d: 8, h: resin ? 46 : 45 },
      bricks,
      motion,
      stages,
      sections,
      tips,
      headStart,
    };
  }
  function guide(model, signature) {
    const { bricks, stages } = model;
    const sig = signature(bricks);
    const modules = [{ name: model.name, start: 0, end: bricks.length }],
      steps = [];
    let at = 0;
    for (const [i, title] of stages.entries()) {
      const add = bricks.flatMap((b, index) => (b.layer === i ? [index] : []));
      const name = model.sections[i];
      if (name) at = modules.push({ name, parent: 0, start: add[0] }) - 1;
      steps.push({ title, at, add, help: model.tips[i] });
      if (at && (model.sections[i + 1] || i === stages.length - 1)) {
        const m = modules[at];
        m.end = add.at(-1) + 1;
        const helmet = add.at(-1) >= model.headStart;
        steps.push({
          title: 'Attach the ' + m.name.toLowerCase(),
          at: 0,
          join: [at],
          help: helmet
            ? m.start > model.headStart
              ? 'Point the mask forward. Lower the square key into the recess, line up the stud and socket, then press gently.'
              : model.resin
                ? 'Align the custom socket with all eight neck studs. Face the eyes toward the jersey number.'
                : 'Press the helmet onto the dark red 2 × 4 neck. The face mask should point toward the KC panel.'
            : 'Align the black friction pin with the open hole on the torso. Press the pieces together from the side and check that the joint turns.',
        });
      }
    }
    return {
      id: model.id,
      signature: sig,
      version: 1,
      revision: 'a-' + sig,
      custom: true,
      mechanism: true,
      modules,
      steps,
    };
  }
  const matches = (prompt) => String(prompt).trim().toLowerCase() === template.prompt.toLowerCase();
  window.StudForgeGridiron = { template, build, matches, guide, players, fromVariant };
})();
