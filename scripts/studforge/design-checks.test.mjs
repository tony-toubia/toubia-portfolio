import assert from 'node:assert/strict';
import {test} from 'node:test';
import vm from 'node:vm';
import fs from 'node:fs';
import {evaluate,rank,results} from '../../public/studforge/js/design-ranking.mjs';
import {designKey} from '../../public/studforge/js/build-notes.mjs';
import {customGuide} from '../../public/studforge/js/custom-guide.mjs';

const c={console};
c.window=c;vm.createContext(c);
for(const file of ['colors','parts-catalog','bond','build-contacts','structure','articulation-core','mechanics',
    'forge-grid','forge-modules','brick-art','arena','design-options','blueprint','forge-builders','forge-builders-2',
    'forge-builders-3','models-db','generator','concept-core']) {
    vm.runInContext(fs.readFileSync('public/studforge/js/'+file+'.js','utf8'),c,{filename:file});
}
const {StudForgeStructure:S,StudForgeMechanics:M,StudForgeArticulation:A,ForgeGrid,LEGO_PARTS:catalog}=c;
const generator=new c.BrickGenerator();
const build=(p,v=2)=>generator.generateFromPrompt(p,0,{fasteners:v});
const occupancy=bricks=>{
    const cells=new Map();
    for(const b of bricks) if(!b.ghost) {
        const {x0,y0,z0,w,l,hp}=b.fp;
        for(let x=x0;x<x0+w;x++) for(let y=y0;y<y0+hp;y++) for(let z=z0;z<z0+l;z++) {
            const k=[x,y,z].join();
            assert.ok(!cells.has(k),'overlap at '+k);
            cells.set(k,b.color);
        }
    }
    return cells;
};
test('load screening uses a convex footprint, actual studs, weighted upper layers and known contacts',()=>{
    const sites=[{x:0,z:0},{x:3,z:0},{x:0,z:3}];
    assert.equal(S.outside(sites,{x:1,z:1}),false);
    assert.equal(S.outside(sites,{x:3,z:3}),true);
    const g=new ForgeGrid();
    g.part('3024','RED',0,0,0);
    g.part('3710','RED',0,0,1);
    const a=S.measure(g.parts,catalog);
    assert.equal(a.balance,1);assert.equal(a.offsets,1);
    g.part('3004','BLUE',0,2,2);
    assert.equal(S.measure(g.parts,catalog).singles,1);
    g.part('3024','RED',0,3,0);
    const b=S.measure(g.parts,catalog);
    assert.equal(b.bridges,1);assert.equal(b.offsets+b.singles+b.balance,0);
    g.parts[0].partId='3070';
    assert.equal(S.measure(g.parts,catalog).bridges,0);
    assert.equal(S.inspect({kind:'reference',reference:{},bricks:g.parts}),null);
});
test('reinforcement keeps every color, opening and explicit placement, including version 1 replays',()=>{
    let improved=0;
    for(const p of ['red dragon','green house','castle','tree house','skyscraper','apartment','tower']) {
        const old=build(p,1),now=build(p);
        const prior=JSON.stringify(old.bricks);
        assert.deepEqual(occupancy(old.bricks),occupancy(now.bricks),p);
        const a=S.inspect(old),b=S.inspect(now);
        for(const k of ['seams','balance','singles','offsets','loose','groups']) assert.ok(a[k]>=b[k],p+' '+k);
        assert.equal(JSON.stringify(build(p,1).bricks),prior);
        if(now.reinforcement) improved++;
    }
    assert.ok(improved>0);
    const g=new ForgeGrid();
    for(let z=0;z<2;z++) for(let y=0;y<2;y++) g.part('3024','RED',0,z,y);
    const initial=g.parts.slice();
    assert.equal(S.reinforce(g.parts,initial,catalog),undefined);
    assert.ok(initial.every((b,i)=>g.parts[i]===b));
    assert.ok(S.reinforce(g.parts,initial.filter(b=>b.fp.y0===0),catalog).seams);
    assert.deepEqual(occupancy(initial),occupancy(g.parts));
});
test('wheel centers match real pin axes, tires follow and an inserted obstacle stops the affected wheel',()=>{
    for(const p of ['blue car','tractor','train','plane','fire truck']) {
        const m=build(p),a=M.inspect(m);
        const joints=a.rig.controls.find(control=>control.id==='wheels').joints;
        assert.equal(joints.length,m.bricks.filter(b=>catalog[b.partId].isWheel).length,p);
        assert.equal(a.issues.length,0,p);
        for(const j of joints) for(const i of j.members) {
            const b=m.bricks[i],d=catalog[b.partId];
            assert.ok(d.isWheel||d.isTire);
            assert.ok(Math.abs(b.y+d.height/2-j.pivot[1])<1e-6);
            assert.equal(b.z,j.pivot[2]);assert.equal(b.x,j.pivot[0]);
        }
    }
    const m=build('blue car'),j=M.inspect(m).rig.controls[0].joints[0],g=new ForgeGrid();
    const wheel=m.bricks[j.members[0]];
    g.part('3005','RED',Math.round(wheel.x)+Math.sign(wheel.x),wheel.z,2);
    const blocked=M.inspect({bricks:[...m.bricks,...g.parts]});
    assert.ok(blocked.issues.some(issue=>issue.reason==='rub'&&issue.i===j.members[0]));
    assert.ok(blocked.rig.controls.every(c=>c.joints.every(k=>!k.members.includes(j.members[0]))));
    assert.equal(M.inspect(build('blue car',1)).rig,null);
});
test('bearing groups move as rigid bodies, stop before a detected obstruction and exclude fixed parts',()=>{
    const m=build('red dragon'),rig=A.resolve(m),all=new Set();
    assert.equal(rig.controls.length,3);
    for(const ctrl of rig.controls) {
        const joint=ctrl.joints[0],{members,pivot,axis}=joint;
        assert.ok(members.length>1);
        const positions=members.map(i=>m.bricks[i]).map(b=>[b.x,b.y,b.z]);
        const moved=positions.map(p=>A.rotatePoint(p,pivot,axis,ctrl.max));
        const distance=([a,b])=>Math.hypot(...a.map((v,i)=>v-b[i]));
        assert.ok(Math.abs(distance(positions)-distance(moved))<1e-7);
        for(const i of members) {
            assert.ok(m.bricks[i].motionUnit&&!m.bricks[i].bearing);
            assert.ok(!all.has(i));all.add(i);
        }
        for(const stop of ctrl.stops) assert.ok(stop.degrees>ctrl.max||stop.degrees<ctrl.min);
        if(ctrl.label==='Jaw') assert.ok(ctrl.stops.length>0);
        if(ctrl.label.includes('wing')) {
            for(const b of m.bricks.filter(b=>b.bearing===m.bricks[members[0]].motionUnit||b.motionUnit===m.bricks[members[0]].motionUnit)) {
                if(!b.swivel) continue;
                const sign=b.bearing?1:-1;
                assert.ok(Math.abs(b.x+2*sign*Math.sin(b.rotY)-pivot[0])<1e-6);
                assert.ok(Math.abs(b.z+2*sign*Math.cos(b.rotY)-pivot[2])<1e-6);
            }
        }
    }
    const tie=new ForgeGrid(),tip=m.bricks[rig.controls[0].joints[0].members.at(-1)].fp;
    tie.part('3005','RED',100,100,1,{links:[[tip.x0,tip.y0,tip.z0]]});
    const locked=M.inspect({bricks:[...m.bricks,...tie.parts]});
    assert.ok(locked.issues.some(issue=>issue.reason==='locked'));
    assert.ok(locked.rig.controls.every(ctrl=>ctrl.label!==rig.controls[0].label));
    const piano=build('grand piano');
    assert.equal(A.resolve(piano).controls.length,1);
    const copy=structuredClone(piano.bricks);
    copy.find(b=>b.bearing).z+=1;
    assert.equal(A.resolve({bricks:copy}),null);
    const extra=new ForgeGrid();
    const point=piano.bricks.find(b=>b.motionUnit&&!catalog[b.partId].isHinge);
    extra.part('3005','RED',Math.round(point.x),Math.round(point.z),Math.round(point.y/.4));
    assert.equal(A.resolve({bricks:[...piano.bricks,...extra.parts]}),null);
});
test('rankings favor recognized library contacts, keep blocked joints behind clear choices and survive missing data',()=>{
    const data={checks:[],assessed:30,bridges:4,balance:0,loose:0,pairs:new Map([['A>B',10]])};
    const good={structure:data,feedback:{built:0,problems:0}};
    const profile={totals:{topPairs:[['A>B',9]]}};
    const unknown={...good,structure:{...data,pairs:new Map([['C>D',10]])}};
    const blocked={...good,motion:{issues:[{reason:'rub'}]}};
    const choices=[blocked,unknown,good].map(model=>({model}));
    assert.deepEqual(rank(choices,profile,x=>x).map(t=>t.index),[2,1,0]);
    assert.deepEqual(rank(choices,null,x=>x).map(t=>t.index),[1,2,0]);
    assert.equal(evaluate(data,null,{built:99,problems:1},profile).tier,1);
    assert.equal(choices[0].model,blocked);
});
test('both guide and playback feedback affect only the exact design, deleted results stop affecting ranking',()=>{
    const m=build('red dragon'),map=new Map(),storage={getItem:k=>map.get(k)};
    const {plan}=customGuide(m,c.StudForgeContacts,catalog);
    const add=(key,outcome)=>map.set('studforge.trial.v1.'+key,JSON.stringify([{step:1,outcome}]));
    add(designKey(m),'built');
    add(plan.id+'-'+plan.revision,'blocked');
    assert.deepEqual(results(m,plan,storage),{built:1,problems:1});
    assert.deepEqual(results(m,{...plan,revision:'new'},storage),{built:1,problems:0});
    assert.deepEqual(results(build('blue car'),null,storage),{built:0,problems:0});
    map.clear();
    assert.deepEqual(results(m,plan,storage),{built:0,problems:0});
    assert.deepEqual(results(m,plan,{getItem(){throw Error()}}),{built:0,problems:0});
});
