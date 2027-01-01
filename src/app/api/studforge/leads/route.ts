import { NextResponse, type NextRequest } from 'next/server';
import { database } from '@/lib/studforge/site';
import { saveLead } from '@/lib/studforge/leads.mjs';
import { networkTag } from '@/lib/studforge/parts-lab.mjs';

export const runtime = 'nodejs';
const reply = (status: number, body: object) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function POST(req: NextRequest) {
  const db = database(req.headers, req.url);
  const unavailable = () => reply(503, { error: 'This form is offline right now. Please email us instead.', offline: true });
  if (!db) return unavailable();
  if (
    req.headers.get('origin') !== db.origin ||
    req.headers.get('content-type')?.split(';')[0] !== 'application/json'
  )
    return reply(403, { error: 'Open this form on StudForge to continue.' });
  let body;
  try {
    const raw = await req.text();
    if (raw.length > 4096) return reply(413, { error: 'Request too large.' });
    body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error();
  } catch {
    return reply(400, { error: 'Check the form and try again.' });
  }
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
    const result = await saveLead(db.q, { origin: db.origin, network: networkTag(ip, db.token), body });
    return reply(result.status, result.body);
  } catch {
    // The table is missing until migration 0017 runs. The page falls back to email.
    return unavailable();
  }
}
