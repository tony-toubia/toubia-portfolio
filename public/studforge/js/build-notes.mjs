// User-entered rehearsal outcomes stay separate from inventory and build progress.
// Keyed by exact part arrangement so edited designs don't inherit prior results.
const reasons={built:'Built successfully',loose:'Loose connection',blocked:'Cannot fit the next piece',
    unstable:'Unstable section',collision:'Parts overlap',motion:'Joint is blocked',wrong:'Wrong part or count'};
export function designKey(model) {
    let a=2166136261,b=5381;
    for(const p of model.bricks) {
        const s=JSON.stringify([p.partId,p.color,p.x,p.y,p.z,p.rotX,p.rotY,p.rotZ,p.layer,p.matrix]);
        for(let i=0;i<s.length;i++) {
            a=Math.imul(a^s.charCodeAt(i),16777619);
            b=(Math.imul(b,33)^s.charCodeAt(i));
        }
    }
    return [model.bricks.length,(a>>>0).toString(36),(b>>>0).toString(36)].join('-');
}

export function cleanNotes(rows,last) {
    if(!Array.isArray(rows)) return [];
    const seen=new Set(),out=[];
    for(const row of rows) {
        const step=row?.step,outcome=row?.outcome;
        if(!Number.isInteger(step)||step<1||step>last||seen.has(step)||
            typeof outcome!=='string'||!Object.hasOwn(reasons,outcome)) continue;
        seen.add(step);
        out.push({step,outcome});
    }
    return out.sort((a,b)=>a.step-b.step);
}

function noteControls(root,{go,pause,guide}) {
    root.innerHTML=`<details class="sf-trial"><summary>Physical build notes</summary>
        <p>After trying this step with real pieces, record what happened. Notes stay on this device. They help rank this exact design in future previews.</p>
        <label><b></b><select aria-label="Physical build outcome"><option value="">Choose a result</option>
        ${Object.entries(reasons).map(([id,text])=>'<option value="'+id+'">'+text+'</option>').join('')}</select></label>
        <button type="button" data-save>Save result</button> <button type="button" data-delete>Remove</button>
        <div role="status"></div><div data-list></div>
        <button type="button" data-export>Download notes</button></details>`;
    const el=k=>root.querySelector(k), select=el('select');
    if(guide) {
        el('summary').textContent='Record a build result';
        el('p').textContent='After trying this guide step, save the result on this device. These notes are separate from layer playback.';
        select.setAttribute('aria-label','Guide step result');
    }
    let id,rows=[],step=1,last=0,active=false;
    const status=text=>{el('[role=status]').textContent=text;};
    function update(index) {
        if(!active) return;
        step=index+1;
        const entry=rows.find(row=>row.step===step);
        select.value=entry?.outcome||'';
        el('b').textContent=(guide?'Guide step ':'Playback step ')+step+' of '+last;
        if(guide) el('summary').textContent=entry?'Saved · '+reasons[entry.outcome]:'Record a build result';
        el('[data-delete]').hidden=!entry;
        el('[data-save]').disabled=true;
        el('[data-export]').hidden=!rows.length;
        status('');
    }
    function render() {
        const list=el('[data-list]');
        list.replaceChildren();
        for(const row of rows) {
            const jump=document.createElement('button');
            jump.type='button';
            jump.textContent='Step '+row.step+' · '+reasons[row.outcome];
            jump.onclick=()=>{pause();go(row.step-1);};
            list.appendChild(jump);
        }
        update(step-1);
    }
    function save(outcome) {
        const next=rows.filter(r=>r.step!==step);
        if(outcome) next.push({step,outcome});
        try {
            const clean=cleanNotes(next,last);
            if(clean.length) localStorage.setItem('studforge.trial.v1.'+id,JSON.stringify(clean));
            else localStorage.removeItem('studforge.trial.v1.'+id);
            rows=clean;
        } catch { status('Storage unavailable. This edit was not saved.'); return; }
        render();
        status(outcome?'Saved on this device.':'Result removed.');
    }
    function open(identity,count,current) {
        active=!!identity;
        el('details').open=false;
        rows=[];
        if(!active) return;
        id=identity;
        last=count;
        step=current+1;
        try { rows=cleanNotes(JSON.parse(localStorage.getItem('studforge.trial.v1.'+id)),last); }
        catch { render();status('Unable to read notes on this device.');return; }
        render();
    }
    select.onchange=()=>{el('[data-save]').disabled=!select.value;};
    el('details').ontoggle=()=>{if(el('details').open)pause();};
    el('[data-save]').onclick=()=>{if(select.value) save(select.value);};
    el('[data-delete]').onclick=()=>save(null);
    el('[data-export]').onclick=()=>{
        const file=new Blob([JSON.stringify({version:1,design:id,steps:last,...(guide?{sequence:'guide'}:{}),results:rows},null,2)],{type:'application/json'});
        const a=document.createElement('a');
        a.href=URL.createObjectURL(file);
        a.download='studforge-notes-'+id+'.json';
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
    return {open,update};
}

export function guideNotes(root,plan,go) {
    const notes=noteControls(root,{go,pause:()=>{},guide:true});
    notes.open(plan.id+'-'+plan.revision,plan.steps.length,0);
    return notes;
}

function init() {
    const sf=window.studForge;
    const panel=sf.registerPanel({id:'build-notes',group:'build',order:6});
    const notes=noteControls(panel.body,{go:sf.goStep,pause:sf.stopPlay});
    function open(model) {
        const active=!!model?.bricks?.length&&!model.reference&&model.kind!=='mosaic';
        panel.section.hidden=!active;
        notes.open(active?designKey(model):null,sf.viewer.maxLayer+1,sf.viewer.currentStep);
    }
    sf.on('model',open);
    sf.on('step',notes.update);
    open(sf.model);
}
if(typeof window!=='undefined') {
    if(window.studForge) init();
    else document.addEventListener('studforge:ready',init,{once:true});
}
