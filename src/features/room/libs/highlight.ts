import type { FurnitureId } from './layout';
import type { RoomPose } from './roomController';

/** ナビが今使っている家具（座って調べている・眠っている）。もう一度調べても何も起きない */
const inUse = (pose: RoomPose): FurnitureId | null => {
  if (pose.state === 'sleeping') return 'bed';
  if (pose.panel === 'pc') return 'desk';
  if (pose.panel === 'skills') return 'shelf';
  return null;
};

/**
 * 縁取る家具。ナビが前に立っている家具（pose.near）と、指している家具（マウス・上のボタン）のすべて。
 * 1 つに絞ると、マウスを置いたままキーで歩いたときに、前に立った家具の手がかりが消えるため
 */
export function highlightedFurniture(
  pose: RoomPose,
  pointed: readonly (FurnitureId | null)[]
): FurnitureId[] {
  const used = inUse(pose);
  const ids = new Set<FurnitureId>();
  for (const id of [pose.near, ...pointed]) {
    if (id !== null && id !== used) ids.add(id);
  }
  return [...ids].sort();
}
