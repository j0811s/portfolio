import { FaceController } from '@/src/features/mascot/libs/faceController';
import type { NaviPose } from '@/src/features/mascot/libs/pose';
import { RobotRenderer } from '@/src/features/mascot/renderer/RobotRenderer';
import { entranceX } from '@/src/features/room/libs/entrance';
import {
  doorGeometry,
  type EntranceFrame,
  type EntranceStage,
  entranceFrame,
  mix,
} from '@/src/features/room/libs/entranceTimeline';
import { layoutRoom } from '@/src/features/room/libs/layout';
import { roomScale } from '@/src/features/room/libs/roomScale';
import { timeOfDayAt } from '@/src/features/room/libs/timeOfDay';
import { paintEntrance } from '@/src/features/room/renderer/entranceArt';
import { RoomArt } from '@/src/features/room/renderer/RoomArt';
import styles from '@/src/features/room/styles/RoomEntrance.module.css';
import { jstClockOf } from '@/src/libs/date/formatJstDate';

/** ナビのキャンバスの 1 辺のドット数（RobotRenderer の size: 80） */
const NAVI_CELLS = 40;
/** ナビが走る床の、画面の下からの高さ（CSS px） */
const FLOOR_FROM_BOTTOM = 20;

/** 左下のマスコットの位置と大きさ（CSS px） */
export type MascotRect = { left: number; top: number; width: number };

export type DoorOverlay = {
  root: HTMLElement;
  /** 今描いている進み具合 */
  frame: () => EntranceFrame;
  draw: (frame: EntranceFrame, lit: boolean) => void;
  /** 奥の部屋を今の時刻の絵にする。本物の部屋と入れ替わるときに犬の場所が飛ばないよう、覆っているあいだ描き続ける */
  drawRoom: () => void;
  setMascot: (rect: MascotRect) => void;
  setNaviVisible: (visible: boolean) => void;
  startNavi: () => void;
  dispose: () => void;
};

const createLayer = <K extends 'div' | 'canvas'>(
  tag: K,
  className: string
): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  el.className = className;
  return el;
};

/**
 * 部屋の高さを決める body の min-height（100svh）。スマホでアドレスバーが縮んでいると innerHeight より低く、
 * innerHeight で描くと、部屋に替わったときに絵がずれる
 */
const pageHeight = (): number =>
  Number.parseFloat(getComputedStyle(document.body).minHeight) || window.innerHeight;

/**
 * ページに重ねる「NAVI ROOM」のドアと、その奥の部屋の絵・ナビ。部屋に入る動きと出る動きが使う。
 * レイアウトが替わっても残るよう、呼び出し側が React の外で body に置く。WebGL2 か 2D のキャンバスが使えなければ null
 */
export function createDoorOverlay(
  initialMascot: MascotRect,
  poseAt: (frame: EntranceFrame, mascotOnLeft: boolean) => NaviPose
): DoorOverlay | null {
  let mascot = initialMascot;
  const header = document.querySelector('[data-global-header]');
  const top = Math.max(0, header?.getBoundingClientRect().bottom ?? 0);
  const width = document.documentElement.offsetWidth;
  const height = pageHeight() - top;
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const scale = roomScale(width, height, window.devicePixelRatio || 1);
  const dot = scale.dotCss;
  const layout = layoutRoom(scale.width, scale.height);
  const stage: EntranceStage = {
    width: width / dot,
    height: height / dot,
    floor: Math.round((height - FLOOR_FROM_BOTTOM) / dot),
  };

  const root = createLayer('div', styles.entrance);
  root.setAttribute('aria-hidden', 'true');
  const view = createLayer('div', styles.view);
  view.style.top = `${top}px`;
  view.style.width = `${width}px`;
  view.style.height = `${height}px`;
  const room = createLayer('div', styles.room);
  const roomCanvas = createLayer('canvas', styles.canvas);
  const door = createLayer('canvas', styles.canvas);
  const navi = createLayer('canvas', styles.navi);
  room.append(roomCanvas);
  navi.style.top = `${top}px`;
  view.append(room, door);
  root.append(view, navi);

  const ctx = door.getContext('2d');
  if (!ctx) return null;
  door.width = scale.fullWidth;
  door.height = scale.fullHeight;
  for (const canvas of [roomCanvas, door]) {
    canvas.style.width = `${scale.fullWidth * dot}px`;
    canvas.style.height = `${scale.fullHeight * dot}px`;
  }

  const art = new RoomArt(roomCanvas);
  const clock = jstClockOf(Date.now());
  const time = timeOfDayAt(clock.hour);
  const drawRoom = () =>
    art.draw(layout, scale, { theme, time }, performance.now() / 1000, clock, []);
  drawRoom();

  const goal = {
    x: scale.originX + entranceX(layout),
    footY: scale.originY + layout.walkY,
  };
  const mascotX = () => (mascot.left + mascot.width / 2) / dot;
  let frame = entranceFrame(0);
  const renderer: RobotRenderer | null = RobotRenderer.create(navi, {
    size: 80,
    pxPerDot: scale.pxPerDot,
    theme,
    reducedMotion: false,
    faces: new FaceController(),
    onFaceChange: () => {},
    pose: () => poseAt(frame, mascotX() < stage.width / 2),
    light: () => {
      const sample = theme === 'dark' && frame.enter > 0 ? art.lightAt() : null;
      if (!sample) return null;
      const x = entranceX(layout) - NAVI_CELLS / 2;
      const y = layout.walkY - (renderer?.footLine() ?? 0);
      return (col, row) => sample(x + col, y + row);
    },
  });
  if (!renderer) return null;

  const placeNavi = (roomScaleNow: number, roomCenterY: number) => {
    const foot = renderer.footLine();
    const startScale = mascot.width / (NAVI_CELLS * dot);
    const startFootY = (mascot.top - top) / dot + foot * startScale;
    const inRoom = {
      x: stage.width / 2 + (goal.x - stage.width / 2) * roomScaleNow,
      footY: roomCenterY + (goal.footY - stage.height / 2) * roomScaleNow,
    };
    const x = mix(mix(mascotX(), stage.width / 2, frame.run), inRoom.x, frame.enter);
    const footY = mix(mix(startFootY, stage.floor, frame.run), inRoom.footY, frame.enter);
    const size = mix(startScale, roomScaleNow, frame.enter);
    const left = (x - (NAVI_CELLS / 2) * size) * dot;
    const topCss = (footY - foot * size) * dot;
    navi.style.transform = `translate(${left}px, ${topCss}px) scale(${size})`;
  };

  return {
    root,
    frame: () => frame,
    draw: (next, lit) => {
      frame = next;
      const geometry = doorGeometry(stage, frame);
      const { opening } = geometry;
      const { scale: s, centerY } = geometry.room;
      paintEntrance(ctx, frame, geometry, lit);
      room.style.visibility = frame.open > 0 ? 'visible' : 'hidden';
      if (frame.open > 0) drawRoom();
      const clipLeft = Math.max(0, opening.x * dot);
      const clipTop = Math.max(0, opening.y * dot);
      const clipRight = Math.max(0, width - (opening.x + opening.width) * dot);
      const clipBottom = Math.max(0, height - (opening.y + opening.height) * dot);
      room.style.clipPath = `inset(${clipTop}px ${clipRight}px ${clipBottom}px ${clipLeft}px)`;
      const shiftX = (width / 2) * (1 - s);
      const shiftY = centerY * dot - (height / 2) * s;
      roomCanvas.style.transform = `translate(${shiftX}px, ${shiftY}px) scale(${s})`;
      placeNavi(s, centerY);
    },
    drawRoom,
    setMascot: (rect) => {
      mascot = rect;
    },
    setNaviVisible: (visible) => {
      navi.style.visibility = visible ? '' : 'hidden';
    },
    startNavi: () => renderer.start(),
    dispose: () => {
      root.remove();
      renderer.dispose();
    },
  };
}
