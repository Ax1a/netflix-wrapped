import type { CivilDate, DatedRecord, SourceKind } from '../history/types';
import { dayNumber, fromDayNumber, weekdayIndex } from '../history/dates';
import { recognizeEpisode } from './episodes';
import { compareTitles, competitionRank } from './ranks';

/** Bump whenever a calculation changes; cached results with another version are discarded. */
export const STATS_VERSION = 4;

export interface YearSummary {
  year: number;
  count: number;
  first: CivilDate;
  last: CivilDate;
}

export interface TitleStat {
  title: string;
  /** Distinct dates the title was logged. */
  days: number;
  entries: number;
  rank: number;
  first: CivilDate;
  last: CivilDate;
}

export interface SeriesStat {
  series: string;
  /** Distinct full episode titles. */
  episodes: number;
  days: number;
  entries: number;
  rank: number;
}

/** A show or a movie: episodes grouped under their series, anything else as its own title. */
export interface ShowStat {
  title: string;
  kind: 'series' | 'title';
  entries: number;
  /** Distinct episode titles for a series; 1 for a single title. */
  episodes: number;
  days: number;
  rank: number;
}

/** A title with no season or episode markers: a film, a special or another one-off. */
export interface MovieStat {
  title: string;
  entries: number;
  /** Distinct dates the title was logged. */
  days: number;
  rank: number;
}

/** How many ranked shows the stats keep: enough for a top five and a few ties. */
export const TOP_SHOWS_KEPT = 10;

export interface StreakRun {
  start: CivilDate;
  end: CivilDate;
  length: number;
}

export interface DayCount {
  date: CivilDate;
  count: number;
  /** Distinct titles on that date, in display order. A date cannot tell us playback order. */
  titles: string[];
}

export type BandId = 'overnight' | 'morning' | 'afternoon' | 'evening' | 'late';

export const BANDS: { id: BandId; label: string; range: string; from: number; to: number }[] = [
  { id: 'overnight', label: 'After midnight', range: '00:00–04:59', from: 0, to: 5 },
  { id: 'morning', label: 'Morning', range: '05:00–11:59', from: 5, to: 12 },
  { id: 'afternoon', label: 'Afternoon', range: '12:00–16:59', from: 12, to: 17 },
  { id: 'evening', label: 'Evening', range: '17:00–20:59', from: 17, to: 21 },
  { id: 'late', label: 'Late evening', range: '21:00–23:59', from: 21, to: 24 },
];

export interface BandStat {
  id: BandId;
  label: string;
  range: string;
  starts: number;
}

export interface PlaybackStats {
  totalSeconds: number;
  bands: BandStat[];
  bandLeaders: BandId[];
  longestDay: { date: CivilDate; seconds: number };
}

export interface YearStats {
  version: number;
  year: number;
  kind: SourceKind;
  /** Accepted rows: entries for the quick export, sessions for detailed activity. */
  entries: number;
  distinctTitles: number;
  activeDays: number;
  firstDate: CivilDate;
  lastDate: CivilDate;
  activeDates: CivilDate[];
  longestStreak: { length: number; runs: StreakRun[] };
  months: number[];
  monthLeaders: number[];
  weekdays: number[];
  weekdayLeaders: number[];
  busiestDays: DayCount[];
  /** Titles logged on two or more distinct dates, competition-ranked by dates. */
  returningTitles: TitleStat[];
  series: SeriesStat[];
  /** Most-watched shows and movies by entries, episodes grouped under their series. At most TOP_SHOWS_KEPT. */
  topShows: ShowStat[];
  /**
   * Every title without series markers, ranked by entries then days. Kept whole, because the genre
   * episode weighs each movie by how often it was played.
   */
  movies: MovieStat[];
  firstDay: DayCount;
  lastDay: DayCount;
  playback: PlaybackStats | null;
}

export function yearOf(date: CivilDate): number {
  return Number(date.slice(0, 4));
}

export function listYears(records: DatedRecord[]): YearSummary[] {
  const map = new Map<number, YearSummary>();
  for (const r of records) {
    const y = yearOf(r.date);
    const cur = map.get(y);
    if (!cur) map.set(y, { year: y, count: 1, first: r.date, last: r.date });
    else {
      cur.count++;
      if (r.date < cur.first) cur.first = r.date;
      if (r.date > cur.last) cur.last = r.date;
    }
  }
  return [...map.values()].sort((a, b) => b.year - a.year);
}

function leaders(bins: number[]): number[] {
  const max = Math.max(...bins);
  if (max <= 0) return [];
  return bins.flatMap((v, i) => (v === max ? [i] : []));
}

function dayCount(date: CivilDate, count: number, titles: Set<string>): DayCount {
  return { date, count, titles: [...titles].sort(compareTitles) };
}

export function computeYearStats(all: DatedRecord[], year: number, kind: SourceKind): YearStats | null {
  const records = all.filter((r) => yearOf(r.date) === year);
  if (records.length === 0) return null;

  const months = new Array<number>(12).fill(0);
  const weekdays = new Array<number>(7).fill(0);
  const byDate = new Map<CivilDate, { count: number; titles: Set<string>; seconds: number }>();
  const byTitle = new Map<string, { dates: Set<CivilDate>; entries: number; first: CivilDate; last: CivilDate }>();
  const bySeries = new Map<string, { episodes: Set<string>; dates: Set<CivilDate>; entries: number }>();
  const byShow = new Map<string, { title: string; kind: ShowStat['kind']; episodes: Set<string>; dates: Set<CivilDate>; entries: number }>();
  const bandStarts = new Map<BandId, number>(BANDS.map((b) => [b.id, 0]));
  let totalSeconds = 0;
  let hasDurations = false;

  for (const r of records) {
    months[Number(r.date.slice(5, 7)) - 1]!++;
    weekdays[weekdayIndex(r.date)]!++;

    let d = byDate.get(r.date);
    if (!d) byDate.set(r.date, (d = { count: 0, titles: new Set(), seconds: 0 }));
    d.count++;
    d.titles.add(r.title);

    let t = byTitle.get(r.title);
    if (!t) byTitle.set(r.title, (t = { dates: new Set(), entries: 0, first: r.date, last: r.date }));
    t.dates.add(r.date);
    t.entries++;
    if (r.date < t.first) t.first = r.date;
    if (r.date > t.last) t.last = r.date;

    const ep = recognizeEpisode(r.title);
    if (ep) {
      let s = bySeries.get(ep.series);
      if (!s) bySeries.set(ep.series, (s = { episodes: new Set(), dates: new Set(), entries: 0 }));
      s.episodes.add(r.title);
      s.dates.add(r.date);
      s.entries++;
    }
    // A series name can match a film's title, so the kind is part of the key.
    const showKey = ep ? `s:${ep.series}` : `t:${r.title}`;
    let show = byShow.get(showKey);
    if (!show) byShow.set(showKey, (show = { title: ep ? ep.series : r.title, kind: ep ? 'series' : 'title', episodes: new Set(), dates: new Set(), entries: 0 }));
    show.episodes.add(r.title);
    show.dates.add(r.date);
    show.entries++;

    if (typeof r.durationSec === 'number') {
      hasDurations = true;
      totalSeconds += r.durationSec;
      d.seconds += r.durationSec;
    }
    if (typeof r.hour === 'number') {
      const band = BANDS.find((b) => r.hour! >= b.from && r.hour! < b.to);
      if (band) bandStarts.set(band.id, (bandStarts.get(band.id) ?? 0) + 1);
    }
  }

  const activeDates = [...byDate.keys()].sort();

  // Longest run of consecutive civil dates, clipped to the year because only this year's dates are present.
  const runs: StreakRun[] = [];
  let runStart = activeDates[0]!;
  let prev = dayNumber(runStart);
  for (let i = 1; i <= activeDates.length; i++) {
    const cur = i < activeDates.length ? dayNumber(activeDates[i]!) : Number.NaN;
    if (cur !== prev + 1) {
      const startN = dayNumber(runStart);
      runs.push({ start: runStart, end: fromDayNumber(prev), length: prev - startN + 1 });
      if (i < activeDates.length) runStart = activeDates[i]!;
    }
    prev = cur;
  }
  const longest = Math.max(...runs.map((r) => r.length));

  const busiestCount = Math.max(...[...byDate.values()].map((d) => d.count));
  const busiestDays = [...byDate]
    .filter(([, d]) => d.count === busiestCount)
    .map(([date, d]) => dayCount(date, d.count, d.titles))
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  const titleStats = [...byTitle].map(([title, t]) => ({ title, days: t.dates.size, entries: t.entries, first: t.first, last: t.last }));
  const returningTitles: TitleStat[] = competitionRank(
    titleStats.filter((t) => t.days >= 2),
    (t) => t.days,
    (a, b) => compareTitles(a.title, b.title),
  ).map(({ item, rank }) => ({ ...item, rank }));

  const series: SeriesStat[] = competitionRank(
    [...bySeries].map(([name, s]) => ({ series: name, episodes: s.episodes.size, days: s.dates.size, entries: s.entries })),
    (s) => s.episodes,
    (a, b) => compareTitles(a.series, b.series),
  ).map(({ item, rank }) => ({ ...item, rank }));

  const topShows: ShowStat[] = competitionRank(
    [...byShow.values()].map((x) => ({ title: x.title, kind: x.kind, entries: x.entries, episodes: x.episodes.size, days: x.dates.size })),
    (x) => x.entries,
    (a, b) => b.days - a.days || compareTitles(a.title, b.title),
  )
    .slice(0, TOP_SHOWS_KEPT)
    .map(({ item, rank }) => ({ ...item, rank }));

  const movies: MovieStat[] = competitionRank(
    [...byShow.values()].filter((x) => x.kind === 'title').map((x) => ({ title: x.title, entries: x.entries, days: x.dates.size })),
    (x) => x.entries,
    (a, b) => b.days - a.days || compareTitles(a.title, b.title),
  ).map(({ item, rank }) => ({ ...item, rank }));

  const firstDate = activeDates[0]!;
  const lastDate = activeDates[activeDates.length - 1]!;
  const first = byDate.get(firstDate)!;
  const last = byDate.get(lastDate)!;

  let playback: PlaybackStats | null = null;
  if (hasDurations) {
    const bands: BandStat[] = BANDS.map((b) => ({ id: b.id, label: b.label, range: b.range, starts: bandStarts.get(b.id) ?? 0 }));
    const maxStarts = Math.max(...bands.map((b) => b.starts));
    let longestDay = { date: firstDate, seconds: -1 };
    for (const date of activeDates) {
      const s = byDate.get(date)!.seconds;
      if (s > longestDay.seconds) longestDay = { date, seconds: s };
    }
    playback = {
      totalSeconds,
      bands,
      bandLeaders: maxStarts > 0 ? bands.filter((b) => b.starts === maxStarts).map((b) => b.id) : [],
      longestDay,
    };
  }

  return {
    version: STATS_VERSION,
    year,
    kind,
    entries: records.length,
    distinctTitles: byTitle.size,
    activeDays: activeDates.length,
    firstDate,
    lastDate,
    activeDates,
    longestStreak: { length: longest, runs: runs.filter((r) => r.length === longest) },
    months,
    monthLeaders: leaders(months),
    weekdays,
    weekdayLeaders: leaders(weekdays),
    busiestDays,
    returningTitles,
    series,
    topShows,
    movies,
    firstDay: dayCount(firstDate, first.count, first.titles),
    lastDay: dayCount(lastDate, last.count, last.titles),
    playback,
  };
}
