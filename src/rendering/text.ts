import { cssFont, type FontFamily } from './tokens';

/**
 * Grapheme-safe text fitting (plan §4 "Fit and privacy rules"): try to fit within the allowed lines,
 * shrink toward a floor, then ellipsize at a grapheme boundary. Full text always stays available in
 * the accessible description and caption.
 */

export type Measure = (text: string, font: string) => number;

const graphemeSegmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('en', { granularity: 'grapheme' }) : null;
const wordSegmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('en', { granularity: 'word' }) : null;

export function graphemes(text: string): string[] {
  if (graphemeSegmenter) return [...graphemeSegmenter.segment(text)].map((s) => s.segment);
  return Array.from(text);
}

/** Break opportunities: words keep their trailing spaces; scripts without spaces split by word segmenter. */
function tokens(text: string): string[] {
  if (wordSegmenter) {
    const out: string[] = [];
    for (const { segment } of wordSegmenter.segment(text)) {
      if (/^\s+$/.test(segment) && out.length) out[out.length - 1] += segment;
      else if (out.length && /^[^\s\p{L}\p{N}]+$/u.test(segment) && !/\s$/.test(out[out.length - 1]!)) out[out.length - 1] += segment;
      else out.push(segment);
    }
    return out;
  }
  return text.split(/(?<=\s)/);
}

export function ellipsize(measure: Measure, text: string, font: string, maxWidth: number): string {
  if (measure(text, font) <= maxWidth) return text;
  const g = graphemes(text.trimEnd());
  while (g.length && measure(`${g.join('').trimEnd()}…`, font) > maxWidth) g.pop();
  return `${g.join('').trimEnd()}…`;
}

export interface Wrapped {
  lines: string[];
  overflow: boolean;
}

export function wrap(measure: Measure, text: string, font: string, maxWidth: number, maxLines: number): Wrapped {
  const lines: string[] = [];
  let line = '';
  const push = (l: string) => lines.push(l.trimEnd());

  for (const tok of tokens(text.replace(/\s+/g, ' ').trim())) {
    const candidate = line + tok;
    if (measure(candidate.trimEnd(), font) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) {
      push(line);
      line = '';
    }
    if (measure(tok.trimEnd(), font) <= maxWidth) {
      line = tok;
      continue;
    }
    // A single token wider than the line: break between graphemes.
    let part = '';
    for (const g of graphemes(tok)) {
      if (measure(part + g, font) > maxWidth && part) {
        push(part);
        part = '';
      }
      part += g;
    }
    line = part;
  }
  if (line.trim()) push(line);

  if (lines.length <= maxLines) return { lines, overflow: false };
  const kept = lines.slice(0, maxLines);
  const rest = lines.slice(maxLines - 1).join(' ');
  kept[maxLines - 1] = ellipsize(measure, rest, font, maxWidth);
  return { lines: kept, overflow: true };
}

export interface FitOptions {
  family: FontFamily;
  weight: number;
  maxSize: number;
  minSize: number;
  maxWidth: number;
  maxLines: number;
  /** Optional height budget; line height is size × lineHeight. */
  maxHeight?: number;
  lineHeight?: number;
}

export interface Fitted {
  lines: string[];
  size: number;
  font: string;
  lineHeight: number;
  height: number;
  overflow: boolean;
}

export function fitText(measure: Measure, text: string, o: FitOptions): Fitted {
  const lh = o.lineHeight ?? 1.08;
  for (let size = o.maxSize; size >= o.minSize; size -= Math.max(2, Math.round(size * 0.06))) {
    const font = cssFont(o.family, o.weight, size);
    const maxLines = o.maxHeight ? Math.max(1, Math.min(o.maxLines, Math.floor(o.maxHeight / (size * lh)))) : o.maxLines;
    const w = wrap(measure, text, font, o.maxWidth, maxLines);
    if (!w.overflow) return { lines: w.lines, size, font, lineHeight: size * lh, height: w.lines.length * size * lh, overflow: false };
  }
  const size = o.minSize;
  const font = cssFont(o.family, o.weight, size);
  const maxLines = o.maxHeight ? Math.max(1, Math.min(o.maxLines, Math.floor(o.maxHeight / (size * lh)))) : o.maxLines;
  const w = wrap(measure, text, font, o.maxWidth, maxLines);
  return { lines: w.lines, size, font, lineHeight: size * lh, height: w.lines.length * size * lh, overflow: w.overflow };
}

/** Largest single-line size for a numeral or short word that fits the width. */
export function fitOneLine(measure: Measure, text: string, family: FontFamily, weight: number, maxSize: number, maxWidth: number, minSize = 36): { size: number; font: string; width: number } {
  let size = maxSize;
  let font = cssFont(family, weight, size);
  let width = measure(text, font);
  if (width > maxWidth) {
    size = Math.max(minSize, Math.floor((size * maxWidth) / width));
    font = cssFont(family, weight, size);
    width = measure(text, font);
  }
  return { size, font, width };
}
