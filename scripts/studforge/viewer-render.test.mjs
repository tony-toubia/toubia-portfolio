import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { gunzipSync } from 'node:zlib';
import { inventoryCatalog } from '../../public/studforge/js/collection-core.mjs';
import { hoseLength } from './community-previews.mjs';

// Exercise the classic Three build actually served by index.html, not the
// separately versioned module used for offline previews.
const context = vm.createContext({ console, URLSearchParams, AbortController, studForgeAudio: { playBrickSnap() {} } });
context.self = context.window = context;
for (const file of ['vendor/three.min.js', 'js/abs-plastic.js', 'js/brick-batches.js', 'js/brick-builder.js', 'js/contact-pass.js', 'js/viewer.js', 'js/piece-images.js', 'js/piece-inspector.js']) {
    vm.runInContext(fs.readFileSync('public/studforge/' + file, 'utf8'), context, { filename: file });
}
const { THREE, StudForgeViewer: Viewer, StudForgeContactPass: Contacts } = context;

test('curved plastic highlights ignore triangulation and stay off flat end caps',()=>{
    // Two 30-degree wall facets meet on a vertical edge. Retriangulating
    // either side must leave both ends of that edge with the same normal.
    const c = Math.cos(Math.PI/12), z = -Math.sin(Math.PI/12);
    const vertices = [-c,0,z, 0,0,0, c,0,z, -c,1,z, 0,1,0, c,1,z, 0,1,-1];
    for (const triangles of [[0,1,4,0,4,3,1,2,5,1,5,4],[0,1,3,1,4,3,1,2,4,2,5,4]]) {
        const g = context.BrickBuilder.creaseGeometry(vertices,[...triangles,3,4,6],[0,1,2,3,4]);
        const n = g.attributes.normal;
        for (const [j,vertex] of triangles.entries()) if (vertex===1 || vertex===4) {
            assert.ok(Math.abs(n.getX(j))<1e-5 && Math.abs(n.getZ(j)-1)<1e-5);
        }
        assert.ok(Math.abs(n.getY(13)-1)<1e-5);
    }
});
const { StudForgePieceImages: Images, BrickBuilder: Builder } = context;
const Studio = vm.runInContext('PieceStudio', context);

test('guide placements use catalogue geometry for generated parts and preserve imported poses',()=>{
    const original=context.LEGO_PARTS;
    let options;
    const fake={brickBuilder:{createBrickMesh(id,color,o){options=o;return new THREE.Group();}}};
    try {
        context.LEGO_PARTS={'3001':{width:2}};
        const b={partId:'3001',y:1,rotX:Math.PI/2};
        const part=Studio.prototype.createPlacement.call(fake,b,0);
        assert.equal(part.position.y,1.96);
        assert.equal(options.baked,false);
        const kit=Studio.prototype.createPlacement.call(fake,{...b,baked:true,matrix:[1,0,0,0,1,0,0,0,1]},0);
        assert.equal(kit.position.y,1);
        assert.equal(kit.quaternion.w,1);
        assert.equal(options.baked,true);
    } finally {context.LEGO_PARTS=original;}
});
test('idea preview uses the fitted orientations from the viewer for pins and panels',()=>{
    const b={partId:'4274',baked:true,geometryId:'4274',x:4,y:2,z:1,matrix:[0,0,-1,0,1,0,1,0,0]};
    let captured;
    const fake={
        syncQuality(){},
        renderer:{getContext:()=>({isContextLost:()=>true})},
        brickBuilder:{createBrickMesh(){return new THREE.Group();}},
        createPlacement(part,layer){
            captured=Studio.prototype.createPlacement.call(this,part,layer);
            return captured;
        }
    };
    Studio.prototype.capture.call(fake,{model:{bricks:[b]}});
    assert.ok(captured);
    const axis=new THREE.Vector3(1,0,0).applyQuaternion(captured.quaternion);
    assert.ok(axis.distanceTo(new THREE.Vector3(0,0,1))<1e-6);
    assert.equal(captured.position.z,1);
});
const {PiecePose, PieceInspector} = vm.runInContext('({PiecePose, PieceInspector})', context);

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
    assert.equal(glass.depthWrite, true); // nearest physical surface wins, even within one mesh
    assert.equal(glass.transmission,.92);
    assert.equal(glass.ior,1.49);
    assert.equal(body.ior,1.54);
    assert.equal(body.clearcoat,1);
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
    assert.equal(target.texture.colorSpace, THREE.LinearSRGBColorSpace);
    assert.equal(target.texture.type, THREE.HalfFloatType);
    assert.equal(target.samples,4);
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
    assert.ok(mesh.material.color.equals(new THREE.Color(item.hex)));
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

test('Collection resolves printed pieces and keeps the matched mold separate from the checklist photo', async () => {
    const dir = 'public/studforge/data/collection/';
    const read = n => JSON.parse(gunzipSync(fs.readFileSync(dir + n + '.json.gz')));
    const mapping = read('pieces');
    const index = read('catalog');
    assert.equal(mapping.revision, index.revision);
    const packs = new Set([...Object.values(mapping.exact), ...Object.values(mapping.shapes)]
        .filter(Array.isArray).map(([hash]) => hash + '.json.gz'));
    assert.deepEqual(packs, new Set(fs.readdirSync(dir + 'pieces')));
    assert.ok(Object.keys(mapping.exact).length > 7500);
    assert.ok(Object.keys(mapping.shapes).length > 9000);
    const service = new Images({});
    let loads = 0;
    service.setCollectionModels(mapping, index.revision, async n => { loads++; return read(n); });
    const request = part => ({item:{part, shade:'White', color:'15', hex:'#FFFFFF'}, large:true});
    const keyboard = request('3069bpr0030');
    const [first,second] = await Promise.all([service.prepare(keyboard), service.prepare(request(keyboard.item.part))]);
    assert.equal(loads, 1);
    assert.equal(first.doc, second.doc);
    assert.equal(first.doc.id, '3069bpc0');
    assert.ok(keyboard.verified && first.doc.c.some(c=>c !== 16));
    assert.equal(service.shapeOnly(keyboard.item), false);
    const braille = request('60228pr0001');
    assert.equal(service.shapeOnly(braille.item), true);
    assert.equal(await service.prepare({...braille,large:false}), null);
    assert.equal((await service.prepare(braille)).doc.id, 'braille-29');
    assert.equal((await service.prepare(request('2350a'))).doc.id, '2350b');
    assert.equal((await service.prepare(request('61332'))).doc.id, '61332');
    // The same literal LDraw ID refers to a motor, not this dolphin.
    const dolphin = (await service.prepare(request('6228a'))).doc;
    assert.match(dolphin.name, /Dolphin/);
    assert.equal(dolphin.id, '6228b');
    assert.equal(await service.prepare(request('740')), null); // Transformer vs. road sign
    assert.equal(mapping.exact['3048c'], '3048b');
    assert.equal((await service.prepare(request('60226pr0001'))).doc.id, 'braille-7');
    const legs = (await service.prepare(request('970c03'))).doc;
    assert.ok(legs.c.some(c=>/^#[0-9A-F]{6}$/.test(c)));
    assert.equal(await service.prepare({item:{...keyboard.item, shade:'[No Color]'}}), null);
    assert.equal(await service.prepare({item:{part:'fig-000001', hex:null}}), null);
    service.setCollectionModels(mapping, 'other-revision', read);
    assert.equal(service.shapeOnly(braille.item), false);
});

test('flexible templates reject ambiguous lengths, unrelated IDs and conflicting units', () => {
    assert.equal(hoseLength('75c25','Hose Rigid 3mm D. 25L / 20.0cm'),25);
    assert.equal(hoseLength('5102c01.875','Hose, Pneumatic 4mm D. 1.875L / 1.5cm'),1.875);
    assert.equal(hoseLength('5102c29','Hose, Pneumatic 4mm D. 29L / 232mm'),29);
    assert.equal(hoseLength('75c66','Hose Rigid 3mm D. 63L'),undefined);
    assert.equal(hoseLength('5102c43','Hose, Pneumatic 4mm D. 43L / 34.6cm'),undefined);
    assert.equal(hoseLength('75c25','Hose, Pneumatic 4mm D. 25L'),undefined);
    assert.equal(hoseLength('75c25pr001','Hose Rigid 3mm D. 25L'),undefined);
});

test('community previews preserve IDs, checklist photos and part-specific inspection notes', async () => {
    const read = n => JSON.parse(gunzipSync(fs.readFileSync('public/studforge/data/collection/'+n+'.json.gz')));
    const mapping = read('pieces'), index = read('catalog'), credits = read('piece-sources');
    const service = new Images({});
    service.setCollectionModels(mapping,index.revision,read);
    const item = part=>({part,shade:'Black',hex:'#05131D',color:'0',name:index.names['p:'+part]});
    for (const [part,note] of Object.entries(mapping.notes)) {
        const physical = item(part);
        assert.ok(physical.name && mapping.shapes[part] && !mapping.exact[part] && note,part);
        assert.equal(service.previewNote(physical),note);
        assert.equal(service.previewNote({...physical,shade:'[No Color]'}),'');
        assert.equal(await service.prepare({item:physical,large:false}),null);
    }
    assert.equal(service.previewNote(item('5102c10')),'');
    assert.match(service.previewNote(item('3010apr0003')),/decoration/);
    assert.match(service.previewNote(item('3933a')),/notch/);
    assert.match(service.previewNote(item('71509')),/stretched/);
    assert.match(service.previewNote(item('16542')),/Nozzle only/);
    assert.match(service.previewNote(item('56823c50')),/0\.6 mm.*0\.5 mm/);
    assert.match(service.previewNote(item('21478')),/Short section/);
    assert.deepEqual(mapping.shapes['73590c03a'],mapping.exact['73590c01a']);
    assert.deepEqual(mapping.shapes.upn0258c10,mapping.exact['5102c10']);
    assert.equal(mapping.shapes['5306ac015'],undefined);
    for (const id of ['76277','77','u9053','21767-f1','71533k03','56823k01','71149k02','993','6625c01']) {
        assert.ok(credits['parts/'+id+'.dat']?.[0],id);
    }
    const original = Builder.loadManifest, fetch = context.fetch;
    const local = p=>JSON.parse(fs.readFileSync('public/studforge/'+p));
    Builder.loadManifest = async ()=>local('data/ldraw/manifest.json');
    context.fetch = async url=>({ok:true,json:()=>local(url)});
    try {
        const doc = async part=>(await service.prepare({item:item(part),large:true})).doc;
        for (const [part,id] of Object.entries({'3008b':'3008','3009b':'3009','3010a':'3010','3933a':'3933','3934a':'3934'})) {
            assert.equal((await doc(part)).id,id);
        }
        assert.match((await doc('71509')).id,/10124_-_rubber/);
        for (const [part,mm] of [['75c25',200],['5102c01.875',15],['5102c43.75',350],['5306bc015',120]]) {
            const {bbox,tris} = await doc(part);
            assert.ok(Math.abs((bbox[3]-bbox[0])*8-mm)<.01 && tris>0 && tris<=60000,part);
        }
        assert.ok((await doc('5306bc015')).c.includes('LDRAW_256'));
        assert.equal((await doc('56823c50')).id,(await doc('56823c100')).id);
        assert.equal((await doc('73590c02c')).c.includes('LDRAW_15'),true);
        assert.ok((await doc('104702')).c.includes('LDRAW_0'));
        for (const [part,diameter] of [['70012',22],['71156',25],['70158',45]]) {
            const {v,i} = await doc(part);
            const radii = [];
            for (let k=0;k<v.length;k+=3) radii.push(Math.hypot(v[k],v[k+1]));
            assert.ok(Math.abs(Math.min(...radii)*16-diameter)<.02,part);
            assert.ok(i.length>0 && i.length%3===0 && i.every(n=>n<radii.length));
            assert.match(service.previewNote(item(part)),/approximate thickness/);
        }
    } finally {
        Builder.loadManifest = original;
        context.fetch = fetch;
    }
});

test('a pack load failure can be retried without accepting a different model', async () => {
    const service = new Images({});
    let loads = 0;
    service.setCollectionModels({revision:'r'}, 'r', async () => {
        if (++loads === 1) throw Error('offline');
        return {brick:{id:'brick'}, tile:{id:'wrong'}};
    });
    const hash = '0123456789abcdef';
    assert.equal(await service.packedModel([hash,'brick']), null);
    assert.equal((await service.packedModel([hash,'brick'])).id, 'brick');
    assert.equal(await service.packedModel([hash,'tile']), null);
    assert.equal(await service.packedModel(['../invalid','brick']), null);
    assert.equal(loads, 2);
});

test('close-ups round the studs without modifying the geometry used by a large kit', () => {
    const doc = JSON.parse(fs.readFileSync('public/studforge/data/ldraw/parts/2420.json'));
    const kit = Builder.buildBaked(doc, 'Corner plate');
    const image = Builder.buildBaked(doc, 'Corner plate', {closeup:true});
    assert.deepEqual(kit.bbox, image.bbox);
    assert.ok(image.geometry.attributes.position.count > kit.geometry.attributes.position.count);
    assert.equal(kit.geometry.attributes.position.count, Builder.buildBaked(doc).geometry.attributes.position.count);
});

test('piece controls cross both poles, rotate in screen space, anchor zoom and reset', () => {
    const pose = new PiecePose(), camera = new THREE.PerspectiveCamera(28,1,.1,100);
    camera.position.set(7,6,10);
    camera.lookAt(0,0,0);
    const original = camera.quaternion.clone();
    const eye = camera.position.clone().normalize();
    pose.rotate(0, Math.PI, camera);
    assert.ok(eye.clone().applyQuaternion(pose.rotation).dot(eye) < -.999);
    pose.rotate(0, Math.PI, camera);
    assert.ok(eye.clone().applyQuaternion(pose.rotation).dot(eye) > .999);
    pose.rotate(Math.PI/2, 0, camera);
    const right = new THREE.Vector3(1,0,0).applyQuaternion(original);
    assert.ok(eye.clone().applyQuaternion(pose.rotation).dot(right) > .999);
    assert.ok(camera.quaternion.equals(original));
    pose.magnify(2, .25, -.1);
    assert.ok(Math.abs(pose.pan.x + .25) < 1e-8 && Math.abs(pose.pan.y - .1) < 1e-8);
    pose.magnify(50);
    assert.equal(pose.zoom,6);
    pose.move(10,-10);
    assert.ok(pose.pan.equals(new THREE.Vector2(2.5,-2.5)));
    pose.magnify(.001);
    assert.equal(pose.zoom,1);
    assert.equal(pose.pan.length(),0);
    pose.reset();
    assert.ok(pose.rotation.equals(new THREE.Quaternion()));
});

test('two touch pointers pinch and pan, then one can resume rotation without a jump', () => {
    const handlers = {};
    const canvas = {
        addEventListener: (type, handler) => { handlers[type] = handler; },
        setPointerCapture() {},
        getBoundingClientRect: () => ({width:400,height:300,left:0,top:0})
    };
    const inspector = Object.assign(Object.create(PieceInspector.prototype), {
        view:canvas, root:{addEventListener(){}, classList:{add(){}}}, controls:{},
        pose:new PiecePose(), camera:new THREE.PerspectiveCamera(), points:new Map(), invalidate(){}
    });
    inspector.bindControls();
    const pointer = (type, pointerId, x, y) => handlers[type]({pointerId,clientX:x,clientY:y,buttons:1});
    pointer('pointerdown',1,150,150);
    pointer('pointerdown',2,250,150);
    pointer('pointermove',1,100,150);
    pointer('pointermove',2,300,150);
    assert.equal(inspector.pose.zoom, 2);
    assert.ok(inspector.pose.pan.length() < 1e-8);
    pointer('pointermove',1,120,150);
    pointer('pointermove',2,320,150);
    assert.ok(Math.abs(inspector.pose.pan.x - .05) < 1e-8);
    assert.ok(inspector.pose.rotation.equals(new THREE.Quaternion()));
    pointer('pointercancel',2);
    pointer('pointermove',1,120,150);
    assert.ok(inspector.pose.rotation.equals(new THREE.Quaternion()));
    pointer('pointermove',1,151,108);
    assert.ok(!inspector.pose.rotation.equals(new THREE.Quaternion()));
    pointer('lostpointercapture',1);
    assert.equal(inspector.points.size,0);
});

test('switching parts cancels late geometry and closing keeps shared kit meshes intact', async () => {
    const viewer = {paused:true}, service = new Images(viewer);
    const shown = [], host = {isConnected:true};
    service.inspector = {open(node, request, label) { shown.push(label); return true; }, close(){}};
    let resume, firstSignal;
    const entry = {details:[],geometry:{dispose() { throw Error('disposed cached mesh'); }}};
    service.prepare = (request, signal) => {
        request.entry = entry;
        if (request.item.part !== '3001') return {};
        firstSignal = signal;
        return new Promise(resolve => { resume = resolve; });
    };
    const first = service.inspect(host,{item:{part:'3001',name:'Brick',shade:'Red'}});
    assert.equal(await service.inspect(host,{item:{part:'2420',name:'Plate',shade:'Blue'}}),true);
    assert.ok(firstSignal.aborted);
    resume({});
    assert.equal(await first,false);
    assert.deepEqual(shown,['Blue Plate']);
    assert.equal(viewer.inspectingPiece,true);
    let disposed = 0;
    const release = () => { disposed++; };
    service.temporary = {geometry:{dispose:release}, details:[{geometry:{dispose:release}}]};
    service.closeInspection();
    service.closeInspection();
    assert.equal(disposed,2);
    assert.equal(viewer.inspectingPiece,false);
    assert.equal(viewer.paused,true);
});

test('printed inventory without matching geometry falls back before creating a 3D view', async () => {
    const viewer = {}, service = new Images(viewer);
    const original = Builder.loadManifest;
    Builder.loadManifest = async () => ({parts:{3001:{name:'Brick 2 x 4'}}});
    try {
        const item = {part:'3001pr89', name:'Brick with print', shade:'Blue', hex:'#213150'};
        assert.equal(await service.inspect({isConnected:true}, {item}), false);
        assert.equal(service.inspector,undefined);
        assert.equal(viewer.inspectingPiece,false);
    } finally { Builder.loadManifest = original; }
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

test('quality aliases and physical thickness are isolated from the performance tier',()=>{
    assert.equal(Viewer.mode('high'),'photoreal');
    assert.equal(Viewer.mode('lite'),'performance');
    assert.equal(Viewer.mode('constructor'),null);
    const palette={BLUE:{hex:'#69b9ec',category:'Transparent'}};
    const high=new Builder({quality:'photoreal',palette});
    const low=new Builder({quality:'performance',palette});
    const wide=high.bakedMaterial('BLUE','plastic',2);
    assert.equal(wide.thickness,1.6);
    assert.equal(wide.attenuationDistance,2.3);
    assert.ok(wide.attenuationColor.equals(new THREE.Color('#69b9ec')));
    assert.equal(high.bakedMaterial('BLUE').thickness,.8);
    assert.equal(low.getMaterial('BLUE').transmission,0);
    assert.equal(low.getMaterial('BLUE').depthWrite,false);
});

test('one opaque batch spans dyes and restores pick targets after steps, highlighting and a render exception',()=>{
    const parent=new THREE.Group();
    const builder=new Builder({palette:{RED:{hex:'#ee0000'},BLUE:{hex:'#0011ee'},CLEAR:{hex:'#99eeff',category:'Transparent'}}});
    const geometry=new THREE.BoxGeometry();
    const meshes=['BLUE','RED','RED','BLUE','CLEAR'].map((color,i)=>{
        const m=new THREE.Mesh(geometry,builder.getMaterial(color));
        m.position.x=i; parent.add(m);
        return m;
    });
    meshes[3].scale.x=-1;
    const batches=new context.StudForgeBatches(parent,meshes);
    assert.equal(batches.groups.length,1);
    const {batch}=batches.groups[0];
    const slot=i=>{const mat=new THREE.Matrix4(); batch.getMatrixAt(i,mat); return mat.elements[12];};
    batches.begin();
    assert.equal(batch.count,3);
    assert.ok(batch.instanceColor.getZ(0)>batch.instanceColor.getX(0));
    assert.notEqual(batch.instanceColor.getX(1),batch.instanceColor.getX(2));
    assert.equal(meshes[3].layers.mask,1);
    assert.equal(meshes[4].layers.mask,1);
    batches.end();
    meshes[0].visible=false;
    batches.begin(); assert.equal(slot(0),1); batches.end();
    meshes[0].visible=true;
    meshes[1].material=meshes[1].material.clone();
    batches.begin(); assert.equal(slot(0),0); assert.equal(slot(1),2); assert.equal(meshes[1].layers.mask,1); batches.end();
    const {viewer,renderer}=renderHarness();
    viewer.batches=batches;
    renderer.render=()=>{throw Error('draw failed');};
    assert.throws(()=>viewer.renderFrame(),/draw failed/);
    assert.ok(meshes.every(m=>m.layers.mask===1));
    assert.equal(batch.visible,false);
    assert.equal(renderer.shadowMap.autoUpdate,true);
    batches.dispose();
    assert.equal(parent.children.length,5);
});

test('surface coordinates follow the stud cap and frost only the slanted roof',()=>{
    const builder=new Builder();
    const part={id:'roof', isSlope:true, width:2, length:2};
    const g=builder.merge([builder.slopeGeometry(2,2,1.2,1,.3),builder.studGeometry(.28).translate(0,1.2,-.5)]);
    context.StudForgeABS.prepare(g,part);
    const {sfFace,normal,uv}=g.attributes;
    assert.equal(sfFace.count,uv.count);
    assert.ok(sfFace.array.includes(1));
    assert.equal(sfFace.array.filter(x=>x===2).length,6);
    for(let i=0;i<sfFace.count;i++) {
        if(sfFace.getX(i)===1) assert.ok(normal.getY(i)>.98);
        if(sfFace.getX(i)===2) assert.ok(normal.getY(i)>.2 && normal.getY(i)<.97);
    }
});

test('macro tessellation is bounded and uses a different cache entry from a dense kit',()=>{
    const old=context.LEGO_PARTS;
    const part={id:'3003',width:2,length:2,height:1.2,hasStuds:true};
    context.LEGO_PARTS={'3003':part};
    try {
        const high=new Builder(), low=new Builder({quality:'performance'});
        const brick={partId:'3003'};
        high.fitDetail([brick]);
        const close=high.getGeometry(part);
        high.fitDetail(Array(96).fill(brick));
        const regular=high.getGeometry(part);
        low.fitDetail([brick]);
        assert.ok(close.attributes.position.count>regular.attributes.position.count);
        assert.ok(low.getGeometry(part).attributes.position.count<regular.attributes.position.count);
        high.fitDetail([brick]);
        assert.equal(high.getGeometry(part),close);
    } finally {context.LEGO_PARTS=old;}
});

test('figure explosion separates coincident origins by projected footprint and restores the camera',()=>{
    const viewer=Object.create(Viewer.prototype);
    const target=new THREE.Vector3(0,6,0);
    const meshes=Array.from({length:48},(_,i)=>{
        const m=new THREE.Mesh(new THREE.BoxGeometry(1+i%4,.6,2));
        m.position.set(0,6,0);
        m.rotation.z=(i%2)*Math.PI/2;
        m.userData={layer:0,originalPosition:m.position.clone()};
        return m;
    });
    Object.assign(viewer,{figure:true, camera:new THREE.PerspectiveCamera(35,.7,.1,500),
        height:12,renderer:{shadowMap:{}},modelGroup:new THREE.Group(),scene:{fog:{}},
        centre:{x:0,z:0},container:{clientHeight:640},homeTarget:target,target:target.clone(),maxLayer:0,
        brickMeshes:meshes,spherical:{theta:-.39,phi:1.39,radius:22},home:{radius:25}});
    viewer.setExplode(1);
    const plan=viewer.figureSpread;
    const boxes=meshes.map(m=>{
        m.updateMatrix();
        return m.geometry.boundingBox.clone().applyMatrix4(m.matrix);
    });
    for(const [i,b] of boxes.entries()){
        assert.ok(b.min.y>=-1e-6);
        for(const other of boxes.slice(i+1))assert.ok(!b.intersectsBox(other));
    }
    const before=meshes.map(m=>m.position.clone());
    viewer.spherical.theta+=1.3;
    viewer.setExplode(.3);
    assert.equal(plan,viewer.figureSpread);
    viewer.setExplode(1);
    for(const [i,m] of meshes.entries())assert.ok(m.position.equals(before[i]));
    viewer.setExplode(0);
    assert.equal(viewer.figureSpread,null);
    assert.equal(viewer.spherical.radius,22);
    assert.ok(viewer.target.equals(target));
    for(const m of meshes)assert.ok(m.position.equals(m.userData.originalPosition));
});
