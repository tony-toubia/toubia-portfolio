// Straight external spur gears, viewed along +Z. The three baked parts
// each have a tooth centred on local +X. Radius is in stud units.
export const trains={reduction:[8,24],equal:[16,16],speedup:[24,8],idler:[8,24,8]};
export const gearIds={8:'3647',16:'4019',24:'3648b'};
const counts=new Map(Object.entries(gearIds).map(([n,id])=>[id,Number(n)]));
const tau=Math.PI*2;
const near=(a,b)=>Math.abs(a-b)<1e-6;
function gear(p){
    const n=counts.get(p?.partId),m=p?.matrix;
    if(!n||m?.length!==9||![p.x,p.y,p.z,...m].every(Number.isFinite))return null;
    const phase=Math.atan2(m[3],m[0]),c=Math.cos(phase),s=Math.sin(phase);
    if(![c,-s,0,s,c,0,0,0,1].every((v,i)=>near(v,m[i])))return null;
    return {n,phase,x:p.x,y:p.y,z:p.z};
}
function gcd(a,b){return b?gcd(b,a%b):a;}

// The wheel and pinion must share one keyed shaft and occupy separate
// planes. The two meshes reverse rotation twice.
export function solveCompound([input,wheel,pinion,output]){
    const a=solveTrain([input,wheel]),b=solveTrain([pinion,output]);
    if(!a||!b||!near(wheel.x,pinion.x)||!near(wheel.y,pinion.y)||
        !near(pinion.z-wheel.z,1)||!wheel.matrix.every((v,i)=>near(v,pinion.matrix[i]))||
        wheel.onDriveShaft!==pinion.onDriveShaft||!wheel.onDriveShaft)return null;
    const n=a.teeth[1]*b.teeth[1],d=a.teeth[0]*b.teeth[0],g=gcd(n,d);
    return {factors:[1,a.factors[1],a.factors[1]*b.factors[1]],meshes:[...a.meshes,...b.meshes],
        teeth:[...a.teeth,...b.teeth],ratio:n/g+':'+d/g,direction:'Same direction',compound:true};
}

// Solve only the declared path. Proximity alone does not make a loose
// part move. Reject unexpected contact across the path or tooth-on-tooth
// alignment, including after rotation away from the assembly pose.
export function solveTrain(parts){
    const gears=parts.map(gear);
    if(gears.length<2||gears.some(g=>!g))return null;
    const factors=[1],meshes=[];
    for(const [i,b] of gears.entries()){
        if(!i)continue;
        const a=gears[i-1],dx=b.x-a.x,dy=b.y-a.y;
        const distance=Math.hypot(dx,dy),angle=Math.atan2(dy,dx);
        if(!near(a.z,b.z)||!near(distance,(a.n+b.n)/16))return null;
        const pitch=(a.n*(angle-a.phase)+b.n*(angle+Math.PI-b.phase))/tau;
        if(!near(pitch-Math.floor(pitch),.5))return null;
        for(const prev of gears.slice(0,i-1)){
            if(Math.hypot(prev.x-b.x,prev.y-b.y)<=(prev.n+b.n)/16+.25)return null;
        }
        factors.push(-factors[i-1]*a.n/b.n);
        meshes.push({from:a.n,to:b.n,distance});
    }
    const first=gears[0].n,last=gears.at(-1).n,d=gcd(first,last);
    return {factors,meshes,teeth:gears.map(g=>g.n),ratio:last/d+':'+first/d,
        direction:factors.at(-1)>0?'Same direction':'Opposite direction'};
}
