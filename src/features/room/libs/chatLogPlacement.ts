export type Offset = { x: number; y: number };

export type Box = { left: number; top: number; right: number; bottom: number };

/** 長さ size のものを [min, max] に収める先頭の位置。入りきらなければ min にそろえる */
const fitStart = (start: number, size: number, min: number, max: number): number =>
  Math.max(min, Math.min(start, max - size));

/**
 * チャットログを元の位置（base）から offset だけ動かすとき、部屋の内側に収まる動かし方。
 * 部屋より大きければ、見出し（つかむところ）が残るよう左上にそろえる
 */
export function fitInRoom(offset: Offset, base: Box, room: Box): Offset {
  const left = fitStart(base.left + offset.x, base.right - base.left, room.left, room.right);
  const top = fitStart(base.top + offset.y, base.bottom - base.top, room.top, room.bottom);
  return { x: left - base.left, y: top - base.top };
}

type TalkSpotInput = {
  /** ナビの体の中心の x と、歩ける範囲 */
  x: number;
  minX: number;
  maxX: number;
  /** 立っているナビと、頭の上の吹き出しが占める高さ */
  top: number;
  bottom: number;
  /** ログの端から、ナビの中心まで空ける幅 */
  clearance: number;
  log: Box;
};

/**
 * ナビと頭の上の吹き出しがチャットログに重なるとき、重ならずに話せるいちばん近い x（長さの単位は、すべて部屋のドット）。
 * 今の場所で重ならない・ログの左右のどちらにも出てくる場所が無いときは null（今の場所で話す）
 */
export function talkSpot({
  x,
  minX,
  maxX,
  top,
  bottom,
  clearance,
  log,
}: TalkSpotInput): number | null {
  const right = Math.ceil(log.right + clearance);
  const left = Math.floor(log.left - clearance);
  const overlaps = x < right && x > left && log.top < bottom && log.bottom > top;
  if (!overlaps) return null;
  const spots = [right, left].filter((spot) => spot >= minX && spot <= maxX);
  if (spots.length === 0) return null;
  return spots.reduce((best, spot) => (Math.abs(spot - x) < Math.abs(best - x) ? spot : best));
}
