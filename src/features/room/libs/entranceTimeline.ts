/** 部屋に入る動きの長さ（待った時間を除く） */
export const ENTRANCE_MS = 1700;
/** 部屋の準備を待つ時刻。ドアは閉じたままで、窓に明かりがついている */
export const HOLD_MS = 560;

const DOOR_WIDTH = 42;
const DOOR_HEIGHT = 64;
const DOOR_FRAME = 3;

/** ある時刻の、それぞれの動きの進み具合（0〜1） */
export type EntranceFrame = {
  /** ドアが下から出てくる */
  pop: number;
  /** ナビがドアの前まで走る */
  run: number;
  lit: boolean;
  open: number;
  /** ナビがドアの奥へ入る */
  enter: number;
  /** ドアへ近づいて、画面が部屋でいっぱいになる */
  zoom: number;
};

/** 重ね絵の大きさと、ナビが走る床の高さ（ドット） */
export type EntranceStage = { width: number; height: number; floor: number };

type Rect = { x: number; y: number; width: number; height: number };

export type DoorGeometry = {
  door: Rect;
  opening: Rect;
  /** ドアの絵の 1 ドットを、重ね絵の何ドットで描くか */
  unit: number;
  /** 部屋の絵の縮尺と、その真ん中の高さ（ドット）。横は重ね絵の真ん中 */
  room: { scale: number; centerY: number };
};

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const progress = (ms: number, from: number, to: number): number =>
  clamp01((ms - from) / (to - from));
const easeInOut = (t: number): number => t * t * (3 - 2 * t);
const easeOut = (t: number): number => 1 - (1 - t) ** 3;
const easeIn = (t: number): number => t ** 3;

export const mix = (from: number, to: number, t: number): number => from + (to - from) * t;

export function entranceFrame(ms: number): EntranceFrame {
  return {
    pop: easeOut(progress(ms, 0, 220)),
    run: easeInOut(progress(ms, 60, 520)),
    lit: ms >= HOLD_MS,
    open: easeInOut(progress(ms, 600, 820)),
    enter: easeInOut(progress(ms, 790, 1080)),
    zoom: easeIn(progress(ms, 1040, ENTRANCE_MS)),
  };
}

/** ドアと、その奥に見える部屋の絵の位置。部屋の絵は、いつも開いた所を埋める大きさにする */
export function doorGeometry(stage: EntranceStage, frame: EntranceFrame): DoorGeometry {
  const { width, height, floor } = stage;
  const fill =
    Math.max(width / (DOOR_WIDTH - DOOR_FRAME * 2), height / (DOOR_HEIGHT - DOOR_FRAME * 2)) * 1.2;
  const zoom = Math.max(1, fill) ** frame.zoom;
  const unit = Math.max(1, Math.round(zoom));
  const doorWidth = Math.round(DOOR_WIDTH * zoom);
  const doorHeight = Math.round(DOOR_HEIGHT * zoom);

  const farScale = Math.min(1, Math.max(DOOR_WIDTH / width, DOOR_HEIGHT / height) * 1.08);
  const scale = Math.min(
    1,
    Math.max(farScale, (doorWidth / width) * 1.02, (doorHeight / height) * 1.02)
  );
  const near = farScale < 1 ? (scale - farScale) / (1 - farScale) : 1;
  const centerY = mix(floor - DOOR_HEIGHT / 2, height / 2, near);

  const x = Math.round((width - doorWidth) / 2);
  const y = Math.round(mix(height + DOOR_HEIGHT, centerY, frame.pop) - doorHeight / 2);
  const border = Math.max(1, Math.round(DOOR_FRAME * zoom));
  return {
    door: { x, y, width: doorWidth, height: doorHeight },
    opening: {
      x: x + border,
      y: y + border,
      width: doorWidth - border * 2,
      height: doorHeight - border,
    },
    unit,
    room: { scale, centerY },
  };
}
