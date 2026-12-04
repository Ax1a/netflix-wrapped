'use client';

import { useEffect, useState } from 'react';
import type { SceneModel } from '@/domain/story/buildScenes';
import { recognizeEpisode } from '@/domain/stats/episodes';
import type { PosterArtwork } from '@/rendering/drawing';
import { type Recap, useSession } from './session';

// Keep decoded posters and pending requests in memory for the lifetime of this recap.
const caches = new WeakMap<Recap, Map<string, Promise<ImageBitmap | null>>>();

function titlesFor(scene: SceneModel): string[] {
  switch (scene.family) {
    case 'day': return scene.titles.slice(0, 4);
    case 'title': return [scene.title];
    case 'series': return [scene.series];
    case 'poster': return scene.featured ? [scene.featured.title] : [];
    default: return [];
  }
}

function loadPoster(cache: Map<string, Promise<ImageBitmap | null>>, label: string, series: boolean) {
  const episode = recognizeEpisode(label);
  const title = episode?.series ?? label;
  const kind = series || episode ? 'tv' : 'any';
  const key = `${kind}:${title}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const pending = fetch('/api/artwork', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, kind }),
    cache: 'no-store',
  }).then(async (response) => {
    if (response.ok) return createImageBitmap(await response.blob());
    if (response.status !== 404) cache.delete(key);
    return null;
  }).catch(() => {
    cache.delete(key);
    return null;
  });
  if (cache.size >= 48) cache.delete(cache.keys().next().value!);
  cache.set(key, pending);
  return pending;
}

export function usePosterArtwork(scene: SceneModel | undefined, visible: boolean): PosterArtwork | undefined {
  const recap = useSession((s) => visible && s.artwork && s.recap?.source !== 'sample' ? s.recap : null);
  const [result, setResult] = useState<{ scene: SceneModel; artwork: PosterArtwork }>();

  useEffect(() => {
    if (!scene || !recap) return;
    const titles = titlesFor(scene);
    if (!titles.length) return;
    let cache = caches.get(recap);
    if (!cache) {
      cache = new Map();
      caches.set(recap, cache);
    }
    let current = true;
    void Promise.all(titles.map(async (title) => [title, await loadPoster(cache, title, scene.family === 'series')] as const)).then((posters) => {
      const artwork = new Map(posters.filter((poster): poster is readonly [string, ImageBitmap] => poster[1] !== null));
      if (current && artwork.size) setResult({ scene, artwork });
    });
    return () => { current = false; };
  }, [scene, recap]);

  return recap && result && result.scene === scene ? result.artwork : undefined;
}
