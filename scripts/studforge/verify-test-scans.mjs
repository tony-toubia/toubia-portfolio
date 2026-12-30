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
    const id='sf-expire-probe-'+env.VERCEL_GIT_COMMIT_SHA.slice(0,12);
    await attempt('database',async()=>{
        const q=d1Query(env.STUDFORGE_D1_ACCOUNT_ID,env.STUDFORGE_D1_DATABASE_ID,env.STUDFORGE_D1_TOKEN);
        const result=await desk(q,'unregistered-test',origin,'sandbox');
        return result.history.length===0 && result.reviews.length===0 && result.notices.length===0;
    });
    await attempt('session expire',async()=>{
        const session=await services.checkout(id,{items:2500,shipping:500,service:'USPS test',recipient:'test-only',expires:Math.floor(Date.now()/1000)+2350});
        return services.expire({session:session.id,id});
    });
    const client=new Stripe(env.STUDFORGE_STRIPE_TEST_KEY,{timeout:8000,maxNetworkRetries:0});
    // Check permission against a nonexistent charge only, no existing charge can be touched.
    await attempt('refund authorization',async()=>{
        try {await client.refunds.create({charge:'ch_studforge_nonexistent_s7_test_only',amount:100});}
        catch(err){if(err?.code==='resource_missing') return 'permitted'; throw err;}
        return 'unexpected';
    });
    await attempt('shipping',async()=>{
        const rate=await services.rate({length:10,width:8,height:4,weight:16},false);
        const label=await services.label(id,{rate:rate.id,qr:false});
        const r=await services.voidLabel(label.transaction);
        return r.status==='queued'?(await services.voidLabel(label.transaction,r.id)).status:r.status;
    });
}
