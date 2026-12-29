// Render library cards with the Blender studio from the trial, staged for review before publishing.
// node scripts/studforge/blender-library.mjs [--only 76139-1,dragon] [--force] [--publish]
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import {exportScene} from './blender-trial/scene-export.mjs';
import {publishFile} from './publish-file.mjs';
import {afterImport,requireLibrary} from './assets.mjs';
process.chdir(fileURLToPath(new URL('../../',import.meta.url)));
await requireLibrary();
const {loadLibrary,root}=await import('./library-scenes.mjs');
const cache=path.resolve('.cache/studforge-render'),staged=cache+'/cards',review=cache+'/review',reportPath='docs/studforge-blender/cards.json';
const flag=name=>process.argv.includes(name),at=process.argv.indexOf('--only');
const only=at<0?null:new Set((process.argv[at+1]||'').split(',').filter(Boolean));
if(only&&!only.size)throw new Error('--only needs comma-separated kit or starter IDs');
const sha=data=>createHash('sha256').update(data).digest('hex');
const read=async(file,...options)=>{try{return await fs.readFile(file,...options);}catch(e){if(e.code!=='ENOENT')throw e;return null;}};
const report=JSON.parse(await read(reportPath,'utf8')||'{"renderer":"blender-cycles","cards":{}}');
const state=JSON.parse(await read(staged+'/state.json','utf8')||'{}');
await fs.mkdir(staged,{recursive:true});await fs.mkdir(review,{recursive:true});
const saveState=()=>publishFile(staged+'/state.json',JSON.stringify(state,null,2)+'\n');
const {index,ideas,sceneFor}=await loadLibrary();
const names=new Map([...index.models,...ideas].map(m=>[m.id,m.name]));
for(const id of only||[])if(!names.has(id))throw new Error('Unknown kit or starter: '+id);
const ids=[...names.keys()].filter(id=>!only||only.has(id));
const studio=sha(await fs.readFile('scripts/studforge/blender-trial/studio.py'));

// 1. Export geometry. A card is current when its scene, studio and published file are all unchanged.
const pending=[],keys={};
for(const id of ids){
 const {scene}=await sceneFor(id);
 const {hash,triangles}=await exportScene(scene,id,cache,{linearColors:true});
 const key=sha(hash+studio),current=await read(root+'/thumbnails/'+id+'.png');
 keys[id]={key,triangles};
 const live=report.cards[id]?.key===key&&current&&sha(current)===report.cards[id].sha256;
 const ready=state[id]?.key===key&&await read(staged+'/'+id+'.png');
 if(live&&!flag('--force')){delete keys[id];await clean(id);}
 else if(ready&&!flag('--force'))await clean(id);
 else pending.push(id);
}
async function clean(id){for(const end of ['.bin','.json'])await fs.rm(cache+'/'+id+end,{force:true});}
console.log(`${ids.length} selected, ${Object.keys(keys).length} changed, ${pending.length} to render`);

// 2. Render in one Blender process, staging each card as it finishes so an interrupted run resumes.
async function stage(id){
 const png=await sharp(cache+'/'+id+'-card.png').resize(320,250,{kernel:'lanczos3'}).png({compressionLevel:9}).toBuffer();
 const {channels}=await sharp(png).stats();
 if(channels[3].max<200)throw new Error('Empty Blender card: '+id);
 await publishFile(staged+'/'+id+'.png',png);
 state[id]={key:keys[id].key};await saveState();await clean(id);
}
if(pending.length)await new Promise((resolve,reject)=>{
 const child=spawn(process.env.PYTHON||(process.platform==='win32'?'python':'python3'),['scripts/studforge/blender-trial/studio.py','--library',...pending],{stdio:['ignore','pipe','inherit']});
 let rest='',work=Promise.resolve(),done=0;
 child.stdout.on('data',data=>{
  const lines=(rest+data).split(/\r?\n/);rest=lines.pop();
  for(const line of lines){
   const id=line.match(/^CARD (\S+)/)?.[1];
   if(id){work=work.then(()=>stage(id));work.catch(()=>child.kill());console.log('Rendered',id,`(${++done}/${pending.length})`);}
  }
 });
 child.on('error',reject);
 child.on('close',code=>work.then(()=>code||done!==pending.length?reject(new Error(`Blender stopped after ${done} of ${pending.length} cards`)):resolve(),reject));
});

// 3. Before and after sheets on the library's own card background.
const changed=ids.filter(id=>keys[id]);
for(const old of await fs.readdir(review))await fs.rm(review+'/'+old);
const cols=3,rows=6,cw=660,ch=290;
for(let page=0;page*cols*rows<changed.length;page++){
 const list=changed.slice(page*cols*rows,(page+1)*cols*rows),layers=[];
 for(const [i,id] of list.entries()){
  const left=i%cols*cw+10,top=Math.floor(i/cols)*ch+30;
  const before=await read(root+'/thumbnails/'+id+'.png');
  if(before)layers.push({input:before,left,top});
  layers.push({input:staged+'/'+id+'.png',left:left+320,top});
  layers.push({input:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="24"><text y="17" font-family="Arial" font-size="15" fill="#fff">${id} · ${String(names.get(id)).replace(/[<&>]/g,'')}</text></svg>`),left,top:top-26});
 }
 await sharp({create:{width:cols*cw,height:Math.ceil(list.length/cols)*ch,channels:3,background:'#1b2230'}}).composite(layers).jpeg({quality:88}).toFile(`${review}/${String(page+1).padStart(2,'0')}.jpg`);
}
console.log(changed.length?`Review ${changed.length} cards in ${path.relative('.',review)}`:'Every selected card is current');

// 4. Publishing is a separate, explicit choice.
if(flag('--publish')){
 for(const id of changed){
  const png=await fs.readFile(staged+'/'+id+'.png');
  await publishFile(root+'/thumbnails/'+id+'.png',png);
  report.cards[id]={key:keys[id].key,sha256:sha(png),triangles:keys[id].triangles};
 }
 report.cards=Object.fromEntries(Object.entries(report.cards).sort(([a],[b])=>a.localeCompare(b,'en',{numeric:true})));
 await publishFile(reportPath,JSON.stringify(report,null,1)+'\n');
 console.log(`Published ${changed.length} cards`);
 if(changed.length) await afterImport();
}
