'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import Arrow from './Arrow';
import styles from './site.module.css';

// The app and the static pages load outside the Next router, so they use plain links.
const links = [
  { href: '/studforge/app', label: 'Explore' },
  { href: '/studforge/marketplace', label: 'Marketplace' },
  { href: '/studforge/vault', label: 'My Vault' },
];
const more = [
  { href: '/studforge/clubs', label: 'Brick Club' },
  { href: '/studforge/parts-lab', label: 'Parts Lab' },
  { href: '/studforge/business', label: 'For businesses' },
];
const search = '/studforge/app?search=1';

export default function SiteNav({ dark = false, current = '' }: { dark?: boolean; current?: string }) {
  const menu = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const open = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      window.location.assign(search);
    };
    document.addEventListener('keydown', open);
    return () => document.removeEventListener('keydown', open);
  }, []);
  return (
    <header className={styles.nav} data-dark={dark}>
      <Link className={styles.logo} href="/studforge" aria-label="StudForge home">
        <span aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        StudForge
      </Link>
      <nav aria-label="StudForge">
        {links.map(({ href, label }) => (
          <a key={href} href={href} aria-current={current === href ? 'page' : undefined}>
            {label}
          </a>
        ))}
        <a className={styles.search} href={search}>
          Search <kbd>⌘K</kbd>
        </a>
      </nav>
      <button className={styles.menuButton} aria-haspopup="dialog" onClick={() => menu.current?.showModal()}>
        Menu
      </button>
      <dialog
        className={styles.menu}
        ref={menu}
        aria-label="Menu"
        onClick={(event) => {
          if (event.target === menu.current) menu.current.close();
        }}
      >
        <div>
          <button className={styles.close} aria-label="Close menu" onClick={() => menu.current?.close()}>
            ×
          </button>
          {[...links, { href: search, label: 'Search' }].map(({ href, label }) => (
            <a key={href} href={href}>
              {label} <Arrow />
            </a>
          ))}
          <hr />
          {more.map(({ href, label }) => (
            <a key={href} className={styles.minor} href={href}>
              {label}
            </a>
          ))}
        </div>
      </dialog>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div>
        <strong>StudForge</strong>
        <p>Kits in 3D. Bricks from other builders.</p>
      </div>
      <nav aria-label="Footer">
        <a href="/studforge/app">Kit library</a>
        <a href="/studforge/marketplace">Marketplace</a>
        <a href="/studforge/vault">My Vault</a>
        <a href="/studforge/clubs">Brick Club</a>
        <a href="/studforge/parts-lab">Parts Lab</a>
        <a href="/studforge/app?idea=KC%20Gridiron&v=1">KC Gridiron</a>
        <a href="/studforge/business">For businesses</a>
      </nav>
      <small>
        Kit models from the LDraw.org Official Model Repository, CC BY.{' '}
        <a href="/studforge/models/ATTRIBUTION.md">Credits</a>. LEGO® is a trademark of the LEGO Group, which does
        not sponsor, authorize or endorse StudForge.
      </small>
    </footer>
  );
}
