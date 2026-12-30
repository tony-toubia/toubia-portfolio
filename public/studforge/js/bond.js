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
    // Follow one-stud-wide corners and stepped curves. A turn can belong to
    // either straight segment. Move that joint to bridge the seam below it.
    // Only touch fully known, simple paths. Branches and wide patches stay put.
    function turnRuns(layer,top,y) {
        const stock={...lengths,1:[...lengths[1],[10,'4477']]};
        const cells=new Map(),replacements=new Map();
        const pos=(x,z)=>x+','+z;
        for(const p of layer) {
            const {x0,z0,w,l,hp}=p.fp;
            if(Math.min(w,l)!==1 || !stock[hp]?.some(([s,id])=>s===Math.max(w,l)&&p.partId===id)) continue;
            const row=[];
            for(let i=0;i<Math.max(w,l);i++) {
                const x=x0+(w===1?0:i),z=z0+(l===1?0:i);
                const below=top.get(key(x,y,z));
                if(!below) break;
                row.push({x,z,below,p});
            }
            if(row.length!==Math.max(w,l)) continue;
            for(const c of row) cells.set(pos(c.x,c.z),c);
        }
        for(const c of cells.values()) {
            const {x,z,p}=c;
            c.next=[cells.get(pos(x-1,z)),cells.get(pos(x+1,z)),cells.get(pos(x,z-1)),cells.get(pos(x,z+1))]
                .filter(n=>n&&n.p.color===p.color&&n.p.fp.hp===p.fp.hp);
        }
        const seen=new Set();
        for(const start of cells.values()) {
            if(seen.has(start)) continue;
            const group=[start];
            seen.add(start);
            for(const c of group) for(const n of c.next) if(!seen.has(n)) {
                seen.add(n);
                group.push(n);
            }
            if(group.length<3||group.length>144||group.some(c=>c.next.length>2)) continue;
            let cur=group.find(c=>c.next.length===1);
            const closed=!cur;
            if(closed) cur=start;
            const path=[];
            let last;
            do {
                path.push(cur);
                const n=cur.next.find(other=>other!==last);
                last=cur;
                cur=n;
            } while(cur&&cur!==path[0]);
            if(path.length!==group.length) continue;
            if(path.every(c=>c.x===start.x)||path.every(c=>c.z===start.z)) continue;
            const n=path.length,hp=start.p.fp.hp,old=new Set(path.map(c=>c.p));
            const cost=(a,b)=>a.below!==b.below?1:0;
            let seams=0;
            for(let j=closed?0:1;j<n;j++) {
                const a=path[(j+n-1)%n],b=path[j];
                if(a.p!==b.p) seams+=cost(a,b);
            }
            if(!seams) continue;
            // Every closed loop must put a seam on one side of a corner.
            // Try both. Shorter endpoint distance means the run bends, so
            // a straight brick cannot span it.
            const corner=closed?path.findIndex((c,i)=>{
                const a=path[(i+n-1)%n],b=path[(i+1)%n];
                return a.x!==b.x&&a.z!==b.z;
            }):-1;
            const options=corner<0?[0]:[corner,(corner+1)%n];
            let best;
            for(const offset of options) {
                const walk=path.slice(offset).concat(path.slice(0,offset));
                const plans=[{cuts:closed?cost(walk[0],walk[n-1]):0,count:0}];
                for(let end=1;end<=n;end++) {
                    const b=walk[end-1];
                    for(const [s,id] of stock[hp]) {
                        const i=end-s;
                        if(i<0) break;
                        const a=walk[i],prev=plans[i];
                        if(Math.max(Math.abs(a.x-b.x),Math.abs(a.z-b.z))!==s-1) break;
                        const cuts=prev.cuts+(i?cost(a,walk[i-1]):0),count=prev.count+1;
                        const winner=plans[end];
                        if(!winner||2*cuts+count<2*winner.cuts+winner.count)
                            plans[end]={prev,cuts,count,id,a,b};
                    }
                }
                const done=plans[n];
                if(done.cuts>=seams||done.count>old.size+1) continue;
                if(!best||2*done.cuts+done.count<2*best.cuts+best.count) best=done;
            }
            if(!best) continue;
            const out=[];
            for(let node=best;node.prev;node=node.prev) {
                const {a,b,id}=node,w=Math.abs(a.x-b.x)+1,l=Math.abs(a.z-b.z)+1;
                out.push({...a.p,partId:id,rotY:w>1?Math.PI/2:0,x:(a.x+b.x)/2,z:(a.z+b.z)/2,
                    fp:{x0:Math.min(a.x,b.x),z0:Math.min(a.z,b.z),y0:y,w,l,hp}});
            }
            for(const p of old) replacements.set(p,[]);
            replacements.set(path[0].p,out.reverse());
        }
        return replacements.size?layer.flatMap(p=>replacements.get(p)||[p]):layer;
    }
    // A better joint in one layer can line up with a seam on the other
    // side, especially in an oval. Count aligned stud edges on both sides
    // of every layer, including the explicitly placed roof and details.
    function aligned(parts,details=[]) {
        const top=new Map(),bottom=new Map();
        for(const group of [parts,details]) for(const p of group) {
            if(!p.fp||p.ghost||p.rotX||p.rotZ||p.dx||p.dy||p.dz) continue;
            const {x0,z0,w,l,y0,hp}=p.fp;
            for(let x=x0;x<x0+w;x++) for(let z=z0;z<z0+l;z++) {
                top.set(key(x,y0+hp,z),p);
                bottom.set(key(x,y0,z),p);
            }
        }
        function edge(k,a,b) {
            const next=bottom.get(k),below=top.get(k);
            return next&&next!==a&&below&&below!==b?1:0;
        }
        let score=0;
        for(const [k,p] of bottom) {
            const lower=top.get(k);
            if(!lower) continue;
            const [x,y,z]=k.split(',').map(Number);
            score+=edge(key(x+1,y,z),p,lower)+edge(key(x,y,z+1),p,lower);
        }
        return score;
    }
    function bond(parts,version=1,details=[]) {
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
            const straight=layer.flatMap(p=>replacements.get(p)||[p]);
            const next=version===2 && top.size ? turnRuns(straight,top,y) : straight;
            for(const p of next) {
                out.push(p);
                const {x0,z0,w,l,hp}=p.fp;
                for(let x=x0;x<x0+w;x++) for(let z=z0;z<z0+l;z++) top.set(key(x,y+hp,z),p);
            }
        }
        if(version===2) {
            if(out.length===parts.length&&out.every((p,i)=>p===parts[i])) return parts;
            if(aligned(out,details)>=aligned(parts,details)) return parts;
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
    window.StudForgeBond={bond,unfastened,aligned};
})();
