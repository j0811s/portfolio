import { FaceController } from '@/src/features/mascot/libs/faceController';
import type { NaviPose } from '@/src/features/mascot/libs/pose';
import { RobotRenderer } from '@/src/features/mascot/renderer/RobotRenderer';
import { entranceX } from '@/src/features/room/libs/entrance';
import {
  doorGeometry,
  ENTRANCE_MS,
  type EntranceFrame,
  type EntranceStage,
  entranceFrame,
  HOLD_MS,
  mix,
} from '@/src/features/room/libs/entranceTimeline';
import { layoutRoom } from '@/src/features/room/libs/layout';
import { roomScale } from '@/src/features/room/libs/roomScale';
import { timeOfDayAt } from '@/src/features/room/libs/timeOfDay';
import { paintEntrance } from '@/src/features/room/renderer/entranceArt';
import { RoomArt } from '@/src/features/room/renderer/RoomArt';
import styles from '@/src/features/room/styles/RoomEntrance.module.css';
import { jstClockOf } from '@/src/libs/date/formatJstDate';

const ROOM_PATH = '/room/';
/** ナビのキャンバスの 1 辺のドット数（RobotRenderer の size: 80） */
const NAVI_CELLS = 40;
/** 部屋の粗いドット絵に合わせた、コマ送りの間隔 */
const FRAME_MS = 50;
const LAMP_BLINK_MS = 400;
/** ナビが走る床の、画面の下からの高さ（CSS px） */
const FLOOR_FROM_BOTTOM = 20;
/** ドアの前で部屋のコードを待つ時間と、移ったあとに部屋のナビが出るのを待つ時間の上限 */
const MAX_WAIT_MS = 3000;
const SKIP_KEYS = ['Escape', 'Enter', ' '];

type Phase = 'walking' | 'waiting' | 'entering' | 'arrived';

let playing = false;

const poseAt = (frame: EntranceFrame, towardRight: boolean): NaviPose => {
  const running = frame.run > 0 && frame.run < 1;
  const entering = frame.enter > 0 && frame.enter < 1;
  const side = towardRight ? 2 : -2;
  const facing = frame.enter >= 1 ? null : frame.run >= 1 ? 'back' : side;
  return {
    x: 0,
    y: 0,
    facing,
    walking: running || entering,
    struggling: false,
    asleep: false,
    lying: false,
    lookAround: false,
    face: null,
    mark: null,
  };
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
 * ナビがドアを開けて部屋に入る動きを、今のページに重ねて見せる。ドアの中が画面を覆ったら push でページを移り、
 * 部屋のナビが出るまで同じ絵を見せてから外す。レイアウトが替わっても残るよう、React の外で body に置く。
 *
 * 始められないとき（マスコットがいない・WebGL2 が使えない）は false を返す。再生中なら、今の動きに任せて true を返す
 */
export function playRoomEntrance(push: () => void): boolean {
  if (playing) return true;
  const mascot = document.querySelector<HTMLElement>('[data-mascot][data-state="ready"]');
  const mascotRect = mascot?.querySelector('canvas')?.getBoundingClientRect();
  if (!mascot || !mascotRect?.width) return false;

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
  root.dataset.roomEntrance = 'walking' satisfies Phase;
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
  if (!ctx) return false;
  door.width = scale.fullWidth;
  door.height = scale.fullHeight;
  for (const canvas of [roomCanvas, door]) {
    canvas.style.width = `${scale.fullWidth * dot}px`;
    canvas.style.height = `${scale.fullHeight * dot}px`;
  }

  const art = new RoomArt(roomCanvas);
  const clock = jstClockOf(Date.now());
  art.draw(layout, scale, { theme, time: timeOfDayAt(clock.hour) }, null, clock, []);

  const goal = {
    x: scale.originX + entranceX(layout),
    footY: scale.originY + layout.walkY,
  };
  const startX = (mascotRect.left + mascotRect.width / 2) / dot;
  let frame = entranceFrame(0);
  const renderer: RobotRenderer | null = RobotRenderer.create(navi, {
    size: 80,
    pxPerDot: scale.pxPerDot,
    theme,
    reducedMotion: false,
    faces: new FaceController(),
    onFaceChange: () => {},
    pose: () => poseAt(frame, startX < stage.width / 2),
    light: () => {
      const sample = theme === 'dark' && frame.enter > 0 ? art.lightAt() : null;
      if (!sample) return null;
      const x = entranceX(layout) - NAVI_CELLS / 2;
      const y = layout.walkY - (renderer?.footLine() ?? 0);
      return (col, row) => sample(x + col, y + row);
    },
  });
  if (!renderer) return false;

  const placeNavi = (roomScaleNow: number, roomCenterY: number) => {
    const foot = renderer.footLine();
    const startScale = mascotRect.width / (NAVI_CELLS * dot);
    const startFootY = (mascotRect.top - top) / dot + foot * startScale;
    const inRoom = {
      x: stage.width / 2 + (goal.x - stage.width / 2) * roomScaleNow,
      footY: roomCenterY + (goal.footY - stage.height / 2) * roomScaleNow,
    };
    const x = mix(mix(startX, stage.width / 2, frame.run), inRoom.x, frame.enter);
    const footY = mix(mix(startFootY, stage.floor, frame.run), inRoom.footY, frame.enter);
    const size = mix(startScale, roomScaleNow, frame.enter);
    const left = (x - (NAVI_CELLS / 2) * size) * dot;
    const topCss = (footY - foot * size) * dot;
    navi.style.transform = `translate(${left}px, ${topCss}px) scale(${size})`;
  };

  const draw = (lit: boolean) => {
    const geometry = doorGeometry(stage, frame);
    const { opening } = geometry;
    const { scale: s, centerY } = geometry.room;
    paintEntrance(ctx, frame, geometry, lit);
    room.style.visibility = frame.open > 0 ? 'visible' : 'hidden';
    const clipLeft = Math.max(0, opening.x * dot);
    const clipTop = Math.max(0, opening.y * dot);
    const clipRight = Math.max(0, width - (opening.x + opening.width) * dot);
    const clipBottom = Math.max(0, height - (opening.y + opening.height) * dot);
    room.style.clipPath = `inset(${clipTop}px ${clipRight}px ${clipBottom}px ${clipLeft}px)`;
    const shiftX = (width / 2) * (1 - s);
    const shiftY = centerY * dot - (height / 2) * s;
    roomCanvas.style.transform = `translate(${shiftX}px, ${shiftY}px) scale(${s})`;
    placeNavi(s, centerY);
  };

  const startPath = window.location.pathname;
  const startedAt = performance.now();
  let roomLoaded = false;
  let waited = 0;
  let holdSince: number | null = null;
  let arrivedAt: number | null = null;
  let lastStep = -1;
  let raf = 0;

  const setPhase = (phase: Phase) => {
    if (root.dataset.roomEntrance !== phase) root.dataset.roomEntrance = phase;
  };

  const finish = () => {
    cancelAnimationFrame(raf);
    root.remove();
    mascot.style.visibility = '';
    playing = false;
    window.removeEventListener('keydown', handleKeyDown, { capture: true });
    window.removeEventListener('popstate', finish);
    window.removeEventListener('resize', arrive);
    renderer.dispose();
  };

  /** 部屋の絵で画面を覆って、ページを移る。飛ばしたときも同じ。先にほかのページへ移っていたら、動きだけを終える */
  function arrive(): void {
    if (arrivedAt !== null) return;
    if (window.location.pathname !== startPath) {
      finish();
      return;
    }
    arrivedAt = performance.now();
    try {
      frame = entranceFrame(ENTRANCE_MS);
      draw(true);
    } finally {
      setPhase('arrived');
      push();
    }
  }

  /** ダブルクリックの 2 回目では飛ばさない */
  const handleClick = (event: MouseEvent) => {
    if (event.detail <= 1) arrive();
  };

  function handleKeyDown(event: KeyboardEvent): void {
    // 重ね絵の下にもう部屋があると、矢印キーでナビが歩いてしまうため、ほかのキーも届けない
    event.stopImmediatePropagation();
    if (!SKIP_KEYS.includes(event.key)) return;
    event.preventDefault();
    if (!event.repeat) arrive();
  }

  const handOver = (now: number, since: number) => {
    const state = document.querySelector<HTMLElement>('[data-navi]')?.dataset.navi;
    const { pathname } = window.location;
    const elsewhere = pathname !== startPath && pathname !== ROOM_PATH;
    const ready = state === 'ready' || state === 'unsupported';
    if (ready || elsewhere || now - since >= MAX_WAIT_MS) finish();
  };

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    if (arrivedAt !== null) {
      handOver(now, arrivedAt);
      return;
    }
    let ms = now - startedAt - waited;
    let lit = ms >= HOLD_MS;
    if (ms >= HOLD_MS && !roomLoaded) {
      holdSince ??= now;
      const held = now - holdSince;
      if (held >= MAX_WAIT_MS) roomLoaded = true;
      lit = Math.floor(held / LAMP_BLINK_MS) % 2 === 0;
      ms = HOLD_MS;
      setPhase('waiting');
    } else if (holdSince !== null) {
      waited += now - holdSince;
      holdSince = null;
      ms = now - startedAt - waited;
    }
    if (ms >= ENTRANCE_MS) {
      arrive();
      return;
    }
    if (ms > HOLD_MS) setPhase('entering');
    const step = Math.floor(ms / FRAME_MS) * 2 + (lit ? 1 : 0);
    if (step === lastStep) return;
    lastStep = step;
    frame = entranceFrame(Math.floor(ms / FRAME_MS) * FRAME_MS);
    draw(lit);
  };

  playing = true;
  import('@/src/features/room/components/Room')
    // 読み込めなくても、移った先のページが同じ失敗を扱う
    .catch(() => {})
    .finally(() => {
      roomLoaded = true;
    });
  try {
    document.body.append(root);
    mascot.style.visibility = 'hidden';
    root.addEventListener('click', handleClick);
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('popstate', finish);
    window.addEventListener('resize', arrive);
    draw(false);
    renderer.start();
    raf = requestAnimationFrame(tick);
  } catch (error) {
    finish();
    throw error;
  }
  return true;
}
