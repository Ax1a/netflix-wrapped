import type { CivilDate } from './types';
import { toCivil } from './dates';

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export interface LocalStart {
  date: CivilDate;
  hour: number;
}

/**
 * Converts UTC instants to the local civil date and hour in a named IANA zone.
 * Every zone offset and transition falls on a quarter hour, so results are cached per 15-minute bucket.
 */
export function makeLocalizer(timeZone: string): (utcMs: number) => LocalStart {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  });
  const cache = new Map<number, LocalStart>();
  return (utcMs: number) => {
    const bucket = Math.floor(utcMs / 900_000);
    const hit = cache.get(bucket);
    if (hit) return hit;
    const parts: Record<string, string> = {};
    for (const p of fmt.formatToParts(new Date(bucket * 900_000))) parts[p.type] = p.value;
    const value: LocalStart = {
      date: toCivil(Number(parts.year), Number(parts.month), Number(parts.day)),
      hour: Number(parts.hour) % 24,
    };
    cache.set(bucket, value);
    return value;
  };
}

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function listTimeZones(): string[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] };
  try {
    const zones = intl.supportedValuesOf?.('timeZone');
    if (zones && zones.length) return zones.includes('UTC') ? zones : ['UTC', ...zones];
  } catch {
    /* fall through */
  }
  return ['UTC', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Europe/London', 'Europe/Berlin', 'Asia/Manila', 'Asia/Tokyo', 'Australia/Sydney'];
}
