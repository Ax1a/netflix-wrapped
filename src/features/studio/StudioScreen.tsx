'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { copyFor, type SceneModel } from '@/domain/story/buildScenes';
import { SceneCanvas } from '@/components/SceneCanvas';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import { countEvent } from '@/platform/ratings';
import { renderPng } from '@/rendering/canvas';
import type { PosterArtwork } from '@/rendering/drawing';
import { LAYOUT_VERSION, PRESETS, PRESET_ORDER } from '@/rendering/presets';
import { storyTheme } from '@/rendering/storyThemes';
import { THEMES, THEME_ORDER } from '@/rendering/tokens';
import { WRAP_ORDER, WRAP_STYLES, type WrapChoice } from '@/rendering/wrap';
import { FilePickButton } from '../import/FilePickButton';
import { ImportFlow } from '../import/ImportFlow';
import { SaveHistoryToggle } from '../import/SaveHistoryToggle';
import { playSample } from '../import/importer';
import { dispatch, type Recap, useScenes, useSession } from '../recap/session';
import { sceneArtwork } from '../recap/usePosterArtwork';
import { openStory } from '../recap/StoryPlayer';
import styles from './studio.module.css';

// A slow artwork lookup should not hold the PNG back for long; it falls back to plain covers.
const ARTWORK_WAIT_MS = 8000;

function posterArtFor(scene: SceneModel, recap: Recap, hideTitles: boolean): Promise<PosterArtwork | undefined> {
  if (hideTitles) return Promise.resolve(undefined);
  const timeout = new Promise<undefined>((resolve) => window.setTimeout(() => resolve(undefined), ARTWORK_WAIT_MS));
  return Promise.race([sceneArtwork(scene, recap).catch(() => undefined), timeout]);
}

interface Prepared {
  key: string;
  file: File;
  url: string;
}

/**
 * Export studio (plan §1 and §4): pick a chapter or the year poster, a size, a palette and title
 * visibility; see the real composition; save or share a PNG. The image is prepared ahead of the tap
 * so the share sheet opens within the user gesture, and any settings change invalidates it at once.
 */
export function StudioScreen() {
  const hydrated = useSession((s) => s.hydrated);
  const recap = useSession((s) => s.recap);
  const year = useSession((s) => s.year);
  const studio = useSession((s) => s.studio);
  const scenes = useScenes();
  const router = useRouter();
  const ids = useId();

  const scene = scenes.find((s) => s.id === studio.sceneId) ?? scenes.find((s) => s.id === 'poster') ?? scenes[0];
  const themeId = studio.theme ?? (scene ? storyTheme(scene) : 'primetime');
  const theme = THEMES[themeId];
  const preset = PRESETS[studio.preset];
  const hideTitles = !studio.showTitles;
  const finale = scene?.family === 'poster';
  const finaleWrap = useMemo<WrapChoice>(() => ({ style: studio.wrap, tint: studio.tint }), [studio.wrap, studio.tint]);
  const wrap = finale ? finaleWrap : undefined;
  // The finale leads, as the card most people share; every other episode follows in story order.
  const pages = useMemo(() => [...scenes.filter((s) => s.family === 'poster'), ...scenes.filter((s) => s.family !== 'poster')], [scenes]);
  const strip = useRef<HTMLDivElement>(null);
  const look = finale ? `${studio.wrap}:${studio.tint}` : themeId;
  const key = scene && recap ? [recap.id, year, scene.id, studio.preset, look, hideTitles ? 'hidden' : 'titles', LAYOUT_VERSION].join('|') : '';

  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [status, setStatus] = useState<'idle' | 'preparing' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const preparedRef = useRef<Prepared | null>(null);

  // Prepare the PNG for the current settings; release the previous one immediately.
  useEffect(() => {
    if (!scene || !key || !recap) return;
    let live = true;
    const old = preparedRef.current;
    preparedRef.current = null;
    if (old) URL.revokeObjectURL(old.url);
    // Defer state updates out of the effect body.
    queueMicrotask(() => {
      if (!live) return;
      setPrepared(null);
      setStatus('preparing');
      setMessage(null);
    });
    posterArtFor(scene, recap, hideTitles)
      .then((artwork) => renderPng({ scene, preset: studio.preset, theme, hideTitles, wrap }, artwork))
      .then((blob) => {
        if (!live) return;
        const name = `wrapflix-${scene.year}-${wrap ? wrap.style : scene.id}-${studio.preset}.png`;
        const file = new File([blob], name, { type: 'image/png' });
        const next = { key, file, url: URL.createObjectURL(blob) };
        preparedRef.current = next;
        setPrepared(next);
        setStatus('idle');
        setCanShare(typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [file] }));
      })
      .catch(() => live && setStatus('error'));
    return () => {
      live = false;
    };
  }, [key, scene, recap, studio.preset, theme, hideTitles, attempt, wrap]);

  // Keep the chosen page in view, for example episode 9 when the studio opens from it.
  const sceneId = scene?.id;
  useEffect(() => {
    const row = strip.current;
    const tile = row?.querySelector<HTMLElement>(`[data-page="${sceneId}"]`);
    if (!row || !tile) return;
    // The row is the tiles' offset parent, so offsetLeft is the tile's place along the row.
    const left = tile.offsetLeft;
    if (left < row.scrollLeft || left + tile.offsetWidth > row.scrollLeft + row.clientWidth) {
      row.scrollTo({ left: left - (row.clientWidth - tile.offsetWidth) / 2 });
    }
  }, [sceneId, hydrated, pages.length]);

  // Release the last object URL when leaving the studio.
  useEffect(
    () => () => {
      if (preparedRef.current) URL.revokeObjectURL(preparedRef.current.url);
      preparedRef.current = null;
    },
    [],
  );

  if (!hydrated) {
    return (
      <>
        <SiteHeader />
        <main id="main" className={`page ${styles.empty}`}>
          <p className="muted">Opening the studio…</p>
        </main>
      </>
    );
  }

  if (!recap || !scene) {
    return (
      <>
        <SiteHeader />
        <main id="main" className={`page ${styles.empty}`}>
          <p className={styles.kicker}>
            <span className="slate">Studio</span>
          </p>
          <h1 className={styles.h1}>Nothing to print yet.</h1>
          <p className="muted">Choose your history or play the sample, then come back to make a post.</p>
          <SaveHistoryToggle />
          <div className={styles.row}>
            <FilePickButton className="btn btn-play">Play my year</FilePickButton>
            <button type="button" className="btn btn-secondary" onClick={() => void playSample()}>
              Watch a sample
            </button>
          </div>
        </main>
        <ImportFlow navigateOnReady />
      </>
    );
  }

  const copy = copyFor(scene, hideTitles);
  const ready = prepared?.key === key ? prepared : null;
  // Posters from a viewer's own season add to the public "posters saved" count; the sample does not.
  const countPoster = () => {
    if (recap?.source !== 'sample') countEvent('poster');
  };

  const share = async () => {
    if (!ready) return;
    try {
      await navigator.share({ files: [ready.file] });
      countPoster();
      setMessage('Shared. Pick the app on your device to finish the post.');
    } catch (e) {
      // Cancelling the share sheet just returns to the studio.
      if (!(e instanceof DOMException && e.name === 'AbortError')) setMessage('Sharing did not work here. Use Save PNG instead.');
    }
  };

  const copyCaption = async () => {
    try {
      await navigator.clipboard.writeText(copy.caption);
      setMessage('Caption copied.');
    } catch {
      setMessage('Copy did not work. Select the caption text and copy it yourself.');
    }
  };

  const back = () => {
    if (studio.from === 'story') {
      const i = scenes.findIndex((s) => s.id === scene.id);
      openStory(i >= 0 ? i : 0);
    }
    router.push('/recap');
  };

  return (
    <>
      <SiteHeader />
      <main id="main" className={`page ${styles.studio}`}>
        <div className={styles.head}>
          <button type="button" className="link-button" onClick={back}>
            ← {studio.from === 'story' ? 'Back to the story' : 'Back to your recap'}
          </button>
          <p className={styles.kicker}>
            <span className="slate">Studio</span>
            <span>Poster sizes for stories and feeds</span>
          </p>
          <h1 className={styles.h1}>Make a post</h1>
        </div>

        <fieldset className={styles.pagesField}>
          <legend className={styles.label}>Pick a page</legend>
          <div ref={strip} className={styles.pages}>
            {pages.map((s) => {
              const n = scenes.indexOf(s) + 1;
              return (
                <label key={s.id} className={styles.page} data-page={s.id}>
                  <input
                    type="radio"
                    name={`${ids}-page`}
                    checked={s.id === scene.id}
                    aria-label={`Episode ${n}: ${s.chapter}${s.family === 'poster' ? ', the year poster' : ''}`}
                    onChange={() => dispatch({ type: 'studio/set', patch: { sceneId: s.id, theme: storyTheme(s) } })}
                  />
                  <span className={styles.pageThumb} aria-hidden="true">
                    <SceneCanvas
                      scene={s}
                      preset="story"
                      theme={THEMES[storyTheme(s)]}
                      hideTitles={hideTitles}
                      wrap={s.family === 'poster' ? finaleWrap : undefined}
                      className={styles.pageCanvas}
                    />
                  </span>
                  <span className={styles.pageName} aria-hidden="true">
                    <small>{`E${n}`}</small>
                    {s.chapter}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className={styles.layout}>
          <figure className={`grain ${styles.stagePaper}`} data-preset={studio.preset} style={{ '--mood': finale ? '#0B0B0B' : theme.bg } as React.CSSProperties}>
            <div className={styles.previewWrap} style={{ aspectRatio: `${preset.width} / ${preset.height}` }}>
              <SceneCanvas scene={scene} preset={studio.preset} theme={theme} hideTitles={hideTitles} className={styles.preview} showArtwork wrap={wrap} />
            </div>
            <figcaption className={styles.figcaption}>
              <span className={styles.dims}>
                {preset.label} · {preset.ratio} · {preset.width} × {preset.height} px
              </span>
              <span>{copy.description}</span>
            </figcaption>
          </figure>

          <div className={styles.controls}>
            <fieldset className={styles.field}>
              <legend className={styles.label}>Size</legend>
              <div className={styles.sizes}>
                {PRESET_ORDER.map((id) => {
                  const p = PRESETS[id];
                  return (
                    <label key={id} className={styles.sizeOption}>
                      <input type="radio" name={`${ids}-size`} checked={studio.preset === id} onChange={() => dispatch({ type: 'studio/set', patch: { preset: id } })} />
                      <span className={styles.sizeShape} data-shape={id} aria-hidden="true" />
                      <span>
                        <strong>{p.label}</strong>
                        <small>
                          {p.ratio} · {p.width}×{p.height}
                        </small>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {finale ? (
              <>
                <fieldset className={styles.field}>
                  <legend className={styles.label}>Card style</legend>
                  <div className={styles.styles}>
                    {WRAP_ORDER.map((id) => (
                      <label key={id} className={styles.styleOption}>
                        <input type="radio" name={`${ids}-wrap`} checked={studio.wrap === id} onChange={() => dispatch({ type: 'studio/set', patch: { wrap: id, tint: 0 } })} />
                        <span>{WRAP_STYLES[id].label}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <fieldset className={styles.field}>
                  <legend className={styles.label}>Colour</legend>
                  <div className={styles.tints}>
                    {WRAP_STYLES[studio.wrap].tints.map((t, i) => (
                      <label key={t.id} className={styles.tint} title={t.label}>
                        <input type="radio" name={`${ids}-tint`} checked={studio.tint === i} onChange={() => dispatch({ type: 'studio/set', patch: { tint: i } })} />
                        <span className={styles.tintChip} style={{ background: t.swatch }} aria-hidden="true" />
                        <span className="visually-hidden">{t.label}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </>
            ) : (
            <fieldset className={styles.field}>
              <legend className={styles.label}>Palette</legend>
              <div className={styles.swatches}>
                {THEME_ORDER.map((id) => {
                  const t = THEMES[id];
                  return (
                    <label key={id} className={styles.swatch} title={t.label}>
                      <input type="radio" name={`${ids}-theme`} checked={themeId === id} onChange={() => dispatch({ type: 'studio/set', patch: { theme: id } })} />
                      <span
                        className={styles.swatchChip}
                        style={{ '--sw-bg': t.bg, '--sw-ink': t.ink, '--sw-lead': t.lead, '--sw-cut': t.cut } as React.CSSProperties}
                        aria-hidden="true"
                      >
                        Aa
                      </span>
                      <span className={styles.swatchName}>{t.label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            )}

            <label className={styles.toggle}>
              <input type="checkbox" checked={studio.showTitles} onChange={(e) => dispatch({ type: 'studio/set', patch: { showTitles: e.target.checked } })} />
              <span>
                <strong>Show title names</strong>
                <small>Turn off to use aggregate stats and captions.</small>
              </span>
            </label>

            <div className={styles.actions}>
              {ready ? (
                <a className="btn btn-primary" href={ready.url} download={ready.file.name} onClick={countPoster}>
                  Save PNG
                </a>
              ) : (
                <button type="button" className="btn btn-primary" disabled aria-disabled="true">
                  {status === 'error' ? 'Could not prepare' : 'Preparing…'}
                </button>
              )}
              {canShare && (
                <button type="button" className="btn btn-secondary" onClick={() => void share()} disabled={!ready}>
                  Share image
                </button>
              )}
              {status === 'error' && (
                <button type="button" className="btn btn-ghost" onClick={() => setAttempt((n) => n + 1)}>
                  Try again
                </button>
              )}
            </div>
            <p className={styles.small}>
              {ready ? `${ready.file.name} · ` : ''}Saving or sharing happens on your device. Pick the social app from your share sheet, or upload the saved file there.
            </p>

            <div className={styles.field}>
              <label htmlFor={`${ids}-caption`} className={styles.label}>
                Caption (optional)
              </label>
              <textarea id={`${ids}-caption`} className={styles.caption} readOnly value={copy.caption} rows={3} />
              <button type="button" className="btn btn-ghost btn-small" onClick={() => void copyCaption()}>
                Copy caption
              </button>
            </div>
            {message && (
              <p className="notice" role="status">
                {message}
              </p>
            )}
            <p className={styles.small}>
              Want a different year? <Link href="/recap">Back to your recap</Link>.
            </p>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
