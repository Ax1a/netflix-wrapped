interface Context {
  request: Request;
  env: { TMDB_READ_ACCESS_TOKEN?: string };
  /** Lets a cache write finish after the response has been sent. */
  waitUntil?: (promise: Promise<unknown>) => void;
}

interface SearchResult {
  media_type?: string;
  title?: string;
  original_title?: string;
  name?: string;
  original_name?: string;
  poster_path?: string | null;
}

const headers = { 'Cache-Control': 'no-store' };

/**
 * Shared edge cache. Everyone asking for the same title in the same Cloudflare data centre reuses one
 * TMDB lookup. Keys hold only the normalized title and kind, nothing about the viewer. Browsers still
 * get no-store responses, so nothing is cached on the viewer's device.
 */
const CACHE_VERSION = 'v1';
const POSTER_TTL = 7 * 24 * 60 * 60;
const MISS_TTL = 24 * 60 * 60;

function edgeCache(): Cache | undefined {
  return (globalThis as { caches?: { default?: Cache } }).caches?.default;
}

function cacheKey(request: Request, kind: string, needle: string) {
  return new Request(new URL(`/api/artwork/cache/${CACHE_VERSION}/${kind}/${encodeURIComponent(needle)}`, request.url));
}

function remember(context: Context, cache: Cache | undefined, key: Request, response: Response) {
  if (!cache) return;
  const write = cache.put(key, response).catch(() => {});
  if (context.waitUntil) context.waitUntil(write);
}

function posterResponse(body: ArrayBuffer, contentType: string) {
  return new Response(body, { headers: { ...headers, 'Content-Type': contentType, 'X-Content-Type-Options': 'nosniff' } });
}

const empty =(status: number) => new Response(null, { status, headers });
const normalize = (value: string | undefined) => value?.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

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
  if (!title || title.length > 2048 || !('kind' in query) || (query.kind !== 'tv' && query.kind !== 'any')) return empty(400);

  const needle = normalize(title)!;
  const cache = edgeCache();
  const key = cacheKey(request, query.kind, needle);
  const hit = await cache?.match(key).catch(() => undefined);
  if (hit) {
    if (hit.status === 404) return empty(404);
    const type = hit.headers.get('content-type');
    if (hit.ok && type) return posterResponse(await hit.arrayBuffer(), type);
  }

  const search = new URL('https://api.themoviedb.org/3/search/multi');
  search.searchParams.set('query', title);
  search.searchParams.set('include_adult', 'false');
  const signal = AbortSignal.timeout(7000);

  try {
    const result = await fetch(search, { headers: { Authorization: `Bearer ${env.TMDB_READ_ACCESS_TOKEN}` }, signal });
    if (!result.ok) return empty(503);
    const data = (await result.json()) as { results: SearchResult[] };
    const matches = data.results.filter((item) => {
      if (item.media_type !== 'tv' && (query.kind !== 'any' || item.media_type !== 'movie')) return false;
      return [item.title, item.original_title, item.name, item.original_name].some((name) => normalize(name) === needle);
    });
    const path = matches.length === 1 ? matches[0]?.poster_path : null;
    if (!path || !/^\/[\w.-]+\.(jpg|jpeg|png|webp)$/i.test(path)) {
      // Remember "no single match" for a day so popular unmatched titles don't reach TMDB every time.
      remember(context, cache, key, new Response(null, { status: 404, headers: { 'Cache-Control': `public, max-age=${MISS_TTL}` } }));
      return empty(404);
    }

    const poster = await fetch(`https://image.tmdb.org/t/p/w500${path}`, { signal });
    const contentType = poster.headers.get('content-type');
    if (!poster.ok || !contentType || !/^image\/(jpeg|png|webp)$/i.test(contentType)) return empty(502);
    const bytes = await poster.arrayBuffer();
    remember(context, cache, key, new Response(bytes.slice(0), { headers: { 'Content-Type': contentType, 'Cache-Control': `public, max-age=${POSTER_TTL}` } }));
    return posterResponse(bytes, contentType);
  } catch {
    return empty(503);
  }
}
