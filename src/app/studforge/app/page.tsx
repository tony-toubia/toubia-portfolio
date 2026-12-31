import { appQuery } from '../links';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'StudForge | Brick collection & 3D kit library',
  description:
    'Track your sets and loose bricks, check missing pieces, and find builds you can make. Explore community LEGO® models in 3D and design your own.',
};

export default async function StudForgePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = appQuery(await searchParams);
  query.set('standalone', '1');
  return (
    <main className="w-full h-full h-[100dvh] max-h-[100dvh] overflow-hidden bg-[#0c0f17] flex flex-col fixed inset-0">
      <div className="flex-1 w-full h-full relative overflow-hidden">
        <iframe
          src={`/studforge/index.html?${query}`}
          className="w-full h-full border-0 absolute inset-0"
          title="StudForge 3D LEGO Blueprint Maker"
          allow="accelerometer; gyroscope; clipboard-write; camera 'self'"
        />
      </div>
    </main>
  );
}
