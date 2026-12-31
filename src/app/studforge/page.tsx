import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { appQuery } from './links';
import Story from './Story';

const title = 'StudForge | What’s in your brick bin?';
const description =
  'Explore 3D kits, scan your bricks, design with AI and trade missing pieces with other builders.';
export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description },
  twitter: { title, description },
};

export default async function StudForgePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = appQuery(await searchParams);
  if (query.size) redirect('/studforge/app?' + query);
  return <Story />;
}
