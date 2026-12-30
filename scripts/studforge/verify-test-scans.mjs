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
    await attempt('isolated checkout',async()=>{
        await q('CREATE TABLE IF NOT EXISTS sf_tmp7_523f39b19 (id TEXT PRIMARY KEY, session TEXT, link TEXT)');
        if ((await q('SELECT 1 FROM sf_tmp7_523f39b19 WHERE id=?',id)).length) return 'exists';
        const r=await services.checkout(id,{...quote,expires:Math.floor(Date.now()/1000)+2300});
        await q('INSERT INTO sf_tmp7_523f39b19(id,session,link) VALUES (?,?,?)',id,r.id,r.url);
        return 'created';
    });
}
