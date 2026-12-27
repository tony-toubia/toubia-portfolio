/**
 * Loads creature models made in Blender (models/<id>.glb).
 *
 * Any .glb works if it has one skinned mesh, rests in the pose of the matching
 * skeleton in models.js, and uses the same bone names. If a file is missing or
 * blocked, the generated model from models.js is used instead.
 */
const BAKED_IDS = ['cindermaw', 'stormveil', 'duskreaver', 'cragback', 'assault', 'trapper', 'medic', 'support', 'small', 'medium', 'large', 'ridgefang', 'tuskhulk', 'fernclaw'];

class BakedModel {
    constructor(gltf) {
        gltf.scene.updateMatrixWorld(true);
        let mesh = null;
        gltf.scene.traverse(o => { if (o.isSkinnedMesh && !mesh) mesh = o; });
        if (!mesh) throw new Error('No skinned mesh in model');
        this.geometry = mesh.geometry;
        // glTF binds vertices through the skeleton, so the node transform is not used.
        const src = mesh.skeleton.bones, at = src.map((b, i) => new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i].clone().invert()));
        this.bones = src.map((b, i) => ({ name: b.name, parent: src.indexOf(b.parent), at: at[i] }));
        const m = mesh.material;
        this.maps = { map: m.map, normal: m.normalMap, orm: m.roughnessMap };
        for (const t of Object.values(this.maps)) { if (!t) throw new Error('Model is missing a texture'); t.anisotropy = 4; }
        m.dispose();
        this.geometry.computeBoundingSphere();
    }

    /**
     * Fresh skeleton. Bones get their rest positions but no rest rotation,
     * because the procedural animation sets rotations outright.
     */
    instance(material) {
        const list = this.bones.map(b => { const o = new THREE.Bone(); o.name = b.name; return o; }), bones = {}, root = new THREE.Group();
        this.bones.forEach((b, i) => {
            const p = this.bones[b.parent];
            list[i].position.copy(b.at); if (p) list[i].position.sub(p.at);
            list[i].userData.rest = list[i].position.clone();
            (p ? list[b.parent] : root).add(list[i]);
            bones[b.name] = list[i];
        });
        const mesh = new THREE.SkinnedMesh(this.geometry, material);
        root.updateMatrixWorld(true);
        mesh.add(root);
        mesh.bind(new THREE.Skeleton(list));
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        return { mesh, bones };
    }
}

/** Decodes textures straight from the file's bytes, which also works where blob: URLs are blocked. */
const embeddedImages = parser => ({
    name: 'EXT_texture_webp',                         // same name as the loader's own handler, so this one replaces it
    loadTexture(index) {
        const def = parser.json.textures[index], source = def.extensions && def.extensions.EXT_texture_webp ? def.extensions.EXT_texture_webp.source : def.source, img = parser.json.images[source];
        if (img.bufferView === undefined) return null;
        return parser.getDependency('bufferView', img.bufferView)
            .then(data => createImageBitmap(new Blob([data], { type: img.mimeType }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
            .then(b => (Models.small ? createImageBitmap(b, { resizeWidth: b.width >> 1, resizeHeight: b.height >> 1, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) : b))
            .then(bitmap => {
                const t = new THREE.Texture(bitmap);
                t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
                parser.associations.set(t, { textures: index });
                return t;
            });
    }
});

/** Resolves once the model is ready, whichever kind it turns out to be. */
Models.load = async function (id) {
    if (!BAKED_IDS.includes(id)) return this.get(id);
    this.pending = this.pending || {};
    this.pending[id] = this.pending[id] || (async () => {
        try {
            const res = await fetch(`${Models.path}${id}.glb`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const loader = new THREE.GLTFLoader();
            loader.register(embeddedImages);
            const model = new BakedModel(await loader.parseAsync(await res.arrayBuffer(), ''));
            this.cache[id] = model;
        } catch (e) { console.warn(`Using the generated model for ${id}:`, e.message); }
        return this.get(id);
    })();
    return this.pending[id];
};
Models.path = 'models/';
Models.small = false;          // half-size textures, set on the low graphics setting
