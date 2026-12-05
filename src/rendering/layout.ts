import { MONTHS, MONTHS_SHORT, WEEKDAYS, civilParts, dayNumber, formatRange, weekdayIndex } from '@/domain/history/dates';
import { BANDS } from '@/domain/stats/computeYearStats';
import { copyFor, percent, topRowDetail, type SceneModel, type SceneOf } from '@/domain/story/buildScenes';
import { count, fmt, playbackHero, plural } from '@/domain/story/format';
import { narrationFor } from '@/domain/story/narration';
import type { DrawOp, Drawing, OpBase } from './drawing';
import { withAlpha } from './painter';
import { PRESETS, TEXT_FLOOR, type Preset, type PresetId } from './presets';
import { ellipsize, fitOneLine, fitText, type Measure } from './text';
import { CAP, COLORS, cssFont, type FontFamily, type Theme } from './tokens';
import { DEFAULT_WRAP, layoutWrap, wrapTheme, type WrapChoice } from './wrap';

/**
 * layoutCard(scene, preset, theme, privacy) → Drawing.
 *
 * "Season Mode": every chapter is an episode of the viewer's season. Each card carries an episode
 * slate (S26 · E03 and the episode title), a closed-caption sound effect where subtitles sit, and a
 * scrubber showing the place in the season. The data takes TV shapes: a barcode year, date tiles,
 * a signal meter, a TV-guide listing, continue-watching rows, tally marks, end credits, a 24-hour
 * dial and a key-art poster with a billing block.
 *
 * Each preset arranges every card on its own terms rather than cropping one master. `t` is the
 * animation progress used by the story stage; exports always use the final frame, t = 1.
 *
 * In the story, each episode opens on its slate with a voice-over: a line or two of narration set
 * like a script, before the card's numbers build in (see layoutEpisode).
 */

export interface LayoutInput {
  scene: SceneModel;
  preset: PresetId;
  theme: Theme;
  hideTitles: boolean;
  measure: Measure;
  t?: number;
  /** The finale card's style and colourway; it replaces `theme` on the finale. */
  wrap?: WrapChoice;
}

/** Space below the baseline that a line of each face needs (descenders), as a fraction of size. */
const DESC: Record<FontFamily, number> = { brand: 0.05, serif: 0.26, italic: 0.26, text: 0.27, mono: 0.24 };
const INITIALS = 'JFMAMJJASOND';
const ROLES = ['Leading role', 'Co-star', 'Supporting', 'Recurring', 'Guest star'];

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
const stage = (t: number, a: number, b: number) => ease((t - a) / (b - a));
/** Ease-out with a small overshoot, for things that pop in. */
const pop = (x: number) => {
  const v = clamp01(x);
  const c1 = 1.70158;
  return 1 + (c1 + 1) * Math.pow(v - 1, 3) + c1 * Math.pow(v - 1, 2);
};

/** Black or white, whichever reads better on `hex`. */
function onColor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lin = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]! > 0.179 ? '#141414' : '#FFFFFF';
}

type Align = 'left' | 'center' | 'right';
type TextExtra = OpBase & { stroke?: string; lineWidth?: number; angle?: number };
interface BlockOptions {
  family: FontFamily;
  weight: number;
  maxSize: number;
  minSize?: number;
  maxWidth: number;
  maxLines: number;
  fill: string;
  align?: Align;
  lineHeight?: number;
  extra?: TextExtra;
}

class Builder {
  ops: DrawOp[] = [];
  /** Scale for feed presets, which have less height than the story. */
  readonly k: number;
  /** Content area between the slate and the caption, set by `frame`. */
  top = 0;
  bottom = 0;
  constructor(
    readonly m: Measure,
    readonly th: Theme,
    readonly P: Preset,
    readonly t: number,
    readonly hide: boolean,
  ) {
    this.k = P.id === 'story' ? 1 : P.id === 'portrait' ? 0.84 : 0.74;
  }

  get box() {
    return this.P.box;
  }

  /** Quiet marks: unlit cells, tracks and rules. */
  get dim() {
    return withAlpha(this.th.ink, this.th.dark ? 0.17 : 0.13);
  }

  S(n: number) {
    return Math.round(n * this.k);
  }

  push(op: DrawOp) {
    this.ops.push(op);
  }

  text(text: string, x: number, baseline: number, font: string, fill: string | undefined, align: Align = 'left', extra: TextExtra = {}) {
    this.push({ op: 'text', x, y: baseline, text, font, fill, align, ...extra });
  }

  /** Fitted multi-line text whose first line's cap top sits at `top`. Returns the bottom edge. */
  block(text: string, x: number, top: number, o: BlockOptions): number {
    const f = fitText(this.m, text, { ...o, minSize: Math.max(TEXT_FLOOR, o.minSize ?? TEXT_FLOOR), maxSize: Math.max(TEXT_FLOOR, o.maxSize) });
    f.lines.forEach((line, i) => this.text(line, x, top + i * f.lineHeight + f.size * CAP[o.family], f.font, o.fill, o.align, o.extra));
    return top + (f.lines.length - 1) * f.lineHeight + f.size * (CAP[o.family] + DESC[o.family]);
  }

  /** A single line, ellipsized at a grapheme boundary when needed. Returns the bottom edge. */
  line(text: string, x: number, top: number, family: FontFamily, weight: number, size: number, maxWidth: number, fill: string, align: Align = 'left', extra: TextExtra = {}): number {
    const s = Math.max(TEXT_FLOOR, size);
    const font = cssFont(family, weight, s);
    this.text(ellipsize(this.m, text, font, maxWidth), x, top + s * CAP[family], font, fill, align, extra);
    return top + s * (CAP[family] + DESC[family]);
  }

  /** The largest single line that fits; the bottom edge is the baseline. Bebas by default. */
  numeral(value: string, x: number, top: number, maxSize: number, maxWidth: number, fill: string | undefined, align: Align = 'left', extra: TextExtra = {}, family: FontFamily = 'brand', weight = 400) {
    const f = fitOneLine(this.m, value, family, weight, Math.max(TEXT_FLOOR, maxSize), maxWidth, TEXT_FLOOR);
    this.text(value, x, top + f.size * CAP[family], f.font, fill, align, extra);
    return { bottom: top + f.size * CAP[family], width: f.width, size: f.size };
  }

  build(): Drawing {
    return { width: this.P.width, height: this.P.height, background: this.th.bg, texture: { grain: this.th.grain, vignette: this.th.vignette, glow: this.th.glow }, ops: this.ops };
  }
}

/** Height of one line of text in a face, from cap top to descender. */
const lineH = (family: FontFamily, px: number) => Math.max(TEXT_FLOOR, px) * (CAP[family] + DESC[family]);

// ───────────────────────────── the frame ─────────────────────────────

/**
 * Episode slate on top, caption and scrubber at the bottom. Sets the content area on the builder.
 */
function frame(b: Builder, s: SceneModel) {
  const { box } = b;
  const th = b.th;
  const t = b.t;

  // Slate: a tab with season and episode, the episode title in italics, the wordmark on the right.
  const size = Math.max(40, b.S(48));
  const cap = size * CAP.brand;
  const padX = Math.round(size * 0.34);
  const padY = Math.round(size * 0.24);
  const tabH = Math.round(cap + padY * 2);
  const label = `S${String(s.year % 100).padStart(2, '0')} · E${String(s.episode).padStart(2, '0')}`;
  const font = cssFont('brand', 400, size);
  const tabW = b.m(label, font) + padX * 2;
  const baseline = box.y + padY + cap;
  b.push({ op: 'rect', x: box.x, y: box.y, w: tabW, h: tabH, radius: 6, fill: th.cut });
  b.text(label, box.x + padX, baseline, font, onColor(th.cut));
  const wmW = b.m('WRAPFLIX', font);
  b.text('WRAPFLIX', box.x + box.w, baseline, font, th.id === 'redcarpet' ? th.ink : th.lead, 'right');
  const titleSize = Math.max(36, b.S(46));
  const tx = box.x + tabW + b.S(22);
  b.line(s.chapter, tx, baseline - titleSize * CAP.italic, 'italic', 600, titleSize, box.x + box.w - wmW - b.S(28) - tx, th.ink);
  b.top = box.y + tabH + b.S(60);

  // Scrubber: the season as a track with episode notches, filled up to this episode.
  const bottom = box.y + box.h;
  const labTop = bottom - lineH('mono', 36);
  const trackH = Math.max(6, b.S(8));
  const trackY = labTop - b.S(26) - trackH;
  const n = Math.max(1, s.episodes);
  const from = (s.episode - 1) / n;
  const frac = from + (1 / n) * stage(t, 0, 0.85);
  b.push({ op: 'rect', x: box.x, y: trackY, w: box.w, h: trackH, radius: trackH / 2, fill: b.dim });
  b.push({ op: 'rect', x: box.x, y: trackY, w: Math.max(trackH, box.w * frac), h: trackH, radius: trackH / 2, fill: th.lead });
  for (let i = 1; i < n; i++) b.push({ op: 'rect', x: box.x + (box.w * i) / n - 3, y: trackY - 1, w: 6, h: trackH + 2, fill: th.bg });
  b.push({ op: 'circle', cx: box.x + box.w * frac, cy: trackY + trackH / 2, r: Math.max(10, b.S(14)), fill: th.lead });
  const mono = cssFont('mono', 700, 36);
  b.text(`EPISODE ${s.episode} OF ${n}`, box.x, labTop + 36 * CAP.mono, mono, th.inkSoft);
  b.text(`SEASON ${s.year}${s.partial ? ' · ON AIR' : ''}`, box.x + box.w, labTop + 36 * CAP.mono, mono, th.inkSoft, 'right');

  if (s.family === 'poster' || s.family === 'top') {
    b.bottom = trackY - b.S(56);
    return;
  }

  // Closed caption: the episode's sound effect, where subtitles sit.
  const capSize = Math.max(36, b.S(40));
  const capFont = cssFont('text', 700, capSize);
  const cpx = b.S(22);
  const cpy = Math.max(10, b.S(14));
  const text = ellipsize(b.m, s.sfx, capFont, box.w - cpx * 2);
  const cw = b.m(text, capFont) + cpx * 2;
  const ch = capSize * (CAP.text + DESC.text) + cpy * 2;
  const cy = trackY - b.S(40) - ch;
  const a = stage(t, 0.45, 0.65);
  b.push({ op: 'rect', x: box.x + (box.w - cw) / 2, y: cy, w: cw, h: ch, radius: 4, fill: th.dark ? 'rgba(0,0,0,0.78)' : '#141414', alpha: a });
  b.text(text, box.x + box.w / 2, cy + cpy + capSize * CAP.text, capFont, COLORS.white, 'center', { alpha: a });
  b.bottom = cy - b.S(44);
}

// ───────────────────────────── shared pieces ─────────────────────────────

function cover(b: Builder, x: number, y: number, w: number, h: number, title: string | null, extra: OpBase = {}, radius?: number) {
  const r = radius ?? Math.max(8, Math.min(22, w / 12));
  b.push({ op: 'cover', x, y, w, h, title: b.hide ? null : title, fill: b.th.cover, radius: r, ...extra });
  // A hairline edge, so a plain cover (no artwork, or titles hidden) still reads as a cover on a dark card.
  b.push({ op: 'rect', x: x + 1, y: y + 1, w: w - 2, h: h - 2, radius: r, stroke: b.dim, lineWidth: 2, ...extra });
}

/** A rotated cut-paper rectangle. */
function cut(b: Builder, x: number, y: number, w: number, h: number, angle: number, fill: string, extra: OpBase = {}) {
  b.push({ op: 'sticker', x, y, w, h, fill, angle, radius: 3, offset: 0, ...extra });
}

/** A big numeral with an italic label beside it, vertically centred. Returns the bottom edge. */
function numeralWithLabel(b: Builder, value: string, label: string, top: number, fill: string, maxSize: number, extra: TextExtra = {}): number {
  const { box } = b;
  const f = fitOneLine(b.m, value, 'brand', 400, Math.max(TEXT_FLOOR, maxSize), box.w * 0.56, TEXT_FLOOR);
  const capH = f.size * CAP.brand;
  b.text(value, box.x - 2, top + capH, f.font, fill, 'left', extra);
  const lx = box.x + f.width + b.S(30);
  const lab = fitText(b.m, label, { family: 'italic', weight: 600, maxSize: Math.max(TEXT_FLOOR, b.S(72)), minSize: 40, maxWidth: box.x + box.w - lx, maxLines: 3, lineHeight: 1.02 });
  const labH = (lab.lines.length - 1) * lab.lineHeight + lab.size * CAP.italic;
  const ly = top + Math.max(0, (capH - labH) / 2);
  lab.lines.forEach((l, i) => b.text(l, lx, ly + i * lab.lineHeight + lab.size * CAP.italic, lab.font, b.th.ink, 'left', { alpha: extra.alpha }));
  return top + Math.max(capH, labH + lab.size * DESC.italic);
}

/** Dots between a listing's name and its number. */
function leader(b: Builder, x1: number, x2: number, y: number, color: string, alpha = 1) {
  if (x2 - x1 < 30) return;
  b.push({ op: 'line', x1, y1: y, x2, y2: y, stroke: color, width: Math.max(4, b.S(6)), dash: [0.01, Math.max(12, b.S(16))], alpha });
}

// ───────────────────────────── episodes ─────────────────────────────

/** E01 Pilot: Season 2026, starring you, with the year's activity as a replay curve. */
function opener(b: Builder, s: SceneOf<'opener'>) {
  const c = copyFor(s, b.hide);
  const { box, id } = b.P;
  const th = b.th;
  const t = b.t;
  const inA = stage(t, 0, 0.35);
  const yearIn = stage(t, 0.05, 0.5);
  const tapeIn = pop(stage(t, 0.25, 0.75));
  const textIn = stage(t, 0.4, 0.85);
  const curveIn = stage(t, 0.5, 1);

  const seasonSize = b.S(150);
  const starSize = b.S(92);
  const head = fitText(b.m, c.headline, { family: 'text', weight: 800, maxSize: b.S(56), minSize: 40, maxWidth: box.w, maxLines: 2, lineHeight: 1.06 });
  const headH = (head.lines.length - 1) * head.lineHeight + head.size * (CAP.text + DESC.text);
  const subSize = Math.max(36, b.S(38));
  const curveFull = b.S(40) + b.S(130) + b.S(16) + 36 * CAP.brand;
  const fixed = (curve: boolean) =>
    seasonSize * CAP.italic + b.S(14) + b.S(56) + lineH('italic', starSize) + b.S(20) + headH + b.S(18) + lineH('text', subSize) + (curve ? curveFull : 0);
  const yearText = String(s.year);
  const widthFit = fitOneLine(b.m, yearText, 'brand', 400, id === 'story' ? 640 : 520, box.w).size;
  let showCurve = s.months.some((v) => v > 0);
  let size = Math.min(widthFit, (b.bottom - b.top - fixed(showCurve)) / CAP.brand);
  if (showCurve && size < b.S(260)) {
    showCurve = false;
    size = Math.min(widthFit, (b.bottom - b.top - fixed(false)) / CAP.brand);
  }
  size = Math.max(TEXT_FLOOR * 2, size);

  let y = b.top + b.S(24);

  // "Season" on a strip of red tape, slapped over the top of the year.
  const seasonTop = y;
  const seasonFont = cssFont('italic', 700, seasonSize);
  const seasonW = b.m('Season', seasonFont);
  y += seasonSize * CAP.italic + b.S(14);
  const yearBase = y + size * CAP.brand;
  b.text(yearText, box.x - b.S(6), yearBase, cssFont('brand', 400, size), th.ink, 'left', { alpha: yearIn, dy: (1 - yearIn) * 50 });
  const tapePad = b.S(26);
  cut(b, box.x - b.S(10), seasonTop - tapePad * 0.8, seasonW + tapePad * 2, seasonSize * CAP.italic + tapePad * 1.9, -0.045 * tapeIn, th.cut, { alpha: clamp01(tapeIn * 1.4) });
  b.text('Season', box.x - b.S(10) + tapePad, seasonTop + seasonSize * CAP.italic, seasonFont, onColor(th.cut), 'left', { alpha: clamp01(tapeIn * 1.4), angle: -0.045 * tapeIn });
  y = yearBase + b.S(56);

  // Starring you.
  const starBase = y + starSize * CAP.italic;
  const starring = cssFont('text', 800, 36);
  b.text('STARRING', box.x, starBase, starring, th.inkSoft, 'left', { alpha: textIn });
  b.text('You', box.x + b.m('STARRING', starring) + b.S(18), starBase, cssFont('italic', 700, starSize), th.lead, 'left', { alpha: textIn });
  y = starBase + starSize * DESC.italic + b.S(20);
  head.lines.forEach((l, i) => b.text(l, box.x, y + i * head.lineHeight + head.size * CAP.text, head.font, th.ink, 'left', { alpha: textIn }));
  y += headH + b.S(18);
  y = b.line(c.sub, box.x, y, 'text', 600, subSize, box.w, th.inkSoft, 'left', { alpha: textIn });

  if (!showCurve) return;
  // The year as a replay curve, month by month, up to the last recorded month. It grows into any spare height.
  const base = b.bottom - 36 * CAP.brand - b.S(16);
  const ch = Math.max(b.S(130), Math.min(b.S(340), base - y - b.S(80)));
  const colW = box.w / 12;
  const lastMonth = s.partial ? civilParts(s.lastDate).m - 1 : 11;
  const max = Math.max(1, ...s.months);
  const pts: number[] = [box.x, base];
  for (let i = 0; i <= lastMonth; i++) pts.push(box.x + colW * (i + 0.5), base - ch * (s.months[i]! / max) * curveIn);
  const endX = box.x + colW * (lastMonth + 1);
  pts.push(endX, base);
  b.push({ op: 'path', points: pts, closed: true, smooth: true, fill: th.lead, alpha: clamp01(curveIn * 2) });
  b.push({ op: 'line', x1: box.x, y1: base, x2: endX, y2: base, stroke: th.lead, width: 4, cap: 'butt' });
  if (endX < box.x + box.w - 4) b.push({ op: 'line', x1: endX, y1: base, x2: box.x + box.w, y2: base, stroke: th.inkSoft, width: 4, dash: [0.01, 14] });
  b.push({ op: 'circle', cx: endX, cy: base, r: b.S(12), fill: th.ink, alpha: curveIn });
  for (let i = 0; i < 12; i++) b.text(INITIALS[i]!, box.x + colW * (i + 0.5), base + b.S(16) + 36 * CAP.brand, cssFont('brand', 400, 36), i <= lastMonth ? th.inkSoft : b.dim, 'center', { alpha: inA });
}

/** E02 Showing up: the year as a barcode, one bar per day, lit when something was on. */
function calendar(b: Builder, s: SceneOf<'calendar'>) {
  const c = copyFor(s, b.hide);
  const { box } = b.P;
  const th = b.th;
  const num = stage(b.t, 0, 0.4);
  const bars = stage(b.t, 0.15, 1);
  let y = b.top;
  y = numeralWithLabel(b, fmt(s.activeDays), plural(s.activeDays, 'day you pressed play', 'days you pressed play'), y, th.ink, b.S(300), { alpha: num, dy: (1 - num) * 30 }) + b.S(26);
  y = b.line(c.sub, box.x, y, 'text', 600, Math.max(36, b.S(40)), box.w, th.inkSoft, 'left', { alpha: num }) + b.S(40);

  const rowH = (b.bottom - y) / 12;
  const labelW = b.S(86);
  const colW = (box.w - labelW) / 31;
  const barW = Math.max(4, colW * 0.5);
  const barH = Math.max(8, rowH * 0.66);
  const active = new Set<string>(s.activeDates);
  const total = active.size;
  const labelFont = cssFont('brand', 400, 36);
  let shown = 0;
  for (let mi = 0; mi < 12; mi++) {
    const ry = y + mi * rowH;
    b.text(MONTHS_SHORT[mi]!.toUpperCase(), box.x, ry + rowH / 2 + (36 * CAP.brand) / 2, labelFont, th.inkSoft);
    const days = new Date(Date.UTC(s.year, mi + 1, 0)).getUTCDate();
    for (let d = 1; d <= days; d++) {
      const x = box.x + labelW + (d - 1) * colW + (colW - barW) / 2;
      const date = `${s.year}-${String(mi + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (active.has(date)) {
        const a = clamp01(bars * (total + 8) - shown);
        shown++;
        const h = barH * (0.35 + 0.65 * ease(a));
        b.push({ op: 'rect', x, y: ry + (rowH - h) / 2, w: barW, h, radius: barW / 2, fill: th.lead, alpha: clamp01(a * 2) });
      } else {
        const h = barH * 0.42;
        b.push({ op: 'rect', x, y: ry + (rowH - h) / 2, w: barW, h, radius: barW / 2, fill: b.dim });
      }
    }
  }
}

/** E03 No days off: the streak with a drop-shadow numeral and a strip of date tiles. */
function streak(b: Builder, s: SceneOf<'streak'>) {
  const { box, id } = b.P;
  const th = b.th;
  const textIn = stage(b.t, 0, 0.3);
  const num = stage(b.t, 0.1, 0.5);
  const tiles = stage(b.t, 0.3, 1);
  let y = b.top;
  y = b.block('You didn’t skip a day for', box.x, y, { family: 'italic', weight: 600, maxSize: b.S(66), maxWidth: box.w, maxLines: 2, fill: th.ink, extra: { alpha: textIn } }) + b.S(18);

  const perRow = 7;
  const maxRows = id === 'square' ? 1 : 2;
  const shownN = Math.min(s.length, perRow * maxRows);
  const rows = Math.ceil(shownN / perRow);
  const gap = b.S(14);
  const tile = (box.w - gap * (perRow - 1)) / perRow;
  const tileH = Math.min(tile, b.S(130));
  const tilesH = rows * tileH + (rows - 1) * gap;
  const below = b.S(16) + lineH('text', b.S(64)) + b.S(40) + tilesH + b.S(34) + lineH('text', b.S(40));
  const value = fmt(s.length);
  const f = fitOneLine(b.m, value, 'brand', 400, Math.max(TEXT_FLOOR * 2, Math.min(b.S(560), (b.bottom - y - below) / CAP.brand)), box.w - 24);
  const base = y + f.size * CAP.brand;
  const off = Math.max(6, Math.round(f.size * 0.03));
  b.text(value, box.x + off, base + off, f.font, th.lead, 'left', { alpha: num, dy: (1 - num) * 40 });
  b.text(value, box.x, base, f.font, th.ink, 'left', { alpha: num, dy: (1 - num) * 40 });
  y = base + b.S(16);
  y = b.line(`${plural(s.length, 'day', 'days')} in a row.`, box.x, y, 'text', 800, b.S(64), box.w, th.ink, 'left', { alpha: num }) + b.S(40);

  const overflow = s.length > shownN;
  const monthFont = cssFont('brand', 400, 36);
  const daySize = Math.max(TEXT_FLOOR, Math.min(tileH * 0.56, b.S(78)));
  const dayFont = cssFont('brand', 400, daySize);
  const pad = Math.max(10, b.S(14));
  for (let i = 0; i < shownN; i++) {
    const x = box.x + (i % perRow) * (tile + gap);
    const ty = y + Math.floor(i / perRow) * (tileH + gap);
    const a = pop(clamp01(tiles * (shownN + 3) - i));
    const extra = { alpha: clamp01(a * 1.3), dy: (1 - a) * 24 };
    if (overflow && i === shownN - 1) {
      b.push({ op: 'rect', x: x + 2, y: ty + 2, w: tile - 4, h: tileH - 4, radius: b.S(14), stroke: th.ink, lineWidth: 4, ...extra });
      b.text(`+${s.length - (shownN - 1)}`, x + tile / 2, ty + tileH / 2 + (daySize * CAP.brand) / 2, dayFont, th.ink, 'center', extra);
      continue;
    }
    const { m, d } = civilParts(s.runDates[i]!);
    b.push({ op: 'rect', x, y: ty, w: tile, h: tileH, radius: b.S(14), fill: th.tile, ...extra });
    b.text(MONTHS_SHORT[m - 1]!.toUpperCase(), x + pad, ty + pad + 36 * CAP.brand, monthFont, th.tileSoft, 'left', extra);
    b.text(String(d), x + tile - pad, ty + tileH - pad, dayFont, th.tileInk, 'right', extra);
  }
  y += tilesH + b.S(34);
  const note = s.tiedRuns > 0 ? `first of ${s.tiedRuns + 1} equal runs` : `your longest run of ${s.year}${s.partial ? ' so far' : ''}`;
  b.line(`${formatRange(s.run.start, s.run.end)} · ${note}`, box.x, y, 'text', 700, Math.max(36, b.S(40)), box.w, th.inkSoft, 'left', { alpha: tiles });
}

/** E04 Peak season: the peak month in lights, and a signal meter for the year. */
function months(b: Builder, s: SceneOf<'months'>) {
  const { box } = b.P;
  const th = b.th;
  const textIn = stage(b.t, 0, 0.4);
  const grow = stage(b.t, 0.15, 1);
  let y = b.top;
  y = b.line(s.leaders.length === 1 ? 'Your peak month was' : 'Your peak months were', box.x, y, 'italic', 600, b.S(66), box.w, th.ink, 'left', { alpha: textIn }) + b.S(14);
  const name =
    s.leaders.length === 1 ? MONTHS[s.leaders[0]!]!.toUpperCase() : `${s.leaders.slice(0, 3).map((i) => MONTHS_SHORT[i]!.toUpperCase()).join(' · ')}${s.leaders.length > 3 ? ' +' : ''}`;
  const n = b.numeral(name, box.x - 2, y, b.S(300), box.w, th.lead, 'left', { alpha: textIn, dy: (1 - textIn) * 30 });
  y = n.bottom + b.S(30);
  const top = s.months[s.leaders[0]!]!;
  const detail = s.leaders.length === 1 ? `${fmt(top)} of your ${count(s.entries, s.unit.one, s.unit.many)}` : `${count(top, s.unit.one, s.unit.many)} each`;
  y = b.line(detail, box.x, y, 'text', 600, b.S(44), box.w, th.inkSoft, 'left', { alpha: textIn }) + b.S(50);

  const gap = b.S(14);
  const colW = (box.w - gap * 11) / 12;
  const labelH = 36 * CAP.brand + b.S(18);
  const segH = Math.max(6, b.S(12));
  const segGap = Math.max(4, b.S(7));
  const segs = Math.max(4, Math.floor((b.bottom - y - labelH + segGap) / (segH + segGap)));
  const baseY = y + segs * (segH + segGap) - segGap;
  const max = Math.max(1, ...s.months);
  s.months.forEach((v, i) => {
    const x = box.x + i * (colW + gap);
    const lit = v > 0 ? Math.max(1, Math.round((v / max) * segs)) : 0;
    const lead = s.leaders.includes(i);
    const g = stage(grow, i * 0.03, 0.5 + i * 0.03);
    for (let r = 0; r < segs; r++) {
      const sy = baseY - (r + 1) * segH - r * segGap;
      const on = r < lit && r < g * lit + 0.001;
      b.push({ op: 'rect', x, y: sy, w: colW, h: segH, radius: segH / 2, fill: on ? (lead ? th.lead : th.inkSoft) : b.dim });
    }
    b.text(INITIALS[i]!, x + colW / 2, baseY + b.S(18) + 36 * CAP.brand, cssFont('brand', 400, 36), lead ? th.ink : th.inkSoft, 'center');
  });
}

/** E05 Appointment viewing: a TV-guide listing for the week, the go-to day marked as the pick. */
function weekday(b: Builder, s: SceneOf<'weekday'>) {
  const c = copyFor(s, b.hide);
  const { box } = b.P;
  const th = b.th;
  const textIn = stage(b.t, 0, 0.35);
  let y = b.top;
  b.push({ op: 'rect', x: box.x, y, w: box.w, h: b.S(10), fill: th.ink, alpha: textIn });
  y += b.S(10) + b.S(20);
  const mh = b.S(110);
  b.text('THIS WEEK', box.x, y + mh * CAP.brand, cssFont('brand', 400, mh), th.ink, 'left', { alpha: textIn });
  b.text('YOUR VIEWING GUIDE', box.x + box.w, y + mh * CAP.brand, cssFont('text', 800, 36), th.inkSoft, 'right', { alpha: textIn });
  y += mh * CAP.brand + b.S(20);
  b.push({ op: 'rect', x: box.x, y, w: box.w, h: Math.max(2, b.S(3)), fill: th.ink, alpha: textIn });
  y += b.S(3) + b.S(30);
  y = b.block(c.headline, box.x, y, { family: 'italic', weight: 600, maxSize: b.S(58), maxWidth: box.w, maxLines: 2, fill: th.ink, extra: { alpha: textIn } }) + b.S(26);

  const subSize = Math.max(36, b.S(44));
  const subTop = b.bottom - lineH('text', subSize);
  const rowH = (subTop - b.S(24) - y) / 7;
  const size = Math.max(TEXT_FLOOR, Math.min(rowH * 0.6, b.S(84)));
  const font = cssFont('brand', 400, size);
  const tagFont = cssFont('text', 800, 36);
  WEEKDAYS.forEach((d, i) => {
    const ry = y + i * rowH;
    const lead = s.leaders.includes(i);
    const a = stage(b.t, 0.1 + i * 0.06, 0.45 + i * 0.06);
    const base = ry + rowH / 2 + (size * CAP.brand) / 2;
    const ink = lead ? onColor(th.lead) : th.ink;
    const inset = lead ? b.S(14) : 0;
    if (lead) {
      const p = pop(stage(b.t, 0.35 + i * 0.06, 0.8 + i * 0.06));
      cut(b, box.x - b.S(16), ry + rowH * 0.07, box.w + b.S(32), rowH * 0.86, -0.012 * p, th.lead, { alpha: clamp01(p * 1.3) });
    } else if (i < 6 && !s.leaders.includes(i + 1)) {
      b.push({ op: 'rect', x: box.x, y: ry + rowH - 1, w: box.w, h: 2, fill: b.dim, alpha: a });
    }
    const name = d.toUpperCase();
    const value = fmt(s.weekdays[i]!);
    b.text(name, box.x + inset, base, font, ink, 'left', { alpha: a });
    b.text(value, box.x + box.w - inset, base, font, ink, 'right', { alpha: a });
    const x1 = box.x + inset + b.m(name, font) + b.S(28);
    const x2 = box.x + box.w - inset - b.m(value, font) - b.S(28);
    if (lead && x2 - x1 > b.m('TOP PICK', tagFont) + 20) b.text('TOP PICK', (x1 + x2) / 2, ry + rowH / 2 + (36 * CAP.text) / 2, tagFont, ink, 'center', { alpha: a });
    else if (!lead) leader(b, x1, x2, base - size * 0.1, th.inkSoft, a);
  });
  b.line(c.sub, box.x, subTop, 'text', 700, subSize, box.w, th.inkSoft, 'left', { alpha: stage(b.t, 0.5, 1) });
}

/** E06 The marathon: the biggest day, and its titles as continue-watching rows, all finished. */
function day(b: Builder, s: SceneOf<'day'>) {
  const c = copyFor(s, b.hide);
  const { box, id } = b.P;
  const th = b.th;
  const num = stage(b.t, 0, 0.4);
  const list = stage(b.t, 0.3, 1);
  let y = b.top;
  y = b.line('Your biggest day', box.x, y, 'italic', 600, b.S(62), box.w, th.ink, 'left', { alpha: num }) + b.S(10);
  const { m, d } = civilParts(s.date);
  const n = b.numeral(`${MONTHS_SHORT[m - 1]!.toUpperCase()} ${d}`, box.x - 4, y, b.S(330), box.w, th.ink, 'left', { alpha: num, dy: (1 - num) * 40 });
  y = b.line(`${count(s.count, s.unit.one, s.unit.many)} in one day.`, box.x, n.bottom + b.S(26), 'text', 800, b.S(58), box.w, th.ink, 'left', { alpha: num }) + b.S(40);

  const subSize = Math.max(36, b.S(42));
  const limit = s.tiedWith > 0 ? b.bottom - lineH('text', subSize) - b.S(24) : b.bottom;
  const rowH = id === 'story' ? 150 : b.S(132);
  const gap = b.S(16);
  const fits = Math.max(1, Math.floor((limit - y + gap) / (rowH + gap)));
  const pad = b.S(16);
  const row = (i: number, label: string, title: string | null, muted = false) => {
    const a = stage(list, i * 0.15, 0.55 + i * 0.15);
    const extra = { alpha: a, dx: (1 - a) * 80 };
    const top = y + i * (rowH + gap);
    b.push({ op: 'rect', x: box.x, y: top, w: box.w, h: rowH, radius: b.S(18), fill: th.tile, ...extra });
    const h9 = rowH - pad * 2;
    const w9 = (h9 * 16) / 9;
    cover(b, box.x + pad, top + pad, w9, h9, title, extra, b.S(8));
    // Watched: a full progress bar along the thumbnail's bottom edge.
    const barH = Math.max(6, b.S(8));
    b.push({ op: 'rect', x: box.x + pad, y: top + pad + h9 - barH, w: w9, h: barH, fill: COLORS.red, ...extra });
    const tx = box.x + pad + w9 + b.S(28);
    const size = id === 'story' ? 46 : Math.max(36, b.S(44));
    b.line(label, tx, top + (rowH - size * CAP.text) / 2, 'text', 800, size, box.x + box.w - pad - tx, muted ? th.tileSoft : th.tileInk, 'left', extra);
  };
  if (b.hide) {
    row(0, count(s.titles.length, 'different title that day', 'different titles that day'), null, true);
  } else {
    const max = Math.min(id === 'story' ? 4 : 3, fits);
    const more = s.titles.length > max;
    const shown = s.titles.slice(0, more ? Math.max(1, max - 1) : max);
    shown.forEach((title, i) => row(i, title, title));
    if (more) row(shown.length, `+ ${count(s.titles.length - shown.length, 'other title', 'other titles')}`, null, true);
  }
  if (s.tiedWith > 0) b.line(c.sub, box.x, b.bottom - lineH('text', subSize), 'text', 600, subSize, box.w, th.inkSoft);
}

/** E07 On repeat: key art in a cut-paper frame, a replay badge and a tally of the days. */
function titleCard(b: Builder, s: SceneOf<'title'>) {
  const c = copyFor(s, b.hide);
  const { box, width, id } = b.P;
  const th = b.th;
  const slide = stage(b.t, 0, 0.6);
  const textIn = stage(b.t, 0.35, 1);
  const cx = width / 2;
  const name = b.hide ? c.headline : s.title;

  const nameFit = fitText(b.m, name, { family: 'serif', weight: 700, maxSize: b.S(80), minSize: 40, maxWidth: box.w, maxLines: 2, lineHeight: 1.04 });
  const nameH = (nameFit.lines.length - 1) * nameFit.lineHeight + nameFit.size * (CAP.serif + DESC.serif);
  const groupW = b.S(62);
  const groupGap = b.S(30);
  const tallyH = b.S(66);
  const perRow = Math.max(1, Math.floor((box.w + groupGap) / (groupW + groupGap)));
  const maxGroups = perRow * (id === 'story' ? 2 : 1);
  const needed = Math.ceil(s.days / 5);
  const groups = Math.min(needed, maxGroups);
  const tallyRows = Math.ceil(groups / perRow);
  const tallyBlock = tallyRows * tallyH + (tallyRows - 1) * b.S(22);
  const daysSize = b.S(48);
  const textH = nameH + b.S(30) + tallyBlock + b.S(30) + lineH('text', daysSize) + (s.tiedWith > 0 ? b.S(14) + lineH('text', b.S(40)) : 0);
  const gap = b.S(70);
  const size = Math.max(220, Math.min(b.S(560), (b.bottom - b.top - textH - gap) / 1.1));
  let y = b.top + Math.max(0, (b.bottom - b.top - (size * 1.1 + gap + textH)) / 2) + size * 0.05;
  const x = cx - size / 2;

  const plate = pop(stage(b.t, 0.15, 0.8));
  cut(b, x - size * 0.06, y - size * 0.05, size * 1.12, size * 1.1, -0.06 * plate, th.cut, { alpha: clamp01(plate * 1.3) });
  cover(b, x, y, size, size, s.title, { alpha: slide, dy: (1 - slide) * 100 });
  // Replay badge: a circular arrow on a disc.
  const badge = pop(stage(b.t, 0.45, 1));
  const br = b.S(84) * badge;
  const bx = x + size - b.S(20);
  const by = y + b.S(20);
  if (br > 1) {
    b.push({ op: 'circle', cx: bx, cy: by, r: br, fill: th.accent });
    const ir = br * 0.5;
    const lw = Math.max(4, br * 0.13);
    b.push({ op: 'arc', cx: bx, cy: by, r: ir, start: 0.35, end: Math.PI * 2 - 0.15, stroke: th.bg, lineWidth: lw, cap: 'round' });
    const ax = bx + Math.sin(0.35) * ir;
    const ay = by - Math.cos(0.35) * ir;
    b.push({ op: 'path', points: [ax - lw * 1.6, ay - lw * 1.4, ax + lw * 1.1, ay - lw * 0.1, ax - lw * 1.1, ay + lw * 1.5], closed: true, fill: th.bg });
  }
  y += size * 1.05 + gap;

  nameFit.lines.forEach((l, i) => b.text(l, cx, y + i * nameFit.lineHeight + nameFit.size * CAP.serif, nameFit.font, th.ink, 'center', { alpha: textIn }));
  y += nameH + b.S(30);

  // Tally marks, five to a gate.
  const rowW = Math.min(groups, perRow) * (groupW + groupGap) - groupGap;
  const lw = Math.max(4, b.S(7));
  const plusSize = Math.max(TEXT_FLOOR, b.S(56));
  for (let gi = 0; gi < groups; gi++) {
    const gx = cx - rowW / 2 + (gi % perRow) * (groupW + groupGap);
    const gy = y + Math.floor(gi / perRow) * (tallyH + b.S(22));
    const a = clamp01(textIn * (groups + 2) - gi);
    if (needed > maxGroups && gi === groups - 1) {
      b.text(`+${s.days - gi * 5}`, gx + groupW / 2, gy + tallyH * 0.5 + (plusSize * CAP.brand) / 2, cssFont('brand', 400, plusSize), th.lead, 'center', { alpha: a });
      continue;
    }
    const marks = Math.min(5, s.days - gi * 5);
    for (let k = 0; k < Math.min(4, marks); k++) {
      const lx = gx + (groupW / 4.4) * (k + 0.6);
      b.push({ op: 'line', x1: lx, y1: gy, x2: lx, y2: gy + tallyH, stroke: th.lead, width: lw, alpha: a });
    }
    if (marks === 5) b.push({ op: 'line', x1: gx - lw, y1: gy + tallyH * 0.82, x2: gx + groupW + lw, y2: gy + tallyH * 0.18, stroke: th.lead, width: lw, alpha: a });
  }
  y += tallyBlock + b.S(30);
  const after = b.line(`Logged on ${count(s.days, 'day', 'days')}`, cx, y, 'text', 800, daysSize, box.w, th.lead, 'center', { alpha: textIn });
  if (s.tiedWith > 0) b.line(`Tied with ${count(s.tiedWith, 'other title', 'other titles')}`, cx, after + b.S(14), 'text', 600, b.S(40), box.w, th.inkSoft, 'center', { alpha: textIn });
}

/** E08 Season pass: episodes counted out as chips, and the series' title card. */
function series(b: Builder, s: SceneOf<'series'>) {
  const { box, id } = b.P;
  const th = b.th;
  const num = stage(b.t, 0, 0.45);
  const chips = stage(b.t, 0.2, 0.8);
  const slide = stage(b.t, 0.4, 1);
  let y = b.top;
  y = numeralWithLabel(b, fmt(s.episodes), plural(s.episodes, 'episode of one series', 'episodes of one series'), y, th.lead, b.S(300), { alpha: num, dy: (1 - num) * 30 }) + b.S(36);

  const perRow = 7;
  const maxRows = id === 'square' ? 1 : 2;
  const shownN = Math.min(s.episodes, perRow * maxRows);
  const rows = Math.ceil(shownN / perRow);
  const gap = b.S(12);
  const chipW = (box.w - gap * (perRow - 1)) / perRow;
  const chipH = b.S(84);
  const chipSize = Math.max(TEXT_FLOOR, b.S(46));
  const chipFont = cssFont('brand', 400, chipSize);
  for (let i = 0; i < shownN; i++) {
    const x = box.x + (i % perRow) * (chipW + gap);
    const cy = y + Math.floor(i / perRow) * (chipH + gap);
    const a = pop(clamp01(chips * (shownN + 3) - i));
    const extra = { alpha: clamp01(a * 1.3), dy: (1 - a) * 20 };
    const label = s.episodes > shownN && i === shownN - 1 ? `+${s.episodes - (shownN - 1)}` : `E${i + 1}`;
    b.push({ op: 'rect', x: x + 1.5, y: cy + 1.5, w: chipW - 3, h: chipH - 3, radius: b.S(12), stroke: th.ink, lineWidth: 3, ...extra });
    b.text(label, x + chipW / 2, cy + chipH / 2 + (chipSize * CAP.brand) / 2, chipFont, th.ink, 'center', extra);
  }
  y += rows * chipH + (rows - 1) * gap + b.S(40);

  const daysSize = Math.max(36, b.S(44));
  const bannerH = Math.max(b.S(200), Math.min(b.S(420), b.bottom - y - b.S(22) - lineH('text', daysSize)));
  const name = b.hide ? 'One recognized series' : s.series;
  const move = { alpha: slide, dy: (1 - slide) * 60 };
  cover(b, box.x, y, box.w, bannerH, s.series, move, b.S(18));
  // A stepped shade, like stacked lighting gels, so the name reads on any key art.
  b.push({ op: 'rect', x: box.x, y: y + bannerH * 0.38, w: box.w, h: bannerH * 0.62, radius: b.S(18), fill: 'rgba(0,0,0,0.28)', ...move });
  b.push({ op: 'rect', x: box.x, y: y + bannerH * 0.6, w: box.w, h: bannerH * 0.4, radius: b.S(18), fill: 'rgba(0,0,0,0.42)', ...move });
  const pad = b.S(30);
  const nf = fitText(b.m, name, { family: 'serif', weight: 800, maxSize: Math.max(TEXT_FLOOR, b.S(72)), minSize: 40, maxWidth: box.w - pad * 2, maxLines: 2, lineHeight: 1.02 });
  const nh = (nf.lines.length - 1) * nf.lineHeight + nf.size * CAP.serif;
  nf.lines.forEach((l, i) => b.text(l, box.x + pad, y + bannerH - pad - nh + i * nf.lineHeight + nf.size * CAP.serif, nf.font, COLORS.white, 'left', move));
  y += bannerH + b.S(22);
  b.line(`Across ${count(s.days, 'day', 'days')}`, box.x, y, 'text', 600, daysSize, box.w, th.inkSoft, 'left', { alpha: slide });
}

/** E09 The ensemble: returning titles as end credits, cast by how often they came back. */
function ranking(b: Builder, s: SceneOf<'ranking'>) {
  const c = copyFor(s, b.hide);
  const { box, width } = b.P;
  const th = b.th;
  const cx = width / 2;
  const textIn = stage(b.t, 0, 0.35);
  let y = b.top;
  y = b.line('Starring', cx, y, 'italic', 600, b.S(130), box.w, th.ink, 'center', { alpha: textIn }) + b.S(10);
  y = b.block(c.headline, cx, y, { family: 'text', weight: 600, maxSize: Math.max(36, b.S(40)), maxWidth: box.w, maxLines: 2, fill: th.inkSoft, align: 'center', extra: { alpha: textIn } }) + b.S(52);

  const gutter = box.x + box.w * 0.38;
  const tx = gutter + b.S(26);
  const tw = box.x + box.w - tx;
  const noteSize = Math.max(36, b.S(46));
  const noteH = b.S(24) + lineH('italic', noteSize);
  const roleFont = cssFont('text', 800, 36);
  const daysFont = cssFont('text', 600, 36);
  // The credits roll on: everyone who came back counts, not only the top rows.
  const cast = Math.max(s.rows.length + s.tiedBeyond, s.returning);
  let shown = 0;
  for (const r of s.rows) {
    const title = b.hide ? 'Title hidden' : r.title;
    const f = fitText(b.m, title, { family: 'serif', weight: 700, maxSize: Math.max(TEXT_FLOOR, b.S(58)), minSize: 40, maxWidth: tw, maxLines: 2, lineHeight: 1.04 });
    const fh = (f.lines.length - 1) * f.lineHeight + f.size * (CAP.serif + DESC.serif);
    const rowH = fh + b.S(8) + lineH('text', 36);
    const remaining = cast - shown - 1;
    if (y + rowH > b.bottom - (remaining > 0 ? noteH : 0)) break;
    const a = stage(b.t, 0.15 + shown * 0.12, 0.55 + shown * 0.12);
    const extra = { alpha: a, dy: (1 - a) * 50 };
    const first = y + f.size * CAP.serif;
    b.text(ROLES[Math.min(r.rank, ROLES.length) - 1]!.toUpperCase(), gutter - b.S(26), first, roleFont, r.rank === 1 ? th.lead : th.inkSoft, 'right', extra);
    f.lines.forEach((l, i) => b.text(l, tx, first + i * f.lineHeight, f.font, b.hide ? th.inkSoft : th.ink, 'left', extra));
    b.text(count(r.days, 'day', 'days'), tx, y + fh + b.S(8) + 36 * CAP.text, daysFont, th.inkSoft, 'left', extra);
    y += rowH + b.S(40);
    shown++;
  }
  const hiddenCount = cast - shown;
  if (hiddenCount > 0) {
    b.line(`…and introducing ${count(hiddenCount, 'more title', 'more titles')}`, cx, Math.min(y - b.S(16), b.bottom - lineH('italic', noteSize)), 'italic', 500, noteSize, box.w, th.inkSoft, 'center', {
      alpha: stage(b.t, 0.6, 1),
    });
  }
}

/** E10 Prime time: playback hours, and when sessions started on a 24-hour dial. */
function playback(b: Builder, s: SceneOf<'playback'>) {
  const c = copyFor(s, b.hide);
  const { box, width } = b.P;
  const th = b.th;
  const num = stage(b.t, 0, 0.45);
  const grow = stage(b.t, 0.25, 1);
  let y = b.top;
  const hero = playbackHero(s.seconds);
  y = numeralWithLabel(b, hero.value, `${hero.unit} of recorded playback`, y, th.lead, b.S(300), { alpha: num, dy: (1 - num) * 30 }) + b.S(30);

  const subSize = Math.max(36, b.S(42));
  const limit = c.sub ? b.bottom - lineH('text', subSize) - b.S(26) : b.bottom;
  const lw = b.S(64);
  const labelGap = b.S(46);
  const R = Math.max(80, Math.min(box.w * 0.36, (limit - y - (labelGap + 36) * 2) / 2 - lw / 2));
  const cx = width / 2;
  const cy = y + labelGap + 36 + lw / 2 + R;
  b.push({ op: 'arc', cx, cy, r: R, start: 0, end: Math.PI * 2, stroke: b.dim, lineWidth: lw });
  const max = Math.max(1, ...s.bands.map((x) => x.starts));
  s.bands.forEach((band, i) => {
    const def = BANDS.find((x) => x.id === band.id);
    if (!def || band.starts === 0) return;
    const lead = s.leaders.includes(band.id);
    const a0 = (def.from / 24) * Math.PI * 2 + 0.025;
    const a1 = (def.to / 24) * Math.PI * 2 - 0.025;
    const g = stage(grow, i * 0.08, 0.6 + i * 0.08);
    b.push({ op: 'arc', cx, cy, r: R, start: a0, end: a0 + (a1 - a0) * g, stroke: lead ? th.lead : th.inkSoft, lineWidth: lw, alpha: lead ? 1 : 0.3 + 0.6 * (band.starts / max) });
  });
  const mono = cssFont('mono', 700, 36);
  const lr = R + lw / 2 + labelGap;
  b.text('00', cx, cy - lr, mono, th.inkSoft, 'center');
  b.text('12', cx, cy + lr + 36 * CAP.mono, mono, th.inkSoft, 'center');
  b.text('06', cx + lr - 10, cy + (36 * CAP.mono) / 2, mono, th.inkSoft, 'left');
  b.text('18', cx - lr + 10, cy + (36 * CAP.mono) / 2, mono, th.inkSoft, 'right');
  const leadBand = s.bands.find((x) => s.leaders.includes(x.id));
  if (leadBand) {
    const inner = (R - lw / 2) * 1.6;
    const n = b.numeral(`${leadBand.label.toUpperCase()}${s.leaders.length > 1 ? ' +' : ''}`, cx, cy - b.S(60), b.S(96), inner, th.ink, 'center', { alpha: grow });
    const rangeBase = n.bottom + b.S(24) + 36 * CAP.mono;
    b.text(leadBand.range, cx, rangeBase, mono, th.inkSoft, 'center', { alpha: grow });
    b.text(`${fmt(leadBand.starts)} STARTS`, cx, rangeBase + b.S(14) + 36, mono, th.lead, 'center', { alpha: grow });
  }
  if (c.sub) b.line(c.sub, box.x, b.bottom - lineH('text', subSize), 'text', 600, subSize, box.w, th.inkSoft, 'left', { alpha: grow });
}

/** E12 Top of the charts: the five most-watched shows and movies, big outlined ranks beside the key art. */
function top(b: Builder, s: SceneOf<'top'>) {
  const c = copyFor(s, b.hide);
  const { box, id } = b.P;
  const th = b.th;
  const textIn = stage(b.t, 0, 0.35);
  const sq = id === 'square';

  // "Your top 5", the count in lights.
  let y = b.top;
  const headSize = b.S(sq ? 92 : 116);
  const headFont = cssFont('italic', 700, headSize);
  const headBase = y + headSize * CAP.italic;
  b.text('Your top', box.x, headBase, headFont, th.ink, 'left', { alpha: textIn });
  b.text(String(s.rows.length), box.x + b.m('Your top', headFont) + b.S(22), headBase, cssFont('brand', 400, headSize * 1.3), th.lead, 'left', { alpha: textIn });
  y = headBase + headSize * DESC.italic + b.S(10);
  const sub = s.tiedBeyond > 0 ? `${c.sub} · ${count(s.tiedBeyond, 'more tied', 'more tied')}` : c.sub;
  y = b.line(sub, box.x, y, 'text', 600, Math.max(36, b.S(40)), box.w, th.inkSoft, 'left', { alpha: textIn }) + b.S(sq ? 26 : 44);

  const n = s.rows.length;
  const gap = b.S(sq ? 12 : 22);
  const rowH = Math.max(TEXT_FLOOR * 2.2, Math.min(b.S(250), (b.bottom - y - gap * (n - 1)) / n));
  const rankSize = Math.round((rowH * 0.98) / CAP.brand);
  const rankFont = cssFont('brand', 400, rankSize);
  const rankW = Math.max(...s.rows.map((r) => b.m(String(r.rank), rankFont)));
  const coverW = Math.round((rowH * 2) / 3);
  // The cover tucks over the numeral's right edge, the way a chart row stacks them.
  const coverX = box.x + rankW - Math.round(rankW * 0.16);
  const tx = coverX + coverW + b.S(28);
  const tw = box.x + box.w - tx;
  const outline = Math.max(3, Math.round(rankSize * 0.022));
  const titleMax = Math.max(TEXT_FLOOR, Math.min(b.S(58), rowH * 0.3));
  const detailSize = Math.max(TEXT_FLOOR, Math.min(b.S(40), rowH * 0.2));

  s.rows.forEach((r, i) => {
    const ry = y + i * (rowH + gap);
    const a = stage(b.t, 0.15 + i * 0.1, 0.55 + i * 0.1);
    const extra = { alpha: a, dx: (1 - a) * 60 };
    b.text(String(r.rank), box.x + rankW, ry + rowH, rankFont, undefined, 'right', { ...extra, stroke: r.rank === 1 ? th.lead : th.inkSoft, lineWidth: outline });
    cover(b, coverX, ry, coverW, rowH, r.title, extra, b.S(10));

    const name = b.hide ? (r.kind === 'series' ? 'A series' : 'A title') : r.title;
    const f = fitText(b.m, name, { family: 'serif', weight: 700, maxSize: titleMax, minSize: TEXT_FLOOR, maxWidth: tw, maxLines: rowH > b.S(150) ? 2 : 1, lineHeight: 1.04 });
    const fh = (f.lines.length - 1) * f.lineHeight + f.size * (CAP.serif + DESC.serif);
    const blockH = fh + b.S(10) + lineH('text', detailSize);
    const top0 = ry + Math.max(0, (rowH - blockH) / 2);
    f.lines.forEach((l, li) => b.text(l, tx, top0 + li * f.lineHeight + f.size * CAP.serif, f.font, b.hide ? th.inkSoft : th.ink, 'left', extra));
    b.line(topRowDetail(r), tx, top0 + fh + b.S(10), 'text', 700, detailSize, tw, r.rank === 1 ? th.lead : th.inkSoft, 'left', extra);
  });
}

/** A cinema marquee: a lit board with bulbs chasing along its top and bottom edges. Returns the bottom edge. */
function marquee(b: Builder, text: string, y: number, h: number, a: number): number {
  const { box } = b;
  const th = b.th;
  const bulb = th.id === 'latenight' ? COLORS.white : COLORS.amber;
  b.push({ op: 'rect', x: box.x, y, w: box.w, h, radius: b.S(14), fill: th.lead, alpha: a });
  const r = Math.max(5, b.S(9));
  const inset = Math.max(r * 2.4, b.S(26));
  const n = Math.max(8, Math.floor((box.w - inset * 2) / (r * 4.4)) + 1);
  const step = (box.w - inset * 2) / (n - 1);
  // The bulbs light one after another as the sign comes on, then stay lit.
  for (let i = 0; i < n; i++) {
    const lit = clamp01(a * (n + 6) - i);
    for (const cy of [y + inset, y + h - inset]) b.push({ op: 'circle', cx: box.x + inset + i * step, cy, r, fill: bulb, alpha: a * (0.3 + 0.7 * lit) });
  }
  const room = h - (inset + r) * 2 - b.S(24);
  const f = fitOneLine(b.m, text, 'brand', 400, Math.max(TEXT_FLOOR, room / CAP.brand), box.w - inset * 2, TEXT_FLOOR);
  b.text(text, box.x + box.w / 2, y + h / 2 + (f.size * CAP.brand) / 2, f.font, onColor(th.lead), 'center', { alpha: a });
  return y + h;
}

/** E09 Feature presentation: the most-played movie's one-sheet under a marquee, the next four on the bill. */
function movies(b: Builder, s: SceneOf<'movies'>) {
  const { box, id } = b.P;
  const th = b.th;
  const sq = id === 'square';
  const signIn = stage(b.t, 0, 0.35);
  const heroIn = stage(b.t, 0.15, 0.6);
  const billIn = stage(b.t, 0.45, 1);
  const lead = s.rows[0]!;
  const rest = s.rows.slice(1, 5);
  const label = (text: string, top: number, alpha: number) => {
    const font = cssFont('mono', 700, 36);
    b.text(text, box.x, top + 36 * CAP.mono, font, th.ink, 'left', { alpha });
    leader(b, box.x + b.m(text, font) + b.S(22), box.x + box.w, top + 36 * CAP.mono * 0.5, th.ink, alpha * 0.6);
    return top + lineH('mono', 36);
  };

  let y = marquee(b, 'NOW SHOWING', b.top, b.S(sq ? 150 : 190), signIn) + b.S(sq ? 34 : 56);

  // The feature takes the height it needs, up to a full one-sheet; the bill's posters get what is
  // left. When they would be too short to read as posters, the bill becomes a line of names.
  const avail = b.bottom - y;
  const gap = b.S(24);
  const colW = (box.w - gap * 3) / 4;
  const labelH = lineH('mono', 36);
  const nameH = 36 * 1.08 + lineH('text', 36);
  const posterChrome = labelH + b.S(22) + b.S(16) + nameH;
  const textBill = labelH + b.S(16) + 40 * 1.1 + lineH('text', 40);
  const billGap = rest.length === 0 ? 0 : b.S(sq ? 34 : 56);
  const heroFor = (bill: number) => Math.max(b.S(300), Math.min(b.S(600), avail - bill - billGap));
  const withPosters = !sq && rest.length > 0 && heroFor(posterChrome + colW * 1.2) >= b.S(420);
  let heroH = heroFor(rest.length === 0 ? 0 : withPosters ? posterChrome + colW * 1.2 : textBill);
  const heroW = Math.round((heroH * 2) / 3);

  const hx = box.x + b.S(14);
  const rx = hx + heroW + b.S(52);
  const rw = box.x + box.w - rx;
  const tf = fitText(b.m, b.hide ? 'Title hidden' : lead.title, { family: 'serif', weight: 700, maxSize: Math.max(TEXT_FLOOR, b.S(76)), minSize: 40, maxWidth: rw, maxLines: 3, lineHeight: 1.04 });
  const tfH = (tf.lines.length - 1) * tf.lineHeight + tf.size * (CAP.serif + DESC.serif);
  const detail = fitText(b.m, `${plural(lead.entries, s.unit.one, s.unit.many)} on ${count(lead.days, 'day', 'days')}`, {
    family: 'text',
    weight: 700,
    maxSize: Math.max(TEXT_FLOOR, b.S(42)),
    minSize: TEXT_FLOOR,
    maxWidth: rw,
    maxLines: 2,
    lineHeight: 1.1,
  });
  const detailH = (detail.lines.length - 1) * detail.lineHeight + detail.size * (CAP.text + DESC.text);
  const fixedH = labelH + b.S(22) + tfH + b.S(30) + b.S(18) + detailH;
  const num = fitOneLine(b.m, fmt(lead.entries), 'brand', 400, Math.max(100, Math.min(b.S(sq ? 150 : 220), (heroH - fixedH) / CAP.brand)), rw, TEXT_FLOOR);
  const colH = fixedH + num.size * CAP.brand;
  // A long title can still need more than the poster's height: the one-sheet stretches to match.
  heroH = Math.max(heroH, colH);
  const overhang = heroH * 0.06;
  const posterH = Math.min(colW * 1.5, b.S(330), avail - heroH - overhang - billGap - posterChrome);
  const posters = withPosters && posterH >= colW * 1.1;

  // The feature: a one-sheet on a cut-paper plate, its billing beside it.
  const plate = pop(stage(b.t, 0.1, 0.7));
  cut(b, hx - heroW * 0.06, y - heroH * 0.04, heroW * 1.12, heroH * 1.08, -0.05 * plate, th.cut, { alpha: clamp01(plate * 1.3) });
  cover(b, hx, y, heroW, heroH, lead.title, { alpha: heroIn, dy: (1 - heroIn) * 80 }, b.S(12));

  let cy = y + Math.max(0, (heroH - colH) / 2);
  const textIn = { alpha: heroIn, dx: (1 - heroIn) * 50 };
  b.text('NO. 1 FEATURE', rx, cy + 36 * CAP.mono, cssFont('mono', 700, 36), th.dark && th.id !== 'redcarpet' ? th.lead : th.ink, 'left', textIn);
  cy += labelH + b.S(22);
  tf.lines.forEach((l, i) => b.text(l, rx, cy + i * tf.lineHeight + tf.size * CAP.serif, tf.font, b.hide ? th.inkSoft : th.ink, 'left', textIn));
  cy += tfH + b.S(30);
  b.text(fmt(lead.entries), rx - 2, cy + num.size * CAP.brand, num.font, th.lead, 'left', textIn);
  cy += num.size * CAP.brand + b.S(18);
  detail.lines.forEach((l, i) => b.text(l, rx, cy + i * detail.lineHeight + detail.size * CAP.text, detail.font, th.inkSoft, 'left', textIn));
  y += heroH + overhang + billGap;

  if (rest.length === 0) return;
  y = label('ALSO PLAYING', y, billIn);
  if (!posters) {
    const names = b.hide ? count(rest.length, 'more movie on the bill', 'more movies on the bill') : rest.map((r) => r.title).join(' · ');
    b.block(names, box.x, y + b.S(16), { family: 'text', weight: 600, maxSize: 40, minSize: TEXT_FLOOR, maxWidth: box.w, maxLines: 2, lineHeight: 1.1, fill: th.inkSoft, extra: { alpha: billIn } });
    return;
  }
  y += b.S(22);
  const br = Math.max(26, b.S(32));
  const rankSize = Math.max(TEXT_FLOOR, Math.round(br * 1.3));
  rest.forEach((r, i) => {
    const a = stage(billIn, i * 0.12, 0.6 + i * 0.12);
    const extra = { alpha: a, dy: (1 - a) * 40 };
    const x = box.x + i * (colW + gap);
    cover(b, x, y, colW, posterH, r.title, extra, b.S(10));
    const bx = x + br + b.S(12);
    const by = y + br + b.S(12);
    b.push({ op: 'circle', cx: bx, cy: by, r: br, fill: th.lead, ...extra });
    b.text(String(r.rank), bx, by + (rankSize * CAP.brand) / 2, cssFont('brand', 400, rankSize), onColor(th.lead), 'center', extra);
    b.block(b.hide ? 'Title hidden' : r.title, x, y + posterH + b.S(16), {
      family: 'text',
      weight: 700,
      maxSize: 36,
      minSize: TEXT_FLOOR,
      maxWidth: colW,
      maxLines: 2,
      lineHeight: 1.08,
      fill: b.hide ? th.inkSoft : th.ink,
      extra,
    });
  });
}

type Pt = [number, number];

/** Keep the part of a polygon on one side of a vertical line (one Sutherland–Hodgman pass). */
function clipX(pts: Pt[], edge: number, keepRight: boolean): Pt[] {
  const inside = (p: Pt) => (keepRight ? p[0] >= edge : p[0] <= edge);
  const out: Pt[] = [];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]!;
    if (inside(p)) out.push(p);
    if (inside(p) !== inside(q)) out.push([edge, p[1] + ((q[1] - p[1]) * (edge - p[0])) / (q[0] - p[0])]);
  });
  return out;
}

/**
 * A clapperboard bar with diagonal stripes, turned by `angle` about its bottom-left hinge. The
 * stripes lean one way on the stick and the other way on the board, as on a real slate.
 */
function clapBar(b: Builder, x: number, y: number, w: number, h: number, angle: number, lean: 1 | -1, slate: string, chalk: string, alpha: number) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const at = ([u, v]: Pt) => [x + u * cos - (v - h) * sin, y + h + u * sin + (v - h) * cos];
  const poly = (pts: Pt[], fill: string) => {
    if (pts.length >= 3) b.push({ op: 'path', points: pts.flatMap(at), closed: true, fill, alpha });
  };
  poly([[0, 0], [w, 0], [w, h], [0, h]], slate);
  const sw = h * 0.95;
  const slant = h * 0.75 * lean;
  for (let u = -sw * 2; u < w + sw * 2; u += sw * 2) {
    poly(clipX(clipX([[u, 0], [u + sw, 0], [u + sw - slant, h], [u - slant, h]], 0, true), w, false), chalk);
  }
}

/** E10 Typecast: the genre on a clapperboard, then the rest of the mix as share bars. */
function genre(b: Builder, s: SceneOf<'genre'>) {
  const { box, id } = b.P;
  const th = b.th;
  const sq = id === 'square';
  const lead = s.rows[0]!;
  const slate = th.dark ? th.tile : '#141414';
  const chalk = '#F5F5F1';
  const chalkSoft = 'rgba(245,245,241,0.62)';
  const boardIn = stage(b.t, 0, 0.25);
  const snap = clamp01(b.t / 0.32);
  const nameIn = stage(b.t, 0.28, 0.55);
  const cellsIn = stage(b.t, 0.4, 0.7);
  const mono = cssFont('mono', 700, 36);
  const monoH = lineH('mono', 36);

  // The stick opens a little above the board and claps shut as the card comes in.
  const barH = b.S(sq ? 58 : 76);
  let y = b.top + b.S(sq ? 12 : 24);
  clapBar(b, box.x, y, box.w, barH, -0.09 * (1 - snap * snap), 1, slate, chalk, boardIn);
  y += barH + b.S(6);
  clapBar(b, box.x, y, box.w, barH, 0, -1, slate, chalk, boardIn);
  y += barH;

  const pad = b.S(sq ? 26 : 36);
  const ix = box.x + pad;
  const iw = box.w - pad * 2;
  const leaders = s.rows.slice(0, Math.min(2, s.leaders)).map((r) => r.genre.toUpperCase());
  const name = `${leaders.join(' / ')}${s.leaders > 2 ? ` +${s.leaders - 2}` : ''}`;
  const nameFit = fitOneLine(b.m, name, 'brand', 400, b.S(sq ? 190 : 290), iw, TEXT_FLOOR);
  const valueSize = Math.max(TEXT_FLOOR, b.S(sq ? 80 : 110));
  const boardH = pad + monoH + b.S(sq ? 16 : 26) + monoH + b.S(10) + nameFit.size * CAP.brand + b.S(sq ? 22 : 34) + b.S(sq ? 18 : 28) + monoH + b.S(10) + valueSize * CAP.brand + pad;
  b.push({ op: 'rect', x: box.x, y, w: box.w, h: boardH, radius: b.S(16), fill: slate, alpha: boardIn });
  if (th.dark) b.push({ op: 'rect', x: box.x + 1.5, y: y + 1.5, w: box.w - 3, h: boardH - 3, radius: b.S(16), stroke: b.dim, lineWidth: 3, alpha: boardIn });

  let by = y + pad;
  b.text(`PROD. YOUR ${s.year}`, ix, by + 36 * CAP.mono, mono, chalkSoft, 'left', { alpha: boardIn });
  b.text('DIR. YOU', ix + iw, by + 36 * CAP.mono, mono, chalkSoft, 'right', { alpha: boardIn });
  by += monoH + b.S(sq ? 16 : 26);
  b.text(s.leaders > 1 ? 'GENRE · TIED' : 'GENRE', ix, by + 36 * CAP.mono, mono, COLORS.amber, 'left', { alpha: boardIn });
  by += monoH + b.S(10);
  b.text(name, ix - 2, by + nameFit.size * CAP.brand, nameFit.font, chalk, 'left', { alpha: nameIn, dy: (1 - nameIn) * 30 });
  by += nameFit.size * CAP.brand + b.S(sq ? 22 : 34);
  b.push({ op: 'line', x1: ix, y1: by, x2: ix + iw, y2: by, stroke: chalkSoft, width: 3, alpha: boardIn });
  by += b.S(sq ? 18 : 28);
  const cells: [string, string][] = [
    ['SHARE', percent(lead.share)],
    ['MOVIES', fmt(lead.movies)],
    [s.unit.many.toUpperCase(), fmt(lead.entries)],
  ];
  const cellW = iw / cells.length;
  const valueFont = cssFont('brand', 400, valueSize);
  cells.forEach(([k, v], i) => {
    const cx = ix + i * cellW + (i > 0 ? b.S(24) : 0);
    if (i > 0) b.push({ op: 'line', x1: ix + i * cellW, y1: by, x2: ix + i * cellW, y2: by + monoH + b.S(10) + valueSize * CAP.brand, stroke: chalkSoft, width: 3, alpha: boardIn });
    b.text(k, cx, by + 36 * CAP.mono, mono, chalkSoft, 'left', { alpha: cellsIn });
    b.text(v, cx, by + monoH + b.S(10) + valueSize * CAP.brand, valueFont, i === 0 ? COLORS.amber : chalk, 'left', { alpha: cellsIn, dy: (1 - cellsIn) * 20 });
  });
  y += boardH + b.S(sq ? 34 : 56);

  // The rest of the mix: each genre's share of the movie plays, as many as fit above the source note.
  const noteSize = TEXT_FLOOR;
  const noteTop = b.bottom - lineH('text', noteSize);
  const rest = s.rows.slice(Math.max(1, Math.min(2, s.leaders)));
  const nameSize = Math.max(TEXT_FLOOR, b.S(46));
  const pctSize = Math.max(TEXT_FLOOR, b.S(60));
  const trackH = Math.max(10, b.S(14));
  const headH = lineH('italic', b.S(56)) + b.S(18);
  const rowH = Math.max(lineH('text', nameSize), pctSize * CAP.brand) + b.S(12) + trackH;
  const rowGap = b.S(sq ? 18 : 28);
  const fits = Math.max(0, Math.floor((noteTop - b.S(24) - y - headH + rowGap) / (rowH + rowGap)));
  const shown = rest.slice(0, fits);
  if (shown.length) {
    y = b.line('Also in the mix', box.x, y, 'italic', 600, b.S(56), box.w, th.ink, 'left', { alpha: cellsIn }) + b.S(18);
    const pctFont = cssFont('brand', 400, pctSize);
    shown.forEach((r, i) => {
      const grow = stage(b.t, 0.5 + i * 0.08, 0.9 + i * 0.08);
      const top = y + i * (rowH + rowGap);
      const capTop = top + Math.max(0, pctSize * CAP.brand - nameSize * CAP.text);
      b.line(r.genre, box.x, capTop, 'text', 800, nameSize, box.w * 0.7, th.ink, 'left', { alpha: grow });
      b.text(percent(r.share), box.x + box.w, top + pctSize * CAP.brand, pctFont, th.lead, 'right', { alpha: grow });
      const ty = top + rowH - trackH;
      b.push({ op: 'rect', x: box.x, y: ty, w: box.w, h: trackH, radius: trackH / 2, fill: b.dim, alpha: grow });
      b.push({ op: 'rect', x: box.x, y: ty, w: Math.max(trackH, box.w * r.share) * grow, h: trackH, radius: trackH / 2, fill: th.lead, alpha: grow });
    });
  }
  const from = s.matchedMovies === s.totalMovies ? `all ${count(s.totalMovies, 'movie', 'movies')}` : `${fmt(s.matchedMovies)} of ${count(s.totalMovies, 'movie', 'movies')}`;
  b.line(`Genres matched for ${from}`, box.x, noteTop, 'text', 600, noteSize, box.w, th.inkSoft, 'left', { alpha: cellsIn });
}

/** What the finale's first tile shows: the streak, the playback hours or the title count. */
function thirdTile(s: SceneOf<'poster'>): { label: string; value: string } {
  if (s.third.label === 'day streak') return { label: 'Streak', value: `${s.third.value} days` };
  if (s.third.label.endsWith('of playback')) return { label: 'Playback', value: `${s.third.value} ${s.third.label.replace(' of playback', '')}` };
  return { label: 'Titles', value: s.third.value };
}

/** Day numbers and week columns for a year's dotted grid (weeks start on Monday). */
function yearGrid(year: number) {
  const jan1 = `${year}-01-01`;
  const first = dayNumber(jan1);
  const lead = weekdayIndex(jan1);
  const days = dayNumber(`${year}-12-31`) - first + 1;
  return { first, lead, days, cols: Math.ceil((days + lead) / 7) };
}

/** The year as a dotted grid, one column per week and one dot per day, lit on active days. */
function yearDots(b: Builder, s: SceneOf<'poster'>, top: number, alpha: number): number {
  const { box } = b;
  const th = b.th;
  const { first, lead, days, cols } = yearGrid(s.year);
  const cell = box.w / cols;
  const dot = Math.max(5, cell * 0.74);
  const active = new Set(s.activeDates.map((d) => dayNumber(d) - first));
  for (let i = 0; i < days; i++) {
    const slot = i + lead;
    const x = box.x + Math.floor(slot / 7) * cell + (cell - dot) / 2;
    const y = top + (slot % 7) * cell + (cell - dot) / 2;
    const on = active.has(i);
    b.push({ op: 'rect', x, y, w: dot, h: dot, radius: dot * 0.28, fill: on ? th.lead : b.dim, alpha: on ? alpha : alpha * 0.9 });
  }
  return top + cell * 7;
}

/**
 * E13 Season finale: a shareable year card. The year's entries in lights, four stat tiles, the
 * featured title with its key art and the year as a dotted grid. Nothing else.
 */
function poster(b: Builder, s: SceneOf<'poster'>) {
  const { box, id } = b.P;
  const th = b.th;
  const sq = id === 'square';
  const featured = b.hide ? null : s.featured;
  const headIn = stage(b.t, 0, 0.35);
  const numIn = stage(b.t, 0.1, 0.5);
  const tilesIn = stage(b.t, 0.3, 0.85);
  const restIn = stage(b.t, 0.5, 1);

  const tiles = [
    thirdTile(s),
    { label: 'Peak month', value: s.monthLeaders.length ? `${MONTHS[s.monthLeaders[0]!]}${s.monthLeaders.length > 1 ? ' +' : ''}` : '—' },
    { label: 'Go-to day', value: s.weekdayLeaders.length ? `${WEEKDAYS[s.weekdayLeaders[0]!]}${s.weekdayLeaders.length > 1 ? ' +' : ''}` : '—' },
    { label: 'Active days', value: fmt(s.activeDays) },
  ];

  // Measure the fixed parts first; the big number takes what is left, and optional rows drop out when space is short.
  const headSize = b.S(sq ? 60 : 72);
  const lineSize = Math.max(TEXT_FLOOR, b.S(sq ? 46 : 56));
  const tileGap = b.S(18);
  const tileH = b.S(sq ? 160 : 190);
  const tilesBlock = tileH * 2 + tileGap;
  const featH = b.S(210);
  const dotsH = (box.w / yearGrid(s.year).cols) * 7;
  const base = lineH('italic', headSize) + b.S(8) + b.S(22) + lineH('text', lineSize) + b.S(40) + tilesBlock;
  const avail = b.bottom - b.top;
  const minNum = b.S(sq ? 150 : 200) * CAP.brand;
  const showFeat = !!featured && !sq && avail - base - minNum - featH - b.S(28) > 0;
  const afterFeat = base + (showFeat ? featH + b.S(28) : 0);
  const showDots = avail - afterFeat - minNum - dotsH - b.S(40) > 0;
  const rest = afterFeat + (showDots ? dotsH + b.S(40) : 0);
  const value = fmt(s.entries);
  const nf = fitOneLine(b.m, value, 'brand', 400, Math.max(TEXT_FLOOR * 2, Math.min(b.S(sq ? 300 : 420), (avail - rest) / CAP.brand)), box.w, TEXT_FLOOR);

  let y = b.top;
  y = b.line(`My ${s.year}${s.partial ? ' so far' : ''}, wrapped`, box.x, y, 'italic', 700, headSize, box.w, th.ink, 'left', { alpha: headIn }) + b.S(8);
  const numBase = y + nf.size * CAP.brand;
  b.text(value, box.x - b.S(4), numBase, nf.font, th.lead, 'left', { alpha: numIn, dy: (1 - numIn) * 40 });
  y = numBase + b.S(22);
  const line = `${plural(s.entries, s.unit.one, s.unit.many)} across ${count(s.distinctTitles, 'title', 'titles')}.`;
  y = b.line(line, box.x, y, 'text', 800, lineSize, box.w, th.ink, 'left', { alpha: numIn }) + b.S(40);

  // Four tiles, two filled in the lead colour and two outlined, like a bento box.
  const tileW = (box.w - tileGap) / 2;
  const pad = b.S(sq ? 24 : 30);
  const labelFont = cssFont('mono', 700, 36);
  tiles.forEach((tile, i) => {
    const tx = box.x + (i % 2) * (tileW + tileGap);
    const ty = y + Math.floor(i / 2) * (tileH + tileGap);
    const a = stage(tilesIn, i * 0.12, 0.6 + i * 0.12);
    const extra = { alpha: a, dy: (1 - a) * 24 };
    const filled = i === 0 || i === 3;
    const ink = filled ? onColor(th.lead) : th.ink;
    if (filled) b.push({ op: 'rect', x: tx, y: ty, w: tileW, h: tileH, radius: b.S(28), fill: th.lead, ...extra });
    else b.push({ op: 'rect', x: tx + 2, y: ty + 2, w: tileW - 4, h: tileH - 4, radius: b.S(28), stroke: th.lead, lineWidth: 4, ...extra });
    b.text(tile.label.toUpperCase(), tx + pad, ty + pad + 36 * CAP.mono, labelFont, filled ? ink : th.inkSoft, 'left', { ...extra, alpha: a * (filled ? 0.85 : 1) });
    const vf = fitOneLine(b.m, tile.value, 'text', 800, Math.max(TEXT_FLOOR, b.S(sq ? 60 : 72)), tileW - pad * 2, TEXT_FLOOR);
    b.text(tile.value, tx + pad, ty + tileH - pad - vf.size * DESC.text * 0.6, vf.font, ink, 'left', extra);
  });
  y += tilesBlock;

  if (showFeat && featured) {
    y += b.S(28);
    const fpad = b.S(22);
    b.push({ op: 'rect', x: box.x, y, w: box.w, h: featH, radius: b.S(28), fill: th.tile, alpha: restIn });
    const ch = featH - fpad * 2;
    const cw = Math.round((ch * 2) / 3);
    cover(b, box.x + fpad, y + fpad, cw, ch, featured.title, { alpha: restIn }, b.S(10));
    const fx = box.x + fpad + cw + b.S(28);
    const fw = box.x + box.w - fpad - fx;
    const tf = fitText(b.m, featured.title, { family: 'serif', weight: 700, maxSize: b.S(54), minSize: TEXT_FLOOR, maxWidth: fw, maxLines: 2, lineHeight: 1.04 });
    const tfh = (tf.lines.length - 1) * tf.lineHeight + tf.size * (CAP.serif + DESC.serif);
    const blockH = lineH('mono', 36) + b.S(12) + tfh + b.S(10) + lineH('text', 36);
    let fy = y + Math.max(fpad, (featH - blockH) / 2);
    b.text('FEATURING', fx, fy + 36 * CAP.mono, labelFont, th.tileSoft, 'left', { alpha: restIn });
    fy += lineH('mono', 36) + b.S(12);
    tf.lines.forEach((l, i) => b.text(l, fx, fy + i * tf.lineHeight + tf.size * CAP.serif, tf.font, th.tileInk, 'left', { alpha: restIn }));
    fy += tfh + b.S(10);
    b.line(featured.days > 1 ? `Logged on ${count(featured.days, 'day', 'days')}` : 'Logged on 1 day', fx, fy, 'text', 700, 36, fw, th.tileSoft, 'left', { alpha: restIn });
    y += featH;
  }

  if (showDots) yearDots(b, s, y + b.S(40), restIn);
}

// ───────────────────────────── placement ─────────────────────────────

/** Vertical extent of ops, ignoring animation offsets so it is the same in every frame. */
function extentY(ops: DrawOp[]): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  const add = (a: number, z: number) => {
    lo = Math.min(lo, a);
    hi = Math.max(hi, z);
  };
  for (const op of ops) {
    switch (op.op) {
      case 'rect':
      case 'cover':
      case 'sticker':
        add(op.y, op.y + op.h);
        break;
      case 'circle':
      case 'play':
        add(op.cy - op.r, op.cy + op.r);
        break;
      case 'arc':
        add(op.cy - op.r - op.lineWidth / 2, op.cy + op.r + op.lineWidth / 2);
        break;
      case 'line':
        add(Math.min(op.y1, op.y2), Math.max(op.y1, op.y2));
        break;
      case 'path':
        for (let i = 1; i < op.points.length; i += 2) add(op.points[i]!, op.points[i]!);
        break;
      case 'text': {
        const size = Number(/(\d+(?:\.\d+)?)px/.exec(op.font)?.[1] ?? 0);
        add(op.y - size * 0.72, op.y + size * 0.22);
        break;
      }
    }
  }
  return lo <= hi ? [lo, hi] : null;
}

/**
 * Cards that stack from the top leave their spare height at the bottom; this moves their content
 * to sit a little above the middle of the space between the slate and the caption instead.
 */
function settle(b: Builder, from: number) {
  const ext = extentY(b.ops.slice(from));
  if (!ext) return;
  const free = b.bottom - b.top - (ext[1] - ext[0]);
  const shift = Math.round(b.top + free * 0.42 - ext[0]);
  if (shift < 8) return;
  for (let i = from; i < b.ops.length; i++) b.ops[i]!.dy = (b.ops[i]!.dy ?? 0) + shift;
}

/** Families whose content stacks from the top rather than filling the card. */
const SETTLED = new Set<SceneModel['family']>(['streak', 'day', 'series', 'movies', 'ranking', 'top', 'poster']);

export function layoutCard(input: LayoutInput): Drawing {
  const s = input.scene;
  let theme = input.theme;
  if (s.family === 'poster') {
    const choice = input.wrap ?? DEFAULT_WRAP;
    if (choice.style !== 'keyart') {
      return layoutWrap({ scene: s, style: choice.style, theme: wrapTheme(choice), preset: input.preset, measure: input.measure, hideTitles: input.hideTitles });
    }
    theme = wrapTheme(choice);
  }
  const P = PRESETS[input.preset];
  const b = new Builder(input.measure, theme, P, input.t ?? 1, input.hideTitles);
  frame(b, s);
  const from = b.ops.length;
  switch (s.family) {
    case 'opener': opener(b, s); break;
    case 'calendar': calendar(b, s); break;
    case 'streak': streak(b, s); break;
    case 'months': months(b, s); break;
    case 'weekday': weekday(b, s); break;
    case 'day': day(b, s); break;
    case 'title': titleCard(b, s); break;
    case 'series': series(b, s); break;
    case 'movies': movies(b, s); break;
    case 'genre': genre(b, s); break;
    case 'ranking': ranking(b, s); break;
    case 'playback': playback(b, s); break;
    case 'top': top(b, s); break;
    case 'poster': poster(b, s); break;
  }
  if (SETTLED.has(s.family)) settle(b, from);
  return b.build();
}

/** How long each reveal takes in the story. The pilot and the finale take their time. */
export function sceneDuration(scene: SceneModel): number {
  switch (scene.family) {
    case 'opener':
    case 'poster':
      return 1300;
    case 'top':
    case 'movies':
    case 'genre':
      return 1100;
    case 'calendar':
    case 'months':
    case 'weekday':
    case 'ranking':
      return 1000;
    default:
      return 800;
  }
}

// ───────────────────────────── the story ─────────────────────────────

/** Voice-over timing: a beat before the first line, one slot per line, then the lines clear for the card. */
const VO_LEAD = 350;
const VO_LINE = 1500;
const VO_OUT = 380;

/** When the episode's card starts building in, after its voice-over. */
function revealAt(scene: SceneModel): number {
  const lines = narrationFor(scene).length;
  return lines ? VO_LEAD + lines * VO_LINE + VO_OUT : 0;
}

/** How long an episode takes to play out in the story: its voice-over, then its card's reveal. */
export function episodeLength(scene: SceneModel): number {
  return revealAt(scene) + sceneDuration(scene);
}

/**
 * The voice-over: the narrator's lines in italics, each line coming in on its beat while the one
 * before steps back. Everything clears just before the card builds in.
 */
function voiceOver(b: Builder, lines: string[], ms: number, clearAt: number) {
  const { box } = b;
  const th = b.th;
  const fits = lines.map((l) => fitText(b.m, l, { family: 'italic', weight: 600, maxSize: b.S(96), minSize: 48, maxWidth: box.w, maxLines: 3, lineHeight: 1.08 }));
  const size = Math.min(...fits.map((f) => f.size));
  const set = lines.map((l) => fitText(b.m, l, { family: 'italic', weight: 600, maxSize: size, minSize: Math.min(48, size), maxWidth: box.w, maxLines: 3, lineHeight: 1.08 }));
  const heights = set.map((f) => (f.lines.length - 1) * f.lineHeight + f.size * (CAP.italic + DESC.italic));
  const gap = b.S(40);
  const total = heights.reduce((a, h) => a + h, 0) + gap * (set.length - 1);
  let y = b.top + Math.max(0, (b.bottom - b.top - total) * 0.42);

  const out = 1 - ease((ms - (clearAt - VO_OUT)) / VO_OUT);

  const current = Math.max(0, Math.min(set.length - 1, Math.floor((ms - VO_LEAD) / VO_LINE)));
  set.forEach((f, i) => {
    const enter = ease((ms - (VO_LEAD + i * VO_LINE)) / 450);
    const back = i < current ? 0.4 : 1;
    const extra = { alpha: enter * back * out, dy: (1 - enter) * 36 };
    f.lines.forEach((l, li) => b.text(l, box.x, y + li * f.lineHeight + f.size * CAP.italic, f.font, th.ink, 'left', extra));
    y += heights[i]! + gap;
  });
}

export interface EpisodeInput {
  scene: SceneModel;
  theme: Theme;
  measure: Measure;
  /** Milliseconds since the episode started; Infinity for the settled card. */
  ms: number;
  hideTitles: boolean;
}

/**
 * An episode `ms` into its story: the slate and the voice-over first, then the card building in.
 * The settled frame is the card itself, so thumbnails and exports match what the story ends on.
 */
export function layoutEpisode(o: EpisodeInput): Drawing {
  const { scene, ms } = o;
  const at = revealAt(scene);
  if (ms >= at) {
    const t = Number.isFinite(ms) ? clamp01((ms - at) / sceneDuration(scene)) : 1;
    return layoutCard({ scene, preset: 'story', theme: o.theme, measure: o.measure, hideTitles: o.hideTitles, t });
  }
  const b = new Builder(o.measure, o.theme, PRESETS.story, 0, o.hideTitles);
  frame(b, scene);
  voiceOver(b, narrationFor(scene), Math.max(0, ms), at);
  return b.build();
}
