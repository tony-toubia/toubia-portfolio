// One-time private preview verification. Form no orders or payments, use only built-in US fixtures.
import {testServices} from '../../src/lib/studforge/test-providers.mjs';
import {parcels} from '../../public/studforge/js/checkout-core.mjs';
import {randomUUID} from 'node:crypto';
const env=process.env,origin=env.STUDFORGE_D1_ORIGIN;
if (env.VERCEL_ENV==='preview' && env.VERCEL_GIT_COMMIT_REF==='codex/studforge-marketplace-foundation' &&
    origin==='https://toubia-portfolio-git-codex-studfor-d7eedc-tony-toubias-projects.vercel.app' && env.STUDFORGE_D1_DATABASE_ID==='4a75f249-12ac-4b97-8a77-5af072e2a73e' &&
    env.STUDFORGE_CHECKOUT==='sandbox' && env.STUDFORGE_SHIPPO_TEST_KEY?.startsWith('shippo_test_')) {
    let stage='setup';
    try {
        const s=testServices(env,origin);
        if (s?.mode!=='sandbox') throw Error();
        stage='quote';
        const rate=await s.rate(parcels.small,false,{sender:'default',buyer:'default'},true);
        if (!rate.id || rate.route!=='verified') throw Error();
        stage='test-label';
        const label=await s.label('return-'+randomUUID(),{rate:rate.id,qr:false});
        if (!label.pdf || !label.tracking || !label.transaction) throw Error();
        stage='test-pdf';
        const response=await fetch(label.pdf,{redirect:'error',signal:AbortSignal.timeout(10000)});
        if (!response.ok || !Buffer.from(await response.arrayBuffer()).subarray(0,5).equals(Buffer.from('%PDF-'))) throw Error();
        console.log('SF11 test return PDF verified');
        stage='alternate';
        const alternate=await s.rate(parcels.mailer,false,{sender:'studio',buyer:'default'});
        if (alternate.route==='verified') console.log('SF11 alternate US route verified');
    } catch {console.log('SF11 check failed at '+stage);}
}
