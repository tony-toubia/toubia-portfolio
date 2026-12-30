import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {connections,comparison,summarize,axleFit,joinedFit} from '../../public/studforge/js/technic-bench.mjs';
import {enabled} from '../../public/studforge/js/bench.mjs';
import {balance,dependencies,runBench,shellTrial} from '../../public/studforge/js/virtual-bench.mjs';
import {expandBricks} from './build-guides.mjs';

test('bench defaults off on public, production, missing or failed preview checks',async()=>{
    const yes=async()=>({ok:true,json:async()=>({preview:true})});
    assert.equal(await enabled('localhost'),true);
    assert.equal(await enabled('www.tonytoubia.com',yes),false);
    assert.equal(await enabled('test.vercel.app',yes),true);
    assert.equal(await enabled('main.vercel.app',async()=>({ok:true,json:async()=>({preview:false})})),false);
    assert.equal(await enabled('unknown.vercel.app',async()=>{throw Error()}),false);
    assert.equal(await enabled('test.vercel.app.example.org',yes),false);
});
const I=[1,0,0,0,1,0,0,0,1],turn=[0,0,1,0,1,0,-1,0,0];
const rod=(partId,x=0,z=0)=>({partId,x,y:0,z,matrix:I});
const bore=(id,x,z=0)=>({...rod(id,x,z),matrix:turn,y:.5});
test('physical span, keyed sockets, free bearings and off-axis parts stay distinct',()=>{
    const shaft=rod('3705');
    const parts=[shaft,bore('32064a',-1.5),bore('3700',1.5),bore('3700',2.5),bore('3700',0,.05),rod('3700')];
    const r=connections(parts).rods[0];
    assert.equal(r.role,'drive');
    assert.deepEqual(r.hits.map(h=>h.i),[1,2]);
    assert.equal(r.reach,4);
    assert.equal(connections([shaft,bore('3700',1.9)]).rods[0].concerns[0].reason,'reach');
    assert.equal(connections([{...shaft,matrix:I.map(x=>x*2)}]).rods.length,0);
    assert.equal(connections([rod('2780'),bore('32064a',.5)]).rods[0].concerns[0].reason,'socket');
    assert.equal(connections([rod('32054'),bore('3700',-1)]).rods[0].hits.length,0);
});
test('mixed connectors engage the keyed end only, including after reversal',()=>{
    for(const id of ['43093','3749','11214','18651']) {
        const length=id==='43093'||id==='3749'?2:3;
        const offset=(length-1)/2;
        const parts=[rod(id),bore('3700',-offset),bore('32064b',offset)];
        const r=connections(parts).rods[0];
        assert.equal(r.role,'hybrid');
        assert.deepEqual(r.hits.map(h=>h.side),['pin','axle']);
        parts[0].matrix=[-1,0,0,0,1,0,0,0,-1];
        const reverse=connections(parts).rods[0];
        assert.equal(reverse.role,undefined);assert.equal(reverse.concerns[0].reason,'socket');
    }
});
test('separate shafts through the same two beams form one spaced brace, never two coincident pins',()=>{
    const parts=[bore('3701',-.5),bore('3701',.5),rod('2780',0,-1),rod('2780',0,1)];
    const result=connections(parts);
    assert.equal(result.braces.length,1);
    assert.deepEqual(result.braces[0],{parts:[0,1],members:[2,3]});
    assert.ok(result.rods.every(r=>r.role==='pair'));
    parts[3].z=-1;
    assert.equal(connections(parts).braces.length,0);
});
test('inline couplers require two aligned shafts entering opposite ends with one stud each',()=>{
    const parts=[{...rod('59443'),matrix:turn},rod('4519',-1.5),rod('3705',2)];
    assert.deepEqual(connections(parts).splices,[{i:0,members:[1,2],lengths:[3,4]}]);
    parts[2].x=-2;
    assert.deepEqual(connections(parts).splices,[]);
    assert.equal(connections([parts[0],rod('3705')]).rods[0].concerns[0].reason,'reach');
});
test('sizing counts clearance and retainers, comparisons need multiple source kits',()=>{
    assert.deepEqual(axleFit({stack:2,gap:.5,bushes:2}),{required:3.5,size:4,spare:.5});
    assert.equal(axleFit({stack:2,gap:-1,bushes:2}),null);
    assert.equal(axleFit({stack:2,gap:0,bushes:.5}),null);
    assert.equal(axleFit({stack:36,gap:0,bushes:0}).size,undefined);
    const observed={groups:{plainSplice:{counts:[['3 + 4',5]]}}};
    assert.deepEqual(joinedFit(3,2,observed)[0],{a:4,b:3,count:5,spare:0});
    assert.equal(joinedFit(1.5,3)[0].spare,.5);
    assert.deepEqual(joinedFit(32,1),[]);
    const study=connections([rod('3705'),bore('3700',-1.5),bore('3700',1.5)]);
    const profile=n=>({groups:summarize(Array.from({length:12},(_,i)=>({id:i%n,study})))});
    assert.equal(comparison(profile(2),study.rods[0]),undefined);
    assert.equal(comparison(profile(3),study.rods[0]).exact,true);
});
test('reference kit match is read-only and retains the paired pins and axle joiners in Red Five',()=>{
    const data=JSON.parse(fs.readFileSync('public/studforge/data/omr/10240-1.json'));
    const bricks=expandBricks(data),before=JSON.stringify(bricks);
    const r=connections(bricks);
    assert.equal(JSON.stringify(bricks),before);
    assert.ok(r.braces.some(b=>b.members.length===2&&b.members.every(i=>bricks[i].partId==='2780')));
    assert.ok(r.splices.some(s=>s.lengths.join('+')==='3+4'));
    // Both keyed and round holes are present, but the second fastener braces this pair.
    assert.ok(r.rods.some(s=>s.role==='pair'&&s.hits.some(h=>h.type==='key')&&s.hits.some(h=>h.type==='round')));
});
const c={console};
c.window=c;vm.createContext(c);
for(const file of ['colors','parts-catalog','bond','build-contacts','structure','articulation-core','mechanics',
    'forge-grid','forge-modules','brick-art','arena','design-options','blueprint','forge-builders','forge-builders-2',
    'forge-builders-3','models-db','generator','concept-core']) {
    vm.runInContext(fs.readFileSync('public/studforge/js/'+file+'.js','utf8'),c,{filename:file});
}

const generator=new c.BrickGenerator();

for(const file of ['knowledge','construction']) {
    c['STUDFORGE_'+file.toUpperCase()]=JSON.parse(fs.readFileSync('public/studforge/data/'+file+'.json'));
    vm.runInContext(fs.readFileSync('public/studforge/js/'+file+'.js','utf8'),c);
}

const analyze=parts=>c.StudForgeContacts.analyze(parts,c.LEGO_PARTS);
function tower(w) {
    const g=new c.ForgeGrid();
    for(let i=0;i<8;i++)g.part(w===1?'3005':'3003','RED',0,0,3*i);
    return g.tile();
}
test('tilt threshold agrees with narrow and broad towers, and pickup reverses the loaded side',()=>{
    for(const w of [1,2]){
        const bricks=tower(w),graph=analyze(bricks);
        const trial=balance(graph);
        assert.equal(trial.omitted,0);
        assert.ok(Math.abs(trial.weakest.g-w/9.6)<1e-8);
        const result=runBench({bricks},c);
        assert.equal(result.grips[0]?.count||0,w===1?7:0);
        assert.equal(result.risks.length,0);
        assert.equal(result.steps.visited,result.steps.total);
    }
});
test('a backup support keeps a stud from becoming a single point of failure',()=>{
    const g=new c.ForgeGrid();
    g.part('3005','RED',0,0,0);
    g.part('3005','RED',0,1,0);
    g.part('3023','RED',0,0,3);
    g.part('3005','RED',0,0,4);
    const many=nodes=>dependencies(analyze(nodes)).filter(c=>c.members.length>=2);
    assert.equal(many(g.parts).length,0);
    assert.equal(many(g.parts.slice(1)).length,1);
});
test('specialty weight trials stay separate from strict balance and skip rotated and ungrounded groups',()=>{
    const g=new c.ForgeGrid();
    g.part('3003','RED',0,0,0);
    g.part('3039','RED',0,0,3);
    const graph=analyze(g.parts);
    assert.equal(balance(graph).tested,0);
    assert.equal(shellTrial(graph).tested,2);
    assert.notEqual(shellTrial(graph).weakest.full,shellTrial(graph).weakest.half);
    g.parts[1].rotX=.2;
    assert.equal(shellTrial(analyze(g.parts)).tested,0);
    assert.throws(()=>runBench({bricks:g.parts,reference:true},c));
});
test('the candidate search reruns support checks without changing the build, guide or inventory',()=>{
    for(const p of ['elephant','giraffe']) {
        const m=generator.generateFromPrompt(p,0,{fasteners:2}),before=JSON.stringify(m);
        const r=runBench(m,c,c.StudForgeConcept.interior(m));
        assert.equal(JSON.stringify(m),before);
        assert.equal(r.risks.length,2);
        assert.ok(r.risks[0].step<=r.steps.total+1);
        const trial=r.trials[0];
        assert.ok(trial.contacts.every(n=>n>=2));
        assert.ok(trial.after<trial.before);
        assert.deepEqual(trial.sizes,p==='elephant'?[8,6,6]:[3,3,3]);
        const preview=m.bricks.slice();
        for(const {i,brick} of trial.changes)preview[i]=brick;
        assert.equal(c.StudForgeConcept.overlaps({bricks:preview}),false);
        assert.equal(runBench({bricks:preview},c).risks.length,0);
    }
});
test('generated motion ranges carry real member indices, axis and pivot to the isolated viewer',()=>{
    const m=generator.generateFromPrompt('red dragon',0,{fasteners:2});
    const r=runBench(m,c);
    assert.ok(r.controls.length);
    for(const j of r.controls.flatMap(r=>r.joints)){
        assert.ok(j.members.length&&j.members.every(i=>m.bricks[i]));
        assert.ok([...j.pivot,...j.axis,j.factor].every(Number.isFinite));
    }
});
