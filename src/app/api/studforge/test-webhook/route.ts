import { d1Query, testServices } from '@/lib/studforge/market-d1.mjs';
import { testWebhook } from '@/lib/studforge/test-webhook.mjs';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const { STUDFORGE_D1_ORIGIN: origin, STUDFORGE_D1_ACCOUNT_ID: account,
    STUDFORGE_D1_DATABASE_ID: db, STUDFORGE_D1_TOKEN: token } = process.env;
  if (!origin || !account || !db || !token) return new Response(null, { status: 404 });
  const services = testServices(process.env, origin);
  if (!services || services.mode !== 'sandbox') return new Response(null, { status: 404 });
  return testWebhook(req, d1Query(account, db, token), origin, services);
}
