import sharp from 'sharp';

const scope=`FROM sf_test_orders t JOIN sf_test_cases c ON c.order_id=t.id
    JOIN sf_accounts b ON b.id=t.buyer JOIN sf_accounts s ON s.id=t.seller
    WHERE t.id=? AND t.mode=? AND b.origin=? AND s.origin=? AND t.state='label'
      AND c.decision IS NULL AND NOT EXISTS (SELECT 1 FROM sf_test_refunds WHERE order_id=t.id)`;
const unavailable=()=>({status:409,body:{error:'This case is closed or unavailable.'}});

async function sanitize(photo) {
    if (typeof photo!=='string' || photo.length>700000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo))
        throw Error();
    const source=sharp(Buffer.from(photo.split(',')[1],'base64'),{limitInputPixels:2000000});
    if ((await source.metadata()).format!=='jpeg') throw Error();
    for (const size of [720,480,320]) {
        const jpeg=await source.clone().rotate().resize(size,size,{fit:'inside',withoutEnlargement:true})
            .jpeg({quality:76}).toBuffer();
        if (jpeg.length<89000) return 'data:image/jpeg;base64,'+jpeg.toString('base64');
    }
    throw Error();
}

export async function casePhotos(q,owner,origin,input,mode) {
    const {action,id}=input;
    if (!['simulate','sandbox'].includes(mode) || typeof id!=='string') return unavailable();
    const args=[id,mode,origin,origin];
    const participant=scope+' AND ? IN (t.buyer,t.seller)';
    if (action!=='testEvidence') {
        if (input.confirm!==true || !(await q('SELECT t.id '+participant,...args,owner)).length) return unavailable();
        if (action==='testPhoto') {
            let photo;
            try { photo=await sanitize(input.photo); }
            catch {return {status:400,body:{error:'Choose a smaller test item photo.'}};}
            await q(`INSERT OR REPLACE INTO sf_test_evidence(order_id,owner,photo,expires)
                SELECT t.id,?,?,unixepoch()+604800 ${participant}`,owner,photo,...args,owner);
        } else if (action==='testRemovePhoto') {
            await q(`DELETE FROM sf_test_evidence WHERE owner=? AND order_id IN (SELECT t.id ${participant})`,owner,...args,owner);
        } else return unavailable();
    }
    // Check access in the same statement that fetches the image. A reviewer
    // who is also a participant only ever sees their own submission.
    const rows=await q(`SELECT ? IN (t.buyer,t.seller) AS member,
        CASE WHEN p.owner=t.seller THEN 'Seller' ELSE 'Buyer' END AS role,p.photo,p.expires
        FROM sf_test_orders t JOIN sf_test_cases c ON c.order_id=t.id
        LEFT JOIN sf_test_evidence p ON p.order_id=t.id AND p.expires>unixepoch()
          AND (p.owner=? OR ? NOT IN (t.buyer,t.seller))
        WHERE t.id IN (SELECT t.id ${scope} AND (? IN (t.buyer,t.seller) OR
          (c.escalated IS NOT NULL AND EXISTS (SELECT 1 FROM sf_test_reviewers r
           JOIN sf_accounts a ON a.id=r.owner WHERE r.owner=? AND a.origin=?))))`,
        owner,owner,owner,...args,owner,owner,origin);
    if (!rows.length) return unavailable();
    return {status:200,body:{member:!!rows[0].member,photos:rows.filter(r=>r.photo).map(({role,photo,expires})=>({role,photo,expires}))}};
}
