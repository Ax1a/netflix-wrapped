import Papa from 'papaparse';
import { detectColumns, EXPECTED_COLUMNS, type ColumnMap } from './headers';
import { resolveSlashOrder, toCivilDate, type DateOrderResolution } from './dates';
import {
  isAutoplayWithoutInteraction,
  isHidden,
  isSupplemental,
  normalizeTitle,
  parseDuration,
  parseUtcStart,
} from './normalize';
import { makeLocalizer } from './timezone';
import {
  IMPORTER_VERSION,
  LIMITS,
  type DatedRecord,
  type DetailedRow,
  type ExcludedReason,
  type ImportError,
  type ImportSettings,
  type InvalidReason,
  type SourceKind,
  type ValidationSummary,
} from './types';

/**
 * The import pipeline (plan §2 "Import and normalization"), written as pure functions so the
 * worker and the tests run exactly the same code.
 */

export interface ParsedFile {
  kind: SourceKind;
  dataRows: number;
  invalid: Partial<Record<InvalidReason, number>>;
  quick?: { titles: string[]; dates: string[] };
  detailed?: DetailedRow[];
  dateOrder?: DateOrderResolution;
  profiles?: { name: string; rows: number }[];
}

export type ParseOutcome = { ok: true; file: ParsedFile } | { ok: false; error: ImportError };

const bump = <K extends string>(map: Partial<Record<K, number>>, key: K) => {
  map[key] = (map[key] ?? 0) + 1;
};

export function parseHistoryText(text: string, onProgress?: (rows: number) => void): ParseOutcome {
  if (!text.trim()) return { ok: false, error: { code: 'empty', message: 'This file is empty.' } };

  let columns: ColumnMap | null = null;
  let headerSeen = false;
  let failure: ImportError | null = null;
  let dataRows = 0;
  const invalid: Partial<Record<InvalidReason, number>> = {};
  const quickTitles: string[] = [];
  const quickDates: string[] = [];
  const detailed: DetailedRow[] = [];

  Papa.parse<string[]>(text, {
    skipEmptyLines: 'greedy',
    delimitersToGuess: [',', ';', '\t'],
    step(result, parser) {
      if (failure) return;
      const quoteError = result.errors.find((e) => e.type === 'Quotes');
      if (quoteError) {
        failure = {
          code: 'corrupt',
          message: 'This file has a broken quoted field, so rows cannot be separated reliably.',
          detail: `The problem starts near data row ${Math.max(1, dataRows + 1).toLocaleString('en-US')}. Download a fresh copy and try again.`,
        };
        parser.abort();
        return;
      }
      const row = result.data;
      if (!headerSeen) {
        headerSeen = true;
        columns = detectColumns(row);
        if (!columns) {
          const found = row.slice(0, 8).map((h) => h.trim().slice(0, 40)).filter(Boolean);
          failure = {
            code: 'unknown-headers',
            message: 'We do not recognize the columns in this file.',
            detail: `Expected ${EXPECTED_COLUMNS.quick.join(' and ')} (profile viewing history) or ${EXPECTED_COLUMNS.detailed.slice(0, 4).join(', ')} (detailed viewing activity). Found: ${found.join(', ') || 'no column names'}.`,
          };
          parser.abort();
        }
        return;
      }

      dataRows++;
      if (dataRows > LIMITS.maxDataRows) {
        failure = {
          code: 'too-many-rows',
          message: `This file has more than ${LIMITS.maxDataRows.toLocaleString('en-US')} rows.`,
          detail: 'The first release supports up to 50,000 rows per file.',
        };
        parser.abort();
        return;
      }
      if (onProgress && dataRows % 5000 === 0) onProgress(dataRows);

      const cols = columns!;
      const title = normalizeTitle(row[cols.title] ?? '');
      if (!title) return bump(invalid, 'missing-title');
      if (title.length > LIMITS.maxTitleLength) return bump(invalid, 'title-too-long');

      if (cols.kind === 'quick') {
        const rawDate = (row[cols.date] ?? '').trim();
        if (!rawDate) return bump(invalid, 'missing-date');
        quickTitles.push(title);
        quickDates.push(rawDate);
        return;
      }

      const profile = normalizeTitle(row[cols.profile] ?? '');
      if (!profile) return bump(invalid, 'missing-profile');
      const startUtcMs = parseUtcStart(row[cols.start] ?? '');
      if (startUtcMs === null) return bump(invalid, 'invalid-start');
      const durationSec = parseDuration(row[cols.duration] ?? '');
      if (durationSec === null) return bump(invalid, 'invalid-duration');
      detailed.push({
        title,
        profile,
        startUtcMs,
        durationSec,
        supplemental: cols.supplemental === null ? '' : (row[cols.supplemental] ?? ''),
        attributes: cols.attributes === null ? '' : (row[cols.attributes] ?? ''),
      });
    },
  });

  if (failure) return { ok: false, error: failure };
  if (!columns) return { ok: false, error: { code: 'empty', message: 'This file has no header row.' } };
  const cols = columns as ColumnMap;
  if (dataRows === 0) return { ok: false, error: { code: 'empty', message: 'This file has column names but no rows.' } };

  if (cols.kind === 'quick') {
    const dateOrder = resolveSlashOrder(quickDates);
    if (dateOrder.status === 'conflict') {
      return {
        ok: false,
        error: {
          code: 'date-conflict',
          message: 'The dates in this file disagree about day and month order.',
          detail: `"${dateOrder.mdyExample}" only works month-first, while "${dateOrder.dmyExample}" only works day-first. Download a fresh copy from one profile and try again.`,
        },
      };
    }
    return { ok: true, file: { kind: 'quick', dataRows, invalid, quick: { titles: quickTitles, dates: quickDates }, dateOrder } };
  }

  const counts = new Map<string, number>();
  for (const r of detailed) counts.set(r.profile, (counts.get(r.profile) ?? 0) + 1);
  const profiles = [...counts]
    .map(([name, rows]) => ({ name, rows }))
    .sort((a, b) => b.rows - a.rows || a.name.localeCompare(b.name));
  return { ok: true, file: { kind: 'detailed', dataRows, invalid, detailed, profiles } };
}

/** Which choices the viewer has to confirm before results can be shown. */
export function questionsFor(file: ParsedFile): { dateOrder: boolean; profile: boolean; timeZone: boolean } {
  if (file.kind === 'quick') return { dateOrder: file.dateOrder?.status === 'ambiguous', profile: false, timeZone: false };
  return { dateOrder: false, profile: true, timeZone: true };
}

export interface ResolvedHistory {
  records: DatedRecord[];
  summary: ValidationSummary;
  settings: ImportSettings;
}

/** Apply the viewer's confirmed choices, producing calendar records and the validation summary. */
export function resolveRecords(file: ParsedFile, settings: ImportSettings): ResolvedHistory {
  const invalid: Partial<Record<InvalidReason, number>> = { ...file.invalid };
  const excluded: Partial<Record<ExcludedReason, number>> = {};
  const records: DatedRecord[] = [];

  if (file.kind === 'quick' && file.quick) {
    const order =
      settings.dateOrder ?? (file.dateOrder?.status === 'determined' ? file.dateOrder.order : undefined);
    const { titles, dates } = file.quick;
    for (let i = 0; i < titles.length; i++) {
      const res = toCivilDate(dates[i]!, order);
      if (!res.ok) {
        bump(invalid, res.reason);
        continue;
      }
      records.push({ title: titles[i]!, date: res.date });
    }
    return {
      records,
      settings: order ? { dateOrder: order } : {},
      summary: { kind: 'quick', dataRows: file.dataRows, accepted: records.length, invalid, excluded },
    };
  }

  const profile = settings.profile ?? file.profiles?.[0]?.name;
  const timeZone = settings.timeZone ?? 'UTC';
  const localize = makeLocalizer(timeZone);
  for (const row of file.detailed ?? []) {
    if (row.profile !== profile) {
      bump(excluded, 'other-profile');
      continue;
    }
    if (isSupplemental(row.supplemental)) {
      bump(excluded, 'supplemental');
      continue;
    }
    if (isHidden(row.attributes)) {
      bump(excluded, 'hidden');
      continue;
    }
    if (isAutoplayWithoutInteraction(row.attributes)) {
      bump(excluded, 'autoplay');
      continue;
    }
    const local = localize(row.startUtcMs);
    records.push({
      title: row.title,
      date: local.date,
      hour: local.hour,
      durationSec: row.durationSec,
      startUtcMs: row.startUtcMs,
    });
  }
  return {
    records,
    settings: { profile, timeZone },
    summary: { kind: 'detailed', dataRows: file.dataRows, accepted: records.length, invalid, excluded },
  };
}

/**
 * The canonical sequence behind the second digest (plan §7.2): sorted, length-delimited records plus
 * the processing policy. Renaming a file or reordering rows gives the same text; changing a date or
 * adding a repeated row changes it.
 */
export function canonicalText(kind: SourceKind, settings: ImportSettings, records: DatedRecord[]): string {
  const policy =
    kind === 'quick'
      ? `quick|civil-date`
      : `detailed|profile=${settings.profile?.length ?? 0}:${settings.profile ?? ''}|tz=${settings.timeZone ?? 'UTC'}`;
  const lines = records.map((r) => {
    const parts = [r.title, r.date, r.startUtcMs?.toString() ?? '', r.durationSec?.toString() ?? ''];
    return parts.map((p) => `${p.length}:${p}`).join('|');
  });
  lines.sort();
  return `after-credits/i${IMPORTER_VERSION}\n${policy}\n${lines.join('\n')}`;
}
