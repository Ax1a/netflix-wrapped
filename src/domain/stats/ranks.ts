/**
 * Competition ranking (1, 1, 3) with a deterministic order for equal values (plan §2 tie rules).
 */

const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/** Stable, locale-independent tie order: collation first, then raw code units. */
export function compareTitles(a: string, b: string): number {
  return collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}

export interface Ranked<T> {
  item: T;
  rank: number;
}

export function competitionRank<T>(
  items: T[],
  score: (t: T) => number,
  tieBreak: (a: T, b: T) => number,
): Ranked<T>[] {
  const sorted = [...items].sort((a, b) => score(b) - score(a) || tieBreak(a, b));
  const out: Ranked<T>[] = [];
  let lastScore = Number.NaN;
  let lastRank = 0;
  sorted.forEach((item, i) => {
    const s = score(item);
    const rank = s === lastScore ? lastRank : i + 1;
    lastScore = s;
    lastRank = rank;
    out.push({ item, rank });
  });
  return out;
}

/** Take the first n ranked items and report how many more share the cutoff rank. */
export function cutRanked<T>(ranked: Ranked<T>[], n: number): { shown: Ranked<T>[]; tiedBeyond: number } {
  const shown = ranked.slice(0, n);
  const last = shown[shown.length - 1];
  if (!last) return { shown, tiedBeyond: 0 };
  let tiedBeyond = 0;
  for (let i = n; i < ranked.length && ranked[i]!.rank === last.rank; i++) tiedBeyond++;
  return { shown, tiedBeyond };
}
