import { heldUntil } from './offers.mjs';

// The signed-out marketplace. A post appears here only when its owner chose
// "Show on the public board". Guests never see a member, a photo, a note or
// any other free text, and nothing on this path can write.
const uuid = id => typeof id==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);
const open = "json_extract(%.preview,'$.details.audience')='public'";
const pageSize = 24, lineLimit = 60;

function describe(source,catalog) {
    const item = key => {
        const {name,part,shade,hex} = catalog.item(key);
        return {name,part,shade,hex:/^#?[\da-f]{6}$/i.test(hex||'') ? '#'+hex.replace('#','') : null};
    };
    const {ref,cover,title,version,units,owned,condition,lines} = source;
    return {
        kind:ref.kind, title, units, owned, condition, version,
        set:cover.includes(':') ? null : cover,
        item:cover.includes(':') ? item(cover) : null,
        lines:lines?.slice(0,lineLimit).map(({key,qty,condition:state})=>({...item(key),qty,condition:state})),
        moreLines:Math.max(0,(lines?.length || 0)-lineLimit),
    };
}

function listing({id,preview,created,expires,held},catalog) {
    const {source,details} = JSON.parse(preview);
    return {id,created,expires,status:held?'reserved':'open',source:describe(source,catalog),
        cents:details.cents,quantity:details.quantity,
        box:details.box,manual:details.manual,stickers:details.stickers};
}
function bounty({id,preview,created,expires,held,pending},catalog) {
    const {source,details} = JSON.parse(preview);
    return {id,created,expires,status:held?'reserved':pending?'offer':'open',source:describe(source,catalog),
        cents:details.cents,quantity:details.quantity,condition:details.condition,
        substitutes:details.substitutes,minimum:details.minimum,deadline:details.deadline || null};
}

const listingQuery = pilot => `SELECT l.id,l.preview,l.created,l.expires,
    CASE WHEN l.hold_until>unixepoch() THEN 1 ELSE 0 END AS held
    FROM sf_listings l JOIN sf_accounts a ON a.id=l.seller
    WHERE a.origin=? AND l.withdrawn IS NULL AND l.expires>unixepoch() AND ${open.replace('%','l')}
    ${pilot?`AND NOT EXISTS(SELECT 1 FROM sf_test_hidden WHERE kind='listing' AND ref=l.id)
      AND NOT EXISTS(SELECT 1 FROM sf_test_paused WHERE owner=l.seller)`:''}`;
const bountyQuery = pilot => `SELECT b.id,b.preview,b.created,b.expires,${heldUntil} IS NOT NULL AS held,
    EXISTS(SELECT 1 FROM sf_offers o WHERE o.bounty=b.id AND o.state='pending') AS pending
    FROM sf_bounties b JOIN sf_accounts a ON a.id=b.requester
    WHERE a.origin=? AND b.expires>unixepoch() AND ${open.replace('%','b')}
    ${pilot?`AND NOT EXISTS(SELECT 1 FROM sf_test_hidden WHERE kind='bounty' AND ref=b.id)
      AND NOT EXISTS(SELECT 1 FROM sf_test_paused WHERE owner=b.requester)`:''}`;

export async function publicBoard(q,origin,catalog,pilot=false) {
    const [listings,bounties] = await Promise.all([
        q(listingQuery(pilot)+` ORDER BY l.created DESC,l.id DESC LIMIT ${pageSize}`,origin),
        q(bountyQuery(pilot)+` ORDER BY b.created DESC,b.id DESC LIMIT ${pageSize}`,origin),
    ]);
    return {listings:listings.map(row=>listing(row,catalog)),bounties:bounties.map(row=>bounty(row,catalog))};
}

export async function publicPost(q,origin,kind,id,catalog,pilot=false) {
    if (!uuid(id)) return null;
    const sale = kind==='listing';
    const [row] = await q((sale ? listingQuery(pilot)+' AND l.id=?' : bountyQuery(pilot)+' AND b.id=?'),origin,id);
    return row ? (sale ? listing : bounty)(row,catalog) : null;
}
