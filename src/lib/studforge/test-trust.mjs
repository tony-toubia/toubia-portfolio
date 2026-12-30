// Only the authenticated buyer can leave a single structured review after a
// delivery scan, or after a shipped order is refunded. Acceptance is optional.
const eligible=`t.paid IS NOT NULL AND (e.delivered_at IS NOT NULL OR
    (e.transit_at IS NOT NULL AND r.status='succeeded'))`;
const source=`FROM sf_test_orders t JOIN sf_accounts b ON b.id=t.buyer JOIN sf_accounts s ON s.id=t.seller
    JOIN sf_test_delivery e ON e.order_id=t.id LEFT JOIN sf_test_refunds r ON r.order_id=t.id`;
export async function rate(q,owner,origin,mode,{id,stars,detail,confirm}) {
    if (typeof id!=='string' || confirm!==true || !Number.isInteger(stars) || stars<1 || stars>5 ||
        !['matched','missing','wrong','damaged','condition','not_received'].includes(detail))
        return {status:400,body:{error:'Choose a rating and an order detail.'}};
    const rows=await q(`INSERT OR IGNORE INTO sf_test_ratings(order_id,stars,detail)
        SELECT t.id,?,? ${source} WHERE t.id=? AND t.buyer=? AND t.seller<>t.buyer
        AND b.origin=? AND s.origin=? AND t.mode=? AND ${eligible} RETURNING stars`,
        stars,detail,id,owner,origin,origin,mode);
    return rows.length?{status:200,body:{saved:true}}:
        {status:409,body:{error:'This order is unavailable for a new review.'}};
}

export async function ratingInfo(q,owner,origin,mode,id) {
    const [row]=await q(`SELECT t.buyer=? AS buyer,v.stars,v.detail ${source}
        LEFT JOIN sf_test_ratings v ON v.order_id=t.id WHERE t.id=? AND t.mode=? AND b.origin=? AND s.origin=?
        AND ? IN (t.buyer,t.seller) AND ${eligible}`,owner,id,mode,origin,origin,owner);
    if (row?.stars) return {stars:row.stars,detail:row.detail};
    if (row?.buyer) return {eligible:true};
}

// Summarize every rating, including negative reviews. Never expose an account,
// order ID, or an individual buyer's identity in the listing/offer feed.
export async function reputation(q,origin,mode,rows,offers=false) {
    if (!rows?.length || !['simulate','sandbox'].includes(mode)) return;
    const table=offers?'sf_offers':'sf_listings', seller=offers?'o.supplier':'o.seller';
    const data=await q(`WITH ratings AS (SELECT t.seller,v.stars,v.detail FROM sf_test_ratings v
        JOIN sf_test_orders t ON t.id=v.order_id JOIN sf_accounts b ON b.id=t.buyer
        JOIN sf_accounts s ON s.id=t.seller WHERE t.mode=? AND b.origin=? AND s.origin=?)
        SELECT o.id,v.stars,v.detail,count(v.stars) AS n,
        (EXISTS(SELECT 1 FROM sf_test_restricted WHERE seller=${seller} AND mode=?)
          OR ${offers?'o.id IN (SELECT id FROM sf_test_blocked_offer)':`EXISTS(SELECT 1 FROM sf_test_hidden WHERE kind='listing' AND ref=o.id)
            OR o.seller IN (SELECT owner FROM sf_test_paused)`}) AS restricted
        FROM ${table} o LEFT JOIN ratings v ON v.seller=${seller}
        WHERE o.id IN (SELECT value FROM json_each(?)) GROUP BY o.id,v.stars,v.detail`,
        mode,origin,origin,mode,JSON.stringify(rows.map(r=>r.id)));
    for (const row of rows) {
        const scores=data.filter(d=>d.id===row.id);
        row.trust={restricted:!!scores[0]?.restricted,reviews:scores.filter(d=>d.n).map(({stars,detail,n})=>({stars,detail,n}))};
    }
}
