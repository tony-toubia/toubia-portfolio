import {inventory} from './assembly-core.mjs?v=3';
import {customGuide} from './custom-guide.mjs?v=3';
import {results} from './design-ranking.mjs?v=5';

export function coverage(bricks,guide) {
    if(!guide?.plan||bricks.length!==guide.bricks.length)return false;
    const expected=new Set(bricks),seen=new Set();
    for(const step of guide.plan.steps)for(const i of inventory(guide.plan,step)){
        const part=guide.bricks[i];
        if(!expected.has(part)||seen.has(part))return false;
        seen.add(part);
    }
    return seen.size===bricks.length;
}

// Only anonymous aggregate measurements and unresolved catalog combinations
// may leave this module. A simulation cannot certify clutch, safety or play.
export function audit(model,bench,catalog,guide,feedback) {
    const count=model.bricks.length;
    const complete=coverage(model.bricks,guide);
    const unknown=catalog?.rows.filter(r=>!r.key).map(({part,color,qty})=>({part,color,qty}));
    const verified=catalog?.count===count ? count-catalog.unknown : null;
    const budget=model.concept?.sections?.reduce((s,g)=>s+g.budget,0);
    const concerns=[];
    if(!complete)concerns.push('Check instruction coverage');
    if(verified!==count)concerns.push('Verify the parts and colors');
    if(bench.checks.length||bench.risks.length)concerns.push('Inspect supports and handling');
    if(bench.issues.length||bench.unsupported)concerns.push('Check joints and clearances');
    if(bench.steps.complete!==bench.steps.total)concerns.push('Check untested intermediate steps');
    if(feedback.problems)concerns.push('Resolve reported build problems');
    return {version:1,status:'Prototype',count,budget,verified,unknown,estimate:catalog?.estimate,
        coverage:complete,steps:guide?.plan.steps.length,concerns,feedback,
        required:['Confirm availability and current pricing','Check collisions, clutch and assembly access with real parts',
            'Have independent builders follow the guide and record corrections','Retest stability, handling and play after changes']};
}

export async function reviewBuild(sf,model,bench) {
    let catalog,guide;
    try {catalog=await sf.collection.audit(model);}catch { /* Show missing coverage. */ }
    try {guide=customGuide(model,window.StudForgeContacts,window.LEGO_PARTS,window.StudForgeConcept.interior(model));}
    catch { /* No passing guide claim without an exact inventory match. */ }
    return audit(model,bench,catalog,guide,results(model,guide?.plan));
}
