import fs from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';
import * as THREE from '../../../public/studforge/vendor/three.module.js';
import {previewScene} from '../preview-scene.mjs';
import {packModel, optimizeBundle, prepareVisualReferences,completeLegacyColors} from '../pipeline-core.mjs';
import {loadPackedModel} from '../../../public/studforge/js/ldraw-model.js';
import {renderThumbnail} from '../thumbnail.mjs';
import {createHash} from 'node:crypto';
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
scene.updateMatrixWorld(true);
const geometries=[], instances=[],materials=[],matKeys=new Map(),geometryKeys=new Map(),seen=new Map();
const chunks=[];
const box=new THREE.Box3();
let triangleCount=0, offset=0;
const direction=new THREE.Vector3(5,3.5,7).normalize(),right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),direction).normalize(),up=new THREE.Vector3().crossVectors(direction,right);
function materialIndex(m){
 const col=m.color.clone();
 if(!linearColors) col.convertSRGBToLinear();
 const item={col:col.toArray(),metal:m.metalness||0,rough:m.roughness||0.3,glass:m.transparent&&m.opacity>0?m.transmission||1-m.opacity:0};
 const key=JSON.stringify(item);
 if(!matKeys.has(key)){matKeys.set(key,materials.length);materials.push(item);}
 return matKeys.get(key);
}
scene.traverseVisible(mesh=>{
 if(!mesh.isMesh)return;
 const g=mesh.geometry, pos=g.attributes.position, idx=g.index;
 if(!pos?.count)return;
 g.computeBoundingBox();box.union(g.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
 let batches=seen.get(g);
 if(!batches){
   batches=[];seen.set(g,batches);
   for(const group of g.groups.length?g.groups:[{start:0,count:idx?idx.count:pos.count,materialIndex:0}]){
     if(!group.count)continue;
     const count=Math.min(group.count,(idx?idx.count:pos.count)-group.start);
     const arr=new Float32Array(count*3);
     for(let i=0;i<count;i++){
        const k=idx?idx.getX(group.start+i):group.start+i;
        arr[i*3]=pos.getX(k);arr[i*3+1]=pos.getY(k);arr[i*3+2]=pos.getZ(k);
     }
     const hash=createHash('sha256').update(arr).digest('hex');
     if(!geometryKeys.has(hash)){
        geometryKeys.set(hash,geometries.length);
        chunks.push(Buffer.from(arr.buffer));
        geometries.push({offset,count:arr.length/3});offset+=arr.byteLength;
     }
     batches.push({geo:geometryKeys.get(hash),slot:group.materialIndex||0});
   }
 }
 for(const {geo,slot} of batches){
    const m=Array.isArray(mesh.material)?mesh.material[slot]:mesh.material;
    if(!m?.visible||m.opacity<=0)continue;
    instances.push([geo,materialIndex(m),...mesh.matrixWorld.elements]);
    triangleCount+=geometries[geo].count/3;
 }
});
await fs.writeFile(dir+'/'+id+'.bin',Buffer.concat(chunks));
const center=box.getCenter(new THREE.Vector3());let w=0,h=0;
for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
 const p=new THREE.Vector3(x,y,z).sub(center);
 w=Math.max(w,Math.abs(p.dot(right))*2);h=Math.max(h,Math.abs(p.dot(up))*2);
}
const scale=Math.min(540/w,420/h);
const camera={center:center.toArray(),direction:direction.toArray(),up:up.toArray(),right:right.toArray(),width:640/scale};
console.log(id,triangleCount,instances.length,'instances',geometries.length,'unique meshes',materials.length,'materials',offset,'bytes',camera);
await fs.writeFile(dir+'/'+id+'.json',JSON.stringify({id,materials,geometries,instances,camera}));
await renderThumbnail(scene,id,0,dir,{linearColors});
if(linearColors)console.log('Same file as production:',(await fs.readFile(dir+'/thumbnails/'+id+'.png')).equals(await fs.readFile(root+'/thumbnails/'+id+'.png')));
await renderThumbnail(scene,id+'-xl',0,dir,{linearColors,multiplier:5});
