// One-time sandbox delivery test. Only metadata on two existing StudForge
// fixtures can be updated. No create, refund, transfer or payout calls.
import Stripe from 'stripe';
import { d1Query,testServices } from '../../src/lib/studforge/market-d1.mjs';
const env=process.env;
const origin=env.STUDFORGE_D1_ORIGIN;
if (env.VERCEL_ENV==='preview' && env.VERCEL_GIT_COMMIT_REF==='codex/studforge-marketplace-foundation' &&
    origin==='https://toubia-portfolio-git-codex-studfor-d7eedc-tony-toubias-projects.vercel.app' && env.STUDFORGE_D1_DATABASE_ID==='4a75f249-12ac-4b97-8a77-5af072e2a73e' &&
    env.STUDFORGE_CHECKOUT==='sandbox' && env.STUDFORGE_STRIPE_TEST_KEY?.startsWith('rk_test_') &&
    testServices(env,origin)?.mode==='sandbox') {
    const stripe=new Stripe(env.STUDFORGE_STRIPE_TEST_KEY,{timeout:8000,maxNetworkRetries:1});
    const q=d1Query(env.STUDFORGE_D1_ACCOUNT_ID,env.STUDFORGE_D1_DATABASE_ID,env.STUDFORGE_D1_TOKEN);
    async function marker(type,service,obj,options={}) {
        if (!obj || obj.metadata?.sf_delivery_check!==undefined) return console.log('S8 '+type+' skipped');
        const key='sf-private-s8-notification-check-1-'+type;
        try {
            const r=await service.update(obj.id,{metadata:{sf_delivery_check:'test'}},{...options,idempotencyKey:key});
            if (r.id!==obj.id || r.metadata?.sf_delivery_check!=='test') throw Error('metadata');
            console.log('S8 '+type+' test update confirmed');
        } finally {
            const r=await service.update(obj.id,{metadata:{sf_delivery_check:''}},{...options,idempotencyKey:key+'-clear'});
            if (r.id===obj.id && !r.metadata?.sf_delivery_check && r.metadata?.order===obj.metadata.order)
                console.log('S8 '+type+' cleared');
        }
    }
    try {
        const id='sf-refund-check-7-523f39b19';
        const list=await stripe.refunds.list({limit:10});
        const matches=list.data.filter(r=>r.object==='refund' && r.metadata?.order===id &&
            r.id.startsWith('re_') && r.livemode!==true && r.currency==='usd' && r.amount===100 && r.status==='succeeded');
        if (matches.length===1) {
            const r=matches[0];
            const c=await stripe.charges.retrieve(r.charge);
            if (c.livemode===false && c.id===r.charge && c.amount_refunded===100 && c.refunded &&
                c.amount_captured===100 && c.currency==='usd' && c.transfer_group==='sf-test-'+id)
                await marker('platform',stripe.refunds,r);
            else console.log('S8 platform charge unmatched');
        } else console.log('S8 platform no match');
    } catch(e) { console.log('S8 platform unavailable '+(Number(e.statusCode)||0)); }
    try {
        const [row]=await q(`SELECT d.* FROM sf_test_orders t JOIN sf_test_disbursements d ON d.order_id=t.id
            JOIN sf_accounts a ON a.id=t.buyer JOIN sf_accounts s ON s.id=t.seller
            WHERE t.mode='sandbox' AND t.state='closed' AND d.status='paid'
            AND a.origin=? AND s.origin=? ORDER BY t.paid DESC LIMIT 1`,origin,origin);
        if (row && row.payout?.startsWith('po_') && row.recipient?.startsWith('acct_')) {
            const opts={stripeAccount:row.recipient};
            const p=await stripe.payouts.retrieve(row.payout,{},opts);
            if (p.id===row.payout && p.status==='paid' && p.livemode===false && p.amount===row.amount &&
                p.currency==='usd' && p.metadata?.transfer===row.transfer && p.metadata.order===row.order_id)
                await marker('connect',stripe.payouts,p,opts);
            else console.log('S8 connect unmatched');
        }
    } catch(e) { console.log('S8 connect unavailable '+(Number(e.statusCode)||0)); }
}
