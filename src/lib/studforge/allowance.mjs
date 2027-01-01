import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// One free AI design per visitor, off unless STUDFORGE_AI_FREE_DAILY is set.
// That number is the most free designs the whole site hands out in a day, so it
// is also the spending cap: designs x callsPerDesign requests, at most.
export const callsPerDesign = 6;
const month = 30*86400, passLife = 3600;

export function freeDaily(env) {
    const n = Number(env.STUDFORGE_AI_FREE_DAILY || 0);
    return Number.isInteger(n) && n>0 && n<=1000 ? n : 0;
}

/** Adds one use if the bucket has room. One statement, so two requests can't share the last slot. */
async function take(q,bucket,limit,life) {
    const [row] = await q(`INSERT INTO sf_allowance(bucket,uses,expires) VALUES(?,1,unixepoch()+?)
        ON CONFLICT(bucket) DO UPDATE SET
            uses=CASE WHEN expires<=unixepoch() THEN 1 ELSE uses+1 END,
            expires=CASE WHEN expires<=unixepoch() THEN excluded.expires ELSE expires END
        WHERE expires<=unixepoch() OR uses<?
        RETURNING uses`,bucket,life,limit);
    return !!row;
}

const sign = (body,key) => createHmac('sha256',key).update('studforge/free-design/'+body).digest('base64url');

/** A pass for one design, or the reason there isn't one: 'used' or 'today'. */
export async function startPass(q,{network,daily,key,now=Date.now()}) {
    const day = new Date(now).toISOString().slice(0,10);
    // The visitor slot first: a repeat visitor must not use up the day for others.
    if (!await take(q,'visitor:'+network,1,month)) return {reason:'used'};
    if (!await take(q,'day:'+day,daily,2*86400)) {
        await q('DELETE FROM sf_allowance WHERE bucket=?','visitor:'+network);
        return {reason:'today'};
    }
    await q('DELETE FROM sf_allowance WHERE expires<unixepoch()-86400');
    const body = (Math.floor(now/1000)+passLife)+'.'+randomBytes(16).toString('hex');
    return {pass:body+'.'+sign(body,key)};
}

/** Spends one request from a pass. False when it is forged, finished or out of requests. */
export async function spendPass(q,pass,key,now=Date.now()) {
    const match = /^(\d{10})\.([a-f0-9]{32})\.([\w-]{43})$/.exec(pass || '');
    if (!match || Number(match[1])*1000<now) return false;
    const expected = Buffer.from(sign(match[1]+'.'+match[2],key)), given = Buffer.from(match[3]);
    if (expected.length!==given.length || !timingSafeEqual(expected,given)) return false;
    return take(q,'pass:'+match[2],callsPerDesign,passLife);
}
