import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import styles from './not-found.module.css';

export const metadata: Metadata = {
  title: 'Page not found',
  description: 'There is no page at this address. Head back to Wrapflix to play your year, or read how to get your viewing history.',
};

/** Exported as 404.html, which the static host serves with a 404 status for any unknown address. */
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" className={`page ${styles.missing}`}>
        <div className={`grain ${styles.screen}`} aria-hidden="true">
          <span className={`slate ${styles.slate}`}>E404</span>
          <span className={styles.number}>
            4<span className={styles.taped}>0</span>4
          </span>
          <span className={`cc ${styles.caption}`}>[ static crackles ]</span>
        </div>
        <div className={styles.copy}>
          <p className="eyebrow">Error 404 · Page not found</p>
          <h1 className={styles.title}>This episode never aired.</h1>
          <p className={styles.lede}>There is no page at this address. The link may be out of date, or the address may have a typo.</p>
          <div className={styles.actions}>
            <Link href="/" className="btn btn-primary">
              Back to home
            </Link>
            <Link href="/help" className="btn btn-ghost">
              Get your file
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
