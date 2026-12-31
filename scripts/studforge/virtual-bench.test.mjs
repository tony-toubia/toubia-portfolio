import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {connections,comparison,summarize,axleFit,joinedFit} from '../../public/studforge/js/technic-bench.mjs';
import {enabled} from '../../public/studforge/js/bench.mjs';
import {balance,dependencies,runBench,shellTrial} from '../../public/studforge/js/virtual-bench.mjs';
import {expandBricks} from './build-guides.mjs';
import {construction,requests,prepare} from '../../public/studforge/js/design-techniques.mjs';
import {solveTrain,solveCompound} from '../../public/studforge/js/gear-mesh.mjs';
import {lander,sunset,gearbox,gearTrain} from '../../public/studforge/js/technique-samples.mjs';
import {driveSize,inspectDrive} from '../../public/studforge/js/axle-frame.mjs';
import {customGuide} from '../../public/studforge/js/custom-guide.mjs';
import {chartGuide,chartFrame} from '../../public/studforge/js/art-guide.mjs';

test('bench defaults off on public, production, missing or failed preview checks',async()=>{
    const yes=async()=>({ok:true,json:async()=>({preview:true})});
    assert.equal(await enabled('localhost'),true);
    assert.equal(await enabled('www.tonytoubia.com',yes),false);
    assert.equal(await enabled('test.vercel.app',(path,options)=>{
        assert.equal(path,'/api/studforge/bench');
        assert.equal(options.credentials,'same-origin');
        assert.equal(options.redirect,'error');
        return yes();
    }),true);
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
test('stud-ended half pins need the right bore, seat direction and underside grid',()=>{
    const receiver=bore('6541',-.5);
    const pin={...rod('89678'),partName:'Technic Pin 1/2',color:'RED'};
    const face={...rod('3024',.4),matrix:[0,1,0,-1,0,0,0,0,1]};
    const check=(...parts)=>connections(parts).mounts;
    const result=connections([receiver,pin,face]);
    assert.equal(result.unknown,0);
    assert.equal(result.rods.length,0);
    assert.deepEqual(result.mounts.panels,[{face:2,mounts:[{pin:1,holder:0,face:2}]}]);
    assert.equal(check(receiver,{...pin,partId:'4274',color:'BLUE'},face).panels.length,1);
    for(const invalid of [bore('32064a',-.5),bore('6541',-.58),bore('6541',.5),{...receiver,segment:true}])
        assert.equal(check(invalid,pin,face).seats.length,0);
    for(const invalid of [rod('3024',.4),{...face,x:.6},{...face,z:.1},{...face,partId:'3005'},
        {...face,x:-.4,matrix:[0,-1,0,1,0,0,0,0,1]}]){
        assert.deepEqual(check(receiver,pin,invalid).seats,[{pin:1,holder:0}]);
    }
    assert.deepEqual(check(receiver,pin,pin,face).seats,[]);
    assert.deepEqual(check(receiver,pin,face,face).panels,[]);
    assert.deepEqual(check(receiver,pin,face,rod('2780',-1)).seats,[]);
});
test('opposed half pins can occupy separate holes but cannot share the same bore',()=>{
    const brick=bore('32000',-.5);
    const a=rod('89678',0,.5),b={...rod('89678',-1,-.5),matrix:[-1,0,0,0,1,0,0,0,-1]};
    const two=connections([brick,a,b]);
    assert.equal(two.mounts.seats.length,2);
    assert.equal(two.mounts.panels.length,0);
    assert.equal(connections([brick,a,{...b,z:.5}]).mounts.seats.length,0);
});
test('clip jaws require an exposed bar long enough to seat them',()=>{
    const rail=rod('48336'),jaw={...rod('60470b',0,2),matrix:[-1,0,0,0,1,0,0,0,-1]};
    const count=(...parts)=>connections(parts).mounts.grips.length;
    assert.equal(count(rail,jaw),2);
    assert.equal(count(rail,{...jaw,x:.12}),1);
    assert.equal(count(rail,{...jaw,z:2.05}),0);
    assert.equal(count(rail,{...jaw,partId:'60897'}),0);
    assert.equal(count(rail,rail,jaw),0);
    assert.equal(count(rail,jaw,jaw),0);
    assert.equal(count(rod('2540'),jaw),0); // supports are not gripping surfaces
    assert.equal(count(rod('2540'),{...jaw,partId:'11476'}),1);
    const claw={...rod('63868',3),matrix:[-1,0,0,0,1,0,0,0,-1]};
    assert.equal(count(rod('60478'),claw),1);
    assert.equal(count(rod('60478'),{...claw,z:.05}),0);
    assert.equal(count(rod('3705'),claw),0);
});
test('Town House mounts are counted by facing piece and by bar, without changing the source',()=>{
    const parts=expandBricks(JSON.parse(fs.readFileSync('public/studforge/data/omr/4954-1.json')));
    const before=JSON.stringify(parts),study=connections(parts);
    const profile=summarize([{id:'4954-1',study}]);
    assert.deepEqual(profile.panelPins,{n:2,kits:1,counts:[[2,2]]});
    assert.deepEqual(profile.clipsPerBar,{n:2,kits:1,counts:[[1,2]]});
    assert.ok(study.mounts.panels.every(p=>parts[p.face].partId==='3020'));
    assert.equal(JSON.stringify(parts),before);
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
function complete({bricks,plan}) {
    assert.deepEqual(plan.steps.flatMap(s=>s.add||[]).sort((a,b)=>a-b),Array.from(bricks.keys()));
}
test('pilot uses checked geometry, a single body and one guide entry per physical piece',()=>{
    const opts=lander(),generate=o=>generator.generateFromPrompt('Survey lander',0,o);
    const base=generate(opts);
    assert.equal(base.fittings,undefined);
    assert.equal(analyze(base.bricks).groups.length,1);
    c.StudForgeTechniques=construction(c);
    try {
        const model=generate(opts),before=JSON.stringify(model);
        assert.equal(model.fittings.assemblies.length,3);
        assert.equal(analyze(model.bricks).groups.length,1);
        assert.equal(c.StudForgeConcept.quality(model).length,0);
        assert.equal(c.StudForgeStructure.inspect(model).checks.length,0);
        const {mounts}=runBench(model,c);
        assert.equal(mounts.grips.length,2);
        assert.equal(mounts.panels.length,1);
        assert.equal(mounts.panels[0].mounts.length,2);
        for(const {pin,holder} of mounts.panels[0].mounts){
            assert.equal(model.bricks[pin].partId,'4274');
            assert.equal(model.bricks[holder].partId,'32000');
        }
        const guide=customGuide(model,c.StudForgeContacts,c.LEGO_PARTS);
        assert.deepEqual(guide.plan.steps.slice(-4).map(s=>s.action),['pins','face','flap','flap']);
        complete(guide);
        assert.deepEqual(Array.from(guide.bricks,b=>b.partId+'-'+b.color).sort(),Array.from(model.bricks,b=>b.partId+'-'+b.color).sort());
        assert.equal(JSON.stringify(model),before);
        const bad=lander();
        bad.mounts.push(bad.mounts[0]);
        assert.deepEqual(generate(bad).bricks,base.bricks,'no partial swaps on duplicate reservations');
        const blocked=lander();
        blocked.blueprint.ops.push({op:'box',color:'WHITE',x0:6,x1:7,y0:1,y1:9,z0:8,z1:8});
        assert.deepEqual(generate(blocked).bricks,generate({...blocked,mounts:[]}).bricks);
        const legacy={...base,construction:{source:'omr',n:3}};
        assert.equal(runBench(legacy,c).mounts,undefined);
        complete(customGuide(legacy,c.StudForgeContacts,c.LEGO_PARTS));
    } finally { delete c.StudForgeTechniques; }
});

test('reject a holder on just one stud and refuse missing geometry or arbitrary poses',async()=>{
    const grid=new c.ForgeGrid(),pilot=construction(c);
    grid.set(1,0,1,'RED');
    for(let y=1;y<=3;y++)for(let x=1;x<=2;x++)grid.set(x,y,1,'WHITE');
    const panel={kind:'panel',x:1,y:1,z:1,color:'RED'};
    const plan=requests([{...panel,matrix:[1]},{...panel,x:3},{...panel,color:'UNKNOWN'},{...panel,y:1.5},panel],{w:4,d:4},c.LEGO_COLORS);
    assert.deepEqual(plan,[panel]);
    assert.equal(pilot.reserve(grid,plan),true);
    const bricks=grid.tile();
    assert.equal(analyze(bricks).nodes.find(n=>n.b.mountBase).sites.length,1);
    assert.equal(pilot.fit({kind:'blueprint',bricks},plan),false);
    const builder={bakedCache:new Map(),preload(){}};
    assert.equal(await prepare(plan,builder),false);
    builder.preload=ids=>ids.forEach(id=>builder.bakedCache.set(id,{geometry:{}}));
    assert.equal(await prepare(plan,builder),true);
    assert.deepEqual([...builder.bakedCache.keys()],['32000','4274','3069b']);
});

for(const n of [32,48])for(const finish of ['tile','stud','relief']){
    test(n+' '+finish+' charts show each physical tile once, after its backing',()=>{
        const opts=sunset(),op=opts.blueprint.ops[0];
        op.finish=finish;
        opts.blueprint.base.w=opts.blueprint.base.d=n;
        if(n===48)op.rows=Array.from({length:n},(_,i)=>op.rows[i%32]+op.rows[i%32].slice(0,16));
        const model=generator.generateFromPrompt('Sunset ridge',0,opts),before=JSON.stringify(model);
        const guide=chartGuide(model),{plan,bricks}=guide;
        complete(guide);
        assert.equal(plan.chart.size,n);
        assert.equal(new Set(plan.steps.map(s=>s.region)).size,n*n/256);
        assert.ok(plan.steps.some(s=>s.phase==='Color field'));
        assert.equal(plan.steps.some(s=>s.level>2),finish==='relief');
        for(const [k,s] of plan.steps.entries()){
            assert.ok(s.add.length>0&&s.add.length<=12);
            if(k)assert.ok(s.level>=plan.steps[k-1].level);
            const {ids}=chartFrame(plan,bricks,k);
            for(const i of s.add){
                const f=bricks[i].fp;
                assert.equal(ids.filter(v=>v===i).length,f.w*f.l);
            }
        }
        assert.equal(JSON.stringify(model),before);
        assert.throws(()=>chartGuide({...model,bricks:bricks.slice(1)}));
    });
}

function withDrive(fn){
    c.StudForgeTechniques=construction(c);
    try{return fn();}finally{delete c.StudForgeTechniques;}
}
const buildDrive=o=>generator.generateFromPrompt(o.blueprint.name,0,o);
for(const [depth,length,id] of [[4,8,'3707'],[6,10,'3737'],[8,12,'3708']]){
    test(depth+' stud hollow drive fits a '+length+'L shaft through both bearings',()=>withDrive(()=>{
        const opts=gearbox(depth),model=buildDrive(opts),before=JSON.stringify(model);
        const {frame,members}=model.fittings.drive;
        const [axle,rear,front,gear,crank]=members;
        const graph=analyze(model.bricks);
        assert.equal(graph.groups.length,1);
        assert.equal(graph.groups[0].grounded,true);
        assert.equal(c.StudForgeStructure.inspect(model).checks.length,0);
        assert.equal(c.StudForgeConcept.quality(model).length,0);
        assert.deepEqual(Array.from(graph.nodes[axle].links),frame.slice(1,3));
        for(const i of [rear,front,gear,crank])assert.deepEqual(Array.from(graph.nodes[i].edges),[axle]);
        for(const i of frame.slice(1,3))assert.equal(model.bricks[i].partId,'3701');
        const study=connections(model.bricks),rod=study.rods.find(r=>r.i===axle);
        assert.equal(rod.id,id);
        assert.equal(rod.l,length);
        assert.equal(rod.role,'drive');
        assert.equal(rod.concerns.length,0);
        assert.deepEqual(rod.hits.map(h=>h.type),['gear','bush','round','round','bush','key']);
        assert.ok(Math.abs(rod.reach-(depth+3.6))<1e-6);
        const r=runBench(model,c),rig=c.StudForgeArticulation.resolve(model);
        assert.equal(r.drive.size,length);
        assert.ok(Math.abs(r.drive.spare-.4)<1e-6);
        assert.equal(r.controls.length,1);
        const joint=rig.controls[0].joints[0];
        assert.deepEqual(joint.members,members);
        assert.equal(frame.some(i=>joint.members.includes(i)),false);
        assert.deepEqual(joint.axis,[0,0,1]);
        const [x,y,z]=joint.pivot;
        const end=c.StudForgeArticulation.rotatePoint([x,y+2,z],joint.pivot,joint.axis,90);
        assert.ok(Math.abs(end[0]-x+2)<1e-6&&Math.abs(end[1]-y)<1e-6);
        const guide=customGuide(model,c.StudForgeContacts,c.LEGO_PARTS);
        complete(guide);
        const actions=guide.plan.steps.map(s=>s.action);
        for(const name of ['rails','bearings']){
            assert.ok(actions.indexOf('foundation')<actions.indexOf(name));
            assert.ok(actions.indexOf(name)<actions.indexOf('cap'));
        }
        assert.deepEqual(actions.slice(-4),['shaft','bushes','driveGear','crank']);
        assert.equal(JSON.stringify(model),before);
    }));
}

for(const [train,teeth,factors,ratio] of [
    ['reduction',[8,24],[1,-1/3],'3:1'],['equal',[16,16],[1,-1],'1:1'],
    ['speedup',[24,8],[1,-3],'1:3'],['idler',[8,24,8],[1,-1/3,1],'1:1'],
]){
    test(train+' links only its own gears and keyed riders through a full cycle',()=>withDrive(()=>{
        const model=buildDrive(gearTrain(train)),before=JSON.stringify(model);
        const {bricks}=model,{frame,members}=model.fittings.drive;
        const graph=analyze(bricks),r=runBench(model,c),{shafts}=r.drive;
        const {joints}=c.StudForgeArticulation.resolve(model).controls[0];
        assert.equal(graph.groups.length,1);
        assert.ok(graph.groups[0].grounded);
        assert.equal(c.StudForgeStructure.inspect(model).checks.length,0);
        assert.equal(c.StudForgeConcept.quality(model).length,0);
        assert.equal(r.controls.length,1);
        assert.deepEqual(joints.map(j=>j.factor),factors);
        assert.deepEqual(r.drive.train.teeth,teeth);
        assert.equal(r.drive.train.ratio,ratio);
        assert.deepEqual(r.controls[0].members,members);
        assert.equal(new Set(members).size,members.length);
        for(const [i,s] of shafts.entries()){
            assert.equal(s.size,i===0?12:10);
            assert.equal(bricks[s.axle].partId,i===0?'3708':'3737');
            assert.deepEqual(Array.from(graph.nodes[s.axle].links),frame.slice(1,3));
            assert.ok(joints[i].members.includes(s.gear));
            for(const j of joints[i].members.slice(1))assert.deepEqual(Array.from(graph.nodes[j].edges),[s.axle]);
        }
        // Transform the actual gear matrices using the viewer's factors.
        // The teeth must stay phased for negative and positive inputs.
        for(let deg=-1080;deg<=1080;deg+=5){
            const pose=shafts.map(({gear},i)=>{
                const g=bricks[gear],phase=Math.atan2(g.matrix[3],g.matrix[0])+deg*Math.PI/180*joints[i].factor;
                const cos=Math.cos(phase),sin=Math.sin(phase);
                return {...g,matrix:[cos,-sin,0,sin,cos,0,0,0,1]};
            });
            assert.deepEqual(solveTrain(pose)?.factors,factors);
        }
        const guide=customGuide(model,c.StudForgeContacts,c.LEGO_PARTS);
        complete(guide);
        const actions=guide.plan.steps.map(s=>s.action);
        assert.deepEqual(actions.slice(-4-shafts.length),[shafts.length===3?'idlerShafts':'pairShafts',
            'trainStops','driveGear',...shafts.slice(1).map(()=>'meshGear'),'pointer','crank']);
        assert.equal(JSON.stringify(model),before);
    }));
}

test('bad spacing, phase, gear plane, shaft membership and crank clearance fail closed',()=>withDrive(()=>{
    const model=buildDrive(gearTrain()),{shafts:[a,b]}=inspectDrive(model).drive;
    const input=model.bricks[a.gear],output=model.bricks[b.gear];
    for(const change of [{x:output.x+.01},{x:output.x-.01},{z:output.z+.1},
        {partId:'4019'},{partId:'unknown'},{matrix:input.matrix},{matrix:[1,0,0,0,0,-1,0,1,0]}]){
        assert.equal(solveTrain([input,{...output,...change}]),null);
    }
    for(const change of [
        p=>p[b.gear].matrix=input.matrix,p=>p[b.gear].onDriveShaft=1,p=>p[b.arm].z+=2,
        p=>p[b.axle].x-=.3,p=>p[a.axle].partId='3737',
    ]){
        const m=structuredClone(model);
        change(m.bricks);
        assert.equal(inspectDrive(m).rig,null);
        assert.equal(c.StudForgeArticulation.resolve(m),null);
    }
    for(const [x,z] of [[7,11],[8,10],[9,1],[6,5]]){
        const o=gearTrain();
        o.blueprint.ops.push({op:'box',x0:x,x1:x,z0:z,z1:z,color:'WHITE',y0:1,y1:9});
        const fallback=buildDrive(o);
        assert.equal(fallback.fittings,undefined);
        assert.deepEqual(fallback.bricks,buildDrive({...o,mounts:[]}).bricks);
    }
}));

test('train requests constrain the layout and preload only available part geometry',async()=>{
    const o=gearTrain('idler'),m=o.mounts[0];
    const read=list=>requests(list,o.blueprint.base,{RED:1});
    assert.deepEqual(read([{...m,factor:9,gear:'unknown'}]),[m]);
    for(const bad of [{train:'constructor'},{train:['equal']},{depth:4},{y:4},{x:8},{z:10}]){
        assert.deepEqual(read([{...m,...bad}]),[]);
    }
    assert.deepEqual(read([m,m]),[]);
    const bakedCache=new Map();
    const preload=async ids=>ids.filter(id=>id!=='3648b').forEach(id=>bakedCache.set(id,{geometry:true}));
    assert.equal(await prepare([m],{preload,bakedCache}),false);
    bakedCache.set('3648b',{geometry:true});
    assert.equal(await prepare([m],{preload,bakedCache}),true);
    for(const id of ['3713','3894','3647','3648b','3737','3708','41677','6632'])assert.ok(bakedCache.has(id));
});

for(const [key,total,last] of [['compound',68,'crank'],['bevel',53,'sidePointer'],['piston',66,'cylinderPins']]){
    test(key+' gives a single connected model, complete guide and reversible rig',()=>withDrive(()=>{
        const model=buildDrive(gearTrain(key)),before=JSON.stringify(model);
        const {bricks}=model,{frame,members}=model.fittings.drive;
        assert.equal(bricks.length,total);
        const graph=analyze(bricks);
        assert.equal(graph.groups.length,1);
        assert.ok(graph.groups[0].grounded);
        assert.ok(!graph.nodes.some(n=>n.unresolved));
        assert.equal(c.StudForgeStructure.inspect(model).checks.length,0);
        assert.equal(c.StudForgeConcept.quality(model).length,0);
        const report=runBench(model,c),[control]=report.controls;
        assert.equal(report.controls.length,1);
        assert.deepEqual(control.joints,c.StudForgeArticulation.resolve(model).controls[0].joints);
        assert.equal(new Set(control.members).size,control.members.length);
        assert.ok(control.members.every(i=>members.includes(i)&&!frame.includes(i)));
        const guide=customGuide(model,c.StudForgeContacts,c.LEGO_PARTS);
        complete(guide);
        assert.equal(guide.plan.steps.at(-1).action,last);
        for(const {b,links} of analyze(guide.bricks).nodes){
            if(['2854','2850b'].includes(b.partId))assert.equal(links.size,2);
        }
        assert.equal(JSON.stringify(model),before);
        for(const i of [...members,...frame]){
            const m=structuredClone(model);
            m.bricks[i].x+=.1;
            assert.equal(c.StudForgeArticulation.resolve(m),null);
        }
    }));
}

test('both compound meshes stay in phase for nine turns and the shared shaft stays keyed',()=>withDrive(()=>{
    const model=buildDrive(gearTrain('compound')),r=runBench(model,c);
    const [input,mid,out]=r.drive.shafts;
    const parts=[input.gear,mid.wheel,mid.gear,out.gear].map(i=>model.bricks[i]);
    const factors=r.controls[0].joints.map(j=>j.factor);
    assert.deepEqual(factors,[1,-1/3,1/9]);
    assert.equal(r.drive.train.ratio,'9:1');
    assert.deepEqual(r.drive.shafts.map(s=>s.size),[12,10,10]);
    for(let angle=-3240;angle<=3240;angle+=9){
        const pose=parts.map((g,i)=>{
            const a=Math.atan2(g.matrix[3],g.matrix[0])+angle*Math.PI/180*factors[[0,1,1,2][i]];
            const x=Math.cos(a),y=Math.sin(a);
            return {...g,matrix:[x,-y,0,y,x,0,0,0,1]};
        });
        assert.deepEqual(solveCompound(pose)?.factors,factors);
    }
    const bad=structuredClone(parts);
    bad[2].onDriveShaft=1;
    assert.equal(solveCompound(bad),null);
}));

test('right angle layout uses perpendicular bearings, staggered teeth and opposed 1:1 rotation',()=>withDrive(()=>{
    const m=buildDrive(gearTrain('bevel')),report=runBench(m,c);
    const [input,output]=report.controls[0].joints;
    assert.deepEqual([input.axis,output.axis],[[0,0,1],[1,0,0]]);
    assert.deepEqual([input.factor,output.factor],[1,-1]);
    const [a,b]=report.drive.gears.map(i=>m.bricks[i]);
    assert.equal(a.partId,'32270');assert.equal(b.partId,'32270');
    assert.deepEqual([b.x-a.x,b.y-a.y,b.z-a.z],[1,0,-1]);
    assert.ok(Math.abs(Math.atan2(a.matrix[3],a.matrix[0])-Math.PI/12)<1e-7);
    const rods=connections(m.bricks).rods;
    assert.equal(rods.length,2);
    for(const r of rods){
        assert.equal(r.l,5);
        assert.equal(r.hits.filter(h=>h.type==='round').length,2);
        assert.equal(r.concerns.length,0);
    }
}));

test('pistons stay on axis, rods join both pivots at constant length and stroke is one stud',()=>withDrive(()=>{
    const m=buildDrive(gearTrain('piston')),core=c.StudForgeArticulation;
    const {joints}=core.resolve(m).controls[0];
    const position=b=>[b.x,b.y,b.z];
    const close=(a,b)=>assert.ok(a.every((n,i)=>Math.abs(n-b[i])<1e-7));
    for(const k of [1,3]){
        const rod=joints[k],piston=joints[k+1],r=m.bricks[rod.members[0]],p=m.bricks[piston.members[0]];
        const end=position(r).map((n,i)=>n+2*r.matrix[1+3*i]),levels=[];
        assert.equal(p.partId,'2851');assert.equal(r.partId,'2852');
        for(let a=-360;a<=360;a++){
            const rodPose=core.jointPose(rod,a),slide=core.jointPose(piston,a);
            const wrist=core.posePoint(position(p),piston,slide);
            const pin=core.posePoint(position(r),rod,rodPose);
            close(pin,core.rotatePoint(position(r),joints[0].pivot,joints[0].axis,a));
            close(wrist,core.posePoint(end,rod,rodPose));
            close([wrist[0],wrist[2]],[p.x,p.z]);
            close([Math.hypot(...pin.map((v,i)=>v-wrist[i]))],[2]);
            levels.push(slide.height);
        }
        close([Math.min(...levels),Math.max(...levels),levels[450]],[0,1,k===1?0:1]);
    }
    const guide=customGuide(m,c.StudForgeContacts,c.LEGO_PARTS);
    assert.deepEqual(guide.plan.steps.slice(-5).map(s=>s.action),
        ['crankCore','crankEnds','pistonHeads','cylinderBlock','cylinderPins']);
}));

test('side pointer, piston access and compound gear obstructions revert the whole mount',()=>withDrive(()=>{
    for(const [kind,x,z] of [['bevel',10,5],['piston',6,4],['compound',6,1]]){
        const o=gearTrain(kind);
        o.blueprint.ops.push({op:'box',x0:x,x1:x,z0:z,z1:z,color:'WHITE',y0:1,y1:14});
        const fallback=buildDrive(o);
        assert.equal(fallback.fittings,undefined);
        assert.deepEqual(fallback.bricks,buildDrive({...o,mounts:[]}).bricks);
    }
}));

test('a short shaft, missing retainer, keyed bearing or skewed part disables the joint',()=>withDrive(()=>{
    const model=buildDrive(gearbox());
    for(const change of [
        (p,d)=>p[d.members[0]].partId='3707',
        (p,d)=>p[d.members[1]].partId='3005',
        (p,d)=>p[d.frame[1]].partId='32064a',
        (p,d)=>p[d.frame[2]].x+=.1,
        (p,d)=>p[d.members[4]].matrix=[1,0,0,0,1,0,0,0,1],
        (p,d)=>p[d.members[3]].z+=.3,
        (p,d)=>p[d.frame[5]].partId='3023',
    ]){
        const m=structuredClone(model);
        change(m.bricks,m.fittings.drive);
        assert.equal(inspectDrive(m).issues[0].reason,'axis');
        assert.equal(c.StudForgeArticulation.resolve(m),null);
    }
}));

test('reject blocked insertion, interference during the turn and occupied frame cells',()=>withDrive(()=>{
    const model=buildDrive(gearbox());
    const obstruction=(x,z)=>({partId:'3005',x,z,y:2.8,fp:{x0:x,z0:z,y0:7,w:1,l:1,hp:3}});
    for(const [x,z] of [[7,10],[7,11],[6,1],[5,5]]){
        const m=structuredClone(model);
        m.bricks.push(obstruction(x,z));
        assert.equal(inspectDrive(m).issues[0].reason,'blocked');
        assert.equal(c.StudForgeArticulation.resolve(m),null);
        const o=gearbox();
        o.blueprint.ops.push({op:'box',x0:x,x1:x,z0:z,z1:z,color:'WHITE',y0:1,y1:9});
        const fallback=buildDrive(o);
        assert.equal(fallback.fittings,undefined);
        assert.deepEqual(fallback.bricks,buildDrive({...o,mounts:[]}).bricks);
    }
    model.bricks.push(obstruction(9,10));
    assert.ok(inspectDrive(model).rig,'outside the sweep');
}));

test('drive requests are optional, bounded and cannot supply custom shaft or member data',async()=>{
    const opts=gearbox(),m=opts.mounts[0],base=opts.blueprint.base;
    assert.equal(buildDrive(opts).fittings,undefined);
    assert.equal(driveSize(5),null);
    const clean=entries=>requests(entries,base,c.LEGO_COLORS);
    assert.deepEqual(clean([{...m,axle:2,members:[0,1],matrix:[2]}]),[m]);
    for(const p of [{depth:5},{x:0},{y:5},{z:7},{x:8},{z:10},{y:46},{color:'UNKNOWN'}]){
        assert.deepEqual(clean([{...m,...p}]),[]);
    }
    assert.deepEqual(clean([m,lander().mounts[0]]),[]);
    const cached=new Map();
    const builder={bakedCache:cached,preload:ids=>ids.forEach(id=>{if(id!=='3737')cached.set(id,{geometry:{}});})};
    assert.equal(await prepare([m],builder),false);
    cached.set('3737',{geometry:{}});
    assert.equal(await prepare([m],builder),true);
    assert.deepEqual([...cached.keys()].sort(),['3701','3713','3737','4019','6632']);
});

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
