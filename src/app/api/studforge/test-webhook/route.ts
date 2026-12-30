import { d1Query, testServices } from '@/lib/studforge/market-d1.mjs';
import { confirmTestEvent } from '@/lib/studforge/test-checkout.mjs';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const { STUDFORGE_D1_ORIGIN: origin, STUDFORGE_D1_ACCOUNT_ID: account,
    STUDFORGE_D1_DATABASE_ID: db, STUDFORGE_D1_TOKEN: token } = process.env;
  const services = testServices(process.env, origin);
  if (!origin || !account || !db || !token || !services || !('verify' in services) || !services.verify ||
      new URL(origin).host !== req.headers.get('host')) return new Response(null, { status: 404 });
  const signature = req.headers.get('stripe-signature');
  if (!signature || Number(req.headers.get('content-length')) > 262144) return new Response(null, { status: 400 });
  let event;
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw) > 262144) throw Error('Too large');
    event = services.verify(raw,signature);
  } catch {
    return new Response(null, { status: 400 });
  }
  await confirmTestEvent(d1Query(account,db,token),origin,event);
  return new Response(null, { status: 204 });
}
