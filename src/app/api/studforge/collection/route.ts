import { NextResponse, type NextRequest } from 'next/server';
import { createClient, type Session } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { inventoryCatalog, checkCollection, blank } from '../../../../../public/studforge/js/collection-core.mjs';
import { requestIsSecure } from '@/lib/studforge/gate';
import { d1Query, d1Request, testServices } from '@/lib/studforge/market-d1.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const access = 'sf_inventory_access', refresh = 'sf_inventory_refresh';
const table = 'studforge_collections';
let catalog: ReturnType<typeof inventoryCatalog> | undefined;
function getCatalog() {
  const load = (name: string) => JSON.parse(gunzipSync(readFileSync(
    path.join(process.cwd(), 'public/studforge/data/collection', name + '.json.gz'))).toString('utf8'));
  return catalog ??= inventoryCatalog(load('catalog'), load('manifests'));
}

async function handle(req: NextRequest) {
  const account = process.env.STUDFORGE_D1_ACCOUNT_ID;
  const db = process.env.STUDFORGE_D1_DATABASE_ID;
  const token = process.env.STUDFORGE_D1_TOKEN;
  const origin = process.env.STUDFORGE_D1_ORIGIN;
  if (account || db || token || origin) {
    const headers = {'Cache-Control':'private, no-store'};
    const secure = requestIsSecure(req.headers,req.url);
    const here = (secure ? 'https://' : 'http://') + req.headers.get('host');
    if (!account || !db || !token || !origin || origin !== here || (!secure && !here.startsWith('http://localhost:'))) {
      return NextResponse.json({configured:false},{headers,status:req.method === 'GET' ? 200 : 503});
    }
    const inviteOnly = process.env.VERCEL_ENV === 'production' || origin === 'https://www.tonytoubia.com';
    const services = inviteOnly ? null : testServices(process.env,origin);
    const reply = (status:number, body:object) => NextResponse.json({configured:true,provider:'passkey',inviteOnly,...(services ? {checkout:services.mode} : {}),...body},{headers,status});
    const {method,nextUrl,cookies} = req;
    const market = nextUrl.searchParams.has('market');
    if (method !== 'GET' && (req.headers.get('origin') !== origin || req.headers.get('x-studforge') !== 'collection')) {
      return reply(403,{});
    }
    try {
      const size = method === 'PUT' ? 3600000 : market ? 760000 : 65536;
      const write = method === 'POST' || method === 'PUT';
      if (write && Number(req.headers.get('content-length')) > size) return reply(413,{error:'Request is too large.'});
      const text = write ? await req.text() : '{}';
      if (Buffer.byteLength(text) > size) return reply(413,{error:'Request is too large.'});
      let body;
      try { body = JSON.parse(text); } catch { return reply(400,{}); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400,{});
      const result = await d1Request(d1Query(account,db,token), {
        network:process.env.VERCEL==='1' ? req.headers.get('x-forwarded-for') || 'unknown' : 'local',
        method, origin, cookies, body, market, inviteOnly, services, status:nextUrl.searchParams.has('status'),
      }, getCatalog);
      const res = reply(result.status,result.body);
      if (result.cookie) {
        const {name,value,seconds} = result.cookie;
        res.cookies.set(name,value,{path:'/api/studforge/collection',httpOnly:true,secure,sameSite:'strict',maxAge:seconds});
      }
      return res;
    } catch {
      return reply(503,{error:'Cloud inventory unavailable. Reopen your collection before retrying.'});
    }
  }
  const url = process.env.STUDFORGE_SUPABASE_URL;
  const key = process.env.STUDFORGE_SUPABASE_PUBLISHABLE_KEY;
  const configured = !!url && !!key;
  let session: Session | null = null;
  let clear = false;
  function reply(body: object, status = 200) {
    const res = NextResponse.json({configured, ...body}, {status, headers:{'Cache-Control':'private, no-store'}});
    if (session || clear) {
      const options = {path:'/api/studforge/collection', secure:requestIsSecure(req.headers,req.url),
        httpOnly:true, sameSite:'lax' as const, maxAge:clear ? 0 : 2592000};
      res.cookies.set(access, clear ? '' : session!.access_token, options);
      res.cookies.set(refresh, clear ? '' : session!.refresh_token, options);
    }
    return res;
  }
  if (!url || !key) return reply({}, req.method === 'GET' ? 200 : 503);
  const method = req.method;
  if (method !== 'GET') {
    const origin = req.headers.get('origin');
    const proto = requestIsSecure(req.headers, req.url) ? 'https' : 'http';
    if (!origin || origin !== `${proto}://${req.headers.get('host')}` || req.headers.get('x-studforge') !== 'collection') return reply({},403);
  }
  const client = createClient(url, key, {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  try {
    if (method === 'POST') {
      if (Number(req.headers.get('content-length')) > 2048) return reply({},413);
      const {email, code} = await req.json().catch(() => ({}));
      if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return reply({error:'Enter a valid email address.'},400);
      }
      if (code === undefined) {
        const {error} = await client.auth.signInWithOtp({email});
        return error ? reply({error:'Could not send a code. Wait a minute and try again.'},429) : reply({sent:true});
      }
      if (typeof code !== 'string' || !/^\d{6,10}$/.test(code)) return reply({error:'Enter the code in your email.'},400);
      const {data, error} = await client.auth.verifyOtp({email,token:code,type:'email'});
      if (error || !data.session) return reply({error:'That code is invalid or expired.'},401);
      session = data.session;
      return reply({owner:session.user.id});
    }
    const access_token = req.cookies.get(access)?.value;
    const refresh_token = req.cookies.get(refresh)?.value;
    if (method === 'DELETE') clear = true;
    if (!access_token || !refresh_token) return reply({owner:null}, method==='PUT'?401:200);
    const {data, error} = await client.auth.setSession({access_token, refresh_token});
    if (error || !data.session) return reply({owner:null, error:'Sign in again to access your cloud collection.'},method==='PUT'?401:200);
    if (data.session.access_token !== access_token) session = data.session;
    if (clear) {
      await client.auth.signOut({scope:'local'});
      return reply({owner:null});
    }
    const {data:{user}, error:authError} = await client.auth.getUser();
    if (authError || !user) return reply({error:'Sign in again.'},401);
    const owner = user.id;
    if (method === 'GET') {
      if (req.nextUrl.searchParams.has('status')) return reply({owner,email:user.email});
      const {data:row, error:readError} = await client.from(table).select('revision, stock').eq('owner',owner).maybeSingle();
      if (readError) throw readError;
      return reply({owner, revision:row?.revision ?? 0, stock:row?.stock ?? blank()});
    }
    if (Number(req.headers.get('content-length')) > 4194304) return reply({error:'Collection exceeds 4 MB.'},413);
    const input = await req.json().catch(() => null);
    if (!input || input.owner !== owner || !Number.isSafeInteger(input.revision) || input.revision < 0) return reply({},409);
    const catalog = getCatalog();
    try { checkCollection(input.stock, catalog); }
    catch { return reply({error:'Inventory validation failed. Refresh and check your catalog version.'},400); }
    const {stock, revision} = input;
    // A new account can only INSERT. Later updates must match the revision
    // and authenticated owner in one database statement, never a blind upsert.
    const op = revision === 0 ? client.from(table).insert({stock})
      : client.from(table).update({stock, revision:revision+1}).eq('owner',owner).eq('revision',revision);
    const {data:row, error:writeError} = await op.select('revision').maybeSingle();
    if (writeError?.code === '23505' || (!writeError && !row)) return reply({},409);
    if (writeError) throw writeError;
    return reply({owner, revision:row!.revision});
  } catch {
    return reply({error:'Cloud storage is unavailable. Reopen your collection before retrying.'},503);
  }
}
export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
