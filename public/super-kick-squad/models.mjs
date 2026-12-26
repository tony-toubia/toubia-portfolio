// Super Kick Squad — loads the Blender-made parts in models/squad.glb.
// Built by scripts/super-kick-squad/blender (see the README there).
// Vertex colours: R is baked ambient occlusion, G and B are paint masks.

import { BufferAttribute, BufferGeometry, GLTFLoader, MeshoptDecoder } from './vendor/three.min.mjs';

export const parts = {}; // name -> geometry, in metres, in the pose it was sculpted in
export let jointNames = [];

export async function loadModels(url = new URL('./models/squad.glb', import.meta.url).href) {
  await MeshoptDecoder.ready;
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  scene.updateMatrixWorld(true);
  jointNames = scene.userData.joints;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const src = o.geometry;
    const geo = new BufferGeometry();
    // The file stores small integers; unpack them so parts can be merged.
    const unpack = (name, size) => {
      const a = src.attributes[name];
      const out = new Float32Array(a.count * size);
      for (let i = 0; i < a.count; i++) for (let j = 0; j < size; j++) out[i * size + j] = a.getComponent(i, j);
      geo.setAttribute(name, new BufferAttribute(out, size));
    };
    unpack('position', 3);
    unpack('normal', 3);
    unpack('color', 3);
    if (src.attributes.uv) {
      unpack('uv', 2);
      geo.attributes.uv.array.forEach((v, i, a) => { a[i] = v * 2; }); // stored at half size, as some run past 1
    }
    if (src.attributes.skinWeight) {
      unpack('skinWeight', 4);
      geo.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(geo.attributes.position.count * 4), 4));
      for (let i = 0; i < geo.attributes.skinIndex.count * 4; i++) geo.attributes.skinIndex.array[i] = src.attributes.skinIndex.getComponent(i >> 2, i & 3);
    }
    geo.setIndex(Array.from(src.index.array));
    geo.applyMatrix4(o.matrixWorld);
    parts[o.name] = geo;
    src.dispose();
  });
}
