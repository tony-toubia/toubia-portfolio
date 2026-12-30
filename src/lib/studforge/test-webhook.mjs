import { confirmTestEvent } from './test-checkout.mjs';
import { paymentEvent } from './test-reconciliation.mjs';

const reply=status=>new Response(null,{status});
const maxSize=262144;

export async function testWebhook(req,q,origin,services) {
    if (services?.mode!=='sandbox' || !origin || new URL(origin).host!==req.headers.get('host'))
        return reply(404);
    const connect=new URL(req.url).searchParams.get('connect')==='1';
    const verify=connect?services.verifyConnect:services.verify;
    if (!verify) return reply(404);
    const signature=req.headers.get('stripe-signature');
    if (!signature || !req.body || Number(req.headers.get('content-length'))>maxSize) return reply(400);
    let event;
    try {
        const chunks=[];
        let size=0;
        for await (const chunk of req.body) {
            size+=chunk.byteLength;
            if (size>maxSize) return reply(400);
            chunks.push(chunk);
        }
        event=verify(Buffer.concat(chunks),signature);
    } catch { return reply(400); }
    if (event?.livemode!==false || connect!==Boolean(event.account)) return reply(204);
    try {
        if (!connect && event.type?.startsWith('checkout.session.')) await confirmTestEvent(q,origin,event);
        else await paymentEvent(q,origin,services,event,connect);
    } catch {
        // Transient failures should be retried. Never echo raw provider errors.
        return reply(503);
    }
    return reply(204);
}
