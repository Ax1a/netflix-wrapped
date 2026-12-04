'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Wordmark } from './Wordmark';
import styles from './chrome.module.css';

const LINKS = [
  { href: '/', label: 'Home' },
  { href: '/recap', label: 'My season' },
  { href: '/help', label: 'Get your file' },
  { href: '/privacy', label: 'Privacy' },
];

/** A streaming-style top bar: see-through over the billboard, solid once the page scrolls. */
export function SiteHeader({ children }: { children?: React.ReactNode }) {
  const path = usePathname();
  const [solid, setSolid] = useState(false);

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className={styles.header} data-solid={solid || undefined}>
      <div className={styles.headerInner}>
        <Link href="/" className={styles.home} aria-label="Wrapflix home">
          <Wordmark />
        </Link>
        <nav aria-label="Site" className={styles.nav}>
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={path === l.href ? 'page' : undefined} className={l.href === '/' ? styles.navHome : undefined}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className={styles.end}>
          {children}
          <span className={styles.onDevice} title="Your file is read in this browser and never uploaded">
            <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
              <path d="M5 9V6a5 5 0 0 1 10 0v3h1v9H4V9h1Zm2 0h6V6a3 3 0 0 0-6 0v3Z" fill="currentColor" />
            </svg>
            On this device
          </span>
        </div>
      </div>
    </header>
  );
}

/** Brand and a help line on the left, two short link columns across the rest, the fine print in its own row. */
export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={`page ${styles.footerTop}`}>
        <div className={styles.footerBrand}>
          <Link href="/" className={styles.home} aria-label="Wrapflix home">
            <Wordmark />
          </Link>
          <p>Your viewing year, played back as a season. Read and drawn on your device.</p>
        </div>
        <nav aria-labelledby="footer-explore" className={styles.footerCol}>
          <h2 id="footer-explore">Explore</h2>
          <ul>
            <li>
              <Link href="/">Home</Link>
            </li>
            <li>
              <Link href="/recap">My season</Link>
            </li>
            <li>
              <Link href="/help">Get your file</Link>
            </li>
          </ul>
        </nav>
        <nav aria-labelledby="footer-about" className={styles.footerCol}>
          <h2 id="footer-about">About</h2>
          <ul>
            <li>
              <Link href="/privacy">Privacy</Link>
            </li>
            <li>
              <a href="https://github.com/Ax1a/netflix-wrapped" rel="noreferrer noopener" target="_blank">
                Source code
              </a>
            </li>
            <li>
              <a href="/licenses/ASSETS.txt">Credits and licenses</a>
            </li>
          </ul>
        </nav>
        <div className={styles.footerHelp}>
          <h2>Questions?</h2>
          <p>
            <Link href="/help">Read how to get your file</Link> from Netflix in about a minute.
          </p>
        </div>
      </div>
      <div className={`page ${styles.footerBottom}`}>
        <p className={styles.disclaimer}>
          Wrapflix is an independent, unofficial fan project. It is not affiliated with, sponsored by or endorsed by Netflix, Inc. Your file is read in this browser and is
          never uploaded.
        </p>
        <p className={styles.artworkCredit}>
          <a href="https://www.themoviedb.org">
            <Image src="/licenses/tmdb-logo.svg" alt="TMDB" width={77} height={10} unoptimized />
          </a>
          This product uses the TMDB API but is not endorsed or certified by TMDB.
        </p>
      </div>
    </footer>
  );
}
