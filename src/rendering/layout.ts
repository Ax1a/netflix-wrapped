import { MONTHS, MONTHS_SHORT, civilParts, formatRange, weekdayIndex } from '@/domain/history/dates';
import type { CivilDate } from '@/domain/history/types';
import { copyFor, type SceneModel, type SceneOf } from '@/domain/story/buildScenes';
import { count, fmt, playbackHero, plural } from '@/domain/story/format';
import type { DrawOp, Drawing, OpBase } from './drawing';
import { titleSeed } from './painter';
import { PRESETS, TEXT_FLOOR, type Preset, type PresetId } from './presets';
import { ellipsize, fitOneLine, fitText, type FitOptions, type Measure } from './text';
import { cssFont, type Theme } from './tokens';

/**
 * layoutCard(scene, preset, theme, privacy) → Drawing (plan §5 contracts).
 * Each preset arranges every card family on its own terms (plan §4) rather than cropping one master.
 * `t` is the animation progress used by the story stage; exports always use the final frame, t = 1.
 */

export interface LayoutInput {
  scene: SceneModel;
  preset: PresetId;
  theme: Theme;
  hideTitles: boolean;
  measure: Measure;
  t?: number;
}

const ASC_D = 0.74; // cap height of Barlow Condensed numerals, as a fraction of size
const ASC_T = 0.8;
const INITIALS = 'JFMAMJJASOND';
const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
const stage = (t: number, a: number, b: number) => ease((t - a) / (b - a));

type Align = 'left' | 'center' | 'right';
type BlockOptions = Omit<FitOptions, 'minSize'> & { minSize?: number; fill: string; align?: Align; extra?: OpBase };

class Builder {
  ops: DrawOp[] = [];
  constructor(
    readonly m: Measure,
    readonly th: Theme,
    readonly P: Preset,
    readonly t: number,
    readonly hide: boolean,
  ) {}

  get box() {
    return this.P.box;
  }

  push(op: DrawOp) {
    this.ops.push(op);
  }

  text(text: string, x: number, baseline: number, font: string, fill: string, align: Align = 'left', extra: OpBase = {}) {
    this.push({ op: 'text', x, y: baseline, text, font, fill, align, ...extra });
  }

  /** Fitted multi-line text whose first line's top sits at `top`. Returns the bottom edge. */
  block(text: string, x: number, top: number, o: BlockOptions): number {
    const f = fitText(this.m, text, { ...o, minSize: Math.max(TEXT_FLOOR, o.minSize ?? TEXT_FLOOR) });
    const asc = o.family === 'display' ? ASC_D : ASC_T;
    f.lines.forEach((line, i) => this.text(line, x, top + i * f.lineHeight + f.size * asc, f.font, o.fill, o.align, o.extra));
    return top + (f.lines.length - 1) * f.lineHeight + f.size * (o.family === 'display' ? 0.78 : 1.02);
  }

  /** A single line, ellipsized at a grapheme boundary when needed. */
  line(text: string, x: number, top: number, family: 'display' | 'text', weight: number, size: number, maxWidth: number, fill: string, align: Align = 'left', extra: OpBase = {}): number {
    const s = Math.max(TEXT_FLOOR, size);
    const font = cssFont(family, weight, s);
    this.text(ellipsize(this.m, text, font, maxWidth), x, top + s * (family === 'display' ? ASC_D : ASC_T), font, fill, align, extra);
    return top + s * (family === 'display' ? 0.78 : 1.02);
  }

  numeral(value: string, x: number, top: number, maxSize: number, maxWidth: number, fill: string, align: Align = 'left', extra: OpBase = {}) {
    const f = fitOneLine(this.m, value, 'display', 800, maxSize, maxWidth, TEXT_FLOOR);
    this.text(value, x, top + f.size * ASC_D, f.font, fill, align, extra);
    return { bottom: top + f.size * 0.78, width: f.width, size: f.size };
  }

  build(): Drawing {
    return { width: this.P.width, height: this.P.height, background: this.th.bg, ops: this.ops };
  }
}

/** Wordmark, year tag and a soft wash of projector light. Returns the top of the content area. */
function chrome(b: Builder, scene: SceneModel, opts: { yearTag?: boolean; glow?: boolean } = {}): number {
  const { box, width } = b.P;
  const th = b.th;
  if (opts.glow !== false) b.push({ op: 'glow', cx: width * 0.82, cy: box.y - 60, r: width * 0.95, color: th.bar, strength: 0.22 });
  b.push({ op: 'ticket', x: box.x, y: box.y + 1, w: 58, h: 36, fill: th.lead, vertical: false, perf: 42, notch: 6, perfColor: th.bg, torn: false, plain: true });
  b.text('AFTER CREDITS', box.x + 76, box.y + 34, cssFont('display', 800, 44), th.ink);
  if (opts.yearTag !== false) {
    b.text(scene.partial ? `${scene.year} SO FAR` : String(scene.year), box.x + box.w, box.y + 34, cssFont('display', 700, 44), th.inkSoft, 'right');
  }
  return box.y + 100;
}

function kicker(b: Builder, text: string, top: number, align: Align = 'left', extra: OpBase = {}): number {
  const x = align === 'center' ? b.box.x + b.box.w / 2 : b.box.x;
  return b.line(text, x, top, 'text', 700, 40, b.box.w, b.th.lead, align, extra);
}

function sub(b: Builder, text: string, top: number, align: Align = 'left', maxLines = 2, extra: OpBase = {}): number {
  if (!text) return top;
  const x = align === 'center' ? b.box.x + b.box.w / 2 : b.box.x;
  return b.block(text, x, top, { family: 'text', weight: 500, maxSize: 44, minSize: 36, maxWidth: b.box.w, maxLines, fill: b.th.inkSoft, align, lineHeight: 1.2, extra });
}

// ───────────────────────────── shared graphics ─────────────────────────────

function calendarGrid(b: Builder, rect: { x: number; y: number; w: number; h: number }, year: number, active: Set<CivilDate>, cols: number, reveal: number) {
  const rows = Math.ceil(12 / cols);
  const gapX = cols >= 12 ? 14 : 28;
  const gapY = 24;
  const blockW = (rect.w - gapX * (cols - 1)) / cols;
  const blockH = (rect.h - gapY * (rows - 1)) / rows;
  const labelH = 52;
  const pitch = Math.min(blockW / 7, (blockH - labelH) / 6);
  const total = active.size;
  let shown = 0;
  for (let mi = 0; mi < 12; mi++) {
    const bx = rect.x + (mi % cols) * (blockW + gapX);
    const by = rect.y + Math.floor(mi / cols) * (blockH + gapY);
    const label = blockW >= 110 ? MONTHS_SHORT[mi]! : INITIALS[mi]!;
    b.text(label, bx, by + 36 * ASC_T, cssFont('text', 600, 36), b.th.inkSoft);
    const first = `${year}-${String(mi + 1).padStart(2, '0')}-01`;
    const offset = weekdayIndex(first);
    const days = new Date(Date.UTC(year, mi + 1, 0)).getUTCDate();
    for (let d = 1; d <= days; d++) {
      const cell = offset + d - 1;
      const cx = bx + pitch * ((cell % 7) + 0.5);
      const cy = by + labelH + pitch * (Math.floor(cell / 7) + 0.5);
      const date = `${first.slice(0, 8)}${String(d).padStart(2, '0')}`;
      if (active.has(date)) {
        const appear = clamp01(reveal * (total + 4) - shown);
        shown++;
        b.push({ op: 'circle', cx, cy, r: pitch * 0.38 * (0.6 + 0.4 * appear), fill: b.th.lead, alpha: appear });
      } else {
        b.push({ op: 'circle', cx, cy, r: Math.max(2, pitch * 0.12), fill: b.th.faint });
      }
    }
  }
}

function monthBars(
  b: Builder,
  rect: { x: number; y: number; w: number; h: number },
  months: number[],
  leaders: number[],
  from: number,
  to: number,
  grow: number,
  opts: { initials: boolean; valueSize: number; gap: number },
) {
  const n = to - from;
  const max = Math.max(1, ...months);
  const labelH = 52;
  const valueH = opts.valueSize * 0.9 + 16;
  const barW = (rect.w - opts.gap * (n - 1)) / n;
  const baseY = rect.y + rect.h - labelH;
  const barMax = rect.h - labelH - valueH;
  for (let i = from; i < to; i++) {
    const k = i - from;
    const x = rect.x + k * (barW + opts.gap);
    const v = months[i]!;
    const isLead = leaders.includes(i);
    const g = stage(grow, k * 0.04, 0.55 + k * 0.04);
    const h = v > 0 ? Math.max(10, (barMax * v) / max) * g : 0;
    b.push({ op: 'rect', x, y: baseY - 6, w: barW, h: 6, fill: b.th.faint });
    if (h > 0) b.push({ op: 'rect', x, y: baseY - h, w: barW, h, fill: isLead ? b.th.lead : b.th.bar, radius: Math.min(12, barW / 4) });
    if (isLead && v > 0) {
      b.text(fmt(v), x + barW / 2, baseY - h - 16, cssFont('display', 800, opts.valueSize), b.th.ink, 'center', { alpha: g });
    }
    b.text(opts.initials ? INITIALS[i]! : MONTHS_SHORT[i]!, x + barW / 2, baseY + 12 + 36 * ASC_T, cssFont('text', isLead ? 700 : 500, 36), isLead ? b.th.ink : b.th.inkSoft, 'center');
  }
}

function cover(b: Builder, x: number, y: number, w: number, h: number, seedText: string, generic: boolean, extra: OpBase = {}) {
  b.push({ op: 'cover', x, y, w, h, seed: titleSeed(seedText), generic, palette: b.th.cover, radius: Math.min(28, w / 10), ...extra });
}

function weekdayDate(date: CivilDate): string {
  const { m, d } = civilParts(date);
  return `${WEEKDAY_SHORT[weekdayIndex(date)]} ${MONTHS_SHORT[m - 1]} ${d}`;
}

// ───────────────────────────── card families ─────────────────────────────

function opener(b: Builder, s: SceneOf<'opener'>) {
  const c = copyFor(s, b.hide);
  const top = chrome(b, s, { yearTag: false });
  const { box } = b;
  const e = stage(b.t, 0, 0.75);
  const textIn = stage(b.t, 0.45, 1);
  kicker(b, c.kicker, top + 8, 'center');
  const unitWord = plural(s.entries, s.unit.one, s.unit.many).toUpperCase();

  if (b.P.id === 'story') {
    const x = box.x + 40, w = box.w - 80, y = 470, h = 880, perf = 620;
    const base = { op: 'ticket' as const, x, y, w, h, fill: b.th.paper, vertical: true, perf, notch: 34, perfColor: b.th.paperSoft, torn: true };
    b.push({ ...base, part: 'main', dy: -(1 - e) * 220 });
    b.push({ ...base, part: 'stub', dy: (1 - e) * 220 });
    b.line(s.partial ? 'YOUR YEAR SO FAR' : 'YOUR YEAR', x + w / 2, y + 90, 'text', 700, 40, w - 120, b.th.paperSoft, 'center', { alpha: textIn });
    const n = b.numeral(String(s.year), x + w / 2, y + 170, 380, w - 120, b.th.paperInk, 'center', { alpha: textIn, dy: -(1 - e) * 220 });
    void n;
    b.numeral(fmt(s.entries), x + w / 2, y + perf + 50, 120, w - 160, b.th.paperInk, 'center', { alpha: textIn, dy: (1 - e) * 220 });
    b.line(unitWord, x + w / 2, y + perf + 170, 'text', 700, 40, w - 120, b.th.paperSoft, 'center', { alpha: textIn, dy: (1 - e) * 220 });
    b.block(c.headline, box.x + box.w / 2, 1420, { family: 'text', weight: 700, maxSize: 64, minSize: 44, maxWidth: box.w, maxLines: 2, fill: b.th.ink, align: 'center', extra: { alpha: textIn } });
    sub(b, c.sub, 1590, 'center', 1, { alpha: textIn });
    return;
  }

  const square = b.P.id === 'square';
  const x = box.x, w = box.w, y = square ? 236 : 262, h = square ? 450 : 600, perf = Math.round(w * 0.7);
  const base = { op: 'ticket' as const, x, y, w, h, fill: b.th.paper, vertical: false, perf, notch: 30, perfColor: b.th.paperSoft, torn: true };
  b.push({ ...base, part: 'main', dx: -(1 - e) * 200 });
  b.push({ ...base, part: 'stub', dx: (1 - e) * 200 });
  const mainCx = x + perf / 2;
  b.line(s.partial ? 'YOUR YEAR SO FAR' : 'YOUR YEAR', mainCx, y + 56, 'text', 700, 40, perf - 80, b.th.paperSoft, 'center', { alpha: textIn });
  const yearSize = square ? 300 : 380;
  b.numeral(String(s.year), mainCx, y + (h - yearSize * 0.76) / 2 + 30, yearSize, perf - 100, b.th.paperInk, 'center', { alpha: textIn, dx: -(1 - e) * 200 });
  const stubCx = x + perf + (w - perf) / 2;
  const ent = b.numeral(fmt(s.entries), stubCx, y + h / 2 - 80, 130, w - perf - 60, b.th.paperInk, 'center', { alpha: textIn, dx: (1 - e) * 200 });
  b.line(unitWord, stubCx, ent.bottom + 18, 'text', 700, 36, w - perf - 40, b.th.paperSoft, 'center', { alpha: textIn, dx: (1 - e) * 200 });
  const hTop = y + h + (square ? 56 : 70);
  const bottom = b.block(c.headline, box.x + box.w / 2, hTop, { family: 'text', weight: 700, maxSize: square ? 56 : 64, minSize: 40, maxWidth: box.w, maxLines: 2, fill: b.th.ink, align: 'center', extra: { alpha: textIn } });
  if (!square) sub(b, c.sub, bottom + 28, 'center', 1, { alpha: textIn });
}

function calendar(b: Builder, s: SceneOf<'calendar'>) {
  const c = copyFor(s, b.hide);
  const top = chrome(b, s);
  const { box, id } = b.P;
  const dots = stage(b.t, 0, 0.75);
  const num = stage(b.t, 0.5, 1);
  const active = new Set(s.activeDates);
  const label = plural(s.activeDays, 'day with something on', 'days with something on');
  if (id === 'story') {
    kicker(b, c.kicker, top + 8);
    const n = b.numeral(fmt(s.activeDays), box.x, 450, 260, box.w, b.th.ink, 'left', { alpha: num });
    b.line(label, box.x, n.bottom + 26, 'text', 700, 52, box.w, b.th.ink, 'left', { alpha: num });
    calendarGrid(b, { x: box.x, y: 800, w: box.w, h: 650 }, s.year, active, 4, dots);
    sub(b, c.sub, 1500, 'left', 2);
  } else if (id === 'portrait') {
    kicker(b, c.kicker, top + 4);
    const n = b.numeral(fmt(s.activeDays), box.x, 236, 220, box.w, b.th.ink, 'left', { alpha: num });
    b.line(label, box.x, n.bottom + 22, 'text', 700, 48, box.w, b.th.ink, 'left', { alpha: num });
    calendarGrid(b, { x: box.x, y: 560, w: box.w, h: 600 }, s.year, active, 4, dots);
    sub(b, c.sub, 1200, 'left', 1);
  } else {
    kicker(b, c.kicker, top + 4);
    const n = b.numeral(fmt(s.activeDays), box.x, 232, 220, box.w, b.th.ink, 'left', { alpha: num });
    b.block(label, box.x + n.width + 36, 260, { family: 'text', weight: 700, maxSize: 52, minSize: 36, maxWidth: box.w - n.width - 36, maxLines: 3, fill: b.th.ink, extra: { alpha: num } });
    calendarGrid(b, { x: box.x, y: 560, w: box.w, h: 440 }, s.year, active, 6, dots);
  }
}

function streak(b: Builder, s: SceneOf<'streak'>) {
  const c = copyFor(s, b.hide);
  const top = chrome(b, s);
  const { box, id } = b.P;
  const num = stage(b.t, 0, 0.5);
  const unroll = stage(b.t, 0.2, 1);
  const range = formatRange(s.run.start, s.run.end);
  const label = 'days in a row';

  const pick = (max: number): (CivilDate | null)[] => {
    if (s.runDates.length <= max) return s.runDates;
    const head = Math.ceil((max - 1) / 2);
    const tail = max - 1 - head;
    return [...s.runDates.slice(0, head), null, ...s.runDates.slice(-tail)];
  };

  if (id === 'story') {
    kicker(b, c.kicker, top + 8);
    const n = b.numeral(fmt(s.length), box.x, 450, 280, box.w, b.th.ink, 'left', { alpha: num });
    b.line(label, box.x, n.bottom + 26, 'text', 700, 52, box.w, b.th.ink, 'left', { alpha: num });
    const items = pick(6);
    const regionTop = 860, regionH = 600;
    const stubH = Math.min(96, (regionH - (items.length - 1) * 16) / items.length);
    const w = 640, x = box.x + (box.w - w) / 2;
    items.forEach((date, i) => {
      const y = regionTop + i * (stubH + 16);
      const a = stage(unroll, i / (items.length + 1), (i + 2) / (items.length + 1));
      if (!date) {
        b.line(`+ ${count(s.length - (items.length - 1), 'more day', 'more days')}`, box.x + box.w / 2, y + (stubH - 44) / 2, 'text', 600, 40, box.w, b.th.inkSoft, 'center', { alpha: a });
        return;
      }
      b.push({ op: 'ticket', x, y, w, h: stubH, fill: b.th.paper, vertical: false, perf: w - 150, notch: 12, perfColor: b.th.paperSoft, torn: false, alpha: a, dy: (1 - a) * -30 });
      b.text(weekdayDate(date), x + 36, y + stubH / 2 + 18, cssFont('display', 700, 52), b.th.paperInk, 'left', { alpha: a, dy: (1 - a) * -30 });
      const dayIdx = s.runDates.indexOf(date) + 1;
      b.text(`DAY ${dayIdx}`, x + w - 75, y + stubH / 2 + 14, cssFont('text', 700, 36), b.th.paperSoft, 'center', { alpha: a, dy: (1 - a) * -30 });
    });
    sub(b, c.sub, 1520, 'left', 2);
  } else if (id === 'portrait') {
    kicker(b, c.kicker, top + 4);
    const n = b.numeral(fmt(s.length), box.x, 236, 240, box.w, b.th.ink, 'left', { alpha: num });
    b.line(label, box.x, n.bottom + 22, 'text', 700, 48, box.w, b.th.ink, 'left', { alpha: num });
    const items = pick(5);
    const gap = 18;
    const w = (box.w - gap * (items.length - 1)) / items.length;
    const y = 640, h = 300;
    items.forEach((date, i) => {
      const x = box.x + i * (w + gap);
      const a = stage(unroll, i / (items.length + 1), (i + 2) / (items.length + 1));
      if (!date) {
        b.line(`+${s.length - (items.length - 1)}`, x + w / 2, y + h / 2 - 40, 'display', 800, 72, w, b.th.inkSoft, 'center', { alpha: a });
        b.line('more', x + w / 2, y + h / 2 + 30, 'text', 600, 36, w, b.th.inkSoft, 'center', { alpha: a });
        return;
      }
      const { m, d } = civilParts(date);
      b.push({ op: 'ticket', x, y, w, h, fill: b.th.paper, vertical: true, perf: h - 80, notch: 12, perfColor: b.th.paperSoft, torn: false, alpha: a, dx: (1 - a) * -40 });
      b.text(WEEKDAY_SHORT[weekdayIndex(date)]!, x + w / 2, y + 66, cssFont('text', 700, 36), b.th.paperSoft, 'center', { alpha: a, dx: (1 - a) * -40 });
      b.text(String(d), x + w / 2, y + 168, cssFont('display', 800, 104), b.th.paperInk, 'center', { alpha: a, dx: (1 - a) * -40 });
      b.text(MONTHS_SHORT[m - 1]!.toUpperCase(), x + w / 2, y + h - 26, cssFont('text', 700, 36), b.th.paperInk, 'center', { alpha: a, dx: (1 - a) * -40 });
    });
    b.line(range, box.x, 1000, 'text', 700, 56, box.w, b.th.ink);
    sub(b, c.sub === range ? `Your longest run of ${s.year}` : c.sub, 1090, 'left', 2);
  } else {
    kicker(b, c.kicker, top + 4);
    const n = b.numeral(fmt(s.length), box.x, 240, 300, box.w, b.th.ink, 'left', { alpha: num });
    b.line(label, box.x, n.bottom + 26, 'text', 700, 56, box.w, b.th.ink, 'left', { alpha: num });
    b.push({ op: 'ticket', x: box.x, y: 700, w: box.w, h: 200, fill: b.th.paper, vertical: false, perf: box.w - 200, notch: 20, perfColor: b.th.paperSoft, torn: true, alpha: unroll });
    b.line(range, box.x + 48, 760, 'text', 700, 64, box.w - 320, b.th.paperInk, 'left', { alpha: unroll });
    b.text(`${s.length}`, box.x + box.w - 100, 830, cssFont('display', 800, 104), b.th.paperInk, 'center', { alpha: unroll });
  }
}

function months(b: Builder, s: SceneOf<'months'>) {
  const c = copyFor(s, b.hide);
  const top = chrome(b, s);
  const { box, id } = b.P;
  const grow = stage(b.t, 0, 1);
  const textIn = stage(b.t, 0, 0.4);
  if (id === 'story') {
    kicker(b, c.kicker, top + 8);
    b.block(c.headline, box.x, 430, { family: 'text', weight: 700, maxSize: 68, minSize: 44, maxWidth: box.w, maxLines: 3, fill: b.th.ink, lineHeight: 1.1, extra: { alpha: textIn } });
    monthBars(b, { x: box.x, y: 700, w: box.w, h: 340 }, s.months, s.leaders, 0, 6, grow, { initials: false, valueSize: 64, gap: 28 });
    monthBars(b, { x: box.x, y: 1090, w: box.w, h: 340 }, s.months, s.leaders, 6, 12, grow, { initials: false, valueSize: 64, gap: 28 });
    sub(b, c.sub, 1500, 'left', 2);
  } else if (id === 'portrait') {
    kicker(b, c.kicker, top + 4);
    b.block(c.headline, box.x, 236, { family: 'text', weight: 700, maxSize: 64, minSize: 40, maxWidth: box.w, maxLines: 3, fill: b.th.ink, lineHeight: 1.1, extra: { alpha: textIn } });
    monthBars(b, { x: box.x, y: 520, w: box.w, h: 620 }, s.months, s.leaders, 0, 12, grow, { initials: true, valueSize: 56, gap: 14 });
    sub(b, c.sub, 1196, 'left', 1);
  } else {
    // Square: the chart becomes a named leader and its value.
    kicker(b, c.kicker, top + 4);
    const names = s.leaders.length === 1 ? MONTHS[s.leaders[0]!]!.toUpperCase() : s.leaders.slice(0, 3).map((i) => MONTHS_SHORT[i]!.toUpperCase()).join(' · ');
    const n = b.numeral(names, box.x, 250, 260, box.w, b.th.ink, 'left', { alpha: grow });
    const top2 = s.months[s.leaders[0]!]!;
    b.block(
      s.leaders.length === 1 ? `${fmt(top2)} of your ${count(s.entries, s.unit.one, s.unit.many)}` : `Tied at ${count(top2, s.unit.one, s.unit.many)} each`,
      box.x,
      n.bottom + 40,
      { family: 'text', weight: 700, maxSize: 60, minSize: 40, maxWidth: box.w, maxLines: 2, fill: b.th.ink },
    );
    // A slim strip keeps the shape of the year without needing labels.
    const stripY = 820, stripH = 140, gap = 10, w = (box.w - gap * 11) / 12, max = Math.max(1, ...s.months);
    s.months.forEach((v, i) => {
      const h = v > 0 ? Math.max(8, (stripH * v) / max) * stage(grow, i * 0.04, 0.6 + i * 0.04) : 0;
      b.push({ op: 'rect', x: box.x + i * (w + gap), y: stripY + stripH - 4, w, h: 4, fill: b.th.faint });
      if (h) b.push({ op: 'rect', x: box.x + i * (w + gap), y: stripY + stripH - h, w, h, fill: s.leaders.includes(i) ? b.th.lead : b.th.bar, radius: 6 });
    });
    sub(b, c.sub, 980 - 44, 'left', 1);
  }
}

function day(b: Builder, s: SceneOf<'day'>) {
  const c = copyFor(s, b.hide);
  const top = chrome(b, s);
  const { box, id } = b.P;
  const num = stage(b.t, 0, 0.5);
  const list = stage(b.t, 0.3, 1);
  const { m, d } = civilParts(s.date);
  const dateText = `${MONTHS_SHORT[m - 1]!.toUpperCase()} ${d}`;
  const countText = count(s.count, s.unit.one, s.unit.many);
  const maxTitles = id === 'story' ? 3 : id === 'portrait' ? 3 : 1;

  const titles = (y: number, size: number, gapY: number) => {
    if (b.hide) {
      return b.line(count(s.titles.length, 'different title that day', 'different titles that day'), box.x, y, 'text', 600, size, box.w, b.th.ink, 'left', { alpha: list });
    }
    let yy = y;
    s.titles.slice(0, maxTitles).forEach((t, i) => {
      const a = stage(list, i * 0.2, 0.6 + i * 0.2);
      b.push({ op: 'circle', cx: box.x + 14, cy: yy + size * 0.5, r: 12, fill: b.th.lead, alpha: a });
      yy = b.line(t, box.x + 48, yy, 'text', 600, size, box.w - 48, b.th.ink, 'left', { alpha: a }) + gapY;
    });
    const more = s.titles.length - Math.min(maxTitles, s.titles.length);
    if (more > 0) yy = b.line(`and ${count(more, 'other title', 'other titles')}`, box.x + 48, yy, 'text', 500, 40, box.w - 48, b.th.inkSoft, 'left', { alpha: list }) + gapY;
    return yy;
  };

  if (id === 'story') {
    kicker(b, c.kicker, top + 8);
    const n = b.numeral(dateText, box.x, 450, 260, box.w, b.th.ink, 'left', { alpha: num });
    const after = b.line(countText, box.x, n.bottom + 30, 'text', 700, 60, box.w, b.th.ink, 'left', { alpha: num });
    b.push({ op: 'line', x1: box.x, y1: after + 50, x2: box.x + box.w, y2: after + 50, stroke: b.th.faint, width: 4 });
    b.line('Logged that day', box.x, after + 90, 'text', 600, 40, box.w, b.th.inkSoft);
    titles(after + 160, 52, 34);
    sub(b, c.sub, 1520, 'left', 2);
  } else if (id === 'portrait') {
    kicker(b, c.kicker, top + 4);
    const n = b.numeral(dateText, box.x, 236, 220, box.w, b.th.ink, 'left', { alpha: num });
    const after = b.line(countText, box.x, n.bottom + 24, 'text', 700, 56, box.w, b.th.ink, 'left', { alpha: num });
    b.line('Logged that day', box.x, after + 60, 'text', 600, 40, box.w, b.th.inkSoft);
    titles(after + 130, 48, 30);
    sub(b, c.sub, 1196, 'left', 1);
  } else {
    kicker(b, c.kicker, top + 4);
    const n = b.numeral(dateText, box.x, 240, 260, box.w, b.th.ink, 'left', { alpha: num });
    const after = b.line(countText, box.x, n.bottom + 28, 'text', 700, 60, box.w, b.th.ink, 'left', { alpha: num });
    titles(after + 70, 48, 20);
    sub(b, c.sub, 940, 'left', 1);
  }
}

function titleCard(b: Builder, s: SceneOf<'title'>) {
  const c = copyFor(s, b.hide);
  const top = chrome(b, s, { glow: false });
  const { box, id } = b.P;
  const slide = stage(b.t, 0, 0.8);
  const textIn = stage(b.t, 0.4, 1);
  const name = b.hide ? c.headline : s.title;
  const days = `Logged on ${count(s.days, 'day', 'days')}`;
  if (id === 'story') {
    b.push({ op: 'glow', cx: 540, cy: 760, r: 640, color: b.th.bar, strength: 0.4 * slide });
    kicker(b, c.kicker, top + 8, 'center');
    cover(b, 210, 450, 660, 660, s.title, b.hide, { alpha: slide, dy: (1 - slide) * 140 });
    const bottom = b.block(name, 540, 1170, { family: 'text', weight: 800, maxSize: 88, minSize: 48, maxWidth: box.w, maxLines: 2, fill: b.th.ink, align: 'center', lineHeight: 1.06, extra: { alpha: textIn } });
    b.line(days, 540, bottom + 36, 'text', 700, 52, box.w, b.th.lead, 'center', { alpha: textIn });
    if (s.tiedWith > 0) sub(b, `Tied with ${count(s.tiedWith, 'other title', 'other titles')}`, bottom + 120, 'center', 1, { alpha: textIn });
  } else if (id === 'portrait') {
    b.push({ op: 'glow', cx: 540, cy: 460, r: 560, color: b.th.bar, strength: 0.4 * slide });
    kicker(b, c.kicker, top + 4);
    cover(b, box.x, 236, box.w, 520, s.title, b.hide, { alpha: slide, dy: (1 - slide) * 120 });
    const bottom = b.block(name, box.x, 810, { family: 'text', weight: 800, maxSize: 84, minSize: 44, maxWidth: box.w, maxLines: 2, fill: b.th.ink, lineHeight: 1.06, extra: { alpha: textIn } });
    b.line(days, box.x, bottom + 30, 'text', 700, 52, box.w, b.th.lead, 'left', { alpha: textIn });
    if (s.tiedWith > 0) sub(b, `Tied with ${count(s.tiedWith, 'other title', 'other titles')}`, bottom + 110, 'left', 1, { alpha: textIn });
  } else {
    b.push({ op: 'glow', cx: 540, cy: 780, r: 520, color: b.th.bar, strength: 0.4 * slide });
    kicker(b, c.kicker, top + 4);
    const bottom = b.block(name, box.x, 236, { family: 'text', weight: 800, maxSize: 80, minSize: 44, maxWidth: box.w, maxLines: 2, fill: b.th.ink, lineHeight: 1.06, extra: { alpha: textIn } });
    b.line(days, box.x, bottom + 26, 'text', 700, 48, box.w, b.th.lead, 'left', { alpha: textIn });
    cover(b, box.x, 600, box.w, 408, s.title, b.hide, { alpha: slide, dy: (1 - slide) * 100 });
  }
}

function series(b: Builder, s: SceneOf<'series'>) {
  const c = copyFor(s, b.hide);
  const top = chrome(b, s);
  const { box, id } = b.P;
  const num = stage(b.t, 0, 0.5);
  const slide = stage(b.t, 0.25, 1);
  const label = 'different logged episodes';
  const name = b.hide ? 'One recognized series' : s.series;
  const daysText = `Across ${count(s.days, 'day', 'days')}`;
  if (id === 'story') {
    kicker(b, c.kicker, top + 8);
    const n = b.numeral(fmt(s.episodes), box.x, 450, 280, box.w, b.th.ink, 'left', { alpha: num });
    b.line(label, box.x, n.bottom + 26, 'text', 700, 52, box.w, b.th.ink, 'left', { alpha: num });
    cover(b, box.x, 860, box.w, 380, s.series, b.hide, { alpha: slide, dy: (1 - slide) * 100 });
    const bottom = b.block(name, box.x, 1290, { family: 'text', weight: 800, maxSize: 72, minSize: 44, maxWidth: box.w, maxLines: 2, fill: b.th.ink, lineHeight: 1.06, extra: { alpha: slide } });
    b.line(daysText, box.x, bottom + 26, 'text', 500, 44, box.w, b.th.inkSoft);
  } else if (id === 'portrait') {
    kicker(b, c.kicker, top + 4);
    const n = b.numeral(fmt(s.episodes), box.x, 236, 220, box.w, b.th.ink, 'left', { alpha: num });
    b.line(label, box.x, n.bottom + 22, 'text', 700, 48, box.w, b.th.ink, 'left', { alpha: num });
    cover(b, box.x, 560, box.w, 340, s.series, b.hide, { alpha: slide, dy: (1 - slide) * 80 });
    const bottom = b.block(name, box.x, 950, { family: 'text', weight: 800, maxSize: 68, minSize: 40, maxWidth: box.w, maxLines: 2, fill: b.th.ink, lineHeight: 1.06, extra: { alpha: slide } });
    b.line(daysText, box.x, bottom + 22, 'text', 500, 40, box.w, b.th.inkSoft);
  } else {
    kicker(b, c.kicker, top + 4);
    const n = b.numeral(fmt(s.episodes), box.x, 240, 280, box.w, b.th.ink, 'left', { alpha: num });
    b.line(label, box.x, n.bottom + 26, 'text', 700, 52, box.w, b.th.ink, 'left', { alpha: num });
    b.push({ op: 'ticket', x: box.x, y: 720, w: box.w, h: 260, fill: b.th.paper, vertical: false, perf: box.w - 120, notch: 20, perfColor: b.th.paperSoft, torn: true, alpha: slide });
    const bottom = b.block(name, box.x + 48, 764, { family: 'text', weight: 800, maxSize: 60, minSize: 40, maxWidth: box.w - 220, maxLines: 2, fill: b.th.paperInk, lineHeight: 1.06, extra: { alpha: slide } });
    b.line(daysText, box.x + 48, Math.min(bottom + 16, 920), 'text', 500, 36, box.w - 220, b.th.paperSoft, 'left', { alpha: slide });
  }
}

function ranking(b: Builder, s: SceneOf<'ranking'>) {
  const c = copyFor(s, b.hide);
  const top = chrome(b, s);
  const { box, id } = b.P;
  const rowsIn = stage(b.t, 0.1, 1);
  const textIn = stage(b.t, 0, 0.4);
  const label = (t: string) => (b.hide ? 'Title hidden' : t);
  const daysLabel = (n: number) => count(n, 'day', 'days');

  const rowList = (rows: typeof s.rows, y0: number, rowH: number, numSize: number, textSize: number) => {
    rows.forEach((r, i) => {
      const a = stage(rowsIn, i * 0.12, 0.5 + i * 0.12);
      const y = y0 + i * rowH;
      const extra = { alpha: a, dx: (1 - a) * -60 };
      b.push({ op: 'line', x1: box.x, y1: y, x2: box.x + box.w, y2: y, stroke: b.th.faint, width: 3, alpha: a });
      const mid = y + rowH / 2;
      b.text(String(r.rank), box.x, mid + numSize * 0.37, cssFont('display', 800, numSize), r.rank === 1 ? b.th.lead : b.th.ink, 'left', extra);
      const dw = b.m(daysLabel(r.days), cssFont('text', 600, 40));
      b.line(label(r.title), box.x + numSize * 0.95, mid - textSize * 0.5, 'text', 700, textSize, box.w - numSize * 0.95 - dw - 30, b.hide ? b.th.inkSoft : b.th.ink, 'left', extra);
      b.text(daysLabel(r.days), box.x + box.w, mid + 14, cssFont('text', 600, 40), b.th.inkSoft, 'right', extra);
    });
    return y0 + rows.length * rowH;
  };
  const tieNote = (n: number, last: number) => `+ ${count(n, 'more title', 'more titles')} tied at #${last}`;

  if (id === 'story') {
    kicker(b, c.kicker, top + 8);
    b.block(c.headline, box.x, 430, { family: 'text', weight: 700, maxSize: 60, minSize: 44, maxWidth: box.w, maxLines: 2, fill: b.th.ink, lineHeight: 1.1, extra: { alpha: textIn } });
    const end = rowList(s.rows.slice(0, 5), 640, 150, 96, 48);
    if (s.tiedBeyond > 0) b.line(tieNote(s.tiedBeyond, s.rows[Math.min(4, s.rows.length - 1)]!.rank), box.x, end + 30, 'text', 500, 40, box.w, b.th.inkSoft);
    sub(b, c.sub, 1530, 'left', 1);
  } else if (id === 'portrait') {
    kicker(b, c.kicker, top + 4);
    const first = s.rows[0]!;
    const a = stage(rowsIn, 0, 0.5);
    b.text('1', box.x, 236 + 220 * ASC_D, cssFont('display', 800, 220), b.th.lead, 'left', { alpha: a });
    const tx = box.x + 150;
    const bottom = b.block(label(first.title), tx, 250, { family: 'text', weight: 800, maxSize: 68, minSize: 40, maxWidth: box.w - 150, maxLines: 2, fill: b.hide ? b.th.inkSoft : b.th.ink, lineHeight: 1.06, extra: { alpha: a } });
    b.line(`Logged on ${daysLabel(first.days)}`, tx, bottom + 20, 'text', 600, 44, box.w - 150, b.th.lead, 'left', { alpha: a });
    const rest = s.rows.slice(1, 4);
    const end = rowList(rest, 600, 140, 88, 46);
    const shownLast = rest.length ? rest[rest.length - 1]! : first;
    const hiddenBeyond = s.rows.length - 1 - rest.length + s.tiedBeyond;
    if (hiddenBeyond > 0 && s.rows[s.rows.length - 1]!.rank === shownLast.rank) b.line(tieNote(hiddenBeyond, shownLast.rank), box.x, end + 24, 'text', 500, 40, box.w, b.th.inkSoft);
    sub(b, c.sub, 1196, 'left', 1);
  } else {
    kicker(b, c.kicker, top + 4);
    b.block(c.headline, box.x, 236, { family: 'text', weight: 700, maxSize: 56, minSize: 40, maxWidth: box.w, maxLines: 2, fill: b.th.ink, lineHeight: 1.1, extra: { alpha: textIn } });
    rowList(s.rows.slice(0, 3), 440, 170, 104, 48);
  }
}

function playback(b: Builder, s: SceneOf<'playback'>) {
  const c = copyFor(s, b.hide);
  const top = chrome(b, s);
  const { box, id } = b.P;
  const num = stage(b.t, 0, 0.5);
  const grow = stage(b.t, 0.2, 1);
  const hero = playbackHero(s.seconds);
  const label = `${hero.unit} of recorded playback`;
  const bands = (y0: number, rowH: number) => {
    const max = Math.max(1, ...s.bands.map((x) => x.starts));
    const labelW = 330;
    s.bands.forEach((band, i) => {
      const y = y0 + i * rowH;
      const lead = s.leaders.includes(band.id);
      b.line(band.label, box.x, y + (rowH - 40) / 2 - 4, 'text', lead ? 700 : 500, 40, labelW - 20, lead ? b.th.ink : b.th.inkSoft);
      const w = ((box.w - labelW - 110) * band.starts) / max;
      b.push({ op: 'rect', x: box.x + labelW, y: y + rowH * 0.2, w: Math.max(band.starts ? 8 : 0, w * stage(grow, i * 0.08, 0.6 + i * 0.08)), h: rowH * 0.6, fill: lead ? b.th.lead : b.th.bar, radius: 10 });
      b.text(fmt(band.starts), box.x + box.w, y + rowH / 2 + 14, cssFont('text', 600, 40), b.th.inkSoft, 'right');
    });
  };
  if (id === 'story') {
    kicker(b, c.kicker, top + 8);
    const n = b.numeral(hero.value, box.x, 450, 280, box.w, b.th.ink, 'left', { alpha: num });
    b.line(label, box.x, n.bottom + 26, 'text', 700, 52, box.w, b.th.ink, 'left', { alpha: num });
    b.line(c.headline.replace(/ of recorded playback\.$/, ' in total'), box.x, n.bottom + 110, 'text', 500, 44, box.w, b.th.inkSoft);
    b.line('Session starts by local time', box.x, 960, 'text', 600, 40, box.w, b.th.inkSoft);
    bands(1030, 96);
    sub(b, c.sub, 1560, 'left', 1);
  } else if (id === 'portrait') {
    kicker(b, c.kicker, top + 4);
    const n = b.numeral(hero.value, box.x, 236, 220, box.w, b.th.ink, 'left', { alpha: num });
    b.line(label, box.x, n.bottom + 22, 'text', 700, 48, box.w, b.th.ink, 'left', { alpha: num });
    bands(640, 96);
    sub(b, c.sub, 1180, 'left', 2);
  } else {
    kicker(b, c.kicker, top + 4);
    const n = b.numeral(hero.value, box.x, 240, 300, box.w, b.th.ink, 'left', { alpha: num });
    b.block(label, box.x, n.bottom + 26, { family: 'text', weight: 700, maxSize: 56, minSize: 40, maxWidth: box.w, maxLines: 2, fill: b.th.ink });
    sub(b, c.sub, 880, 'left', 2);
  }
}

function poster(b: Builder, s: SceneOf<'poster'>) {
  const { box, id } = b.P;
  const th = b.th;
  const settle = stage(b.t, 0, 1);
  const lift = { alpha: settle, dy: (1 - settle) * 40 };
  const unitWord = plural(s.entries, s.unit.one, s.unit.many);
  const featured = b.hide ? null : s.featured;
  const featuredDays = featured ? (featured.days > 1 ? `Logged on ${count(featured.days, 'day', 'days')}` : s.activeDays === 1 ? `Logged on ${s.activeDates[0] ? formatRange(s.activeDates[0], s.activeDates[0]) : ''}` : 'Logged on 1 day') : '';
  const titlesFact = { value: fmt(s.distinctTitles), label: plural(s.distinctTitles, 'logged title', 'logged titles') };

  if (id === 'story') {
    b.push({ op: 'glow', cx: 540, cy: 200, r: 900, color: th.bar, strength: 0.3 });
    const x = box.x, y = box.y, w = box.w, h = box.h, perf = 1040;
    b.push({ op: 'ticket', x, y, w, h, fill: th.paper, vertical: true, perf, notch: 36, perfColor: th.paperSoft, torn: true, ...lift });
    const ix = x + 64, iw = w - 128;
    b.push({ op: 'ticket', x: ix, y: y + 66, w: 58, h: 36, fill: th.paperInk, vertical: false, perf: 42, notch: 6, perfColor: th.paper, torn: false, plain: true, ...lift });
    b.text('AFTER CREDITS', ix + 76, y + 99, cssFont('display', 800, 44), th.paperInk, 'left', lift);
    b.text(s.partial ? 'SO FAR' : 'YOUR YEAR', ix + iw - 40, y + 99, cssFont('text', 700, 36), th.paperSoft, 'right', lift);
    const yr = b.numeral(String(s.year), ix, y + 150, 230, iw, th.paperInk, 'left', lift);
    b.push({ op: 'line', x1: ix, y1: yr.bottom + 36, x2: ix + iw, y2: yr.bottom + 36, stroke: th.paperSoft, width: 3, dash: [2, 14], ...lift });
    const big = b.numeral(fmt(s.activeDays), ix, yr.bottom + 80, 300, iw, th.paperInk, 'left', lift);
    b.line(plural(s.activeDays, 'active day', 'active days'), ix, big.bottom + 22, 'text', 800, 56, iw, th.paperInk, 'left', lift);
    const fy = big.bottom + 120;
    if (featured) {
      cover(b, ix, fy, 220, 220, featured.title, false, lift);
      const tb = b.block(featured.title, ix + 252, fy + 6, { family: 'text', weight: 800, maxSize: 56, minSize: 40, maxWidth: iw - 252, maxLines: 2, fill: th.paperInk, lineHeight: 1.06, extra: lift });
      b.line(featuredDays, ix + 252, Math.min(tb + 14, fy + 170), 'text', 500, 40, iw - 252, th.paperSoft, 'left', lift);
    } else {
      cover(b, ix, fy, 220, 220, 'generic', true, lift);
      const n = b.numeral(titlesFact.value, ix + 252, fy + 20, 120, iw - 252, th.paperInk, 'left', lift);
      b.line(titlesFact.label, ix + 252, n.bottom + 16, 'text', 700, 44, iw - 252, th.paperInk, 'left', lift);
    }
    // Stub: two supporting metrics and one punched hole for every month with activity.
    const sy = y + perf + 60;
    const colW = iw / 2;
    const m1 = b.numeral(fmt(s.entries), ix, sy, 150, colW - 30, th.paperInk, 'left', lift);
    b.line(unitWord, ix, m1.bottom + 16, 'text', 700, 40, colW - 30, th.paperSoft, 'left', lift);
    const m2 = b.numeral(s.third.value, ix + colW, sy, 150, colW - 30, th.paperInk, 'left', lift);
    b.line(s.third.label, ix + colW, m2.bottom + 16, 'text', 700, 40, colW - 30, th.paperSoft, 'left', lift);
    const holesY = y + h - 70;
    const pitch = iw / 12;
    s.months.forEach((v, i) => {
      const cx = ix + pitch * (i + 0.5);
      if (v > 0) b.push({ op: 'circle', cx, cy: holesY, r: 15, fill: th.bg, ...lift });
      else b.push({ op: 'circle', cx, cy: holesY, r: 13, stroke: th.paperSoft, lineWidth: 3, ...lift });
    });
    return;
  }

  if (id === 'portrait') {
    chrome(b, s);
    const colL = 440, gx = box.x + colL + 48, colR = box.w - colL - 48;
    const y0 = 192;
    if (featured) {
      cover(b, box.x, y0, colL, colL, featured.title, false, lift);
      const tb = b.block(featured.title, box.x, y0 + colL + 30, { family: 'text', weight: 800, maxSize: 56, minSize: 40, maxWidth: colL, maxLines: 3, fill: th.ink, lineHeight: 1.06, extra: lift });
      b.line(featuredDays, box.x, tb + 14, 'text', 600, 40, colL, th.lead, 'left', lift);
    } else {
      cover(b, box.x, y0, colL, colL, 'generic', true, lift);
      const n = b.numeral(titlesFact.value, box.x, y0 + colL + 30, 120, colL, th.ink, 'left', lift);
      b.line(titlesFact.label, box.x, n.bottom + 16, 'text', 700, 44, colL, th.ink, 'left', lift);
    }
    const a = b.numeral(fmt(s.activeDays), gx, y0, 200, colR, th.ink, 'left', lift);
    b.line(plural(s.activeDays, 'active day', 'active days'), gx, a.bottom + 16, 'text', 800, 48, colR, th.ink, 'left', lift);
    b.push({ op: 'line', x1: gx, y1: a.bottom + 100, x2: box.x + box.w, y2: a.bottom + 100, stroke: th.faint, width: 3 });
    const e2 = b.numeral(fmt(s.entries), gx, a.bottom + 140, 200, colR, th.ink, 'left', lift);
    b.line(unitWord, gx, e2.bottom + 16, 'text', 800, 48, colR, th.ink, 'left', lift);
    b.push({ op: 'line', x1: gx, y1: e2.bottom + 100, x2: box.x + box.w, y2: e2.bottom + 100, stroke: th.faint, width: 3 });
    const t3 = b.numeral(s.third.value, gx, e2.bottom + 140, 110, colR, th.lead, 'left', lift);
    b.line(s.third.label, gx, t3.bottom + 14, 'text', 700, 40, colR, th.inkSoft, 'left', lift);
    // Month strip across the base, on a ticket.
    const ty = 990, th2 = 288, perf = box.w - 190;
    b.push({ op: 'ticket', x: box.x, y: ty, w: box.w, h: th2, fill: th.paper, vertical: false, perf, notch: 22, perfColor: th.paperSoft, torn: true, ...lift });
    const inner = { x: box.x + 36, y: ty + 30, w: perf - 72, h: th2 - 56 };
    const paperTheme: Theme = { ...th, ink: th.paperInk, inkSoft: th.paperSoft, bar: th.paperSoft, lead: th.paperInk, faint: 'rgba(0,0,0,0)' };
    const pb = new Builder(b.m, paperTheme, b.P, 1, b.hide);
    monthBars(pb, inner, s.months, s.monthLeaders, 0, 12, settle, { initials: true, valueSize: 44, gap: 10 });
    pb.ops.forEach((op) => b.push({ ...op, alpha: (op.alpha ?? 1) * settle }));
    const lead = s.monthLeaders[0];
    const stubCx = box.x + perf + (box.w - perf) / 2;
    b.text(lead !== undefined ? MONTHS_SHORT[lead]!.toUpperCase() : '—', stubCx, ty + 150, cssFont('display', 800, 84), th.paperInk, 'center', lift);
    b.text('PEAK', stubCx, ty + 205, cssFont('text', 700, 36), th.paperSoft, 'center', lift);
    return;
  }

  // Square
  chrome(b, s);
  const big = b.numeral(fmt(s.activeDays), box.x, 210, 300, box.w * 0.55, th.ink, 'left', lift);
  b.block(`${plural(s.activeDays, 'active day', 'active days')} in ${s.year}${s.partial ? ' so far' : ''}`, box.x + big.width + 40, 236, {
    family: 'text', weight: 800, maxSize: 60, minSize: 40, maxWidth: box.w - big.width - 40, maxLines: 3, fill: th.ink, lineHeight: 1.08, extra: lift,
  });
  const ty = 560, h = 400, perf = box.w - 260;
  b.push({ op: 'ticket', x: box.x, y: ty, w: box.w, h, fill: th.paper, vertical: false, perf, notch: 26, perfColor: th.paperSoft, torn: true, ...lift });
  const ix = box.x + 48, iw = perf - 96;
  if (featured) {
    const tb = b.block(featured.title, ix, ty + 70, { family: 'text', weight: 800, maxSize: 64, minSize: 40, maxWidth: iw, maxLines: 2, fill: th.paperInk, lineHeight: 1.06, extra: lift });
    b.line(featuredDays, ix, tb + 18, 'text', 600, 40, iw, th.paperSoft, 'left', lift);
  } else {
    const n = b.numeral(titlesFact.value, ix, ty + 80, 150, iw, th.paperInk, 'left', lift);
    b.line(titlesFact.label, ix, n.bottom + 18, 'text', 700, 44, iw, th.paperSoft, 'left', lift);
  }
  const stubCx = box.x + perf + (box.w - perf) / 2;
  const n2 = b.numeral(fmt(s.entries), stubCx, ty + 110, 130, box.w - perf - 50, th.paperInk, 'center', lift);
  b.line(unitWord.toUpperCase(), stubCx, n2.bottom + 18, 'text', 700, 36, box.w - perf - 40, th.paperSoft, 'center', lift);
}

export function layoutCard(input: LayoutInput): Drawing {
  const P = PRESETS[input.preset];
  const b = new Builder(input.measure, input.theme, P, input.t ?? 1, input.hideTitles);
  const s = input.scene;
  switch (s.family) {
    case 'opener': opener(b, s); break;
    case 'calendar': calendar(b, s); break;
    case 'streak': streak(b, s); break;
    case 'months': months(b, s); break;
    case 'day': day(b, s); break;
    case 'title': titleCard(b, s); break;
    case 'series': series(b, s); break;
    case 'ranking': ranking(b, s); break;
    case 'playback': playback(b, s); break;
    case 'poster': poster(b, s); break;
  }
  return b.build();
}

/** Opening uses a longer reveal; everything else settles quickly (plan §3 motion). */
export function sceneDuration(scene: SceneModel): number {
  return scene.family === 'opener' || scene.family === 'months' || scene.family === 'calendar' ? 500 : 350;
}
