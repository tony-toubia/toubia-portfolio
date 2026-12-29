import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import {gzipSync} from 'node:zlib';
import {encode,stage,restore,hash,key,prefix} from './assets-build.mjs';
import {budget,config,expense,sync,withBudget,origin,verifyDelivery,readRelease} from './assets-store.mjs';
import {modeForImport} from './assets.mjs';
import worker from './delivery-worker.mjs';

const env={SF_ENDPOINT:'https://'+'a'.repeat(32)+'.r2.cloudflarestorage.com',SF_BUCKET:'studforge-test',
    SF_ACCESS_KEY_ID:'test',SF_SECRET_ACCESS_KEY:'test', SF_USAGE_DATE:'2027-01-02',
    SF_PERIOD_START:'2026-12-29',SF_USAGE_READS:'0',SF_USAGE_WRITES:'0',SF_USAGE_BYTES:'0'};
const zero={reads:0,writes:0,bytes:0};
const msg='0 !LICENSE CC BY 4.0\n';
const mesh=JSON.stringify({id:'3001',v:[0,1,2],i:[0,0,0]});
async function temp(t) {
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sf-assets-'));
    t.after(()=>fs.rm(dir,{recursive:true,force:true}));
    return dir;
}
async function fixture(t) {
    const dir=await temp(t);
    const base=path.join(dir,'lib'), out=path.join(dir,'stage');
    const put=async(file,data)=>{
        const dest=path.join(base,file);
        await fs.mkdir(path.dirname(dest),{recursive:true});
        await fs.writeFile(dest,Buffer.isBuffer(data)||typeof data==='string'?data:JSON.stringify(data));
    };
    const bytes=gzipSync('{"test":{"id":"test"}}');
    const pack=hash(bytes).slice(0,16);
    await put('models/catalog.json',[{setNumber:'1-1',modelUrl:'models/1-1.mpd'}]);
    await put('models/1-1.mpd',msg);
    await put('thumbnails/1-1.png',Buffer.from([137,80,78,71,1]));
    await put('data/collection/pieces.json.gz',gzipSync(JSON.stringify({exact:{abc:[pack,'test']},shapes:{}})));
    await put('data/collection/pieces/'+pack+'.json.gz',bytes);
    await put('data/omr/index.json',{models:[{id:'1-1',file:'1-1.json'}]});
    await put('data/omr/1-1.json',{parts:[['3001'],['other',null,null,'baseplate']]});
    await put('data/ldraw/manifest.json',{parts:{3001:{},3002:{}}});
    await put('data/ldraw/parts/3001.json',mesh);
    await put('data/ldraw/parts/3002.json',{id:'3002',v:[],i:[]});
    await put('private.json',{notes:'private'});
    return {base,out,put,pack,plan:await stage(base,out)};
}
function memory() {
    const map=new Map(), written=[];
    return {map,written,
        async page(){ return {objects:[...map].map(([file,b])=>({file,size:b.length,storage:'STANDARD'}))}; },
        async put(file,b){assert(!map.has(file));written.push(file);map.set(file,b);},
        async get(file){return map.get(file);}
    };
}

test('device-only default, endpoint restrictions and explicit portable S3 settings',()=>{
    assert.equal(modeForImport({}),'stage');
    assert.throws(()=>modeForImport({SF_ASSET_MODE:'typo'}));
    assert.throws(()=>config({AWS_PROFILE:'unrelated'}));
    assert.throws(()=>config({...env,SF_ENDPOINT:'https://other.example'}));
    assert.equal(config(env).region,'auto');
    assert.equal(config({...env,SF_ENDPOINT:'',SF_PROVIDER:'s3',SF_REGION:'us-east-2'}).endpoint,'https://s3.us-east-2.amazonaws.com');
    for (const value of ['http://test.example','https://foo.r2.dev','https://test.example/?token=abc']) assert.throws(()=>origin(value));
});
test('dated free-tier guard fails closed and charges failed attempts against local budget',async t=>{
    const folder=await temp(t), settings=config(env);
    const date=new Date('2027-01-02T12:00Z');
    for(const x of [{reads:5_000_001},{writes:750_001},{bytes:8_000_000_001},{reads:NaN}])
        assert.throws(()=>budget(zero,{...zero,...x}));
    const opts={folder,date,env};
    await assert.rejects(withBudget(settings,zero,()=>assert.fail(),{...opts,env:{...env,SF_USAGE_DATE:'2026-12-30'}}),/usage/);
    await assert.rejects(withBudget(settings,{...zero,reads:4_999_999},()=>{throw Error('aborted');},opts),/aborted/);
    await assert.rejects(withBudget(settings,{...zero,reads:2},()=>assert.fail(),opts),/exceeded/);
    await withBudget(settings,zero,async()=>assert.rejects(withBudget(settings,zero,()=>assert.fail(),opts),/locked/),opts);
});
test('packs hash the same on every operating system',()=>{
    assert.equal(encode('studforge').subarray(0,10).toString('hex'),'1f8b080000000000000a');
});
test('repeatable release, changed files only, restore and no private files',async t=>{
    const {base,out,plan,put}=await fixture(t), store=memory();
    const r=await sync(plan,store);
    assert.equal(r.verified,plan.objects.size);
    assert.equal(store.written.at(-1),key('releases',plan.sha));
    assert.equal((await sync(await stage(base,out),store)).uploaded,0);
    assert.equal(expense(plan).reads,plan.objects.size);
    assert.equal(plan.release.parts['3001'],plan.release.kits['1-1']);
    const dest=path.join(out,'restored');
    assert.equal(await restore(plan.release,store.get,dest),5);
    assert.equal(await fs.readFile(path.join(dest,'data/ldraw/parts/3001.json'),'utf8'),mesh);
    await assert.rejects(fs.stat(path.join(dest,'private.json')),/ENOENT/);
    await fs.writeFile(path.join(dest,'models/1-1.mpd'),'keep local work');
    await restore(plan.release,store.get,dest);
    assert.equal(await fs.readFile(path.join(dest,'models/1-1.mpd'),'utf8'),'keep local work');
    await put('models/1-1.mpd',msg+'0 changed\n');
    assert.equal((await sync(await stage(base,out),store)).uploaded,2);
    await put('models/catalog.json',[{setNumber:'../secret',modelUrl:'models/../secret.mpd'}]);
    await assert.rejects(stage(base,out),/Invalid asset ID/);
    await assert.rejects(readRelease(store,'../release'),/valid/);
});
test('corruption, incomplete upload, foreign bucket and excessive storage cannot publish',async t=>{
    const {plan}=await fixture(t), store=memory();
    await assert.rejects(sync(plan,{...store,get:async()=>Buffer.from('bad')}),/checksum/);
    assert(!store.map.has(key('releases',plan.sha)));
    const retry=await sync(plan,store);
    assert(retry.uploaded<plan.objects.size);
    const first=store.written[0];
    store.map.set(first,Buffer.alloc(store.map.get(first).length));
    await assert.rejects(sync(plan,store),/checksum/);
    await assert.rejects(sync(plan,{...store,page:async()=>({objects:[{file:prefix+'old',size:8_000_000_000}]})}),/storage/);
    await assert.rejects(sync(plan,{...store,page:async()=>({objects:[{file:'someone-else',size:2}]})}),/dedicated/);
});
test('public probe checks CORS and content, never requests private sources',async t=>{
    const {plan}=await fixture(t), store=memory(), origin='https://assets.example.org';
    await sync(plan,store);
    await verifyDelivery(plan,origin,async url=>{
        assert(!url.includes('/models/'));
        return new Response(store.map.get(url.slice(origin.length+1)),{headers:{'Access-Control-Allow-Origin':'*'}});
    });
    await assert.rejects(verifyDelivery(plan,origin,async()=>new Response('bad')),/delivery failed/);
});
test('delivery exposes read-only viewer assets and keeps source files private',async t=>{
    const {plan}=await fixture(t), store=memory(), url='https://assets.example.org';
    await sync(plan,store);
    let reads=0;
    const request=(path,method='GET')=>worker.fetch(new Request(path,{method}),{
        ASSETS:{get:async file=>{reads++;return store.map.has(file)?{body:store.map.get(file)}:null;}}
    });
    const allowed=url+'/'+key('releases',plan.sha);
    for(const [path,method] of [[url],[url+'/'+key('models',plan.sha)],[allowed+'?extra'],[allowed,'PUT'],
        [allowed,'DELETE'],[url+'/'+prefix+'invalid'],[allowed+'.tmp']]) {
        assert.equal((await request(path,method)).status,404);
    }
    assert.equal(reads,0);
    await verifyDelivery(plan,url,path=>request(path));
    assert.equal(reads,plan.objects.size-plan.summary.models);
    assert.equal((await request(url+'/'+key('cards',plan.sha))).status,404);
    assert.equal((await request(allowed)).headers.get('Content-Type'),'application/gzip');
});
test('viewer shares verified packs, supports offline fallback and pins a release',async t=>{
    const {plan,pack}=await fixture(t), store=memory();
    await sync(plan,store);
    const source=await fs.readFile('public/studforge/js/asset-loader.js','utf8');
    const calls=[];
    const context=vm.createContext({document:{addEventListener(){}},Blob,crypto,Response,AbortSignal,DecompressionStream,
        fetch:async(url,opts)=>{
            assert.equal(opts.credentials,'omit');
            const file=new URL(url).pathname.slice(1);
            calls.push(file);
            return new Response(store.map.get(file));
        }});
    context.window=context;
    vm.runInContext(source,context);
    assert.equal(context.StudForgeAssets,undefined);
    context.StudForgeRelease={sha:plan.sha,origin:'https://assets.example.org',cards:plan.release.cards};
    vm.runInContext(source,context);
    const api=context.StudForgeAssets;
    const [a,b]=await Promise.all([api.kit('1-1'),api.kit('1-1')]);
    assert.equal(a,b);
    assert.equal(calls.length,2);
    assert.equal((await api.part('3001',assert.fail)).id,'3001');
    assert.equal((await api.piece(pack,assert.fail)).test.id,'test');
    assert.match(api.thumbnail('thumbnails/1-1.png?v=7'),/cards\/.+\.png$/);
    assert.equal(api.thumbnail('data:image/png;base64,123'),'data:image/png;base64,123');
    store.map.set(key('pieces',plan.release.pieces[pack]),Buffer.from('broken'));
    assert.equal(await api.piece(pack,()=>42),42);
    assert.equal(await api.part('unknown',()=>12),12);
    assert.equal(await api.kit('missing'),null);
});

test('a whole kit uses one geometry pack and a broken bundle falls back locally',async t=>{
    const {plan}=await fixture(t), store=memory();
    await sync(plan,store);
    const parts={3001:{name:'brick'},3002:{name:'plate'}};
    for(const broken of [false,true]){
        const calls=[],local=[];
        const ctx=vm.createContext({document:{addEventListener(){}},Blob,crypto,Response,AbortSignal,DecompressionStream,
            fetch:async url=>{
                if(!url.startsWith('https://')){
                    if(url.endsWith('manifest.json'))return Response.json({parts});
                    local.push(url);
                    return Response.json({id:'local'});
                }
                const file=new URL(url).pathname.slice(1);
                calls.push(file);
                return new Response(broken&&file.includes('/kits/')?'bad':store.map.get(file));
            }});
        ctx.window=ctx;
        ctx.StudForgeRelease={sha:plan.sha,origin:'https://assets.example.org',cards:plan.release.cards};
        for(const file of ['asset-loader.js','brick-builder.js'])
            vm.runInContext(await fs.readFile('public/studforge/js/'+file,'utf8'),ctx);
        const builder=ctx.BrickBuilder;
        builder.buildBaked=doc=>doc.id;
        await builder.preload(['3001','3001','3002'],'1-1');
        assert.equal(builder.bakedCache.get('3001'),broken?'local':'3001');
        // Omitted mesh uses the local fallback even when its own pack is available.
        assert.equal(builder.bakedCache.get('3002'),'local');
        assert.equal(local.length,broken?2:1);
        assert.equal(calls.length,2);
        const baseline=local.length;
        ctx.StudForgeAssets.remoteOnly=true;
        builder.bakedCache.clear();
        await assert.rejects(builder.preload(['3001','3002'],'1-1'),/unavailable/);
        assert.equal(local.length,baseline);
        if(broken){
            ctx.fetch=async url=>new Response(store.map.get(new URL(url).pathname.slice(1)));
            await builder.preload(['3001'],'1-1');
            assert.equal(builder.bakedCache.get('3001'),'3001');
        }
    }
});
