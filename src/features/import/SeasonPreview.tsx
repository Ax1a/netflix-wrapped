'use client';

import { useEffect, useState } from 'react';
import type { SceneModel } from '@/domain/story/buildScenes';
import { SceneCanvas } from '@/components/SceneCanvas';
import { storyTheme } from '@/rendering/storyThemes';
import { THEMES } from '@/rendering/tokens';
import { SAMPLE_URL } from './sample';
import styles from './home.module.css';

/** Which sample episodes make the billboard's fan, left to right (the middle one sits on top). */
const FAN = ['weekday', 'streak', 'opener', 'title', 'day'];

/**
 * Billboard key art: real cards from the sample history (invented titles), dealt out like a fan
 * of cut-paper posters. The parser loads after first paint, so the page never waits for it.
 */
export function SeasonPreview() {
  const [scenes, setScenes] = useState<SceneModel[] | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const [{ parseHistoryText, resolveRecords }, { computeYearStats, listYears }, { buildScenes }, text] = await Promise.all([
        import('@/domain/history/importHistory'),
        import('@/domain/stats/computeYearStats'),
        import('@/domain/story/buildScenes'),
        fetch(SAMPLE_URL, { cache: 'force-cache' }).then((r) => r.text()),
      ]);
      const parsed = parseHistoryText(text);
      if (!parsed.ok) return;
      const { records } = resolveRecords(parsed.file, { dateOrder: 'mdy' });
      const year = listYears(records)[0]?.year;
      if (!year) return;
      const stats = computeYearStats(records, year, parsed.file.kind);
      if (!stats || !live) return;
      const all = buildScenes(stats, { currentYear: new Date().getFullYear() });
      setScenes(FAN.map((id) => all.find((s) => s.id === id)).filter((s): s is SceneModel => !!s));
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  return (
    <figure className={styles.fan} aria-label="Sample episodes with invented titles">
      <div className={styles.fanCards} data-ready={scenes ? '' : undefined}>
        {(scenes ?? FAN.map(() => null)).map((scene, i) => (
          <div key={scene?.id ?? i} className={styles.fanCard} style={{ '--i': i - 2 } as React.CSSProperties}>
            <div className={styles.fanFace}>
              {scene ? <SceneCanvas scene={scene} preset="story" theme={THEMES[storyTheme(scene)]} mode="story" /> : <span className={styles.fanBlank} />}
            </div>
          </div>
        ))}
      </div>
    </figure>
  );
}
