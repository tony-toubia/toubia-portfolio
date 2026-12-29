// Optional one-time replay for kits that predate the packed MPD importer.
// Keep both raw downloads and replay output outside the served library.
import fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const cache = new URL('.cache/legacy-guide/',import.meta.url);
const base = new URL('../../public/studforge/data/omr/',import.meta.url);
const read = async file => JSON.parse(await fs.readFile(file,'utf8'));
const modern = new Set((await read(new URL('../../models/catalog.json',base))).map(e=>e.setNumber));
const selection = [];
await fs.mkdir(new URL('files/',cache),{recursive:true});
for (const {file,id} of (await read(new URL('index.json',base))).models) {
    if (modern.has(id)) continue;
    if (!/^[\w-]+$/.test(id) || file !== id+'.json') throw Error('Invalid legacy model '+id);
    const data = await read(new URL(file,base));
    const {file:name,download,url,licenceLine,authors} = data.source;
    if (!/^[\w-]+\.mpd$/i.test(name) || download !== 'https://library.ldraw.org/library/omr/'+name)
        throw Error('Unexpected source for '+id);
    const dest = new URL('files/'+name,cache);
    try { await fs.access(dest); } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        const response = await fetch(download,{redirect:'error',signal:AbortSignal.timeout(30000),
            headers:{'User-Agent':'StudForge-library/2.0 (assembly guide rebuild; sequential cached requests)'}});
        if (!response.ok) throw Error(id+' download failed '+response.status);
        const chunks = [];
        let size = 0;
        for await (const chunk of response.body) {
            size += chunk.length;
            if (size > 20_000_000) throw Error('Oversize MPD for '+id);
            chunks.push(chunk);
        }
        const bytes = Buffer.concat(chunks);
        if (!/^1\s+\S+\s+[-\d.]+.*\.(?:dat|ldr)\s*$/im.test(bytes.toString('latin1')))
            throw Error('Invalid MPD for '+id);
        await fs.writeFile(dest,bytes,{flag:'wx'});
        await delay(700);
    }
    selection.push({id,name:data.name,year:data.year,theme:data.theme,subject:data.subject,
        file:name,url:download,setPage:url,licence:licenceLine,authors});
}
await fs.writeFile(new URL('selection.json',cache),JSON.stringify(selection));
const local = name => fileURLToPath(new URL(name,import.meta.url));
execFileSync(process.execPath,[local('../ldraw/omr-convert.mjs'),'--guide-traces',
    '--cache',fileURLToPath(cache),'--lib',local('.cache/ldraw'),'--out',fileURLToPath(new URL('output/',cache))],
    {windowsHide:true,stdio:['ignore','ignore','inherit']});
const replay = await read(new URL('output/index.json',cache));
if (replay.models.length !== selection.length) throw Error('Incomplete legacy guide replay');
console.log('Restored assembly data for',selection.length,'legacy models.');
