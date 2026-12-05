'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { SceneOf } from '@/domain/story/buildScenes';
import { SceneCanvas } from '@/components/SceneCanvas';
import { countEvent } from '@/platform/ratings';
import { renderPng } from '@/rendering/canvas';
import { THEMES } from '@/rendering/tokens';
import { WRAP_ORDER, WRAP_STYLES, type WrapChoice } from '@/rendering/wrap';
import { dispatch, useSession } from './session';
import styles from './player.module.css';

interface Prepared {
  key: string;
  file: File;
  url: string;
}

/**
 * The finale: the year on one card. Swipe or step through four styles, pick a colourway, then save
 * the image or share it. The PNG is prepared ahead of the tap so the share sheet opens inside the
 * gesture; the choice is kept with the studio settings, so "More sizes" opens on the same card.
 */
export function WrapPicker({ scene }: { scene: SceneOf<'poster'> }) {
  const recap = useSession((s) => s.recap);
  const style = useSession((s) => s.studio.wrap);
  const tint = useSession((s) => s.studio.tint);
  const choice = useMemo<WrapChoice>(() => ({ style, tint }), [style, tint]);
  const index = WRAP_ORDER.indexOf(style);
  const tints = WRAP_STYLES[style].tints;
  const key = `${recap?.id ?? ''}|${scene.year}|${style}|${tint}`;

  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const preparedRef = useRef<Prepared | null>(null);
  const swipe = useRef<number | null>(null);

  useEffect(() => {
    let live = true;
    const old = preparedRef.current;
    preparedRef.current = null;
    if (old) URL.revokeObjectURL(old.url);
    queueMicrotask(() => live && setPrepared(null));
    void renderPng({ scene, preset: 'story', theme: THEMES.primetime, hideTitles: false, wrap: { style, tint } })
      .then((blob) => {
        if (!live) return;
        const file = new File([blob], `wrapflix-${scene.year}-${style}.png`, { type: 'image/png' });
        const next = { key, file, url: URL.createObjectURL(blob) };
        preparedRef.current = next;
        setPrepared(next);
        setCanShare(!!navigator.canShare?.({ files: [file] }));
      })
      .catch(() => live && setNote('The image could not be prepared. Try another style.'));
    return () => {
      live = false;
    };
  }, [key, scene, style, tint]);

  useEffect(
    () => () => {
      if (preparedRef.current) URL.revokeObjectURL(preparedRef.current.url);
      preparedRef.current = null;
    },
    [],
  );

  const ready = prepared?.key === key ? prepared : null;
  const pick = (i: number) => {
    const next = WRAP_ORDER[(i + WRAP_ORDER.length) % WRAP_ORDER.length]!;
    dispatch({ type: 'studio/set', patch: { wrap: next, tint: 0 } });
  };
  const counted = () => {
    if (recap?.source !== 'sample') countEvent('poster');
  };
  const share = async () => {
    if (!ready) return;
    try {
      await navigator.share({ files: [ready.file] });
      counted();
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setNote('Sharing did not work here. Save the image instead.');
    }
  };

  return (
    <div className={styles.wrap}>
      <p className={styles.wrapHead}>
        <span>Your season, on one card</span>
        <span aria-hidden="true">Swipe for styles</span>
      </p>

      <div
        className={styles.wrapStage}
        onPointerDown={(e) => {
          swipe.current = e.clientX;
        }}
        onPointerUp={(e) => {
          const start = swipe.current;
          swipe.current = null;
          if (start !== null && Math.abs(e.clientX - start) > 40) pick(index + (e.clientX < start ? 1 : -1));
        }}
      >
        <button type="button" className={styles.wrapArrow} onClick={() => pick(index - 1)} aria-label="Previous card style">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <div className={styles.wrapCard}>
          <SceneCanvas scene={scene} preset="story" theme={THEMES.primetime} wrap={choice} className={styles.wrapCanvas} />
        </div>
        <button type="button" className={styles.wrapArrow} onClick={() => pick(index + 1)} aria-label="Next card style">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>

      <div className={styles.wrapStyles} role="group" aria-label="Card style">
        {WRAP_ORDER.map((id, i) => (
          <button key={id} type="button" className={styles.wrapDot} aria-pressed={i === index} aria-label={`${WRAP_STYLES[id].label} style`} onClick={() => pick(i)}>
            <span />
          </button>
        ))}
        <span className={styles.wrapName} aria-live="polite">
          {WRAP_STYLES[style].label}
        </span>
      </div>

      <fieldset className={styles.wrapTints}>
        <legend className="visually-hidden">Colour</legend>
        {tints.map((t, i) => (
          <label key={t.id} className={styles.wrapTint} title={t.label}>
            <input type="radio" name="wrap-tint" checked={i === tint} onChange={() => dispatch({ type: 'studio/set', patch: { tint: i } })} />
            <span style={{ background: t.swatch }} aria-hidden="true" />
            <span className="visually-hidden">{t.label}</span>
          </label>
        ))}
      </fieldset>

      <div className={styles.wrapActions}>
        {canShare && (
          <button type="button" className={styles.wrapPrimary} onClick={() => void share()} disabled={!ready}>
            Share
          </button>
        )}
        {ready ? (
          <a className={canShare ? styles.wrapSecondary : styles.wrapPrimary} href={ready.url} download={ready.file.name} onClick={counted}>
            Save image
          </a>
        ) : (
          <button type="button" className={canShare ? styles.wrapSecondary : styles.wrapPrimary} disabled>
            Preparing…
          </button>
        )}
      </div>
      {note && (
        <p className={styles.wrapNote} role="status">
          {note}
        </p>
      )}
    </div>
  );
}
