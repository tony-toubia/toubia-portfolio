// Render library previews with the same part builder used by the viewer.
import fs from 'node:fs/promises';
import {renderThumbnail} from './thumbnail.mjs';
import {publishFile} from './publish-file.mjs';
import {loadLibrary,root} from './library-scenes.mjs';
const {index,ideas,sceneFor}=await loadLibrary();
const repaired=JSON.parse(await fs.readFile('docs/studforge-frame-repair.json','utf8')).kits.map(k=>k.id);
const selection=process.argv.indexOf('--only'),selected=selection<0?null:new Set((process.argv[selection+1]||'').split(',').filter(Boolean));
const all=process.argv.includes('--all');
if(selected&&!selected.size)throw new Error('--only needs comma-separated kit or starter IDs');
const reportPath='docs/studforge-thumbnail-report.json';
let report={renderer:'viewer-parts-with-source-placement',kits:{}};
try{report=JSON.parse(await fs.readFile(reportPath,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
let cards={};
try{cards=JSON.parse(await fs.readFile('docs/studforge-blender/cards.json','utf8')).cards;}catch(e){if(e.code!=='ENOENT')throw e;}
async function render(id){
 const {scene,parts,rendered,unavailable}=await sceneFor(id);
 await renderThumbnail(scene,id,0,root,{linearColors:true});
 report.kits[id]={parts,rendered,unavailableGeometry:unavailable};
 if(unavailable.length)console.log('Omitted unavailable preview geometry for '+id+': '+unavailable.join(', '));
 await publishFile(reportPath,JSON.stringify(report,null,2)+'\n');
}
let generated=0;
for(const row of index.models){
 row.thumbnail ||= 'thumbnails/'+row.id+'.png';
 let missing=false;try{await fs.access(root+'/'+row.thumbnail);}catch(e){if(e.code!=='ENOENT')throw e;missing=true;}
 // A Blender card already uses the repaired geometry. Only an explicit request replaces it.
 if(all||missing||(repaired.includes(row.id)&&!cards[row.id])||selected?.has(row.id)){
  await render(row.id);generated++;
  console.log('Rendered '+row.id+' ('+generated+')');
 }
}
for(const idea of ideas){
 let missing=false;try{await fs.access(root+'/thumbnails/'+idea.id+'.png');}catch(e){if(e.code!=='ENOENT')throw e;missing=true;}
 if(all||missing||selected?.has(idea.id)){await render(idea.id);generated++;}
}
await publishFile(root+'/data/omr/index.json',JSON.stringify(index));
await publishFile(reportPath,JSON.stringify(report,null,2)+'\n');
console.log(`All ${index.models.length} kits and ${ideas.length} starter ideas have previews; rendered ${generated} images.`);
