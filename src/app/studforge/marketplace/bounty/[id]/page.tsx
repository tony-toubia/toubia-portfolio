import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { readPost } from '@/lib/studforge/site';
import { bountyStep, bountySteps, bountyView } from '../../../market';
import SiteNav, { SiteFooter } from '../../../SiteNav';
import styles from '../../../site.module.css';
import { Picture, Pieces, day } from '../../parts';

type Props = { params: Promise<{ id: string }> };
const read = cache(async (id: string) => readPost(await headers(), 'bounty', id));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const row = await read((await params).id);
  if (!row) return { robots: { index: false } };
  const { title, detail, price } = bountyView(row);
  return { title: `Wanted: ${title} | StudForge`, description: `${detail}. A builder will pay up to ${price}.` };
}

export default async function BountyPage({ params }: Props) {
  const row = await read((await params).id);
  if (!row) notFound();
  const { title, detail, price } = bountyView(row);
  const step = bountyStep(row.status);
  const facts = [
    ['Wanted', detail],
    row.minimum && ['Smallest offer', row.minimum === 100 ? 'Every piece' : row.minimum + '% of the pieces'],
    row.substitutes && ['Substitutes', row.substitutes === 'ask' ? 'Ask first' : 'Exact match only'],
    ['Delivery', 'US shipping'],
    ['Open until', day(row.expires)],
  ].filter(Boolean) as string[][];
  return (
    <main className={styles.page} tabIndex={0}>
      <SiteNav current="/studforge/marketplace" />
      <div className={styles.wrap}>
        <Link href="/studforge/marketplace#bounties">All bounties</Link>
        <div className={styles.detail}>
          <Picture source={row.source} />
          <div className={styles.facts}>
            <h1>{title}</h1>
            <p className={styles.price}>
              {price} <small>is the most they’ll pay, before shipping</small>
            </p>
            <ol className={styles.progress} aria-label={'Status: ' + bountySteps[step]}>
              {bountySteps.map((name, i) => (
                <li key={name} data-done={i <= step} aria-current={i === step ? 'step' : undefined}>
                  {name}
                </li>
              ))}
            </ol>
            <dl>
              {facts.map(([name, value]) => (
                <div key={name} style={{ display: 'contents' }}>
                  <dt>{name}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {row.status === 'reserved' ? (
              <p>This builder has accepted an offer. It opens again if the offer falls through.</p>
            ) : (
              <div className={styles.actions}>
                <a className={styles.primary} href={'/studforge/app?market=board&bounty=' + row.id}>
                  I have this
                </a>
              </div>
            )}
            <p>Sign in to check your Vault and name your price. Nothing leaves your bin until they accept.</p>
          </div>
        </div>
        <Pieces source={row.source} title="What they need" />
      </div>
      <SiteFooter />
    </main>
  );
}
