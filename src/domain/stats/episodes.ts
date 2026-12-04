/**
 * Recognized series (plan §2 statistics table). Only explicit, fixture-tested season/episode markers
 * group titles. A colon alone is never enough: "Mission: Impossible" stays a single title.
 *
 *   "North: Season 1: Signal"                  → series "North"
 *   "Salt & Smoke: Limited Series: Episode 2"   → series "Salt & Smoke"
 *   "Star Paths: The Clone Run: Season 2: Dawn" → series "Star Paths: The Clone Run"
 */

const MARKERS: RegExp[] = [
  /^(season|series|temporada|saison|staffel|stagione|seizoen|sezon|säsong|sæson|sesong|kausi|temporada)\s+\d{1,3}$/i,
  /^(limited series|miniseries|mini-series|miniserie|minisérie|serie limitada|série limitée|miniserie)$/i,
  /^(part|parte|partie|teil|deel|volume|vol\.|volumen|book|collection)\s+(\d{1,3}|[ivx]{1,5})$/i,
];

export interface EpisodeMatch {
  series: string;
  marker: string;
  episode: string;
}

export function recognizeEpisode(title: string): EpisodeMatch | null {
  const segments = title.split(': ');
  // A marker must be preceded by a series name and followed by an episode name.
  for (let i = 1; i < segments.length - 1; i++) {
    const seg = segments[i]!.trim();
    if (MARKERS.some((re) => re.test(seg))) {
      const series = segments.slice(0, i).join(': ').trim();
      const episode = segments.slice(i + 1).join(': ').trim();
      if (!series || !episode) return null;
      return { series, marker: seg, episode };
    }
  }
  return null;
}
