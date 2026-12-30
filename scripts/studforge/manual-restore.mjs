// Opt-in only. Restore the specific editions listed in the local reference
// manifest. Never run from the importer, build server or web requests.
import fs from 'node:fs';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createHash,randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const cache=reference=>new URL(reference?'.cache/reference-books/':'.cache/manuals/',import.meta.url);

export function booklet(id,file,reference=false) {
    const match=/^https:\/\/assets\.prod\.dbix\.i\.lego\.com\/pdf\/(\d+)\/(\d+)\.pdf$/.exec(file.url);
    if(!match||match[1]!==String(id)||!Number.isSafeInteger(file.bytes)||file.bytes<1||file.bytes>(reference?350_000_000:300_000_000)||
        !/^[0-9a-f]{64}$/.test(file.sha256)) throw Error('Unsupported booklet record for '+id);
    return new URL(id+'-'+match[2]+'.pdf',cache(reference));
}

async function restore(id,file,offline,reference) {
    const target=booklet(id,file,reference);
    const exists=fs.existsSync(target);
    if(offline&&!exists) throw Error('Missing local booklet '+id);
    const temp=new URL(randomUUID()+'.part',target);
    const sha=createHash('sha256');
    let length=0;
    function consume(chunk) {
        length+=chunk.length;
        if(length>file.bytes) throw Error('Unexpected length for '+id);
        sha.update(chunk);
    }
    try {
        if(exists) {
            for await(const chunk of fs.createReadStream(target)) consume(chunk);
        } else {
            const res=await fetch(file.url,{redirect:'error',signal:AbortSignal.timeout(300000)});
            if(!res.ok||!res.body) throw Error('LEGO PDF unavailable for '+id+' ('+res.status+')');
            const check=new Transform({transform(chunk,encoding,done){
                try {consume(chunk);done(null,chunk);} catch(error){done(error);}
            }});
            await pipeline(Readable.fromWeb(res.body),check,fs.createWriteStream(temp,{flags:'wx'}));
        }
        if(length!==file.bytes||sha.digest('hex')!==file.sha256)
            throw Error('Edition changed for '+id+'. Recheck the printed steps before changing the manifest.');
        if(!exists) await fs.promises.link(temp,target);
        console.log('Verified',file.title,file.pages,'pages');
    } finally {
        if(!exists) await fs.promises.rm(temp,{force:true});
    }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
    const mode=process.argv[2];
    if(!['--restore','--verify'].includes(mode)) throw Error('Use --verify locally or --restore to fetch missing LEGO PDFs');
    const reference=process.argv[3]==='--reference';
    if(process.argv.length>(reference?4:3))throw Error('Only --reference is supported after the mode');
    const name=reference?'studforge-reference-books':'studforge-manuals';
    const editions=JSON.parse(fs.readFileSync(new URL('../../docs/'+name+'.json',import.meta.url),'utf8'));
    await fs.promises.mkdir(cache(reference),{recursive:true});
    for(const {id,files} of editions) for(const file of files) await restore(id,file,mode==='--verify',reference);
}
