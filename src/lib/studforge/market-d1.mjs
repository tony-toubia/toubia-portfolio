import { moderate, postingLimit } from './test-moderation.mjs';
import { allowed, manage, restore, testMembers, testSignIn } from './test-members.mjs';
import { reputation } from './test-trust.mjs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { generateRegistrationOptions, generateAuthenticationOptions,
    verifyRegistrationResponse, verifyAuthenticationResponse } from '@simplewebauthn/server';
import sharp from 'sharp';
import { testCheckout } from './test-checkout.mjs';
export { testServices, sandboxMode } from './test-providers.mjs';
import { bountyAction } from './bounties.mjs';
import { offerAction, reservations } from './offers.mjs';
import { checkCollection } from '../../../public/studforge/js/collection-core.mjs';
import { snapshot, terms } from '../../../public/studforge/js/market-core.mjs';

const SESSION = 'sf_passkey_session', CHALLENGE = 'sf_passkey_challenge';
const token = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('hex');
const uuid = id => typeof id === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id);
const fail = (status, error) => ({status, body:{error}});
const retry = () => fail(409,'Stock or availability changed. Reopen Marketplace to refresh.');
const invalid = () => fail(400,'Check the listing details and your counted stock.');
const signIn = () => fail(401,'Sign in again with your StudForge passkey.');
const ok = body => ({status:200, body});
const authCookie = (name, value, seconds) => ({name,value,seconds});

// One parameterized statement per call. D1 runs each write and its triggers atomically.
// Neither account configuration nor the database token are sent to the client.
export function d1Query(account, database, secret, send = fetch) {
    if (!/^[a-f0-9]{32}$/.test(account) || !uuid(database) || !secret) throw Error('Missing D1 settings');
    const endpoint = 'https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database/'+database+'/query';
    return async (sql, ...values) => {
        const response = await send(endpoint, {method:'POST', redirect:'error', cache:'no-store',
            signal:AbortSignal.timeout(15000),
            headers:{Authorization:'Bearer '+secret, 'Content-Type':'application/json'},
            body:JSON.stringify({sql,params:values.map(v => String(v))})});
        const data = await response.json();
        if (!response.ok || !data?.success || !data.result?.[0]?.success || !Array.isArray(data.result[0].results)) {
            if (JSON.stringify(data?.errors || []).includes('listed stock is locked')) throw Error('locked');
            if (JSON.stringify(data?.errors || []).includes('bounty stock is locked')) throw Error('reserved');
            throw Error('D1 request failed');
        }
        return data.result[0].results;
    };
}

async function passkey(q, origin, body, challengeCookie, inviteOnly, pilot) {
    const {action, purpose} = body, rpID = new URL(origin).hostname;
    if (!['register','login'].includes(purpose)) return signIn();
    if (action === 'begin') {
        let owner = randomUUID();
        const nonce = token();
        if (inviteOnly && purpose==='register') {
            const denied = fail(403,'Enter a valid, unused StudForge invitation code.');
            if (typeof body.invite!=='string' || !/^[a-zA-Z0-9_-]{32}$/.test(body.invite)) return denied;
            const [invite] = await q('SELECT owner FROM sf_invites WHERE token_hash=? AND origin=? AND expires>unixepoch()',
                digest(body.invite),origin);
            if (!invite) return denied;
            owner=invite.owner;
        }
        const options = purpose === 'register' ? await generateRegistrationOptions({
            rpName:'StudForge', rpID, userName:'Collector '+owner.slice(0,8), userID:Buffer.from(owner),
            authenticatorSelection:{residentKey:'required', userVerification:'required'},
        }) : await generateAuthenticationOptions({rpID,userVerification:'required'});
        await q(`INSERT INTO sf_challenges(token_hash,origin,purpose,owner,challenge,expires)
            VALUES (?,?,?,?,?,unixepoch()+180)`,digest(nonce),origin,purpose,owner,options.challenge);
        return {...ok({options}),cookie:authCookie(CHALLENGE,nonce,180)};
    }
    if (action !== 'finish' || !challengeCookie || !body.response?.id) return signIn();
    // Consume the challenge once, also on an invalid assertion.
    const [pending] = await q(`DELETE FROM sf_challenges WHERE token_hash=? AND origin=?
        AND purpose=? AND expires>unixepoch() RETURNING owner,challenge`,digest(challengeCookie),origin,purpose);
    if (!pending) return signIn();
    const expected = {response:body.response, expectedOrigin:origin, expectedRPID:rpID,
        expectedChallenge:pending.challenge, requireUserVerification:true};
    let owner = pending.owner;
    if (purpose === 'register') {
        const result = await verifyRegistrationResponse(expected).catch(()=>null);
        if (!result?.verified) return signIn();
        const key = result.registrationInfo.credential;
        // The invite pins the account ID at begin. Recheck it at finish and
        // consume it in the same statement via the sf_redeem_invite trigger.
        const gate = inviteOnly ? ' FROM sf_invites WHERE owner=? AND origin=? AND expires>unixepoch()' :
            pilot?' WHERE NOT EXISTS(SELECT 1 FROM sf_test_keys WHERE credential=?)':'';
        const added = await q(`INSERT OR IGNORE INTO sf_accounts(id,origin,credential,public_key,counter)
            SELECT ?,?,?,?,?${gate} RETURNING id`,owner,origin,key.id,Buffer.from(key.publicKey).toString('base64url'),
            key.counter,...(inviteOnly?[owner,origin]:pilot?[key.id]:[]));
        if (!added.length) return signIn();
    } else if (pilot) {
        const verified=await testSignIn(q,origin,expected);
        if (!verified) return signIn();
        owner=verified.owner;
    } else {
        const [row] = await q('SELECT * FROM sf_accounts WHERE origin=? AND credential=?',origin,body.response.id);
        if (!row) return signIn();
        const credential = {id:row.credential,publicKey:Buffer.from(row.public_key,'base64url'),counter:row.counter};
        const result = await verifyAuthenticationResponse({...expected,credential}).catch(()=>null);
        if (!result?.verified) return signIn();
        owner = row.id;
        const changed = await q('UPDATE sf_accounts SET counter=? WHERE id=? AND counter=? RETURNING id',
            result.authenticationInfo.newCounter,owner,row.counter);
        if (!changed.length) return signIn();
    }
    const value = token();
    if (pilot) {
        const session=await q(`INSERT INTO sf_sessions(token_hash,owner,expires)
            SELECT ?,owner,unixepoch()+2592000 FROM sf_test_keys WHERE owner=? AND credential=? AND retired IS NULL
            RETURNING owner`,digest(value),owner,body.response.id);
        if (!session.length) return signIn();
    } else await q('INSERT INTO sf_sessions(token_hash,owner,expires) VALUES (?,?,unixepoch()+2592000)',digest(value),owner);
    return {...ok({owner}),cookie:authCookie(SESSION,value,2592000)};
}

async function photoData(text) {
    if (!text) return '';
    if (typeof text !== 'string' || text.length > 700000 || !/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(text))
        throw Error('Bad photo');
    const jpeg = await sharp(Buffer.from(text.split(',')[1],'base64'),{limitInputPixels:2000000})
        .resize({width:640,height:640,fit:'inside',withoutEnlargement:true}).jpeg({quality:78}).toBuffer();
    return 'data:image/jpeg;base64,'+jpeg.toString('base64');
}

async function publish(q, owner, input, getCatalog) {
    const {id,ref,details,revision} = input;
    if (!uuid(id) || !['copy','lot'].includes(ref?.kind) || typeof ref.id !== 'string' || !Number.isSafeInteger(revision) ||
        !Number.isSafeInteger(details?.cents) || input.confirm !== true) return invalid();
    const [current] = await q('SELECT stock FROM sf_collections WHERE owner=? AND revision=?',owner,revision);
    if (!current) return retry();
    let post, photo, quantity;
    try {
        const catalog = getCatalog(), stock = checkCollection(JSON.parse(current.stock),catalog);
        const source = snapshot(stock,catalog,ref);
        const clean = terms(source,{...details,price:(details.cents/100).toFixed(2)});
        const stockRow = (ref.kind === 'copy' ? stock.copies : stock.lots).find(row => row.id === ref.id);
        quantity = clean.quantity || 1;
        if (Number(stockRow.sale) < quantity)
            return fail(400,'First set aside this copy or quantity for sale in your collection.');
        const {ref:privateId, ...summary} = source;
        if (ref.kind === 'lot') summary.units = quantity;
        post = JSON.stringify({source:{...summary,ref:{kind:privateId.kind}},details:clean});
        photo = await photoData(input.photo);
    } catch { return invalid(); }
    const added = await q(`INSERT OR IGNORE INTO sf_listings(id,seller,item,quantity,preview,photo,expires)
        SELECT ?,s.owner,s.item,?,?,NULLIF(?,''),unixepoch()+2592000
        FROM sf_stock s JOIN sf_collections c ON c.owner=s.owner
        WHERE s.owner=? AND s.item=? AND s.kind=? AND c.revision=? AND s.available>=?
        AND NOT EXISTS (SELECT 1 FROM sf_listings WHERE seller=s.owner AND item=s.item
          AND withdrawn IS NULL AND expires>unixepoch()) RETURNING id`,
        id,quantity,post,photo,owner,ref.id,ref.kind,revision,quantity);
    if (added.length) return ok({id});
    const [prior] = await q(`SELECT id FROM sf_listings WHERE seller=? AND item=? AND id=? AND preview=?
        AND COALESCE(photo,'')=? AND withdrawn IS NULL AND expires>unixepoch()`,owner,ref.id,id,post,photo);
    return prior ? ok({id}) : retry();
}

export async function marketAction(q, owner, origin, input, catalog, services=null) {
    if (input.owner !== owner) return retry();
    const pilot=testMembers(services);
    if (pilot) {
        if (typeof input.action==='string' && input.action.startsWith('testSafety'))
            return moderate(q,owner,origin,services.mode,input);
        const blocked=await postingLimit(q,owner,origin,input.action);
        if (blocked) return blocked;
    }
    if (typeof input.action==='string' && input.action.startsWith('test')) {
        const result=await testCheckout(q,owner,origin,input,services);
        if (result.status===200 && (result.body.closed || input.action==='testOrders'))
            result.body.reserved=await reservations(q,owner);
        return result;
    }
    if (['sendOffer','counterOffer','acceptOffer'].includes(input.action) && input.priceBasis!=='items')
        return fail(400,'Reopen Marketplace and review item prices before continuing.');
    if (services && ['publish','sendOffer'].includes(input.action) &&
        (await q('SELECT 1 FROM sf_test_restricted WHERE seller=? AND mode=?',owner,services.mode)).length)
        return fail(403,'Selling is disabled. Open test orders → Support to review or appeal the decision.');
    if (input.action === 'publish') return publish(q, owner, input, catalog);
    if (['offers','sendOffer','acceptOffer','withdrawOffer','declineOffer','releaseOffer',
        'counterOffer','packOffer','dispatchOffer','receiveOffer'].includes(input.action)) {
        const response=await offerAction(q,owner,origin,input,catalog);
        if (input.action==='offers') await reputation(q,origin,services?.mode,response.body.rows,true);
        return response;
    }
    if (['postRequest','requests','closeRequest'].includes(input.action))
        return bountyAction(q,owner,origin,input,catalog,pilot);
    if (input.action === 'browse') {
        const before = input.before || '';
        if (before && !uuid(before)) return invalid();
        const rows = await q(`SELECT l.id,l.preview,l.photo,l.created,l.expires,
            l.seller=? AS mine,CASE WHEN l.hold_until>unixepoch() THEN l.hold_until END AS until_time,
            CASE WHEN l.hold_until>unixepoch() AND l.buyer=? THEN 1 ELSE 0 END AS reserved
            FROM sf_listings l JOIN sf_accounts a ON a.id=l.seller
            WHERE a.origin=? AND l.withdrawn IS NULL AND l.expires>unixepoch()
            ${pilot?`AND (l.seller=? OR (l.buyer=? AND l.hold_until>unixepoch()) OR
              (NOT EXISTS(SELECT 1 FROM sf_test_hidden WHERE kind='listing' AND ref=l.id)
               AND NOT EXISTS(SELECT 1 FROM sf_test_paused WHERE owner=l.seller)))`:''}
            AND (?='' OR (l.created,l.id)<(SELECT created,id FROM sf_listings WHERE id=?))
            ORDER BY l.created DESC,l.id DESC LIMIT 9`,owner,owner,origin,...(pilot?[owner,owner]:[]),before,before);
        await reputation(q,origin,services?.mode,rows);
        return ok({rows:rows.slice(0,8).map(({preview,...row})=>({...row,...JSON.parse(preview)})),more:rows.length>8});
    }
    if (!uuid(input.id)) return invalid();
    // Compare and set in one write. A retry returns the original hold without extending it.
    const match = `id=? AND withdrawn IS NULL AND expires>unixepoch()
        AND seller IN (SELECT id FROM sf_accounts WHERE id=sf_listings.seller AND origin=?)`;
    let result;
    if (input.action === 'reserve') {
        const seconds=services?.mode==='sandbox'?3600:900;
        result = await q(`UPDATE sf_listings SET buyer=?,
            hold_until=CASE WHEN buyer=? AND hold_until>unixepoch() THEN hold_until ELSE unixepoch()+${seconds} END
            WHERE ${match} AND seller<>? AND expires>=unixepoch()+${seconds}
            AND json_extract(preview,'$.details.priceBasis')='items' AND json_extract(preview,'$.details.delivery')='ship'
            AND (buyer IS NULL OR hold_until<=unixepoch() OR buyer=?) RETURNING hold_until`,
            owner,owner,input.id,origin,owner,owner);
    } else if (input.action === 'release') {
        result = await q(`UPDATE sf_listings SET buyer=NULL,hold_until=NULL WHERE ${match}
            AND buyer=? AND hold_until=? RETURNING id`,input.id,origin,owner,input.until);
    } else if (input.action === 'withdraw') {
        result = await q(`UPDATE sf_listings SET withdrawn=unixepoch() WHERE ${match} AND seller=?
            AND (buyer IS NULL OR hold_until<=unixepoch()) RETURNING id`,input.id,origin,owner);
    } else return invalid();
    return result.length ? ok(result[0]) : retry();
}

/** @returns {Promise<{status:number, body:object, cookie?:{name:string,value:string,seconds:number}}>} */
export async function d1Request(q, {method, origin, cookies, body, status, market, inviteOnly=false,services,network='local'}, catalog) {
    const sid = cookies.get(SESSION)?.value;
    const pilot=!inviteOnly && testMembers(services);
    const challenge=cookies.get(CHALLENGE)?.value;
    if (method==='POST' && !market && !body?.security) {
        if (pilot && body.purpose==='restore') return restore(q,origin,body,challenge,network);
        if (pilot && body.action==='begin' && !await allowed(q,origin,'auth',network,45))
            return fail(429,'Too many sign-in attempts. Try again in a few minutes.');
        return passkey(q,origin,body,challenge,inviteOnly,pilot);
    }
    if (method === 'DELETE') {
        if (sid) await q('DELETE FROM sf_sessions WHERE token_hash=?',digest(sid));
        return {...ok({owner:null}),cookie:authCookie(SESSION,'',0)};
    }
    const [user] = sid ? await q(`SELECT a.id FROM sf_accounts a JOIN sf_sessions s ON s.owner=a.id
        WHERE s.token_hash=? AND a.origin=? AND s.expires>unixepoch()`,digest(sid),origin) : [];
    if (!user) return method === 'GET' ? ok({owner:null}) : signIn();
    const owner = user.id;
    if (!market && method==='POST' && pilot && body.security===true)
        return manage(q,origin,owner,sid,body,challenge);
    if (market && method === 'POST') return marketAction(q,owner,origin,body,catalog,pilot?services:null);
    if (method === 'GET') {
        if (status) return ok({owner});
        const [row] = await q('SELECT revision,stock FROM sf_collections WHERE owner=?',owner);
        return ok({owner,revision:row.revision,stock:JSON.parse(row.stock),reserved:await reservations(q,owner)});
    }
    if (method !== 'PUT' || body.owner !== owner || !Number.isSafeInteger(body.revision)) return retry();
    try { checkCollection(body.stock,catalog()); }
    catch { return fail(400,'Check your collection against the latest catalog.'); }
    const stock = JSON.stringify(body.stock);
    if (Buffer.byteLength(stock)>1800000) return fail(413,'Cloud pilot collections are limited to 1.8 MB. Your device copy is unchanged.');
    try {
        const [row] = await q(`UPDATE sf_collections SET stock=?, revision=revision+1
            WHERE owner=? AND revision=? RETURNING revision`,stock,owner,body.revision);
        return row ? ok({owner,revision:row.revision}) : retry();
    } catch (error) {
        if (error.message === 'locked') return fail(423,'Withdraw the active listing before changing its stock.');
        if (error.message === 'reserved') return fail(423,'These items are reserved. Open Marketplace → My offers to review the hold.');
        throw error;
    }
}
