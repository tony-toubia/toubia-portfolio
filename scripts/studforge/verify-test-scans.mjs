import Stripe from 'stripe';
import { testServices,d1Query } from '../../src/lib/studforge/market-d1.mjs';
const env=process.env;
const origin=env.STUDFORGE_D1_ORIGIN;
if (env.VERCEL_ENV==='preview' && env.VERCEL_GIT_COMMIT_REF==='codex/studforge-marketplace-foundation' &&
    origin==='https://toubia-portfolio-git-codex-studfor-d7eedc-tony-toubias-projects.vercel.app' && env.STUDFORGE_CHECKOUT==='sandbox' && env.STUDFORGE_STRIPE_TEST_KEY?.startsWith('rk_test_')) {
    const services=testServices(env,origin);
    if (services?.mode!=='sandbox') throw Error('Missing test services');
    const attempt=async(name,fn)=>{
        try { console.log('S7 verified '+name+' '+await fn()); }
        catch (err) {console.log('S7 unavailable '+name+' '+(Number(err?.statusCode)||0)+' '+(err.code==='resource_missing'?'missing':'check')); }
    };
    const id='sf-refund-check-7-523f39b19';
    const q=d1Query(env.STUDFORGE_D1_ACCOUNT_ID,env.STUDFORGE_D1_DATABASE_ID,env.STUDFORGE_D1_TOKEN);
    await attempt('refund lookup',async()=>{
        const [record]=await q('SELECT session FROM sf_tmp7_523f39b19 WHERE id=?',id);
        if(!record?.session?.startsWith('cs_test_'))return 'wrong record';
        const stripe=new Stripe(env.STUDFORGE_STRIPE_TEST_KEY,{timeout:10000,maxNetworkRetries:1});
        const s=await stripe.checkout.sessions.retrieve(record.session,{expand:['payment_intent.latest_charge']});
        const pi=s.payment_intent, c=pi?.latest_charge;
        if (s.id!==record.session || s.livemode!==false || s.payment_status!=='paid' || s.currency!=='usd' ||
            s.metadata?.order!==id || s.client_reference_id!==id || s.amount_total!==100 || s.metadata?.recipient!=='test-only' ||
            pi?.transfer_group!=='sf-test-'+id || pi.livemode!==false || pi.amount_received!==100 ||
            c?.livemode!==false || c.payment_intent!==pi.id || c.amount_captured!==100 || c.currency!=='usd')return 'mismatch';
        console.log('S7 verified refunded cents '+Number(c.amount_refunded)+' full '+c.refunded);
        const entries=await stripe.refunds.list({charge:c.id,limit:2});
        console.log('S7 verified count '+entries.data.length+' more '+entries.has_more);
        const r=entries.data[0];
        if (!r || r.charge!==c.id || r.metadata?.order!==id || r.amount!==100 || r.currency!=='usd') return 'no match';
        if (!r.id?.startsWith('re_') || entries.data.length!==1 || entries.has_more || !c.refunded ||
            c.amount_refunded!==100 || r.status!=='succeeded')return 'not fully confirmed';
        // Existing refund ID required. This check must never issue a second refund.
        const found=await services.refund({refund:r.id,charge:c.id,amount:100,order_id:id});
        return found.id===r.id ? found.status : 'different';
    });
}
