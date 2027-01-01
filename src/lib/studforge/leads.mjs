import { randomBytes } from 'node:crypto';
import { choices } from '../../app/studforge/business/choices.js';

const fail = (status,error) => ({status,body:{error}});
const email = /^[^\s@<>]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/;

// Five short answers for a business, or one address for AI early access.
export async function saveLead(q,{origin,network,body}) {
    const kind = body.kind;
    if (!['business','ai'].includes(kind)) return fail(400,'Choose a request.');
    // People leave this field empty. Accept quietly so a bot learns nothing.
    if (body.website) return {status:200,body:{reference:null}};
    const contact = typeof body.contact==='string' ? body.contact.trim().toLowerCase() : '';
    if (contact.length>254 || !email.test(contact)) return fail(422,'Enter a valid email address.');
    const brief = {};
    if (kind==='business') {
        for (const name of ['audience','quantity','budget']) {
            if (!choices[name].includes(body[name])) return fail(422,'Choose an option for each question.');
            brief[name] = body[name];
        }
        const deadline = body.deadline ?? '';
        if (deadline && (!/^\d{4}-\d\d-\d\d$/.test(deadline) || !Number.isFinite(Date.parse(deadline))))
            return fail(422,'Check the date.');
        brief.deadline = deadline || null;
    }
    const reference = 'SF-'+randomBytes(5).toString('hex').toUpperCase();
    const [saved] = await q(`INSERT INTO sf_leads(reference,origin,kind,contact,brief,fingerprint)
        SELECT ?,?,?,?,?,? WHERE
        (SELECT count(*) FROM sf_leads WHERE fingerprint=? AND created>unixepoch()-3600)<5 AND
        (SELECT count(*) FROM sf_leads WHERE contact=? AND created>unixepoch()-86400)<5 AND
        (SELECT count(*) FROM sf_leads WHERE origin=? AND created>unixepoch()-86400)<300
        RETURNING reference`,reference,origin,kind,contact,JSON.stringify(brief),network,network,contact,origin);
    return saved ? {status:200,body:{reference}} : fail(429,'Too many requests. Try again later.');
}
