import type { SourceKind } from '../history/types';

const nf = new Intl.NumberFormat('en-US');

export function fmt(n: number): string {
  return nf.format(n);
}

export function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

export function count(n: number, one: string, many: string): string {
  return `${fmt(n)} ${plural(n, one, many)}`;
}

export interface Unit {
  one: string;
  many: string;
}

/** Quick exports log entries; detailed activity records sessions (plan §2 editorial rules). */
export function unitFor(kind: SourceKind): Unit {
  return kind === 'quick' ? { one: 'entry', many: 'entries' } : { one: 'session', many: 'sessions' };
}

/** Sum in integer seconds upstream, round once here: '38 h 12 min'. */
export function formatPlayback(seconds: number): string {
  const totalMin = Math.round(seconds / 60);
  if (totalMin < 1) return 'under 1 min';
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${fmt(h)} h` : `${fmt(h)} h ${m} min`;
}

/** Big-number form for posters: { value: '38', unit: 'hours' }. */
export function playbackHero(seconds: number): { value: string; unit: string } {
  const totalMin = Math.round(seconds / 60);
  if (totalMin < 120) return { value: fmt(totalMin), unit: plural(totalMin, 'minute', 'minutes') };
  const h = Math.floor(totalMin / 60);
  return { value: fmt(h), unit: plural(h, 'hour', 'hours') };
}

export function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** 'five' for small numbers in prose, digits otherwise. */
export function words(n: number): string {
  return ONES[n] ?? fmt(n);
}
