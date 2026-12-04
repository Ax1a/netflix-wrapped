import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computeYearStats, listYears, STATS_VERSION } from '@/domain/stats/computeYearStats';
import { initialState, reducer, type Recap } from '@/features/recap/session';
import { CACHE_SCHEMA, clearAll, clearMemory, loadLast, memoryRecap, readRemember, recapKeyFor, rememberLast, saveImport, setRemember } from '@/platform/storage';
import { fixture, importText } from './helpers';

const csv = fixture('worked-example.csv');
const sourceFile = new File([csv], 'viewing-history.csv', { type: 'text/csv' });
const { records, summary: validation } = importText(csv);
const recapKey = recapKeyFor('worked-example');
const stored = {
  recapKey,
  kind: 'quick' as const,
  settings: {},
  years: listYears(records),
  stats: { 2026: computeYearStats(records, 2026, 'quick')! },
};

beforeEach(() => {
  const preferences = new Map<string, string>();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => preferences.get(key) ?? null,
    setItem: (key: string, value: string) => preferences.set(key, value),
  });
});

afterEach(async () => {
  await clearAll();
  vi.unstubAllGlobals();
});

const saveFixture = () => saveImport('exact-example', 'quick|none', { recapKey, settings: {}, validation }, stored, sourceFile, () => true, readRemember());

describe('local history', () => {
  it('reopens the original CSV, stats and selected year without the in-memory cache', async () => {
    expect(await saveFixture()).toBe(true);
    await rememberLast(recapKey, validation, 2026, () => true);
    clearMemory();

    const last = await loadLast();
    expect(last?.year).toBe(2026);
    expect(last?.recap.stats[2026]?.entries).toBe(5);
    expect(await last?.recap.sourceFile?.text()).toBe(csv);
  });

  it('deletes the saved CSV and keeps saving off for later imports until enabled again', async () => {
    expect(await saveFixture()).toBe(true);
    expect(await setRemember(false)).toBe(true);
    expect(readRemember()).toBe(false);
    expect(await saveFixture()).toBe(false);
    expect(memoryRecap(recapKey)?.stats[2026]?.entries).toBe(5);
    clearMemory();

    expect(await setRemember(true)).toBe(true);
    expect(await loadLast()).toBeNull();
  });

  it('still opens a recap saved before CSV copies were supported', async () => {
    const recap = { ...stored, schema: CACHE_SCHEMA, statsVersion: STATS_VERSION, savedAt: Date.now(), lastUsedAt: Date.now() };
    expect(await setRemember(true, { recap, validation, year: 2026 })).toBe(true);
    const last = await loadLast();
    expect(last?.recap.stats[2026]?.entries).toBe(5);
    expect(last?.recap.sourceFile).toBeUndefined();
  });

  it('keeps the personal season available after playing a sample', () => {
    const personal: Recap = { ...stored, id: recapKey, source: 'remembered', sourceFile, validation, cache: 'remembered' };
    const restored = reducer(initialState, { type: 'hydrated', remember: true, recap: personal, year: 2026 });
    const reading = reducer(restored, { type: 'import/reading', requestId: 1, source: 'sample', fileName: 'sample.csv' });
    const sample = reducer(reading, { type: 'import/ready', requestId: 1, recap: { ...personal, id: 'sample', source: 'sample' }, review: false });

    expect(sample.recap?.source).toBe('sample');
    expect(sample.personal?.recap).toBe(personal);
    expect(reducer(sample, { type: 'personal/open' }).recap).toBe(personal);
    expect(reducer(sample, { type: 'clear' }).personal).toBeNull();
  });
});
