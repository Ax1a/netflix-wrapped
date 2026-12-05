import { genreNames, type GenreMap } from '@/domain/stats/genres';

/**
 * Movie genres from the host's genre function (functions/api/genres.ts). Each request carries one
 * movie title and nothing else. A few run at a time inside a time budget, so a slow network never
 * holds up the season: titles still waiting when it runs out simply have no genre.
 */

const CONCURRENCY = 6;

let availability: Promise<boolean> | null = null;

function available(): Promise<boolean> {
  availability ??= fetch('/api/genres', { cache: 'no-store' })
    .then(async (r) => r.ok && ((await r.json()) as { available?: unknown }).available === true)
    .catch(() => false)
    .then((ok) => {
      // A network blip should not rule genres out for the rest of the visit.
      if (!ok) availability = null;
      return ok;
    });
  return availability;
}

/**
 * Look up genres for movie titles. Resolves to null when the host has no genre function or nothing
 * answered at all (offline), so a later import can try again; otherwise to the titles that matched.
 */
export async function lookUpGenres(titles: readonly string[], budgetMs = 8000): Promise<GenreMap | null> {
  if (titles.length === 0) return {};
  if (!(await available())) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), budgetMs);
  const map: GenreMap = {};
  let next = 0;
  let answered = 0;

  const run = async () => {
    while (next < titles.length && !controller.signal.aborted) {
      const title = titles[next++]!;
      try {
        const res = await fetch('/api/genres', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title }),
          cache: 'no-store',
          signal: controller.signal,
        });
        if (res.status === 404) answered++;
        if (!res.ok) continue;
        const body = (await res.json()) as { genres?: unknown };
        const names = genreNames(Array.isArray(body.genres) ? body.genres.filter((id): id is number => Number.isInteger(id)) : []);
        if (names.length) map[title] = names;
        answered++;
      } catch {
        // Aborted by the budget, or offline: this title stays without a genre.
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, titles.length) }, run));
  clearTimeout(timer);
  return answered > 0 ? map : null;
}
