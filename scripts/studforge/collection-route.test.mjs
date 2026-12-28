import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import * as inventory from '../../public/studforge/js/collection-core.mjs';

const require = createRequire(import.meta.url);
const { NextRequest } = require('next/server');
const source = ts.transpileModule(readFileSync('src/app/api/studforge/collection/route.ts','utf8'), {
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true},
}).outputText;

// Exercise the route with Next's real cookie handling and a simulated auth
// provider. The database's actual RLS and concurrency checks run separately.
function setup(enabled) {
    const owner = 'owner-a', email = 'test@example.org';
    const user = {id:owner,email};
    const signedIn = {data:{session:{user,access_token:'access',refresh_token:'refresh'}}};
    let latest, sends = 0;
    const provider = {
        auth:{
            signInWithOtp:async () => { sends++; return {}; },
            verifyOtp:async () => signedIn,
            setSession:async () => signedIn,
            getUser:async () => ({data:{user}}),
            signOut:async () => ({}),
        },
        from(name) {
            assert.equal(name,'studforge_collections');
            const filters = {};
            let update, insert;
            return {
                select(){return this;},
                eq(k,v){filters[k] = v; return this;},
                insert(row){insert = row; return this;},
                update(row){update = row; return this;},
                async maybeSingle(){
                    if (insert) {
                        if (latest) return {error:{code:'23505'}};
                        latest = {revision:1,...insert};
                    } else {
                        assert.equal(filters.owner,owner);
                        if (update) {
                            if (latest?.revision !== filters.revision) return {data:null};
                            latest = update;
                        }
                    }
                    return {data:latest};
                },
            };
        },
    };
    const route = {exports:{}};
    const env = enabled ? {STUDFORGE_SUPABASE_URL:'https://test.invalid', STUDFORGE_SUPABASE_PUBLISHABLE_KEY:'fixture'} : {};
    vm.runInNewContext(source,{module:route,exports:route.exports,process:{cwd:process.cwd,env},URL,require:id=>{
        if (id.endsWith('collection-core.mjs')) return inventory;
        if (id==='@supabase/supabase-js') return {createClient:()=>provider};
        if (id==='@/lib/studforge/gate') return {requestIsSecure:()=>true};
        return require(id);
    }});
    const origin = 'https://test.invalid';
    const call = (method,body,options={}) => route.exports[method](new NextRequest(origin + '/api/studforge/collection' + (options.search || ''), {
        method, headers:{host:'test.invalid',origin,'X-StudForge':'collection',cookie:'sf_inventory_access=access; sf_inventory_refresh=refresh',...options.headers},
        body:body && JSON.stringify(body),
    }));
    return {call,email,owner,sends:()=>sends};
}

test('cloud auth is optional, requires same-origin posts, and uses scoped cookies', async () => {
    const off = setup(false);
    assert.deepEqual(await (await off.call('GET')).json(),{configured:false});
    assert.equal((await off.call('POST',{email:off.email})).status,503);
    const {call,email,owner,sends} = setup(true);
    assert.equal((await call('POST',{email},{headers:{origin:'https://example.net'}})).status,403);
    assert.equal((await call('POST',{email},{headers:{'X-StudForge':''}})).status,403);
    assert.equal(sends(),0);
    assert.equal((await call('POST',{email})).status,200);
    assert.equal(sends(),1);
    const signedIn = await call('POST',{email,code:'123456'});
    assert.equal(signedIn.status,200);
    assert.deepEqual(await signedIn.json(),{configured:true,owner});
    for (const cookie of ['sf_inventory_access','sf_inventory_refresh']) {
        const token = signedIn.cookies.get(cookie);
        assert.equal(token.httpOnly,true);
        assert.equal(token.secure,true);
        assert.equal(token.path,'/api/studforge/collection');
    }
    const status = await call('GET',undefined,{search:'?status=1'});
    assert.deepEqual(await status.json(),{configured:true,email,owner});
    assert.match(status.headers.get('cache-control'),/no-store/);
    assert.equal((await call('DELETE')).cookies.get('sf_inventory_access').value,'');
});

test('route rejects unknown items, stale revisions and wrong owners before persisting stock', async () => {
    const {call,owner} = setup(true);
    const stock = inventory.blank(), body = {owner,revision:0,stock};
    assert.equal((await call('PUT',body,{headers:{cookie:''}})).status,401);
    assert.equal((await call('PUT',{...body,owner:'B'})).status,409);
    inventory.addLot(stock,{key:'p:unknown:0',qty:1});
    assert.equal((await call('PUT',body)).status,400);
    stock.lots[0].key = 'p:3001:0';
    assert.equal((await call('PUT',body)).status,200);
    assert.equal((await call('PUT',body)).status,409);
    assert.equal((await call('PUT',{...body,revision:1})).status,200);
    assert.equal((await call('PUT',{...body,revision:1})).status,409);
    assert.deepEqual(await (await call('GET')).json(),{configured:true,owner,revision:2,stock});
});
