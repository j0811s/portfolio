import type { Theme } from '@/src/features/theme';

/** マスコットの配色 */
export type MascotPalette = {
  body: string;
  dark: string;
  screen: string;
  glow: string;
};

const PALETTES: Record<Theme, MascotPalette> = {
  light: { body: '#c9ccd3', dark: '#3d3f47', screen: '#23252b', glow: '#ff8a1f' },
  dark: { body: '#b4b8c0', dark: '#5a5d66', screen: '#111214', glow: '#5fb8ec' },
};

/** テーマに応じた配色を返す */
export function paletteFor(theme: Theme): MascotPalette {
  return PALETTES[theme];
}
