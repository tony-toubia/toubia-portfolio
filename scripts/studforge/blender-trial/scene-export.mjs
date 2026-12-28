// Write one Three.js scene as shared float32 meshes plus JSON transforms, materials and camera.
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../../../public/studforge/vendor/three.module.js';
export async function exportScene(scene,id,dir,{linearColors=true}={}){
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
const bin=Buffer.concat(chunks);
await fs.writeFile(dir+'/'+id+'.bin',bin);
const center=box.getCenter(new THREE.Vector3());let w=0,h=0;
for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
 const p=new THREE.Vector3(x,y,z).sub(center);
 w=Math.max(w,Math.abs(p.dot(right))*2);h=Math.max(h,Math.abs(p.dot(up))*2);
}
const scale=Math.min(540/w,420/h);
const camera={center:center.toArray(),direction:direction.toArray(),up:up.toArray(),right:right.toArray(),width:640/scale};
console.log(id,triangleCount,instances.length,'instances',geometries.length,'unique meshes',materials.length,'materials',offset,'bytes',camera);
const json=JSON.stringify({id,materials,geometries,instances,camera});
await fs.writeFile(dir+'/'+id+'.json',json);
return {triangles:triangleCount,hash:createHash('sha256').update(json).update(bin).digest('hex')};
}
