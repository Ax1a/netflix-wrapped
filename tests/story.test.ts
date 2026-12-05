import { describe, expect, it } from 'vitest';
import { computeYearStats } from '@/domain/stats/computeYearStats';
import { buildScenes, viewerType, type SceneOf } from '@/domain/story/buildScenes';
import type { Drawing, DrawOp } from '@/rendering/drawing';
import { PRESETS, PRESET_ORDER, TEXT_FLOOR } from '@/rendering/presets';
import { layoutStory, storyLength, WIPE_MS } from '@/rendering/story';
import { layoutWrap, WRAP_ORDER, WRAP_STYLES } from '@/rendering/wrap';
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

describe('layoutStory', () => {
  for (const [name, stats] of cases) {
    const scenes = buildScenes(stats, { currentYear: 2026 });
    it(`${name}: every slide draws finite frames through the timeline and settles inside the canvas`, () => {
      for (const scene of scenes) {
        const length = storyLength(scene);
        if (scene.family !== 'poster') expect(length).toBeGreaterThan(0);
        for (const ms of [0, WIPE_MS / 2, length / 2, length, Infinity]) {
          for (const hideTitles of [false, true]) {
            const d = layoutStory({ scene, measure, ms, hideTitles, from: '#000000' });
            expect(d.width).toBe(1080);
            expect(d.height).toBe(1920);
            checkOps(d, `${scene.id}@${ms}`);
            if (ms === Infinity) checkInside(d, `${scene.id} settled`);
            if (hideTitles && scene.hidden) {
              for (const op of d.ops) {
                if (op.op !== 'text') continue;
                for (const t of stats.returningTitles) expect(op.text).not.toContain(t.title);
              }
            }
          }
        }
      }
    });
  }

  it('builds the narration up over time before the reveal', () => {
    const scenes = buildScenes(cases[0][1], { currentYear: 2026 });
    const calendar = scenes.find((s) => s.family === 'calendar')!;
    const early = layoutStory({ scene: calendar, measure, ms: WIPE_MS, hideTitles: false });
    const late = layoutStory({ scene: calendar, measure, ms: Infinity, hideTitles: false });
    const shown = (d: Drawing) => d.ops.filter((o) => o.op === 'text' && (o.alpha ?? 1) > 0.5).length;
    expect(shown(late)).toBeGreaterThan(shown(early));
  });
});

describe('layoutWrap', () => {
  for (const [name, stats] of cases) {
    const poster = buildScenes(stats, { currentYear: 2026 }).find((s) => s.family === 'poster') as SceneOf<'poster'>;
    it(`${name}: every style and colourway fits each preset`, () => {
      for (const style of WRAP_ORDER) {
        WRAP_STYLES[style].tints.forEach((_, tint) => {
          for (const preset of PRESET_ORDER) {
            for (const hideTitles of [false, true]) {
              const d = layoutWrap({ scene: poster, choice: { style, tint }, preset, measure, hideTitles });
              const label = `${style}/${tint}/${preset}`;
              expect(d.width).toBe(PRESETS[preset].width);
              expect(d.height).toBe(PRESETS[preset].height);
              checkOps(d, label);
              checkInside(d, label);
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
