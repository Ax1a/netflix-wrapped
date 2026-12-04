import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequestPost } from '../functions/api/artwork';

const env = { TMDB_READ_ACCESS_TOKEN: 'test-token' };
const movie = { media_type: 'movie', title: 'The Example', poster_path: '/poster.jpg' };
const tv = { media_type: 'tv', name: 'The Example', poster_path: '/series.jpg' };

function lookup(kind = 'any') {
  return new Request('http://localhost/api/artwork', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'The Example', kind }),
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('TMDB artwork endpoint', () => {
  it('returns a poster for an exact match and keeps credentials off the image request', async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ results: [movie, { ...movie, title: 'Almost The Example' }] }))
      .mockResolvedValueOnce(new Response('poster bytes', { headers: { 'Content-Type': 'image/jpeg' } }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await onRequestPost({ request: lookup(), env });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('poster bytes');
    expect(fetchMock.mock.calls[0]?.[0].toString()).toBe('https://api.themoviedb.org/3/search/multi?query=The+Example&include_adult=false');
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual({ Authorization: 'Bearer test-token' });
    expect(fetchMock.mock.calls[1]?.[0]).toBe('https://image.tmdb.org/t/p/w500/poster.jpg');
    expect(fetchMock.mock.calls[1]?.[1]?.headers).toBeUndefined();
  });

  it('leaves ambiguous matches blank and uses TV matches for recognized episodes', async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ results: [movie, tv] }))
      .mockResolvedValueOnce(Response.json({ results: [movie, tv] }))
      .mockResolvedValueOnce(new Response('series bytes', { headers: { 'Content-Type': 'image/jpeg' } }));
    vi.stubGlobal('fetch', fetchMock);

    expect((await onRequestPost({ request: lookup(), env })).status).toBe(404);
    expect((await onRequestPost({ request: lookup('tv'), env })).status).toBe(200);
    expect(fetchMock.mock.calls[2]?.[0]).toBe('https://image.tmdb.org/t/p/w500/series.jpg');
  });

  it('serves repeat lookups from the shared edge cache without calling TMDB again', async () => {
    const store = new Map<string, Response>();
    vi.stubGlobal('caches', {
      default: {
        match: async (key: Request) => store.get(key.url)?.clone(),
        put: async (key: Request, value: Response) => void store.set(key.url, value),
      },
    });
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ results: [movie] }))
      .mockResolvedValueOnce(new Response('poster bytes', { headers: { 'Content-Type': 'image/jpeg' } }))
      .mockResolvedValueOnce(Response.json({ results: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const pending: Promise<unknown>[] = [];
    const waitUntil = (p: Promise<unknown>) => void pending.push(p);

    // First visit: one search and one image request, then both cached.
    expect(await (await onRequestPost({ request: lookup(), env, waitUntil })).text()).toBe('poster bytes');
    await Promise.all(pending);
    expect([...store.keys()]).toEqual(['http://localhost/api/artwork/cache/v1/any/the%20example']);
    expect(store.get('http://localhost/api/artwork/cache/v1/any/the%20example')?.headers.get('cache-control')).toBe('public, max-age=604800');

    // Second visit: straight from the cache, still no-store for the browser.
    const again = await onRequestPost({ request: lookup(), env, waitUntil });
    expect(again.headers.get('cache-control')).toBe('no-store');
    expect(again.headers.get('content-type')).toBe('image/jpeg');
    expect(await again.text()).toBe('poster bytes');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // A title with no match is remembered too, so it is looked up only once.
    expect((await onRequestPost({ request: lookup('tv'), env, waitUntil })).status).toBe(404);
    await Promise.all(pending);
    expect((await onRequestPost({ request: lookup('tv'), env, waitUntil })).status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('makes no upstream request when the host has no token', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);

    expect((await onRequestPost({ request: lookup(), env: {} })).status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
