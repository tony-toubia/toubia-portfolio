'use client';

import { useEffect, useState } from 'react';
import { bountyView, type Bounty, type PublicBoard } from './market';
import styles from './site.module.css';

/** The newest open bounties. Shows an honest empty state, never sample listings. */
export default function Bounties() {
  const [rows, setRows] = useState<Bounty[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/studforge/market', { signal: controller.signal })
      .then((response) => (response.ok ? (response.json() as Promise<PublicBoard>) : Promise.reject()))
      .then((board) => setRows(board.bounties.slice(0, 3)))
      .catch(() => {
        if (!controller.signal.aborted) setRows([]);
      });
    return () => controller.abort();
  }, []);
  if (!rows) return <p>Checking the board…</p>;
  if (!rows.length)
    return (
      <>
        <p>No public bounties right now. Missing a piece? Name your price and let builders find it.</p>
        <a className={styles.more} href="/studforge/marketplace#bounties">
          Post the first one
        </a>
      </>
    );
  return (
    <>
      <ul className={styles.wants}>
        {rows.map((row) => {
          const { title, detail, price } = bountyView(row);
          return (
            <li key={row.id}>
              <a href={'/studforge/marketplace/bounty/' + row.id}>
                <span>
                  <strong>{title}</strong>
                  <small>{detail}</small>
                </span>
                <b>{price}</b>
              </a>
            </li>
          );
        })}
      </ul>
      <a className={styles.more} href="/studforge/marketplace#bounties">
        All bounties
      </a>
    </>
  );
}
