import { testServices,d1Query } from '../../src/lib/studforge/market-d1.mjs';
import { fees } from '../../public/studforge/js/checkout-core.mjs';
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
    const quote={...fees('listing',75,25),service:'USPS test',recipient:'test-only'};
    await attempt('hosted refund',async()=>{
        const [record]=await q('SELECT session FROM sf_tmp7_523f39b19 WHERE id=?',id);
        const row={id,session:record.session,kind:'listing',cents:75,quote:JSON.stringify(quote)};
        const session=await services.retrieve(row.session);
        if(session.livemode!==false||session.metadata.order!==id||session.amount_total!==100||session.payment_status!=='paid')return 'unpaid';
        console.log('S7 verified hosted paid');
        const charge=await services.verifiedCharge(row);
        console.log('S7 verified charge confirmed');
        const rec={order_id:id,charge,amount:100};
        let r;
        try { r=await services.refund(rec); } catch(e) {
            if (e?.statusCode===403) {
                const match=(e.message||'').match(/\b(?:rak|rk|perm)_[a-z_]+\b/gi)||[];
                const terms=(e.message||'').match(/\b(?:write|read|refunds?|charges?|platform|restricted|create|permissions?|resources?|missing|allowed|access|requires|payment|intents?|this|account|test|mode|application|connected|on|with|request|can|be|applied|only|in|insufficient|to|would|resolve|key)\b/gi)||[];
                console.log('S7 unavailable detail '+String(e.type).replace(/[^a-zA-Z]/g,'')+' '+String(e.code).replace(/[^a-zA-Z]/g,''));
                for (const part of match) console.log('S7 unavailable scope '+part.replaceAll('_',' '));
                for(let i=0;i<terms.length;i+=5) console.log('S7 unavailable '+terms.slice(i,i+5).join(' '));
            }
            throw e;
        }
        console.log('S7 verified checkout refund '+r.status);
        const confirmed=await services.refund({...rec,refund:r.id});
        return confirmed.status;
    });
}
