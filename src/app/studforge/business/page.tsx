import type { Metadata } from 'next';
import { assets, featured } from '../kits';
import SiteNav, { SiteFooter } from '../SiteNav';
import styles from '../site.module.css';
import Demo from './Demo';
import Inquiry from './Inquiry';

export const metadata: Metadata = {
  title: 'StudForge for business | Your product, brick by brick',
  description: 'Custom brick builds, interactive 3D demos and team workshops.',
};
const packages = [
  {
    name: 'Interactive 3D demo',
    text: 'Your product as a brick model people can pull apart on your website. Includes one model and an embed.',
  },
  {
    name: 'Custom build',
    text: 'An original model with step-by-step instructions and a parts list, ready to source for gifts or retail.',
  },
  {
    name: 'Team workshop',
    text: 'One bin per team, one brief, and a build to show at the end. Run on site or with boxes we send.',
  },
];

export default function BusinessPage() {
  const kit = featured[0];
  return (
    <main className={styles.page} tabIndex={0}>
      <SiteNav />
      <div className={styles.wrap}>
        <div className={styles.lead}>
          <h1>Your product, brick by brick.</h1>
          <p>Custom builds, interactive 3D demos and team workshops.</p>
          <a className={styles.primary} href="#estimate">
            Get an estimate
          </a>
        </div>
        <section className={styles.section} aria-labelledby="demo-title">
          <h2 id="demo-title">Try the demo your customers would.</h2>
          <Demo id={kit.id} name={kit.name} image={assets + kit.card + '.png'} />
        </section>
        <section className={styles.section} aria-labelledby="offer-title">
          <h2 id="offer-title">Three ways to start.</h2>
          <ul className={styles.packages}>
            {packages.map(({ name, text }) => (
              <li key={name}>
                <h3>{name}</h3>
                <p>{text}</p>
                <b>Priced per project</b>
              </li>
            ))}
          </ul>
          <p>
            Need one original part instead? <a href="/studforge/parts-lab">Parts Lab</a> quotes small 3D-printed
            pieces.
          </p>
        </section>
        <section className={styles.section} id="estimate" aria-labelledby="estimate-title">
          <h2 id="estimate-title">Tell us five things.</h2>
          <Inquiry />
        </section>
      </div>
      <SiteFooter />
    </main>
  );
}
