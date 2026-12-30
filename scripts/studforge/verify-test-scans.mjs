// Temporary check on the private test preview only. Never create a checkout,
// refund, transfer, payout or postage. Log only checks, never provider data.
import { d1Query,testServices } from '../../src/lib/studforge/market-d1.mjs';
const env=process.env;
const origin=env.STUDFORGE_D1_ORIGIN;
if (env.VERCEL_ENV==='preview' && env.VERCEL_GIT_COMMIT_REF==='codex/studforge-marketplace-foundation' &&
    origin==='https://toubia-portfolio-git-codex-studfor-d7eedc-tony-toubias-projects.vercel.app' && env.STUDFORGE_D1_DATABASE_ID==='4a75f249-12ac-4b97-8a77-5af072e2a73e' &&
    env.STUDFORGE_CHECKOUT==='sandbox' && env.STUDFORGE_STRIPE_TEST_KEY?.startsWith('rk_test_')) {
    const checks=[];
    const services=testServices(env,origin,{send:async(url,init)=>{
        const res=await fetch(url,init);
        if (url.endsWith('/addresses/') && res.ok) {
            const data=await res.clone().json();
            checks.push(data.validation_results?.is_valid===true?'valid':'unconfirmed');
        }
        return res;
    }});
    if (services?.mode!=='sandbox') throw Error('Missing test services');
    try {
        const rate=await services.rate({length:10,width:7,height:1,weight:6},false);
        console.log('S8 US fixture check '+rate.route+' USPS');
    } catch { console.log('S8 US fixture check unavailable '+checks.join(' ')); }
    try {
        const q=d1Query(env.STUDFORGE_D1_ACCOUNT_ID,env.STUDFORGE_D1_DATABASE_ID,env.STUDFORGE_D1_TOKEN);
        const [row]=await q(`SELECT t.*,json_extract(t.quote,'$.items') AS cents FROM sf_test_orders t
            JOIN sf_test_disbursements d ON d.order_id=t.id
            JOIN sf_accounts a ON a.id=t.buyer JOIN sf_accounts s ON s.id=t.seller
            WHERE t.mode='sandbox' AND t.state='closed' AND d.status='paid'
            AND a.origin=? AND s.origin=? ORDER BY t.paid DESC LIMIT 1`,origin,origin);
        if (row) {
            await services.reconcileFees(q,row);
            const matched=await q('SELECT kind FROM sf_test_finance WHERE order_id=?',row.id);
            console.log('S8 test balances verified '+matched.length);
        } else console.log('S8 no existing test payout');
    } catch(e) { console.log('S8 test balances unavailable '+(Number(e.statusCode)||0)+' '+
        (e.message==='Unmatched test balance record'?'balance':e.message==='Mismatched test record'?'order':'check')); }
}
