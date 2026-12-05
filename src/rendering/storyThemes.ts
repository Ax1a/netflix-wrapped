import type { SceneFamily, SceneModel } from '@/domain/story/buildScenes';
import { SLIDE, type ThemeId } from './tokens';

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

/** How an episode looks in the story: its slide colour, ink, highlight and the tilted sticker that rides along. */
export interface StoryLook {
  bg: string;
  ink: string;
  /** Secondary text on the slide. */
  soft: string;
  /** The highlight: big numbers, lit marks. */
  accent: string;
  sticker: string;
}

const LOOKS: Record<SceneFamily, StoryLook> = {
  opener: { bg: SLIDE.red, ink: SLIDE.white, soft: 'rgba(255,255,255,0.82)', accent: SLIDE.ink, sticker: SLIDE.cream },
  calendar: { bg: SLIDE.blue, ink: SLIDE.white, soft: 'rgba(255,255,255,0.78)', accent: SLIDE.lime, sticker: SLIDE.pink },
  streak: { bg: SLIDE.pink, ink: SLIDE.ink, soft: 'rgba(17,17,17,0.72)', accent: SLIDE.ink, sticker: SLIDE.blue },
  months: { bg: SLIDE.orange, ink: SLIDE.ink, soft: 'rgba(17,17,17,0.72)', accent: SLIDE.ink, sticker: SLIDE.lilac },
  weekday: { bg: SLIDE.lilac, ink: SLIDE.ink, soft: 'rgba(17,17,17,0.7)', accent: SLIDE.ink, sticker: SLIDE.ink },
  day: { bg: SLIDE.lime, ink: SLIDE.ink, soft: 'rgba(17,17,17,0.72)', accent: SLIDE.ink, sticker: SLIDE.pink },
  title: { bg: SLIDE.black, ink: SLIDE.white, soft: 'rgba(255,255,255,0.72)', accent: SLIDE.lime, sticker: SLIDE.cream },
  series: { bg: SLIDE.green, ink: SLIDE.ink, soft: 'rgba(17,17,17,0.72)', accent: SLIDE.ink, sticker: SLIDE.blue },
  ranking: { bg: SLIDE.cream, ink: SLIDE.ink, soft: 'rgba(17,17,17,0.66)', accent: SLIDE.lime, sticker: SLIDE.white },
  playback: { bg: SLIDE.blue, ink: SLIDE.white, soft: 'rgba(255,255,255,0.78)', accent: SLIDE.amber, sticker: SLIDE.orange },
  top: { bg: SLIDE.red, ink: SLIDE.white, soft: 'rgba(255,255,255,0.82)', accent: SLIDE.ink, sticker: SLIDE.cream },
  poster: { bg: SLIDE.black, ink: SLIDE.white, soft: 'rgba(255,255,255,0.72)', accent: SLIDE.lime, sticker: SLIDE.pink },
};

export function storyLook(family: SceneFamily): StoryLook {
  return LOOKS[family];
}
