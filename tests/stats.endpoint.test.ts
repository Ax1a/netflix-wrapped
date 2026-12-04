import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hourBucket, readRatings, recordEvent, type D1Database, type Ratings } from '../functions/api/stats';

// node:sqlite stands in for D1, which is SQLite too. Loaded at runtime so the bundler leaves it alone.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

function fakeD1(): D1Database {
  const sql = new DatabaseSync(':memory:');
  const statement = (query: string, values: unknown[] = []) => ({
    bind: (...next: unknown[]) => statement(query, next),
    run: async () => sql.prepare(query).run(...(values as never[])),
    all: async <T,>() => ({ results: sql.prepare(query).all(...(values as never[])) as T[] }),
  });
  return {
    prepare: (query) => statement(query),
    batch: async <T,>(list: { all: <R>() => Promise<{ results: R[] }> }[]) => Promise.all(list.map((s) => s.all<T>())),
  } as D1Database;
}

const NOW = Date.parse('2026-12-04T15:30:00Z');
const HOUR = 60 * 60 * 1000;

function post(event: unknown, { origin = 'https://wrapflix.test', country = 'PH' } = {}) {
  const request = new Request('https://wrapflix.test/api/stats', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) },
    body: JSON.stringify({ event }),
  });
  return Object.assign(request, { cf: { country } });
}

const read = async (db: D1Database, now = NOW) =>
  (await (await readRatings({ request: new Request('https://wrapflix.test/api/stats'), env: { STATS_DB: db } }, now)).json()) as Ratings;

afterEach(() => vi.unstubAllGlobals());

describe('ratings counter endpoint', () => {
  it('counts wraps and posters per hour and country, and reads them back by window', async () => {
    const db = fakeD1();
    const at = (hoursAgo: number, event: string, country: string) => recordEvent({ request: post(event, { country }), env: { STATS_DB: db } }, NOW - hoursAgo * HOUR);

    expect((await at(0, 'wrap', 'PH')).status).toBe(204);
    await at(0, 'wrap', 'PH');
    await at(0, 'poster', 'PH');
    await at(5, 'wrap', 'US');
    await at(24 * 3, 'wrap', 'US');
    await at(24 * 20, 'wrap', 'JP');
    await at(24 * 90, 'wrap', 'T1');
    await at(1, 'wrap', 'XX');

    const ratings = await read(db);
    expect(ratings.available).toBe(true);
    expect(ratings.wraps).toEqual({ hour: 3, day: 4, week: 5, month: 6, total: 7 });
    expect(ratings.posters).toEqual({ hour: 1, day: 1, week: 1, month: 1, total: 1 });
    expect(ratings.countries.hour).toEqual([['PH', 2], ['ZZ', 1]]);
    expect(ratings.countries.week).toEqual([['PH', 2], ['US', 2], ['ZZ', 1]]);
    // Tor and unknown lookups are folded into "elsewhere".
    expect(ratings.countries.total).toEqual([['PH', 2], ['US', 2], ['ZZ', 2], ['JP', 1]]);
  });

  it('rejects other sites, unknown events and missing storage without writing anything', async () => {
    const db = fakeD1();
    expect((await recordEvent({ request: post('wrap', { origin: 'https://elsewhere.example' }), env: { STATS_DB: db } }, NOW)).status).toBe(403);
    expect((await recordEvent({ request: post('wrap', { origin: '' }), env: { STATS_DB: db } }, NOW)).status).toBe(403);
    expect((await recordEvent({ request: post('title: Some Show'), env: { STATS_DB: db } }, NOW)).status).toBe(400);
    expect((await recordEvent({ request: post('wrap'), env: {} }, NOW)).status).toBe(503);
    expect((await read(db)).wraps.total).toBe(0);

    const off = await readRatings({ request: new Request('https://wrapflix.test/api/stats'), env: {} }, NOW);
    expect(await off.json()).toEqual({ available: false });
  });

  it('serves repeat reads from the edge cache for a minute', async () => {
    const store = new Map<string, Response>();
    vi.stubGlobal('caches', {
      default: {
        match: async (key: Request) => store.get(key.url)?.clone(),
        put: async (key: Request, value: Response) => void store.set(key.url, value),
      },
    });
    const db = fakeD1();
    const pending: Promise<unknown>[] = [];
    const context = { request: new Request('https://wrapflix.test/api/stats'), env: { STATS_DB: db }, waitUntil: (p: Promise<unknown>) => void pending.push(p) };

    expect(((await (await readRatings(context, NOW)).json()) as Ratings).wraps.total).toBe(0);
    await Promise.all(pending);
    expect(store.get('https://wrapflix.test/api/stats/cache/v1')?.headers.get('cache-control')).toBe('public, max-age=60');

    await recordEvent({ request: post('wrap'), env: { STATS_DB: db } }, NOW);
    const cached = await readRatings(context, NOW);
    expect(cached.headers.get('cache-control')).toBe('no-store');
    expect(((await cached.json()) as Ratings).wraps.total).toBe(0);
  });

  it('buckets by UTC hour', () => {
    expect(hourBucket(NOW)).toBe('2026-12-04T15');
  });
});
