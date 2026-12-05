'use client';

import { useSyncExternalStore } from 'react';
import type { ImportError, ImportSettings, SourceKind, ValidationSummary } from '@/domain/history/types';
import type { YearStats, YearSummary } from '@/domain/stats/computeYearStats';
import type { GenreMap } from '@/domain/stats/genres';
import { buildScenes, type SceneModel } from '@/domain/story/buildScenes';
import type { PresetId } from '@/rendering/presets';
import type { ThemeId } from '@/rendering/tokens';
import type { WrapStyleId } from '@/rendering/wrap';
import type { Inspection } from '@/workers/protocol';

/**
 * Session state (plan §5 "Session state"): a small reducer-driven store that survives client-side
 * navigation between /recap and /studio. It holds annual aggregates and the selected CSV handle.
 */

export type Source = 'file' | 'sample';

export interface Recap {
  id: string;
  source: Source | 'remembered';
  sourceFile?: File;
  kind: SourceKind;
  settings: ImportSettings;
  validation: ValidationSummary | null;
  years: YearSummary[];
  stats: Record<number, YearStats>;
  /** Genres per movie title, looked up once per import; null when the lookup could not run. */
  genres?: GenreMap | null;
  cache: 'none' | 'exact' | 'canonical' | 'remembered';
}

export type ImportStatus =
  | { status: 'idle' }
  | { status: 'reading'; requestId: number; fileName: string; source: Source; rows: number; genres?: boolean }
  | { status: 'needs-input'; requestId: number; fileName: string; source: Source; inspection: Inspection; error: ImportError | null; busy: boolean }
  | { status: 'ready'; requestId: number; review: boolean }
  | { status: 'cancelled' }
  | { status: 'failed'; fileName: string; error: ImportError };

export interface PlayerState {
  open: boolean;
  /** Open the story once the season page is on screen: a fresh import with a single season. */
  pending: boolean;
  index: number;
  autoplay: boolean;
  sound: boolean;
  volume: number;
}

export interface StudioState {
  sceneId: string | null;
  preset: PresetId;
  theme: ThemeId | null;
  showTitles: boolean;
  from: 'recap' | 'story';
  /** The finale card's style and colourway (an index into the style's tints). */
  wrap: WrapStyleId;
  tint: number;
}

export interface SessionState {
  generation: number;
  hydrated: boolean;
  import: ImportStatus;
  recap: Recap | null;
  personal: { recap: Recap; year: number | null } | null;
  year: number | null;
  yearConfirmed: boolean;
  player: PlayerState;
  studio: StudioState;
  remember: boolean;
  storageNote: string | null;
}

export type Action =
  | { type: 'hydrated'; remember: boolean; recap?: Recap | null; year?: number | null }
  | { type: 'import/reading'; requestId: number; fileName: string; source: Source }
  | { type: 'import/progress'; requestId: number; rows: number }
  | { type: 'import/needs-input'; requestId: number; inspection: Inspection; error?: ImportError | null }
  | { type: 'import/busy'; requestId: number }
  | { type: 'import/genres'; requestId: number }
  | { type: 'import/ready'; requestId: number; recap: Recap; review: boolean; storageNote?: string | null; play?: boolean }
  | { type: 'import/reviewed' }
  | { type: 'import/failed'; requestId: number; error: ImportError }
  | { type: 'import/cancelled' }
  | { type: 'import/dismiss' }
  | { type: 'personal/open' }
  | { type: 'year/select'; year: number }
  | { type: 'year/confirm' }
  | { type: 'year/change' }
  | { type: 'player/open'; index?: number }
  | { type: 'player/close' }
  | { type: 'player/goto'; index: number }
  | { type: 'player/autoplay'; on: boolean }
  | { type: 'player/sound'; on: boolean }
  | { type: 'player/volume'; volume: number }
  | { type: 'studio/set'; patch: Partial<StudioState> }
  | { type: 'remember/set'; on: boolean; note?: string | null }
  | { type: 'clear' };

// The soundtrack plays by default; the player's speaker button mutes it.
const initialPlayer: PlayerState = { open: false, pending: false, index: 0, autoplay: false, sound: true, volume: 0.5 };
const initialStudio: StudioState = { sceneId: null, preset: 'story', theme: null, showTitles: true, from: 'recap', wrap: 'keyart', tint: 0 };

export const initialState: SessionState = {
  generation: 0,
  hydrated: false,
  import: { status: 'idle' },
  recap: null,
  personal: null,
  year: null,
  yearConfirmed: false,
  player: initialPlayer,
  studio: initialStudio,
  remember: false,
  storageNote: null,
};

const latestYear = (r: Recap) => r.years[0]?.year ?? null;
const currentRequest = (s: SessionState) =>
  s.import.status === 'reading' || s.import.status === 'needs-input' || s.import.status === 'ready' ? s.import.requestId : -1;

export function reducer(s: SessionState, a: Action): SessionState {
  switch (a.type) {
    case 'hydrated': {
      if (!a.recap || s.personal) return { ...s, hydrated: true, remember: a.remember };
      const year = a.year && a.recap.stats[a.year] ? a.year : latestYear(a.recap);
      const personal = { recap: a.recap, year };
      return {
        ...s,
        hydrated: true,
        remember: a.remember,
        personal,
        ...(s.recap ? {} : { ...personal, yearConfirmed: true }),
      };
    }
    case 'import/reading':
      return { ...s, import: { status: 'reading', requestId: a.requestId, fileName: a.fileName, source: a.source, rows: 0 } };
    case 'import/progress':
      return s.import.status === 'reading' && s.import.requestId === a.requestId ? { ...s, import: { ...s.import, rows: a.rows } } : s;
    case 'import/needs-input': {
      if (currentRequest(s) !== a.requestId) return s;
      const base = s.import as Extract<ImportStatus, { status: 'reading' | 'needs-input' }>;
      return { ...s, import: { status: 'needs-input', requestId: a.requestId, fileName: base.fileName, source: base.source, inspection: a.inspection, error: a.error ?? null, busy: false } };
    }
    case 'import/busy':
      return s.import.status === 'needs-input' && s.import.requestId === a.requestId ? { ...s, import: { ...s.import, busy: true, error: null } } : s;
    case 'import/genres':
      return s.import.status === 'reading' && s.import.requestId === a.requestId ? { ...s, import: { ...s.import, genres: true } } : s;
    case 'import/ready': {
      if (currentRequest(s) !== a.requestId) return s;
      const year = latestYear(a.recap);
      return {
        ...s,
        import: { status: 'ready', requestId: a.requestId, review: a.review },
        recap: a.recap,
        personal: a.recap.source === 'sample' ? s.personal : { recap: a.recap, year },
        year,
        yearConfirmed: a.recap.years.length <= 1,
        storageNote: a.storageNote === undefined ? s.storageNote : a.storageNote,
        player: { ...s.player, open: false, pending: a.play === true, index: 0, autoplay: false },
        studio: { ...s.studio, sceneId: null },
      };
    }
    case 'import/reviewed':
      return s.import.status === 'ready' ? { ...s, import: { ...s.import, review: false } } : s;
    case 'import/failed':
      return currentRequest(s) === a.requestId || s.import.status === 'reading' || s.import.status === 'needs-input'
        ? { ...s, import: { status: 'failed', fileName: 'fileName' in s.import ? s.import.fileName : '', error: a.error } }
        : s;
    case 'import/cancelled':
      return { ...s, import: { status: 'cancelled' } };
    case 'import/dismiss':
      return { ...s, import: { status: 'idle' } };
    case 'personal/open':
      if (!s.personal || s.recap === s.personal.recap) return s;
      return { ...s, ...s.personal, yearConfirmed: true, player: { ...s.player, open: false, index: 0, autoplay: false }, studio: { ...s.studio, sceneId: null } };
    case 'year/select': {
      if (!s.recap?.stats[a.year]) return s;
      const personal = s.recap.source === 'sample' ? s.personal : { recap: s.recap, year: a.year };
      return { ...s, personal, year: a.year, player: { ...s.player, index: 0 }, studio: { ...s.studio, sceneId: null } };
    }
    case 'year/confirm':
      return { ...s, yearConfirmed: true };
    case 'year/change':
      return { ...s, yearConfirmed: false, player: { ...s.player, open: false } };
    // Opening the story starts it playing; the player's pause button (or Space) stops it.
    case 'player/open':
      return { ...s, player: { ...s.player, open: true, pending: false, index: a.index ?? s.player.index, autoplay: true } };
    case 'player/close':
      return { ...s, player: { ...s.player, open: false, pending: false, autoplay: false } };
    case 'player/goto':
      return { ...s, player: { ...s.player, index: Math.max(0, a.index) } };
    case 'player/autoplay':
      return { ...s, player: { ...s.player, autoplay: a.on } };
    case 'player/sound':
      return { ...s, player: { ...s.player, sound: a.on } };
    case 'player/volume':
      return { ...s, player: { ...s.player, volume: a.volume } };
    case 'studio/set':
      return { ...s, studio: { ...s.studio, ...a.patch } };
    case 'remember/set':
      return { ...s, remember: a.on, storageNote: a.note ?? null };
    case 'clear':
      return { ...initialState, hydrated: true, generation: s.generation + 1 };
  }
}

// ─────────────── store ───────────────

let state = initialState;
const listeners = new Set<() => void>();

export const store = {
  getState: () => state,
  dispatch(action: Action) {
    const next = reducer(state, action);
    if (next !== state) {
      state = next;
      listeners.forEach((l) => l());
    }
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export const dispatch = store.dispatch;

export function useSession<T>(selector: (s: SessionState) => T): T {
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(initialState),
  );
}

// ─────────────── derived scenes ───────────────

const sceneCache = new WeakMap<YearStats, { genres: GenreMap | null; scenes: SceneModel[] }>();

export function scenesFor(stats: YearStats | null | undefined, genres: GenreMap | null = null): SceneModel[] {
  if (!stats) return [];
  const hit = sceneCache.get(stats);
  if (hit && hit.genres === genres) return hit.scenes;
  const scenes = buildScenes(stats, { currentYear: new Date().getFullYear(), genres });
  sceneCache.set(stats, { genres, scenes });
  return scenes;
}

export function selectStats(s: SessionState): YearStats | null {
  return s.recap && s.year !== null ? (s.recap.stats[s.year] ?? null) : null;
}

export function useScenes(): SceneModel[] {
  const stats = useSession(selectStats);
  const genres = useSession((s) => s.recap?.genres ?? null);
  return scenesFor(stats, genres);
}
