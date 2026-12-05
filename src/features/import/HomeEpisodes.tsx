'use client';

import { useRouter } from 'next/navigation';
import { useRef } from 'react';
import type { SceneFamily } from '@/domain/story/buildScenes';
import { familyTheme, storyTheme } from '@/rendering/storyThemes';
import { THEMES } from '@/rendering/tokens';
import { useScrollLinkedRow } from '@/components/useScrollLinkedRow';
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
  { family: 'movies', title: 'Feature presentation', blurb: 'Your most-played movies, under the marquee.' },
  { family: 'genre', title: 'Typecast', blurb: 'The genre your movies kept landing in.' },
  { family: 'ranking', title: 'The ensemble', blurb: 'Your most-returned titles, as end credits.' },
  { family: 'playback', title: 'Prime time', blurb: 'When you press play, on a 24-hour dial. Detailed files only.' },
  { family: 'top', title: 'Top of the charts', blurb: 'Your five most-watched shows and movies.' },
  { family: 'poster', title: 'Season finale', blurb: 'Your year on one card, sized for your story or feed.' },
];

export function HomeEpisodes() {
  const personal = useSession((s) => s.personal);
  const year = personal?.year;
  const scenes = scenesFor(year == null ? null : personal?.recap.stats[year], personal?.recap.genres ?? null);
  const section = useRef<HTMLElement>(null);
  const row = useRef<HTMLOListElement>(null);
  const router = useRouter();
  const episodes = scenes.length
    ? scenes.map((scene) => ({ id: scene.id, title: scene.chapter, art: scene.copy.headline, blurb: scene.copy.sub, theme: storyTheme(scene) }))
    : GUIDE.map((item) => ({ id: item.family, title: item.title, art: item.title, blurb: item.blurb, theme: familyTheme(item.family) }));

  useScrollLinkedRow(section, row, episodes.length);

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
