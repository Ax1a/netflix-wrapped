'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import { useSession } from '../recap/session';
import { FilePickButton } from './FilePickButton';
import { ImportFlow } from './ImportFlow';
import { playSample, startImport } from './importer';
import { SampleTicket } from './SampleTicket';
import importStyles from './import.module.css';
import styles from './home.module.css';

export function HomeScreen() {
  const recap = useSession((s) => s.recap);
  const [dragging, setDragging] = useState(false);
  const [sampleError, setSampleError] = useState(false);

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
        <section className={`page ${styles.hero}`}>
          <div className={styles.copy}>
            <p className="eyebrow">An independent recap for Netflix viewing history</p>
            <h1 className={styles.title}>
              Roll the credits <span>on your year.</span>
            </h1>
            <p className={styles.lede}>
              Choose your viewing-history file and watch a short, animated recap of your year. It ends with a poster sized for stories
              and feed posts.
            </p>
            <div className={styles.actions}>
              <FilePickButton className="btn btn-primary" describedBy="file-note">
                Choose my history
              </FilePickButton>
              <button type="button" className="btn btn-ghost" onClick={sample}>
                Play a sample
              </button>
            </div>
            <p id="file-note" className={styles.assure}>
              <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                <path d="M5 9V6a5 5 0 0 1 10 0v3h1v9H4V9h1Zm2 0h6V6a3 3 0 0 0-6 0v3Z" fill="currentColor" />
              </svg>
              <span>
                <strong>Your file stays on this device.</strong> One CSV up to 10 MB and 50,000 rows.
              </span>
            </p>
            <p>
              <Link href="/help" className={styles.helpLink}>
                Where do I get my file?
              </Link>
            </p>
            {sampleError && (
              <p className="notice error" role="alert">
                The sample could not load. Check your connection and try again.
              </p>
            )}
            {recap && (
              <p className={styles.resume}>
                <Link href="/recap" className="btn btn-light btn-small">
                  Back to your {recap.source === 'sample' ? 'sample ' : ''}recap
                </Link>
              </p>
            )}
          </div>
          <div className={styles.art}>
            <SampleTicket />
          </div>
        </section>

        <section className={`page ${styles.steps}`} aria-labelledby="how-title">
          <h2 id="how-title" className="visually-hidden">
            How it works
          </h2>
          <ol>
            <li>
              <span className={styles.stepNum}>1</span>
              <h3>Download</h3>
              <p>
                On Netflix in a browser: Account → Profiles → pick a profile → Viewing activity → <strong>Download all</strong>.
              </p>
            </li>
            <li>
              <span className={styles.stepNum}>2</span>
              <h3>Choose</h3>
              <p>Pick the CSV from Downloads or Files. It is read here, in your browser, and never uploaded.</p>
            </li>
            <li>
              <span className={styles.stepNum}>3</span>
              <h3>Share</h3>
              <p>Play your recap, then save a story, portrait or square PNG. You decide where it goes.</p>
            </li>
          </ol>
        </section>
      </main>
      <SiteFooter />
      <ImportFlow navigateOnReady />
      {dragging && (
        <div className={importStyles.drop} aria-hidden="true">
          Drop your CSV
        </div>
      )}
    </>
  );
}
