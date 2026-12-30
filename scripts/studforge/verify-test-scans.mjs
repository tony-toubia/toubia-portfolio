// One-time check of the existing closed test order with the same inbox
// processor used on preview reads. No new payments, transfers or postage.
import { d1Query,testServices } from '../../src/lib/studforge/market-d1.mjs';
import { drainTestInbox } from '../../src/lib/studforge/test-inbox.mjs';
import { confirmTestEvent } from '../../src/lib/studforge/test-checkout.mjs';
const env=process.env;
const origin=env.STUDFORGE_D1_ORIGIN;
if (env.VERCEL_ENV==='preview' && env.VERCEL_GIT_COMMIT_REF==='codex/studforge-marketplace-foundation' &&
    origin==='https://toubia-portfolio-git-codex-studfor-d7eedc-tony-toubias-projects.vercel.app' && env.STUDFORGE_D1_DATABASE_ID==='4a75f249-12ac-4b97-8a77-5af072e2a73e' &&
    env.STUDFORGE_CHECKOUT==='sandbox' && env.STUDFORGE_STRIPE_TEST_KEY?.startsWith('rk_test_')) {
    const services=testServices(env,origin);
    if (services?.mode!=='sandbox') throw Error('Expected sandbox');
    const q=d1Query(env.STUDFORGE_D1_ACCOUNT_ID,env.STUDFORGE_D1_DATABASE_ID,env.STUDFORGE_D1_TOKEN);
    try {
        const [row]=await q(`SELECT t.id,t.seller,d.amount FROM sf_test_orders t
            JOIN sf_test_disbursements d ON d.order_id=t.id
            JOIN sf_accounts a ON a.id=t.buyer JOIN sf_accounts s ON s.id=t.seller
            WHERE t.mode='sandbox' AND t.state='closed' AND d.status='paid'
            AND a.origin=? AND s.origin=? AND d.amount=2211 ORDER BY t.paid DESC LIMIT 1`,origin,origin);
        let refresh=0;
        if (row) {
            await drainTestInbox(q,origin,row.seller,{...services,refreshPayout:async(query,record)=>{
                if (record.order_id!==row.id) throw Error('wrong fixture');
                const current=await services.refreshPayout(query,record);
                if (current.status==='paid') refresh++;
                return current;
            }},confirmTestEvent);
            const [data]=await q('SELECT count(*) total,count(handled) processed FROM sf_test_inbox WHERE order_id=?',row.id);
            console.log('S8 confirmed payout reads '+refresh+' processed '+data.processed+' of '+data.total);
        }
    } catch { console.log('S8 check unavailable'); }
}
