import fs from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';
import * as THREE from '../../../public/studforge/vendor/three.module.js';
import {previewScene} from '../preview-scene.mjs';
import {packModel, optimizeBundle, prepareVisualReferences,completeLegacyColors} from '../pipeline-core.mjs';
import {loadPackedModel} from '../../../public/studforge/js/ldraw-model.js';
import {exportScene} from './scene-export.mjs';
import {renderThumbnail} from '../thumbnail.mjs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('../../../',import.meta.url)));
const dir=path.resolve('.cache/studforge-render');
const root='public/studforge',cache='scripts/studforge/.cache', id=process.argv[2];
if(!['10179-1','21318-1','76139-1'].includes(id))throw Error('Choose one trial set number including -1');
await fs.mkdir(dir+'/thumbnails',{recursive:true});
async function kit(){
 if(id==='10179-1'){
  const library=cache+'/ldraw';
  const original=await fs.readFile(cache+'/batch/'+id+'.source','utf8');
  const saved=new Map();
  const readPart=async ref=>{
    if(saved.has(ref))return saved.get(ref);
    for(const folder of ref.startsWith('s/')?['parts']:/^(48|8)\//.test(ref)?['p']:['parts','p']){
      try {const data=await fs.readFile(path.join(library,folder,ref),'utf8');saved.set(ref,data);return data;}
      catch(err){if(err.code!=='ENOENT')throw err;}
    }
    throw Object.assign(new Error('Missing dependency '+ref),{code:'ENOENT'});
  };
  const bundle=await packModel(original,id+'.ldr',readPart);
  const packed=await optimizeBundle(bundle,readPart);
  const prepared=prepareVisualReferences(packed.packed,bundle.metadata);
  const {config}=completeLegacyColors(await fs.readFile(root+'/models/LDConfig.ldr','utf8'),prepared.text);
  globalThis.ProgressEvent ||= class {constructor(type,values){this.type=type;Object.assign(this,values);}};
  console.log('Loading offline Falcon from OMR',bundle.author,bundle.license);
  const {source}=await loadPackedModel(prepared.text.replace(/^[25]\s.*(?:\r?\n|$)/gm,''),config,{smoothNormals:false});
  source.rotation.set(Math.PI,0,0);source.scale.setScalar(.05);source.updateMatrixWorld(true);
  return source;
 }
 const context=vm.createContext({console,THREE,setTimeout});context.window=context;
 context.fetch=async url=>{try{const t=await fs.readFile(root+'/'+url,'utf8');return {ok:true,json:async()=>JSON.parse(t)};}catch(e){if(e.code!=='ENOENT')throw e;return {ok:false}}};
 for(const file of ['colors','ldraw-palette','parts-catalog','brick-builder','forge-grid','forge-modules','blueprint','forge-builders','forge-builders-2','forge-builders-3','models-db','generator','omr'])vm.runInContext(await fs.readFile(root+'/js/'+file+'.js','utf8'),context);
 const model=context.FORGE.omr.expand(JSON.parse(await fs.readFile(root+'/data/omr/'+id+'.json','utf8')));
 const builder=new context.BrickBuilder({quality:'high'});
 await context.BrickBuilder.preload(model.bricks.map(b=>b.geometryId||b.partId));
 const missing=model.bricks.filter(b=>b.baked&&!context.BrickBuilder.isBaseplate(b)&&!context.BrickBuilder.bakedCache.get(context.BrickBuilder.bakedId(b.geometryId||b.partId)));
 if(missing.length) throw new Error('Unavailable geometry '+missing.length);
 return previewScene(model,builder,context.LEGO_PARTS);
}
const scene=await kit();
const linearColors=id!=='10179-1';
await exportScene(scene,id,dir,{linearColors});
await renderThumbnail(scene,id,0,dir,{linearColors});
if(linearColors)console.log('Same file as production:',(await fs.readFile(dir+'/thumbnails/'+id+'.png')).equals(await fs.readFile(root+'/thumbnails/'+id+'.png')));
await renderThumbnail(scene,id+'-xl',0,dir,{linearColors,multiplier:5});
