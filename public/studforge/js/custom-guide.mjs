import {signature,validateGuide,displayGuide} from './assembly-core.mjs?v=3';

// Generate an independent rehearsal. Never renumber the model, its playback
// layers, gallery entry or physical build notes.
export function canPlan(model) {
    return !!model?.bricks?.length&&!model.reference&&model.kind!=='reference'&&
        model.kind!=='mosaic'&&model.blueprint?.ops?.[0]?.op!=='art'&&
        model.bricks.every(b=>b.fp&&!b.segment);
}

function connectedRoof(nodes,roof) {
    if(!Number.isInteger(roof)) return null;
    const chosen=nodes.filter(n=>n.b.fp.y0>=roof);
    if(chosen.length<4||chosen.length===nodes.length) return null;
    const members=new Set(chosen.map(n=>n.i)),visited=new Set([chosen[0].i]);
    let join=false;
    for(const i of visited) {
        const n=nodes[i];
        for(const j of n.edges) {
            if(members.has(j)) visited.add(j);
            else if(!n.possible.has(j)&&n.below.has(j)) join=true;
        }
    }
    // One rigid section must be able to descend onto exposed supports.
    // A tall mast through the split or a side connection makes this unsafe
    // to infer. Fall back to building in place for those models.
    if(!join||visited.size!==members.size||nodes.some(n=>
        (n.b.fp.y0<roof&&n.b.fp.y0+n.b.fp.hp>roof)||
        [...n.links,...n.extras].some(j=>members.has(j)!==members.has(n.i)))) return null;
    return members;
}

// Wheels ride on the terrain. Separate the entire vehicle only if the
// wheel links resolve and its vertical approach is clear. Things outside
// the vehicle footprint can be taller than the track.
function rollingGroups(nodes,groups) {
    const rolling=[];
    for(const {members} of groups) {
        const wheels=members.filter(i=>nodes[i].d?.isWheel);
        if(wheels.length<2||wheels.some(i=>!nodes[i].links.size)) continue;
        const floor=nodes[wheels[0]].b.fp.y0;
        const set=new Set(members);
        if(wheels.some(i=>nodes[i].b.fp.y0!==floor||!nodes[i].below.size)) continue;
        if(members.some(i=>nodes[i].b.fp.y0<floor||[...nodes[i].above].some(j=>!set.has(j)))) continue;
        rolling.push({members:set,at:Math.min(...members),floor});
    }
    const all=new Set(rolling.flatMap(g=>[...g.members]));
    if(!rolling.length||all.size===nodes.length) return [];
    const surface=new Map();
    function visit(f,fn) {
        for(let x=f.x0;x<f.x0+f.w;x++) for(let z=f.z0;z<f.z0+f.l;z++) fn(x+','+z);
    }
    function add(i) {
        const f=nodes[i].b.fp;
        visit(f,k=>surface.set(k,Math.max(surface.get(k)??-Infinity,f.y0+f.hp)));
    }
    for(const n of nodes) if(!all.has(n.i)) add(n.i);
    rolling.sort((a,b)=>a.at-b.at);
    for(const row of rolling) {
        let blocked=false;
        for(const i of row.members) {
            const f=nodes[i].b.fp;
            visit(f,k=>{if(surface.get(k)>f.y0) blocked=true;});
        }
        if(blocked) return [];
        for(const i of row.members) add(i);
    }
    return rolling;
}

function label(n) {
    const extras=n.extras.length;
    if(n.d?.isWheel) return extras?'wheel':'axle';
    if(n.d?.isWindow&&extras) return 'pane';
    if(n.d?.isDoorFrame&&extras) return 'door';
    if(n.d?.isHinge&&n.links.size) return 'hinge';
    if(n.d?.isTurntable&&n.links.size) return 'turntable';
    if(n.links.size) return 'clip';
    return '';
}

function schedule(nodes,indices,at,position,risks) {
    const list=indices.map(i=>nodes[i]).filter(n=>n.host===undefined);
    const group=new Set(indices);
    const floor=Math.min(...list.filter(n=>!n.d?.isWheel).map(n=>n.b.fp.y0));
    const cx=(Math.min(...list.map(n=>n.b.x))+Math.max(...list.map(n=>n.b.x)))/2;
    const cz=(Math.min(...list.map(n=>n.b.z))+Math.max(...list.map(n=>n.b.z)))/2;
    const columns=new Map(),ready=new Set(),todo=new Set(list);
    for(const n of list) {
        const {b}=n,f=b.fp;
        n.needs=new Set();
        n.next=new Set();
        n.type=label(n);
        n.radius=Math.hypot(b.x-cx,b.z-cz);
        // An insertion from above needs a clear vertical path. Account for
        // an earlier part beneath an overhang even with an air gap.
        if(!b.ghost) for(let x=f.x0;x<f.x0+f.w;x++) for(let z=f.z0;z<f.z0+f.l;z++) {
            const k=x+','+z;
            if(!columns.has(k)) columns.set(k,[]);
            columns.get(k).push(n);
        }
    }
    for(const col of columns.values()) {
        col.sort((a,b)=>a.b.fp.y0-b.b.fp.y0||a.i-b.i);
        for(let j=1;j<col.length;j++) {
            const under=col[j-1],above=col[j];
            // A clip grabbing a bar from underneath needs the bar first.
            if(under.d?.isBarHandle&&above.d?.isClip==='end'&&above.links.size&&!above.links.has(under.i)) {
                under.needs.add(above);
                under.underside=true;
            } else if(!under.links.has(above.i)) above.needs.add(under);
        }
    }
    // Hanging trim can be held by the plate above. Only pick a carrier
    // that already has its own footing and a definite stud on each side.
    const packs=new Map(), footed=new Set();
    // An unsupported plate and its trim cannot serve as each other’s foundation.
    for(const n of [...list].sort((a,b)=>a.b.fp.y0-b.b.fp.y0)) {
        if(n.b.ghost||n.d?.isWheel||n.unresolved||risks.has(n.i)) continue;
        if(n.b.fp.y0===floor||[...n.below].some(j=>footed.has(j)&&n.edges.has(j)&&!n.possible.has(j))) {
            footed.add(n.i);
        }
    }
    for(const n of list) {
        const f=n.b.fp;
        if(f.y0<=floor||n.b.ghost||n.type||n.b.links?.length||n.extras.length||
            n.underside||n.unresolved||n.below.size||risks.has(n.i)||
            [...n.edges].some(j=>!n.above.has(j)||nodes[j].links.has(n.i))) continue;
        const carrier=[...n.above].map(j=>nodes[j]).find(p=>group.has(p.i)&&
            p.edges.has(n.i)&&!p.possible.has(n.i)&&p.needs.has(n)&&
            !p.type&&!p.underside&&!p.unresolved&&!p.extras.length&&!risks.has(p.i)&&
            /^(Plate|Brick) \d+ x \d+$/.test(p.d?.name)&&
            footed.has(p.i)&&
            (p.trim?.length||0)<5);
        if(!carrier) continue;
        carrier.needs.delete(n);
        if(!n.needs.size) {
            // No occupied cell below the footprint in this assembly.
            n.needs.add(carrier);
            n.underside=true;
        } else {
            // A lower structure would block a later approach from below.
            // Fit the trim to the carrier off-model, then lower both together.
            (carrier.trim??=[]).push(n.i);
            packs.set(n,carrier);
            for(const earlier of n.needs) carrier.needs.add(earlier);
            todo.delete(n);
        }
    }
    for(const n of list) {
        if(packs.has(n)) continue;
        for(const j of n.links) if(group.has(j)) n.needs.add(nodes[j]);
        for(const source of n.needs) if(packs.has(source)) {
            n.needs.delete(source);
            n.needs.add(packs.get(source));
        }
        if(n.trim) {
            n.extras.push(...n.trim);
            n.type='pair';
        }
        for(const source of n.needs) source.next.add(n);
        if(!n.needs.size) ready.add(n);
    }
    const steps=[],placed=new Set();
    const start=n=>n.b.fp.y0===floor&&!n.b.ghost&&!n.links.size&&!n.d?.isWheel;
    const dist=(a,b)=>Math.hypot(a.b.x-b.b.x,a.b.z-b.b.z);
    while(todo.size) {
        let conflict=false;
        if(!ready.size) {
            // Preserve every occurrence even if connector directions conflict.
            // Surface the unresolved choice for inspection.
            let next;
            for(const n of todo) if(!next||n.needs.size<next.needs.size) next=n;
            ready.add(next);
            conflict=true;
        }
        let pick,rank=Infinity;
        for(const n of ready) {
            const score=(start(n)?-1000:0)+(n.b.fp.y0-floor)*4+n.radius+(n.type?2:0);
            if(score<rank) {pick=n;rank=score;}
        }
        const {type}=pick;
        const level=pick.b.fp.y0;
        const footing=start(pick);
        const check=n=>{
            if(risks.has(n.i)) return 'loose';
            if(n.unresolved) return 'connector';
            if(start(n)) return '';
            let possible=false;
            for(const j of n.edges) if(placed.has(j)) {
                if(!n.possible.has(j)) return '';
                possible=true;
            }
            return possible?'':'brace';
        };
        const caution=conflict?'connector':check(pick);
        // Freeze this wave before releasing its successors. A new group
        // never relies on the order of parts shown together in the tray.
        const nearby=conflict||type==='pair'?[]:[...ready].filter(n=>n!==pick&&n.type===type&&
            n.b.fp.y0===level&&!!n.underside===!!pick.underside&&check(n)===caution&&dist(n,pick)<=(footing?12:7))
            .sort((a,b)=>dist(a,pick)-dist(b,pick)||a.i-b.i);
        const wave=[pick];
        let count=1+pick.extras.length;
        for(const n of nearby) {
            if(count+1+n.extras.length>6) continue;
            wave.push(n);
            count+=1+n.extras.length;
        }
        const add=[];
        for(const n of wave) {
            ready.delete(n);
            todo.delete(n);
            for(const i of [n.i,...n.extras]) {
                add.push(position.get(i));
                placed.add(i);
            }
            for(const child of n.next) {
                child.needs.delete(n);
                if(!child.needs.size&&todo.has(child)) ready.add(child);
            }
        }
        const action=type||(footing?'base':'add');
        steps.push({at,add,action,caution,inferred:true,flip:!!pick.underside});
    }
    return steps;
}

export function customGuide(model,contacts,catalog,interior) {
    if(!canPlan(model)) throw Error('This design has no stud grid.');
    if(model.fittings) {
        // Plan the body first. Front-facing inserts have a separate, clear
        // approach after the roof and any subassemblies are installed.
        const {baseCount,assemblies}=model.fittings;
        const body={...model,fittings:null,bricks:model.bricks.slice(0,baseCount)};
        const {bricks,plan}=customGuide(body,contacts,catalog,interior);
        bricks.push(...model.bricks.slice(baseCount));
        const steps=plan.steps.slice();
        if(model.fittings.drive){
            // Keep each frame course distinct from unrelated trim at the
            // same height. The previous schedule has already checked access.
            const {frame}=model.fittings.drive;
            const courses=model.fittings.drive.courses||['foundation','bearings','bearings','rails','rails','cap'];
            const actions=new Map(frame.map((id,k)=>[model.bricks[id],courses[k]]));
            for(let i=steps.length-1;i>=0;i--){
                const s=steps[i];
                if(!s.add?.some(j=>actions.has(bricks[j])))continue;
                const groups=new Map();
                for(const j of s.add){
                    const action=actions.get(bricks[j])||s.action;
                    if(!groups.has(action))groups.set(action,[]);
                    groups.get(action).push(j);
                }
                steps.splice(i,1,...Array.from(groups,([action,add])=>({...s,action,add})));
            }
        }
        for(const {stages} of assemblies)for(const {ids,action} of stages)
            steps.push({at:0,add:ids,action,inferred:true});
        const sig=signature(bricks),id='custom-'+sig;
        const modules=[{...plan.modules[0],end:bricks.length},...plan.modules.slice(1)];
        const revision=(model.fittings.drive?'drive-1-':'mounts-1-')+steps.length;
        const data={...plan,id,signature:sig,modules,steps,revision};
        return {bricks,plan:displayGuide(validateGuide(data,id,bricks),bricks)};
    }
    const {nodes,faults,groups}=contacts.analyze(model.bricks,catalog);
    const levels=[...new Set(nodes.map(n=>n.b.layer))].sort((a,b)=>a-b);
    const split=Number.isInteger(interior?.step)?levels[interior.step+1]:null;
    const roof=connectedRoof(nodes,split);
    const rolling=roof?[]:rollingGroups(nodes,groups);
    const children=roof?[{members:roof,name:'Roof'}]:rolling.map(({members},i)=>({
        members,name:rolling.length>1?'Vehicle '+(i+1):'Vehicle',
    }));
    const separate=new Set(children.flatMap(m=>[...m.members]));
    const base=nodes.map(n=>n.i).filter(i=>!separate.has(i));
    const order=base.slice();
    const modules=[{start:0,end:nodes.length,name:roof?'Main build':rolling.length?'Display base':'Build'}];
    for(const {members,name} of children) {
        const start=order.length;
        order.push(...members);
        modules.push({start,end:order.length,parent:0,name});
    }
    const bricks=order.map(i=>model.bricks[i]);
    const position=new Map(order.map((i,j)=>[i,j]));
    const risks=new Set(faults.map(f=>f.i));
    const steps=schedule(nodes,base,0,position,risks);
    for(const [i,{members}] of children.entries()) {
        steps.push(...schedule(nodes,[...members],i+1,position,risks));
        steps.push({at:0,join:[i+1],action:roof?'join':'park',inferred:true});
    }
    const sig=signature(bricks);
    const id='custom-'+sig;
    const data={id,signature:sig,version:1,revision:'grid-1-'+steps.length+'-'+base.length,modules,steps,custom:true};
    return {bricks,plan:displayGuide(validateGuide(data,id,bricks),bricks)};
}
