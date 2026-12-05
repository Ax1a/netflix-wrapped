import { describe, expect, it } from 'vitest';
import { computeYearStats } from '@/domain/stats/computeYearStats';
import { buildScenes } from '@/domain/story/buildScenes';
import { layoutCard } from '@/rendering/layout';
import { PRESETS, PRESET_ORDER, TEXT_FLOOR } from '@/rendering/presets';
import { THEMES, THEME_ORDER } from '@/rendering/tokens';
import { SAMPLE_GENRES } from '@/features/import/sample';
import { fixture, importText } from './helpers';

// Rough stand-in for canvas measurement: average glyph width of 0.55 em.
const measure = (text: string, font: string) => text.length * Number(/(\d+)px/.exec(font)![1]) * 0.55;

const sample = importText(fixture('../../public/sample/wrapflix-sample.csv'), { dateOrder: 'mdy' });
const detailed = importText(fixture('detailed-two-profiles.csv'), { profile: 'Ada', timeZone: 'Asia/Tokyo' });
const longTitle = importText(
  `Title,Date\n"An Extraordinarily Long Invented Title That Keeps Going: The Director's Extended Cut",2026-01-01\n"An Extraordinarily Long Invented Title That Keeps Going: The Director's Extended Cut",2026-01-02\nB,2026-02-01\n`,
);

const cases = [
  ['sample 2026', computeYearStats(sample.records, 2026, 'quick')!],
  ['detailed', computeYearStats(detailed.records, 2026, 'detailed')!],
  ['long title', computeYearStats(longTitle.records, 2026, 'quick')!],
] as const;

describe('layoutCard', () => {
  for (const [name, stats] of cases) {
    const scenes = buildScenes(stats, { currentYear: 2026, genres: SAMPLE_GENRES });
    it(`${name}: every chapter fits each preset, keeps the text floor and stays in the canvas`, () => {
      for (const scene of scenes) {
        for (const preset of PRESET_ORDER) {
          for (const themeId of THEME_ORDER) {
            for (const hideTitles of [false, true]) {
              const d = layoutCard({ scene, preset, theme: THEMES[themeId], hideTitles, measure });
              expect(d.width).toBe(PRESETS[preset].width);
              expect(d.height).toBe(PRESETS[preset].height);
              for (const op of d.ops) {
                if (op.op !== 'text') continue;
                const size = Number(/(\d+)px/.exec(op.font)![1]);
                expect(size, `${scene.id}/${preset}: "${op.text}"`).toBeGreaterThanOrEqual(TEXT_FLOOR);
                expect(op.y).toBeLessThanOrEqual(d.height);
                if (hideTitles && scene.hidden) {
                  for (const t of stats.returningTitles) expect(op.text).not.toContain(t.title);
                  for (const t of stats.movies) if (t.title.length > 3) expect(op.text).not.toContain(t.title);
                }
              }
            }
          }
        }
      }
    });
  }

  it('produces different arrangements per preset rather than one cropped master', () => {
    const scenes = buildScenes(cases[0][1], { currentYear: 2026 });
    const poster = scenes.find((s) => s.id === 'poster')!;
    const theme = THEMES.primetime;
    const counts = PRESET_ORDER.map((p) => layoutCard({ scene: poster, preset: p, theme, hideTitles: false, measure }).ops.length);
    expect(new Set(counts).size).toBeGreaterThan(1);
  });
});
