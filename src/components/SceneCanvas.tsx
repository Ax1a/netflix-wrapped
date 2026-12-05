'use client';

import { useEffect, useRef, useState } from 'react';
import type { SceneModel } from '@/domain/story/buildScenes';
import { usePosterArtwork } from '@/features/recap/usePosterArtwork';
import { drawingFor, ensureFonts, paintScaled, storyDrawing } from '@/rendering/canvas';
import { PRESETS, type PresetId } from '@/rendering/presets';
import type { Theme } from '@/rendering/tokens';
import type { WrapChoice } from '@/rendering/wrap';

/**
 * A still card drawn by the shared layout engine, scaled to the element's width. `mode="story"`
 * draws the settled frame of the episode's story slide instead (always 9:16).
 */
export function SceneCanvas({
  scene,
  preset,
  theme,
  hideTitles = false,
  showArtwork = false,
  className,
  mode = 'card',
  wrap,
}: {
  scene: SceneModel;
  preset: PresetId;
  theme: Theme;
  hideTitles?: boolean;
  showArtwork?: boolean;
  className?: string;
  mode?: 'card' | 'story';
  wrap?: WrapChoice;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [fonts, setFonts] = useState(false);
  const artwork = usePosterArtwork(scene, showArtwork && !hideTitles);

  useEffect(() => {
    let live = true;
    void ensureFonts().then(() => live && setFonts(true));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!ref.current || !width || !fonts) return;
    const drawing = mode === 'story' ? storyDrawing(scene, Infinity, hideTitles) : drawingFor({ scene, preset, theme, hideTitles, t: 1, wrap });
    paintScaled(ref.current, drawing, width, artwork);
  }, [scene, preset, theme, hideTitles, width, fonts, artwork, mode, wrap]);

  const P = PRESETS[mode === 'story' ? 'story' : preset];
  return <canvas ref={ref} className={className} style={{ aspectRatio: `${P.width} / ${P.height}`, width: '100%' }} aria-hidden="true" />;
}
