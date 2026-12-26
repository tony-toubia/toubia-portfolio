// Shrinks Blender's export for the web: node pack.mjs IN.glb OUT.glb
// Needs: npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer
//
// Positions become 16-bit (0.06 mm steps), directions and masks 8-bit, then
// everything is meshopt-compressed. The skin is dropped: the game builds its own
// skeleton and only needs the joint order, kept in the scene's extras.
import { NodeIO, Accessor } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { prune, reorder, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

const [src, out] = process.argv.slice(2);
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const root = doc.getRoot();
const scene = root.getDefaultScene() || root.listScenes()[0];
if (root.listSkins().length) scene.setExtras({ joints: root.listSkins()[0].listJoints().map((j) => j.getName()) });

await doc.transform(weld());
const RANGE = 2; // metres
const pack = (a, Type, max, scale = 1) => {
  const from = a.getArray();
  const to = new Type(from.length);
  const k = a.getNormalized() ? 1 / { Uint8Array: 255, Uint16Array: 65535 }[from.constructor.name] : 1;
  for (let i = 0; i < from.length; i++) to[i] = Math.round(from[i] * k * scale * max);
  a.setArray(to).setNormalized(true);
};
for (const node of root.listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  node.setSkin(null).setScale([RANGE, RANGE, RANGE]).setTranslation([0, 0, 0]);
  scene.addChild(node);
  for (const p of mesh.listPrimitives()) {
    pack(p.getAttribute('POSITION'), Int16Array, 32767, 1 / RANGE);
    pack(p.getAttribute('NORMAL'), Int8Array, 127);
    if (p.getAttribute('COLOR_0')) {
      const a = p.getAttribute('COLOR_0');
      pack(a, Uint8Array, 255);
      const v = a.getArray();
      const n = a.getElementSize();
      const rgb = new Uint8Array(a.getCount() * 3);
      for (let i = 0; i < a.getCount(); i++) rgb.set(v.subarray(i * n, i * n + 3), i * 3);
      a.setArray(rgb).setType(Accessor.Type.VEC3);
    }
    if (p.getAttribute('TEXCOORD_0')) pack(p.getAttribute('TEXCOORD_0'), Uint16Array, 65535, 0.5); // the game doubles these
    const w = p.getAttribute('WEIGHTS_0');
    if (w) { // keep each vertex's weights adding up to exactly one
      pack(w, Uint8Array, 255);
      const v = w.getArray();
      for (let i = 0; i < v.length; i += 4) v[i] += 255 - (v[i] + v[i + 1] + v[i + 2] + v[i + 3]);
    }
  }
}
for (const node of root.listNodes()) if (!node.getMesh()) node.dispose();
await doc.transform(prune({ keepExtras: true }), reorder({ encoder: MeshoptEncoder, target: 'size' }));
doc.createExtension(KHRMeshQuantization).setRequired(true);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(out, doc);
