import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseEnv} from 'node:util';
import {execFileSync} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
import {cache,root,restore,stage} from './assets-build.mjs';
import {publishFile} from './publish-file.mjs';

const pointer=path.join(root,'js/asset-release.js');
const disabled='window.StudForgeRelease = null;\n';
// Machine-local, non-secret import preferences work across npm and direct
// entry points. Never source shell commands or read the app's .env files.
async function preferences() {
    let values={};
    try { values=parseEnv(await fs.readFile(path.join(cache,'import.env'),'utf8')); }
    catch(e) { if(e.code!=='ENOENT')throw e; }
    const keys=['SF_ASSET_MODE','SF_ENDPOINT','SF_BUCKET','SF_USAGE_DATE','SF_PERIOD_START','SF_USAGE_BYTES',
        'SF_USAGE_READS','SF_USAGE_WRITES','SF_ASSET_ORIGIN','SF_PROFILE','SF_PROVIDER','SF_REGION'];
    return {...Object.fromEntries(keys.filter(k=>k in values).map(k=>[k,values[k]])),...process.env};
}
function localKeys(env) {
    if(!env.SF_PROFILE)return env;
    const account=/^https:\/\/([a-f0-9]{32})\.r2\.cloudflarestorage\.com$/.exec(env.SF_ENDPOINT)?.[1];
    if(process.platform!=='win32'||env.SF_PROFILE!=='windows'||!account||
        !/^[a-z0-9-]{3,63}$/.test(env.SF_BUCKET||'') || (env.SF_PROVIDER && env.SF_PROVIDER!=='r2'))
        throw Error('Invalid Windows R2 profile.');
    const file=path.join(process.env.LOCALAPPDATA,'StudForge','r2-'+account+'-'+env.SF_BUCKET+'.xml');
    const script=`$ErrorActionPreference='Stop'
        $keys=Import-Clixml -LiteralPath $env:SF_CREDENTIAL_FILE
        [System.Net.NetworkCredential]::new('', $keys.Access).Password
        [System.Net.NetworkCredential]::new('', $keys.Secret).Password`;
    let pair;
    try {
        pair=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{
            env:{...process.env,SF_CREDENTIAL_FILE:file},encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']
        }).trim().split(/\r?\n/);
    } catch { throw Error('Cannot open this Windows R2 profile. Run asset-credentials.ps1 with the same account and bucket.'); }
    if(!/^[a-f0-9]{32}$/i.test(pair[0])||!/^[a-f0-9]{64}$/i.test(pair[1]))throw Error('Invalid profile format.');
    return {...env,SF_ACCESS_KEY_ID:pair[0],SF_SECRET_ACCESS_KEY:pair[1]};
}

export function modeForImport(env=process.env) {
    const mode=env.SF_ASSET_MODE||'stage';
    if(!['stage','sync','publish'].includes(mode))throw Error('Unknown SF_ASSET_MODE');
    return mode;
}
export async function afterImport() {
    await run(modeForImport(await preferences()));
}

const receipt=async()=>JSON.parse(await fs.readFile('docs/studforge-assets.json','utf8'));
// The checked-out source tree no longer contains the large generated files.
// Fail before writing a partial batch on a new checkout.
export async function requireLibrary() {
    const expected=await receipt();
    for(const [dir,ext,count] of [['models','.mpd',expected.models],['thumbnails','.png',expected.thumbnails],
        ['data/collection/pieces','.json.gz',expected.pieces],['data/ldraw/parts','.json',expected.parts]]){
        const files=await fs.readdir(path.join(root,dir)).catch(e=>{if(e.code!=='ENOENT')throw e;return [];});
        if(files.filter(file=>file.endsWith(ext)).length<count)
            throw Error('Incomplete library in '+dir+'. Run npm run studforge:assets -- restore before importing. See scripts/studforge/ASSETS.md.');
    }
}

export async function run(mode,id) {
    if(mode==='local') {
        await publishFile(pointer,disabled);
        console.log('Local delivery selected. Keep the local asset files in place.');
        return;
    }
    if(!['stage','sync','publish','restore','restore-local'].includes(mode))
        throw Error('Use stage, sync, publish, restore <sha>, restore-local <sha>, or local.');
    if(mode==='stage') {
        const plan=await stage();
        console.log('Staged locally. No cloud access.',plan.summary);
        return;
    }
    const {config,s3Store,sync,expense,withBudget,readRelease,origin,verifyDelivery}=await import('./assets-store.mjs');
    if((mode==='restore'||mode==='restore-local') && !id)id=(await receipt()).sha;
    if(mode==='restore-local') {
        const get=file=>fs.readFile(path.join(cache,file));
        const release=JSON.parse(gunzipSync(await readRelease({get},id)));
        console.log('Restored missing files:',await restore(release,get));
        return;
    }
    const env=await preferences();
    const settings=config(localKeys(env));
    const store=s3Store(settings);
    try {
        if(mode==='restore') {
            // Reserve for one manifest GET before trusting its object count.
            const bytes=await withBudget(settings,{bytes:0,writes:0,reads:1},()=>readRelease(store,id),{env});
            const release=JSON.parse(gunzipSync(bytes));
            const reads=new Set(Object.values(release.parts)).size+
                ['models','pieces','cards'].reduce((n,k)=>n+Object.keys(release[k]).length,0);
            const count=await withBudget(settings,{bytes:0,writes:0,reads},()=>restore(release,store.get),{env});
            console.log('Restored missing files:',count);
            return;
        }
        const delivery=mode==='publish'?origin(env.SF_ASSET_ORIGIN):null;
        const plan=await stage();
        const reserve=expense(plan);
        if(delivery)reserve.reads+=plan.objects.size;
        console.log('Release',plan.summary,'Worst-case reservation',reserve);
        await withBudget(settings,reserve,async()=>{
            console.log('Private bucket verified',await sync(plan,store));
            // Keep the rollback/restore ID in Git even before public delivery.
            await publishFile('docs/studforge-assets.json',JSON.stringify(plan.summary,null,2)+'\n');
            if(delivery) {
                await verifyDelivery(plan,delivery);
                const ref={origin:delivery,sha:plan.sha,cards:plan.release.cards,remoteOnly:true};
                await publishFile(pointer,'window.StudForgeRelease = '+JSON.stringify(ref)+';\n');
                console.log('Verified public URLs. Review and commit js/asset-release.js with the kit indexes.');
            }
        },{env});
    } finally { store.close(); }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
    await run(process.argv[2]||'stage',process.argv[3]);
}
