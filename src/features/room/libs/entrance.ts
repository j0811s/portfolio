import type { RoomLayout } from './layout';

/** ドアから入ったナビが立つ位置（部屋のドット）。重ね絵と部屋で同じ場所にする */
export const entranceX = (layout: RoomLayout): number =>
  Math.round((layout.minX + layout.maxX) / 2);

/** 部屋に入る動きの重ね絵が出ているか */
export const isEntering = (): boolean => document.querySelector('[data-room-entrance]') !== null;
