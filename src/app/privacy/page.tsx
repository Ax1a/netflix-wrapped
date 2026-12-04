import type { Metadata } from 'next';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import styles from '../content.module.css';

export const metadata: Metadata = { title: 'Privacy · After Credits' };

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
            <li>Your browser reads the CSV you choose. It is never uploaded, and this site has no server that could receive it.</li>
            <li>The site only downloads public files: pages, scripts, fonts and the sample history. There are no analytics, ads or session recordings.</li>
            <li>Titles, dates, profile names and fingerprints of your file are never put into web addresses, requests or error reports.</li>
            <li>Raw rows stay inside a background worker while they are counted, and are released as soon as your recap is ready.</li>
          </ul>
        </section>

        <section className={styles.card}>
          <h2>What is stored, and for how long</h2>
          <ul className={styles.steps}>
            <li>By default, nothing is stored. Your recap lives in this tab’s memory and disappears when you close it.</li>
            <li>
              If you turn on <strong>Remember my recap on this device</strong>, the calculated recap (never your file) is saved in this browser’s storage for up to 30 days,
              with at most five recaps kept. Anyone using the same browser profile could open it.
            </li>
            <li>
              <strong>Clear my data</strong> stops any reading in progress, empties memory and browser storage, turns remembering off, and tells your other open tabs of this
              site to drop their recap too.
            </li>
          </ul>
        </section>

        <section className={styles.card}>
          <h2>Sharing</h2>
          <ul className={styles.steps}>
            <li>Posters are created on your device. Sharing opens your device’s own share sheet, and you choose where the image goes.</li>
            <li>Turn off “Show title names” in the studio to replace titles, title art and captions with totals and generic artwork. Check the preview and caption before sharing.</li>
            <li>Profile names and file names are never printed on posters.</li>
          </ul>
        </section>

        <p className="muted">After Credits is an independent project and is not affiliated with Netflix.</p>
      </main>
      <SiteFooter />
    </>
  );
}
