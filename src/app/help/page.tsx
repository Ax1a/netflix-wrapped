import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import styles from '../content.module.css';
import { PAGES, pageMetadata } from '../seo';

export const metadata: Metadata = pageMetadata(PAGES.help);

export default function HelpPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className={`page ${styles.content}`}>
        <p className="eyebrow">Download guide</p>
        <h1 className={styles.h1}>Where do I get my file?</h1>

        <section className={styles.card} aria-labelledby="quick">
          <h2 id="quick">Your profile’s viewing history (recommended)</h2>
          <p>Works on a phone. It takes about a minute.</p>
          <ol className={styles.steps}>
            <li>In a browser, open Netflix and sign in.</li>
            <li>
              Go to <strong>Account</strong> → <strong>Profiles</strong> and choose the profile you want.
            </li>
            <li>
              Open <strong>Viewing activity</strong>.
            </li>
            <li>
              At the bottom of the list, tap <strong>Download all</strong>.
            </li>
            <li>
              Come back here, tap <strong>Choose my history</strong>, and pick the CSV from Downloads or Files. It is often called{' '}
              <code>NetflixViewingHistory.csv</code>, but any name works: we recognize the file by its columns (<code>Title</code>, <code>Date</code>).
            </li>
          </ol>
          <p className={styles.note}>
            The export belongs to the profile you selected. It lists a title and a date for each entry, so it can show your active days, streaks and returning titles,
            but not minutes watched.
          </p>
          <p>
            <a href="https://help.netflix.com/en/node/101917" rel="noreferrer noopener" target="_blank">
              Netflix’s guide to viewing history
            </a>
          </p>
        </section>

        <section className={styles.card} aria-labelledby="hours">
          <h2 id="hours">Want playback hours?</h2>
          <p>
            Netflix can send you a copy of your account data, which includes a detailed viewing-activity file with start times and durations. This takes longer: you request
            it, confirm by email, and download a ZIP when it is ready.
          </p>
          <ol className={styles.steps}>
            <li>
              Request your personal information from Netflix (
              <a href="https://help.netflix.com/en/node/100624/" rel="noreferrer noopener" target="_blank">
                Netflix’s instructions
              </a>
              ).
            </li>
            <li>When the ZIP arrives, open it on your device.</li>
            <li>
              Find the viewing-activity CSV (for example <code>CONTENT_INTERACTION/ViewingActivity.csv</code>) and choose <strong>only that one file</strong>.
            </li>
          </ol>
          <p className={styles.note}>
            The archive also contains unrelated personal information, such as account and device details. Do not choose the ZIP itself, and you never need to share
            anything else from it. Support for the detailed file is in beta: we pick one profile and your time zone, and leave out trailers, hidden rows and autoplay with
            no interaction.
          </p>
        </section>

        <section className={styles.card} aria-labelledby="limits">
          <h2 id="limits">Limits and known gaps</h2>
          <ul className={styles.steps}>
            <li>One UTF-8 CSV at a time, up to 10 MB and 50,000 rows. Titles longer than 2,048 characters are skipped.</li>
            <li>If every date in a file could be day-first or month-first, we ask once which it is.</li>
            <li>A date cannot tell us the order in which titles were played on that day.</li>
            <li>Movie and TV artwork comes from TMDB, in episodes and in saved posters. A title TMDB cannot match, or a poster with title names turned off, uses a plain cover.</li>
            <li>
              Genres also come from TMDB, matched by each movie’s exact title. A movie TMDB cannot match is left out of the genre episode, which shows how many movies
              matched. A movie with several genres counts for each of them.
            </li>
            <li>Posters are PNG images. Animated video export is not available yet.</li>
          </ul>
        </section>

        <p>
          <Link href="/" className="btn btn-primary">
            Choose my history
          </Link>
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
