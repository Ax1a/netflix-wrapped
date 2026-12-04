import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseHistoryText, resolveRecords } from '@/domain/history/importHistory';
import type { ImportSettings } from '@/domain/history/types';

export function fixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8');
}

export function importText(text: string, settings: ImportSettings = {}) {
  const parsed = parseHistoryText(text);
  if (!parsed.ok) throw new Error(`${parsed.error.code}: ${parsed.error.message}`);
  return { parsed: parsed.file, ...resolveRecords(parsed.file, settings) };
}
