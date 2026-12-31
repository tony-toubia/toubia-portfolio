import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes} from 'node:crypto';
import {partsRequest} from '../../src/lib/studforge/parts-lab.mjs';
import {interpret,templates} from '../../public/studforge/parts-lab/design.mjs';
import {piece} from '../../public/studforge/parts-lab/viewer.mjs';

const origin='https://studio.example';
const token=()=>randomBytes(32).toString('base64url');
const sql=f=>readFileSync(new URL('../../db/studforge/d1/'+f,import.meta.url),'utf8');
const request={action:'request',email:'example@example.test',description:templates.Arch,part:interpret(templates.Arch),
  notes:'For a garden scene',quantity:3,rights:true,use:4};
function fixture(t) {
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(sql('0001_market.sql'));
  db.exec(sql('0016_parts_lab.sql'));
  db.exec(sql('0016_parts_lab.sql'));
  const q=(s,...args)=>db.prepare(s).all(...args.map(String));
  const admin=token(),guest=token();
  for (const [id,key] of [['staff',admin],['visitor',guest]]){
    q('INSERT INTO sf_accounts(id,origin,credential,public_key,counter) VALUES(?,?,?,?,0)',id,origin,id,'');
    q('INSERT INTO sf_sessions(token_hash,owner,expires) VALUES (?,?,unixepoch()+60)',createHash('sha256').update(key).digest('hex'),id);
  }
  q('INSERT INTO sf_print_reviewers(owner) VALUES (?)','staff');
  const call=(body,session,overrides)=>partsRequest(q,{body,origin,session,network:'test',...overrides});
  return {call,q,admin,guest};
}

test('all four local templates produce geometry and socket connections',()=>{
  for(const [shape,prompt] of Object.entries(templates)){
    if(shape==='Curve')continue;
    const spec=interpret(prompt);
    assert.equal(spec.shape,shape);
    for(const dims of [{}, {width:4,depth:2,height:12}, {width:16,depth:10,height:96}]) {
      const {model,dispose}=piece({...spec,...dims});
      assert.ok(model.children.length>=6);
      for(const child of model.children)assert.ok(child.geometry.attributes.position.array.every(Number.isFinite));
      dispose();
    }
  }
  assert.deepEqual(interpret('An arch over a white bridge 12x4 72mm'),{shape:'Arch',color:'White',width:12,depth:4,height:72});
  assert.throws(()=>interpret('A red mount 90 x 3'));
});

test('a winding neck preview, connection edits and custom briefs survive quote review', async t=>{
  const {call,admin}=fixture(t);
  const description='A long windy snake like neck that can pop onto a mini fig neck and connect to a mini fig head';
  const curve=interpret(description);
  assert.deepEqual(curve,{shape:'Curve',height:64,turns:2,bend:7,thickness:6,color:'Green',bottom:'socket',top:'peg'});
  const {model,dispose}=piece(curve);
  assert.ok(model.getObjectByName('bottom') && model.getObjectByName('top'));
  model.getObjectByName('top').geometry.computeBoundingBox();
  assert.ok(Math.abs(model.getObjectByName('top').geometry.boundingBox.max.y-4.8)<.001);
  for(const child of model.children)assert.ok(child.geometry.attributes.position.array.every(Number.isFinite));
  const xs=model.children[0].geometry.attributes.position;
  const offsets=Array.from({length:xs.count},(_,i)=>xs.getX(i));
  assert.ok(Math.min(...offsets)<-9 && Math.max(...offsets)>9);
  dispose();
  const edited={...curve,color:'Blue',height:80,turns:3,top:'stud'};
  assert.deepEqual(interpret('Blue with three grooves',edited),edited);
  assert.equal(interpret('Twisted body with a ridged edge',interpret(templates.Tray)).shape,'Tray');
  const custom='A flared yellow bell with scalloped edges';
  assert.deepEqual(interpret(custom),{shape:'Custom',color:'Yellow'});
  for(const [text,part] of [[description,edited],[custom,interpret(custom)]]){
    const ticket=token();
    const sent=await call({...request,description:text,part,ticket});
    assert.equal(sent.status,200);
    const result=(await call({action:'status',ticket})).body;
    assert.deepEqual(result.brief.part,part);
    assert.equal(result.brief.description,text);
    assert.ok((await call({action:'queue'},admin)).body.items.some(i=>i.reference===sent.body.reference));
  }
  for(const change of [{top:'toString'},{bottom:'unknown'},{bend:30},{height:15},{turns:2.4},{thickness:-1}]){
    assert.equal((await call({...request,description,part:{...curve,...change},ticket:token()})).status,422);
  }
  assert.throws(()=>interpret('A replica of a minifigure neck'));
  assert.throws(()=>interpret('An entire minifigure'));
});

test('validation, duplicate delivery, throttling and data minimization',async t=>{
  const {call,q}=fixture(t),ticket=token();
  for(const invalid of [{use:100},{notes:'clone a logo'},{quantity:'2'},{rights:false},{email:'missing'},{description:'A replica of part 3001'},{part:{...request.part,width:99}}]){
    assert.equal((await call({...request,ticket,...invalid})).status,422);
  }
  const sent=await call({...request,ticket,method:'Filament',state:'accepted',price:50});
  assert.equal(sent.status,200);
  assert.deepEqual(await call({...request,ticket}),sent);
  assert.equal((await call({...request,ticket,quantity:2})).status,409);
  const {body:status}=await call({action:'status',ticket});
  assert.equal(status.state,'requested');
  assert.equal(status.brief.method,'Resin');
  assert.equal(status.contact,undefined);
  assert.equal(status.history,undefined);
  assert.ok(!JSON.stringify(q('SELECT * FROM sf_print_requests')).includes(ticket));
  for(let i=1;i<8;i++)assert.equal((await call({...request,ticket:token()})).status,200);
  assert.equal((await call({...request,ticket:token()})).status,429);
});

test('only explicitly allowed current sessions see contact information',async t=>{
  const {call,admin,guest,q}=fixture(t),ticket=token();
  await call({...request,ticket});
  for(const sid of [undefined,'',guest,token(),ticket]){
    for(const action of ['queue','share','quote','decline','paid','ship'])assert.equal((await call({action},sid)).status,403);
  }
  assert.equal((await call({action:'queue'},admin,{origin:'https://another.example'})).status,403);
  assert.equal((await call({action:'queue',search:'EXAMPLE@'},admin)).body.items[0].contact,request.email);
  assert.equal((await call({action:'queue',search:'notfound'},admin)).body.items.length,0);
  assert.equal((await call({action:'status',ticket},undefined,{origin:'https://another.example'})).status,404);
  assert.equal((await call({action:'status',ticket:token()})).status,404);
  q('UPDATE sf_sessions SET expires=0');
  assert.equal((await call({action:'queue'},admin)).status,403);
});

test('quoted price is locked to revision, receipts survive replacement and acceptance never takes payment',async t=>{
  const {call,admin}=fixture(t),ticket=token();
  const {reference}=(await call({...request,ticket})).body;
  const quote={action:'quote',reference,revision:0,cents:3450,method:'Filament',days:7,message:'We can make this.'};
  assert.equal((await call({action:'accept',ticket,revision:0})).status,409);
  assert.equal((await call({...quote,cents:-1},admin)).status,422);
  const {body:first}=await call(quote,admin);
  assert.equal(first.item.latest.cents,3450);
  assert.equal((await call(quote,admin)).status,409);
  const {body:second}=await call({...quote,cents:2599,revision:1},admin);
  assert.equal((await call({action:'status',ticket:first.link})).status,404);
  assert.equal((await call({action:'accept',ticket,revision:1})).status,409);
  const accepted=await call({action:'accept',ticket:second.link,revision:2,cents:12});
  assert.equal(accepted.body.state,'accepted');
  assert.equal(accepted.body.latest.cents,2599);
  assert.equal((await call({...quote,revision:3},admin)).status,409);
  const share=await call({action:'share',reference,revision:3},admin);
  assert.equal((await call({action:'status',ticket:second.link})).status,404);
  assert.equal((await call({action:'status',ticket:share.body.link})).body.state,'accepted');
  assert.equal((await call({action:'withdraw',ticket,revision:4})).body.state,'withdrawn');
  assert.equal((await call({...quote,revision:5},admin)).status,409);
});

test('declined requests display the decision and cannot be accepted',async t=>{
  const {call,admin}=fixture(t),ticket=token();
  const {reference}=(await call({...request,ticket})).body;
  const declined=await call({action:'decline',reference,revision:0,message:'Fit cannot be verified.'},admin);
  assert.equal(declined.body.item.state,'declined');
  assert.equal((await call({action:'accept',ticket,revision:1})).status,409);
});
