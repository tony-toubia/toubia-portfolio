import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash, randomUUID } from 'node:crypto';
import vm from 'node:vm';
import { callsPerDesign, freeDaily, spendPass, startPass } from '../../src/lib/studforge/allowance.mjs';
import { saveLead } from '../../src/lib/studforge/leads.mjs';
import { publicBoard, publicPost } from '../../src/lib/studforge/public-market.mjs';
import { d1Request } from '../../src/lib/studforge/market-d1.mjs';
import { coverNeeds, fillBounties, gapLine, readBoard } from '../../public/studforge/js/public-board.mjs';
import { advise } from '../../public/studforge/js/scan-camera.mjs';
import { inventoryCatalog, blank, addPartial, addLot } from '../../public/studforge/js/collection-core.mjs';

const read = path => readFileSync(new URL('../../'+path,import.meta.url));
const load = name => JSON.parse(gunzipSync(read('public/studforge/data/collection/'+name+'.json.gz')));
const origin = 'https://preview.example.org';
const key = 'fixture signing key';

function site(t,...files) {
    const db = new DatabaseSync(':memory:');
    t.after(()=>db.close());
    for (const name of files) db.exec(read('db/studforge/d1/'+name+'.sql').toString());
    // D1's HTTP API binds text, so the tests do too.
    return {db,q:async(sql,...params)=>db.prepare(sql).all(...params.map(String))};
}

test('homepage kits use published cards and real kit facts',()=>{
    const source=read('src/app/studforge/kits.ts').toString(), window={};
    vm.runInNewContext(read('public/studforge/js/asset-release.js').toString(),{window});
    const rows=[...source.matchAll(/id: '([^']+)', name: '[^']+', pieces: (\d+), steps: (\d+), card: '([a-f0-9]{64})'/g)];
    assert.equal(rows.length,6);
    for (const [,id,,,card] of rows) assert.equal(window.StudForgeRelease.cards[id],card,id);
    assert.ok(source.includes(window.StudForgeRelease.origin));
});

test('free designs are off unless a sane daily number is set',()=>{
    for (const value of [undefined,'','0','-1','1.5','lots','1001']) assert.equal(freeDaily({STUDFORGE_AI_FREE_DAILY:value}),0,String(value));
    assert.equal(freeDaily({STUDFORGE_AI_FREE_DAILY:'25'}),25);
});

test('a visitor gets one free design and the day has a hard cap',async t=>{
    const {db,q}=site(t,'0017_site');
    const start = network => startPass(q,{network,daily:2,key});
    assert.ok((await start('a')).pass);
    assert.deepEqual(await start('a'),{reason:'used'});
    assert.ok((await start('b')).pass);
    assert.deepEqual(await start('c'),{reason:'today'});
    // Being turned away for the day does not use up that visitor's own design.
    db.exec("DELETE FROM sf_allowance WHERE bucket LIKE 'day:%'");
    assert.ok((await start('c')).pass);
    db.exec("UPDATE sf_allowance SET expires=unixepoch()-1 WHERE bucket='visitor:a'");
    assert.ok((await start('a')).pass);
});

test('requests arriving together cannot pass the daily cap',async t=>{
    const {q}=site(t,'0017_site');
    const results=await Promise.all(Array.from({length:12},(_,i)=>startPass(q,{network:'n'+i,daily:3,key})));
    assert.equal(results.filter(r=>r.pass).length,3);
});

test('a pass runs out, expires and cannot be forged',async t=>{
    const {q}=site(t,'0017_site');
    const {pass}=await startPass(q,{network:'a',daily:5,key});
    for (const bad of [undefined,'','x',pass+'x',pass.replace(/^\d/,'9'),pass.slice(0,-1)+(pass.endsWith('A')?'B':'A')])
        assert.equal(await spendPass(q,bad,key),false);
    assert.equal(await spendPass(q,pass,'another key'),false);
    assert.equal(await spendPass(q,pass,key,Date.now()+3601_000),false);
    for (let i=0;i<callsPerDesign;i++) assert.equal(await spendPass(q,pass,key),true);
    assert.equal(await spendPass(q,pass,key),false);
});

test('without the migration nothing is given away',async t=>{
    const {q}=site(t);
    await assert.rejects(startPass(q,{network:'a',daily:5,key}));
});

test('requests are validated, rate limited and quiet to bots',async t=>{
    const {db,q}=site(t,'0017_site');
    const send=(body,network='n')=>saveLead(q,{origin,network,body});
    const business={kind:'business',contact:' Buyer@Example.org ',audience:'Employee gift',quantity:'11–50',budget:'Not sure',deadline:'2027-05-01'};
    const ok=await send(business);
    assert.match(ok.body.reference,/^SF-[A-F\d]{10}$/);
    const row=db.prepare('SELECT * FROM sf_leads').get();
    assert.equal(row.contact,'buyer@example.org');
    assert.deepEqual(JSON.parse(row.brief),{audience:'Employee gift',quantity:'11–50',budget:'Not sure',deadline:'2027-05-01'});
    for (const change of [{contact:'nope'},{contact:['a@b.co']},{budget:'$1'},{deadline:'soon'},{deadline:'2027-19-99'}])
        assert.equal((await send({...business,...change})).status,422);
    assert.equal((await send({...business,kind:'other'})).status,400);
    assert.deepEqual(await send({...business,website:'spam'}),{status:200,body:{reference:null}});
    assert.equal(db.prepare('SELECT count(*) n FROM sf_leads').get().n,1);
    for (let i=0;i<4;i++) assert.equal((await send({kind:'ai',contact:`p${i}@example.org`})).status,200);
    assert.equal((await send({kind:'ai',contact:'p9@example.org'})).status,429);
    assert.equal((await send({kind:'ai',contact:'p9@example.org'},'elsewhere')).status,200);
});

test('guests see only posts whose owner opted in, with nothing private',async t=>{
    const {db,q}=site(t,'0001_market','0001_invites','0002_bounties','0003_offers','0004_fulfillment');
    const cat=inventoryCatalog(load('catalog'),load('manifests')), version=cat.manifest('22');
    for (const owner of ['seller','other']) {
        db.prepare('INSERT INTO sf_accounts(id,origin,credential,public_key,counter) VALUES(?,?,?,?,0)').run(owner,origin,owner,'test');
        db.prepare('INSERT INTO sf_sessions(token_hash,owner,expires) VALUES(?,?,unixepoch()+300)').run(createHash('sha256').update(owner).digest('hex'),owner);
    }
    const part=Object.keys(version.requirements)[0], stock=blank(), copy=addPartial(stock,version,{[part]:1},'Secret shelf');
    copy.sale=true;
    addLot(stock,{key:part,qty:7,sale:3,bin:'Secret drawer'});
    const call=(method,body,options)=>d1Request(q,{method,body,origin,cookies:new Map([['sf_passkey_session',{value:'seller'}]]),...options},()=>cat);
    assert.equal((await call('PUT',{owner:'seller',revision:0,stock})).status,200);
    const details={cents:2400,priceBasis:'items',delivery:'ship',notes:'Call me at home',box:'yes',manual:'yes',stickers:'unknown'};
    const publish=(ref,extra)=>call('POST',{owner:'seller',action:'publish',priceBasis:'items',id:randomUUID(),revision:1,ref,details:{...details,...extra},confirm:true},{market:true});

    assert.equal((await publish({kind:'copy',id:copy.id},{})).status,200);
    assert.deepEqual(await publicBoard(q,origin,cat),{listings:[],bounties:[]});
    const hidden=db.prepare('SELECT id FROM sf_listings').get().id;
    assert.equal(await publicPost(q,origin,'listing',hidden,cat),null);

    const {box,manual,stickers,...loose}=details;
    const posted=await call('POST',{owner:'seller',action:'publish',priceBasis:'items',id:randomUUID(),revision:1,ref:{kind:'lot',id:stock.lots[0].id},details:{...loose,quantity:2,audience:'public'},confirm:true},{market:true});
    assert.equal(posted.status,200,JSON.stringify(posted.body));
    const {listings}=await publicBoard(q,origin,cat);
    assert.equal(listings.length,1);
    assert.equal(listings[0].quantity,2);
    assert.equal(listings[0].cents,2400);
    const seen=JSON.stringify(await publicPost(q,origin,'listing',listings[0].id,cat));
    for (const secret of ['Secret','seller','Call me',copy.id,stock.lots[0].id,'notes']) assert.ok(!seen.includes(secret),secret);
    assert.deepEqual((await publicBoard(q,'https://elsewhere.example',cat)).listings,[]);
    assert.equal(await publicPost(q,origin,'listing',"x' OR 1=1",cat),null);
    db.exec('UPDATE sf_listings SET expires=unixepoch()-1');
    assert.deepEqual((await publicBoard(q,origin,cat)).listings,[]);
});

const item=(part,shade='Red')=>({kind:'lot',item:{part,shade}});
test('the board counts each piece once and prefers the cheapest listing',()=>{
    const listings=[
        {id:1,status:'open',source:item('3001'),quantity:4,cents:400},
        {id:2,status:'open',source:item('3001'),quantity:4,cents:200},
        {id:3,status:'reserved',source:item('3001'),quantity:9,cents:1},
        {id:4,status:'open',source:item('3001','Blue'),quantity:9,cents:1},
    ];
    assert.deepEqual(coverNeeds(listings,[{part:'3001',shade:'Red',qty:3}]),{pieces:3,cents:200,listings:[listings[1]]});
    assert.equal(coverNeeds(listings,[{part:'3001',shade:'Red',qty:6}]).cents,600);
    assert.equal(coverNeeds([],[{part:'3001',shade:'Red',qty:6}]).pieces,0);
});

test('loose bricks fill only whole bounties and are spent once',()=>{
    const bounty=(id,quantity,cents,status='open')=>({id,quantity,cents,status,source:{kind:'piece',item:{part:'3001',shade:'Red'}}});
    const got=fillBounties([bounty(1,5,100),bounty(2,4,900),bounty(3,1,50,'offer')],[{part:'3001',shade:'Red',qty:8}]);
    assert.deepEqual(got.bounties.map(b=>b.id),[2]);
    assert.equal(got.cents,900);
});

test('progress wording never claims 0% or a false 100%',()=>{
    assert.equal(gapLine(0,90,5),'Start with one set you own.');
    assert.equal(gapLine(90,90),'You have every piece.');
    assert.equal(gapLine(1,900),'You own 1%.');
    assert.equal(gapLine(899,900,.2),'You own 99%. Get the other 1% for under $1.');
    assert.equal(gapLine(88,100,6.2),'You own 88%. Get the other 12% for about $6.');
});

test('an unreachable board reads as closed',async()=>{
    assert.equal((await readBoard(async()=>{throw Error('offline');})).available,false);
});

test('camera advice covers light, movement, distance and framing',()=>{
    const frame=value=>({width:20,height:20,data:new Uint8ClampedArray(1600).fill(value)});
    const found=(...pieces)=>()=>({pieces});
    assert.match(advise(frame(10)).tip,/Too dark/);
    assert.match(advise(frame(200),new Uint8Array(400).fill(90)).tip,/Hold still/);
    assert.match(advise(frame(200),null,found()).tip,/plain sheet/);
    assert.match(advise(frame(200),null,()=>{throw Error('busy');}).tip,/plain sheet/);
    assert.match(advise(frame(200),null,found({w:1,h:1})).tip,/Move closer/);
    assert.match(advise(frame(200),null,found({w:8,h:8,clipped:true})).tip,/Fit every brick/);
    const good=advise(frame(200),null,found({w:8,h:8}));
    assert.ok(good.ready);
});
