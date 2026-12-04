/**
 * Launch presets (plan §4). Safe areas are design margins to validate against real Instagram and
 * Facebook previews. Output pixels never depend on the viewer's screen.
 */

export type PresetId = 'story' | 'portrait' | 'square';

export interface Preset {
  id: PresetId;
  label: string;
  ratio: string;
  use: string;
  width: number;
  height: number;
  /** Content box inside the safe margins. */
  box: { x: number; y: number; w: number; h: number };
}

const box = (w: number, h: number, mx: number, my: number) => ({ x: mx, y: my, w: w - mx * 2, h: h - my * 2 });

export const PRESETS: Record<PresetId, Preset> = {
  // Stories keep the slate and scrubber near the edges and the content in the middle, so a story's
  // own header and reply bar only ever cover decoration.
  story: { id: 'story', label: 'Story', ratio: '9:16', use: 'Instagram or Facebook story', width: 1080, height: 1920, box: box(1080, 1920, 80, 120) },
  portrait: { id: 'portrait', label: 'Portrait feed', ratio: '4:5', use: 'Feed post', width: 1080, height: 1350, box: box(1080, 1350, 72, 72) },
  square: { id: 'square', label: 'Square feed', ratio: '1:1', use: 'Feed post', width: 1080, height: 1080, box: box(1080, 1080, 72, 72) },
};

export const PRESET_ORDER: PresetId[] = ['story', 'portrait', 'square'];

/** Meaningful labels never go below this size at 1080-wide output. */
export const TEXT_FLOOR = 36;

/** Bump when layout output changes, so cached images are invalidated. */
export const LAYOUT_VERSION = 3;
