'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import { dispatch, useSession } from '../recap/session';
import { FilePickButton } from './FilePickButton';
import { HomeEpisodes } from './HomeEpisodes';
import { StoryPlayer } from '../recap/StoryPlayer';
import { ImportFlow } from './ImportFlow';
import { playSample, startImport } from './importer';
import { SaveHistoryToggle } from './SaveHistoryToggle';
import { SeasonPreview } from './SeasonPreview';
import { RatingsBand } from './SeasonRatings';
import importStyles from './import.module.css';
import styles from './home.module.css';

export function HomeScreen() {
  const recap = useSession((s) => s.recap);
  const personal = useSession((s) => s.personal);
  const storageNote = useSession((s) => s.storageNote);
  const [dragging, setDragging] = useState(false);
  const [sampleError, setSampleError] = useState(false);
  const year = new Date().getFullYear();

  // Desktop drag and drop anywhere on the page.
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const file = e.dataTransfer?.files[0];
      if (file) startImport(file, 'file');
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  const sample = () => {
    setSampleError(false);
    playSample().catch(() => setSampleError(true));
  };

  return (
    <>
      <SiteHeader />
      <main id="main">
        <section className={`grain ${styles.billboard}`} aria-labelledby="hero-title">
          <div className={styles.billboardArt}>
            <SeasonPreview />
          </div>
          <div className={styles.billboardShade} aria-hidden="true" />
          <div className={`page ${styles.billboardCopy}`}>
            <h1 id="hero-title" className={styles.title}>
              <span className={styles.titleTape}>Now streaming:</span> <span className={styles.titleBig}>Your {year}</span>{' '}
              <span className={styles.titleLine}>your Netflix year, wrapped.</span>
            </h1>
            <p className={styles.meta}>
              <span className={styles.match}>100% you</span>
              <span>{year}</span>
              <span className={styles.rated}>B</span>
              <span>Binge-worthy</span>
              <span>11 episodes</span>
              <span className={styles.badge}>CC</span>
            </p>
            <p className={styles.lede}>
              Drop in your Netflix viewing history and watch your year play out as a TV season: short episodes about your streaks, your
              peak month and the show you couldn&rsquo;t quit. The finale is a poster made for sharing.
            </p>
            {/* Title-page credits, the way a streaming service lists cast and genres under a synopsis. */}
            <dl className={styles.credits}>
              <div>
                <dt>Starring:</dt>
                <dd>You, and everything you pressed play on</dd>
              </div>
              <div>
                <dt>Episodes:</dt>
                <dd>Showing up, Peak season, The marathon and more</dd>
              </div>
              <div>
                <dt>This season is:</dt>
                <dd>Private, personal, made to share</dd>
              </div>
            </dl>
            <div className={styles.actions}>
              <FilePickButton className="btn btn-play" describedBy="file-note local-saving">
                <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                  <path d="M6 4v16l14-8z" fill="currentColor" />
                </svg>
                Play my year
              </FilePickButton>
              <button type="button" className="btn btn-secondary" onClick={sample}>
                <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                  <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="2" />
                  <path d="M10 8v8l6-4z" fill="currentColor" />
                </svg>
                Watch a sample
              </button>
            </div>
            <div className={styles.finePrint}>
              <p id="file-note" className={styles.assure}>
                <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                  <path d="M5 9V6a5 5 0 0 1 10 0v3h1v9H4V9h1Zm2 0h6V6a3 3 0 0 0-6 0v3Z" fill="currentColor" />
                </svg>
                <span>
                  <strong>Your file stays on this device.</strong> <Link href="/help">Where do I get my file?</Link>
                </span>
              </p>
              <div id="local-saving">
                <SaveHistoryToggle className={styles.saveHistory} />
                <p className={styles.saveHint}>Anyone using this browser profile can open a saved season.</p>
              </div>
            </div>
            {storageNote && <p className="notice" role="status">{storageNote}</p>}
            {sampleError && (
              <p className="notice error" role="alert">
                The sample could not load. Check your connection and try again.
              </p>
            )}
            {recap && (
              <p className={styles.resume}>
                <Link href="/recap" className="btn btn-light btn-small" onNavigate={() => dispatch({ type: 'personal/open' })}>
                  Continue watching your {!personal && recap.source === 'sample' ? 'sample ' : ''}season
                </Link>
              </p>
            )}
          </div>
        </section>

        <HomeEpisodes />

        <RatingsBand />

        <section className={`page ${styles.howSection}`} aria-labelledby="how-title">
          <h2 id="how-title" className="row-title">
            How to watch
          </h2>
          <ol className={styles.howList}>
            <li>
              <span className={styles.howNum}>1</span>
              <span className={`${styles.howThumb} ${styles.howThumbA}`} aria-hidden="true">
                <svg viewBox="0 0 48 48">
                  <path d="M24 8v22m-9-9 9 9 9-9M10 36h28" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <div>
                <h3>
                  Get your file <span className={styles.runtime}>2 min</span>
                </h3>
                <p>
                  On Netflix in a browser: Account → Profiles → pick a profile → Viewing activity → <strong>Download all</strong>.
                </p>
              </div>
            </li>
            <li>
              <span className={styles.howNum}>2</span>
              <span className={`${styles.howThumb} ${styles.howThumbB}`} aria-hidden="true">
                <svg viewBox="0 0 48 48">
                  <path d="M14 6h14l8 8v28H14z" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
                  <path d="M20 26h10M20 33h10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
                </svg>
              </span>
              <div>
                <h3>
                  Choose it here <span className={styles.runtime}>10 sec</span>
                </h3>
                <p>Pick the CSV from Downloads or Files. It is read here, in your browser, and never uploaded.</p>
              </div>
            </li>
            <li>
              <span className={styles.howNum}>3</span>
              <span className={`${styles.howThumb} ${styles.howThumbC}`} aria-hidden="true">
                <svg viewBox="0 0 48 48">
                  <path d="M16 10v28l22-14z" fill="currentColor" />
                </svg>
              </span>
              <div>
                <h3>
                  Watch and share <span className={styles.runtime}>1 min</span>
                </h3>
                <p>Play your season with its soundtrack, then save a story, portrait or square poster. You decide where it goes.</p>
              </div>
            </li>
          </ol>
        </section>

        <section className={`page ${styles.rating}`} aria-labelledby="rated-title">
          <span className={styles.ratingBox} aria-hidden="true">
            <span>Rated</span>P
          </span>
          <div>
            <h2 id="rated-title" className={styles.ratingTitle}>
              Rated P for private.
            </h2>
            <p className="muted">
              Your browser reads your history on this device. Manage local saving or clear your saved CSVs and recaps from <Link href="/recap">My season</Link>.{' '}
              <Link href="/privacy">How privacy works</Link>
            </p>
          </div>
        </section>
      </main>
      <SiteFooter />
      <ImportFlow navigateOnReady samplePlaysHere />
      <StoryPlayer />
      {dragging && (
        <div className={importStyles.drop} aria-hidden="true">
          Drop your CSV
        </div>
      )}
    </>
  );
}
