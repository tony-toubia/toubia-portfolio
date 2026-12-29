import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash, randomUUID, randomBytes, generateKeyPairSync, sign } from 'node:crypto';
import { isoCBOR } from '@simplewebauthn/server/helpers';
import { d1Query, d1Request } from '../../src/lib/studforge/market-d1.mjs';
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
const details = {cents:2400,area:'KC',delivery:'pickup',notes:'',box:'yes',manual:'yes',stickers:'unknown'};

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
    const trade = (owner,action,body={},options={})=>call(owner,'POST',{owner,action,...body},{market:true,...options});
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
    return {db,call,trade,stock,copy,put,sale,publish};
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
        {ref:{kind:'bin',id:copy.id}},{details:{...details,area:''}}]) assert.equal((await publish(fields)).status,400);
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
    assert.equal((await request({kind:'piece',key},{area:''})).status,400);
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
    return {id:randomUUID(),bounty,revision:1,cents:1234,delivery:'pickup',quantity:qty,confirm:true,picks};
}

test('private offers validate exact reviewed picks, price, delivery, minimum and actor',async t=>{
    const ctx=setup(t), {trade,put,stock,call}=ctx;
    stock.lots[0].qty=4;
    addLot(stock,{key,bin:'Hidden location',qty:3});
    await put();
    const quote=await proposal(ctx), {id,bounty}=quote;
    const send=(changes={})=>trade('seller','sendOffer',{...quote,...changes});
    for(const patch of [{confirm:false},{cents:0},{cents:0.3},{delivery:'ship'},{delivery:'either'}])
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
            owner:()=>owner,pilot:()=>true,device:()=>({readDrafts:()=>({stock:[]})}),trade:async(action,params)=>{
                const result=await trade(owner,action,params);
                assert.equal(result.status,200,action);
                return result.body;
            }});
        await market.open();
        return async(action,key)=>{await market.act(action,key);return view.innerHTML;};
    }
    const supplier=await member('seller'), buyer=await member('first');
    await supplier('requests');
    assert.match(await supplier('request',bounty),/Make an offer/);
    assert.match(await supplier('makeOffer'),/Total including delivery/);
    const preview=await supplier('reviewOffer',{quantity:'2',price:'12.34',delivery:'pickup'});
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
    assert.match(await buyer('counterOffer',{price:'10.50',delivery:'pickup'}),/Previous terms/);
    assert.match(await supplier('folder','reply'),/Counteroffer · your turn/);
    assert.match(await supplier('offer',next.id),/\$10.50/);
    assert.match(await supplier('acceptOffer'),/Mark ready for pickup/);
    assert.match(await supplier('packOffer'),/Confirm handoff/);
    assert.match(await supplier('dispatchOffer',{}),/Waiting for the requester/);
    assert.match(await buyer('folder','fulfillment'),/Handed over/);
    assert.match(await buyer('offer',next.id),/Confirm receipt/);
    assert.match(await buyer('receiveOffer'),/Receipt confirmed/);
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
    const terms={...details,minimum:100,amounts:source.lines.map(()=>1),substitutes:'exact',delivery:'either'};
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
    const quote=await proposal(ctx,'first',2,{kind:'piece',key},{delivery:'either'});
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

test('packing keeps a shipment alive beyond bounty expiry, dispatch debits once, only requester confirms',async t=>{
    const ctx=setup(t),{put,trade,call,db,stock}=ctx;
    await put();
    const quote=await proposal(ctx,'first',3,{kind:'piece',key},{delivery:'ship',area:''});
    quote.delivery='ship';
    const {id,bounty}=quote;
    assert.equal((await trade('seller','sendOffer',quote)).status,200);
    const act=(who,action,more={})=>trade(who,action,{id,confirm:true,...more});
    assert.equal((await act('first','acceptOffer')).status,200);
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

test('pickup keeps unrelated copies, hides closed bounty and permits release before handoff',async t=>{
    const ctx=setup(t),{put,trade,stock,call}=ctx;
    const copy=addCopy(stock,version,true);
    await put();
    for (const requester of ['first','second']) {
        const quote=await proposal(ctx,requester,1,{kind:'kit',id:version.id});
        const input={id:quote.id,confirm:true};
        assert.equal((await trade('seller','sendOffer',quote)).status,200);
        assert.equal((await trade(requester,'counterOffer',{...input,round:0,cents:900,delivery:'ship'})).status,409);
        assert.equal((await trade(requester,'acceptOffer',input)).status,200);
        assert.equal((await trade('seller','packOffer',input)).status,200);
        if (requester==='first') {
            assert.equal((await trade(requester,'releaseOffer',input)).status,200);
            assert.equal((await trade('seller','dispatchOffer',input)).status,409);
            continue;
        }
        assert.equal((await trade('seller','dispatchOffer',{...input,carrier:'UPS',tracking:'TRACK1'})).status,409);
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
