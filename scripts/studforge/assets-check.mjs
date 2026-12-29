import fs from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {cache,root} from './assets-build.mjs';
import worker from './delivery-worker.mjs';
const json=async file=>JSON.parse(await fs.readFile(file));
const {sha}=await json(cache+'/plan.json');
const {models}=await json(root+'/data/omr/index.json');
// Exercise the actual browser loader through the Worker, replacing the
// storage binding with staged files. All checks run without network access.
let packs=0,manifests=0,inspected=0,local=0,max=0,largest;
const mock={ASSETS:{get:async file=>{
    if(file.includes('/kits/'))packs++;
    else if(file.includes('/releases/'))manifests++;
    return {body:await fs.readFile(cache+'/'+file)};
}}};
const ctx=vm.createContext({document:{addEventListener(){}},Blob,crypto,Response,AbortSignal,DecompressionStream,
    fetch:async (url,options)=>{
        if(url.startsWith('https://'))return worker.fetch(new Request(url,options),mock);
        if(!url.endsWith('manifest.json'))local++;
        return new Response(await fs.readFile(root+'/'+url));
    }});
ctx.window=ctx;
ctx.StudForgeRelease={sha,origin:'https://assets.example.org',cards:{},remoteOnly:true};
for(const f of ['asset-loader.js','brick-builder.js'])vm.runInContext(await fs.readFile(root+'/js/'+f,'utf8'),ctx);
const b=ctx.BrickBuilder;
// Validate the deserialized documents here. The rendering suite tests Three.js.
b.buildBaked=doc=>Array.isArray(doc.v)&&Array.isArray(doc.i);
for(const m of models){
    const def=await json(root+'/data/omr/'+m.file);
    const ids=new Set(def.parts.filter(p=>p[3]!=='baseplate').map(p=>p[4]||p[0]));
    b.bakedCache.clear();
    await b.preload([...ids],m.id);
    for(const id of ids)assert.equal(b.bakedCache.get(b.bakedId(id)),true,m.id+' '+id);
    if(ids.size>max){max=ids.size;largest=m.name;}
    inspected+=ids.size;
}
console.log({kits:models.length,packs,manifests,inspected,local,max,largest});
assert.equal(local,0);
assert.equal(manifests,1);
assert(packs<=models.length);
