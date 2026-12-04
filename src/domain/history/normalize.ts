/**
 * Title normalization (plan §2.5): trim outer whitespace and use Unicode NFC.
 * Case, punctuation and the complete title are preserved for identity.
 */
export function normalizeTitle(raw: string): string {
  return raw.normalize('NFC').trim();
}

/** 'H:MM:SS' or 'HH:MM:SS' (hours may exceed 24). Returns whole seconds or null. */
export function parseDuration(raw: string): number | null {
  const m = /^\s*(\d{1,4}):([0-5]?\d):([0-5]?\d)\s*$/.exec(raw);
  if (!m) return null;
  const secs = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return secs > 0 ? secs : null;
}

/** 'YYYY-MM-DD HH:MM:SS' (UTC), optionally with 'T' and a trailing 'Z'. Returns epoch ms or null. */
export function parseUtcStart(raw: string): number | null {
  const m = /^\s*(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?Z?\s*$/.exec(raw);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? '0'].map(Number) as [number, number, number, number, number, number];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return null;
  const ms = Date.UTC(y, mo - 1, d, h, mi, s);
  const check = new Date(ms);
  if (check.getUTCDate() !== d || check.getUTCMonth() !== mo - 1) return null;
  return ms;
}

const SUPPLEMENTAL_EMPTY = new Set(['', 'none', 'null', 'n/a', '-']);

export function isSupplemental(value: string): boolean {
  return !SUPPLEMENTAL_EMPTY.has(value.trim().toLowerCase());
}

/** Attributes text such as "Autoplayed: user action: None;". */
export function isAutoplayWithoutInteraction(attributes: string): boolean {
  return /autoplayed:\s*user action:\s*none/i.test(attributes);
}

export function isHidden(attributes: string): boolean {
  return /\bhidden\b/i.test(attributes);
}
