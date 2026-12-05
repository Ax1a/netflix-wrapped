import { MONTHS, WEEKDAYS, dayNumber } from '@/domain/history/dates';
import type { SceneOf } from '@/domain/story/buildScenes';
import { count, fmt } from '@/domain/story/format';
import type { DrawOp, Drawing, OpBase } from './drawing';
import { withAlpha } from './painter';
import { PRESETS, TEXT_FLOOR, type PresetId } from './presets';
import { ellipsize, fitOneLine, fitText, type Fitted, type Measure } from './text';
import { CAP, THEMES, cssFont, type FontFamily, type Theme, type ThemeId } from './tokens';

/**
 * The finale cards: the season on one shareable image, in four styles that each borrow a piece of
 * film and TV. Key art is the season's poster (drawn by layout.ts, with the episode slate), Ticket
 * is a cinema ticket with the year as its barcode, TV guide is a newsprint listings page and End
 * credits rolls the year as a cast list. Each style plays in a few of the story's palettes.
 */

export type WrapStyleId = 'keyart' | 'ticket' | 'listings' | 'credits';

export interface WrapTint {
  id: ThemeId;
  label: string;
  /** What the colour picker shows: the palette's background, lead and accent. */
  swatch: string;
}

export interface WrapChoice {
  style: WrapStyleId;
  /** An index into the style's tints. */
  tint: number;
}

const tint = (id: ThemeId): WrapTint => {
  const th = THEMES[id];
  return { id, label: th.label, swatch: `linear-gradient(135deg, ${th.bg} 0 46%, ${th.lead} 46% 74%, ${th.accent} 74% 100%)` };
};

export const WRAP_STYLES: Record<WrapStyleId, { label: string; tints: WrapTint[] }> = {
  keyart: { label: 'Key art', tints: (['primetime', 'signature', 'redcarpet', 'latenight', 'listings', 'matinee'] as const).map(tint) },
  ticket: { label: 'Ticket', tints: (['primetime', 'redcarpet', 'latenight', 'matinee', 'listings'] as const).map(tint) },
  listings: { label: 'TV guide', tints: (['listings', 'matinee', 'primetime'] as const).map(tint) },
  credits: { label: 'End credits', tints: (['primetime', 'signature', 'latenight', 'redcarpet'] as const).map(tint) },
};

export const WRAP_ORDER: WrapStyleId[] = ['keyart', 'ticket', 'listings', 'credits'];

export const DEFAULT_WRAP: WrapChoice = { style: 'keyart', tint: 0 };

/** The palette a finale choice plays in. */
export function wrapTheme(choice: WrapChoice): Theme {
  const tints = WRAP_STYLES[choice.style].tints;
  return THEMES[tints[Math.max(0, Math.min(tints.length - 1, choice.tint))]!.id];
}

export interface WrapInput {
  scene: SceneOf<'poster'>;
  /** Key art is laid out with the episode cards, in layout.ts. */
  style: Exclude<WrapStyleId, 'keyart'>;
  theme: Theme;
  preset: PresetId;
  measure: Measure;
  hideTitles: boolean;
}

// ───────────────────────────── drawing helpers ─────────────────────────────

type Align = 'left' | 'center' | 'right';
type Extra = OpBase & { angle?: number };

/** Space below the baseline that a line of each face needs, as a fraction of size. */
const DESC: Record<FontFamily, number> = { brand: 0.05, serif: 0.26, italic: 0.26, text: 0.27, mono: 0.24 };

function onColor(hex: string): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const lin = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]! > 0.179 ? '#141414' : '#FFFFFF';
}

class Ink {
  ops: DrawOp[] = [];
  constructor(
    readonly m: Measure,
    /** Scale for the shorter feed sizes. */
    readonly k: number,
  ) {}

  S(n: number) {
    return Math.round(n * this.k);
  }

  push(op: DrawOp) {
    this.ops.push(op);
  }

  text(text: string, x: number, y: number, font: string, fill: string, align: Align = 'left', extra: Extra = {}) {
    this.push({ op: 'text', x, y, text, font, fill, align, ...extra });
  }

  /** One line, ellipsized to `width`, cap top at `top`. Returns the bottom edge. */
  line(text: string, x: number, top: number, family: FontFamily, weight: number, size: number, width: number, fill: string, align: Align = 'left'): number {
    const s = Math.max(TEXT_FLOOR, size);
    const font = cssFont(family, weight, s);
    this.text(ellipsize(this.m, text, font, width), x, top + s * CAP[family], font, fill, align);
    return top + s * (CAP[family] + DESC[family]);
  }

  /** The largest single line that fits `width`, up to `max`. */
  fitLine(text: string, family: FontFamily, weight: number, max: number, width: number) {
    return fitOneLine(this.m, text, family, weight, Math.max(TEXT_FLOOR, max), width, TEXT_FLOOR);
  }

  fit(text: string, family: FontFamily, weight: number, max: number, width: number, lines: number, min = 40): Fitted {
    const top = Math.max(TEXT_FLOOR, max);
    return fitText(this.m, text, { family, weight, maxSize: top, minSize: Math.max(TEXT_FLOOR, Math.min(min, top)), maxWidth: width, maxLines: lines, lineHeight: 1.06 });
  }

  /** Height of fitted lines in a face, cap top to the last descender. */
  height(f: Fitted, family: FontFamily) {
    return (f.lines.length - 1) * f.lineHeight + f.size * (CAP[family] + DESC[family]);
  }

  lines(f: Fitted, family: FontFamily, x: number, top: number, fill: string, align: Align = 'left') {
    f.lines.forEach((l, i) => this.text(l, x, top + i * f.lineHeight + f.size * CAP[family], f.font, fill, align));
  }

  mono(text: string, x: number, baseline: number, fill: string, align: Align = 'left', width = Infinity) {
    const font = cssFont('mono', 700, 36);
    this.text(width < Infinity ? ellipsize(this.m, text, font, width) : text, x, baseline, font, fill, align);
  }

  monoWidth(text: string) {
    return this.m(text, cssFont('mono', 700, 36));
  }

  /** Dots between a listing's name and its value. */
  leader(x1: number, x2: number, y: number, color: string) {
    if (x2 - x1 < 30) return;
    this.push({ op: 'line', x1, y1: y, x2, y2: y, stroke: color, width: Math.max(4, this.S(6)), dash: [0.01, Math.max(12, this.S(16))] });
  }
}

const MONO_H = 36 * (CAP.mono + DESC.mono);

/** A piece of a card's vertical stack. Pieces with a `drop` rank leave first, highest first, when space is short. */
interface Block {
  h: number;
  drop?: number;
  draw: (y: number) => void;
}

/** Lays blocks out between `top` and `bottom`, dropping optional ones until they fit, then spreading spare room into the gaps. */
function stack(blocks: Block[], top: number, bottom: number, gap: number, maxGap = gap * 1.8) {
  let list = blocks.filter((b) => b.h > 0);
  const total = (g: number) => list.reduce((a, b) => a + b.h, 0) + g * (list.length - 1);
  while (total(gap) > bottom - top && list.some((b) => b.drop)) {
    const worst = list.reduce<Block | null>((a, b) => (b.drop && (!a || b.drop > (a.drop ?? 0)) ? b : a), null);
    list = list.filter((b) => b !== worst);
  }
  const spare = bottom - top - total(gap);
  const g = list.length > 1 ? gap + Math.max(0, Math.min(spare / (list.length - 1), maxGap - gap)) : gap;
  let y = top + Math.max(0, (bottom - top - total(g)) / 2);
  for (const b of list) {
    b.draw(y);
    y += b.h + g;
  }
}

/** The facts every style draws from, worded once. */
function facts(s: SceneOf<'poster'>, hide: boolean) {
  const month = s.monthLeaders.length ? `${MONTHS[s.monthLeaders[0]!]}${s.monthLeaders.length > 1 ? ' +' : ''}` : '—';
  const d = s.weekdayLeaders[0];
  const day = d === undefined ? '—' : `${WEEKDAYS[d]}${s.weekdayLeaders.length > 1 ? ' +' : ''}`;
  const names = hide ? [] : s.top.map((r) => r.title);
  const year = `${s.year}${s.partial ? ' · so far' : ''}`;
  return { month, day, names, year, streak: s.streak ? count(s.streak, 'day', 'days') : null };
}

// ───────────────────────────── ticket ─────────────────────────────

/** A cinema ticket for the season: admit one, the year's numbers as its fields and the active days as its barcode. */
function ticket(p: Ink, s: SceneOf<'poster'>, th: Theme, W: number, H: number, hide: boolean) {
  const f = facts(s, hide);
  const M = p.S(72);
  const x = M;
  const w = W - M * 2;
  const top = M;
  const bottom = H - M;
  const paper = th.lead;
  const ink = onColor(paper);
  const soft = withAlpha(ink, 0.72);
  const rule = withAlpha(ink, 0.3);
  const P = p.S(56);
  const iw = w - P * 2;
  const ix = x + P;

  p.push({ op: 'rect', x, y: top, w, h: bottom - top, radius: p.S(34), fill: paper });

  // The stub, torn off along a perforation with a notch cut from each edge.
  const stubH = Math.max(210, p.S(300));
  const perf = bottom - stubH;
  const notch = p.S(34);
  p.push({ op: 'circle', cx: x, cy: perf, r: notch, fill: th.bg });
  p.push({ op: 'circle', cx: x + w, cy: perf, r: notch, fill: th.bg });
  p.push({ op: 'line', x1: x + notch + p.S(18), y1: perf, x2: x + w - notch - p.S(18), y2: perf, stroke: withAlpha(ink, 0.45), width: 4, dash: [16, 14], cap: 'butt' });

  // Stub: the year as a barcode, one bar per day, inked on days something was on.
  const days = dayNumber(`${s.year}-12-31`) - dayNumber(`${s.year}-01-01`) + 1;
  const first = dayNumber(`${s.year}-01-01`);
  const barTop = perf + Math.round(stubH * 0.2);
  const barH = Math.round(stubH * 0.4);
  const step = iw / days;
  const bw = Math.max(2, step * 0.72);
  for (const date of s.activeDates) {
    const i = dayNumber(date) - first;
    if (i >= 0 && i < days) p.push({ op: 'rect', x: ix + i * step, y: barTop, w: bw, h: barH, fill: ink });
  }
  p.push({ op: 'rect', x: ix, y: barTop + barH - 3, w: iw, h: 3, fill: rule });
  const stubBase = barTop + barH + p.S(30) + 36 * CAP.mono;
  p.mono(`${fmt(s.activeDays)} DAYS ON AIR`, ix, stubBase, ink);
  p.mono('wrapflix.pages.dev', ix + iw, stubBase, soft, 'right');

  const blocks: Block[] = [];
  const headH = MONO_H + p.S(26);
  blocks.push({
    h: headH,
    draw: (y) => {
      p.mono('ADMIT ONE', ix, y + 36 * CAP.mono, ink);
      p.mono(`No. ${String(s.entries).padStart(6, '0')}`, ix + iw, y + 36 * CAP.mono, soft, 'right');
      p.push({ op: 'rect', x: ix, y: y + headH - 3, w: iw, h: 3, fill: rule });
    },
  });

  const title = `My ${s.year}`;
  const tf = p.fitLine(title.toUpperCase(), 'brand', 400, p.S(330), iw);
  const titleH = MONO_H + p.S(18) + tf.size * CAP.brand + p.S(24) + MONO_H;
  blocks.push({
    h: titleH,
    draw: (y) => {
      p.mono('WRAPFLIX PRESENTS', ix, y + 36 * CAP.mono, soft);
      const base = y + MONO_H + p.S(18) + tf.size * CAP.brand;
      p.text(title.toUpperCase(), ix - p.S(4), base, tf.font, ink);
      p.mono(`SEASON ${f.year.toUpperCase()}`, ix, base + p.S(24) + 36 * CAP.mono, soft);
    },
  });

  const lf = p.fit(s.viewer.line, 'italic', 600, p.S(64), iw, 2);
  blocks.push({ h: p.height(lf, 'italic'), drop: 5, draw: (y) => p.lines(lf, 'italic', ix, y, ink) });

  // Ticket fields, two to a row, ruled like a printed stub.
  const rows: [string, string][][] = [
    [
      ['SHOWINGS', fmt(s.entries)],
      ['SCREEN', f.day === '—' ? '—' : `${f.day}s`.replace(' +s', 's +')],
    ],
    [
      ['PEAK MONTH', f.month],
      f.streak ? ['LONGEST RUN', f.streak] : ['TITLES', fmt(s.distinctTitles)],
    ],
    [
      ['RATED', s.viewer.label],
      ['TITLES', fmt(s.distinctTitles)],
    ],
  ];
  if (!f.streak) rows[2]![1] = ['DAYS ON AIR', fmt(s.activeDays)];
  const valueSize = Math.max(TEXT_FLOOR, p.S(60));
  const rowH = p.S(22) + MONO_H + p.S(12) + valueSize * (CAP.text + DESC.text);
  rows.forEach((row, ri) => {
    blocks.push({
      h: rowH,
      drop: ri === 0 ? undefined : ri === 1 ? 2 : 4,
      draw: (y) => {
        p.push({ op: 'rect', x: ix, y, w: iw, h: 2, fill: rule });
        const colW = (iw - p.S(32)) / 2;
        row.forEach(([label, value], ci) => {
          const cx = ix + ci * (colW + p.S(32));
          p.mono(label, cx, y + p.S(22) + 36 * CAP.mono, soft);
          p.line(value, cx, y + p.S(22) + MONO_H + p.S(12), 'text', 800, valueSize, colW, ink);
        });
      },
    });
  });

  if (f.names[0]) {
    const nf = p.fit(f.names[0], 'serif', 700, p.S(60), iw, 2);
    blocks.push({
      h: MONO_H + p.S(14) + p.height(nf, 'serif'),
      drop: 3,
      draw: (y) => {
        p.mono('NOW SHOWING', ix, y + 36 * CAP.mono, soft);
        p.lines(nf, 'serif', ix, y + MONO_H + p.S(14), ink);
      },
    });
  }

  stack(blocks, top + P, perf - P, p.S(36));
}

// ───────────────────────────── TV guide ─────────────────────────────

/** A newsprint TV-guide page: masthead, the season's number, tonight's pick and the year as listings. */
function listings(p: Ink, s: SceneOf<'poster'>, th: Theme, W: number, H: number, hide: boolean) {
  const f = facts(s, hide);
  const M = p.S(72);
  const x = M;
  const w = W - M * 2;
  const footH = p.S(28) + MONO_H;
  const blocks: Block[] = [];

  const mf = p.fitLine('WRAPFLIX GUIDE', 'brand', 400, p.S(200), w);
  const mastH = p.S(12) + p.S(18) + mf.size * CAP.brand + p.S(22) + 3 + p.S(18) + MONO_H + p.S(14) + 3;
  blocks.push({
    h: mastH,
    draw: (y) => {
      p.push({ op: 'rect', x, y, w, h: p.S(12), fill: th.ink });
      let yy = y + p.S(12) + p.S(18) + mf.size * CAP.brand;
      p.text('WRAPFLIX GUIDE', x - p.S(3), yy, mf.font, th.ink);
      yy += p.S(22);
      p.push({ op: 'rect', x, y: yy, w, h: 3, fill: th.ink });
      yy += 3 + p.S(18) + 36 * CAP.mono;
      p.mono('YOUR YEAR IN REVIEW', x, yy, th.ink);
      p.mono(`${s.year} ${s.partial ? '· ON AIR' : 'EDITION'}`, x + w, yy, th.inkSoft, 'right');
      p.push({ op: 'rect', x, y: yy + 36 * DESC.mono + p.S(14), w, h: 3, fill: th.ink });
    },
  });

  // The season's number, with an italic caption beside it.
  const value = fmt(s.entries);
  const nf = p.fitLine(value, 'brand', 400, p.S(300), w * 0.56);
  const capW = w - nf.width - p.S(30);
  const cf = p.fit(`${s.unit.many} this season, ${s.viewer.line.charAt(0).toLowerCase()}${s.viewer.line.slice(1)}`, 'italic', 600, p.S(60), capW, 3);
  const numH = Math.max(nf.size * CAP.brand, p.height(cf, 'italic'));
  blocks.push({
    h: numH,
    draw: (y) => {
      p.text(value, x - p.S(4), y + nf.size * CAP.brand, nf.font, th.lead);
      p.lines(cf, 'italic', x + nf.width + p.S(30), y + Math.max(0, (nf.size * CAP.brand - p.height(cf, 'italic')) / 2), th.ink);
    },
  });

  // Tonight's pick: the title they kept coming back to, boxed like an editor's choice.
  const pick = hide ? null : s.featured;
  if (pick) {
    const ph = p.S(230);
    blocks.push({
      h: ph,
      drop: 3,
      draw: (y) => {
        const pad = p.S(24);
        p.push({ op: 'rect', x, y, w, h: ph, radius: p.S(6), fill: th.tile });
        const ch = ph - pad * 2;
        const cw = Math.round((ch * 2) / 3);
        p.push({ op: 'cover', x: x + pad, y: y + pad, w: cw, h: ch, title: pick.title, fill: th.cover, radius: p.S(6) });
        p.push({ op: 'rect', x: x + pad + 1, y: y + pad + 1, w: cw - 2, h: ch - 2, radius: p.S(6), stroke: withAlpha(th.tileInk, 0.16), lineWidth: 2 });
        const tx = x + pad + cw + p.S(28);
        const tw = x + w - pad - tx;
        const tf = p.fit(pick.title, 'serif', 700, p.S(56), tw, 2);
        const blockH = MONO_H + p.S(12) + p.height(tf, 'serif') + p.S(10) + 36 * (CAP.text + DESC.text);
        let ty = y + Math.max(pad, (ph - blockH) / 2);
        p.mono("TONIGHT'S PICK", tx, ty + 36 * CAP.mono, th.lead === th.tile ? th.tileInk : th.lead);
        ty += MONO_H + p.S(12);
        p.lines(tf, 'serif', tx, ty, th.tileInk);
        ty += p.height(tf, 'serif') + p.S(10);
        p.line(`Logged on ${count(pick.days, 'day', 'days')}`, tx, ty, 'text', 700, 36, tw, th.tileSoft);
      },
    });
  }

  // The listings, each on a dotted leader; the go-to day runs in prime time.
  const rows: { label: string; value: string; prime?: boolean; drop?: number }[] = [
    { label: 'Active days', value: fmt(s.activeDays) },
    ...(f.streak ? [{ label: 'Longest streak', value: f.streak, drop: 1 }] : []),
    { label: 'Peak month', value: f.month },
    { label: 'Go-to day', value: f.day, prime: true },
    { label: 'Titles', value: fmt(s.distinctTitles), drop: 4 },
    { label: 'Viewer type', value: s.viewer.label, drop: 2 },
  ];
  const size = Math.max(TEXT_FLOOR, p.S(66));
  const rowH = size * CAP.brand + p.S(34);
  const font = cssFont('brand', 400, size);
  for (const r of rows) {
    blocks.push({
      h: rowH,
      drop: r.drop,
      draw: (y) => {
        const base = y + p.S(17) + size * CAP.brand;
        const fill = r.prime ? onColor(th.lead) : th.ink;
        if (r.prime) p.push({ op: 'rect', x: x - p.S(14), y, w: w + p.S(28), h: rowH, radius: 3, fill: th.lead });
        const label = r.label.toUpperCase();
        const valueText = ellipsize(p.m, r.value.toUpperCase(), font, w * 0.5);
        const lw = p.m(label, font);
        const vw = p.m(valueText, font);
        p.text(label, x, base, font, fill);
        p.text(valueText, x + w, base, font, fill, 'right');
        if (r.prime) {
          const tag = cssFont('text', 800, 36);
          const tw = p.m('PRIME TIME', tag);
          if (lw + tw + vw + p.S(80) < w) p.text('PRIME TIME', x + lw + (w - lw - vw) / 2, base - (size * CAP.brand - 36 * CAP.text) / 2, tag, fill, 'center');
        } else p.leader(x + lw + p.S(18), x + w - vw - p.S(18), base - 4, withAlpha(th.ink, 0.5));
        if (!r.prime) p.push({ op: 'rect', x, y: y + rowH - 2, w, h: 2, fill: withAlpha(th.ink, 0.18) });
      },
    });
  }

  if (f.names.length > 1) {
    const af = p.fit(`Also on: ${f.names.slice(1, 3).join(', ')}.`, 'italic', 600, p.S(48), w, 2);
    blocks.push({ h: p.height(af, 'italic'), drop: 5, draw: (y) => p.lines(af, 'italic', x, y, th.inkSoft) });
  }

  stack(blocks, M, H - M - footH - p.S(20), p.S(30));
  const fy = H - M - MONO_H;
  p.push({ op: 'rect', x, y: fy - p.S(22), w, h: 3, fill: th.ink });
  p.mono('wrapflix.pages.dev', x, fy + 36 * CAP.mono, th.ink);
  p.mono(`SEASON ${s.year}${s.partial ? ' · ON AIR' : ''}`, x + w, fy + 36 * CAP.mono, th.inkSoft, 'right');
}

// ───────────────────────────── end credits ─────────────────────────────

/** The year rolls as end credits: the title, starring you, the cast of shows and the crew of numbers. */
function credits(p: Ink, s: SceneOf<'poster'>, th: Theme, W: number, H: number, hide: boolean) {
  const f = facts(s, hide);
  const M = p.S(72);
  const cx = W / 2;
  const w = W - M * 2;
  const blocks: Block[] = [];

  blocks.push({ h: MONO_H, draw: (y) => p.mono('A WRAPFLIX PRODUCTION', cx, y + 36 * CAP.mono, th.inkSoft, 'center') });

  const title = `MY ${s.year}`;
  const tf = p.fitLine(title, 'brand', 400, p.S(250), w);
  blocks.push({ h: tf.size * CAP.brand, draw: (y) => p.text(title, cx, y + tf.size * CAP.brand, tf.font, th.ink, 'center') });

  const starSize = Math.max(TEXT_FLOOR, p.S(56));
  const youSize = p.S(150);
  blocks.push({
    h: starSize * (CAP.italic + DESC.italic) + p.S(8) + youSize * (CAP.italic + DESC.italic),
    draw: (y) => {
      p.text('Starring', cx, y + starSize * CAP.italic, cssFont('italic', 600, starSize), th.inkSoft, 'center');
      p.text('You', cx, y + starSize * (CAP.italic + DESC.italic) + p.S(8) + youSize * CAP.italic, cssFont('italic', 700, youSize), th.lead, 'center');
    },
  });

  // The supporting cast: the most-watched shows (or just how many titles, when titles are hidden).
  const withSize = Math.max(TEXT_FLOOR, p.S(42));
  const cast = f.names.slice(0, 3);
  const castSize = Math.max(TEXT_FLOOR, p.S(54));
  const castLineH = castSize * (CAP.serif + DESC.serif) + p.S(12);
  const castH = withSize * (CAP.italic + DESC.italic) + p.S(16) + (cast.length ? cast.length * castLineH - p.S(12) : castLineH - p.S(12));
  blocks.push({
    h: castH,
    drop: 3,
    draw: (y) => {
      p.text('with', cx, y + withSize * CAP.italic, cssFont('italic', 600, withSize), th.inkSoft, 'center');
      let yy = y + withSize * (CAP.italic + DESC.italic) + p.S(16);
      const list = cast.length ? cast : [count(s.distinctTitles, 'title', 'titles')];
      for (const name of list) {
        p.line(name, cx, yy, 'serif', 700, castSize, w, th.ink, 'center');
        yy += castLineH;
      }
    },
  });

  // The crew: roles on the left of the gutter, credits on the right.
  const crew: [string, string][] = [
    [s.unit.many.toUpperCase(), fmt(s.entries)],
    ['DAYS ON AIR', fmt(s.activeDays)],
    ...(f.streak ? ([['LONGEST RUN', f.streak]] as [string, string][]) : []),
    ['PEAK MONTH', f.month],
    ['GO-TO DAY', f.day],
    ['VIEWER TYPE', s.viewer.label],
  ];
  const valueSize = Math.max(TEXT_FLOOR, p.S(50));
  const crewRow = valueSize * (CAP.text + DESC.text) + p.S(20);
  const gutter = p.S(26);
  blocks.push({
    h: crew.length * crewRow - p.S(20),
    draw: (y) => {
      crew.forEach(([role, name], i) => {
        const top = y + i * crewRow;
        const base = top + valueSize * CAP.text;
        p.mono(role, cx - gutter, base - (valueSize * CAP.text - 36 * CAP.mono) / 2, th.inkSoft, 'right', cx - gutter - M);
        p.line(name, cx + gutter, top, 'text', 800, valueSize, W - M - cx - gutter, th.ink);
      });
    },
  });

  const couch = Math.max(TEXT_FLOOR, p.S(44));
  blocks.push({ h: couch * (CAP.italic + DESC.italic), drop: 4, draw: (y) => p.line('Filmed entirely on your couch.', cx, y, 'italic', 600, couch, w, th.inkSoft, 'center') });

  const end = s.partial ? 'TO BE CONTINUED…' : 'THE END';
  const ef = p.fitLine(end, 'brand', 400, p.S(120), w);
  blocks.push({ h: ef.size * CAP.brand, draw: (y) => p.text(end, cx, y + ef.size * CAP.brand, ef.font, th.lead, 'center') });

  stack(blocks, M, H - M - MONO_H - p.S(28), p.S(36), p.S(90));
  p.mono('wrapflix.pages.dev', cx, H - M - MONO_H + 36 * CAP.mono, th.inkSoft, 'center');
}

/** A finale card in the ticket, TV-guide or end-credits style, in a palette, at any preset. */
export function layoutWrap(input: WrapInput): Drawing {
  const P = PRESETS[input.preset];
  const th = input.theme;
  const k = input.preset === 'story' ? 1 : input.preset === 'portrait' ? 0.84 : 0.74;
  const p = new Ink(input.measure, k);
  const args = [p, input.scene, th, P.width, P.height, input.hideTitles] as const;
  switch (input.style) {
    case 'ticket':
      ticket(...args);
      break;
    case 'listings':
      listings(...args);
      break;
    case 'credits':
      credits(...args);
      break;
  }
  return { width: P.width, height: P.height, background: th.bg, texture: { grain: th.grain, vignette: th.vignette, glow: th.glow }, ops: p.ops };
}
