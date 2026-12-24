import type { FurnitureId } from './layout';
import type { RoomPose } from './roomController';

/**
 * 縁取る家具。ナビが前に立っている家具（pose.near）と、指している家具（マウス・上のボタン）のすべて。今使っている家具は除く。
 * 1 つに絞ると、マウスを置いたままキーで歩いたときに、前に立った家具の手がかりが消えるため
 */
export function highlightedFurniture(
  pose: RoomPose,
  pointed: readonly (FurnitureId | null)[]
): FurnitureId[] {
  const ids = new Set<FurnitureId>();
  for (const id of [pose.near, ...pointed]) {
    if (id !== null && id !== pose.using) ids.add(id);
  }
  return [...ids].sort();
}
