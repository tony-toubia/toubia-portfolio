import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {compile} from './build-guides.mjs';
import {contact, supports} from './guide-order.mjs';
import {pilots, validateGuide, frame, inventory} from '../../public/studforge/js/assembly-core.mjs';

const root = new URL('../../public/studforge/', import.meta.url);
const read = path => fs.readFileSync(new URL(path,root),'utf8');
const context = {window:{}};
vm.runInNewContext(read('js/omr.js'),context);
const examples = pilots.map(id => {
    const data = JSON.parse(read('data/omr/'+id+'.json'));
    const {bricks} = context.window.FORGE.omr.expand(data);
    const plan = JSON.parse(read('data/guides/'+id+'.json'));
    return {id,data,bricks,plan};
});
for (const {id,data,bricks,plan} of examples) {
    test(id+' rebuilds from source, counts each placement once and rejoins every module',()=>{
        assert.deepEqual(compile(data,read('models/'+id+'.mpd')),plan);
        validateGuide(plan,id,bricks);
        const used = plan.steps.flatMap(s=>inventory(plan,s));
        assert.equal(new Set(used).size,bricks.length);
        assert.equal(used.filter(i=>!bricks[i].segment).length,data.pieces);
        for (const [i,s] of plan.steps.entries()) {
            assert.ok(!s.add || s.add.length<=8);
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
