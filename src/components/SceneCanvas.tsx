'use client';

import { useEffect, useRef, useState } from 'react';
import type { SceneModel } from '@/domain/story/buildScenes';
import { usePosterArtwork } from '@/features/recap/usePosterArtwork';
import { drawingFor, ensureFonts, paintScaled } from '@/rendering/canvas';
import { PRESETS, type PresetId } from '@/rendering/presets';
import type { Theme } from '@/rendering/tokens';

/** A still card drawn by the shared layout engine, scaled to the element's width. */
export function SceneCanvas({
  scene,
  preset,
  theme,
  hideTitles = false,
  showArtwork = false,
  className,
}: {
  scene: SceneModel;
  preset: PresetId;
  theme: Theme;
  hideTitles?: boolean;
  showArtwork?: boolean;
  className?: string;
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
    paintScaled(ref.current, drawingFor({ scene, preset, theme, hideTitles, t: 1 }), width, artwork);
  }, [scene, preset, theme, hideTitles, width, fonts, artwork]);

  const P = PRESETS[preset];
  return <canvas ref={ref} className={className} style={{ aspectRatio: `${P.width} / ${P.height}`, width: '100%' }} aria-hidden="true" />;
}
