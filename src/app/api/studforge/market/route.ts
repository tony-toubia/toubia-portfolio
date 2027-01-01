import { NextResponse, type NextRequest } from 'next/server';
import { readBoard } from '@/lib/studforge/site';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The public board. No session is read, and the response is the same for everyone. */
export async function GET(req: NextRequest) {
  return NextResponse.json(await readBoard(req.headers, req.url), {
    headers: { 'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=120' },
  });
}
