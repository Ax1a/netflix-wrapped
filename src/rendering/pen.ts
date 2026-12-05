import { dayNumber, weekdayIndex } from '@/domain/history/dates';
import type { DrawOp, OpBase } from './drawing';
import { TEXT_FLOOR } from './presets';
import { ellipsize, fitOneLine, fitText, type Fitted, type Measure } from './text';
import { CAP, cssFont } from './tokens';

/**
 * A small drawing helper shared by the story slides and the finale cards. Everything is set in
 * Figtree (heavy weights for display) and Space Mono (labels), in output pixels.
 */

export type Align = 'left' | 'center' | 'right';
export type Extra = OpBase & { stroke?: string; lineWidth?: number; angle?: number };

/** Space below a Figtree baseline that descenders need, as a fraction of the size. */
const DESC = 0.24;

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const ease = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
/** Ease-out with a small overshoot, for things that pop in. */
export const pop = (x: number) => {
  const v = clamp01(x);
  return 1 + 2.70158 * Math.pow(v - 1, 3) + 1.70158 * Math.pow(v - 1, 2);
};

/** Black or white, whichever reads better on `hex`. */
export function inkOn(hex: string): string {
  return luminance(hex) > 0.179 ? '#111111' : '#FFFFFF';
}

export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1, 7), 16);
  const lin = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
}

export class Pen {
  ops: DrawOp[] = [];
  constructor(readonly m: Measure) {}

  push(op: DrawOp) {
    this.ops.push(op);
  }

  text(text: string, x: number, y: number, font: string, fill: string | undefined, align: Align = 'left', extra: Extra = {}) {
    this.push({ op: 'text', x, y, text, font, fill, align, ...extra });
  }

  /** Figtree wrapped to a width and a number of lines, shrinking toward `min`. */
  fit(text: string, weight: number, max: number, width: number, lines: number, min = 44, lineHeight = 1.08): Fitted {
    const top = Math.max(TEXT_FLOOR, max);
    return fitText(this.m, text, { family: 'text', weight, maxSize: top, minSize: Math.max(TEXT_FLOOR, Math.min(min, top)), maxWidth: width, maxLines: lines, lineHeight });
  }

  /** Draws fitted lines with the first cap top at `top`; returns the bottom edge of the last line. */
  lines(f: Fitted, x: number, top: number, fill: string | undefined, align: Align = 'left', extra: Extra = {}): number {
    f.lines.forEach((l, i) => this.text(l, x, top + i * f.lineHeight + f.size * CAP.text, f.font, fill, align, extra));
    return top + (f.lines.length - 1) * f.lineHeight + f.size * (CAP.text + DESC);
  }

  /** Height of fitted lines from the first cap top to the last descender. */
  height(f: Fitted): number {
    return (f.lines.length - 1) * f.lineHeight + f.size * (CAP.text + DESC);
  }

  /** One line of heavy Figtree as large as fits the width. Returns its baseline, size and width. */
  big(value: string, x: number, top: number, max: number, width: number, fill: string | undefined, align: Align = 'left', extra: Extra = {}, weight = 900) {
    const f = fitOneLine(this.m, value, 'text', weight, Math.max(TEXT_FLOOR, max), width, TEXT_FLOOR);
    const base = top + f.size * CAP.text;
    this.text(value, x, base, f.font, fill, align, extra);
    return { base, size: f.size, width: f.width };
  }

  /** One line of Figtree, ellipsized to `width`, cap top at `top`. Returns the bottom edge. */
  line(text: string, x: number, top: number, weight: number, size: number, width: number, fill: string, align: Align = 'left', extra: Extra = {}): number {
    const s = Math.max(TEXT_FLOOR, size);
    const font = cssFont('text', weight, s);
    this.text(ellipsize(this.m, text, font, width), x, top + s * CAP.text, font, fill, align, extra);
    return top + s * (CAP.text + DESC);
  }

  /** Space Mono capitals on a baseline, ellipsized to `width`. */
  mono(text: string, x: number, baseline: number, fill: string, align: Align = 'left', extra: Extra = {}, size = 36, width = Infinity) {
    const font = cssFont('mono', 700, Math.max(TEXT_FLOOR, size));
    this.text(width < Infinity ? ellipsize(this.m, text, font, width) : text, x, baseline, font, fill, align, extra);
  }

  monoWidth(text: string, size = 36): number {
    return this.m(text, cssFont('mono', 700, Math.max(TEXT_FLOOR, size)));
  }

  /** A four-point sparkle with curved sides. */
  sparkle(cx: number, cy: number, r: number, fill: string, extra: Extra = {}) {
    if (r <= 0.5) return;
    const pts: number[] = [];
    for (let i = 0; i < 64; i++) {
      const t = (i / 64) * Math.PI * 2;
      const c = Math.cos(t);
      const s = Math.sin(t);
      pts.push(cx + r * Math.sign(c) * Math.pow(Math.abs(c), 2.6), cy + r * Math.sign(s) * Math.pow(Math.abs(s), 2.6));
    }
    this.push({ op: 'path', points: pts, closed: true, fill, ...extra });
  }

  /**
   * The year as a contribution grid: one column per week (Monday first), one dot per day, lit on
   * active days. Returns the grid's height.
   */
  yearDots(year: number, active: readonly string[], x: number, y: number, w: number, on: string, off: string, extra: Extra = {}, rows = 7): number {
    const first = dayNumber(`${year}-01-01`);
    const lead = weekdayIndex(`${year}-01-01`);
    const days = dayNumber(`${year}-12-31`) - first + 1;
    const cols = Math.ceil((days + lead) / rows);
    const cell = w / cols;
    const dot = Math.max(4, cell * 0.76);
    const lit = new Set(active.map((d) => dayNumber(d) - first));
    for (let i = 0; i < days; i++) {
      const slot = i + lead;
      const px = x + Math.floor(slot / rows) * cell + (cell - dot) / 2;
      const py = y + (slot % rows) * cell + (cell - dot) / 2;
      this.push({ op: 'rect', x: px, y: py, w: dot, h: dot, radius: dot * 0.26, fill: lit.has(i) ? on : off, ...extra });
    }
    return cell * rows;
  }
}
