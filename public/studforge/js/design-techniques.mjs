// The designer names a location, never an arbitrary LDraw transform or link.
// Reserve existing cells before tiling. Accept the new model only after the
// same fitted-geometry check used for imported kits succeeds for every mount.
import {connections} from './technic-bench.mjs?v=3';
import {driveRequest,driveParts,reserveDrive,fitDrive,inspectDrive} from './axle-frame.mjs?v=3';
const isDrive=m=>m?.kind==='gears'||m?.kind==='crank';

const I=[1,0,0,0,1,0,0,0,1],front=[0,0,-1,0,1,0,1,0,0],back=[0,0,1,0,1,0,-1,0,0];
const outward=[1,0,0,0,0,-1,0,1,0];
const geometry={panel:['32000','4274','3069b'],flap:['60478','63868']};

export function requests(list,base,colors) {
    if(!Array.isArray(list)||!base)return [];
    const crank=list.find(isDrive);
    if(crank){
        if(list.length!==1||typeof crank.color!=='string'||!Object.hasOwn(colors,crank.color)||
            ![crank.x,crank.y,crank.z].every(Number.isInteger))return [];
        const drive=driveRequest(crank,base);
        return drive?[drive]:[];
    }
    return list.slice(0,4).filter(m=>m&&['panel','flap'].includes(m.kind)&&typeof m.color==='string'&&
        Object.hasOwn(colors,m.color)&&[m.x,m.y,m.z].every(Number.isInteger)&&
        m.x>=0&&m.z>=0&&m.y>=1&&m.z<base.d&&m.x<base.w&&
        (m.kind==='panel'?m.x+1<base.w&&m.z+1<base.d&&m.y<=46:
            m.z>=1&&m.z+3<base.d&&m.y>=3&&m.y<=48))
        .map(({kind,x,y,z,color})=>({kind,x,y,z,color}));
}

export async function prepare(list,builder) {
    const ids=[...new Set(list.flatMap(m=>isDrive(m)?driveParts(m):geometry[m.kind]))];
    if(!ids.length)return true;
    try {
        await builder.preload(ids);
        return ids.every(id=>builder.bakedCache.get(id)?.geometry);
    } catch { return false; }
}

function reserve(grid,plan) {
    if(isDrive(plan[0]))return reserveDrive(grid,plan[0]);
    const taken=new Set();
    const bounds=grid.bounds();
    for(const m of plan) {
        const {kind,x,y,z}=m,panel=kind==='panel';
        const holder=grid.get(x,y,z);
        if(!holder)return false;
        const w=panel?2:1,h=panel?3:1,l=panel?1:2;
        for(let i=x;i<x+w;i++) {
            for(let j=z-l+1;j<=z;j++){
                for(let k=y;k<y+h;k++){
                    if(grid.get(i,k,j)?.color!==holder.color||taken.has([i,k,j].join()))return false;
                }
                if(!panel&&grid.has(i,y+1,j))return false;
            }
            // Keep the full insertion path clear, including the clip jaws
            // below the plate and any studs rising from the course beneath.
            for(let k=panel?y:y-2;k<=y+(panel?2:1);k++)for(let j=z+1;j<=bounds.z1;j++){
                const key=[i,k,j].join();
                if(grid.has(i,k,j)||taken.has(key))return false;
                taken.add(key);
            }
        }
        // Fixed plain footprints participate in the usual tiling, anchoring
        // and support checks. Swap for the same body size after assembly.
        grid.part(panel?'3004':'3023',holder.color,x,z-l+1,y,{rotY:panel?Math.PI/2:0});
        grid.parts.at(-1).mountBase=m;
    }
    return true;
}
function pose(b,partId,x,y,z,matrix) {
    return {...b,partId,x,y,z,matrix,baked:true,geometryId:partId,rotY:0};
}
function fit(model,plan,api) {
    const bricks=model.bricks;
    const graph=api.StudForgeContacts.analyze(bricks,api.LEGO_PARTS);
    // Retiling must leave one connected body, even at ground level.
    if(graph.groups.length!==1||!graph.groups[0].grounded)return false;
    if(isDrive(plan[0])){
        if(!fitDrive(model,plan[0],graph))return false;
    }else if(!fitTrim(model,plan,graph))return false;
    if(api.StudForgeConcept.quality(model,model.concept?.identity).length)return false;
    model.difficulty=bricks.length<60?'Beginner':bricks.length<140?'Intermediate':bricks.length<260?'Advanced':'Master Builder';
    model.steps=new Set(bricks.map(b=>b.layer)).size;
    model.description=model.description.replace(/built in \d+ steps/,'built in '+model.steps+' steps');
    model.estTime=Math.max(10,Math.round(bricks.length*.11/5)*5)+' mins';
    return true;
}

function fitTrim(model,plan,graph){
    const {bricks}=model;
    const baseCount=bricks.length;
    let layer=Math.max(...bricks.map(b=>b.layer));
    const assemblies=[];
    for(const m of plan) {
        const {x,y,z,color,kind}=m,panel=kind==='panel';
        const index=bricks.findIndex(b=>b.mountBase===m);
        const n=graph.nodes[index],b=n?.b;
        // Reject shifts, trim on smooth surfaces, hidden unsupported
        // scaffolding and non-grid connections in the insertion corridor.
        if(!b||b.partId!==(panel?'3004':'3023')||b.fp.x0!==x||b.fp.z0!==(panel?z:z-1)||
           b.fp.y0!==y||n.sites.length!==2||n.smooth.size||n.possible.size)return false;
        const onPath=p=>{
            const f=p.fp;
            return f.x0<x+(panel?2:1)&&f.x0+f.w>x&&f.z0+f.l>z+1&&
                f.y0<y+(panel?3:2)&&f.y0+f.hp>(panel?y:y-2);
        };
        if(bricks.some(p=>!p.fp||p.motionUnit||p.bearing||p.dx||p.dy||p.dz||p.rotX||p.rotZ||onPath(p)))return false;
        const top=(y+(panel?3:1))*.4;
        delete b.mountBase;
        bricks[index]=pose(b,panel?'32000':'60478',panel?x+.5:x,top,panel?z:z-.5,panel?I:front);
        // Inserts share the reserved host in the integer support graph.
        // The exact connections live in the transformed geometry below.
        const insert=(id,shade,px,py,pz,matrix)=>bricks.push(pose({
            fp:{...b.fp},layer,ghost:true,links:[[x,y,z]],color:shade,
        },id,px,py,pz,matrix))-1;
        const stages=[];
        layer++;
        if(panel) {
            const pins=[x,x+1].map(i=>insert('4274','BLUE',i,top-.5,z+.5,front));
            stages.push({action:'pins',ids:pins});
            layer++;
            stages.push({action:'face',ids:[insert('3069b',color,x+.5,top-.5,z+.9,outward)]});
        } else {
            stages.push({action:'flap',ids:[insert('63868',color,x,top,z+2.5,back)]});
        }
        assemblies.push({kind,index,stages});
    }
    const {mounts}=connections(bricks);
    for(const {kind,index,stages} of assemblies) {
        if(kind==='panel') {
            if(!mounts.panels.some(p=>p.face===stages[1].ids[0]&&p.mounts.length===2&&
                p.mounts.every(s=>s.holder===index&&stages[0].ids.includes(s.pin))))return false;
        } else if(!mounts.grips.some(g=>g.bar===index&&g.clip===stages[0].ids[0]))return false;
    }
    model.fittings={baseCount,assemblies};
    return true;
}

export function construction(api) {
    return {
        requests:(list,base)=>requests(list,base,api.LEGO_COLORS),
        prepare:list=>prepare(list,api.BrickBuilder),
        reserve,inspectDrive,fit:(model,plan)=>fit(model,plan,api),
    };
}
