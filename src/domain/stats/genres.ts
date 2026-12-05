import type { MovieStat } from './computeYearStats';
import { compareTitles, competitionRank } from './ranks';

/**
 * Movie genres. The viewing-activity CSV has none, so they come from a TMDB lookup of each movie's
 * title (functions/api/genres.ts), or, for the invented sample, from a list written with it.
 */

/** TMDB's movie genre ids, named the way the cards print them. "TV Movie" is a format, not a genre, so it is left out. */
export const MOVIE_GENRES: Readonly<Record<number, string>> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-fi',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
};

/** Genre names for TMDB ids, in TMDB's order, unknown ids dropped. */
export function genreNames(ids: readonly number[]): string[] {
  return [...new Set(ids.flatMap((id) => (MOVIE_GENRES[id] ? [MOVIE_GENRES[id]] : [])))];
}

/** Genres per movie title. A title that was looked up and not matched is absent. */
export type GenreMap = Record<string, string[]>;

export interface GenreStat {
  genre: string;
  /** Plays of movies in this genre. A movie with two genres counts for both. */
  entries: number;
  /** Distinct movies in this genre. */
  movies: number;
  rank: number;
}

export interface GenreTally {
  /** Genres ranked by plays, then by distinct movies. */
  genres: GenreStat[];
  /** Movies with genre data, and their plays: the base every share is taken from. */
  matchedMovies: number;
  matchedEntries: number;
  totalMovies: number;
  totalEntries: number;
}

/** How often each genre was on screen, weighing each movie by its plays. */
export function tallyGenres(movies: readonly MovieStat[], map: GenreMap): GenreTally {
  const by = new Map<string, { entries: number; movies: number }>();
  let matchedMovies = 0;
  let matchedEntries = 0;
  let totalEntries = 0;
  for (const m of movies) {
    totalEntries += m.entries;
    const genres = map[m.title];
    if (!genres?.length) continue;
    matchedMovies++;
    matchedEntries += m.entries;
    for (const g of new Set(genres)) {
      const cur = by.get(g) ?? { entries: 0, movies: 0 };
      cur.entries += m.entries;
      cur.movies++;
      by.set(g, cur);
    }
  }
  // Ties on plays go to the genre with more movies, then to the name, so the order never depends on lookup order.
  const genres = competitionRank(
    [...by].map(([genre, g]) => ({ genre, ...g })),
    (g) => g.entries * 100000 + g.movies,
    (a, b) => compareTitles(a.genre, b.genre),
  ).map(({ item, rank }) => ({ ...item, rank }));
  return { genres, matchedMovies, matchedEntries, totalMovies: movies.length, totalEntries };
}

/** The movie titles worth looking up for a set of years: the most played first, at most `limit`. */
export function moviesToLookUp(years: readonly { movies: readonly MovieStat[] }[], limit: number): string[] {
  const plays = new Map<string, number>();
  for (const y of years) for (const m of y.movies) plays.set(m.title, (plays.get(m.title) ?? 0) + m.entries);
  return [...plays]
    .sort((a, b) => b[1] - a[1] || compareTitles(a[0], b[0]))
    .slice(0, limit)
    .map(([title]) => title);
}
