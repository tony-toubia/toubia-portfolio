import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {compile,compileLegacy,prepareGuide,publishGuide} from './build-guides.mjs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {contact, supports} from './guide-order.mjs';
import {measure} from './engineering.mjs';
import {hasGuide,displayGuide,validateGuide,frame,inventory} from '../../public/studforge/js/assembly-core.mjs';

const root = new URL('../../public/studforge/', import.meta.url);
const read = path => fs.readFileSync(new URL(path,root),'utf8');
const json = path => JSON.parse(read(path));
const context = {window:{}};
vm.runInNewContext(read('js/omr.js'),context);
test('every advertised guide fits the actual expanded model and conserves the entire inventory',()=>{
    const index = json('data/omr/index.json');
    const files = new Set(fs.readdirSync(new URL('data/guides/',root)));
    const skip = new Set(json('../../docs/studforge-backfill-report.json').attempts
        .filter(a=>a.guide?.skipped).map(a=>a.setNumber));
    for (const row of index.models) {
        if (!row.guide && skip.has(row.id)) continue;
        assert.ok(hasGuide({setId:row.id,guide:row.guide}),row.id);
        assert.ok(files.has(row.id+'.json'));
        const {bricks} = context.window.FORGE.omr.expand(json('data/omr/'+row.file));
        const plan = json('data/guides/'+row.id+'.json');
        const {revision,...contents} = plan;
        assert.equal(revision,row.guide);
        assert.equal(createHash('sha256').update(JSON.stringify(contents)).digest('hex').slice(0,12),revision);
        const guide = displayGuide(validateGuide(plan,row.id,bricks),bricks);
        const used = guide.steps.flatMap(s=>inventory(guide,s));
        assert.equal(new Set(used).size,bricks.length,row.id);
        assert.equal(used.filter(i=>!bricks[i].segment).length,row.pieces,row.id);
        for (const step of guide.steps) {
            if (step.add) assert.ok(step.add.filter(i=>!bricks[i].segment).length<=8);
        }
        const final = frame(guide,guide.steps.length-1);
        assert.equal(final.visible.length,bricks.length);
        assert.equal(new Set(final.visible).size,bricks.length);
    }
});

test('cable details share a step within the same module and preserve saved source positions',()=>{
    const id = '6989-1';
    const {bricks} = context.window.FORGE.omr.expand(json('data/omr/'+id+'.json'));
    const plan = json('data/guides/'+id+'.json');
    const display = displayGuide(plan,bricks);
    assert.ok(display.steps.length < plan.steps.length);
    const detail = s => s.add?.every(i=>bricks[i].segment);
    assert.ok(display.steps.some(s=>detail(s) && s.add.length>500));
    for (const [i,step] of display.steps.entries()) {
        const from = display.original[i], to = display.original[i+1] ?? plan.steps.length;
        const source = plan.steps.slice(from,to);
        if (source.length===1) assert.deepEqual(step,source[0]);
        else {
            assert.ok(source.every(s=>detail(s) && s.at===step.at));
            assert.deepEqual(step.add,source.flatMap(s=>s.add));
        }
    }
});

test('import worker creates a guide for an unseen kit and a failed rebuild removes eligibility',async()=>{
    const cache = path.resolve('scripts/studforge/.cache');
    fs.mkdirSync(cache,{recursive:true});
    const output = fs.mkdtempSync(path.join(cache,'guide-test-'));
    const entry = {setNumber:'fixture-7',name:'Fixture',category:'Test',frontAngle:Math.PI,missing:[]};
    const task = {entry,output,original:path.join(output,'fixture.mpd'),result:path.join(output,'worker.json'),library:output};
    const header = (name,type) => '0 FILE '+name+'\n0 '+name+'\n0 !LDRAW_ORG '+type+'\n0 !LICENSE Redistributable under CCAL version 2.0 : see CAreadme.txt\n';
    const ref = (file,x) => '1 4 '+x+' 0 0 1 0 0 0 1 0 0 0 1 '+file+'\n';
    const source = header('main.ldr','Model')+ref('tower.ldr',0)+ref('tower.ldr',60)
        +header('tower.ldr','Model')+ref('unit.dat',0)+'0 STEP\n'+ref('unit.dat',20)
        +header('unit.dat','Part')+'0 BFC CERTIFY CCW\n3 16 0 0 0 10 0 0 0 10 0\n3 16 0 0 0 0 0 10 10 0 0\n3 16 0 0 0 0 10 0 0 0 10\n3 16 10 0 0 0 0 10 0 10 0\n';
    try {
        const config = path.join(output,'task.json');
        fs.writeFileSync(config,JSON.stringify(task));
        fs.writeFileSync(task.original,source);
        execFileSync(process.execPath,['scripts/studforge/import-worker.mjs',config],{windowsHide:true,timeout:60000});
        const {model,row,guide} = JSON.parse(fs.readFileSync(task.result));
        assert.ok(guide.plan,guide.reason);
        await publishGuide(output,row,guide);
        const plan = JSON.parse(fs.readFileSync(path.join(output,'data/guides/fixture-7.json')));
        assert.equal(row.guide,plan.revision);
        assert.equal(plan.steps.at(-1).join.length,2);
        const {stats}=measure(model,{},plan);
        assert.equal(stats.repeatGroups,1);
        assert.equal(stats.repeatedCopies,1);
        assert.equal(stats.pieces,4);
        const wrong = structuredClone(model);
        wrong.bricks[1][2]++;
        assert.throws(()=>compileLegacy(model,wrong,[],{}),/does not match/);
        const failed = prepareGuide(wrong,source,entry.frontAngle);
        assert.match(failed.reason,/mismatch/);
        await publishGuide(output,row,failed);
        assert.ok(!hasGuide({setId:row.id,guide:row.guide}));
    } finally {
        assert.ok(output.startsWith(cache+path.sep+'guide-test-'));
        fs.rmSync(output,{recursive:true,force:true});
    }
});
const examples = ['21318-1','10297-1','10251-1'].map(id => {
    const data = JSON.parse(read('data/omr/'+id+'.json'));
    const {bricks} = context.window.FORGE.omr.expand(data);
    const plan = JSON.parse(read('data/guides/'+id+'.json'));
    return {id,data,bricks,plan};
});
for (const {id,data,bricks,plan} of examples) {
    test(id+' rebuilds from source, counts each placement once and rejoins every module',()=>{
        // MPDs are restored from object storage on the publishing machine.
        if (fs.existsSync(new URL('models/'+id+'.mpd',root)))
            assert.deepEqual(compile(data,read('models/'+id+'.mpd')),plan);
        validateGuide(plan,id,bricks);
        const used = plan.steps.flatMap(s=>inventory(plan,s));
        assert.equal(new Set(used).size,bricks.length);
        assert.equal(used.filter(i=>!bricks[i].segment).length,data.pieces);
        for (const [i,s] of plan.steps.entries()) {
            assert.ok(!s.add || s.add.filter(i=>!bricks[i].segment).length<=8);
            const {visible,scope} = frame(plan,i);
            assert.ok(visible.every(j=>j>=scope.start && j<scope.end));
            assert.equal(new Set(visible).size,visible.length);
        }
        assert.equal(frame(plan,plan.steps.length-1).visible.length,bricks.length);
        const moved = bricks.slice();
        moved[0] = {...moved[0],x:moved[0].x+1};
        assert.throws(()=>validateGuide(plan,id,moved),/match/);
    });
}

test('Tree House underside plates are reachable on the detached cabin',()=>{
    const {bricks,plan} = examples[0];
    for (const id of [930,1279]) {
        const i = plan.steps.findIndex(s=>s.add?.includes(id));
        const f = frame(plan,i);
        assert.ok(f.step.flip);
        assert.match(f.scope.name,/Cabin/);
        assert.equal(bricks[id].partId,'3710');
        assert.ok(f.visible.every(j=>j>=927));
        assert.ok(plan.steps.slice(i+1).some(s=>s.join?.includes(f.step.at)));
    }
});

test('Boutique Hotel teaches one column then highlights all 14 without recounting them',()=>{
    const {plan} = examples[1];
    const i = plan.steps.findIndex(s=>s.join?.length===14);
    assert.equal(frame(plan,i-1).visible.length,6);
    assert.equal(inventory(plan,plan.steps[i-1]).length,84);
    assert.equal(frame(plan,i).active.length,84);
    assert.equal(inventory(plan,plan.steps[i]).length,0);
    const invalid = structuredClone(plan);
    invalid.steps[i].join.pop();
    assert.throws(()=>validateGuide(invalid,plan.id,examples[1].bricks),/match/);
});

test('Brick Bank starts on its foundation and respects same-module rectangular supports',()=>{
    const {data,plan} = examples[2];
    assert.deepEqual(plan.steps[0].add,[0]);
    assert.equal(plan.steps[0].inferred,true);
    const floor = plan.steps.filter(s=>s.at===1 && s.add).flatMap(s=>s.add);
    assert.notEqual(floor[1],1);
    const faces = floor.map(i=>contact(data,i));
    for (let i=0;i<faces.length;i++) {
        for (let j=i+1;j<faces.length;j++) assert.ok(!supports(faces[j],faces[i]));
    }
    assert.ok(plan.steps.some(s=>s.join && plan.modules[s.join[0]].name==='Vault door'));
});
