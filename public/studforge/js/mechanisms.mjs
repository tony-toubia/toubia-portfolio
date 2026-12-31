// Checked local layouts. Normalize around a 6 x 6 seat, with +Z toward
// the crank. Grid coordinates refer to stud centers and plate courses.
import {connections} from './technic-bench.mjs?v=3';

const I=[1,0,0,0,1,0,0,0,1],Z=[0,0,1],X=[1,0,0];
const axleZ=[0,0,-1,0,1,0,1,0,0],toX=[0,0,1,0,1,0,-1,0,0];
const up=[1,0,0,0,0,-1,0,1,0];
const reverse=[-1,0,0,0,1,0,0,0,-1];
// Existing single-color 42111 library meshes. Inventory keeps the mold ID.
const engine={
    "2851": "licensed-2851.dat-14-b3b8222d0498e649",
    "2852": "licensed-2852.dat-71-6b36b51dc35c24fa",
    "2853": "licensed-2853.dat-14-1e11e80880c1e8df",
    "2854": "licensed-2854.dat-19-fea91b47bd7e0a52",
    "2850b": "licensed-2850b.dat-71-49e90f8c38e99a26"
};
const names={'2850b':'Technic engine cylinder','2851':'Technic piston','2852':'Technic connecting rod',
    '2853':'Technic crankshaft end','2854':'Technic crankshaft center'};
export const special=m=>m?.kind==='gears'&&['bevel','piston'].includes(m.train);
const near=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<1e-6;
const same=(a,b)=>a?.length===b.length&&b.every((v,i)=>near(a[i],v));
const rotation=a=>[Math.cos(a),-Math.sin(a),0,Math.sin(a),Math.cos(a),0,0,0,1];
const mul=(a,b)=>a.map((_,i)=>[0,1,2].reduce((v,j)=>v+a[3*Math.floor(i/3)+j]*b[i%3+3*j],0));
const coord=(p,a,t)=>p.map((v,i)=>v+a[i]*t);

// Both ends of the crankshaft sit one course above the base to clear
// nearby studs. Use ordinary envelopes until the bond pass is complete.
function framePlan(m){
    const {x,y,z}=m;
    const frame=[];
    function add(id,i,j,k,w,l,hp,course,bore){
        frame.push({id,x:x+i,y:y+j,z:z+k,w,l,hp,course,bore});
    }
    add('3958',0,-1,-5,6,6,1,'foundation');
    if(m.train==='bevel'){
        for(const side of [false,true]){
            const w=side?2:4,l=side?4:2;
            const i=side?4:0,k=side?-5:-1;
            add('3001',i,0,k,w,l,3,'cornerBase');
            for(let t=0;t<2;t++)add('3010',i+(side?t:0),3,k+(side?0:t),side?1:4,side?4:1,3,
                'cornerHoles',side?toX:I);
            add('3020',i,6,k,w,l,1,'cornerCap');
        }
    }else{
        for(const k of [-5,0]){
            add('3009',0,0,k,6,1,3,'engineBase');
            add('3009',0,3,k,6,1,3,'engineBearings',I);
            for(const h of [6,7])add('3666',0,h,k,6,1,1,'engineHeight');
            add('3009',0,8,k,6,1,3,'engineTop',I);
        }
    }
    return frame;
}
const wall=f=>f.w===6?'3894':'3701';
export function reserveMechanism(grid,m){
    const {x,y,z}=m,color=grid.get(x,y-1,z)?.color;
    if(!color)return false;
    for(let i=x;i<x+6;i++)for(let k=z-5;k<=z;k++){
        if(grid.get(i,y-1,k)?.color!==color)return false;
        for(let h=y;h<=y+13;h++)if(grid.has(i,h,k))return false;
    }
    for(const f of framePlan(m)){
        grid.part(f.id,color,f.x,f.z,f.y,{rotY:f.w>f.l?Math.PI/2:0});
        grid.parts.at(-1).frameSeat=m;
    }
    return true;
}

function hardware(m){
    const frame=framePlan(m),items=[],joints=[],stages=[];
    const stage=(action,...ids)=>stages.push({action,ids});
    function part(id,point,matrix,color,parent){
        const index=items.length;
        const supports=Array.isArray(parent)?parent:null;
        const tag=i=>'mechanism-'+i;
        const links=supports?.map(i=>[frame[i].x,frame[i].y,frame[i].z]);
        const [x,y,z]=point;
        items.push({partId:id,geometryId:engine[id]||id,partName:names[id],x,y,z,matrix,color,rotY:0,
            baked:true,ghost:true,driveShaft:tag(index),...(links?{links}:{onDriveShaft:tag(parent)})});
        return index;
    }
    function joint(pivot,axis,factor,members,extra={}){
        joints.push({pivot,axis,factor,members,...extra});
    }
    const cy=m.y*.4+1.9;
    if(m.train==='bevel'){
        // The projected axes cross at C. The shafts stop half a stud
        // short of C. Both 12T double bevels are one stud from it.
        const C=[m.x+1.5,cy,m.z-3.5];
        for(const [i,axis] of [Z,X].entries()){
            const at=t=>coord(C,axis,t),color=i?'YELLOW':m.color;
            const key=i?toX:rotation(Math.PI/12);
            const shaft=part('32073',at(3),mul(key,axleZ),'BLACK',i?[6,7]:[2,3]);
            const gear=part('32270',at(1),key,color,shaft);
            const spacer=part('32123b',at(1.75),key,'LIGHT_GREY',shaft);
            const stop=part('32123b',at(4.30),key,'LIGHT_GREY',shaft);
            const arm=part(i?'41677':'6632',at(4.80),mul(key,up),color,shaft);
            joint(at(3),axis,i?-1:1,[shaft,gear,spacer,stop,arm]);
            stage(i?'bevelOutput':'bevelInput',gear,spacer,shaft);
            stage(i?'sidePointer':'inputArm',stop,arm);
        }
        return {frame,items,joints,stages};
    }
    const cx=m.x+2.5,cz=m.z-2.5,at=(t,x=0,y=0)=>[cx+x,cy+y,cz+t];
    const front=part('3705',at(3.5),axleZ,'BLACK',[7]);
    const rear=part('4519',at(-3),axleZ,'BLACK',[2]);
    const frontEnd=part('2853',at(1),I,'YELLOW',front);
    const rearEnd=part('2853',at(-1),reverse,'YELLOW',rear);
    const center=part('2854',at(0),I,'RED',frontEnd);
    items[center].secondHost=items[rearEnd].driveShaft;
    const stops=[3.55,4.55,-3.55].map(t=>part('3713',at(t),I,'LIGHT_GREY',t<0?rear:front));
    const crank=part('6632',at(5.30),up,m.color,front);
    joint(at(0),Z,1,[front,rear,frontEnd,rearEnd,center,...stops,crank]);
    const rods=[],pistons=[];
    for(const t of [1,-1]){
        const offset=-t*.5,length=2,pin=at(t,offset);
        const rod=part('2852',pin,rotation(Math.asin(offset/length)),'BLUE',t>0?frontEnd:rearEnd);
        const piston=part('2851',at(t,0,Math.sqrt(length**2-offset**2)),I,'YELLOW',rod);
        joint(pin,Z,1,[rod],{motion:'rod',offset,length});
        joint(pin,Z,1,[piston],{motion:'slider',offset,length});
        rods.push(rod);pistons.push(piston);
    }
    const pins=[],clips=[];
    for(const x of [-1,1]){
        const pin=part('44294',at(0,x,2),axleZ,'DARK_GREY',[5,10]);
        pins.push(pin);
        for(const t of [-3.25,3.25])clips.push(part('32123b',at(t,x,2),I,'LIGHT_GREY',pin));
    }
    const heads=[1,-1].map(t=>part('2850b',at(t,0,3.3),I,'LIGHT_GREY',pins[0]));
    for(const head of heads)items[head].secondHost=items[pins[1]].driveShaft;
    stage('crankCore',center,frontEnd,rearEnd,...rods);
    stage('crankEnds',front,rear,...stops,crank);
    stage('pistonHeads',...pistons);
    stage('cylinderBlock',...heads);
    stage('cylinderPins',...pins,...clips);
    return {frame,items,joints,stages};
}
export function mechanismParts(m){
    const {frame,items}=hardware(m);
    return [...frame.filter(f=>f.bore).map(wall),...items.map(b=>b.geometryId)];
}

// All supported moving parts stay inside this empty bay, except for the
// crank, rear shaft end and side pointer. Include their insertion paths.
function clear(bricks,skip,m){
    const L=m.x-.5,R=L+6,F=m.z+.5,B=F-6,Y=m.y*.4,cy=Y+1.9;
    const bevel=m.train==='bevel';
    for(const [i,b] of bricks.entries()){
        if(skip.has(i))continue;
        const f=b.fp;
        if(!f||b.ghost||b.matrix||b.motionUnit||b.bearing||b.dx||b.dz||b.dy||b.rotX||b.rotZ||b.links?.length)return false;
        const x=f.x0-.5,z=f.z0-.5,right=x+f.w,front=z+f.l;
        const y=f.y0*.4,top=(f.y0+f.hp)*.4;
        if(right>L&&x<R&&front>B&&z<F&&top>Y+1e-6)return false;
        const dy=Math.max(0,y-cy,cy-top-.2);
        const gap=c=>Math.max(0,x-c,c-right);
        if(front>F&&Math.hypot(gap(L+(bevel?2:3)),dy)<2.47)return false;
        if(bevel&&right>R&&Math.hypot(Math.max(0,z-B-2,B+2-front),dy)<1.47)return false;
        if(!bevel&&z<B&&Math.hypot(gap(L+3),dy)<.47)return false;
        if(!bevel&&(front>F||z<B)&&Math.min(gap(L+2),gap(L+4))<.47&&y<cy+2.47&&top+.2>cy+1.53)return false;
    }
    return true;
}
export function fitMechanism(model,seat,graph){
    const {bricks}=model,{frame:plan,items,stages}=hardware(seat);
    const frame=bricks.flatMap((b,i)=>b.frameSeat===seat?[i]:[]);
    if(frame.length!==plan.length)return false;
    for(const [k,i] of frame.entries()){
        const b=bricks[i],f=plan[k],n=graph.nodes[i];
        if(n.smooth.size||n.possible.size||n.sites.length<(k?f.w*f.l:4))return false;
        if(!k)for(const x of [seat.x,seat.x+5])for(const z of [seat.z-5,seat.z]){
            if(!n.sites.some(s=>s.x===x&&s.z===z))return false;
        }
        delete b.frameSeat;
        if(f.bore)Object.assign(b,{partId:wall(f),geometryId:wall(f),matrix:f.bore,baked:true,rotY:0,y:(f.y+3)*.4});
    }
    const baseCount=bricks.length,last=Math.max(...bricks.map(b=>b.layer));
    const members=items.map(b=>bricks.push({...b,fp:{...bricks[frame[0]].fp}})-1);
    for(const [k,step] of stages.entries()){
        step.ids=step.ids.map(i=>members[i]);
        for(const i of step.ids)bricks[i].layer=last+k+1;
    }
    model.fittings={baseCount,drive:{frame,members,seat,courses:plan.map(f=>f.course)},
        assemblies:[{kind:'gears',index:frame[0],stages}]};
    return !!inspectMechanism(model)?.rig;
}

export function inspectMechanism(model){
    const {bricks}=model,{seat,frame,members}=model.fittings.drive;
    const fail=reason=>({rig:null,issues:[{i:members?.[0],reason}],unsupported:0});
    if(!special(seat)||seat.depth!==6||![seat.x,seat.y,seat.z].every(Number.isInteger))return fail('axis');
    const {frame:plan,items,joints}=hardware(seat);
    if(frame?.length!==plan.length||members?.length!==items.length)return fail('axis');
    const skip=new Set([...frame,...members]);
    if(skip.size!==frame.length+members.length)return fail('axis');
    for(const [k,f] of plan.entries()){
        const b=bricks[frame[k]],p=b?.fp;
        if(!p||b.ghost||!same([p.x0,p.y0,p.z0,p.w,p.l,p.hp],[f.x,f.y,f.z,f.w,f.l,f.hp])||
            !same([b.x,b.y,b.z],[f.x+(f.w-1)/2,(f.y+(f.bore?3:0))*.4,f.z+(f.l-1)/2]))return fail('axis');
        if(f.bore?b.partId!==wall(f)||b.geometryId!==wall(f)||!b.baked||!same(b.matrix,f.bore):
            b.partId!==f.id||b.matrix||!near(b.rotY,f.w>f.l?Math.PI/2:0))return fail('axis');
    }
    for(const [k,p] of items.entries()){
        const b=bricks[members[k]];
        if(!b?.ghost||!b.baked||b.partId!==p.partId||b.geometryId!==p.geometryId||b.secondHost!==p.secondHost||
            b.driveShaft!==p.driveShaft||b.onDriveShaft!==p.onDriveShaft||
            !same(b.matrix,p.matrix)||!same([b.x,b.y,b.z],[p.x,p.y,p.z])||
            JSON.stringify(b.links)!==JSON.stringify(p.links))return fail('axis');
    }
    if(!clear(bricks,skip,seat))return fail('blocked');
    const bevel=seat.train==='bevel';
    const {rods}=connections(bricks);
    // Check the shaft at each declared support independently, including
    // the two static 7L axles locating the cylinder heads.
    for(const [i,b] of items.entries())if(b.links){
        const r=rods.find(s=>s.i===members[i]);
        if(!r||r.concerns.length||r.hits.filter(h=>h.type==='round').length!==b.links.length)return fail('axis');
    }
    for(const j of joints)j.members=j.members.map(i=>members[i]);
    const moving=joints.flatMap(j=>j.members);
    const label=bevel?'Right-angle drive':'Twin pistons';
    const rangeNote=bevel?'1:1 · 90° turn':'1 stud of travel';
    const control={id:'hand-crank',label,min:-360,max:360,rangeNote,joints};
    const train={kind:seat.train,ratio:bevel?'1:1':null,title:label,factors:joints.map(j=>j.factor)};
    return {rig:{generated:true,lift:0,controls:[control]},issues:[],unsupported:0,
        drive:{train,frame,members:moving,crank:joints[0].members.at(-1),label,
            gears:bevel?joints.map(j=>j.members[1]):[],fixed:members.filter(i=>!moving.includes(i))}};
}
