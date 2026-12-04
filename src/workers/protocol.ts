import type { CivilDate, ImportError, ImportSettings, SlashOrder, SourceKind, ValidationSummary } from '@/domain/history/types';
import type { YearStats, YearSummary } from '@/domain/stats/computeYearStats';

/** Messages between the page and the history worker. A newer requestId supersedes older ones. */

export type ToWorker =
  | { type: 'start'; requestId: number; file: File }
  | { type: 'compute'; requestId: number; settings: ImportSettings };

export interface Inspection {
  kind: SourceKind;
  dataRows: number;
  needs: { dateOrder: boolean; profile: boolean; timeZone: boolean };
  /** Determined day/month order, when the file settles it. */
  dateOrder: SlashOrder | null;
  dateQuestion: { example: string; asMdy: CivilDate; asDmy: CivilDate } | null;
  profiles: { name: string; rows: number }[];
}

export interface ComputedImport {
  kind: SourceKind;
  settings: ImportSettings;
  validation: ValidationSummary;
  years: YearSummary[];
  stats: Record<number, YearStats>;
  canonicalDigest: string;
}

export type FromWorker =
  | { type: 'digest'; requestId: number; fileDigest: string }
  | { type: 'progress'; requestId: number; rows: number }
  | { type: 'inspected'; requestId: number; inspection: Inspection }
  | { type: 'computed'; requestId: number; result: ComputedImport }
  | { type: 'failed'; requestId: number; error: ImportError; validation?: ValidationSummary };
