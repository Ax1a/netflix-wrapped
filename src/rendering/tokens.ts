/**
 * Wrapflix design tokens, shared by CSS (mirrored in globals.css) and the canvas renderer.
 *
 * "Season Mode": your year as a TV season. A streaming-black base with a signature red, and five
 * broadcast moods for the episode cards: red carpet, late night, newsprint listings, matinee and
 * signature (the streaming service's own black, red and off-white, with red light at the edges).
 */

export const COLORS = {
  black: '#0B0B0B',
  page: '#141414',
  surface: '#1F1F1F',
  white: '#FFFFFF',
  grey: '#B3B3B3',
  red: '#E50914',
  /** Closed-caption and tungsten-lamp amber. */
  amber: '#FFB547',
  cream: '#F2EADB',
  navy: '#0B1230',
} as const;

/**
 * The story's slide colours: every episode plays on its own full-bleed colour, with the signature
 * red for the pilot and the charts. Ink on each is black or white, whichever reads better.
 */
export const SLIDE = {
  red: '#E50914',
  black: '#0B0B0B',
  cream: '#F4EFE6',
  pink: '#FF4FB0',
  blue: '#2B36F5',
  orange: '#FF6B1F',
  lilac: '#C7B5FF',
  lime: '#D6FF3D',
  green: '#3DDC63',
  amber: '#FFB547',
  ink: '#111111',
  white: '#FFFFFF',
} as const;

/** Condensed marquee lettering: wordmark, slates and big numbers. One weight. */
export const FONT_BRAND = '"Bebas Neue", "Arial Narrow", Impact, sans-serif';
/** A soft, slightly wonky seventies serif, like a TV-guide headline. Upright and italic. */
export const FONT_SERIF = '"Fraunces Variable", Georgia, "Times New Roman", serif';
/** Reading face. */
export const FONT_TEXT = '"Figtree Variable", "Segoe UI", system-ui, -apple-system, sans-serif';
/** Timecodes only. */
export const FONT_MONO = '"Space Mono", ui-monospace, "Cascadia Mono", Menlo, monospace';

export type FontFamily = 'brand' | 'serif' | 'italic' | 'text' | 'mono';

const STACKS: Record<FontFamily, string> = { brand: FONT_BRAND, serif: FONT_SERIF, italic: FONT_SERIF, text: FONT_TEXT, mono: FONT_MONO };

/** Cap height as a fraction of the font size, measured from each face (used to place first baselines). */
export const CAP: Record<FontFamily, number> = { brand: 0.7, serif: 0.7, italic: 0.7, text: 0.7, mono: 0.7 };

export function cssFont(family: FontFamily, weight: number, size: number): string {
  // Bebas Neue ships one weight; Space Mono ships 400 and 700. Never let the browser fake bold.
  const w = family === 'brand' ? 400 : family === 'mono' ? (weight >= 600 ? 700 : 400) : weight;
  return `${family === 'italic' ? 'italic ' : ''}${w} ${Math.round(size)}px ${STACKS[family]}`;
}

export type ThemeId = 'primetime' | 'signature' | 'redcarpet' | 'latenight' | 'listings' | 'matinee';

/**
 * Text keeps 4.5:1 or better against `bg` (big numerals and marks at least 3:1); tile colours are
 * checked against their own surface. `lead` highlights the leader and big numbers, `bar` is an
 * ordinary mark, `accent` is a second highlight, `cut` is the cut-paper shape colour.
 */
export interface Theme {
  id: ThemeId;
  label: string;
  dark: boolean;
  bg: string;
  ink: string;
  inkSoft: string;
  lead: string;
  accent: string;
  bar: string;
  faint: string;
  cut: string;
  /** Inner surface for rows and tiles. */
  tile: string;
  tileInk: string;
  tileSoft: string;
  /** Film grain and vignette strength, 0–1. */
  grain: number;
  vignette: number;
  cover: string;
  /** Coloured light bleeding in from two corners, like a title screen. */
  glow?: string;
}

export const THEMES: Record<ThemeId, Theme> = {
  primetime: {
    id: 'primetime',
    label: 'Prime time',
    dark: true,
    bg: COLORS.black,
    ink: COLORS.white,
    inkSoft: '#B5B5B5',
    lead: COLORS.red,
    accent: COLORS.amber,
    bar: '#5E5E5E',
    faint: '#242424',
    cut: COLORS.red,
    tile: '#1A1A1A',
    tileInk: COLORS.white,
    tileSoft: '#B5B5B5',
    grain: 0.07,
    vignette: 0.55,
    cover: '#141414',
  },
  signature: {
    id: 'signature',
    label: 'Signature red',
    dark: true,
    bg: '#000000',
    ink: '#F5F5F1',
    inkSoft: '#B3B3B3',
    lead: COLORS.red,
    accent: '#B20710',
    bar: '#564D4D',
    faint: '#221F1F',
    cut: COLORS.red,
    tile: '#221F1F',
    tileInk: '#F5F5F1',
    tileSoft: '#B3B3B3',
    grain: 0.05,
    vignette: 0.35,
    cover: '#221F1F',
    glow: '#B20710',
  },
  redcarpet: {
    id: 'redcarpet',
    label: 'Red carpet',
    dark: true,
    bg: '#C40812',
    ink: COLORS.white,
    inkSoft: '#FFD9D6',
    lead: COLORS.black,
    accent: COLORS.amber,
    bar: '#8E040B',
    faint: '#A9060F',
    cut: COLORS.black,
    tile: COLORS.black,
    tileInk: COLORS.white,
    tileSoft: '#C9C9C9',
    grain: 0.08,
    vignette: 0.4,
    cover: '#7A030A',
  },
  latenight: {
    id: 'latenight',
    label: 'Late night',
    dark: true,
    bg: COLORS.navy,
    ink: '#F4F1FF',
    inkSoft: '#A9B2DE',
    lead: COLORS.amber,
    accent: '#7FE3FF',
    bar: '#34407A',
    faint: '#18204A',
    cut: COLORS.amber,
    tile: '#141B42',
    tileInk: '#F4F1FF',
    tileSoft: '#A9B2DE',
    grain: 0.07,
    vignette: 0.5,
    cover: '#0B1230',
  },
  listings: {
    id: 'listings',
    label: 'Listings',
    dark: false,
    bg: COLORS.cream,
    ink: '#141414',
    inkSoft: '#5C5446',
    lead: '#C8101E',
    accent: '#1F3FBF',
    bar: '#B8AA90',
    faint: '#E0D5C0',
    cut: '#C8101E',
    tile: '#141414',
    tileInk: COLORS.cream,
    tileSoft: '#C9C1B2',
    grain: 0.09,
    vignette: 0,
    cover: COLORS.cream,
  },
  matinee: {
    id: 'matinee',
    label: 'Matinee',
    dark: false,
    bg: '#FFB23F',
    ink: '#141414',
    inkSoft: '#5A3400',
    lead: '#B0001A',
    accent: '#141414',
    bar: '#9A5B00',
    faint: '#EE9F2C',
    cut: '#B0001A',
    tile: '#141414',
    tileInk: COLORS.white,
    tileSoft: '#C9C9C9',
    grain: 0.08,
    vignette: 0,
    cover: '#141414',
  },
};

export const THEME_ORDER: ThemeId[] = ['primetime', 'signature', 'redcarpet', 'latenight', 'listings', 'matinee'];
