import { createHash, randomBytes } from 'node:crypto';
import { generateRegistrationOptions, generateAuthenticationOptions,
    verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';

const token=()=>randomBytes(32).toString('base64url');
const digest=v=>createHash('sha256').update(v).digest('hex');
const ok=body=>({status:200,body});
const denied=()=>({status:403,body:{error:'Verification expired or unavailable. Start again with a valid key or unused code.'}});
const retry=()=>({status:429,body:{error:'Too many attempts. Wait a few minutes and try again.'}});
const challenge=(value,options)=>({...ok({options}),cookie:{name:'sf_passkey_challenge',value,seconds:180}});
const validSession=`EXISTS(SELECT 1 FROM sf_sessions s WHERE s.owner=? AND token_hash=? AND expires>unixepoch())`;
export const testMembers=services=>['sandbox','simulate'].includes(services?.mode);

// A fixed window with one atomic increment. Store no address or credential ID in the bucket.
export async function allowed(q,origin,scope,identity,max,seconds=600) {
    const bucket=digest(JSON.stringify([origin,scope,identity,Math.floor(Date.now()/1000/seconds)]));
    const rows=await q(`INSERT INTO sf_test_limits(bucket,uses,expires) VALUES(?,1,unixepoch()+?)
        ON CONFLICT(bucket) DO UPDATE SET uses=uses+1 WHERE uses<CAST(? AS INTEGER) RETURNING uses`,bucket,seconds,max);
    return rows.length>0;
}
const keys=(q,owner)=>q(`SELECT id,credential,created,last_used FROM sf_test_keys
    WHERE owner=? AND retired IS NULL ORDER BY created,id`,owner);
const registration=(rpID,owner,excludeCredentials=[])=>generateRegistrationOptions({
    rpName:'StudForge',rpID,userName:'Collector '+owner.slice(0,8),userID:Buffer.from(owner),
    authenticatorSelection:{residentKey:'required',userVerification:'required'},excludeCredentials,
});

export async function testSignIn(q,origin,expected,owner) {
    const {response}=expected;
    if (typeof response?.id!=='string') return;
    const [key]=await q(`SELECT k.* FROM sf_test_keys k JOIN sf_accounts a ON k.owner=a.id
        WHERE a.origin=? AND k.credential=? AND k.retired IS NULL`,origin,response.id);
    const handle=response.response?.userHandle;
    if (!key || (owner && key.owner!==owner) ||
        (handle!=null && handle!==Buffer.from(key.owner).toString('base64url'))) return;
    const result=await verifyAuthenticationResponse({...expected,credential:{id:key.credential,
        publicKey:Buffer.from(key.public_key,'base64url'),counter:key.counter}}).catch(()=>null);
    if (!result?.verified) return;
    const [saved]=await q(`UPDATE sf_test_keys SET counter=?,last_used=unixepoch()
        WHERE id=? AND counter=? AND retired IS NULL RETURNING owner,id`,
        result.authenticationInfo.newCounter,key.id,key.counter);
    return saved;
}

// Called before session lookup, only on the test origin. Recovery codes never
// create a session directly. Successful registration retires every previous key.
export async function restore(q,origin,body,cookie,network) {
    const rpID=new URL(origin).hostname;
    if (body.action==='begin') {
        if (!await allowed(q,origin,'restore',network,8)) return retry();
        if (typeof body.code!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(body.code)) return denied();
        const hash=digest(body.code);
        const [account]=await q(`SELECT c.owner FROM sf_test_codes c JOIN sf_test_ordinary a ON a.id=c.owner
            WHERE c.digest=? AND a.origin=?`,hash,origin);
        if (!account) return denied();
        const nonce=token(),options=await registration(rpID,account.owner);
        await q(`INSERT INTO sf_test_restore(token_hash,digest,challenge,expires)
            SELECT ?,digest,?,unixepoch()+180 FROM sf_test_codes WHERE digest=?`,digest(nonce),options.challenge,hash);
        return challenge(nonce,options);
    }
    if (body.action!=='finish' || !cookie || typeof body.response?.id!=='string') return denied();
    const [pending]=await q(`DELETE FROM sf_test_restore WHERE token_hash=? AND expires>unixepoch()
        AND digest IN (SELECT c.digest FROM sf_test_codes c JOIN sf_test_ordinary a ON a.id=c.owner WHERE a.origin=?)
        RETURNING digest,challenge`,digest(cookie),origin);
    if (!pending) return denied();
    const result=await verifyRegistrationResponse({response:body.response,expectedOrigin:origin,expectedRPID:rpID,
        expectedChallenge:pending.challenge,requireUserVerification:true}).catch(()=>null);
    if (!result?.verified) return denied();
    const key=result.registrationInfo.credential,next=token();
    const [updated]=await q(`INSERT INTO sf_test_replacement(owner,credential,public_key,counter,next_digest)
        SELECT c.owner,?,?,?,? FROM sf_test_codes c JOIN sf_test_ordinary a ON a.id=c.owner
        WHERE c.digest=? AND a.origin=? AND NOT EXISTS(SELECT 1 FROM sf_test_keys WHERE credential=?) RETURNING owner`,
        key.id,Buffer.from(key.publicKey).toString('base64url'),key.counter,digest(next),pending.digest,origin,key.id);
    return updated?ok({restored:true,code:next}):denied();
}

export async function manage(q,origin,owner,sid,body,cookie) {
    if (body.owner!==owner) return denied();
    const {action,purpose,target=''}=body;
    const session=digest(sid),rpID=new URL(origin).hostname;
    if (action==='security') {
        const [info]=await q(`SELECT EXISTS(SELECT 1 FROM sf_test_ordinary WHERE id=?) AS ordinary,
            (SELECT created FROM sf_test_codes WHERE owner=?) AS issued,
            (SELECT count(*) FROM sf_sessions WHERE owner=? AND expires>unixepoch()) AS sessions`,owner,owner,owner);
        const events=await q('SELECT event,recorded FROM sf_test_key_events WHERE owner=? ORDER BY id DESC LIMIT 12',owner);
        return ok({...info,keys:(await keys(q,owner)).map(({id,created,last_used})=>({id,created,last_used})),events});
    }
    if (!['add','remove','rotate','revoke','signout','bind'].includes(purpose) || typeof target!=='string') return denied();
    const store=async(next,options)=>{
        const nonce=token();
        await q(`INSERT INTO sf_test_key_actions(token_hash,session_hash,owner,purpose,target,challenge,expires)
            SELECT ?,?,?,?,?,?,unixepoch()+180 WHERE ${validSession}`,
            digest(nonce),session,owner,next,target,options.challenge,owner,session);
        return challenge(nonce,options);
    };
    if (action==='begin' && purpose!=='bind') {
        if (!await allowed(q,origin,'keys',owner,16)) return retry();
        const active=await keys(q,owner);
        if (purpose==='remove'?!active.some(k=>k.id===target):target!=='') return denied();
        if (purpose==='add' && active.length>=5) return denied();
        const allowCredentials=active.filter(k=>k.id!==target).map(k=>({id:k.credential}));
        if (!allowCredentials.length) return denied();
        return store(purpose,await generateAuthenticationOptions({rpID,userVerification:'required',allowCredentials}));
    }
    if (action!=='finish' || !cookie || typeof body.response?.id!=='string') return denied();
    const [pending]=await q(`DELETE FROM sf_test_key_actions WHERE token_hash=? AND session_hash=? AND owner=?
        AND purpose=? AND target=? AND expires>unixepoch() RETURNING challenge`,digest(cookie),session,owner,purpose,target);
    if (!pending) return denied();
    const expected={response:body.response,expectedOrigin:origin,expectedRPID:rpID,
        expectedChallenge:pending.challenge,requireUserVerification:true};
    if (purpose==='bind') {
        const result=await verifyRegistrationResponse(expected).catch(()=>null);
        if (!result?.verified) return denied();
        const key=result.registrationInfo.credential;
        const added=await q(`INSERT OR IGNORE INTO sf_test_keys(id,owner,credential,public_key,counter)
            SELECT lower(hex(randomblob(16))),?,?,?,? WHERE ${validSession}
              AND (SELECT count(*) FROM sf_test_keys WHERE owner=? AND retired IS NULL)<5 RETURNING id`,
            owner,key.id,Buffer.from(key.publicKey).toString('base64url'),key.counter,owner,session,owner);
        return added.length?ok({added:true}):denied();
    }
    const verified=await testSignIn(q,origin,expected,owner);
    if (!verified || verified.id===target) return denied();
    if (purpose==='add') return store('bind',await registration(rpID,owner,(await keys(q,owner)).map(k=>({id:k.credential}))));
    if (purpose==='remove') {
        const removed=await q(`UPDATE sf_test_keys SET retired=unixepoch() WHERE owner=? AND id=? AND retired IS NULL
            AND ${validSession} AND EXISTS(SELECT 1 FROM sf_test_keys WHERE id=? AND owner=? AND retired IS NULL) RETURNING id`,
            owner,target,owner,session,verified.id,owner);
        return removed.length?{...ok({signedOut:true}),cookie:{name:'sf_passkey_session',value:'',seconds:0}}:denied();
    }
    if (purpose==='signout') {
        await q(`DELETE FROM sf_sessions WHERE owner=? AND token_hash<>? AND ${validSession}`,owner,session,owner,session);
        return ok({done:true});
    }
    if (purpose==='revoke') {
        await q(`DELETE FROM sf_test_codes WHERE owner=? AND ${validSession}`,owner,owner,session);
        return ok({done:true});
    }
    const code=token();
    const updated=await q(`INSERT OR REPLACE INTO sf_test_codes(owner,digest)
        SELECT id,? FROM sf_test_ordinary WHERE id=? AND origin=? AND ${validSession} RETURNING owner`,
        digest(code),owner,origin,owner,session);
    return updated.length?ok({code}):denied();
}
