import type { FurnitureId, Rect, RoomLayout } from './layout';
import { NAVI_HALF_WIDTH } from './layout';
import type { RoomPose } from './roomController';

/** 部屋をクリックしたときにすること */
export type RoomHit =
  /** ナビをクリックした: チャット欄を開く */
  | { kind: 'navi' }
  /** 調べられる家具（机・本棚・レコード・ドア・ベッド）をクリックした: 歩いて行って調べる */
  | { kind: 'examine'; id: FurnitureId }
  /** 床・壁・飾りをクリックした: その x へ歩く */
  | { kind: 'walk'; x: number };

/** 立っているナビの体の高さ（足の下端からアンテナの先まで。ドット） */
const STANDING_HEIGHT = 32;
/** 寝転んだナビの体の範囲（寝転ぶ位置の x から左右へ、マットレスの上面から上へ。ドット） */
const LYING = { left: 16, right: 17, height: 26 } as const;

/** クリックでナビとみなす範囲（部屋のドット） */
export function naviRect(pose: RoomPose): Rect {
  if (pose.lying) {
    return {
      x: pose.x - LYING.left,
      y: pose.footY - LYING.height,
      width: LYING.left + LYING.right,
      height: LYING.height,
    };
  }
  // 椅子に座っているときは、背もたれに隠れた体を除く（背もたれのクリックは机を調べる）
  const top = pose.footY - STANDING_HEIGHT;
  return {
    x: pose.x - NAVI_HALF_WIDTH,
    y: top,
    width: NAVI_HALF_WIDTH * 2,
    height: (pose.coverY ?? pose.footY) - top,
  };
}

const inside = (r: Rect, x: number, y: number): boolean =>
  x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;

/**
 * 部屋のドット（x, y）をクリックしたときにすることを決める。
 * ナビ（見えているときだけ）→ 調べられる家具 → 飾りの家具（その家具の前へ歩く）→ 床・壁（その x へ歩く）の順に見る
 */
export function hitTest(
  layout: RoomLayout,
  pose: RoomPose,
  x: number,
  y: number,
  naviVisible: boolean
): RoomHit {
  if (naviVisible && inside(naviRect(pose), x, y)) return { kind: 'navi' };
  for (const f of layout.furniture) {
    if (f.action !== null && inside(f, x, y)) return { kind: 'examine', id: f.id };
  }
  for (const f of layout.furniture) {
    if (f.action === null && inside(f, x, y)) return { kind: 'walk', x: f.spotX };
  }
  return { kind: 'walk', x: Math.round(x) };
}
