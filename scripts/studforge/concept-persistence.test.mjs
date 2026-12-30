import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {customGuide,canPlan} from '../../public/studforge/js/custom-guide.mjs';
import {inventory,frame} from '../../public/studforge/js/assembly-core.mjs';

const root = process.cwd();
const blueprint = { name: 'Approved hawk', description: 'White hawk in a red H shirt', base: { w: 12, d: 10, color: 'LIGHT_GREY' }, ops: [
    { op: 'box', x0: 4, x1: 7, z0: 4, z1: 6, y0: 1, y1: 6, color: 'RED' },
    { op: 'box', x0: 4, x1: 7, z0: 4, z1: 6, y0: 7, y1: 12, color: 'WHITE' },
] };
const concept = { id: 'concept-1', name: 'Approved hawk', identity: 'Highlands Hawks', referenceStatus: 'image', sources: [{ title: 'Official school', url: 'https://highlands.smsd.org/' }], sketch: { base: blueprint.base, ops: blueprint.ops }, selection: 'must-not-persist', referenceImage: 'data:image/png;base64,must-not-persist' };
class Node {
    constructor(tag) { this.tag = tag; this.children = []; this.listeners = {}; this.classList = { add() {}, remove() {}, toggle() {} }; }
    appendChild(n) { this.children.push(n); return n; }
    addEventListener(name, cb) { this.listeners[name] = cb; }
    setAttribute() {}
    remove() {}
}
function gallery(storage = new Map(), search = '') {
    const events = {}, notices = [], historyWrites = [], clipboard = [];
    const context = { console, URL, URLSearchParams, setTimeout, clearTimeout, btoa: x => Buffer.from(x).toString('base64'), atob: x => Buffer.from(x, 'base64').toString(), unescape, escape, encodeURIComponent, decodeURIComponent,
        location: { origin: 'https://www.tonytoubia.com', pathname: '/studforge/index.html', search, hash: '' }, history: { state: {}, replaceState: (...args) => historyWrites.push(args[2]) },
        localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
        document: { head: new Node('head'), body: new Node('body'), createElement: tag => new Node(tag), addEventListener() {} }, navigator: { clipboard: { writeText: async s => clipboard.push(s) } } };
    context.window = context; vm.createContext(context);
    for (const file of ['colors','parts-catalog','bond','build-contacts','forge-grid','forge-modules','brick-art','arena','design-options','blueprint','forge-builders','forge-builders-2','forge-builders-3','models-db','generator','library-core','concept-core']) vm.runInContext(fs.readFileSync(path.join(root, 'public/studforge/js', `${file}.js`), 'utf8'), context);
    vm.runInContext('window.testGenerator = new BrickGenerator()', context);
    const sf = { state: { prompt: '', variant: 0, opts: {} }, model: null, viewer: {}, on: (key, fn) => (events[key] ||= []).push(fn), emit: key => (events[key] || []).forEach(fn => fn()), toast: msg => notices.push(msg), headerAction() {}, shareItem() {}, setPrompt: p => sf.state.prompt = p, closeMake() {},
        forge(prompt, variant, opts) { sf.state = { prompt, variant, opts }; sf.model = context.testGenerator.generateFromPrompt(prompt, variant, opts); sf.emit('model'); return sf.model; } };
    context.studForge = sf;
    vm.runInContext(fs.readFileSync(path.join(root, 'public/studforge/js/gallery.js'), 'utf8'), context);
    return { sf, storage, notices, historyWrites, clipboard, context };
}

test('a flat base needs exposed studs, with all four orientations of the slope and a bridge',()=>{
    const {context:{ForgeGrid,StudForgeContacts:contacts,LEGO_PARTS:parts}}=gallery();
    for(const [q,[x,z]] of [[0,0],[0,0],[0,1],[1,0]].entries()) {
        for(const high of [false,true]) {
            const g=new ForgeGrid();
            g.part('3040','RED',0,0,0,{rotY:q*Math.PI/2});
            const low=[[0,1],[1,0],[0,0],[0,0]][q];
            g.part('3024','BLUE',...(high?[x,z]:low),3);
            const message=contacts.problem(g.parts,parts);
            if(high) assert.equal(message,'');
            else assert.match(message,/slope/);
            assert.equal(contacts.repair(g.parts,parts).length,0);
        }
    }
    const g=new ForgeGrid();
    g.part('3070','RED',0,0,0);
    g.part('3024','RED',0,1,0);
    g.part('3023','BLUE',0,0,1);
    assert.equal(contacts.repair(g.parts,parts).length,0);
    g.parts.splice(1,1);
    assert.match(contacts.problem(g.parts,parts),/tile/);
    assert.equal(contacts.repair(g.parts,parts).length,1);
    assert.equal(contacts.problem(g.parts,parts),'');
    assert.equal(g.parts[0].partId,'3024');
    assert.equal(contacts.repair(g.parts,parts).length,0);
});

test('new ideas repair loose smooth supports and rehearse each occurrence once across 102 examples',()=>{
    const {context:c}=gallery();
    const prompts=['The O2 Arena','red dragon','green house','castle','space rocket','blue car','a large house','a haunted castle','lighthouse','pyramid','lion','dinosaur','T-rex','spaceship','Pirate ship','tree house','Viking ship','plane','hawk','monkey','fire truck','race car','tractor','elephant','apartment','giraffe','robot','crane','skyscraper','turtle','small yellow cottage','tower','train','fortress'];
    let prior=0,changed=0;
    for(const prompt of prompts) for(const seed of [0,1,2]) {
        const old=c.testGenerator.generateFromPrompt(prompt,seed,{});
        const m=c.testGenerator.generateFromPrompt(prompt,seed,{fasteners:1});
        const contacts=bricks=>c.StudForgeContacts.analyze(bricks,c.LEGO_PARTS);
        prior+=contacts(old.bricks).faults.length;
        changed+=m.repairs?.length||0;
        assert.equal(contacts(m.bricks).faults.length,0,prompt);
        assert.equal(m.bricks.length,old.bricks.length+(m.repairs||[]).filter(f=>f.count===2).length,prompt);
        const original=JSON.stringify(m.bricks);
        const {bricks,plan}=customGuide(m,c.StudForgeContacts,c.LEGO_PARTS,c.StudForgeConcept.interior(m));
        assert.equal(JSON.stringify(m.bricks),original);
        assert.equal(new Set([...bricks,...m.bricks]).size,m.bricks.length);
        assert.equal(bricks.length,m.bricks.length);
        assert.ok(plan.steps.every(s=>!s.add||s.add.length<=6),prompt);
        const ids=plan.steps.flatMap(s=>inventory(plan,s));
        assert.equal(ids.length,m.bricks.length,prompt);
        assert.equal(new Set(ids).size,ids.length,prompt);
        assert.equal(frame(plan,plan.steps.length-1).visible.length,ids.length,prompt);
    }
    assert.ok(prior>0 && changed>0);
});

test('a roof, rolling assemblies and hinged parts get specific handling',()=>{
    const {context:c}=gallery();
    const planFor=m=>customGuide(m,c.StudForgeContacts,c.LEGO_PARTS,c.StudForgeConcept.interior(m)).plan;
    const steps=p=>planFor(c.testGenerator.generateFromPrompt(p,0,{fasteners:1})).steps;
    const arena=c.StudForgeDesign.options(c.testGenerator,'The O2 Arena',0)[0].model;
    assert.equal(planFor(arena).steps.at(-1).action,'join');
    assert.equal(canPlan({...arena,kind:'reference'}),false);
    assert.equal(canPlan({...arena,kind:'mosaic'}),false);
    const car=steps('blue car');
    assert.ok(car.some(s=>s.action==='wheel'&&s.add.length%2===0));
    assert.equal(car.at(-1).action,'park');
    assert.ok(steps('train').filter(s=>s.action==='park').length>=2);
    const dragon=steps('red dragon');
    assert.ok(dragon.some(s=>s.action==='hinge'));
    assert.ok(dragon.some(s=>s.flip));
    assert.ok(steps('green house').some(s=>s.action==='pane'));
});

test('a gap below a canopy still requires the lower part first and a loose roof stays in place',()=>{
    const {context:c}=gallery(),g=new c.ForgeGrid();
    for (let z=0;z<4;z++) g.part('3024','RED',0,z,5);
    g.part('3024','RED',0,0,0);
    const {plan}=customGuide({bricks:g.parts},c.StudForgeContacts,c.LEGO_PARTS,{step:0});
    assert.equal(plan.modules.length,1);
    assert.ok(plan.steps.findIndex(s=>s.add.includes(4))<plan.steps.findIndex(s=>s.add.includes(0)));
    assert.ok(plan.steps.some(s=>s.caution==='brace'));
});

test('attach hanging trim from below only when the path is clear, otherwise pair it with the upper plate',()=>{
    const {context:c}=gallery();
    for(const blocked of [false,true]) {
        const g=new c.ForgeGrid();
        g.part('3005','RED',0,0,0);
        g.part('3024','BLUE',0,1,2);
        g.part('3023','WHITE',0,0,3);
        if(blocked) g.part('3024','RED',0,1,0);
        const {plan}=customGuide({bricks:g.parts},c.StudForgeContacts,c.LEGO_PARTS);
        const step=i=>plan.steps.findIndex(s=>s.add.includes(i));
        assert.ok(step(0)<step(2));
        assert.ok(plan.steps.every(s=>!s.caution));
        if(blocked) {
            assert.ok(step(3)<step(2));
            assert.equal(step(1),step(2));
            assert.equal(plan.steps[step(1)].action,'pair');
        } else {
            assert.ok(step(1)>step(2));
            assert.equal(plan.steps[step(1)].flip,true);
        }
    }
});

test('old saves and old share links replay the original supports alongside repaired ideas',()=>{
    const app=gallery(), {sf}=app;
    const prior=sf.forge('castle',0,{});
    sf.gallery.save();
    const legacy=sf.gallery.list()[0];
    const current=sf.forge('castle',0,{fasteners:1});
    assert.ok(current.repairs.some(r=>r.from==='54200'&&r.count===2));
    sf.gallery.save();
    const next=sf.gallery.list()[0];
    assert.equal(sf.gallery.list().length,2);
    sf.gallery.open(legacy);
    assert.equal(sf.state.opts.fasteners,0);
    assert.equal(JSON.stringify(sf.model.bricks),JSON.stringify(prior.bricks));
    sf.gallery.open(next);
    assert.equal(sf.state.opts.fasteners,1);
    assert.equal(JSON.stringify(sf.model.bricks),JSON.stringify(current.bricks));
    const replay=gallery(new Map(),'?idea=castle');
    assert.equal(replay.sf.state.opts.fasteners,0);
    assert.equal(JSON.stringify(replay.sf.model.bricks),JSON.stringify(prior.bricks));
});

// The grid alone cannot catch a detached jaw. Reconstruct the viewer's centres in
// world space, then undo the rotation about the actual 3937 bearing.
test('seeded animals, lids and telescope stay fastened to one hinge axis in the viewer', () => {
    const { context } = gallery(), { testGenerator, StudForgeDesign, StudForgeConcept, LEGO_PARTS } = context;
    const dragon = context.INSPIRATION_MODELS.find(m => m.id === 'dragon').prompt;
    const animals = ['red dragon', dragon, 'shark', 't-rex', 'raptor', 'triceratops', 'stegosaurus',
        'crocodile', 'alligator', 't-rex skeleton', 'sauropod skeleton'];
    const near = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-7, label + ': ' + a + ' vs ' + b);
    const occupies = ({ fp: f }, x, y, z) => x >= f.x0 && x < f.x0 + f.w && y >= f.y0 &&
        y < f.y0 + f.hp && z >= f.z0 && z < f.z0 + f.l;
    for (const prompt of [...animals, 'treasure chest', 'piano', 'telescope']) {
        const choices = StudForgeDesign.options(testGenerator, prompt, 0);
        if (prompt === 'red dragon') assert.equal(choices.length, 3);
        assert.ok(choices.length, prompt);
        for (const m of [testGenerator.generateFromPrompt(prompt, 0, {}), ...choices.map(c => c.model)]) {
            assert.equal(StudForgeConcept.overlaps(m), false, prompt);
            assert.equal(m.anchor.stuck + m.anchor.struts + m.anchor.dropped, 0, prompt);
            const bases = m.bricks.filter(b => b.partId === '3937');
            const caps = m.bricks.filter(b => ['3938', '6134'].includes(b.partId));
            assert.equal(bases.length, prompt === 'piano' ? 4 : prompt === 'treasure chest' ? 3 : 1);
            assert.equal(caps.length, bases.length);
            const base = bases[0], angle = caps[0].rotX, pinY = base.y + 0.7;
            assert.ok(Math.abs(angle) > 0, prompt);
            const fixed = (x,y,z) => m.bricks.some(b => !b.rotX && !b.ghost && occupies(b,x,y,z));
            for (const [i, b] of bases.entries()) {
                assert.deepEqual([b.fp.w, b.fp.l, b.fp.hp], [2, 1, 2]);
                assert.equal(b.z, base.z);
                assert.equal(b.y, base.y);
                assert.equal(caps[i].fp.y0, b.fp.y0 + 2);
                assert.equal(caps[i].fp.z0, b.fp.z0);
                assert.equal(caps[i].fp.x0, b.fp.x0);
                assert.ok(caps[i].links.every(cell => occupies(b, ...cell)));
                assert.ok(fixed(b.fp.x0, b.fp.y0 - 1, b.fp.z0));
            }
            const moving = m.bricks.filter(b => b.rotX && b.fp.y0 >= caps[0].fp.y0);
            for (const b of moving) {
                const d = LEGO_PARTS[b.partId], f = b.fp;
                const dy = b.y + 0.48 * d.width - pinY, dz = b.z - base.z;
                const label = prompt + ' ' + b.partId;
                near(b.rotX, angle, label);
                near(b.x, f.x0 + (f.w - 1) / 2, label);
                near(pinY + dy * Math.cos(angle) + dz * Math.sin(angle), f.y0 * 0.4 + d.height / 2, label);
                near(base.z + dz * Math.cos(angle) - dy * Math.sin(angle), f.z0 + (f.l - 1) / 2, label);
                if (caps.includes(b)) continue;
                // At least one real stud below each moving part, including split plates.
                assert.ok(moving.some(p => LEGO_PARTS[p.partId].hasStuds && p.fp.y0 + p.fp.hp === f.y0 &&
                    p.fp.x0 < f.x0 + f.w && f.x0 < p.fp.x0 + p.fp.w &&
                    p.fp.z0 < f.z0 + f.l && f.z0 < p.fp.z0 + p.fp.l), label);
            }
            if (animals.includes(prompt)) {
                assert.equal(moving.filter(b => b.partId === '54200').length, 2);
                assert.equal(moving.filter(b => b.color === 'TRANS_ORANGE').length, prompt.includes('dragon') ? 4 : 0);
                const { x0, y0, z0 } = base.fp;
                for (let y = y0 - 1; y <= y0 + 5; y++) assert.ok(fixed(x0, y, z0 - 1), prompt + ' skull support');
                assert.ok(!fixed(x0, y0 + 4, z0), prompt + ' jaw clearance');
            }
        }
    }
});

test('jaw modules fit every allowed length and keep a real connection at seams', () => {
    const { context: { ForgeGrid, FORGE, StudForgeConcept, testGenerator } } = gallery();
    for (let length = 3; length <= 10; length++) for (const width of [1, 2]) {
        for (const face of ['front', 'back', 'left', 'right']) for (const open of [0, 1]) {
            const g = new ForgeGrid();
            const jaw = FORGE.helpers.hingeJaw({ g, P: {primary:'RED'} }, 0, 0, 0, { length, width, face, open });
            const model = testGenerator.anchor(g.tile());
            assert.equal(StudForgeConcept.overlaps(model), false);
            assert.equal(model.stats.stuck + model.stats.struts + model.stats.dropped, 0);
            assert.equal(jaw.hingeCells.length, width === 1 ? 0 : 2);
            const teeth = model.bricks.filter(b => b.partId === '54200');
            assert.equal(teeth.length, width);
            const angle = width === 2 && open ? ({front:0.45, back:-0.45}[face] || 0) : 0;
            assert.ok(teeth.every(b => (b.rotX || 0) === angle));
        }
    }
});

test('reference builds preserve the palette, orientation and steps and reopen without the original file', () => {
    const app=gallery(), {StudForgeArt:art,FORGE}=app.context;
    assert.ok(art.school('Highlands mascot collage'));
    assert.ok(!art.school('Highlands Hawks in Arizona'));
    const width=288, height=192, data=new Uint8ClampedArray(width*height*4);
    for(let z=20;z<172;z++) for(let x=28;x<260;x++)
        data.set(z<63 ? [255,255,255,255] : x<170 ? [240,0,0,255] : [0,0,0,255],(z*width+x)*4);
    const choices=art.concepts({width,height,data},false);
    assert.equal(choices.length,3);
    for(const c of choices) {
        const bp=c.recipe, {rows,finish}=bp.ops[0], n=bp.base.w;
        assert.equal(rows[0],'.'.repeat(n));
        assert.equal(rows[Math.floor(n*.3)][n/2],'1');
        assert.equal(rows[n/2][n/2],'2');
        assert.equal(rows[n/2][n-4],'0');
        assert.equal(FORGE.blueprint.validate({...bp,ops:[...bp.ops,...bp.ops]}).ok,false);
        assert.equal(FORGE.blueprint.validate({...bp,ops:[{op:'art',rows:rows.map(l=>'!'+l.slice(1)),finish}]}).ok,false);
        const original=app.sf.forge('my reference',0,{blueprint:bp,concept});
        assert.deepEqual([...app.context.StudForgeConcept.quality(original)],[]);
        const cells=new Map(), steps=new Map();
        for(const b of original.bricks) {
            const {x0,z0,y0,w,l,hp}=b.fp;
            steps.set(b.layer,(steps.get(b.layer)||0)+1);
            for(let z=z0;z<z0+l;z++) for(let x=x0;x<x0+w;x++) for(let y=y0;y<y0+hp;y++) {
                const key=[x,z,y].join();
                assert.ok(!cells.has(key),'no double occupancy at '+key);
                cells.set(key,b);
            }
        }
        assert.equal(steps.size,original.steps);
        assert.ok(Math.max(...steps.values())<=14);
        for(let z=0;z<n;z++) for(let x=0;x<n;x++) {
            const id=rows[z][x], y=finish!=='relief'||id==='.' ? 2 : id==='0'?3:4;
            const tile=cells.get([x,z,y].join());
            assert.equal(tile?.color,id==='.'?bp.base.color:art.ids[parseInt(id,17)]);
            assert.ok(cells.get([x,z,y-1].join()).layer<tile.layer);
        }
        app.sf.gallery.save();
        const entry=app.sf.gallery.list().find(e=>e.opts.blueprint.ops[0].finish===finish);
        assert.doesNotMatch(JSON.stringify(entry),/data:image|must-not-persist/);
        app.sf.gallery.open(entry);
        assert.equal(JSON.stringify(app.sf.model.bricks),JSON.stringify(original.bricks));
    }
    assert.throws(()=>art.concepts({width:2,height:2,data:new Uint8ClampedArray(16)},false),/transparent/);
});

test('ready models honor part colors, counts and exclusions, reject named stand-ins and replay the preview', () => {
    const {context}=gallery(), {testGenerator:g,StudForgeDesign:d}=context;
    for(const p of ['Highlands Hawks mascot','Millennium Falcon','a cowboy riding a dragon','North Elementary school logo'])
        assert.equal(d.canSuggest(g,p),false);
    for(const [p,k,v] of [['five-tier pagoda','tiers','5'],['house with no chimney','chimney',false],['dragon without wings','wings',false],['race car without a spoiler','spoiler',false]])
        assert.equal(d.interpret(g,g.parse(p)).features[k],v);
    for(const [p,role,accent,main] of [['yellow race car with black racing stripe','secondary','BLACK','YELLOW'],
        ['red dragon with gold wings','wing','GOLD','RED'],['red cottage with a green roof','roof','GREEN','RED'],
        ['black pirate ship with dark red sails','sail','DARK_RED','BLACK']]) {
        const options=d.options(g,p,0);
        assert.ok(options.length>0 && options.length<=3,p);
        for(const {model,seed,opts} of options) {
            assert.equal(context.StudForgeConcept.overlaps(model),false,p);
            assert.equal(model.palette[role],accent,p);
            assert.equal(model.palette.primary,main,p);
            assert.ok(model.bricks.some(b=>b.color===accent),p);
            assert.equal(JSON.stringify(model.bricks),JSON.stringify(g.generateFromPrompt(p,seed,opts).bricks));
        }
    }
});

test('all built-in prompt examples have supported options with no near-duplicate brick placements', () => {
    const {context}=gallery();
    for(const file of ['knowledge','construction']) vm.runInContext(fs.readFileSync(path.join(root,'public/studforge/js',file+'.js'),'utf8'),context);
    context.STUDFORGE_KNOWLEDGE=JSON.parse(fs.readFileSync(path.join(root,'public/studforge/data/knowledge.json'),'utf8'));
    for(const {prompt} of context.INSPIRATION_MODELS) {
        const choices=context.StudForgeDesign.options(context.testGenerator,prompt,0);
        assert.ok(choices.length>=1 && choices.length<=3,prompt);
        const shapes=[];
        for(const {model} of choices) {
            assert.equal(model.anchor.stuck+model.anchor.struts+model.anchor.dropped,0,prompt);
            assert.equal(context.StudForgeConcept.overlaps(model),false,prompt);
            const shape=new Set(model.bricks.filter(b=>b.fp.y0>0 && (b.fp.y0>1 || b.fp.w*b.fp.l>1)).map(b=>[b.partId,b.x,b.y,b.z,b.rotY].join()));
            for(const other of shapes) {
                const n=[...shape].filter(p=>other.has(p)).length;
                assert.ok(n/(shape.size+other.size-n)<=.8,prompt);
            }
            shapes.push(shape);
        }
    }
});

test('new wall layout persists without changing older saved blueprints',()=>{
    const app=gallery();
    const wall={name:'Wall',base:{w:16,d:2,color:'LIGHT_GREY'},ops:[
        {op:'box',x0:0,x1:15,z0:0,z1:0,y0:1,y1:6,color:'RED'},
        {op:'box',x0:0,x1:15,z0:1,z1:1,y0:1,y1:6,color:'WHITE'},
    ]};
    const prior=app.sf.forge('wall',0,{blueprint:wall,concept});
    const current=app.sf.forge('wall',0,{blueprint:wall,concept,bond:1});
    assert.notEqual(JSON.stringify(current.bricks),JSON.stringify(prior.bricks));
    app.sf.gallery.save();
    const entry=app.sf.gallery.list()[0];
    assert.equal(entry.opts.bond,1);
    app.sf.gallery.open(entry);
    assert.equal(JSON.stringify(app.sf.model.bricks),JSON.stringify(current.bricks));
    assert.equal(JSON.stringify(app.sf.forge('wall',0,{blueprint:wall,concept}).bricks),JSON.stringify(prior.bricks));
});

test('approved blueprint saves and reopens with identical pieces and safe concept metadata', () => {
    const app = gallery(), original = app.sf.forge('Highlands Hawks mascot', 2, { blueprint, concept });
    assert.equal(original.anchor.struts, 0, 'the actual structural sketch is supported without rescue columns');
    assert.equal(original.anchor.dropped, 0, 'the actual structural sketch preserves its designed pose');
    assert.equal(original.anchor.stuck, 0);
    app.sf.gallery.save();
    const entry = app.sf.gallery.list()[0];
    assert.ok(entry.opts.blueprint);
    assert.equal(entry.opts.concept.identity, 'Highlands Hawks');
    assert.equal(entry.opts.concept.selection, undefined);
    assert.equal(entry.opts.concept.referenceImage, undefined);
    assert.deepEqual(JSON.parse(JSON.stringify(entry.opts.blueprint)), blueprint);
    app.sf.forge('blue car', 0, {}); app.sf.gallery.open(entry);
    assert.equal(app.sf.model.kind, 'blueprint');
    assert.equal(app.sf.model.concept.identity, 'Highlands Hawks');
    assert.deepEqual(JSON.parse(JSON.stringify(app.sf.model.bricks)), JSON.parse(JSON.stringify(original.bricks)));
    assert.equal(app.sf.gallery.shareLink(), null);
});

test('recent designs resume on reload and misleading custom links are not copied', async () => {
    const app = gallery(), original = app.sf.forge('Highlands Hawks mascot', 0, { blueprint, concept });
    const recent = app.sf.gallery.recent()[0]; assert.ok(recent.opts.blueprint);
    const address = app.historyWrites.at(-1); assert.match(address, /\?build=/); assert.doesNotMatch(address, /idea=/);
    const reloaded = gallery(app.storage, address.slice(address.indexOf('?')));
    assert.equal(reloaded.sf.model.kind, 'blueprint');
    assert.deepEqual(JSON.parse(JSON.stringify(reloaded.sf.model.bricks)), JSON.parse(JSON.stringify(original.bricks)));
    await reloaded.sf.gallery.copyLink(); assert.equal(reloaded.clipboard.length, 0); assert.match(reloaded.notices.at(-1), /Download card/);
    app.sf.forge('blue car', 0, {}); assert.match(app.sf.gallery.shareLink(), /idea=blue%20car/);
});

test('distinct layouts with the same generated name/id retain distinct local resume addresses', () => {
    const app = gallery(), first = app.sf.forge('Highlands Hawks mascot', 0, { blueprint, concept }), address = app.historyWrites.at(-1);
    const revised = { ...blueprint, ops: blueprint.ops.map(op => ({ ...op, x0: op.x0 + 1, x1: op.x1 + 1 })) };
    const second = app.sf.forge('Highlands Hawks mascot', 0, { blueprint: revised, concept });
    assert.equal(first.id, second.id);
    assert.notEqual(address, app.historyWrites.at(-1));
    const reopened = gallery(app.storage, address.slice(address.indexOf('?')));
    assert.deepEqual(JSON.parse(JSON.stringify(reopened.sf.model.bricks)), JSON.parse(JSON.stringify(first.bricks)));
});

test('horizontal mascot mosaic is supported and diagram preserves the final overwritten shirt/H colors', () => {
    const app = gallery(), rect = (x0,x1,z0,z1,color) => ({ op:'box',x0,x1,z0,z1,y0:1,y1:1,color });
    const mosaic = { name: 'Hawk mosaic', base: { w:16,d:24,color:'BLACK' }, ops:[rect(0,15,0,23,'WHITE'),rect(3,12,2,21,'BLACK'),rect(4,11,3,10,'WHITE'),rect(1,4,7,9,'WHITE'),rect(4,11,11,18,'RED'),rect(6,6,12,17,'WHITE'),rect(9,9,12,17,'WHITE'),rect(6,9,14,14,'WHITE'),rect(5,6,19,21,'WHITE'),rect(9,10,19,21,'WHITE'),rect(8,8,5,5,'BLACK'),rect(2,3,9,10,'BLACK')] };
    const model = app.context.testGenerator.generateFromPrompt('a school hawk mosaic', 0, { blueprint:mosaic,concept:{id:'approved'} });
    assert.deepEqual(JSON.parse(JSON.stringify(app.context.StudForgeConcept.quality(model))), []);
    assert.equal(model.anchor.struts,0); assert.equal(model.anchor.dropped,0);
    const top = new Map();
    for (const brick of model.bricks) { const f = brick.fp; if (!f || brick.ghost) continue; for (let x=f.x0;x<f.x0+f.w;x++) for (let z=f.z0;z<f.z0+f.l;z++) { const k=`${x},${z}`, y=f.y0+f.hp-1; if (!top.has(k) || top.get(k).y<y) top.set(k,{y,color:brick.color}); } }
    const expected = {}; for (const cell of top.values()) expected[cell.color]=(expected[cell.color]||0)+1;
    const svg = app.context.StudForgeConcept.diagram({name:mosaic.name,sketch:mosaic},app.context.LEGO_COLORS), actual = {};
    for (const match of svg.matchAll(/data-face="top" data-color="([A-Z_]+)"/g)) actual[match[1]]=(actual[match[1]]||0)+1;
    assert.deepEqual(actual,expected);
    assert.ok(actual.RED>0 && actual.WHITE>0 && actual.BLACK>0);
    assert.equal(Object.values(actual).reduce((a,b)=>a+b,0),16*24);
});

test('3D diagram exposes real outer surfaces while hiding buried tops and interior faces', () => {
    const app=gallery(), shape={name:'Stacked statue',sketch:{base:{w:2,d:2,color:'BLACK'},ops:[{op:'box',x0:0,x1:1,z0:0,z1:1,y0:1,y1:2,color:'RED'},{op:'box',x0:0,x1:1,z0:0,z1:1,y0:3,y1:3,color:'WHITE'}]}};
    const svg=app.context.StudForgeConcept.diagram(shape,app.context.LEGO_COLORS);
    assert.equal([...svg.matchAll(/data-face="top"/g)].length,4);
    assert.equal([...svg.matchAll(/data-face="top" data-color="WHITE"/g)].length,4);
    assert.equal([...svg.matchAll(/data-face="front"/g)].length,8);
    assert.equal([...svg.matchAll(/data-face="side"/g)].length,8);
    assert.doesNotMatch(svg,/NaN|Infinity/);
});

test('curved walls preserve internal work and crossed decks cover exactly the planned footprint', () => {
    const {context:c}=gallery(), B=c.FORGE.blueprint;
    for (const [w,d] of [[11,11],[14,22],[21,12],[28,24],[32,32]]) {
        const base={w,d,color:'BLACK'}, area={x0:0,x1:w-1,z0:0,z1:d-1};
        const walls={...area,op:'oval',color:'WHITE',y0:1,y1:9,hollow:true};
        const deck={...area,op:'ovaldeck',y:10,color:'RED'};
        const x=Math.floor(w/2), z=Math.floor(d/2);
        const stage={...walls,op:'box',x0:x-1,x1:x,z0:z-1,z1:z,y1:2,hollow:false,color:'BLUE'};
        const bp={base,ops:[stage,walls,deck]};
        const model=c.testGenerator.generateFromPrompt('Concert hall',0,{concept:{id:'concert'},blueprint:bp});
        assert.deepEqual([...c.StudForgeConcept.quality(model,'concert hall')],[],`${w}×${d}`);
        const {g}=B.build(model.blueprint);
        const members = new Set();
        c.StudForgeShape.cells(deck,(x,y,z)=>members.add([x,y,z].join()));
        let deckArea=0;
        for(let z=0;z<d;z++) for(let x=0;x<w;x++) {
            const u=(2*x-w+1)/w, v=(2*z-d+1)/d;
            for (const y of [10,11]) {
                assert.equal(g.has(x,y,z),u*u+v*v<=1);
                assert.equal(g.has(x,y,z),members.has([x,y,z].join()));
            }
            if(g.has(x,10,z)) deckArea++;
        }
        assert.ok(deckArea>0);
        assert.equal(g.get(x,1,z).color,'BLUE');
        assert.equal(g.has(x,6,z),false);
        assert.equal(g.has(0,4,Math.floor(d/2)),true);
        const full=B.build({base,ops:[{...walls,hollow:false}]}).g;
        assert.equal(full.has(x,6,z),true,'old ovals stay solid');
        assert.equal(B.vocab().shells,true);
    }
});

test('measure actual occupancy across different colored layers and protect open venues', () => {
    const {context:c}=gallery();
    const area={x0:1,x1:24,z0:1,z1:22}, base={w:26,d:24,color:'BLACK'};
    const ops=Array.from({length:6},(_,i)=>({op:'oval',...area,color:i%2?'WHITE':'BLUE',y0:i+1,y1:i+1}));
    const build=(prompt,ops)=>c.testGenerator.generateFromPrompt(prompt,0,{blueprint:{base,ops},concept:{id:'case'}});
    const C=c.StudForgeConcept;
    assert.match(C.interior(build('O2 Arena',ops)).fault,/Solid interior at y=1\.\.6/);
    for(const name of ['whale','a solid model of an arena','a stadium logo'])
        assert.equal(C.interior(build(name,ops)),null);
    const walls={...ops[0],y1:9,hollow:true};
    const roof={...area,op:'ovaldeck',y:10,color:'WHITE'};
    assert.match(C.interior(build('Arena',[walls,roof])).fault,/Empty arena/);
    assert.equal(C.interior(build('A house',[{...walls,op:'box'},{...roof,op:'slab'}])).fault,'');
    assert.match(C.interior(build('A house',[walls,roof,...ops])).fault,/Solid interior/);
});

function wallMetrics(parts){
 const top=new Map(), observations=new Map(), serial=(x,y,z)=>x+','+y+','+z;
 let repeated=0;
 const shape=[];
 for (let b of parts) {
   const {x0,z0,w,l,y0,hp}=b.fp;
   for(let x=x0;x<x0+w;x++)for(let z=z0;z<z0+l;z++) {
     top.set(serial(x,y0+hp,z),b);
    observations.set(serial(x,y0,z),b);
    for(let j=0;j<hp;j++) shape.push([x,y0+j,z,b.color].join(','));
   }
 }
 for(let [k,b] of observations){
  const [x,y,z]=k.split(',').map(Number),lower=top.get(k);
  if(!lower)continue;
  for(let j of [serial(x+1,y,z),serial(x,y,z+1)]) {
    if(top.has(j)&&observations.has(j)&&top.get(j)!==lower&&observations.get(j)!==b)repeated++;
  }
 }
 return {shape:shape.sort(),repeated};
}

test('corners and stepped curves bridge more seams while keeping occupied cells and explicit details',()=>{
    const {context:c}=gallery();
    const shapes=[c.StudForgeArena.concertHall(false)];
    for(const [width,depth] of [[30,19],[21,19],[8,7],[7,8]]) shapes.push({
        name:'Shell',base:{w:32,d:26,color:'LIGHT_GREY'},ops:[
            {op:'box',x0:1,x1:width,z0:1,z1:depth,y0:1,y1:18,color:'RED',hollow:true},
        ]
    });
    for(const bp of shapes) {
        const {g}=c.FORGE.blueprint.build(bp);
        const prior=g.tile(1),current=g.tile(2);
        const a=wallMetrics(prior),b=wallMetrics(current);
        assert.deepEqual(b.shape,a.shape);
        if(bp===shapes[0]) assert.ok(b.repeated<a.repeated);
        else if(bp.ops[0].x1>8) assert.equal(b.repeated,0);
        else if(a.repeated===0) assert.deepEqual(current,prior);
        else assert.ok(b.repeated<=a.repeated);
        assert.ok(g.parts.every(p=>current.includes(p)));
        assert.deepEqual(g.tile(1),prior);
        for(const p of current) if(!g.parts.includes(p)) {
            const def=c.LEGO_PARTS[p.partId];
            assert.equal(p.fp.w,p.rotY?def.length:def.width);
            assert.equal(p.fp.l,p.rotY?def.width:def.length);
        }
    }
});

test('whole-build seam comparison guards both sides of oval and rectangular walls',()=>{
    const {context:c}=gallery();
    const sums={improved:0,checked:0,priorSeams:0,nextSeams:0,priorPieces:0,nextPieces:0};
    for(const op of ['box','oval']) for(let w=5;w<=31;w+=2) for(let d=5;d<=27;d+=2) {
        const bp={name:'Shell',base:{w:32,d:30,color:'LIGHT_GREY'},ops:[
            {op,x0:1,x1:w,z0:1,z1:d,y0:1,y1:12,color:'RED',hollow:true},
        ]};
        const {g}=c.FORGE.blueprint.build(bp),prior=g.tile(),next=g.tile(2);
        const a=wallMetrics(prior),b=wallMetrics(next);
        assert.deepEqual(b.shape,a.shape);
        assert.ok(b.repeated<=a.repeated,op+' '+w+'x'+d);
        if(b.repeated===a.repeated) assert.deepEqual(next,prior);
        else sums.improved++;
        sums.checked++;
        sums.priorSeams+=a.repeated;
        sums.nextSeams+=b.repeated;
        sums.priorPieces+=prior.length;
        sums.nextPieces+=next.length;
    }
    assert.ok(sums.improved>=200);
    console.log('Wall comparison',sums);
});

test('local Greenwich model has a stage, three tiers, open air and twelve masts, including after save', () => {
    const app=gallery(), c=app.context, d=c.StudForgeDesign, prompt='02 Arena in London';
    assert.ok(d.canSuggest(c.testGenerator,'The O2 Arena'));
    assert.ok(!c.StudForgeArena.matches('an arena in London'));
    assert.ok(!c.StudForgeArena.matches('The O2 Arena with pink seats'));
    const [full,bowl]=d.options(c.testGenerator,prompt,0);
    assert.ok(full && bowl);
    const m=app.sf.forge(prompt,full.seed,full.opts);
    assert.equal(m.bricks.filter(b=>b.partId==='3957').length,12);
    const {step,fault}=c.StudForgeConcept.interior(m);
    assert.equal(fault,'');
    const heights=[...new Set(m.bricks.map(b=>b.layer))].sort((a,b)=>a-b);
    assert.equal(heights[step+1],10);
    assert.equal(c.StudForgeConcept.interior(bowl.model).step,null);
    const before=m.bricks.filter(b=>b.layer<10);
    assert.equal(JSON.stringify(before),JSON.stringify(bowl.model.bricks));
    const g=c.FORGE.blueprint.build(m.blueprint).g;
    assert.ok(g.has(15,2,14) && !g.has(15,5,14) && g.has(15,10,14));
    for (const [z,y] of [[19,2],[21,4],[23,6]]) assert.ok(g.has(14,y,z) && !g.has(14,y+1,z));
    app.sf.gallery.save();
    const entry=app.sf.gallery.list()[0];
    app.sf.forge('blue car',0,{}); app.sf.gallery.open(entry);
    assert.equal(JSON.stringify(app.sf.model.bricks),JSON.stringify(m.bricks));
    assert.equal(entry.opts.bond,2);
    assert.equal(c.StudForgeConcept.interior(app.sf.model).step,step);
});

test('every supported oval deck is one connected assembly even off the walls', () => {
    const {context:c}=gallery(), B=c.FORGE.blueprint;
    for(let w=6;w<=32;w++) for(let d=6;d<=32;d++) {
        const op={op:'ovaldeck',x0:1,x1:w,z0:0,z1:d-1,y:10,color:'WHITE'};
        const {g}=B.build({base:{w:1,d:1,color:'BLACK'},ops:[op]});
        const groups=g.parts.map((_,i)=>i), studs=new Map();
        function root(i) { while(groups[i]!==i) i=groups[i]; return i; }
        g.parts.forEach(({fp:f},i)=>{
            for(let x=f.x0;x<f.x0+f.w;x++) for(let z=f.z0;z<f.z0+f.l;z++) {
                const k=x*32+z;
                if (studs.has(k)) {
                    const j=studs.get(k);
                    assert.notEqual(f.y0,g.parts[j].fp.y0);
                    groups[root(i)]=root(j);
                }
                studs.set(k,i);
            }
        });
        assert.equal(new Set(groups.map((_,i)=>root(i))).size,1,`${w}×${d}`);
    }
});
