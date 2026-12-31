import { createHash } from 'node:crypto';
import { heldUntil, reservations } from './offers.mjs';
import { checkCollection } from '../../../public/studforge/js/collection-core.mjs';
import { snapshot, terms, requested } from '../../../public/studforge/js/market-core.mjs';

const bad = (status,error) => ({status,body:{error}});
const ok = body => ({status:200,body});
const stale = () => bad(409,'This request or your inventory changed. Reopen Marketplace to refresh.');
const invalid = () => bad(400,'Check the bounty, its quantities and its deadline.');
const uuid = id => typeof id==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);

// Publish only the requested subset. Keep collection IDs, unrequested lines,
// bin locations and matches out of both the board and the request snapshot.
function share(source, details) {
    const kind=source.ref.kind;
    const visible={ref:{kind},cover:source.cover,title:source.title};
    if (kind==='kit') Object.assign(visible,{inventory:source.inventory,version:source.version,
        fingerprint:source.fingerprint,units:source.units});
    if (kind==='gaps') {
        visible.lines=requested(source,details.amounts);
        if(source.ref.parts) visible.cover=visible.lines[0].key;
        visible.units=visible.lines.reduce((sum,row)=>sum+row.qty,0);
        delete details.amounts;
    }
    return {source:visible,details};
}

export async function bountyAction(q,owner,origin,input,getCatalog,pilot=false) {
    const {action,id,ref,revision,details}=input;
    if (owner!==input.owner) return stale();
    if (action==='requests') {
        const before=input.before || '';
        if (before && !uuid(before)) return invalid();
        const rows=await q(`SELECT b.id,b.preview,b.created,b.expires,b.requester=? AS mine,
            ${heldUntil} AS held,
            (SELECT COUNT(*) FROM sf_offers o WHERE o.bounty=b.id AND o.state='pending'
                AND (b.requester=? OR o.supplier=?)) AS pending
            FROM sf_bounties b JOIN sf_accounts a ON a.id=b.requester
            WHERE a.origin=? AND b.expires>unixepoch()
              ${pilot?`AND (b.requester=? OR (
                NOT EXISTS(SELECT 1 FROM sf_test_hidden WHERE kind='bounty' AND ref=b.id)
                AND NOT EXISTS(SELECT 1 FROM sf_test_paused WHERE owner=b.requester)))`:''}
              AND (?='' OR (b.created,b.id)<(SELECT created,id FROM sf_bounties WHERE id=?))
            ORDER BY b.created DESC,b.id DESC LIMIT 9`,owner,owner,owner,origin,...(pilot?[owner]:[]),before,before);
        return ok({rows:rows.slice(0,8).map(({preview,...row})=>({...row,...JSON.parse(preview)})),
            more:rows.length>8,reserved:await reservations(q,owner)});
    }
    if (!uuid(id)) return invalid();
    if (action==='closeRequest') {
        const closed=await q(`DELETE FROM sf_bounties WHERE id=? AND requester=? AND expires>unixepoch() AND NOT EXISTS
            (SELECT 1 FROM sf_offers WHERE bounty=sf_bounties.id AND until_time>unixepoch()) RETURNING id`,id,owner);
        return closed.length ? ok({id}) : stale();
    }
    if (action!=='postRequest' || input.confirm!==true || !Number.isSafeInteger(revision) ||
        !Number.isSafeInteger(details?.cents) || !['kit','piece','gaps'].includes(ref?.kind)) return invalid();
    if (ref.kind==='gaps' && !Array.isArray(ref.parts) && (!Array.isArray(ref.ids) || !ref.ids.length || ref.ids.length>2500)) return invalid();
    const [current]=await q('SELECT stock FROM sf_collections WHERE owner=? AND revision=?',owner,revision);
    if (!current) return stale();
    let preview,requestKey,expires;
    try {
        const catalog=getCatalog();
        const source=snapshot(checkCollection(JSON.parse(current.stock),catalog),catalog,ref);
        const now=Date.now();
        const clean=terms(source,{...details,price:(details.cents/100).toFixed(2)},details.amounts,new Date(now).toISOString().slice(0,10));
        expires=Math.floor(Math.min(now+30*86400000,clean.deadline?Date.parse(clean.deadline)+86400000:Infinity)/1000);
        const published=share(source,clean);
        preview=JSON.stringify(published);
        if (Buffer.byteLength(preview)>180000) return bad(413,'Split this request into smaller groups of pieces.');
        requestKey=createHash('sha256').update(JSON.stringify(published.source)).digest('hex');
    } catch { return invalid(); }
    const added=await q(`INSERT OR IGNORE INTO sf_bounties(id,requester,request_key,preview,expires)
        SELECT ?,owner,?,?,? FROM sf_collections WHERE owner=? AND revision=? AND NOT EXISTS
        (SELECT 1 FROM sf_bounties WHERE requester=? AND request_key=? AND expires>unixepoch())
        RETURNING id`,id,requestKey,preview,expires,owner,revision,owner,requestKey);
    if (added.length) return ok({id});
    const [prior]=await q('SELECT id FROM sf_bounties WHERE id=? AND requester=? AND preview=? AND expires>unixepoch()',id,owner,preview);
    return prior ? ok({id}) : bad(409,'Check your active bounties or reopen Marketplace before posting again.');
}
