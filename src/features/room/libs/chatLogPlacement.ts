export type Point = { x: number; y: number };

type Size = { width: number; height: number };

type Box = { left: number; top: number; right: number; bottom: number };

/**
 * チャットログの左上（部屋の左上から）を、ログ全体が部屋の内側に収まるように寄せる。
 * 部屋より大きければ、見出し（つかむところ）が残るよう左上にそろえる
 */
export const fitInRoom = (corner: Point, log: Size, room: Size): Point => ({
  x: Math.max(0, Math.min(corner.x, room.width - log.width)),
  y: Math.max(0, Math.min(corner.y, room.height - log.height)),
});

type TalkSpotInput = {
  /** ナビの体の中心の x と、歩ける範囲 */
  x: number;
  minX: number;
  maxX: number;
  /** ナビの体の幅の半分 */
  halfWidth: number;
  /** 立っているナビと、頭の上の吹き出しが占める高さ */
  top: number;
  bottom: number;
  /** 頭の上の吹き出しの幅と、収める範囲。壁際では、吹き出しだけが部屋の内側へ寄る（placeChatPanel） */
  bubble: { width: number; min: number; max: number };
  /** ログとのあいだに空ける幅 */
  gap: number;
  log: Box;
};

/**
 * ナビと頭の上の吹き出しがチャットログに重なるとき、重ならずに話せるいちばん近い x（長さの単位は、すべて部屋のドット）。
 * 今の場所で重ならない・部屋のどこにも出てくる場所が無いときは null（今の場所で話す）
 */
export function talkSpot(input: TalkSpotInput): number | null {
  const { x, minX, maxX, halfWidth, top, bottom, bubble, gap, log } = input;
  if (log.top >= bottom || log.bottom <= top) return null;
  const overlaps = (at: number): boolean => {
    const left = Math.max(bubble.min, Math.min(at - bubble.width / 2, bubble.max - bubble.width));
    const right = left + bubble.width;
    return (
      Math.max(right, at + halfWidth) + gap > log.left &&
      Math.min(left, at - halfWidth) - gap < log.right
    );
  };
  if (!overlaps(x)) return null;
  let best: number | null = null;
  for (let at = Math.ceil(minX); at <= maxX; at++) {
    if (!overlaps(at) && (best === null || Math.abs(at - x) < Math.abs(best - x))) best = at;
  }
  return best;
}
