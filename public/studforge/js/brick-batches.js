// Keep the authoritative meshes in the scene graph for raycasting, rigging, instructions,
// snapshots and tray layouts. Substitute draw batches only for the duration of a frame.
window.StudForgeBatches = class StudForgeBatches {
    constructor(parent,meshes,renderer) {
        this.parent=parent;
        this.groups=[];
        if (renderer && !renderer.capabilities.isWebGL2 && !renderer.extensions.has('ANGLE_instanced_arrays')) return;
        const byType=new Map();
        meshes.forEach((m,index)=>{
            // Transparent objects require per-object sorting. Three does not support
            // negative-determinant instance matrices, e.g. mirrored LDraw parts.
            if(m.material.transparent || m.scale.x*m.scale.y*m.scale.z<=0) return;
            const abs=m.material.userData.finish==='plastic' && !m.material.metalness;
            const key=m.geometry.id+':'+(abs?'abs'+m.material.side:m.material.id);
            if(!byType.has(key)) byType.set(key,[]);
            byType.get(key).push({m,index,original:m.material});
        });
        for(const items of byType.values()) {
            if(items.length<2) continue;
            const first=items[0].m;
            // Use a white base so vColor carries the linear ABS dye, including its
            // batch variation. Special finishes stay in their own material groups.
            const material=first.material.clone();
            material.color.setRGB(1,1,1);
            if(material.normalMap) window.StudForgeABS.coat(material);
            const batch=new THREE.InstancedMesh(first.geometry,material,items.length);
            batch.castShadow=first.castShadow;
            batch.receiveShadow=first.receiveShadow;
            batch.frustumCulled=false;
            batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            batch.visible=false;
            const tint=new THREE.Color();
            for(const item of items) {
                const jitter=(Math.sin((item.index+1)*78.233)*.015);
                item.tint=tint.setRGB(1+jitter,1+jitter*.87,1+jitter*.76).clone().multiply(item.original.color);
            }
            batch.setColorAt(0,tint);
            batch.instanceColor.setUsage(THREE.DynamicDrawUsage);
            parent.add(batch);
            this.groups.push({items,batch,slots:[]});
        }
    }
    begin() {
        for(const {items,batch,slots} of this.groups) {
            batch.material.envMapIntensity=items[0].original.envMapIntensity;
            let count=0, changed=false;
            for(const item of items) {
                const m=item.m;
                if(!m.visible || m.parent!==this.parent || m.material!==item.original ||
                    m.geometry!==batch.geometry || m.layers.mask!==1 || m.castShadow!==batch.castShadow) continue;
                // A layer mask skips the parent surface without suppressing printed child meshes.
                item.mask=m.layers.mask;
                m.layers.mask=0;
                if(m.matrixAutoUpdate) m.updateMatrix();
                const src=m.matrix.elements, dst=batch.instanceMatrix.array;
                let dirty=slots[count]!==item;
                for(let i=0;!dirty && i<16;i++) dirty=Math.fround(src[i])!==dst[count*16+i];
                if(dirty) {
                    batch.setMatrixAt(count,m.matrix);
                    batch.setColorAt(count,item.tint);
                    changed=true;
                }
                slots[count++]=item;
            }
            batch.count=count;
            batch.visible=count>0;
            if(changed) batch.instanceMatrix.needsUpdate=batch.instanceColor.needsUpdate=true;
        }
    }
    end() {
        for(const {items,batch} of this.groups) {
            batch.visible=false;
            for(const item of items) if(item.mask) {
                item.m.layers.mask=item.mask;
                item.mask=0;
            }
        }
    }
    dispose() {
        for(const {batch} of this.groups) {
            this.parent.remove(batch);
            batch.dispose();
            batch.material.dispose();
        }
        this.groups.length=0;
    }
};
