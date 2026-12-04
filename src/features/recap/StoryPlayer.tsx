'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { copyFor } from '@/domain/story/buildScenes';
import { soundtrack } from '@/platform/audio';
import { drawingFor, ensureFonts, paintScaled } from '@/rendering/canvas';
import { sceneDuration } from '@/rendering/layout';
import { storyTheme } from '@/rendering/storyThemes';
import { THEMES } from '@/rendering/tokens';
import { dispatch, store, useScenes, useSession } from './session';
import styles from './player.module.css';

const AUTOPLAY_MS = 7000;

function subscribeReducedMotion(cb: () => void) {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
const getReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The story (plan §3 storyboard and motion): one finding per scene, manual by default, optional
 * autoplay with at least seven seconds per scene, visible controls with accessible names, and
 * gestures only as shortcuts. Each scene is drawn by the same layout engine as the exported posters.
 */
export function StoryPlayer() {
  const scenes = useScenes();
  const player = useSession((s) => s.player);
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const nextBtn = useRef<HTMLButtonElement>(null);
  const [width, setWidth] = useState(0);
  const [soundNote, setSoundNote] = useState<string | null>(null);
  const reduced = useSyncExternalStore(subscribeReducedMotion, getReducedMotion, () => false);
  const pointer = useRef<{ x: number; y: number } | null>(null);

  const last = scenes.length - 1;
  const index = Math.min(player.index, Math.max(0, last));
  const scene = scenes[index];

  // Open/close the modal dialog with the store.
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (player.open && !d.open) {
      d.showModal();
      nextBtn.current?.focus();
    }
    if (!player.open && d.open) d.close();
  }, [player.open]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Draw the scene, animating toward its still frame. Reduced motion shows the final state at once.
  useEffect(() => {
    if (!player.open || !scene || !canvas.current || !width) return;
    let raf = 0;
    let cancelled = false;
    const theme = THEMES[storyTheme(scene)];
    void ensureFonts().then(() => {
      if (cancelled) return;
      const duration = sceneDuration(scene);
      const start = performance.now();
      const frame = (now: number) => {
        if (cancelled || !canvas.current) return;
        const t = reduced ? 1 : Math.min(1, (now - start) / duration);
        paintScaled(canvas.current, drawingFor({ scene, preset: 'story', theme, hideTitles: false, t }), width);
        if (t < 1) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [player.open, scene, width, reduced]);

  // Optional autoplay: at least seven seconds per scene; stops at the end.
  useEffect(() => {
    if (!player.open || !player.autoplay) return;
    if (index >= last) {
      dispatch({ type: 'player/autoplay', on: false });
      return;
    }
    const id = setTimeout(() => dispatch({ type: 'player/goto', index: index + 1 }), AUTOPLAY_MS);
    return () => clearTimeout(id);
  }, [player.open, player.autoplay, index, last]);

  // Backgrounding pauses autoplay (it stays paused until requested) and silences the soundtrack.
  useEffect(() => {
    if (!player.open) return;
    const onVis = () => {
      if (document.hidden) {
        dispatch({ type: 'player/autoplay', on: false });
        soundtrack.stop(150);
      } else if (store.getState().player.sound) {
        void soundtrack.start(store.getState().player.volume).then((ok) => {
          if (!ok) dispatch({ type: 'player/sound', on: false });
        });
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [player.open]);

  // A short ascending phrase marks each reveal while sound is on.
  useEffect(() => {
    if (player.open && player.sound) soundtrack.cue();
  }, [index, player.open, player.sound]);

  const go = useCallback((i: number) => dispatch({ type: 'player/goto', index: Math.max(0, Math.min(last, i)) }), [last]);

  const close = () => {
    soundtrack.stop();
    dispatch({ type: 'player/close' });
  };

  const makePost = () => {
    if (!scene) return;
    soundtrack.stop();
    dispatch({ type: 'studio/set', patch: { sceneId: scene.id, theme: storyTheme(scene), from: 'story' } });
    dispatch({ type: 'player/close' });
    router.push('/studio');
  };

  const toggleSound = async () => {
    if (player.sound) {
      soundtrack.stop();
      dispatch({ type: 'player/sound', on: false });
      return;
    }
    const ok = await soundtrack.start(player.volume);
    setSoundNote(ok ? null : 'Sound could not start in this browser. The recap works without it.');
    dispatch({ type: 'player/sound', on: ok });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      go(index + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(index - 1);
    } else if (e.key === ' ' && tag !== 'BUTTON' && tag !== 'INPUT') {
      e.preventDefault();
      dispatch({ type: 'player/autoplay', on: !player.autoplay });
    }
  };

  // Tap left third for Back, elsewhere for Next; horizontal swipes do the same.
  const onPointerDown = (e: React.PointerEvent) => {
    pointer.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const start = pointer.current;
    pointer.current = null;
    if (!start || !stage.current) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) return go(dx < 0 ? index + 1 : index - 1);
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      const rect = stage.current.getBoundingClientRect();
      go(e.clientX - rect.left < rect.width * 0.3 ? index - 1 : index + 1);
    }
  };

  const copy = scene ? copyFor(scene, false) : null;

  return (
    <dialog
      ref={dialog}
      className={styles.player}
      aria-label="Your recap story"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={onKeyDown}
    >
      {scene && copy && (
        <div className={styles.frame}>
          <div className={styles.top}>
            <ol className={styles.progress} aria-label="Chapters">
              {scenes.map((s, i) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className={styles.segment}
                    data-state={i < index ? 'done' : i === index ? 'current' : 'todo'}
                    aria-current={i === index ? 'step' : undefined}
                    aria-label={`Chapter ${i + 1} of ${scenes.length}: ${s.chapter}`}
                    onClick={() => go(i)}
                  >
                    <span />
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" className={styles.iconBtn} onClick={close} aria-label="Close recap">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <div className={styles.stageRow}>
            <button type="button" className={`${styles.side} ${styles.sidePrev}`} onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous chapter">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <div ref={stage} className={styles.stage} onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
              <canvas ref={canvas} className={styles.canvas} role="img" aria-label={`${copy.headline} ${copy.sub}`} />
            </div>
            <button type="button" className={`${styles.side} ${styles.sideNext}`} onClick={() => go(index + 1)} disabled={index === last} aria-label="Next chapter">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>

          <p className="visually-hidden" aria-live="polite">
            {`Chapter ${index + 1} of ${scenes.length}, ${scene.chapter}. ${copy.description}`}
          </p>

          <div className={styles.controls}>
            <div className={styles.group}>
              <button type="button" className={styles.ctrl} onClick={() => go(index - 1)} disabled={index === 0}>
                Back
              </button>
              <button
                type="button"
                className={styles.ctrl}
                onClick={() => dispatch({ type: 'player/autoplay', on: !player.autoplay })}
                aria-pressed={player.autoplay}
                disabled={index === last && !player.autoplay}
              >
                {player.autoplay ? 'Pause' : 'Autoplay'}
              </button>
              {index < last ? (
                <button ref={nextBtn} type="button" className={`${styles.ctrl} ${styles.ctrlStrong}`} onClick={() => go(index + 1)}>
                  Next
                </button>
              ) : (
                <button ref={nextBtn} type="button" className={`${styles.ctrl} ${styles.ctrlStrong}`} onClick={() => go(0)}>
                  Replay
                </button>
              )}
            </div>
            <div className={styles.group}>
              <button type="button" className={styles.ctrl} onClick={() => void toggleSound()} aria-pressed={player.sound}>
                {player.sound ? 'Sound on' : 'Sound off'}
              </button>
              {player.sound && (
                <label className={styles.volume}>
                  <span className="visually-hidden">Volume</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={player.volume}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      soundtrack.setVolume(v);
                      dispatch({ type: 'player/volume', volume: v });
                    }}
                  />
                </label>
              )}
              <button type="button" className={`${styles.ctrl} ${styles.ctrlPost}`} onClick={makePost}>
                {scene.family === 'poster' ? 'Save my poster' : 'Make a post'}
              </button>
            </div>
          </div>
          {soundNote && (
            <p className={styles.note} role="status">
              {soundNote}
            </p>
          )}
        </div>
      )}
    </dialog>
  );
}
