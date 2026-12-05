'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { copyFor } from '@/domain/story/buildScenes';
import { soundtrack } from '@/platform/audio';
import { ensureFonts, paintScaled, storyDrawing } from '@/rendering/canvas';
import { WIPE_MS, storyLength } from '@/rendering/story';
import { storyLook, storyTheme } from '@/rendering/storyThemes';
import { SLIDE } from '@/rendering/tokens';
import { dispatch, store, useScenes, useSession } from './session';
import { usePosterArtwork } from './usePosterArtwork';
import { WrapPicker } from './WrapPicker';
import styles from './player.module.css';

/** Autoplay stays at least this long on an episode, and longer than its narration plus a pause to read. */
const AUTOPLAY_MS = 7000;
const READ_MS = 2200;

function subscribeReducedMotion(cb: () => void) {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
const getReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Open the story from a click or key handler. Unlocking audio here, inside the gesture, is what
 * lets the soundtrack start by itself when the player appears.
 */
export function openStory(index?: number) {
  if (store.getState().player.sound) soundtrack.unlock();
  dispatch({ type: 'player/open', index });
}

const Icon = {
  back: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  play: <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none" />,
  pause: <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" stroke="none" />,
  replay: <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" />,
  skip: <path d="M5 5l8 7-8 7zM17 5v14" fill="currentColor" />,
  soundOn: (
    <>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
    </>
  ),
  soundOff: (
    <>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
      <path d="M16 9.5l5 5M21 9.5l-5 5" />
    </>
  ),
};

function Svg({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

/**
 * The story (plan §3 storyboard and motion), dressed as a streaming watch screen: each chapter is an
 * episode of the viewer's season. Manual by default, optional autoplay with at least seven seconds
 * per episode, visible controls with accessible names, and gestures only as shortcuts. The soundtrack
 * starts with the story and can be muted at any time.
 */
export function StoryPlayer() {
  const scenes = useScenes();
  const player = useSession((s) => s.player);
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const animation = useRef<{ scene: (typeof scenes)[number]; start: number; from: string | null } | null>(null);
  /** The colour on screen, so the next slide can wipe in over it. */
  const shown = useRef<string | null>(null);
  const nextBtn = useRef<HTMLButtonElement>(null);
  const [width, setWidth] = useState(0);
  const [soundNote, setSoundNote] = useState<string | null>(null);
  const reduced = useSyncExternalStore(subscribeReducedMotion, getReducedMotion, () => false);
  const pointer = useRef<{ x: number; y: number } | null>(null);

  const last = scenes.length - 1;
  const index = Math.min(player.index, Math.max(0, last));
  const scene = scenes[index];
  const artwork = usePosterArtwork(scene, player.open);
  const look = storyLook(scene?.family ?? 'opener');
  const finale = scene?.family === 'poster';
  const dwell = scene ? Math.max(AUTOPLAY_MS, storyLength(scene) + READ_MS) : AUTOPLAY_MS;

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

  // The soundtrack starts with the story when sound is on (the default).
  useEffect(() => {
    if (!player.open) return;
    if (!store.getState().player.sound) return;
    let live = true;
    void soundtrack.start(store.getState().player.volume).then((ok) => {
      if (!live) return;
      if (ok) {
        setSoundNote(null);
        soundtrack.cue(store.getState().player.index >= last ? 'finale' : 'episode');
      } else {
        dispatch({ type: 'player/sound', on: false });
        setSoundNote('Tap the speaker to play the soundtrack.');
      }
    });
    return () => {
      live = false;
    };
    // Only when the story opens; toggling is handled by the speaker button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.open]);

  // The stage only exists once there is a scene, so observe it when one appears.
  const hasScene = !!scene;
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasScene]);

  // Play the slide's timeline: the wipe, the narration beats and the reveal. Reduced motion shows the
  // settled frame at once, with no wipe.
  useEffect(() => {
    if (!player.open) {
      animation.current = null;
      shown.current = null;
      return;
    }
    if (!scene) return;
    if (scene.family === 'poster') {
      animation.current = null;
      shown.current = SLIDE.black;
      return;
    }
    if (!canvas.current || !width) return;
    let raf = 0;
    let cancelled = false;
    void ensureFonts().then(() => {
      if (cancelled) return;
      if (animation.current?.scene !== scene) animation.current = { scene, start: performance.now(), from: shown.current };
      const { start, from } = animation.current;
      const length = storyLength(scene) + WIPE_MS;
      const frame = (now: number) => {
        if (cancelled || !canvas.current) return;
        const ms = reduced ? Infinity : now - start;
        paintScaled(canvas.current, storyDrawing(scene, ms, false, reduced ? null : from), width, artwork);
        shown.current = storyLook(scene.family).bg;
        if (ms < length) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [player.open, scene, width, reduced, artwork]);

  // Optional autoplay: at least seven seconds per episode; stops at the finale.
  useEffect(() => {
    if (!player.open || !player.autoplay) return;
    if (index >= last) {
      dispatch({ type: 'player/autoplay', on: false });
      return;
    }
    const id = setTimeout(() => dispatch({ type: 'player/goto', index: index + 1 }), dwell);
    return () => clearTimeout(id);
  }, [player.open, player.autoplay, index, last, dwell]);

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

  // A channel-flip cue marks each new episode while sound is on.
  const prevIndex = useRef(index);
  useEffect(() => {
    if (prevIndex.current === index) return;
    prevIndex.current = index;
    if (player.open && player.sound) soundtrack.cue(index === last ? 'finale' : 'episode');
  }, [index, last, player.open, player.sound]);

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
    soundtrack.unlock();
    const ok = await soundtrack.start(player.volume);
    setSoundNote(ok ? null : 'Sound could not start in this browser. The recap works without it.');
    dispatch({ type: 'player/sound', on: ok });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (e.key === 'ArrowRight' && tag !== 'INPUT') {
      e.preventDefault();
      go(index + 1);
    } else if (e.key === 'ArrowLeft' && tag !== 'INPUT') {
      e.preventDefault();
      go(index - 1);
    } else if (e.key === ' ' && tag !== 'BUTTON' && tag !== 'INPUT') {
      e.preventDefault();
      dispatch({ type: 'player/autoplay', on: !player.autoplay });
    } else if ((e.key === 'm' || e.key === 'M') && tag !== 'INPUT') {
      void toggleSound();
    }
  };

  // Tap the left third for Back, elsewhere for Next; horizontal swipes do the same.
  const onPointerDown = (e: React.PointerEvent) => {
    pointer.current = finale ? null : { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const start = pointer.current;
    pointer.current = null;
    if (!start || !stage.current || finale) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) return go(dx < 0 ? index + 1 : index - 1);
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      const rect = stage.current.getBoundingClientRect();
      go(e.clientX - rect.left < rect.width * 0.3 ? index - 1 : index + 1);
    }
  };

  const copy = scene ? copyFor(scene, false) : null;
  const yy = scene ? String(scene.year).slice(-2) : '';
  const ep = String(index + 1).padStart(2, '0');

  return (
    <dialog
      ref={dialog}
      className={styles.player}
      aria-label="Your recap story"
      style={{ '--mood': look.bg } as React.CSSProperties}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={onKeyDown}
    >
      <div className={styles.ambient} aria-hidden="true" />
      {scene && copy && (
        <div className={styles.frame}>
          <div className={styles.top}>
            <button type="button" className={styles.iconBtn} onClick={close} aria-label="Close the story">
              <Svg>{Icon.back}</Svg>
            </button>
            <p className={styles.now}>
              <span className="slate">{`S${yy} · E${ep}`}</span>
              <span className={styles.nowText}>
                <span className={styles.nowShow}>Your {scene.year}</span>
                <span className={styles.nowEp}>{scene.chapter}</span>
              </span>
            </p>
          </div>

          <div className={styles.stageRow}>
            <button type="button" className={`${styles.side} ${styles.sidePrev}`} onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous episode">
              <Svg>{Icon.back}</Svg>
            </button>
            <div
              ref={stage}
              className={styles.stage}
              data-finale={finale || undefined}
              style={{ '--seg': finale ? SLIDE.white : look.ink } as React.CSSProperties}
              onPointerDown={onPointerDown}
              onPointerUp={onPointerUp}
            >
              {scene.family === 'poster' ? (
                <WrapPicker scene={scene} />
              ) : (
                <canvas ref={canvas} className={styles.canvas} role="img" aria-label={`${copy.headline} ${copy.sub}`} />
              )}
              <ol className={styles.progress} aria-label="Episodes" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
                {scenes.map((s, i) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      className={styles.segment}
                      data-state={i < index ? 'done' : i === index ? 'current' : 'todo'}
                      data-auto={i === index && player.autoplay ? 'on' : undefined}
                      style={{ '--auto-ms': `${dwell}ms` } as React.CSSProperties}
                      aria-current={i === index ? 'step' : undefined}
                      aria-label={`Episode ${i + 1} of ${scenes.length}: ${s.chapter}`}
                      onClick={() => go(i)}
                    >
                      <span />
                    </button>
                  </li>
                ))}
              </ol>
            </div>
            <button type="button" className={`${styles.side} ${styles.sideNext}`} onClick={() => go(index + 1)} disabled={index === last} aria-label="Next episode">
              <Svg>{Icon.next}</Svg>
            </button>
          </div>

          <p className="visually-hidden" aria-live="polite">
            {`Episode ${index + 1} of ${scenes.length}, ${scene.chapter}. ${copy.description}`}
          </p>

          <div className={styles.bottom}>
            <div className={styles.controls}>
              <div className={styles.group}>
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => dispatch({ type: 'player/autoplay', on: !player.autoplay })}
                  aria-pressed={player.autoplay}
                  aria-label={player.autoplay ? 'Pause autoplay' : 'Autoplay the episodes'}
                  title={player.autoplay ? 'Pause' : 'Autoplay'}
                  disabled={index === last && !player.autoplay}
                >
                  <Svg>{player.autoplay ? Icon.pause : Icon.play}</Svg>
                </button>
                <button type="button" className={styles.iconBtn} onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous episode" title="Previous episode">
                  <Svg>{Icon.back}</Svg>
                </button>
                <button type="button" className={`${styles.iconBtn} ${styles.sound}`} onClick={() => void toggleSound()} aria-pressed={player.sound} aria-label={player.sound ? 'Mute the soundtrack' : 'Play the soundtrack'} title={player.sound ? 'Mute (M)' : 'Sound on (M)'}>
                  <Svg>{player.sound ? Icon.soundOn : Icon.soundOff}</Svg>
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
                      style={{ '--fill': `${player.volume * 100}%` } as React.CSSProperties}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        soundtrack.setVolume(v);
                        dispatch({ type: 'player/volume', volume: v });
                      }}
                    />
                  </label>
                )}
                <span className={styles.counter} aria-hidden="true">
                  E{index + 1}
                  <span> / {scenes.length}</span>
                </span>
              </div>

              <div className={styles.group}>
                {index < last ? (
                  <button ref={nextBtn} type="button" className={styles.nextEp} onClick={() => go(index + 1)}>
                    <Svg>{Icon.skip}</Svg>
                    Next episode
                  </button>
                ) : (
                  <button ref={nextBtn} type="button" className={styles.nextEp} onClick={() => go(0)}>
                    <Svg>{Icon.replay}</Svg>
                    Watch again
                  </button>
                )}
                <button type="button" className={styles.post} onClick={makePost}>
                  {finale ? 'More sizes' : 'Make a post'}
                </button>
              </div>
            </div>
            {soundNote && (
              <p className={styles.note} role="status">
                {soundNote}
              </p>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
