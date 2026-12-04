import { describe, expect, it } from 'vitest';
import { computeYearStats, listYears } from '@/domain/stats/computeYearStats';
import { recognizeEpisode } from '@/domain/stats/episodes';
import { competitionRank, cutRanked } from '@/domain/stats/ranks';
import { buildScenes } from '@/domain/story/buildScenes';
import { fixture, importText } from './helpers';

describe('worked example (plan §2 acceptance)', () => {
  const { records } = importText(fixture('worked-example.csv'));
  const s = computeYearStats(records, 2026, 'quick')!;

  it('has 5 entries, 3 logged titles, 4 active days and a 3-day streak', () => {
    expect(s.entries).toBe(5);
    expect(s.distinctTitles).toBe(3);
    expect(s.activeDays).toBe(4);
    expect(s.longestStreak.length).toBe(3);
    expect(s.longestStreak.runs).toEqual([{ start: '2026-03-01', end: '2026-03-03', length: 3 }]);
  });

  it('leads with March at four entries', () => {
    expect(s.months[2]).toBe(4);
    expect(s.monthLeaders).toEqual([2]);
  });

  it('finds Night Bus on two dates and North with two recognized episodes', () => {
    expect(s.returningTitles).toHaveLength(1);
    expect(s.returningTitles[0]).toMatchObject({ title: 'Night Bus', days: 2, entries: 3, rank: 1 });
    expect(s.series[0]).toMatchObject({ series: 'North', episodes: 2 });
  });

  it('has no playback hours', () => {
    expect(s.playback).toBeNull();
  });

  it('keeps 2026 identical when a December 2025 row is added', () => {
    const withExtra = importText(`${fixture('worked-example.csv')}"Night Bus","2025-12-31"\n`);
    const s2 = computeYearStats(withExtra.records, 2026, 'quick');
    expect(s2).toEqual(s);
    expect(listYears(withExtra.records).map((y) => y.year)).toEqual([2026, 2025]);
  });

  it('builds the storyboard and a poster that uses the same values', () => {
    const scenes = buildScenes(s, { currentYear: 2027 });
    expect(scenes.map((x) => x.id)).toEqual(['opener', 'calendar', 'streak', 'months', 'weekday', 'day', 'title', 'series', 'poster']);
    expect(scenes.map((x) => x.episode)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(scenes.every((x) => x.episodes === 9 && x.sfx.startsWith('['))).toBe(true);
    expect(scenes[0]!.copy.headline).toBe('Your 2026 in five entries.');
    const poster = scenes.at(-1)!;
    expect(poster.family).toBe('poster');
    if (poster.family === 'poster') {
      expect(poster.activeDays).toBe(4);
      expect(poster.entries).toBe(5);
      expect(poster.third).toEqual({ value: '3', label: 'day streak' });
      expect(poster.featured).toEqual({ title: 'Night Bus', days: 2 });
      expect(poster.hidden?.caption).not.toContain('Night Bus');
    }
    for (const sc of scenes) {
      if (sc.hidden) {
        for (const text of Object.values(sc.hidden)) {
          expect(text).not.toContain('Night Bus');
          expect(text).not.toContain('North');
        }
      }
    }
  });

  it('says "so far" for the current year', () => {
    const scenes = buildScenes(s, { currentYear: 2026 });
    expect(scenes[0]!.copy.headline).toBe('Your 2026 so far, in 5 entries.');
  });
});

describe('calendar rules', () => {
  it('clips streaks at the year boundary', () => {
    const { records } = importText('Title,Date\nA,2025-12-30\nA,2025-12-31\nB,2026-01-01\nB,2026-01-02\n');
    expect(computeYearStats(records, 2025, 'quick')!.longestStreak.length).toBe(2);
    expect(computeYearStats(records, 2026, 'quick')!.longestStreak.length).toBe(2);
  });

  it('handles a leap day and reports tied longest runs', () => {
    const { records } = importText('Title,Date\nA,2024-02-28\nA,2024-02-29\nB,2024-03-01\nC,2024-06-01\nC,2024-06-02\nC,2024-06-03\n');
    const s = computeYearStats(records, 2024, 'quick')!;
    expect(s.longestStreak.length).toBe(3);
    expect(s.longestStreak.runs.map((r) => r.start)).toEqual(['2024-02-28', '2024-06-01']);
  });

  it('shows tied busiest days earliest first', () => {
    const { records } = importText('Title,Date\nA,2026-04-02\nB,2026-04-02\nC,2026-01-05\nD,2026-01-05\nE,2026-02-01\n');
    const s = computeYearStats(records, 2026, 'quick')!;
    expect(s.busiestDays.map((d) => d.date)).toEqual(['2026-01-05', '2026-04-02']);
  });

  it('keeps a single-row history intelligible', () => {
    const { records } = importText('Title,Date\nSolo Film,2026-07-04\n');
    const s = computeYearStats(records, 2026, 'quick')!;
    expect(s).toMatchObject({ entries: 1, activeDays: 1, distinctTitles: 1 });
    const scenes = buildScenes(s, { currentYear: 2027 });
    expect(scenes.map((x) => x.id)).toEqual(['opener', 'calendar', 'poster']);
    const poster = scenes.at(-1)!;
    if (poster.family === 'poster') expect(poster.featured).toEqual({ title: 'Solo Film', days: 1 });
  });

  it('ranks the most-watched shows and movies, with episodes grouped under their series', () => {
    const rows = [
      ...['Dawn', 'Dusk', 'Noon'].map((ep, i) => `North: Season 1: ${ep},2026-03-0${i + 1}`),
      'North: Season 2: Thaw,2026-03-04',
      'Night Bus,2026-03-05',
      'Night Bus,2026-03-06',
      'Harbor,2026-03-07',
      'Anchor,2026-03-07',
    ];
    const { records } = importText(`Title,Date\n${rows.join('\n')}\n`);
    const s = computeYearStats(records, 2026, 'quick')!;
    expect(s.topShows.map((x) => [x.title, x.kind, x.entries, x.rank])).toEqual([
      ['North', 'series', 4, 1],
      ['Night Bus', 'title', 2, 2],
      ['Anchor', 'title', 1, 3],
      ['Harbor', 'title', 1, 3],
    ]);
    expect(s.topShows[0]).toMatchObject({ episodes: 4, days: 4 });

    const scenes = buildScenes(s, { currentYear: 2027 });
    expect(scenes.map((x) => x.id).slice(-2)).toEqual(['top', 'poster']);
    const top = scenes.at(-2)!;
    if (top.family === 'top') {
      expect(top.chapter).toBe('Top of the charts');
      expect(top.rows.map((r) => r.title)).toEqual(['North', 'Night Bus', 'Anchor', 'Harbor']);
      for (const text of Object.values(top.hidden!)) {
        for (const r of top.rows) expect(text).not.toContain(r.title);
      }
    }
  });

  it('features the top series when no single title came back', () => {
    const rows = ['Dawn', 'Dusk', 'Noon'].map((ep, i) => `Black Clover: Black Clover III: ${ep},2026-03-0${i + 1}`);
    const { records } = importText(`Title,Date\n${rows.join('\n')}\nNight Bus,2026-03-04\n`);
    const scenes = buildScenes(computeYearStats(records, 2026, 'quick')!, { currentYear: 2027 });
    const poster = scenes.at(-1)!;
    if (poster.family === 'poster') expect(poster.featured).toEqual({ title: 'Black Clover', days: 3 });
  });
});

describe('ranking', () => {
  it('uses competition ranks with deterministic tie order', () => {
    const ranked = competitionRank(
      [
        { t: 'beta', n: 5 },
        { t: 'Alpha', n: 5 },
        { t: 'gamma', n: 2 },
        { t: 'delta', n: 2 },
      ],
      (x) => x.n,
      (a, b) => a.t.localeCompare(b.t),
    );
    expect(ranked.map((r) => [r.item.t, r.rank])).toEqual([
      ['Alpha', 1],
      ['beta', 1],
      ['delta', 3],
      ['gamma', 3],
    ]);
    expect(cutRanked(ranked, 3).tiedBeyond).toBe(1);
  });
});

describe('recognized series', () => {
  it('needs an explicit marker, not just a colon', () => {
    expect(recognizeEpisode('North: Season 1: Signal')).toEqual({ series: 'North', marker: 'Season 1', episode: 'Signal' });
    expect(recognizeEpisode('Salt & Smoke: Limited Series: Episode 2')?.series).toBe('Salt & Smoke');
    expect(recognizeEpisode('Star Paths: The Long Run: Season 2: Dawn')?.series).toBe('Star Paths: The Long Run');
    expect(recognizeEpisode('Mission: Improbable')).toBeNull();
    expect(recognizeEpisode('Kite Season: Part 2')).toBeNull();
    expect(recognizeEpisode('Night Bus')).toBeNull();
    expect(recognizeEpisode('Glass Onion: A Knives Out Mystery')).toBeNull();
    expect(recognizeEpisode('Episode 12')).toBeNull();
  });

  it('recognizes named seasons, story arcs and numbered episodes from real exports', () => {
    expect(recognizeEpisode('Black Clover: Black Clover III: Dawn')).toEqual({ series: 'Black Clover', marker: 'Black Clover III', episode: 'Dawn' });
    expect(recognizeEpisode('Stranger Things: Stranger Things 5: Chapter One: The Crawl')?.series).toBe('Stranger Things');
    expect(recognizeEpisode('Yowamushi Pedal: Yowamushi Pedal Grande Road: Ride On')?.series).toBe('Yowamushi Pedal');
    expect(recognizeEpisode('Cyberpunk: Edgerunners: Cyberpunk: Edgerunners 2: Zero')?.series).toBe('Cyberpunk: Edgerunners');
    expect(recognizeEpisode('Demon Slayer: Kimetsu no Yaiba: Mugen Train Arc: Flame')?.series).toBe('Demon Slayer: Kimetsu no Yaiba');
    expect(recognizeEpisode('Tomb Raider King: Episode 12')).toEqual({ series: 'Tomb Raider King', marker: '', episode: 'Episode 12' });
    // The repeated name still needs an episode after it.
    expect(recognizeEpisode('Black Clover: Black Clover III')).toBeNull();
  });
});
