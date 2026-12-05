import type { SceneFamily, SceneModel } from '@/domain/story/buildScenes';
import type { ThemeId } from './tokens';

/**
 * Story pacing: the season runs on the prime-time black-and-red stage, and a few episodes switch
 * mood the way a show changes set: a red-carpet streak, a newsprint TV-guide page, a matinee
 * marathon and late-night screens. The studio starts from the same palette the viewer saw.
 */
const BY_FAMILY: Record<SceneFamily, ThemeId> = {
  opener: 'primetime',
  calendar: 'primetime',
  streak: 'redcarpet',
  months: 'primetime',
  weekday: 'listings',
  day: 'matinee',
  title: 'latenight',
  series: 'primetime',
  movies: 'redcarpet',
  genre: 'listings',
  ranking: 'primetime',
  playback: 'latenight',
  top: 'signature',
  poster: 'primetime',
};

export function storyTheme(scene: SceneModel): ThemeId {
  return BY_FAMILY[scene.family];
}

/** The mood an episode family plays in (for episode guides that have no scene data yet). */
export function familyTheme(family: SceneFamily): ThemeId {
  return BY_FAMILY[family];
}
