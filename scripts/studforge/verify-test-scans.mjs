import { testServices, d1Query } from '../../src/lib/studforge/market-d1.mjs';
const env=process.env;
if (env.VERCEL_ENV==='preview' && env.VERCEL_GIT_COMMIT_REF==='codex/studforge-marketplace-foundation') {
    const services=testServices(env,env.STUDFORGE_D1_ORIGIN,{send: async (url, options)=>{
        if (options.method!=='GET'|| !/^https:\/\/api\.goshippo\.com\/tracks\/shippo\/SHIPPO_(TRANSIT|DELIVERED)\/$/.test(url)) throw Error();
        const res=await fetch(url,options);
        const info=await res.clone().json().catch(()=>({}));
        console.log('S7 sample check',res.status,info.carrier==='shippo',info.tracking_number===url.split('/').at(-2),
            ['TRANSIT','DELIVERED'].includes(info.tracking_status?.status),info.test===false);
        return res;
    }});
    if (services?.mode!=='sandbox') throw Error('Isolated checkout unavailable');
    for (const event of ['transit','delivered']) {
        try { await services.scan(event);console.log('S7 verified',event); }
        catch { console.log('S7 unavailable',event); }
    }
    try {
        const q=d1Query(env.STUDFORGE_D1_ACCOUNT_ID,env.STUDFORGE_D1_DATABASE_ID,env.STUDFORGE_D1_TOKEN);
        await q('SELECT order_id FROM sf_test_delivery WHERE 0');
        console.log('S7 verified database');
    } catch { console.log('S7 unavailable database'); }
}
