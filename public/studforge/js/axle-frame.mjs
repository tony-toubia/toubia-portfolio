// One front-to-back hand drive. All dimensions are stud units except the
// integer plate heights in the request. The input describes a seat, never
// the axle length, moving members, axes or transforms.
import {axleFit,connections,plainAxle} from './technic-bench.mjs?v=2';

const plates={4:'3031',6:'3032',8:'3035'};
const rails={4:'3004',6:'3010',8:'3009'};
const flat=[1,0,0,0,1,0,0,0,1],forward=[0,0,-1,0,1,0,1,0,0],up=[1,0,0,0,0,-1,0,1,0];
const same=(a,b)=>a?.length===b.length&&b.every((x,i)=>Math.abs(x-a[i])<1e-6);
const gap=.05;
export function driveSize(depth){
    if(![4,6,8].includes(depth))return null;
    // 2 bearing bricks, the space between them, a 1L gear and a thin
    // crank, two full bushes, and running clearance outside each bearing.
    const fit=axleFit({stack:2+1+.5,gap:depth-2+gap*2,bushes:4});
    return {...fit,id:plainAxle(fit.size),depth,play:2*gap};
}
export function driveRequest(m,base){
    if(!driveSize(m.depth)||m.x<1||m.x+4>=base.w||m.z<m.depth+2||m.z+2>=base.d||
        m.y<6||m.y>45)return null;
    const {kind,x,y,z,color,depth}=m;
    return {kind,x,y,z,color,depth};
}
export function driveParts(m){
    return ['3701','3713','4019','6632',driveSize(m.depth).id];
}

// A single bottom plate and a single cap bridge all four wall seams.
// Two round, aligned holes are left open through the short walls.
function layout({x,y,z,depth}){
    const rear=z-depth+1;
    return [
        [plates[depth],x,y-1,rear,4,depth,1],
        ['3701',x,y,rear,4,1,3],['3701',x,y,z,4,1,3],
        [rails[depth],x,y,rear+1,1,depth-2,3],[rails[depth],x+3,y,rear+1,1,depth-2,3],
        [plates[depth],x,y+3,rear,4,depth,1],
    ];
}
export function reserveDrive(grid,m){
    const {x,y,z,depth}=m,rear=z-depth+1;
    const shade=grid.get(x,y-1,rear)?.color;
    if(!shade)return false;
    for(let i=x;i<x+4;i++)for(let j=rear;j<=z;j++){
        if(grid.get(i,y-1,j)?.color!==shade)return false;
        for(let k=y;k<=y+3;k++)if(grid.has(i,k,j))return false;
    }
    for(const [partId,i,k,j,w,l] of layout(m)){
        // Use ordinary brick envelopes until support and tiling finish.
        grid.part(partId==='3701'?'3010':partId,shade,i,j,k,{rotY:w>l?Math.PI/2:0});
        grid.parts.at(-1).frameSeat=m;
    }
    return true;
}
function geometry(m){
    const {x,y,z,depth,color}=m,rear=z-depth+1;
    const fit=driveSize(depth);
    const cx=x+1.5,cy=(y+3)*.4-.5;
    const back=rear-.5-gap,front=z+.5+gap;
    // The 1L gear is half a stud wider than the crank. Centre the
    // shaft on the occupied length, not the centre of the frame.
    const center=(back-2+front+1.5)/2;
    const pieces=[
        [fit.id,center,forward,'BLACK'],
        ['3713',back-.5,flat,'LIGHT_GREY'],['3713',front+.5,flat,'LIGHT_GREY'],
        ['4019',back-1.5,flat,'DARK_GREY'],['6632',front+1.25,up,color],
    ];
    return {fit,cx,cy,center,rear,pieces};
}

// Screen a continuous 360° swept cylinder, including small projections
// above the plate surface. The ends must also slide in from clear space.
// Bounds round outwards from the baked meshes (6632 2.45, 4019 1.084).
function clear(bricks,frame,{cx,cy,pieces,fit,center,rear},members){
    const bounds=[
        [center-fit.size/2,center+fit.size/2,.31],
        [-Infinity,pieces[3][1]+.5+gap,1.10],
        [pieces[4][1]-.25-gap,Infinity,2.47],
        [-Infinity,pieces[1][1]+.5+gap,.46],
        [pieces[2][1]-.5-gap,Infinity,.46],
    ];
    if(cy<2.47)return false;
    for(const [i,b] of bricks.entries()){
        if(members.includes(i)||frame.includes(i))continue;
        const f=b.fp;
        if(!f||b.ghost||b.matrix||b.motionUnit||b.bearing||b.dx||b.dz||b.dy||b.rotX||b.rotZ||b.links?.length)return false;
        const x=f.x0-.5,z=f.z0-.5;
        const dx=Math.max(0,x-cx,cx-x-f.w);
        const dy=Math.max(0,f.y0*.4-cy,cy-(f.y0+f.hp)*.4-.2);
        if(bounds.some(([lo,hi,r])=>z+f.l>lo&&z<hi&&Math.hypot(dx,dy)<r))return false;
        // No other placement inside the hollow bay.
        if(z<rear+fit.depth-.5&&z+f.l>rear-.5&&
            x<cx+2&&x+f.w>cx-2&&f.y0*.4<cy+.9-1e-6&&(f.y0+f.hp)*.4>cy-.7+1e-6)return false;
    }
    return true;
}

export function inspectDrive(model){
    const drive=model.fittings?.drive;
    if(!drive)return null;
    const {bricks}=model,{seat,frame,members}=drive;
    const failed=reason=>({rig:null,issues:[{i:members?.[0],reason}],unsupported:0});
    if(!driveSize(seat?.depth)||![seat.x,seat.y,seat.z].every(Number.isInteger)||
        frame?.length!==6||members?.length!==5||new Set([...frame,...members]).size!==11)return failed('axis');
    const g=geometry(seat),{cx,cy,center,fit,pieces}=g;
    for(const [k,[partId,x,y,z,w,l,hp]] of layout(seat).entries()){
        const b=bricks[frame[k]],f=b?.fp;
        if(b?.partId!==partId||!f||b.ghost||!same([f.x0,f.y0,f.z0,f.w,f.l,f.hp],[x,y,z,w,l,hp])||
            !same([b.x,b.y,b.z],[x+(w-1)/2,(y+(partId==='3701'?3:0))*.4,z+(l-1)/2])||
            (partId==='3701'?!b.baked||b.geometryId!==partId||!same(b.matrix,flat):b.matrix||b.rotY||b.rotX||b.rotZ))return failed('axis');
    }
    for(const [k,[id,z,matrix]] of pieces.entries()){
        const b=bricks[members[k]];
        if(b?.partId!==id||!b.ghost||!b.baked||b.geometryId!==id||!same(b.matrix,matrix)||
            !same([b.x,b.y,b.z],[cx,cy,z]))return failed('axis');
    }
    const shaft=connections(bricks).rods.find(r=>r.i===members[0]);
    const [axle,left,right,gear,crank]=members;
    const seats=[[gear,'gear'],[left,'bush'],[frame[1],'round'],[frame[2],'round'],[right,'bush'],[crank,'key']];
    if(!shaft||shaft.role!=='drive'||shaft.l!==fit.size||shaft.concerns.length||shaft.hits.length!==seats.length||
        seats.some(([i,type],k)=>shaft.hits[k].i!==i||shaft.hits[k].type!==type))return failed('axis');
    if(!clear(bricks,frame,g,members))return failed('blocked');
    const label='Hand crank',axis=[0,0,1],pivot=[cx,cy,center];
    const control={id:'hand-crank',label,min:-180,max:180,rangeNote:'Full turn',
        joints:[{axis,pivot,members,factor:1}]};
    return {rig:{generated:true,lift:0,controls:[control]},issues:[],unsupported:0,
        drive:{...fit,frame,members,axle,gear,crank,contacts:seats.length}};
}

export function fitDrive(model,seat,graph){
    const {bricks}=model,frame=[];
    for(const [i,b] of bricks.entries())if(b.frameSeat===seat)frame.push(i);
    if(frame.length!==6)return false;
    for(const [k,i] of frame.entries()){
        const n=graph.nodes[i],b=bricks[i];
        delete b.frameSeat;
        if(n.smooth.size||n.possible.size||n.sites.length<(k===0?4:k===5?2*seat.depth+4:b.fp.w*b.fp.l))return false;
        if(k===0)for(const x of [seat.x,seat.x+3])for(const z of [seat.z,seat.z-seat.depth+1]){
            if(!n.sites.some(s=>s.x===x&&s.z===z))return false;
        }
        if(k===1||k===2)Object.assign(b,{partId:'3701',geometryId:'3701',matrix:flat,baked:true,rotY:0,y:(seat.y+3)*.4});
    }
    const {cx,cy,rear,pieces}=geometry(seat),baseCount=bricks.length;
    const last=Math.max(...bricks.map(b=>b.layer));
    const links=[rear,seat.z].map(z=>[seat.x,seat.y,z]);
    const members=pieces.map(([partId,z,matrix,color],k)=>bricks.push({
        partId,geometryId:partId,baked:true,color,x:cx,y:cy,z,matrix,rotY:0,
        layer:last+[1,2,2,3,4][k],ghost:true,fp:{...bricks[frame[1]].fp},
        ...(k===0?{driveShaft:true,links}:{onDriveShaft:true}),
    })-1);
    const [shaft,back,front,gear,crank]=members;
    const stages=[{action:'shaft',ids:[shaft]},{action:'bushes',ids:[back,front]},
        {action:'driveGear',ids:[gear]},{action:'crank',ids:[crank]}];
    model.fittings={baseCount,drive:{seat,frame,members},assemblies:[{kind:'crank',index:frame[2],stages}]};
    return !!inspectDrive(model)?.rig;
}
