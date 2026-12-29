import { checkCollection } from '../../../public/studforge/js/collection-core.mjs';
import { forPlanning, matchStock, offerPicks } from '../../../public/studforge/js/bounty-match.mjs';

const ok=body=>({status:200,body});
const invalid=()=>({status:400,body:{error:'Check the offer, quantity, delivery and total price.'}});
const stale=()=>({status:409,body:{error:'The offer, bounty or available stock changed. Refresh offers or reopen your collection.'}});
const uuid=id=>typeof id==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);
export const reservations=(q,owner)=>q('SELECT item,qty,until_time FROM sf_reserved WHERE supplier=?',owner);

export const heldUntil=`(SELECT h.until_time FROM sf_offers h
    WHERE h.bounty=b.id AND h.until_time>unixepoch() LIMIT 1)`;

// Recheck every exact allocation inside the write, including other bounties
// accepted after the plan was reviewed. sf_stock.available is the sale flag
// or sale quantity, which is never available to a bounty.
const available=(supplier,picks)=>`NOT EXISTS (
    SELECT 1 FROM json_each(${picks}) p
    LEFT JOIN sf_stock s ON s.owner=${supplier} AND s.item=json_extract(p.value,'$.item')
    WHERE s.item IS NULL
      OR json_extract(s.record,'$.condition') IS NOT json_extract(p.value,'$.condition')
      OR CASE s.kind WHEN 'lot' THEN
          json_extract(s.record,'$.key') IS NOT json_extract(p.value,'$.key')
        ELSE
          json_extract(s.record,'$.inventory') IS NOT json_extract(p.value,'$.inventory')
          OR json_extract(s.record,'$.fingerprint') IS NOT json_extract(p.value,'$.fingerprint')
          OR (SELECT SUM(value) FROM json_each(s.record,'$.have')) IS NOT json_extract(p.value,'$.units')
        END
      OR (CASE s.kind WHEN 'lot' THEN json_extract(s.record,'$.qty') ELSE 1 END)-s.available
        < json_extract(p.value,'$.qty') + COALESCE((SELECT SUM(r.qty) FROM sf_reserved r
            WHERE r.supplier=s.owner AND r.item=s.item),0)
)`;

async function submit(q,owner,origin,input,getCatalog) {
    const {id,bounty,revision,quantity,delivery,cents,picks}=input;
    if (!uuid(bounty) || input.confirm!==true || !Number.isSafeInteger(revision) || !Number.isSafeInteger(quantity) ||
        !Number.isSafeInteger(cents) || cents<1 || cents>999999999 || !['pickup','ship'].includes(delivery) ||
        !Array.isArray(picks)) return invalid();
    const [row]=await q(`SELECT b.preview,c.stock FROM sf_bounties b JOIN sf_accounts a ON a.id=b.requester
        JOIN sf_collections c ON c.owner=? AND c.revision=?
        WHERE b.id=? AND a.origin=? AND b.requester<>c.owner AND b.expires>unixepoch()`,owner,revision,bounty,origin);
    if (!row) return stale();
    const {source,details}=JSON.parse(row.preview);
    if (details.delivery!=='either' && details.delivery!==delivery) return invalid();
    const held=await reservations(q,owner);
    let json;
    try {
        const stock=checkCollection(JSON.parse(row.stock),getCatalog());
        const plan=matchStock(forPlanning(stock,held),source,details);
        json=JSON.stringify(offerPicks(source,plan,quantity));
    } catch { return stale(); }
    if (json!==JSON.stringify(picks)) return stale();
    if (Buffer.byteLength(json)>180000) return {status:413,body:{error:'This bundle is too large. Try a smaller request.'}};
    const added=await q(`INSERT OR IGNORE INTO sf_offers(id,bounty,supplier,cents,delivery,picks)
        SELECT ?,b.id,c.owner,?,?,? FROM sf_bounties b JOIN sf_collections c ON c.owner=? AND c.revision=?
        WHERE b.id=? AND b.preview=? AND b.requester<>c.owner AND b.expires>unixepoch()
          AND ${heldUntil} IS NULL AND ${available('c.owner','?')} RETURNING id`,
        id,cents,delivery,json,owner,revision,bounty,row.preview,json);
    if (added.length) return ok({id});
    const [prior]=await q(`SELECT id FROM sf_offers WHERE id=? AND supplier=? AND bounty=?
        AND cents=? AND delivery=? AND picks=? AND state='pending'`,id,owner,bounty,cents,delivery,json);
    return prior ? ok({id}) : stale();
}

// The requester sees actual part/condition totals, never the number of bins,
// bin labels, allocation IDs, unrelated stock or the other account's ID.
function visible({preview,picks,...row}) {
    const lines=new Map();
    for (const {item,qty,key,condition} of JSON.parse(picks)) {
        const group=row.sent?item:JSON.stringify([key,condition]);
        if (!lines.has(group)) lines.set(group,{...(row.sent?{item}:{}),...(key?{key}:{}),condition,qty:0});
        lines.get(group).qty+=qty;
    }
    return {...row,...JSON.parse(preview),lines:[...lines.values()]};
}

async function inbox(q,owner,origin,{before='',bounty='',folder='all'}) {
    if ((before && !uuid(before)) || (bounty && !uuid(bounty)) ||
        !['all','received','sent','reserved'].includes(folder)) return invalid();
    const rows=await q(`SELECT o.id,o.bounty,o.created,o.cents,o.delivery,o.picks,o.until_time,
            o.supplier=? AS sent,b.preview,b.expires,${heldUntil} AS held,
            CASE WHEN o.until_time<=unixepoch() THEN 'expired' ELSE o.state END AS state
        FROM sf_offers o JOIN sf_bounties b ON b.id=o.bounty
        JOIN sf_accounts a ON a.id=b.requester JOIN sf_accounts s ON s.id=o.supplier
        WHERE (b.requester=? OR o.supplier=?) AND a.origin=? AND s.origin=? AND b.expires>unixepoch()
          AND (?='' OR b.id=?) AND (?<>'sent' OR o.supplier=?) AND (?<>'received' OR b.requester=?)
          AND (?<>'reserved' OR o.until_time>unixepoch())
          AND (?='' OR (o.created,o.id)<(SELECT created,id FROM sf_offers WHERE id=?))
        ORDER BY o.created DESC,o.id DESC LIMIT 9`,
        owner,owner,owner,origin,origin,bounty,bounty,folder,owner,folder,owner,folder,before,before);
    return ok({rows:rows.slice(0,8).map(visible),more:rows.length>8,reserved:await reservations(q,owner)});
}

export async function offerAction(q,owner,origin,input,getCatalog) {
    const {action,id}=input;
    if (action==='offers') return inbox(q,owner,origin,input);
    if (!uuid(id)) return invalid();
    if (action==='sendOffer') return submit(q,owner,origin,input,getCatalog);
    const member=`id=? AND EXISTS (SELECT 1 FROM sf_bounties b JOIN sf_accounts a ON a.id=b.requester
        JOIN sf_accounts s ON s.id=sf_offers.supplier
        WHERE b.id=sf_offers.bounty AND b.expires>unixepoch() AND a.origin=? AND s.origin=?
          AND b.requester<>sf_offers.supplier`;
    const requester=member+' AND b.requester=?)';
    const args=[id,origin,origin,owner];
    let rows;
    if (action==='acceptOffer') {
        if (input.confirm!==true) return invalid();
        rows=await q(`UPDATE sf_offers SET state='accepted',until_time=MIN(unixepoch()+86400,
                (SELECT expires FROM sf_bounties WHERE id=sf_offers.bounty))
            WHERE ${requester} AND state='pending'
              AND NOT EXISTS (SELECT 1 FROM sf_offers h WHERE h.bounty=sf_offers.bounty AND h.until_time>unixepoch())
              AND ${available('sf_offers.supplier','sf_offers.picks')} RETURNING id,until_time`,...args);
        // A response lost in transit must never extend or renew the hold.
        if (!rows.length) rows=await q(`SELECT id,until_time FROM sf_offers
            WHERE ${requester} AND until_time>unixepoch()`,...args);
    } else if (action==='releaseOffer') {
        rows=await q(`UPDATE sf_offers SET state='released',until_time=NULL
            WHERE ${member} AND (b.requester=? OR sf_offers.supplier=?)) AND until_time>unixepoch() RETURNING id`,...args,owner);
    } else if (action==='withdrawOffer' || action==='declineOffer') {
        const withdraw=action==='withdrawOffer';
        rows=await q(`UPDATE sf_offers SET state=? WHERE ${withdraw?member+' AND sf_offers.supplier=?)':requester}
            AND state='pending' RETURNING id`,withdraw?'withdrawn':'declined',...args);
    } else return invalid();
    return rows.length ? ok(rows[0]) : stale();
}
