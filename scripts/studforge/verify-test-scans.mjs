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
        stage='alternate';
        for (const places of [{sender:'studio',buyer:'default'},{sender:'default',buyer:'studio'}]) {
            const rate=await s.rate(parcels.mailer,false,places);
            if (rate.route!=='verified') throw Error();
        }
        console.log('SF11 alternate US routes verified');
    } catch {console.log('SF11 check failed at '+stage);}
}
