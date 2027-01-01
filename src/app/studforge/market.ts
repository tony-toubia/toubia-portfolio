import type { FeaturedKit } from './kits';

// What a signed-out visitor can see. There is no seller here on purpose.
export type Item = { name: string; part: string; shade: string; hex: string | null };
export type Source = {
  kind: 'copy' | 'lot' | 'kit' | 'piece' | 'gaps';
  title: string;
  units?: number;
  owned?: number;
  condition?: string;
  version?: number;
  set: string | null;
  item: Item | null;
  lines?: (Item & { qty: number; condition?: string })[];
  moreLines: number;
};
type Post = { id: string; created: number; expires: number; source: Source; cents: number; quantity?: number };
export type Listing = Post & {
  status: 'open' | 'reserved';
  box?: string;
  manual?: string;
  stickers?: string;
};
export type Bounty = Post & {
  status: 'open' | 'offer' | 'reserved';
  condition?: string;
  substitutes?: string;
  minimum?: number;
  deadline: string | null;
};
export type PublicBoard = { available: boolean; listings: Listing[]; bounties: Bounty[] };
export type Kit = Pick<FeaturedKit, 'id' | 'name' | 'pieces' | 'steps'>;

export const money = (cents: number) =>
  (cents / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 ? 2 : 0,
  });
const count = (n: number, one: string, many = one + 's') => n.toLocaleString('en-US') + ' ' + (n === 1 ? one : many);
const condition = (value?: string) => ({ new: 'New', used: 'Used', any: 'New or used' })[value ?? ''] ?? '';

export function bountyView(row: Bounty) {
  const { source } = row;
  const title = source.item && source.kind === 'piece' ? `${source.item.shade} ${source.item.name}` : source.title;
  const wanted =
    source.kind === 'kit'
      ? 'Complete set #' + source.set
      : source.kind === 'piece'
        ? count(row.quantity ?? 1, 'piece')
        : count(source.units ?? 0, 'piece') + ' wanted';
  return { title, detail: [wanted, condition(row.condition)].filter(Boolean).join(' · '), price: money(row.cents) };
}

export function listingView(row: Listing) {
  const { source } = row;
  const title = source.item && source.kind === 'lot' ? `${source.item.shade} ${source.item.name}` : source.title;
  const missing = (source.units ?? 0) - (source.owned ?? source.units ?? 0);
  const state =
    source.kind === 'lot'
      ? count(row.quantity ?? 1, 'piece')
      : missing
        ? count(missing, 'piece') + ' missing'
        : 'Complete';
  return { title, detail: [condition(source.condition), state].filter(Boolean).join(' · '), price: money(row.cents) };
}

/** Every word must appear somewhere in the post: its title, colors, part numbers or piece list. */
export function searchPosts<T extends Post>(rows: T[], query: string) {
  const plain = (text: string) => text.toLowerCase().replace(/[×x]/g, 'x').replace(/(\d)\s*x\s*(?=\d)/g, '$1x');
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  return rows.filter(({ source }) => {
    const text = plain(
      [source.title, source.set, ...[source.item, ...(source.lines ?? [])].map((i) => i && [i.name, i.shade, i.part].join(' '))]
        .filter(Boolean)
        .join(' '),
    );
    return words.every((word) => text.includes(word));
  });
}

export const bountySteps = ['Open', 'Offer in', 'Reserved', 'Shipped', 'Complete'];
export const bountyStep = (status: Bounty['status']) => ({ open: 0, offer: 1, reserved: 2 })[status];
