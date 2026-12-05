import { MONTHS, WEEKDAYS } from '@/domain/history/dates';
import type { SceneOf } from '@/domain/story/buildScenes';
import { fmt } from '@/domain/story/format';
import type { Drawing } from './drawing';
import { withAlpha } from './painter';
import { Pen, inkOn } from './pen';
import { PRESETS, type PresetId } from './presets';
import type { Measure } from './text';
import { CAP, SLIDE, cssFont } from './tokens';

/**
 * The finale cards: the year on one shareable image, in four styles. Bento stacks bright tiles,
 * Headline leads with one giant number, Poster sets everything on one colour with ruled rows, and
 * Glass lays frosted tiles over a dark grid. Each style has a few colourways.
 */

export type WrapStyleId = 'bento' | 'headline' | 'poster' | 'glass';

export interface WrapTint {
  id: string;
  label: string;
  /** What the colour picker shows. */
  swatch: string;
  /** Bento: five tile colours. Headline and Glass: the accent. Poster: the card colour. */
  colors: string[];
  /** Glass only: the card colour and the light behind the tiles. */
  bg?: string;
  glow?: string;
}

export interface WrapChoice {
  style: WrapStyleId;
  tint: number;
}

const one = (id: string, label: string, color: string): WrapTint => ({ id, label, swatch: color, colors: [color] });

export const WRAP_STYLES: Record<WrapStyleId, { label: string; tints: WrapTint[] }> = {
  bento: {
    label: 'Bento',
    tints: [
      { id: 'bright', label: 'Bright', swatch: SLIDE.lime, colors: [SLIDE.lime, SLIDE.pink, SLIDE.lilac, SLIDE.orange, SLIDE.blue] },
      { id: 'signature', label: 'Signature red', swatch: SLIDE.red, colors: [SLIDE.red, SLIDE.cream, SLIDE.pink, SLIDE.amber, SLIDE.lilac] },
      { id: 'mint', label: 'Mint', swatch: SLIDE.green, colors: [SLIDE.green, SLIDE.lime, SLIDE.lilac, SLIDE.pink, SLIDE.blue] },
      { id: 'cobalt', label: 'Cobalt', swatch: SLIDE.blue, colors: [SLIDE.blue, SLIDE.lilac, SLIDE.lime, SLIDE.pink, SLIDE.orange] },
      { id: 'candy', label: 'Candy', swatch: SLIDE.pink, colors: [SLIDE.pink, SLIDE.lime, SLIDE.orange, SLIDE.lilac, SLIDE.blue] },
    ],
  },
  headline: {
    label: 'Headline',
    tints: [one('lime', 'Lime', SLIDE.lime), one('red', 'Signature red', SLIDE.red), one('green', 'Green', SLIDE.green), one('pink', 'Pink', SLIDE.pink), one('lilac', 'Lilac', SLIDE.lilac)],
  },
  poster: {
    label: 'Poster',
    tints: [
      one('green', 'Green', SLIDE.green),
      one('lime', 'Lime', SLIDE.lime),
      one('red', 'Signature red', SLIDE.red),
      one('pink', 'Pink', SLIDE.pink),
      one('lilac', 'Lilac', SLIDE.lilac),
      one('orange', 'Orange', SLIDE.orange),
    ],
  },
  glass: {
    label: 'Glass',
    tints: [
      { id: 'night', label: 'Night', swatch: '#1B1E24', colors: [SLIDE.green], bg: '#0D0E11', glow: '#0F3A20' },
      { id: 'navy', label: 'Navy', swatch: '#18214F', colors: ['#7C9CFF'], bg: '#0A0F2C', glow: '#1A2A7A' },
      { id: 'plum', label: 'Plum', swatch: '#2E1B4D', colors: [SLIDE.lilac], bg: '#140D24', glow: '#3B2170' },
      { id: 'ember', label: 'Ember', swatch: '#40100F', colors: [SLIDE.red], bg: '#130909', glow: '#5A0A0E' },
    ],
  },
};

export const WRAP_ORDER: WrapStyleId[] = ['bento', 'headline', 'poster', 'glass'];

export const DEFAULT_WRAP: WrapChoice = { style: 'bento', tint: 0 };

export function wrapTint(choice: WrapChoice): WrapTint {
  const tints = WRAP_STYLES[choice.style].tints;
  return tints[Math.max(0, Math.min(tints.length - 1, choice.tint))]!;
}

export interface WrapInput {
  scene: SceneOf<'poster'>;
  choice: WrapChoice;
  preset: PresetId;
  measure: Measure;
  hideTitles: boolean;
}

interface Card {
  p: Pen;
  s: SceneOf<'poster'>;
  tint: WrapTint;
  W: number;
  H: number;
  M: number;
  /** Scale for the shorter feed sizes. */
  k: number;
  hide: boolean;
}

/** A piece of a card's vertical stack. Pieces with a `drop` rank leave first, highest first, when space is short. */
interface Block {
  h: number;
  drop?: number;
  draw: (y: number) => void;
}

/** Lays blocks out from `top`, dropping optional ones until they fit, then spreading spare room into the gaps. */
function stack(blocks: Block[], top: number, bottom: number, gap: number) {
  let list = blocks.filter((b) => b.h > 0);
  const total = (g: number) => list.reduce((a, b) => a + b.h, 0) + g * (list.length - 1);
  while (total(gap) > bottom - top && list.some((b) => b.drop)) {
    const worst = list.reduce<Block | null>((a, b) => (b.drop && (!a || b.drop > (a.drop ?? 0)) ? b : a), null);
    list = list.filter((b) => b !== worst);
  }
  const spare = bottom - top - total(gap);
  const g = list.length > 1 ? gap + Math.max(0, Math.min(spare / (list.length - 1), gap * 1.6)) : gap;
  let y = top + Math.max(0, (bottom - top - total(g)) / 2);
  for (const b of list) {
    b.draw(y);
    y += b.h + g;
  }
}

// ───────────────────────────── shared facts ─────────────────────────────

function facts(c: Card) {
  const { s, hide } = c;
  const month = s.monthLeaders.length ? `${MONTHS[s.monthLeaders[0]!]}${s.monthLeaders.length > 1 ? ' +' : ''}` : '—';
  const dayIndex = s.weekdayLeaders[0];
  const day = dayIndex === undefined ? '—' : `${WEEKDAYS[dayIndex]}${s.weekdayLeaders.length > 1 ? ' +' : ''}`;
  const dayShort = dayIndex === undefined ? '—' : WEEKDAYS[dayIndex]!.slice(0, 3);
  const days = dayIndex === undefined ? '—' : `${WEEKDAYS[dayIndex]}s`;
  const name = (i: number) => {
    const row = s.top[i];
    if (!row) return '—';
    return hide ? (row.kind === 'series' ? `Series #${i + 1}` : `Title #${i + 1}`) : row.title;
  };
  const unitCaps = s.unit.many.toUpperCase();
  return { month, day, dayShort, days, name, unitCaps };
}

/** A rounded label: Figtree on a solid pill. Returns its width. */
function pill(p: Pen, x: number, top: number, text: string, fill: string, ink: string, size: number, maxWidth: number): number {
  const font = cssFont('text', 800, size);
  const padX = size * 0.62;
  const h = size * 1.55;
  const w = Math.min(maxWidth, p.m(text, font) + padX * 2);
  p.push({ op: 'rect', x, y: top, w, h, radius: h / 2, fill });
  p.line(text, x + padX, top + (h - size * CAP.text) / 2, 800, size, w - padX * 2, ink);
  return w;
}

/** The red play tile that stands in for an avatar. */
function badge(p: Pen, x: number, y: number, size: number, tile: string, mark: string, round = false) {
  p.push({ op: 'rect', x, y, w: size, h: size, radius: round ? size / 2 : size * 0.2, fill: tile });
  p.push({ op: 'play', cx: x + size * 0.53, cy: y + size / 2, r: size * 0.26, fill: mark });
}

function footer(c: Card, ink: string, soft: string) {
  const { p, W, H, M, s } = c;
  const base = H - M - 6;
  const sq = 30;
  p.push({ op: 'rect', x: M, y: base - sq + 2, w: sq, h: sq, radius: 7, fill: ink });
  p.mono('wrapflix.pages.dev', M + sq + 18, base, ink, 'left', {}, 38);
  p.mono(`SEASON ${s.year}${s.partial ? ' · SO FAR' : ''}`, W - M, base, soft, 'right', {}, 36);
}

const FOOTER_H = 96;

// ───────────────────────────── bento ─────────────────────────────

function bento(c: Card) {
  const { p, s, k, M, W, H, tint } = c;
  const f = facts(c);
  const [c0, c1, c2, c3, c4] = tint.colors as [string, string, string, string, string];
  const iw = W - M * 2;
  const g = Math.round(24 * k);
  const pad = Math.round(34 * k);
  const label = (text: string, x: number, y: number, fill: string) => p.mono(text, x + pad, y + pad + 36 * CAP.mono, fill, 'left', {}, 36);
  const tile = (x: number, y: number, w: number, h: number, fill: string) => p.push({ op: 'rect', x, y, w, h, radius: Math.round(44 * k), fill });

  const blocks: Block[] = [];
  const hh = Math.round(250 * k);
  blocks.push({
    h: hh,
    draw: (y) => {
      badge(p, M, y, hh, SLIDE.red, SLIDE.white);
      const tx = M + hh + Math.round(36 * k);
      const tw = W - M - tx;
      const title = p.big(`My ${s.year}`, tx, y + hh * 0.12, 160 * k, tw, SLIDE.white);
      const row = title.base + Math.round(40 * k);
      const ps = Math.max(36, 42 * k);
      const tag = s.partial ? 'SO FAR' : 'WRAPPED';
      p.mono(tag, tx, row + (ps * 1.55) / 2 + (38 * CAP.mono) / 2, 'rgba(255,255,255,0.8)', 'left', {}, 38);
      const mw = p.monoWidth(tag, 38);
      pill(p, tx + mw + 26 * k, row, s.viewer.label, SLIDE.cream, SLIDE.ink, ps, tw - mw - 26 * k);
    },
  });

  const r1 = Math.round(440 * k);
  blocks.push({
    h: r1,
    draw: (y) => {
      const wA = Math.round((iw - g) * 0.58);
      const wB = iw - g - wA;
      // Entries, with the year as a little bar chart.
      tile(M, y, wA, r1, c0);
      const inkA = inkOn(c0);
      label(f.unitCaps, M, y, inkA);
      p.big(fmt(s.entries), M + pad - 4, y + pad + 70 * k, 230 * k, wA - pad * 2, inkA);
      const chartH = Math.round(118 * k);
      const cw = (wA - pad * 2) / 12;
      const max = Math.max(1, ...s.months);
      const peak = s.monthLeaders[0];
      s.months.forEach((v, i) => {
        const bx = M + pad + i * cw + cw * 0.14;
        const bw = cw * 0.72;
        const base = y + r1 - pad;
        if (v === 0) p.push({ op: 'rect', x: bx, y: base - 8 * k, w: bw, h: 8 * k, radius: 4 * k, fill: withAlpha(inkA, 0.3) });
        else {
          const bh = Math.max(12 * k, chartH * (v / max));
          p.push({ op: 'rect', x: bx, y: base - bh, w: bw, h: bh, radius: 6 * k, fill: i === peak ? inkA : withAlpha(inkA, 0.32) });
        }
      });
      // The streak, with a block per day (up to a week); or the title count.
      const bx = M + wA + g;
      tile(bx, y, wB, r1, c1);
      const inkB = inkOn(c1);
      label(s.streak ? 'STREAK' : 'TITLES', bx, y, inkB);
      const n = p.big(fmt(s.streak || s.distinctTitles), bx + pad - 4, y + pad + 70 * k, 220 * k, wB - pad * 2, inkB);
      p.line(s.streak ? 'days in a row' : 'different titles', bx + pad, n.base + 26 * k, 800, 46 * k, wB - pad * 2, inkB);
      if (s.streak) {
        const shown = Math.min(7, s.streak);
        const bs = Math.min(52 * k, (wB - pad * 2 - (shown - 1) * 10 * k) / shown);
        for (let i = 0; i < shown; i++) p.push({ op: 'rect', x: bx + pad + i * (bs + 10 * k), y: y + r1 - pad - bs, w: bs, h: bs, radius: bs * 0.24, fill: inkB });
      }
    },
  });

  const r2 = Math.round(300 * k);
  blocks.push({
    h: r2,
    draw: (y) => {
      const w = (iw - g * 2) / 3;
      const cells: [string, string, string, number][] = [
        ['PEAK MONTH', f.month, c2, 70],
        ['GO-TO DAY', f.dayShort, c3, 150],
        ['ACTIVE DAYS', fmt(s.activeDays), c4, 150],
      ];
      cells.forEach(([lab, value, fill, size], i) => {
        const x = M + i * (w + g);
        tile(x, y, w, r2, fill);
        const ink = inkOn(fill);
        label(lab, x, y, ink);
        const v = p.big(value, x + pad - 2, y, size * k, w - pad * 2, ink);
        // Re-place the value at the tile's foot now that its size is known.
        const last = p.ops[p.ops.length - 1];
        if (last && last.op === 'text') last.y = y + r2 - pad - v.size * 0.05;
        if (i === 2) p.sparkle(x + w - pad - 30 * k, y + r2 * 0.45, 30 * k, ink === '#111111' ? SLIDE.ink : SLIDE.white);
      });
    },
  });

  if (s.top.length >= 2) {
    const shown = s.top.slice(0, 3);
    const rowH = Math.max(52, Math.round(58 * k));
    const th = Math.round(60 * k + 46 * k + 30 * k) + rowH * shown.length;
    blocks.push({
      h: th,
      drop: 2,
      draw: (y) => {
        p.mono('TOP SHOWS', M, y + 38 * CAP.mono, SLIDE.white, 'left', {}, 38);
        p.mono('SHARE OF ENTRIES', W - M, y + 36 * CAP.mono, 'rgba(255,255,255,0.6)', 'right', {}, 36);
        const by = y + Math.round(60 * k);
        const bh = Math.round(46 * k);
        p.push({ op: 'rect', x: M, y: by, w: iw, h: bh, radius: bh / 2, fill: '#2E2E2E' });
        const colors = [c0, c1, c2];
        let cum = shown.reduce((a, r) => a + r.entries, 0);
        for (let i = shown.length - 1; i >= 0; i--) {
          const w = Math.max(bh, iw * (cum / Math.max(1, s.entries)));
          p.push({ op: 'rect', x: M, y: by, w, h: bh, radius: bh / 2, fill: colors[i]! });
          cum -= shown[i]!.entries;
        }
        const ly = by + bh + Math.round(30 * k);
        shown.forEach((r, i) => {
          const cy = ly + i * rowH + rowH / 2;
          const sq = 28;
          p.push({ op: 'rect', x: M, y: cy - sq / 2, w: sq, h: sq, radius: 7, fill: colors[i]! });
          const pct = `${Math.round((r.entries / Math.max(1, s.entries)) * 100)}%`;
          const pw = p.monoWidth(pct);
          p.mono(pct, W - M, cy + (36 * CAP.mono) / 2, 'rgba(255,255,255,0.72)', 'right');
          const ts = Math.max(36, 42 * k);
          p.line(f.name(i), M + sq + 18, cy - (ts * CAP.text) / 2, 800, ts, iw - sq - 18 - pw - 30, SLIDE.white);
        });
      },
    });
  }

  const vh = Math.round(130 * k);
  blocks.push({
    h: vh,
    drop: 4,
    draw: (y) => {
      p.push({ op: 'rect', x: M + 2, y: y + 2, w: iw - 4, h: vh - 4, radius: vh / 2, stroke: SLIDE.white, lineWidth: 4 });
      p.mono('VIEWER TYPE', M + vh * 0.42, y + vh / 2 + 36 * CAP.mono * 0.5, SLIDE.white, 'left', {}, 38);
      const v = p.big(s.viewer.label, W - M - vh * 0.42, y, 76 * k, iw * 0.55, SLIDE.white, 'right');
      const last = p.ops[p.ops.length - 1];
      if (last && last.op === 'text') last.y = y + vh / 2 + (v.size * CAP.text) / 2;
    },
  });

  const dotsH = Math.round((iw / 53) * 7);
  blocks.push({ h: dotsH, drop: 3, draw: (y) => p.yearDots(s.year, s.activeDates, M, y, iw, c0, '#1E1E1E') });

  stack(blocks, M + 4, H - M - FOOTER_H, Math.round(34 * k));
  footer(c, SLIDE.white, 'rgba(255,255,255,0.6)');
}

// ───────────────────────────── headline ─────────────────────────────

function headline(c: Card) {
  const { p, s, k, M, W, H, tint } = c;
  const f = facts(c);
  const accent = tint.colors[0]!;
  const iw = W - M * 2;
  const blocks: Block[] = [];

  const hh = Math.round(100 * k);
  blocks.push({
    h: hh,
    draw: (y) => {
      badge(p, M, y, hh, SLIDE.red, SLIDE.white);
      p.mono('WRAPFLIX', M + hh + 26 * k, y + hh / 2 + 36 * CAP.mono * 0.5, SLIDE.white, 'left', {}, 40);
      p.mono(String(s.year), W - M, y + hh / 2 + 36 * CAP.mono * 0.5, SLIDE.white, 'right', {}, 42);
    },
  });

  const intro = Math.round(80 * k);
  const numSize = Math.min(560 * k, p.fit(fmt(s.entries), 900, 560 * k, iw, 1, 120).size);
  const sentence = p.fit(`${s.unit.many}. ${s.viewer.line}`, 900, 88 * k, iw, 2, 44, 1.02);
  blocks.push({
    h: intro + Math.round(30 * k) + Math.round(numSize * CAP.text) + Math.round(40 * k) + Math.round(p.height(sentence)),
    draw: (y) => {
      p.line(s.partial ? 'So far this year I watched' : 'This year I watched', M, y, 900, 76 * k, iw, SLIDE.white);
      const n = p.big(fmt(s.entries), M - 8 * k, y + intro + 30 * k, numSize, iw, accent);
      p.lines(sentence, M, n.base + 40 * k, SLIDE.white);
    },
  });

  const tiles: [string, string][] = [
    s.streak ? ['STREAK', `${fmt(s.streak)} days`] : ['ACTIVE DAYS', fmt(s.activeDays)],
    ['TITLES', fmt(s.distinctTitles)],
    ['PEAK MONTH', f.month],
    ['GO-TO DAY', f.day],
    ['TOP SHOW', f.name(0)],
    ['VIEWER TYPE', s.viewer.label],
  ];
  const th = Math.round(210 * k);
  const g = Math.round(26 * k);
  const pad = Math.round(32 * k);
  const tw = (iw - g) / 2;
  for (let row = 0; row < 3; row++) {
    blocks.push({
      h: th,
      drop: row === 2 ? 1 : undefined,
      draw: (y) => {
        for (let col = 0; col < 2; col++) {
          const i = row * 2 + col;
          const [lab, value] = tiles[i]!;
          const x = M + col * (tw + g);
          const filled = i === 0 || i === 5;
          if (filled) p.push({ op: 'rect', x, y, w: tw, h: th, radius: Math.round(44 * k), fill: accent });
          else p.push({ op: 'rect', x: x + 2, y: y + 2, w: tw - 4, h: th - 4, radius: Math.round(44 * k), stroke: accent, lineWidth: 4 });
          const ink = filled ? inkOn(accent) : SLIDE.white;
          p.mono(lab, x + pad, y + pad + 36 * CAP.mono, filled ? ink : 'rgba(255,255,255,0.78)', 'left', {}, 36, tw - pad * 2);
          const v = p.fit(value, 900, 76 * k, tw - pad * 2, 1, 40);
          p.lines(v, x + pad, y + th - pad - v.size * (CAP.text + 0.1), ink);
        }
      },
    });
  }

  if (s.top.length >= 3) {
    blocks.push({
      h: Math.round(44 * k),
      drop: 2,
      draw: (y) => p.mono(`ALSO: ${f.name(1)} · ${f.name(2)}`.toUpperCase(), M, y + 36 * CAP.mono, 'rgba(255,255,255,0.78)', 'left', {}, 38, iw),
    });
  }

  const dotsH = Math.round((iw / 53) * 7);
  blocks.push({ h: dotsH, drop: 3, draw: (y) => p.yearDots(s.year, s.activeDates, M, y, iw, accent, '#1C1C1C') });

  stack(blocks, M + 10, H - M - FOOTER_H, Math.round(40 * k));
  footer(c, SLIDE.white, 'rgba(255,255,255,0.6)');
}

// ───────────────────────────── poster ─────────────────────────────

function posterStyle(c: Card) {
  const { p, s, k, M, W, H } = c;
  const f = facts(c);
  const ink = SLIDE.ink;
  const soft = withAlpha(ink, 0.66);
  const iw = W - M * 2;
  const blocks: Block[] = [];

  const hh = Math.round(230 * k);
  blocks.push({
    h: hh,
    draw: (y) => {
      badge(p, M, y, hh, ink, SLIDE.red);
      const tx = M + hh + Math.round(36 * k);
      const tw = W - M - tx;
      const t = p.big(`My ${s.year}`, tx, y + hh * 0.1, 140 * k, tw, ink);
      pill(p, tx, t.base + 36 * k, s.viewer.label, ink, c.tint.colors[0]!, Math.max(36, 42 * k), tw);
    },
  });

  const dotsH = Math.round((iw / 53) * 7);
  blocks.push({ h: dotsH, drop: 2, draw: (y) => p.yearDots(s.year, s.activeDates, M, y, iw, ink, withAlpha(ink, 0.14)) });

  const ch = Math.round(340 * k);
  blocks.push({
    h: ch,
    drop: 1,
    draw: (y) => {
      const colW = (iw - 40 * k) * 0.58;
      const rw = iw - 40 * k - colW;
      const rx = M + colW + 40 * k;
      p.mono(s.top.length ? 'TOP SHOWS' : 'TITLES', M, y + 36 * CAP.mono, ink, 'left', {}, 36);
      p.mono('PEAK MOMENTS', rx, y + 36 * CAP.mono, ink, 'left', {}, 36);
      const rowH = (ch - 70 * k) / 3;
      if (s.top.length) {
        s.top.slice(0, 3).forEach((_, i) => {
          const top = y + 70 * k + i * rowH;
          p.mono(String(i + 1), M, top + 52 * k * CAP.text, soft, 'left', {}, 36);
          p.line(f.name(i), M + 48, top, 900, 54 * k, colW - 48, ink);
        });
      } else {
        p.big(fmt(s.distinctTitles), M, y + 70 * k, 150 * k, colW, ink);
      }
      let ry = y + 70 * k;
      ry = p.line(f.month, rx, ry, 900, 60 * k, rw, ink) + 6 * k;
      ry = p.line('Best month', rx, ry, 600, 42 * k, rw, soft) + 26 * k;
      ry = p.line(f.days, rx, ry, 900, 60 * k, rw, ink) + 6 * k;
      p.line('Go-to day', rx, ry, 600, 42 * k, rw, soft);
    },
  });

  const rows: [string, string][] = [
    [f.unitCaps, fmt(s.entries)],
    s.streak ? ['DAY STREAK', fmt(s.streak)] : ['ACTIVE DAYS', fmt(s.activeDays)],
    s.streak ? ['ACTIVE DAYS', fmt(s.activeDays)] : ['TITLES', fmt(s.distinctTitles)],
  ];
  const rh = Math.round(200 * k);
  rows.forEach(([lab, value], i) => {
    blocks.push({
      h: rh,
      drop: i === 2 ? 3 : undefined,
      draw: (y) => {
        p.push({ op: 'rect', x: M, y, w: iw, h: Math.max(3, 5 * k), fill: ink });
        p.mono(lab, M, y + rh - 30 * k, ink, 'left', {}, 38);
        const v = p.big(value, W - M + 4, y, 190 * k, iw * 0.6, ink, 'right');
        const last = p.ops[p.ops.length - 1];
        if (last && last.op === 'text') last.y = y + rh - 26 * k - v.size * 0.02;
      },
    });
  });

  stack(blocks, M + 10, H - M - FOOTER_H, Math.round(40 * k));
  footer(c, ink, soft);
}

// ───────────────────────────── glass ─────────────────────────────

function glass(c: Card) {
  const { p, s, k, M, W, H, tint } = c;
  const f = facts(c);
  const accent = tint.colors[0]!;
  const soft = 'rgba(255,255,255,0.66)';
  const iw = W - M * 2;
  const frost = 'rgba(255,255,255,0.055)';
  const edge = 'rgba(255,255,255,0.13)';

  // A faint grid behind everything.
  for (let x = 60; x < W; x += 60) p.push({ op: 'line', x1: x, y1: 0, x2: x, y2: H, stroke: 'rgba(255,255,255,0.035)', width: 2, cap: 'butt' });
  for (let y = 60; y < H; y += 60) p.push({ op: 'line', x1: 0, y1: y, x2: W, y2: y, stroke: 'rgba(255,255,255,0.035)', width: 2, cap: 'butt' });

  const blocks: Block[] = [];
  const hh = Math.round(176 * k);
  blocks.push({
    h: hh,
    draw: (y) => {
      p.push({ op: 'circle', cx: M + hh / 2, cy: y + hh / 2, r: hh / 2, fill: SLIDE.red, stroke: 'rgba(255,255,255,0.3)', lineWidth: 8 });
      p.push({ op: 'play', cx: M + hh * 0.54, cy: y + hh / 2, r: hh * 0.24, fill: SLIDE.white });
      const tx = M + hh + 40 * k;
      p.line(`Your ${s.year}`, tx, y + hh * 0.12, 800, 92 * k, W - M - tx, SLIDE.white);
      p.line(s.partial ? 'Year in watching, so far' : 'Year in watching', tx, y + hh * 0.12 + 92 * k + 22 * k, 600, 54 * k, W - M - tx, soft);
    },
  });

  const ph = Math.round(310 * k);
  blocks.push({
    h: ph,
    drop: 2,
    draw: (y) => {
      p.push({ op: 'rect', x: M, y, w: iw, h: ph, radius: 48 * k, fill: frost, stroke: edge, lineWidth: 3 });
      const pad = 44 * k;
      p.yearDots(s.year, s.activeDates, M + pad, y + pad, iw - pad * 2, accent, 'rgba(255,255,255,0.08)');
      p.line(`${fmt(s.entries)} ${s.unit.many} in ${s.year}`, M + pad, y + ph - pad - 44 * k * 0.92, 600, 44 * k, iw - pad * 2, soft);
    },
  });

  const items: [string, string][] = [
    ['Viewer type', s.viewer.label],
    s.streak ? ['Longest streak', `${fmt(s.streak)} days`] : ['Titles', fmt(s.distinctTitles)],
    [`Total ${s.unit.many}`, fmt(s.entries)],
    ['Peak month', f.month],
    ['Go-to day', f.day],
    ['Active days', fmt(s.activeDays)],
    ['Top show', f.name(0)],
    s.streak ? ['Titles', fmt(s.distinctTitles)] : ['Runner-up', f.name(1)],
  ];
  const th = Math.round(236 * k);
  const g = Math.round(28 * k);
  const tw = (iw - g) / 2;
  const pad = Math.round(38 * k);
  for (let row = 0; row < 4; row++) {
    blocks.push({
      h: th,
      drop: row >= 2 ? 4 - row : undefined,
      draw: (y) => {
        for (let col = 0; col < 2; col++) {
          const [lab, value] = items[row * 2 + col]!;
          const x = M + col * (tw + g);
          p.push({ op: 'rect', x, y, w: tw, h: th, radius: 44 * k, fill: frost, stroke: edge, lineWidth: 3 });
          p.push({ op: 'circle', cx: x + pad + 9, cy: y + pad + 18 * k, r: 9, fill: accent });
          p.line(lab, x + pad + 34, y + pad, 600, 42 * k, tw - pad * 2 - 34, soft);
          const v = p.fit(value, 800, 80 * k, tw - pad * 2, 1, 40);
          p.lines(v, x + pad, y + th - pad - v.size * (CAP.text + 0.1), SLIDE.white);
        }
      },
    });
  }

  stack(blocks, M + 10, H - M - FOOTER_H, Math.round(40 * k));
  footer(c, 'rgba(255,255,255,0.86)', soft);
}

/** A finale card in the chosen style and colourway, at any preset. */
export function layoutWrap(input: WrapInput): Drawing {
  const P = PRESETS[input.preset];
  const tint = wrapTint(input.choice);
  const k = input.preset === 'story' ? 1 : input.preset === 'portrait' ? 0.8 : 0.7;
  const card: Card = { p: new Pen(input.measure), s: input.scene, tint, W: P.width, H: P.height, M: input.preset === 'story' ? 56 : 52, k, hide: input.hideTitles };
  let background: string = SLIDE.black;
  let texture: Drawing['texture'] = { grain: 0.03, vignette: 0 };
  switch (input.choice.style) {
    case 'bento':
      bento(card);
      break;
    case 'headline':
      headline(card);
      break;
    case 'poster':
      background = tint.colors[0]!;
      posterStyle(card);
      break;
    case 'glass':
      background = tint.bg ?? '#0D0E11';
      texture = { grain: 0.03, vignette: 0.3, glow: tint.glow };
      glass(card);
      break;
  }
  return { width: P.width, height: P.height, background, texture, ops: card.p.ops };
}
