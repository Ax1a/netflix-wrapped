'use client';

import { MONTHS, WEEKDAYS, formatLongDate, formatRange } from '@/domain/history/dates';
import type { YearStats } from '@/domain/stats/computeYearStats';
import { tallyGenres, type GenreMap } from '@/domain/stats/genres';
import { percent } from '@/domain/story/buildScenes';
import { count, fmt, formatPlayback, unitFor } from '@/domain/story/format';
import styles from './recap.module.css';

/**
 * "View all stats": the same insights as the story, readable without timing, with every tied result.
 */
export function TextSummary({ stats, partial, genres = null }: { stats: YearStats; partial: boolean; genres?: GenreMap | null }) {
  const unit = unitFor(stats.kind);
  const tally = genres ? tallyGenres(stats.movies, genres) : null;
  const maxMonth = Math.max(1, ...stats.months);
  const maxDay = Math.max(1, ...stats.weekdays);
  const streak = stats.longestStreak;

  return (
    <div className={styles.summary}>
      <dl className={styles.facts}>
        <div>
          <dt>{unit.many[0]!.toUpperCase() + unit.many.slice(1)}</dt>
          <dd>{fmt(stats.entries)}</dd>
        </div>
        <div>
          <dt>Active days</dt>
          <dd>{fmt(stats.activeDays)}</dd>
        </div>
        <div>
          <dt>Logged titles</dt>
          <dd>{fmt(stats.distinctTitles)}</dd>
        </div>
        <div>
          <dt>Longest run</dt>
          <dd>{count(streak.length, 'day', 'days')}</dd>
        </div>
        {stats.playback && (
          <div>
            <dt>Recorded playback</dt>
            <dd>{formatPlayback(stats.playback.totalSeconds)}</dd>
          </div>
        )}
      </dl>

      <p className="muted">
        {partial ? 'So far this year, the' : 'The'} history runs from {formatLongDate(stats.firstDate)} to {formatLongDate(stats.lastDate)}.{' '}
        {streak.length >= 2
          ? `Longest run${streak.runs.length > 1 ? 's' : ''} of consecutive days: ${streak.runs.map((r) => formatRange(r.start, r.end)).join('; ')}.`
          : 'No two active days were back to back.'}
      </p>

      <section aria-labelledby="sum-months">
        <h3 id="sum-months">By month</h3>
        <table className={styles.table}>
          <caption className="visually-hidden">{`${unit.many} per month`}</caption>
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col">{unit.many[0]!.toUpperCase() + unit.many.slice(1)}</th>
              <th scope="col">
                <span className="visually-hidden">Bar</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {MONTHS.map((m, i) => (
              <tr key={m} data-lead={stats.monthLeaders.includes(i) || undefined}>
                <th scope="row">{m}</th>
                <td>{fmt(stats.months[i]!)}</td>
                <td aria-hidden="true">
                  <span className={styles.bar} style={{ width: `${(stats.months[i]! / maxMonth) * 100}%` }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="sum-week">
        <h3 id="sum-week">By weekday</h3>
        <table className={styles.table}>
          <tbody>
            {WEEKDAYS.map((d, i) => (
              <tr key={d} data-lead={stats.weekdayLeaders.includes(i) || undefined}>
                <th scope="row">{d}</th>
                <td>{fmt(stats.weekdays[i]!)}</td>
                <td aria-hidden="true">
                  <span className={styles.bar} style={{ width: `${(stats.weekdays[i]! / maxDay) * 100}%` }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="sum-days">
        <h3 id="sum-days">Busiest {stats.busiestDays.length > 1 ? 'days (tied)' : 'day'}</h3>
        <ul className={styles.list}>
          {stats.busiestDays.map((d) => (
            <li key={d.date}>
              <strong>{formatLongDate(d.date)}</strong> · {count(d.count, unit.one, unit.many)} · {d.titles.join(', ')}
            </li>
          ))}
        </ul>
        <p className="muted">A date cannot show the order titles were played in.</p>
      </section>

      {stats.topShows.length > 0 && (
        <section aria-labelledby="sum-top">
          <h3 id="sum-top">Most watched</h3>
          <ol className={styles.ranked}>
            {stats.topShows.map((t) => (
              <li key={`${t.kind}:${t.title}`}>
                <span className={styles.rank}>{t.rank}</span>
                <span className={styles.rankTitle}>{t.title}</span>
                <span className="muted">
                  {t.kind === 'series' ? `Series · ${count(t.episodes, 'episode', 'episodes')} · ` : ''}
                  {count(t.entries, unit.one, unit.many)} · {count(t.days, 'day', 'days')}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {stats.movies.length > 0 && (
        <section aria-labelledby="sum-movies">
          <h3 id="sum-movies">Most-played movies</h3>
          <ol className={styles.ranked}>
            {stats.movies.slice(0, 20).map((m) => (
              <li key={m.title}>
                <span className={styles.rank}>{m.rank}</span>
                <span className={styles.rankTitle}>{m.title}</span>
                <span className="muted">
                  {count(m.entries, unit.one, unit.many)} · {count(m.days, 'day', 'days')}
                </span>
              </li>
            ))}
          </ol>
          {stats.movies.length > 20 && <p className="muted">and {count(stats.movies.length - 20, 'more movie', 'more movies')}.</p>}
        </section>
      )}

      {tally && tally.genres.length > 0 && (
        <section aria-labelledby="sum-genres">
          <h3 id="sum-genres">Movie genres</h3>
          <table className={styles.table}>
            <caption className="visually-hidden">{`Share of movie ${unit.many} by genre`}</caption>
            <tbody>
              {tally.genres.map((g) => (
                <tr key={g.genre} data-lead={g.rank === 1 || undefined}>
                  <th scope="row">
                    {g.genre} <span className="muted">{count(g.movies, 'movie', 'movies')}</span>
                  </th>
                  <td>{percent(g.entries / tally.matchedEntries)}</td>
                  <td aria-hidden="true">
                    <span className={styles.bar} style={{ width: `${(g.entries / tally.matchedEntries) * 100}%` }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">
            Genres from TMDB for {fmt(tally.matchedMovies)} of {count(tally.totalMovies, 'movie', 'movies')}, as a share of their {unit.many}. A movie with several genres
            counts for each.
          </p>
        </section>
      )}

      <section aria-labelledby="sum-returns">
        <h3 id="sum-returns">Titles logged on more than one day</h3>
        {stats.returningTitles.length === 0 ? (
          <p className="muted">Every title appeared on a single day.</p>
        ) : (
          <ol className={styles.ranked}>
            {stats.returningTitles.map((t) => (
              <li key={t.title}>
                <span className={styles.rank}>{t.rank}</span>
                <span className={styles.rankTitle}>{t.title}</span>
                <span className="muted">
                  {count(t.days, 'day', 'days')} · {count(t.entries, unit.one, unit.many)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {stats.series.length > 0 && (
        <section aria-labelledby="sum-series">
          <h3 id="sum-series">Recognized series</h3>
          <ol className={styles.ranked}>
            {stats.series.slice(0, 20).map((s) => (
              <li key={s.series}>
                <span className={styles.rank}>{s.rank}</span>
                <span className={styles.rankTitle}>{s.series}</span>
                <span className="muted">
                  {count(s.episodes, 'logged episode', 'logged episodes')} · {count(s.days, 'day', 'days')}
                </span>
              </li>
            ))}
          </ol>
          {stats.series.length > 20 && <p className="muted">and {count(stats.series.length - 20, 'more series', 'more series')}.</p>}
        </section>
      )}

      {stats.playback && (
        <section aria-labelledby="sum-playback">
          <h3 id="sum-playback">Session starts by local time</h3>
          <table className={styles.table}>
            <tbody>
              {stats.playback.bands.map((b) => (
                <tr key={b.id} data-lead={stats.playback!.bandLeaders.includes(b.id) || undefined}>
                  <th scope="row">
                    {b.label} <span className="muted">{b.range}</span>
                  </th>
                  <td>{fmt(b.starts)}</td>
                  <td aria-hidden="true">
                    <span className={styles.bar} style={{ width: `${(b.starts / Math.max(1, ...stats.playback!.bands.map((x) => x.starts))) * 100}%` }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">
            Longest recorded day: {formatLongDate(stats.playback.longestDay.date)}, {formatPlayback(stats.playback.longestDay.seconds)}.
          </p>
        </section>
      )}
    </div>
  );
}

export function HowWeCounted({ detailed }: { detailed: boolean }) {
  return (
    <details className={styles.details}>
      <summary>How we counted</summary>
      <ul>
        <li>
          {detailed
            ? 'Each accepted row of detailed viewing activity is a session.'
            : 'Each accepted row of your profile viewing history is an entry. The export records a title and a date, not minutes watched.'}
        </li>
        <li>Logged titles are distinct complete titles. Episodes have their own titles, so each one counts separately.</li>
        <li>Active days are distinct calendar dates. A run counts consecutive dates within the selected year; a run is featured from two days up.</li>
        <li>Repeated rows count toward entries, but the same title on the same date counts once toward the days it came back. A repeated row does not prove a rewatch.</li>
        <li>Series are recognized only from explicit markers such as “Season 2”, “Part 1” or “Limited Series”. A colon alone is not enough.</li>
        <li>Most watched groups a recognized series’ episodes under the series and ranks shows and movies by {detailed ? 'sessions' : 'entries'}; anything else counts as its own title.</li>
        <li>Movies are titles with no series markers, so a special or a one-off episode can be counted with them.</li>
        <li>
          Your genre weighs each movie by its {detailed ? 'sessions' : 'entries'}, using genres TMDB lists for the movie’s exact title. A movie with several genres counts for
          each, so the shares can add up to more than 100%.
        </li>
        <li>Ties share a rank (1, 1, 3) and are listed alphabetically.</li>
        {detailed && (
          <>
            <li>
              Sessions are placed on the local date they started in your chosen time zone, and their full recorded duration counts for that date, even when a session crosses
              midnight or New Year.
            </li>
            <li>Trailers and other extra clips, hidden rows, and autoplay with no interaction are left out. Overlapping sessions can add up. Recorded playback does not show attention or completion.</li>
          </>
        )}
      </ul>
    </details>
  );
}
