/**
 * Public ratings counter (functions/api/stats.ts). The browser only ever sends an event name
 * ("wrap" or "poster"): no titles, stats, file details or identifiers.
 */

export type CountedEvent = 'wrap' | 'poster';
export type RatingsWindow = 'hour' | 'day' | 'week' | 'month' | 'total';

export interface Ratings {
  available: true;
  updatedAt: string;
  wraps: Record<RatingsWindow, number>;
  posters: Record<RatingsWindow, number>;
  countries: Record<RatingsWindow, [string, number][]>;
}

/** Browsers that send Global Privacy Control or Do Not Track are left out of the count. */
export function countingAllowed() {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.globalPrivacyControl !== true && nav.doNotTrack !== '1';
}

export function countEvent(event: CountedEvent) {
  if (!countingAllowed()) return;
  void fetch('/api/stats', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event }),
    keepalive: true,
  }).catch(() => {});
}

function isRatings(value: unknown): value is Ratings {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<Ratings>;
  return v.available === true && typeof v.wraps?.total === 'number' && typeof v.posters?.total === 'number' && Array.isArray(v.countries?.total);
}

/** The latest public numbers, or null when the counter is not set up (for example under `pnpm dev`). */
export async function fetchRatings(signal?: AbortSignal): Promise<Ratings | null> {
  try {
    const response = await fetch('/api/stats', { signal, cache: 'no-store' });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return null;
    const data: unknown = await response.json();
    return isRatings(data) ? data : null;
  } catch {
    return null;
  }
}
