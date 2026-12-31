import { NextRequest, NextResponse } from 'next/server';
import { requestIsSecure } from '@/lib/studforge/gate';
import { d1Query } from '@/lib/studforge/market-d1.mjs';
import { networkTag, partsRequest } from '@/lib/studforge/parts-lab.mjs';

export const runtime = 'nodejs';
const headers = {'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
const fail = (status:number, error:string) => NextResponse.json({error},{status,headers});

export async function POST(req: NextRequest) {
  const { STUDFORGE_D1_ACCOUNT_ID:account, STUDFORGE_D1_DATABASE_ID:db,
    STUDFORGE_D1_TOKEN:token, STUDFORGE_D1_ORIGIN:origin } = process.env;
  const secure = requestIsSecure(req.headers,req.url);
  const here = (secure?'https://':'http://')+req.headers.get('host');
  if (!account || !db || !token || !origin || origin!==here || (!secure && !here.startsWith('http://localhost:')))
    return fail(503,'Quote requests are unavailable on this host.');
  if (req.headers.get('origin')!==origin || req.headers.get('x-studforge')!=='parts' ||
      req.headers.get('content-type')?.split(';')[0]!=='application/json')
    return fail(403,'Open Parts Lab on StudForge to continue.');
  if (Number(req.headers.get('content-length'))>16384) return fail(413,'Request too large.');
  let body;
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw)>16384) return fail(413,'Request too large.');
    body = JSON.parse(raw);
    if (!body || typeof body!=='object' || Array.isArray(body)) throw Error();
  } catch {return fail(400,'Invalid request.');}
  try {
    const {status,body:result} = await partsRequest(d1Query(account,db,token), {
      origin, session:req.cookies.get('sf_passkey_session')?.value,
      network:networkTag(req.headers.get('x-forwarded-for')?.split(',')[0].trim()||'local',token),body
    });
    return NextResponse.json(result,{status,headers});
  } catch {return fail(503,'Could not reach the quote desk. Please retry.');}
}
