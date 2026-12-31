// Quasi-static screening of generated grid builds. No dimensions inferred for
// special parts. Equal mass per occupied plate cell, rigid group, no sliding.
import {customGuide} from './custom-guide.mjs?v=3';
import {frame} from './assembly-core.mjs?v=3';
import {connections} from './technic-bench.mjs?v=3';
import {inspectDrive} from './axle-frame.mjs?v=2';
const rectangular=n=>/^(Brick|Plate|Tile) \d+ x \d+$/.test(n.d?.name);
const plain=n=>rectangular(n)&&!n.b.ghost&&!n.b.geometryId&&
    !n.b.links?.length&&!n.b.motionUnit&&!n.possible.size&&n.b.fp&&!n.b.dx&&!n.b.dy&&!n.b.dz&&
    !n.b.rotX&&!n.b.rotZ&&Math.abs(Math.sin(2*(n.b.rotY||0)))<1e-6;
const cross=(a,b,p)=>(b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x);
function hull(pts) {
    pts.sort((a,b)=>a.x-b.x||a.z-b.z);
    function half() {
        const h=[];
        for(const a of pts) {
            while(h.length>1&&cross(h.at(-2),h.at(-1),a)<=0)h.pop();
            h.push(a);
        }
        return h.slice(0,-1);
    }
    const start=half();
    pts.reverse();
    return start.concat(half());
}
// The smallest projected margin across all base edges accounts for any
// horizontal direction. Equivalent lateral acceleration is margin / height.
function tilt(nodes,floor,specialWeight=1) {
    const pts=[];
    let x=0,z=0,y=0,m=0;
    for(const n of nodes) {
        const f=n.b.fp,v=f.w*f.l*f.hp*(rectangular(n)?1:specialWeight);
        x+=v*(f.x0+(f.w-1)/2);
        z+=v*(f.z0+(f.l-1)/2);
        y+=v*.4*(f.y0+f.hp/2-floor);
        m+=v;
        if(f.y0===floor)for(const x of [f.x0-.5,f.x0+f.w-.5])
            for(const z of [f.z0-.5,f.z0+f.l-.5])pts.push({x,z});
    }
    const border=hull(pts);
    let margin=Infinity,axis;
    for(const [i,p] of border.entries()){
        const q=border[(i+1)%border.length],length=Math.hypot(q.x-p.x,q.z-p.z);
        const distance=cross(p,q,{x:x/m,z:z/m})/length;
        if(distance<margin){margin=distance;axis=[(p.x-q.x)/length,0,(p.z-q.z)/length];}
    }
    const g=margin/(y/m);
    return {g,axis,angle:Math.atan(g)*180/Math.PI};
}
export function balance(graph) {
    const {nodes,groups,floor}=graph;
    let weakest=null,tested=0,omitted=0;
    const samples=[];
    for(const group of groups) {
        const {members}=group,part=members.map(i=>nodes[i]);
        if(group.uncertain||!group.grounded||part.some(n=>!plain(n)||n.smooth.size)) {
            omitted+=members.length;continue;
        }
        tested+=members.length;
        const result=tilt(part,floor);
        const sample={...result,members};
        samples.push(sample);
        if(!weakest||result.g<weakest.g)weakest=sample;
    }
    return {weakest,tested,omitted,samples};
}


// A separate sensitivity test for static groups with ordinary feet. Keep the
// same attachment graph but admit uncertain upright shells above the floor.
// Both weights are scenarios, never measured mass or a confidence interval.
export function shellTrial({groups,nodes,floor}) {
    let tested=0,weakest=null;
    const samples=[];
    for(const group of groups) {
        if(!group.grounded||!group.uncertain)continue;
        const part=group.members.map(i=>nodes[i]);
        if(part.some(n=>{
            const b=n.b,d=n.d;
            if(!d||!b.fp||b.motionUnit||b.bearing||b.ghost||b.geometryId||b.links?.length||b.strut||
               d.isWheel||d.isTire||d.isHinge||d.isBar||d.isPin||d.isAxlePlate||
               b.dx||b.dy||b.dz||b.rotX||b.rotZ||Math.abs(Math.sin(2*(b.rotY||0)))>1e-6||
               n.smooth.size||n.unresolved)return true;
            return b.fp.y0===floor&&!rectangular(n);
        }))continue;
        tested+=part.length;
        const full=tilt(part,floor),half=tilt(part,floor,.5);
        const smaller=full.g<half.g?full:half;
        const sample={...smaller,members:group.members,full:full.angle,half:half.angle};
        samples.push(sample);
        if(!weakest||weakest.g>smaller.g)weakest=sample;
    }
    return {tested,weakest,samples};
}

// A virtual ground joins all floor parts. Find graph bridges without
// recursively deleting thousands of studs. Possible edges are retained as
// alternate paths. Only exact single-stud joins can be review candidates.
export function dependencies({nodes,floor},grip=null) {
    const base=nodes.length,links=nodes.map(n=>[...n.edges]);
    links.push([]);
    for(const n of nodes)if(grip!==null?n.i===grip:!n.b.ghost&&n.b.fp?.y0===floor){
        links[base].push(n.i);links[n.i].push(base);
    }
    const order=[],low=[],time=[],stack=[],findings=[];
    function visit(i,parent) {
        time[i]=low[i]=order.length;order.push(i);
        stack.push({i,parent,at:0});
    }
    visit(base,-1);
    while(stack.length) {
        const cur=stack.at(-1),{i,parent}=cur;
        if(cur.at<links[i].length) {
            const j=links[i][cur.at++];
            if(time[j]===undefined)visit(j,i);
            else if(j!==parent)low[i]=Math.min(low[i],time[j]);
            continue;
        }
        stack.pop();
        if(parent<0)continue;
        low[parent]=Math.min(low[parent],low[i]);
        if(parent===base||low[i]<=time[parent]||!plain(nodes[i])||!plain(nodes[parent]))continue;
        const hanging=nodes[parent].below.has(i);
        const [upper,lower]=hanging?[parent,i]:[i,parent];
        const seats=nodes[upper].sites.filter(s=>s.lower===lower);
        if(seats.length!==1)continue;
        const site=seats[0],members=order.slice(time[i]);
        if(!members.every(j=>plain(nodes[j])&&!nodes[j].smooth.size))continue;
        let x=0,z=0,mass=0;
        for(const j of members) {
            const f=nodes[j].b.fp,v=f.w*f.l*f.hp;
            x+=v*(f.x0+(f.w-1)/2-site.x);
            z+=v*(f.z0+(f.l-1)/2-site.z);
            mass+=v;
        }
        const kind=hanging?'hanging':Math.max(Math.abs(x),Math.abs(z))>.5*mass?'offset':'stack';
        findings.push({upper,lower,kind,members,mass,arm:Math.hypot(x,z)/mass});
    }
    return findings.sort((a,b)=>b.members.length-a.members.length||b.arm-a.arm);
}

// Holding a group by one elevated brick reverses which side of a bridge
// hangs from the join. Use the first topmost piece in each known group as an example grip.
function pickup(graph) {
    const results=[];
    let tried=0;
    for(const group of graph.groups.filter(g=>g.members.length>=3).sort((a,b)=>b.members.length-a.members.length)) {
        if(!group.grounded||group.uncertain||group.members.length<2||
           !group.members.every(i=>plain(graph.nodes[i])&&!graph.nodes[i].smooth.size))continue;
        if(tried===6)break;
        tried++;
        const height=i=>graph.nodes[i].b.fp.y0+graph.nodes[i].b.fp.hp;
        const grip=group.members.reduce((a,b)=>height(b)>height(a)?b:a);
        const path=dependencies(graph,grip).filter(c=>c.kind==='hanging'&&c.members.length>=2);
        if(!path.length)continue;
        const edge=path[0];
        results.push({grip,upper:edge.upper,lower:edge.lower,count:edge.members.length});
    }
    return {grips:results.sort((a,b)=>b.count-a.count),tried};
}
const concern=c=>c.kind!=='stack'&&c.members.length>=2;
const metrics=s=>[s.singles,s.offsets,s.balance,s.loose,s.groups];
const clash=bricks=>{
    const seen=new Set();
    for(const b of bricks)if(!b.ghost) {
        const {x0,z0,y0,w,l,hp}=b.fp;
        for(let x=x0;x<x0+w;x++)for(let y=y0;y<y0+hp;y++)for(let z=z0;z<z0+l;z++){
            const key=x+','+y+','+z;
            if(seen.has(key))return true;
            seen.add(key);
        }
    }
    return false;
};

// Extend only continuous runs of identical, stepped 1×2 plates under a body.
// The outside tips stay fixed. Each candidate is an isolated trial. Keep the
// lowest added volume that removes the weak links without adding warnings.
function alternatives(bricks,graph,cuts,before,api) {
    const {StudForgeContacts:A,StudForgeStructure:S,LEGO_PARTS:C}=api;
    if(bricks.length>800||bricks.some(b=>b.motionUnit||b.bearing||b.ghost||b.links?.length))return [];
    const trials=[];
    const lengths=[3,4,6,8],stock={3:'3623',4:'3710',6:'3666',8:'3460'};
    const combinations=lengths.flatMap(a=>lengths.flatMap(b=>lengths.map(c=>[a,b,c])))
        .sort((x,y)=>x[0]+x[1]+x[2]-y[0]-y[1]-y[2]);
    for(const c of cuts.filter(c=>c.kind==='hanging'&&c.members.length===3).slice(0,3)) {
        const chain=[c.lower];
        while(chain.length<3) {
            const n=graph.nodes[chain.at(-1)];
            if(n.sites.length!==1||!c.members.includes(n.sites[0].lower))break;
            chain.push(n.sites[0].lower);
        }
        if(chain.length!==3||chain.some(i=>bricks[i].partId!=='3023'||bricks[i].strut))continue;
        const f=bricks[chain[0]].fp;
        const alongZ=f.l===2,axis=alongZ?'z':'x',start=alongZ?'z0':'x0',dim=alongZ?'l':'w';
        const delta=bricks[chain[1]].fp[start]-f[start];
        if(Math.abs(delta)!==1||chain.some((j,k)=>{
            const p=bricks[j].fp;
            return p[start]!==f[start]+k*delta||p[dim]!==2||p[alongZ?'x0':'z0']!==f[alongZ?'x0':'z0'];
        }))continue;
        let attempts=0;
        for(const sizes of combinations){
            attempts++;
            const candidate=bricks.slice();
            chain.forEach((i,k)=>{
                const b=bricks[i],length=sizes[k],extra=length-2;
                candidate[i]={...b,partId:stock[length],[axis]:b[axis]-delta*extra/2,
                    fp:{...b.fp,[start]:b.fp[start]-(delta>0?extra:0),[dim]:length}};
            });
            if(clash(candidate))continue;
            const next=A.analyze(candidate,C);
            const contacts=chain.map((i,k)=>next.nodes[k?chain[k-1]:c.upper].sites.filter(s=>s.lower===i).length);
            if(contacts.some(n=>n<2))continue;
            const after=S.measure(candidate,C,next);
            if(metrics(after).some((v,i)=>v>metrics(before)[i])||
                after.checks.some(e=>!before.checks.some(r=>r.kind===e.kind&&r.i===e.i)))continue;
            const remaining=dependencies(next).filter(concern);
            if(remaining.length>=cuts.filter(concern).length||
                remaining.some(n=>!cuts.some(o=>o.upper===n.upper&&o.lower===n.lower&&o.kind===n.kind)))continue;
            const a=balance(graph),b=balance(next);
            const oldShell=shellTrial(graph),newShell=shellTrial(next);
            if(newShell.tested<oldShell.tested||oldShell.weakest&&
                (!newShell.weakest||newShell.weakest.g+1e-6<oldShell.weakest.g))continue;
            if(b.omitted>a.omitted||a.weakest&&(!b.weakest||b.weakest.g+1e-6<a.weakest.g))continue;
            const changes=chain.map(i=>({i,brick:candidate[i]}));
            trials.push({changes,anchor:c.upper,contacts,sizes,attempts,
                before:before.checks.length,after:after.checks.length});
            break;
        }
    }
    return trials;
}

export function runBench(model,api,interior,progress=()=>{}) {
    const {StudForgeContacts:A,StudForgeStructure:S,LEGO_PARTS:C}=api;
    const bricks=model.bricks;
    if(!bricks?.length||bricks.length>5000||model.reference||model.kind==='mosaic'||
        bricks.some(b=>!b.fp||(b.matrix&&!model.fittings)||b.segment))throw Error('Needs a generated stud-grid build of up to 5,000 pieces.');
    const graph=A.analyze(bricks,C),structure=S.measure(bricks,C,graph);
    const motion=model.fittings?.drive?inspectDrive(model):api.StudForgeMechanics?.inspect(model);
    const cuts=dependencies(graph),risks=cuts.filter(concern),{grips,tried}=pickup(graph);
    const result={balance:balance(graph),shell:shellTrial(graph),grips,tried,risks,
        drive:motion?.drive,
        mounts:model.fittings&&!model.fittings.drive?connections(bricks).mounts:undefined,
        stacks:cuts.filter(c=>c.kind==='stack'&&c.members.length>=2).length,
        trials:alternatives(bricks,graph,cuts,structure,api),checks:structure.checks,assessed:structure.assessed,
        issues:motion?.issues||[],unsupported:motion?.unsupported||0,
        controls:(motion?.rig?.controls||[]).map(c=>({label:c.label,min:c.min,max:c.max,joints:c.joints,members:c.joints.flatMap(j=>j.members)}))};
    // A step may show a detached roof. Always evaluate the active module
    // on its own floor, including positions before and after attachment.
    const order=new Map(bricks.map((b,i)=>[b,i]));
    const guide=customGuide(model,A,C,interior),{plan}=guide;
    const source=guide.bricks.map(b=>order.get(b));
    const count=plan.steps.length-1;
    const budget=Math.max(1,Math.min(400,Math.floor(120000/bricks.length)));
    const stats={total:count,visited:0,screened:0,complete:0,weakest:null,thresholds:[]};
    const steps=Array.from({length:Math.min(count,budget)},(_,i)=>Math.floor(i*count/Math.min(count,budget)));
    const marks=new Map();
    plan.steps.forEach((s,i)=>{for(const j of s.add||[])marks.set(source[j],i);});
    for(const i of steps) {
        const {visible,scope}=frame(plan,i);
        const r=balance(A.analyze(visible.map(j=>guide.bricks[j]),C));
        stats.visited++;
        if(stats.visited%10===0)progress(Math.round(100*stats.visited/steps.length));
        if(!r.weakest)continue;
        stats.screened++;
        if(!r.omitted)stats.complete++;
        stats.thresholds.push(r.weakest.g);
        if(!stats.weakest||r.weakest.g<stats.weakest.g)
            stats.weakest={...r.weakest,members:r.weakest.members.map(j=>source[visible[j]]),step:i+1,scope:scope.name,visible:visible.map(j=>source[j])};
    }
    result.steps=stats;
    for(const r of risks)r.step=Math.max(marks.get(r.upper),marks.get(r.lower),...r.members.map(i=>marks.get(i)))+1;
    return result;
}
