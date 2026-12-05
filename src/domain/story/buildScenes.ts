import { MONTHS, WEEKDAYS, formatLongDate, formatRange, fromDayNumber, dayNumber } from '../history/dates';
import type { CivilDate } from '../history/types';
import type { BandStat, StreakRun, YearStats } from '../stats/computeYearStats';
import { BANDS } from '../stats/computeYearStats';
import { tallyGenres, type GenreMap } from '../stats/genres';
import { cutRanked } from '../stats/ranks';
import { count, fmt, formatPlayback, joinList, playbackHero, plural, unitFor, words, type Unit } from './format';

/**
 * Story scenes (plan §3 storyboard, §5 contracts). buildScenes(stats) returns ordered SceneModel
 * values with stable ids, units and accessible descriptions. Every number shown anywhere (story,
 * text summary, posters, captions) comes from these models, so they always agree.
 */

export type SceneFamily =
  | 'opener'
  | 'calendar'
  | 'streak'
  | 'months'
  | 'weekday'
  | 'day'
  | 'title'
  | 'series'
  | 'movies'
  | 'genre'
  | 'ranking'
  | 'playback'
  | 'top'
  | 'poster';

export interface SceneCopy {
  kicker: string;
  headline: string;
  /** Short line under the headline. */
  sub: string;
  /** Copyable social caption. */
  caption: string;
  /** Full accessible description of the scene's graphic. */
  description: string;
}

interface Base {
  id: string;
  /** The episode title: each chapter is an episode of the viewer's season. */
  chapter: string;
  /** 1-based episode number and the season's episode count. */
  episode: number;
  episodes: number;
  /** Closed-caption sound effect shown like a subtitle, e.g. "[drumroll]". Decorative only. */
  sfx: string;
  year: number;
  partial: boolean;
  unit: Unit;
  copy: SceneCopy;
  /** Title-free copy for "Hide title names". Null when the scene never shows titles. */
  hidden: SceneCopy | null;
}

export type SceneModel =
  | (Base & { family: 'opener'; entries: number; activeDays: number; distinctTitles: number; months: number[]; lastDate: CivilDate })
  | (Base & { family: 'calendar'; activeDays: number; activeDates: CivilDate[]; entries: number; span: number })
  | (Base & { family: 'streak'; length: number; run: StreakRun; runDates: CivilDate[]; tiedRuns: number })
  | (Base & { family: 'months'; months: number[]; leaders: number[]; entries: number })
  | (Base & { family: 'weekday'; weekdays: number[]; leaders: number[]; entries: number })
  | (Base & { family: 'day'; date: CivilDate; count: number; titles: string[]; tiedWith: number })
  | (Base & { family: 'title'; title: string; days: number; entries: number; tiedWith: number })
  | (Base & { family: 'series'; series: string; episodes: number; days: number })
  | (Base & { family: 'movies'; rows: MovieRow[]; tiedBeyond: number; movies: number; entries: number })
  | (Base & { family: 'genre'; rows: GenreRow[]; leaders: number; matchedMovies: number; totalMovies: number })
  | (Base & { family: 'ranking'; rows: { rank: number; title: string; days: number }[]; tiedBeyond: number; returning: number })
  | (Base & { family: 'playback'; seconds: number; bands: BandStat[]; leaders: string[] })
  | (Base & { family: 'top'; rows: TopRow[]; tiedBeyond: number })
  | (Base & {
      family: 'poster';
      activeDays: number;
      entries: number;
      distinctTitles: number;
      third: { value: string; label: string };
      featured: { title: string; days: number } | null;
      /** Longest run of back-to-back days (0 when there is no run of two). */
      streak: number;
      /** The most-watched shows and movies, at most five, for the share bar and lists. */
      top: { title: string; kind: 'series' | 'title'; entries: number }[];
      viewer: ViewerType;
      activeDates: CivilDate[];
      months: number[];
      monthLeaders: number[];
      weekdayLeaders: number[];
    });

/** One row of the top five: a series (episodes grouped) or a single title. */
export interface TopRow {
  rank: number;
  title: string;
  kind: 'series' | 'title';
  entries: number;
  episodes: number;
  days: number;
}

/** One of the most-played movies. */
export interface MovieRow {
  rank: number;
  title: string;
  entries: number;
  days: number;
}

/** One genre in the year's mix, with its share of the movie plays that had genre data. */
export interface GenreRow {
  rank: number;
  genre: string;
  entries: number;
  movies: number;
  /** 0–1. Shares can add up past 1, because a movie can have several genres. */
  share: number;
}

/** A share as a whole percentage, never rounded up to 100 or down to 0. */
export function percent(share: number): string {
  if (share <= 0) return '0%';
  if (share >= 1) return '100%';
  return `${Math.min(99, Math.max(1, Math.round(share * 100)))}%`;
}

/** The small line under a top-five title: episodes for a series, days for anything else. */
export function topRowDetail(row: TopRow): string {
  return row.kind === 'series' ? count(row.episodes, 'episode', 'episodes') : `Logged on ${count(row.days, 'day', 'days')}`;
}

/** A light-hearted label for the year's viewing habit, printed on the finale cards. */
export interface ViewerType {
  label: string;
  /** One sentence for the headline card. */
  line: string;
}

/**
 * The first rule that matches wins: a series that took a fifth of the year, a week-long run,
 * weekends, late nights, rewatching, variety, and otherwise a casual viewer.
 */
export function viewerType(stats: YearStats): ViewerType {
  const lead = stats.topShows[0];
  if (lead && lead.kind === 'series' && lead.entries >= 10 && lead.entries / stats.entries >= 0.2) return { label: 'Binge-watcher', line: 'A proper binge-watcher.' };
  if (stats.longestStreak.length >= 7) return { label: 'Daily regular', line: 'Barely took a day off.' };
  if (stats.weekdayLeaders.length > 0 && stats.weekdayLeaders.every((d) => d >= 5)) return { label: 'Weekend warrior', line: 'Weekends were for watching.' };
  const bands = stats.playback?.bandLeaders ?? [];
  if (bands.length > 0 && bands.every((b) => b === 'late' || b === 'overnight')) return { label: 'Night owl', line: 'Up past bedtime, again.' };
  if (stats.returningTitles.length >= 3 && stats.returningTitles.length / stats.distinctTitles >= 0.25) return { label: 'Comfort rewatcher', line: 'Old favourites, on repeat.' };
  if (stats.distinctTitles >= 10 && stats.distinctTitles / stats.entries >= 0.8) return { label: 'Explorer', line: 'Always something new.' };
  return { label: 'Casual viewer', line: 'Watching on your own terms.' };
}

export type SceneOf<F extends SceneFamily> = Extract<SceneModel, { family: F }>;

export function copyFor(scene: SceneModel, hideTitles: boolean): SceneCopy {
  return hideTitles && scene.hidden ? scene.hidden : scene.copy;
}

const yearPhrase = (year: number, partial: boolean) => (partial ? `${year} so far` : String(year));

export interface SceneOptions {
  currentYear: number;
  /** Genres per movie title. Without them (offline, or no match) the genre episode is left out. */
  genres?: GenreMap | null;
}

export function buildScenes(stats: YearStats, opts: SceneOptions): SceneModel[] {
  const { year } = stats;
  const partial = year >= opts.currentYear;
  const unit = unitFor(stats.kind);
  // Episode numbers are filled in once the season's line-up is known.
  const base = { year, partial, unit, episode: 0, episodes: 0 };
  const yp = yearPhrase(year, partial);
  const scenes: SceneModel[] = [];

  // Opening credits
  {
    const headline = partial
      ? `Your ${year} so far, in ${count(stats.entries, unit.one, unit.many)}.`
      : `Your ${year} in ${stats.entries <= 10 ? `${words(stats.entries)} ${plural(stats.entries, unit.one, unit.many)}` : count(stats.entries, unit.one, unit.many)}.`;
    scenes.push({
      ...base,
      id: 'opener',
      family: 'opener',
      chapter: 'Pilot',
      sfx: '[theme music swells]',
      entries: stats.entries,
      activeDays: stats.activeDays,
      distinctTitles: stats.distinctTitles,
      months: stats.months,
      lastDate: stats.lastDate,
      copy: {
        kicker: partial ? 'Your year so far' : 'Your year, wrapped',
        headline,
        sub: `Recorded ${formatRange(stats.firstDate, stats.lastDate)}`,
        caption: `${headline} Made with Wrapflix.`,
        description: `${headline} The history for ${year} runs from ${formatLongDate(stats.firstDate)} to ${formatLongDate(stats.lastDate)}.`,
      },
      hidden: null,
    });
  }

  // Showing days
  {
    const headline = `${count(stats.activeDays, 'day', 'days')} with something on.`;
    const byMonth = MONTHS.map((m, i) => ({ m, n: stats.activeDates.filter((d) => Number(d.slice(5, 7)) === i + 1).length })).filter((x) => x.n > 0);
    const description =
      stats.activeDays <= 12
        ? `${headline} The active dates were ${joinList(stats.activeDates.map((d) => formatLongDate(d, false)))}.`
        : `${headline} Active days by month: ${byMonth.map((x) => `${x.m} ${x.n}`).join(', ')}.`;
    scenes.push({
      ...base,
      id: 'calendar',
      family: 'calendar',
      chapter: 'Showing up',
      sfx: '[remote clicks]',
      activeDays: stats.activeDays,
      activeDates: stats.activeDates,
      entries: stats.entries,
      // Days the season covers: the whole year, or up to the last recorded day while it is still on.
      span: partial ? dayNumber(stats.lastDate) - dayNumber(`${year}-01-01`) + 1 : dayNumber(`${year}-12-31`) - dayNumber(`${year}-01-01`) + 1,
      copy: {
        kicker: 'Showing days',
        headline,
        sub: `${count(stats.entries, unit.one, unit.many)} across ${count(stats.activeDays, 'day', 'days')} in ${yp}`,
        caption: `${stats.activeDays} ${plural(stats.activeDays, 'day', 'days')} with something on in ${yp}. Made with Wrapflix.`,
        description,
      },
      hidden: null,
    });
  }

  // The streak (featured only from two days up)
  if (stats.longestStreak.length >= 2) {
    const run = stats.longestStreak.runs[0]!;
    const tiedRuns = stats.longestStreak.runs.length - 1;
    const runDates: CivilDate[] = [];
    for (let n = dayNumber(run.start); n <= dayNumber(run.end); n++) runDates.push(fromDayNumber(n));
    const range = formatRange(run.start, run.end);
    const headline = `${count(run.length, 'day', 'days')} in a row.`;
    const tieNote = tiedRuns > 0 ? ` Tied with ${count(tiedRuns, 'other run', 'other runs')} of the same length.` : '';
    scenes.push({
      ...base,
      id: 'streak',
      family: 'streak',
      chapter: 'No days off',
      sfx: '[cliffhanger music]',
      length: run.length,
      run,
      runDates,
      tiedRuns,
      copy: {
        kicker: 'Binge streak',
        headline,
        sub: tiedRuns > 0 ? `${range} · first of ${tiedRuns + 1} equal runs` : range,
        caption: `My longest run in ${yp}: ${run.length} days in a row, ${range}. Made with Wrapflix.`,
        description: `Your longest run of consecutive active days was ${run.length} days, from ${formatLongDate(run.start)} to ${formatLongDate(run.end)}.${tieNote}${
          tiedRuns > 0 ? ` All equal runs: ${stats.longestStreak.runs.map((r) => formatRange(r.start, r.end)).join('; ')}.` : ''
        }`,
      },
      hidden: null,
    });
  }

  // By the month (needs at least two months to compare)
  if (stats.months.filter((m) => m > 0).length >= 2) {
    const leaders = stats.monthLeaders;
    const top = stats.months[leaders[0]!]!;
    const names = leaders.map((i) => MONTHS[i]!);
    const headline =
      leaders.length === 1
        ? `${names[0]} had ${fmt(top)} of your ${count(stats.entries, unit.one, unit.many)}.`
        : leaders.length <= 3
          ? `${joinList(names)} tied at ${count(top, unit.one, unit.many)} each.`
          : `${names[0]} tied with ${leaders.length - 1} other months at ${count(top, unit.one, unit.many)}.`;
    scenes.push({
      ...base,
      id: 'months',
      family: 'months',
      chapter: 'Peak season',
      sfx: '[applause]',
      months: stats.months,
      leaders,
      entries: stats.entries,
      copy: {
        kicker: 'Peak season',
        headline,
        sub: leaders.length === 1 ? `Your busiest month of ${yp}` : `Your busiest months of ${yp}`,
        caption: `${headline} Made with Wrapflix.`,
        description: `${headline} ${MONTHS.map((m, i) => `${m}: ${fmt(stats.months[i]!)}`).join(', ')}.`,
      },
      hidden: null,
    });
  }

  // Your go-to day of the week (needs at least two weekdays to compare)
  if (stats.weekdays.filter((n) => n > 0).length >= 2) {
    const leaders = stats.weekdayLeaders;
    const top = stats.weekdays[leaders[0]!]!;
    const names = leaders.map((i) => WEEKDAYS[i]!);
    const headline =
      leaders.length === 1 ? `${names[0]} was your go-to day.` : leaders.length <= 3 ? `${joinList(names)} tied as your go-to days.` : `${leaders.length} days tied as your go-to day.`;
    scenes.push({
      ...base,
      id: 'weekday',
      family: 'weekday',
      chapter: 'Appointment viewing',
      sfx: '[popcorn popping]',
      weekdays: stats.weekdays,
      leaders,
      entries: stats.entries,
      copy: {
        kicker: 'Your go-to day',
        headline,
        sub: leaders.length === 1 ? `${count(top, unit.one, unit.many)} on ${names[0]}s` : `${count(top, unit.one, unit.many)} each`,
        caption: `${headline} Made with Wrapflix.`,
        description: `${headline} ${WEEKDAYS.map((d, i) => `${d}: ${fmt(stats.weekdays[i]!)}`).join(', ')}.`,
      },
      hidden: null,
    });
  }

  // Your biggest day (only meaningful with more than one row on a date)
  const busiest = stats.busiestDays[0];
  if (busiest && busiest.count >= 2) {
    const tiedWith = stats.busiestDays.length - 1;
    const dateText = formatLongDate(busiest.date, false);
    const headline = `${dateText}: ${count(busiest.count, unit.one, unit.many)}.`;
    const shown = busiest.titles.slice(0, 3);
    const more = busiest.titles.length - shown.length;
    const titleLine = `Logged that day: ${joinList(shown)}${more > 0 ? ` and ${count(more, 'other', 'others')}` : ''}.`;
    const tieLine = tiedWith > 0 ? ` Tied with ${count(tiedWith, 'other day', 'other days')}: ${stats.busiestDays.slice(1).map((d) => formatLongDate(d.date, false)).join(', ')}.` : '';
    scenes.push({
      ...base,
      id: 'day',
      family: 'day',
      chapter: 'The marathon',
      sfx: '[couch creaks]',
      date: busiest.date,
      count: busiest.count,
      titles: busiest.titles,
      tiedWith,
      copy: {
        kicker: 'Marathon day',
        headline,
        sub: tiedWith > 0 ? `Earliest of ${tiedWith + 1} tied days` : `${count(busiest.titles.length, 'title', 'titles')} that day`,
        caption: `My biggest day of ${yp}: ${formatLongDate(busiest.date)}, with ${count(busiest.count, unit.one, unit.many)}. Made with Wrapflix.`,
        description: `${headline} ${titleLine}${tieLine}`,
      },
      hidden: {
        kicker: 'Marathon day',
        headline,
        sub: tiedWith > 0 ? `Earliest of ${tiedWith + 1} tied days` : `${count(busiest.titles.length, 'title', 'titles')} that day`,
        caption: `My biggest day of ${yp}: ${formatLongDate(busiest.date)}, with ${count(busiest.count, unit.one, unit.many)}. Made with Wrapflix.`,
        description: `${headline} ${count(busiest.titles.length, 'different title', 'different titles')} that day.${tieLine}`,
      },
    });
  }

  // The return: the title seen on the most distinct dates
  const top = stats.returningTitles[0];
  if (top) {
    const tiedWith = stats.returningTitles.filter((t) => t.rank === 1).length - 1;
    const headline = `${top.title} came back.`;
    const sub = `Logged on ${count(top.days, 'day', 'days')}${tiedWith > 0 ? ` · tied with ${count(tiedWith, 'other', 'others')}` : ''}`;
    const hiddenHeadline = tiedWith > 0 ? `${words(tiedWith + 1)} titles tied for most returns.` : 'One title kept coming back.';
    scenes.push({
      ...base,
      id: 'title',
      family: 'title',
      chapter: 'On repeat',
      sfx: '[rewind noises]',
      title: top.title,
      days: top.days,
      entries: top.entries,
      tiedWith,
      copy: {
        kicker: tiedWith > 0 ? 'Tied for most returns' : 'On repeat',
        headline,
        sub,
        caption: `${top.title} kept coming back in ${yp}: logged on ${top.days} days. Made with Wrapflix.`,
        description: `${top.title} was logged on ${count(top.days, 'different day', 'different days')}, between ${formatLongDate(top.first, false)} and ${formatLongDate(top.last, false)}.${
          tiedWith > 0 ? ` Tied with ${joinList(stats.returningTitles.filter((t) => t.rank === 1).slice(1).map((t) => t.title))}.` : ''
        }`,
      },
      hidden: {
        kicker: 'On repeat',
        headline: hiddenHeadline.charAt(0).toUpperCase() + hiddenHeadline.slice(1),
        sub: `Logged on ${count(top.days, 'day', 'days')}`,
        caption: `One title kept coming back in ${yp}: logged on ${top.days} days. Made with Wrapflix.`,
        description: `Your most-returned title was logged on ${count(top.days, 'different day', 'different days')}. Title names are hidden.`,
      },
    });
  }

  // A recognized series
  const s = stats.series[0];
  if (s && s.episodes >= 2) {
    const headline = `One series, ${fmt(s.episodes)} different logged episodes.`;
    scenes.push({
      ...base,
      id: 'series',
      family: 'series',
      chapter: 'Season pass',
      sfx: '[“Previously on…”]',
      series: s.series,
      episodes: s.episodes,
      days: s.days,
      copy: {
        kicker: 'Season pass',
        headline,
        sub: `${s.series} · across ${count(s.days, 'day', 'days')}`,
        caption: `${s.series}: ${s.episodes} different episodes logged in ${yp}. Made with Wrapflix.`,
        description: `${s.series} had ${count(s.episodes, 'different episode title', 'different episode titles')} logged across ${count(s.days, 'day', 'days')}. Series are recognized only from explicit season, part or limited-series markers in titles.`,
      },
      hidden: {
        kicker: 'Season pass',
        headline,
        sub: `Across ${count(s.days, 'day', 'days')}`,
        caption: `One series, ${s.episodes} different episodes logged in ${yp}. Made with Wrapflix.`,
        description: `One recognized series had ${count(s.episodes, 'different episode title', 'different episode titles')} across ${count(s.days, 'day', 'days')}. Title names are hidden.`,
      },
    });
  }

  // Feature presentation: the most-played movies (needs at least three to be a list)
  if (stats.movies.length >= 3) {
    const ranked = stats.movies.map((m) => ({ item: m, rank: m.rank }));
    const { shown, tiedBeyond } = cutRanked(ranked, 5);
    const rows: MovieRow[] = shown.map(({ item, rank }) => ({ rank, title: item.title, entries: item.entries, days: item.days }));
    const lead = rows[0]!;
    const entries = stats.movies.reduce((n, m) => n + m.entries, 0);
    const headline = `${lead.title} was your most-played movie.`;
    const sub = `${count(stats.movies.length, 'movie', 'movies')} · ${count(entries, unit.one, unit.many)}`;
    const list = rows.map((r) => `${r.rank}. ${r.title}, ${count(r.entries, unit.one, unit.many)}`).join('; ');
    const tieNote = tiedBeyond > 0 ? ` ${count(tiedBeyond, 'more movie', 'more movies')} tied at the last rank.` : '';
    const note = ' Movies are titles with no season or episode markers, so a special or two may be counted with them.';
    scenes.push({
      ...base,
      id: 'movies',
      family: 'movies',
      chapter: 'Feature presentation',
      sfx: '[projector whirs]',
      rows,
      tiedBeyond,
      movies: stats.movies.length,
      entries,
      copy: {
        kicker: 'Feature presentation',
        headline,
        sub,
        caption: `My top movies of ${yp}: ${rows.slice(0, 3).map((r) => r.title).join(', ')}. Made with Wrapflix.`,
        description: `Your most-played movies of ${yp}, ranked by ${unit.many}: ${list}.${tieNote}${note}`,
      },
      hidden: {
        kicker: 'Feature presentation',
        headline: `Your top ${rows.length} movies of ${yp}.`,
        sub,
        caption: `My top ${rows.length} movies of ${yp}, wrapped. Made with Wrapflix.`,
        description: `Your top ${rows.length} movies had ${joinList(rows.map((r) => count(r.entries, unit.one, unit.many)))}. Title names are hidden.${note}`,
      },
    });
  }

  // Typecast: the genre that was on screen most, from the movies' looked-up genres
  const tally = opts.genres ? tallyGenres(stats.movies, opts.genres) : null;
  const leadGenre = tally?.genres[0];
  if (tally && leadGenre && tally.matchedMovies >= 3 && leadGenre.entries >= 2) {
    const rows: GenreRow[] = tally.genres.slice(0, 5).map((g) => ({ ...g, share: g.entries / tally.matchedEntries }));
    const leaders = tally.genres.filter((g) => g.rank === 1).map((g) => g.genre);
    const share = percent(rows[0]!.share);
    const headline = leaders.length === 1 ? `${leaders[0]} was your genre.` : `${joinList(leaders.slice(0, 3))} tied as your genre.`;
    const from =
      tally.matchedMovies === tally.totalMovies
        ? `all ${count(tally.totalMovies, 'movie', 'movies')}`
        : `${fmt(tally.matchedMovies)} of your ${count(tally.totalMovies, 'movie', 'movies')}`;
    scenes.push({
      ...base,
      id: 'genre',
      family: 'genre',
      chapter: 'Typecast',
      sfx: '[clapperboard snaps]',
      rows,
      leaders: leaders.length,
      matchedMovies: tally.matchedMovies,
      totalMovies: tally.totalMovies,
      copy: {
        kicker: 'Your genre',
        headline,
        sub: `In ${share} of your movie ${unit.many}`,
        caption: `My ${yp} genre: ${leaders[0]}, in ${share} of my movie ${unit.many}. Made with Wrapflix.`,
        description: `${headline} Share of movie ${unit.many} by genre: ${rows.map((r) => `${r.genre} ${percent(r.share)}`).join(', ')}. Genres were matched for ${from}; a movie with several genres counts for each.`,
      },
      hidden: null,
    });
  }

  // Ranking of returning titles (needs at least three to be a list)
  if (stats.returningTitles.length >= 3) {
    const ranked = stats.returningTitles.map((t) => ({ item: t, rank: t.rank }));
    const { shown, tiedBeyond } = cutRanked(ranked, 5);
    const rows = shown.map(({ item, rank }) => ({ rank, title: item.title, days: item.days }));
    const headline = `${count(stats.returningTitles.length, 'title', 'titles')} came back on more than one day.`;
    const list = rows.map((r) => `${r.rank}. ${r.title}, ${count(r.days, 'day', 'days')}`).join('; ');
    const tieNote = tiedBeyond > 0 ? ` ${count(tiedBeyond, 'more title', 'more titles')} tied at the last rank.` : '';
    scenes.push({
      ...base,
      id: 'ranking',
      family: 'ranking',
      chapter: 'The ensemble',
      sfx: '[drumroll]',
      rows,
      tiedBeyond,
      returning: stats.returningTitles.length,
      copy: {
        kicker: `Your top ${rows.length}`,
        headline,
        sub: 'Ranked by days logged',
        caption: `My most-returned titles of ${yp}: ${rows.slice(0, 3).map((r) => r.title).join(', ')}. Made with Wrapflix.`,
        description: `${headline} ${list}.${tieNote}`,
      },
      hidden: {
        kicker: `Your top ${rows.length}`,
        headline,
        sub: 'Ranked by days logged · names hidden',
        caption: `${stats.returningTitles.length} titles came back on more than one day in ${yp}. Made with Wrapflix.`,
        description: `${headline} The top ${rows.length} were logged on ${joinList(rows.map((r) => String(r.days)))} days. Title names are hidden.`,
      },
    });
  }

  // Recorded playback (detailed activity only)
  if (stats.playback && stats.playback.totalSeconds > 0) {
    const pb = stats.playback;
    const leaderLabels = pb.bandLeaders.map((id) => BANDS.find((b) => b.id === id)!.label.toLowerCase());
    const headline = `${formatPlayback(pb.totalSeconds)} of recorded playback.`;
    const sub = leaderLabels.length ? `Most sessions started ${leaderLabels.length > 1 ? `in a tie: ${joinList(leaderLabels)}` : `in the ${leaderLabels[0]}`}` : '';
    scenes.push({
      ...base,
      id: 'playback',
      family: 'playback',
      chapter: 'Prime time',
      sfx: '[TV hum]',
      seconds: pb.totalSeconds,
      bands: pb.bands,
      leaders: pb.bandLeaders,
      copy: {
        kicker: 'Screen time',
        headline,
        sub,
        caption: `${formatPlayback(pb.totalSeconds)} of recorded playback in ${yp}. Made with Wrapflix.`,
        description: `${headline} Session starts by local time: ${pb.bands.map((b) => `${b.label} (${b.range}) ${b.starts}`).join(', ')}. Overlapping sessions can add up, and recorded playback does not show attention or completion.`,
      },
      hidden: null,
    });
  }

  // Top of the charts: the most-watched shows and movies, episodes grouped under their series
  if (stats.topShows.length >= 3) {
    const ranked = stats.topShows.map((x) => ({ item: x, rank: x.rank }));
    const { shown, tiedBeyond } = cutRanked(ranked, 5);
    const rows: TopRow[] = shown.map(({ item, rank }) => ({ rank, title: item.title, kind: item.kind, entries: item.entries, episodes: item.episodes, days: item.days }));
    const lead = rows[0]!;
    const headline = `${lead.title} topped your ${yp}.`;
    const list = rows.map((r) => `${r.rank}. ${r.title}, ${count(r.entries, unit.one, unit.many)}`).join('; ');
    const tieNote = tiedBeyond > 0 ? ` ${count(tiedBeyond, 'more title', 'more titles')} tied at the last rank.` : '';
    scenes.push({
      ...base,
      id: 'top',
      family: 'top',
      chapter: 'Top of the charts',
      sfx: '[crowd cheers]',
      rows,
      tiedBeyond,
      copy: {
        kicker: `Your top ${rows.length}`,
        headline,
        sub: 'Most-watched shows and movies',
        caption: `My top ${rows.length} of ${yp}: ${rows.map((r) => r.title).join(', ')}. Made with Wrapflix.`,
        description: `Your most-watched shows and movies, ranked by ${unit.many}, with episodes counted under their series: ${list}.${tieNote}`,
      },
      hidden: {
        kicker: `Your top ${rows.length}`,
        headline: `Your top ${rows.length} of ${yp}.`,
        sub: 'Most-watched shows and movies · names hidden',
        caption: `My top ${rows.length} of ${yp}, wrapped. Made with Wrapflix.`,
        description: `Your top ${rows.length} shows and movies had ${joinList(rows.map((r) => count(r.entries, unit.one, unit.many)))}. Title names are hidden.`,
      },
    });
  }

  // End credits: the year poster
  {
    const streakLen = stats.longestStreak.length;
    const third =
      stats.playback && stats.playback.totalSeconds > 0
        ? (() => {
            const h = playbackHero(stats.playback!.totalSeconds);
            return { value: h.value, label: `${h.unit} of playback` };
          })()
        : streakLen >= 2
          ? { value: fmt(streakLen), label: 'day streak' }
          : { value: fmt(stats.distinctTitles), label: plural(stats.distinctTitles, 'logged title', 'logged titles') };
    // Binge watchers rarely log the same episode twice, so their top series stands in for a returning title.
    const series = stats.series[0];
    const featured = top
      ? { title: top.title, days: top.days }
      : series && series.episodes >= 2
        ? { title: series.series, days: series.days }
        : stats.entries === 1 || stats.activeDays === 1
          ? { title: stats.firstDay.titles[0]!, days: 1 }
          : null;
    const headline = `Save your ${year} poster.`;
    const facts = `${count(stats.activeDays, 'active day', 'active days')}, ${count(stats.entries, unit.one, unit.many)}, ${third.value} ${third.label}`;
    scenes.push({
      ...base,
      id: 'poster',
      family: 'poster',
      chapter: 'Season finale',
      sfx: '[credits music]',
      activeDays: stats.activeDays,
      entries: stats.entries,
      distinctTitles: stats.distinctTitles,
      third,
      featured,
      streak: streakLen >= 2 ? streakLen : 0,
      top: stats.topShows.slice(0, 5).map((x) => ({ title: x.title, kind: x.kind, entries: x.entries })),
      viewer: viewerType(stats),
      activeDates: stats.activeDates,
      months: stats.months,
      monthLeaders: stats.monthLeaders,
      weekdayLeaders: stats.weekdayLeaders,
      copy: {
        kicker: 'That’s a wrap',
        headline,
        sub: facts,
        caption: `My ${yp}, wrapped: ${facts}${featured ? `. ${featured.title}${featured.days > 1 ? ` logged on ${featured.days} days` : ''}` : ''}. Made with Wrapflix.`,
        description: `Year poster for ${yp}: ${facts}.${featured ? ` Featured title: ${featured.title}${featured.days > 1 ? `, logged on ${featured.days} days` : ''}.` : ''}`,
      },
      hidden: featured
        ? {
            kicker: 'That’s a wrap',
            headline,
            sub: facts,
            caption: `My ${yp}, wrapped: ${facts}, ${count(stats.distinctTitles, 'logged title', 'logged titles')}. Made with Wrapflix.`,
            description: `Year poster for ${yp}: ${facts}, ${count(stats.distinctTitles, 'logged title', 'logged titles')}. Title names are hidden.`,
          }
        : null,
    });
  }

  scenes.forEach((scene, i) => {
    scene.episode = i + 1;
    scene.episodes = scenes.length;
  });
  return scenes;
}

/** The one personal finding that leads the recap home. */
export function leadFinding(stats: YearStats): { value: string; label: string; line: string } {
  const unit = unitFor(stats.kind);
  if (stats.longestStreak.length >= 3) {
    const run = stats.longestStreak.runs[0]!;
    return { value: fmt(stats.longestStreak.length), label: 'days in a row', line: `Your longest run: ${formatRange(run.start, run.end)}.` };
  }
  return {
    value: fmt(stats.activeDays),
    label: plural(stats.activeDays, 'day with something on', 'days with something on'),
    line: `${count(stats.entries, unit.one, unit.many)} and ${count(stats.distinctTitles, 'logged title', 'logged titles')}.`,
  };
}
