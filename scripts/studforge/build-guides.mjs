// Run after restoring local MPDs. Output is occurrence references only, no meshes.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {traceSource} from './assembly-source.mjs';
import {contact, supports, inferOrder} from './guide-order.mjs';
import {pilots, signature, validateGuide} from '../../public/studforge/js/assembly-core.mjs';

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
    if (labels[name]) return labels[name];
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

export function compile(data, source) {
    const nodes = traceSource(data,source);
    const bricks = data.bricks.map(b => {
        const [partId,,,flag,geometryId] = data.parts[b[0]];
        return {partId,geometryId,color:data.colors[b[1]],segment:flag==='segment',
            x:b[2],y:b[3],z:b[4],matrix:b.slice(5,14)};
    });
    const faces = bricks.map((_,i) => contact(data,i));
    const modules = nodes.map(n => ({
        name:n.index ? label(n) : data.name, parent:n.parent, start:n.start, end:n.end,
        ...(n.turns.length ? {turns:n.turns} : {}),
    }));
    const steps = [];
    function build(node) {
        const at = node.index;
        const inferred = node.groups.length === 1 && node.end-node.start > 8 && at !== 0;
        const groups = inferred ? inferOrder(node.groups[0],faces) : node.groups;
        const seen = [];
        for (const group of groups) {
            let pending = [];
            function flush() {
                if (!pending.length) return;
                const flip = pending.every(i => seen.some(j => supports(faces[i],faces[j])));
                steps.push({at,add:pending,...(flip ? {flip:true} : {}),...(inferred ? {inferred:true} : {})});
                seen.push(...pending);
                pending = [];
            }
            for (let k=0; k<group.length; k++) {
                const item = group[k];
                if (typeof item === 'number' || item.end-item.start===1) {
                    pending.push(typeof item === 'number' ? item : item.start);
                    if (pending.length===8) flush();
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    fs.mkdirSync(new URL('data/guides/',root),{recursive:true});
    for (const id of pilots) {
        const data = JSON.parse(read('data/omr/'+id+'.json'));
        const plan = compile(data,read('models/'+id+'.mpd'));
        fs.writeFileSync(new URL('data/guides/'+id+'.json',root),JSON.stringify(plan)+'\n');
        const count = key => plan.steps.filter(s=>s[key]).length;
        console.log(id,plan.revision,{pieces:data.pieces,steps:plan.steps.length,
            attachments:count('join'),flips:count('flip'),inferred:count('inferred')});
    }
}
