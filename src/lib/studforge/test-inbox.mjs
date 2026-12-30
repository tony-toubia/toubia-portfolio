import { returnScan } from './test-returns.mjs';
import { paymentEvent } from './test-reconciliation.mjs';
import { applyScan } from './test-shipping.mjs';

// The public receiver has no payment key. Drain small batches only on an
// authenticated order read. Lease each item before any provider request.
export async function drainTestInbox(q,origin,owner,services,confirm) {
    if (services.mode!=='sandbox') return;
    const pending=await q(`UPDATE sf_test_inbox SET retry=unixepoch()+90,attempts=attempts+1
        WHERE id IN (SELECT i.id FROM sf_test_inbox i JOIN sf_test_orders t ON t.id=i.order_id
          JOIN sf_accounts b ON b.id=t.buyer JOIN sf_accounts s ON s.id=t.seller
          WHERE t.mode='sandbox' AND b.origin=? AND s.origin=? AND (t.buyer=? OR t.seller=?)
          AND i.handled IS NULL AND i.retry<=unixepoch() AND i.received>=unixepoch()-604800
          ORDER BY i.received,i.rowid LIMIT 4)
        RETURNING id,order_id,payload`,origin,origin,owner,owner);
    for (const item of pending) {
        try {
            const event=JSON.parse(item.payload);
            if (event.type==='return_tracking') await returnScan(q,origin,item.order_id,event.scan);
            else if (event.type==='tracking') await applyScan(q,origin,item.order_id,event.scan);
            else if (event.data?.object?.metadata?.order===item.order_id && event.id===item.id) {
                if (event.type.startsWith('checkout.')) {
                    if (!await confirm(q,origin,event)) continue;
                } else await paymentEvent(q,origin,services,event,!!event.account);
            }
            await q("UPDATE sf_test_inbox SET handled=unixepoch(),payload='{}' WHERE id=?",item.id);
        } catch {
            // Let the lease expire. A temporary provider error must not block
            // the order page or cause a second payment attempt.
        }
    }
}
