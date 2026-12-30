import { carrierEvent } from '../../../src/lib/studforge/test-carrier-event.mjs';
import Stripe from 'stripe';

const types={
    platform:['checkout.session.completed','checkout.session.async_payment_succeeded','refund.created','refund.updated','refund.failed'],
    connect:['payout.created','payout.paid','payout.updated','payout.canceled','payout.failed'],
};
const reply=status=>new Response(null,{status});
const max=262144;
const valid=value=>typeof value==='string' && /^[A-Za-z0-9_-]{1,120}$/.test(value);

export function compactStripe(event,channel) {
    if (event?.livemode!==false || !valid(event.id) || !types[channel]?.includes(event.type) ||
        (channel==='connect'? !valid(event.account) || !event.account.startsWith('acct_') : !!event.account)) return;
    const obj=event.data?.object;
    if (!obj || !valid(obj.id) || !valid(obj.metadata?.order) || obj.currency!=='usd') return;
    const {id,object,livemode,currency,amount,charge,mode,payment_status,amount_total,client_reference_id}=obj;
    const {order,transfer,recipient}=obj.metadata;
    if (event.type.startsWith('checkout.') && (object!=='checkout.session' || livemode!==false ||
        !id.startsWith('cs_test_') || client_reference_id!==order || payment_status!=='paid' || mode!=='payment')) return;
    if (event.type.startsWith('refund.') && (object!=='refund' || !valid(charge) || !id.startsWith('re_') ||
        (livemode!==undefined && livemode!==false))) return;
    if (channel==='connect' && (object!=='payout' || livemode!==false || !valid(transfer) || !id.startsWith('po_'))) return;
    return {id:event.id,type:event.type,account:event.account,livemode:false,data:{object:{
        id,object,livemode,currency,amount,charge,mode,payment_status,amount_total,client_reference_id,
        metadata:{order,transfer,recipient},
    }}};
}

async function readBytes(req) {
    const chunks=[];
    let size=0;
    for await (const chunk of req.body) {
        if ((size+=chunk.length)>max) throw Error('Too large');
        chunks.push(chunk);
    }
    const bytes=new Uint8Array(size);
    let offset=0;
    for (const chunk of chunks) { bytes.set(chunk,offset); offset+=chunk.length; }
    return bytes;
}

async function tracking(req,env) {
    if (!env.SHIPPO_SECRET) return reply(503);
    const match=/^t=(\d{10}),\s*v1=([0-9a-f]{64})$/i.exec(req.headers.get('shippo-auth-signature')||'');
    if (!match || Math.abs(Date.now()/1000-Number(match[1]))>300 || !req.body) return reply(400);
    let event;
    try {
        const text=new TextDecoder('utf-8',{fatal:true}).decode(await readBytes(req));
        const enc=new TextEncoder();
        const key=await crypto.subtle.importKey('raw',enc.encode(env.SHIPPO_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
        const sig=Uint8Array.from(match[2].match(/../g),hex=>parseInt(hex,16));
        if (!await crypto.subtle.verify('HMAC',key,sig,enc.encode(match[1]+'.'+text))) return reply(400);
        event=JSON.parse(text);
    } catch {return reply(400);}
    if (event?.test!==true || event.event!=='track_updated' || !event.data || event.data.test===false) return reply(204);
    const db=env.TEST_DB;
    // A signed portal sample may use a synthetic carrier. Verify connectivity
    // without storing the sample body or treating it as a parcel scan.
    await db.prepare("INSERT OR REPLACE INTO sf_test_signals VALUES('shippo',unixepoch(),'track_updated')").run();
    const scan=carrierEvent(event.data);
    if (!scan) return reply(204);
    const {results}=await db.prepare(`SELECT t.id,t.direction,t.metadata FROM sf_test_parcels t
        JOIN sf_accounts b ON b.id=t.buyer JOIN sf_accounts s ON s.id=t.seller
        WHERE b.origin=? AND s.origin=? AND t.tracking=? LIMIT 2`)
        .bind(env.TEST_ORIGIN,env.TEST_ORIGIN,scan.tracking).all();
    if (results.length===1 && (!event.data.metadata || event.data.metadata===results[0].metadata)) {
        const order=results[0].id;
        const type=results[0].direction==='back'?'return_tracking':'tracking';
        const id=['shippo',type,order,scan.status,scan.updated].join(':');
        await db.prepare('INSERT OR IGNORE INTO sf_test_inbox(id,order_id,payload) VALUES(?,?,?)')
            .bind(id,order,JSON.stringify({type,scan})).run();
    }
    return reply(204);
}

async function ingest(req,env,channel) {
    const secret=channel==='connect'?env.CONNECT_SECRET:env.PLATFORM_SECRET;
    if (!secret?.startsWith('whsec_') || env.CONNECT_SECRET===env.PLATFORM_SECRET) return reply(503);
    const sig=req.headers.get('stripe-signature');
    if (!sig || !req.body || Number(req.headers.get('content-length'))>max) return reply(400);
    let event;
    try {
        const bytes=await readBytes(req);
        event=await Stripe.webhooks.constructEventAsync(bytes,sig,secret,300,Stripe.createSubtleCryptoProvider());
    } catch {return reply(400);}
    if (event.livemode!==false || !types[channel].includes(event.type) || !!event.account!==(channel==='connect')) return reply(204);
    const db=env.TEST_DB;
    const data=compactStripe(event,channel);
    if (data) {
        const order=data.data.object.metadata.order;
        await db.prepare(`INSERT OR IGNORE INTO sf_test_inbox(id,order_id,payload)
            SELECT ?,t.id,? FROM sf_test_orders t JOIN sf_accounts b ON b.id=t.buyer JOIN sf_accounts s ON s.id=t.seller
            WHERE t.id=? AND b.origin=? AND s.origin=? AND t.mode='sandbox'`)
            .bind(data.id,JSON.stringify(data),order,env.TEST_ORIGIN,env.TEST_ORIGIN).run();
    }
    await db.prepare('INSERT OR REPLACE INTO sf_test_signals VALUES(?,unixepoch(),?)').bind(channel,event.type).run();
    return reply(204);
}

export default {
    async fetch(req,env) {
        const url=new URL(req.url);
        if (req.method==='POST' && !url.search && url.pathname==='/shippo/tracking') {
            try { return await tracking(req,env); } catch {return reply(503);}
        }
        if (req.method!=='POST' || !['/stripe/platform','/stripe/connect'].includes(url.pathname) || url.search)
            return reply(404);
        try { return await ingest(req,env,url.pathname.slice(8)); } catch {return reply(503);}
    },
    async scheduled(_,env) {
        await env.TEST_DB.batch([
            env.TEST_DB.prepare('DELETE FROM sf_test_inbox WHERE received<unixepoch()-604800'),
            env.TEST_DB.prepare("UPDATE sf_test_returns SET label=NULL,quote=NULL WHERE label IS NOT NULL AND order_id IN (SELECT id FROM sf_test_orders WHERE deadline<=unixepoch())"),
            env.TEST_DB.prepare('DELETE FROM sf_test_evidence WHERE expires<=unixepoch()'),
        ]);
    },
};
