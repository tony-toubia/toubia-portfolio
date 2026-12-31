import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {buildEngineering,measure,rectangle,fit,fitPairs} from './engineering.mjs';
import {expandBricks} from './build-guides.mjs';
import {displayGuide} from '../../public/studforge/js/assembly-core.mjs';
import {references,manualMatch} from '../../public/studforge/js/manual-links.mjs';
import {booklet} from './manual-restore.mjs';
import {audit,coverage} from '../../public/studforge/js/design-audit.mjs';
import {designKey,cleanNotes} from '../../public/studforge/js/build-notes.mjs';

const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const kit=id=>read('public/studforge/data/omr/'+id+'.json');
test('physical build notes follow exact placements and discard unexpected content',()=>{
    const model={bricks:[{partId:'3001',color:'BLUE',x:0,y:1,z:2,layer:1}]};
    const key=designKey(model);
    assert.equal(key,designKey({...model,prompt:'private'}));
    model.bricks[0].x++;
    assert.notEqual(key,designKey(model));
    const note={step:1,outcome:'blocked'};
    assert.deepEqual(cleanNotes([{...note,prompt:'private'},note,{step:3,outcome:'built'},
        {step:2,outcome:'__proto__'},{step:0,outcome:'loose'}],2),[note]);
    assert.deepEqual(cleanNotes(null,5),[]);
});
const context={};context.window=context;vm.createContext(context);
for(const file of ['parts-catalog','bond','forge-grid'])
    vm.runInContext(fs.readFileSync('public/studforge/js/'+file+'.js','utf8'),context);
const {ForgeGrid,StudForgeBond,LEGO_PARTS}=context;
const brick=(part,x,y,m=[1,0,0,0,1,0,0,0,1])=>[part,0,x,y,0,...m,0,0];
const fixture=()=>({id:'demo',parts:[['3004',null,'Brick 1 x 2'],['3710',null,'Plate 1 x 4'],
    ['3069b',null,'Tile 1 x 2 with Groove'],['hose',null,'Plate 1 x 4','segment']],
    bricks:[brick(0,-1,1.2),brick(0,1,1.2),brick(1,0,1.6),brick(3,0,1.6)],pieces:3,colors:['RED']});

test('one upper plate ties two correctly aligned supports, decorative geometry and smooth tops never add studs',()=>{
    const m=fixture(),r=measure(m,{});
    assert.equal(r.stats.bridges,1);
    assert.equal(r.stats.studSites,4);
    assert.equal(r.stats.joins,0);
    assert.equal(r.stats.pieces,3);
    assert.deepEqual(r.motifs,{'Plate 1x4 AABB':1});
    assert.deepEqual(r.contacts,{'3004>3710':2});
    m.bricks.reverse();
    assert.deepEqual(measure(m,{}).stats,r.stats);
    m.bricks[2][0]=2;
    const t=measure(m,{});
    assert.equal(t.stats.studSites,2);
    assert.equal(t.stats.bridges,0);
    m.bricks[1][2]=.5;
    assert.equal(measure(m,{}).stats.studSites,0);
    m.pieces++;
    assert.throws(()=>measure(m,{}),/Inventory/);
});

test('reject tilted, mirrored, sheared and scaled footprints, accept quarter turns',()=>{
    const m=fixture();
    for(const mat of [[1,0,0,0,-1,0,0,0,-1],[-1,0,0,0,1,0,0,0,1],[1,0,1,0,1,0,0,0,1],[2,0,0,0,1,0,0,0,1]]) {
        m.bricks[0]=brick(0,0,1.2,mat);
        assert.equal(rectangle(m,0,{}),undefined);
    }
    m.bricks[0]=brick(0,0,1.2,[0,0,-1,0,1,0,1,0,0]);
    assert.equal(rectangle(m,0,{}).width,1);
    assert.equal(rectangle(m,0,{}).depth,2);
});

test('all current imports regenerate the checked-in profiles, with a separate missing-parts filter',async()=>{
    await buildEngineering(true);
    const report=read('docs/studforge-engineering.json'),models=read('public/studforge/data/omr/index.json').models;
    const profile=read('public/studforge/data/engineering.json');
    assert.equal(report.totals.kits,models.length);
    assert.equal(report.totals.pieces,models.reduce((s,m)=>s+m.pieces,0));
    assert.equal(profile.totals.kits,report.kits.filter(r=>r.eligible).length);
    assert.ok(!report.kits.some(r=>r.eligible&&r.missing.includes('Parts')));
    assert.equal(report.benchmark.train+report.benchmark.heldOut,profile.totals.kits);
    assert.ok(report.benchmark.observations>0);
    assert.deepEqual(fit([{units:{rare:[1,1,0]}}]).byShape,{});
    for(const probs of Object.values(profile.support.byShape))
        assert.ok(Math.abs(probs.reduce((a,b)=>a+b)-1)<.00001);
});

test('reference books have local-only pages independent of live kit guides',()=>{
    const books=read('docs/studforge-reference-books.json');
    assert.ok(['mosaic','relief','frame','mounts'].every(t=>books.some(b=>b.topic===t)));
    const athletes=books.find(b=>b.id===43015);
    assert.equal(athletes.topic,'athlete');
    assert.deepEqual(athletes.files.map(f=>[f.pose,f.pages]),[['upright',148],['running',148]]);
    assert.equal(new Set(athletes.files.map(f=>f.sha256)).size,2);
    for(const {id,files} of books)for(const file of files){
        assert.match(booklet(id,file,true).pathname,/\/\.cache\/reference-books\//);
        assert.ok(file.examples.length&&file.examples.every(e=>Number.isInteger(e.page)&&e.page>=1&&e.page<=file.pages&&e.note));
        assert.throws(()=>booklet(id,{...file,bytes:350_000_001},true));
        assert.throws(()=>booklet(id,{...file,bytes:300_000_001}));
        assert.throws(()=>booklet(id,{...file,url:'https://example.org/pdf/'+id+'/1.pdf'},true));
    }
});

test('manual references require a matching guide revision and a recorded LEGO edition',()=>{
    const books=read('docs/studforge-manuals.json');
    const models=read('public/studforge/data/omr/index.json').models;
    assert.equal(new Set(books.map(b=>b.id)).size,books.length);
    assert.ok(books.length>=10);
    for(const {id,files} of books) for(const file of files) {
        assert.ok(booklet(id,file).pathname.endsWith('/'+id+'-'+file.url.split('/').at(-1)));
        assert.throws(()=>booklet(id+1,file));
        assert.throws(()=>booklet(id,{...file,url:'https://example.org/pdf/'+id+'/1.pdf'}));
        assert.ok(file.url.startsWith('https://assets.prod.dbix.i.lego.com/pdf/'+id+'/'));
        assert.match(file.sha256,/^[0-9a-f]{64}$/);
        assert.ok(file.candidatePages>0&&file.candidatePages<=file.pages);
    }
    for(const [id,[revision,file,rows]] of Object.entries(references)) {
        const edition=books.find(b=>b.id===parseInt(id)).files.find(f=>f.url.endsWith('/'+file+'.pdf'));
        assert.ok(edition);
        const current=models.find(model=>model.id===id)?.guide;
        if(revision!==current) {
            assert.equal(manualMatch({id,revision:current,original:[rows[0][0]]},0),undefined);
            continue;
        }
        const plan=displayGuide(read('public/studforge/data/guides/'+id+'.json'),expandBricks(kit(id)));
        assert.equal(plan.revision,current);
        for(const [start,page,numbers] of rows) for(const [j,n] of numbers.entries()) {
            assert.ok(edition&&page<=edition.pages);
            const i=plan.original.indexOf(start+j);
            assert.ok(i>=0);
            const found=manualMatch(plan,i);
            assert.equal(found.number,n);
            assert.equal(found.url,edition.url+'#page='+page);
            assert.equal(manualMatch({...plan,revision:'different'},i),undefined);
        }
    }
    assert.equal(manualMatch({id:'10251-1',original:[0]},0),undefined);
});

test('straight wall re-bonding preserves every voxel and removes the straight joint in both orientations',()=>{
    for(const alongX of [false,true]) {
        const g=new ForgeGrid();
        g.box(0,alongX?15:0,0,alongX?0:15,0,5,'RED');
        const old=g.tile(),next=g.tile(true);
        const cuts=parts=>Array.from(parts.filter(p=>p.fp.y0===3),p=>alongX?p.fp.x0:p.fp.z0).sort((a,b)=>a-b);
        assert.deepEqual(cuts(old),[0,8]);
        assert.ok(!cuts(next).includes(8));
        assert.ok(next.length<=old.length+1);
        const voxels=parts=>{
            const ids=[];
            for(const p of parts) {
                const f=p.fp,d=LEGO_PARTS[p.partId];
                assert.equal(f.w,p.rotY?d.length:d.width);
                assert.equal(f.l,p.rotY?d.width:d.length);
                for(let x=f.x0;x<f.x0+f.w;x++) for(let z=f.z0;z<f.z0+f.l;z++) for(let y=f.y0;y<f.y0+f.hp;y++)
                    ids.push([x,y,z,p.color].join(','));
            }
            return ids.sort();
        };
        assert.deepEqual(voxels(next),voxels(old));
        assert.deepEqual(g.tile(),old);
    }
});

test('tile-only support fails and studded, suspended or explicitly connected assemblies pass',()=>{
    const g=new ForgeGrid();
    g.part('3069','RED',0,0,0);
    g.part('3004','WHITE',0,0,1);
    const check=()=>StudForgeBond.unfastened(g.tile(),LEGO_PARTS);
    assert.match(check(),/3004.*smooth tile/);
    g.parts[1].links=[[0,0,0]];
    assert.equal(check(),'');
    g.parts[1].links=null;
    g.part('3023','WHITE',0,0,4);
    assert.equal(check(),'');
    g.parts.pop();
    g.parts[0].partId='3023';
    assert.equal(check(),'');
});

test('both AI stages use measured analogies, with bounded fallback and no manual content',()=>{
    const script="import {blueprintUserMessage,buildingNotes} from './src/lib/studforge/omr-examples.ts';"+
      "console.log(JSON.stringify([blueprintUserMessage('O2 arena',0,null,null),buildingNotes('castle','castle'),buildingNotes('mosaic','house'),buildingNotes('quiet','__proto__')]))";
    const [venue,castle,art,other]=JSON.parse(execFileSync(process.execPath,
        ['--experimental-strip-types','--no-warnings','--input-type=module','-e',script],{encoding:'utf8'}));
    assert.match(venue,/architectural analogy.*hollow/);
    assert.match(castle,/community castle models.*Stagger/);
    assert.equal(art,'');
    assert.match(other,/mixed/);
    assert.doesNotMatch(other,/__proto__|\.pdf/);
});


test('conditional part choices come only from sufficiently common measured contacts',()=>{
    const p=fitPairs([{contacts:{'3023>3004':24,'3023>3024':11,'3005>3001':25,'bad>3001':980}}]);
    assert.deepEqual(p.neighbors,{'3023':['3004','3024']});
    assert.deepEqual(p.overall,['3001','3004','3024']);
    const profile=read('public/studforge/data/engineering.json');
    const metrics=read('docs/studforge-engineering.json').benchmark.pairing;
    assert.ok(metrics.covered<=metrics.total&&metrics.covered>0);
    assert.ok(Object.values(profile.pairing.neighbors).every(v=>v.length<=4));
});

test('build review checks occurrences, discloses unknowns and cannot certify a product',()=>{
    const bricks=[{partId:'3001'},{partId:'3001'}],model={bricks,prompt:'private',concept:{sections:[{budget:4}]}};
    const guide={bricks:bricks.slice().reverse(),plan:{modules:[{}],steps:[{at:0,add:[0]},{at:0,add:[1]}]}};
    assert.equal(coverage(bricks,guide),true);
    const bench={checks:[],risks:[],issues:[],unsupported:0,steps:{complete:1,total:2}};
    const stock={count:2,unknown:1,estimate:0.12,rows:[{part:'3001',color:'X',qty:1,owner:'private'}]};
    const report=audit(model,bench,stock,guide,{built:1,problems:1});
    assert.equal(report.budget,4);
    assert.equal(report.verified,1);
    assert.equal(report.status,'Prototype');
    assert.equal(report.concerns.length,3);
    assert.doesNotMatch(JSON.stringify(report),/private/);
    guide.plan.steps[1].add=[0];
    assert.equal(coverage(bricks,guide),false);
    assert.equal(audit(model,bench,null,null,{problems:0}).verified,null);
});
