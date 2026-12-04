/**
 * The drawing description shared by the story stage, the studio preview and the PNG export
 * (plan §4 "Rendering and sharing"). Coordinates are output pixels.
 */

export interface OpBase {
  alpha?: number;
  dx?: number;
  dy?: number;
}

export type Palette4 = [string, string, string, string];

export type DrawOp = OpBase &
  (
    | { op: 'rect'; x: number; y: number; w: number; h: number; fill: string; radius?: number }
    | { op: 'circle'; cx: number; cy: number; r: number; fill?: string; stroke?: string; lineWidth?: number }
    | { op: 'text'; x: number; y: number; text: string; font: string; fill: string; align?: 'left' | 'center' | 'right' }
    | { op: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: string; width: number; dash?: number[] }
    | {
        op: 'ticket';
        x: number;
        y: number;
        w: number;
        h: number;
        fill: string;
        vertical: boolean;
        /** Offset of the perforation from the left (horizontal) or top (vertical) edge. */
        perf: number;
        notch: number;
        perfColor: string;
        torn: boolean;
        /** Draw only one side of the perforation (used to animate the two halves). */
        part?: 'main' | 'stub';
        /** Hide the dashed perforation line (tiny icon tickets). */
        plain?: boolean;
      }
    | { op: 'cover'; x: number; y: number; w: number; h: number; seed: number; generic: boolean; palette: Palette4; radius: number }
    | { op: 'glow'; cx: number; cy: number; r: number; color: string; strength: number }
  );

export interface Drawing {
  width: number;
  height: number;
  background: string;
  ops: DrawOp[];
}
