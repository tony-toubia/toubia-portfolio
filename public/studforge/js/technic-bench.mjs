// Verified straight shafts and receiver centres in StudForge's baked LDraw
// frames. Lengths are in studs. The shaft is always local X. A receiver's
// axis is independent. Unknown parts never acquire holes from their bounds.
const axles={32062:2,4519:3,3705:4,32073:5,3706:6,44294:7,3707:8,60485:9,3737:10,23948:11,3708:12,50450:32};
const pins={2780:2,4459:2,3673:2,6558:3,32556:3,'32556a':3};
const split={3749:0,43093:0,11214:.5,18651:-.5};
const stopped={24316:3,87083:4,15462:5,55013:8};
const bricks={6541:1,3700:2,3701:4,3894:6,3702:8,2730:10,3895:12,32018:14,3703:16};
const beams={18654:1,43857:2,32523:3,32316:5,32524:7,40490:9,32525:11,41239:13,32278:15};
const thin={32449:4,11478:5,32017:5,32063:6,32065:7};
const keyedEnds=new Set(['32449','11478']);
const bushes={3713:1,'32123a':.5,'32123b':.5,'4265a':.5,'4265b':.5};
const has=(obj,k)=>Object.hasOwn(obj,k);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const diff=(a,b)=>a.map((v,i)=>v-b[i]);
const offset=(p,d,l)=>p.map((v,i)=>v+d[i]*l);
const at=(b,i)=>[b.matrix[i],b.matrix[i+3],b.matrix[i+6]];
const distance=(a,b)=>Math.hypot(...diff(a,b));
const tenth=n=>Math.round(n*10)/10;
export function shaftSpec(id) {
    const rod=(kind,l,lo=-l/2,hi=l/2)=>({kind,l,bands:[[lo,hi,kind]]});
    if(has(axles,id)) return rod('axle',axles[id]);
    if(has(pins,id)) return rod('pin',pins[id]);
    if(has(stopped,id)) return rod('axle',stopped[id],-stopped[id]/2,stopped[id]/2-.1);
    if(id==='6587') return rod('axle',3);
    if(id==='32054') return rod('pin',3,-.5,1.5); // the first stud is the stop bush
    if(has(split,id)) {
        const l=split[id]===0?2:3;
        return {kind:'hybrid',l,bands:[[-l/2,split[id],'pin'],[split[id],l/2,'axle']]};
    }
}

function ports(id,add) {
    if(has(bricks,id)) {
        const l=bricks[id];
        for(let i=0;i<Math.max(1,l-1);i++) add(l===1?0:i+1-l/2,-.5,0,2);
    } else if(id==='32000') {
        for(const x of [-.5,.5]) add(x,-.5,0,2);
    } else if(['32064a','32064b'].includes(id)) add(0,-.5,0,2,'key');
    else if(has(beams,id)||has(thin,id)) {
        const l=beams[id]||thin[id];
        for(let j=0;j<l;j++) add(0,0,j-(l-1)/2,1,
            keyedEnds.has(id)&&(j===0||j===l-1)?'key':'round',has(thin,id)?.5:1);
    } else if(id==='6632'||id==='41677') {
        for(let i=0;i<(id==='6632'?3:2);i++) add(0,0,-i,1,i===1&&id==='6632'?'round':'key',.5);
    } else if(id==='32140'||id==='32526') {
        const long=id==='32140'?4:5;
        for(let i=0;i<long;i++) add(0,0,-i,1,!i&&long===4?'key':'round');
        for(let i=1;i<=long-3;i++) add(i,0,1-long,1);
    } else if(has(bushes,id)) add(0,0,0,2,'bush',bushes[id]);
    else if(['59443','6538a'].includes(id)) add(0,0,0,2,'joiner',2);
    else if(['3647','4019'].includes(id)) add(0,0,0,2,'gear');
}
function rigid(b) {
    if(!b.matrix||b.matrix.length!==9||![b.x,b.y,b.z,...b.matrix].every(Number.isFinite)) return false;
    const axes=[0,1,2].map(i=>at(b,i));
    return axes.every((a,i)=>Math.abs(dot(a,a)-1)<.002&&Math.abs(dot(a,axes[(i+1)%3]))<.002);
}
const addCount=(map,k)=>map.set(k,(map.get(k)||0)+1);
const roles={
    pair:'Spaced fasteners',splice:'Inline axle pair',drive:'Cross hole and round bearing',
    lock:'Cross holes',span:'Round bearings',hybrid:'Pin and axle ends',pin:'Round pin joint',
};
export const roleName=key=>roles[key]||'Unresolved';
function role(r) {
    if(r.paired) return 'pair';
    if(r.splice) return 'splice';
    if(r.kind==='hybrid') return 'hybrid';
    if(r.kind==='pin') return 'pin';
    const bearing=r.hits.some(h=>h.type==='round');
    const key=r.hits.some(h=>['key','gear','joiner'].includes(h.type));
    return bearing?(key?'drive':'span'):'lock';
}
// Match lines as well as distances. Separate centres that merely line up
// from receivers that overlap the correct end of the actual connector.
export function connections(parts) {
    const rods=[],holes=[],pairs=new Map(),joiners=new Map(),splices=[],braces=[];
    let unknown=0;
    for(const [i,b] of parts.entries()) {
        const id=String(b.partId),s=shaftSpec(id);
        if(b.segment)continue;
        if(!rigid(b)) {if(s)unknown++;continue;}
        const origin=[b.x,b.y,b.z];
        if(s)rods.push({i,id,...s,origin,axis:at(b,0),hits:[],concerns:[]});
        else if(/^Technic (Axle |Pin )/.test(b.partName||'')&&!/Joiner|Connector/.test(b.partName))unknown++;
        ports(id,(x,y,z,axis,type='round',width=1)=>{
            const p=[x,y,z].reduce((v,k,j)=>offset(v,at(b,j),k),origin);
            holes.push({i,p,axis:at(b,axis),type,width});
        });
    }
    for(const r of rods) {
        const seen=new Set();
        for(const h of holes) {
            if(h.i===r.i||seen.has(h.i)||Math.abs(dot(h.axis,r.axis))<.999)continue;
            const t=dot(diff(h.p,r.origin),r.axis);
            if(Math.abs(t)>r.l/2+h.width/2||distance(h.p,offset(r.origin,r.axis,t))>.035)continue;
            const half=h.width/2,need=h.type==='joiner'?1:h.width;
            const bands=r.bands.map(([lo,hi,side])=>({side,lo:Math.max(lo,t-half),hi:Math.min(hi,t+half)}))
                .filter(a=>a.hi-a.lo>.1).sort((a,b)=>(b.hi-b.lo)-(a.hi-a.lo));
            if(!bands.length)continue;
            const {side,lo,hi}=bands[0];
            const conflict=side==='pin'&&h.type!=='round';
            const hit={i:h.i,side,type:h.type,t,lo,hi};
            if(conflict||hi-lo<need-.13||bands.length>1||h.type==='joiner'&&hi-lo>1.08) {
                r.concerns.push({...hit,reason:conflict?'socket':'reach'});
                continue;
            }
            seen.add(h.i);
            r.hits.push(hit);
            if(h.type==='joiner') {
                if(!joiners.has(h.i))joiners.set(h.i,[]);
                joiners.get(h.i).push({r,hit,side:Math.sign(dot(diff(r.origin,h.p),h.axis))});
            }
        }
        r.hits.sort((a,b)=>a.t-b.t);
        if(r.hits.length)r.reach=tenth(Math.max(...r.hits.map(h=>h.hi))-Math.min(...r.hits.map(h=>h.lo)));
        if(r.concerns.length)continue;
        const receivers=r.hits.filter(h=>h.type==='key'||h.type==='round');
        for(let a=0;a<receivers.length;a++)for(let b=a+1;b<receivers.length;b++){
            const key=[receivers[a].i,receivers[b].i].sort((x,y)=>x-y).join(',');
            if(!pairs.has(key))pairs.set(key,[]);
            pairs.get(key).push(r);
        }
    }
    for(const [i,ends] of joiners) {
        if(ends.length!==2||ends.some(e=>e.r.concerns.length)||ends[0].side*ends[1].side!==-1)continue;
        const [a,b]=ends;
        if(Math.abs(dot(a.r.axis,b.r.axis))<.999)continue;
        a.r.splice=b.r.splice=true;
        splices.push({i,members:[a.r.i,b.r.i],lengths:[a.r.l,b.r.l].sort((x,y)=>x-y)});
    }
    for(const [key,candidates] of pairs){
        const kept=[];
        for(const r of candidates) {
            if(kept.length&&Math.abs(dot(kept[0].axis,r.axis))<.999)continue;
            if(kept.some(k=>distance(offset(k.origin,k.axis,dot(diff(r.origin,k.origin),k.axis)),r.origin)<.5))continue;
            kept.push(r);
        }
        if(kept.length<2)continue;
        for(const r of kept)r.paired=true;
        braces.push({members:kept.map(r=>r.i),parts:key.split(',').map(Number)});
    }
    for(const r of rods) {
        const seats=r.hits.filter(h=>h.type!=='bush');
        if(r.concerns.length||(!r.splice&&seats.length<2))continue;
        if(r.kind==='hybrid'&&new Set(r.hits.map(h=>h.side)).size!==2)continue;
        r.role=role(r);
    }
    return {rods,unknown,holes:holes.length,braces,splices};
}

// Each shaft contributes to one scenario only. Splices and repeated fasteners
// also get their own assembly-level distributions. Do not extrapolate loads.
export function summarize(samples) {
    const data=new Map();
    function record(id,name,v) {
        let d=data.get(name);
        if(!d) data.set(name,d={kits:new Set(),hist:new Map(),n:0});
        d.kits.add(id);d.n++;addCount(d.hist,v);
    }
    for(const {id,study} of samples) {
        for(const r of study.rods) if(r.role) {
            record(id,r.kind+'/'+r.role,r.l);
            record(id,r.kind+'/'+r.role+'/'+r.hits.length,r.l);
        }
        for(const s of study.splices) {
            record(id,'splice',s.lengths.join(' + '));
            if(s.members.every(i=>study.rods.some(r=>r.i===i&&has(axles,r.id))))
                record(id,'plainSplice',s.lengths.join(' + '));
        }
        for(const b of study.braces)record(id,'brace',b.members.length);
    }
    return Object.fromEntries([...data].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([key,d])=>
        [key,{kits:d.kits.size,n:d.n,counts:[...d.hist].sort(([a,u],[b,v])=>v-u||(a<b?-1:a>b?1:0))}]));
}
export function comparison(profile,r) {
    if(!r.role)return;
    const key=r.kind+'/'+r.role;
    for(const name of [key+'/'+r.hits.length,key]){
        const row=profile?.groups?.[name];
        if(row?.kits>=3&&row.n>=10)return {...row,exact:name!==key};
    }
}
// A length estimate for a plain straight axle, with no stop or protruding end.
// The caller supplies measured gaps and retainers, never a guessed force.
export function axleFit({stack,gap,bushes}) {
    if(![stack,gap,bushes].every(x=>Number.isFinite(x)&&x>=0&&x<=64)||stack===0||!Number.isInteger(bushes))return null;
    const required=stack+gap+bushes*.5;
    const lengths=Object.values(axles).sort((a,b)=>a-b);
    const size=lengths.find(l=>l>=required-1e-6);
    return {required,size,spare:size===undefined?undefined:size-required};
}

// A 2L inline coupler seats one stud of each plain shaft. With no gap
// inside it, the available length outside is a+b-2. Check both sides
// individually since a joiner cannot pass through a bearing or gear.
export function joinedFit(left,right,profile) {
    if(![left,right].every(n=>Number.isFinite(n)&&n>0&&n<=31))return [];
    const observed=new Map(profile?.groups?.plainSplice?.counts||[]);
    const results=[];
    for(const a of Object.values(axles))for(const b of Object.values(axles)) {
        if(a-1<left||b-1<right)continue;
        const count=observed.get([Math.min(a,b),Math.max(a,b)].join(' + '))||0;
        results.push({a,b,count,spare:a+b-2-left-right});
    }
    return results.sort((a,b)=>a.spare-b.spare||b.count-a.count||a.a-b.a);
}
