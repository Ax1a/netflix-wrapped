import type { SceneFamily, SceneModel } from '@/domain/story/buildScenes';
import type { ThemeId } from './tokens';

/**
 * Story pacing (plan §3): dark pauses separate coloured scenes, and quiet title cards alternate with
 * busier calendar scenes. The studio starts from the same palette the viewer saw in the story.
 */
const BY_FAMILY: Record<SceneFamily, ThemeId> = {
  opener: 'auditorium',
  calendar: 'lilac',
  streak: 'auditorium',
  months: 'vermilion',
  day: 'paper',
  title: 'auditorium',
  series: 'lilac',
  ranking: 'paper',
  playback: 'auditorium',
  poster: 'auditorium',
};

export function storyTheme(scene: SceneModel): ThemeId {
  return BY_FAMILY[scene.family];
}
