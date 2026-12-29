// S3-compatible transport. Keep all credentials on the import machine.
import fs from 'node:fs/promises';
import path from 'node:path';
import {S3Client,GetObjectCommand,ListObjectsV2Command,PutObjectCommand} from '@aws-sdk/client-s3';
import {cache,hash,prefix,key} from './assets-build.mjs';
import {publishFile} from './publish-file.mjs';

const cap={bytes:8_000_000_000,writes:750_000,reads:5_000_000};
const pageLimit=100;
const check=(ok,msg)=>{ if(!ok) throw Error(msg); };
const shaPattern=/^[a-f0-9]{64}$/;
const regions=/^[a-z0-9-]+$/;
export function config(env=process.env) {
    const {SF_BUCKET:bucket,SF_REGION:region='auto',SF_ENDPOINT:endpoint,
        SF_ACCESS_KEY_ID:accessKeyId,SF_SECRET_ACCESS_KEY:secretAccessKey,SF_SESSION_TOKEN:sessionToken}=env;
    check(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket||''),'Set SF_BUCKET to a dedicated asset bucket.');
    check(accessKeyId && secretAccessKey,'Set bucket-scoped SF_ACCESS_KEY_ID and SF_SECRET_ACCESS_KEY locally.');
    // Explicit opt-in only. Never inherit unrelated AWS profiles or endpoint variables.
    const aws=env.SF_PROVIDER==='s3';
    if(aws) {
        check(region!=='auto' && regions.test(region) && !endpoint,'Set the S3 region and omit SF_ENDPOINT.');
    } else {
        check((!env.SF_PROVIDER || env.SF_PROVIDER==='r2') && region==='auto' &&
            /^https:\/\/[a-f0-9]{32}(?:\.(?:eu|fedramp))?\.r2\.cloudflarestorage\.com$/.test(endpoint||''),
            'Set SF_ENDPOINT to the HTTPS R2 S3 API origin, without a slash or bucket path.');
    }
    return {bucket,region,endpoint:aws?'https://s3.'+region+'.amazonaws.com':endpoint,
        credentials:{accessKeyId,secretAccessKey,sessionToken}};
}

export function s3Store({bucket,region,endpoint,credentials}) {
    const client=new S3Client({endpoint,region,credentials,forcePathStyle:true,maxAttempts:1,
        requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',
        requestHandler:{connectionTimeout:10000,requestTimeout:60000,throwOnRequestTimeout:true}});
    const send=(Command,options)=>client.send(new Command({Bucket:bucket,...options}));
    return {
        async page(token) {
            const r=await send(ListObjectsV2Command,{ContinuationToken:token,MaxKeys:1000});
            if(r.IsTruncated&&!r.NextContinuationToken)throw Error('Missing bucket continuation token');
            return {objects:(r.Contents||[]).map(x=>({file:x.Key,size:x.Size,storage:x.StorageClass})),next:r.NextContinuationToken};
        },
        async put(file,body) {
            try {
                await send(PutObjectCommand,{Key:file,Body:body,IfNoneMatch:'*',StorageClass:'STANDARD',
                    CacheControl:'public, max-age=31536000, immutable',
                    ContentType:file.endsWith('.png')?'image/png':'application/gzip'});
            } catch(e) { if(e.$metadata?.httpStatusCode!==412)throw e; }
        },
        async get(file) {
            const r=await send(GetObjectCommand,{Key:file});
            return Buffer.from(await r.Body.transformToByteArray());
        },
        close:()=>client.destroy()
    };
}

// Use a dated, operator-checked account baseline. The journal over-reserves
// before any network access, even on errors. It is not an account-wide meter.
export function budget(usage,extra) {
    const next={};
    for(const k of Object.keys(cap)) {
        for(const n of [usage[k],extra[k]]) check(Number.isSafeInteger(n)&&n>=0,'Missing or invalid usage: '+k);
        next[k]=usage[k]+extra[k];
        check(next[k]<=cap[k],'Conservative asset budget exceeded: '+k+'. Review account usage before continuing.');
    }
    return next;
}
export async function withBudget(settings,expense,fn,{env=process.env,folder=cache,date=new Date()}={}) {
    const now=date.toISOString().slice(0,10);
    check(env.SF_USAGE_DATE===now,'Check account usage and set SF_USAGE_DATE to today (UTC).');
    const baseline={};
    for(const k of Object.keys(cap)) {
        const field='SF_USAGE_'+k.toUpperCase();
        check(/^\d+$/.test(env[field]||''),'Set '+field+' from current account usage.');
        baseline[k]=Number(env[field]);
    }
    // Keep one high-water mark across calendar boundaries. R2 subscription
    // periods may start mid-month. A new billing period must be confirmed.
    const period=env.SF_PERIOD_START;
    check(/^\d{4}-\d\d-\d\d$/.test(period||'') && period<=now &&
        Number.isFinite(Date.parse(period)) && new Date(period).toISOString().slice(0,10)===period &&
        Date.parse(now)-Date.parse(period)<32*86400000,'Set SF_PERIOD_START from the R2 billing period.');
    const id=hash(settings.endpoint).slice(0,16);
    await fs.mkdir(folder,{recursive:true});
    const journal=path.join(folder,'usage-'+id+'-'+period+'.json');
    const lock=journal+'.lock';
    const handle=await fs.open(lock,'wx').catch(e=>{
        if(e.code==='EEXIST')throw Error('Asset publisher locked. Check for an active process before clearing '+lock);
        throw e;
    });
    try {
        let previous={bytes:0,reads:0,writes:0};
        try { previous=JSON.parse(await fs.readFile(journal,'utf8')); }
        catch(e) { if(e.code!=='ENOENT')throw e; }
        const high=Object.fromEntries(Object.keys(cap).map(k=>[k,Math.max(previous[k],baseline[k])]));
        const reserved=budget(high,expense);
        await publishFile(journal,JSON.stringify(reserved));
        return await fn();
    } finally {
        await handle.close();
        await fs.unlink(lock);
    }
}

export async function parallel(rows,fn) {
    const it=rows[Symbol.iterator]();
    let error;
    async function run() {
        for(const row of it) {
            if(error) return;
            try { await fn(row); } catch(e) { error=e; }
        }
    }
    await Promise.all(Array.from({length:6},run));
    if(error)throw error;
}
export function expense(plan) {
    return {bytes:plan.summary.bytes,writes:plan.objects.size+pageLimit,reads:plan.objects.size};
}

export async function sync(plan,store) {
    const existing=new Map();
    let token, pages=0, bytes=0, uploaded=0, verified=0;
    do {
        check(++pages<=pageLimit,'Bucket listing exceeds page budget.');
        const page=await store.page(token);
        for(const {file,size,storage} of page.objects) {
            check(file.startsWith(prefix) && (!storage || storage==='STANDARD') && Number.isSafeInteger(size) && size>=0,
                'Use a dedicated Standard bucket containing only StudForge assets.');
            existing.set(file,size);
            bytes+=size;
        }
        token=page.next;
    } while(token);
    const releaseKey=key('releases',plan.sha);
    for(const r of plan.objects.values()) {
        if(existing.has(r.file)) check(existing.get(r.file)===r.size,'Remote size mismatch: '+r.file);
        else bytes+=r.size;
    }
    check(bytes<=cap.bytes,'Bucket would exceed the storage budget.');
    async function send(r) {
        if(!existing.has(r.file)) {
            const body=await fs.readFile(r.dest);
            check(hash(body)===r.sha,'Staged file changed: '+r.file);
            await store.put(r.file,body);
            uploaded++;
        }
        // A matching size alone is insufficient. Recheck bytes on every release.
        check(hash(await store.get(r.file))===r.sha,'Remote checksum mismatch: '+r.file);
        verified++;
        if(verified%250===0)console.log('Verified',verified,'of',plan.objects.size);
    }
    await parallel([...plan.objects.values()].filter(r=>r.file!==releaseKey),send);
    await send(plan.objects.get(releaseKey));
    return {uploaded,verified,bytes,pages};
}

export function origin(value) {
    const url=new URL(value);
    check(url.protocol==='https:' && url.origin===value && !url.hostname.endsWith('.r2.dev'),
        'Use an HTTPS delivery origin without a path or trailing slash.');
    return url.origin;
}
export async function verifyDelivery(plan,url,request=fetch) {
    const base=origin(url);
    await parallel(plan.objects.values(),async r=>{
        if(r.file.startsWith(prefix+'models/'))return; // source archives stay private
        const res=await request(base+'/'+r.file,{redirect:'error',credentials:'omit',
            headers:{Origin:'https://www.tonytoubia.com'},signal:AbortSignal.timeout(30000)});
        const bytes=Buffer.from(await res.arrayBuffer());
        check(res.ok && res.headers.get('access-control-allow-origin')==='*' && !res.headers.has('content-encoding')
            && hash(bytes)===r.sha,'Public delivery failed: '+r.file+' HTTP '+res.status+' length '+bytes.length);
    });
}

export async function readRelease(store,id) {
    check(shaPattern.test(id),'Set a valid 64-character release hash.');
    const bytes=await store.get(key('releases',id));
    check(hash(bytes)===id,'Release checksum mismatch');
    return bytes;
}
