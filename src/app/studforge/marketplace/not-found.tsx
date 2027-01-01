import SiteNav, { SiteFooter } from '../SiteNav';
import styles from '../site.module.css';

export default function Gone() {
  return (
    <main className={styles.page}>
      <SiteNav current="/studforge/marketplace" />
      <div className={styles.wrap}>
        <div className={styles.lead}>
          <h1>This one’s gone.</h1>
          <p>It sold, expired or was taken down.</p>
          <div className={styles.actions}>
            <a className={styles.primary} href="/studforge/marketplace">
              See what’s available
            </a>
          </div>
        </div>
      </div>
      <SiteFooter />
    </main>
  );
}
