/**
 * Shared contracts for imported viewing history (plan §2 and §5 "Contracts").
 * Nothing in domain/ knows about React, storage or canvas.
 */

/** Bump when parsing or normalization changes what a file produces. */
export const IMPORTER_VERSION = 1;

/** Supported envelope (plan §2.1). */
export const LIMITS = {
  maxBytes: 10 * 1024 * 1024,
  maxDataRows: 50_000,
  maxTitleLength: 2_048,
} as const;

export type SourceKind = 'quick' | 'detailed';

/** A calendar date with no timezone, written 'YYYY-MM-DD'. */
export type CivilDate = string;

export type SlashOrder = 'mdy' | 'dmy';

/** One accepted row placed on the viewer's calendar. Original multiplicity is preserved. */
export interface DatedRecord {
  title: string;
  date: CivilDate;
  /** Local start hour 0–23 (detailed history only). */
  hour?: number;
  /** Recorded playback in whole seconds (detailed history only). */
  durationSec?: number;
  /** Start instant in UTC milliseconds (detailed history only). */
  startUtcMs?: number;
}

/** Raw detailed row after validation, before profile and timezone scoping. */
export interface DetailedRow {
  title: string;
  profile: string;
  startUtcMs: number;
  durationSec: number;
  supplemental: string;
  attributes: string;
}

/** Choices the viewer confirms for one file. */
export interface ImportSettings {
  dateOrder?: SlashOrder;
  profile?: string;
  timeZone?: string;
}

/** Why a row was skipped. "Excluded" rows were valid but deliberately left out. */
export type InvalidReason =
  | 'missing-title'
  | 'title-too-long'
  | 'missing-date'
  | 'unrecognized-date'
  | 'impossible-date'
  | 'missing-profile'
  | 'invalid-start'
  | 'invalid-duration';

export type ExcludedReason = 'supplemental' | 'hidden' | 'autoplay' | 'other-profile';

export interface ValidationSummary {
  kind: SourceKind;
  dataRows: number;
  accepted: number;
  invalid: Partial<Record<InvalidReason, number>>;
  excluded: Partial<Record<ExcludedReason, number>>;
}

export const REASON_TEXT: Record<InvalidReason | ExcludedReason, string> = {
  'missing-title': 'had no title',
  'title-too-long': 'had a title longer than 2,048 characters',
  'missing-date': 'had no date',
  'unrecognized-date': 'had a date we could not read',
  'impossible-date': 'had a date that does not exist',
  'missing-profile': 'had no profile name',
  'invalid-start': 'had an unreadable start time',
  'invalid-duration': 'had a missing or zero duration',
  supplemental: 'were trailers, previews or other extra clips',
  hidden: 'were marked hidden from viewing activity',
  autoplay: 'were autoplay with no interaction',
  'other-profile': 'belong to other profiles in this file',
};

export type ImportErrorCode =
  | 'too-large'
  | 'too-many-rows'
  | 'empty'
  | 'zip'
  | 'not-utf8'
  | 'not-csv'
  | 'unknown-headers'
  | 'corrupt'
  | 'date-conflict'
  | 'no-valid-rows'
  | 'worker-failed';

export interface ImportError {
  code: ImportErrorCode;
  message: string;
  /** Extra plain-language detail, never containing raw rows. */
  detail?: string;
}
