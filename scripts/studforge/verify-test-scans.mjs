import Stripe from 'stripe';
import { statement } from '../../src/lib/studforge/test-statement.mjs';
import { support } from '../../src/lib/studforge/test-support.mjs';
// Temporary check on the private test preview only. Never create a checkout,
// refund, transfer, payout or postage. Log only checks, never provider data.
import { d1Query,testServices } from '../../src/lib/studforge/market-d1.mjs';
const env=process.env;
const origin=env.STUDFORGE_D1_ORIGIN;
if (env.VERCEL_ENV==='preview' && env.VERCEL_GIT_COMMIT_REF==='codex/studforge-marketplace-foundation' &&
    origin==='https://toubia-portfolio-git-codex-studfor-d7eedc-tony-toubias-projects.vercel.app' && env.STUDFORGE_D1_DATABASE_ID==='4a75f249-12ac-4b97-8a77-5af072e2a73e' &&
    env.STUDFORGE_CHECKOUT==='sandbox' && env.STUDFORGE_STRIPE_TEST_KEY?.startsWith('rk_test_')) {
    const services=testServices(env,origin);
    if (services?.mode!=='sandbox') throw Error('Missing test services');
    try {
        const q=d1Query(env.STUDFORGE_D1_ACCOUNT_ID,env.STUDFORGE_D1_DATABASE_ID,env.STUDFORGE_D1_TOKEN);
        const [row]=await q(`SELECT t.seller,d.recipient,t.paid FROM sf_test_orders t
            JOIN sf_test_disbursements d ON d.order_id=t.id
            JOIN sf_accounts a ON a.id=t.buyer JOIN sf_accounts s ON s.id=t.seller
            WHERE t.mode='sandbox' AND t.state='closed' AND d.status='paid'
            AND a.origin=? AND s.origin=? ORDER BY t.paid DESC LIMIT 1`,origin,origin);
        if (row) {
            const month=new Date(row.paid*1000).toISOString().slice(0,7);
            const help=await support(q,row.seller,origin,'sandbox',{action:'testOpsHelp'});
            console.log('S9 support read '+help.status);
            const result=await statement(q,row.seller,origin,services,{month,side:'seller'});
            console.log('S9 seller read '+(result.body.unavailable||'verified')+' rows '+result.body.rows.length+
                ' matched '+result.body.rows.filter(l=>l.id && !l.flag).length);
            const first=Date.parse(month+'-01T00:00:00Z')/1000;
            const end=Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),1)/1000;
            for (const [name,acct] of [['platform',null],['connected',row.recipient]]) {
                try {
                    const lines=await services.readMonth(acct,first,end);
                    console.log('S9 '+name+' test activity read '+lines.length);
                } catch(e) {
                    const permissions=err=>(String(err?.message).match(/(?:rak_[a-z_]+|[a-z_]+_read)\b/g)||[]).slice(0,10).join(',');
                    console.log('S9 '+name+' unavailable '+(Number(e.statusCode)||0)+' '+permissions(e));
                    try {
                        const stripe=new Stripe(env.STUDFORGE_STRIPE_TEST_KEY,{maxNetworkRetries:0,timeout:5000});
                        await stripe.balanceTransactions.list({limit:1,created:{gte:first,lt:end}},acct?{stripeAccount:acct}:{});
                        console.log('S9 '+name+' basic read OK');
                    } catch (err) {
                        console.log('S9 '+name+' basic read '+(Number(err.statusCode)||0)+' '+permissions(err));
                    }
                }
            }
        } else console.log('S9 no verified test payout');
    } catch(e) {console.log('S9 setup unavailable '+(Number(e.statusCode)||0));}
}
