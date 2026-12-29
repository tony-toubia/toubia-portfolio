/** Build the optional, local Collection geometry index. Run from the repo root.
 * Inputs and reproduction steps are in scripts/studforge/README.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {gunzipSync,gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {root, read, bake} from './piece-geometry.mjs';
import {addCommunityPreviews} from './community-previews.mjs';
import {afterImport,requireLibrary} from './assets.mjs';
import {inventoryCatalog} from '../../public/studforge/js/collection-core.mjs';

const cache = process.argv[2] || '.cache/studforge-inventory';
await requireLibrary();
const lib = path.join(cache,'ldraw');
const dir = root+'/data/collection';
const packs = path.join(cache,'piece-packs');
fs.mkdirSync(packs,{recursive:true});
const load = n => JSON.parse(gunzipSync(fs.readFileSync(dir+'/'+n+'.json.gz')));
const cat = inventoryCatalog(load('catalog'), load('manifests'));
const images = load('images');
const shared = new Set(images.shared);
if (images.revision !== cat.index.revision) throw Error('Mismatched image index');
const {parts} = JSON.parse(read(root+'/data/ldraw/manifest.json'));
const ctx = vm.createContext({window:{}, StudForgeStudio:class{}});
vm.runInContext(read(root+'/js/piece-images.js'),ctx);
const Images = ctx.window.StudForgePieceImages;
const index = Images.index(parts);
const names = new Map(), drawings = new Map(), parents = new Map(), candidates = new Map();
const sources = new Map(), keywords = new Map();
function add(map,key,value) {
    if (!map.has(key)) map.set(key,new Set());
    map.get(key).add(value);
}
for (const key of cat.index.keys) {
    if (!key.startsWith('p:')) continue;
    const item = cat.item(key);
    if (item.shade.startsWith('[') || /sticker sheet/i.test(item.name)) continue;
    names.set(item.part,item.name);
    const m = /^parts\/ldraw\/(-?\d+)\/([\w.-]+)\.png$/.exec(images.items[key]);
    if (m && item.color === m[1] && !shared.has(images.items[key])) add(drawings,item.part,m[2].toLowerCase());
}
// Only explicit print / pattern relationships identify the underlying mold.
// Never substitute a similar part, alternate, assembly component or guessed prefix.
const csv = gunzipSync(fs.readFileSync(path.join(cache,'part_relationships.csv.gz'))).toString();
for (const line of csv.trim().split(/\r?\n/).slice(1)) {
    const [type,child,parent] = line.split(',');
    if (['P','T'].includes(type) && names.has(child) && /^[\w.-]+$/.test(parent)) add(parents,child,parent);
}

const files = fs.readdirSync(path.join(lib,'parts')).filter(n=>n.endsWith('.dat')).sort();
for (const file of files) {
    const id = file.slice(0,-4);
    const text = read(path.join(lib,'parts',file));
    const title = text.split('\n',1)[0].slice(2).trim();
    if (/^([=~_|]*)Sticker\b/i.test(title)) continue;
    sources.set(id,title);
    for (const [row] of text.matchAll(/^0 !KEYWORDS .+$/gm)) {
        for (const [,part] of row.matchAll(/\bRebrickable\s+([\w.-]+)/gi)) {
            add(keywords,id,part);
            add(candidates,part,id);
        }
    }
}
const single = set => set?.size === 1 ? [...set][0] : undefined;
// Numeric IDs are not globally unique across catalogs. These ordinary-looking
// matches name different objects or incompatible assemblies in LDraw.
const collisions = new Set(['299','740','7065','5686','2793c02','2797c03','7688']);
const reviewed = new Map([
    // LDraw's classic bricks have plain inside walls, no cross supports or ridges.
    ['3001a','3001'], ['3002a','3002'], ['3003a','3003'],
    ['3665a','3665a'], ['3046a','3046'], ['30390a','30390'],
    ['57051','57877'], // 5 x 100 LDU steel train axle
    ['3847a','3847'], ['30488c01','76407p01'],
    ['89953c01','89953p01'], ['89954c01','89954p01'],
    ['3048c','3048b'], // LDraw 3048b has the oval bottom pin, not a circular stud.
    ['7b','451b'], // Double smooth tyre from the 3137 double-wheel assembly.
    ['6228a','6228b'], // 6228a.dat is a motor. The catalog drawing uses 6228b.dat.
    ['4079b','4079'], // Same seat, missing the sprue mark.
    ['51591pr0001','69060p01'], ['4493c01pr0009','4493c05'], // Complete animals, not their subparts.
    ['79759c01','80319'], ['85195','95195'],
    ['58123a','58123c01'], ['58123b','58123p01c01'],
]);
// A few families specify details in the physical catalog which are parameters
// of one official part file. Keep the inventory color on the hips / torso.
const custom = new Map(), shapesOnly = new Set(['4079b','6228b']);
const shades = new Map(Object.values(cat.index.colors).map(([name,hex])=>[name,'0x2'+hex.slice(1)]));
for (const [part,name] of names) {
    const legs = /^Hips and (.+) Legs$/.exec(name);
    const arms = /^Torso, (.+?) Arms(?:, (.+?)| and) Hands(?: \[Plain\])?$/.exec(name);
    const dots = /^Braille Brick 2 x 4 with (\d) Studs? ([\u2800-\u283f])/.exec(name);
    const sail = /^Sail, (Top|Bottom), (27 x 17|30 x 15) with (Blue|Black|Red) Thick Stripes Print$/.exec(name);
    if (/^970c\d+$/.test(part) && legs && shades.has(legs[1])) {
        custom.set(part,['73200b-f1',line=>/381[67]c\.dat$/i.test(line) ? line.replace(/^1 16 /,'1 '+shades.get(legs[1])+' ') : line]);
    } else if (/^973c\d+h\d+$/.test(part) && arms && shades.has(arms[1]) && shades.has(arms[2]||arms[1])) {
        custom.set(part,['76382p00',line=>/381[89]\.dat$/i.test(line) ? line.replace(/^1 16 /,'1 '+shades.get(arms[1])+' ')
            : /3820\.dat$/i.test(line) ? line.replace(/^1 14 /,'1 '+shades.get(arms[2]||arms[1])+' ') : line]);
    } else if (dots && !candidates.has(part)) {
        // The LDraw six-dot brick is ordered 1,4,2,5,3,6 along its long axis.
        const mask = dots[2].charCodeAt(0)-0x2800;
        if (mask.toString(2).replace(/0/g,'').length !== +dots[1]) continue;
        const key = 'braille-'+mask;
        let stud = 0;
        custom.set(key,['60290',line=>!line.endsWith(' stud.dat') || (mask & (1<<[0,3,1,4,2,5][stud++])) ? line : '']);
        reviewed.set(part,key);
        shapesOnly.add(part);
    } else if (/^upn003[34]pr000[123]$/.test(part) && sail) {
        const ink = {Blue:1,Black:0,Red:4}[sail[3]];
        custom.set(part,[sail[1]==='Top'?'u9494p01':'u9495p01',line=>line.replace(/^1 16 /,'1 '+ink+' ')]);
    }
}
function converted(source,credits) {
    if (!custom.has(source)) return bake(lib,source,source,credits);
    const [template,edit] = custom.get(source);
    const text = read(path.join(lib,'parts',template+'.dat')).split(/\r?\n/).map(edit);
    text[0] = '0 '+(names.get(source)||'Braille Brick 2 x 4');
    const temp = path.resolve(cache,'custom-'+source+'.dat');
    fs.writeFileSync(temp,text.join('\n'));
    const overlay = new Map([[source+'.dat',temp]]);
    overlay.template = template;
    return bake(lib,source,source,credits,overlay);
}
function resolve(part) {
    if (collisions.has(part)) return;
    const name = names.get(part) || '';
    const print = parents.has(part) || /(?:pr|pat)\d/.test(part);
    const linked = candidates.get(part);
    const drawing = single(drawings.get(part));
    const hasDrawing = drawing && sources.has(drawing);
    if (reviewed.has(part)) return [reviewed.get(part),'reviewed'];
    if (custom.has(part)) return [part,'reviewed'];
    if (linked?.has(drawing)) return [drawing,'linked'];
    if (linked?.has(part)) return [part,'linked'];
    // Multiple poses of a chain, actuator or hinged box describe one assembly.
    if (linked?.size>1) {
        const first = [...linked].find(s=>s.endsWith('-f1'));
        if (first && [...linked].every(s=>s.replace(/-f\d+$/,'')===first.slice(0,-3))) return [first,'linked'];
        const complete = [...linked].filter(s=>/^76382p/.test(s));
        if (/^973c/.test(part) && complete.length===1) return [complete[0],'linked'];
    }
    // Do not replace a cached plain mold just because LDraw has an alias.
    if (old.has(part) && !keywords.has(part) && !print && !drawing && sources.get(single(linked))?.startsWith('=')) return [part,'id'];
    if (single(linked)) return [single(linked),'linked'];
    if (hasDrawing && !keywords.has(drawing) && !linked) {
        // A shared image of an undecorated mold cannot establish a print match.
        if (print && /pattern/i.test(sources.get(drawing)) && !parents.get(part)?.has(drawing)) return [drawing,'pattern'];
    }
    if (!linked && !print && sources.has(part) && !keywords.has(part)) return [part,'id'];
    if (linked && !print && sources.has(part) && !keywords.has(part) && !/pattern|sticker/i.test(sources.get(part))) return [part,'id'];
}
const old = new Map();
for (const [part,name] of names) {
    const id = index.get(part);
    if (!id || !Images.matches({part,name,shade:'Blue',hex:'#0000ff'},parts[id].name)) continue;
    const doc = JSON.parse(read(root+'/data/ldraw/parts/'+id+'.json'));
    if (!doc.c?.some(c=>c!==16 && c!==24)) old.set(part,id);
}
const todo = new Map(), needed = new Set([...names.keys(),...[...parents.values()].map(single).filter(Boolean)]);
const known = new Map(), errors = {}, credits = new Map();
for (const part of needed) {
    const result = resolve(part);
    if (!result) continue;
    const [source, match] = result;
    // Keep existing plain, undecorated kit assets when the identifiers agree.
    if (old.has(source) && !parents.has(part) && !/pr\d|pat\d/.test(part) && !custom.has(source)) {
        known.set(part,old.get(source));
        continue;
    }
    if (!todo.has(source)) todo.set(source,[]);
    todo.get(source).push({part,match});
}
const encode = data=>gzipSync(JSON.stringify(data),{level:7});
let pack = {}, bytes = 0, total = 0, count = 0, baked = 0;
const groups = new Set();
function storePack(data) {
    const file = encode(data);
    const hash = createHash('sha256').update(file).digest('hex').slice(0,16);
    const dest = packs+'/'+hash+'.json.gz';
    if (!fs.existsSync(dest)) fs.writeFileSync(dest,file);
    if (!groups.has(hash)) total += file.length;
    groups.add(hash);
    return hash;
}
function flush() {
    if (!bytes) return;
    const hash = storePack(pack);
    for (const source of Object.keys(pack)) for (const {part} of todo.get(source)) known.set(part,[hash,source]);
    bytes = 0;
    pack = {};
}
console.log('Baking',todo.size,'molds, reusing',known.size);
for (const source of [...todo.keys()].sort()) {
    if (++count%1000 === 0) console.log(count, 'of',todo.size);
    try {
        const doc = converted(source,credits);
        if (/^sticker\b/i.test(doc.name)) throw Error('Sticker');
        if (todo.get(source).some(({part})=>!shapesOnly.has(part) && (parents.has(part) || /pr\d/.test(part))) && !doc.c) throw Error('Missing pattern');
        if (todo.get(source).some(({part,match}) => match === 'id' && !/print|pattern|with .+ (?:eyes|markings)/i.test(names.get(part) || '') && /pattern/i.test(doc.name) && !/without pattern/i.test(doc.name) && part!=='20193')) throw Error('Unexpected pattern');
        const size = JSON.stringify(doc).length;
        if (bytes+size > 300000) flush();
        pack[source] = doc;
        bytes += size;
        baked++;
    } catch (e) {
        (errors[e.message] ||= []).push(source);
    }
}
flush();
const exact = {}, shapes = {};
for (const part of names.keys()) {
    const model = known.get(part);
    if (model && shapesOnly.has(part)) shapes[part]=model;
    else if (model && model !== old.get(part)) exact[part] = model;
    if (!model && !old.has(part)) {
        const parent = single(parents.get(part));
        const base = known.get(parent) || old.get(parent);
        if (base && !parents.has(parent)) shapes[part] = base;
    }
}
// Apply reviewed display alternatives last. They never participate in exact
// resolution, kit inventories or the inference of new parent relationships.
const notes = addCommunityPreviews({lib, cache, credits, names, parents, parts, old, collisions,
    exact, shapes, storePack});
const active = new Set([...Object.values(exact),...Object.values(shapes)].filter(Array.isArray).map(([hash])=>hash));
fs.mkdirSync(dir+'/pieces',{recursive:true});
for (const hash of active) {
    const file = hash+'.json.gz';
    if (!fs.existsSync(dir+'/pieces/'+file)) fs.copyFileSync(path.join(packs,file),dir+'/pieces/'+file);
}
fs.writeFileSync(dir+'/pieces.json.gz',encode({revision:cat.index.revision, exact, shapes, notes, blocked:[...collisions]}));
fs.writeFileSync(dir+'/piece-sources.json.gz',encode(Object.fromEntries([...credits].sort())));
// Retain superseded content in the build cache. Never move unknown assets or
// a modified file whose content no longer agrees with its generated name.
const archived = path.resolve(cache,'piece-archive');
fs.mkdirSync(archived,{recursive:true});
const published = path.resolve(dir,'pieces');
if (fs.realpathSync(published)!==published || fs.realpathSync(archived)!==archived) throw Error('Unexpected pack directory');
for (const file of fs.readdirSync(published)) {
    if (!/^[0-9a-f]{16}\.json\.gz$/.test(file) || active.has(file.slice(0,16))) continue;
    const src = path.join(published,file);
    if (!fs.lstatSync(src).isFile()) continue;
    const digest = createHash('sha256').update(fs.readFileSync(src)).digest('hex').slice(0,16);
    if (digest !== file.slice(0,16)) throw Error('Modified pack: '+file);
    const dest = path.join(archived,file);
    fs.renameSync(src, fs.existsSync(dest) ? dest+'.'+Date.now() : dest);
}
fs.writeFileSync(path.join(cache,'piece-skips.json'),JSON.stringify(errors,null,2));
console.log({baked, packs:groups.size,total, exact:Object.keys(exact).length,shapes:Object.keys(shapes).length, previews:Object.keys(notes).length, skipped: Object.values(errors).flat().length});
console.log(Object.entries(errors).sort((a,b)=>b[1].length-a[1].length).slice(0,10).map(([k,v])=>[k,v.length,v.slice(0,3)]));
await afterImport();
