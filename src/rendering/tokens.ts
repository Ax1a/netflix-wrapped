/**
 * Design tokens shared by CSS (mirrored in globals.css) and the canvas renderer (plan §3 "Color and type").
 */

export const COLORS = {
  charcoal: '#151317',
  cream: '#FFF2D8',
  vermilion: '#FF634D',
  lilac: '#C9B6FF',
} as const;

export const FONT_DISPLAY = '"Barlow Condensed", "Arial Narrow", "Roboto Condensed", sans-serif';
export const FONT_TEXT = '"Bricolage Grotesque Variable", "Segoe UI", system-ui, -apple-system, sans-serif';

export type FontFamily = 'display' | 'text';

export function cssFont(family: FontFamily, weight: number, size: number): string {
  return `${weight} ${Math.round(size)}px ${family === 'display' ? FONT_DISPLAY : FONT_TEXT}`;
}

export type ThemeId = 'auditorium' | 'paper' | 'lilac' | 'vermilion';

/**
 * Each palette keeps text at 4.5:1 or better and data marks at 3:1 or better against the background.
 * `bar` is an ordinary data mark, `lead` highlights the leader, `paper`/`paperInk` colour the ticket.
 */
export interface Theme {
  id: ThemeId;
  label: string;
  bg: string;
  ink: string;
  inkSoft: string;
  accent: string;
  bar: string;
  lead: string;
  faint: string;
  paper: string;
  paperInk: string;
  paperSoft: string;
  cover: [string, string, string, string];
}

export const THEMES: Record<ThemeId, Theme> = {
  auditorium: {
    id: 'auditorium',
    label: 'Auditorium',
    bg: COLORS.charcoal,
    ink: COLORS.cream,
    inkSoft: '#D9CFBF',
    accent: COLORS.vermilion,
    bar: COLORS.lilac,
    lead: COLORS.vermilion,
    faint: 'rgba(255, 242, 216, 0.16)',
    paper: COLORS.cream,
    paperInk: COLORS.charcoal,
    paperSoft: '#5A5360',
    cover: [COLORS.charcoal, COLORS.vermilion, COLORS.lilac, COLORS.cream],
  },
  paper: {
    id: 'paper',
    label: 'Paper',
    bg: COLORS.cream,
    ink: COLORS.charcoal,
    inkSoft: '#4A4450',
    accent: COLORS.vermilion,
    bar: '#6E6676',
    lead: COLORS.charcoal,
    faint: 'rgba(21, 19, 23, 0.14)',
    paper: COLORS.charcoal,
    paperInk: COLORS.cream,
    paperSoft: '#D9CFBF',
    cover: [COLORS.cream, COLORS.charcoal, COLORS.vermilion, COLORS.lilac],
  },
  lilac: {
    id: 'lilac',
    label: 'Lilac',
    bg: COLORS.lilac,
    ink: COLORS.charcoal,
    inkSoft: '#2E2838',
    accent: COLORS.charcoal,
    bar: '#5B4A8A',
    lead: COLORS.charcoal,
    faint: 'rgba(21, 19, 23, 0.16)',
    paper: COLORS.cream,
    paperInk: COLORS.charcoal,
    paperSoft: '#5A5360',
    cover: [COLORS.lilac, COLORS.charcoal, COLORS.cream, COLORS.vermilion],
  },
  vermilion: {
    id: 'vermilion',
    label: 'Vermilion',
    bg: COLORS.vermilion,
    ink: COLORS.charcoal,
    inkSoft: '#2A1512',
    accent: COLORS.charcoal,
    bar: '#6B1D12',
    lead: COLORS.charcoal,
    faint: 'rgba(21, 19, 23, 0.18)',
    paper: COLORS.cream,
    paperInk: COLORS.charcoal,
    paperSoft: '#5A5360',
    cover: [COLORS.vermilion, COLORS.charcoal, COLORS.cream, COLORS.lilac],
  },
};

export const THEME_ORDER: ThemeId[] = ['auditorium', 'paper', 'lilac', 'vermilion'];
