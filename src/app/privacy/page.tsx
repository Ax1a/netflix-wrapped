import type { Metadata } from 'next';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import styles from '../content.module.css';
import { PAGES, pageMetadata } from '../seo';

export const metadata: Metadata = pageMetadata(PAGES.privacy);

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className={`page ${styles.content}`}>
        <p className="eyebrow">Privacy</p>
        <h1 className={styles.h1}>Your file stays on this device.</h1>

        <section className={styles.card}>
          <h2>What happens to your history</h2>
          <ul className={styles.steps}>
            <li>Your browser reads the CSV, generates the recap and keeps your file, profile names, viewing dates and file fingerprints on your device.</li>
            <li>
              Finishing a season adds one to a public counter with no details about you or your history. See <a href="#ratings">the ratings counter</a>.
            </li>
            <li>
              To show movie and TV posters, Wrapflix sends the names of the few titles featured in your episodes to its host, which looks them up on TMDB. Nothing
              else from your file goes with them. The host keeps a shared copy of each poster for up to seven days, stored by title alone with nothing that
              identifies you. The sample never looks anything up.
            </li>
            <li>
              To find your most-watched genre, Wrapflix sends the names of up to 150 of your most-played movies to its host, one title per request, and the host looks
              up each movie’s genres on TMDB. No dates, counts, series or profile details go with them. The host keeps a shared copy of each title’s genres for up to 30
              days, stored by title alone. The genres are saved with your recap on this device. The sample uses its own built-in genres.
            </li>
            <li>A background worker counts the CSV rows and releases them when your recap is ready.</li>
          </ul>
        </section>

        <section className={styles.card}>
          <h2>What is stored, and for how long</h2>
          <ul className={styles.steps}>
            <li>
              With <strong>Save my CSV and recap in this browser</strong> enabled, Wrapflix keeps a local copy of your CSV and recap for up to 30 days, with at most five
              recaps kept. Anyone using the same browser profile can open them. The sample is available for the current session.
            </li>
            <li>Turn local saving off before choosing a file to keep the CSV and recap in tab memory only. Turning it off also removes previously saved copies.</li>
            <li>
              <strong>Clear my data</strong> stops any reading in progress, empties memory and browser storage, turns local saving off, and tells your other open tabs of this
              site to drop their recap too.
            </li>
          </ul>
        </section>

        <section className={styles.card}>
          <h2>Sharing</h2>
          <ul className={styles.steps}>
            <li>Posters are created on your device. Sharing opens your device’s own share sheet, and you choose where the image goes.</li>
            <li>Turn off “Show title names” in the studio to use totals and aggregate captions. Check the preview and caption before sharing.</li>
            <li>Profile names and file names are never printed on posters.</li>
          </ul>
        </section>

        <section id="ratings" className={styles.card} aria-labelledby="ratings-heading">
          <h2 id="ratings-heading">The ratings counter</h2>
          <ul className={styles.steps}>
            <li>
              Home shows how many seasons have been wrapped and posters saved. When you finish a season from your own file, or save or share its poster, your browser
              sends one word to the host: “wrap” or “poster”. The sample is never counted.
            </li>
            <li>
              The host adds one to an hourly total for your country, as worked out by its network from your connection. It keeps only those totals: no IP address, cookie,
              account, title, statistic or file detail, so a count cannot be traced back to you.
            </li>
            <li>A file counts once per tab. Opening a season you saved earlier does not count again.</li>
            <li>Browsers that send Global Privacy Control or Do Not Track are not counted.</li>
          </ul>
        </section>

        <p className="muted">Wrapflix is an independent, unofficial fan project. It is not affiliated with, sponsored by or endorsed by Netflix, Inc.</p>
      </main>
      <SiteFooter />
    </>
  );
}
