import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {loadPart} from '../ldraw/lib.mjs';
import {compact} from '../ldraw/bake.mjs';

export const root = 'public/studforge';
export const read = name => fs.readFileSync(name, 'utf8');
const context = { window: { LEGO_COLORS: {} } };
vm.runInNewContext(read(root + '/js/ldraw-palette.js'), context);
const colors = context.window.LEGO_COLORS;

// Single-piece inspections can afford more detail than thousands of placed
// parts. Keep fixed face colors, including on studs. Try standard primitives
// before the official lower-resolution ones, never truncate a mesh.
export function bake(lib, source, id, credits, overlay) {
    const used = new Set();
    const options = { lib, overlay, onSource: f => used.add(f) };
    let p = loadPart(source, options);
    if (!p) throw Error('Missing source ' + source);
    if (p.tris > 14000) p = loadPart(source, {...options, lowRes:true});
    if (p.tris > 38000) p = loadPart(source, {...options, lowRes:true, skipStuds:true});
    if (p.missing.length) throw Error('Missing dependencies ' + p.missing.join());
    if (p.tris > 60000 || p.studs.length > 2500) throw Error('Oversize');
    const g = compact(p);
    if (!g.i.length || !g.v.every(Number.isFinite)) throw Error('Invalid mesh');
    const doc = {id, name:p.title.replace(/^[=~_|]+\s*/, '').replace(/\s+/g, ' '),
        v:g.v, i:g.i, bbox:g.bbox, tris:g.i.length / 3};
    if (p.studs.length) doc.studs = p.studs;
    if (p.tubes.length) doc.tubes = p.tubes;
    if (g.c) doc.c = g.c.map(c => {
        if (c === 16) return c;
        // LDraw also encodes direct RGB colors as 0x2RRGGBB.
        if (/^0x2[\da-f]{6}$/i.test(c)) return '#' + c.slice(3).toUpperCase();
        if (!colors['LDRAW_' + c]) throw Error('Unsupported color ' + c);
        return 'LDRAW_' + c;
    });
    if (p.tris > 12000) doc.heavy = true;
    const sources = [];
    for (const f of used) {
        if (!f.author || !/^(?:Licensed under CC BY (?:2\.0(?: and CC BY 4\.0)?|4\.0)|Redistributable under CCAL version 2\.0) : see CAreadme\.txt$/i.test(f.license || '')) {
            throw Error('Missing attribution or license ' + f.name);
        }
        if (f.texture) throw Error('Texture required');
        const rel = path.relative(lib, f.abs).replaceAll('\\','/');
        const name = rel.startsWith('../') ? (overlay?.template && f.abs === overlay.get(id+'.dat')
            ? 'parts/'+overlay.template+'.dat' : 'omr/' + path.basename(f.abs)) : rel;
        sources.push([name, [f.author, f.license.split(' :')[0]]]);
    }
    for (const [name, info] of sources) credits.set(name,info);
    return doc;
}
