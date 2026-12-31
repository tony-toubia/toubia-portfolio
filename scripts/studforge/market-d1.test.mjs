import Stripe from 'stripe';
import { migrateHandoff } from './migrate-handoff.mjs';
import { testWebhook } from '../../src/lib/studforge/test-webhook.mjs';
import { confirmTestEvent } from '../../src/lib/studforge/test-checkout.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash, randomUUID, randomBytes, generateKeyPairSync, sign } from 'node:crypto';
import { isoCBOR } from '@simplewebauthn/server/helpers';
import { testServices, d1Query, d1Request } from '../../src/lib/studforge/market-d1.mjs';
import { checkoutPanel } from '../../public/studforge/js/checkout.mjs';
import { marketplace } from '../../public/studforge/js/market.mjs';
import { snapshot } from '../../public/studforge/js/market-core.mjs';
import { matchStock, offerPicks, forPlanning } from '../../public/studforge/js/bounty-match.mjs';
import { inventoryCatalog, blank, addPartial, addCopy, addLot } from '../../public/studforge/js/collection-core.mjs';

const read = path => readFileSync(new URL('../../'+path,import.meta.url));
const schema = read('db/studforge/d1/0001_market.sql').toString();
const load = name => JSON.parse(gunzipSync(read('public/studforge/data/collection/'+name+'.json.gz')));
const cat = inventoryCatalog(load('catalog'), load('manifests')), version = cat.manifest('22');
const key = Object.keys(version.requirements)[0];
const origin = 'https://preview.example.org';
const hash = data => createHash('sha256').update(data).digest();
const details = {cents:2400,priceBasis:'items',delivery:'ship',notes:'',box:'yes',manual:'yes',stickers:'unknown'};

test('handoff migration verifies the existing trigger, refuses drift and can be rerun', async t=>{
    const db = new DatabaseSync(':memory:');
    t.after(()=>db.close());
    for (const name of ['0001_market','0002_bounties','0003_offers','0004_fulfillment'])
        db.exec(read('db/studforge/d1/'+name+'.sql').toString());
    let writes = 0;
    const query = async sql=>{
        if (sql.startsWith('SELECT')) return db.prepare(sql).all();
        writes++;
        db.exec(sql);
        return [];
    };
    assert.equal(await migrateHandoff(query),'updated');
    assert.equal(await migrateHandoff(query),'already current');
    db.exec('DROP TRIGGER sf_handoff; CREATE TRIGGER sf_handoff AFTER UPDATE ON sf_fulfillment BEGIN SELECT 1; END;');
    await assert.rejects(migrateHandoff(query),/Unexpected or missing/);
    assert.equal(writes,1);
});

function setup(t) {
    const db = new DatabaseSync(':memory:');
    t.after(()=>db.close());
    db.exec(schema);
    db.exec(schema);
    db.exec(read('db/studforge/d1/0001_invites.sql').toString());
    db.exec(read('db/studforge/d1/0002_bounties.sql').toString());
    db.exec(read('db/studforge/d1/0003_offers.sql').toString());
    db.exec(read('db/studforge/d1/0003_offers.sql').toString());
    db.exec(read('db/studforge/d1/0004_fulfillment.sql').toString());
    db.exec(read('db/studforge/d1/0004_fulfillment.sql').toString());
    for (let i=0;i<2;i++) db.exec(read('db/studforge/d1/0005_test_checkout.sql').toString());
    for (let i=0;i<2;i++) db.exec(read('db/studforge/d1/0006_test_payouts.sql').toString());
    for (let i=0;i<2;i++) db.exec(read('db/studforge/d1/0007_test_delivery.sql').toString());
    for (let i=0;i<2;i++) db.exec(read('db/studforge/d1/0008_test_resolution.sql').toString());
    for (let i=0;i<2;i++) db.exec(read('db/studforge/d1/0009_test_readiness.sql').toString());
    for (let i=0;i<2;i++) db.exec(read('db/studforge/d1/0010_test_operations.sql').toString());
    for (let i=0;i<2;i++) db.exec(read('db/studforge/d1/0011_test_recovery.sql').toString());
    for (let i=0;i<2;i++) db.exec(read('db/studforge/d1/0012_test_members.sql').toString());
    for (let i=0;i<2;i++) db.exec(read('db/studforge/d1/0013_test_fulfillment.sql').toString());
    for (let i=0;i<2;i++) db.exec(read('db/studforge/d1/0014_test_returns.sql').toString());
    for (let i=0;i<2;i++) db.exec(read('db/studforge/d1/0015_handoff_arrays.sql').toString());
    async function q(sql,...params) {
        try { return db.prepare(sql).all(...params.map(String)); }
        catch(e) {
            if (e.message.includes('listed stock is locked')) throw Error('locked');
            if (e.message.includes('bounty stock is locked')) throw Error('reserved');
            throw e;
        }
    }
    const call = (owner,method,body={},options={}) => d1Request(q,{
        method, body, origin, cookies:new Map([['sf_passkey_session',{value:owner}]]), ...options
    },()=>cat);
    const trade = (owner,action,body={},options={})=>call(owner,'POST',{owner,action,priceBasis:'items',...body},{market:true,...options});
    for (const owner of ['seller','first','second']) {
        db.prepare('INSERT INTO sf_accounts(id,origin,credential,public_key,counter) VALUES(?,?,?,?,0)').run(owner,origin,owner,'test');
        db.prepare('INSERT INTO sf_sessions(token_hash,owner,expires) VALUES(?,?,unixepoch()+300)').run(hash(owner).toString('hex'),owner);
    }
    const stock=blank(), copy=addPartial(stock,version,{[key]:1},'Secret shelf');
    copy.sale=true;
    addLot(stock,{key,qty:7,sale:3,bin:'Secret drawer'});
    const put = (revision=0,owner='seller')=>call('seller','PUT',{owner,revision,stock});
    const sale={id:randomUUID(),revision:1,ref:{kind:'copy',id:copy.id},details,confirm:true};
    const publish = (data={})=>trade('seller','publish',{...sale,...data});
    return {db,call,q,trade,stock,copy,put,sale,publish};
}

test('D1 collections preserve revisions, private account boundaries and logout', async t=>{
    const {put,call,trade,stock,db}=setup(t);
    assert.deepEqual((await call('seller','GET')).body.stock,blank());
    assert.equal((await put(0,'first')).status,409);
    assert.equal((await put()).body.revision,1);
    assert.equal((await put()).status,409);
    assert.deepEqual((await call('seller','GET')).body.stock,stock);
    assert.equal(db.prepare('SELECT count(*) n FROM sf_stock').get().n,2);
    assert.deepEqual((await call('first','GET')).body.stock,blank());
    assert.equal((await trade('first','browse',{owner:'seller'})).status,409);
    assert.equal((await trade('seller','browse',{},{origin:'https://other.example.org'})).status,401);
    stock.lots[0].qty=0;
    assert.equal((await put(1)).status,400);
    assert.equal((await call('seller','DELETE')).cookie.seconds,0);
    assert.equal((await call('seller','GET')).body.owner,null);
    assert.equal((await put(1)).status,401);
});

test('D1 listings require consent and current counted inventory, redact private data and lock only their source',async t=>{
    const {put,stock,sale,copy,publish,trade}=setup(t);
    await put();
    for (const fields of [{confirm:false},{details:{...details,delivery:['pickup']}},{photo:'data:image/jpeg;base64,AAAA'},
        {ref:{kind:'bin',id:copy.id}},{details:{...details,area:'KC'}}]) assert.equal((await publish(fields)).status,400);
    assert.equal((await publish({revision:0})).status,409);
    assert.equal((await publish()).status,200);
    assert.equal((await publish()).status,200);
    assert.equal((await publish({details:{...details,cents:100}})).status,409);
    assert.equal((await publish({id:randomUUID()})).status,409);
    const {rows}= (await trade('first','browse')).body;
    assert.equal(rows.length,1);
    assert.equal(rows[0].mine,0);
    assert.deepEqual(rows[0].source.lines,[{key,qty:1}]);
    for (const value of ['Secret',copy.id,stock.lots[0].id,'seller']) assert.ok(!JSON.stringify(rows).includes(value));
    addCopy(stock,version,true);
    assert.equal((await put(1)).status,200);
    copy.sale=false;
    assert.equal((await put(2)).status,423);
    stock.copies.shift();
    assert.equal((await put(2)).status,423);
    assert.equal((await trade('first','withdraw',{id:sale.id})).status,409);
    assert.equal((await trade('seller','withdraw',{id:sale.id})).status,200);
    assert.equal((await put(2)).status,200);
    assert.equal((await publish({ref:{kind:'copy',id:stock.copies[0].id},revision:3,id:randomUUID()})).status,400);
    assert.deepEqual((await trade('first','browse')).body.rows,[]);
});

test('a single loose lot exposes the offered quantity only, and expiration frees stock',async t=>{
    const {db,put,stock,publish,trade}=setup(t);
    await put();
    const lot=stock.lots[0], ref={kind:'lot',id:lot.id};
    assert.equal((await publish({ref,details:{...details,quantity:4}})).status,400);
    assert.equal((await publish({ref,details:{...details,quantity:2}})).status,200);
    const row=(await trade('second','browse')).body.rows[0];
    assert.equal(row.source.units,2);
    assert.equal(row.details.quantity,2);
    assert.equal(row.details.box,undefined);
    lot.qty=9;
    assert.equal((await put(1)).status,423);
    db.exec('UPDATE sf_listings SET expires=unixepoch()-1');
    assert.equal((await trade('first','reserve',{id:row.id})).status,409);
    assert.equal((await put(1)).status,200);
});

test('a bundle has one atomic 15 minute hold, no self-dealing, stale releases or extensions',async t=>{
    const {db,put,publish,sale:{id},trade}=setup(t);
    await put(); await publish();
    const reserve = user=>trade(user,'reserve',{id});
    assert.equal((await reserve('seller')).status,409);
    const results=await Promise.all(['first','second'].map(reserve));
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    const [winner,other]=results[0].status===200?['first','second']:['second','first'];
    assert.equal((await trade('seller','withdraw',{id})).status,409);
    const {until}=db.prepare('SELECT hold_until AS until FROM sf_listings').get();
    assert.ok(Math.abs(until-Date.now()/1000-900)<3);
    assert.equal((await trade(other,'release',{id,until})).status,409);
    db.exec('UPDATE sf_listings SET hold_until=hold_until-60');
    assert.equal((await reserve(winner)).body.hold_until,until-60);
    assert.equal((await trade(winner,'release',{id,until})).status,409);
    assert.equal((await trade(winner,'release',{id,until:until-60})).status,200);
    assert.equal((await reserve(other)).status,200);
    db.exec('UPDATE sf_listings SET hold_until=unixepoch()-1');
    assert.equal((await reserve(winner)).status,200);
    assert.equal((await trade(other,'browse')).body.rows[0].reserved,0);
    assert.equal((await trade(winner,'browse')).body.rows[0].reserved,1);
});

test('member UI can relist a withdrawn draft and stays on the offer just held',async t=>{
    const {stock,copy,sale}=setup(t);
    const source=snapshot(stock,cat,{kind:'copy',id:copy.id});
    const view={querySelector:()=>null}, ids=[];
    const lots=[{id:randomUUID(),source,details,reserved:1,until_time:123},
        {id:randomUUID(),source,details,reserved:0}];
    const mirror={stock:[{id:sale.id,source,details}]};
    const previous=globalThis.confirm;
    t.after(()=>{ if(previous) globalThis.confirm=previous; else delete globalThis.confirm; });
    globalThis.confirm=()=>true;
    const market=marketplace({view,escape:String,button:(_,name)=>name,fmt:String,thumb:()=>'',itemLabel:String,
        showPhotos:()=>{},say:()=>{},catalog:()=>cat,stock:()=>stock,revision:()=>1,owner:()=>'seller',pilot:()=>true,
        device:()=>({readDrafts:()=>mirror}),trade:async(action,input)=>{
            if(action==='browse') return {rows:lots};
            if(action==='publish') ids.push(input.id);
            if(action==='reserve') return {hold_until:456};
            if(action==='release') {
                assert.equal(input.id,lots[1].id);
                assert.equal(input.until,456);
            }
        }});
    for (let i=0;i<2;i++) {
        await market.open();
        await market.act('open',sale.id);
        assert.match(view.innerHTML,/Publish listing/);
        await market.act('publish');
    }
    assert.equal(new Set(ids).size,2);
    await market.act('detail',lots[1].id);
    await market.act('reserve');
    assert.match(view.innerHTML,/Held for you/);
    await market.act('release');
    assert.match(view.innerHTML,/Member listings/);
});

test('exact matches allocate a loose pool once, preserve new-only stock and exclude sale quantities',()=>{
    const stock=blank(), figure='f:fig-006447';
    addLot(stock,{key:figure,qty:4,condition:'new',sale:2,bin:'Upper'});
    addLot(stock,{key:figure,qty:3,bin:'Lower'});
    addLot(stock,{key:'p:3001:4',qty:12});
    const source={ref:{kind:'gaps'},lines:[
        {key:figure,qty:4,condition:'any'},{key:figure,qty:2,condition:'new'},
        {key:'p:3001:0',qty:1,condition:'any'}]};
    const before=structuredClone(stock);
    const plan=matchStock(stock,source,{minimum:75});
    assert.equal(plan.found,5);
    assert.equal(plan.minimum,6);
    assert.equal(plan.meets,false);
    assert.deepEqual(plan.picks.map(p=>[p.bin,p.qty]),[['Upper',2],['Lower',3]]);
    assert.deepEqual(plan.remaining.map(p=>p.key),[figure,'p:3001:0']);
    assert.equal(matchStock(stock,source,{amounts:[2,2,0]}).meets,true);
    assert.deepEqual(stock,before);
});

test('kit matches require a complete unlisted copy in the requested inventory version and condition',()=>{
    const stock=blank(), copy=addCopy(stock,version,true);
    const source=snapshot(stock,cat,{kind:'kit',id:version.id});
    assert.equal(matchStock(stock,source,{condition:'any'}).found,1);
    assert.equal(matchStock(stock,source,{condition:'new'}).found,0);
    assert.equal(matchStock(stock,{...source,fingerprint:'different'},{condition:'any'}).found,0);
    copy.sale=true;
    assert.equal(matchStock(stock,source,{condition:'any'}).found,0);
    copy.sale=false; delete copy.have[key];
    assert.equal(matchStock(stock,source,{condition:'any'}).found,0);
});

test('posting a bounty shares only explicitly selected items, with no reservations or private bins',async t=>{
    const {db,put,stock,trade,copy}=setup(t);
    copy.sale=false;
    const second=Object.keys(version.requirements).find(k=>k!==key);
    delete copy.have[second];
    const ref={kind:'gaps',ids:[copy.id]};
    const source=snapshot(stock,cat,ref);
    const amounts=source.lines.map(l=>l.key===key?1:0);
    const offer={...details,amounts,substitutes:'exact',minimum:75};
    const data={id:randomUUID(),ref,revision:1,details:offer,confirm:true};
    const post=(input={})=>trade('seller','postRequest',{...data,...input});
    assert.equal((await put()).status,200);
    assert.equal((await post({confirm:false})).status,400);
    assert.equal((await post({revision:0})).status,409);
    assert.equal((await post({details:{...offer,amounts:[50]}})).status,400);
    assert.equal((await post({details:{...offer,deadline:'2000-01-01'}})).status,400);
    assert.equal((await post()).status,200);
    assert.equal((await post()).status,200);
    assert.equal((await post({id:randomUUID()})).status,409);
    const rows=(await trade('first','requests')).body.rows;
    assert.equal(rows.length,1);
    assert.equal(rows[0].mine,0);
    assert.equal(rows[0].source.units,1);
    assert.deepEqual(rows[0].source.lines,[{key,condition:'any',qty:1}]);
    assert.equal(rows[0].details.amounts,undefined);
    assert.equal(rows[0].source.short,undefined);
    for (const v of [copy.id,'Secret','seller',JSON.stringify(second)]) assert.ok(!JSON.stringify(rows).includes(v));
    assert.equal((await trade('first','closeRequest',{id:data.id})).status,409);
    assert.equal((await trade('first','reserve',{id:data.id})).status,409);
    assert.equal((await put(1)).status,200);
    assert.equal((await trade('seller','closeRequest',{id:data.id})).status,200);
    assert.equal(db.prepare('SELECT count(*) n FROM sf_bounties').get().n,0);
});

test('whole kits and pieces have independent budgets, deadlines and paginated member matches',async t=>{
    const {db,trade,stock}=setup(t);
    const request=(ref,params={})=>trade('seller','postRequest',{id:randomUUID(),ref,revision:0,
        details:{condition:'any',quantity:3,substitutes:'ask',minimum:60,...details,...params},confirm:true});
    assert.equal((await request({kind:'kit',id:version.id})).status,200);
    assert.equal((await request({kind:'piece',key:'p:unrecognized:0'})).status,400);
    assert.equal((await request({kind:'piece',key},{area:'KC'})).status,400);
    for (const item of [key,...cat.index.keys.filter(k=>k!==key).slice(0,8)])
        assert.equal((await request({kind:'piece',key:item})).status,200);
    const first=(await trade('second','requests')).body;
    assert.equal(first.more,true);
    const next=(await trade('second','requests',{before:first.rows.at(-1).id})).body;
    const rows=[...first.rows,...next.rows];
    assert.equal(new Set(rows.map(r=>r.id)).size,10);
    const row=rows.find(r=>r.source.cover===key);
    assert.equal(matchStock(stock,row.source,row.details).found,3);
    db.exec('UPDATE sf_bounties SET expires=unixepoch()-1');
    assert.deepEqual((await trade('second','requests')).body.rows,[]);
});

async function proposal(ctx,requester='first',qty=3,ref={kind:'piece',key},overrides={}) {
    const {trade,stock}=ctx;
    const bounty=randomUUID();
    const request={id:bounty,ref,revision:0,confirm:true,
        details:{...details,condition:'any',quantity:4,substitutes:'exact',minimum:50,...overrides}};
    assert.equal((await trade(requester,'postRequest',request)).status,200);
    const row=(await trade('seller','requests')).body.rows.find(r=>r.id===bounty);
    const picks=offerPicks(row.source,matchStock(stock,row.source,row.details),qty);
    return {id:randomUUID(),bounty,revision:1,cents:1234,delivery:'ship',quantity:qty,confirm:true,picks};
}

test('private offers validate exact reviewed picks, price, delivery, minimum and actor',async t=>{
    const ctx=setup(t), {trade,put,stock,call}=ctx;
    stock.lots[0].qty=4;
    addLot(stock,{key,bin:'Hidden location',qty:3});
    await put();
    const quote=await proposal(ctx), {id,bounty}=quote;
    const send=(changes={})=>trade('seller','sendOffer',{...quote,...changes});
    for(const patch of [{confirm:false},{cents:0},{cents:0.3},{delivery:'pickup'},{delivery:'either'}])
        assert.equal((await send(patch)).status,400);
    for (const patch of [{quantity:1},{quantity:5},{picks:[]},{revision:0},{picks:[{...quote.picks[0],qty:30}]}])
        assert.equal((await send(patch)).status,409);
    assert.equal((await trade('first','sendOffer',{...quote,revision:0})).status,409);
    assert.equal((await send()).status,200);
    assert.equal((await send()).status,200);
    assert.equal((await send({id:randomUUID()})).status,409);
    assert.equal((await send({cents:4500})).status,409);
    const received=(await trade('first','offers',{folder:'received'})).body;
    assert.deepEqual(received.rows[0].lines,[{key,condition:'used',qty:3}]);
    for(const token of ['seller','Hidden location','Secret',...stock.lots.map(l=>l.id)])
        assert.ok(!JSON.stringify(received).includes(token));
    assert.equal(received.rows[0].cents,1234);
    assert.equal((await trade('seller','offers',{folder:'sent'})).body.rows[0].lines.length,2);
    assert.deepEqual((await trade('second','offers',{bounty})).body.rows,[]);
    assert.equal((await trade('second','requests')).body.rows[0].pending,0);
    assert.equal((await trade('first','requests')).body.rows[0].pending,1);
    assert.deepEqual((await call('seller','GET')).body.reserved,[]);
    for(const actor of ['seller','second']) for (const action of ['declineOffer','acceptOffer'])
        assert.equal((await trade(actor,action,{id,confirm:true})).status,409);
    assert.equal((await trade('first','withdrawOffer',{id})).status,409);
    assert.equal((await trade('first','acceptOffer',{id})).status,400);
    assert.equal((await trade('first','declineOffer',{id})).status,200);
    assert.equal((await trade('first','acceptOffer',{id,confirm:true})).status,409);
    const newId=randomUUID();
    assert.equal((await send({id:newId})).status,200);
    assert.equal((await trade('seller','withdrawOffer',{id:newId})).status,200);
    assert.equal((await trade('first','acceptOffer',{id:newId,confirm:true})).status,409);
});

test('acceptance protects only promised units across competing bounties, stock edits, releases and retries',async t=>{
    const ctx=setup(t), {put,call,stock,trade,db}=ctx;
    await put();
    const a=await proposal(ctx), b=await proposal(ctx,'second');
    for (const quote of [a,b]) assert.equal((await trade('seller','sendOffer',quote)).status,200);
    const accept=(owner,id)=>trade(owner,'acceptOffer',{id,confirm:true});
    const results=await Promise.all([accept('first',a.id),accept('second',b.id)]);
    assert.deepEqual(results.map(r=>r.status),[200,409]);
    const expiry=results[0].body.until_time;
    assert.ok(Math.abs(expiry-Date.now()/1000-86400)<5);
    db.prepare('UPDATE sf_offers SET until_time=until_time-10 WHERE id=?').run(a.id);
    assert.equal((await accept('first',a.id)).body.until_time,expiry-10);
    assert.equal((await trade('first','closeRequest',{id:a.bounty})).status,409);
    assert.equal((await trade('second','releaseOffer',{id:a.id})).status,409);
    assert.equal((await trade('seller','withdrawOffer',{id:a.id})).status,409);
    const {reserved}=(await call('seller','GET')).body;
    const lot=stock.lots[0];
    assert.deepEqual(reserved.map(r=>[r.item,r.qty]),[[lot.id,3]]);
    assert.equal(forPlanning(stock,reserved).lots[0].sale,6);
    assert.equal(lot.sale,3);
    for (const lots of [[],[{...lot,condition:'new'}],[{...lot,qty:5}],[{...lot,sale:5}]]) {
        const result=await call('seller','PUT',{owner:'seller',revision:1,stock:{...stock,lots}});
        assert.equal(result.status,423);
    }
    lot.qty=6;
    assert.equal((await put(1)).body.revision,2);
    assert.equal((await trade('seller','releaseOffer',{id:a.id})).status,200);
    assert.equal((await accept('first',a.id)).status,409);
    db.prepare('UPDATE sf_bounties SET expires=unixepoch()+120 WHERE id=?').run(b.bounty);
    assert.equal((await accept('second',b.id)).body.until_time,db.prepare('SELECT expires FROM sf_bounties WHERE id=?').get(b.bounty).expires);
    db.prepare('UPDATE sf_offers SET until_time=unixepoch()-1 WHERE id=?').run(b.id);
    assert.equal((await accept('second',b.id)).status,409);
    assert.deepEqual((await trade('seller','offers',{folder:'reserved'})).body.rows,[]);
    stock.lots=[];
    assert.equal((await put(2)).status,200);
    assert.equal((await trade('second','closeRequest',{id:b.bounty})).status,200);
    assert.equal(db.prepare('SELECT count(*) n FROM sf_allocations WHERE offer=?').get(b.id).n,0);
});

test('a stale whole set cannot be substituted, accepted copies cannot be parted out',async t=>{
    const ctx=setup(t), {put,stock,trade}=ctx;
    const full=addCopy(stock,version,true);
    await put();
    const quote=await proposal(ctx,'first',1,{kind:'kit',id:version.id});
    const accept=()=>trade('first','acceptOffer',{id:quote.id,confirm:true});
    assert.equal((await trade('seller','sendOffer',quote)).status,200);
    full.have={};
    addCopy(stock,version,true);
    assert.equal((await put(1)).status,200);
    assert.equal((await accept()).status,409);
    full.have={...version.requirements};
    assert.equal((await put(2)).status,200);
    assert.equal((await accept()).status,200);
    full.sale=true;
    assert.equal((await put(3)).status,423);
    stock.copies=stock.copies.filter(c=>c!==full);
    assert.equal((await put(3)).status,423);
    assert.equal((await trade('first','releaseOffer',{id:quote.id})).status,200);
    assert.equal((await put(3)).status,200);
});

test('both members can review, send, accept, find and release an offer through Marketplace',async t=>{
    const ctx=setup(t),{put,stock,trade}=ctx;
    await put();
    const {bounty}=await proposal(ctx);
    const previous=globalThis.confirm;
    t.after(()=>{ if(previous) globalThis.confirm=previous; else delete globalThis.confirm; });
    globalThis.confirm=()=>true;
    async function member(owner) {
        const view={querySelector:()=>null};
        const market=marketplace({view,escape:String,button:(_,name)=>name,fmt:String,thumb:()=>'',itemLabel:String,
            showPhotos:()=>{},say:()=>{},catalog:()=>cat,stock:()=>owner==='seller'?stock:blank(),revision:()=>1,
            owner:()=>owner,pilot:()=>true,checkout:()=>sim.mode,device:()=>({readDrafts:()=>({stock:[]})}),trade:async(action,params)=>{
                const result=await trade(owner,action,params,{services:sim});
                assert.equal(result.status,200,action);
                return result.body;
            }});
        await market.open();
        return async(action,key)=>{await market.act(action,key);return view.innerHTML;};
    }
    const supplier=await member('seller'), buyer=await member('first');
    await supplier('requests');
    assert.match(await supplier('request',bounty),/Make an offer/);
    assert.match(await supplier('makeOffer'),/Item price/);
    const preview=await supplier('reviewOffer',{quantity:'2',price:'12.34',delivery:'ship'});
    assert.match(preview,/Secret drawer/);
    assert.match(preview,/2 of 4 requested/);
    assert.match(await supplier('sendOffer'),/Awaiting reply/);
    const [{id}]=(await trade('first','offers')).body.rows;
    await buyer('requests');
    assert.match(await buyer('request',bounty),/Review offers · 1/);
    assert.match(await buyer('bountyOffers',bounty),/\$12.34/);
    const review=await buyer('offer',id);
    assert.doesNotMatch(review,/Secret drawer/);
    assert.match(review,/Accept & reserve/);
    assert.match(await buyer('acceptOffer'),/Reserved until/);
    assert.match(await supplier('folder','reserved'),/Reserved/);
    assert.match(await supplier('offer',id),/Release reservation/);
    await supplier('releaseOffer');
    assert.match(await buyer('refreshOffers'),/Released/);

    assert.equal((await trade('first','closeRequest',{id:bounty})).status,200);
    const next=await proposal(ctx,'first',2);
    assert.equal((await trade('seller','sendOffer',next)).status,200);
    assert.match(await buyer('folder','reply'),/Awaiting your reply/);
    assert.match(await buyer('offer',next.id),/Counteroffer/);
    assert.match(await buyer('counter'),/New total/);
    assert.match(await buyer('counterOffer',{price:'10.50',delivery:'ship'}),/Previous terms/);
    assert.match(await supplier('folder','reply'),/Counteroffer · your turn/);
    assert.match(await supplier('offer',next.id),/\$10.50/);
    const reserved=await supplier('acceptOffer');
    assert.match(reserved,/Reserved until/);
    assert.doesNotMatch(reserved,/Mark ready|Mark packed|pickup/);
    assert.match(await buyer('folder','fulfillment'),/Reserved/);
    assert.match(await supplier('testOffer',next.id),/Choose a sealed parcel/);
    assert.match(await supplier('testQuote',parcel),/Send test quote/);
    assert.match(await supplier('testApprove'),/Waiting for the buyer/);
    assert.match(await buyer('testOrders'),/Ready for checkout/);
    assert.match(await buyer('openTest','0'),/Simulate payment · \$15.50/);
    assert.match(await buyer('testPay'),/Waiting for the seller/);
    assert.match(await supplier('testRefresh'),/Create test label/);
    assert.match(await supplier('testLabel'),/Enlarge test QR code/);
    assert.doesNotMatch(await buyer('testRefresh'),/Enlarge test QR code|data:image|Print sample/);
    assert.match(await supplier('testTransit'),/Simulate delivery/);
    assert.match(await supplier('testDelivered'),/Waiting for buyer review/);
    const check=await buyer('testRefresh');
    assert.match(check,/2 pieces in this order/);
    assert.doesNotMatch(check,/Secret drawer|Simulate delivery|Secret shelf/);
    assert.match(await buyer('testIssue','missing'),/Problem resolved/);
    assert.doesNotMatch(await supplier('testRefresh'),/Problem resolved|End test/);
    assert.match(await buyer('testResolveIssue'),/Buyer accepted/);
    assert.match(await supplier('testRefresh'),/Resolved by buyer/);
    assert.match(await supplier('testEnd'),/Reserve a listing/);
});

test('one active offer per bounty, and no partial allocation if one promised bin changes',async t=>{
    const ctx=setup(t),{put,stock,trade,call}=ctx;
    stock.lots[0].qty=4;
    addLot(stock,{key,qty:3,bin:'Other'});
    await put();
    const quote=await proposal(ctx);
    assert.equal((await trade('seller','sendOffer',quote)).status,200);
    assert.equal((await call('second','PUT',{owner:'second',stock,revision:0})).status,200);
    const id=randomUUID();
    assert.equal((await trade('second','sendOffer',{...quote,id})).status,200);
    stock.lots.pop();
    await put(1);
    const accept=id=>trade('first','acceptOffer',{id,confirm:true});
    assert.equal((await accept(quote.id)).status,409);
    assert.deepEqual((await call('seller','GET')).body.reserved,[]);
    addLot(stock,{key,qty:4,bin:'Replacement'});
    stock.lots[1].id=quote.picks[1].item;
    await put(2);
    assert.equal((await accept(id)).status,200);
    assert.equal((await accept(quote.id)).status,409);
    assert.deepEqual((await call('seller','GET')).body.reserved,[]);
    assert.equal((await trade('first','releaseOffer',{id})).status,200);
    assert.equal((await accept(quote.id)).status,200);
});

test('missing-list offers reserve a full bundle of exact identities and merge repeated picks',async t=>{
    const ctx=setup(t),{trade,call,stock,put}=ctx;
    const wanted=blank(), copy=addCopy(wanted,version,true);
    const other=Object.keys(copy.have).find(k=>k!==key);
    delete copy.have[key]; delete copy.have[other];
    const ref={kind:'gaps',ids:[copy.id]}, source=snapshot(wanted,cat,ref);
    assert.equal((await call('first','PUT',{owner:'first',stock:wanted,revision:0})).status,200);
    const id=randomUUID(),bounty=randomUUID();
    const terms={...details,minimum:100,amounts:source.lines.map(()=>1),substitutes:'exact',delivery:'ship'};
    assert.equal((await trade('first','postRequest',{id:bounty,revision:1,ref,details:terms,confirm:true})).status,200);
    addLot(stock,{key:other,qty:1});
    await put();
    const [row]=(await trade('seller','requests')).body.rows;
    const plan=matchStock(stock,row.source,row.details);
    const picks=offerPicks(row.source,plan);
    assert.equal(picks.length,2);
    assert.equal((await trade('seller','sendOffer',{id,bounty,revision:1,cents:1500,delivery:'ship',quantity:2,picks,confirm:true})).status,200);
    assert.equal((await trade('first','acceptOffer',{id,confirm:true})).status,200);
    const held=(await call('seller','GET')).body.reserved;
    assert.equal(held.length,2);
    assert.equal(matchStock(forPlanning(stock,held),row.source,row.details).meets,false);
    assert.equal(offerPicks(row.source,{...plan,picks:[plan.picks[0],plan.picks[0]]})[0].qty,2);
});

test('counters alternate, bind acceptance to reviewed terms and preserve private inventory',async t=>{
    const ctx=setup(t), {put,trade}=ctx;
    await put();
    const quote=await proposal(ctx,'first',2,{kind:'piece',key},{delivery:'ship'});
    const {id}=quote;
    await trade('seller','sendOffer',quote);
    const act=(who,action,round,fields={})=>trade(who,action,{id,round,confirm:true,...fields});
    const terms={cents:1050,delivery:'ship'};
    for (const who of ['seller','second']) assert.equal((await act(who,'counterOffer',0,terms)).status,409);
    for (const changes of [{cents:-1},{delivery:'either'},{confirm:false}])
        assert.equal((await act('first','counterOffer',0,{...terms,...changes})).status,400);
    assert.equal((await act('first','counterOffer',0,{cents:quote.cents,delivery:quote.delivery})).status,409);
    const race=await Promise.all([act('first','counterOffer',0,terms),act('first','acceptOffer',0)]);
    assert.deepEqual(race.map(r=>r.status),[200,409]);
    const inbox=async who=>(await trade(who,'offers',{folder:'reply'})).body.rows;
    assert.equal((await inbox('first')).length,0);
    const [row]=await inbox('seller');
    assert.equal(row.round,1);
    assert.equal(row.history[0].cents,quote.cents);
    assert.equal(row.delivery,'ship');
    assert.equal(row.cents,1050);
    assert.equal(row.respond,true);
    assert.equal((await act('first','acceptOffer',1)).status,409);
    assert.equal((await act('seller','withdrawOffer',1)).status,409);
    assert.equal((await act('seller','counterOffer',1,{...terms,cents:1150})).status,200);
    const [reply]=await inbox('first');
    assert.deepEqual(reply.history.map(h=>h.cents),[quote.cents,1050]);
    assert.equal(reply.lines[0].qty,2);
    assert.ok(!JSON.stringify(reply).includes(quote.picks[0].item));
    assert.equal((await act('first','acceptOffer',0)).status,409);
    assert.equal((await act('first','counterOffer',2,{...terms,cents:1100})).status,200);
    assert.equal((await act('seller','acceptOffer',3)).status,200);
    assert.equal((await act('first','counterOffer',3,terms)).status,409);
    assert.equal((await act('seller','releaseOffer',3)).status,200);
});

// Model a pre-migration shipping reservation. New orders cannot use manual dispatch.
function legacyShipment(db) {
    db.exec("UPDATE sf_bounties SET preview=json_remove(preview,'$.details.priceBasis')");
}

test('legacy packing keeps a shipment alive beyond bounty expiry, dispatch debits once, only requester confirms',async t=>{
    const ctx=setup(t),{put,trade,call,db,stock}=ctx;
    await put();
    const quote=await proposal(ctx,'first',3,{kind:'piece',key},{delivery:'ship'});
    quote.delivery='ship';
    const {id,bounty}=quote;
    assert.equal((await trade('seller','sendOffer',quote)).status,200);
    const act=(who,action,more={})=>trade(who,action,{id,confirm:true,...more});
    assert.equal((await act('first','acceptOffer')).status,200);
    legacyShipment(db);
    assert.equal((await act('first','packOffer')).status,409);
    assert.equal((await act('seller','dispatchOffer')).status,409);
    assert.equal((await act('seller','packOffer')).status,200);
    assert.equal((await act('seller','packOffer')).status,409);
    assert.equal((await act('first','receiveOffer')).status,409);
    db.prepare('UPDATE sf_bounties SET expires=unixepoch()-1 WHERE id=?').run(bounty);
    await proposal(ctx,'second');
    const tracking={carrier:'USPS',tracking:'TRACK-12345'};
    const orders=async who=>(await trade(who,'offers',{folder:'fulfillment'})).body.rows;
    const [packed]=await orders('seller');
    assert.ok(packed.accepted && packed.packed && packed.until_time===packed.packed+604800);
    assert.equal((await act('second','dispatchOffer',tracking)).status,409);
    assert.equal((await act('seller','dispatchOffer',{...tracking,tracking:'<script>'})).status,400);
    assert.equal((await act('seller','dispatchOffer',{...tracking,confirm:false})).status,400);
    const both=await Promise.all([act('seller','dispatchOffer',tracking),act('seller','dispatchOffer',tracking)]);
    assert.deepEqual(both.map(r=>r.status),[200,409]);
    const supplier=(await call('seller','GET')).body;
    assert.deepEqual(supplier.reserved,[]);
    assert.equal(supplier.revision,2);
    stock.lots[0].qty-=3;
    assert.deepEqual(supplier.stock,stock);
    assert.equal((await act('seller','releaseOffer')).status,409);
    assert.equal((await trade('first','closeRequest',{id:bounty})).status,409);
    assert.equal((await orders('first'))[0].tracking,tracking.tracking);
    assert.deepEqual(await orders('second'),[]);
    assert.equal((await act('seller','receiveOffer')).status,409);
    assert.equal((await act('first','receiveOffer')).status,200);
    assert.equal((await act('first','receiveOffer')).status,409);
    assert.equal((await orders('first'))[0].state,'completed');
    assert.equal((await call('first','GET')).body.revision,0);
    db.exec('UPDATE sf_fulfillment SET dispatched=unixepoch()-8000000,received=unixepoch()-8000000');
    assert.deepEqual(await orders('first'),[]);
});

test('legacy shipment keeps unrelated copies, hides closed bounty and permits release before handoff',async t=>{
    const ctx=setup(t),{put,trade,stock,call}=ctx;
    const copy=addCopy(stock,version,true);
    await put();
    for (const requester of ['first','second']) {
        const quote=await proposal(ctx,requester,1,{kind:'kit',id:version.id});
        const input={id:quote.id,confirm:true};
        assert.equal((await trade('seller','sendOffer',quote)).status,200);
        assert.equal((await trade(requester,'counterOffer',{...input,round:0,cents:900,delivery:'pickup'})).status,400);
        assert.equal((await trade(requester,'acceptOffer',input)).status,200);
        legacyShipment(ctx.db);
        assert.equal((await trade('seller','packOffer',input)).status,200);
        if (requester==='first') {
            assert.equal((await trade(requester,'releaseOffer',input)).status,200);
            assert.equal((await trade('seller','dispatchOffer',input)).status,409);
            continue;
        }
        assert.equal((await trade('seller','dispatchOffer',input)).status,200);
        assert.ok(!(await trade('seller','requests')).body.rows.some(r=>r.id===quote.bounty));
        assert.equal((await trade(requester,'receiveOffer',input)).status,200);
        stock.copies=stock.copies.filter(c=>c!==copy);
        assert.deepEqual((await call('seller','GET')).body.stock,stock);
    }
});

test('handoff rolls back on a listed lot until the supplier withdraws the listing',async t=>{
    const ctx=setup(t), {put,trade,call,stock,publish,sale}=ctx;
    await put();
    assert.equal((await publish({ref:{kind:'lot',id:stock.lots[0].id},details:{...details,quantity:2}})).status,200);
    const quote=await proposal(ctx,'first',2);
    const order={id:quote.id,confirm:true};
    assert.equal((await trade('seller','sendOffer',quote)).status,200);
    assert.equal((await trade('first','acceptOffer',order)).status,200);
    legacyShipment(ctx.db);
    assert.equal((await trade('seller','packOffer',order)).status,200);
    assert.equal((await trade('seller','dispatchOffer',order)).status,423);
    const current=(await call('seller','GET')).body;
    assert.equal(current.revision,1);
    assert.deepEqual(current.stock,stock);
    assert.equal(current.reserved[0].qty,2);
    assert.equal((await trade('first','offers',{folder:'fulfillment'})).body.rows[0].dispatched,null);
    assert.equal((await trade('seller','withdraw',{id:sale.id})).status,200);
    assert.equal((await trade('seller','dispatchOffer',order)).status,200);
    assert.equal((await call('seller','GET')).body.stock.lots[0].qty,5);
});

test('D1 transport binds values and fails closed on incomplete API responses',async()=>{
    const db=randomUUID(), account='a'.repeat(32);
    const send=d1Query(account,db,'example',async(url,init)=>{
        assert.equal(init.redirect,'error');
        assert.equal(url,'https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database/'+db+'/query');
        assert.deepEqual(JSON.parse(init.body),{sql:'SELECT ?',params:['3']});
        return Response.json({success:true,result:[{success:true,results:[{n:3}]}]});
    });
    assert.deepEqual(await send('SELECT ?',3),[{n:3}]);
    for(const payload of [null,{}, {success:true,result:[{success:true}]}])
        await assert.rejects(d1Query(account,db,'example',async()=>Response.json(payload))('SELECT 1'), /D1 request failed/);
});

// Exercise the real WebAuthn verifier with a disposable software credential.
for (const inviteOnly of [false,true]) test('registration, verified origin and single-use challenges with invites '+inviteOnly,async t=>{
    const {call,db}=setup(t);
    const invite=randomBytes(24).toString('base64url');
    const owner=randomUUID();
    const begin=code=>call(null,'POST',{action:'begin',purpose:'register',invite:code},{inviteOnly});
    if (inviteOnly) {
        assert.equal((await begin('')).status,403);
        assert.equal((await begin(invite)).status,403);
        db.prepare('INSERT INTO sf_invites(token_hash,owner,origin,expires) VALUES(?,?,?,unixepoch()+1200)')
            .run(hash(invite).toString('hex'),owner,origin);
    }
    const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'P-256'});
    const {x,y}=publicKey.export({format:'jwk'});
    const cose=isoCBOR.encode(new Map([[1,2],[3,-7],[-1,1],[-2,Buffer.from(x,'base64url')],[-3,Buffer.from(y,'base64url')]]));
    const id=randomBytes(32), rpID=new URL(origin).hostname;
    const b64 = value=>Buffer.from(value).toString('base64url');
    async function ceremony(purpose,site=origin) {
        const start=await call(null,'POST',{action:'begin',purpose,invite},{inviteOnly});
        const registration=purpose==='register', {options}=start.body;
        assert.equal(registration?options.rp.id:options.rpId,rpID);
        const client=Buffer.from(JSON.stringify({type:registration?'webauthn.create':'webauthn.get',
            challenge:options.challenge,origin:site,crossOrigin:false}));
        const data=Buffer.concat([hash(rpID),Buffer.from([registration?69:5,0,0,0,registration?0:1])]);
        const response={clientDataJSON:b64(client)};
        if (registration) {
            const authData=Buffer.concat([data,Buffer.alloc(16),Buffer.from([0,32]),id,cose]);
            response.attestationObject=b64(isoCBOR.encode(new Map([['fmt','none'],['attStmt',new Map()],['authData',authData]])));
        } else {
            response.authenticatorData=b64(data);
            response.signature=b64(sign('sha256',Buffer.concat([data,hash(client)]),privateKey));
        }
        return ()=>call(null,'POST',{action:'finish',purpose,response:{id:b64(id),rawId:b64(id),type:'public-key',
            response,clientExtensionResults:{}}},{inviteOnly,cookies:new Map([[start.cookie.name,start.cookie]])});
    }
    const pending=inviteOnly?await ceremony('register'):null;
    const register=await ceremony('register'), created=await register();
    assert.equal(created.status,200);
    if (inviteOnly) {
        assert.equal(created.body.owner,owner);
        assert.equal((await begin(invite)).status,403);
        assert.equal((await pending()).status,401);
        assert.equal(db.prepare('SELECT COUNT(*) n FROM sf_invites').get().n,0);
    }
    assert.equal((await register()).status,401);
    assert.equal((await call(created.cookie.value,'GET')).body.owner,created.body.owner);
    const invalid=await ceremony('login','https://other.example.org');
    assert.equal((await invalid()).status,401);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM sf_challenges').get().n,0);
    const login=await ceremony('login'), signedIn=await login();
    assert.equal(signedIn.body.owner,created.body.owner);
    assert.notEqual(signedIn.cookie.value,created.cookie.value);
    assert.equal((await login()).status,401);
});

const sim=testServices({STUDFORGE_CHECKOUT:'simulate'},'http://localhost:3030');
const sandbox={STUDFORGE_CHECKOUT:'sandbox',STUDFORGE_STRIPE_TEST_KEY:'rk_test_dummy',
    STUDFORGE_STRIPE_TEST_WEBHOOK:'whsec_test',STUDFORGE_SHIPPO_TEST_KEY:'shippo_test_dummy'};
const parcel={parcel:'mailer',country:'US',qr:true,packed:true,unrestricted:true};
async function reservation(t,services=sim,kind='listing') {
    const ctx=setup(t), {put,trade,sale,publish}=ctx;
    await put();
    let ref;
    if (kind==='listing') {
        await publish({details:{...details,cents:2500}});
        ref=sale.id;
        assert.equal((await trade('first','reserve',{id:ref},{services})).status,200);
    } else {
        const quote=await proposal(ctx);
        ref=quote.id;
        assert.equal((await trade('seller','sendOffer',quote)).status,200);
        assert.equal((await trade('first','counterOffer',{id:ref,round:0,delivery:'ship',cents:2500,confirm:true})).status,200);
        assert.equal((await trade('seller','acceptOffer',{id:ref,round:1,confirm:true})).status,200);
    }
    const input={kind,ref,confirm:true};
    const act=(who,action,data={})=>trade(who,action,{...input,...data},{services});
    const read=async who=>(await act(who,'testOrder')).body.order;
    input.deadline=(await read('seller')).deadline;
    return {...ctx,input,act,read};
}

test('test-only configuration fails closed and preserves unpriced history',async t=>{
    const host='https://preview.vercel.app';
    for (const override of [{STUDFORGE_CHECKOUT:'live'},{STUDFORGE_STRIPE_TEST_KEY:'sk_live_no'},
        {STUDFORGE_SHIPPO_TEST_KEY:'shippo_live_no'},{VERCEL_ENV:'production'},{STUDFORGE_STRIPE_TEST_WEBHOOK:'invalid'}])
        assert.equal(testServices({...sandbox,...override},host),null);
    assert.equal(testServices(sandbox,'https://www.tonytoubia.com'),null);
    assert.equal(testServices({...sandbox,STUDFORGE_CHECKOUT:'simulate',VERCEL_ENV:'production'},host),null);
    const {put,trade,publish,sale,db}=setup(t);
    await put();
    for (const patch of [{delivery:'pickup'},{delivery:'either'},{area:'KC'},{priceBasis:undefined},{notes:'Venmo me'},{notes:'Local pickup'},{notes:'abc@example.com'}])
        assert.equal((await publish({details:{...details,...patch}})).status,400);
    assert.equal((await publish()).status,200);
    db.exec("UPDATE sf_listings SET preview=json_remove(preview,'$.details.priceBasis')");
    assert.equal((await trade('first','reserve',{id:sale.id})).status,409);
    assert.equal((await trade('first','testOrders',{mode:'simulate'})).status,403);
    assert.equal((await trade('seller','withdraw',{id:sale.id})).status,200);
});

for (const kind of ['listing','offer']) test(kind+' checkout protects quoted totals, seller labels and stock',async t=>{
    const {db,input,act,trade,call,read,stock}=await reservation(t,sim,kind);
    const release=()=>trade('first',kind==='offer'?'releaseOffer':'release',{id:input.ref,round:1,confirm:true,until:input.deadline});
    assert.equal((await act('second','testOrder')).status,409);
    assert.deepEqual((await act('second','testOrders')).body.rows,[]);
    assert.equal((await act('first','testQuote',parcel)).status,409);
    for (const patch of [{country:'CA'},{parcel:'__proto__'},{packed:false},{unrestricted:false},{qr:'yes'}])
        assert.equal((await act('seller','testQuote',{...parcel,...patch})).status,400);
    const quote=()=>act('seller','testQuote',{...parcel,shipping:0,items:1,recipient:'forged'});
    const result=await Promise.all([quote(),quote()]);
    assert.equal(result.filter(r=>r.status===200).length,1);
    const seller=await read('seller');
    assert.equal((await read('first')).quote,undefined);
    input.id=seller.id;
    assert.equal((await act('first','testApprove')).status,409);
    assert.equal((await act('first','testPay',{total:3000})).status,409);
    assert.equal((await act('seller','testApprove')).status,200);
    const buyer=await read('first');
    assert.equal(seller.quote.total,3000);
    assert.equal(seller.quote.commission,kind==='listing'?150:250);
    assert.equal(seller.quote.processing,117);
    assert.equal(seller.quote.singleSale,kind==='listing'?2003:1903);
    for (const k of ['recipient','rate','singleSale','proceeds']) assert.ok(!(k in buyer.quote));
    input.id=buyer.id;
    assert.equal((await act('seller','testPay',{total:3000})).status,409);
    assert.equal((await act('first','testPay',{total:10})).status,409);
    assert.equal((await act('seller','testLabel')).status,409);
    if (kind==='offer') for (const action of ['packOffer','dispatchOffer'])
        assert.equal((await trade('seller',action,{id:input.ref,confirm:true})).status,409);
    assert.equal((await act('first','testPay',{total:3000})).status,200);
    const paid=await read('seller');
    assert.equal(paid.state,'paid');
    assert.ok(paid.deadline>input.deadline);
    input.deadline=paid.deadline;
    assert.equal((await release()).status,409);
    assert.equal((await act('first','testLabel')).status,409);
    const labels=await Promise.all([act('seller','testLabel'),act('seller','testLabel')]);
    assert.deepEqual(labels.map(r=>r.status).sort(),[200,409]);
    assert.match((await read('seller')).label.qr,/^data:image\/png/);
    assert.deepEqual(Object.keys((await read('first')).label),['tracking']);
    assert.equal((await act('seller','testEnd')).status,409);
    assert.equal((await act('seller','testCancel')).status,200);
    assert.deepEqual((await act('seller','testOrders')).body.rows,[]);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM sf_test_orders WHERE state='closed'").get().n,1);
    assert.deepEqual((await call('seller','GET')).body.stock,stock);
    assert.deepEqual((await call('seller','GET')).body.reserved,[]);
});

test('changed parcel, expired quotes and re-reservation cannot reuse checkout',async t=>{
    const {input,act,trade,db}=await reservation(t);
    input.id=(await act('seller','testQuote',parcel)).body.order.id;
    assert.equal((await act('seller','testRequote')).status,200);
    const old=input.id;
    input.id=null;
    const next=(await act('seller','testQuote',{...parcel,parcel:'kit',qr:false})).body.order;
    assert.notEqual(old,next.id);
    assert.equal((await act('first','testPay',{id:old,total:3000})).status,409);
    input.id=next.id;
    assert.equal((await act('seller','testApprove')).status,200);
    db.exec("UPDATE sf_test_orders SET quote=json_set(quote,'$.expires',unixepoch()-1)");
    assert.equal((await act('first','testPay',{total:next.quote.total})).status,409);
    assert.equal((await trade('first','release',{id:input.ref,until:input.deadline})).status,200);
    assert.equal((await trade('first','reserve',{id:input.ref})).status,200);
    assert.equal((await act('first','testPay',{total:next.quote.total})).status,409);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM sf_test_orders WHERE state='void'").get().n,2);
});
test('Connect and Shippo test contracts, signed webhooks, duplicate events, PDF fallback',async t=>{
    const host='https://preview.vercel.app';
    const stripe=new Stripe(sandbox.STUDFORGE_STRIPE_TEST_KEY);
    const requests=[];
    let checkout, ready=false;
    const account={id:'acct_seller',livemode:false,identity:{country:'us'},
        configuration:{recipient:{capabilities:{stripe_balance:{stripe_transfers:{status:'active'}}}}}};
    const client={webhooks:stripe.webhooks,v2:{core:{
        accounts:{create:async (body,options)=>{
                assert.match(options.idempotencyKey,/^sf-test-recipient-/);
                assert.equal(body.dashboard,'express');
                assert.equal(body.display_name,'StudForge test seller');
                assert.equal(body.configuration.recipient.capabilities.stripe_balance.stripe_transfers.requested,true);
                return account;
            },
            retrieve:async()=>ready?account:{...account,configuration:{}}},
        accountLinks:{create:async()=>({livemode:false,url:'https://connect.stripe.com/test'})}}},
        checkout:{sessions:{retrieve:async id=>({id,livemode:false,client_reference_id:checkout.client_reference_id,payment_status:'unpaid',status:'open'}),create:async body=>{
            checkout=body;
            return {id:'cs_test_dummy',livemode:false,url:'https://checkout.stripe.com/test'};
        }}}};
    const send=async(url,init)=>{
        if (url.endsWith('/addresses/')) {
            const address=JSON.parse(init.body);
            assert.equal(address.validate,true);
            return Response.json({...address,validation_results:{is_valid:true}});
        }
        requests.push({url,method:init.method,...JSON.parse(init.body||'{}')});
        assert.equal(init.headers.Authorization,'ShippoToken shippo_test_dummy');
        return Response.json({test:true,status:'SUCCESS',...(url.endsWith('shipments/')?
            {rates:[{provider:'USPS',object_id:'rate1',test:true,currency:'USD',amount:'6.55',servicelevel:{token:'usps_ground_advantage'}}]}:
            {rate:'rate1',object_id:'test_tx',label_url:'https://deliver.goshippo.com/test.pdf',qr_code_url:init.method==='GET'?'https://deliver.goshippo.com/qr.pdf':null,tracking_number:'SAMPLE'})});
    };
    const services=testServices(sandbox,host,{client,send});
    const {input,act,q,read}=await reservation(t,services);
    assert.equal((await act('seller','testSetup')).body.url,'https://connect.stripe.com/test');
    assert.equal((await act('seller','testQuote',parcel)).status,409);
    ready=true;
    const order=(await act('seller','testQuote',parcel)).body.order;
    assert.equal(order.quote.total,3155);
    input.id=order.id;
    assert.equal((await act('seller','testApprove')).status,200);
    const paid=await act('first','testPay',{total:3155});
    assert.equal(paid.body.url,'https://checkout.stripe.com/test');
    assert.equal(checkout.line_items[1].price_data.unit_amount,655);
    assert.ok(!checkout.payment_intent_data.application_fee_amount);
    assert.equal((await read('first')).state,'open');
    const session={id:'cs_test_dummy',livemode:false,mode:'payment',currency:'usd',payment_status:'paid',
        amount_total:3155,client_reference_id:input.id,metadata:checkout.metadata};
    const event={type:'checkout.session.completed',livemode:false,data:{object:session}};
    const payload=JSON.stringify(event);
    const signature=stripe.webhooks.generateTestHeaderString({payload,secret:sandbox.STUDFORGE_STRIPE_TEST_WEBHOOK});
    assert.throws(()=>services.verify(payload+' ',signature));
    const verified=services.verify(payload,signature);
    for (const patch of [{livemode:true},{amount_total:1},{currency:'cad'},{payment_status:'unpaid'},{id:'cs_test_bad'},{metadata:{}}])
        assert.equal(await confirmTestEvent(q,origin,{...event,data:{object:{...session,...patch}}}),false);
    assert.equal((await act('seller','testLabel')).status,409);
    assert.ok(await confirmTestEvent(q,origin,verified));
    assert.ok(await confirmTestEvent(q,origin,verified));
    input.deadline=(await read('seller')).deadline;
    const label=(await act('seller','testLabel')).body.order.label;
    assert.equal(label.pdf,'https://deliver.goshippo.com/test.pdf');
    assert.equal(label.qr,'');
    assert.equal(requests.length,2);
    assert.equal(requests[0].address_to.country,'US');
    assert.equal(requests[0].address_from.country,'US');
    for (const addr of [requests[0].address_from,requests[0].address_to]) {
        assert.match(addr.phone,/^\+1\d{3}55501\d{2}$/);
        assert.match(addr.email,/@example\.com$/);
    }
    assert.equal(requests[0].extra.qr_code_requested,true);
    assert.equal(requests[1].rate,'rate1');
    assert.equal(requests[1].label_file_type,'PDF');
    assert.equal((await act('first','testLinks')).status,409);
    assert.equal((await act('seller','testLinks')).body.order.label.qr,'https://deliver.goshippo.com/qr.pdf');
    assert.equal(requests[2].method,'GET');
    assert.equal(requests[2].url,'https://api.goshippo.com/transactions/test_tx/');
    assert.ok(await confirmTestEvent(q,origin,verified));
    assert.equal((await read('first')).state,'label');
});

test('uncertain label response blocks duplicate creation and can close safely',async t=>{
    const {act,input,read}=await reservation(t,{...sim,label:async()=>{throw Error('timeout');}});
    input.id=(await act('seller','testQuote',parcel)).body.order.id;
    assert.equal((await act('seller','testApprove')).status,200);
    input.deadline=(await act('first','testPay',{total:3000})).body.order.deadline;
    assert.equal((await act('seller','testLabel')).status,409);
    assert.equal((await read('seller')).state,'review');
    assert.equal((await act('seller','testLabel')).status,409);
    assert.equal((await act('first','testEnd')).status,200);
});

test('late sandbox payment cannot revive a released hold or pay another buyer’s reservation',async t=>{
    const services={mode:'sandbox',account:async()=>'acct_test',ready:async()=>true,rate:sim.rate,
        checkout:async()=>({id:'cs_test_expired',url:'https://checkout.stripe.com/test'})};
    const {input,q,act,trade,read}=await reservation(t,services);
    await act('seller','testSetup');
    input.id=(await act('seller','testQuote',parcel)).body.order.id;
    assert.equal((await act('seller','testApprove')).status,200);
    assert.equal((await act('first','testPay',{total:3000})).status,200);
    assert.equal((await trade('first','release',{id:input.ref,until:input.deadline})).status,409);
    services.expire=async()=>false;
    assert.equal((await act('first','testCancel')).status,409);
    services.expire=async()=>true;
    assert.equal((await act('first','testCancel')).status,200);
    assert.equal((await trade('second','reserve',{id:input.ref},{services})).status,200);
    const session={id:'cs_test_expired',livemode:false,mode:'payment',currency:'usd',payment_status:'paid',
        amount_total:3000,client_reference_id:input.id,metadata:{order:input.id,recipient:'acct_test'}};
    const event={type:'checkout.session.async_payment_succeeded',livemode:false,data:{object:session}};
    assert.equal(await confirmTestEvent(q,origin,event),false);
    assert.equal((await read('second')).state,'reserved');
    assert.equal((await act('first','testOrder')).status,409);
});

test('earlier pickup terms stay visible but cannot become a payable reservation',async t=>{
    const ctx=setup(t),{trade,put,db}=ctx;
    await put();
    const quote=await proposal(ctx);
    assert.equal((await trade('seller','sendOffer',quote)).status,200);
    db.exec(`UPDATE sf_bounties SET preview=json_set(json_remove(preview,'$.details.priceBasis'),'$.details.delivery','pickup');
        UPDATE sf_offers SET delivery='pickup';`);
    const input={id:quote.id,confirm:true,round:0};
    assert.equal((await trade('first','offers')).body.rows[0].delivery,'pickup');
    assert.equal((await trade('first','counterOffer',{...input,delivery:'ship',cents:2000})).status,409);
    assert.equal((await trade('first','acceptOffer',input)).status,409);
    assert.equal((await trade('first','declineOffer',input)).status,200);
});

test('private preview can confirm only its own stored test session without an incoming webhook',async t=>{
    const cfg={...sandbox,STUDFORGE_STRIPE_TEST_WEBHOOK:''};
    const host='https://preview.vercel.app';
    const received=[];
    let session={id:'cs_test_preview',livemode:false,mode:'payment',currency:'usd',payment_status:'unpaid',
        amount_total:3000,status:'open'};
    const client={checkout:{sessions:{retrieve:async id=>{received.push(id);return session;}}}};
    const provider=testServices(cfg,host,{client});
    assert.equal(provider.verify,null);
    const services={...provider,account:async()=>'acct_test',ready:async()=>true,rate:sim.rate,
        checkout:async()=>({id:session.id,url:'https://checkout.stripe.com/test'})};
    const {input,act,read,db}=await reservation(t,services);
    await act('seller','testSetup');
    input.id=(await act('seller','testQuote',parcel)).body.order.id;
    assert.equal((await act('seller','testApprove')).status,200);
    assert.equal((await act('first','testPay',{total:3000})).status,200);
    session={...session,client_reference_id:input.id,metadata:{order:input.id,recipient:'acct_test'}};
    assert.equal((await act('second','testOrder')).status,409);
    assert.deepEqual(received,[]);
    assert.equal((await act('first','testOrder',{session:'cs_test_fake',paid:true})).body.order.state,'open');
    assert.deepEqual(received,['cs_test_preview']);
    const valid={...session,status:'complete',payment_status:'paid'};
    for (const patch of [{id:'cs_test_other'},{amount_total:42},{livemode:true},{metadata:{}},{client_reference_id:'other'}]) {
        session={...valid,...patch};
        assert.equal((await act('seller','testOrder')).status,409);
        assert.equal(db.prepare('SELECT state FROM sf_test_orders').get().state,'open');
    }
    session=valid;
    const paid=await read('first');
    assert.equal(paid.state,'paid');
    assert.equal((await read('seller')).deadline,paid.deadline);
    assert.equal(received.length,7);
});

test('seller can access Shippo delivery-east test labels and codes without accepting unrelated buckets',async()=>{
    const allowed='https://shippo-delivery-east.s3.amazonaws.com/';
    let qr=allowed+'test_qr_code.png?Expires=1700000000';
    const send=async()=>Response.json({status:'SUCCESS',test:true,rate:'r',object_id:'tx',label_url:allowed+'test.pdf',qr_code_url:qr});
    const provider=testServices(sandbox,'https://preview.vercel.app',{send});
    const label=()=>provider.label('order',{rate:'r',qr:true});
    assert.equal((await label()).pdf,allowed+'test.pdf');
    assert.equal((await label()).qr,qr);
    for (const other of ['https://shippo-delivery-east.fake.s3.amazonaws.com/qr','https://evil.s3.amazonaws.com/qr',
        'https://shippo-delivery-east.s3.amazonaws.com.example.org/qr','http://deliver.goshippo.com/qr']) {
        qr=other;
        assert.equal((await label()).qr,'');
    }
});

test('sandbox setup failures identify the step without exposing raw provider messages',async t=>{
    const services={mode:'sandbox',account:async()=>{throw Object.assign(Error('secret material'),{statusCode:403,code:'permission_denied',raw:{invalid_fields:[{field:'identity.country'}]}});}};
    const {act}=await reservation(t,services);
    const {status,body}=await act('seller','testSetup');
    assert.equal(status,503);
    assert.match(body.error,/seller creation failed .*403.*permission_denied/);
    assert.match(body.error,/country/);
    assert.doesNotMatch(body.error,/secret material/);
});

test('seller recovers only a matching Shippo test transaction with a GET and cannot buy a duplicate',async t=>{
    const requests=[];
    const page={results:[]};
    const send=async(url,init)=>{
        requests.push([url,init.method]);
        if (init.method==='POST') throw Error('network interrupted');
        return Response.json(page);
    };
    let session;
    const provider=testServices(sandbox,'https://preview.vercel.app',{send});
    const services={...provider,account:async()=>'acct_test',ready:async()=>true,rate:sim.rate,
        checkout:async id=>{session={id:'cs_test_label',livemode:false,mode:'payment',currency:'usd',payment_status:'paid',
            amount_total:3000,client_reference_id:id,metadata:{order:id,recipient:'acct_test'}};
            return {id:session.id,url:'https://checkout.stripe.com/test'};},
        retrieve:async()=>session};
    const {act,input,read}=await reservation(t,services);
    await act('seller','testSetup');
    input.id=(await act('seller','testQuote',parcel)).body.order.id;
    assert.equal((await act('seller','testApprove')).status,200);
    assert.equal((await act('first','testPay',{total:3000})).status,200);
    input.deadline=(await read('seller')).deadline;
    assert.equal((await act('seller','testLabel')).status,409);
    assert.equal((await read('first')).state,'review');
    assert.equal(requests.length,1);
    const tx={status:'SUCCESS',test:true,metadata:input.id,rate:{object_id:'sample'},object_id:'one',
        label_url:'https://deliver.goshippo.com/test.pdf',qr_code_url:'https://deliver.goshippo.com/qr.png'};
    for (const results of [[],[{...tx,test:false}],[{...tx,metadata:'another'}],[{...tx,rate:'other'}],
        [{...tx,status:'ERROR'}],[tx,tx],[{...tx,status:'QUEUED'}],[{...tx,label_url:'https://unknown.example/doc'}]]) {
        page.results=results;
        assert.equal((await read('seller')).state,'review');
    }
    page.results=[tx];
    const order=await read('seller');
    assert.equal(order.state,'label');
    assert.equal(order.label.pdf,tx.label_url);
    assert.equal(order.label.qr,tx.qr_code_url);
    assert.equal((await read('first')).label.qr,undefined);
    assert.equal((await act('seller','testLabel')).status,409);
    assert.equal(requests.filter(([,method])=>method==='POST').length,1);
    assert.ok(requests.slice(1).every(([url,m])=>m==='GET' && url.includes('/transactions/?object_created_gte=')));
});

test('a rejected Shippo transaction allows only one seller-initiated retry at identical service and price',async t=>{
    let price=500, service='USPS Ground Advantage', purchases=0, lookups=0;
    const services={mode:'sandbox',account:async()=>'acct_test',ready:async()=>true,
        rate:async()=>({id:'rate'+purchases,shipping:price,service}),
        checkout:async()=>({id:'cs_test_retry',url:'https://checkout.stripe.com/test'}),
        retrieve:async()=>({id:'cs_test_retry',livemode:false,mode:'payment',currency:'usd',payment_status:'paid',
            amount_total:3000,client_reference_id:input.id,metadata:{order:input.id,recipient:'acct_test'}}),
        label:async()=>{purchases++;throw Error('rejected');},
        recover:async()=>{lookups++;return null;}};
    const {act,input,read}=await reservation(t,services);
    await act('seller','testSetup');
    input.id=(await act('seller','testQuote',parcel)).body.order.id;
    await act('seller','testApprove');
    await act('first','testPay',{total:3000});
    input.deadline=(await read('seller')).deadline;
    assert.equal((await act('seller','testLabel')).status,409);
    assert.equal((await read('first')).state,'review');
    assert.equal(lookups,0);
    price++;
    assert.equal((await read('seller')).state,'review');
    price--;
    service='USPS Priority Mail';
    assert.equal((await read('seller')).state,'review');
    service='USPS Ground Advantage';
    const retry=await read('seller');
    assert.equal(retry.state,'paid');
    assert.equal(retry.quote.total,3000);
    assert.equal(retry.quote.requoted,true);
    assert.equal((await read('first')).quote.requoted,undefined);
    assert.equal(purchases,1);
    assert.equal((await act('first','testLabel')).status,409);
    assert.equal((await act('seller','testLabel')).status,409);
    assert.equal((await read('seller')).state,'review');
    assert.equal((await act('seller','testLabel')).status,409);
    assert.equal(purchases,2);
});

async function readyPayout(t,accept=true) {
    let session, transfer, payout, input;
    const calls=[],ctx={stripeAccount:'acct_seller'};
    const caps={stripe_transfers:{status:'active'},payouts:{status:'active'}};
    const client={
        v2:{core:{accounts:{retrieve:async()=>({id:ctx.stripeAccount,livemode:false,identity:{country:'us'},
            configuration:{recipient:{capabilities:{stripe_balance:caps}}}})}}},
        checkout:{sessions:{retrieve:async()=>session}},
        transfers:{
            create:async(params,opts)=>{
                calls.push(['transfer',params,opts]);
                transfer={...params,id:'tr_test',livemode:false,amount_reversed:0,reversed:false};
                return transfer;
            },
            retrieve:async id=>id===transfer.id?transfer:null,
        },
        balance:{retrieve:async(_,options)=>{
            assert.deepEqual(options,ctx);
            return {livemode:false,available:[{currency:'usd',amount:2233}]};
        }},
        payouts:{
            create:async(params,opts)=>{
                calls.push(['payout',params,opts]);
                payout={...params,id:'po_test',livemode:false,type:'bank_account',automatic:false,status:'pending'};
                return payout;
            },
            retrieve:async(id,_,options)=>{
                assert.deepEqual(options,ctx);
                return id===payout.id?payout:null;
            },
        },
    };
    const services={...testServices(sandbox,'https://preview.vercel.app',{client}),
        account:async()=>ctx.stripeAccount,rate:sim.rate,scan:async()=>{},label:async()=>({transaction:'test_tx',tracking:'demo'}),
        checkout:async id=>{
            session={id:'cs_test_payout',livemode:false,mode:'payment',currency:'usd',payment_status:'paid',
                status:'complete',amount_total:3000,client_reference_id:id,metadata:{order:id,recipient:ctx.stripeAccount},
                payment_intent:{id:'pi_test',livemode:false,status:'succeeded',currency:'usd',amount_received:3000,
                    transfer_group:'sf-test-'+id,latest_charge:{id:'ch_test',payment_intent:'pi_test',livemode:false,
                        currency:'usd',paid:true,captured:true,amount_captured:3000,amount_refunded:0,disputed:false}}};
            return {id:session.id,url:'https://checkout.stripe.com/test'};
        }};
    const fixture=await reservation(t,services);
    const {read,act}=fixture;
    input=fixture.input;
    assert.equal((await act('seller','testSetup')).body.ready,true);
    input.id=(await act('seller','testQuote',parcel)).body.order.id;
    await act('seller','testApprove');
    await act('first','testPay',{total:3000});
    input.deadline=(await read('seller')).deadline;
    assert.equal((await act('seller','testPayout')).status,409);
    assert.equal((await act('seller','testLabel')).status,200);
    assert.equal((await act('seller','testPayout')).status,409);
    if (accept) {
        assert.equal((await act('seller','testTransit')).status,200);
        assert.equal((await act('seller','testDelivered')).status,200);
        assert.equal((await act('first','testAcceptDelivery')).status,200);
    }
    return {...fixture,session,client,calls,caps,services,getPayout:()=>payout};
}

test('Connect uses the paid charge, quoted proceeds and seller bank scope once, then verifies status',async t=>{
    const {input,act,read,calls,getPayout}=await readyPayout(t);
    assert.equal((await act('first','testPayout')).status,409);
    assert.equal((await act('second','testPayout')).status,409);
    assert.equal((await act('seller','testFunds')).status,409);
    assert.equal(calls.length,0);
    const result=await act('seller','testPayout',{amount:1,recipient:'acct_wrong'});
    assert.equal(result.status,200);
    assert.equal(result.body.report.status,'pending');
    assert.equal(calls.length,2);
    assert.deepEqual(calls[0][1],{amount:2233,currency:'usd',destination:'acct_seller',source_transaction:'ch_test',
        metadata:{order:input.id},transfer_group:'sf-test-'+input.id});
    assert.equal(calls[0][2].idempotencyKey,'sf-test-transfer-'+input.id);
    assert.equal(calls[1][2].stripeAccount,'acct_seller');
    assert.equal(calls[1][1].amount,2233);
    assert.equal(calls[1][2].idempotencyKey,'sf-test-payout-'+input.id);
    assert.equal((await read('first')).disbursement,undefined);
    assert.equal((await act('first','testEnd')).status,409);
    assert.equal((await act('seller','testPayout')).body.report.status,'pending');
    getPayout().status='paid';
    assert.equal((await act('seller','testFunds')).body.report.status,'paid');
    assert.equal((await read('seller')).disbursement.amount,2233);
    assert.equal(calls.length,2);
    assert.equal((await act('seller','testEnd')).status,200);
});

test('Connect rejects unsafe charges and inactive payouts, resumes after transfer without creating it twice',async t=>{
    const {session,act,client,caps,calls,read}=await readyPayout(t);
    const charge=session.payment_intent.latest_charge;
    for (const patch of [{livemode:true},{disputed:true},{amount_refunded:100},{amount_captured:2},{currency:'cad'}]) {
        session.payment_intent.latest_charge={...charge,...patch};
        assert.equal((await act('seller','testPayout')).status,503);
    }
    session.payment_intent.latest_charge=charge;
    caps.payouts.status='restricted';
    assert.equal((await act('seller','testPayout')).status,409);
    assert.equal(calls.length,0);
    caps.payouts.status='active';
    const balance=client.balance;
    client.balance={retrieve:async()=>({livemode:false,available:[]})};
    assert.equal((await act('seller','testPayout')).body.report.status,'transferred');
    assert.equal((await act('seller','testFunds')).body.report.bankPayout,false);
    assert.equal((await read('seller')).disbursement.status,'transferred');
    assert.equal(calls.length,1);
    client.balance=balance;
    assert.equal((await act('seller','testPayout')).body.report.status,'pending');
    assert.deepEqual(calls.map(x=>x[0]),['transfer','payout']);
});

test('Only the seller can see test bank controls and neither party can close mid-payout',async t=>{
    const {act,input,getPayout}=await readyPayout(t);
    async function view(who) {
        const panel=checkoutPanel({
            trade:(action,fields)=>act(who,action,fields).then(r=>r.body),
            btn:(action,label)=>'<button>'+label+'</button>',mode:()=>'sandbox',
            esc:String,thumb:()=>'',money:n=>'$'+(n/100).toFixed(2),when:String,
        });
        await panel.act('testListing',input.ref);
        return panel.detail();
    }
    assert.match(await view('seller'),/Run test payout/);
    assert.doesNotMatch(await view('first'),/payout|22\.33/i);
    await act('seller','testPayout');
    const pending=await view('seller');
    assert.match(pending,/Check payout status/);
    assert.doesNotMatch(pending,/End test|Run test payout/);
    const buyer=await view('first');
    assert.match(buyer,/still processing/);
    assert.doesNotMatch(buyer,/End test|payout|22\.33/i);
    for (const who of ['seller','first']) assert.equal((await act(who,'testEnd')).status,409);
    getPayout().status='paid';
    await act('seller','testFunds');
    const paid=await view('seller');
    assert.match(paid,/Stripe confirmed the test bank payout/);
    assert.match(paid,/End test/);
    assert.doesNotMatch(paid,/Run test payout|Resume test payout/);
    assert.doesNotMatch(await view('first'),/payout|22\.33/i);
    assert.match(await view('first'),/End test/);
});

test('Unconfirmed transfers reuse a single request key and stale retries require review',async t=>{
    const {act,client,calls,db}=await readyPayout(t);
    const create=client.transfers.create;
    client.transfers.create=async(...args)=>{
        await create(...args);
        throw Error('Lost transfer response');
    };
    assert.equal((await act('seller','testPayout')).status,503);
    assert.equal((await act('seller','testFunds')).body.report.status,'initiated');
    assert.equal((await act('seller','testPayout')).status,503);
    assert.deepEqual(calls[0],calls[1]);
    db.exec('UPDATE sf_test_disbursements SET created=unixepoch()-86400');
    client.transfers.create=create;
    assert.equal((await act('seller','testPayout')).status,409);
    assert.equal(calls.length,2);
});

for (const kind of ['listing','offer']) test(kind+' delivery reviews only the reserved items and keeps both inventories unchanged',async t=>{
    const {input,act,db,read,stock,call}=await reservation(t,sim,kind);
    input.id=(await act('seller','testQuote',parcel)).body.order.id;
    await act('seller','testApprove');
    await act('first','testPay',{total:3000});
    input.deadline=(await read('first')).deadline;
    assert.equal((await act('seller','testTransit')).status,409);
    await act('seller','testLabel');
    assert.equal((await act('first','testTransit')).status,409);
    assert.equal((await act('seller','testDelivered')).status,409);
    const steps=await Promise.all([act('seller','testTransit'),act('seller','testTransit')]);
    assert.deepEqual(steps.map(r=>r.status).sort(),[200,409]);
    assert.equal((await act('first','testAcceptDelivery')).status,409);
    assert.equal((await act('first','testIssue',{reason:'wrong'})).status,409);
    assert.equal((await act('seller','testEnd')).status,409);
    assert.equal((await act('first','testDelivered')).status,409);
    assert.equal((await act('seller','testDelivered')).status,200);
    const {inspection,delivery}=await read('first');
    assert.ok(delivery.delivered>=delivery.transit);
    assert.doesNotMatch(JSON.stringify(inspection),/Secret|fingerprint|lotId|copyId|"item"/);
    if (kind==='offer') {
        assert.equal(inspection.units,3);
        assert.equal(inspection.lines[0].key,key);
        assert.equal(inspection.lines[0].qty,3);
    } else {
        assert.equal(inspection.owned,version.units-1);
        assert.deepEqual(inspection.lines,[{key,qty:1}]);
    }
    for (const who of ['second','seller']) {
        assert.equal((await act(who,'testAcceptDelivery')).status,409);
        assert.equal((await act(who,'testIssue',{reason:'missing'})).status,409);
    }
    assert.equal((await act('first','testResolveIssue')).status,409);
    assert.equal((await act('first','testAcceptDelivery',{id:randomUUID()})).status,409);
    const concurrent=await Promise.all([act('first','testAcceptDelivery'),act('first','testIssue',{reason:'damaged'})]);
    assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
    const events=db.prepare('SELECT event, source FROM sf_test_delivery_events ORDER BY rowid').all();
    assert.deepEqual(events.map(r=>r.source),['simulate','simulate','buyer']);
    if (events[2].event==='issue') await act('first','testResolveIssue');
    assert.equal((await act('first','testEnd')).status,200);
    assert.equal((await act('seller','testDelivered')).status,409);
    assert.deepEqual((await call('seller','GET')).body.stock,stock);
    assert.deepEqual((await call('first','GET')).body.stock,blank());
});

test('Buyer review holds a test payout across stale tabs and keeps evidence after resolution',async t=>{
    const {services,act,read,calls,db}=await readyPayout(t,false);
    let scans=0;
    services.scan=async()=>{scans++;throw Error('private provider details');};
    const failed=await act('seller','testTransit');
    assert.equal(failed.status,503);
    assert.doesNotMatch(failed.body.error,/private/);
    assert.equal((await read('first')).delivery.transit,null);
    services.scan=async event=>{assert.ok(['transit','delivered'].includes(event));scans++;};
    assert.equal((await act('seller','testTransit')).status,200);
    assert.equal((await act('seller','testDelivered')).status,200);
    assert.equal(scans,3);
    assert.equal((await act('seller','testPayout',{accepted_at:1})).status,409);
    for (const reason of ['__proto__','constructor','a@example.com','',null])
        assert.equal((await act('first','testIssue',{reason})).status,409);
    assert.equal((await act('first','testIssue',{reason:'not_received'})).status,200);
    assert.equal((await act('first','testAcceptDelivery')).status,409);
    assert.equal((await act('seller','testResolveIssue')).status,409);
    assert.equal((await act('seller','testEnd')).status,409);
    assert.equal((await act('seller','testPayout')).status,409);
    assert.equal(calls.length,0);
    assert.equal((await read('seller')).delivery.reason,'not_received');
    assert.equal((await act('first','testResolveIssue')).status,200);
    assert.equal((await act('first','testIssue',{reason:'missing'})).status,409);
    assert.equal((await act('seller','testPayout')).status,200);
    assert.equal(calls.length,2);
    const records=db.prepare('SELECT event,source FROM sf_test_delivery_events ORDER BY rowid').all();
    assert.deepEqual(records.map(e=>e.event),['transit','delivered','issue','accepted']);
    assert.deepEqual(records.map(e=>e.source),['shippo','shippo','buyer','buyer']);
});

test('Shippo scan requests use only documented test fixtures and reject mismatched responses',async()=>{
    let patch={},count=0;
    const send=async(url,opts)=>{
        assert.equal(opts.method,'GET');
        assert.equal(opts.body,undefined);
        assert.equal(opts.redirect,'error');
        assert.match(url,/^https:\/\/api\.goshippo\.com\/tracks\/shippo\/SHIPPO_(TRANSIT|DELIVERED)\/$/);
        count++;
        const number=url.split('/').at(-2);
        return Response.json({carrier:'shippo',tracking_number:number,tracking_status:{status:number.slice(7)},...patch});
    };
    const service=testServices(sandbox,'https://preview.vercel.app',{send,client:{}});
    await assert.rejects(service.scan('arbitrary'));
    await service.scan('transit');
    await service.scan('delivered');
    assert.equal(count,2);
    for (patch of [{test:false},{tracking_number:'other'},{carrier:'usps'},{tracking_status:{status:'TRANSIT'}}]) {
        await assert.rejects(service.scan('delivered'));
    }
});

async function paidTestOrder(t,kind='listing') {
    const f=await reservation(t,sim,kind);
    f.input.id=(await f.act('seller','testQuote',parcel)).body.order.id;
    await f.act('seller','testApprove');
    f.input.deadline=(await f.act('first','testPay',{total:3000})).body.order.deadline;
    return f;
}

async function dispute(f) {
    for (const action of ['testLabel','testTransit','testDelivered'])
        assert.equal((await f.act('seller',action)).status,200,action);
    assert.equal((await f.act('first','testIssue',{reason:'wrong'})).status,200);
}

for (const kind of ['listing','offer']) test(kind+' refunds, notifications and history are scoped to parties',async t=>{
    const f=await paidTestOrder(t,kind);
    const {act,read,db,call,stock}=f;
    assert.equal((await act('seller','testLabel')).status,200);
    assert.equal((await act('second','testCancel')).status,409);
    assert.equal((await act('first','testCancel',{amount:1})).status,200);
    assert.equal((await act('first','testCancel')).status,409);
    assert.equal((await act('first','testReceipt')).status,200);
    assert.equal((await act('second','testReceipt')).status,409);
    assert.equal((await act('first','testOrders')).body.rows.length,0);
    const buyer=(await act('first','testOrders')).body;
    const receipt=buyer.history[0];
    assert.equal(receipt.status,'succeeded');
    assert.equal(receipt.postage,'succeeded');
    assert.equal(receipt.amount,3000);
    assert.equal(receipt.delta,null);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM sf_test_moves').get().n,0);
    assert.equal((await act('second','testOrders')).body.notices.length,0);
    assert.ok(buyer.notices.some(n=>n.event==='refund_succeeded' && n.unread));
    assert.equal((await act('first','testRead',{through:buyer.notices[0].id})).status,200);
    assert.ok((await act('first','testOrders')).body.notices.every(n=>!n.unread));
    assert.ok((await act('seller','testOrders')).body.notices.every(n=>n.unread));
    assert.deepEqual((await call('seller','GET')).body.stock,stock);
    assert.deepEqual((await call('seller','GET')).body.reserved,[]);
    assert.equal(await read('first'),undefined);
});

for (const ruling of ['testRuleRefund','testRuleRelease']) test(ruling+' is independent, irreversible and reconciles both test inventories',async t=>{
    const f=await paidTestOrder(t,'offer');
    const {act,db,stock,call}=f;
    await dispute(f);
    assert.equal((await act('first','testCancel')).status,409);
    assert.equal((await act('first','testEnd')).status,409);
    assert.equal((await act('first','testEscalate')).status,200);
    for (const who of ['first','seller','second']) assert.equal((await act(who,ruling)).status,409);
    db.exec("INSERT INTO sf_test_reviewers VALUES('second'),('seller'),('first')");
    for (const who of ['first','seller']) assert.equal((await act(who,ruling)).status,409);
    assert.equal((await act('first','testResolveIssue')).status,409);
    assert.equal((await act('seller','testRefund')).status,409);
    const reviews=(await act('second','testOrders')).body.reviews;
    assert.equal(reviews.length,1);
    assert.equal(reviews[0].units,3);
    assert.doesNotMatch(JSON.stringify(reviews),/Secret|tracking|\.pdf|@|acct_|picks/);
    assert.equal((await act('second',ruling)).status,200);
    assert.equal((await act('second',ruling)).status,409);
    assert.equal((await act('second','testOrders')).body.reviews.length,0);
    const buyer=(await act('first','testReceipt')).body.receipt;
    const seller=(await act('seller','testReceipt')).body.receipt;
    assert.equal(buyer.issue_reason,'wrong');
    if (ruling==='testRuleRelease') {
        assert.equal(buyer.delta,3);
        assert.equal(seller.delta,-3);
        assert.equal((await act('seller','testEnd')).status,200);
    } else {
        assert.equal(buyer.status,'succeeded');
        assert.equal(buyer.delta,null);
        assert.equal(seller.delta,null);
    }
    assert.deepEqual((await call('seller','GET')).body.stock,stock);
    assert.deepEqual((await call('first','GET')).body.stock,blank());
});

test('Resolved partial kit creates one balanced test receipt and no persistent collection edits',async t=>{
    const f=await paidTestOrder(t);
    await dispute(f);
    assert.equal((await f.act('first','testResolveIssue')).status,200);
    assert.equal((await f.act('seller','testRefund')).status,409);
    assert.equal((await f.act('first','testResolveIssue')).status,409);
    assert.equal((await f.act('seller','testEnd')).status,200);
    const buyer=(await f.act('first','testReceipt')).body.receipt;
    assert.equal(buyer.delta,version.units-1);
    assert.deepEqual(buyer.contents.lines,[{key,qty:1}]);
    assert.equal(f.db.prepare('SELECT SUM(delta) AS d FROM sf_test_inventory').get().d,0);
    assert.equal(f.db.prepare('SELECT count(*) AS n FROM sf_test_moves').get().n,1);
});

test('Seller can resolve a delivery complaint by full refund without reusing the shipped label',async t=>{
    const f=await paidTestOrder(t);
    await dispute(f);
    assert.equal((await f.act('first','testRefund')).status,409);
    assert.equal((await f.act('seller','testRefund')).status,200);
    const r=(await f.act('seller','testReceipt')).body.receipt;
    assert.equal(r.status,'succeeded');
    assert.equal(r.postage,'none');
    assert.equal(r.delta,null);
});

test('Stripe retries use one refund key, matching paid charge and amount, then reconcile Shippo separately',async t=>{
    const {act,client,services,session,input,db}=await readyPayout(t,false);
    let response, status='pending';
    const requests=[],labels=[];
    client.refunds={
        create:async(data,opts)=>{
            requests.push({data,opts});
            response={...data,object:'refund',id:'re_test',currency:'usd',status};
            // Simulate a lost response after Stripe booked the refund.
            session.payment_intent.latest_charge.amount_refunded=3000;
            if (requests.length===1) throw Error('private');
            return response;
        },
        retrieve:async id=>{assert.equal(id,'re_test');return {...response,status};},
    };
    services.voidLabel=async(tx,id)=>{
        labels.push([tx,id]);
        return {id:'shippo_ref',status:id?'succeeded':'queued'};
    };
    const lost=await act('first','testCancel',{amount:1,charge:'ch_wrong'});
    assert.equal(lost.status,503);
    assert.doesNotMatch(lost.body.error,/private/);
    assert.equal((await act('seller','testTransit')).status,409);
    assert.equal((await act('first','testEnd')).status,409);
    assert.equal((await act('seller','testLinks')).status,409);
    assert.equal((await act('first','testRetryRefund')).body.order.refund.status,'pending');
    assert.equal(requests.length,2);
    assert.deepEqual(requests[0],requests[1]);
    assert.deepEqual(requests[0],{data:{charge:'ch_test',amount:3000,metadata:{order:input.id}},
        opts:{idempotencyKey:'sf-test-refund-'+input.id}});
    assert.equal(labels.length,0);
    status='succeeded';
    assert.equal((await act('first','testRetryRefund')).body.order.refund.postage,'queued');
    assert.equal((await act('first','testResume')).body.refresh,true);
    assert.deepEqual(labels,[['test_tx',null],['test_tx','shippo_ref']]);
    assert.equal(db.prepare('SELECT state FROM sf_test_orders').get().state,'closed');
    assert.equal((await act('first','testResume')).status,409);
    assert.equal((await act('second','testResume')).status,409);
    assert.equal(requests.length,2);
    assert.equal((await act('first','testReceipt')).body.receipt.postage,'succeeded');
});

test('Refund response binding rejects live, wrong charge, wrong metadata or amount and duplicate label refunds',async t=>{
    const {client,act,services,input}=await readyPayout(t,false);
    let patch, attempts=0;
    client.refunds={create:async data=>({...data,object:'refund',currency:'usd',id:'re_1',status:'succeeded',...patch})};
    services.voidLabel=async()=>{attempts++;throw Error('timeout');};
    for (patch of [{livemode:true},{livemode:null},{object:'charge'},{object:undefined},{charge:'ch_else'},{metadata:{order:'wrong'}},{amount:2},{currency:'eur'}]) {
        const action=patch.livemode?'testCancel':'testRetryRefund';
        assert.equal((await act('first',action)).status,503);
        assert.equal(attempts,0);
    }
    patch={metadata:{order:input.id}};
    assert.equal((await act('first','testRetryRefund')).body.closed,true);
    assert.equal((await act('first','testReceipt')).body.receipt.postage,'review');
    assert.equal((await act('first','testResume')).status,409);
    assert.equal(attempts,1);
});

test('Shippo test refund adapter submits original label once and reads the corresponding refund',async()=>{
    let patch={};
    const requests=[];
    const send=async(url,opts)=>{
        requests.push([url,opts.method,opts.body]);
        return Response.json({test:true,transaction:'tx_test',object_id:'rf_test',status:opts.body?'QUEUED':'SUCCESS',...patch});
    };
    const service=testServices(sandbox,'https://preview.vercel.app',{send,client:{}});
    const started=await service.voidLabel('tx_test');
    assert.equal(started.status,'queued');
    assert.equal((await service.voidLabel('tx_test',started.id)).status,'succeeded');
    assert.deepEqual(requests,[
        ['https://api.goshippo.com/refunds/','POST',JSON.stringify({transaction:'tx_test',async:false})],
        ['https://api.goshippo.com/refunds/rf_test/','GET',undefined]]);
    for (patch of [{test:false},{transaction:'other'},{object_id:'another'}])
        await assert.rejects(service.voidLabel('tx_test','rf_test'));
});

test('Stripe session cancellation never expires a paid, live or mismatched session',async()=>{
    const row={id:'order',session:'cs_test_unpaid'};
    const session={id:row.session,livemode:false,client_reference_id:row.id,metadata:{order:row.id},payment_status:'unpaid',status:'open'};
    let count=0, patch;
    const client={checkout:{sessions:{
        retrieve:async()=>({...session,...patch}),
        expire:async(id,params,opts)=>{
            count++;
            assert.equal(id,session.id);
            assert.equal(opts.idempotencyKey,'sf-expire-order');
            return {...session,status:'expired'};
        },
    }}};
    const services=testServices(sandbox,'https://preview.vercel.app',{client});
    for (patch of [{livemode:true},{metadata:{}},{id:'other'},{status:'complete'},{payment_status:'paid'}])
        assert.equal(await services.expire(row),false);
    patch={};
    assert.equal(await services.expire(row),true);
    patch={status:'expired'};
    assert.equal(await services.expire(row),true);
    assert.equal(count,1);
});

test('Independent decision can retry the same test charge from order history', async t=>{
    const {act,db,client,input}=await readyPayout(t,false);
    db.exec("INSERT INTO sf_test_reviewers VALUES('second')");
    for (const step of ['testTransit','testDelivered']) await act('seller',step);
    await act('first','testIssue',{reason:'missing'});
    await act('seller','testEscalate');
    let attempts=0;
    client.refunds={create:async data=>{
        attempts++;
        if (attempts===1) throw Object.assign(Error('forbidden'),{statusCode:403});
        return {...data,object:'refund',id:'re_test',status:'succeeded',currency:'usd',livemode:false};
    }};
    const first=await act('second','testRuleRefund');
    assert.equal(first.status,503);
    assert.match(first.body.error,/permissions for Charges and Refunds \(Write\)/);
    assert.doesNotMatch(first.body.error,/forbidden/);
    assert.equal((await act('second','testRuleRelease')).status,409);
    assert.equal((await act('first','testResume')).status,200);
    assert.equal(attempts,2);
    const receipt=(await act('first','testReceipt',{id:input.id})).body.receipt;
    assert.equal(receipt.amount,3000);
    assert.equal(receipt.state,'closed');
    assert.equal(receipt.status,'succeeded');
});

test('Unquoted reservations, hidden estimates and unpaid quotes cancel without payment or shipment',async t=>{
    for (const stage of ['reserved','estimate','quoted']) {
        const f=await reservation(t);
        if (stage!=='reserved') {
            const id=(await f.act('seller','testQuote',parcel)).body.order.id;
            if (stage==='quoted') { f.input.id=id;await f.act('seller','testApprove'); }
        }
        assert.equal((await f.act('first','testCancel')).status,200);
        assert.equal((await f.act('first','testOrders')).body.rows.length,0);
        assert.equal(f.db.prepare('SELECT COUNT(*) n FROM sf_test_refunds').get().n,0);
    }
});

const connectSecret='whsec_connect_test';
function sender(f) {
    const stripe=new Stripe(sandbox.STUDFORGE_STRIPE_TEST_KEY);
    const client={...f.client,webhooks:stripe.webhooks};
    const services=testServices({...sandbox,STUDFORGE_STRIPE_TEST_CONNECT_WEBHOOK:connectSecret},
        'https://preview.vercel.app',{client});
    return async(event,{connected=!!event.account,secret=connected?connectSecret:sandbox.STUDFORGE_STRIPE_TEST_WEBHOOK,
        host=new URL(origin).host,scope=origin,raw,config=services}={})=>{
        const payload=JSON.stringify(event);
        const signature=stripe.webhooks.generateTestHeaderString({payload,secret});
        const req=new Request(origin+'/api/studforge/test-webhook'+(connected?'?connect=1':''),{
            method:'POST',headers:{host,'stripe-signature':signature},body:raw??payload,
        });
        return (await testWebhook(req,f.q,scope,config)).status;
    };
}
function bankEvent(f) {
    return {id:'evt_test',type:'payout.paid',account:'acct_seller',livemode:false,
        data:{object:{...f.getPayout(),object:'payout',status:'paid'}}};
}

test('Signed test updates require the right endpoint, connected account, signature, origin and object',async t=>{
    const f=await readyPayout(t);
    await f.act('seller','testPayout');
    const send=sender(f), event=bankEvent(f);
    assert.equal(testServices({...sandbox,STUDFORGE_STRIPE_TEST_CONNECT_WEBHOOK:sandbox.STUDFORGE_STRIPE_TEST_WEBHOOK},
        'https://preview.vercel.app'),null);
    assert.equal(await send(event,{config:sim}),404);
    assert.equal(await send(event,{config:f.services}),404);
    assert.equal(await send(event,{secret:sandbox.STUDFORGE_STRIPE_TEST_WEBHOOK}),400);
    assert.equal(await send(event,{host:'other.example.org'}),404);
    assert.equal(await send(event,{raw:' '.repeat(262145)}),400);
    assert.equal(await send(event,{raw:JSON.stringify(event)+' '}),400);
    f.getPayout().status='paid';
    assert.equal(await send(event,{connected:false}),204);
    assert.equal(await send(event,{scope:'https://other.example.org',host:'other.example.org'}),204);
    for (const patch of [{livemode:true},{account:'acct_else'},{account:undefined},{type:'charge.updated'}])
        assert.equal(await send({...event,...patch},{connected:true}),204);
    for (const patch of [{id:'po_unknown'},{object:'charge'},{livemode:true},{amount:2},{currency:'gbp'},
        {metadata:{order:f.input.id,transfer:'tr_other'}}])
        assert.equal(await send({...event,data:{object:{...event.data.object,...patch}}}),204);
    assert.equal((await f.read('seller')).disbursement.status,'pending');
    assert.equal(await send(event),204);
    assert.equal((await f.read('seller')).disbursement.status,'paid');
    assert.equal(f.calls.length,2);
});

test('Payout events read current status and reconcile a late bank failure even after closure exactly once',async t=>{
    const f=await readyPayout(t);
    await f.act('seller','testPayout');
    const send=sender(f), event=bankEvent(f);
    // A signed paid event is not proof of payment. Verify the current test record.
    assert.equal(await send(event),204);
    assert.equal((await f.read('seller')).disbursement.status,'pending');
    f.getPayout().status='paid';
    assert.equal(await send(event),204);
    f.getPayout().status='pending';
    assert.equal((await f.act('seller','testFunds')).body.report.status,'paid');
    assert.equal((await f.act('seller','testEnd')).status,200);
    f.getPayout().status='failed';
    const failure={...event,id:'evt_failure',type:'payout.failed'};
    assert.deepEqual(await Promise.all([send(failure),send(failure)]),[204,204]);
    f.getPayout().status='paid';
    assert.equal(await send(event),204);
    const seller=(await f.act('seller','testOrders')).body;
    assert.equal(seller.history[0].bank_status,'failed');
    assert.equal(seller.notices.filter(n=>n.event==='payout_failed').length,1);
    const buyer=(await f.act('first','testOrders')).body;
    assert.equal(buyer.history[0].bank_status,undefined);
    assert.ok(!buyer.notices.some(n=>n.event.startsWith('payout_')));
    assert.equal(f.db.prepare('SELECT count(*) n FROM sf_test_moves').get().n,1);
    assert.equal(f.calls.length,2);
});

test('Receipt checks are read-only, private, and available after the reservation is closed',async t=>{
    const f=await readyPayout(t);
    await f.act('seller','testPayout');
    f.getPayout().status='paid';
    await f.act('seller','testFunds');
    await f.act('seller','testEnd');
    const buyer=(await f.act('first','testReceipt')).body.receipt;
    assert.deepEqual(buyer.bill,{items:2500,shipping:500,total:3000});
    assert.equal(buyer.check,undefined);
    for (const who of ['first','second'])
        assert.equal((await f.act(who,'testReconcile',{kind:'payout'})).status,409);
    assert.equal((await f.act('seller','testReconcile',{kind:'refund'})).status,409);
    const seller=(await f.act('seller','testReceipt')).body.receipt;
    assert.equal(seller.check,'payout');
    assert.equal(seller.bill.seller.proceeds,2233);
    assert.doesNotMatch(JSON.stringify(seller),/acct_|cs_test|tr_test|po_test|ch_test|test_tx/);
    const panel=checkoutPanel({trade:(action,data)=>f.act('seller',action,data).then(r=>r.body),
        btn:(action,label)=>'<button>'+label+'</button>',mode:()=>'sandbox',
        esc:String,thumb:()=>'',money:n=>'$'+(n/100).toFixed(2),when:String});
    await panel.act('testOrders');
    await panel.act('testReceipt',0);
    assert.match(panel.list(),/Bank payout paid/);
    f.getPayout().status='failed';
    await panel.act('testReconcile');
    assert.match(panel.list(),/Bank payout failed/);
    assert.match(panel.list(),/Needs review/);
    assert.match(panel.list(),/Checked against Stripe/);
    assert.equal(f.calls.length,2);
});

test('Payout verification failures are retryable, never commit an unverified response or disclose errors',async t=>{
    const f=await readyPayout(t);
    await f.act('seller','testPayout');
    const send=sender(f), event=bankEvent(f);
    f.client.payouts.retrieve=async()=>{throw Error('private');};
    assert.equal(await send(event),503);
    const result=await f.act('seller','testReconcile',{kind:'payout'});
    assert.equal(result.status,503);
    assert.doesNotMatch(result.body.error,/private/);
    f.client.payouts.retrieve=async()=>({...f.getPayout(),livemode:true,status:'paid'});
    assert.equal(await send(event),503);
    assert.equal((await f.read('seller')).disbursement.status,'pending');
    assert.equal(f.calls.length,2);
});

test('Signed platform refunds repair a missing response without another refund or postage request',async t=>{
    const f=await readyPayout(t,false);
    let current,creates=0,labels=0;
    f.client.refunds={create:async data=>{
        creates++;
        current={...data,object:'refund',id:'re_test',currency:'usd',status:'succeeded'};
        throw Error('lost response');
    },retrieve:async id=>{assert.equal(id,'re_test');return current;}};
    f.services.voidLabel=async()=>{labels++;return {id:'sample',status:'succeeded'};};
    assert.equal((await f.act('first','testCancel')).status,503);
    const send=sender(f),event={livemode:false,id:'evt_refund',type:'refund.updated',data:{object:{...current}}};
    assert.equal(await send({...event,account:'acct_seller'}),204);
    assert.equal(await send(event,{secret:connectSecret}),400);
    for (const patch of [{amount:1},{charge:'ch_other'},{currency:'cad'},{livemode:true},{object:'payout'}])
        assert.equal(await send({...event,data:{object:{...current,...patch}}}),204);
    assert.equal((await f.read('seller')).refund.status,'requested');
    assert.equal((await f.act('first','testReconcile',{kind:'refund'})).status,409);
    assert.equal(await send(event),204);
    assert.equal(await send(event),204);
    assert.equal((await f.read('first')).refund.status,'succeeded');
    const desk=(await f.act('first','testOrders')).body;
    assert.equal(desk.history[0].postage,'requested');
    assert.equal(labels,0);
    assert.equal((await f.act('seller','testResume')).status,200);
    assert.equal(labels,1);
    assert.equal(creates,1);
    assert.equal((await f.act('second','testReconcile',{kind:'refund'})).status,409);
    const receipt=(await f.act('first','testReconcile',{kind:'refund'})).body.receipt;
    assert.equal(receipt.status,'succeeded');
    assert.equal(receipt.check,'refund');
    assert.equal(receipt.bill.total,receipt.amount);
    current.status='pending';
    assert.equal(await send(event),204);
    assert.equal((await f.act('seller','testReceipt')).body.receipt.status,'succeeded');
    current.status='failed';
    assert.equal(await send({...event,type:'refund.failed'}),204);
    assert.equal((await f.act('first','testReceipt')).body.receipt.status,'failed');
    assert.equal(creates,1);
    assert.equal(labels,1);
    assert.equal(f.db.prepare('SELECT count(*) n FROM sf_test_moves').get().n,0);
});

test('Failed bank payout blocks early close even from a stale tab and does not allow a replacement',async t=>{
    const f=await readyPayout(t);
    await f.act('seller','testPayout');
    f.getPayout().status='failed';
    await f.act('seller','testFunds');
    for (const who of ['seller','first']) {
        const order=await f.read(who);
        assert.equal(order.canClose,undefined);
        assert.equal(order.releaseBlocked,true);
        assert.equal((await f.act(who,'testEnd')).status,409);
    }
    assert.equal((await f.act('seller','testPayout')).body.report.status,'failed');
    assert.equal(f.calls.length,2);
});

test('Simulation receipts show a full return to zero and never suggest an external check',async t=>{
    const f=await paidTestOrder(t,'offer');
    await f.act('first','testCancel');
    const panel=checkoutPanel({trade:(action,data)=>f.act('first',action,data).then(r=>r.body),
        btn:(action,label)=>'<button>'+label+'</button>',mode:()=>'simulate',
        esc:String,thumb:()=>'',money:n=>'$'+(n/100).toFixed(2),when:String});
    await panel.act('testOrders');
    await panel.act('testReceipt',0);
    assert.match(panel.list(),/Refund including shipping/);
    assert.match(panel.list(),/Buyer total<\/dt><dd>\$0\.00/);
    assert.doesNotMatch(panel.list(),/proceeds|card fee|Check refund status|Check payout status/);
    assert.equal((await f.act('first','testReconcile',{kind:'refund'})).status,409);
});

import receiver from './events/receiver.mjs';
import sharp from 'sharp';
import { createHmac } from 'node:crypto';

function testReceiver(f) {
    const env={TEST_ORIGIN:origin,PLATFORM_SECRET:sandbox.STUDFORGE_STRIPE_TEST_WEBHOOK,CONNECT_SECRET:connectSecret,
        SHIPPO_SECRET:'sample-secret',TEST_DB:{
            prepare:sql=>({run:()=>f.q(sql),bind:(...args)=>({run:()=>f.q(sql,...args),all:async()=>({results:await f.q(sql,...args)})})}),
            batch:async list=>{for (const stmt of list) await stmt.bind().run();},
        }};
    const send=async (event,route='connect',secret=route==='connect'?env.CONNECT_SECRET:env.PLATFORM_SECRET)=>{
        const payload=JSON.stringify(event);
        const signature=Stripe.webhooks.generateTestHeaderString({payload,secret});
        return (await receiver.fetch(new Request('https://events.example.org/stripe/'+route,{
            method:'POST',headers:{'stripe-signature':signature},body:payload}),env)).status;
    };
    return {send,env};
}

test('separate test receiver checks signatures and queues only matching orders without personal data',async t=>{
    const f=await readyPayout(t);
    await f.act('seller','testPayout');
    const {send,env}=testReceiver(f);
    const event=bankEvent(f);
    event.data.object.name='private-name';
    const count=()=>f.db.prepare('SELECT count(*) AS n FROM sf_test_inbox').get().n;
    assert.equal(await send(event,'platform',env.CONNECT_SECRET),400);
    assert.equal(await send(event,'platform'),204);
    assert.equal(await send({...event,livemode:true}),204);
    env.TEST_ORIGIN='https://another.example.org';
    assert.equal(await send(event),204);
    assert.equal(count(),0);
    env.TEST_ORIGIN=origin;
    assert.equal(await send(event),204);
    assert.equal(await send(event),204);
    assert.equal(count(),1);
    const item=()=>f.db.prepare('SELECT * FROM sf_test_inbox').get();
    assert.doesNotMatch(item().payload,/private-name/);
    await f.act('second','testOrders');
    assert.equal(item().attempts,0);
    const original=f.services.refreshPayout;
    f.services.refreshPayout=async()=>{throw Error('temporary');};
    assert.equal((await f.act('first','testOrders')).status,200);
    assert.equal(item().attempts,1);
    assert.equal(item().handled,null);
    f.services.refreshPayout=original;
    f.getPayout().status='paid';
    f.db.exec('UPDATE sf_test_inbox SET retry=0');
    assert.equal((await f.read('seller')).disbursement.status,'paid');
    assert.equal(item().payload,'{}');
    assert.ok(item().handled);
    assert.equal(f.calls.length,2);
    const session={...f.session,object:'checkout.session',customer_email:'secret@example.org'};
    const platform={id:'evt_checkout',type:'checkout.session.completed',livemode:false,data:{object:session}};
    assert.equal(await send(platform,'platform'),204);
    assert.equal(count(),2);
    assert.doesNotMatch(f.db.prepare("SELECT payload FROM sf_test_inbox WHERE id='evt_checkout'").get().payload,/customer|secret|payment_intent/);
    await f.act('seller','testOrders');
    assert.equal(f.db.prepare('SELECT count(handled) AS n FROM sf_test_inbox').get().n,2);
    f.db.exec('UPDATE sf_test_inbox SET received=1');
    await receiver.scheduled({},env);
    assert.equal(count(),0);
});

test('signed test carrier scans ignore unknown labels, invalid signatures, duplicates and older scans',async t=>{
    const f=await readyPayout(t,false);
    const {env}=testReceiver(f);
    const tracking='9400100111111111111111';
    f.db.prepare("UPDATE sf_test_orders SET label=json_set(label,'$.tracking',?)").run(tracking);
    const send=async (status,age=0,number=tracking,testMode=true,secret=env.SHIPPO_SECRET)=>{
        const time=Math.floor(Date.now()/1000);
        const payload=JSON.stringify({event:'track_updated',test:testMode,
            data:{carrier:'usps',tracking_number:number,tracking_status:{status,status_date:new Date(Date.now()-age).toISOString()}}});
        const sig=createHmac('sha256',secret).update(time+'.'+payload).digest('hex');
        return (await receiver.fetch(new Request('https://events.example.org/shippo/tracking',{
            method:'POST',headers:{'shippo-auth-signature':'t='+time+',v1='+sig},body:payload}),env)).status;
    };
    assert.equal(await send('DELIVERED',0,tracking,true,'wrong'),400);
    assert.equal(await send('DELIVERED',0,tracking,false),204);
    assert.equal(await send('DELIVERED',0,tracking+'1'),204);
    assert.equal((await f.read('seller')).delivery.transit,null);
    assert.equal(await send('DELIVERED',60000),204);
    assert.equal((await f.read('first')).delivery.delivered,null);
    f.db.exec("UPDATE sf_test_orders SET paid=paid-120");
    assert.equal(await send('DELIVERED',45000),204);
    assert.equal((await f.read('first')).delivery.delivered,null);
    f.db.exec("UPDATE sf_test_notices SET created=created-60 WHERE event='label'");
    // Queue a valid scan, then collide the tracking number before it is processed.
    assert.equal(await send('DELIVERED',20000),204);
    f.db.exec(`INSERT INTO sf_test_orders(id,kind,ref,buyer,seller,mode,deadline,state,quote,paid,label)
        SELECT 'other',kind,'another',buyer,seller,mode,deadline,state,quote,paid,label FROM sf_test_orders`);
    assert.equal((await f.read('first')).delivery.delivered,null);
    f.db.exec("UPDATE sf_test_orders SET state='closed' WHERE id='other'");
    assert.equal(await send('FAILURE',10000),204);
    const d=(await f.read('seller')).delivery;
    assert.equal(d.exception,'failure');
    assert.ok(d.transit);
    assert.equal((await f.act('first','testCancel')).status,409);
    assert.equal(await send('DELIVERED',30000),204);
    assert.equal((await f.read('first')).delivery.delivered,null);
    assert.equal(await send('DELIVERED'),204);
    assert.ok((await f.read('first')).delivery.delivered);
    assert.equal(await send('RETURNED'),204);
    assert.equal((await f.read('first')).delivery.exception,undefined);
    assert.equal((await f.act('first','testAcceptDelivery')).status,200);
});

test('returned test package can be disputed before delivery and cannot be released to the seller',async t=>{
    const {act,db,read}=await paidTestOrder(t);
    db.exec("INSERT INTO sf_test_reviewers VALUES('second')");
    for (const action of ['testLabel','testTransit','testReturn']) assert.equal((await act('seller',action)).status,200);
    assert.equal((await read('first')).delivery.exception,'returned');
    assert.equal((await act('seller','testDelivered')).status,409);
    assert.equal((await act('first','testIssue',{reason:'wrong'})).status,409);
    assert.equal((await act('first','testIssue',{reason:'not_received'})).status,200);
    assert.equal((await act('first','testResolveIssue')).status,409);
    assert.equal((await act('first','testEscalate')).status,200);
    assert.equal((await act('second','testRuleRelease')).status,409);
    assert.equal((await act('second','testRuleRefund')).status,200);
    assert.equal((await act('first','testReceipt')).body.receipt.status,'succeeded');
    assert.ok((await act('seller','testOrders')).body.notices.some(n=>n.event==='returned'));
});

test('private case photos are sanitized, scoped, replaceable, expiring and deleted on resolution',async t=>{
    const f=await paidTestOrder(t);
    const {act,db}=f;
    db.exec("INSERT INTO sf_test_reviewers VALUES('second'),('seller')");
    const bytes=await sharp({create:{width:850,height:600,channels:3,background:'blue'}}).withMetadata().jpeg().toBuffer();
    const photo='data:image/jpeg;base64,'+bytes.toString('base64');
    assert.equal((await act('first','testPhoto',{photo})).status,409);
    await dispute(f);
    assert.equal((await act('first','testPhoto',{photo:'data:image/jpeg;base64,AA=='})).status,400);
    assert.equal((await act('first','testPhoto',{photo,confirm:false})).status,409);
    const result=await act('first','testPhoto',{photo});
    assert.equal(result.status,200);
    const cleaned=await sharp(Buffer.from(result.body.photos[0].photo.split(',')[1],'base64')).metadata();
    assert.equal(cleaned.width,720);
    assert.equal(cleaned.exif,undefined);
    assert.equal((await act('seller','testEvidence')).body.photos.length,0);
    assert.equal((await act('second','testEvidence')).status,409);
    await act('seller','testPhoto',{photo});
    await act('first','testEscalate');
    assert.equal((await act('seller','testEvidence')).body.photos.length,1);
    assert.equal((await act('second','testEvidence')).body.photos.length,2);
    assert.equal((await act('second','testPhoto',{photo})).status,409);
    assert.equal((await act('seller','testRemovePhoto')).body.photos.length,0);
    assert.doesNotMatch(JSON.stringify((await act('second','testOrders')).body),/data:image/);
    db.exec('UPDATE sf_test_evidence SET expires=1');
    assert.equal((await act('second','testEvidence')).body.photos.length,0);
    await act('first','testPhoto',{photo});
    assert.equal((await act('second','testRuleRelease')).status,200);
    assert.equal(db.prepare('SELECT count(*) n FROM sf_test_evidence').get().n,0);
    assert.equal((await act('first','testEvidence')).status,409);
});

test('test fee audit is read only, scoped to seller and verifies each balance source',async t=>{
    const f=await readyPayout(t);
    await f.act('seller','testPayout');
    const line=(source,amount,fee=0)=>({source,id:'txn_'+source,currency:'usd',amount,fee,net:amount-fee,available_on:1780000000,status:'available'});
    const ch=f.session.payment_intent.latest_charge;
    ch.balance_transaction=line(ch.id,3000,125);
    const tr=await f.client.transfers.retrieve('tr_test');
    tr.balance_transaction=line(tr.id,-2233);
    f.getPayout().balance_transaction=line('po_test',-2233);
    assert.equal((await f.act('first','testFees')).status,409);
    const audit=await f.act('seller','testFees');
    assert.equal(audit.status,200);
    assert.deepEqual(audit.body.receipt.finance.map(x=>[x.kind,x.net]),[['charge',2875],['payout',-2233],['transfer',-2233]]);
    assert.equal((await f.act('first','testReceipt')).body.receipt.finance,undefined);
    assert.doesNotMatch(JSON.stringify(audit.body),/txn_|acct_|po_test|ch_test/);
    tr.balance_transaction.source='tr_wrong';
    assert.equal((await f.act('seller','testFees')).status,503);
    assert.equal(f.calls.length,2);
});

test('Shippo checks both US fixtures before quoting and validates tracking responses',async()=>{
    const calls=[];
    const services=testServices(sandbox,'https://preview.vercel.app',{client:{},send:async(url,init)=>{
        calls.push(url);
        if (url.includes('tracks/')) return Response.json({carrier:'usps',tracking_number:'12345678',
            tracking_status:{status:'TRANSIT',status_date:new Date().toISOString()}});
        const address=JSON.parse(init.body);
        return Response.json({...address,validation_results:{is_valid:address.state==='CA'}});
    }});
    await assert.rejects(services.rate({length:1,width:1,height:1,weight:1},false));
    assert.equal(calls.length,2);
    assert.ok(calls.every(url=>url.endsWith('/addresses/')));
    await assert.rejects(services.tracking('../number'));
    await assert.rejects(services.tracking('55555555'));
    assert.equal((await services.tracking('12345678')).status,'transit');
});

test('case controls reflect the reviewer role and require a delivery for a release',async t=>{
    const f=await paidTestOrder(t);
    f.db.exec("INSERT INTO sf_test_reviewers VALUES('second')");
    for (const step of ['testLabel','testTransit','testFailure']) await f.act('seller',step);
    const panel=who=>checkoutPanel({trade:(action,data)=>f.act(who,action,data).then(r=>r.body),
        btn:(_,label)=>'<button>'+label+'</button>',mode:()=>'simulate',
        esc:String,thumb:()=>'',money:String,when:String});
    const buyer=panel('first');
    await buyer.act('testOrders');
    await buyer.act('openTest',0);
    assert.match(buyer.detail(),/Report item not received/);
    await f.act('first','testIssue',{reason:'not_received'});
    await f.act('first','testEscalate');
    await buyer.act('testRefresh');
    await buyer.act('testEvidence');
    assert.match(buyer.list(),/Add test photo/);
    const reviewer=panel('second');
    await reviewer.act('testOrders');
    assert.match(reviewer.list(),/Refund buyer/);
    assert.doesNotMatch(reviewer.list(),/Approve seller release/);
    await reviewer.act('testReviewEvidence',0);
    assert.match(reviewer.list(),/No photos submitted/);
    assert.doesNotMatch(reviewer.list(),/Add test photo/);
});

import { salesSummary, salesCSV } from '../../public/studforge/js/test-sales.mjs';
import { salesStatement } from '../../src/lib/studforge/test-sales.mjs';

test('sales are private to the authenticated test seller, preview and mode',async t=>{
    const f=await paidTestOrder(t,'offer');
    const {act,db,trade}=f;
    const sale=(await act('seller','testSales')).body;
    assert.equal(sale.rows.length,1);
    assert.equal(sale.rows[0].kind,'offer');
    assert.equal(sale.rows[0].commission,250);
    assert.equal(sale.rows[0].chargeFee,null);
    assert.equal(sale.rows[0].flag,'label');
    assert.doesNotMatch(JSON.stringify(sale),/Secret shelf|Secret drawer|recipient|session|tracking|photo|rate|seller|buyer/i);
    assert.equal((await trade('seller','testSales')).status,403);
    assert.equal((await act('first','testSales',{owner:'seller'})).status,409);
    for (const other of ['first','second']) {
        const response=(await act(other,'testSales',{seller:'seller'})).body;
        assert.deepEqual(response.rows,[]);
        assert.deepEqual(response.months,[]);
    }
    assert.equal((await salesStatement(f.q,'seller',origin,'live')).status,400);
    assert.deepEqual((await salesStatement(f.q,'seller',origin,'sandbox')).body.rows,[]);
    for (const month of ['2026-13','2025-1','2026-12-01',null,{},['2026-01']])
        assert.equal((await act('seller','testSales',{month})).status,400);
    db.exec("UPDATE sf_accounts SET origin='https://elsewhere.example' WHERE id='first'");
    assert.deepEqual((await act('seller','testSales')).body.rows,[]);
});

test('UTC sales include old payments beyond history and preserve refunds in their original month',async t=>{
    const {act,db}=await paidTestOrder(t);
    assert.equal((await act('first','testCancel')).status,200);
    db.exec("UPDATE sf_test_orders SET paid=unixepoch('2026-12-31 23:59:59')");
    const insert=db.prepare(`INSERT INTO sf_test_orders(id,kind,ref,buyer,seller,mode,deadline,state,quote,paid)
        SELECT ?,kind,ref,buyer,seller,mode,deadline,'closed',quote,unixepoch('2027-01-01') FROM sf_test_orders
        WHERE id IN (SELECT order_id FROM sf_test_refunds) LIMIT 1`);
    for (let i=0;i<48;i++) insert.run(randomUUID());
    const current=(await act('seller','testSales')).body;
    assert.deepEqual(current.months,['2027-01','2026-12']);
    assert.equal(current.rows.length,48);
    assert.equal(current.rows[0].title,null);
    assert.equal(salesSummary(current.rows).paid,48*3000);
    const earlier=(await act('seller','testSales',{month:'2026-12'})).body;
    assert.equal(earlier.rows.length,1);
    const totals=salesSummary(earlier.rows);
    assert.equal(totals.returned,3000);
    assert.equal(totals.paid-totals.returned,0);
    assert.equal(totals.proceeds,0);
    assert.equal(totals.verified,0);
    assert.deepEqual((await act('seller','testSales',{month:'2026-11'})).body.rows,[]);
    const {receipt}=(await act('seller','testReceipt',{id:current.rows[0].id})).body;
    assert.equal(receipt.contents,null);
    assert.equal(receipt.bill.total,3000);
    assert.equal((await act('first','testReceipt',{id:current.rows[0].id})).status,409);
});

test('test sales report discrepancies, count transfers once and remove failed payouts from bank totals',async t=>{
    const f=await readyPayout(t);
    const {act,db,input,calls}=f;
    const sale=async()=> (await act('seller','testSales')).body.rows[0];
    assert.equal((await sale()).flag,'payoutReady');
    await act('seller','testPayout');
    assert.equal((await sale()).paidOut,0);
    f.getPayout().status='paid';
    await act('seller','testFunds');
    await act('seller','testEnd');
    assert.equal((await sale()).flag,'verify');
    for (const [kind,amount,fee] of [['charge',3000,125],['transfer',-2233,0],['payout',-2233,0]])
        db.prepare('INSERT INTO sf_test_finance(order_id,kind,amount,fee,net,available) VALUES(?,?,?,?,?,1)')
            .run(input.id,kind,amount,fee,amount-fee);
    const row=await sale();
    assert.equal(row.flag,'variance');
    assert.equal(row.variance,8);
    assert.equal(row.proceeds,2233);
    assert.equal(salesSummary([row]).paidOut,2233);
    db.exec("UPDATE sf_test_disbursements SET status='failed'");
    assert.equal((await sale()).flag,'payoutFailed');
    assert.equal((await sale()).paidOut,0);
    assert.equal(calls.length,2);
});

test('seller can filter, open an order and return to the month with no private fields in exported rows',async t=>{
    const f=await paidTestOrder(t);
    await dispute(f);
    const panel=checkoutPanel({trade:(action,data)=>f.act('seller',action,data).then(r=>r.body),
        btn:(_,label)=>'<button>'+label+'</button>',mode:()=>'simulate',
        esc:String,thumb:()=>'',money:n=>'$'+(n/100).toFixed(2),when:String});
    await panel.act('testOrders');
    await panel.act('testSales');
    assert.match(panel.list(),/Needs attention · 1/);
    await panel.act('testSalesFilter','follow');
    assert.match(panel.list(),/Review buyer report/);
    await panel.act('testSale',0);
    assert.match(panel.list(),/Back to month/);
    assert.match(panel.list(),/Test payment/);
    assert.match(panel.list(),/Open active order/);
    await panel.act('openTest',0);
    assert.match(panel.detail(),/Back to month/);
    await panel.act('testSalesRefresh');
    assert.match(panel.list(),/Download month CSV/);
    const {rows}= (await f.act('seller','testSales')).body;
    const csv=salesCSV([{...rows[0],title:'\t=1+1,"test"\n',tracking:'tracking-private',photo:'photo-private'}]);
    assert.match(csv,/"' =1\+1,""test"" "/);
    assert.doesNotMatch(csv,/tracking-private|photo-private|Secret shelf|Secret drawer/);
    assert.equal(csv.trim().split('\r\n').length,2);
    assert.match(csv,/,25\.00,5\.00,30\.00,0\.00,/);
});

function enroll(db,owner) {
    db.prepare('INSERT OR IGNORE INTO sf_accounts(id,origin,credential,public_key,counter) VALUES(?,?,?,?,0)').run(owner,origin,owner,'test');
    db.prepare('INSERT OR IGNORE INTO sf_sessions(token_hash,owner,expires) VALUES(?,?,unixepoch()+300)').run(hash(owner).toString('hex'),owner);
    db.prepare('INSERT INTO sf_test_reviewers VALUES(?)').run(owner);
}
for (const kind of ['listing','offer']) test('verified buyer reviews and seller reputation · '+kind,async t=>{
    const {act,trade,db,input}=await paidTestOrder(t,kind);
    const review=(who,stars=1,detail='wrong')=>act(who,'testOpsRate',{stars,detail});
    assert.equal((await review('first')).status,409);
    for (const action of ['testLabel','testTransit','testDelivered']) await act('seller',action);
    for (const who of ['second','seller']) assert.equal((await review(who)).status,409);
    for (const bad of [0,1.1,'5',6]) assert.equal((await review('first',bad)).status,400);
    assert.equal((await review('first',1,'<script>')).status,400);
    assert.equal((await act('first','testReceipt')).body.receipt.rating.eligible,true);
    assert.equal((await review('first')).status,200);
    assert.equal((await review('first',5,'matched')).status,409);
    const action=kind==='listing'?'browse':'offers';
    const {rows}=(await trade('first',action,{},{services:sim})).body;
    assert.deepEqual(rows[0].trust,{reviews:[{stars:1,detail:'wrong',n:1}],restricted:false});
    assert.equal((await trade('first',action)).body.rows[0].trust,undefined);
    assert.equal((await trade('first','testOpsRate',{id:input.id})).status,403);
    assert.equal(db.prepare('SELECT count(*) n FROM sf_test_restricted').get().n,0);
    assert.equal(db.prepare('SELECT count(*) n FROM sf_test_refunds').get().n,0);
});

test('support is private, assigned once, independent of refunds, with a separate seller appeal',async t=>{
    const f=await paidTestOrder(t);
    const {db,act,trade}=f;
    await dispute(f);
    const open=()=>act('first','testOpsOpen',{category:'accuracy'});
    const {ticket}=(await open()).body;
    assert.ok(ticket);
    assert.equal((await open()).status,409);
    const queue=async who=>(await act(who,'testOpsHelp')).body;
    assert.deepEqual(await queue('second'),{rows:[],flags:[]});
    for (const who of ['first','second','third','seller']) enroll(db,who);
    const update=(who,event,revision,id=ticket)=>act(who,'testOpsUpdate',{ticket:id,revision,event});
    for (const who of ['first','seller']) assert.equal((await update(who,'claimed',0)).status,409);
    assert.equal((await update('second','claimed',0)).status,200);
    assert.equal((await update('third','claimed',0)).status,409);
    assert.equal((await update('third','fixed',1)).status,409);
    assert.equal((await update('second','terminated',1)).status,409);
    assert.equal((await update('second','referred',1)).status,200);
    assert.equal(db.prepare('SELECT decision FROM sf_test_cases').get().decision,null);
    await act('first','testEscalate');
    assert.equal((await act('second','testRuleRefund')).status,200);
    assert.equal((await update('second','terminated',2)).status,200);
    assert.equal((await update('second','terminated',3)).status,409);
    assert.equal((await trade('seller','publish',f.sale,{services:sim})).status,403);
    assert.equal((await trade('seller','sendOffer',{}, {services:sim})).status,403);
    const cases=await queue('seller');
    assert.deepEqual(cases.rows[0].history.map(e=>e.event),['opened','claimed','referred','terminated']);
    assert.doesNotMatch(JSON.stringify(cases),/Secret|acct_|tracking|@|\.pdf|third|second/);
    assert.equal((await act('first','testOpsAppeal',{ticket})).status,409);
    const appeal=(await act('seller','testOpsAppeal',{ticket})).body.ticket;
    assert.ok(appeal);
    assert.equal((await act('seller','testOpsAppeal',{ticket})).status,409);
    assert.equal((await update('second','claimed',0,appeal)).status,409);
    assert.equal((await update('third','claimed',0,appeal)).status,200);
    assert.equal((await update('third','overturned',1,appeal)).status,200);
    assert.equal(db.prepare('SELECT count(*) n FROM sf_test_restricted').get().n,0);
    assert.equal(db.prepare('SELECT count(*) n FROM sf_test_refunds').get().n,1);
});

test('support can surface expired paid holds, hand off and resolve without releasing stock',async t=>{
    const {act,db,input}=await paidTestOrder(t);
    db.exec('UPDATE sf_test_orders SET deadline=1');
    enroll(db,'second'); enroll(db,'third');
    const {flags}=(await act('second','testOpsHelp')).body;
    assert.equal(flags.find(r=>r.category==='expired').id,input.id);
    const {ticket}=(await act('second','testOpsOpen',{category:'expired'})).body;
    let revision=0;
    for (const [who,event] of [['second','claimed'],['second','returned'],['third','claimed'],['third','explained']])
        assert.equal((await act(who,'testOpsUpdate',{event,revision:revision++,ticket})).status,200);
    assert.equal(db.prepare('SELECT state FROM sf_test_orders').get().state,'paid');
});

const date9=day=>Date.parse(day+'T12:00:00Z')/1000;
function txn9(name,type,source,amount,fee=0,day='2027-01-03') {
    return {object:'balance_transaction',id:'txn_'+name,currency:'usd',source,type,amount,fee,net:amount-fee,
        created:date9(day),available_on:date9(day)+86400,status:'available'};
}

test('monthly Stripe posting separates platform costs, partial reversals and failed bank returns',async t=>{
    const {act,client,db,calls,getPayout}=await readyPayout(t);
    await act('seller','testPayout');
    getPayout().status='failed';
    await act('seller','testFunds');
    db.prepare('UPDATE sf_test_orders SET paid=?').run(date9('2027-01-03'));
    db.prepare('UPDATE sf_test_disbursements SET created=?').run(date9('2027-01-03'));
    enroll(db,'second');
    const month=(who='second',side='platform',m='2027-01')=>act(who,'testOpsMonth',{side,month:m,account:'acct_fake'});
    assert.equal((await month()).status,403);
    db.exec("INSERT INTO sf_test_finance_readers VALUES('second')");
    const batches=[];
    client.balanceTransactions={list:async(params,opts)=>{
        batches.push([params,opts]);
        if (opts.stripeAccount) return {data:[
            txn9('bank','payout','po_test',-2233),txn9('return','payout_failure','po_test',2233),
            txn9('deposit','payment',{source_transfer:'tr_test'},2233)],has_more:false};
        if (params.starting_after) return {data:[
            txn9('reverse','transfer_refund',{transfer:'tr_test'},1000),
            txn9('monthly','stripe_fee',null,-200),txn9('unknown','charge','ch_other',560)],has_more:false};
        return {data:[txn9('card','charge','ch_test',3000,117),txn9('sent','transfer','tr_test',-2233)],has_more:true};
    }};
    const r=(await month()).body;
    assert.equal(r.rows.length,5);
    assert.equal(r.net,2010);
    assert.equal(r.accountCosts,200);
    assert.equal(r.recovered,1000);
    assert.equal(r.fees,117);
    assert.equal(r.checks,2);
    assert.deepEqual(r.exceptions,[]);
    assert.equal(batches[1][0].starting_after,'txn_sent');
    assert.equal(batches[0][0].created.lt,date9('2027-02-01')-43200);
    assert.doesNotMatch(JSON.stringify(r),/acct_|ch_|tr_|po_test|txn_|Secret/);
    await month();
    assert.equal(db.prepare('SELECT count(*) n FROM sf_test_activity').get().n,3);
    assert.equal((await month('first','seller')).body.unavailable,'notConnected');
    const bank=(await month('seller','seller')).body;
    assert.equal(bank.net,2233);
    assert.equal(bank.returned,2233);
    assert.equal(bank.recovered,0);
    assert.equal(batches.at(-1)[1].stripeAccount,'acct_seller');
    assert.equal((await act('seller','testPayout')).status,409);
    assert.equal((await act('seller','testSales',{month:'2027-01'})).body.rows[0].flag,'reversed');
    assert.equal((await act('second','testOpsHelp')).body.flags[0].category,'balance');
    assert.equal((await act('seller','testOpsOpen',{category:'balance'})).status,200);
    assert.deepEqual((await act('first','testOpsHelp')).body,{rows:[],flags:[]});
    assert.equal(calls.length,2);
});

test('following-month refund, fee gaps, mismatches, and incomplete reads never produce false matches',async t=>{
    const {act,db,client,calls}=await readyPayout(t,false);
    db.exec("INSERT INTO sf_test_finance_readers VALUES('second')");
    db.prepare('UPDATE sf_test_orders SET paid=?').run(date9('2026-12-31'));
    db.prepare(`INSERT INTO sf_test_refunds(order_id,reason,started,amount,charge,refund,status,postage)
        SELECT id,'cancel',?,3000,'ch_test','re_test','succeeded','none' FROM sf_test_orders`).run(date9('2027-01-01'));
    const query=async(month='2027-01')=>(await act('second','testOpsMonth',{month,side:'platform'})).body;
    const refund=txn9('next','refund','re_test',-3000);
    client.balanceTransactions={list:async()=>({data:[refund],has_more:false})};
    assert.equal((await query()).net,-3000);
    client.balanceTransactions.list=async()=>({data:[],has_more:false});
    assert.equal((await query()).exceptions[0].flag,'removed');
    assert.equal((await query('2026-12')).exceptions[0].kind,'charge');
    for (const bad of [{fee:undefined},{created:date9('2026-12-01')},{source:{livemode:true}},{currency:'cad'},{net:9}]) {
        client.balanceTransactions.list=async()=>({data:[{...refund,...bad}],has_more:false});
        assert.equal((await query()).unavailable,'incomplete');
    }
    client.balanceTransactions.list=async()=>({data:[txn9('bad','refund','re_test',-2999)],has_more:false});
    assert.equal((await query()).rows[0].flag,'mismatch');
    client.balanceTransactions.list=async()=>{throw {statusCode:403};};
    assert.equal((await query()).unavailable,'permissions');
    assert.equal(calls.length,0);
});

test('a refund and failed payout are both mandatory for independent, single-use recovery',async t=>{
    const f=await readyPayout(t);
    const {act,db,client,getPayout,session}=f;
    await act('seller','testPayout');
    getPayout().status='failed';
    await act('seller','testFunds');
    enroll(db,'second');
    const {ticket}=(await act('seller','testOpsOpen',{category:'balance'})).body;
    await act('second','testOpsUpdate',{event:'claimed',ticket,revision:0});
    const recover=(who='second',amount=2233)=>act(who,'testOpsRecover',{ticket,revision:1,amount});
    assert.equal((await recover()).status,409);
    db.exec("INSERT INTO sf_test_finance_readers VALUES('second'),('seller')");
    assert.equal((await recover('seller')).status,409);
    assert.equal((await recover('second',1)).status,409);
    assert.equal((await recover()).status,409);
    const state=async()=>(await act('second','testOpsHelp')).body.rows[0];
    assert.equal((await state()).recoverable,2233);
    session.payment_intent.latest_charge.amount_refunded=3000;
    const refund={id:'re_test',currency:'usd',charge:'ch_test',status:'pending',amount:3000};
    client.refunds={list:async()=>({data:[refund],has_more:false})};
    assert.equal((await recover()).status,409);
    refund.status='succeeded';
    const transfer=await client.transfers.retrieve('tr_test');
    let attempts=0;
    client.transfers.createReversal=async(id,p,opt)=>{
        attempts++;
        assert.equal(id,'tr_test');
        assert.equal(opt.idempotencyKey,'sf-test-recover-'+f.input.id);
        transfer.reversed=true;
        transfer.amount_reversed=2233;
        transfer.reversals={data:[{...p,id:'trr_demo',currency:'usd',transfer:id,object:'transfer_reversal'}]};
        throw Error('Response lost');
    };
    assert.equal((await recover()).status,503);
    assert.equal((await state()).checking,1);
    assert.equal((await act('second','testOpsUpdate',{event:'fixed',ticket,revision:1})).status,409);
    assert.equal((await recover()).body.recovered,2233);
    assert.equal((await recover()).status,409);
    assert.equal((await state()).event,'recovered');
    assert.equal((await act('seller','testPayout')).status,409);
    assert.equal(attempts,1);
    assert.equal(db.prepare('SELECT count(*) n FROM sf_test_refunds').get().n,0);
    assert.equal(db.prepare('SELECT count(*) n FROM sf_test_recovery WHERE confirmed IS NOT NULL').get().n,1);
});

test('buyer can rate, open support and see its progress in the panel without deciding the dispute',async t=>{
    const f=await paidTestOrder(t);
    await dispute(f);
    enroll(f.db,'second');
    const previous=globalThis.confirm;
    t.after(()=>{ if(previous) globalThis.confirm=previous; else delete globalThis.confirm; });
    globalThis.confirm=()=>true;
    const panel=who=>checkoutPanel({trade:(action,data)=>f.act(who,action,data).then(r=>r.body),
        btn:(_,label)=>'<button>'+label+'</button>',mode:()=>'simulate',
        esc:String,thumb:()=>'',money:String,when:String});
    const buyer=panel('first');
    await buyer.act('testOrders');
    await buyer.act('openTest',0);
    assert.match(buyer.detail(),/Seller review/);
    await buyer.act('testOpsReviewReceipt');
    assert.match(buyer.list(),/Review this seller/);
    await buyer.act('testOpsStars','2');
    await buyer.act('testOpsDetail','wrong');
    await buyer.act('testOpsRate');
    assert.match(buyer.list(),/2 \/ 5 · Wrong items/);
    await buyer.act('testOrders');
    await buyer.act('openTest',0);
    await buyer.act('testOpsContact');
    await buyer.act('testOpsTopic','accuracy');
    await buyer.act('testOpsOpen');
    assert.match(buyer.list(),/Unassigned/);
    assert.doesNotMatch(buyer.list(),/Claim case/);
    const staff=panel('second');
    await staff.act('testOpsHelp');
    assert.match(staff.list(),/Claim case/);
    await staff.act('testOpsUpdate','0-claimed');
    assert.match(staff.list(),/Assigned to me/);
    assert.doesNotMatch(staff.list(),/Terminate selling/);
    await staff.act('testOpsUpdate','0-explained');
    await buyer.act('testOpsHelp');
    assert.match(buyer.list(),/Explained/);
    assert.equal(f.db.prepare('SELECT decision FROM sf_test_cases').get().decision,null);
});

test('restricted test key matches original transfer, deposit, external refund and both reversal legs without source expansion',async t=>{
    const {act,client,db}=await readyPayout(t);
    await act('seller','testPayout');
    db.exec("INSERT INTO sf_test_finance_readers VALUES('second')");
    const transfer=await client.transfers.retrieve('tr_test');
    Object.assign(transfer,{destination_payment:'py_test',amount_reversed:500,
        reversals:{data:[{id:'trr_test',object:'transfer_reversal',transfer:'tr_test',amount:500,currency:'usd',destination_payment_refund:'pyr_test'}]}});
    client.balanceTransactions={list:async(params,options)=>{
        assert.equal(params.expand,undefined);
        return {has_more:false,data:options.stripeAccount?
            [txn9('in','payment','py_test',2233),txn9('out','payment_refund','pyr_test',-500)]:
            [txn9('reverse','transfer_refund','trr_test',500),txn9('refund','refund','re_test',-3000)]};
    }};
    client.refunds={retrieve:async id=>({id,charge:'ch_test',currency:'usd',object:'refund',amount:3000})};
    const view=async(side,who)=>(await act(who,'testOpsMonth',{month:'2027-01',side})).body.rows;
    assert.deepEqual((await view('seller','seller')).map(l=>l.flag),[undefined,'reversal']);
    assert.deepEqual((await view('platform','second')).map(l=>l.flag),['reversal','external']);
    transfer.destination='acct_wrong';
    assert.deepEqual((await view('seller','seller')).map(l=>l.flag),['unmatched','unmatched']);
});

// Use real WebAuthn verification with distinct disposable software credentials.
function authenticator() {
    let counter=0;
    const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'P-256'});
    const {x,y}=publicKey.export({format:'jwk'});
    const cose=isoCBOR.encode(new Map([[1,2],[3,-7],[-1,1],[-2,Buffer.from(x,'base64url')],[-3,Buffer.from(y,'base64url')]]));
    const id=randomBytes(32), rpID=new URL(origin).hostname;
    const b64 = value=>Buffer.from(value).toString('base64url');
    return ({options},registration,site=origin)=>{
        assert.equal(registration?options.rp.id:options.rpId,rpID);
        const client=Buffer.from(JSON.stringify({type:registration?'webauthn.create':'webauthn.get',
            challenge:options.challenge,origin:site,crossOrigin:false}));
        const data=Buffer.concat([hash(rpID),Buffer.from([registration?69:5,0,0,0,registration?0:++counter])]);
        const response={clientDataJSON:b64(client)};
        if (registration) {
            const authData=Buffer.concat([data,Buffer.alloc(16),Buffer.from([0,32]),id,cose]);
            response.attestationObject=b64(isoCBOR.encode(new Map([['fmt','none'],['attStmt',new Map()],['authData',authData]])));
        } else {
            response.authenticatorData=b64(data);
            response.signature=b64(sign('sha256',Buffer.concat([data,hash(client)]),privateKey));
        }
        return {id:b64(id),rawId:b64(id),type:'public-key',response,clientExtensionResults:{}};
    };
}

async function memberFixture(t) {
    const f=setup(t),first=authenticator();
    const begin=(purpose,extra={},sid)=>f.call(sid,'POST',{action:'begin',purpose,...extra},{services:sim});
    const finish=(start,purpose,key,extra={},sid,site=origin)=>f.call(sid,'POST',
        {action:'finish',purpose,...extra,response:key(start.body,['register','bind','restore'].includes(purpose),site)},
        {services:sim,cookies:new Map([[start.cookie.name,start.cookie],['sf_passkey_session',{value:sid}]])});
    const created=await finish(await begin('register'),'register',first);
    const owner=created.body.owner,sid=created.cookie.value;
    const info=(value=sid)=>f.call(value,'POST',{owner,security:true,action:'security'},{services:sim});
    const login=async key=>finish(await begin('login'),'login',key);
    const fields={owner,security:true};
    const verify=async(purpose,key,target='',value=sid)=>{
        const data={...fields,target};
        const start=await begin(purpose,data,value);
        return start.cookie?finish(start,purpose,key,data,value):start;
    };
    return {...f,begin,finish,info,login,verify,owner,sid,first,fields};
}

test('verified spare passkey recovers a collection, retires lost key and invalidates old sessions',async t=>{
    const {begin,finish,info,first,fields,sid,verify,login,owner,db}=await memberFixture(t);
    const second=authenticator();
    const old=(await info()).body.keys[0].id;
    assert.equal((await verify('remove',first,old)).status,403);
    assert.equal((await begin('bind',fields,sid)).status,403);
    const setup=await verify('add',first);
    assert.equal(setup.body.options.excludeCredentials.length,1);
    assert.equal((await finish(setup,'bind',second,fields,'seller')).status,403);
    assert.equal((await finish(setup,'bind',second,fields,sid)).status,200);
    assert.equal((await finish(setup,'bind',second,fields,sid)).status,403);
    const spare=await login(second);
    assert.equal(spare.body.owner,owner);
    assert.equal((await info()).body.sessions,2);
    assert.doesNotMatch(JSON.stringify((await info()).body),/credential|public_key|token_hash/);
    assert.equal((await verify('remove',first,old)).status,403);
    await verify('rotate',first);
    assert.equal((await verify('remove',second,old,spare.cookie.value)).body.signedOut,true);
    assert.equal((await info()).status,401);
    assert.equal((await info(spare.cookie.value)).status,401);
    assert.equal((await login(first)).status,401);
    const active=(await login(second)).cookie.value;
    const data=(await info(active)).body;
    assert.equal(data.keys.length,1);
    assert.equal(data.issued,null);
    assert.equal(data.events.some(e=>e.event==='removed'),true);
    assert.equal(db.prepare('SELECT count(*) n FROM sf_collections WHERE owner=?').get(owner).n,1);
    const other=await login(second);
    assert.equal((await verify('signout',second,'',active)).status,200);
    assert.equal((await info(other.cookie.value)).status,401);
    assert.equal((await info(active)).status,200);
});

test('offline recovery rotates once, requires verified registration and preserves private inventory',async t=>{
    const {begin,finish,info,first,verify,login,owner,db,call,stock,sid}=await memberFixture(t);
    assert.equal((await call(sid,'PUT',{owner,stock,revision:0},{services:sim})).status,200);
    const {code}=(await verify('rotate',first)).body;
    assert.equal(code.length,43);
    assert.doesNotMatch(JSON.stringify((await info()).body),new RegExp(code));
    assert.notEqual(db.prepare('SELECT digest FROM sf_test_codes').get().digest,code);
    const start=await begin('restore',{code});
    const other=await begin('restore',{code});
    assert.equal((await finish(start,'restore',authenticator(),{},null,'https://wrong.example')).status,403);
    assert.equal((await finish(start,'restore',authenticator())).status,403);
    const stale=await begin('restore',{code});
    const key=authenticator();
    const result=await finish(other,'restore',key);
    assert.equal(result.body.restored,true);
    assert.notEqual(result.body.code,code);
    assert.equal(result.cookie,undefined);
    assert.equal((await finish(stale,'restore',authenticator())).status,403);
    assert.equal((await begin('restore',{code})).status,403);
    assert.equal((await login(first)).status,401);
    assert.equal((await info()).status,401);
    const active=await login(key);
    assert.equal(active.body.owner,owner);
    assert.deepEqual((await call(active.cookie.value,'GET')).body.stock,stock);
    const secondCode=result.body.code;
    assert.equal((await verify('revoke',key,'',active.cookie.value)).status,200);
    assert.equal((await begin('restore',{code:secondCode})).status,403);
    assert.equal((await call(null,'POST',{purpose:'restore',action:'begin',code:secondCode},{inviteOnly:true})).status,401);
});

test('staff cannot use a saved recovery code and public recovery attempts are capped',async t=>{
    const {begin,finish,first,verify,owner,db}=await memberFixture(t);
    const {code}=(await verify('rotate',first)).body;
    const pending=await begin('restore',{code});
    db.prepare('INSERT INTO sf_test_reviewers(owner) VALUES(?)').run(owner);
    assert.equal((await finish(pending,'restore',authenticator())).status,403);
    assert.equal((await verify('rotate',first)).status,403);
    for (let i=0;i<7;i++) assert.equal((await begin('restore',{code})).status,403);
    assert.equal((await begin('restore',{code})).status,429);
});

function safetyFixture(f) {
    const {trade,db}=f;
    for (const name of ['staff','alternate']) enroll(db,name);
    const act=(who,action,params={})=>trade(who,'testSafety'+action,{confirm:true,...params},{services:sim});
    const listing=(who='first')=>act(who,'Report',{kind:'listing',id:f.sale.id,reason:'misleading'});
    const queue=async who=>(await act(who,'')).body.reports;
    return {act,listing,queue};
}

test('a report stays private, a decision blocks stale reservations, an independent appeal restores visibility',async t=>{
    const f=setup(t);
    const {act,listing,queue}=safetyFixture(f);
    await f.put();await f.publish();
    const browse=async who=>(await f.trade(who,'browse',{},{services:sim})).body.rows;
    assert.equal((await listing('seller')).status,409);
    assert.equal((await listing()).status,200);
    assert.equal((await listing()).status,409);
    assert.equal((await browse('second')).length,1);
    assert.deepEqual(await queue('second'),[]);
    assert.deepEqual(await queue('seller'),[]);
    const [{id}]=await queue('staff');
    for (const who of ['seller','first']) {
        enroll(f.db,who);
        assert.equal((await act(who,'Claim',{id})).status,409);
    }
    assert.equal((await act('staff','Inspect',{id})).status,409);
    assert.equal((await act('staff','Claim',{id})).status,200);
    assert.equal((await act('alternate','Claim',{id})).status,409);
    assert.equal((await act('alternate','Inspect',{id})).status,409);
    const details=(await act('staff','Inspect',{id})).body;
    assert.equal(details.cents,2400);
    assert.doesNotMatch(JSON.stringify(details),/Secret|credential|stock|first|seller/);
    const resolve=who=>act(who,'Decide',{id,outcome:'paused'});
    assert.equal((await resolve('alternate')).status,409);
    assert.equal((await resolve('staff')).status,200);
    assert.equal((await resolve('staff')).status,409);
    assert.equal((await queue('first'))[0].outcome,'reviewed');
    assert.equal((await queue('seller'))[0].outcome,'paused');
    assert.equal((await browse('second')).length,0);
    assert.equal((await f.trade('second','reserve',{id:f.sale.id},{services:sim})).status,409);
    assert.equal((await f.trade('seller','postRequest',{},{services:sim})).status,403);
    assert.equal((await act('first','Appeal',{id})).status,409);
    assert.equal((await act('seller','Appeal',{id})).status,200);
    assert.equal((await act('staff','Take',{id})).status,409);
    assert.equal((await act('alternate','Take',{id})).status,200);
    const rule=()=>act('alternate','Rule',{id,outcome:'restored'});
    assert.equal((await rule()).status,200);
    assert.equal((await rule()).status,409);
    assert.equal((await browse('second')).length,1);
    assert.equal((await f.trade('second','reserve',{id:f.sale.id},{services:sim})).status,200);
});

test('bounties and offers can be flagged without revealing inventory, private IDs or bin locations',async t=>{
    const f=setup(t);
    const {act,queue}=safetyFixture(f);
    await f.put();
    const quote=await proposal(f);
    assert.equal((await f.trade('seller','sendOffer',quote,{services:sim})).status,200);
    const report={kind:'offer',id:quote.id,reason:'spam'};
    assert.equal((await act('second','Report',report)).status,409);
    assert.equal((await act('seller','Report',report)).status,409);
    assert.equal((await act('first','Report',report)).status,200);
    const [{id}]=await queue('staff');
    await act('staff','Claim',{id});
    const offer=await act('staff','Inspect',{id});
    assert.equal(offer.body.cents,1234);
    assert.doesNotMatch(JSON.stringify(offer.body),/picks|Secret|tracking|supplier|stock|bounty/);
    await act('staff','Decide',{id,outcome:'hidden'});
    for (const action of ['counterOffer','acceptOffer'])
        assert.equal((await f.trade('first',action,{id:quote.id,round:0,cents:1220,delivery:'ship',confirm:true},{services:sim})).status,409);
    await act('second','Report',{kind:'bounty',id:quote.bounty,reason:'privacy'});
    const bounty=(await queue('staff')).find(r=>r.kind==='bounty');
    await act('staff','Claim',{id:bounty.id});
    await act('staff','Decide',{id:bounty.id,outcome:'hidden'});
    assert.deepEqual((await f.trade('seller','requests',{},{services:sim})).body.rows,[]);
    assert.equal((await f.trade('first','requests',{},{services:sim})).body.rows.length,1);
});

test('safety controls preserve a paid hold, order actions and existing disclosures',async t=>{
    const f=await paidTestOrder(t);
    const {listing,act,queue}=safetyFixture(f);
    await listing('second');
    const [{id}]=await queue('staff');
    await act('staff','Claim',{id});
    await act('staff','Decide',{id,outcome:'paused'});
    assert.equal((await f.trade('first','browse',{},{services:sim})).body.rows[0].reserved,1);
    assert.equal((await f.act('seller','testLabel')).status,200);
    assert.equal((await f.act('first','testCancel')).status,200);
    assert.equal((await f.act('seller','testReceipt')).body.receipt.status,'succeeded');
    f.db.exec('UPDATE sf_test_reports SET decided=1');
    assert.equal(f.db.prepare('SELECT count(*) n FROM sf_test_paused').get().n,0);
    assert.equal(f.db.prepare('SELECT count(*) n FROM sf_test_hidden').get().n,1);
});

test('abuse limits, production isolation, expiring photos and privacy cleanup',async t=>{
    const f=setup(t);
    const {act,listing}=safetyFixture(f);
    await f.put();await f.publish();
    assert.equal((await f.trade('seller','testSafety')).status,403);
    assert.equal((await f.trade('seller','testSafety',{},{inviteOnly:true,services:sim})).status,403);
    await listing();
    for (let i=0;i<7;i++) await listing();
    assert.equal((await listing()).status,429);
    for (let i=0;i<30;i++) await f.trade('first','reserve',{id:'bad'},{services:sim});
    assert.equal((await f.trade('first','reserve',{id:'bad'},{services:sim})).status,429);
    assert.equal((await f.trade('first','testOrders',{},{services:sim})).status,200);
    f.db.exec(`UPDATE sf_listings SET photo='sample',withdrawn=1;
        INSERT INTO sf_test_key_events(owner,event,recorded) VALUES ('first','removed',1);
        DELETE FROM sf_test_sweep;`);
    await act('seller','Report',{kind:'listing',id:randomUUID(),reason:'spam'});
    assert.equal(f.db.prepare('SELECT photo FROM sf_listings').get().photo,'sample');
    assert.equal(f.db.prepare('SELECT count(*) n FROM sf_test_key_events').get().n,0);
    f.db.exec("UPDATE sf_test_reports SET outcome='dismissed',decided=1; DELETE FROM sf_test_sweep;");
    await act('second','Report',{kind:'listing',id:randomUUID(),reason:'spam'});
    assert.equal(f.db.prepare('SELECT photo FROM sf_listings').get().photo,null);
    assert.equal(f.db.prepare('SELECT count(*) n FROM sf_test_reports').get().n,0);
    assert.equal(f.db.prepare('SELECT count(*) n FROM sf_collections').get().n,5);
});

test('reports block unpaid checkout after a hold, without blocking release',async t=>{
    const f=await reservation(t);
    const {listing,act,queue}=safetyFixture(f);
    f.input.id=(await f.act('seller','testQuote',parcel)).body.order.id;
    await f.act('seller','testApprove');
    await listing('second');
    const [{id}]=await queue('staff');
    await act('staff','Claim',{id});
    await act('staff','Decide',{id,outcome:'hidden'});
    assert.equal((await f.act('first','testPay',{total:3000})).status,403);
    assert.equal((await f.act('first','testCancel')).status,200);
    assert.equal(f.db.prepare('SELECT count(*) n FROM sf_test_orders WHERE paid IS NOT NULL').get().n,0);
});

test('safety screen connects the listing, reviewer and appeal without exposing the reporter',async t=>{
    const f=setup(t);
    safetyFixture(f);
    await f.put();await f.publish();
    const previous=globalThis.confirm;
    t.after(()=>{ if(previous) globalThis.confirm=previous; else delete globalThis.confirm; });
    globalThis.confirm=()=>true;
    async function screen(owner) {
        const view={querySelector:()=>null};
        const market=marketplace({view,escape:String,button:(_,name)=>name,fmt:String,thumb:()=>'',itemLabel:String,
            showPhotos:()=>{},say:()=>{},catalog:()=>cat,stock:()=>owner==='seller'?f.stock:blank(),revision:()=>1,
            owner:()=>owner,pilot:()=>true,checkout:()=>sim.mode,device:()=>({readDrafts:()=>({stock:[]})}),trade:async(action,params)=>{
                const result=await f.trade(owner,action,params,{services:sim});
                assert.equal(result.status,200,action);
                return result.body;
            }});
        await market.open();
        return async(action,key)=>{await market.act(action,key);return view.innerHTML;};
    }
    const buyer=await screen('first'),seller=await screen('seller'),reviewer=await screen('staff'),appeals=await screen('alternate');
    await buyer('browse');
    assert.match(await buyer('detail',f.sale.id),/Report listing/);
    await buyer('safetyReport','listing-'+f.sale.id);
    await buyer('safetyReason','misleading');
    assert.match(await buyer('safetySend'),/Your report/);
    assert.match(await reviewer('safety'),/Claim report/);
    await reviewer('safetyClaim','0');
    assert.match(await reviewer('safetyInspect','0'),/Hide item/);
    await reviewer('safetyDecide','0-hidden');
    const notice=await seller('safety');
    assert.match(notice,/Request independent appeal/);
    assert.doesNotMatch(notice,/first|Secret|credential/);
    await seller('safetyAppeal','0');
    assert.match(await appeals('safety'),/Claim appeal/);
    await appeals('safetyTake','0');
    await appeals('safetyInspect','0');
    assert.match(await appeals('safetyRule','0-restored'),/Restriction removed/);
});

async function receiveForStock(f) {
    for (const action of ['testLabel','testTransit','testDelivered'])
        assert.equal((await f.act('seller',action)).status,200,action);
    assert.equal((await f.act('first','testAcceptDelivery')).status,200);
}
for (const kind of ['listing','offer']) test('test stock · '+kind+' scoped, explicit and reversible',async t=>{
    const f=await paidTestOrder(t,kind), {act,db,call,input,trade}=f;
    const before=db.prepare('SELECT * FROM sf_collections').all();
    assert.equal((await act('first','testStockView')).status,409);
    await receiveForStock(f);
    assert.equal((await act('second','testStockView')).status,409);
    assert.equal((await trade('first','testStockView',{id:input.id})).status,403);
    assert.equal((await act('seller','testStockApply',{confirm:false,revision:0})).status,409);
    assert.equal((await act('seller','testStockUndo',{revision:0})).status,409);
    assert.equal((await act('first','testStockApply',{revision:'0'})).status,409);
    const view=async who=>(await act(who,'testStockView')).body.stock;
    const seller=await view('seller'),buyer=await view('first');
    const qty=kind==='listing'?1:3;
    assert.equal(buyer.kind,kind==='listing'?'kit':'parts');
    assert.equal(buyer.changes[0].after,qty);
    assert.equal(seller.changes[0].before,kind==='listing'?1:7);
    assert.equal(seller.changes[0].after,kind==='listing'?0:4);
    assert.equal(db.prepare('SELECT count(*) AS n FROM sf_test_stock_log').get().n,0);
    if (kind==='offer') for (const side of [buyer,seller]) {
        assert.equal(side.changes[0].part,key);
        assert.ok(side.changes[0].grade);
    }
    for (const side of [buyer,seller]) {
        const data=JSON.stringify(side);
        for (const secret of ['Secret',f.copy.id,f.stock.lots[0].id,input.id,'example.org']) assert.ok(!data.includes(secret));
    }
    assert.equal((await act('seller','testEnd')).status,200);
    const cmds=await Promise.all([1,2].map(()=>act('seller','testStockApply',{revision:0,qty:500,item:'arbitrary'})));
    for (const result of cmds) assert.equal(result.body.stock.applied,true);
    assert.equal((await view('seller')).revision,1);
    assert.equal((await view('first')).revision,0);
    assert.equal((await act('first','testStockApply',{revision:0})).body.stock.applied,true);
    assert.equal((await act('first','testStockApply',{revision:1})).status,409);
    for (let i=0;i<2;i++) assert.equal((await act('seller','testStockUndo',{revision:1})).body.stock.applied,false);
    // A very late retry may acknowledge a previous write, never reapply it after undo.
    assert.equal((await act('seller','testStockApply',{revision:0})).body.stock.applied,false);
    assert.equal((await view('seller')).changes[0].before,seller.changes[0].before);
    assert.equal((await view('first')).changes[0].before,qty);
    assert.equal(db.prepare('SELECT count(*) n FROM sf_test_stock_log').get().n,3);
    assert.equal(db.prepare('SELECT count(*) n FROM sf_test_moves').get().n,1);
    assert.deepEqual(db.prepare('SELECT * FROM sf_collections').all(),before);
    assert.deepEqual((await call('seller','GET')).body.stock,f.stock);
    db.exec("UPDATE sf_accounts SET origin='https://other.example.org' WHERE id='seller'");
    assert.equal((await act('first','testStockView')).status,409);
    assert.equal((await act('first','testStockUndo',{revision:1})).status,409);
});

test('two accepted orders compete for one test copy, then recover after undo',async t=>{
    const f=await paidTestOrder(t), {act,input,trade,db}=f;
    const id=input.id;
    await receiveForStock(f);
    assert.equal((await act('seller','testEnd')).status,200);
    assert.equal((await trade('first','reserve',{id:input.ref},{services:sim})).status,200);
    delete input.id;
    input.deadline=(await f.read('seller')).deadline;
    input.id=(await act('seller','testQuote',parcel)).body.order.id;
    assert.notEqual(input.id,id);
    await act('seller','testApprove');
    input.deadline=(await act('first','testPay',{total:3000})).body.order.deadline;
    await receiveForStock(f);
    const ids=[id,input.id];
    const results=await Promise.all(ids.map(id=>act('seller','testStockApply',{id,revision:0})));
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    const winner=ids[results.findIndex(r=>r.status===200)], loser=ids.find(k=>k!==winner);
    const remaining=(await act('seller','testStockView',{id:loser})).body.stock;
    assert.equal(remaining.short,true);
    assert.equal(remaining.changes[0].before,0);
    assert.equal((await act('seller','testStockApply',{id:loser,revision:1})).status,409);
    assert.equal((await act('seller','testStockUndo',{id:winner,revision:1})).status,200);
    assert.equal((await act('seller','testStockApply',{id:loser,revision:2})).status,200);
    assert.deepEqual(db.prepare('SELECT balance FROM sf_test_stock_lines ORDER BY seq').all().map(l=>l.balance),[0,1,0]);
});

test('stock review excludes refunds and never guesses missing seller lots from a current collection',async t=>{
    const f=await paidTestOrder(t);
    assert.equal((await f.act('first','testCancel')).status,200);
    assert.equal((await f.act('first','testStockView')).status,409);
    assert.equal((await f.act('seller','testStockApply',{revision:0})).status,409);
    const old=await paidTestOrder(t,'offer');
    await receiveForStock(old);
    old.db.exec('DELETE FROM sf_test_picks');
    assert.equal((await old.act('seller','testStockView')).body.stock.unavailable,true);
    assert.equal((await old.act('seller','testStockApply',{revision:0})).status,409);
    assert.equal((await old.act('first','testStockView')).body.stock.changes[0].after,3);
});

test('multiple lots commit together, grouped for buyer and individually reversible by seller',async t=>{
    const f=setup(t),{stock,put,trade,db}=f;
    stock.lots[0].qty=4;
    addLot(stock,{key,bin:'Hidden location',qty:3});
    await put();
    const offer=await proposal(f);
    assert.equal(offer.picks.length,2);
    const ref=offer.id;
    assert.equal((await trade('seller','sendOffer',offer)).status,200);
    assert.equal((await trade('first','counterOffer',{id:ref,round:0,delivery:'ship',cents:2500,confirm:true})).status,200);
    assert.equal((await trade('seller','acceptOffer',{id:ref,round:1,confirm:true})).status,200);
    const input={kind:'offer',ref,confirm:true};
    const act=(who,action,data={})=>trade(who,action,{...input,...data},{services:sim});
    input.deadline=(await act('first','testOrder')).body.order.deadline;
    input.id=(await act('seller','testQuote',parcel)).body.order.id;
    await act('seller','testApprove');
    input.deadline=(await act('first','testPay',{total:3000})).body.order.deadline;
    await receiveForStock({act});
    const view=async who=>(await act(who,'testStockView')).body.stock;
    const plan=await view('seller');
    assert.equal(plan.changes.length,2);
    assert.equal((await view('first')).changes.length,1);
    assert.equal((await act('seller','testStockApply',{revision:0})).status,200);
    assert.equal(db.prepare('SELECT SUM(delta) n FROM sf_test_stock_lines').get().n,-3);
    assert.equal((await act('seller','testStockUndo',{revision:1})).status,200);
    assert.deepEqual((await view('seller')).changes,plan.changes);
});

async function startReturn(f) {
    await dispute(f);
    assert.equal((await f.act('first','testRequestReturn')).status,200);
    assert.equal((await f.act('seller','testApproveReturn')).status,200);
}

for (const kind of ['listing','offer']) test('US return from '+kind+' holds funds, separates roles and releases original reservation',async t=>{
    const f=await paidTestOrder(t,kind), {act,read,db}=f;
    const before=db.prepare('SELECT * FROM sf_collections').all();
    assert.equal((await act('first','testStockOpt',{enabled:true})).status,200);
    assert.equal((await read('seller')).autoStock,false);
    assert.equal((await act('first','testRequestReturn')).status,409);
    await dispute(f);
    assert.equal((await act('seller','testRequestReturn')).status,409);
    assert.equal((await act('second','testRequestReturn')).status,409);
    assert.equal((await act('first','testRequestReturn')).status,200);
    assert.equal((await act('first','testApproveReturn')).status,409);
    assert.equal((await act('first','testResolveIssue')).status,409);
    assert.equal((await act('seller','testApproveReturn')).status,200);
    assert.equal((await act('seller','testRefund')).status,409);
    assert.equal((await act('seller','testReturnLabel')).status,409);
    assert.equal((await act('first','testReturnLabel')).body.order.back.stage,'label');
    assert.equal((await act('first','testReturnLabel')).status,409);
    assert.equal((await read('seller')).back.pdf,undefined);
    assert.equal((await act('seller','testReturnReceived')).status,409);
    assert.equal((await act('seller','testReturnTransit')).status,409);
    assert.equal((await act('first','testReturnTransit')).body.order.back.stage,'transit');
    assert.equal((await act('first','testReturnDelivery')).status,409);
    assert.equal((await act('seller','testReturnDelivery')).body.order.back.stage,'delivered');
    assert.equal((await act('first','testReturnReceived')).status,409);
    assert.equal((await act('seller','testReturnReceived')).body.closed,true);
    assert.equal((await act('seller','testReturnReceived')).status,409);
    const {receipt}=(await act('first','testReceipt')).body;
    assert.equal(receipt.status,'succeeded');
    assert.equal(receipt.amount,3000);
    assert.equal(receipt.return_stage,'received');
    assert.equal(receipt.delta,null);
    assert.equal(db.prepare('SELECT label FROM sf_test_returns').get().label,null);
    for (const table of ['sf_test_moves','sf_test_stock_log','sf_test_stock_opt','sf_test_holds','sf_test_disbursements'])
        assert.equal(db.prepare('SELECT COUNT(*) n FROM '+table).get().n,0,table);
    assert.deepEqual(db.prepare('SELECT * FROM sf_collections').all(),before);
    assert.ok((await act('first','testOrders')).body.notices.some(n=>n.event==='return_received'));
});

test('private US presets only, immutable quote and no contact details in either order list',async t=>{
    const f=await reservation(t),{act,input,read,db}=f;
    assert.equal((await act('first','testPlace',{place:'private house'})).status,409);
    assert.equal((await act('second','testPlace',{place:'studio'})).status,409);
    assert.equal((await act('first','testPlace',{place:'studio'})).body.order.address.zip,'94103');
    input.id=(await act('seller','testQuote',{...parcel,address_to:{country:'GB'}})).body.order.id;
    await act('seller','testApprove');
    assert.equal((await act('first','testPlace',{place:'default'})).status,409);
    db.exec("UPDATE sf_test_routes SET place='default'");
    assert.equal((await read('first')).address.zip,'94103');
    assert.equal((await read('seller')).address.zip,'94117');
    assert.doesNotMatch(JSON.stringify(await read('seller')),/94103|Mission|studio|email|phone/);
    assert.doesNotMatch(JSON.stringify((await act('first','testOrders')).body),/94103|Mission|94117|Clayton|studio/);
    assert.doesNotMatch(db.prepare('SELECT quote FROM sf_test_orders').get().quote,/94103|Mission|Clayton|example.com|private house/);
});

test('automatic stock updates require independent consent, support undo and skip competing claims',async t=>{
    const f=await paidTestOrder(t),{act,db,input,trade}=f;
    for (const who of ['first','seller']) assert.equal((await act(who,'testStockOpt',{enabled:true})).status,200);
    await receiveForStock(f);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM sf_test_stock_log').get().n,2);
    assert.equal((await act('first','testStockUndo',{revision:1})).body.stock.applied,false);
    assert.equal((await act('seller','testStockView')).body.stock.applied,true);
    await act('seller','testEnd');
    await trade('first','reserve',{id:input.ref},{services:sim});
    delete input.id;
    input.deadline=(await f.read('seller')).deadline;
    input.id=(await act('seller','testQuote',parcel)).body.order.id;
    await act('seller','testApprove');
    input.deadline=(await act('first','testPay',{total:3000})).body.order.deadline;
    assert.equal((await act('seller','testStockOpt',{enabled:true})).status,200);
    assert.equal((await act('first','testStockOpt',{enabled:true})).status,200);
    assert.equal((await act('first','testStockOpt',{enabled:false})).status,200);
    await receiveForStock(f);
    assert.equal((await act('seller','testStockView')).body.stock.short,true);
    assert.equal((await act('seller','testOrders')).body.history.find(r=>r.id===input.id).auto_stock,'review');
    assert.equal((await act('first','testStockView')).body.stock.applied,false);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM sf_test_stock_log').get().n,3);
});

test('escalated approved return blocks seller release and stale acceptance, reviewer can refund',async t=>{
    const f=await paidTestOrder(t);
    f.db.exec("INSERT INTO sf_test_reviewers VALUES('second')");
    await startReturn(f);
    assert.equal((await f.act('first','testEscalate')).status,200);
    assert.equal((await f.act('first','testReturnLabel')).status,409);
    assert.equal((await f.act('second','testRuleRelease')).status,409);
    assert.equal((await f.act('second','testRuleRefund')).status,200);
    assert.equal((await f.act('seller','testReceipt')).body.receipt.status,'succeeded');
});

test('signed test return scans are direction-specific, one label survives lost response, one refund',async t=>{
    const f=await readyPayout(t,false), {act,services,client,db,read,input}=f;
    const {env}=testReceiver(f);
    for (const step of ['testTransit','testDelivered']) await act('seller',step);
    await act('first','testIssue',{reason:'damaged'});
    await act('first','testRequestReturn');
    await act('seller','testApproveReturn');
    let creates=0, refunds=0;
    const tracking='9400111112222233334444',ref='return-'+input.id;
    services.label=async id=>{assert.equal(id,ref); creates++;throw Error('lost response');};
    services.recover=async id=>{
        assert.equal(id,ref);
        return {transaction:'tx_return',pdf:'https://deliver.goshippo.com/return.pdf',tracking};
    };
    assert.equal((await act('first','testReturnLabel')).status,503);
    assert.equal((await act('first','testReturnLabel')).status,409);
    assert.equal((await act('first','testReturnCheck')).body.order.back.pdf,'https://deliver.goshippo.com/return.pdf');
    assert.equal(creates,1);
    assert.equal((await read('seller')).back.pdf,undefined);
    const time=Math.floor(Date.now()/1000);
    const send=async (metadata,status='DELIVERED',age=0,carrier='usps')=>{
        const payload=JSON.stringify({event:'track_updated',test:true,data:{metadata,carrier,tracking_number:tracking,
            address_from:{name:'omit me'},tracking_status:{status,status_date:new Date(time*1000-age).toISOString()}}});
        const sig=createHmac('sha256',env.SHIPPO_SECRET).update(time+'.'+payload).digest('hex');
        const res=await receiver.fetch(new Request('https://events.example.org/shippo/tracking',{
            method:'POST',headers:{'shippo-auth-signature':'t='+time+',v1='+sig},body:payload}),env);
        assert.equal(res.status,204);
    };
    await send(ref,'DELIVERED',0,'shippo');
    assert.equal(db.prepare("SELECT topic FROM sf_test_signals WHERE channel='shippo'").get().topic,'track_updated');
    await send(input.id);
    await send(ref,'DELIVERED',10000);
    assert.equal((await read('first')).back.stage,'label');
    await send(ref);
    await send(ref);
    assert.equal(db.prepare("SELECT count(*) n FROM sf_test_inbox WHERE handled IS NULL").get().n,1);
    assert.doesNotMatch(db.prepare("SELECT payload FROM sf_test_inbox WHERE handled IS NULL").get().payload,/omit me|address|pdf/);
    assert.equal((await read('seller')).back.stage,'delivered');
    assert.equal((await act('seller','testPayout')).status,409);
    client.refunds={create:async data=>{refunds++;return {...data,object:'refund',id:'re_test_return',currency:'usd',status:'succeeded'};}};
    assert.equal((await act('seller','testReturnReceived')).body.closed,true);
    assert.equal((await act('seller','testReturnReceived')).status,409);
    assert.equal(refunds,1);
});

test('USPS return uses original sample addresses once and is_return, no member contacts',async()=>{
    let shipment;
    const provider=testServices(sandbox,'https://preview.vercel.app',{client:{},send:async(url,init)=>{
        const body=JSON.parse(init.body);
        if (url.endsWith('/addresses/')) return Response.json({...body,validation_results:{is_valid:true}});
        shipment=body;
        return Response.json({test:true,status:'SUCCESS',rates:[
            {provider:'USPS',test:true,object_id:'return_rate',currency:'USD',amount:'6.00',servicelevel:{token:'usps_priority'}}]});
    }});
    const rate=await provider.rate({length:4,width:3,height:2,weight:12},false,{sender:'studio',buyer:'default'},true);
    assert.equal(rate.id,'return_rate');
    assert.equal(shipment.address_from.zip,'94103');
    assert.equal(shipment.address_to.zip,'75202');
    assert.deepEqual(shipment.extra,{is_return:true});
    await assert.rejects(provider.rate({},false,{sender:'not a preset'},true));
});
