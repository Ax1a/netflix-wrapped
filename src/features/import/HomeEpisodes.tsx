'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import type { SceneFamily } from '@/domain/story/buildScenes';
import { familyTheme, storyTheme } from '@/rendering/storyThemes';
import { THEMES } from '@/rendering/tokens';
import { dispatch, scenesFor, useSession } from '../recap/session';
import { openStory } from '../recap/StoryPlayer';
import styles from './home.module.css';

const GUIDE: { family: SceneFamily; title: string; blurb: string }[] = [
  { family: 'opener', title: 'Pilot', blurb: 'Your year opens with every entry, day and title.' },
  { family: 'calendar', title: 'Showing up', blurb: 'A barcode of every day you pressed play.' },
  { family: 'streak', title: 'No days off', blurb: 'Your longest run of back-to-back days.' },
  { family: 'months', title: 'Peak season', blurb: 'The month you watched the most.' },
  { family: 'weekday', title: 'Appointment viewing', blurb: 'Your go-to day, printed like a TV guide.' },
  { family: 'day', title: 'The marathon', blurb: 'Your single biggest day on the couch.' },
  { family: 'title', title: 'On repeat', blurb: 'The title you kept coming back to.' },
  { family: 'series', title: 'Season pass', blurb: 'The series you followed furthest.' },
  { family: 'ranking', title: 'The ensemble', blurb: 'Your most-returned titles, as end credits.' },
  { family: 'playback', title: 'Prime time', blurb: 'When you press play, on a 24-hour dial. Detailed files only.' },
  { family: 'poster', title: 'Season finale', blurb: 'A poster sized for your story or feed.' },
];

export function HomeEpisodes() {
  const personal = useSession((s) => s.personal);
  const year = personal?.year;
  const scenes = scenesFor(year == null ? null : personal?.recap.stats[year]);
  const section = useRef<HTMLElement>(null);
  const row = useRef<HTMLOListElement>(null);
  const router = useRouter();
  const episodes = scenes.length
    ? scenes.map((scene) => ({ id: scene.id, title: scene.chapter, art: scene.copy.headline, blurb: scene.copy.sub, theme: storyTheme(scene) }))
    : GUIDE.map((item) => ({ id: item.family, title: item.title, art: item.title, blurb: item.blurb, theme: familyTheme(item.family) }));

  useEffect(() => {
    const container = section.current;
    const track = row.current;
    if (!container || !track) return;

    const canAnimate = window.matchMedia('(min-width: 900px) and (prefers-reduced-motion: no-preference)');
    let frame = 0;
    let travel = 0;
    let overflow = 0;
    let start = 0;

    const elapsed = () => start - container.getBoundingClientRect().top;
    const rowPosition = (distance: number) => Math.max(0, Math.min(1, distance / travel)) * overflow;

    const update = () => {
      frame = 0;
      if (!travel) return;
      track.scrollLeft = rowPosition(elapsed());
    };
    const onScroll = () => {
      if (!frame && travel) frame = requestAnimationFrame(update);
    };
    const measure = () => {
      container.toggleAttribute('data-scroll-episodes', canAnimate.matches);
      overflow = track.scrollWidth - track.clientWidth;
      // Start with the whole row in view and finish before it reaches the header.
      start = window.innerHeight - container.offsetHeight;
      const distance = start - Math.max(80, window.innerHeight * 0.18);
      travel = canAnimate.matches && overflow > 1 && distance >= 120 ? distance : 0;
      container.toggleAttribute('data-scroll-episodes', travel > 0);
      if (travel) onScroll();
      else track.scrollLeft = 0;
    };
    const keepFocusVisible = (event: FocusEvent) => {
      if (!travel || !(event.target instanceof HTMLElement) || !event.target.matches(':focus-visible')) return;
      const bounds = track.getBoundingClientRect();
      const card = event.target.getBoundingClientRect();
      const left = card.left - bounds.left + track.scrollLeft;
      const right = left + card.width;
      const distance = elapsed();
      const scrollLeft = rowPosition(distance);
      const target = Math.max(right - track.clientWidth + 8, Math.min(scrollLeft, left - 8));
      if (target !== scrollLeft) window.scrollBy({ top: (target / overflow) * travel - distance, behavior: 'instant' });
      onScroll();
    };

    const resize = new ResizeObserver(measure);
    resize.observe(track);
    canAnimate.addEventListener('change', measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', onScroll, { passive: true });
    track.addEventListener('focusin', keepFocusVisible);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      canAnimate.removeEventListener('change', measure);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', onScroll);
      track.removeEventListener('focusin', keepFocusVisible);
      container.removeAttribute('data-scroll-episodes');
    };
  }, [episodes.length]);

  const play = (index: number) => {
    dispatch({ type: 'personal/open' });
    dispatch({ type: 'year/confirm' });
    openStory(index);
    router.push('/recap');
  };

  return (
    <section ref={section} className={styles.rowSection} aria-labelledby="episodes-title">
      <div className="page">
        <h2 id="episodes-title" className="row-title">{scenes.length ? `Episodes in your ${year} season` : 'Episodes in this season'}</h2>
      </div>
      <ol ref={row} role="list" className={styles.episodeRow}>
        {episodes.map((episode, index) => {
          const theme = THEMES[episode.theme];
          const card = (
            <>
              <span className={`grain ${styles.episodeArt}`}>
                <span className={styles.episodeCut} aria-hidden="true" />
                <span className={styles.episodeNum} aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <span className={styles.episodeArtTitle} aria-hidden={!scenes.length}>{episode.art}</span>
              </span>
              <span className={styles.episodeMeta}>
                <span className={styles.episodeE} aria-hidden="true">E{index + 1}</span>
                <strong>{episode.title}</strong>
              </span>
              <span className={styles.episodeBlurb}>{episode.blurb}</span>
            </>
          );
          return (
            <li key={episode.id} className={styles.episode} style={{ '--ep-bg': theme.bg, '--ep-ink': theme.ink, '--ep-lead': theme.lead, '--ep-cut': theme.cut } as React.CSSProperties}>
              {scenes.length ? (
                <button type="button" className={styles.episodeButton} onClick={() => play(index)}>
                  <span className="visually-hidden">{`Play episode ${index + 1}. `}</span>
                  {card}
                </button>
              ) : card}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
