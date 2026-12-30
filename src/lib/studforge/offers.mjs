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
        !Number.isSafeInteger(cents) || cents<1 || cents>999999999 || delivery!=='ship' ||
        !Array.isArray(picks)) return invalid();
    const [row]=await q(`SELECT b.preview,c.stock FROM sf_bounties b JOIN sf_accounts a ON a.id=b.requester
        JOIN sf_collections c ON c.owner=? AND c.revision=?
        WHERE b.id=? AND a.origin=? AND b.requester<>c.owner AND b.expires>unixepoch()`,owner,revision,bounty,origin);
    if (!row) return stale();
    const {source,details}=JSON.parse(row.preview);
    if (details.priceBasis!=='items' || details.delivery!==delivery) return stale();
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
    const history=JSON.parse(row.history).sort((a,b)=>a.round-b.round);
    return {...row,history,round:history.length,respond:!!row.sent===!!(history.length%2),
        ...JSON.parse(preview),lines:[...lines.values()]};
}

// Each counter changes whose turn it is to respond. Old clients implicitly
// target round zero and cannot accidentally accept new terms.
const roundOf=o=>`(SELECT COUNT(*) FROM sf_counters c WHERE c.offer=${o}.id)`;
async function counter(q,owner,origin,{id,round,cents,delivery,confirm}) {
    if (confirm!==true || !Number.isSafeInteger(round) || round<0 || round>=12 ||
        !Number.isSafeInteger(cents) || cents<1 || cents>999999999 || delivery!=='ship') return invalid();
    const rows=await q(`INSERT INTO sf_counters(offer,round,previous_cents,previous_delivery,cents,delivery)
        SELECT o.id,?,o.cents,o.delivery,?,? FROM sf_offers o JOIN sf_bounties b ON b.id=o.bounty
        JOIN sf_accounts a ON a.id=b.requester JOIN sf_accounts s ON s.id=o.supplier
        WHERE o.id=? AND o.state='pending' AND b.expires>unixepoch() AND a.origin=? AND s.origin=?
          AND b.requester<>o.supplier AND ${round%2?'o.supplier':'b.requester'}=?
          AND ${roundOf('o')}=CAST(? AS INTEGER) AND ${heldUntil} IS NULL
          AND json_extract(b.preview,'$.details.delivery')=? AND json_extract(b.preview,'$.details.priceBasis')='items'
          AND (o.cents<>? OR o.delivery<>?) RETURNING round`,round+1,cents,delivery,id,origin,origin,owner,round,delivery,cents,delivery);
    return rows.length?ok({id,round:round+1}):stale();
}

async function fulfill(q,owner,origin,{action,id,confirm,carrier='',tracking=''}) {
    if (confirm!==true) return invalid();
    const pack=action==='packOffer', receive=action==='receiveOffer';
    const scope=`offer=? AND EXISTS (SELECT 1 FROM sf_offers o JOIN sf_bounties b ON b.id=o.bounty
        JOIN sf_accounts a ON a.id=b.requester JOIN sf_accounts s ON s.id=o.supplier
        WHERE o.id=sf_fulfillment.offer AND o.state='accepted' AND b.requester<>o.supplier
          AND (${receive?'1':"json_extract(b.preview,'$.details.priceBasis') IS NULL AND o.delivery='ship'"})
          AND a.origin=? AND s.origin=? AND ${receive?'b.requester':'o.supplier'}=?`;
    const args=[id,origin,origin,owner];
    let rows;
    if (pack) {
        rows=await q(`UPDATE sf_fulfillment SET packed=unixepoch()
            WHERE ${scope} AND o.until_time>unixepoch()) AND packed IS NULL RETURNING packed`,...args);
    } else if (receive) {
        rows=await q(`UPDATE sf_fulfillment SET received=unixepoch()
            WHERE ${scope}) AND dispatched>unixepoch()-7776000 AND received IS NULL RETURNING received`,...args);
    } else {
        if (!['','USPS','UPS','FedEx','DHL','Other'].includes(carrier) || typeof tracking!=='string' ||
            (!!carrier!==!!tracking) || (tracking && !/^[a-zA-Z0-9-]{5,48}$/.test(tracking))) return invalid();
        try {
            rows=await q(`UPDATE sf_fulfillment SET dispatched=unixepoch(),carrier=NULLIF(?,''),tracking=NULLIF(?,'')
                WHERE ${scope} AND o.until_time>unixepoch() AND (o.delivery='ship' OR ?=''))
                  AND packed IS NOT NULL AND dispatched IS NULL RETURNING dispatched`,carrier,tracking,...args,carrier);
        } catch (e) {
            if (e.message==='locked') return {status:423,body:{error:'Withdraw the listing on this lot before handing it off.'}};
            if (e.message==='reserved') return stale();
            throw e;
        }
    }
    return rows.length?ok({id,...rows[0]}):stale();
}

async function inbox(q,owner,origin,{before='',bounty='',folder='all'}) {
    if ((before && !uuid(before)) || (bounty && !uuid(bounty)) ||
        !['all','received','sent','reserved','fulfillment','reply'].includes(folder)) return invalid();
    const rows=await q(`SELECT o.id,o.bounty,o.created,o.cents,o.delivery,o.picks,o.until_time,
            o.supplier=? AS sent,b.preview,b.expires,${heldUntil} AS held,
            f.accepted,f.packed,f.dispatched,f.received,f.carrier,f.tracking,
            (SELECT json_group_array(json_object('round',c.round,'cents',c.previous_cents,
                'delivery',c.previous_delivery,'changed',c.created)) FROM sf_counters c WHERE c.offer=o.id) AS history,
            CASE WHEN f.received IS NOT NULL THEN 'completed' WHEN f.dispatched IS NOT NULL THEN 'dispatched'
                 WHEN o.until_time<=unixepoch() THEN 'expired' ELSE o.state END AS state
        FROM sf_offers o JOIN sf_bounties b ON b.id=o.bounty
        JOIN sf_accounts a ON a.id=b.requester JOIN sf_accounts s ON s.id=o.supplier
        LEFT JOIN sf_fulfillment f ON f.offer=o.id
        WHERE (b.requester=? OR o.supplier=?) AND a.origin=? AND s.origin=?
          AND (b.expires>unixepoch() OR o.until_time>unixepoch() OR COALESCE(f.received,f.dispatched)>unixepoch()-7776000)
          AND (?='' OR b.id=?) AND (?<>'sent' OR o.supplier=?) AND (?<>'received' OR b.requester=?)
          AND (?<>'reserved' OR o.until_time>unixepoch())
          AND (?<>'fulfillment' OR o.until_time>unixepoch() OR f.dispatched IS NOT NULL)
          AND (?<>'reply' OR (o.state='pending' AND ${heldUntil} IS NULL AND
            CASE WHEN ${roundOf('o')}%2=1 THEN o.supplier ELSE b.requester END=?))
          AND (?='' OR (o.created,o.id)<(SELECT created,id FROM sf_offers WHERE id=?))
        ORDER BY o.created DESC,o.id DESC LIMIT 9`,
        owner,owner,owner,origin,origin,bounty,bounty,folder,owner,folder,owner,folder,folder,folder,owner,before,before);
    return ok({rows:rows.slice(0,8).map(visible),more:rows.length>8,reserved:await reservations(q,owner)});
}

export async function offerAction(q,owner,origin,input,getCatalog) {
    const {action,id,round=0}=input;
    if (action==='offers') return inbox(q,owner,origin,input);
    if (!uuid(id)) return invalid();
    if (action==='sendOffer') return submit(q,owner,origin,input,getCatalog);
    if (action==='counterOffer') return counter(q,owner,origin,input);
    if (['packOffer','dispatchOffer','receiveOffer'].includes(action)) return fulfill(q,owner,origin,input);
    if (!Number.isSafeInteger(round)||round<0||round>12) return invalid();
    const member=`id=? AND ${roundOf('sf_offers')}=CAST(? AS INTEGER) AND EXISTS (
        SELECT 1 FROM sf_bounties b JOIN sf_accounts a ON a.id=b.requester JOIN sf_accounts s ON s.id=sf_offers.supplier
        WHERE b.id=sf_offers.bounty AND a.origin=? AND s.origin=? AND b.requester<>sf_offers.supplier
          ${action==='acceptOffer'?"AND json_extract(b.preview,'$.details.priceBasis')='items' AND sf_offers.delivery='ship'":''}`;
    const party=responding=>member+` AND b.expires>unixepoch() AND ${
        !!(round%2)===responding?'sf_offers.supplier':'b.requester'}=?)`;
    const args=[id,round,origin,origin,owner];
    let rows;
    if (action==='acceptOffer') {
        if (input.confirm!==true) return invalid();
        rows=await q(`UPDATE sf_offers SET state='accepted',until_time=MIN(unixepoch()+86400,
                (SELECT expires FROM sf_bounties WHERE id=sf_offers.bounty))
            WHERE ${party(true)} AND state='pending'
              AND NOT EXISTS (SELECT 1 FROM sf_offers h WHERE h.bounty=sf_offers.bounty AND h.until_time>unixepoch())
              AND ${available('sf_offers.supplier','sf_offers.picks')} RETURNING id,until_time`,...args);
        // A response lost in transit must never extend or renew the hold.
        if (!rows.length) rows=await q(`SELECT id,until_time FROM sf_offers
            WHERE ${party(true)} AND until_time>unixepoch()`,...args);
    } else if (action==='releaseOffer') {
        rows=await q(`UPDATE sf_offers SET state='released',until_time=NULL
            WHERE ${member} AND (b.requester=? OR sf_offers.supplier=?)) AND until_time>unixepoch()
            AND NOT EXISTS (SELECT 1 FROM sf_fulfillment f WHERE f.offer=sf_offers.id AND f.dispatched IS NOT NULL)
            RETURNING id`,...args,owner);
    } else if (action==='withdrawOffer' || action==='declineOffer') {
        const withdraw=action==='withdrawOffer';
        rows=await q(`UPDATE sf_offers SET state=? WHERE ${party(!withdraw)}
            AND state='pending' RETURNING id`,withdraw?'withdrawn':'declined',...args);
    } else return invalid();
    return rows.length ? ok(rows[0]) : stale();
}
