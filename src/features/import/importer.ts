'use client';

import type { ImportError, ImportSettings, SourceKind } from '@/domain/history/types';
import { LIMITS } from '@/domain/history/types';
import { deviceTimeZone } from '@/domain/history/timezone';
import * as cache from '@/platform/storage';
import { broadcast } from '@/platform/broadcast';
import { soundtrack } from '@/platform/audio';
import type { ComputedImport, FromWorker, Inspection } from '@/workers/protocol';
import { dispatch, store, type Recap, type Source } from '../recap/session';

/**
 * Import controller: one worker per active import, superseded by request id (plan §5). It checks the
 * exact-file cache as soon as the digest is known, asks only the questions the file needs, and never
 * lets a stale worker or a cleared session restore old results (plan §7.6).
 */

let worker: Worker | null = null;
let seq = 0;
let lastFile: { file: File; source: Source } | null = null;

interface Active {
  requestId: number;
  generation: number;
  source: Source;
  fileName: string;
  fileDigest: string | null;
  lookup: Promise<cache.StoredAlias | null> | null;
  inspection: Inspection | null;
  preset: ImportSettings | null;
  finished: boolean;
}
let active: Active | null = null;

function isCurrent(a: Active | null): a is Active {
  return !!a && a === active && !a.finished && store.getState().generation === a.generation;
}

function stopWorker() {
  worker?.terminate();
  worker = null;
}

export function cancelImport() {
  stopWorker();
  if (active) active.finished = true;
  active = null;
  dispatch({ type: 'import/cancelled' });
}

/** Start reading a file. `preset` skips the questions (used when recomputing with a new timezone). */
export function startImport(file: File, source: Source, preset: ImportSettings | null = null) {
  stopWorker();
  if (active) active.finished = true;
  const requestId = ++seq;
  const a: Active = {
    requestId,
    generation: store.getState().generation,
    source,
    fileName: file.name,
    fileDigest: null,
    lookup: null,
    inspection: null,
    preset,
    finished: false,
  };
  active = a;
  lastFile = { file, source };
  dispatch({ type: 'import/reading', requestId, fileName: file.name, source });

  // Inspect size before reading anything (plan §2.1).
  if (file.size > LIMITS.maxBytes) {
    return fail(a, { code: 'too-large', message: 'This file is larger than 10 MB.', detail: 'Choose the viewing-activity CSV itself, not the full account archive.' });
  }
  if (/\.zip$/i.test(file.name)) {
    return fail(a, { code: 'zip', message: 'This is a ZIP archive, not a CSV.', detail: 'Open the ZIP on your device and choose the one viewing-activity CSV inside it.' });
  }

  try {
    worker = new Worker(new URL('../../workers/history.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return fail(a, { code: 'worker-failed', message: 'This browser could not start the file reader.' });
  }
  worker.onmessage = (ev: MessageEvent<FromWorker>) => void handle(a, ev.data);
  worker.onerror = () => fail(a, { code: 'worker-failed', message: 'Something went wrong while reading this file.' });
  worker.postMessage({ type: 'start', requestId, file });
}

function fail(a: Active, error: ImportError) {
  if (!isCurrent(a)) return;
  a.finished = true;
  stopWorker();
  dispatch({ type: 'import/failed', requestId: a.requestId, error });
}

async function handle(a: Active, msg: FromWorker) {
  if (!isCurrent(a) || msg.requestId !== a.requestId) return;
  switch (msg.type) {
    case 'digest': {
      a.fileDigest = msg.fileDigest;
      a.lookup = cache.lookupExact(msg.fileDigest).catch(() => null);
      // An exact quick-export hit with one confirmed setting skips parsing entirely.
      const alias = await a.lookup;
      if (!isCurrent(a) || !alias || alias.kind !== 'quick' || a.preset) return;
      const entries = Object.values(alias.entries);
      if (entries.length === 1) await applyCached(a, entries[0]!, 'exact');
      return;
    }
    case 'progress':
      dispatch({ type: 'import/progress', requestId: a.requestId, rows: msg.rows });
      return;
    case 'inspected': {
      await a.lookup;
      if (!isCurrent(a)) return;
      a.inspection = msg.inspection;
      const ins = msg.inspection;
      if (a.preset) return void resolveImport(a.preset);
      if (!ins.needs.dateOrder && !ins.needs.profile && !ins.needs.timeZone) {
        return void resolveImport(ins.dateOrder ? { dateOrder: ins.dateOrder } : {});
      }
      dispatch({ type: 'import/needs-input', requestId: a.requestId, inspection: ins });
      return;
    }
    case 'computed':
      return void finish(a, msg.result);
    case 'failed': {
      if (msg.error.code === 'no-valid-rows' && a.inspection && (a.inspection.needs.profile || a.inspection.needs.dateOrder)) {
        // Keep the viewer in import with the reason and a way to change their choices.
        dispatch({ type: 'import/needs-input', requestId: a.requestId, inspection: a.inspection, error: msg.error });
        return;
      }
      return fail(a, msg.error);
    }
  }
}

/** Apply the viewer's choices: reuse an exact cached result when one matches, otherwise compute. */
export async function resolveImport(settings: ImportSettings) {
  const a = active;
  if (!isCurrent(a) || !a.inspection) return;
  dispatch({ type: 'import/busy', requestId: a.requestId });
  const kind = a.inspection.kind;
  const normalized: ImportSettings =
    kind === 'quick' ? (settings.dateOrder ? { dateOrder: settings.dateOrder } : {}) : { profile: settings.profile, timeZone: settings.timeZone ?? deviceTimeZone() };
  const alias = await a.lookup;
  if (!isCurrent(a)) return;
  const hit = alias?.entries[cache.settingsKeyFor(kind, normalized)];
  if (hit && (await applyCached(a, hit, 'exact'))) return;
  if (!isCurrent(a)) return;
  worker?.postMessage({ type: 'compute', requestId: a.requestId, settings: normalized });
}

async function applyCached(a: Active, entry: cache.AliasEntry, how: 'exact'): Promise<boolean> {
  const stored = await cache.getRecap(entry.recapKey);
  if (!stored || !isCurrent(a)) return false;
  a.finished = true;
  stopWorker();
  complete(a, {
    id: stored.recapKey,
    source: a.source,
    fileName: a.fileName,
    kind: stored.kind,
    settings: stored.settings,
    validation: entry.validation,
    years: stored.years,
    stats: stored.stats,
    cache: how,
  });
  void cache.rememberLast(stored.recapKey, entry.validation, stored.years[0]?.year ?? null);
  return true;
}

async function finish(a: Active, result: ComputedImport) {
  const recapKey = cache.recapKeyFor(result.canonicalDigest);
  const canonicalHit = await cache.getRecap(recapKey);
  if (!isCurrent(a)) return;
  a.finished = true;
  stopWorker();
  const generation = a.generation;
  const stillValid = () => store.getState().generation === generation;
  const persist = store.getState().remember && a.source !== 'sample';
  if (a.fileDigest) {
    await cache.saveImport(
      a.fileDigest,
      cache.settingsKeyFor(result.kind, result.settings),
      { recapKey, settings: result.settings, validation: result.validation },
      { recapKey, kind: result.kind, settings: result.settings, years: result.years, stats: canonicalHit?.stats ?? result.stats },
      stillValid,
      persist,
    );
  }
  if (!stillValid()) return;
  complete(a, {
    id: recapKey,
    source: a.source,
    fileName: a.fileName,
    kind: result.kind,
    settings: result.settings,
    validation: result.validation,
    years: result.years,
    stats: canonicalHit?.stats ?? result.stats,
    cache: canonicalHit ? 'canonical' : 'none',
  });
}

function complete(a: Active, recap: Recap) {
  const v = recap.validation;
  const skipped = v ? Object.values(v.invalid).reduce((n, x) => n + (x ?? 0), 0) + Object.values(v.excluded).reduce((n, x) => n + (x ?? 0), 0) : 0;
  const review = skipped > 0 && a.source !== 'sample';
  dispatch({ type: 'import/ready', requestId: a.requestId, recap, review });
}

/** Re-read the same file with new settings, e.g. a timezone change after import. */
export function recompute(settings: ImportSettings): boolean {
  if (!lastFile) return false;
  startImport(lastFile.file, lastFile.source, settings);
  return true;
}

export function canRecompute(kind: SourceKind): boolean {
  return kind === 'detailed' && !!lastFile;
}

export async function playSample() {
  const res = await fetch('/sample/after-credits-sample.csv', { cache: 'force-cache' });
  if (!res.ok) throw new Error('Sample unavailable');
  const blob = await res.blob();
  startImport(new File([blob], 'after-credits-sample.csv', { type: 'text/csv' }), 'sample');
}

/** "Clear my data": cancel work, empty memory and IndexedDB, stop audio, tell other tabs. */
export async function clearEverything() {
  stopWorker();
  if (active) active.finished = true;
  active = null;
  lastFile = null;
  soundtrack.stop(200);
  dispatch({ type: 'clear' });
  await cache.clearAll();
  broadcast({ type: 'clear' });
}

/** Another tab cleared its data: release ours too. */
export function releaseForOtherTab() {
  stopWorker();
  if (active) active.finished = true;
  active = null;
  lastFile = null;
  soundtrack.stop(200);
  cache.clearMemory();
  dispatch({ type: 'clear' });
}
