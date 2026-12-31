import { createHmac, timingSafeEqual, createHash } from 'node:crypto';
import sharp from 'sharp';

export type ReferenceSource = { title: string; url: string };
export type Concept = { id: string; name: string; description: string; features: string[]; sections?: import('./design-plan').Section[]; mounts?: Mount[]; sketch: { base: { w: number; d: number; color: string }; ops: Record<string, unknown>[] } };
const trainNames = ['reduction','equal','speedup','idler'] as const;
type Mount = { x:number; y:number; z:number; color:string } & ({kind:'panel'|'flap'}|{kind:'crank';depth:4|6|8}|{kind:'gears';depth:6;train:typeof trainNames[number]});
export function mountRequests(raw:unknown,colors:string[],base:Concept['sketch']['base'],drives=false,gears=false):Mount[] {
  if(!Array.isArray(raw))return [];
  if(raw.some(m=>m?.kind==='gears')){
    if(!drives||!gears||raw.length!==1)return [];
    const {x,y,z,color,depth,train}=raw[0];
    if(![x,y,z].every(Number.isInteger)||depth!==6||!trainNames.includes(train)||!colors.includes(color)||
       x<1||x+6>=base.w||y<6||y>45||z<8||z+4>=base.d)return [];
    return [{kind:'gears',x,y,z,depth,color,train}];
  }
  if(drives && raw.some(m=>m?.kind==='crank')){
    if(raw.length!==1)return [];
    const {x,y,z,color,depth}=raw[0];
    if(![x,y,z].every(Number.isInteger)||![4,6,8].includes(depth)||!colors.includes(color)||
       x<1||x+4>=base.w||y<6||y>45||z<depth+2||z+2>=base.d)return [];
    return [{kind:'crank',x,y,z,depth,color}];
  }
  return raw.slice(0,4).filter((m):m is Mount & {kind:'panel'|'flap'} => !!m && ['panel','flap'].includes(m.kind) &&
    colors.includes(m.color) && [m.x,m.y,m.z].every(Number.isInteger) && m.x>=0 && m.y>=1 && m.z>=0 &&
    m.x+(m.kind==='panel'?2:1)<=base.w && m.z+(m.kind==='panel'?2:4)<=base.d &&
    (m.kind==='panel'?m.y<=46:m.y<=48&&m.y>=3&&m.z>=1))
    .map(({kind,x,y,z,color})=>({kind,x,y,z,color}));
}
export type ConceptSelection = { prompt: string; concept: Concept; sources: ReferenceSource[]; identity: string; referenceStatus: string; imageDigest: string; expires: number };

export const isFlatMosaic = (concept: Concept) => concept.sketch.ops.length > 0 && concept.sketch.ops.every(op => op.op === 'box' && !op.hollow && op.y0 === 1 && op.y1 === 1);

/** Closed objects and required properties for strict Responses API output. */
// Anchor at the lowest X/Z corner of the rotated footprint, in whole studs.
// The concept pass only accepts ordinary stud-mounted parts, never arbitrary
// transforms, links, host inserts, or one half of a hinge.
export const draftParts: Record<string,[string,number,number,number]> = {
  '3659':['arch',1,4,3], '3455':['arch',1,6,3], '3308':['arch',1,8,6],
  '3040':['slope',1,2,3], '3039':['slope',2,2,3], '3037':['slope',4,2,3],
  '54200':['cheese slope',1,1,2], '15068':['curved slope',2,2,2], '11477':['curved slope',1,2,2],
  '3062':['round brick',1,1,3], '3941':['round brick',2,2,3],
  '59900':['cone',1,1,3], '3942':['cone',2,2,6], '553':['dome',2,2,3],
  '4073':['round plate',1,1,1], '98138':['round tile',1,1,1], '2412':['grille tile',1,2,1],
};
export function draftPart(raw:Record<string,unknown>,base:Record<string,unknown>) {
  const {id,x,y,z,rotY,color}=raw;
  if(typeof id!=='string'||!Object.hasOwn(draftParts,id)||typeof color!=='string'||
      ![x,y,z,rotY,base.w,base.d].every(Number.isInteger))return null;
  const [,w,d,h]=draftParts[id];
  const q=Number(rotY);
  if(q<0||q>3||Number(y)<1||Number(y)+h-1>48||Number(x)<0||Number(z)<0||
      Number(x)+(q%2?d:w)>Number(base.w)||Number(z)+(q%2?w:d)>Number(base.d))return null;
  return {op:'part',id,color,x,y,z,rotY};
}

export function conceptSchema(colors: string[], shaped = false, shells = false, mounts = false, drives = false, gears = false, pieces = false, patterns:string[] = []) {
  const object = <T extends Record<string,unknown>>(properties:T) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
  const string = { type: 'string' }, coord = { type: 'integer', description: 'Integer grid coordinate; x/z within base, y 1–48 plates.' }, color = { type: 'string', enum: [...new Set(colors)] };
  const base = object({ w: { type: 'integer', description: '6–32 studs wide' }, d: { type: 'integer', description: '6–32 studs deep' }, color });
  const rect = { x0: coord, x1: coord, z0: coord, z1: coord, color };
  const form = (kind: string) => object({
    op: { type: 'string', const: kind }, ...rect, y0: coord, y1: coord,
    ...(shells && kind !== 'taper' ? { hollow: { type: 'boolean', description: 'True for perimeter walls only. No lid, floor or fill.' } } : {}),
  });
  const floor = (kind: string) => object({ op: { type: 'string', const: kind }, ...rect, y: coord });
  const trim=object({kind:{type:'string',enum:['panel','flap']},x:coord,z:coord,y:coord,color});
  const drive=object({kind:{type:'string',const:'crank'},x:coord,z:coord,y:coord,color,depth:{type:'integer',enum:[4,6,8]}});
  const train=object({kind:{type:'string',const:'gears'},x:coord,z:coord,y:coord,color,depth:{type:'integer',enum:[6]},train:{type:'string',enum:trainNames}});
  const forms: Record<string,unknown>[] = [form('box'), floor('slab')];
  if (shaped) forms.push(form('oval'), form('taper'));
  if (shells) forms.push(floor('ovaldeck'));
  if (pieces) forms.push(object({op:{type:'string',const:'part'},id:{type:'string',enum:Object.keys(draftParts)},
    color,x:coord,y:coord,z:coord,rotY:{type:'integer',enum:[0,1,2,3]}}));
  if(patterns.length) forms.push(object({op:{type:'string',const:'pattern'},id:{type:'string',enum:patterns},
    color,trim:color,x:coord,y:coord,z:coord,rotY:{type:'integer',enum:[0,1,2,3]}}));
  return object({
    identity: string, requiresReference: { type: 'boolean' }, referenceStatus: { type: 'string', enum: ['image', 'sources', 'imagined', 'unresolved'] }, message: string,
    sources: { type: 'array', items: object({ title: string, url: string }) },
    concepts: { type: 'array', description: 'Return 1–3 recognizable options, or empty only for an unresolved reference.', items: object({
      id: string, name: string, description: string, features: { type: 'array', items: string, description: '3–5 visible distinguishing features' },
      ...(patterns.length ? {sections:{type:"array",items:object({name:string,attachment:string,clearance:string,budget:{type:"integer"},count:{type:"integer"}})}} : {}),
      ...(mounts ? {mounts:{type:'array',description:drives?'One drive alone or up to four trim details. Empty when unused.':'Zero to four optional connections on the front of the model.',
        items:drives?{anyOf:gears?[trim,drive,train]:[trim,drive]}:trim}} : {}),
      sketch: object({ base, ops: { type: 'array', description: '12–32 operations, never more than 32. Preserve room for details within the final 60-operation limit.', items: { anyOf: forms } } }),
    }) },
  });
}

// This is the school identified by the user, not the similarly named schools in other states.
// Both assets are linked by the school's official homepage, checked 13 October 2026.
export function schoolReference(prompt: string) {
  if (!(/\bhighlands?\b/i.test(prompt) && /\b(hawks?|mascot|elementary)\b/i.test(prompt) &&
        (/\b(fairway|kansas|ks|shawnee|smsd)\b/i.test(prompt) ||
         /\bhighlands? (?:elementary (?:school )?)?(?:hawks?|mascot)(?: (?:school|mascot|collage|logo|plaque|mosaic|crest|emblem|portrait|brick art))*[.!? ]*$/i.test(prompt)))) return null;
  return {
    identity: 'Highlands Hawks — Highlands Elementary, Shawnee Mission School District, Kansas',
    image: 'https://resources.finalsite.net/images/v1528228146/smsdorg/yvxlmn6p4ngmplcxqr2o/logo-highlands-elementary.svg',
    sources: [
      { title: 'Highlands Elementary — official school website', url: 'https://highlands.smsd.org/' },
      { title: 'Highlands Hawks — principal’s welcome', url: 'https://highlands.smsd.org/about/principalmission' },
    ],
  };
}

let officialLogo: { at: number; image: NonNullable<ReturnType<typeof imageInput>> } | null = null;
/** Convert the genuine vector logo for vision input; never fetch an arbitrary client URL. */
export async function schoolReferenceImage(prompt: string): Promise<NonNullable<ReturnType<typeof imageInput>> | null> {
  const reference = schoolReference(prompt);
  if (!reference) return null;
  if (officialLogo && Date.now() - officialLogo.at < 3600000) return officialLogo.image;
  try {
    const response = await fetch(reference.image, { redirect: 'error', signal: AbortSignal.timeout(6000) });
    if (!response.ok) return null;
    const svg = Buffer.from(await response.arrayBuffer());
    if (svg.length > 150000) return null;
    // The school's 226 × 49.8 lockup includes a much larger wordmark.
    // The square before the transparent gap contains the complete mascot.
    const imageSource = sharp(svg, { density: 1152 });
    const { width, height } = await imageSource.metadata();
    if (!width || !height || Math.abs(width / height - 226 / 49.8) > .05) return null;
    const png = await imageSource.extract({ left: 0, top: 0, width: height, height })
      .resize(720, 720).png().toBuffer();
    const image = { type: 'base64' as const, media_type: 'image/png' as const, data: png.toString('base64') };
    officialLogo = { at: Date.now(), image };
    return image;
  } catch { return null; }
}

export function safeSource(raw: unknown): ReferenceSource | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.url !== 'string' || r.url.length > 1600) return null;
  try {
    const url = new URL(r.url);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return { url: url.href, title: typeof r.title === 'string' ? r.title.slice(0, 160) : url.hostname };
  } catch { return null; }
}

export function imageInput(raw: unknown): { type: 'base64'; media_type: 'image/png' | 'image/jpeg' | 'image/webp'; data: string } | null {
  if (typeof raw !== 'string' || raw.length > 1100000) return null;
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(raw);
  if (!match || match[2].length < 16) return null;
  return { type: 'base64', media_type: match[1] as 'image/png' | 'image/jpeg' | 'image/webp', data: match[2] };
}

export const digestImage = (image: unknown) => createHash('sha256').update(typeof image === 'string' ? image : '').digest('hex');

/** Signed selections bind the approved diagram and its actual search sources to this prompt. */
export function signSelection(selection: Omit<ConceptSelection, 'expires'>, secret: string): string {
  const payload = Buffer.from(JSON.stringify({ ...selection, expires: Date.now() + 60 * 60 * 1000 })).toString('base64url');
  return payload + '.' + createHmac('sha256', secret).update(payload).digest('base64url');
}

export function readSelection(raw: unknown, prompt: string, image: unknown, secret: string): ConceptSelection | null {
  if (typeof raw !== 'string' || raw.length > 48000) return null;
  const [payload, signature, extra] = raw.split('.');
  if (!payload || !signature || extra) return null;
  const expected = createHmac('sha256', secret).update(payload).digest();
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, 'base64url').toString()) as ConceptSelection;
    if (s.prompt !== prompt || s.expires < Date.now() || !s.concept?.sketch || s.imageDigest !== digestImage(image)) return null;
    return s;
  } catch { return null; }
}

/** Preserve the approved proportions and pose by starting with its exact structural operations. */
export function followsSelection(bp: Concept['sketch'], concept: Concept): boolean {
  const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, canonical(child)]));
    return value;
  };
  const same = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
  if (!same(bp.base, concept.sketch.base)) return false;
  if (!concept.sketch.ops.every((op, i) => same(op, bp.ops[i]))) return false;
  const cells = (op: Record<string, unknown>) => {
    if (!['box','slab','ovaldeck','oval','taper'].includes(String(op.op))) return [];
    const deck = op.op === 'slab' || op.op === 'ovaldeck';
    const y0 = Number(deck ? op.y : op.y0), y1 = Number(deck ? Number(op.y) + 1 : op.y1);
    const result: string[] = [];
    const x0=Number(op.x0), x1=Number(op.x1), z0=Number(op.z0), z1=Number(op.z1);
    for (let x=x0;x<=x1;x++) for (let z=z0;z<=z1;z++) for (let y=y0;y<=y1;y++) {
      const u=(2*x-x0-x1)/(x1-x0+1), v=(2*z-z0-z1)/(z1-z0+1);
      // Match StudForgeShape.cells so even a completely hidden addition
      // inside the approved walls counts against the added volume budget.
      if (op.op==='oval' || op.op==='ovaldeck') {
        if (u*u+v*v>1) continue;
        const a=(Math.abs(2*x-x0-x1)+2)/(x1-x0+1), b=(Math.abs(2*z-z0-z1)+2)/(z1-z0+1);
        if (op.hollow && a*a+b*b<=1) continue;
      } else if (op.hollow && x>x0 && x<x1 && z>z0 && z<z1) continue;
      if (op.op==='taper' && Math.max(Math.abs(u),Math.abs(v))>1-.65*(y-y0)/Math.max(1,y1-y0)) continue;
      result.push(`${x},${y},${z}`);
    }
    return result;
  };
  const structure = new Map<string, unknown>();
  for (const op of concept.sketch.ops) for (const cell of cells(op)) structure.set(cell, op.color);
  // A flat artwork's identity lives in its top colors. Raised details must not cover
  // approved letters/eyes even when their volume fits the general detail allowance.
  const mosaic = isFlatMosaic(concept);
  if (mosaic) {
    const top = new Map<string, { y: number; color: unknown }>();
    for (let x = 0; x < bp.base.w; x++) for (let z = 0; z < bp.base.d; z++) top.set(`${x},${z}`, { y: 0, color: bp.base.color });
    const paintTop = (op: Record<string, unknown>) => {
      const y = Number(op.op === 'slab' ? Number(op.y) + 1 : op.y1);
      for (let x = Number(op.x0); x <= Number(op.x1); x++) for (let z = Number(op.z0); z <= Number(op.z1); z++) {
        const key = `${x},${z}`, old = top.get(key);
        if (!old || y >= old.y) top.set(key, { y, color: op.color });
      }
    };
    concept.sketch.ops.forEach(paintTop);
    const approved = new Map([...top].map(([key, value]) => [key, value.color]));
    for (const op of bp.ops.slice(concept.sketch.ops.length)) {
      if (op.hollow || (op.op !== 'box' && op.op !== 'slab')) return false; // unknown part footprints could obscure the artwork
      paintTop(op);
    }
    if ([...approved].some(([key, color]) => top.get(key)?.color !== color)) return false;
  }
  const changed = new Set<string>();
  let added = 0;
  for (const op of bp.ops.slice(concept.sketch.ops.length)) {
    // Box/slab details may add eyes and markings; they may not repaint the shirt/body wholesale
    // or grow a new giant silhouette around the approved one.
    const fill = cells(op);
    for (const cell of fill) {
      if (structure.has(cell)) { if (structure.get(cell) !== op.color) changed.add(cell); }
      else added++;
    }
    if (op.op === 'roof') return false; // a new bulk roof changes a concept made from box/slab structure
  }
  return changed.size <= Math.max(12, structure.size * .16) && added <= Math.max(36, structure.size * .3);
}
