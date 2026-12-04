'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { formatRange } from '@/domain/history/dates';
import { deviceTimeZone, listTimeZones } from '@/domain/history/timezone';
import { leadFinding } from '@/domain/story/buildScenes';
import { count, fmt, unitFor } from '@/domain/story/format';
import { storyTheme } from '@/rendering/storyThemes';
import { THEMES } from '@/rendering/tokens';
import { SceneCanvas } from '@/components/SceneCanvas';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import { FilePickButton } from '../import/FilePickButton';
import { ImportFlow, ValidationList } from '../import/ImportFlow';
import { SaveHistoryToggle } from '../import/SaveHistoryToggle';
import { clearEverything, playSample, recompute } from '../import/importer';
import { dispatch, selectStats, store, useScenes, useSession } from './session';
import { StoryPlayer, openStory } from './StoryPlayer';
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
      <p className={styles.kicker}>
        <span className="slate">Off air</span>
      </p>
      <h1 className={styles.h1}>Nothing&rsquo;s on yet.</h1>
      <p className="muted">Choose your viewing-history file to start your season. Local saving lets you reopen your CSV and recap from this browser.</p>
      <SaveHistoryToggle className={styles.toggle} />
      <div className={styles.row}>
        <FilePickButton className="btn btn-play">Play my year</FilePickButton>
        <button type="button" className="btn btn-secondary" onClick={() => void playSample()}>
          Watch a sample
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
      <p className={styles.kicker}>
        <span className="slate">{recap.source === 'sample' ? 'Sample' : 'Your history'}</span>
        <span>{recap.years.length} seasons available</span>
      </p>
      <h1 id="year-title" className={styles.h1}>
        Choose a season
      </h1>
      <p className="muted">
        Selected: Season {selected.year} · recorded {formatRange(selected.first, selected.last)}
        {selected.year >= current ? ' · still airing' : ''}
      </p>
      <fieldset className={styles.years}>
        <legend className="visually-hidden">Years with viewing history</legend>
        {recap.years.map((y) => (
          <label key={y.year} className={styles.yearOption}>
            <input type="radio" name="year" checked={y.year === selected.year} onChange={() => dispatch({ type: 'year/select', year: y.year })} />
            <span className={styles.yearSeason}>Season</span>
            <span className={styles.yearNum}>{y.year}</span>
            <span className={styles.yearMeta}>
              <strong>{y.year >= current ? 'Still airing' : count(y.count, unit.one, unit.many)}</strong>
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
          Watch season {selected.year}
        </button>
      </div>
    </section>
  );
}

/** The billboard's key art: three of the viewer's own episodes, fanned out. */
const KEY_ART = ['streak', 'opener', 'title'];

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
  const art = KEY_ART.map((id) => scenes.find((s) => s.id === id)).filter((s): s is NonNullable<typeof s> => !!s);
  const fan = art.length === 3 ? art : scenes.slice(0, 3);

  return (
    <>
      <section className={`grain ${styles.billboard}`} aria-labelledby="season-title">
        <div className={styles.art} aria-hidden="true">
          <div className={styles.fan}>
            {fan.map((scene, i) => (
              <div key={scene.id} className={styles.fanCard} style={{ '--i': i - 1 } as React.CSSProperties}>
                <SceneCanvas scene={scene} preset="story" theme={THEMES[storyTheme(scene)]} showArtwork />
              </div>
            ))}
          </div>
        </div>
        <div className={styles.shade} aria-hidden="true" />
        <div className={`page ${styles.heroCopy}`}>
          <p className={styles.kicker}>
            <span className="slate">S{String(stats.year).slice(-2)}</span>
            <span>
              {recap.source === 'sample' ? 'Sample season · invented titles' : partial ? `Season ${stats.year} · still airing` : `Season ${stats.year}`}
            </span>
          </p>
          <h1 id="season-title" className={styles.lead}>
            <span className={styles.leadNum}>{lead.value}</span>
            <span className={styles.leadLabel}>{lead.label}</span>
          </h1>
          <p className={styles.leadLine}>{lead.line}</p>
          <p className={styles.meta}>
            <span className={styles.match}>100% you</span>
            <span>{stats.year}</span>
            <span>{count(scenes.length, 'episode', 'episodes')}</span>
            <span className={styles.badge}>CC</span>
          </p>
          <div className={styles.row}>
            <button ref={playBtn} type="button" className="btn btn-play" onClick={() => openStory(0)}>
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                <path d="M6 4v16l14-8z" fill="currentColor" />
              </svg>
              Play
            </button>
            <Link
              href="/studio"
              className="btn btn-secondary"
              onClick={() => dispatch({ type: 'studio/set', patch: { sceneId: 'poster', theme: null, from: 'recap' } })}
            >
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
              </svg>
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

      <section className={styles.rail} aria-labelledby="chapters-title">
        <div className="page">
          <h2 id="chapters-title" className="row-title">
            Episodes
          </h2>
          {recap.source !== 'sample' && <ArtworkOption />}
        </div>
        <ol className={styles.chapters}>
          {scenes.map((scene, i) => (
            <li key={scene.id}>
              <button type="button" className={styles.chapter} onClick={() => openStory(i)}>
                <span className={styles.thumbWrap}>
                  <SceneCanvas scene={scene} preset="story" theme={THEMES[storyTheme(scene)]} className={styles.thumb} showArtwork />
                  <span className={styles.thumbPlay} aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                      <path d="M8 5v14l11-7z" fill="currentColor" />
                    </svg>
                  </span>
                </span>
                <span className={styles.chapterLabel}>
                  <span className="visually-hidden">Play from </span>
                  <span className={styles.chapterE}>E{i + 1}</span> {scene.chapter}
                </span>
              </button>
            </li>
          ))}
        </ol>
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

function ArtworkOption() {
  const artwork = useSession((s) => s.artwork);
  const [checking, setChecking] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  const toggle = async (on: boolean) => {
    setUnavailable(false);
    if (!on) {
      dispatch({ type: 'artwork/set', on: false });
      return;
    }
    const { generation } = store.getState();
    setChecking(true);
    try {
      const response = await fetch('/api/artwork', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (!response.ok || !(await response.json()).available) throw new Error('Artwork unavailable');
      if (store.getState().generation === generation) dispatch({ type: 'artwork/set', on: true });
    } catch {
      setUnavailable(true);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className={styles.artworkOption}>
      <label className={styles.toggle}>
        <input type="checkbox" checked={artwork} disabled={checking} onChange={(event) => void toggle(event.target.checked)} />
        <span>
          <strong>Show movie and TV posters</strong>
          <small>Wrapflix sends the titles used for artwork to TMDB when this is on.</small>
        </span>
      </label>
      {unavailable && <p role="status" className="muted">TMDB artwork is unavailable on this host.</p>}
    </div>
  );
}

function DataControls() {
  const recap = useSession((s) => s.recap)!;
  const note = useSession((s) => s.storageNote);
  const [confirming, setConfirming] = useState(false);
  const [cleared, setCleared] = useState(false);
  const [tz, setTz] = useState(() => recap.settings.timeZone ?? deviceTimeZone());
  const zones = useState(() => listTimeZones())[0];
  const clearBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirming) clearBtn.current?.focus();
  }, [confirming]);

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
          {recap.kind === 'detailed' && recap.sourceFile && (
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
          <SaveHistoryToggle className={styles.toggle} />
          <p className="muted">This browser keeps up to five CSVs and recaps for 30 days. Anyone using this browser profile can open them. Turning off local saving removes saved copies.</p>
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
                This removes the open season from all tabs, deletes the CSV copies and recaps saved by Wrapflix, and turns off local saving.
                The CSV you originally selected stays where it is.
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
