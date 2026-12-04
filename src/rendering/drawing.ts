/**
 * The drawing description shared by the story stage, the studio preview and the PNG export.
 * Coordinates are output pixels.
 */

export interface OpBase {
  alpha?: number;
  dx?: number;
  dy?: number;
}

export type PosterArtwork = ReadonlyMap<string, ImageBitmap>;

export type DrawOp = OpBase &
  (
    | { op: 'rect'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; lineWidth?: number; radius?: number; dash?: number[] }
    | { op: 'circle'; cx: number; cy: number; r: number; fill?: string; stroke?: string; lineWidth?: number }
    | {
        op: 'text';
        x: number;
        y: number;
        text: string;
        font: string;
        fill?: string;
        /** Outlined lettering. Painted under the fill, so half the width shows. */
        stroke?: string;
        lineWidth?: number;
        align?: 'left' | 'center' | 'right';
        /** Rotation in radians around (x, y). */
        angle?: number;
      }
    | { op: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: string; width: number; dash?: number[]; cap?: 'round' | 'butt' }
    /** A rotated shape: cut paper, tape, a frame. The optional shadow is a hard offset copy. */
    | { op: 'sticker'; x: number; y: number; w: number; h: number; fill: string; shadow?: string; angle: number; radius: number; offset: number }
    /** Polyline or polygon from flat [x0, y0, x1, y1, …] points; `smooth` rounds it through the midpoints. */
    | { op: 'path'; points: number[]; closed?: boolean; smooth?: boolean; fill?: string; stroke?: string; lineWidth?: number }
    /** Circular arc from `start` to `end` radians, clockwise, 0 at 12 o'clock. */
    | { op: 'arc'; cx: number; cy: number; r: number; start: number; end: number; stroke: string; lineWidth: number; cap?: 'round' | 'butt' }
    /** Small play triangle pointing right, centred on (cx, cy). */
    | { op: 'play'; cx: number; cy: number; r: number; fill: string }
    | { op: 'cover'; x: number; y: number; w: number; h: number; title: string | null; fill: string; radius: number }
  );

export interface Drawing {
  width: number;
  height: number;
  background: string;
  /** Film grain over everything and a vignette under everything, 0–1; an optional corner glow colour. */
  texture?: { grain: number; vignette: number; glow?: string };
  ops: DrawOp[];
}
