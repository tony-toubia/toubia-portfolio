import type { Metadata } from 'next';
import type { Params } from '../links';
import AppFrame from '../AppFrame';

export const metadata: Metadata = {
  title: 'My Vault | StudForge',
  description: 'Add the sets and loose bricks you own, then see which kits you are closest to finishing.',
};
const starts = new Map([
  ['set', 'find'],
  ['scan', 'scan'],
  ['builds', 'builds'],
]);

export default async function VaultPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { start } = await searchParams;
  const view = starts.get(typeof start === 'string' ? start : '') ?? '1';
  return <AppFrame query={new URLSearchParams({ inventory: view, page: 'vault' })} title="My Vault" />;
}
