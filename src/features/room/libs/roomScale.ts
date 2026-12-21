// バレル（@/src/features/mascot）ではなく純粋な計算のモジュールから直接読み込む。バレルは MascotClient（next/dynamic）も
// 読み込むため、この計算を使う e2e（Playwright は Node で読み込み、next/dynamic を解決できない）が読み込めなくなる
import { devicePxPerDot } from '@/src/features/mascot/libs/grid';
import { MIN_ROOM, NARROW_BELOW } from './layout';

/**
 * 部屋の大きさの上限（ドット）。広い画面ではドットを増やさず、1 ドットを大きくして（拡大して）見せる。
 * これより大きい部屋は、床が長すぎ・壁が高すぎに見える
 */
export const MAX_ROOM = { width: 480, height: 270 } as const;

/**
 * 拡大して部屋の幅をこれより狭くはしない（ドット）。狭い部屋（スマホ）の配置に切り替わる幅（NARROW_BELOW）にそろえる。
 * 縦に長い画面（スマホ・タブレットの縦向き）で高さに合わせて拡大すると、部屋が狭くなって家具が詰まり、ナビが大きくなりすぎるため。
 * 高さが上限を超える分は、部屋の上下を断面の斜線で埋める
 */
export const MIN_SCALED_WIDTH = NARROW_BELOW;

/** 部屋を描く大きさと位置 */
export type RoomScale = {
  /** 1 ドットのデバイスピクセル数（整数）。ナビもこの大きさで描く */
  pxPerDot: number;
  /** 1 ドットの CSS px（pxPerDot ÷ dpr） */
  dotCss: number;
  /** 部屋（layoutRoom に渡す大きさ。ドット） */
  width: number;
  height: number;
  /** 描く範囲全体を覆うドット数（部屋と、まわりの断面の斜線） */
  fullWidth: number;
  fullHeight: number;
  /** 描く範囲の左上から部屋の左上まで（ドット）。部屋を真ん中に置く */
  originX: number;
  originY: number;
};

/**
 * 描く範囲（CSS px）と dpr から、1 ドットの大きさと部屋の大きさを決める。
 *
 * 1 ドットは、左下のマスコットと同じ devicePxPerDot(dpr) から始めて、部屋が MAX_ROOM に収まるまで 1 デバイスピクセルずつ大きくする
 * （拡大すると部屋の幅が MIN_SCALED_WIDTH、高さが MIN_ROOM の高さを下回るなら、そこで止める）。
 * 部屋は min(範囲 ÷ 1 ドット, MAX_ROOM) で、範囲の真ん中に置く
 */
export function roomScale(areaWidth: number, areaHeight: number, dpr: number): RoomScale {
  const ratio = dpr > 0 && Number.isFinite(dpr) ? dpr : 1;
  const across = (cssPx: number, px: number) => Math.max(0, (cssPx * ratio) / px);
  let pxPerDot = devicePxPerDot(ratio);
  const tooBig = (px: number) =>
    across(areaWidth, px) >= MAX_ROOM.width + 1 || across(areaHeight, px) >= MAX_ROOM.height + 1;
  const fitsAfterGrowing = (px: number) =>
    Math.floor(across(areaWidth, px + 1)) >= MIN_SCALED_WIDTH &&
    Math.floor(across(areaHeight, px + 1)) >= MIN_ROOM.height;
  while (tooBig(pxPerDot) && fitsAfterGrowing(pxPerDot)) pxPerDot++;

  const visibleW = across(areaWidth, pxPerDot);
  const visibleH = across(areaHeight, pxPerDot);
  const width = Math.max(1, Math.min(Math.floor(visibleW), MAX_ROOM.width));
  const height = Math.max(1, Math.min(Math.floor(visibleH), MAX_ROOM.height));
  return {
    pxPerDot,
    dotCss: pxPerDot / ratio,
    width,
    height,
    fullWidth: Math.max(width, Math.ceil(visibleW)),
    fullHeight: Math.max(height, Math.ceil(visibleH)),
    originX: Math.max(0, Math.round((visibleW - width) / 2)),
    originY: Math.max(0, Math.round((visibleH - height) / 2)),
  };
}
