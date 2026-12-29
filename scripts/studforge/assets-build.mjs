// Portable, content-addressed release. Only public library inputs are eligible.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {publishFile} from './publish-file.mjs';

export const root = path.resolve('public/studforge');
export const cache = path.resolve('scripts/studforge/.cache/assets');
export const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export const prefix = 'studforge/v1/';
const sorted = items => [...items].sort();
// zlib stamps the operating system into gzip byte 9. Pin the value used by the first
// release (Windows) so every machine builds the same hashes and uploads no duplicates.
export const encode = data => { const bytes=gzipSync(data,{level:6}); bytes[9]=0x0a; return bytes; };
const name = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
function valid(id) {
    if (!name.test(id) || id.includes('..')) throw Error('Invalid asset ID: '+id);
    return id;
}
export function key(type, sha) {
    if (!/^[0-9a-f]{64}$/.test(sha) || !['kits','pieces','models','cards','releases'].includes(type)) throw Error('Invalid asset key');
    return prefix+type+'/'+sha+({cards:'.png',models:'.mpd.gz'}[type] || '.json.gz');
}
export async function stage(base=root, out=cache) {
    const read = async file => {
        const filePath=path.join(base,file);
        if (!(await fs.lstat(filePath)).isFile()) throw Error('Expected a regular file: '+file);
        return fs.readFile(filePath);
    };
    const json = async file => JSON.parse(await read(file));
    const models=(await json('data/omr/index.json')).models;
    const catalog=await json('models/catalog.json');
    const {parts}=await json('data/ldraw/manifest.json');
    const collection=JSON.parse(gunzipSync(await read('data/collection/pieces.json.gz')));
    const release={version:1,kits:{},parts:{},pieces:{},models:{},cards:{}};
    const objects=new Map();
    const seen=new Set();
    await fs.mkdir(out,{recursive:true});
    for (const type of ['kits','pieces','models','cards','releases'])
        await fs.mkdir(path.join(out,prefix,type),{recursive:true});
    async function put(type, bytes) {
        const sha=hash(bytes), file=key(type,sha);
        if (!objects.has(file)) {
            const dest=path.join(out,file);
            let ok=false;
            try { ok=hash(await fs.readFile(dest))===sha; }
            catch(e) { if(e.code!=='ENOENT')throw e; }
            if(!ok) await publishFile(dest,bytes);
            objects.set(file,{file,sha,size:bytes.length,dest});
        }
        return sha;
    }
    // Each pack is JSON containing the original mesh documents as strings.
    // Parsing a single inspected part needn't construct every other geometry.
    const memo=new Map();
    async function mesh(id) {
        valid(id);
        if (!Object.hasOwn(parts,id)) throw Error('Missing mesh in manifest: '+id);
        if (!memo.has(id)) memo.set(id,read('data/ldraw/parts/'+id+'.json').then(b=>{
            const text=b.toString('utf8'), doc=JSON.parse(text);
            if (!Array.isArray(doc.v) || !Array.isArray(doc.i) || !Buffer.from(text).equals(b)) throw Error('Invalid mesh: '+id);
            return text;
        }));
        return memo.get(id);
    }
    const smallest=new Map();
    async function pack(ids) {
        const docs=Object.fromEntries(await Promise.all(sorted(ids).map(async id=>[id,await mesh(id)])));
        const bytes=encode(JSON.stringify(docs));
        const sha=await put('kits',bytes);
        for (const id of ids) {
            seen.add(id);
            if (!smallest.has(id) || bytes.length<smallest.get(id)) {
                release.parts[id]=sha;
                smallest.set(id,bytes.length);
            }
        }
        return sha;
    }
    for (const row of [...models].sort((a,b)=>a.id<b.id?-1:1)) {
        const id=valid(row.id);
        if (Object.hasOwn(release.kits,id)) throw Error('Duplicate kit: '+id);
        const data=await json('data/omr/'+valid(row.file));
        const ids=new Set(data.parts.filter(p=>p[3]!=='baseplate').map(p=>p[4]||p[0]));
        release.kits[id]=await pack(ids);
    }
    // Retain standalone molds and historic meshes, including those not in a current kit.
    const extra=sorted(Object.keys(parts)).filter(id=>!seen.has(id));
    for(let i=0;i<extra.length;i+=32) await pack(extra.slice(i,i+32));
    const packs=new Set([...Object.values(collection.exact),...Object.values(collection.shapes)].filter(Array.isArray).map(v=>v[0]));
    for (const id of sorted(packs)) {
        if (!/^[a-f0-9]{16}$/.test(id)) throw Error('Bad piece pack ID');
        const bytes=await read('data/collection/pieces/'+id+'.json.gz');
        if (!hash(bytes).startsWith(id)) throw Error('Piece checksum mismatch: '+id);
        JSON.parse(gunzipSync(bytes));
        release.pieces[id]=await put('pieces',bytes);
    }
    for (const row of [...catalog].sort((a,b)=>a.setNumber<b.setNumber?-1:1)) {
        const id=valid(row.setNumber);
        if(row.modelUrl!=='models/'+id+'.mpd') throw Error('Unexpected source path for '+id);
        const bytes=await read(row.modelUrl);
        if (!bytes.includes('!LICENSE')) throw Error('Missing license: '+id);
        // Undo Git autocrlf for LF-only archives. Preserve mixed line endings byte for byte.
        const text=bytes.toString('utf8');
        const content=/(?<!\r)\n/.test(text) ? bytes : Buffer.from(text.replaceAll('\r\n','\n'));
        release.models[id]=await put('models',encode(content));
    }
    for (const file of sorted(await fs.readdir(path.join(base,'thumbnails')))) {
        if (!file.endsWith('.png')) continue;
        const id=valid(file.slice(0,-4));
        const bytes=await read('thumbnails/'+file);
        if (bytes.toString('ascii',1,4)!=='PNG') throw Error('Invalid thumbnail: '+id);
        release.cards[id]=await put('cards',bytes);
    }
    for (const row of models) if (!release.cards[row.id]) throw Error('Missing card: '+row.id);
    const sha=await put('releases',encode(JSON.stringify(release)));
    const summary={sha, kits:models.length, parts:seen.size, pieces:packs.size, models:catalog.length,
        thumbnails:Object.keys(release.cards).length, objects:objects.size,
        bytes:[...objects.values()].reduce((n,r)=>n+r.size,0)};
    await publishFile(path.join(out,'plan.json'),JSON.stringify(summary,null,2)+'\n');
    return {sha,release,objects,summary};
}

// Reconstruct local inputs for Blender, testing and imports. Existing files
// are never overwritten. Validate remote names and hashes before writing.
export async function restore(release, readObject, base=root) {
    if(release.version!==1) throw Error('Unknown asset release');
    let count=0;
    async function write(file,bytes) {
        const dest=path.join(base,file);
        await fs.mkdir(path.dirname(dest),{recursive:true});
        try { await fs.writeFile(dest,bytes,{flag:'wx'}); count++; }
        catch(e) { if(e.code!=='EEXIST')throw e; }
    }
    async function get(type,sha) {
        const bytes=await readObject(key(type,sha));
        if(hash(bytes)!==sha) throw Error('Restore checksum mismatch: '+sha);
        return bytes;
    }
    const groups=new Map();
    for(const [id,sha] of Object.entries(release.parts)) {
        if(!groups.has(sha))groups.set(sha,[]);
        groups.get(sha).push(valid(id));
    }
    for(const [sha,ids] of groups) {
        const docs=JSON.parse(gunzipSync(await get('kits',sha)));
        for(const id of ids) {
            if(typeof docs[id]!=='string')throw Error('Missing mesh: '+id);
            await write('data/ldraw/parts/'+id+'.json',docs[id]);
        }
    }
    for(const [id,sha] of Object.entries(release.models))
        await write('models/'+valid(id)+'.mpd',gunzipSync(await get('models',sha)));
    for(const [id,sha] of Object.entries(release.pieces)) {
        if(!/^[a-f0-9]{16}$/.test(id)||!sha.startsWith(id))throw Error('Invalid collection pack');
        await write('data/collection/pieces/'+id+'.json.gz',await get('pieces',sha));
    }
    for(const [id,sha] of Object.entries(release.cards))
        await write('thumbnails/'+valid(id)+'.png',await get('cards',sha));
    return count;
}
