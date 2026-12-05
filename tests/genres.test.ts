import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequestPost } from '../functions/api/genres';
import { computeYearStats } from '@/domain/stats/computeYearStats';
import { genreNames, moviesToLookUp, tallyGenres } from '@/domain/stats/genres';
import { buildScenes, percent } from '@/domain/story/buildScenes';
import { SAMPLE_GENRES } from '@/features/import/sample';
import { fixture, importText } from './helpers';

const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);

/** A year of invented rows: each [title, plays] pair is logged on that many different days. */
function year(rows: [string, number][]) {
  let i = 0;
  const lines = rows.flatMap(([title, n]) => Array.from({ length: n }, () => `"${title}",${day(i++)}`));
  return computeYearStats(importText(`Title,Date\n${lines.join('\n')}\n`).records, 2026, 'quick')!;
}

describe('movies', () => {
  it('ranks every title without series markers, by entries then days', () => {
    const s = year([
      ['North: Season 1: Dawn', 3],
      ['Harbor', 4],
      ['Anchor', 2],
      ['Night Bus', 4],
      ['Kite', 1],
    ]);
    expect(s.movies.map((m) => [m.title, m.entries, m.rank])).toEqual([
      ['Harbor', 4, 1],
      ['Night Bus', 4, 1],
      ['Anchor', 2, 3],
      ['Kite', 1, 4],
    ]);
  });

  it('features the most-played movies from three up, with title-free hidden copy', () => {
    const s = year([
      ['Harbor', 4],
      ['Anchor', 2],
      ['Kite', 1],
    ]);
    const scene = buildScenes(s, { currentYear: 2027 }).find((x) => x.family === 'movies');
    expect(scene?.family).toBe('movies');
    if (scene?.family !== 'movies') return;
    expect(scene.chapter).toBe('Feature presentation');
    expect(scene.copy.headline).toBe('Harbor was your most-played movie.');
    expect(scene.rows.map((r) => r.title)).toEqual(['Harbor', 'Anchor', 'Kite']);
    for (const text of Object.values(scene.hidden!)) for (const r of scene.rows) expect(text).not.toContain(r.title);

    expect(buildScenes(year([['Harbor', 4], ['Anchor', 2]]), { currentYear: 2027 }).some((x) => x.family === 'movies')).toBe(false);
  });
});

describe('genres', () => {
  it('names TMDB genre ids and drops the TV Movie format', () => {
    expect(genreNames([18, 878, 10770, 18, 999])).toEqual(['Drama', 'Sci-fi']);
  });

  it('weighs each movie by its plays and counts a movie for every genre it has', () => {
    const s = year([
      ['Harbor', 5],
      ['Anchor', 2],
      ['Kite', 2],
      ['Unmatched', 9],
    ]);
    const tally = tallyGenres(s.movies, { Harbor: ['Drama'], Anchor: ['Comedy', 'Drama'], Kite: ['Comedy'] });
    expect(tally.genres.map((g) => [g.genre, g.entries, g.movies, g.rank])).toEqual([
      ['Drama', 7, 2, 1],
      ['Comedy', 4, 2, 2],
    ]);
    expect(tally).toMatchObject({ matchedMovies: 3, matchedEntries: 9, totalMovies: 4, totalEntries: 18 });
  });

  it('breaks a tie on plays by the number of movies, then by name', () => {
    const s = year([
      ['A', 4],
      ['B', 2],
      ['C', 2],
      ['D', 4],
    ]);
    const tally = tallyGenres(s.movies, { A: ['Horror'], B: ['Comedy'], C: ['Comedy'], D: ['Action'] });
    expect(tally.genres.map((g) => [g.genre, g.rank])).toEqual([
      ['Comedy', 1],
      ['Action', 2],
      ['Horror', 2],
    ]);
  });

  it('looks up the most-played movies across the years first, up to a limit', () => {
    const a = year([['Harbor', 1], ['Anchor', 3]]);
    const b = year([['Harbor', 3], ['Kite', 2]]);
    expect(moviesToLookUp([a, b], 2)).toEqual(['Harbor', 'Anchor']);
  });

  it('adds the genre episode only with genre data for at least three movies', () => {
    const s = year([
      ['Harbor', 5],
      ['Anchor', 2],
      ['Kite', 2],
    ]);
    const map = { Harbor: ['Drama'], Anchor: ['Comedy', 'Drama'], Kite: ['Comedy'] };
    const scene = buildScenes(s, { currentYear: 2027, genres: map }).find((x) => x.family === 'genre');
    expect(scene?.family).toBe('genre');
    if (scene?.family !== 'genre') return;
    expect(scene.chapter).toBe('Typecast');
    expect(scene.copy.headline).toBe('Drama was your genre.');
    expect(scene.copy.sub).toBe('In 78% of your movie entries');
    expect(scene.copy.description).toContain('Genres were matched for all 3 movies');

    expect(buildScenes(s, { currentYear: 2027 }).some((x) => x.family === 'genre')).toBe(false);
    expect(buildScenes(s, { currentYear: 2027, genres: { Harbor: ['Drama'], Anchor: ['Drama'] } }).some((x) => x.family === 'genre')).toBe(false);
  });

  it('gives every sample movie a genre, so the sample season always has the episode', () => {
    const sample = importText(fixture('../../public/sample/wrapflix-sample.csv'), { dateOrder: 'mdy' });
    const stats = computeYearStats(sample.records, 2026, 'quick')!;
    for (const m of stats.movies) expect(SAMPLE_GENRES[m.title], m.title).toBeDefined();
    const ids = buildScenes(stats, { currentYear: 2026, genres: SAMPLE_GENRES }).map((x) => x.id);
    expect(ids.indexOf('movies')).toBeGreaterThan(ids.indexOf('title'));
    expect(ids.indexOf('genre')).toBe(ids.indexOf('movies') + 1);
  });

  it('prints shares as whole percentages that never round to 0 or 100', () => {
    expect([percent(0), percent(0.001), percent(0.5), percent(0.996), percent(1)]).toEqual(['0%', '1%', '50%', '99%', '100%']);
  });
});

const env = { TMDB_READ_ACCESS_TOKEN: 'test-token' };

function lookup(title = 'The Example') {
  return new Request('http://localhost/api/genres', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('TMDB genre endpoint', () => {
  it('returns the genre ids of the exact match, the better-known one when a title was remade', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json({
        results: [
          { title: 'The Example', genre_ids: [18], popularity: 3 },
          { title: 'The Example', genre_ids: [28, 53], popularity: 40 },
          { title: 'The Example Returns', genre_ids: [35], popularity: 90 },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await onRequestPost({ request: lookup(), env });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ genres: [28, 53] });
    expect(fetchMock.mock.calls[0]?.[0].toString()).toBe('https://api.themoviedb.org/3/search/movie?query=The+Example&include_adult=false');
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual({ Authorization: 'Bearer test-token' });
  });

  it('answers 404 without an exact match and rejects other origins and bad bodies', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ results: [{ title: 'Almost The Example', genre_ids: [18] }] })));
    expect((await onRequestPost({ request: lookup(), env })).status).toBe(404);

    const foreign = new Request('http://localhost/api/genres', { method: 'POST', headers: { Origin: 'https://elsewhere.example' }, body: JSON.stringify({ title: 'X' }) });
    expect((await onRequestPost({ request: foreign, env })).status).toBe(403);
    expect((await onRequestPost({ request: new Request('http://localhost/api/genres', { method: 'POST', body: '{}' }), env })).status).toBe(400);
    expect((await onRequestPost({ request: lookup(), env: {} })).status).toBe(503);
  });

  it('serves repeat lookups from the shared edge cache, keyed by the title alone', async () => {
    const store = new Map<string, Response>();
    vi.stubGlobal('caches', {
      default: {
        match: async (key: Request) => store.get(key.url)?.clone(),
        put: async (key: Request, value: Response) => void store.set(key.url, value),
      },
    });
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ results: [{ title: 'The Example', genre_ids: [18] }] }))
      .mockResolvedValueOnce(Response.json({ results: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const pending: Promise<unknown>[] = [];
    const waitUntil = (p: Promise<unknown>) => void pending.push(p);

    expect(await (await onRequestPost({ request: lookup(), env, waitUntil })).json()).toEqual({ genres: [18] });
    await Promise.all(pending);
    expect([...store.keys()]).toEqual(['http://localhost/api/genres/cache/v1/the%20example']);
    expect(store.get('http://localhost/api/genres/cache/v1/the%20example')?.headers.get('cache-control')).toBe('public, max-age=2592000');

    const again = await onRequestPost({ request: lookup('  the  EXAMPLE '), env, waitUntil });
    expect(again.headers.get('cache-control')).toBe('no-store');
    expect(await again.json()).toEqual({ genres: [18] });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    expect((await onRequestPost({ request: lookup('Nothing Here'), env, waitUntil })).status).toBe(404);
    await Promise.all(pending);
    expect((await onRequestPost({ request: lookup('Nothing Here'), env, waitUntil })).status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
