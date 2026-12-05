import { MONTHS, MONTHS_SHORT, WEEKDAYS, civilParts, weekdayIndex } from '@/domain/history/dates';
import { BANDS } from '@/domain/stats/computeYearStats';
import { topRowDetail, type SceneModel, type SceneOf } from '@/domain/story/buildScenes';
import { count, fmt, playbackHero, plural, words } from '@/domain/story/format';
import type { Drawing } from './drawing';
import { withAlpha } from './painter';
import { Pen, clamp01, ease, luminance, pop, type Extra } from './pen';
import { storyLook, type StoryLook } from './storyThemes';
import { ellipsize, fitOneLine, type Measure } from './text';
import { CAP, SLIDE, cssFont } from './tokens';
import { DEFAULT_WRAP, layoutWrap } from './wrap';

/**
 * The story as it plays in the watch screen: every episode is a full-bleed colour slide that talks
 * to the viewer. A couple of short narration beats build up, then the reveal lands: the number, and
 * a picture of it that belongs to that episode alone (the year as a grid of days, a row of streak
 * blocks, months stacked from squares, the week in outlined type…). The next slide's colour wipes
 * in over the last one. Slides are 1080 × 1920 and `ms` is the time since the slide started;
 * Infinity gives the settled frame, used for thumbnails and reduced motion.
 */

const W = 1080;
const H = 1920;
const X = 84;
const CW = W - X * 2;
const KICKER = 252;
const NARR = 300;
const FOOT_1 = 1800;
const FOOT_2 = 1848;
/** Content stays above this line, clear of the footer. */
const LIMIT = 1728;

/** The colour wipe from the previous slide. */
export const WIPE_MS = 520;
/** Content starts as the wipe lands. */
const LEAD_MS = 380;
const BEAT_MS = 1650;
const REVEAL_MS = 1500;

export interface StoryInput {
  scene: SceneModel;
  measure: Measure;
  /** Milliseconds since the slide started; Infinity for the settled frame. */
  ms: number;
  hideTitles: boolean;
  /** The previous slide's colour, wiped over; null for none. */
  from?: string | null;
}

/** The narration that builds up before each reveal. */
function beatsFor(sc: SceneModel): string[] {
  switch (sc.family) {
    case 'opener':
      return ['Hey, you.', `You pressed play ${sc.entries >= 50 ? 'a lot' : count(sc.entries, 'time', 'times')} in ${sc.year}.`];
    case 'calendar':
      return ['Some days the remote stayed put…', 'Other days, it didn’t.'];
    case 'streak':
      return ['Consistency is key…', 'And you were on a roll.'];
    case 'months':
      return ['Every year has a peak…', 'Here’s when yours hit.'];
    case 'weekday':
      return ['We looked at your week…', sc.leaders.length > 1 ? 'A few days stood out.' : 'One day stood out.'];
    case 'day':
      return ['Then there was that one day…', 'You couldn’t stop.'];
    case 'title':
      return ['Some stories you finish…', 'Some you keep coming back to.'];
    case 'series':
      return ['One series had a hold on you…', 'Episode after episode.'];
    case 'ranking':
      return ['A lot of titles came back…', 'Some came back more than others.'];
    case 'playback':
      return ['The lights went down…', 'and the screen came on.'];
    case 'top':
      return ['You watched a lot this year…', 'But a few ran the show.'];
    case 'poster':
      return [];
  }
}

/** How long a slide takes to settle, wipe included. */
export function storyLength(scene: SceneModel): number {
  if (scene.family === 'poster') return 0;
  return LEAD_MS + beatsFor(scene).length * BEAT_MS + REVEAL_MS;
}

interface Phase {
  /** ms since the content started (negative during the wipe). */
  local: number;
  /** Progress through the narration beats, 0–1. */
  pre: number;
  /** Progress through the reveal, 0–1. */
  r: number;
}

function phaseAt(ms: number, beats: number): Phase {
  const local = ms - LEAD_MS;
  const span = beats * BEAT_MS;
  return { local, pre: span ? clamp01(local / span) : 1, r: clamp01((local - span) / REVEAL_MS) };
}

class Slide extends Pen {
  constructor(
    m: Measure,
    readonly look: StoryLook,
    readonly hide: boolean,
    readonly ph: Phase,
  ) {
    super(m);
  }

  get dark() {
    return luminance(this.look.bg) < 0.2;
  }

  /** Eased progress through part of the reveal. */
  at(a: number, b: number) {
    return ease((this.ph.r - a) / (b - a));
  }

  /** Eased progress through part of the narration. */
  pre(a: number, b: number) {
    return ease((this.ph.pre - a) / (b - a));
  }

  /** Eased progress `dur` ms after `start` ms of content time. */
  since(start: number, dur: number) {
    return ease((this.ph.local - start) / dur);
  }

  /** A cover, plain or with key art, and a hairline so a plain one still reads on any colour. */
  cover(x: number, y: number, w: number, h: number, title: string | null, extra: Extra = {}) {
    const radius = Math.max(10, Math.min(22, w / 12));
    const fill = this.dark ? '#262626' : SLIDE.ink;
    this.push({ op: 'cover', x, y, w, h, title: this.hide ? null : title, fill, radius, ...extra });
    this.push({ op: 'rect', x: x + 1, y: y + 1, w: w - 2, h: h - 2, radius, stroke: withAlpha(this.dark ? SLIDE.white : SLIDE.ink, 0.22), lineWidth: 2, ...extra });
  }

  /** A tilted rounded square with a hard shadow that pops in and rides along with the slide. */
  sticker(x: number, y: number, w: number, angle: number, delay = 600, h = w, fill = this.look.sticker) {
    const p = pop(clamp01((this.ph.local - delay) / 520));
    if (p <= 0) return;
    const shadow = luminance(fill) < 0.2 ? 'rgba(255,255,255,0.9)' : SLIDE.ink;
    this.push({ op: 'sticker', x: x + (w * (1 - p)) / 2, y: y + (h * (1 - p)) / 2, w: w * p, h: h * p, fill, shadow, angle: angle * p, radius: w * 0.17, offset: 12 * p, alpha: clamp01(p * 1.5) });
  }
}

// ───────────────────────────── frame pieces ─────────────────────────────

function chrome(s: Slide, sc: SceneModel) {
  const a = s.since(-LEAD_MS, 320);
  const ink = s.look.ink;
  s.push({ op: 'rect', x: X, y: 98, w: 30, h: 30, radius: 7, fill: ink, alpha: a });
  s.mono('WRAPFLIX', X + 46, 113 + 36 * CAP.mono * 0.5, ink, 'left', { alpha: a });
  const font = cssFont('mono', 700, 36);
  const label = ellipsize(s.m, `E${String(sc.episode).padStart(2, '0')} · ${sc.chapter.toUpperCase()}`, font, CW - 340);
  const w = s.m(label, font) + 48;
  s.push({ op: 'rect', x: X + CW - w, y: 82, w, h: 62, radius: 31, stroke: ink, lineWidth: 3, alpha: a });
  s.text(label, X + CW - w / 2, 113 + 36 * CAP.mono * 0.5, font, ink, 'center', { alpha: a });
}

function kicker(s: Slide, text: string) {
  s.mono(text.toUpperCase(), X, KICKER + 36 * CAP.mono, s.dark ? s.look.accent : s.look.ink, 'left', { alpha: s.since(0, 420) * (s.dark ? 1 : 0.78) });
}

/**
 * The narration: each beat fades up, holds and gives way to the next, and the lead-in line settles
 * in their place as the reveal starts. Returns the bottom of the lead-in.
 */
function narrate(s: Slide, beats: string[], lead: string, top: number, size = 66, lines = 3, weight = 800): number {
  const { local } = s.ph;
  beats.forEach((line, i) => {
    const t0 = i * BEAT_MS;
    const enter = ease((local - t0) / 380);
    const leave = ease((local - (t0 + BEAT_MS - 300)) / 300);
    const alpha = enter * (1 - leave);
    if (alpha <= 0) return;
    s.lines(s.fit(line, weight, size, CW, lines), X, top, s.look.ink, 'left', { alpha, dy: (1 - enter) * 34 - leave * 24 });
  });
  const a = s.at(0, 0.28);
  return s.lines(s.fit(lead, weight, size, CW, lines), X, top, s.look.ink, 'left', { alpha: a, dy: (1 - a) * 30 });
}

function footer(s: Slide, left: string, second?: string, right?: string) {
  const a = s.since(0, 500);
  const width = right ? CW * 0.58 : CW;
  s.mono(left.toUpperCase(), X, FOOT_1, s.look.ink, 'left', { alpha: a }, 36, width);
  if (second) s.mono(second.toUpperCase(), X, FOOT_2, s.look.soft, 'left', { alpha: a }, 36, width);
  if (right) s.mono(right.toUpperCase(), X + CW, FOOT_2, s.look.soft, 'right', { alpha: a }, 36, CW * 0.4);
}

const INITIALS = 'JFMAMJJASOND';
const yearPhrase = (sc: SceneModel) => (sc.partial ? `${sc.year} so far` : String(sc.year));

// ───────────────────────────── episodes ─────────────────────────────

/** Pilot: the year, huge, over a grid of the months; "Hey, you." */
function opener(s: Slide, sc: SceneOf<'opener'>) {
  const { look } = s;
  const year = String(sc.year);
  const parts = [year.slice(0, 2), year.slice(2)];
  const top = 196;
  const cell = 90;
  const g = 14;
  const lead = `Your ${year}${sc.partial ? ' so far' : ''} is ready.`;
  const countsH = 44 * (CAP.text + 0.24);
  const leadTop = Math.round(LIMIT - countsH - 18 - s.height(s.fit(lead, 900, 84, CW, 2)));
  const room = leadTop - 56 - (cell * 3 + g * 2) - 64 - top;
  const fitW = Math.min(...parts.map((p) => fitOneLine(s.m, p, 'text', 900, 900, CW + 40, 120).size));
  const size = Math.min(fitW, Math.floor(Math.min(950, room) / (CAP.text * 2 + 0.06)));
  const font = cssFont('text', 900, size);
  const gap = Math.round(size * 0.06);
  parts.forEach((p, i) => {
    const a = s.since(-220 + i * 140, 640);
    s.text(p, X - size * 0.04, top + size * CAP.text * (i + 1) + gap * i, font, look.accent, 'left', { alpha: a, dy: (1 - a) * 90 });
  });
  const gy = top + size * CAP.text * 2 + gap + 64;

  // The months as squares, darker for busier months.
  const max = Math.max(1, ...sc.months);
  sc.months.forEach((v, i) => {
    const a = s.since(260 + i * 60, 280);
    s.push({ op: 'rect', x: X + (i % 4) * (cell + g), y: gy + Math.floor(i / 4) * (cell + g), w: cell, h: cell, radius: 18, fill: withAlpha(SLIDE.ink, v > 0 ? 0.28 + 0.67 * (v / max) : 0.12), alpha: a });
  });
  s.sticker(X + 4 * (cell + g) + 70, gy + 6, 280, -0.08, 760);

  const bottom = narrate(s, beatsFor(sc), lead, leadTop, 84, 2, 900);
  const a = s.at(0.2, 0.6);
  s.line(`${count(sc.entries, sc.unit.one, sc.unit.many)} · ${count(sc.activeDays, 'day', 'days')} · ${count(sc.distinctTitles, 'title', 'titles')}`, X, bottom + 18, 700, 44, CW, look.soft, 'left', {
    alpha: a,
  });
  footer(s, `Season ${sc.year}`, sc.partial ? 'Still airing' : 'The complete season');
}

/** Showing up: the year as a calendar of dots, lighting up day by day. */
function calendar(s: Slide, sc: SceneOf<'calendar'>) {
  const { look } = s;
  kicker(s, 'Showing up');
  const lb = narrate(s, beatsFor(sc), 'You pressed play on', NARR);
  const a = s.at(0.06, 0.5);
  const n = s.big(fmt(sc.activeDays), X - 8, lb + 40, 400, CW, look.accent, 'left', { alpha: a, dy: (1 - a) * 60 });
  const tb = s.lines(s.fit(plural(sc.activeDays, 'day.', 'different days.'), 900, 84, CW, 1), X, n.base + 34, look.ink, 'left', { alpha: s.at(0.25, 0.65) });
  const every = sc.span / Math.max(1, sc.activeDays);
  const ratio = every <= 1.5 ? 'Nearly every day.' : `About 1 in every ${Math.round(every)} days.`;
  const rb = s.line(ratio, X, tb + 22, 700, 50, CW, look.soft, 'left', { alpha: s.at(0.4, 0.8) });
  s.sticker(X + CW - 190, Math.max(rb + 60, 820), 180, 0.12, 700);

  const labelW = 54;
  const cell = (CW - labelW) / 31;
  const dot = cell * 0.74;
  const gy = LIMIT - cell * 12;
  const active = new Set<string>(sc.activeDates);
  const total = active.size;
  let lit = 0;
  for (let mi = 0; mi < 12; mi++) {
    const ry = gy + mi * cell;
    s.mono(INITIALS[mi]!, X, ry + cell / 2 + (36 * CAP.mono) / 2, look.soft, 'left', { alpha: s.since(0, 400) });
    const days = new Date(Date.UTC(sc.year, mi + 1, 0)).getUTCDate();
    for (let d = 1; d <= days; d++) {
      const date = `${sc.year}-${String(mi + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const on = active.has(date);
      const x = X + labelW + (d - 1) * cell + (cell - dot) / 2;
      const y = ry + (cell - dot) / 2;
      s.push({ op: 'rect', x, y, w: dot, h: dot, radius: dot * 0.3, fill: withAlpha(look.ink, 0.16), alpha: s.since(0, 400) });
      if (on) {
        const v = clamp01(s.ph.pre * (total + 12) - lit);
        lit++;
        if (v > 0) s.push({ op: 'rect', x, y, w: dot, h: dot, radius: dot * 0.3, fill: look.accent, alpha: v });
      }
    }
  }
  footer(s, count(sc.entries, sc.unit.one, sc.unit.many), `in ${yearPhrase(sc)}`);
}

/** No days off: the run as a row of blocks, one per day. */
function streak(s: Slide, sc: SceneOf<'streak'>) {
  const { look } = s;
  kicker(s, 'Longest streak');
  const lb = narrate(s, beatsFor(sc), 'You didn’t skip a day for', NARR);
  const a = s.at(0.05, 0.45);
  const n = s.big(fmt(sc.length), X - 10, lb + 40, 470, CW, look.accent, 'left', { alpha: a, dy: (1 - a) * 70 });
  const tb = s.lines(s.fit('days straight.', 900, 96, CW, 1), X, n.base + 38, look.ink, 'left', { alpha: s.at(0.22, 0.6) });

  const shown = Math.min(sc.length, 12);
  const g = 14;
  const size = Math.min(112, (CW - g * (shown - 1)) / shown);
  const by = tb + 100;
  const over = sc.length > shown;
  const t = clamp01((s.ph.r - 0.3) / 0.6);
  for (let i = 0; i < shown; i++) {
    const p = pop(clamp01(t * (shown + 2) - i));
    const extra = { alpha: clamp01(p * 1.4), dy: (1 - p) * 30 };
    const x = X + i * (size + g);
    if (over && i === shown - 1) {
      s.push({ op: 'rect', x: x + 2, y: by + 2, w: size - 4, h: size - 4, radius: size * 0.22, stroke: look.ink, lineWidth: 4, ...extra });
      s.big(`+${sc.length - (shown - 1)}`, x + size / 2, by + size * 0.3, size * 0.42, size - 12, look.ink, 'center', extra);
    } else s.push({ op: 'rect', x, y: by, w: size, h: size, radius: size * 0.22, fill: look.ink, ...extra });
  }
  const da = s.at(0.6, 1);
  const label = (date: string) => {
    const { m, d } = civilParts(date);
    return `${MONTHS_SHORT[m - 1]!.toUpperCase()} ${d}`;
  };
  s.mono(label(sc.run.start), X, by + size + 58, look.ink, 'left', { alpha: da });
  s.mono(`→ ${label(sc.run.end)}`, X + CW, by + size + 58, look.ink, 'right', { alpha: da });
  s.sticker(X + CW - 230, Math.max(by + size + 150, 1360), 220, 0.1, 800);
  footer(s, `Your best run of ${sc.year}`, sc.tiedRuns > 0 ? `First of ${sc.tiedRuns + 1} equal runs` : sc.partial ? 'So far' : 'All year');
}

/** Peak season: months stacked from squares; the peak turns solid with a cap on top. */
function months(s: Slide, sc: SceneOf<'months'>) {
  const { look } = s;
  kicker(s, 'Peak season');
  const single = sc.leaders.length === 1;
  const lb = narrate(s, beatsFor(sc), single ? 'Your biggest month was' : 'Your biggest months were', NARR);
  const name = single ? MONTHS[sc.leaders[0]!]! : `${sc.leaders.slice(0, 3).map((i) => MONTHS_SHORT[i]!).join(' · ')}${sc.leaders.length > 3 ? ' +' : ''}`;
  const a = s.at(0.05, 0.45);
  const n = s.big(name, X - 4, lb + 36, 220, CW, look.ink, 'left', { alpha: a, dy: (1 - a) * 50 });
  const top = sc.months[sc.leaders[0]!]!;
  const days = new Date(Date.UTC(sc.year, sc.leaders[0]! + 1, 0)).getUTCDate();
  const detail = single ? `${count(top, sc.unit.one, sc.unit.many)} in ${days} days.` : `${count(top, sc.unit.one, sc.unit.many)} each.`;
  const db = s.lines(s.fit(detail, 700, 50, CW, 1), X, n.base + Math.round(n.size * 0.24) + 20, look.ink, 'left', { alpha: s.at(0.25, 0.6) });

  const g = 12;
  const cw = (CW - g * 11) / 12;
  const baseY = LIMIT - (36 * CAP.mono + 26);
  const rows = Math.max(3, Math.min(9, Math.floor((baseY - (db + 110) + g) / (cw + g))));
  const max = Math.max(1, ...sc.months);
  const peak = s.at(0.1, 0.5);
  sc.months.forEach((v, i) => {
    const x = X + i * (cw + g);
    const lit = v > 0 ? Math.max(1, Math.round((v / max) * rows)) : 0;
    const lead = sc.leaders.includes(i);
    const grow = s.pre(i * 0.035, 0.55 + i * 0.035);
    const shown = Math.ceil(lit * grow - 0.001);
    if (lit === 0) s.push({ op: 'rect', x, y: baseY - cw, w: cw, h: cw, radius: cw * 0.2, fill: withAlpha(look.ink, 0.12), alpha: s.since(0, 400) });
    for (let r = 0; r < shown; r++) {
      const y = baseY - (r + 1) * cw - r * g;
      s.push({ op: 'rect', x, y, w: cw, h: cw, radius: cw * 0.2, fill: withAlpha(look.ink, 0.24) });
      if (lead && peak > 0) s.push({ op: 'rect', x, y, w: cw, h: cw, radius: cw * 0.2, fill: r === lit - 1 ? look.sticker : look.ink, alpha: peak });
    }
    s.mono(INITIALS[i]!, x + cw / 2, baseY + 26 + 36 * CAP.mono, lead ? look.ink : look.soft, 'center', { alpha: s.since(0, 400) });
  });
  footer(s, `${count(sc.entries, sc.unit.one, sc.unit.many)} in ${sc.year}`, 'Month by month');
}

/** Appointment viewing: the week in outlined type; the go-to day fills in and grows. */
function weekday(s: Slide, sc: SceneOf<'weekday'>) {
  const { look } = s;
  kicker(s, 'Your go-to day');
  const single = sc.leaders.length === 1;
  const lb = narrate(s, beatsFor(sc), `We looked at your week. ${single ? 'One day' : 'A few days'} stood out.`, NARR);
  s.sticker(X + CW - 210, 1250, 200, 0.12, 700);
  const r = s.at(0.05, 0.55);
  const base = 108;
  let y = lb + 44;
  WEEKDAYS.forEach((d, i) => {
    const lead = sc.leaders.includes(i);
    const fitBase = fitOneLine(s.m, d, 'text', 900, base, CW, 40).size;
    const fitLead = fitOneLine(s.m, d, 'text', 900, Math.round(base * 1.34), CW, 40).size;
    const size = lead ? fitBase + (fitLead - fitBase) * r : fitBase;
    const font = cssFont('text', 900, size);
    const a = s.pre(i * 0.07, 0.32 + i * 0.07);
    y += size * CAP.text;
    const weekend = i >= 5 ? 0.45 : 1;
    s.text(d, X, y, font, undefined, 'left', { stroke: look.ink, lineWidth: 3, alpha: a * weekend * (lead ? 1 : 1 - 0.3 * r) });
    if (lead) s.text(d, X, y, font, look.ink, 'left', { alpha: r });
    y += size * 0.2;
  });
  const top = sc.weekdays[sc.leaders[0]!]!;
  const ba = s.at(0.4, 0.8);
  const line = single ? `${count(top, sc.unit.one, sc.unit.many)} on ${WEEKDAYS[sc.leaders[0]!]}s.` : `${count(top, sc.unit.one, sc.unit.many)} each.`;
  const bb = s.lines(s.fit(line, 800, 54, CW * 0.7, 2), X, Math.max(y + 60, 1540), look.ink, 'left', { alpha: ba });
  s.line('Appointment viewing.', X, bb + 10, 600, 46, CW * 0.7, look.soft, 'left', { alpha: ba });
  footer(s, `Your week in ${sc.year}`, 'Monday to Sunday');
}

/** The marathon: the date, huge, and the titles that day as covers. */
function day(s: Slide, sc: SceneOf<'day'>) {
  const { look } = s;
  kicker(s, 'Marathon day');
  const lb = narrate(s, beatsFor(sc), 'Your biggest day was', NARR);
  const { m, d } = civilParts(sc.date);
  const a = s.at(0.05, 0.45);
  const n = s.big(`${MONTHS_SHORT[m - 1]!.toUpperCase()} ${d}`, X - 6, lb + 36, 330, CW, look.ink, 'left', { alpha: a, dy: (1 - a) * 50 });
  const tb = s.lines(s.fit(`${count(sc.count, sc.unit.one, sc.unit.many)} in one day.`, 900, 76, CW, 1), X, n.base + 36, look.ink, 'left', { alpha: s.at(0.2, 0.55) });

  const g = 24;
  const w = (CW - g * 3) / 4;
  const h = w * 1.5;
  const y = tb + 84;
  const more = sc.titles.length > 4;
  const shown = more ? sc.titles.slice(0, 3) : sc.titles.slice(0, 4);
  shown.forEach((title, i) => {
    const ai = s.at(0.3 + i * 0.1, 0.66 + i * 0.1);
    const extra = { alpha: ai, dy: (1 - ai) * 60 };
    const x = X + i * (w + g);
    s.cover(x, y, w, h, title, extra);
    if (!s.hide) s.lines(s.fit(title, 700, 36, w, 2, 36, 1.1), x, y + h + 20, look.ink, 'left', extra);
  });
  if (more) {
    const i = 3;
    const ai = s.at(0.3 + i * 0.1, 0.66 + i * 0.1);
    const extra = { alpha: ai, dy: (1 - ai) * 60 };
    const x = X + i * (w + g);
    s.push({ op: 'rect', x, y, w, h, radius: 20, fill: look.ink, ...extra });
    s.big(`+${sc.titles.length - 3}`, x + w / 2, y + h * 0.36, 96, w - 30, look.bg, 'center', extra);
    s.mono('MORE', x + w / 2, y + h * 0.36 + 120, look.bg, 'center', extra);
  }
  if (s.hide) s.line(count(sc.titles.length, 'different title that day', 'different titles that day'), X, y + h + 20, 700, 40, CW, look.ink, 'left', { alpha: s.at(0.5, 0.9) });
  s.sticker(X + CW - 190, Math.max(y + h + 170, 1470), 180, -0.1, 800);
  footer(s, `It was a ${WEEKDAYS[weekdayIndex(sc.date)]}`, sc.tiedWith > 0 ? `Earliest of ${sc.tiedWith + 1} tied days` : `Your biggest day of ${sc.year}`);
}

/** On repeat: the key art in a tilted frame, with sparkles, and the days it came back. */
function titleCard(s: Slide, sc: SceneOf<'title'>) {
  const { look } = s;
  kicker(s, 'On repeat');
  s.sticker(820, 1560, 340, -0.14, 900, 420);
  const lb = narrate(s, beatsFor(sc), 'You kept coming back to', NARR);
  const a = s.at(0.05, 0.45);
  const nb = s.lines(s.fit(s.hide ? 'One title' : sc.title, 900, 104, CW, 2, 56, 1.02), X, lb + 34, look.ink, 'left', { alpha: a, dy: (1 - a) * 40 });

  const cw = 380;
  const ch = 570;
  const cy = nb + 80;
  const p = pop(clamp01((s.ph.r - 0.18) / 0.5));
  s.push({ op: 'sticker', x: X - 16, y: cy - 16, w: cw + 32, h: ch + 32, fill: look.accent, angle: 0.05 * p, radius: 34, offset: 0, alpha: clamp01(p * 1.3) });
  const ca = s.at(0.25, 0.65);
  s.cover(X, cy, cw, ch, sc.title, { alpha: ca, dy: (1 - ca) * 60 });

  const tx = X + cw + 60;
  const tw = X + CW - tx;
  const da = s.at(0.4, 0.8);
  const dn = s.big(fmt(sc.days), tx, cy + 90, 300, tw, look.accent, 'left', { alpha: da, dy: (1 - da) * 40 });
  const lb2 = s.lines(s.fit(plural(sc.days, 'day logged', 'days logged'), 800, 56, tw, 2), tx, dn.base + 30, look.ink, 'left', { alpha: da });
  if (sc.entries > sc.days) s.lines(s.fit(`${count(sc.entries, sc.unit.one, sc.unit.many)} in all`, 600, 42, tw, 2), tx, lb2 + 16, look.soft, 'left', { alpha: da });

  const sp = pop(clamp01((s.ph.r - 0.45) / 0.45));
  s.sparkle(X + cw + 8, cy - 6, 78 * sp, look.accent);
  s.sparkle(X + cw - 70, cy + 70, 26 * sp, SLIDE.pink);
  s.sparkle(X - 10, cy + ch + 70, 34 * sp, SLIDE.lilac);
  s.sparkle(X + CW - 40, cy + 40, 18 * sp, SLIDE.white);
  footer(s, `Logged on ${count(sc.days, 'day', 'days')}`, sc.tiedWith > 0 ? `Tied with ${count(sc.tiedWith, 'other', 'others')}` : 'Your most-returned title');
}

/** Season pass: the episode count, the series and its art, and the episodes ticking off. */
function series(s: Slide, sc: SceneOf<'series'>) {
  const { look } = s;
  kicker(s, 'Season pass');
  const lb = narrate(s, beatsFor(sc), 'You watched', NARR);
  const coverW = 270;
  const coverH = 405;
  const top = lb + 40;
  const a = s.at(0.05, 0.45);
  const n = s.big(fmt(sc.episodes), X - 8, top, 380, CW - coverW - 50, look.ink, 'left', { alpha: a, dy: (1 - a) * 50 });
  const eb = s.lines(s.fit(plural(sc.episodes, 'episode of', 'episodes of'), 900, 76, CW - coverW - 50, 1), X, n.base + 30, look.ink, 'left', { alpha: s.at(0.2, 0.55) });
  const ca = s.at(0.15, 0.55);
  s.cover(X + CW - coverW, top, coverW, coverH, sc.series, { alpha: ca, dy: (1 - ca) * 60 });
  const nb = s.lines(s.fit(s.hide ? 'One series' : sc.series, 900, 100, CW, 2, 56, 1.02), X, Math.max(eb + 30, top + coverH + 44), look.ink, 'left', { alpha: s.at(0.3, 0.7) });

  const per = 7;
  const g = 12;
  const chipW = (CW - g * (per - 1)) / per;
  const chipH = 78;
  const total = Math.min(sc.episodes, 21);
  const cy = nb + 70;
  const font = cssFont('text', 800, 36);
  for (let i = 0; i < total; i++) {
    const x = X + (i % per) * (chipW + g);
    const y = cy + Math.floor(i / per) * (chipH + g);
    const label = sc.episodes > total && i === total - 1 ? `+${sc.episodes - (total - 1)}` : `E${i + 1}`;
    const on = clamp01(s.ph.pre * (total + 4) - i);
    s.push({ op: 'rect', x: x + 2, y: y + 2, w: chipW - 4, h: chipH - 4, radius: 16, stroke: look.ink, lineWidth: 4, alpha: s.since(0, 400) * 0.5 });
    s.push({ op: 'rect', x, y, w: chipW, h: chipH, radius: 16, fill: look.ink, alpha: on });
    s.text(label, x + chipW / 2, y + chipH / 2 + (36 * CAP.text) / 2, font, look.bg, 'center', { alpha: on });
  }
  s.sticker(X + CW - 170, Math.max(cy + Math.ceil(total / per) * (chipH + g) + 90, 1500), 160, 0.12, 900);
  footer(s, `Across ${count(sc.days, 'day', 'days')}`, 'Your most-followed series');
}

/** The ensemble: the regulars, the first on a black card. */
function ranking(s: Slide, sc: SceneOf<'ranking'>) {
  const { look } = s;
  kicker(s, 'Your regulars');
  const lb = narrate(s, beatsFor(sc), 'The ones you kept coming back to.', NARR, 84, 2, 900);
  const name = (title: string) => (s.hide ? 'Title hidden' : title);
  let y = lb + 56;
  const first = sc.rows[0];
  if (first) {
    const a = s.at(0.1, 0.45);
    const extra = { alpha: a, dy: (1 - a) * 40 };
    const h = 250;
    s.push({ op: 'rect', x: X, y, w: CW, h, radius: 36, fill: SLIDE.ink, ...extra });
    s.text('1', X + 40, y + 40 + 110 * CAP.text, cssFont('text', 900, 110), SLIDE.white, 'left', extra);
    s.mono(`${first.days} DAYS`, X + CW - 38, y + 42 + 36 * CAP.mono, look.accent, 'right', extra);
    const tf = s.fit(name(first.title), 900, 72, CW - 80, 2, 44, 1.02);
    s.lines(tf, X + 40, y + h - 38 - (s.height(tf) - tf.size * 0.24), SLIDE.white, 'left', extra);
    y += h + 20;
  }
  sc.rows.slice(1).forEach((r, i) => {
    const a = s.at(0.3 + i * 0.1, 0.65 + i * 0.1);
    const extra = { alpha: a, dy: (1 - a) * 30 };
    const rh = 118;
    const days = `${r.days} DAYS`;
    s.text(String(r.rank), X + 4, y + rh / 2 + (64 * CAP.text) / 2, cssFont('text', 900, 64), look.ink, 'left', extra);
    s.line(name(r.title), X + 100, y + (rh - 52 * CAP.text) / 2, 800, 52, CW - 130 - s.monoWidth(days), look.ink, 'left', extra);
    s.mono(days, X + CW, y + rh / 2 + (36 * CAP.mono) / 2, look.soft, 'right', extra);
    s.push({ op: 'rect', x: X, y: y + rh - 2, w: CW, h: 3, fill: withAlpha(look.ink, 0.14), ...extra });
    y += rh;
  });
  s.sticker(X + CW - 220, Math.max(y + 90, 1440), 210, -0.1, 900);
  footer(s, `${count(sc.returning, 'title', 'titles')} came back`, 'Ranked by days logged');
}

/** Prime time: recorded hours, and when sessions started on a 24-hour dial. */
function playback(s: Slide, sc: SceneOf<'playback'>) {
  const { look } = s;
  kicker(s, 'Screen time');
  const lb = narrate(s, beatsFor(sc), 'You watched for', NARR);
  const hero = playbackHero(sc.seconds);
  const a = s.at(0.05, 0.45);
  const n = s.big(hero.value, X - 8, lb + 36, 400, CW, look.accent, 'left', { alpha: a, dy: (1 - a) * 60 });
  const tb = s.lines(s.fit(`${hero.unit} of recorded playback.`, 900, 72, CW, 2), X, n.base + 34, look.ink, 'left', { alpha: s.at(0.2, 0.55) });

  const lw = 64;
  const labelGap = 40;
  const R = Math.max(120, Math.min(270, (LIMIT - (tb + 80) - (labelGap + 36) * 2) / 2 - lw / 2));
  const cx = W / 2;
  const cy = tb + 80 + labelGap + 36 + lw / 2 + R;
  const grow = s.pre(0, 1);
  s.push({ op: 'arc', cx, cy, r: R, start: 0, end: Math.PI * 2, stroke: withAlpha(look.ink, 0.16), lineWidth: lw, alpha: s.since(0, 400) });
  const max = Math.max(1, ...sc.bands.map((x) => x.starts));
  const peak = s.at(0.1, 0.5);
  sc.bands.forEach((band, i) => {
    const def = BANDS.find((x) => x.id === band.id);
    if (!def || band.starts === 0) return;
    const a0 = (def.from / 24) * Math.PI * 2 + 0.025;
    const a1 = (def.to / 24) * Math.PI * 2 - 0.025;
    const g = ease((grow - i * 0.1) / 0.5);
    s.push({ op: 'arc', cx, cy, r: R, start: a0, end: a0 + (a1 - a0) * g, stroke: withAlpha(look.ink, 0.3 + 0.5 * (band.starts / max)), lineWidth: lw });
    if (sc.leaders.includes(band.id)) s.push({ op: 'arc', cx, cy, r: R, start: a0, end: a1, stroke: look.accent, lineWidth: lw, alpha: peak });
  });
  const lr = R + lw / 2 + labelGap;
  const la = s.since(0, 400);
  s.mono('00', cx, cy - lr, look.soft, 'center', { alpha: la });
  s.mono('12', cx, cy + lr + 36 * CAP.mono, look.soft, 'center', { alpha: la });
  s.mono('06', cx + lr - 10, cy + (36 * CAP.mono) / 2, look.soft, 'left', { alpha: la });
  s.mono('18', cx - lr + 10, cy + (36 * CAP.mono) / 2, look.soft, 'right', { alpha: la });
  const lead = sc.bands.find((x) => sc.leaders.includes(x.id));
  if (lead) {
    const inner = (R - lw / 2) * 1.6;
    const t = s.big(`${lead.label}${sc.leaders.length > 1 ? ' +' : ''}`, cx, cy - 64, 84, inner, look.ink, 'center', { alpha: peak });
    s.mono(lead.range, cx, t.base + 30 + 36 * CAP.mono, look.soft, 'center', { alpha: peak });
    s.mono(`${fmt(lead.starts)} STARTS`, cx, t.base + 80 + 36 * CAP.mono, look.accent, 'center', { alpha: peak });
  }
  footer(s, 'Recorded playback', `in ${yearPhrase(sc)}`);
}

/** Top of the charts: number one on a black card with its art, the rest of the five beneath. */
function top(s: Slide, sc: SceneOf<'top'>) {
  const { look } = s;
  kicker(s, 'Top of the charts');
  const n = sc.rows.length;
  const lb = narrate(s, beatsFor(sc), `These ${words(n)} ran your ${sc.year}.`, NARR, 84, 2, 900);
  const name = (r: (typeof sc.rows)[number]) => (s.hide ? (r.kind === 'series' ? 'A series' : 'A title') : r.title);
  let y = lb + 50;
  const first = sc.rows[0]!;
  {
    const a = s.at(0.1, 0.45);
    const extra = { alpha: a, dy: (1 - a) * 40 };
    const h = 330;
    s.push({ op: 'rect', x: X, y, w: CW, h, radius: 36, fill: SLIDE.ink, ...extra });
    s.cover(X + 28, y + 28, 182, 274, first.title, extra);
    const tx = X + 28 + 182 + 36;
    const tw = X + CW - 36 - tx;
    s.mono(`#1 · ${count(first.entries, sc.unit.one, sc.unit.many)}`.toUpperCase(), tx, y + 52 + 36 * CAP.mono, SLIDE.red, 'left', extra, 36, tw);
    const tf = s.fit(name(first), 900, 72, tw, 2, 44, 1.02);
    const tb = s.lines(tf, tx, y + 120, SLIDE.white, 'left', extra);
    s.line(topRowDetail(first), tx, tb + 14, 600, 40, tw, 'rgba(255,255,255,0.72)', 'left', extra);
    y += h + 26;
  }
  sc.rows.slice(1).forEach((r, i) => {
    const a = s.at(0.3 + i * 0.1, 0.65 + i * 0.1);
    const extra = { alpha: a, dy: (1 - a) * 30 };
    const rh = 150;
    s.text(String(r.rank), X + 4, y + rh / 2 + (76 * CAP.text) / 2, cssFont('text', 900, 76), look.ink, 'left', extra);
    s.cover(X + 92, y + 12, 84, 126, r.title, extra);
    const tx = X + 92 + 84 + 30;
    const tb = s.line(name(r), tx, y + 34, 800, 50, X + CW - tx, look.ink, 'left', extra);
    s.line(topRowDetail(r), tx, tb + 8, 600, 38, X + CW - tx, look.soft, 'left', extra);
    s.push({ op: 'rect', x: X, y: y + rh - 2, w: CW, h: 3, fill: withAlpha(look.ink, 0.25), ...extra });
    y += rh;
  });
  s.sticker(X + CW - 180, Math.max(y + 80, 1500), 170, 0.1, 900);
  footer(s, `Ranked by ${sc.unit.many}`, 'Episodes count toward their series');
}

/** One story slide at `ms` into its timeline. The finale's settled frame is the default finale card. */
export function layoutStory(o: StoryInput): Drawing {
  const sc = o.scene;
  if (sc.family === 'poster') return layoutWrap({ scene: sc, choice: DEFAULT_WRAP, preset: 'story', measure: o.measure, hideTitles: o.hideTitles });
  const look = storyLook(sc.family);
  const s = new Slide(o.measure, look, o.hideTitles, phaseAt(o.ms, beatsFor(sc).length));
  chrome(s, sc);
  switch (sc.family) {
    case 'opener': opener(s, sc); break;
    case 'calendar': calendar(s, sc); break;
    case 'streak': streak(s, sc); break;
    case 'months': months(s, sc); break;
    case 'weekday': weekday(s, sc); break;
    case 'day': day(s, sc); break;
    case 'title': titleCard(s, sc); break;
    case 'series': series(s, sc); break;
    case 'ranking': ranking(s, sc); break;
    case 'playback': playback(s, sc); break;
    case 'top': top(s, sc); break;
  }
  const ops = s.ops;
  let background = look.bg;
  // The new colour sweeps in from the corner on a tilted panel, over the last slide's colour.
  const wipe = o.from && o.from !== look.bg ? clamp01(o.ms / WIPE_MS) : 1;
  if (wipe < 1) {
    const k = ease(wipe);
    const cx = W / 2 + 1500 * (1 - k);
    const cy = H / 2 + 1700 * (1 - k);
    const fade = clamp01((o.ms - 200) / 320);
    for (const op of ops) op.alpha = (op.alpha ?? 1) * fade;
    ops.unshift({ op: 'sticker', x: cx - 900, y: cy - 1350, w: 1800, h: 2700, fill: look.bg, angle: -0.1, radius: 80, offset: 0 });
    background = o.from!;
  }
  return { width: W, height: H, background, texture: { grain: 0.035, vignette: 0 }, ops };
}
