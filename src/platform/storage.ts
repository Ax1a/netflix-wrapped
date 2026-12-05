import { IMPORTER_VERSION, type ImportSettings, type SourceKind, type ValidationSummary } from '@/domain/history/types';
import { STATS_VERSION, type YearStats, type YearSummary } from '@/domain/stats/computeYearStats';
import type { GenreMap } from '@/domain/stats/genres';

/**
 * Local reuse of identical history (plan §7). A memory cache always serves the open session.
 * With saving on, imported CSVs and their recaps are kept in IndexedDB for up
 * to 30 days, capped at the five most recently used imports. Any storage failure falls back to memory.
 */

export const CACHE_SCHEMA = 1;
const DB_NAME = 'wrapflix';
const TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_RECAPS = 5;
const REMEMBER_KEY = 'wrapflix.remember';

export interface StoredRecap {
  recapKey: string;
  schema: number;
  statsVersion: number;
  kind: SourceKind;
  settings: ImportSettings;
  sourceFile?: File;
  years: YearSummary[];
  stats: Record<number, YearStats>;
  /** Looked-up genres per movie title; null or absent when the lookup has not succeeded yet. */
  genres?: GenreMap | null;
  savedAt: number;
  lastUsedAt: number;
}

export interface AliasEntry {
  recapKey: string;
  settings: ImportSettings;
  validation: ValidationSummary;
}

/** Exact-file lookup: file digest + importer version → results per confirmed settings. */
export interface StoredAlias {
  exactKey: string;
  schema: number;
  kind: SourceKind;
  entries: Record<string, AliasEntry>;
  savedAt: number;
}

interface LastPointer {
  id: 'last';
  recapKey: string;
  validation: ValidationSummary | null;
  year: number | null;
}

export const exactKeyFor = (fileDigest: string) => `${fileDigest}|i${IMPORTER_VERSION}`;
export const recapKeyFor = (canonicalDigest: string) => `${canonicalDigest}|s${STATS_VERSION}`;
export function settingsKeyFor(kind: SourceKind, s: ImportSettings): string {
  return kind === 'quick' ? `quick|${s.dateOrder ?? 'none'}` : `detailed|${s.profile ?? ''}|${s.timeZone ?? 'UTC'}`;
}

const memRecaps = new Map<string, StoredRecap>();
const memAliases = new Map<string, StoredAlias>();

// ─────────────── preference ───────────────

export function readRemember(): boolean {
  try {
    return localStorage.getItem(REMEMBER_KEY) !== '0';
  } catch {
    return false;
  }
}

function writeRemember(on: boolean): boolean {
  try {
    localStorage.setItem(REMEMBER_KEY, on ? '1' : '0');
    return true;
  } catch {
    return false;
  }
}

// ─────────────── IndexedDB plumbing ───────────────

let dbPromise: Promise<IDBDatabase> | null = null;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('aborted'));
  });
}

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB unavailable'));
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, CACHE_SCHEMA);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const name of [...db.objectStoreNames]) db.deleteObjectStore(name);
      db.createObjectStore('recaps', { keyPath: 'recapKey' });
      db.createObjectStore('aliases', { keyPath: 'exactKey' });
      db.createObjectStore('meta', { keyPath: 'id' });
    };
    r.onsuccess = () => {
      const db = r.result;
      // Let another tab's "Clear my data" delete the database without being blocked by us.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('blocked'));
  }).catch((e) => {
    dbPromise = null;
    throw e;
  });
  return dbPromise;
}

/** Drop expired entries and keep only the most recently used five. Runs on open and before reads. */
async function purge(db: IDBDatabase): Promise<void> {
  const tx = db.transaction(['recaps', 'aliases', 'meta'], 'readwrite');
  const recaps = (await req(tx.objectStore('recaps').getAll())) as StoredRecap[];
  const now = Date.now();
  const keep = new Set(
    recaps
      .filter((r) => r.schema === CACHE_SCHEMA && r.statsVersion === STATS_VERSION && now - r.lastUsedAt < TTL_MS)
      .sort((a, b) => b.lastUsedAt - a.lastUsedAt)
      .slice(0, MAX_RECAPS)
      .map((r) => r.recapKey),
  );
  for (const r of recaps) if (!keep.has(r.recapKey)) tx.objectStore('recaps').delete(r.recapKey);
  const aliases = (await req(tx.objectStore('aliases').getAll())) as StoredAlias[];
  for (const a of aliases) {
    const entries = Object.fromEntries(Object.entries(a.entries).filter(([, e]) => keep.has(e.recapKey)));
    if (a.schema !== CACHE_SCHEMA || Object.keys(entries).length === 0) tx.objectStore('aliases').delete(a.exactKey);
    else if (Object.keys(entries).length !== Object.keys(a.entries).length) tx.objectStore('aliases').put({ ...a, entries });
  }
  const last = (await req(tx.objectStore('meta').get('last'))) as LastPointer | undefined;
  if (last && !keep.has(last.recapKey)) tx.objectStore('meta').delete('last');
  await done(tx);
}

async function persistentDb(): Promise<IDBDatabase | null> {
  if (!readRemember()) return null;
  try {
    const db = await openDb();
    await purge(db);
    return db;
  } catch {
    return null;
  }
}

// ─────────────── public API ───────────────

export async function lookupExact(fileDigest: string): Promise<StoredAlias | null> {
  const key = exactKeyFor(fileDigest);
  const mem = memAliases.get(key);
  if (mem) return mem;
  const db = await persistentDb();
  if (!db) return null;
  try {
    const alias = (await req(db.transaction('aliases').objectStore('aliases').get(key))) as StoredAlias | undefined;
    return alias && alias.schema === CACHE_SCHEMA ? alias : null;
  } catch {
    return null;
  }
}

export async function getRecap(recapKey: string): Promise<StoredRecap | null> {
  const fresh = (r: StoredRecap | undefined | null) =>
    r && r.schema === CACHE_SCHEMA && r.statsVersion === STATS_VERSION && Date.now() - r.lastUsedAt < TTL_MS ? r : null;
  const mem = fresh(memRecaps.get(recapKey));
  if (mem) return mem;
  const db = await persistentDb();
  if (!db) return null;
  try {
    return fresh((await req(db.transaction('recaps').objectStore('recaps').get(recapKey))) as StoredRecap | undefined);
  } catch {
    return null;
  }
}

/**
 * Save the alias and the complete results together after a successful import. Writes are idempotent
 * for the same key. `stillValid` guards against a clear that happened while the import was running.
 */
export async function saveImport(
  fileDigest: string,
  settingsKey: string,
  entry: AliasEntry,
  recap: Omit<StoredRecap, 'schema' | 'statsVersion' | 'savedAt' | 'lastUsedAt' | 'sourceFile'>,
  sourceFile: File,
  stillValid: () => boolean,
  persist: boolean,
): Promise<boolean> {
  if (!stillValid()) return false;
  const now = Date.now();
  const exactKey = exactKeyFor(fileDigest);
  const prev = memAliases.get(exactKey);
  const alias: StoredAlias = {
    exactKey,
    schema: CACHE_SCHEMA,
    kind: recap.kind,
    entries: { ...(prev?.entries ?? {}), [settingsKey]: entry },
    savedAt: now,
  };
  const stored: StoredRecap = { ...recap, schema: CACHE_SCHEMA, statsVersion: STATS_VERSION, savedAt: memRecaps.get(recap.recapKey)?.savedAt ?? now, lastUsedAt: now };
  memAliases.set(exactKey, alias);
  memRecaps.set(stored.recapKey, stored);
  if (!persist) return false;
  const db = await persistentDb();
  if (!db || !stillValid() || !readRemember()) return false;
  try {
    const tx = db.transaction(['recaps', 'aliases', 'meta'], 'readwrite');
    const existing = (await req(tx.objectStore('aliases').get(exactKey))) as StoredAlias | undefined;
    if (!stillValid() || !readRemember()) return false;
    tx.objectStore('aliases').put({ ...alias, entries: { ...(existing?.entries ?? {}), ...alias.entries } });
    tx.objectStore('recaps').put({ ...stored, sourceFile });
    tx.objectStore('meta').put({ id: 'last', recapKey: stored.recapKey, validation: entry.validation, year: null } satisfies LastPointer);
    await done(tx);
    return true;
  } catch {
    return false;
  }
}

/** Remember which recap and year to reopen after a reload (only when remembering is on). */
export async function rememberLast(recapKey: string, validation: ValidationSummary | null, year: number | null, stillCurrent: () => boolean): Promise<void> {
  const recap = memRecaps.get(recapKey);
  if (recap) recap.lastUsedAt = Date.now();
  const db = await persistentDb();
  if (!db || !stillCurrent() || !readRemember()) return;
  try {
    const tx = db.transaction(['meta', 'recaps'], 'readwrite');
    const stored = (await req(tx.objectStore('recaps').get(recapKey))) as StoredRecap | undefined;
    if (!stored || !stillCurrent() || !readRemember()) return;
    tx.objectStore('meta').put({ id: 'last', recapKey, validation, year } satisfies LastPointer);
    tx.objectStore('recaps').put({ ...stored, lastUsedAt: Date.now() });
    await done(tx);
  } catch {
    /* ignore */
  }
}

export async function loadLast(): Promise<{ recap: StoredRecap; validation: ValidationSummary | null; year: number | null } | null> {
  const db = await persistentDb();
  if (!db) return null;
  try {
    const tx = db.transaction(['meta', 'recaps']);
    const last = (await req(tx.objectStore('meta').get('last'))) as LastPointer | undefined;
    if (!last) return null;
    const recap = (await req(tx.objectStore('recaps').get(last.recapKey))) as StoredRecap | undefined;
    if (!recap) return null;
    const cached = { ...recap };
    delete cached.sourceFile;
    memRecaps.set(recap.recapKey, cached);
    return { recap, validation: last.validation, year: last.year };
  } catch {
    return null;
  }
}

/** Turn persistence on and write the current recap, or off and delete everything stored. */
export async function setRemember(on: boolean, current?: { recap: StoredRecap; validation: ValidationSummary | null; year: number | null }): Promise<boolean> {
  const saved = writeRemember(on);
  if (!on) {
    await deleteDatabase();
    return saved;
  }
  if (!saved) return false;
  try {
    const db = await openDb();
    if (!readRemember()) return false;
    if (current) {
      const tx = db.transaction(['recaps', 'meta'], 'readwrite');
      tx.objectStore('recaps').put({ ...current.recap, lastUsedAt: Date.now() });
      tx.objectStore('meta').put({ id: 'last', recapKey: current.recap.recapKey, validation: current.validation, year: current.year } satisfies LastPointer);
      await done(tx);
    }
    return true;
  } catch {
    writeRemember(false);
    return false;
  }
}

export function memoryRecap(recapKey: string): StoredRecap | null {
  return memRecaps.get(recapKey) ?? null;
}

export function clearMemory(): void {
  memRecaps.clear();
  memAliases.clear();
}

async function deleteDatabase(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await dbPromise?.catch(() => null);
    db?.close();
  } catch {
    /* ignore */
  }
  dbPromise = null;
  await new Promise<void>((resolve) => {
    try {
      const r = indexedDB.deleteDatabase(DB_NAME);
      r.onsuccess = r.onerror = r.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** "Clear my data": memory, IndexedDB and the remember preference. */
export async function clearAll(): Promise<void> {
  clearMemory();
  writeRemember(false);
  await deleteDatabase();
}
