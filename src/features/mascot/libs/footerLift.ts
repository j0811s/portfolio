/**
 * ページの一番下でフッターが見えている高さ（CSS px）を返す。
 * マスコットをこの分だけ持ち上げて、フッターのリンクに重ならないようにする。
 * 移動量は整数のデバイスピクセルにそろえる（ドットが画面のピクセルからずれてにじまないように）
 *
 * @param footerTop フッターの上端の位置（getBoundingClientRect().top）。フッターが無ければ null
 * @param viewportHeight 画面の高さ（innerHeight）
 * @param dpr devicePixelRatio
 */
export function footerLift(footerTop: number | null, viewportHeight: number, dpr: number): number {
  if (footerTop === null) return 0;
  const visible = viewportHeight - footerTop;
  if (visible <= 0) return 0;
  return Math.round(visible * dpr) / dpr;
}
