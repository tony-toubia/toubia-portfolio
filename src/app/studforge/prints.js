// Illustrative assemblies in stud units. The orange socket and the helmet
// connector share the stud pitch of the blue 2 × 4 in the rest of the story.
import * as T from '../../../public/studforge/vendor/three.module.js';
import { red, white, yellow } from './models.js';

const pi = Math.PI,
  front = [pi / 2, 0, 0],
  side = [0, 0, pi / 2];
const graphite = 0x222830,
  ink = 0x0c1118,
  silver = 0xc4cbd4,
  orange = 0xff6a10;
const sides = [-1, 1];

// Low-relief arrowhead and interlocking letters on the curved ear panel.
function plaque(points) {
  const outline = new T.Shape(points.map(([x,y]) => new T.Vector2(x,y)));
  return new T.ExtrudeGeometry(outline,{depth:.035,bevelEnabled:false});
}
function emblem(){
  return plaque([[-1.15,0],[-.55,.29],[-.48,.26],[-.24,.42],[.08,.49],[.17,.46],[.6,.63],
    [.95,.67],[.86,.42],[.93,.32],[.78,.14],[.93,0],[.78,-.14],[.93,-.32],[.86,-.42],
    [.95,-.67],[.6,-.63],[.17,-.46],[.08,-.49],[-.24,-.42],[-.48,-.26],[-.55,-.29]]);
}
function lettering(){
  const k=[[-.51,.24],[-.2,.24],[-.2,.18],[-.29,.18],[-.29,.03],[-.04,.18],[-.11,.18],[-.11,.24],[.19,.24],
    [.19,.18],[.11,.18],[-.14,.025],[.13,-.16],[.2,-.16],[.2,-.22],[-.14,-.22],[-.14,-.16],[-.06,-.16],
    [-.26,-.045],[-.29,-.065],[-.29,-.16],[-.2,-.16],[-.2,-.22],[-.51,-.22],[-.51,-.16],[-.43,-.16],[-.43,.18],[-.51,.18]];
  const c=new T.Shape();
  c.absellipse(.32,-.068,.34,.24,.55,2*Math.PI-.55,false,0);
  c.absellipse(.32,-.068,.204,.169,2*Math.PI-.5,.5,true,0);c.closePath();
  return new T.ExtrudeGeometry([new T.Shape(k.map(([x,y])=>new T.Vector2(x,y))),c],{depth:.022,bevelEnabled:false});
}

export function printGeometries() {
  // A continuous visor opening, with the shell wrapping lower around the ears.
  const shell = new T.SphereGeometry(0.5, 64, 32, 0, 2 * pi, 0, pi / 2);
  const v = shell.attributes.position;
  for (let i = 0; i < v.count; i++) {
    const z = v.getZ(i),
      y = v.getY(i);
    const drop = 1 - T.MathUtils.smoothstep(z, 0.09, 0.33);
    v.setY(i, y - (1 - 2 * y) * (0.02 + 0.31 * drop));
  }
  shell.computeVertexNormals();
  const rail = (points, radius) =>
    new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), 40, radius, 10, false);
  return {
    shell,
    guard: rail(
      [
        [-2.3, 0, 0.61],
        [-2.2, 0, 2],
        [-1.63, 0, 2.94],
        [0, 0, 3.26],
        [1.63, 0, 2.94],
        [2.2, 0, 2],
        [2.3, 0, 0.61],
      ],
      0.097,
    ),
    badge: emblem(),
    kc: lettering(),
    socket: new T.LatheGeometry(
      [
        [0.32, 0.5],
        [0.44, 0.5],
        [0.45, 0.46],
        [0.45, -0.5],
        [0.32, -0.5],
        [0.32, 0.5],
      ].map(([x, y]) => new T.Vector2(x, y)),
      32,
    ),
  };
}

function assembly() {
  const parts = [];
  function add(shape, x, y, z, w, h, d, c, rot = [0, 0, 0]) {
    parts.push({ shape, x, y, z, w, h, d, c, rot, studs: false });
  }
  const round = (x, y, z, w, h, d, c, rot) => add('ball', x, y, z, w, h, d, c, rot);
  const box = (x, y, z, w, h, d, c, rot) => add('lip', x, y, z, w, h, d, c, rot);
  const disc = (x, y, z, diameter, h, c, rot = front) => add('disc', x, y, z, diameter, h, diameter, c, rot);
  return { parts, add, round, box, disc };
}

export function cameraMount() {
  const { parts, add, box, disc, round } = assembly();
  // Socket plate, three orange fork tabs, two black ears and a thumb screw.
  box(0, 0.95, 0, 2, 0.33, 2, orange);
  for (const x of sides) for (const z of sides) add('socket', x * 0.5, 0.69, z * 0.5, 1, 0.24, 1, orange);
  for (let i = -2; i <= 2; i++) {
    const fixed = i % 2 === 0,
      color = fixed ? orange : graphite;
    box(i * 0.35, fixed ? 1.45 : 2.14, 0, 0.315, 0.9, 1.2, color);
    disc(i * 0.35, 1.79, 0, 1.2, 0.32, color, side);
  }
  disc(0, 1.79, 0, 0.49, 2.5, silver, side);
  disc(-1, 1.79, 0, 0.85, 0.23, graphite, side);
  disc(1.3, 1.79, 0, 1.08, 0.73, ink, side);
  for (let k = 0; k < 12; k++) {
    const a = (k * pi) / 6;
    box(1.32, 1.79 + 0.54 * Math.cos(a), 0.54 * Math.sin(a), 0.67, 0.1, 0.13, graphite, [a, 0, 0]);
  }
  disc(1.67, 1.79, 0, 0.65, 0.08, silver, side);
  disc(1.73, 1.79, 0, 0.35, 0.06, ink, side);
  // HERO13 Black outer envelope, 71.8 × 50.8 × 33.6 mm. Model units are
  // 8 mm studs. Include the lens rim and shutter in the specified envelope.
  const mm = 1/8, w=71.8*mm, h=50.8*mm, d=33.6*mm;
  const y0=2.42, bodyH=h-.19, y=y0+bodyH/2, zFront=1.48;
  const shell=0x23272b;
  const cameraStart=parts.length;
  box(0,y,0,w,bodyH,3,shell);
  box(0,y,1.38,w-.14,bodyH-.16,.3,0x31363c);
  box(0,y,-1.49,w-.42,bodyH-.42,.2,ink);
  box(0,y,-1.585,w-.91,bodyH-.91,.03,0x192836);
  const lensX=2.09,lensY=y+.77;
  box(lensX,lensY,1.78,4.04,4,.68,ink);
  box(lensX,lensY,2.04,3.97,3.9,.34,0x31363b);
  for(const [z,r,c] of [[2.19,3.66,ink],[2.25,3.53,0x59636a],[2.3,3.44,ink],[2.35,3.18,0x1d3046],
    [2.4,2.95,0x0d1728],[2.45,2.37,0x25456c],[2.5,2.12,0x0d203a],[2.55,1.48,0x060e17]])
    disc(lensX,lensY,z,r,.1,c);
  round(1.6,lensY+.74,d-1.63,.76,.28,.05,0x87c6e5,[0,0,.56]);
  round(2.65,lensY-.57,d-1.63,.22,.2,.05,white);
  for(let i=0;i<9;i++)for(let j=0;j<3;j++)disc(1.18+i*.245,y-2.19+j*.21,1.55,.114,.065,ink);
  box(-2.12,y+.15,zFront,3.73,3.86,.28,ink);
  box(-2.12,y+.15,1.634,3.21,3.23,.045,0x369ad4);
  disc(-3.04,y+.96,1.68,.54,.055,0xffd560);
  for(const [x,dy,r,c] of [[-2.69,.01,1.37,0x145585],[-1.67,.35,1.36,white],[-1.67,.12,1.36,0x2d6d9a]])
    box(x,y+dy,1.69+(1-dy)*.06,r,r,.048,c,[0,0,pi/4]);
  box(-2.12,y-.975,1.82,3.2,.96,.06,0x103454);
  box(-3.89,y+2.49,1.55,.45,.14,.08,red);
  disc(-2.39,y0+bodyH,0,1.56,.21,ink,[0,0,0]);
  disc(-2.39,y0+h-.088,0,1.18,.14,0x992225,[0,0,0]);
  disc(-2.39,y0+h-.036,0,.99,.072,graphite,[0,0,0]);
  for(let i=0;i<4;i++)box(-3.56+i*.49,y-2.35,1.55,.44,.32,.058,[0x009ad6,0x1775b7,0x034778,white][i]);
  for(const k of sides){
    box(k*(w/2-.07),y,0,.14,bodyH-1,2.21,graphite);
    box(k*(w/2-.044),y+.6,0,.08,1.6,1.53,ink);
  }
  // Prevent the renderer's tiny construction gaps on the rigid camera.
  for(const part of parts.slice(cameraStart))part.solid=true;
  return parts;
}

export function chiefsHelmet() {
  const { parts, add, box, disc, round } = assembly();
  const scarlet=0xd31225;
  add('shell',0,.62,0,5.06,4.84,4.96,scarlet);
  add('shell',0,.55,0,4.86,4.66,4.76,ink);
  round(0,.7,-.73,4.1,3.8,3.16,ink);
  box(0,.66,2.35,2.72,.34,.28,white);
  for(const k of sides){
    round(k*2.11,-.18,.08,.82,2.94,2.5,scarlet);
    round(k*2.18,1,.08,.78,1.81,2.95,scarlet);
    round(k*1.72,-.49,.14,.66,2.42,2.3,ink);
    disc(k*2.54,-.41,.23,.66,.1,ink,side);
    disc(k*2.59,-.41,.23,.42,.1,graphite,side);
    // The panels face outwards. Letters always read left to right.
    const rot=[0,k*1.49,0];
    const badge=(kind,offset,size,color)=>add(kind,k*offset,1.06,.08,size,size,1,color,rot);
    badge('badge',2.51,1.24,ink);
    badge('badge',2.56,1.12,white);
    badge('kc',2.61,1.18,ink);
    badge('kc',2.64,1.08,scarlet);
    box(k*2.3,-1.55,.7,.22,1.82,.24,white,[.13,0,0]);
    box(k*2.31,-.77,.83,.32,.54,.51,white,[.13,0,0]);
    disc(k*2.5,-.76,.85,.23,.11,silver,side);
    box(k*1.82,-1.81,2.71,.17,1.08,.17,white,[-.12,0,0]);
    box(k*.74,-1.94,3.2,.15,1.2,.15,white,[.08,0,k*.12]);
    box(k*1.87,-1.92,.44,.29,1.45,1.5,graphite,[0,0,-k*.34]);
    for(let i=0;i<3;i++)disc(k*(2.46-i*.06),.14,-.44-i*.23,.14,.14,ink,side);
  }
  for(const y of [-1.17,-2.16])add('guard',0,y,0,1,1,1,white,[.05,0,0]);
  box(0,-2.56,2.94,1.92,.41,.62,white);
  box(0,-2.34,2.84,1.77,.18,.51,graphite);
  box(0,0,-2.44,2,2,.42,scarlet);
  for(const x of sides)for(const y of sides)add('socket',x*.5,y*.5,-2.8,1,.34,1,white,front);
  return parts;
}
