/**
 * Public "ratings": how many seasons have been wrapped and how many posters saved.
 *
 * The counter stores only hourly totals per event and country. No IP address, cookie, title, stat or
 * file detail is sent or kept, so a row can never be tied back to a viewer. Country comes from
 * Cloudflare's own lookup of the request and is reduced to a two-letter code.
 */

interface D1Result<T> {
  results: T[];
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  run(): Promise<unknown>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

interface Context {
  request: Request & { cf?: { country?: unknown } };
  env: { STATS_DB?: D1Database };
  waitUntil?: (promise: Promise<unknown>) => void;
}

export const EVENTS = ['wrap', 'poster'] as const;
export type CountedEvent = (typeof EVENTS)[number];
export const WINDOWS = ['hour', 'day', 'week', 'month', 'total'] as const;
export type RatingsWindow = (typeof WINDOWS)[number];

export interface Ratings {
  available: true;
  updatedAt: string;
  wraps: Record<RatingsWindow, number>;
  posters: Record<RatingsWindow, number>;
  /** Top countries by seasons wrapped, per window: [ISO 3166 code or "ZZ", count]. */
  countries: Record<RatingsWindow, [string, number][]>;
}

const noStore = { 'Cache-Control': 'no-store' };
/** The public numbers are shared by everyone, so the edge answers repeat reads for a minute. */
const READ_TTL = 60;
const CACHE_VERSION = 'v1';
const TOP_COUNTRIES = 6;

const SCHEMA = `CREATE TABLE IF NOT EXISTS wrap_counts (
  hour TEXT NOT NULL,
  event TEXT NOT NULL,
  country TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (hour, event, country)
)`;

// Created on first use, so a new D1 database needs no migration step.
const ready = new WeakMap<D1Database, Promise<unknown>>();
function prepared(db: D1Database) {
  let pending = ready.get(db);
  if (!pending) {
    pending = db.prepare(SCHEMA).run();
    pending.catch(() => ready.delete(db));
    ready.set(db, pending);
  }
  return pending;
}

/** UTC hour bucket, e.g. "2026-12-04T15". Buckets sort as text. */
export function hourBucket(time: number) {
  return new Date(time).toISOString().slice(0, 13);
}

function since(now: number): Record<Exclude<RatingsWindow, 'total'>, string> {
  const hours = (n: number) => hourBucket(now - n * 60 * 60 * 1000);
  // "hour" covers the current and the previous bucket, so it never reads as zero on the hour.
  return { hour: hours(1), day: hours(23), week: hours(24 * 7 - 1), month: hours(24 * 30 - 1) };
}

function countryOf(request: Context['request']) {
  const code = request.cf?.country;
  // XX is unknown and T1 is Tor in Cloudflare's lookup; both count as "elsewhere".
  return typeof code === 'string' && /^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'T1' ? code : 'ZZ';
}

const empty = (status: number) => new Response(null, { status, headers: noStore });

export function onRequestGet(context: Context) {
  return readRatings(context, Date.now());
}

export async function readRatings(context: Context, now: number) {
  const { request, env } = context;
  const db = env.STATS_DB;
  if (!db) return Response.json({ available: false }, { headers: noStore });

  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  const key = new Request(new URL(`/api/stats/cache/${CACHE_VERSION}`, request.url));
  const hit = await cache?.match(key).catch(() => undefined);
  if (hit) return new Response(hit.body, { headers: { 'Content-Type': 'application/json', ...noStore } });

  try {
    await prepared(db);
    const from = since(now);
    const sums = WINDOWS.map((w) => (w === 'total' ? 'SUM(count)' : `SUM(CASE WHEN hour >= ?${WINDOWS.indexOf(w) + 1} THEN count ELSE 0 END)`));
    const totals = db
      .prepare(`SELECT event, ${sums.map((sum, i) => `${sum} AS ${WINDOWS[i]}`).join(', ')} FROM wrap_counts GROUP BY event`)
      .bind(from.hour, from.day, from.week, from.month);
    const top = (start: string) =>
      db
        .prepare('SELECT country, SUM(count) AS n FROM wrap_counts WHERE event = ? AND hour >= ? GROUP BY country ORDER BY n DESC, country LIMIT ?')
        .bind('wrap', start, TOP_COUNTRIES);
    const [sumRows, ...countryRows] = await db.batch([totals, top(from.hour), top(from.day), top(from.week), top(from.month), top('')]);

    const zero = () => Object.fromEntries(WINDOWS.map((w) => [w, 0])) as Record<RatingsWindow, number>;
    const ratings: Ratings = { available: true, updatedAt: new Date(now).toISOString(), wraps: zero(), posters: zero(), countries: { hour: [], day: [], week: [], month: [], total: [] } };
    for (const row of (sumRows?.results ?? []) as Record<string, unknown>[]) {
      const target = row.event === 'wrap' ? ratings.wraps : row.event === 'poster' ? ratings.posters : null;
      if (target) for (const w of WINDOWS) target[w] = Number(row[w]) || 0;
    }
    WINDOWS.forEach((w, i) => {
      ratings.countries[w] = ((countryRows[i]?.results ?? []) as { country: string; n: number }[]).map((r) => [r.country, Number(r.n) || 0]);
    });

    const body = JSON.stringify(ratings);
    if (cache) {
      const write = cache.put(key, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${READ_TTL}` } })).catch(() => {});
      context.waitUntil?.(write);
    }
    return new Response(body, { headers: { 'Content-Type': 'application/json', ...noStore } });
  } catch {
    return Response.json({ available: false }, { status: 503, headers: noStore });
  }
}

export function onRequestPost(context: Context) {
  return recordEvent(context, Date.now());
}

export async function recordEvent(context: Context, now: number) {
  const { request, env } = context;
  const db = env.STATS_DB;
  if (!db) return empty(503);
  // Only this site's own pages may add to the count.
  const origin = request.headers.get('origin');
  if (!origin || origin !== new URL(request.url).origin) return empty(403);
  if (Number(request.headers.get('content-length')) > 256) return empty(413);

  const body: unknown = await request.json().catch(() => null);
  const event = body && typeof body === 'object' && 'event' in body ? body.event : null;
  if (!EVENTS.includes(event as CountedEvent)) return empty(400);

  try {
    await prepared(db);
    await db
      .prepare('INSERT INTO wrap_counts (hour, event, country, count) VALUES (?, ?, ?, 1) ON CONFLICT (hour, event, country) DO UPDATE SET count = count + 1')
      .bind(hourBucket(now), event, countryOf(request))
      .run();
    return empty(204);
  } catch {
    return empty(503);
  }
}
