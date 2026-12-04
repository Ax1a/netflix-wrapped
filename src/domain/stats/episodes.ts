/**
 * Recognized series (plan §2 statistics table). Only explicit, fixture-tested season/episode markers
 * group titles. A colon alone is never enough: "Mission: Impossible" stays a single title.
 *
 *   "North: Season 1: Signal"                       → series "North"
 *   "Salt & Smoke: Limited Series: Episode 2"        → series "Salt & Smoke"
 *   "Star Paths: The Clone Run: Season 2: Dawn"      → series "Star Paths: The Clone Run"
 *
 * Netflix also names many seasons instead of numbering them, which real exports show often:
 *
 *   "Black Clover: Black Clover III: Dawn"           → series "Black Clover" (season repeats the name)
 *   "Demon Slayer: Kimetsu no Yaiba: Mugen Train Arc: Ep" → series "Demon Slayer: Kimetsu no Yaiba" (story arc)
 *   "Tomb Raider King: Episode 12"                   → series "Tomb Raider King" (numbered episode)
 */

const MARKERS: RegExp[] = [
  /^(season|series|temporada|saison|staffel|stagione|seizoen|sezon|säsong|sæson|sesong|kausi|temporada)\s+\d{1,3}$/i,
  /^(limited series|miniseries|mini-series|miniserie|minisérie|serie limitada|série limitée|miniserie)$/i,
  /^(part|parte|partie|teil|deel|volume|vol\.|volumen|book|collection)\s+(\d{1,3}|[ivx]{1,5})$/i,
  // Anime seasons are often named for their story arc: "Swordsmith Village Arc".
  /^\S.*\s(arc|saga)$/i,
];

/** A final segment that is only an episode number: "Episode 12", "Ep. 3", "Chapter 4". */
const NUMBERED_EPISODE = /^(episode|ep\.?|chapter|episodio|épisode|episódio|folge|aflevering|odcinek|capítulo)\s+\d{1,4}$/i;

export interface EpisodeMatch {
  series: string;
  marker: string;
  episode: string;
}

/** True when a season label starts with the series name itself: "Black Clover III" in "Black Clover". */
function repeatsSeries(label: string, series: string): boolean {
  const a = label.toLocaleLowerCase();
  const b = series.toLocaleLowerCase();
  return a === b || a.startsWith(`${b} `);
}

export function recognizeEpisode(title: string): EpisodeMatch | null {
  const segments = title.split(': ').map((s) => s.trim());
  const join = (from: number, to: number) => segments.slice(from, to).join(': ');
  const last = segments.length - 1;
  // A marker must be preceded by a series name and followed by an episode name.
  for (let i = 1; i < last; i++) {
    const series = join(0, i);
    if (!series) return null;
    if (MARKERS.some((re) => re.test(segments[i]!))) {
      const episode = join(i + 1, segments.length);
      return episode ? { series, marker: segments[i]!, episode } : null;
    }
    // The season label may itself contain colons ("Cyberpunk: Edgerunners 2"), so try each span.
    for (let j = i; j < last; j++) {
      const marker = join(i, j + 1);
      if (repeatsSeries(marker, series)) {
        const episode = join(j + 1, segments.length);
        return episode ? { series, marker, episode } : null;
      }
    }
  }
  if (last >= 1 && NUMBERED_EPISODE.test(segments[last]!)) {
    const series = join(0, last);
    if (series) return { series, marker: '', episode: segments[last]! };
  }
  return null;
}
