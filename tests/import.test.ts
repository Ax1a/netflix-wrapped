import { describe, expect, it } from 'vitest';
import { resolveSlashOrder, toCivilDate } from '@/domain/history/dates';
import { canonicalText, parseHistoryText } from '@/domain/history/importHistory';
import { computeYearStats } from '@/domain/stats/computeYearStats';
import { fixture, importText } from './helpers';

describe('CSV parsing', () => {
  it('handles BOM, CRLF, quoted commas, escaped quotes, embedded newlines, blank lines and reordered columns', () => {
    const text = '﻿Date,Title\r\n2026-01-02,"Salt, Smoke and ""Mirrors"""\r\n\r\n2026-01-03,"Two\nLines"\r\n';
    const { records, summary } = importText(text);
    expect(records.map((r) => r.title)).toEqual(['Salt, Smoke and "Mirrors"', 'Two\nLines']);
    expect(summary.accepted).toBe(2);
  });

  it('detects files by headers, so renamed files still work, and reports unknown headers', () => {
    const bad = parseHistoryText('Name,When\nA,2026-01-01\n');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.code).toBe('unknown-headers');
  });

  it('counts invalid rows with reasons and continues with valid ones', () => {
    const { records, summary } = importText('Title,Date\nGood,2026-01-01\n,2026-01-02\nNo date,\nBad,2026-02-30\n');
    expect(records).toHaveLength(1);
    expect(summary.invalid).toEqual({ 'missing-title': 1, 'missing-date': 1, 'impossible-date': 1 });
  });

  it('stops on a broken quoted field', () => {
    const res = parseHistoryText('Title,Date\n"Open quote,2026-01-01\nNext,2026-01-02\n');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('corrupt');
  });

  it('preserves repeated rows and keeps non-Latin titles intact (NFC)', () => {
    const decomposed = 'Café Noir';
    const { records } = importText(`Title,Date\n${decomposed},2026-01-01\n${decomposed},2026-01-01\n東京の夜,2026-01-02\n`);
    expect(records).toHaveLength(3);
    expect(records[0]!.title).toBe('Café Noir'.normalize('NFC'));
    const s = computeYearStats(records, 2026, 'quick')!;
    expect(s.distinctTitles).toBe(2);
    expect(s.returningTitles).toHaveLength(0);
  });
});

describe('date resolution', () => {
  it('uses unambiguous evidence to choose the order', () => {
    expect(resolveSlashOrder(['1/2/26', '1/15/26'])).toMatchObject({ status: 'determined', order: 'mdy' });
    expect(resolveSlashOrder(['1/2/26', '15/1/26'])).toMatchObject({ status: 'determined', order: 'dmy' });
  });

  it('asks once when every date fits both orders', () => {
    expect(resolveSlashOrder(['3/4/26', '5/6/26'])).toEqual({ status: 'ambiguous', example: '3/4/26', asMdy: '2026-03-04', asDmy: '2026-04-03' });
    expect(resolveSlashOrder(['3/3/26'])).toEqual({ status: 'not-needed' });
  });

  it('rejects conflicting evidence', () => {
    expect(resolveSlashOrder(['12/31/25', '31/12/25']).status).toBe('conflict');
    const res = parseHistoryText('Title,Date\nA,12/31/25\nB,31/12/25\n');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('date-conflict');
  });

  it('applies the two-digit year rule and validates leap days', () => {
    expect(toCivilDate('2/29/24', 'mdy')).toEqual({ ok: true, date: '2024-02-29' });
    expect(toCivilDate('2/29/25', 'mdy')).toEqual({ ok: false, reason: 'impossible-date' });
    expect(toCivilDate('1/1/69', 'mdy')).toEqual({ ok: true, date: '2069-01-01' });
    expect(toCivilDate('1/1/70', 'mdy')).toEqual({ ok: true, date: '1970-01-01' });
  });

  it('resolves the worked example written with slash dates once the order is confirmed', () => {
    const text = 'Title,Date\nNight Bus,3/1/26\nNight Bus,3/1/26\nNorth: Season 1: Signal,3/2/26\nNorth: Season 1: Rain,3/3/26\nNight Bus,5/1/26\n';
    const parsed = parseHistoryText(text);
    expect(parsed.ok && parsed.file.dateOrder?.status).toBe('ambiguous');
    const { records } = importText(text, { dateOrder: 'mdy' });
    expect(computeYearStats(records, 2026, 'quick')!.months[2]).toBe(4);
  });
});

describe('detailed viewing activity', () => {
  const text = fixture('detailed-two-profiles.csv');

  it('filters clips, hidden rows, autoplay and invalid durations for one profile', () => {
    const { records, summary } = importText(text, { profile: 'Ada', timeZone: 'UTC' });
    expect(summary.invalid).toEqual({ 'invalid-duration': 1 });
    expect(summary.excluded).toEqual({ 'other-profile': 2, supplemental: 1, hidden: 1, autoplay: 1 });
    expect(records.map((r) => r.title)).toEqual(['Harbor Lights: Season 1: Fog', 'Paper Moons', 'Paper Moons']);
  });

  it('assigns a session crossing New Year by its local start date (Manila vs Tokyo)', () => {
    const manila = importText(text, { profile: 'Ada', timeZone: 'Asia/Manila' }).records;
    const tokyo = importText(text, { profile: 'Ada', timeZone: 'Asia/Tokyo' }).records;
    expect(manila[0]).toMatchObject({ date: '2025-12-31', hour: 23, durationSec: 1200 });
    expect(tokyo[0]).toMatchObject({ date: '2026-01-01', hour: 0, durationSec: 1200 });
    expect(computeYearStats(manila, 2025, 'detailed')!.playback!.totalSeconds).toBe(1200);
    expect(computeYearStats(tokyo, 2026, 'detailed')!.playback!.totalSeconds).toBe(1200 + 5400 + 3000);
  });

  it('isolates profiles', () => {
    const { records } = importText(text, { profile: 'Bram', timeZone: 'UTC' });
    const s = computeYearStats(records, 2026, 'detailed')!;
    expect(s.entries).toBe(2);
    expect(s.playback!.totalSeconds).toBe(9000);
    expect(records.every((r) => r.title === 'Marrow Street')).toBe(true);
  });

  it('a quick import never produces playback', () => {
    const { records } = importText(fixture('worked-example.csv'));
    expect(computeYearStats(records, 2026, 'quick')!.playback).toBeNull();
  });
});

describe('canonical digest input', () => {
  const base = 'Title,Date\nA,2026-01-01\nB,2026-01-02\n';
  const canon = (t: string) => {
    const r = importText(t);
    return canonicalText('quick', r.settings, r.records);
  };

  it('ignores row order and file naming but not content', () => {
    expect(canon('Title,Date\nB,2026-01-02\nA,2026-01-01\n')).toBe(canon(base));
    expect(canon('Date,Title\n2026-01-01,A\n2026-01-02,B\n')).toBe(canon(base));
    expect(canon('Title,Date\nA,2026-01-01\nB,2026-01-03\n')).not.toBe(canon(base));
    expect(canon(`${base}A,2026-01-01\n`)).not.toBe(canon(base));
  });
});
