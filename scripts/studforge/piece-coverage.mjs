/** Exercise the actual inspector resolver, including the host's color palette.
 * Optional --meshes builds, frames and disposes every distinct geometry. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {gunzipSync} from 'node:zlib';
import {inventoryCatalog,physicalSet} from '../../public/studforge/js/collection-core.mjs';

const read = p=>fs.readFileSync('public/studforge/'+p);
const data = n=>JSON.parse(gunzipSync(read('data/collection/'+n+'.json.gz')));
const cat = inventoryCatalog(data('catalog'),data('manifests'));
const maps = data('pieces');
assert.equal(maps.revision,cat.index.revision);
const ctx = vm.createContext({console, URLSearchParams, fetch:async url=>({ok:true,json:()=>JSON.parse(read(url))})});
ctx.self = ctx.window = ctx;
for (const f of ['vendor/three.min','js/colors','js/ldraw-palette','js/parts-catalog','js/brick-builder','js/viewer','js/piece-images','js/omr']) {
    vm.runInContext(read(f+'.js').toString(),ctx);
}
const {StudForgePieceImages: Images, BrickBuilder: Builder, THREE} = ctx;
const service = new Images({});
const studio = Object.assign(Object.create(vm.runInContext('PieceStudio',ctx).prototype), {
    brickBuilder:new Builder({palette:Object.create(ctx.LEGO_COLORS)}),
    camera:new THREE.PerspectiveCamera(28,1,.1,100), contactShadow:new THREE.Object3D(), fitShadow(){}
});
const full = process.argv.includes('--meshes');
const {parts} = await Builder.loadManifest();
const models = JSON.parse(read('data/omr/index.json')).models;
const kits = new Set(), kitIDs = new Set(), kitColors = new Set(), assets = new Set(), missingKitIDs = new Set();
const validated = new Set();
function validate(key,doc,request,name) {
    if (validated.has(key)) return;
    validated.add(key);
    assert.ok(doc.i.length && doc.i.length%3===0 && doc.v.every(Number.isFinite) && doc.v.length%3===0,key);
    assert.ok(doc.i.every(i=>Number.isInteger(i) && i>=0 && 3*i<doc.v.length),key);
    if (doc.c) {
        assert.equal(doc.c.length,doc.i.length/3,key);
        assert.ok(doc.c.every(c=>c===16 || c===24 || ctx.LEGO_COLORS[c] || /^#[A-F0-9]{6}$/.test(c) ||
            (key.startsWith('kit/') && typeof c === 'number')),key);
    }
    if (full) {
        const entry = Builder.buildBaked(doc,name,{closeup:true,directColors:request.verified});
        const mesh = studio.mesh({...request,entry});
        assert.ok(mesh && studio.frame(mesh) && Number.isFinite(studio.camera.position.length()),key);
        Images.disposeEntry(entry);
    }
}
let placements = 0;
for (const {id,file} of models) {
    kits.add(physicalSet(id));
    const {bricks} = ctx.FORGE.omr.expand(JSON.parse(read('data/omr/'+file)));
    service.setModel(bricks);
    for (const brick of bricks) {
        if (brick.segment) continue;
        placements++;
        kitIDs.add(brick.partId);
        kitColors.add(brick.partId+':'+brick.color);
        assert.ok(ctx.LEGO_COLORS[brick.color],brick.color);
        if (Builder.isBaseplate(brick)) {
            if (full && !validated.has('base/'+brick.partId)) {
                assert.ok(studio.frame(studio.mesh({brick})),brick.partId);
                validated.add('base/'+brick.partId);
            }
            continue;
        }
        const g = Builder.bakedId(brick.geometryId||brick.partId);
        if (assets.has(g)) continue;
        assets.add(g);
        if (!parts[g] || !fs.existsSync('public/studforge/data/ldraw/parts/'+g+'.json')) {
            missingKitIDs.add(brick.partId);
            continue;
        }
        if (full || !g.startsWith('licensed-')) {
            if(full && assets.size%1000===0) console.log('Kit geometry',assets.size);
            validate('kit/'+g,JSON.parse(read('data/ldraw/parts/'+g+'.json')),{brick},parts[g].name);
        }
    }
}
console.log({models:models.length, placements, kitIDs:kitIDs.size, kitColors:kitColors.size, geometry:assets.size, missing:[...missingKitIDs]});
const counts=new Map(), reference=new Map();
for (const [id,[,,versions]] of Object.entries(cat.index.sets)) {
    for (const v of versions) {
        const flat=cat.data.manifests[v.id];
        for (let i=0;i<flat.length;i+=2) {
            const k=cat.index.keys[flat[i]];
            counts.set(k,(counts.get(k)||0)+flat[i+1]);
            if (kits.has(id) && v===versions[0]) reference.set(k,(reference.get(k)||0)+flat[i+1]);
        }
    }
}
const stats = {}, gaps = [], previews = [], packs = new Set();
service.setCollectionModels(maps,cat.index.revision,async n=>{packs.add(n.slice(7));return data(n);});
const status = new Map();
// Visit each pack once, even when many different prints share one base.
const ordered = cat.index.keys.filter(k=>k.startsWith('p:')).map(k=>{
    const part=k.split(':')[1];
    const link=maps.exact[part]||maps.shapes[part];
    return [Array.isArray(link)?link[0]:(link||part),k];
}).sort(([a],[b])=>a<b?-1:a>b?1:0);
for (const [,k] of ordered) {
    const item=cat.item(k);
    const r={item,large:true};
    const key=item.part + (item.shade.startsWith('[')?'[]':'');
    if (!status.has(key)) {
        const src=await service.prepare(r);
        const ok=src?.doc && (r.verified || !src.doc.c?.some(c=>c!==16 && c!==24 && (ctx.LEGO_COLORS[c] || Builder.LDRAW_COLORS[+c])));
        if (ok) validate((r.verified?'pack/':'kit/')+src.doc.id,src.doc,r,src.name);
        if (!item.shade.startsWith('[') && (maps.exact[item.part]||maps.shapes[item.part])) assert.ok(ok,item.part);
        status.set(key,ok?(service.shapeOnly(item)?'shape':'model'):'missing');
        if (full && status.size%5000===0) console.log('Catalog IDs',status.size);
    }
    const type = status.get(key);
    if (type==='missing') gaps.push([k,reference.get(k)||0,counts.get(k),item.name]);
    if (type==='shape' && maps.notes?.[item.part]) {
        const ref = maps.shapes[item.part];
        previews.push([item.part,item.name,item.color,item.shade,reference.get(k)||0,counts.get(k)||0,
            Array.isArray(ref) ? ref[1] : ref,service.previewNote(item)]);
    }
    for (const [name,map] of [['collection',counts],['bundled',reference]]) {
        if (!map.has(k)) continue;
        const group=stats[name] ||= {};
        for (const mode of ['all',type]) {
            const row=group[mode] ||= {parts:new Set(),variants:0,quantity:0};
            row.parts.add(item.part);
            row.variants++;
            row.quantity+=map.get(k);
        }
    }
}
for (const group of Object.values(stats)) {
    for (const r of Object.values(group)) r.parts=r.parts.size;
    group.withoutAnyModel = group.all.parts - group.model.parts - group.shape.parts;
}
console.log(JSON.stringify(stats,null,2));
console.log('Validated',validated.size,'geometry files,',packs.size,'packs');
if (process.argv.includes('--report')) {
    fs.mkdirSync('.cache',{recursive:true});
    fs.writeFileSync('.cache/studforge-missing-pieces.json',JSON.stringify(gaps.sort((a,b)=>b[1]-a[1] || b[2]-a[2])));
    const field = value => {
        const text = String(value);
        return '"' + (/^\s*[=+@-]/.test(text) ? "'" : '') + text.replaceAll('"','""') + '"';
    };
    const rows = ['Part ID,Name,Color ID,Color,Quantity in latest library inventories,Quantity across all inventory versions'];
    for (const [key,libraryQty,total,name] of gaps) {
        const {part,color,shade} = cat.item(key);
        rows.push([field(part),field(name),field(color),field(shade),libraryQty,total].join(','));
    }
    fs.writeFileSync('.cache/studforge-missing-pieces.csv','\uFEFF'+rows.join('\r\n')+'\r\n');
    // A useful preview is still a candidate for a better source. Keep that
    // worklist separate from the parts with no inspection at all.
    const header = rows[0]+',Preview source,Inspection note';
    const review = previews.sort((a,b)=>b[4]-a[4] || b[5]-a[5]).map(row=>
        row.map(v=>typeof v==='number'?v:field(v)).join(','));
    fs.writeFileSync('.cache/studforge-community-previews.csv','\uFEFF'+[header,...review].join('\r\n')+'\r\n');
}
assert.equal(missingKitIDs.size,0);
