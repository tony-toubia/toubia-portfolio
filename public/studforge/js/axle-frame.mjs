// A hand drive or a short spur train. Requests describe a seat in studs
// (integer plates for height). Derive every shaft, link and transform here.
import {axleFit,connections,plainAxle} from './technic-bench.mjs?v=3';
import {gearIds,trains,solveTrain,solveCompound} from './gear-mesh.mjs?v=2';
import {special,mechanismParts,reserveMechanism,fitMechanism,inspectMechanism} from './mechanisms.mjs';

const plates={4:'3031',6:'3032',8:'3035'};
const rails={4:'3004',6:'3010',8:'3009'};
const flat=[1,0,0,0,1,0,0,0,1],forward=[0,0,-1,0,1,0,1,0,0],up=[1,0,0,0,0,-1,0,1,0];
const same=(a,b)=>a?.length===b.length&&b.every((x,i)=>Math.abs(x-a[i])<1e-6);
const gap=.05;
const linked=m=>m?.kind==='gears';
const width=m=>linked(m)?6:4;
const bearing=m=>linked(m)?'3894':'3701';
function valid(m){
    return linked(m)?m.depth===6&&typeof m.train==='string'&&(special(m)||m.train==='compound'||Object.hasOwn(trains,m.train)):
        m?.kind==='crank'&&[4,6,8].includes(m.depth);
}
export function driveSize(depth,frontBushes=1,arm=true,wheels=1){
    if(![4,6,8].includes(depth))return null;
    // Two round bearings, a rear gear, optional thin arm, full bushes
    // and running clearance outside each bearing.
    const stack=2+wheels+(arm?.5:0),bushes=2*(1+frontBushes);
    const fit=axleFit({stack,gap:depth-2+gap*2,bushes});
    return {...fit,id:plainAxle(fit.size),depth,play:2*gap,stack,bushes};
}
export function driveRequest(m,base){
    if(special(m)&&(m.y>34||m.x+9>=base.w)||m.train==='compound'&&m.z<9)return null;
    if(!valid(m)||m.x<1||m.x+width(m)>=base.w||m.z<m.depth+2||m.z+(linked(m)?4:2)>=base.d||
        m.y<6||m.y>45)return null;
    const {kind,x,y,z,color,depth}=m;
    return {kind,x,y,z,color,depth,...(linked(m)?{train:m.train}:{})};
}
export function driveParts(m){
    if(special(m))return mechanismParts(m);
    return valid(m)?[bearing(m),...geometry(m).flatMap(s=>s.pieces.map(p=>p.id))]:[];
}

// A single bottom plate and a single cap bridge all four wall seams.
function layout(m){
    const {x,y,z,depth}=m,rear=z-depth+1,w=width(m);
    const plate=linked(m)?'3958':plates[depth];
    return [
        [plate,x,y-1,rear,w,depth,1],
        [bearing(m),x,y,rear,w,1,3],[bearing(m),x,y,z,w,1,3],
        [rails[depth],x,y,rear+1,1,depth-2,3],[rails[depth],x+w-1,y,rear+1,1,depth-2,3],
        [plate,x,y+3,rear,w,depth,1],
    ];
}
export function reserveDrive(grid,m){
    if(special(m))return reserveMechanism(grid,m);
    const {x,y,z,depth}=m,rear=z-depth+1;
    const shade=grid.get(x,y-1,rear)?.color;
    if(!shade)return false;
    for(let i=x;i<x+width(m);i++)for(let j=rear;j<=z;j++){
        if(grid.get(i,y-1,j)?.color!==shade)return false;
        for(let k=y;k<=y+3;k++)if(grid.has(i,k,j))return false;
    }
    for(const [partId,i,k,j,w,l] of layout(m)){
        // Use ordinary brick envelopes until support and tiling finish.
        const envelope=partId===bearing(m)?(w===6?'3009':'3010'):partId;
        grid.part(envelope,shade,i,j,k,{rotY:w>l?Math.PI/2:0});
        grid.parts.at(-1).frameSeat=m;
    }
    return true;
}
function turn(matrix,angle){
    if(!angle)return matrix;
    const c=Math.cos(angle),s=Math.sin(angle);
    return matrix.map((v,i)=>i<3?v*c-matrix[i+3]*s:i<6?v*c+matrix[i-3]*s:v);
}
function geometry(m){
    const {x,y,z,depth,color}=m,rear=z-depth+1;
    const back=rear-.5-gap,front=z+.5+gap;
    const compound=m.train==='compound';
    const counts=compound?[8,8,24]:linked(m)?trains[m.train]:[16];
    return counts.map((teeth,i)=>{
        const input=i===0,output=!input&&i===counts.length-1;
        const cx=x+(width(m)-1)/2+2*i-(counts.length-1),cy=(y+3)*.4-.5;
        // Stagger the long crank ahead of the output pointer and axle.
        const twin=compound&&!input&&!output,extra=compound&&!output?1:0;
        const spacers=twin?.5:input&&linked(m)?3-extra:1,arm=input||output;
        const fit=driveSize(depth,spacers+(input?extra:0),arm,twin?2:1);
        const center=(back-2-extra+front+spacers+(arm?.5:0))/2;
        // Rotate the whole keyed stack by half a tooth on alternating
        // shafts. Phasing the gear alone would misalign its cross bore.
        const phase=i%2?Math.PI/teeth:0;
        const pieces=[];
        function add(id,z,base,color,type,radius,half){
            pieces.push({id,z,matrix:turn(base,phase),color,type,radius,lo:z-half,hi:z+half});
        }
        add(fit.id,center,forward,'BLACK','axle',.31,fit.size/2);
        add('3713',back-.5,flat,'LIGHT_GREY','bush',.46,.5);
        if(compound&&input)add('3713',back-1.5,flat,'LIGHT_GREY','bush',.46,.5);
        if(twin)add('32123b',front+.25,flat,'LIGHT_GREY','bush',.46,.25);
        else for(let j=0;j<spacers;j++)add('3713',front+j+.5,flat,'LIGHT_GREY','bush',.46,.5);
        const gear=pieces.length;
        const shade=!linked(m)?'DARK_GREY':input?color:output?'YELLOW':'LIGHT_GREY';
        add(gearIds[teeth],back-1.5-(compound&&input?1:0),flat,twin?'BLUE':shade,'gear',teeth/16+.13,.5);
        if(twin)add(gearIds[24],back-2.5,flat,'BLUE','gear',1.63,.5);
        if(arm)add(input?'6632':'41677',front+spacers+.25,up,input?color:'YELLOW','key',input?2.47:1.47,.25);
        return {fit,cx,cy,center,rear,pieces,gear,arm};
    });
}

// Screen continuous sweeps against adjacent shafts. Only the validated
// tooth meshes may overlap. A shorter pointer must also slide past the
// input spacers before the long crank goes on.
function separate(shafts){
    for(const [i,a] of shafts.entries())for(const b of shafts.slice(i+1)){
        for(const p of a.pieces)for(const q of b.pieces){
            if(p.type==='gear'&&q.type==='gear'&&Math.abs(p.z-q.z)<1e-6)continue;
            if(p.lo<q.hi-1e-6&&p.hi>q.lo+1e-6&&Math.abs(a.cx-b.cx)<p.radius+q.radius)return false;
        }
    }
    return true;
}
function clear(bricks,frame,seat,shafts,members){
    const {cy,rear}=shafts[0],left=seat.x-.5;
    // Include the insertion paths for every rear and front fitting.
    const bounds=shafts.flatMap(({cx,pieces})=>pieces.map(({lo,hi,radius,type,z})=>
        type==='axle'?[cx,lo,hi,radius]:z<rear?[cx,-Infinity,hi+gap,radius]:[cx,lo-gap,Infinity,radius]));
    if(cy<2.47||!separate(shafts))return false;
    for(const [i,b] of bricks.entries()){
        if(members.includes(i)||frame.includes(i))continue;
        const f=b.fp;
        if(!f||b.ghost||b.matrix||b.motionUnit||b.bearing||b.dx||b.dz||b.dy||b.rotX||b.rotZ||b.links?.length)return false;
        const x=f.x0-.5,z=f.z0-.5;
        const dy=Math.max(0,f.y0*.4-cy,cy-(f.y0+f.hp)*.4-.2);
        if(bounds.some(([cx,lo,hi,r])=>z+f.l>lo&&z<hi&&Math.hypot(Math.max(0,x-cx,cx-x-f.w),dy)<r))return false;
        if(z<seat.z+.5&&z+f.l>rear-.5&&x<left+width(seat)&&x+f.w>left&&
            f.y0*.4<cy+.9-1e-6&&(f.y0+f.hp)*.4>cy-.7+1e-6)return false;
    }
    return true;
}

function divide(shafts,members){
    let cursor=0;
    for(const s of shafts){
        s.ids=members.slice(cursor,cursor+s.pieces.length);
        cursor+=s.pieces.length;
    }
    return cursor===members.length;
}
export function inspectDrive(model){
    const drive=model.fittings?.drive;
    if(!drive)return null;
    const {bricks}=model,{seat,frame,members}=drive;
    if(special(seat))return inspectMechanism(model);
    const failed=reason=>({rig:null,issues:[{i:members?.[0],reason}],unsupported:0});
    if(!valid(seat)||![seat.x,seat.y,seat.z].every(Number.isInteger)||
        frame?.length!==6||!Array.isArray(members)||new Set([...frame,...members]).size!==6+members.length)return failed('axis');
    const shafts=geometry(seat);
    if(!divide(shafts,members))return failed('axis');
    for(const [k,[partId,x,y,z,w,l,hp]] of layout(seat).entries()){
        const b=bricks[frame[k]],f=b?.fp,wall=partId===bearing(seat);
        if(b?.partId!==partId||!f||b.ghost||!same([f.x0,f.y0,f.z0,f.w,f.l,f.hp],[x,y,z,w,l,hp])||
            !same([b.x,b.y,b.z],[x+(w-1)/2,(y+(wall?3:0))*.4,z+(l-1)/2])||
            (wall?!b.baked||b.geometryId!==partId||!same(b.matrix,flat):b.matrix||b.rotY||b.rotX||b.rotZ))return failed('axis');
    }
    const {rods}=connections(bricks),reports=[];
    for(const [j,{ids,pieces,fit,cx,cy,gear,arm}] of shafts.entries()){
        for(const [k,{id,z,matrix}] of pieces.entries()){
            const b=bricks[ids[k]];
            if(b?.partId!==id||!b.ghost||!b.baked||b.geometryId!==id||!same(b.matrix,matrix)||
                (k?b.onDriveShaft:b.driveShaft)!==(linked(seat)?j+1:true)||!same([b.x,b.y,b.z],[cx,cy,z]))return failed('axis');
        }
        const shaft=rods.find(r=>r.i===ids[0]);
        const seats=pieces.map(({type,z},k)=>[ids[k],type,z]).slice(1);
        seats.push([frame[1],'round',seat.z-seat.depth+1],[frame[2],'round',seat.z]);
        seats.sort((a,b)=>a[2]-b[2]);
        if(!shaft||shaft.kind!=='axle'||shaft.l!==fit.size||shaft.concerns.length||shaft.hits.length!==seats.length||
            seats.some(([i,type],k)=>shaft.hits[k].i!==i||shaft.hits[k].type!==type))return failed('axis');
        reports.push({...fit,axle:ids[0],gear:ids[gear],arm:arm?ids.at(-1):null,contacts:seats.length});
    }
    const compound=seat.train==='compound';
    const gears=linked(seat)?reports.map(s=>bricks[s.gear]):[];
    if(compound){
        reports[1].wheel=shafts[1].ids.at(-1);
        gears.splice(1,0,bricks[reports[1].wheel]);
    }
    const train=compound?solveCompound(gears):linked(seat)?solveTrain(gears):null;
    if(linked(seat)&&!train)return failed('axis');
    if(!clear(bricks,frame,seat,shafts,members))return failed('blocked');
    const joints=shafts.map(({cx,cy,center,ids},i)=>({
        axis:[0,0,1],pivot:[cx,cy,center],members:ids,factor:train?train.factors[i]:1,
    }));
    const limit=compound?3240:train?1080:180;
    const control={id:'hand-crank',label:train?'Linked gears':'Hand crank',min:-limit,max:limit,
        rangeNote:train?train.ratio+' · '+train.direction:'Full turn',joints};
    return {rig:{generated:true,lift:0,controls:[control]},issues:[],unsupported:0,
        drive:{...reports[0],frame,members,crank:reports[0].arm,...(train?{train,shafts:reports}:{})}};
}

function driveStages(shafts,seat){
    if(seat.train==='compound'){
        const [a,b,c]=shafts;
        return [
            {action:'compoundShafts',ids:shafts.map(s=>s.ids[0])},
            {action:'compoundStops',ids:shafts.flatMap(s=>s.ids.slice(1,s.gear))},
            {action:'innerPair',ids:[b.ids[b.gear],c.ids[c.gear]]},
            {action:'outerPair',ids:[b.ids.at(-1),a.ids[a.gear]]},
            {action:'pointer',ids:[c.ids.at(-1)]},{action:'crank',ids:[a.ids.at(-1)]},
        ];
    }
    const linked=shafts.length>1;
    const stages=[
        {action:linked?(shafts.length===3?'idlerShafts':'pairShafts'):'shaft',ids:shafts.map(s=>s.ids[0])},
        {action:linked?'trainStops':'bushes',ids:shafts.flatMap(s=>s.ids.slice(1,s.gear))},
        ...shafts.map(({ids,gear},i)=>({action:i?'meshGear':'driveGear',ids:[ids[gear]]})),
    ];
    if(linked)stages.push({action:'pointer',ids:[shafts.at(-1).ids.at(-1)]});
    stages.push({action:'crank',ids:[shafts[0].ids.at(-1)]});
    return stages;
}
export function fitDrive(model,seat,graph){
    if(special(seat))return fitMechanism(model,seat,graph);
    const {bricks}=model,frame=[];
    for(const [i,b] of bricks.entries())if(b.frameSeat===seat)frame.push(i);
    if(frame.length!==6)return false;
    const w=width(seat),wall=bearing(seat);
    for(const [k,i] of frame.entries()){
        const n=graph.nodes[i],b=bricks[i];
        delete b.frameSeat;
        if(n.smooth.size||n.possible.size||n.sites.length<(k===0?4:k===5?2*(seat.depth+w)-4:b.fp.w*b.fp.l))return false;
        if(k===0)for(const x of [seat.x,seat.x+w-1])for(const z of [seat.z,seat.z-seat.depth+1]){
            if(!n.sites.some(s=>s.x===x&&s.z===z))return false;
        }
        if(k===1||k===2)Object.assign(b,{partId:wall,geometryId:wall,matrix:flat,baked:true,rotY:0,y:(seat.y+3)*.4});
    }
    const shafts=geometry(seat),baseCount=bricks.length;
    const last=Math.max(...bricks.map(b=>b.layer));
    const members=shafts.flatMap(({cx,cy,rear,pieces},j)=>{
        const tag=linked(seat)?j+1:true;
        const links=[rear,seat.z].map(z=>[seat.x,seat.y,z]);
        return pieces.map(({id,z,matrix,color},k)=>bricks.push({
            partId:id,geometryId:id,baked:true,color,x:cx,y:cy,z,matrix,rotY:0,
            ghost:true,fp:{...bricks[frame[1]].fp},
            ...(k===0?{driveShaft:tag,links}:{onDriveShaft:tag}),
        })-1);
    });
    divide(shafts,members);
    const stages=driveStages(shafts,seat);
    for(const [i,{ids}] of stages.entries())for(const id of ids)bricks[id].layer=last+i+1;
    model.fittings={baseCount,drive:{seat,frame,members},assemblies:[{kind:seat.kind,index:frame[2],stages}]};
    return !!inspectDrive(model)?.rig;
}
