// One-time private preview verification. Form no orders or payments, use only built-in US fixtures.
import {testServices} from '../../src/lib/studforge/test-providers.mjs';
import {parcels} from '../../public/studforge/js/checkout-core.mjs';
import {randomUUID} from 'node:crypto';
const env=process.env,origin=env.STUDFORGE_D1_ORIGIN;
if (env.VERCEL_ENV==='preview' && env.VERCEL_GIT_COMMIT_REF==='codex/studforge-marketplace-foundation' &&
    origin==='https://toubia-portfolio-git-codex-studfor-d7eedc-tony-toubias-projects.vercel.app' && env.STUDFORGE_D1_DATABASE_ID==='4a75f249-12ac-4b97-8a77-5af072e2a73e' &&
    env.STUDFORGE_CHECKOUT==='sandbox' && env.STUDFORGE_SHIPPO_TEST_KEY?.startsWith('shippo_test_')) {
    const streets=['965 Mission St #572','965 Mission St','965 Mission St Ste 572'];
    for (const [index,street1] of streets.entries()) {
        try {
            const response=await fetch('https://api.goshippo.com/addresses/',{
                method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),
                headers:{Authorization:'ShippoToken '+env.STUDFORGE_SHIPPO_TEST_KEY,'Content-Type':'application/json','SHIPPO-API-VERSION':'2018-02-08'},
                body:JSON.stringify({name:'StudForge test sender',street1,city:'San Francisco',state:'CA',zip:'94103',country:'US',validate:true,async:false})
            });
            const a=await response.json();
            if(a.test!==false && a.country==='US' && a.state==='CA' && a.zip?.slice(0,5)==='94103' && a.validation_results?.is_valid===true){
                console.log('SF11 validated alternate '+index);
                break;
            }
        } catch {}
    }
}
