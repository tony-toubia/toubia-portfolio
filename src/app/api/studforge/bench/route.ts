// No account, model, or payment data. Keep the experimental controls off
// every production hostname, including Vercel's production aliases.
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({ preview: process.env.VERCEL_ENV === 'preview' }, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
