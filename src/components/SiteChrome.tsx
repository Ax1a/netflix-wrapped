import Link from 'next/link';
import { Wordmark } from './Wordmark';
import styles from './chrome.module.css';

export function SiteHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className={styles.header}>
      <div className={`page ${styles.headerInner}`}>
        <Link href="/" className={styles.home} aria-label="After Credits home">
          <Wordmark />
        </Link>
        <nav aria-label="Site" className={styles.nav}>
          {children}
          <Link href="/help">Help</Link>
          <Link href="/privacy">Privacy</Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className="page">
        <p>
          After Credits is an independent recap for Netflix viewing history. It is not affiliated with, sponsored by or endorsed by
          Netflix. Your file is read in this browser and is never uploaded.
        </p>
        <p className={styles.footerLinks}>
          <Link href="/help">Get your file</Link>
          <Link href="/privacy">Privacy</Link>
          <a href="/licenses/ASSETS.txt">Credits and licenses</a>
        </p>
      </div>
    </footer>
  );
}
