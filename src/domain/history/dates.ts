import type { CivilDate, SlashOrder } from './types';

/**
 * Calendar date rules (plan §2.3).
 * Quick-export dates are civil dates: no timezone conversion is ever applied to them.
 */

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 0;
}

export function isValidYmd(y: number, m: number, d: number): boolean {
  return Number.isInteger(y) && y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function toCivil(y: number, m: number, d: number): CivilDate {
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

export function civilParts(date: CivilDate): { y: number; m: number; d: number } {
  return { y: Number(date.slice(0, 4)), m: Number(date.slice(5, 7)), d: Number(date.slice(8, 10)) };
}

/** Days since 1970-01-01 for a civil date. Used for streaks and weekdays. */
export function dayNumber(date: CivilDate): number {
  const { y, m, d } = civilParts(date);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function fromDayNumber(n: number): CivilDate {
  const dt = new Date(n * 86_400_000);
  return toCivil(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** Monday = 0 … Sunday = 6. 1970-01-01 was a Thursday. */
export function weekdayIndex(date: CivilDate): number {
  return (((dayNumber(date) + 3) % 7) + 7) % 7;
}

/** Two-digit years: 00–69 → 2000–2069, 70–99 → 1970–1999. */
export function expandYear(raw: string): number {
  const n = Number(raw);
  if (raw.length === 4) return n;
  return n <= 69 ? 2000 + n : 1900 + n;
}

export type RawDate =
  | { kind: 'ymd'; y: number; m: number; d: number }
  | { kind: 'slash'; a: number; b: number; y: number; raw: string }
  | { kind: 'unrecognized' };

const YMD = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/;
const SLASH = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/;

export function readRawDate(input: string): RawDate {
  const s = input.trim();
  let m = YMD.exec(s);
  if (m) return { kind: 'ymd', y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  m = SLASH.exec(s);
  if (m) return { kind: 'slash', a: Number(m[1]), b: Number(m[2]), y: expandYear(m[3]!), raw: s };
  return { kind: 'unrecognized' };
}

export type DateOrderResolution =
  /** No slash dates, or every slash date reads the same either way. */
  | { status: 'not-needed' }
  | { status: 'determined'; order: SlashOrder; evidence: string }
  | { status: 'ambiguous'; example: string; asMdy: CivilDate; asDmy: CivilDate }
  | { status: 'conflict'; mdyExample: string; dmyExample: string };

/**
 * Pick the day/month order for a file's slash dates.
 * A value whose first part is above 12 proves day-first; a second part above 12 proves month-first.
 * Evidence in both directions is a conflict and stops the import.
 */
export function resolveSlashOrder(raws: Iterable<string>): DateOrderResolution {
  let mdyEvidence: string | null = null;
  let dmyEvidence: string | null = null;
  let ambiguous: { raw: string; a: number; b: number; y: number } | null = null;

  for (const raw of raws) {
    const r = readRawDate(raw);
    if (r.kind !== 'slash') continue;
    const mdyOk = isValidYmd(r.y, r.a, r.b);
    const dmyOk = isValidYmd(r.y, r.b, r.a);
    if (mdyOk && !dmyOk && r.b > 12) mdyEvidence ??= r.raw;
    else if (dmyOk && !mdyOk && r.a > 12) dmyEvidence ??= r.raw;
    else if (mdyOk && dmyOk && r.a !== r.b) ambiguous ??= r;
  }

  if (mdyEvidence && dmyEvidence) return { status: 'conflict', mdyExample: mdyEvidence, dmyExample: dmyEvidence };
  if (mdyEvidence) return { status: 'determined', order: 'mdy', evidence: mdyEvidence };
  if (dmyEvidence) return { status: 'determined', order: 'dmy', evidence: dmyEvidence };
  if (ambiguous) {
    return {
      status: 'ambiguous',
      example: ambiguous.raw,
      asMdy: toCivil(ambiguous.y, ambiguous.a, ambiguous.b),
      asDmy: toCivil(ambiguous.y, ambiguous.b, ambiguous.a),
    };
  }
  return { status: 'not-needed' };
}

export type CivilResult = { ok: true; date: CivilDate } | { ok: false; reason: 'unrecognized-date' | 'impossible-date' };

/** Convert one raw value with a confirmed order. Slash dates where both parts match need no order. */
export function toCivilDate(raw: string, order: SlashOrder | undefined): CivilResult {
  const r = readRawDate(raw);
  if (r.kind === 'unrecognized') return { ok: false, reason: 'unrecognized-date' };
  if (r.kind === 'ymd') {
    return isValidYmd(r.y, r.m, r.d) ? { ok: true, date: toCivil(r.y, r.m, r.d) } : { ok: false, reason: 'impossible-date' };
  }
  const effective: SlashOrder = order ?? 'mdy';
  const [m, d] = effective === 'mdy' ? [r.a, r.b] : [r.b, r.a];
  if (!isValidYmd(r.y, m, d)) return { ok: false, reason: 'impossible-date' };
  return { ok: true, date: toCivil(r.y, m, d) };
}

/** 'March 4, 2026' */
export function formatLongDate(date: CivilDate, withYear = true): string {
  const { y, m, d } = civilParts(date);
  return withYear ? `${MONTHS[m - 1]} ${d}, ${y}` : `${MONTHS[m - 1]} ${d}`;
}

/** 'Mar 4' */
export function formatShortDate(date: CivilDate): string {
  const { m, d } = civilParts(date);
  return `${MONTHS_SHORT[m - 1]} ${d}`;
}

/** 'March 1–3', 'March 30 – April 2', 'Dec 30, 2025 – Jan 2, 2026' */
export function formatRange(start: CivilDate, end: CivilDate, short = false): string {
  const a = civilParts(start);
  const b = civilParts(end);
  const month = (m: number) => (short ? MONTHS_SHORT[m - 1] : MONTHS[m - 1]);
  if (start === end) return `${month(a.m)} ${a.d}`;
  if (a.y !== b.y) return `${month(a.m)} ${a.d}, ${a.y} – ${month(b.m)} ${b.d}, ${b.y}`;
  if (a.m === b.m) return `${month(a.m)} ${a.d}–${b.d}`;
  return `${month(a.m)} ${a.d} – ${month(b.m)} ${b.d}`;
}
