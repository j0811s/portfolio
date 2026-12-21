import type { NaviPose } from './pose';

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

/** 体の回し方。step は横向きの段階（正面・背中は 0）、rotY は体を回す角度（rad）、back は背中を見せる（顔の画面を描かない） */
export type BodyTurn = { step: -2 | -1 | 0 | 1 | 2; rotY: number; back: boolean };

/**
 * 姿と視線の横位置（−1〜1）から、体の回し方を決める。寝転ぶときは正面のまま倒す。
 * 背中は、眠っている・動きを減らす設定（still）でも見せる（座った姿が設定で変わらないように）。
 * ほかの向きは、still なら正面、決まった向きが無ければ視線の方を向く
 */
export function bodyTurn(
  pose: Pick<NaviPose, 'facing' | 'lying'>,
  nx: number,
  still: boolean
): BodyTurn {
  if (pose.lying) return { step: 0, rotY: 0, back: false };
  if (pose.facing === 'back') return { step: 0, rotY: Math.PI, back: true };
  const step = still ? 0 : (pose.facing ?? turnStep(nx));
  return { step, rotY: step * TURN_RAD_PER_STEP, back: false };
}

/** 中心からの距離を、その側の画面の端までの距離で割って −1〜1 にする（端までの距離が 0 なら 0） */
const normalizeAxis = (delta: number, before: number, after: number): number => {
  const span = delta < 0 ? before : after;
  if (span <= 0) return 0;
  // + 0 で -0 を 0 にする
  return clamp(delta / span, -1, 1) + 0;
};

/**
 * ポインター位置をマスコット中心からの相対値（-1〜1）に正規化する
 *
 * 左右（上下）で、それぞれの側の画面の端までの距離で割る。左下の隅に置くと左側は数十 px しか無く、
 * 画面の幅の半分で割ると左を向けないため
 */
export function normalizePointer(
  px: number,
  py: number,
  rect: { cx: number; cy: number },
  viewport: { w: number; h: number }
): { nx: number; ny: number } {
  return {
    nx: normalizeAxis(px - rect.cx, rect.cx, viewport.w - rect.cx),
    ny: normalizeAxis(py - rect.cy, rect.cy, viewport.h - rect.cy),
  };
}

/** 正規化したポインター位置から目のずれを返す */
export function eyeOffset(nx: number, ny: number): { x: number; y: number } {
  return { x: nx * 0.045 + 0, y: -ny * 0.035 + 0 };
}
