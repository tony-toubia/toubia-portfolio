import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { inventoryCatalog } from '../../../public/studforge/js/collection-core.mjs';
import { requestIsSecure } from './gate';
import { d1Query, testServices } from './market-d1.mjs';
import { testMembers } from './test-members.mjs';
import { publicBoard, publicPost } from './public-market.mjs';
import type { Bounty, Listing, PublicBoard } from '@/app/studforge/market';

/** The D1 connection for this deployment, or null on any host it was not set up for. */
export function database(headers: Headers, url = '') {
  const {
    STUDFORGE_D1_ACCOUNT_ID: account,
    STUDFORGE_D1_DATABASE_ID: db,
    STUDFORGE_D1_TOKEN: token,
    STUDFORGE_D1_ORIGIN: origin,
  } = process.env;
  const secure = requestIsSecure(headers, url);
  const here = (secure ? 'https://' : 'http://') + headers.get('host');
  if (!account || !db || !token || !origin || origin !== here || (!secure && !here.startsWith('http://localhost:')))
    return null;
  const inviteOnly = process.env.VERCEL_ENV === 'production' || origin === 'https://www.tonytoubia.com';
  return {
    q: d1Query(account, db, token),
    origin,
    token,
    pilot: !inviteOnly && testMembers(testServices(process.env, origin)),
  };
}

let catalog: ReturnType<typeof inventoryCatalog> | undefined;
function parts() {
  const load = (name: string) =>
    JSON.parse(
      gunzipSync(
        readFileSync(path.join(process.cwd(), 'public/studforge/data/collection', name + '.json.gz')),
      ).toString('utf8'),
    );
  return (catalog ??= inventoryCatalog(load('catalog'), load('manifests')));
}

const closed: PublicBoard = { available: false, listings: [], bounties: [] };
let cached: { at: number; board: PublicBoard } | undefined;
export async function readBoard(headers: Headers, url = ''): Promise<PublicBoard> {
  const db = database(headers, url);
  if (!db) return closed;
  if (cached && Date.now() - cached.at < 20_000) return cached.board;
  try {
    const board = { available: true, ...(await publicBoard(db.q, db.origin, parts(), db.pilot)) } as PublicBoard;
    cached = { at: Date.now(), board };
    return board;
  } catch {
    return closed;
  }
}

export function readPost(headers: Headers, kind: 'listing', id: string): Promise<Listing | null>;
export function readPost(headers: Headers, kind: 'bounty', id: string): Promise<Bounty | null>;
export async function readPost(headers: Headers, kind: 'listing' | 'bounty', id: string): Promise<never> {
  const db = database(headers);
  return db ? ((await publicPost(db.q, db.origin, kind, id, parts(), db.pilot)) as never) : (null as never);
}
