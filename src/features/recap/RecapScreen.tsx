'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { formatRange } from '@/domain/history/dates';
import { deviceTimeZone, listTimeZones } from '@/domain/history/timezone';
import { leadFinding } from '@/domain/story/buildScenes';
import { count, fmt, unitFor } from '@/domain/story/format';
import { setRemember } from '@/platform/storage';
import { broadcast } from '@/platform/broadcast';
import { memoryRecap } from '@/platform/storage';
import { storyTheme } from '@/rendering/storyThemes';
import { THEMES } from '@/rendering/tokens';
import { SceneCanvas } from '@/components/SceneCanvas';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import { FilePickButton } from '../import/FilePickButton';
import { ImportFlow, ValidationList } from '../import/ImportFlow';
import { canRecompute, clearEverything, playSample, recompute } from '../import/importer';
import { dispatch, selectStats, store, useScenes, useSession } from './session';
import { StoryPlayer } from './StoryPlayer';
import { HowWeCounted, TextSummary } from './TextSummary';
import styles from './recap.module.css';

export function RecapScreen() {
  const hydrated = useSession((s) => s.hydrated);
  const recap = useSession((s) => s.recap);
  const yearConfirmed = useSession((s) => s.yearConfirmed);

  let body: React.ReactNode;
  if (!hydrated) body = <p className={`page ${styles.loading}`}>Opening your recap…</p>;
  else if (!recap) body = <EmptyRecap />;
  else if (!yearConfirmed) body = <YearChooser />;
  else body = <RecapHome />;

  return (
    <>
      <SiteHeader />
      <main id="main">{body}</main>
      <SiteFooter />
      <ImportFlow navigateOnReady={false} />
      <StoryPlayer />
    </>
  );
}

function EmptyRecap() {
  return (
    <section className={`page ${styles.empty}`}>
      <p className="eyebrow">No recap open</p>
      <h1 className={styles.h1}>Choose a history to begin.</h1>
      <p className="muted">Nothing is stored unless you choose to remember a recap on this device.</p>
      <div className={styles.row}>
        <FilePickButton className="btn btn-primary">Choose my history</FilePickButton>
        <button type="button" className="btn btn-ghost" onClick={() => void playSample()}>
          Play a sample
        </button>
      </div>
    </section>
  );
}

function YearChooser() {
  const recap = useSession((s) => s.recap)!;
  const year = useSession((s) => s.year);
  const unit = unitFor(recap.kind);
  const current = new Date().getFullYear();
  const selected = recap.years.find((y) => y.year === year) ?? recap.years[0]!;
  return (
    <section className={`page ${styles.chooser}`} aria-labelledby="year-title">
      <p className="eyebrow">{recap.source === 'sample' ? 'Sample history' : 'Your history'}</p>
      <h1 id="year-title" className={styles.h1}>
        Choose a year
      </h1>
      <p className="muted">
        Selected: {selected.year} · recorded {formatRange(selected.first, selected.last)}
        {selected.year >= current ? ' · your year so far' : ''}
      </p>
      <fieldset className={styles.years}>
        <legend className="visually-hidden">Years with viewing history</legend>
        {recap.years.map((y) => (
          <label key={y.year} className={styles.yearOption}>
            <input type="radio" name="year" checked={y.year === selected.year} onChange={() => dispatch({ type: 'year/select', year: y.year })} />
            <span className={styles.yearNum}>{y.year}</span>
            <span className={styles.yearMeta}>
              <strong>{y.year >= current ? 'Your year so far' : count(y.count, unit.one, unit.many)}</strong>
              <span>
                {y.year >= current ? `${count(y.count, unit.one, unit.many)} · ` : ''}
                {formatRange(y.first, y.last, true)}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className={styles.row}>
        <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'year/confirm' })}>
          Show my {selected.year}
        </button>
      </div>
    </section>
  );
}

function RecapHome() {
  const recap = useSession((s) => s.recap)!;
  const stats = useSession(selectStats);
  const scenes = useScenes();
  const summaryHeading = useRef<HTMLHeadingElement>(null);
  const playBtn = useRef<HTMLButtonElement>(null);
  if (!stats) return null;

  const current = new Date().getFullYear();
  const partial = stats.year >= current;
  const lead = leadFinding(stats);
  const unit = unitFor(stats.kind);

  return (
    <>
      <section className={`page ${styles.hero}`}>
        <div className={styles.heroCopy}>
          <p className="eyebrow">
            {recap.source === 'sample' ? 'Sample recap · invented titles · ' : ''}
            {partial ? `Your ${stats.year} so far` : `Your ${stats.year}`}
          </p>
          <h1 className={styles.lead}>
            <span className={styles.leadNum}>{lead.value}</span>
            <span className={styles.leadLabel}>{lead.label}</span>
          </h1>
          <p className={styles.leadLine}>{lead.line}</p>
          <div className={styles.row}>
            <button ref={playBtn} type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'player/open', index: 0 })}>
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                <path d="M5 3l12 7-12 7V3Z" fill="currentColor" />
              </svg>
              Play my recap
            </button>
            <Link
              href="/studio"
              className="btn btn-ghost"
              onClick={() => dispatch({ type: 'studio/set', patch: { sceneId: 'poster', theme: null, from: 'recap' } })}
            >
              Make a post
            </Link>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                summaryHeading.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                summaryHeading.current?.focus({ preventScroll: true });
              }}
            >
              View all stats
            </button>
          </div>
          <p className={styles.coverage}>
            {count(stats.entries, unit.one, unit.many)} · recorded {formatRange(stats.firstDate, stats.lastDate)}
            {partial ? ' · the year is not over yet' : ''}
            {recap.kind === 'detailed' && recap.settings.timeZone ? ` · ${recap.settings.timeZone.replaceAll('_', ' ')}` : ''}
          </p>
        </div>
      </section>

      <section className={`page ${styles.rail}`} aria-labelledby="chapters-title">
        <h2 id="chapters-title" className={styles.h2}>
          Chapters
        </h2>
        <ul className={styles.chapters}>
          {scenes.map((scene, i) => (
            <li key={scene.id}>
              <button type="button" className={styles.chapter} onClick={() => dispatch({ type: 'player/open', index: i })}>
                <SceneCanvas scene={scene} preset="story" theme={THEMES[storyTheme(scene)]} className={styles.thumb} />
                <span className={styles.chapterLabel}>
                  <span className="visually-hidden">Play from </span>
                  {scene.chapter}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className={`page ${styles.section}`} aria-labelledby="summary-title">
        <h2 id="summary-title" ref={summaryHeading} tabIndex={-1} className={styles.h2}>
          All stats for {stats.year}
        </h2>
        <TextSummary stats={stats} partial={partial} />
        <HowWeCounted detailed={stats.kind === 'detailed'} />
      </section>

      <DataControls />
    </>
  );
}

function DataControls() {
  const recap = useSession((s) => s.recap)!;
  const remember = useSession((s) => s.remember);
  const note = useSession((s) => s.storageNote);
  const year = useSession((s) => s.year);
  const [confirming, setConfirming] = useState(false);
  const [cleared, setCleared] = useState(false);
  const [tz, setTz] = useState(() => recap.settings.timeZone ?? deviceTimeZone());
  const zones = useState(() => listTimeZones())[0];
  const clearBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirming) clearBtn.current?.focus();
  }, [confirming]);

  const toggleRemember = async (on: boolean) => {
    const s = store.getState();
    const stored = s.recap ? memoryRecap(s.recap.id) : null;
    const ok = await setRemember(on, on && stored && s.recap?.source !== 'sample' ? { recap: stored, validation: s.recap!.validation, year } : undefined);
    dispatch({ type: 'remember/set', on: on && ok, note: on && !ok ? 'This browser did not allow storage, so your recap will only last until you close the tab.' : null });
    broadcast({ type: 'remember', on: on && ok });
  };

  return (
    <section className={`page ${styles.section}`} aria-labelledby="data-title">
      <h2 id="data-title" className={styles.h2}>
        Your data
      </h2>
      <div className={styles.dataGrid}>
        <div className="card stack">
          <h3 className={styles.h3}>Change what you see</h3>
          <div className={styles.row}>
            {recap.years.length > 1 && (
              <button type="button" className="btn btn-ghost btn-small" onClick={() => dispatch({ type: 'year/change' })}>
                Change year
              </button>
            )}
            <FilePickButton className="btn btn-ghost btn-small">Choose another file</FilePickButton>
          </div>
          {recap.kind === 'detailed' && canRecompute(recap.kind) && (
            <div className={styles.tzRow}>
              <label htmlFor="tz-change">Time zone</label>
              <select id="tz-change" value={tz} onChange={(e) => setTz(e.target.value)}>
                {zones.map((z) => (
                  <option key={z} value={z}>
                    {z.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                disabled={tz === recap.settings.timeZone}
                onClick={() => recompute({ profile: recap.settings.profile, timeZone: tz })}
              >
                Recount
              </button>
            </div>
          )}
          {recap.validation && (
            <details className={styles.details}>
              <summary>Import details</summary>
              <ValidationList v={recap.validation} />
              {recap.cache !== 'none' && (
                <p className="muted">
                  {recap.cache === 'remembered'
                    ? 'Reopened from the recap remembered on this device.'
                    : 'Reused the results calculated earlier for this same history on this device.'}
                </p>
              )}
            </details>
          )}
        </div>

        <div className="card stack">
          <h3 className={styles.h3}>Keep or clear</h3>
          <label className={styles.toggle}>
            <input type="checkbox" checked={remember} onChange={(e) => void toggleRemember(e.target.checked)} />
            <span>
              <strong>Remember my recap on this device</strong>
              <small>
                Saves the calculated recap (never your file) in this browser for up to 30 days, so it reopens after a reload. Anyone using this browser profile could see it. Up
                to five recaps are kept.
              </small>
            </span>
          </label>
          {note && <p className="notice">{note}</p>}
          {!confirming ? (
            <button type="button" className="btn btn-danger btn-small" onClick={() => setConfirming(true)}>
              Clear my data
            </button>
          ) : (
            <div className="notice error stack" role="alertdialog" aria-labelledby="clear-q" aria-describedby="clear-d">
              <p id="clear-q">
                <strong>Clear everything?</strong>
              </p>
              <p id="clear-d">
                This removes the open recap in this tab and any other open tab, every recap remembered in this browser, and the remember setting. Your original file is
                not affected. This cannot be undone.
              </p>
              <div className={styles.row}>
                <button
                  ref={clearBtn}
                  type="button"
                  className="btn btn-primary btn-small"
                  onClick={async () => {
                    await clearEverything();
                    setCleared(true);
                  }}
                >
                  Clear my data
                </button>
                <button type="button" className="btn btn-ghost btn-small" onClick={() => setConfirming(false)}>
                  Keep it
                </button>
              </div>
            </div>
          )}
          {cleared && <p role="status">Cleared.</p>}
          <p className="muted">
            {recap.source === 'sample' ? 'This is the sample history with invented titles.' : `${fmt(recap.validation?.accepted ?? 0)} rows read on this device. Nothing was uploaded.`}
          </p>
        </div>
      </div>
    </section>
  );
}
