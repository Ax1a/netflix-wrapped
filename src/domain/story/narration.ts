import type { SceneModel } from './buildScenes';
import { count } from './format';

/**
 * The voice-over that opens each episode: a line or two read before the numbers come in, so every
 * stat lands as the answer to a set-up. The finale has none; it is the card itself.
 */
export function narrationFor(scene: SceneModel): string[] {
  switch (scene.family) {
    case 'opener':
      return ['Hey, you.', `You pressed play ${scene.entries >= 50 ? 'a lot' : count(scene.entries, 'time', 'times')} in ${scene.year}.`];
    case 'calendar':
      return ['Some days the remote stayed put…', 'Other days, it didn’t.'];
    case 'streak':
      return ['Consistency is key…', 'And you were on a roll.'];
    case 'months':
      return ['Every year has a peak…', 'Here’s when yours hit.'];
    case 'weekday':
      return ['We looked at your week…', 'One day stood out.'];
    case 'day':
      return ['Then there was that one day…', 'You couldn’t stop.'];
    case 'title':
      return ['Some stories you finish…', 'Some you keep coming back to.'];
    case 'series':
      return ['One series had a hold on you…', 'Episode after episode.'];
    case 'movies':
      return ['Not everything came in seasons…', 'Some nights called for a feature.'];
    case 'genre':
      return ['We checked the movies you played…', 'One genre kept landing the lead.'];
    case 'ranking':
      return ['A lot of titles came back…', 'Some came back more than others.'];
    case 'playback':
      return ['The lights went down…', 'and the screen came on.'];
    case 'top':
      return ['You watched a lot this year…', 'But a few ran the show.'];
    case 'poster':
      return [];
  }
}
