import { routeFor, details, preference, merchandiseReturn } from './test-returns.mjs';
import { testStock } from './test-stock.mjs';
import { rate } from './test-trust.mjs';
import { support } from './test-support.mjs';
import { statement } from './test-statement.mjs';
import { salesStatement } from './test-sales.mjs';
import { drainTestInbox } from './test-inbox.mjs';
import { checkCarrier } from './test-shipping.mjs';
import { casePhotos } from './test-evidence.mjs';
import { cancelUnpaid, requestRefund } from './test-refunds.mjs';
import { desk, deskAction, escalate } from './test-resolution.mjs';
import { recordDelivery } from './test-delivery.mjs';
import { randomUUID } from 'node:crypto';
import { fees, parcels } from '../../../public/studforge/js/checkout-core.mjs';

const ok=body=>({status:200,body});
const error=(status,message)=>({status,body:{error:message}});
const stale=()=>error(409,'This reservation or quote changed. Refresh test orders.');
const invalid=()=>error(400,'Check the parcel and review the current US test terms.');
const active=`EXISTS (SELECT 1 FROM sf_test_holds h WHERE h.kind=sf_test_orders.kind AND h.ref=sf_test_orders.ref
    AND h.buyer=sf_test_orders.buyer AND h.seller=sf_test_orders.seller AND h.deadline=sf_test_orders.deadline
    AND h.cents=json_extract(sf_test_orders.quote,'$.items'))`;
const scope=`JOIN sf_accounts a ON a.id=h.buyer JOIN sf_accounts s ON s.id=h.seller
    LEFT JOIN sf_test_orders t ON t.kind=h.kind AND t.ref=h.ref AND t.deadline=h.deadline
        AND t.buyer=h.buyer AND t.seller=h.seller AND t.state NOT IN ('closed','void')
    LEFT JOIN sf_test_returns rt ON rt.order_id=t.id
    LEFT JOIN sf_test_shipping sh ON sh.order_id=t.id
    LEFT JOIN sf_test_cases c ON c.order_id=t.id
    LEFT JOIN sf_test_refunds r ON r.order_id=t.id
    LEFT JOIN sf_test_delivery e ON e.order_id=t.id
    LEFT JOIN sf_test_disbursements d ON d.order_id=t.id
    WHERE a.origin=? AND s.origin=? AND (h.buyer=? OR h.seller=?)`;

async function find(q,owner,origin,kind,ref) {
    const picks=ref?"(SELECT picks FROM sf_offers WHERE h.kind='offer' AND id=h.ref AND supplier=h.seller) AS picks,":'';
    return q(`SELECT h.*,${picks}t.id,t.mode,t.quote,t.state,t.session,t.label,t.paid,e.transit_at,e.delivered_at,e.issue_at,
        rt.stage AS return_stage,rt.label AS return_label,rt.quote AS return_quote,rt.started AS return_started,
        rt.scanned AS return_scanned,sh.status AS carrier,e.issue_reason,e.accepted_at,c.escalated,c.decision,r.status AS refund_status,r.postage,d.status AS payout_status,d.amount AS payout_amount FROM sf_test_holds h ${scope}
        ${ref?'AND h.kind=? AND h.ref=?':''} ORDER BY h.deadline LIMIT 100`,origin,origin,owner,owner,...(ref?[kind,ref]:[]));
}
// The bounty preview describes demand. Show the accepted allocation, grouped
// across private bins. For partial sets the listed omissions are intentional.
function inspection(row,source) {
    if (row.kind==='offer') {
        const groups=new Map();
        for (const {key,condition,qty,units} of JSON.parse(row.picks)) {
            if (!key) return {kind:'kit',condition,units,owned:units,lines:[]};
            const id=JSON.stringify([key,condition]);
            if (!groups.has(id)) groups.set(id,{key,condition,qty:0});
            groups.get(id).qty+=qty;
        }
        const lines=[...groups.values()];
        return {kind:'parts',lines,units:lines.reduce((n,p)=>n+p.qty,0)};
    }
    const {condition,units,owned,lines}=source;
    if (source.ref.kind==='copy') return {kind:'kit',condition,units,owned,lines};
    return {kind:'parts',units,lines:[{key:source.cover,condition,qty:units}]};
}
function present(row,owner,mode) {
    const {kind,ref,deadline,cents,id,state}=row;
    const seller=row.seller===owner;
    const {source}=JSON.parse(row.preview);
    const {title,cover}=source;
    const result={kind,ref,deadline,cents,id,state:state||'reserved',seller,title,cover};
    if (id && row.mode!==mode) return {...result,state:'paused'};
    if (state==='estimate' && !seller) return {...result,state:'reserved',id:null};
    if (row.quote) {
        const {places,rate,recipient,monthly,payout,processing,proceeds,commission,singleSale,...publicQuote}=JSON.parse(row.quote);
        result.quote=seller?{...publicQuote,monthly,payout,processing,proceeds,commission,singleSale}:publicQuote;
        if (!seller || state!=='paid') delete result.quote.requoted;
    }
    if (row.return_stage && !row.decision) result.return_stage=row.return_stage;
    if (row.payout_status && row.payout_status!=='paid') result.releaseBlocked=true;
    if (mode==='sandbox' && row.payout_status==='paid') result.canClose=true;
    if (seller && mode==='sandbox' && row.payout_status) {
        result.disbursement={status:row.payout_status,amount:row.payout_amount};
    }
    if (row.refund_status) {
        result.refund={status:row.refund_status,postage:row.postage};
        result.releaseBlocked=true;
        return result;
    }
    if (row.label) {
        if (Object.hasOwn(row,'picks')) result.inspection=inspection(row,source);
        if (row.transit_at && !row.accepted_at && row.decision!=='release') result.releaseBlocked=true;
        if (row.escalated) result.escalated=row.escalated;
        if (row.decision) result.decision=row.decision;
        result.delivery={transit:row.transit_at,delivered:row.delivered_at,accepted:row.accepted_at,
            issue:row.issue_at,reason:row.issue_reason};
        if (!row.delivered_at && ['failure','returned'].includes(row.carrier)) result.delivery.exception=row.carrier;
        const label=JSON.parse(row.label);
        result.label=seller?{pdf:label.pdf,qr:label.qr,tracking:label.tracking}:{tracking:label.tracking};
    }
    return result;
}

async function snapshotReceipt(q,row) {
    const {source}=JSON.parse(row.preview);
    const items=inspection(row,source);
    await q(`INSERT OR IGNORE INTO sf_test_receipts(order_id,title,contents,units)
        SELECT id,?,?,CAST(? AS INTEGER) FROM sf_test_orders WHERE id=? AND state NOT IN ('closed','void')`,
        source.title,JSON.stringify(items),items.owned??items.units,row.id);
}
async function releaseUnquoted(q,row) {
    const guard=`NOT EXISTS (SELECT 1 FROM sf_test_orders WHERE kind=? AND ref=? AND buyer=? AND seller=?
        AND deadline=CAST(? AS INTEGER) AND state NOT IN ('closed','void'))`;
    const params=[row.kind,row.ref,row.buyer,row.seller,row.deadline];
    const released=row.kind==='listing'
        ?await q(`UPDATE sf_listings SET buyer=NULL,hold_until=NULL WHERE id=? AND buyer=? AND hold_until=?
            AND ${guard} RETURNING id`,row.ref,row.buyer,row.deadline,...params)
        :await q(`UPDATE sf_offers SET state='released',until_time=NULL WHERE id=? AND state='accepted'
            AND until_time=? AND ${guard} RETURNING id`,row.ref,row.deadline,...params);
    return released.length?ok({closed:true}):stale();
}
async function createQuote(q,row,input,services) {
    const {parcel,qr}=input;
    if (row.id || typeof parcel!=='string' || !Object.hasOwn(parcels,parcel) || typeof qr!=='boolean' ||
        input.packed!==true || input.unrestricted!==true || input.country!=='US') return invalid();
    const now=Math.floor(Date.now()/1000);
    const expires=Math.min(row.deadline,now+2400);
    if (expires-now<(services.mode==='sandbox'?1900:30)) return error(409,'Too little time remains. Release this hold and reserve again.');
    let recipient='simulated';
    if (services.mode==='sandbox') {
        const [account]=await q('SELECT account FROM sf_test_sellers WHERE seller=?',row.seller);
        if (!account || !await services.ready(account.account)) return error(409,'Finish Stripe test seller setup before quoting.');
        recipient=account.account;
    }
    const places=await routeFor(q,row,services.mode);
    const rate=await services.rate(parcels[parcel],qr,places);
    const costs=fees(row.kind,row.cents,rate.shipping);
    if (costs.singleSale<1 || costs.total>99999999)
        return error(400,'Outside the test price range. Bundle small sales to cover fees or split large orders.');
    const quote={...costs,places,route:rate.route||'sample',recipient,parcel,qr,rate:rate.id,service:rate.service,expires};
    const result=await q(`INSERT OR IGNORE INTO sf_test_orders(id,kind,ref,buyer,seller,mode,deadline,state,quote)
        SELECT ?,kind,ref,buyer,seller,?,deadline,'estimate',? FROM sf_test_holds
        WHERE kind=? AND ref=? AND buyer=? AND seller=? AND deadline=CAST(? AS INTEGER) AND cents=CAST(? AS INTEGER)
        AND COALESCE((SELECT place FROM sf_test_routes WHERE owner=? AND mode=?),'default')=?
        AND COALESCE((SELECT place FROM sf_test_routes WHERE owner=? AND mode=?),'default')=?
        RETURNING id`,randomUUID(),services.mode,JSON.stringify(quote),row.kind,row.ref,row.buyer,row.seller,row.deadline,row.cents,
        row.seller,services.mode,places.sender,row.buyer,services.mode,places.buyer);
    if (!result.length) return stale();
    await snapshotReceipt(q,{...row,id:result[0].id});
    return null;
}

// Called after verified Stripe delivery or retrieval, or in isolated simulation mode.
async function settle(q,id,mode,session) {
    const result=await q(`UPDATE sf_test_orders SET state='paid',paid=unixepoch(),deadline=unixepoch()+604800
        WHERE id=? AND mode=? AND session=? AND state='open'
        AND json_extract(quote,'$.expires')>unixepoch() AND ${active} RETURNING id`,id,mode,session);
    return result.length>0;
}

export async function confirmTestEvent(q,origin,event) {
    if (event?.livemode!==false || !['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)) return false;
    return confirmSession(q,origin,event.data?.object);
}

async function confirmSession(q,origin,s) {
    if (s?.livemode!==false || s.mode!=='payment' || s.payment_status!=='paid' || s.currency!=='usd' ||
        !s.id?.startsWith('cs_test_') || !s.client_reference_id || s.metadata?.order!==s.client_reference_id) return false;
    const [row]=await q(`SELECT t.id,t.quote,t.paid FROM sf_test_orders t JOIN sf_accounts a ON a.id=t.buyer
        JOIN sf_accounts b ON b.id=t.seller WHERE t.id=? AND t.session=? AND t.mode='sandbox' AND a.origin=? AND b.origin=?`,
        s.client_reference_id,s.id,origin,origin);
    if (!row) return false;
    const quote=JSON.parse(row.quote);
    if (quote.total!==s.amount_total || quote.recipient!==s.metadata.recipient) return false;
    return !!row.paid || await settle(q,row.id,'sandbox',s.id);
}

async function pay(q,row,services) {
    const quote=JSON.parse(row.quote);
    if (quote.expires<=Date.now()/1000) return stale();
    const simulation=services.mode==='simulate';
    if (!simulation && !await services.ready(quote.recipient)) return error(409,'Seller setup needs review.');
    if (!simulation && !row.session && quote.expires<Date.now()/1000+1830)
        return error(409,'Ask the seller to refresh the quote before opening Stripe.');
    const session=simulation?{id:'sample-'+row.id}:await services.checkout(row.id,quote);
    const result=await q(`UPDATE sf_test_orders SET state='open',session=? WHERE id=? AND
        (state='quoted' OR (state='open' AND session=?)) AND ${active} RETURNING id`,session.id,row.id,session.id);
    if (!result.length) return stale();
    if (simulation) return await settle(q,row.id,services.mode,session.id)?null:stale();
    return ok({url:session.url});
}

async function issue(q,row,services) {
    // Claim first. A timeout may mean a successful transaction. Never auto-retry.
    const claimed=await q(`UPDATE sf_test_orders SET state='issuing' WHERE id=? AND state='paid' AND ${active} RETURNING id`,row.id);
    if (!claimed.length) return stale();
    let label;
    try { label=await services.label(row.id,JSON.parse(row.quote)); }
    catch {
        await q("UPDATE sf_test_orders SET state='review' WHERE id=? AND state='issuing'",row.id);
        return error(409,'Label status is uncertain. Refresh the order to check the original Shippo transaction.');
    }
    await q(`UPDATE sf_test_orders SET state='label',label=? WHERE id=? AND state='issuing'`,JSON.stringify(label),row.id);
    return null;
}

// Raw provider errors can contain credentials, signed URLs or personal details.
function setupError(stage,err) {
    const name={account:'seller creation',ready:'seller verification',onboard:'onboarding link'}[stage];
    const status=Number.isInteger(err?.statusCode)?err.statusCode:'unknown';
    const codes=['invalid_fields','permission_denied','account_invalid','account_invalid_configuration','resource_missing',
        'idempotency_error','configs_must_match_to_use_account_links','invalid_request','account_link_invalid'];
    const code=codes.includes(err?.code)?err.code:'unavailable';
    const details=JSON.stringify({message:err?.message,fields:err?.raw?.invalid_fields,errors:err?.raw?.errors,
        field:err?.param,detail:err?.raw?.detail});
    const names=['display_name','contact_email','country','identity','dashboard','fees_collector','losses_collector',
        'defaults','configuration','merchant','recipient','stripe_balance','stripe_transfers','capabilities','requested',
        'idempotency','onboarding','account_link','testmode','field_required','unsupported','invalid_value','unsupported_field_for_configs'];
    const fields=names.filter(key=>details.toLowerCase().includes(key));
    const field=fields.length?' · '+fields.join(', '):'';
    const hint=status===403?'Check Connect permissions on the sandbox key.':
        /signed up for connect|activate connect|connect platform|platform profile|enable.{0,60}connect|connect.{0,100}enable/i.test(details)?
            'Check Connect setup in the Stripe sandbox.':'Check the sandbox request log.';
    return error(503,`Stripe test ${name} failed (${status} · ${code}${field}). ${hint}`);
}

export async function testCheckout(q,owner,origin,input,services) {
    if (!['simulate','sandbox'].includes(services?.mode)) return error(403,'Test checkout is disabled here.');
    const {action,kind,ref,id}=input;
    const {mode}=services;
    if (action.startsWith('testStock') && action!=='testStockOpt') return testStock(q,owner,origin,mode,input);
    if (action==='testOpsRecover' && mode==='sandbox' && services.reverseTransfer) return services.reverseTransfer(q,owner,origin,input);
    if (action==='testOpsRate') return rate(q,owner,origin,mode,input);
    if (action==='testOpsMonth') return statement(q,owner,origin,services,input);
    if (action.startsWith('testOps')) return support(q,owner,origin,mode,input);
    if (action==='testSales') return salesStatement(q,owner,origin,mode,input.month);
    if (['testOrders','testOrder'].includes(action))
        await drainTestInbox(q,origin,owner,services,confirmTestEvent);
    if (['testEvidence','testPhoto','testRemovePhoto'].includes(action))
        return casePhotos(q,owner,origin,input,mode);
    if (action==='testOrders') {
        const rows=await find(q,owner,origin);
        return ok({mode,rows:rows.map(r=>present(r,owner,mode)),...await desk(q,owner,origin,mode)});
    }
    if (['testFees','testRead','testRuleRefund','testRuleRelease','testReconcile','testReceipt','testResume'].includes(action))
        return deskAction(q,owner,origin,input,services);
    if (typeof ref!=='string' || !['listing','offer'].includes(kind)) return invalid();
    const read=async()=> (await find(q,owner,origin,kind,ref))[0];
    let row=await read();
    if (!row) return stale();
    const seller=owner===row.seller;
    const show=async item=>ok({mode,order:await details(q,item,seller,mode,present(item,owner,mode))});
    // Vercel authentication protects every preview route, including webhooks.
    // Read only the stored session after checking membership. The return URL
    // never accepts an amount, a session identifier, or a claim of payment.
    if (row.state==='open' && row.mode==='sandbox' && mode==='sandbox' &&
        (action==='testOrder' || action==='testPay')) {
        try {
            const session=await services.retrieve(row.session);
            if (session.id!==row.session || session.client_reference_id!==row.id || session.livemode!==false) return stale();
            if (session.payment_status==='paid') {
                if (!await confirmSession(q,origin,session)) return stale();
                row=await read();
                if (!row) return stale();
                return show(row);
            }
            if (action==='testPay' && session.status!=='open')
                return error(409,'Payment is still unconfirmed. Refresh the order before trying again.');
        } catch {
            return error(503,'Stripe could not confirm the test payment. Refresh to check again.');
        }
    }
    if (['testQuote','testPay','testApprove'].includes(action) && !row.paid &&
        (await q(`SELECT 1 FROM sf_test_paused WHERE owner IN (?,?)
            UNION ALL SELECT 1 FROM sf_test_hidden WHERE kind=? AND ref=?
            UNION ALL SELECT 1 FROM sf_test_blocked_offer WHERE ?='offer' AND id=? LIMIT 1`,
            row.seller,row.buyer,kind,ref,kind,ref)).length)
        return error(403,'New checkout is paused. You can release this hold or visit Marketplace → Safety.');
    if (['testQuote','testPay','testApprove','testSetup'].includes(action) &&
        (await q('SELECT 1 FROM sf_test_restricted WHERE seller=? AND mode=?',row.seller,mode)).length)
        return error(403,'Selling is disabled. Open Support to review the decision.');
    // Only the seller can reconcile a previous attempt. Reading an order
    // never buys another label, even if the provider reports a failure.
    if (action==='testOrder' && seller && mode==='sandbox' && row.mode===mode && row.paid &&
        ['review','issuing'].includes(row.state) && services.recover) {
        try {
            const quote=JSON.parse(row.quote);
            const label=await services.recover(row.id,quote,row.paid);
            if (label) {
                await q(`UPDATE sf_test_orders SET state='label',label=? WHERE id=? AND state IN ('review','issuing')
                    AND paid IS NOT NULL AND ${active}`,JSON.stringify(label),row.id);
            } else if (label===null && row.state==='review' && !quote.requoted) {
                // A confirmed rejection without postage permits one fresh rate.
                // Price, service, parcel and the paid checkout must stay unchanged.
                const rate=await services.rate(parcels[quote.parcel],quote.qr,quote.places);
                if (rate.shipping===quote.shipping && rate.service===quote.service && rate.id && rate.id!==quote.rate) {
                    const fresh={...quote,rate:rate.id,requoted:true};
                    await q(`UPDATE sf_test_orders SET state='paid',quote=? WHERE id=? AND state='review'
                        AND paid IS NOT NULL AND label IS NULL AND quote=? AND ${active}`,JSON.stringify(fresh),row.id,row.quote);
                }
            }
            row=await read();
            if (!row) return stale();
        } catch {
            // A failed lookup never clears the duplicate guard.
        }
    }
    if (action==='testOrder') return show(row);
    // Also support reservations created on the first delivery pilot before
    // the journal existed. A receipt is required before moving any units.
    if (row.id && row.mode===mode && ['testIssue','testAcceptDelivery','testResolveIssue','testCancel'].includes(action)
        && input.confirm===true && input.id===row.id && input.deadline===row.deadline) await snapshotReceipt(q,row);
    if (action==='testCancel' && input.confirm===true && !seller && row.state==='estimate' &&
        !id && input.deadline===row.deadline && row.mode===mode) return cancelUnpaid(q,row,services,active);
    if (input.confirm!==true || input.deadline!==row.deadline || (id??null)!==row.id || (row.mode && mode!==row.mode)) return stale();
    let result, stage;
    try {
        if (action==='testCancel' && !row.id) return releaseUnquoted(q,row);
        if (action==='testCancel' && !row.paid) return cancelUnpaid(q,row,services,active);
        if (['testCancel','testRefund','testRetryRefund'].includes(action)) {
            if (!row.id || !row.paid) return stale();
            const refund=await requestRefund(q,row,seller,action,services,active);
            if (refund) return refund;
            const updated=await read();
            return updated?ok({mode,order:present(updated,owner,mode)}):stale();
        }
        if (row.refund_status) return stale();
        if (action==='testSetup' && seller && mode==='sandbox') {
            let [saved]=await q('SELECT account FROM sf_test_sellers WHERE seller=?',owner);
            if (!saved) {
                stage='account';
                const account=await services.account(owner);
                stage=null;
                await q('INSERT OR IGNORE INTO sf_test_sellers(seller,account) VALUES(?,?)',owner,account);
                [saved]=await q('SELECT account FROM sf_test_sellers WHERE seller=?',owner);
            }
            stage='ready';
            if (!await services.ready(saved.account)) {
                stage='onboard';
                return ok({url:await services.onboard(saved.account)});
            }
            return ok({ready:true});
        }
        if (action==='testFunds' || action==='testPayout') {
            if (!seller || mode!=='sandbox' || !id || row.state!=='label' || !services.payout) return stale();
            const result=await services.payout(q,row,action==='testPayout',active);
            if (result.status!==200) return result;
            const updated=await read();
            return updated?ok({...result.body,mode,order:present(updated,owner,mode)}):stale();
        }
        if (action==='testPlace' || action==='testStockOpt') result=await preference(q,row,seller,mode,input);
        else if (action==='testRequestReturn' || action==='testApproveReturn' || (action.startsWith('testReturn') && action!=='testReturn'))
            result=await merchandiseReturn(q,row,seller,origin,action,services);
        else if (['testCarrier','testFailure','testReturn'].includes(action) && (seller || action==='testCarrier'))
            result=await checkCarrier(q,row,origin,action,services);
        else if (action==='testEscalate') result=await escalate(q,row,active);
        else if (['testTransit','testDelivered','testIssue','testAcceptDelivery','testResolveIssue'].includes(action))
            result=await recordDelivery(q,row,seller,input,services,active);
        else if (action==='testQuote' && seller) result=await createQuote(q,row,input,services);
        else if (!row.id) return stale();
        else if (action==='testApprove' && seller && row.state==='estimate') {
            const result=await q(`UPDATE sf_test_orders SET state='quoted' WHERE id=? AND state='estimate'
                AND json_extract(quote,'$.expires')>unixepoch()+${mode==='sandbox'?1830:0} AND ${active} RETURNING id`,id);
            if (!result.length) return error(409,'This estimate expired. Change the parcel to request fresh pricing.');
        }
        else if (action==='testPay' && !seller && ['quoted','open'].includes(row.state)
            && input.total===JSON.parse(row.quote).total) result=await pay(q,row,services);
        else if (action==='testLabel' && seller && row.state==='paid') result=await issue(q,row,services);
        else if (action==='testLinks' && seller && row.state==='label' && mode==='sandbox') {
            const {transaction}=JSON.parse(row.label);
            if (!transaction) return stale();
            const label=await services.label(id,JSON.parse(row.quote),transaction);
            await q("UPDATE sf_test_orders SET label=? WHERE id=? AND state='label'",JSON.stringify(label),id);
        }
        else if (action==='testRequote' && seller && ['estimate','quoted','open'].includes(row.state)) {
            if (!(await q(`UPDATE sf_test_orders SET state='void' WHERE id=? AND state=?
                AND (state<>'open' OR json_extract(quote,'$.expires')<=unixepoch()) RETURNING id`,id,row.state)).length) return stale();
        } else if (action==='testEnd' && ['label','paid','review'].includes(row.state)
            && ((mode==='simulate' && (row.accepted_at || row.decision==='release' || row.state==='review')) || row.payout_status==='paid')) {
            const closed=await q(`UPDATE sf_test_orders SET state='closed' WHERE id=? AND state=? AND ${active}
                AND NOT EXISTS (SELECT 1 FROM sf_test_delivery e WHERE e.order_id=sf_test_orders.id
                    AND e.transit_at IS NOT NULL AND e.accepted_at IS NULL
                    AND NOT EXISTS(SELECT 1 FROM sf_test_cases c WHERE c.order_id=e.order_id AND c.decision='release'))
                AND NOT EXISTS (SELECT 1 FROM sf_test_disbursements WHERE order_id=sf_test_orders.id
                    AND status<>'paid') RETURNING id`,id,row.state);
            return closed.length?ok({closed:true}):stale();
        } else return stale();
    } catch (err) {
        if (stage) return setupError(stage,err);
        return error(503,'Test service unavailable. Refresh the order to check its status. No live service is enabled.');
    }
    if (result) return result;
    const saved=await read();
    return saved?show(saved):stale();
}
