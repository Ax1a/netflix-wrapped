interface Context {
  request: Request;
  env: { TMDB_READ_ACCESS_TOKEN?: string };
  /** Lets a cache write finish after the response has been sent. */
  waitUntil?: (promise: Promise<unknown>) => void;
}

interface MovieResult {
  title?: string;
  original_title?: string;
  genre_ids?: unknown;
  popularity?: number;
}

const headers = { 'Cache-Control': 'no-store' };

/**
 * Movie genres by title, for the genre episode. The browser sends one movie title and nothing else;
 * the answer is TMDB's genre ids for the exact match. Like the poster lookup, the shared edge cache
 * is keyed by the normalized title alone and browsers get no-store responses.
 */
const CACHE_VERSION = 'v1';
const MATCH_TTL = 30 * 24 * 60 * 60;
const MISS_TTL = 24 * 60 * 60;

function edgeCache(): Cache | undefined {
  return (globalThis as { caches?: { default?: Cache } }).caches?.default;
}

function remember(context: Context, cache: Cache | undefined, key: Request, response: Response) {
  if (!cache) return;
  const write = cache.put(key, response).catch(() => {});
  if (context.waitUntil) context.waitUntil(write);
}

const empty = (status: number) => new Response(null, { status, headers });
const normalize = (value: string | undefined) => value?.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const genreIds = (value: unknown) => (Array.isArray(value) ? value.filter((id): id is number => Number.isInteger(id) && id > 0).slice(0, 8) : []);

export function onRequestGet({ env }: Context) {
  return Response.json({ available: Boolean(env.TMDB_READ_ACCESS_TOKEN) }, { headers });
}

export async function onRequestPost(context: Context) {
  const { request, env } = context;
  if (!env.TMDB_READ_ACCESS_TOKEN) return empty(503);
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return empty(403);
  if (Number(request.headers.get('content-length')) > 8192) return empty(413);

  const query: unknown = await request.json().catch(() => null);
  if (!query || typeof query !== 'object' || !('title' in query) || typeof query.title !== 'string') return empty(400);
  const title = query.title.trim();
  if (!title || title.length > 2048) return empty(400);

  const needle = normalize(title)!;
  const cache = edgeCache();
  const key = new Request(new URL(`/api/genres/cache/${CACHE_VERSION}/${encodeURIComponent(needle)}`, request.url));
  const hit = await cache?.match(key).catch(() => undefined);
  if (hit) {
    if (hit.status === 404) return empty(404);
    const cached = (await hit.json().catch(() => null)) as { genres?: unknown } | null;
    if (hit.ok && cached) return Response.json({ genres: genreIds(cached.genres) }, { headers });
  }

  const search = new URL('https://api.themoviedb.org/3/search/movie');
  search.searchParams.set('query', title);
  search.searchParams.set('include_adult', 'false');

  try {
    const result = await fetch(search, { headers: { Authorization: `Bearer ${env.TMDB_READ_ACCESS_TOKEN}` }, signal: AbortSignal.timeout(7000) });
    if (!result.ok) return empty(503);
    const data = (await result.json()) as { results?: MovieResult[] };
    const matches = (data.results ?? []).filter((item) => [item.title, item.original_title].some((name) => normalize(name) === needle));
    // A remake shares its title with the original. Genres rarely differ between them, so the better-known one decides.
    const best = matches.sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))[0];
    const genres = genreIds(best?.genre_ids);
    if (genres.length === 0) {
      remember(context, cache, key, new Response(null, { status: 404, headers: { 'Cache-Control': `public, max-age=${MISS_TTL}` } }));
      return empty(404);
    }
    remember(context, cache, key, Response.json({ genres }, { headers: { 'Cache-Control': `public, max-age=${MATCH_TTL}` } }));
    return Response.json({ genres }, { headers });
  } catch {
    return empty(503);
  }
}
