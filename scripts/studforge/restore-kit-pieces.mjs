/** Restore embedded part frames in legacy OMR kits. See scripts/studforge/README.md. */
import fs from 'node:fs';
import path from 'node:path';
import {root, read, bake} from './piece-geometry.mjs';

const cache = process.argv[2] || '.cache/studforge-inventory';
const lib = path.join(cache,'ldraw');
const dest = root + '/data/ldraw';
const manifest = JSON.parse(read(dest + '/manifest.json'));
const credits = new Map();
const omr = {};
// Keep the original part IDs for inventory and original transforms for assembly.
// MPD-local definitions have their own origin, even when a successor now exists.
const repairs = {
    '311-1':['x139b'], '5934-1':['71965c01'], '6414-1':['6228'], '6379-1':['horse sticker'],
    '10159-1':['3596s99'], '112-2':['x579','x580','x507'], '10001-1':['164565e'],
    '6678-1':['3492c01'], '7730-1':['3241ac04']
};
const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data));
for (const [set, parts] of Object.entries(repairs)) {
    const file = root + '/data/omr/' + set + '.json';
    const kit = JSON.parse(read(file));
    const overlay = new Map();
    const mpd = read(path.join(cache, set+'.mpd'));
    for (const section of mpd.split(/^0 FILE /mi).slice(1)) {
        const [name, ...lines] = section.trim().split(/\r?\n/);
        const key = name.trim().toLowerCase().replaceAll('\\','/');
        if (!key.endsWith('.dat')) continue;
        const temp = path.resolve(cache, set + '-' + overlay.size + '.dat');
        fs.writeFileSync(temp, lines.filter(s=>!s.startsWith('0 !LEOCAD')).join('\n'));
        overlay.set(key, temp);
        omr['omr/' + path.basename(temp)] = [kit.source.url, name];
    }
    for (const part of parts) {
        const row = kit.parts.find(([id]) => id === part);
        const id = part.replaceAll(' ', '-');
        const source = [...overlay.keys()].find(n => n.endsWith(' - '+part+'.dat')) || part;
        const doc = bake(lib,source,id,credits,overlay);
        const licence = source === part ? 'CC BY 4.0 LDraw.org Parts Library' : 'CC BY 2.0 OMR, CC BY 2.0 / 4.0 LDraw.org Parts Library';
        manifest.parts[id] = {name:doc.name, tris:doc.tris, bytes:Buffer.byteLength(JSON.stringify(doc)), licence};
        write(dest+'/parts/'+id+'.json',doc);
        if (id !== part) {
            row[2] = doc.name;
            row[3] = null;
            row[4] = id;
        }
        console.log(set, id, doc.tris, doc.name);
    }
    write(file,kit);
}
write(dest+'/manifest.json',manifest);
write(dest+'/restored-sources.json', Object.fromEntries([...credits].sort().map(([key,val]) =>
    [key,omr[key] ? [...val,...omr[key]] : val])));
