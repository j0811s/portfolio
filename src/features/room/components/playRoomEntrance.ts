import type { NaviPose } from '@/src/features/mascot/libs/pose';
import { createDoorOverlay } from '@/src/features/room/components/doorOverlay';
import {
  ENTRANCE_MS,
  type EntranceFrame,
  entranceFrame,
  HOLD_MS,
} from '@/src/features/room/libs/entranceTimeline';

const ROOM_PATH = '/room/';
/** 部屋の粗いドット絵に合わせた、コマ送りの間隔 */
const FRAME_MS = 50;
const LAMP_BLINK_MS = 400;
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

  const overlay = createDoorOverlay(mascotRect, poseAt);
  if (!overlay) return false;
  const { root, draw } = overlay;
  root.dataset.roomEntrance = 'walking' satisfies Phase;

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
    mascot.style.visibility = '';
    playing = false;
    window.removeEventListener('keydown', handleKeyDown, { capture: true });
    window.removeEventListener('popstate', finish);
    window.removeEventListener('resize', arrive);
    overlay.dispose();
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
      draw(entranceFrame(ENTRANCE_MS), true);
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
      overlay.drawRoom();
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
    draw(entranceFrame(Math.floor(ms / FRAME_MS) * FRAME_MS), lit);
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
    draw(entranceFrame(0), false);
    overlay.startNavi();
    raf = requestAnimationFrame(tick);
  } catch (error) {
    finish();
    throw error;
  }
  return true;
}
