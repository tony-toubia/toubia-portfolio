// Repeatable comparison against the same generated models with only
// reinforcement disabled. Includes both local catalog profiles, no API calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {runBench} from '../../public/studforge/js/virtual-bench.mjs';
const c={console};
c.window=c;vm.createContext(c);
for(const file of ['colors','parts-catalog','bond','build-contacts','structure','articulation-core','mechanics',
    'forge-grid','forge-modules','brick-art','arena','design-options','blueprint','forge-builders','forge-builders-2',
    'forge-builders-3','models-db','generator','concept-core']) {
    vm.runInContext(fs.readFileSync('public/studforge/js/'+file+'.js','utf8'),c,{filename:file});
}
const {StudForgeStructure:S,StudForgeMechanics:M}=c;
const generator=new c.BrickGenerator();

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

for(const file of ['knowledge','construction']) {
    c['STUDFORGE_'+file.toUpperCase()]=JSON.parse(fs.readFileSync('public/studforge/data/'+file+'.json'));
    vm.runInContext(fs.readFileSync('public/studforge/js/'+file+'.js','utf8'),c);
}
const prompts=['The O2 Arena','red dragon','green house','castle','space rocket','blue car','a large house','a haunted castle','lighthouse','pyramid','lion','dinosaur','T-rex','spaceship','Pirate ship','tree house','Viking ship','plane','hawk','monkey','fire truck','race car','tractor','elephant','apartment','giraffe','robot','crane','skyscraper','turtle','small yellow cottage','tower','train','fortress'];

const bench=process.argv.includes('--bench')?{steps:0,visited:0,screened:0,complete:0,strictParts:0,shellParts:0,
    dependencies:0,grips:0,reinforcements:0}:null;
const totals={designs:0,improved:0,oldParts:0,newParts:0,oldSeams:0,newSeams:0,oldChecks:0,newChecks:0,
    movingDesigns:0,movingGroups:0,issues:0,unsupported:0};
for(const p of prompts) for(const variant of [0,1,2]) {
    const model=generator.generateFromPrompt(p,variant,{fasteners:2});
    if(bench){
        const before=JSON.stringify(model);
        const r=runBench(model,c,c.StudForgeConcept.interior(model));
        assert.equal(before,JSON.stringify(model));
        bench.steps+=r.steps.total;
        for(const key of ['visited','screened','complete'])bench[key]+=r.steps[key];
        bench.strictParts+=r.balance.tested;bench.shellParts+=r.shell.tested;
        bench.dependencies+=r.risks.length;bench.grips+=r.grips.length;
        bench.reinforcements+=r.trials.length;
    }
    const active=S.reinforce;
    let prior;
    try {
        S.reinforce=()=>{};
        prior=generator.generateFromPrompt(p,variant,{fasteners:2});
    } finally {S.reinforce=active;}
    assert.deepEqual(occupancy(prior.bricks),occupancy(model.bricks),p+' '+variant+' changed occupied space');
    const a=S.inspect(prior),b=S.inspect(model);
    for(const key of ['balance','groups','loose','offsets','singles','seams'])
        assert.ok(a[key]>=b[key],p+' '+variant+' regressed '+key);
    totals.designs++;
    totals.improved+=!!model.reinforcement;
    totals.oldParts+=prior.bricks.length;
    totals.newParts+=model.bricks.length;
    totals.oldSeams+=a.seams;
    totals.newSeams+=b.seams;
    totals.oldChecks+=a.checks.length;
    totals.newChecks+=b.checks.length;
    const motion=M.inspect(model);
    if(!motion) continue;
    totals.movingDesigns+=!!motion.rig;
    totals.movingGroups+=motion.rig?.controls.reduce((n,ctrl)=>n+ctrl.joints.length,0)||0;
    totals.issues+=motion.issues.length;
    totals.unsupported+=motion.unsupported;
}
if(bench)totals.bench=bench;
console.log(JSON.stringify(totals,null,2));
