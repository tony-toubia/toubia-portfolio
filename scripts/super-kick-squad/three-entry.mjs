// Source of public/super-kick-squad/vendor/three.min.mjs (Three.js, MIT).
// One tree-shaken file, so the game needs no import map (older iPads lack them).
// To rebuild, in a scratch folder: npm i three esbuild, copy this file there, then
//   npx esbuild three-entry.mjs --bundle --minify --format=esm --target=es2020 --outfile=three.min.mjs
export {
  ACESFilmicToneMapping, AdditiveBlending, BackSide, Bone, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry,
  CircleGeometry, Color, ConeGeometry, CustomBlending, CylinderGeometry, DirectionalLight, DoubleSide, DynamicDrawUsage, Euler,
  ExtrudeGeometry, FogExp2, Group, HalfFloatType, HemisphereLight, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry,
  InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, NoToneMapping, OneFactor,
  OneMinusSrcAlphaFactor, PCFSoftShadowMap, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight, Points, Quaternion,
  RepeatWrapping, Scene, ShaderMaterial, Shape, Skeleton, SkinnedMesh, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
export { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
export { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
export { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
export { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
export { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
export { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
export { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
