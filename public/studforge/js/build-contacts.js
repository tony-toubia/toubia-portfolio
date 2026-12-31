// Evaluate generated placements in the stud grid. Horizontal neighbors do
// not connect. Keep unknown contact types separate from known smooth faces.
(() => {
    const cell=(x,y,z)=>x+','+y+','+z;
    const plain=d=>/^(Brick|Plate|Tile) \d+ x \d+$/.test(d?.name);
    const standard=d=>plain(d)||d?.isTile&&d.isRound&&d.width===1;
    const shifted=b=>!!(b.dx||b.dy||b.dz||b.rotX||b.rotZ||Math.abs(Math.sin(2*(b.rotY||0)))>1e-6);
    function topFace(b,d,x,z) {
        if(!d||shifted(b)) return 'unknown';
        if(d.isTile&&!d.isClip) return 'tile';
        if(d.isSlope) {
            const a=b.rotY||0, f=b.fp;
            // The high end is -Z in local coordinates. Rotate the footprint
            // back into the part frame so all four orientations use one rule.
            const u=x-f.x0-(f.w-1)/2, v=z-f.z0-(f.l-1)/2;
            const row=Math.round(u*Math.sin(a)+v*Math.cos(a)+(d.length-1)/2);
            return row<d.slopeStuds?'stud':'slope';
        }
        if(plain(d)||d.isWindow||d.isDoorFrame||d.isAxlePlate||d.pinHoles||
            d.isRound&&d.width===1&&d.hasStuds) return 'stud';
        return 'unknown';
    }
    function analyze(bricks,catalog) {
        const occupied=new Map(),nodes=bricks.map((b,i)=>({
            i,b,d:catalog[b.partId],below:new Set(),above:new Set(),links:new Set(),
            edges:new Set(),smooth:new Map(),possible:new Set(),extras:[],studs:0,sites:[],
        }));
        let floor=Infinity;
        const connect=(a,b)=>{
            a.edges.add(b.i);
            b.edges.add(a.i);
        };
        function visit(f,fn) {
            for(let x=f.x0;x<f.x0+f.w;x++) for(let z=f.z0;z<f.z0+f.l;z++) fn(x,z);
        }
        for(const {i,b} of nodes) {
            const f=b.fp;
            if(!f||b.ghost) continue;
            floor=Math.min(floor,f.y0);
            visit(f,(x,z)=>{
                for(let y=f.y0;y<f.y0+f.hp;y++) occupied.set(cell(x,y,z),i);
            });
        }
        for(const node of nodes) {
            const {i,b}=node, f=b.fp;
            if(!f) continue;
            for(const link of b.links||[]) {
                const target=nodes[occupied.get(cell(...link))];
                if(!target||target===node) {node.unresolved=true;continue;}
                node.links.add(target.i);
                connect(node,target);
            }
            if(b.ghost) {
                // Only the shaft touches the bearing holes. The crank,
                // gear and bushes are attached to that shaft, including
                // when the guide has reordered the body's occurrences.
                if(b.onDriveShaft){
                    const shaft=nodes.find(p=>p.b.driveShaft===b.onDriveShaft&&p.b.ghost);
                    if(!shaft||shaft===node){node.unresolved=true;continue;}
                    node.host=shaft.i;
                    node.links.add(shaft.i);
                    shaft.extras.push(i);
                    connect(node,shaft);
                    // The cylinder sleeves and crank center each bridge
                    // two supports. Keep one owner for inventory and steps.
                    if(b.secondHost){
                        const other=nodes.find(p=>p.b.driveShaft===b.secondHost&&p.b.ghost);
                        if(!other||other===shaft||other===node){node.unresolved=true;continue;}
                        node.links.add(other.i);
                        connect(node,other);
                    }
                    continue;
                }
                // Tires and panes share the host footprint. Keep the pair
                // together even when the insert has no explicit link.
                const host=nodes[node.links.values().next().value??occupied.get(cell(f.x0,f.y0,f.z0))];
                if(host) {
                    node.host=host.i;
                    host.extras.push(i);
                    connect(node,host);
                } else node.unresolved=true;
                continue;
            }
            visit(f,(x,z)=>{
                const lower=nodes[occupied.get(cell(x,f.y0-1,z))];
                if(!lower||lower===node) return;
                node.below.add(lower.i);
                lower.above.add(i);
                // Rolling contact with a road or railway track is not a stud.
                if(node.d?.isWheel||lower.d?.isWheel) return;
                const face=topFace(lower.b,lower.d,x,z);
                if(face==='tile'||face==='slope') {
                    node.smooth.set(lower.i,face);
                    return;
                }
                if(face==='unknown'||shifted(b)||!(plain(node.d)||node.d?.isSlope||node.d?.isTile||
                    node.d?.isWindow||node.d?.isDoorFrame||node.d?.isAxlePlate||
                    node.d?.isRound&&node.d.width===1)) {
                    lower.possible.add(i);
                    node.possible.add(lower.i);
                } else {
                    node.studs++;
                    node.sites.push({x,z,lower:lower.i});
                }
                connect(node,lower);
            });
        }
        const groups=[],seen=new Set(),faults=[];
        for(const n of nodes) {
            if(seen.has(n.i)) continue;
            const members=[n.i];
            seen.add(n.i);
            let grounded=false,uncertain=false;
            for(const i of members) {
                const p=nodes[i];
                if(!p.b.ghost && p.b.fp?.y0===floor) grounded=true;
                if(!standard(p.d)||shifted(p.b)||p.b.links?.length||!p.b.fp||p.b.ghost) uncertain=true;
                for(const j of p.edges) if(!seen.has(j)) {
                    members.push(j);seen.add(j);
                }
            }
            groups.push({members,grounded,uncertain});
            if(grounded||uncertain) continue;
            // A whole stack can sit on a smooth tile. Checking the first
            // part alone would mistake the weight above for a connection.
            const base=members.map(i=>nodes[i]).find(p=>p.smooth.size);
            if(base) {
                const [support,kind]=base.smooth.entries().next().value;
                faults.push({i:base.i,support,kind,size:members.length});
            }
        }
        return {nodes,groups,faults,floor};
    }
    function problem(bricks,catalog) {
        if(!bricks.length||bricks.some(b=>!b.fp)) return '';
        const issue=analyze(bricks,catalog).faults[0];
        if(!issue) return '';
        const p=bricks[issue.i],f=p.fp;
        const location='Part '+p.partId+' at x='+f.x0+', z='+f.z0+', y='+f.y0;
        return issue.kind==='tile'?location+' rests on smooth tile alone. Replace the tile beneath it with a studded plate or move the attachment.':
            location+' misses the studs on the slope below. Move it onto the raised studs or use a flat studded support.';
    }
    // Substitute a like-sized studded support only for a disconnected
    // group. Preserve the footprint, color and height of the support.
    function repair(bricks,catalog) {
        if(!bricks.length||!bricks.every(b=>b.fp)) return [];
        const {nodes,faults}=analyze(bricks,catalog);
        const fixes=[];
        for(const i of new Set(faults.map(f=>f.support))) {
            const n=nodes[i],p=n.b,f=p.fp;
            if(shifted(p)||p.links?.length||n.extras.length||p.ghost||p.geometryId) continue;
            const id=({3070:'3024',3069:'3023',2431:'3710',6636:'3666',3068:'3022',
                87079:'3020',98138:'4073',54200:'3024'})[p.partId];
            const def=catalog[id],turn=Math.abs(Math.sin(p.rotY||0))>.5;
            if(!id||!def||f.w!==(turn?def.length:def.width)||f.l!==(turn?def.width:def.length)) continue;
            if(f.hp!==(p.partId==='54200'?2:1)) continue;
            fixes.push({from:p.partId,to:id,count:f.hp,x:f.x0,y:f.y0,z:f.z0});
            bricks[i]={...p,partId:id,fp:{...f,hp:1}};
            if(f.hp===2) bricks.push({...bricks[i],y:(f.y0+1)*.4,layer:f.y0+1,fp:{...f,hp:1,y0:f.y0+1}});
        }
        return fixes;
    }
    window.StudForgeContacts={analyze,problem,topFace,repair};
})();
