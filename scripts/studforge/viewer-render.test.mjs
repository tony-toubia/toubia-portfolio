import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { gunzipSync } from 'node:zlib';
import { inventoryCatalog } from '../../public/studforge/js/collection-core.mjs';

// Exercise the classic Three build actually served by index.html, not the
// separately versioned module used for offline previews.
const context = vm.createContext({ console, URLSearchParams, studForgeAudio: { playBrickSnap() {} } });
context.self = context.window = context;
for (const file of ['vendor/three.min.js', 'js/brick-builder.js', 'js/contact-pass.js', 'js/viewer.js', 'js/piece-images.js']) {
    vm.runInContext(fs.readFileSync('public/studforge/' + file, 'utf8'), context, { filename: file });
}
const { THREE, StudForgeViewer: Viewer, StudForgeContactPass: Contacts } = context;
const { StudForgePieceImages: Images, BrickBuilder: Builder } = context;
const Studio = vm.runInContext('PieceStudio', context);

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

test('catalog photos use exact molds, independent physical colors and explicit fallbacks', () => {
    const index = Images.index({
        'licensed-3001.dat-191': {}, '3001': {}, 'licensed-11203.dat-72-e988d299984d01f3': {},
        'licensed-11203pr42.dat-72': {}, 'licensed-3001p01.dat-4': {}
    });
    assert.equal(index.get('3001'), '3001');
    assert.equal(index.get('11203'), 'licensed-11203.dat-72-e988d299984d01f3');
    assert.equal(index.size, 2);
    const item = {part:'3001', color:'0', shade:'Black', hex:'#05131D', name:'Brick 2 x 4'};
    assert.equal(Images.matches(item, 'Brick 4 x 2'), true);
    assert.equal(Images.matches(item, 'Brick 2 x 6'), false);
    assert.equal(Images.matches({...item, name:'Crane Arm Outside, Narrow, 15 Studs'}, 'Crane arm outside 16 studs'), false);
    assert.equal(Images.matches({...item, name:'Slope 1 x 2 x 2/3'}, 'Slope 2 x 1 x 0.667'), true);
    assert.equal(Images.matches({...item, name:'Wheel arch 4 x 2 1/2 x 2 1/3'}, 'Mudguard 4 x 2.5 x 2.333'), true);
    assert.equal(Images.matches({...item, name:'Slope 1 x 2 x 2/3'}, 'Slope 2 x 1 x 1'), false);
    for (const change of [{part:'3001pr42'}, {shade:'[No Color/Any Color]'}, {name:'Brick with face print'}]) {
        assert.equal(Images.matches({...item, ...change}, 'Brick 2 x 4'), false);
    }
    assert.equal(Images.finish({...item, shade:'Trans-Clear'}).category, 'Transparent');
    assert.equal(Images.finish({...item, shade:'Pearl Gold'}).category, 'Metallic');
    const palette = context.LEGO_COLORS = { BLACK:{hex:'#1b2a34'}, RED:{hex:'#ff0000'} };
    const studio = Object.assign(Object.create(Studio.prototype), {brickBuilder:new Builder({palette:Object.create(palette)})});
    const entry = {geometry:new THREE.BoxGeometry(), details:[]};
    const mesh = studio.mesh({item, entry});
    assert.ok(mesh.material.color.equals(new THREE.Color(item.hex).convertSRGBToLinear()));
    assert.equal(palette['inventory-0'], undefined);
    assert.equal(studio.mesh({item, entry:{...entry, details:[{colorKey:'RED', geometry:entry.geometry}]}}), null);
    assert.equal(studio.mesh({brick:{partId:'missing', color:'BLACK', baked:true}}), null);
});

test('lazy requests share photos, skip removed rows and separate close-ups from thumbnails', async () => {
    let visible;
    context.IntersectionObserver = class {
        constructor(callback) { visible = nodes => callback(nodes.map(target => ({target, isIntersecting:true}))); }
        observe() {}
        unobserve() {}
    };
    try {
        const requests = [], completed = [];
        const images = new Images({});
        images.image = async request => { requests.push(request.key); return request.key; };
        const a = {isConnected:true}, b = {isConnected:true}, c = {isConnected:true};
        const item = {key:'p:3001:0'};
        for (const node of [a,b,c]) images.collectionImage(node, item, false, url => completed.push(url));
        assert.equal(requests.length, 0);
        visible([a,b]);
        a.isConnected = c.isConnected = false;
        images.prune();
        images.collectionImage({isConnected:true}, item, true, url => completed.push(url));
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(requests, ['p:3001:0','p:3001:0:large']);
        assert.deepEqual(completed, requests);
        assert.equal(images.nodes.size, 0);
        assert.equal(images.pending.size, 0);
    } finally { delete context.IntersectionObserver; }
});

test('real inventories match common molds without substituting for prints or figures', () => {
    const read = file => fs.readFileSync('public/studforge/data/' + file);
    const data = name => JSON.parse(gunzipSync(read('collection/' + name + '.json.gz')));
    const catalog = inventoryCatalog(data('catalog'), data('manifests'));
    const {parts} = JSON.parse(read('ldraw/manifest.json'));
    const index = Images.index(parts);
    for (const set of ['75895-1', '76139-1', '21318-1']) {
        const [v] = catalog.index.sets[set][2];
        const keys = Object.keys(catalog.manifest(v.id).requirements);
        const eligible = keys.filter(key => {
            const item = catalog.item(key);
            return key.startsWith('p:') && Images.matches(item, parts[index.get(item.part)]?.name);
        });
        assert.ok(eligible.length > keys.length * .85, set);
        assert.equal(eligible.some(key => /pr\d|^f:|:9999$/.test(key)), false);
    }
});

test('close-ups round the studs without modifying the geometry used by a large kit', () => {
    const doc = JSON.parse(fs.readFileSync('public/studforge/data/ldraw/parts/2420.json'));
    const kit = Builder.buildBaked(doc, 'Corner plate');
    const image = Builder.buildBaked(doc, 'Corner plate', {closeup:true});
    assert.deepEqual(kit.bbox, image.bbox);
    assert.ok(image.geometry.attributes.position.count > kit.geometry.attributes.position.count);
    assert.equal(kit.geometry.attributes.position.count, Builder.buildBaked(doc).geometry.attributes.position.count);
});

test('offscreen contact shading respects the destination and capture restores the viewport on failure', () => {
    const {viewer, renderer, gl, draws} = renderHarness();
    const target = renderer.target = new THREE.WebGLRenderTarget(256,256);
    viewer.contactPass.render(renderer, viewer.scene, viewer.camera);
    assert.equal(viewer.contactPass.target.width, 256);
    assert.equal(draws.at(-1).target, target);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1,2,18).translate(-3,-5,9));
    const studio = Object.assign(Object.create(Studio.prototype), {
        viewer, renderer, quality:'high', camera:new THREE.PerspectiveCamera(28,1,.1,100),
        scene:new THREE.Scene(), brickBuilder:new Builder(), contactShadow:new THREE.Group(),
        mesh: () => mesh, height:4
    });
    studio.initLighting();
    gl.isContextLost = () => false;
    renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
    renderer.toneMappingExposure = .47;
    renderer.readRenderTargetPixels = () => { throw Error('unavailable'); };
    assert.throws(() => studio.capture({}, true), /unavailable/);
    assert.equal(renderer.target, target);
    assert.equal(renderer.toneMappingExposure, .47);
    assert.equal(renderer.shadowMap.autoUpdate, false);
    assert.equal(renderer.shadowMap.needsUpdate, false);
    assert.equal(mesh.parent, null);
    const bounds = new THREE.Box3().setFromObject(mesh);
    assert.ok(Math.abs(bounds.min.y) < 1e-6);
    studio.camera.updateMatrixWorld();
    for (const x of [bounds.min.x,bounds.max.x]) for (const y of [bounds.min.y,bounds.max.y]) for (const z of [bounds.min.z,bounds.max.z]) {
        const p = new THREE.Vector3(x,y,z).project(studio.camera);
        assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y)) <= .871);
    }
});
