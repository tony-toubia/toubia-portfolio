import { recover } from './test-recovery.mjs';
import { readMonth } from './test-statement.mjs';
import { carrierEvent } from './test-carrier-event.mjs';
import { reconcileFees } from './test-finance.mjs';
import { refundServices } from './test-refunds.mjs';
import { payoutTest, verifiedCharge, readCharge, refreshPayout, checkTransfer } from './test-payouts.mjs';
import Stripe from 'stripe';
import QRCode from 'qrcode';
import { createHash } from 'node:crypto';

// Accept only test keys on an isolated preview or localhost. No live path.
export function sandboxMode(env, origin) {
    if (env.VERCEL_ENV==='production' || !/^(https:\/\/[a-z0-9-]+\.vercel\.app|http:\/\/localhost:\d+)$/.test(origin)) return '';
    if (env.STUDFORGE_CHECKOUT==='simulate') return 'simulate';
    if (env.STUDFORGE_CHECKOUT==='sandbox' && /^[sr]k_test_[a-zA-Z0-9]+$/.test(env.STUDFORGE_STRIPE_TEST_KEY)
        && (!env.STUDFORGE_STRIPE_TEST_WEBHOOK || /^whsec_\w+$/.test(env.STUDFORGE_STRIPE_TEST_WEBHOOK))
        && (!env.STUDFORGE_STRIPE_TEST_CONNECT_WEBHOOK || (/^whsec_\w+$/.test(env.STUDFORGE_STRIPE_TEST_CONNECT_WEBHOOK)
            && env.STUDFORGE_STRIPE_TEST_CONNECT_WEBHOOK!==env.STUDFORGE_STRIPE_TEST_WEBHOOK))
        && /^shippo_test_\w+$/.test(env.STUDFORGE_SHIPPO_TEST_KEY)) return 'sandbox';
    return '';
}

// Fixed shipping fixtures, never member addresses.
const from={name:'StudForge test sender',phone:'+14155550123',email:'studforge-sender@example.com',
    street1:'215 Clayton St',city:'San Francisco',state:'CA',zip:'94117',country:'US'};
const to={name:'StudForge test buyer',phone:'+12145550124',email:'studforge-buyer@example.com',
    street1:'1412 Main St',city:'Dallas',state:'TX',zip:'75202',country:'US'};
const studio={street1:'965 Mission St #572',city:'San Francisco',state:'CA',zip:'94103',country:'US'};
export function sampleAddress(selling,place) {
    const base=selling?from:to;
    if (!['studio','default'].includes(place)) throw Error('Unknown US test address');
    return place==='studio'?{...base,...studio}:{...base};
}
function safeLink(value) {
    try {
        const u=new URL(value);
        return u.protocol==='https:' && !u.username && !u.password &&
            /^(?:(?:[\w-]+\.)*(?:goshippo\.com|shippo\.com)|shippo-delivery(?:-east)?\.s3(?:\.[\w-]+)?\.amazonaws\.com)$/.test(u.hostname)
            ?u.href:'';
    } catch { return ''; }
}

function shipmentLabel(tx,quote) {
    if (!tx.object_id || (tx.rate?.object_id??tx.rate)!==quote.rate) throw Error('Unconfirmed label');
    const pdf=safeLink(tx.label_url);
    if (!pdf) throw Error('Unconfirmed label');
    return {transaction:tx.object_id,pdf,qr:quote.qr?safeLink(tx.qr_code_url):'',tracking:tx.tracking_number||''};
}

function shippo(key,send) {
    const request=async (path,data,query='')=>{
        const r=await send('https://api.goshippo.com/'+path+'/'+query,{
            method:data?'POST':'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000),
            headers:{Authorization:'ShippoToken '+key,'Content-Type':'application/json','SHIPPO-API-VERSION':'2018-02-08'},
            body:data?JSON.stringify({...data,async:false}):undefined,
        });
        if (!r.ok) throw Error('Test shipment unavailable');
        const result=await r.json();
        if (query || path==='addresses' || path.startsWith('tracks/') || path==='refunds' || path.startsWith('refunds/')) return result;
        if (result.test!==true || result.status!=='SUCCESS') throw Error('Test shipment incomplete');
        return result;
    };
    return {
        async voidLabel(transaction,id) {
            if (!transaction || !/^[a-z0-9_-]+$/i.test(transaction) || (id && !/^[a-z0-9_-]+$/i.test(id))) throw Error('Bad reference');
            const r=id?await request('refunds/'+id):await request('refunds',{transaction});
            if (r.test!==true || !r.object_id || (id && id!==r.object_id) || (r.transaction?.object_id??r.transaction)!==transaction)
                throw Error('Unconfirmed test label refund');
            return {id:r.object_id,status:r.status==='SUCCESS'?'succeeded':r.status==='QUEUED'?'queued':'review'};
        },
        async tracking(number) {
            if (typeof number!=='string' || !/^\d{8,34}$/.test(number)) throw Error('Invalid tracking number');
            const data=await request('tracks/usps/'+number);
            if (data.tracking_number!==number || data.test===false) throw Error('Wrong parcel');
            return carrierEvent(data);
        },
        async scan(event) {
            const status=event==='transit'?'TRANSIT':event==='delivered'?'DELIVERED':null;
            if (!status) throw Error('Unknown test scan');
            const number='SHIPPO_'+status;
            const data=await request('tracks/shippo/'+number);
            if (data.test===false || data.carrier!=='shippo' || data.tracking_number!==number ||
                data.tracking_status?.status!==status) throw Error('Unconfirmed sample scan');
        },
        async rate({length,width,height,weight},qr,places={},returning=false) {
            // For USPS, Shippo reverses the original route when is_return is true.
            const sender=sampleAddress(true,places.sender??'default');
            const buyer=sampleAddress(false,places.buyer??'default');
            const checks=await Promise.all([sender,buyer].map(async address=>{
                const result=await request('addresses',{...address,validate:true});
                if (result.test===false || result.country!=='US' || result.state!==address.state ||
                    result.zip?.slice(0,5)!==address.zip || result.validation_results?.is_valid!==true)
                    throw Error('Unverified US test address');
                return true;
            }));
            const shipment=await request('shipments',{address_from:sender,address_to:buyer,
                parcels:[{length:String(length),width:String(width),height:String(height),distance_unit:'in',weight:String(weight),mass_unit:'oz'}],
                extra:returning?{is_return:true}:{qr_code_requested:qr}});
            const rates=shipment.rates.filter(r=>r.provider==='USPS' && r.currency==='USD' && r.test===true &&
                r.object_id && /^\d{1,5}\.\d{2}$/.test(r.amount) && Number(r.amount)>0 &&
                ['usps_ground_advantage','usps_priority'].includes(r.servicelevel?.token));
            const best=rates.sort((a,b)=>Number(a.amount)-Number(b.amount))[0];
            if (!best) throw Error('Missing test rate');
            return {id:best.object_id,route:checks.every(Boolean)?'verified':'sample',shipping:Number(best.amount.replace('.','')),
                service:best.servicelevel.token==='usps_priority'?'USPS Priority Mail':'USPS Ground Advantage'};
        },
        async label(id,quote,transaction) {
            if (transaction && !/^[a-z0-9_-]+$/i.test(transaction)) throw Error('Invalid transaction');
            const tx=transaction?await request('transactions/'+transaction):
                await request('transactions',{rate:quote.rate,label_file_type:'PDF',metadata:id});
            if (transaction && tx.object_id!==transaction) throw Error('Unconfirmed label');
            return shipmentLabel(tx,quote);
        },
        // Read back a single matching test transaction after an interrupted
        // issuance. This path must never place another label order.
        async recover(id,quote,paid) {
            const since=new Date((paid-60)*1000).toISOString().slice(0,19);
            const page=await request('transactions',null,'?object_created_gte='+since+'&results=100');
            const matches=page.results.filter(tx=>tx.test===true && tx.metadata===id &&
                (tx.rate?.object_id??tx.rate)===quote.rate);
            if (page.next || matches.length!==1) throw Error('Ambiguous test transaction');
            const tx=matches[0];
            if (tx.status==='ERROR' && tx.object_id && !tx.label_url && !tx.qr_code_url && !tx.tracking_number) return null;
            if (tx.status!=='SUCCESS') throw Error('pending');
            return shipmentLabel(tx,quote);
        },
    };
}

function connect(stripe,origin) {
    const back=origin+'/studforge/index.html?market=test';
    return {
        async account(seller) {
            const alias=createHash('sha256').update(origin+seller).digest('hex').slice(0,24);
            const account=await stripe.v2.core.accounts.create({
                contact_email:'studforge-'+alias+'@example.com',display_name:'StudForge test seller',
                identity:{country:'us'},dashboard:'express',
                defaults:{responsibilities:{fees_collector:'application',losses_collector:'application'}},
                configuration:{recipient:{capabilities:{stripe_balance:{stripe_transfers:{requested:true}}}}},
                include:['configuration.recipient','identity','requirements'],
            },{idempotencyKey:'sf-test-recipient-v4-'+alias});
            if (account.livemode!==false || !account.id) throw Error('Expected a sandbox recipient');
            return account.id;
        },
        async onboard(account) {
            const link=await stripe.v2.core.accountLinks.create({account,use_case:{
                type:'account_onboarding',account_onboarding:{refresh_url:back,return_url:back},
            }});
            if (link.livemode!==false || new URL(link.url).origin!=='https://connect.stripe.com') throw Error('Invalid link');
            return link.url;
        },
        payout:(q,row,start,active)=>payoutTest(q,row,stripe,start,active),
        async ready(id) {
            const acct=await stripe.v2.core.accounts.retrieve(id,{include:['configuration.recipient','identity']});
            return acct.livemode===false && acct.id===id && acct.identity?.country?.toLowerCase()==='us'
                && acct.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.status==='active';
        },
        async retrieve(session) {
            if (!session.startsWith('cs_test_')) throw Error('Expected a sandbox session');
            return stripe.checkout.sessions.retrieve(session);
        },
        async checkout(id,quote) {
            const item=(name,unit_amount)=>({quantity:1,price_data:{currency:'usd',unit_amount,product_data:{name}}});
            const session=await stripe.checkout.sessions.create({
                mode:'payment',integration_identifier:'studforge_test_kmsqjvht',client_reference_id:id,
                metadata:{order:id,recipient:quote.recipient},payment_intent_data:{transfer_group:'sf-test-'+id},
                line_items:[item('StudForge test items',quote.items),item(quote.service+' · test shipping',quote.shipping)],
                expires_at:quote.expires,success_url:back,cancel_url:back,
            },{idempotencyKey:'sf-test-pay-'+id});
            if (session.livemode!==false || !session.id.startsWith('cs_test_') || new URL(session.url).origin!=='https://checkout.stripe.com')
                throw Error('Invalid Checkout Session');
            return {id:session.id,url:session.url};
        },
    };
}

export function testServices(env,origin,{send=fetch,client}={}) {
    const mode=sandboxMode(env,origin);
    if (!mode) return null;
    if (mode==='simulate') return {
        mode,
        async rate(parcel) { return {id:'sample',shipping:parcel.sample,service:'USPS Ground Advantage · sample'}; },
        async label(id,quote) {
            // Never encode tracking data or present this simulator code as postage.
            const qr=quote.qr?await QRCode.toDataURL('STUDFORGE DEMO ONLY. NO POSTAGE. DO NOT MAIL.',{width:320}):'';
            return {qr,pdf:'',tracking:'DEMO-'+id.slice(0,8).toUpperCase()};
        },
    };
    const stripe=client||new Stripe(env.STUDFORGE_STRIPE_TEST_KEY,{maxNetworkRetries:1,timeout:10000});
    return {mode,...refundServices(stripe,verifiedCharge),...connect(stripe,origin),...shippo(env.STUDFORGE_SHIPPO_TEST_KEY,send),
        reverseTransfer:(q,owner,requestOrigin,input)=>recover(q,stripe,owner,requestOrigin,input),
        readMonth:(account,start,end)=>readMonth(stripe,account,start,end),
        async transferLinks(row) {
            const transfer=await stripe.transfers.retrieve(row.transfer);
            checkTransfer(transfer,{...row,order_id:row.id},'audit');
            const reversals=(transfer.reversals?.data||[]).filter(r=>r.object==='transfer_reversal' &&
                r.transfer===row.transfer && r.currency==='usd' && r.livemode!==true && r.id?.startsWith('trr_'));
            return {deposit:transfer.destination_payment,reversals};
        },
        async refundLink(id) {
            const r=await stripe.refunds.retrieve(id);
            if (r?.id!==id || r.object!=='refund' || r.livemode===true) throw Error('Unmatched test refund');
            return {id,charge:r.charge,amount:r.amount,currency:r.currency};
        },
        // Resolve historical charges from the saved test session only.
        statementCharge:async row=>(await readCharge(stripe,row,JSON.parse(row.quote),true)).id,
        reconcileFees:(q,row)=>reconcileFees(q,stripe,row),
        refreshPayout:(q,record)=>refreshPayout(q,stripe,record),
        verifyConnect:env.STUDFORGE_STRIPE_TEST_CONNECT_WEBHOOK ?
            (body,signature)=>stripe.webhooks.constructEvent(body,signature,env.STUDFORGE_STRIPE_TEST_CONNECT_WEBHOOK) : null,
        verify:env.STUDFORGE_STRIPE_TEST_WEBHOOK ? (body,signature)=>stripe.webhooks.constructEvent(body,signature,env.STUDFORGE_STRIPE_TEST_WEBHOOK) : null};
}
