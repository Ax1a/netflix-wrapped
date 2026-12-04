'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { fetchRatings, type Ratings, type RatingsWindow } from '@/platform/ratings';
import styles from './ratings.module.css';

const REFRESH_MS = 60_000;

/** Rows of the box-office board, shortest window first. */
const WINDOW_LABELS: [RatingsWindow, string][] = [
  ['hour', 'Last hour'],
  ['day', 'Today'],
  ['week', '7 days'],
  ['month', '30 days'],
  ['total', 'All time'],
];

/** The split-flap counter always shows at least this many flaps, so small totals still read as a board. */
const MIN_FLAPS = 5;
/** Flap changes per second while the counter rolls up: slow enough to read as flaps, not a blur. */
const FLIPS_PER_SECOND = 14;
const ROLL_MS = 1400;

const number = new Intl.NumberFormat('en');

/** Public ratings, refreshed every minute while the page is visible. Null until loaded or when the counter is off. */
function useRatings() {
  const [ratings, setRatings] = useState<Ratings | null>(null);

  useEffect(() => {
    let controller: AbortController | null = null;
    let timer = 0;
    const load = async () => {
      controller?.abort();
      controller = new AbortController();
      const next = await fetchRatings(controller.signal);
      if (next) setRatings(next);
    };
    const schedule = () => {
      window.clearInterval(timer);
      if (document.visibilityState === 'visible') timer = window.setInterval(load, REFRESH_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void load();
      schedule();
    };
    void load();
    schedule();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      controller?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return ratings;
}

/**
 * Departure-board digits. The first time the board scrolls into view the flaps roll up to the total
 * in visible steps; later updates simply show the new value.
 */
function SplitFlap({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  // Rendered only after the ratings load in the browser, so reading the media query here is safe.
  const [progress, setProgress] = useState(() => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0));
  const rolling = progress < 1;

  useEffect(() => {
    const el = ref.current;
    if (!el || !rolling) return;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      const begin = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - begin) / ROLL_MS);
        // Step instead of sliding, so each change looks like a flap falling.
        setProgress(t < 1 ? Math.floor(t * (ROLL_MS / 1000) * FLIPS_PER_SECOND) / ((ROLL_MS / 1000) * FLIPS_PER_SECOND) : 1);
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
    // Runs once: after the roll-up, new values show as they are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown = Math.round(value * (1 - (1 - progress) ** 3));
  const digits = String(shown).padStart(Math.max(MIN_FLAPS, String(value).length), '0');
  const lead = digits.length - String(shown).length;

  return (
    <span ref={ref} className={styles.flaps} aria-hidden="true">
      {[...digits].map((d, i) => (
        // Keyed by digit so a change remounts the flap and replays its fall.
        <span key={`${i}-${d}`} className={`${styles.flap} ${i < lead ? styles.flapIdle : ''}`}>
          {d}
        </span>
      ))}
    </span>
  );
}

const regionNames = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;

function countryName(code: string) {
  if (code === 'ZZ') return 'Elsewhere';
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

/** Regional-indicator flag for a two-letter code; a globe for "elsewhere". */
function flag(code: string) {
  if (code === 'ZZ') return '🌐';
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

/** "The box office": how many viewers have wrapped their year, on a split-flap board. Hidden when the counter is off. */
export function RatingsBand() {
  const ratings = useRatings();
  if (!ratings) return null;

  const total = ratings.wraps.total;
  const countries = ratings.countries.total;

  return (
    <section className={styles.band} aria-labelledby="ratings-title">
      <div className="page">
        <div className={`grain ${styles.board}`}>
          <div className={styles.headline}>
            <p className={styles.eyebrow}>
              <span className={styles.lamp} aria-hidden="true" />
              Box office
            </p>
            <h2 id="ratings-title" className={styles.title}>
              <span className="visually-hidden">{`${number.format(total)} ${total === 1 ? 'season' : 'seasons'} wrapped with Wrapflix`}</span>
              <SplitFlap value={total} />
              <span className={styles.caption} aria-hidden="true">
                {total > 0 ? (total === 1 ? 'season wrapped with Wrapflix' : 'seasons wrapped with Wrapflix') : 'No seasons yet. Be the first to wrap your year.'}
              </span>
            </h2>
            {countries.length > 0 && (
              <div className={styles.showing}>
                <p className={styles.label}>Now showing in</p>
                <ol className={styles.countries}>
                  {countries.map(([code, n]) => (
                    <li key={code}>
                      <span aria-hidden="true">{flag(code)}</span> {countryName(code)} <span className={styles.countryCount}>{number.format(n)}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>

          <table className={styles.schedule}>
            <caption className="visually-hidden">Seasons wrapped and posters saved, by time window</caption>
            <thead>
              <tr>
                <th scope="col">Showing</th>
                <th scope="col">Seasons</th>
                <th scope="col">Posters</th>
              </tr>
            </thead>
            <tbody>
              {WINDOW_LABELS.map(([w, label]) => (
                <tr key={w} className={w === 'total' ? styles.totalRow : undefined}>
                  <th scope="row">
                    {w === 'hour' && <span className={styles.lamp} aria-hidden="true" />}
                    {label}
                  </th>
                  <td>{number.format(ratings.wraps[w])}</td>
                  <td>{number.format(ratings.posters[w])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className={styles.fine}>
          Counted without accounts, cookies or titles: one tally when a season is made and one when a poster is saved.{' '}
          <Link href="/privacy#ratings">How the ratings work</Link>
        </p>
      </div>
    </section>
  );
}
