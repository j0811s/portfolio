/** マスコットの表示サイズ（CSS px）。幅 768px 以上は 80、未満は 60 */
export type MascotSize = 80 | 60;

/** 1 ドットの CSS px */
export const DOT_CSS_PX = 2;

/** 1 段階あたりの向きの回転量（rad） */
export const TURN_RAD_PER_STEP = 0.17;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** ビューポートの幅に応じた表示サイズを返す */
export function sizeForViewport(isWide: boolean): MascotSize {
  return isWide ? 80 : 60;
}

/** 1 辺のドット数を返す */
export function cellsFor(size: MascotSize): number {
  return size / DOT_CSS_PX;
}

/** 1 ドットのデバイスピクセル数（整数）を返す */
export function devicePxPerDot(dpr: number): number {
  return Math.max(1, Math.round(DOT_CSS_PX * dpr));
}

/** 正規化した横位置から向きの段階（-2〜2）を返す */
export function turnStep(nx: number): -2 | -1 | 0 | 1 | 2 {
  // + 0 で -0 を 0 にする
  return (clamp(Math.round(nx * 2), -2, 2) + 0) as -2 | -1 | 0 | 1 | 2;
}

/** ポインター位置をマスコット中心からの相対値（-1〜1）に正規化する */
export function normalizePointer(
  px: number,
  py: number,
  rect: { cx: number; cy: number },
  viewport: { w: number; h: number }
): { nx: number; ny: number } {
  return {
    nx: clamp((px - rect.cx) / (viewport.w / 2), -1, 1) + 0,
    ny: clamp((py - rect.cy) / (viewport.h / 2), -1, 1) + 0,
  };
}

/** 正規化したポインター位置から目のずれを返す */
export function eyeOffset(nx: number, ny: number): { x: number; y: number } {
  return { x: nx * 0.045 + 0, y: -ny * 0.035 + 0 };
}
