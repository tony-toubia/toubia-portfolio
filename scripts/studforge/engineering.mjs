// Offline extraction from existing compact models. Geometry and order are independent evidence.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {publishFile} from './publish-file.mjs';
import {expandBricks} from './build-guides.mjs';
import {displayGuide,validateGuide} from '../../public/studforge/js/assembly-core.mjs';
import {connections,summarize} from '../../public/studforge/js/technic-bench.mjs';
import {contact} from './guide-order.mjs';

const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const hash=s=>createHash('sha256').update(s).digest('hex');
const inc=(obj,key,n=1)=>{obj[key]=(obj[key]||0)+n;};
const order=(a,b)=>a<b?-1:a>b?1:0;
const popular=(counts,n)=>Object.entries(counts).sort(([a,x],[b,y])=>y-x||order(a,b)).slice(0,n);
const site=(x,y,z)=>[x,y,z].map(n=>Math.round(n*100)).join(',');
const digits=/^[0-9]+[a-z]?$/;

// Only centered stock rectangular faces in the world horizontal plane. A normal
// stud on a hollow anti-stud is plausible contact, never a mechanical guarantee.
export function rectangle(data,i,names) {
    const b=data.bricks[i], [id,,,flag]=data.parts[b[0]];
    if(!digits.test(id)||flag==='segment'||flag==='minifig') return;
    const [, , , , ,xx,xy,xz,yx,yy,yz,zx,zy,zz]=b;
    if(yy!==1||xy!==0||yx!==0||yz!==0||zy!==0||
        xx*zz-xz*zx!==1||![xx,xz,zx,zz].every(Number.isInteger)||
        xx*xx+xz*xz!==1||zx*zx+zz*zz!==1) return;
    const f=contact(data,i,names);
    if(!f.kind||f.width<1||f.depth<1||f.width*f.depth>4096) return;
    return {...f,id,i};
}

function sites(f,y,fn) {
    for(let x=0;x<f.width;x++) for(let z=0;z<f.depth;z++)
        fn(site(f.x+x-(f.width-1)/2,y,f.z+z-(f.depth-1)/2),x,z);
}

export function measure(data,names,plan) {
    const bricks=expandBricks(data);
    const pieces=bricks.filter(b=>!b.segment).length;
    if(pieces!==data.pieces) throw Error('Inventory mismatch '+data.id);
    const guide=plan&&displayGuide(validateGuide(plan,data.id,bricks),bricks);
    const faces=bricks.map((_,i)=>rectangle(data,i,names)).filter(Boolean);
    const top=new Map(),contacts={},motifs={},units={},joints={},stats={
        pieces,rectangles:faces.length,studSites:0,edges:0,supported:0,bridges:0,spans:0,
        steps:guide?.steps.length||0,estimated:0,joins:0,repeatGroups:0,repeatedCopies:0,
        undersideCues:0,jointControls:0,sideFacing:0,
    };
    for(const b of bricks) {
        if(!b.segment && b.matrix[4]===0 && Math.abs(b.matrix[1])+Math.abs(b.matrix[7])===1) stats.sideFacing++;
    }
    for(const control of data.motion?.controls||[]) {
        const a=bricks[control.connectors?.base],b=bricks[control.connectors?.top];
        if(!a||!b||a===b||a.segment||b.segment) continue;
        const family=control.label?.match(/^(Pin pivot|Axle pivot|(?:Brick |Click |Plate |Finger )?Hinge|Turntable) \d+$/i)?.[1];
        if(!family||![a,b].every(p=>/^[a-z0-9]+$/i.test(p.partId))) continue;
        inc(joints,family+' '+a.partId+'>'+b.partId);
        stats.jointControls++;
    }
    for(const s of guide?.steps||[]) {
        if(s.inferred) stats.estimated++;
        if(s.flip) stats.undersideCues++;
        if(s.join) {
            stats.joins++;
            if(s.join.length>1) {
                stats.repeatGroups++;
                stats.repeatedCopies+=s.join.length-1;
            }
        }
    }
    for(const f of faces) {
        if(f.kind==='Tile') continue;
        sites(f,f.top,k=>top.set(k,top.has(k)?null:f)); // ambiguous coincident surfaces
    }
    // All contact counts are independent of the playback timeline. For each
    // upper part, preserve the arrangement of supports as a reusable example.
    for(const f of faces) {
        if(f.kind==='Baseplate') continue;
        const supports=new Map(), area=f.width*f.depth;
        const mask=Array(area).fill('.');
        sites(f,f.base,(key,x,z)=>{
            const below=top.get(key);
            if(!below) return;
            if(!supports.has(below)) supports.set(below,supports.size);
            mask[z*f.width+x]=String.fromCharCode(65+Math.min(25,supports.get(below)));
            stats.studSites++;
        });
        if(!supports.size) continue;
        stats.supported++;
        stats.edges+=supports.size;
        for(const lower of supports.keys()) inc(contacts,lower.id+'>'+f.id);
        if(supports.size>1) {
            stats.bridges++;
            // A gap in the recognized support grid is not proof of empty space.
            if(mask.includes('.')) stats.spans++;
        }
        if(area<=12 && f.kind!=='Tile') {
            const shape=f.kind+' '+Math.min(f.width,f.depth)+'x'+Math.max(f.width,f.depth);
            const canonical=f.width>=f.depth?mask:mask.map((_,i)=>mask[(i%f.depth)*f.width+Math.floor(i/f.depth)]);
            const key=shape+' '+canonical.join('');
            inc(motifs,key);
            // Categorical distribution learned from observed support arrangements.
            // Ignore vertical order, global coordinates, identity and colour.
            const k=shape+' '+(mask.includes('.')?'partial':'full');
            const u=units[k]??=[0,0,0];
            u[Math.min(3,supports.size)-1]++;
        }
    }
    return {stats,contacts,motifs,units,joints};
}

function combine(rows) {
    const totals={},pairs={},motifs={},joints={};
    for(const row of rows) {
        for(const [k,v] of Object.entries(row.stats)) inc(totals,k,v);
        for(const [k,v] of Object.entries(row.contacts)) inc(pairs,k,v);
        for(const [k,v] of Object.entries(row.joints)) inc(joints,k,v);
        for(const [k,v] of Object.entries(row.motifs)) if(/[B-Z]/.test(k.split(' ').at(-1))) inc(motifs,k,v);
    }
    return {kits:rows.length,withContacts:rows.filter(r=>r.stats.supported).length,...totals,
        topPairs:popular(pairs,5),topBridges:popular(motifs,5),topJoints:popular(joints,5)};
}

// Tiny transparent statistical baseline. Predict 1, 2 or 3+ lower parts for a
// known footprint and coverage. Keep whole subject families out of evaluation.
export function fit(rows) {
    const counts={},global=[0,0,0];
    for(const row of rows) for(const [key,d] of Object.entries(row.units)) {
        const dst=counts[key]??=[0,0,0];
        d.forEach((n,i)=>{dst[i]+=n;global[i]+=n;});
    }
    const smooth=d=>d.map(n=>+( (n+1)/(d[0]+d[1]+d[2]+3) ).toFixed(7));
    return {global:smooth(global),byShape:Object.fromEntries(Object.keys(counts).sort().filter(k=>counts[k].reduce((a,b)=>a+b)>=30).map(k=>[k,smooth(counts[k])]))};
}
// Predict common upper parts from the lower element. Keep only aggregate
// contact counts. Exclude rare conditions, origins and absolute coordinates.
export function fitPairs(rows) {
    const counts=new Map(),global={};
    for(const {contacts} of rows)for(const [pair,n] of Object.entries(contacts)){
        const [lower,upper]=pair.split('>');
        if(!digits.test(lower)||!digits.test(upper))continue;
        const record=counts.get(lower)||{};
        inc(record,upper,n);inc(global,upper,n);
        counts.set(lower,record);
    }
    const top=map=>popular(map,4).map(([id])=>id);
    const neighbors={};
    for(const [id,map] of counts){
        const n=Object.values(map).reduce((s,v)=>s+v,0);
        if(n>=35)neighbors[id]=top(map);
    }
    return {overall:top(global),neighbors};
}

function pairingTest(train,test) {
    const {overall,neighbors}=fitPairs(train);
    let total=0,base=0,learned=0,covered=0;
    for(const row of test)for(const [pair,n] of Object.entries(row.contacts)){
        const [lower,upper]=pair.split('>');
        const options=neighbors[lower];
        if(options)covered+=n;
        total+=n;
        if(overall.includes(upper))base+=n;
        if((options||overall).includes(upper))learned+=n;
    }
    return {total,covered,baselineHits:base,conditionalHits:learned};
}

function benchmark(rows) {
    const hold=new Set(['castle','train','helicopter','robot','bridge']);
    const test=rows.filter(r=>hold.has(r.subject)),train=rows.filter(r=>!hold.has(r.subject));
    const model=fit(train);
    let count=0,base=0,loss=0,correct=0,common=0;
    for(const row of test) for(const [key,d] of Object.entries(row.units)) {
        const p=model.byShape[key]||model.global;
        d.forEach((n,i)=>{
            count+=n;
            base-=n*Math.log(model.global[i]);
            loss-=n*Math.log(p[i]);
            if(p.indexOf(Math.max(...p))===i) correct+=n;
            if(model.global.indexOf(Math.max(...model.global))===i) common+=n;
        });
    }
    const avg=n=>count?+(n/count).toFixed(4):null;
    return {train:train.length,heldOut:test.length,observations:count,globalLoss:avg(base),loss:avg(loss),
        globalAccuracy:avg(common),accuracy:avg(correct),pairing:pairingTest(train,test),subjects:[...hold]};
}

export function analyseLibrary(root='public/studforge') {
    const models=read(root+'/data/omr/index.json').models;
    const names=read(root+'/data/ldraw/manifest.json').parts;
    const rows=[],seen=new Set(),studies=[];
    for(const m of models.slice().sort((a,b)=>order(a.id,b.id))) {
        if(!/^[\w-]+$/.test(m.id)||seen.has(m.id)||m.file!==m.id+'.json') throw Error('Invalid engineering source '+m.id);
        seen.add(m.id);
        const data=read(root+'/data/omr/'+m.file);
        if(data.id!==m.id||m.pieces!==data.pieces) throw Error('Stale model '+m.id);
        let plan;
        if(m.guide) {
            plan=read(root+'/data/guides/'+m.id+'.json');
            const {revision,...contents}=plan;
            if(revision!==m.guide||hash(JSON.stringify(contents)).slice(0,12)!==revision) throw Error('Stale guide '+m.id);
        }
        const result=measure(data,names,plan);
        const missing=[...new Set([...(m.missing||[]),...(data.source?.missing||[])])];
        const eligible=['CC BY 2.0','CC BY 4.0'].includes(m.licence)&&!!m.authors?.length&&!!m.url&&!missing.includes('Parts');
        const study=connections(expandBricks(data));
        if(eligible)studies.push({id:m.id,study});
        // The legacy importer used "character" as a catch-all (including cranes).
        const subject=m.subject==='character'&&!/BrickHeadz/i.test(m.theme)?'other':m.subject;
        rows.push({id:m.id,subject:subject||'other',guide:m.guide||null,missing,eligible,...result});
    }
    const eligible=rows.filter(r=>r.eligible);
    const subjects=Object.fromEntries([...Map.groupBy(eligible,r=>r.subject)].sort(([a],[b])=>order(a,b)).map(([k,v])=>[k,combine(v)]));
    const audit={version:1,source:'public/studforge/data/omr/index.json',totals:combine(rows),benchmark:benchmark(eligible),
        kits:rows.map(({id,subject,eligible,guide,missing,stats,contacts,motifs,joints})=>({
            id,subject,eligible,guide,missing,...stats,topPairs:popular(contacts,3),topJoints:popular(joints,3),
            topBridges:popular(Object.fromEntries(Object.entries(motifs).filter(([k])=>/[B-Z]/.test(k.split(' ').at(-1)))),3),
        }))};
    const profile={version:1,source:'LDraw OMR community reconstructions. Credits and licences in data/omr/index.json.',
        totals:combine(eligible),subjects,support:fit(eligible),pairing:fitPairs(eligible)};
    const technic={version:1,source:profile.source,kits:studies.length,
        shafts:studies.reduce((s,k)=>s+k.study.rods.length,0),
        groups:summarize(studies)};
    return {audit,profile,technic};
}

export async function buildEngineering(check=false) {
    const {audit,profile,technic}=analyseLibrary();
    for(const [file,content] of [['docs/studforge-engineering.json',audit],['public/studforge/data/engineering.json',profile],
        ['public/studforge/data/technic.json',technic]]) {
        const text=JSON.stringify(content,null,2)+'\n';
        if(check) {
            if(fs.readFileSync(file,'utf8').replaceAll('\r\n','\n')!==text) throw Error('Outdated '+file+'. Run npm run studforge:engineering');
        } else await publishFile(file,text);
    }
    console.log({all:audit.totals,eligible:profile.totals.kits,benchmark:audit.benchmark});
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
    await buildEngineering(process.argv.includes('--check'));
