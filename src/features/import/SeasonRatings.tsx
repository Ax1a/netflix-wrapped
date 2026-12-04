'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { fetchRatings, type Ratings, type RatingsWindow } from '@/platform/ratings';
import styles from './ratings.module.css';

const REFRESH_MS = 60_000;

const WINDOW_LABELS: [RatingsWindow, string][] = [
  ['hour', 'Last hour'],
  ['day', 'Today'],
  ['week', '7 days'],
  ['month', '30 days'],
  ['total', 'All time'],
];

const number = new Intl.NumberFormat('en');

/** Public ratings, refreshed every minute while the page is visible. Null until loaded or when the counter is off. */
export function useRatings() {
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

function plural(n: number, one: string, many: string) {
  return `${number.format(n)} ${n === 1 ? one : many}`;
}

/** Billboard pill: "● On air · 1,204 seasons wrapped today". */
export function OnAirPill({ ratings }: { ratings: Ratings | null }) {
  if (!ratings || ratings.wraps.total === 0) return null;
  const today = ratings.wraps.day;
  return (
    <p className={styles.pill}>
      <span className={styles.dot} aria-hidden="true" />
      <span className={styles.pillLabel}>On air</span>
      <span>
        {today > 0 ? (
          <>
            <strong>{plural(today, 'season', 'seasons')}</strong> wrapped today
          </>
        ) : (
          <>
            <strong>{plural(ratings.wraps.total, 'season', 'seasons')}</strong> wrapped so far
          </>
        )}
      </span>
    </p>
  );
}

/** Counts up to the value the first time it scrolls into view; later changes simply update. */
function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  // Rendered only after the ratings load in the browser, so reading the media query here is safe.
  const [progress, setProgress] = useState(() => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0));
  const animate = progress < 1;

  useEffect(() => {
    const el = ref.current;
    if (!el || !animate) return;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      const begin = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - begin) / 1100);
        setProgress(t);
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
    // Runs once: after the count-up finishes, new values show as they are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <span ref={ref} aria-hidden="true">
      {number.format(Math.round(value * (1 - (1 - progress) ** 3)))}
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

/** "The ratings": how many viewers have wrapped their year, in Wrapflix's TV-ratings voice. */
export function RatingsBand({ ratings }: { ratings: Ratings | null }) {
  const [range, setRange] = useState<RatingsWindow>('day');
  if (!ratings) return null;

  const wraps = ratings.wraps[range];
  const posters = ratings.posters[range];
  const countries = ratings.countries[range];
  const total = ratings.wraps.total;
  const rangeLabel = WINDOW_LABELS.find(([w]) => w === range)?.[1] ?? '';

  return (
    <section className={`grain ${styles.band}`} aria-labelledby="ratings-title">
      <div className="page">
        <p className={styles.eyebrow}>
          <span className={styles.dot} aria-hidden="true" />
          The ratings are in
        </p>
        <h2 id="ratings-title" className={styles.headline}>
          <span className="visually-hidden">{total > 0 ? `${number.format(total)} viewers have wrapped their Netflix year with Wrapflix` : 'No seasons wrapped yet'}</span>
          <span className={styles.big} aria-hidden="true">
            {total > 0 ? (
              <>
                <CountUp value={total} />
                <span className={styles.plus}>+</span>
              </>
            ) : (
              'Premiere'
            )}
          </span>
          <span className={styles.caption} aria-hidden="true">
            {total > 0 ? 'viewers wrapped their Netflix year' : 'No ratings yet. Be the first to wrap your year.'}
          </span>
        </h2>

        <div className={styles.ranges} role="group" aria-label="Time range">
          {WINDOW_LABELS.map(([w, label]) => (
            <button key={w} type="button" className={styles.range} aria-pressed={range === w} onClick={() => setRange(w)}>
              {w === 'hour' && <span className={styles.dot} aria-hidden="true" />}
              {label}
            </button>
          ))}
        </div>

        <div className={styles.board} aria-live="polite">
          <div className={styles.tile}>
            <p className={styles.tileLabel}>Seasons wrapped</p>
            <p className={styles.tileValue}>{number.format(wraps)}</p>
            <p className={styles.tileNote}>{rangeLabel}</p>
          </div>
          <div className={styles.tile}>
            <p className={styles.tileLabel}>Posters saved</p>
            <p className={styles.tileValue}>{number.format(posters)}</p>
            <p className={styles.tileNote}>{rangeLabel}</p>
          </div>
          <div className={`${styles.tile} ${styles.tileWide}`}>
            <p className={styles.tileLabel}>Watching from</p>
            {countries.length ? (
              <ol className={styles.countries}>
                {countries.map(([code, n]) => (
                  <li key={code}>
                    <span aria-hidden="true">{flag(code)}</span> {countryName(code)} <span className={styles.countryCount}>{number.format(n)}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className={styles.tileNote}>No seasons in this window yet.</p>
            )}
          </div>
        </div>

        <p className={styles.fine}>
          Counted without accounts, cookies or titles: one tally when a season is made and one when a poster is saved.{' '}
          <Link href="/privacy#ratings">How the ratings work</Link>
        </p>
      </div>
    </section>
  );
}
