import {signature,validateGuide,displayGuide} from './assembly-core.mjs?v=3';

// Regions are chart addresses on a continuous backing. A tile spanning two
// regions belongs to the one containing its top left stud, exactly once.
const region=(x,z)=>String.fromCharCode(65+Math.floor(z/16))+(1+Math.floor(x/16));
const each=(f,fn)=>{
    for(let z=f.z0;z<f.z0+f.l;z++)for(let x=f.x0;x<f.x0+f.w;x++)fn(x,z);
};
export function chartGuide(model) {
    const {bricks,blueprint:{base,ops}}=model;
    const size=base.w;
    if(ops.length!==1||ops[0].op!=='art'||![32,48].includes(size)||base.d!==size)
        throw Error('Unsupported artwork');
    const palette=[...new Set(bricks.map(b=>b.color))].sort();
    const top=new Int16Array(size*size),visible=new Int32Array(size*size).fill(-1);
    const steps=[],ordered=bricks.map((b,i)=>({i,f:b.fp}));
    ordered.sort(({f:a},{f:b})=>a.y0-b.y0||region(a.x0,a.z0).localeCompare(region(b.x0,b.z0))||
        a.z0-b.z0||a.x0-b.x0);
    for(const {i,f} of ordered){
        const b=bricks[i];
        if(b.ghost||!f||f.hp!==1||f.x0<0||f.z0<0||f.x0+f.w>size||f.z0+f.l>size)
            throw Error('Unexpected artwork piece');
        each(f,(x,z)=>{
            const cell=x+z*size;
            if(top[cell]!==f.y0)throw Error('Missing support or overlapping art layers');
            top[cell]++;
            visible[cell]=i;
        });
        const tile=region(f.x0,f.z0);
        const phase=f.y0<2?'Backing '+(f.y0+1):f.y0===2?'Color field':'Relief '+(f.y0-2);
        const title=phase+' · '+tile;
        if(steps.at(-1)?.title!==title||steps.at(-1).add.length>=12)
            steps.push({at:0,add:[],title,phase,region:tile,level:f.y0,action:'chart',inferred:true});
        steps.at(-1).add.push(i);
    }
    if(visible.some(i=>i<0)||top.some(h=>h<3))throw Error('Incomplete color field');
    const sig=signature(bricks),id='custom-'+sig;
    const data={version:1,id,signature:sig,revision:'chart-1-'+steps.length,custom:true,
        modules:[{name:'Artwork',start:0,end:bricks.length}],steps,chart:{palette,size}};
    return {bricks,plan:displayGuide(validateGuide(data,id,bricks),bricks)};
}

export function chartFrame(plan,bricks,index) {
    const {size}=plan.chart,step=plan.steps[index];
    const x0=(Number(step.region[1])-1)*16,z0=(step.region.charCodeAt(0)-65)*16;
    const pieces=step.add.map(i=>bricks[i].fp);
    const width=Math.max(16,...pieces.map(f=>f.x0+f.w-x0));
    const depth=Math.max(16,...pieces.map(f=>f.z0+f.l-z0));
    const ids=new Int32Array(width*depth).fill(-1);
    for(let k=0;k<=index;k++)for(const i of plan.steps[k].add)each(bricks[i].fp,(x,z)=>{
        if(x>=x0&&x<x0+width&&z>=z0&&z<z0+depth)ids[x-x0+(z-z0)*width]=i;
    });
    return {width,depth,x0,z0,ids};
}

export function drawChart(host,plan,bricks,index,colors) {
    const {size,palette}=plan.chart;
    const {width,depth,x0,z0,ids}=chartFrame(plan,bricks,index);
    const step=plan.steps[index],unit=30,w=unit*width+54,h=unit*depth+77;
    const canvas=document.createElement('canvas');
    canvas.width=w*2;canvas.height=h*2;
    canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label',step.title+'. Top edge up. '+step.add.map(i=>{
        const b=bricks[i],f=b.fp;
        return b.color+' '+f.w+' by '+f.l+' at column '+(f.x0+1)+', row '+(f.z0+1);
    }).join('. '));
    const ctx=canvas.getContext('2d');
    ctx.scale(2,2);
    ctx.fillStyle='#152438';ctx.fillRect(0,0,w,h);
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold 14px sans-serif';ctx.fillStyle='#fff';
    ctx.fillText(step.region+'    ↑  TOP',w/2,17);
    ctx.font='13px sans-serif';ctx.fillStyle='#cbdaea';
    for(let i=0;i<width;i++)ctx.fillText(x0+i+1,unit*i+53,42);
    for(let i=0;i<depth;i++)ctx.fillText(z0+i+1,18,i*unit+69);
    const n=size/16;
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
        ctx.fillStyle=x0===i*16&&z0===j*16?'#ffda39':'#586c86';
        ctx.fillRect(w-12-10*(n-i),6+10*j,8,8);
    }
    ctx.translate(38,54);
    const active=new Set(step.add);
    for(const [k,id] of ids.entries()){
        const x=(k%width)*unit,z=Math.floor(k/width)*unit;
        const color=id<0?null:colors[bricks[id].color]?.hex;
        ctx.fillStyle=color||'#23344b';
        ctx.globalAlpha=active.has(id)||id<0?1:.38;
        ctx.fillRect(x+1,z+1,unit-2,unit-2);
    }
    ctx.globalAlpha=1;
    ctx.strokeStyle='#9cafc3';ctx.setLineDash([5,5]);ctx.strokeRect(0,0,16*unit,16*unit);ctx.setLineDash([]);
    for(const i of step.add) {
        const {fp:f,color}=bricks[i];
        const x=(f.x0-x0)*unit,z=(f.z0-z0)*unit;
        const box=()=>ctx.strokeRect(x+2,z+2,f.w*unit-4,f.l*unit-4);
        ctx.strokeStyle='#111827';ctx.lineWidth=5;box();
        ctx.strokeStyle='#ffdf4f';ctx.lineWidth=2;box();
        const cx=x+f.w*unit/2,cz=z+f.l*unit/2;
        ctx.fillStyle='white';ctx.beginPath();ctx.arc(cx,cz,10,0,2*Math.PI);ctx.fill();
        ctx.fillStyle='#101725';ctx.font='bold 14px sans-serif';ctx.fillText(palette.indexOf(color)+1,cx,cz+.5);
    }
    host.replaceChildren(canvas);
}
