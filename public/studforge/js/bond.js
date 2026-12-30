// New generated blueprints only. Keep explicit parts, colour and every painted
// voxel fixed. Re-cut straight wall runs so joints don't repeat on the next course.
(() => {
    const key=(x,y,z)=>x+','+y+','+z;
    const lengths={1:[[1,'3024'],[2,'3023'],[3,'3623'],[4,'3710'],[6,'3666'],[8,'3460']],
        3:[[1,'3005'],[2,'3004'],[3,'3622'],[4,'3010'],[6,'3009'],[8,'3008']]};
    function bestRun(below,hp,old) {
        // A joint costs more than one extra part. Never add more than one
        // piece to a run, and only change it if it removes a repeated seam.
        const collision=i=>i>0 && below[i]!==below[i-1]?1:0;
        const before=old.reduce((n,i)=>n+collision(i),0);
        if(!before) return;
        const n=below.length,plans=[{cuts:0,parts:[]}];
        for(let end=1;end<=n;end++) {
            for(const [size,id] of lengths[hp]) {
                const i=end-size,prev=plans[i];
                if(!prev) continue;
                const cuts=prev.cuts+collision(i);
                const best=plans[end];
                if(!best || 2*cuts+prev.parts.length+1 < 2*best.cuts+best.parts.length)
                    plans[end]={cuts,parts:[...prev.parts,{at:i,size,id}]};
            }
        }
        const choice=plans[n];
        return choice.cuts<before && choice.parts.length<=old.length+1?choice.parts:null;
    }
    function bond(parts) {
        const layers=new Map(),top=new Map(),out=[];
        for(const p of parts) {
            const y=p.fp.y0;
            if(!layers.has(y)) layers.set(y,[]);
            layers.get(y).push(p);
        }
        for(const [y,layer] of [...layers].sort(([a],[b])=>a-b)) {
            const lines=new Map(),replacements=new Map();
            for(const p of layer) {
                const {x0,z0,w,l,hp}=p.fp;
                if(Math.min(w,l)!==1 || w===l || !lengths[hp]?.some(([s,id])=>id===p.partId&&s===Math.max(w,l))) continue;
                const alongX=w>l,k=[p.color,hp,alongX,alongX?z0:x0].join('/');
                if(!lines.has(k)) lines.set(k,[]);
                lines.get(k).push({p,start:alongX?x0:z0,size:Math.max(w,l),alongX});
            }
            for(const items of lines.values()) {
                items.sort((a,b)=>a.start-b.start);
                for(let i=0;i<items.length;) {
                    const first=items[i++],run=[first];
                    while(i<items.length && items[i].start===items[i-1].start+items[i-1].size) run.push(items[i++]);
                    if(run.length<2) continue;
                    const {p,alongX}=first,{x0,z0,hp}=p.fp;
                    const n=run.at(-1).start+run.at(-1).size-first.start;
                    if(n>96) continue;
                    const lower=Array.from({length:n},(_,j)=>top.get(key(x0+(alongX?j:0),y,z0+(alongX?0:j))));
                    if(lower.includes(undefined)) continue;
                    const plan=bestRun(lower,hp,run.map(r=>r.start-first.start));
                    if(!plan) continue;
                    for(const r of run) replacements.set(r.p,[]);
                    replacements.set(p,plan.map(({at,size,id})=>{
                        const w=alongX?size:1,l=alongX?1:size,sx=x0+(alongX?at:0),sz=z0+(alongX?0:at);
                        return {...p,partId:id,rotY:alongX&&size>1?Math.PI/2:0,x:sx+(w-1)/2,z:sz+(l-1)/2,
                            fp:{x0:sx,z0:sz,y0:y,w,l,hp}};
                    }));
                }
            }
            for(const original of layer) for(const p of replacements.get(original)||[original]) {
                out.push(p);
                const {x0,z0,w,l,hp}=p.fp;
                for(let x=x0;x<x0+w;x++) for(let z=z0;z<z0+l;z++) top.set(key(x,y+hp,z),p);
            }
        }
        return out;
    }

    // Do not mistake the flat top of a tile for a stud. Reject only isolated
    // stock rectangles with no other contact. Unknown parts and explicit joints
    // are left for separate checks, including connected cantilevers above.
    function unfastened(bricks,catalog) {
        const solids=bricks.filter(p=>p.fp&&!p.ghost);
        const links=new Set(),bottom=new Set(),top=new Map();
        function sites(p,y,visit) {
            const {x0,z0,w,l}=p.fp;
            for(let x=x0;x<x0+w;x++) for(let z=z0;z<z0+l;z++) visit(key(x,y,z));
        }
        let minY=Infinity;
        for(const p of solids) {
            const {y0,hp}=p.fp;
            minY=Math.min(minY,y0);
            sites(p,y0,k=>bottom.add(k));
            sites(p,y0+hp,k=>top.set(k,p));
            for(const link of p.links||[]) links.add(key(...link));
        }
        for(const p of solids) {
            const f=p.fp,d=catalog?.[p.partId];
            if(f.y0===minY||!d||p.links?.length||p.rotX||p.rotZ||p.dx||p.dy||p.dz||
                !/^(Brick|Plate|Tile) \d+ x \d+$/.test(d.name)) continue;
            let held=false,smooth=false;
            sites(p,f.y0,k=>{
                const support=top.get(k);
                if(!support) return;
                if(catalog[support.partId]?.category==='Tiles' && !support.rotX && !support.rotZ &&
                    !support.dx && !support.dy && !support.dz && /^Tile \d+ x \d+$/.test(catalog[support.partId].name)) smooth=true;
                else held=true;
            });
            if(!smooth||held) continue;
            if(d.hasStuds) sites(p,f.y0+f.hp,k=>{if(bottom.has(k)) held=true;});
            if(links.size) for(let y=f.y0;y<f.y0+f.hp;y++) sites(p,y,k=>{if(links.has(k)) held=true;});
            if(!held) return 'Part '+p.partId+' at x='+f.x0+', z='+f.z0+', y='+f.y0+
                ' rests on smooth tile alone. Replace the tile beneath it with a studded plate or move the attachment.';
        }
        return '';
    }
    window.StudForgeBond={bond,unfastened};
})();
