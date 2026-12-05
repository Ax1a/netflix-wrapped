import { describe, expect, it } from 'vitest';
import { computeYearStats } from '@/domain/stats/computeYearStats';
import { buildScenes, viewerType } from '@/domain/story/buildScenes';
import { narrationFor } from '@/domain/story/narration';
import type { Drawing, DrawOp } from '@/rendering/drawing';
import { episodeLength, layoutCard, layoutEpisode } from '@/rendering/layout';
import { PRESETS, PRESET_ORDER, TEXT_FLOOR } from '@/rendering/presets';
import { storyTheme } from '@/rendering/storyThemes';
import { THEMES } from '@/rendering/tokens';
import { WRAP_ORDER, WRAP_STYLES } from '@/rendering/wrap';
import { SAMPLE_GENRES } from '@/features/import/sample';
import { fixture, importText } from './helpers';

// Rough stand-in for canvas measurement: average glyph width of 0.55 em.
const sizeOf = (font: string) => Number(/(\d+(?:\.\d+)?)px/.exec(font)![1]);
const measure = (text: string, font: string) => text.length * sizeOf(font) * 0.55;

const sample = importText(fixture('../../public/sample/wrapflix-sample.csv'), { dateOrder: 'mdy' });
const detailed = importText(fixture('detailed-two-profiles.csv'), { profile: 'Ada', timeZone: 'Asia/Tokyo' });
const cases = [
  ['sample 2026', computeYearStats(sample.records, 2026, 'quick')!],
  ['detailed', computeYearStats(detailed.records, 2026, 'detailed')!],
] as const;

/** Every number in every op is finite, and every text op keeps the text floor. */
function checkOps(d: Drawing, label: string) {
  for (const op of d.ops as DrawOp[]) {
    for (const [k, v] of Object.entries(op)) {
      if (typeof v === 'number') expect(Number.isFinite(v), `${label}: ${op.op}.${k} = ${v}`).toBe(true);
      if (k === 'points') for (const n of v as number[]) expect(Number.isFinite(n), `${label}: path point`).toBe(true);
    }
    if (op.op === 'text') expect(sizeOf(op.font), `${label}: "${op.text}"`).toBeGreaterThanOrEqual(TEXT_FLOOR);
  }
}

/** Settled text sits inside the canvas. */
function checkInside(d: Drawing, label: string) {
  for (const op of d.ops) {
    if (op.op !== 'text' || op.angle) continue;
    const y = op.y + (op.dy ?? 0);
    expect(y, `${label}: "${op.text}" baseline`).toBeGreaterThan(0);
    expect(y, `${label}: "${op.text}" baseline`).toBeLessThanOrEqual(d.height);
    const x = op.x + (op.dx ?? 0);
    expect(x, `${label}: "${op.text}" x`).toBeGreaterThanOrEqual(0);
    expect(x, `${label}: "${op.text}" x`).toBeLessThanOrEqual(d.width);
  }
}

const texts = (d: Drawing) => d.ops.filter((o): o is Extract<DrawOp, { op: 'text' }> => o.op === 'text' && (o.alpha ?? 1) > 0.5).map((o) => o.text);

describe('layoutEpisode', () => {
  for (const [name, stats] of cases) {
    const scenes = buildScenes(stats, { currentYear: 2026, genres: SAMPLE_GENRES }).filter((s) => s.family !== 'poster');
    it(`${name}: every episode draws finite frames through its voice-over and reveal`, () => {
      for (const scene of scenes) {
        const theme = THEMES[storyTheme(scene)];
        const length = episodeLength(scene);
        for (const ms of [0, 600, 2000, length - 400, length, Infinity]) {
          for (const hideTitles of [false, true]) {
            const d = layoutEpisode({ scene, theme, measure, ms, hideTitles });
            expect(d.width).toBe(1080);
            expect(d.height).toBe(1920);
            checkOps(d, `${scene.id}@${ms}`);
            checkInside(d, `${scene.id}@${ms}`);
          }
        }
      }
    });
  }

  it('opens on the narration, then settles on the episode card', () => {
    const scenes = buildScenes(cases[0][1], { currentYear: 2026, genres: SAMPLE_GENRES });
    expect(scenes.map((s) => s.family)).toContain('genre');
    for (const scene of scenes.filter((s) => s.family !== 'poster')) {
      const theme = THEMES[storyTheme(scene)];
      const lines = narrationFor(scene);
      expect(lines.length).toBeGreaterThan(0);
      const early = texts(layoutEpisode({ scene, theme, measure, ms: 2200, hideTitles: false })).join(' ');
      expect(early).toContain(lines[1]!.split(' ')[0]!);
      const settled = layoutEpisode({ scene, theme, measure, ms: Infinity, hideTitles: false });
      expect(settled).toEqual(layoutCard({ scene, preset: 'story', theme, measure, hideTitles: false, t: 1 }));
    }
  });
});

describe('finale styles', () => {
  for (const [name, stats] of cases) {
    const poster = buildScenes(stats, { currentYear: 2026 }).find((s) => s.family === 'poster')!;
    it(`${name}: every style and palette fits each preset`, () => {
      for (const style of WRAP_ORDER) {
        WRAP_STYLES[style].tints.forEach((_, tint) => {
          for (const preset of PRESET_ORDER) {
            for (const hideTitles of [false, true]) {
              const d = layoutCard({ scene: poster, preset, theme: THEMES.primetime, measure, hideTitles, wrap: { style, tint } });
              const label = `${style}/${tint}/${preset}`;
              expect(d.width).toBe(PRESETS[preset].width);
              expect(d.height).toBe(PRESETS[preset].height);
              checkOps(d, label);
              checkInside(d, label);
              if (hideTitles) for (const r of poster.top) expect(texts(d).join(' '), label).not.toContain(r.title);
            }
          }
        });
      }
    });
  }
});

describe('viewerType', () => {
  const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);

  it('calls a year led by one long series a binge', () => {
    const rows = [
      ...Array.from({ length: 12 }, (_, i) => `"Invented Show: Season 1: Chapter ${i + 1}",${day(i * 3)}`),
      ...Array.from({ length: 8 }, (_, i) => `"Film ${i + 1}",${day(i * 5 + 1)}`),
    ];
    const stats = computeYearStats(importText(`Title,Date\n${rows.join('\n')}\n`).records, 2026, 'quick')!;
    expect(viewerType(stats).label).toBe('Binge-watcher');
  });

  it('calls a year of one-off titles exploring', () => {
    const rows = Array.from({ length: 12 }, (_, i) => `"Film ${i + 1}",${day(i * 3)}`);
    const stats = computeYearStats(importText(`Title,Date\n${rows.join('\n')}\n`).records, 2026, 'quick')!;
    expect(viewerType(stats).label).toBe('Explorer');
  });

  it('always has a label and a line', () => {
    for (const [, stats] of cases) {
      const v = viewerType(stats);
      expect(v.label.length).toBeGreaterThan(0);
      expect(v.line.length).toBeGreaterThan(0);
    }
  });
});
