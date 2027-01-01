import Image from 'next/image';
import Arrow from './Arrow';
import Bounties from './Bounties';
import { SiteFooter } from './SiteNav';
import { assets, featured } from './kits';
import styles from './site.module.css';

export default function Showcase() {
  return (
    <div className={styles.after}>
      <section id="kits" className={styles.bento} aria-labelledby="kits-title">
        <h2 id="kits-title">Pick something to build.</h2>
        <div className={`${styles.tile} ${styles.kits}`}>
          <ul>
            {featured.map(({ id, name, pieces, steps, card }) => (
              <li key={id}>
                <a href={'/studforge/kits/' + id}>
                  <Image unoptimized loading="lazy" src={assets + card + '.png'} alt="" width={320} height={240} />
                  <strong>{name}</strong>
                  <span>
                    {pieces} pieces · {steps} steps
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <a className={styles.more} href="/studforge/app">
            All kits <Arrow />
          </a>
        </div>
        <a className={`${styles.tile} ${styles.bin}`} href="/studforge/vault?start=builds">
          <h3>What can I build?</h3>
          <p>Start with one set you own. StudForge lines up the kits you’re closest to finishing.</p>
          <span className={styles.more}>
            Open My Vault <Arrow />
          </span>
        </a>
        <div className={`${styles.tile} ${styles.wanted}`}>
          <h3>Wanted by builders</h3>
          <Bounties />
        </div>
        <a className={`${styles.tile} ${styles.ai}`} href="/studforge/app?ai=1">
          <Image unoptimized loading="lazy" src="/studforge/story/8.webp" alt="" width={600} height={600} />
          <div>
            <h3>Describe it. Get bricks.</h3>
            <p>The AI designer turns an idea into a model with a parts list. It’s in early access.</p>
            <span className={styles.more}>
              See AI builds <Arrow />
            </span>
          </div>
        </a>
      </section>
      <SiteFooter />
    </div>
  );
}
