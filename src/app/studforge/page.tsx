import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { appQuery } from './links';
import Story from './Story';
import Showcase from './Showcase';
import { heroStats } from './hero';

const title = 'StudForge | There’s a race car in your brick bin';
const description =
  'Pull any kit apart in 3D, see which bricks you already own, and get the ones you don’t. Free, no sign-in.';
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
  return (
    <Story stats={heroStats()}>
      <Showcase />
    </Story>
  );
}
