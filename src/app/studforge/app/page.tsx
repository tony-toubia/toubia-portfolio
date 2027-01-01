import type { Metadata } from 'next';
import { appQuery, type Params } from '../links';
import AppFrame from '../AppFrame';

export const metadata: Metadata = {
  title: 'StudForge | 3D kit library',
  description:
    'Explore community LEGO® models in 3D, build them step by step, and check each kit against the bricks you own.',
};

export default async function StudForgeApp({ searchParams }: { searchParams: Promise<Params> }) {
  return <AppFrame query={appQuery(await searchParams)} title="StudForge 3D kit library" />;
}
