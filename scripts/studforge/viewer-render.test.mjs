import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Exercise the classic Three build actually served by index.html, not the
// separately versioned module used for offline previews.
const context = vm.createContext({ console, URLSearchParams, studForgeAudio: { playBrickSnap() {} } });
context.self = context.window = context;
for (const file of ['vendor/three.min.js', 'js/brick-builder.js', 'js/contact-pass.js', 'js/viewer.js']) {
    vm.runInContext(fs.readFileSync('public/studforge/' + file, 'utf8'), context, { filename: file });
}
const { THREE, StudForgeViewer: Viewer, StudForgeContactPass: Contacts } = context;

function renderHarness() {
    const gl = {
        FRAMEBUFFER_COMPLETE: 1, checkFramebufferStatus: () => 1,
        getInternalformatParameter: () => new Int32Array([4]),
    };
    const draws = [];
    const renderer = {
        domElement: { width: 960, height: 540 }, capabilities: { isWebGL2: true },
        shadowMap: { autoUpdate: true }, getContext: () => gl, target: null,
        getRenderTarget() { return this.target; },
        setRenderTarget(t) { this.target = t; },
        render(scene) { draws.push({scene, target: this.target, auto: this.shadowMap.autoUpdate}); },
    };
    const viewer = Object.assign(Object.create(Viewer.prototype), {
        scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(42, 16/9, .1, 500),
        renderer, quality: 'high', activeModel: {}, contactPass: Contacts.create(renderer, 'high'),
    });
    return { gl, renderer, viewer, draws };
}

test('studio finishes apply once, including double-sided clones, without mutating palette or metal', () => {
    const palette = context.LEGO_COLORS = {
        BLACK: {hex:'#1B2A34'}, METAL: {hex:'#888888',category:'Metallic'},
        CLEAR: {hex:'#eeeeee',category:'Transparent'},
    };
    const {viewer} = renderHarness();
    const builder = viewer.brickBuilder = new context.BrickBuilder();
    const body = builder.getMaterial('BLACK'), twin = builder.bakedMaterial('BLACK');
    const tire = builder.bakedMaterial('BLACK', 'rubber'), glass = builder.bakedMaterial('CLEAR');
    const metal = builder.getMaterial('METAL'), original = metal.clone();
    viewer.finishMaterials();
    const rgb = body.color.toArray();
    assert.deepEqual(twin.color.toArray(), rgb);
    assert.ok(tire.roughness > body.roughness && tire.clearcoat === 0);
    assert.equal(glass.depthWrite, false);
    assert.ok(glass.transmission > 0);
    assert.equal(metal.metalness, original.metalness);
    assert.equal(metal.roughness, original.roughness);
    viewer.setEnvIntensity(.3);
    viewer.finishMaterials();
    assert.deepEqual(body.color.toArray(), rgb);
    assert.equal(tire.envMapIntensity, tire.userData.envBase * .3);
    assert.equal(palette.BLACK.hex, '#1B2A34');
});

test('camera-only frames use one model draw, reuse the depth target and preserve external render settings', () => {
    const { viewer, draws, renderer } = renderHarness();
    viewer.renderFrame();
    const pass = viewer.contactPass, target = pass.target;
    assert.equal(draws.length, 2);
    assert.equal(draws[0].scene, viewer.scene);
    assert.equal(draws[0].auto, false);
    assert.equal(draws[0].target, target);
    assert.equal(draws[1].scene, pass.scene);
    assert.equal(draws[1].target, null);
    assert.equal(renderer.shadowMap.autoUpdate, true);
    assert.equal(target.texture.encoding, THREE.sRGBEncoding);
    assert.equal(target.depthTexture.type, THREE.UnsignedIntType);
    viewer.camera.setViewOffset(960, 540, 0, 48, 960, 540);
    viewer.renderFrame();
    assert.equal(pass.target, target);
    assert.ok(pass.uniforms.inverseProjection.value.equals(viewer.camera.projectionMatrixInverse));
    let disposed = false;
    target.addEventListener('dispose', () => { disposed = true; });
    renderer.domElement.width = 540;
    viewer.renderFrame();
    assert.ok(disposed);
    assert.equal(pass.target.width, 540);
    viewer.partsTray = true;
    viewer.renderFrame();
    assert.equal(draws.at(-1).scene, viewer.scene);
    assert.equal(draws.at(-1).target, null);
    pass.dispose();
});

test('lite, WebGL1, unsupported samples, oversized or incomplete targets use direct rendering', () => {
    const {gl, renderer, viewer, draws} = renderHarness();
    assert.equal(Contacts.create(renderer, 'lite'), null);
    renderer.capabilities.isWebGL2 = false;
    assert.equal(Contacts.create(renderer, 'high'), null);
    renderer.capabilities.isWebGL2 = true;
    gl.getInternalformatParameter = () => [2];
    assert.equal(Contacts.create(renderer, 'high'), null);
    renderer.domElement.width = 5000;
    viewer.renderFrame();
    assert.equal(viewer.contactPass.target, null);
    renderer.domElement.width = 400;
    gl.checkFramebufferStatus = () => 0;
    viewer.renderFrame();
    viewer.renderFrame();
    assert.equal(viewer.contactPass.target, null);
    assert.equal(draws.length, 3);
    assert.ok(draws.every(d => d.scene === viewer.scene && d.target === null));
});

test('lamp follows tall models and step and explode changes invalidate cached shadows', () => {
    const { viewer, renderer } = renderHarness();
    Object.assign(viewer, {height:60, extent:66, container:{clientHeight:540}, maxLayer:1,
        centre:{x:0,z:0}, brickMeshes:[{userData:{layer:1, originalPosition:new THREE.Vector3()},position:new THREE.Vector3()}]});
    viewer.initLighting();
    viewer.fitShadow(60);
    assert.equal(viewer.keyLight.target.position.y, 30);
    assert.ok(viewer.rimLight.position.y > 0);
    assert.ok(viewer.framingRadius() > 66 * 1.55);
    renderer.shadowMap.needsUpdate = false;
    viewer.setStep(0);
    assert.equal(renderer.shadowMap.needsUpdate, true);
    assert.equal(viewer.brickMeshes[0].visible, false);
    renderer.shadowMap.needsUpdate = false;
    viewer.setExplode(.5);
    assert.equal(renderer.shadowMap.needsUpdate, true);
    assert.ok(viewer.brickMeshes[0].position.y > 0);
});
