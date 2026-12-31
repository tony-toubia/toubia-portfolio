import {draftParts} from './concepts';
import library from '../../../public/studforge/data/engineering.json';

// Original parametric assemblies. Coordinates describe a lower-left footprint,
// in studs horizontally and plate layers vertically. No imported placement
// data or executable code is included in a design request.
type Op = Record<string,unknown>;
type Base = { w:number; d:number; color:string };
type Recipe = { use:string; size:number[]; support:string; build:(c:string,t:string)=>Op[] };
const box=(color:string,x0:number,x1:number,z0:number,z1:number,y0:number,y1:number)=>({op:'box',color,x0,x1,z0,z1,y0,y1});
const part=(id:string,color:string,x:number,z:number,y:number,rotY=0)=>({op:'part',id,color,x,z,y,rotY});
const end=(color:string,x:number,z:number,h:number)=>box(color,x,x,z,z,0,h-1);
const slab=(color:string,w:number,d:number,y:number)=>({op:'slab',color,x0:0,x1:w-1,z0:0,z1:d-1,y});
const commonRecipes:Record<string,Recipe>={
  archway:{use:'Castle, window or bridge opening',size:[6,1,12],support:'Both ends on studs. Keep central four studs clear below plate 9.',
    build:(c,t)=>[end(c,0,0,9),end(c,5,0,9),part('3455',t,0,0,9,1)]},
  arcade:{use:'Masonry gallery or paired shop windows',size:[8,1,9],support:'Studs below columns 0,3,4,7. Tie across the two crowns.',
    build:(c,t)=>[...[0,3,4,7].map(x=>end(c,x,0,6)),part('3659',t,0,0,6,1),part('3659',t,4,0,6,1)]},
  canopy:{use:'Timber lookout, open cabin or raised floor',size:[6,4,11],support:'Four corner posts under cross-bonded deck. Nine plates clear inside.',
    build:(c,t)=>[end(c,0,0,9),end(c,0,3,9),end(c,5,0,9),end(c,5,3,9),slab(t,6,4,9)]},
  ridge:{use:'Opposed slopes for roof, spine or crest',size:[4,2,3],support:'Full 4 by 2 seat. Keep slope faces clear.',
    build:(c,t)=>[part('3039',c,0,0,0,3),part('3039',t,2,0,0,1)]},
  muzzle:{use:'Creature jaw with paired nostrils',size:[4,4,5],support:'Seat rear two rows on head. Front faces +Z. Leave nostrils visible.',
    build:(c,t)=>[slab(c,4,4,0),box(c,0,3,0,1,2,4),part('15068',t,1,2,2),part('54200',c,0,3,2),part('54200',c,3,3,2)]},
  pinion:{use:'Stepped feather or small wing with a leading rib',size:[4,4,4],support:'Connect root along X=0. Outer two studs are a cantilever to check.',
    build:(c,t)=>[box(c,0,1,0,3,0,0),box(c,2,3,0,2,0,0),box(t,0,3,0,1,1,1),part('11477',c,0,0,2,1),part('11477',c,2,0,2,1)]},
  chassis:{use:'Vehicle chassis or raised display with hollow middle',size:[6,8,7],support:'Cross-bonded floors tie both rails. Leave space outside rails for wheels.',
    build:(c,t)=>[slab(c,6,8,0),box(t,0,0,0,7,2,4),box(t,5,5,0,7,2,4),slab(c,6,8,5)]},
  stair:{use:'Four ascending steps',size:[2,4,8],support:'Support all rows. Low end at +Z, high landing at Z=0.',
    build:(c,t)=>[0,1,2,3].map(z=>box(z%2?c:t,0,1,z,z,0,7-2*z))},
};
const generalPatterns=Object.keys(commonRecipes);

// Original, vertical-stud approximations of two different load paths.
// See the athlete entry in docs/studforge-reference-books.json. The local
// sketch engine cannot draw a tilted Technic beam or insert sideways pins.
// At rotY=0 both interfaces end with a 6 × 2 hip slab, x=0..5, z=1..2.
const hipBridge=(color:string)=>({...slab(color,6,2,14),z0:1,z1:2});
const stancePatterns:Record<string,Recipe>={
  plantedStance:{
    use:'Two planted boots, separate legs and a bonded hip bridge',size:[6,4,16],
    support:'Seat both boots on a bonded deck. Keep the center gap open. Torso starts at y+16 over z=1..2.',
    build:(c,t)=>[
      ...[0,4].map(x=>box(t,x,x+1,0,3,0,1)),
      ...[0,4].map(x=>box(c,x,x+1,1,2,2,13)),
      hipBridge(t),
    ],
  },
  runningStance:{
    use:'One planted boot, offset knee and raised trailing leg',size:[6,6,16],
    support:'Bond the full boot at x=0..1,z=2..5 to a broad deck. Fit the raised leg under the hip bridge. Torso starts at y+16 over z=1..2. Check balance.',
    build:(c,t)=>[
      box(t,0,1,2,5,0,1),box(c,0,1,2,3,2,7),box(c,0,1,1,3,8,13),
      hipBridge(t),
      box(c,4,5,1,2,8,13),box(t,4,5,0,2,6,7),
    ],
  },
};
const recipes:Record<string,Recipe>={...commonRecipes,...stancePatterns};
export const patternNames=Object.keys(recipes);

// Select by subject, not the sport alone. A soccer stadium, a jersey on
// a hanger and a record player should not be offered a leg assembly.
function athlete(prompt:string) {
  if(/\b(?:mosaic|portrait|bust|logo only|head only|helmet only|jersey only|flat logo)\b/i.test(prompt))return false;
  const body=/\b(?:full[- ]body|figure|statue|sculpture|posing|pose|wearing|with (?:a |the )?(?:helmet|jersey)|in (?:a |the )?(?:\w+ )?jersey)\b/i;
  const action=/\b(?:running|sprinting|dribbling|kicking|scoring|throwing|catching|striding|touchdown|celebrating|mid[- ]stride)\b/i;
  if(/\b(?:logo|helmet|jersey|head)\b/i.test(prompt)&&!body.test(prompt)&&!action.test(prompt))return false;
  const role=/\b(?:athletes?|footballers?|quarterbacks?|running backs?|wide receivers?|tight ends?|goalkeepers?|goalies?|sprinters?|marathon runners?|sports? figures?)\b/i;
  const sport=/\b(?:soccer|football|basketball|hockey|tennis|rugby|baseball|volleyball)\b/i;
  const subject=/\b(?:figures?|statues?|sculptures?|players?|runners?|mascots?|full[- ]body)\b/i;
  // A named player can be the whole brief. Ignore merchandise and venues.
  const named=/\b(?:messi|mahomes|kelce|kenneth walker(?: iii)?)\b/i;
  if(named.test(prompt) && !/\b(?:stadium|arena|locker room|field|shoes?|cleats?|trophy|card|poster)\b/i.test(prompt))return true;
  return role.test(prompt) || (subject.test(prompt)&&(sport.test(prompt)||action.test(prompt)));
}
export function patternsFor(prompt:string) {
  return athlete(prompt)?patternNames:generalPatterns;
}

function describePatterns(ids:string[]) {
  return JSON.stringify(ids.map(id=>{
    const {use,size,support}=recipes[id];
    return {id,use,size,support};
  }));
}

export function athleteNotes(prompt:string,stage:'plan'|'review'|'build') {
  if(!athlete(prompt))return [];
  const shared='For a full-body sports figure, trace a continuous connection from the planted foot through the knee and hips into the torso. Keep any raised leg clear of turf and the arms clear of the head and any backdrop. A ball or scenic panel needs its own attachment. Never claim working joints or physical stability from a sketch.';
  if(stage==='review')return [shared,'Compare the planted foot and hip positions in all three views. Flag a floating foot without a hip connection, a filled stride gap, or a backdrop intersecting the athlete. Preserve mating studs when replacing a section. Stance sizes use studs for width and depth, plates for height. Coordinates refer to rotY 0.',describePatterns(Object.keys(stancePatterns))];
  if(stage==='build')return [shared,'Preserve the stance and exposed joins. Finish the shin, contrasting sock, jersey and sleeve edges around the supporting core. Keep the face readable and add display trim last.'];
  return [shared,'Choose the stance before detailing. For an upright athlete stack over the planted feet. For a stride offset overlapping courses toward the hip and hang the bent trailing leg from a bonded hip bridge. Use a broad bonded deck. Plan the torso, arms, head and scenery separately. Use only vertical stud connections in sketches.'];
}
export function patternNotes(prompt:string) {
  const themes=[[/castle|wall|fort|knight/i,'castle'],[/tower/i,'tower'],[/dragon|wyvern/i,'dragon'],
    [/bird|hawk|eagle/i,'bird'],[/car|truck|vehicle/i,'car'],[/bridge/i,'bridge'],[/house|museum|chapel|shop|building/i,'house']] as const;
  const rows=themes.filter(([rx])=>rx.test(prompt)).map(([,id])=>library.subjects[id]).filter(r=>r.withContacts>=3);
  const examples=(rows.length?rows:[library.totals]).slice(0,3).map(r=>({
    models:r.withContacts, ties:r.topBridges.slice(0,3), joints:r.topJoints.slice(0,2)
  }));
  return [
    'Plan 2–6 named assemblies before sketching. For each provide its piece budget, attachment, clearance and number of consecutive sketch operations. Counts must partition the ops in order. Budgets are targets, never add filler. Start with the load path, then silhouette, interior and accents. Carry every requested subject through to visible geometry.',
    'Use pattern ops when appropriate. Each pattern counts once in the plan. It expands to 2–6 operations. Keep expanded count at most 48. Reserve all its space. Sizes are width, depth, height in plates. rotY 1 swaps width/depth. Only use a pattern when support and empty space permit it.',
    describePatterns(patternsFor(prompt)),
    'Observed support examples from the local kit library. Each different letter is a different support. Dots indicate unknown contact. Frequencies are examples, never load ratings. '+JSON.stringify(examples),
  ].join('\n');
}
export function expand(ops:Op[],base:Base,colors:string[],allowed=patternNames) {
  const result:Op[]=[];
  for(const op of ops){
    if(op.op!=='pattern'){result.push(op);continue;}
    const {id,x,z,y,color,trim,rotY}=op;
    if(typeof id!=='string'||!allowed.includes(id)||!Object.hasOwn(recipes,id)||typeof color!=='string'||typeof trim!=='string'||
        !colors.includes(color)||!colors.includes(trim)||![x,z,y,rotY].every(Number.isInteger))return null;
    const {size:[w,d,h],build}=recipes[id],q=Number(rotY);
    if(q<0||q>3||Number(x)<0||Number(z)<0||Number(y)<1||Number(x)+(q%2?d:w)>base.w||
       Number(z)+(q%2?w:d)>base.d||Number(y)+h-1>48)return null;
    const point=(a:number,b:number)=>{
      const [u,v]=[[a,b],[b,w-1-a],[w-1-a,d-1-b],[d-1-b,a]][q];
      return [Number(x)+u,Number(z)+v];
    };
    for(const item of build(color,trim)){
      if(item.op==='part'){
        const [,sw,sd]=draftParts[String(item.id)],odd=Number(item.rotY)%2;
        const width=odd?sd:sw,depth=odd?sw:sd;
        const [a,b]=point(Number(item.x),Number(item.z));
        const [u,v]=point(Number(item.x)+width-1,Number(item.z)+depth-1);
        result.push({...item,x:Math.min(a,u),z:Math.min(b,v),y:Number(y)+Number(item.y),rotY:(Number(item.rotY)+q)%4});
      }else{
        const [a,b]=point(Number(item.x0),Number(item.z0)),[u,v]=point(Number(item.x1),Number(item.z1));
        const height=item.op==='slab'?{y:Number(y)+Number(item.y)}:{y0:Number(y)+Number(item.y0),y1:Number(y)+Number(item.y1)};
        result.push({...item,x0:Math.min(a,u),x1:Math.max(a,u),z0:Math.min(b,v),z1:Math.max(b,v),...height});
      }
    }
    if(result.length>48)return null;
  }
  return result.length<=48?result:null;
}
export type Section={name:string;attachment:string;clearance:string;budget:number;count:number};
const clean=(s:unknown)=>typeof s==='string'?s.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,90):'';
export function compileSections(raw:unknown,ops:Op[],base:Base,colors:string[],allowed=patternNames) {
  if(!Array.isArray(raw)||raw.length<2||raw.length>6)return null;
  const sections:Section[]=[],flat:Op[]=[];
  let start=0;
  for(const item of raw){
    if(!item || !Number.isInteger(item.count)||item.count<1||start+item.count>ops.length||
        !Number.isInteger(item.budget)||item.budget<1||item.budget>5000)return null;
    const group=expand(ops.slice(start,start+item.count),base,colors,allowed);
    const name=clean(item.name),attachment=clean(item.attachment),clearance=clean(item.clearance);
    if(!group||!name||!attachment||!clearance)return null;
    sections.push({name,attachment,clearance,budget:item.budget,count:group.length});
    start+=item.count;flat.push(...group);
  }
  if(start!==ops.length||flat.length>48)return null;
  return {sections,ops:flat};
}
