import Stripe from 'stripe';
import { testServices,d1Query } from '../../src/lib/studforge/market-d1.mjs';
import { desk } from '../../src/lib/studforge/test-resolution.mjs';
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
    const id='sf-refund-probe-'+env.VERCEL_GIT_COMMIT_SHA.slice(0,12);
    const client=new Stripe(env.STUDFORGE_STRIPE_TEST_KEY,{timeout:9000,maxNetworkRetries:1});
    await attempt('new test payment',async()=>{
        const pi=await client.paymentIntents.create({
            amount:100,currency:'usd',confirm:true,payment_method:'pm_card_visa',
            automatic_payment_methods:{enabled:true,allow_redirects:'never'},
            metadata:{order:id}, description:'StudForge test refund verification'
        },{idempotencyKey:'sf-payment-'+id});
        if (pi.livemode!==false || pi.status!=='succeeded' || pi.amount_received!==100 || pi.metadata?.order!==id ||
            typeof pi.latest_charge!=='string' || !pi.latest_charge.startsWith('ch_')) return 'unconfirmed';
        const rec={order_id:id,charge:pi.latest_charge,amount:100};
        await attempt('isolated refund',async()=>{
            const r=await services.refund(rec);
            console.log('S7 verified refund result '+r.status);
            const confirmed=await services.refund({...rec,refund:r.id});
            return confirmed.status;
        });
        return 'created';
    });
}
