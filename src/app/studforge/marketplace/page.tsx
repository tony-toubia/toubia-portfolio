import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { readBoard } from '@/lib/studforge/site';
import type { Params } from '../links';
import { bountyView, listingView, searchPosts } from '../market';
import SiteNav, { SiteFooter } from '../SiteNav';
import styles from '../site.module.css';
import { Picture } from './parts';

export const metadata: Metadata = {
  title: 'Brick marketplace | StudForge',
  description:
    'Find the exact bricks your kit is missing, or see which of your spares another builder needs.',
};
const wantedLabel = { open: 'Open', offer: 'Offer in', reserved: 'Reserved' };

export default async function Marketplace({ searchParams }: { searchParams: Promise<Params> }) {
  const { q } = await searchParams;
  const query = typeof q === 'string' ? q.trim().slice(0, 80) : '';
  const board = await readBoard(await headers());
  const listings = searchPosts(board.listings, query);
  const bounties = searchPosts(board.bounties, query);
  const ask = '/studforge/app?market=want' + (query ? '&want=' + encodeURIComponent(query) : '');
  return (
    <main className={styles.page} tabIndex={0}>
      <SiteNav current="/studforge/marketplace" />
      <div className={styles.wrap}>
        <div className={styles.lead}>
          <h1>Find the last few bricks.</h1>
          <p>Browse without an account. You only sign in to make an offer, reserve something or post.</p>
          <form className={styles.searchForm} role="search">
            <input
              type="search"
              name="q"
              defaultValue={query}
              aria-label="Search by brick, color, set name or number"
              placeholder="2 x 4 blue, or 75895"
            />
            <button className={styles.primary}>Search</button>
          </form>
        </div>
        {!board.available && (
          <p role="status" className={styles.empty}>
            The public board is offline right now. Members can still{' '}
            <a href="/studforge/app?market=browse">open their listings in the app</a>.
          </p>
        )}
        {board.available && (
          <>
            <section className={styles.section} id="listings" aria-labelledby="listings-title">
              <h2 id="listings-title">For sale</h2>
              {listings.length ? (
                <ul className={styles.cards}>
                  {listings.map((row) => {
                    const view = listingView(row);
                    return (
                      <li key={row.id}>
                        <Link className={styles.card} href={'/studforge/marketplace/listing/' + row.id}>
                          <Picture source={row.source} />
                          <div className={styles.cardText}>
                            <strong>{view.title}</strong>
                            <span>{view.detail}</span>
                          </div>
                          <div className={styles.cardFoot}>
                            <span className={styles.status} data-held={row.status === 'reserved'}>
                              {row.status === 'reserved' ? 'Reserved' : 'Available'}
                            </span>
                            <span>
                              <b>{view.price}</b> + shipping
                            </span>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className={styles.empty}>
                  <p>
                    {query
                      ? `Nobody is selling “${query}” right now. Post a bounty and builders with spares can come to you.`
                      : 'Nothing is for sale on the public board yet. Got spares? Yours would be first.'}
                  </p>
                  <div className={styles.actions}>
                    <a className={styles.primary} href={query ? ask : '/studforge/app?market=sell'}>
                      {query ? 'Post a bounty' : 'Sell spare bricks'}
                    </a>
                  </div>
                </div>
              )}
            </section>
            <section className={styles.section} id="bounties" aria-labelledby="bounties-title">
              <h2 id="bounties-title">Wanted by builders</h2>
              <p>Got one of these? Make an offer and finish someone’s kit.</p>
              {bounties.length ? (
                <ul className={styles.cards}>
                  {bounties.map((row) => {
                    const view = bountyView(row);
                    return (
                      <li key={row.id}>
                        <Link className={styles.card} href={'/studforge/marketplace/bounty/' + row.id}>
                          <Picture source={row.source} />
                          <div className={styles.cardText}>
                            <strong>{view.title}</strong>
                            <span>{view.detail}</span>
                          </div>
                          <div className={styles.cardFoot}>
                            <span className={styles.status} data-held={row.status === 'reserved'}>
                              {wantedLabel[row.status]}
                            </span>
                            <span>
                              pays up to <b>{view.price}</b>
                            </span>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className={styles.empty}>
                  <p>{query ? `No open bounties for “${query}”.` : 'No public bounties right now.'}</p>
                  {!query && (
                    <a className={styles.secondary} href={ask}>
                      Post a bounty
                    </a>
                  )}
                </div>
              )}
            </section>
          </>
        )}
        <p>
          Can’t find a piece that exists nowhere else?{' '}
          <a href="/studforge/parts-lab">Ask Parts Lab to make an original one</a>.
        </p>
      </div>
      <SiteFooter />
    </main>
  );
}
