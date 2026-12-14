/** フッターとマスコットのあいだに残す余白（CSS px） */
const FOOTER_GAP = 20;

/**
 * ページの一番下でフッターが見えているとき、家の高さからさらに持ち上げる量（CSS px）を返す。
 * マスコットの下端がフッターの上端より 20px 上になるまで持ち上げ、フッターのリンクに重ならないようにする。
 * 家がすでにそれより上にあれば持ち上げない。
 * 移動量は整数のデバイスピクセルにそろえる（ドットが画面のピクセルからずれてにじまないように）
 *
 * @param footerTop フッターの上端の位置（getBoundingClientRect().top）。フッターが無ければ null
 * @param viewportHeight 画面の高さ（innerHeight）
 * @param dpr devicePixelRatio
 * @param homeY 家の高さ（画面の下端からキャンバスの下端まで、CSS px）
 */
export function footerLift(
  footerTop: number | null,
  viewportHeight: number,
  dpr: number,
  homeY: number
): number {
  if (footerTop === null) return 0;
  const visible = viewportHeight - footerTop;
  if (visible <= 0) return 0;
  const lift = visible + FOOTER_GAP - homeY;
  if (lift <= 0) return 0;
  return Math.round(lift * dpr) / dpr;
}
