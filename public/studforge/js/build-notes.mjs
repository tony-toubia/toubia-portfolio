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

function init() {
    const sf=window.studForge;
    const panel=sf.registerPanel({id:'build-notes',group:'build',order:6});
    const root=panel.body;
    root.innerHTML=`<details class="sf-trial"><summary>Physical build notes</summary>
        <p>After trying this step with real pieces, record what happened. Notes stay in this browser for this design.</p>
        <label><b></b><select aria-label="Physical build outcome"><option value="">Choose a result</option>
        ${Object.entries(reasons).map(([id,text])=>'<option value="'+id+'">'+text+'</option>').join('')}</select></label>
        <button type="button" data-save>Save result</button> <button type="button" data-delete>Remove</button>
        <div role="status"></div><div data-list></div>
        <button type="button" data-export>Download notes</button></details>`;
    const el=k=>root.querySelector(k), select=el('select');
    let id,rows=[],step=1,active=false;
    const status=text=>{el('[role=status]').textContent=text;};
    function update(index) {
        if(!active) return;
        step=index+1;
        const entry=rows.find(row=>row.step===step);
        select.value=entry?.outcome||'';
        el('b').textContent='Step '+step+' of '+(sf.viewer.maxLayer+1);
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
            jump.onclick=()=>{sf.stopPlay();sf.goStep(row.step-1);};
            list.appendChild(jump);
        }
        update(sf.viewer.currentStep);
    }
    function save(outcome) {
        const next=rows.filter(r=>r.step!==step);
        if(outcome) next.push({step,outcome});
        try {
            const clean=cleanNotes(next,sf.viewer.maxLayer+1);
            if(clean.length) localStorage.setItem('studforge.trial.v1.'+id,JSON.stringify(clean));
            else localStorage.removeItem('studforge.trial.v1.'+id);
            rows=clean;
        } catch { status('Storage unavailable. This edit was not saved.'); return; }
        render();
        status(outcome?'Saved on this device.':'Result removed.');
    }
    function open(model) {
        active=!!model?.bricks?.length&&!model.reference&&model.kind!=='mosaic';
        panel.section.hidden=!active;
        el('details').open=false;
        rows=[];
        if(!active) return;
        id=designKey(model);
        try { rows=cleanNotes(JSON.parse(localStorage.getItem('studforge.trial.v1.'+id)),sf.viewer.maxLayer+1); }
        catch { render();status('Unable to read notes on this device.');return; }
        render();
    }
    select.onchange=()=>{el('[data-save]').disabled=!select.value;};
    el('details').ontoggle=()=>{if(el('details').open)sf.stopPlay();};
    el('[data-save]').onclick=()=>{if(select.value) save(select.value);};
    el('[data-delete]').onclick=()=>save(null);
    el('[data-export]').onclick=()=>{
        const file=new Blob([JSON.stringify({version:1,design:id,steps:sf.viewer.maxLayer+1,results:rows},null,2)],{type:'application/json'});
        const a=document.createElement('a');
        a.href=URL.createObjectURL(file);
        a.download='studforge-notes-'+id+'.json';
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
    sf.on('model',open);
    sf.on('step',update);
    open(sf.model);
}
if(typeof window!=='undefined') {
    if(window.studForge) init();
    else document.addEventListener('studforge:ready',init,{once:true});
}
