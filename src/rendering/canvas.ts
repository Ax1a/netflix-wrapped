'use client';

import type { SceneModel } from '@/domain/story/buildScenes';
import type { Drawing, PosterArtwork } from './drawing';
import { layoutCard } from './layout';
import { layoutStory } from './story';
import type { WrapChoice } from './wrap';
import { paint } from './painter';
import { PRESETS, type PresetId } from './presets';
import type { Measure } from './text';
import { FONT_BRAND, FONT_MONO, FONT_SERIF, FONT_TEXT, type Theme } from './tokens';

/** Browser-side helpers: font readiness, text measurement, preview drawing and PNG encoding. */

let fontsReady: Promise<void> | null = null;

/** Wait for the self-hosted faces used by canvas text (plan §4: wait for fonts and artwork). */
export function ensureFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return Promise.resolve();
  fontsReady ??= Promise.all([
    document.fonts.load(`400 100px ${FONT_BRAND}`, 'WRAPFLIX 0123456789'),
    document.fonts.load(`700 100px ${FONT_SERIF}`, 'Starring The Quiet'),
    document.fonts.load(`800 100px ${FONT_SERIF}`, 'Starring The Quiet'),
    document.fonts.load(`italic 500 100px ${FONT_SERIF}`, 'Season Starring You'),
    document.fonts.load(`italic 600 100px ${FONT_SERIF}`, 'Season Starring You'),
    document.fonts.load(`italic 700 100px ${FONT_SERIF}`, 'Season Starring You'),
    document.fonts.load(`600 40px ${FONT_TEXT}`, 'Logged on days'),
    document.fonts.load(`700 40px ${FONT_TEXT}`, 'Logged on days'),
    document.fonts.load(`800 40px ${FONT_TEXT}`, 'Logged on days'),
    document.fonts.load(`900 100px ${FONT_TEXT}`, 'Your 2026 is ready 0123456789'),
    document.fonts.load(`400 36px ${FONT_MONO}`, 'SO FAR 2026'),
    document.fonts.load(`700 36px ${FONT_MONO}`, 'SO FAR 2026'),
  ])
    .then(() => document.fonts.ready)
    .then(() => undefined)
    .catch(() => undefined);
  return fontsReady;
}

let measureCtx: CanvasRenderingContext2D | null = null;
const widths = new Map<string, number>();

export const measure: Measure = (text, font) => {
  const key = `${font}\u0000${text}`;
  const hit = widths.get(key);
  if (hit !== undefined) return hit;
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return text.length * 20;
  measureCtx.font = font;
  const w = measureCtx.measureText(text).width;
  if (widths.size > 5000) widths.clear();
  widths.set(key, w);
  return w;
};

export interface CardOptions {
  scene: SceneModel;
  preset: PresetId;
  theme: Theme;
  hideTitles: boolean;
  t?: number;
  /** The finale card's style and colourway. */
  wrap?: WrapChoice;
}

export function drawingFor(o: CardOptions): Drawing {
  return layoutCard({ ...o, measure });
}

/** A story slide `ms` into its timeline (Infinity for the settled frame), wiping in over `from`. */
export function storyDrawing(scene: SceneModel, ms: number, hideTitles: boolean, from: string | null = null): Drawing {
  return layoutStory({ scene, measure, ms, hideTitles, from });
}

/**
 * Paint at any display size. The drawing is laid out once in output pixels and scaled, so the
 * preview shows the same positions as the export.
 */
export function paintScaled(canvas: HTMLCanvasElement, drawing: Drawing, cssWidth: number, artwork?: PosterArtwork) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(cssWidth * dpr));
  const h = Math.max(1, Math.round((w * drawing.height) / drawing.width));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  paint(ctx, drawing, w / drawing.width, artwork);
}

/** Full-resolution PNG for the selected card only (plan §8 budget: draw one card at full size), with any posters already loaded. */
export async function renderPng(o: CardOptions, artwork?: PosterArtwork): Promise<Blob> {
  await ensureFonts();
  const P = PRESETS[o.preset];
  const canvas = document.createElement('canvas');
  canvas.width = P.width;
  canvas.height = P.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  paint(ctx, drawingFor({ ...o, t: 1 }), 1, artwork);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  canvas.width = canvas.height = 0; // release the backing store
  if (!blob) throw new Error('PNG encoding failed');
  return blob;
}
