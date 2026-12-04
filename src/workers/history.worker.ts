import { canonicalText, parseHistoryText, questionsFor, resolveRecords, type ParsedFile } from '@/domain/history/importHistory';
import { LIMITS, REASON_TEXT, type ImportError } from '@/domain/history/types';
import { computeYearStats, listYears, type YearStats } from '@/domain/stats/computeYearStats';
import { sha256Hex } from '@/platform/hash';
import type { FromWorker, ToWorker } from './protocol';

/**
 * History worker (plan §5): reads the selected file, computes the exact-file digest, parses and
 * validates rows, then aggregates by year. Raw rows never leave this worker; the page receives only
 * annual aggregates. The page terminates the worker on completion, cancellation, reset or replacement.
 */

// Typed narrowly so this file can share the DOM lib with the rest of the app.
const scope = self as unknown as { postMessage(msg: FromWorker): void; onmessage: ((ev: MessageEvent<ToWorker>) => void) | null };

let parsed: { requestId: number; file: ParsedFile } | null = null;

const post = (msg: FromWorker) => scope.postMessage(msg);
const fail = (requestId: number, error: ImportError, extra: Partial<Extract<FromWorker, { type: 'failed' }>> = {}) =>
  post({ type: 'failed', requestId, error, ...extra });

async function start(requestId: number, file: File) {
  parsed = null;
  if (file.size > LIMITS.maxBytes) {
    return fail(requestId, { code: 'too-large', message: 'This file is larger than 10 MB.', detail: 'Choose the viewing-activity CSV itself, not the full account archive.' });
  }
  let buffer: ArrayBuffer | null = await file.arrayBuffer();
  const head = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
  if (head[0] === 0x50 && head[1] === 0x4b && (head[2] === 0x03 || head[2] === 0x05)) {
    return fail(requestId, {
      code: 'zip',
      message: 'This is a ZIP archive, not a CSV.',
      detail: 'Open the ZIP on your device, find the viewing-activity CSV (for example CONTENT_INTERACTION/ViewingActivity.csv), and choose that one file.',
    });
  }
  const fileDigest = await sha256Hex(buffer);
  post({ type: 'digest', requestId, fileDigest });

  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer); // also strips a UTF-8 BOM
  } catch {
    return fail(requestId, { code: 'not-utf8', message: 'This file is not UTF-8 text.', detail: 'Download the CSV again from Netflix and choose it without opening and re-saving it in another app.' });
  }
  buffer = null; // release the bounded byte buffer before parsing
  if (text.includes('\u0000')) {
    return fail(requestId, { code: 'not-csv', message: 'This does not look like a CSV text file.' });
  }

  const outcome = parseHistoryText(text, (rows) => post({ type: 'progress', requestId, rows }));
  if (!outcome.ok) return fail(requestId, outcome.error);
  const file2 = outcome.file;
  parsed = { requestId, file: file2 };
  const needs = questionsFor(file2);
  const dateOrder = file2.dateOrder;
  post({
    type: 'inspected',
    requestId,
    inspection: {
      kind: file2.kind,
      dataRows: file2.dataRows,
      needs,
      dateOrder: dateOrder?.status === 'determined' ? dateOrder.order : null,
      dateQuestion: dateOrder?.status === 'ambiguous' ? { example: dateOrder.example, asMdy: dateOrder.asMdy, asDmy: dateOrder.asDmy } : null,
      profiles: file2.profiles ?? [],
    },
  });
}

async function compute(requestId: number, settings: Parameters<typeof resolveRecords>[1]) {
  if (!parsed || parsed.requestId !== requestId) {
    return fail(requestId, { code: 'worker-failed', message: 'The file is no longer loaded. Choose it again.' });
  }
  const { records, summary, settings: used } = resolveRecords(parsed.file, settings);
  if (records.length === 0) {
    const reasons = [...Object.entries(summary.invalid), ...Object.entries(summary.excluded)]
      .filter(([, n]) => n)
      .map(([k, n]) => `${n!.toLocaleString('en-US')} ${REASON_TEXT[k as keyof typeof REASON_TEXT]}`);
    return fail(
      requestId,
      { code: 'no-valid-rows', message: 'No rows could be used with these settings.', detail: reasons.length ? `Rows skipped: ${reasons.join('; ')}.` : undefined },
      { validation: summary },
    );
  }
  const years = listYears(records);
  const stats: Record<number, YearStats> = {};
  for (const y of years) {
    const s = computeYearStats(records, y.year, parsed.file.kind);
    if (s) stats[y.year] = s;
  }
  const canonicalDigest = await sha256Hex(canonicalText(parsed.file.kind, used, records));
  post({ type: 'computed', requestId, result: { kind: parsed.file.kind, settings: used, validation: summary, years, stats, canonicalDigest } });
}

scope.onmessage = (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  const run = msg.type === 'start' ? start(msg.requestId, msg.file) : compute(msg.requestId, msg.settings);
  run.catch((e: unknown) =>
    fail(msg.requestId, { code: 'worker-failed', message: 'Something went wrong while reading this file.', detail: e instanceof Error ? e.name : undefined }),
  );
};
