// A screening tool for regular upright grid parts. Weights are occupied
// plate cells, not measured mass. Studs share a load equally. An overhang
// can be held by clutch, so this is a review cue, never a strength rating.
(() => {
    const rectangular=d=>/^(Brick|Plate|Tile) \d+ x \d+$/.test(d?.name);
    const cross=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
    // Compare a load centre with the convex hull of occupied support cells,
    // including the half-stud footprint around their centres.
    function outside(sites,point) {
        if(!sites.length) return false;
        const corners=[];
        for(const p of sites) for(const x of [p.x-.5,p.x+.5]) for(const z of [p.z-.5,p.z+.5]) corners.push({x,z});
        corners.sort((a,b)=>a.x-b.x||a.z-b.z);
        for(let pass=0;pass<2;pass++) {
            const chain=[];
            for(const c of corners) {
                while(chain.length>1&&cross(chain.at(-2),chain.at(-1),c)<=0) chain.pop();
                chain.push(c);
            }
            for(let i=1;i<chain.length;i++) if(cross(chain[i-1],chain[i],point)<-1e-6) return true;
            corners.reverse();
        }
        return false;
    }
    function measure(bricks,catalog,analysis=StudForgeContacts.analyze(bricks,catalog)) {
        const {nodes,groups,floor,faults}=analysis;
        const checks=[],pairs=new Map(),loads=[];
        let bridges=0,assessed=0,singles=0,offsets=0,balance=0;
        for(const n of nodes) {
            const f=n.b.fp,mass=n.b.ghost?0:f.w*f.l*f.hp;
            loads.push({mass,x:mass*n.b.x,z:mass*n.b.z});
        }
        for(const g of groups) {
            if(g.uncertain||!g.grounded||g.members.length<2) continue;
            const base=[];
            let x=0,z=0,mass=0;
            for(const i of g.members) {
                const f=nodes[i].b.fp,v=loads[i];
                mass+=v.mass;x+=v.x;z+=v.z;
                if(f.y0!==floor) continue;
                for(const a of [f.x0,f.x0+f.w-1]) for(const b of [f.z0,f.z0+f.l-1]) base.push({x:a,z:b});
            }
            if(mass&&outside(base,{x:x/mass,z:z/mass})) {
                balance++;
                checks.push({i:g.members.find(i=>nodes[i].b.fp.y0===floor),kind:'balance'});
            }
        }
        const order=nodes.slice().sort((a,b)=>b.b.fp.y0-a.b.fp.y0);
        for(const n of order) {
            const {i,b,d,sites}=n;
            if(!sites.length||b.ghost||b.links?.length||n.possible.size||!rectangular(d)) continue;
            const weight=loads[i],below=new Set();
            for(const s of sites) {
                const load=loads[s.lower],portion=weight.mass/sites.length;
                load.mass+=portion;load.x+=portion*s.x;load.z+=portion*s.z;
                below.add(s.lower);
            }
            for(const j of below) {
                const key=bricks[j].partId+'>'+b.partId;
                pairs.set(key,(pairs.get(key)||0)+1);
            }
            assessed++;
            if(below.size>1) bridges++;
            const area=b.fp.w*b.fp.l;
            if(sites.length===1&&weight.mass>=8) {
                singles++;
                checks.push({i,kind:'single'});
            } else if(area>=3&&sites.length<area&&outside(sites,{x:weight.x/weight.mass,z:weight.z/weight.mass})) {
                offsets++;
                checks.push({i,kind:'offset'});
            }
        }
        for(const f of faults) checks.unshift({i:f.i,kind:'loose'});
        return {assessed,bridges,singles,offsets,balance,loose:faults.length,groups:groups.length,
            seams:StudForgeBond.aligned(bricks),checks,pairs};
    }
    // Unite two neighboring painted rectangles only when the entire seam
    // is shared. There is no change to occupied cells, plate heights, color,
    // openings for connectors, explicit detail parts or motion groups.
    function combine(bricks,fixed,catalog,axis) {
        const sizes=new Map();
        for(const d of Object.values(catalog)) {
            if(!rectangular(d)||d.isTile||d.width*d.length>20) continue;
            sizes.set([d.width,d.length,Math.round(d.height/.4)].join(),d.id);
        }
        const rows=new Map(),replaced=new Map();
        for(const b of bricks) {
            const f=b.fp,d=catalog[b.partId];
            if(fixed.has(b)||b.strut||b.links?.length||b.ghost||b.dx||b.dy||b.dz||b.rotX||b.rotZ||
                !rectangular(d)||d.isTile||b.geometryId||b.motionUnit) continue;
            const key=[b.color,f.y0,f.hp,...(axis==='x'?[f.z0,f.l]:[f.x0,f.w])].join('/');
            if(!rows.has(key)) rows.set(key,[]);
            rows.get(key).push(b);
        }
        const a=axis==='x'?'x0':'z0',len=axis==='x'?'w':'l';
        for(const row of rows.values()) {
            row.sort((u,v)=>u.fp[a]-v.fp[a]);
            for(let i=1;i<row.length;i++) {
                const p=row[i-1],q=row[i],f=p.fp;
                if(f[a]+f[len]!==q.fp[a]) continue;
                const fp={...f,[len]:f[len]+q.fp[len]}, {w,l,hp}=fp;
                const id=sizes.get([Math.min(w,l),Math.max(w,l),hp].join());
                if(!id) continue;
                const rotY=catalog[id].width===w?0:Math.PI/2;
                replaced.set(p,{...p,partId:id,fp,rotY,x:fp.x0+(w-1)/2,z:fp.z0+(l-1)/2});
                replaced.set(q,null);
                i++;
            }
        }
        return replaced.size?bricks.map(p=>replaced.has(p)?replaced.get(p):p).filter(Boolean):bricks;
    }
    // Move an existing seam between two same-colour painted parts to
    // cover a second supporting stud. No extra material or new details.
    function retie(bricks,fixed,catalog) {
        const {nodes}=StudForgeContacts.analyze(bricks,catalog);
        const stock=new Map(),starts=new Map(),ends=new Map(),changes=new Map();
        for(const d of Object.values(catalog)) if(rectangular(d)&&!d.isTile) {
            stock.set([d.width,d.length,Math.round(d.height/.4)].join(),d.id);
        }
        function key(b,axis,end) {
            const {x0,z0,w,l,hp,y0}=b.fp;
            return [b.color,hp,y0,axis,...(axis?[x0,w,z0+(end?l:0)]:[z0,l,x0+(end?w:0)])].join('/');
        }
        const eligible=nodes.filter(({b,d,possible,sites})=>!fixed.has(b)&&!b.strut&&
            !b.ghost&&!b.links?.length&&!b.geometryId&&!b.motionUnit&&!b.dx&&!b.dy&&!b.dz&&!b.rotX&&!b.rotZ&&
            rectangular(d)&&!d.isTile&&!possible.size&&sites.length);
        for(const n of eligible) for(const axis of [0,1]) {
            starts.set(key(n.b,axis,false),n);
            ends.set(key(n.b,axis,true),n);
        }
        function cut(p,axis,offset,len) {
            const fp={...p.fp};
            fp[axis?'z0':'x0']+=offset;
            fp[axis?'l':'w']=len;
            const {x0,z0,w,l,hp}=fp,id=stock.get([Math.min(w,l),Math.max(w,l),hp].join());
            if(!id) return null;
            return {...p,fp,partId:id,rotY:w>l?Math.PI/2:0,x:x0+(w-1)/2,z:z0+(l-1)/2};
        }
        for(const n of eligible) {
            if(changes.has(n.b)||n.sites.length>1) continue;
            for(const axis of [0,1]) for(const positive of [true,false]) {
                const other=(positive?starts:ends).get(key(n.b,axis,positive));
                if(!other||changes.has(n.b)||changes.has(other.b)||other.sites.length<3) continue;
                const [a,b]=positive?[n,other]:[other,n],dim=axis?'l':'w';
                const total=a.b.fp[dim]+b.b.fp[dim];
                const all=a.sites.concat(b.sites);
                for(let i=1;i<other.b.fp[dim];i++) {
                    const length=a.b.fp[dim]+(positive?i:-i);
                    const left=cut(a.b,axis,0,length),right=cut(a.b,axis,length,total-length);
                    if(!left||!right) continue;
                    const at=s=>axis?s.z-left.fp.z0:s.x-left.fp.x0;
                    const l=all.filter(s=>at(s)<length),r=all.filter(s=>at(s)>=length);
                    if(l.length<2||r.length<2||outside(l,left)||outside(r,right)) continue;
                    changes.set(a.b,left);
                    changes.set(b.b,right);
                    break;
                }
            }
        }
        return changes.size?bricks.map(b=>changes.get(b)||b):bricks;
    }
    const cache=new WeakMap();
    function inspect(model) {
        if(!model?.bricks?.length||model.reference||model.kind==='mosaic'||model.blueprint?.ops?.[0]?.op==='art'||
            !model.bricks.every(b=>b.fp&&!b.segment)) return null;
        if(!cache.has(model)) cache.set(model,measure(model.bricks,window.LEGO_PARTS));
        return cache.get(model);
    }
    function reinforce(bricks,details,catalog) {
        if(!bricks.length||bricks.length>2500||bricks.some(b=>!b.fp)) return;
        const fixed=new Set(details);
        let winner=bricks,before,best;
        for(const axis of ['x','z','tie']) {
            const next=axis==='tie'?retie(winner,fixed,catalog):combine(winner,fixed,catalog,axis);
            if(next===winner) continue;
            if(!before) best=before=measure(bricks,catalog);
            const m=measure(next,catalog);
            if(['groups','balance','loose','singles','offsets','seams'].some(k=>m[k]>best[k])) continue;
            if(m.singles===best.singles&&m.offsets===best.offsets&&m.seams===best.seams&&m.balance===best.balance) continue;
            winner=next;
            best=m;
        }
        if(winner===bricks) return;
        const saved=bricks.length-winner.length;
        bricks.splice(0,bricks.length,...winner);
        return {saved,seams:before.seams-best.seams,risks:before.checks.length-best.checks.length};
    }
    window.StudForgeStructure={inspect,measure,reinforce,outside};
})();
