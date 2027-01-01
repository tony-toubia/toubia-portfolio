import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { readPost } from '@/lib/studforge/site';
import { kit } from '@/lib/studforge/kits';
import { listingView } from '../../../market';
import SiteNav, { SiteFooter } from '../../../SiteNav';
import styles from '../../../site.module.css';
import { Picture, Pieces, day } from '../../parts';

type Props = { params: Promise<{ id: string }> };
const read = cache(async (id: string) => readPost(await headers(), 'listing', id));
const included: Record<string, string> = {
  yes: 'Included',
  no: 'Missing',
  partial: 'Some included',
  unknown: 'Seller didn’t say',
  applied: 'Applied',
  sheet: 'Unused sheet',
  na: 'None for this set',
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const row = await read((await params).id);
  if (!row) return { robots: { index: false } };
  const { title, detail, price } = listingView(row);
  return { title: `${title} · ${price} | StudForge`, description: `${detail}. ${price} before US shipping.` };
}

export default async function ListingPage({ params }: Props) {
  const row = await read((await params).id);
  if (!row) notFound();
  const { title, detail, price } = listingView(row);
  const { source } = row;
  const facts = [
    ['Condition', detail],
    source.set && ['Set', `#${source.set}`],
    row.box && ['Box', included[row.box]],
    row.manual && ['Instructions', included[row.manual]],
    row.stickers && ['Stickers', included[row.stickers]],
    ['Delivery', 'US shipping, quoted by the seller'],
    ['Listed until', day(row.expires)],
  ].filter(Boolean) as string[][];
  return (
    <main className={styles.page} tabIndex={0}>
      <SiteNav current="/studforge/marketplace" />
      <div className={styles.wrap}>
        <Link href="/studforge/marketplace">All listings</Link>
        <div className={styles.detail}>
          <Picture source={source} />
          <div className={styles.facts}>
            <h1>{title}</h1>
            <p className={styles.price}>
              {price} <small>+ shipping</small>
            </p>
            <dl>
              {facts.map(([name, value]) => (
                <div key={name} style={{ display: 'contents' }}>
                  <dt>{name}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {row.status === 'reserved' ? (
              <p>Another builder is holding this. The hold ends by itself if they don’t continue.</p>
            ) : (
              <div className={styles.actions}>
                <a className={styles.primary} href={'/studforge/app?market=browse&listing=' + row.id}>
                  Reserve it
                </a>
                {source.set && kit(source.set) && (
                  <a className={styles.secondary} href={'/studforge/kits/' + source.set}>
                    See it in 3D
                  </a>
                )}
              </div>
            )}
            <p>You sign in first. A hold is free and lasts a few minutes. No payment is taken on this page.</p>
          </div>
        </div>
        <Pieces source={source} title="Missing from this copy" />
      </div>
      <SiteFooter />
    </main>
  );
}
