import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { appQuery, type Params } from '../../links';
import AppFrame from '../../AppFrame';
import { kit, picture } from '@/lib/studforge/kits';

type Props = { params: Promise<{ ref: string }>; searchParams: Promise<Params> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { ref } = await params;
  const found = kit(ref);
  if (!found) return {};
  const title = found.name + ' in 3D | StudForge';
  const description = `Pull ${found.name} (#${found.id}) apart, follow all ${found.steps} steps and check its ${found.pieces.toLocaleString('en-US')} pieces against the bricks you own.`;
  const image = picture(ref);
  return {
    title,
    description,
    alternates: { canonical: '/studforge/kits/' + found.id },
    openGraph: { title, description, images: image ? [image] : undefined },
    twitter: { card: 'summary_large_image', title, description, images: image ? [image] : undefined },
  };
}

export default async function KitPage({ params, searchParams }: Props) {
  const { ref } = await params;
  const found = kit(ref);
  if (!found) notFound();
  const query = appQuery(await searchParams);
  query.set('ref', found.id);
  return <AppFrame query={query} title={found.name + ' in 3D'} />;
}
