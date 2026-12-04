import type { SourceKind } from './types';

/**
 * Header recognition (plan §2.1–2.2). Files are detected by their headers, never by file name,
 * so a renamed export still works. Only known columns are mapped; everything else is ignored.
 */

export function foldHeader(h: string): string {
  return h
    .replace(/^﻿/, '')
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

const QUICK = {
  title: ['title', 'titel', 'título', 'titulo', 'titre', 'titolo', 'tytuł'],
  date: ['date', 'datum', 'fecha', 'data', 'datos'],
} as const;

const DETAILED = {
  profile: ['profile name', 'profile'],
  start: ['start time', 'start time (utc)', 'start time utc', 'start_time'],
  duration: ['duration'],
  title: ['title'],
  supplemental: ['supplemental video type'],
  attributes: ['attributes'],
} as const;

export interface QuickColumns {
  kind: 'quick';
  title: number;
  date: number;
}

export interface DetailedColumns {
  kind: 'detailed';
  profile: number;
  start: number;
  duration: number;
  title: number;
  supplemental: number | null;
  attributes: number | null;
}

export type ColumnMap = QuickColumns | DetailedColumns;

function find(folded: string[], aliases: readonly string[]): number | null {
  const i = folded.findIndex((h) => aliases.includes(h));
  return i >= 0 ? i : null;
}

export function detectColumns(headerRow: string[]): ColumnMap | null {
  const folded = headerRow.map(foldHeader);

  const profile = find(folded, DETAILED.profile);
  const start = find(folded, DETAILED.start);
  const duration = find(folded, DETAILED.duration);
  const dTitle = find(folded, DETAILED.title);
  if (profile !== null && start !== null && duration !== null && dTitle !== null) {
    return {
      kind: 'detailed',
      profile,
      start,
      duration,
      title: dTitle,
      supplemental: find(folded, DETAILED.supplemental),
      attributes: find(folded, DETAILED.attributes),
    };
  }

  const title = find(folded, QUICK.title);
  const date = find(folded, QUICK.date);
  if (title !== null && date !== null) return { kind: 'quick', title, date };
  return null;
}

export const EXPECTED_COLUMNS: Record<SourceKind, string[]> = {
  quick: ['Title', 'Date'],
  detailed: ['Profile Name', 'Start Time', 'Duration', 'Title', 'Supplemental Video Type (optional)', 'Attributes (optional)'],
};
