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
import { matchStock } from '../../public/studforge/js/bounty-match.mjs';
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
    async function q(sql,...params) {
        try { return db.prepare(sql).all(...params.map(String)); }
        catch(e) { if (e.message.includes('listed stock is locked')) throw Error('locked'); throw e; }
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
