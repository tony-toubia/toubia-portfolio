import {customGuide,canPlan} from './custom-guide.mjs?v=3';
import {designKey,cleanNotes} from './build-notes.mjs?v=3';

// Local notes apply to the precise layout and step sequence. One bad step
// must not disappear behind dozens of positive reports for earlier steps.
export function results(model,plan,storage) {
    const read=(key,count)=>{
        try {
            const data=(storage||window.localStorage).getItem('studforge.trial.v1.'+key);
            return data?cleanNotes(JSON.parse(data),count):[];
        } catch {return [];}
    };
    const rows=read(designKey(model),new Set(model.bricks.map(b=>b.layer)).size);
    if(plan) rows.push(...read(plan.id+'-'+plan.revision,plan.steps.length));
    const built=rows.filter(r=>r.outcome==='built').length;
    return {built,problems:rows.length-built};
}

// Keep the historical comparison small. Counts describe common contacts,
// not load limits. No network request includes the prompt or the notes.
export function evaluate(structure,motion,feedback,profile,subject) {
    const {checks,assessed,pairs,bridges,balance,loose}=structure;
    const group=profile?.subjects?.[subject];
    const reference=group?.withContacts>=5&&group.supported>=100?group:profile?.totals;
    const common=new Set((reference?.topPairs||[]).map(row=>row[0]));
    let matches=0,total=0,expected=0;
    for(const [pair,count] of pairs) {
        total+=count;
        const [lower,upper]=pair.split('>');
        if(profile?.pairing?.neighbors?.[lower]?.includes(upper))expected+=count;
        if(common.has(pair)) matches+=count;
    }
    const issues=motion?.issues.length||0;
    const risk=checks.length/Math.max(1,assessed);
    const score= (total>=8?Math.min(2,6*matches/total):0)
        // Small tie-breaker from aggregate contacts, subordinate to checks.
        +(total>=8 ? .25*expected/total : 0)
        +Math.min(3,bridges/Math.max(12,assessed)*8)
        -Math.min(12,50*risk)-Math.min(10,5*(motion?.unsupported||0))
        -(assessed<4?3:0)
        +(feedback.built&&!feedback.problems?Math.min(2,feedback.built):0);
    // Use hard priority bands so historical popularity cannot outweigh
    // missing connections, a blocked mechanism or a physical failure.
    const blocked=balance+loose+issues;
    const tier=blocked?2:feedback.problems?1:0;
    const summary=[];
    if(feedback.problems) summary.push(feedback.problems+' reported '+(feedback.problems===1?'issue':'issues'));
    else if(feedback.built) summary.push(feedback.built+(feedback.built===1?' step':' steps')+' tried successfully');
    if(issues) summary.push(issues+' motion '+(issues===1?'warning':'warnings'));
    if(balance) summary.push('Check balance');
    if(checks.length) summary.push(checks.length+(checks.length===1?' support':' supports')+' to review');
    else if(assessed) summary.push(assessed+(assessed===1?' support':' supports')+' checked');
    if(motion?.unsupported) summary.push('Some joints untested');
    if(!summary.length) summary.push('Limited support data');
    return {score,tier,matches,subject:reference===group&&group?subject:null,summary:summary.join(' · '),blocked};
}
export function rank(entries,profile,read) {
    return entries.map((entry,index)=>{
        const data=read(entry.model);
        if(!data) return {...entry,index};
        const review=evaluate(data.structure,data.motion,data.feedback,profile,entry.model.knowledge?.subject||entry.model.construction?.subject);
        return {...entry,index,review};
    }).sort((a,b)=>(a.review?.tier??1)-(b.review?.tier??1)||
        (a.review?.blocked||0)-(b.review?.blocked||0)||
        (b.review?.score||0)-(a.review?.score||0)||a.index-b.index);
}

let profile;
function read(model) {
    if(!canPlan(model)) return null;
    const structure=window.StudForgeStructure.inspect(model);
    if(!structure) return null;
    const motion=window.StudForgeMechanics.inspect(model);
    let plan;
    try {
        const storage=window.localStorage;
        // Avoid rebuilding every guide on devices that have no guide feedback.
        for(let i=0;i<storage.length;i++) if(storage.key(i)?.startsWith('studforge.trial.v1.custom-')) {
            plan=customGuide(model,window.StudForgeContacts,window.LEGO_PARTS,window.StudForgeConcept.interior(model)).plan;
            break;
        }
    } catch { /* Private browsing or an unavailable guide. Playback notes still work. */ }
    return {structure,motion,feedback:results(model,plan)};
}
if(typeof window!=='undefined') {
    const loaded=fetch('data/engineering.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null)
        .then(p=>{if(p?.version===1)profile=p;}).catch(()=>{});
    window.StudForgeRanking={
        async compare(items) {
            await Promise.race([loaded,new Promise(resolve=>setTimeout(resolve,350))]);
            return rank(items,window.StudForgeTechniques?profile:{...profile,pairing:null},read);
        },
    };
}
