'use client';

import { useEffect, useState } from 'react';
import type { SceneModel } from '@/domain/story/buildScenes';
import { recognizeEpisode } from '@/domain/stats/episodes';
import type { PosterArtwork } from '@/rendering/drawing';
import { type Recap, useSession } from './session';

// Keep decoded posters and pending requests in memory for the lifetime of this recap.
const caches = new WeakMap<Recap, Map<string, Promise<ImageBitmap | null>>>();

// Asked once per page load: hosts without the artwork function (`pnpm dev`, a static mirror) get plain covers.
let availability: Promise<boolean> | null = null;

function artworkAvailable(): Promise<boolean> {
  availability ??= fetch('/api/artwork', { cache: 'no-store', signal: AbortSignal.timeout(5000) })
    .then(async (response) => response.ok && (await response.json()).available === true)
    .catch(() => false)
    .then((ok) => {
      // A network blip should not turn posters off for the rest of the visit.
      if (!ok) availability = null;
      return ok;
    });
  return availability;
}

/** The titles a scene shows on covers, and whether each one is known to be a series. */
function titlesFor(scene: SceneModel): [title: string, series: boolean][] {
  switch (scene.family) {
    case 'day': return scene.titles.slice(0, 4).map((t) => [t, false]);
    case 'title': return [[scene.title, false]];
    case 'series': return [[scene.series, true]];
    case 'top': return scene.rows.map((r) => [r.title, r.kind === 'series']);
    case 'movies': return scene.rows.map((r) => [r.title, false]);
    case 'poster': return scene.featured ? [[scene.featured.title, false]] : [];
    default: return [];
  }
}

async function requestPoster(title: string, kind: 'tv' | 'any'): Promise<Response> {
  return fetch('/api/artwork', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, kind }),
    cache: 'no-store',
  });
}

function loadPoster(cache: Map<string, Promise<ImageBitmap | null>>, label: string, series: boolean) {
  const episode = recognizeEpisode(label);
  const title = episode?.series ?? label;
  const kind = series || episode ? 'tv' : 'any';
  const key = `${kind}:${title}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const pending = (async () => {
    let response = await requestPoster(title, kind);
    // An episode Netflix labels without a season ("Gachiakuta: Penta") is still worth one try under its show name.
    const cut = title.lastIndexOf(': ');
    if (response.status === 404 && cut > 0) response = await requestPoster(title.slice(0, cut), 'tv');
    if (response.ok) return createImageBitmap(await response.blob());
    if (response.status !== 404) cache.delete(key);
    return null;
  })().catch(() => {
    cache.delete(key);
    return null;
  });
  if (cache.size >= 48) cache.delete(cache.keys().next().value!);
  cache.set(key, pending);
  return pending;
}

/**
 * Look up TMDB posters for the titles a scene features, keyed by the title as the layout prints it.
 * Resolves to undefined when the host has no artwork function or nothing matched. Only title names
 * leave the device (plan §5).
 */
export async function sceneArtwork(scene: SceneModel, recap: Recap): Promise<PosterArtwork | undefined> {
  if (recap.source === 'sample') return undefined;
  const titles = titlesFor(scene);
  if (!titles.length || !(await artworkAvailable())) return undefined;
  let cache = caches.get(recap);
  if (!cache) {
    cache = new Map();
    caches.set(recap, cache);
  }
  const posters = cache;
  const found = await Promise.all(titles.map(async ([title, series]) => [title, await loadPoster(posters, title, series)] as const));
  const artwork = new Map(found.filter((poster): poster is readonly [string, ImageBitmap] => poster[1] !== null));
  return artwork.size ? artwork : undefined;
}

/** Posters for a visible card. Always on for personal seasons; the sample uses invented titles and never looks anything up. */
export function usePosterArtwork(scene: SceneModel | undefined, visible: boolean): PosterArtwork | undefined {
  const recap = useSession((s) => (visible && s.recap?.source !== 'sample' ? s.recap : null));
  const [result, setResult] = useState<{ scene: SceneModel; artwork: PosterArtwork }>();

  useEffect(() => {
    if (!scene || !recap) return;
    let current = true;
    void sceneArtwork(scene, recap).then((artwork) => {
      if (current && artwork) setResult({ scene, artwork });
    });
    return () => {
      current = false;
    };
  }, [scene, recap]);

  return recap && result && result.scene === scene ? result.artwork : undefined;
}
