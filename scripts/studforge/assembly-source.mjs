// Recover occurrence boundaries from a packed MPD without loading its geometry.
// Each occurrence owns a contiguous interval in the converter's depth-first output.
import {Matrix4,Object3D} from '../../public/studforge/vendor/three.module.js';
import {prepareVisualReferences} from './pipeline-core.mjs';

const normalize = name => name.trim().toLowerCase().replaceAll('\\', '/');
const basis = new Matrix4().makeScale(.05, -.05, -.05);
const inverse = basis.clone().invert();
const row = m => [12,13,14,0,4,8,1,5,9,2,6,10].map(i => m.elements[i]);

export function traceSource(model, source, frontAngle = 0) {
    // The converter rotates some display models at the root before baking.
    const worldBasis = basis.clone().multiply(new Matrix4().makeRotationY(frontAngle));
    if (model.stats?.degenerateVisualSegments) {
        const metadata = Object.fromEntries(source.split(/^0 FILE /m).slice(1).map(section => {
            const [name,title] = section.split(/\r?\n/,2);
            return [normalize(name),{name:title?.slice(2)}];
        }));
        source = prepareVisualReferences(source,metadata).text;
    }
    const files = new Map(), types = new Map();
    let current;
    for (const line of source.split(/\r?\n/)) {
        const name = line.match(/^0\s+FILE\s+(.+)/i);
        if (name) {
            current = [];
            files.set(normalize(name[1]),current);
        } else if (current) current.push(line.trim());
    }
    for (const [file,lines] of files) types.set(file,lines.find(l=>l.startsWith('0 !LDRAW_ORG '))?.split(/\s+/)[2]?.replace(/^Unofficial_/,''));
    const nodes = [];
    let cursor = 0, offset;
    function match(file, color, matrix, owner) {
        const b = model.bricks[cursor], part = b && model.parts[b[0]];
        if (!part || part[0] !== file.replace(/\.dat$/, '') || model.colors[b[1]] !== 'LDRAW_' + color)
            throw Error(`${model.id} #${cursor} expected ${part?.[0]} ${model.colors[b?.[1]]}, found ${file} ${color}`);
        const pose = row(worldBasis.clone().multiply(matrix).multiply(inverse));
        offset ??= pose.slice(0,3).map((n,i) => b[i+2] - n);
        if (pose.some((v,i) => !Number.isFinite(v) || Math.abs(b[i+2] - v - (offset[i] || 0)) > .00002))
            throw Error(`${model.id} transform mismatch at ${cursor} ${file} ${pose.map((v,i)=>+(b[i+2]-v-(offset[i]||0)).toFixed(6))}`);
        owner.push(cursor++);
    }
    function visit(file, color, world, stack, parent, group) {
        if (stack.includes(file) || stack.length > 35) throw Error('Invalid assembly recursion');
        const lines = files.get(file);
        if (!lines) throw Error('Missing file ' + file);
        const type = types.get(file);
        if (type === 'Part') return match(file,color,world,group);
        const shortcut = type === 'Shortcut' || file.endsWith('.dat');
        if (!shortcut && !file.endsWith('.ldr') && !file.endsWith('.mpd') && type !== 'Model') return;
        // A shortcut may own visual triangles in addition to physical children.
        // Only consume a segment when the converter actually emitted it.
        if (shortcut) {
            const part = model.parts[model.bricks[cursor]?.[0]];
            if (part?.[3] === 'segment' && part[0] === file.replace(/\.dat$/, '')) match(file,color,world,group);
            if (type && !['Shortcut','Model','Subpart'].includes(type)) return;
        }
        let node, batch = group;
        if (!shortcut) {
            node = {index:nodes.length, file, parent, start:cursor, groups:[[]], turns:[]};
            nodes.push(node);
            if (group) group.push(node);
            batch = node.groups[0];
            // The converter coalesces own surfaces and primitives into a single visual segment.
            if (model.parts[model.bricks[cursor]?.[0]]?.[0] === file) match(file,color,world,batch);
        }
        for (const line of lines) {
            if (node && /^0\s+(?:ROT)?STEP\b/i.test(line)) {
                if (batch.length) node.groups.push(batch = []);
                if (/ROTSTEP/i.test(line)) node.turns.push([node.groups.length-1,line.slice(2)]);
            }
            if (!/^1\s/.test(line)) continue;
            const words = line.split(/\s+/), ref = normalize(words.slice(14).join(' '));
            const [x,y,z,a,b,c,d,e,f,g,h,i] = words.slice(2,14).map(Number);
            const local = new Matrix4().set(a,b,c,x,d,e,f,y,g,h,i,z,0,0,0,1);
            // Mirror LDrawLoader's Object3D.applyMatrix4 and matrixWorld update,
            // including quaternion decomposition of rounded rotation matrices.
            const obj = new Object3D();
            obj.applyMatrix4(local);
            obj.updateMatrix();
            local.copy(obj.matrix);
            // r128 folds Subpart primitives into their parent, but keeps any
            // nested Part groups at identity in that parent's coordinates.
            const childWorld = types.get(ref) === 'Subpart' ?
                world : world.clone().multiply(local);
            visit(ref, words[1] === '16' ? color : words[1], childWorld,
                [...stack,file], node?.index ?? parent, batch);
        }
        if (node) {
            node.end = cursor;
            node.groups = node.groups.map(g => g.filter(i => typeof i === 'number' || i.end > i.start)).filter(g => g.length);
        }
    }
    visit(files.keys().next().value,'16',new Matrix4(),[],null,null);
    if (cursor !== model.bricks.length) throw Error('Incomplete assembly traversal');
    return nodes;
}
