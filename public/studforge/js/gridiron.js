// Original StudForge equipment study. Coordinates are in studs. Vertical
// courses count plates from the sole. Matrices use the baked CAD axes.
(() => {
  const template = {
    id: 'gridiron',
    name: 'KC Gridiron',
    category: 'Chiefs football',
    pieces: 336,
    icon: '🏈',
    prompt: 'KC Gridiron',
    thumb: 'story/gridiron.png',
    motionCount: 8,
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

  function build() {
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
    stage('Lock the hip fork together');
    for (const s of sides) put(3700, black, s * 0.5, 50, 0, side);
    put(3022, grey, 0, 51, 0);
    put(3003, black, 0, 54, 0);
    stage('Build the waistband');
    put(3035, white, 0, 55, 0);
    put(3035, red, 0, 56, 0);
    for (const z of [-1, 1]) put(3007, wine, 0, 59, z);
    put(3035, white, 0, 60, 0);
    stage('Fit the lower jersey and side studs');
    const mounts = (level) => {
      for (const x of [-2, 2]) put(30414, red, x, level, 1.5);
      put(3007, red, 0, level, 0);
      put(3009, red, 0, level, -1.5);
      for (const s of sides) put(3005, wine, s * 3.5, level, -1.5);
    };
    mounts(63);
    put(3035, red, 0, 64, 0);
    stage('Bridge the ribs');
    for (const s of sides) put(3001, red, s * 3, 67, 0, side);
    for (const z of [-1, 1]) put(3001, red, 0, 67, z);
    put(3035, red, 0, 68, 0);
    put(3035, red, 0, 69, 0);
    put(3035, red, 0, 70, 0);
    stage('Match the upper studs to the chest panel');
    mounts(73);
    put(3030, red, 0, 74, 0);
    stage('Box in the shoulder bearings');
    for (const z of [-1, 1]) put(3006, red, 0, 77, z);
    for (const s of sides) put(3701, black, s * 4.5, 80, 0, side);
    for (const z of [-1, 1]) put(3007, red, 0, 80, z);
    put(3030, red, 0, 81, 0);
    stage('Add the shoulder pads and collar');
    for (const s of sides) {
      for (const d of [-1, 1]) put(15068, red, s * 3, 81, d, d > 0 ? I : back);
      for (const d of [-1, 1]) put(11477, wine, s * 4.5, 81, d, d > 0 ? I : back);
      put('3069b', gold, s, 82, 1.5);
      put('3069b', red, s, 82, -1.5);
    }
    put(3020, black, 0, 82, 0);
    put(3001, black, 0, 85, 0);
    stage('Press the chest plate onto both rows of studs');
    // Ten plates between the SNOT courses equal four studs.
    panel(3036, red, 0, 26.2, 2.4);
    const badge = ['W..W.WWW', 'W.W..W..', 'WW...W..', 'W.W..W..', 'W..W.WWW', '..YYYY..'];
    for (const [row, str] of badge.entries()) {
      if (row === 0) stage('Tile the KC monogram');
      if (row === 3) stage('Finish the monogram and gold trim');
      for (let i = 0; i < 8; ) {
        let run = 1;
        while (run < 4 && str[i + run] === str[i]) run++;
        panel(
          ['', '3070b', '3069b', '63864', '2431'][run],
          { W: white, Y: gold, '.': red }[str[i]],
          i + run / 2 - 4,
          28.7 - row,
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
      const hip = joint(tag + 'Hip', name + ' hip', null, s, 50, -22, 56, -1);
      const knee = joint(tag + 'Knee', name + ' knee', hip.id, x, 24, 0, 68, 1);
      group = knee;
      sections[stages.length] = name + ' leg';
      stage(name + ' cleat • stack the sole and toe');
      soles.push(bricks.length);
      put(3032, black, x, 1, 1, side);
      put(3032, white, x, 2, 1, side);
      put(3031, red, x, 3, 0);
      for (const i of [-1, 1]) put(15068, red, x + i, 2, 3);
      put(3001, red, x, 6, -1);
      put(3020, black, x, 4, 1);
      for (const offset of [-1, 1]) {
        put(11211, black, x + offset, 7, 1.5);
        put(3004, black, x + offset, 7, 0.5);
        panel('2412b', white, x + offset, 2.3, 2.4);
      }
      stage(name + ' sock and shin guard');
      put(3020, red, x, 7, -1);
      for (const i of [-1, 1]) put('3069b', white, x + i, 8, 1.5);
      put(3002, white, x - 0.5 * s, 10, 0);
      put(3021, red, x - 0.5 * s, 11, 0);
      put(3021, gold, x - 0.5 * s, 12, 0);
      put(3002, red, x - 0.5 * s, 15, 0);
      put(3002, white, x - 0.5 * s, 18, 0);
      put(3021, white, x - 0.5 * s, 19, 0);
      stage(name + ' inner knee cheek');
      put(3022, grey, x - s, 20, 0);
      put(3022, black, x - s, 21, 0);
      put(3700, grey, x - 0.5 * s, 24, 0, side);
      put(3004, black, x - 1.5 * s, 24, 0, side);
      put('3068b', black, x - s, 25, 0);
      group = hip;
      stage(name + ' knee • insert the friction pin');
      tips[stages.length - 1] =
        'Push the pin halfway into the exposed hole from the outside. Leave one stud of pin showing.';
      pin(x, 24);
      stage(name + ' outer knee cheek');
      tips[stages.length - 1] =
        'Build the outer half separately. Press its hole onto the exposed pin. Check that the knee turns.';
      put(3022, black, x + s, 21, 0);
      put(3700, grey, x + 0.5 * s, 24, 0, side);
      put(3004, red, x + 1.5 * s, 24, 0, side);
      put(3003, white, x + s, 27, 0);
      put(3022, white, x + s, 28, 0);
      stage(name + ' thigh • wrap the racing stripe');
      put(3031, white, x, 29, 0);
      for (const h of [32, 35, 38, 41]) {
        put(3001, white, x - s, h, 0, side);
        put(3010, white, x + 0.5 * s, h, 0, side);
        put(3010, red, x + 1.5 * s, h, 0, side);
      }
      put(3031, white, x, 42, 0);
      stage(name + ' hip • fit the top pin');
      put(3001, white, x, 45, 0);
      put(3020, white, x, 46, 0);
      put(3020, grey, x, 47, 0);
      put(3700, black, s * 1.5, 50, 0, side);
      put(3002, white, 3.5 * s, 50, 0);
      put(87079, white, x, 51, 0);
      group = null;
      pin(s, 50);
    }

    for (const s of sides) {
      const name = s === 1 ? 'Left' : 'Right',
        tag = name.toLowerCase(),
        x = 7 * s;
      const shoulder = joint(tag + 'Shoulder', name + ' shoulder', null, s * 5, 80, -60, 120, -1);
      const elbow = joint(tag + 'Elbow', name + ' elbow', shoulder.id, x, 61, 0, 82, -1);
      group = shoulder;
      sections[stages.length] = name + ' arm';
      stage(name + ' upper arm • elbow hinge');
      put(3022, black, x - s, 58, 0);
      put(3700, grey, x - 0.5 * s, 61, 0, side);
      put(3004, black, x - 1.5 * s, 61, 0, side);
      put(3003, black, x - s, 64, 0);
      put(3022, red, x - s, 65, 0);
      put(3020, red, x, 66, 0);
      put(3001, red, x, 69, 0);
      stage(name + ' sleeve • sandwich the gold stripe');
      for (const [y, c] of [
        [70, white],
        [71, gold],
        [72, white],
        [73, red],
        [74, red],
      ])
        put(3031, c, x, y, 0);
      for (const z of [-1, 1]) put(3001, red, x, 77, z);
      stage(name + ' shoulder • fit the bearing and white badge');
      put(3701, red, x - 1.5 * s, 80, 0, side);
      put(3001, red, x, 80, 0, side);
      put(30414, red, x + 1.5 * s, 80, 0, s > 0 ? side : left);
      const emblem = s > 0 ? [0, 1, 0, 0, 0, 1, 1, 0, 0] : [0, -1, 0, 0, 0, -1, 1, 0, 0];
      add(4150, white, s * 9.4, 31, 0, emblem);
      put(3031, red, x, 81, 0);
      for (const dx of [-1, 1]) for (const dz of [-1, 1]) put(15068, red, x + dx, 81, dz, dz > 0 ? I : back);
      group = null;
      pin(s * 5, 80);
      stage(name + ' elbow • insert the friction pin');
      tips[stages.length - 1] =
        'Push the pin halfway into the exposed lower hole from the outside of the sleeve.';
      group = shoulder;
      pin(x, 61);
      group = elbow;
      stage(name + ' glove and wrist tape');
      put(3021, black, x + 0.5 * s, 41, 0);
      put(3003, white, x, 44, 0);
      put(s < 0 ? 11211 : 3004, white, x + 1.5 * s, 44, 0, s < 0 ? left : side);
      put(3020, white, x, 45, 0);
      put(3004, white, x - 1.5 * s, 48, 0, side);
      put('3069b', white, x - 1.5 * s, 49, 0, side);
      put(3021, red, x + 0.5 * s, 46, 0);
      put(3021, white, x + 0.5 * s, 47, 0);
      stage(name + ' forearm • join to the sleeve');
      tips[stages.length - 1] =
        'Build up from the glove. Slide the outer elbow hole over the pin on the upper arm.';
      put(3003, black, x, 50, 0);
      put(3004, black, x + 1.5 * s, 50, 0, side);
      put(3002, black, x + 0.5 * s, 53, 0);
      put(3021, black, x + 0.5 * s, 54, 0);
      put(3022, grey, x + s, 55, 0);
      put(3022, grey, x + s, 56, 0);
      put(3022, black, x + s, 57, 0);
      put(3022, black, x + s, 58, 0);
      put(3700, grey, x + 0.5 * s, 61, 0, side);
      put(3004, black, x + 1.5 * s, 61, 0, side);
      put('3068b', black, x + s, 62, 0);
      group = shoulder;
      if (s === -1) {
        group = elbow;
        stage('Attach the laced football to the glove');
        // The football mounts to the side studs of the right glove.
        // Its plate spans two horizontal studs. The white grille forms the laces.
        const out = [0, -1, 0, 1, 0, 0, 0, 0, 1];
        add(3795, 'BROWN', -9.4, 17.6, 0, out);
        add(3003, 'BROWN', -10.6, 17.6, 0, out);
        for (const dy of [-2, 2])
          add(
            15068,
            'BROWN',
            -9.4,
            17.6 + dy,
            0,
            dy > 0 ? [0, -1, 0, 0, 0, 1, -1, 0, 0] : [0, -1, 0, 0, 0, -1, 1, 0, 0],
          );
        add(4032, 'BROWN', -11, 17.6, 0, out);
        add('2412b', white, -11.4, 17.6, 0.5, out);
        add('3069b', 'BROWN', -11.4, 17.6, -0.5, out);
      }
      group = null;
    }
    sections[stages.length] = 'Helmet';
    stage('Start the helmet with the dark red plate');
    const headStart = bricks.length;
    put(3036, wine, 0, 86, 0);
    stage('Build the chin guard and helmet rim');
    put(3034, white, 0, 87, 3);
    put(3034, red, 0, 87, 1);
    put(3034, red, 0, 87, -1);
    for (const s of sides) put(3710, red, s * 2, 87, -2.5);

    stage('Fit the face mask and chin bar');
    put(2486, white, 0, 93, 3.5);
    for (const s of sides) put(3005, red, s * 3.5, 90, 2.5);
    put(3009, black, 0, 90, 2.5);
    for (const z of [-2, 0]) put(3007, red, 0, 90, z);
    for (const s of sides) put(3010, black, s * 2, 90, 1.5);
    put(3666, red, 0, 91, 2.5);
    for (const s of sides) put(3024, red, s * 3.5, 91, 2.5);
    put(3035, red, 0, 91, -1);
    for (const s of sides) put(3710, red, s * 2, 91, 1.5);
    for (const x of [-2.5, 2.5]) put('98138', grey, x, 94, 3.5);

    stage('Recess the visor between the ear guards');
    for (const y of [94, 97]) {
      put(3007, red, 0, y, -2);
      put(3007, black, 0, y, 0);
      for (const s of sides) {
        put(y === 94 ? 11211 : 3004, red, 3.5 * s, y, 2, s > 0 ? side : left);
        if (y === 94)
          add(
            4150,
            white,
            4.4 * s,
            37.6,
            2,
            s > 0 ? [0, 1, 0, 0, 0, 1, 1, 0, 0] : [0, -1, 0, 0, 0, -1, 1, 0, 0],
          );
      }
      if (y === 97) put(4176, 'TRANS_BLUE', 0, 97, 1.5);
    }
    put(3036, red, 0, 98, 0);
    stage('Bridge the visor with a red brow');
    for (const z of [-2, 0, 2]) put(2456, red, 0, 101, z);
    for (const s of sides) for (const z of [-1.5, 1.5]) put(50950, red, 3.5 * s, 101, z, z > 0 ? I : back);
    put(3958, red, 0, 102, 0);
    stage('Curve the shell and add the center stripe');
    for (const x of [-2, 0, 2]) {
      put(15068, red, x, 102, -2, back);
      put(15068, red, x, 102, 2);
    }
    for (const s of sides) {
      put(15068, red, 2 * s, 102, 0, s > 0 ? side : left);
      put('3069b', white, 0.5 * s, 103, 0, side);
    }
    const poses = {
      Run: {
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
        rightShoulder: 115,
        rightElbow: 48,
        leftShoulder: 100,
        leftElbow: 55,
        rightHip: 8,
        rightKnee: 10,
      },
    };
    const motion = {
      controls,
      poses,
      soles,
      lift: 0,
      fingerprint: window.StudForgeArticulation.fingerprint(bricks),
    };
    return {
      ...template,
      kind: 'mechanism',
      description:
        'A Chiefs-inspired football figure with a removable helmet, hinged limbs and a football. Drag the joints or try a pose. Physical stability and part colors still need a test build.',
      difficulty: 'Advanced',
      estTime: '90 mins',
      dims: { w: 21, d: 7, h: 35 },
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
            ? 'Press the helmet onto the black 2 × 4 neck. The face mask should point toward the KC panel.'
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
  window.StudForgeGridiron = { template, build, matches, guide };
})();
