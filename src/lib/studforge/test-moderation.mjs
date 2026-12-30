import { randomUUID } from 'node:crypto';
import { allowed } from './test-members.mjs';

const ok=body=>({status:200,body});
const stale=()=>({status:409,body:{error:'Already reported, unavailable or changed. Refresh Safety and try again.'}});
const reviewer=`EXISTS(SELECT 1 FROM sf_test_reviewers u JOIN sf_accounts a ON a.id=u.owner
    WHERE a.id=? AND a.origin=b.origin AND u.owner NOT IN (r.reporter,r.subject))`;
const scope=`JOIN sf_accounts b ON b.id=r.reporter JOIN sf_accounts x ON x.id=r.subject
    WHERE b.origin=? AND x.origin=? AND r.mode=?`;

// One report per member and item. Resolve the target from a visible post or a
// private offer the reporter actually received. Never trust a supplied member ID.
export async function moderate(q,owner,origin,mode,input) {
    const {action,id,kind,reason,outcome,confirm}=input;
    const args=[origin,origin,mode];
    if (action==='testSafety') {
        const reports=await q(`SELECT r.id,r.kind,r.reason,r.opened,r.decided,r.outcome,r.appealed,r.reviewed,r.appeal_result,
            r.reporter=? AS mine,r.subject=? AS affected,
            r.reviewer=? AS assigned,r.reviewer IS NOT NULL AS claimed,
            r.appeal_reviewer=? AS appeals,r.appeal_reviewer IS NOT NULL AS taken,
            r.reviewer IS NULL OR r.reviewer<>? AS independent
            FROM sf_test_reports r ${scope}
            AND (r.reporter=? OR (r.subject=? AND r.outcome IN ('hidden','paused')) OR ${reviewer})
            ORDER BY (r.decided IS NOT NULL AND (r.appealed IS NULL OR r.reviewed IS NOT NULL)),r.opened DESC`,
            owner,owner,owner,owner,owner,...args,owner,owner,owner);
        for (const r of reports) {
            r.staff=!r.mine && !r.affected;
            if (r.mine) {
                if (r.outcome) r.outcome=r.outcome==='dismissed'?'dismissed':'reviewed';
                delete r.appealed;delete r.appeal_result;delete r.reviewed;delete r.taken;
            }
        }
        return ok({reports});
    }
    if (typeof id!=='string' || id.length!==36) return stale();
    if (action==='testSafetyReport' && confirm===true) {
        if (!['misleading','counterfeit','contact','abuse','spam','privacy'].includes(reason) ||
            !['listing','bounty','offer'].includes(kind)) return stale();
        if (!await allowed(q,origin,'report',owner,8,3600))
            return {status:429,body:{error:'Report limit reached. Please try again in an hour.'}};
        const target=kind==='listing'?
            `SELECT seller AS subject FROM sf_listings WHERE id=? AND withdrawn IS NULL AND expires>unixepoch()`:
            kind==='bounty'?`SELECT requester AS subject FROM sf_bounties WHERE id=? AND expires>unixepoch()`:
            `SELECT o.supplier AS subject FROM sf_offers o JOIN sf_bounties b ON b.id=o.bounty
               WHERE o.id=? AND b.requester=?`;
        const done=await q(`INSERT OR IGNORE INTO sf_test_reports(id,mode,kind,ref,reporter,subject,reason)
            SELECT ?,?,?,?,?,a.id,? FROM (${target}) t JOIN sf_accounts a ON a.id=t.subject
            JOIN sf_accounts p ON p.origin=a.origin AND p.id=? WHERE a.origin=? AND a.id<>p.id
            AND NOT EXISTS(SELECT 1 FROM sf_test_hidden WHERE kind=? AND ref=?) RETURNING id`,
            randomUUID(),mode,kind,id,owner,reason,id,...(kind==='offer'?[owner]:[]),owner,origin,kind,id);
        return done.length?ok({reported:true}):stale();
    }
    // Fetch only the reported public listing or request. A private offer shows
    // its quoted price and shipping method, never the supplier's inventory picks.
    if (action==='testSafetyInspect') {
        const [row]=await q(`SELECT r.kind,r.reason,
            CASE WHEN r.kind='listing' THEN l.preview WHEN r.kind='bounty' THEN z.preview END AS preview,
            l.photo,o.cents,o.delivery FROM sf_test_reports r
            LEFT JOIN sf_listings l ON r.kind='listing' AND l.id=r.ref AND l.seller=r.subject
            LEFT JOIN sf_bounties z ON r.kind='bounty' AND z.id=r.ref AND z.requester=r.subject
            LEFT JOIN sf_offers o ON r.kind='offer' AND o.id=r.ref AND o.supplier=r.subject
            ${scope} AND r.id=? AND ((r.subject=? AND r.outcome IN ('hidden','paused')) OR
            (${reviewer} AND ((r.reviewer=? AND r.decided IS NULL)
              OR (r.appeal_reviewer=? AND r.appealed IS NOT NULL AND r.reviewed IS NULL))))`,
            ...args,id,owner,owner,owner,owner);
        if (!row) return stale();
        const data=JSON.parse(row.preview||'null');
        return ok({kind:row.kind,reason:row.reason,title:data?.source?.title,notes:data?.details?.notes,
            cents:data?.details?.cents??row.cents,delivery:data?.details?.delivery??row.delivery,photo:row.photo});
    }
    if (confirm!==true) return stale();
    const ref=`id IN (SELECT r.id FROM sf_test_reports r ${scope} AND r.id=? AND ${reviewer})`;
    let rows;
    if (action==='testSafetyAppeal') {
        rows=await q(`UPDATE sf_test_reports SET appealed=unixepoch() WHERE id IN (SELECT r.id FROM sf_test_reports r
            ${scope} AND r.id=? AND r.subject=?) AND appealed IS NULL AND outcome IN ('hidden','paused') RETURNING id`,...args,id,owner);
    } else if (action==='testSafetyClaim') {
        rows=await q(`UPDATE sf_test_reports SET reviewer=? WHERE ${ref} AND reviewer IS NULL AND decided IS NULL RETURNING id`,
            owner,...args,id,owner);
    } else if (action==='testSafetyDecide' && ['hidden','paused','dismissed'].includes(outcome)) {
        rows=await q(`UPDATE sf_test_reports SET outcome=?,decided=unixepoch()
            WHERE ${ref} AND reviewer=? AND decided IS NULL RETURNING id`,outcome,...args,id,owner,owner);
    } else if (action==='testSafetyTake') {
        rows=await q(`UPDATE sf_test_reports SET appeal_reviewer=? WHERE ${ref} AND appealed IS NOT NULL
            AND reviewer<>? AND appeal_reviewer IS NULL RETURNING id`,owner,...args,id,owner,owner);
    } else if (action==='testSafetyRule' && ['upheld','restored'].includes(outcome)) {
        rows=await q(`UPDATE sf_test_reports SET appeal_result=?,reviewed=unixepoch() WHERE ${ref}
            AND appeal_reviewer=? AND reviewer<>? AND appealed IS NOT NULL AND reviewed IS NULL RETURNING id`,
            outcome,...args,id,owner,owner,owner);
    }
    return rows?.length?ok({updated:true}):stale();
}

export async function postingLimit(q,owner,origin,action) {
    if (!['publish','sendOffer','postRequest','reserve','counterOffer','acceptOffer'].includes(action)) return;
    if (!await allowed(q,origin,'posting',owner,30))
        return {status:429,body:{error:'Too many marketplace attempts. Wait a few minutes before trying again.'}};
    if ((await q('SELECT 1 FROM sf_test_paused WHERE owner=? LIMIT 1',owner)).length)
        return {status:403,body:{error:'New marketplace activity is paused. See Marketplace → Safety for the reason and appeal.'}};
}
