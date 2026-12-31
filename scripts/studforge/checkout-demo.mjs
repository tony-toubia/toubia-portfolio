// Local disposable demo. No D1 binding, login route, provider keys or outbound requests.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync } from 'node:zlib';
import { marketAction, testServices } from '../../src/lib/studforge/market-d1.mjs';
import { blank, addCopy, inventoryCatalog } from '../../public/studforge/js/collection-core.mjs';

const read=path=>readFileSync(new URL('../../'+path,import.meta.url));
const load=name=>JSON.parse(gunzipSync(read('public/studforge/data/collection/'+name+'.json.gz')));
const catalog=inventoryCatalog(load('catalog'),load('manifests'));
const db=new DatabaseSync(':memory:');
for (const name of ['0001_market','0002_bounties','0003_offers','0004_fulfillment','0005_test_checkout','0006_test_payouts','0007_test_delivery','0008_test_resolution','0009_test_readiness','0010_test_operations','0011_test_recovery','0012_test_members','0013_test_fulfillment','0014_test_returns','0015_handoff_arrays'])
    db.exec(read('db/studforge/d1/'+name+'.sql').toString());
const q=async(sql,...values)=>db.prepare(sql).all(...values.map(String));
const port=Number(process.env.STUDFORGE_DEMO_PORT||4346);
if (!Number.isInteger(port) || port<1024 || port>65535) throw Error('Invalid demo port');
const host='127.0.0.1:'+port, origin='http://'+host;
const services=testServices({STUDFORGE_CHECKOUT:'simulate'},'http://localhost:'+port);
const action=(owner,action,body)=>marketAction(q,owner,origin,{...body,owner,action},()=>catalog,services);
for (const owner of ['buyer','seller','reviewer','appeal'])
    await q('INSERT INTO sf_accounts(id,origin,credential,public_key,counter) VALUES(?,?,?,?,0)',owner,origin,owner,'test');
await q("INSERT INTO sf_test_reviewers(owner) VALUES('reviewer'),('appeal')");
const stock=blank(), version=catalog.manifest(catalog.index.sets['21319-1'][2][0].id);
const copy=addCopy(stock,version,true);
copy.sale=true;
await q("UPDATE sf_collections SET revision=1,stock=? WHERE owner='seller'",JSON.stringify(stock));
const id=randomUUID();
const listing=await action('seller','publish',{id,revision:1,ref:{kind:'copy',id:copy.id},confirm:true,
    details:{delivery:'ship',priceBasis:'items',cents:2500,box:'yes',manual:'yes',stickers:'unknown'}});
if (listing.status!==200) throw Error('Could not prepare sample');
async function reserve() {
    const result=await action('buyer','reserve',{id});
    if (result.status!==200) throw Error('Could not reserve sample');
}
await reserve();
const assets=new Map([['/',['text/html','scripts/studforge/checkout-demo.html']],
    ['/kit.png',['image/png','public/studforge/thumbnails/21319-1.png']]]);
for (const name of ['checkout','checkout-core','test-desk','test-sales','test-operations','test-trust','test-stock','test-returns']) assets.set('/'+name+'.mjs',['text/javascript','public/studforge/js/'+name+'.mjs']);
for (const name of ['collection','style','market']) assets.set('/'+name+'.css',['text/css','public/studforge/css/'+name+'.css']);
const allowed=['testPlace','testStockOpt','testRequestReturn','testApproveReturn','testReturnLabel','testReturnCheck',
    'testReturnTransit','testReturnDelivery','testReturnReceived','testReturnCarrier','testReturnRefresh','testStockView','testStockApply','testStockUndo','testSales','testOrders','testOrder','testQuote','testApprove','testRequote','testPay','testLabel','testEnd',
    'testTransit','testDelivered','testIssue','testAcceptDelivery','testResolveIssue','testCancel','testRefund','testRetryRefund',
    'testEscalate','testRuleRefund','testRuleRelease','testRead','testReconcile','testReceipt','testResume',
    'testFailure','testReturn','testEvidence','testPhoto','testRemovePhoto'];
createServer(async(req,res)=>{
    const reply=(code,body='',type='application/json')=>{
        res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY'});
        res.end(body);
    };
    if (req.headers.host!==host) return reply(403);
    const path=req.url.split('?')[0];
    if (req.method==='GET' && assets.has(path)) {
        const [type,file]=assets.get(path);
        try {
            return reply(200,read(file),type);
        } catch (error) {
            if (error.code !== 'ENOENT') return reply(500);
            // Production cards are hosted separately. Keep the demo offline.
            if (path !== '/kit.png') return reply(404);
            return reply(200, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 72"><rect width="96" height="72" rx="8" fill="#252c36"/><text x="48" y="41" text-anchor="middle" font-family="sans-serif" fill="#ffd144">#21319</text></svg>', 'image/svg+xml');
        }
    }
    if (req.method!=='POST' || req.headers.origin!==origin || path!=='/demo') return reply(403);
    try {
        let raw='';
        for await (const chunk of req) {
            raw+=chunk;
            if (raw.length>760000) return reply(413);
        }
        const {who,method,fields}=JSON.parse(raw);
        if (!['buyer','seller','reviewer','appeal'].includes(who)) return reply(403);
        if (method==='restart') { await reserve(); return reply(200,'{}'); }
        if (!allowed.includes(method) && !String(method).startsWith('testOps')) return reply(400);
        const result=await action(who,method,fields);
        reply(result.status,JSON.stringify(result.body));
    } catch { reply(400,'{}'); }
}).listen(port,'127.0.0.1',()=>console.log('StudForge local checkout demo · '+origin));
