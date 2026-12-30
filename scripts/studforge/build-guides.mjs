// Run after restoring local MPDs. Output is occurrence references only, no meshes.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {traceSource} from './assembly-source.mjs';
import {contact, supports, inferOrder} from './guide-order.mjs';
import {publishFile} from './publish-file.mjs';
import {signature, validateGuide, displayGuide} from '../../public/studforge/js/assembly-core.mjs';

const root = new URL('../../public/studforge/',import.meta.url);
const read = path => fs.readFileSync(new URL(path,root),'utf8');

const labels = {
    'step245-335':'Cabin 1', 'step337-421':'Cabin 2', 'step433-542':'Cabin 3',
    '1stfloor':'First floor', '2ndfloor':'Second floor', '3rdfloor':'Third floor',
    'column2ndfloor':'Second-floor column', 'window2ndfloor':'Second-floor window',
    galeryroof:'Gallery roof', galeryarch:'Gallery arch', galerywall:'Gallery wall',
    angledwallbase:'Angled wall base', keyholder:'Key holder', bowwindow:'Bow window',
};

function label(node) {
    const name = node.file.replace(/^\d+ - |\.ldr$/g,'');
    if (Object.hasOwn(labels,name)) return labels[name];
    if (!name || /^\d+$/.test(name)) return 'Subassembly ' + node.index;
    if (name.startsWith('minifig-')) return 'Minifigure ' + name.slice(8);
    if (/^step\d/.test(name)) return 'Subassembly ' + node.index;
    return name[0].toUpperCase() + name.slice(1).replace(/(\D)(\d)/g,'$1 $2');
}

// Only combine leaf modules with the same source, resolved colors, geometry,
// and handedness. Translations and rotations can differ at each attachment.
function repetitionKey(node, bricks) {
    if (node.groups.some(group => group.some(item => typeof item !== 'number'))) return;
    const [a,b,c,d,e,f,g,h,i] = bricks[node.start].matrix;
    const sign = Math.sign(a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g));
    if (!sign) return;
    return JSON.stringify([node.file,sign,bricks.slice(node.start,node.end).map(p => [p.partId,p.geometryId,p.color])]);
}

export function compile(data, source, frontAngle = 0) {
    return compileNodes(data,traceSource(data,source,frontAngle));
}

export function expandBricks(data) {
    return data.bricks.map(b => {
        const [partId,,,flag,geometryId] = data.parts[b[0]];
        return {partId,geometryId,color:data.colors[b[1]],segment:flag==='segment',
            x:b[2],y:b[3],z:b[4],matrix:b.slice(5,14)};
    });
}

function compileNodes(data,nodes,partNames = {}) {
    const bricks = expandBricks(data);
    if (bricks.filter(b=>!b.segment).length !== data.pieces) throw Error(data.id+' inventory mismatch');
    const faces = bricks.map((_,i) => contact(data,i,partNames));
    const modules = nodes.map(n => ({
        name:n.index ? label(n) : data.name, parent:n.parent, start:n.start, end:n.end,
        ...(n.turns.length ? {turns:n.turns} : {}),
    }));
    const steps = [];
    function build(node) {
        const at = node.index;
        // Keep top-level modules in file order (floors, roof, figures). A
        // single unstepped root consisting of loose parts also needs sorting.
        const inferred = node.groups.length === 1 && node.end-node.start > 8 &&
            (at !== 0 || node.groups[0].some(v => typeof v === 'number'));
        const groups = inferred ? inferOrder(node.groups[0],faces) : node.groups;
        const seen = [];
        for (const group of groups) {
            let pending = [], physical = 0;
            function flush() {
                if (!pending.length) return;
                const flip = pending.every(i => seen.some(j => supports(faces[i],faces[j])));
                steps.push({at,add:pending,...(flip ? {flip:true} : {}),...(inferred ? {inferred:true} : {})});
                seen.push(...pending);
                pending = [];
                physical = 0;
            }
            for (let k=0; k<group.length; k++) {
                const item = group[k];
                if (typeof item === 'number' || item.end-item.start===1) {
                    const id = typeof item === 'number' ? item : item.start;
                    pending.push(id);
                    // A run of cable or flexible surface fragments costs no
                    // inventory. Avoid dozens of individual eight-fragment steps.
                    if (!bricks[id].segment && ++physical===8) flush();
                    continue;
                }
                flush();
                const members = [item.index], key = repetitionKey(item,bricks);
                while (key && group[k+1]?.file === item.file && key === repetitionKey(group[k+1],bricks))
                    members.push(group[++k].index);
                if (members.length>1) modules[item.index].copies = members.slice(1);
                build(item);
                steps.push({at,join:members,...(inferred ? {inferred:true} : {})});
                for (const id of members) for (let i=nodes[id].start;i<nodes[id].end;i++) seen.push(i);
            }
            flush();
        }
    }
    build(nodes[0]);
    const plan = {version:1,id:data.id,signature:signature(bricks),modules,steps};
    plan.revision = createHash('sha256').update(JSON.stringify(plan)).digest('hex').slice(0,12);
    return validateGuide(plan,data.id,bricks);
}

// Legacy models have different placement rules (moved parts, grounded poses,
// stickers). Accept a replay only after its order and transforms match the
// installed kit. Part titles and geometry aliases may have been backfilled.
export function compileLegacy(data,replay,trace,partNames) {
    const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
    const ids = model => model.parts.map(p=>[p[0],p[3]==='segment']);
    if (data.id !== replay.id || !same(data.bricks,replay.bricks) || !same(data.colors,replay.colors) ||
        !same(data.submodels,replay.submodels) || !same(ids(data),ids(replay)))
        throw Error(data.id+' legacy source does not match the installed kit');
    const nodes = trace.map(n=>({...n}));
    for (const n of nodes) n.groups = n.groups.map(g => g.map(v => typeof v === 'number' ? v : nodes[v.child]));
    return compileNodes(data,nodes,partNames);
}

// The importer can still offer a valid standard model if its guide cannot
// be verified. No stale guide is advertised after a failed rebuild.
export function prepareGuide(model,source,frontAngle) {
    try { return {plan:compile(model,source,frontAngle)}; }
    catch (error) { return {reason:error.message}; }
}

export async function publishGuide(rootPath,row,result) {
    delete row.guide;
    if (!result.plan) return;
    if (row.id !== result.plan.id || !/^[\w-]+$/.test(row.id)) throw Error('Guide ID mismatch');
    await fs.promises.mkdir(rootPath+'/data/guides',{recursive:true});
    await publishFile(rootPath+'/data/guides/'+row.id+'.json',JSON.stringify(result.plan)+'\n');
    row.guide = result.plan.revision;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const index = JSON.parse(read('data/omr/index.json'));
    const catalog = new Map(JSON.parse(read('models/catalog.json')).map(entry=>[entry.setNumber,entry]));
    const names = JSON.parse(read('data/ldraw/manifest.json')).parts;
    const legacy = new URL('.cache/legacy-guide/output/',import.meta.url);
    const cached = path => JSON.parse(fs.readFileSync(new URL(path,legacy),'utf8'));
    const counters = {rebuilt:0, retained:0, pieces:0, attachments:0, displayedSteps:0, singleGroupKits:0, kitsWithEstimates:0};
    for (const row of index.models) {
        const id = row.id;
        const data = JSON.parse(read('data/omr/'+row.file));
        const entry = catalog.get(id);
        const packed = new URL('models/'+id+'.mpd',root);
        let plan;
        if (entry && fs.existsSync(packed)) {
            plan = compile(data,fs.readFileSync(packed,'utf8'),entry.frontAngle);
        } else if (!entry && fs.existsSync(new URL(id+'.trace.json',legacy))) {
            plan = compileLegacy(data,cached(id+'.json'),cached(id+'.trace.json'),names);
        }
        if (plan) {
            await publishGuide(fileURLToPath(root),row,{plan});
            counters.rebuilt++;
        } else {
            if (!row.guide) throw Error('Restore the missing source for '+id);
            plan = JSON.parse(read('data/guides/'+id+'.json'));
            if (plan.revision!==row.guide) throw Error('Stale plan for '+id);
            validateGuide(plan,id,expandBricks(data));
            counters.retained++;
        }
        counters.pieces += data.pieces;
        counters.displayedSteps += displayGuide(plan,expandBricks(data)).steps.length;
        counters.attachments += plan.steps.filter(s=>s.join).length;
        if (data.stats.fileSteps===1) counters.singleGroupKits++;
        if (data.stats.fileSteps===1 || plan.steps.some(s=>s.inferred)) counters.kitsWithEstimates++;
    }
    await publishFile(fileURLToPath(new URL('data/omr/index.json',root)),JSON.stringify(index));
    console.log(counters);
    const {buildEngineering}=await import('./engineering.mjs');
    await buildEngineering();
}
