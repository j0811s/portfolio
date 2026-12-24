import type { NaviPose } from '@/src/features/mascot/libs/pose';
import { warnOnce } from '@/src/features/mascot/libs/warnOnce';
import { createDoorOverlay } from '@/src/features/room/components/doorOverlay';
import {
  ENTRANCE_MS,
  type EntranceFrame,
  entranceFrame,
  HOLD_MS,
} from '@/src/features/room/libs/entranceTimeline';

const ROOM_PATH = '/room/';
const TOP_PATH = '/';
const FRAME_MS = 50;
/** 入る動きを、この速さで逆に見せる */
const SPEED = 1.25;
/** トップページが出るのと、左下のマスコットが出るのを、それぞれ待つ時間の上限 */
const MAX_WAIT_MS = 3000;
const SKIP_KEYS = ['Escape', 'Enter', ' '];

type Phase = 'leaving' | 'opening' | 'waiting' | 'walking';

let playing = false;

/** ドアから出てきて、マスコットの家へ走る姿 */
const poseAt = (frame: EntranceFrame, mascotOnLeft: boolean): NaviPose => {
  const comingOut = frame.enter > 0 && frame.enter < 1;
  const running = frame.enter === 0 && frame.run > 0 && frame.run < 1;
  const side = mascotOnLeft ? -2 : 2;
  return {
    x: 0,
    y: 0,
    facing: running ? side : 0,
    walking: comingOut || running,
    struggling: false,
    asleep: false,
    lying: false,
    lookAround: false,
    face: null,
    mark: null,
  };
};

/** 部屋の外で最初に出るマスコットの、名目の位置（本物が出たら測り直す） */
const defaultMascotRect = () => {
  const width = window.matchMedia('(min-width: 768px)').matches ? 80 : 60;
  return { left: 20, top: window.innerHeight - 20 - width, width };
};

/** 移った先のページの中身が出ているか（部屋も、読み込み中の表示も残っていない） */
const isPageShown = (): boolean =>
  window.location.pathname !== ROOM_PATH &&
  document.querySelector('[data-navi]') === null &&
  document.querySelector('[data-loading-board]') === null;

/**
 * 部屋を出る動き。部屋の絵で画面を覆って push でページを移り、入る動きを逆に見せる。
 * ナビはドアから出て、左下のマスコットの場所へ走り、本物のマスコットに替わる。
 *
 * WebGL2 が使えないときは何もせず false を返す。再生中なら、今の動きに任せて true を返す
 */
export function playRoomExit(push: () => void): boolean {
  if (playing) return true;
  const overlay = createDoorOverlay(defaultMascotRect(), poseAt);
  if (!overlay) return false;
  const { root } = overlay;
  root.dataset.roomExit = 'leaving' satisfies Phase;

  let phase: Phase = 'leaving';
  let phaseAt = performance.now();
  let mascot: HTMLElement | null = null;
  let lastStep = -1;
  let raf = 0;
  let skipped = false;

  const setPhase = (next: Phase, now: number) => {
    phase = next;
    phaseAt = now;
    root.dataset.roomExit = next;
  };

  const finish = () => {
    cancelAnimationFrame(raf);
    if (mascot) mascot.style.visibility = '';
    playing = false;
    window.removeEventListener('keydown', handleKeyDown, { capture: true });
    window.removeEventListener('popstate', finish);
    window.removeEventListener('resize', finish);
    overlay.dispose();
  };

  /** ページがまだ移っていなければ、移るまで部屋の絵で覆ったままにする（ナビのいない部屋を見せない） */
  const skip = () => {
    if (phase === 'leaving') skipped = true;
    else finish();
  };

  /** ダブルクリックの 2 回目では飛ばさない */
  const handleClick = (event: MouseEvent) => {
    if (event.detail <= 1) skip();
  };

  function handleKeyDown(event: KeyboardEvent): void {
    event.stopImmediatePropagation();
    if (!SKIP_KEYS.includes(event.key)) return;
    event.preventDefault();
    if (!event.repeat) skip();
  }

  /** 入る動きの ms の時点の絵を描く */
  const drawAt = (ms: number) => {
    const step = Math.ceil(ms / FRAME_MS);
    if (step === lastStep) return;
    lastStep = step;
    const frame = entranceFrame(step * FRAME_MS);
    overlay.setNaviVisible(frame.enter < 1);
    overlay.draw(frame, step * FRAME_MS >= HOLD_MS);
  };

  const step = (now: number) => {
    const elapsed = now - phaseAt;
    switch (phase) {
      case 'leaving':
        if (isPageShown()) {
          // ログインの期限が切れていてログイン画面に移った、など
          if (skipped || window.location.pathname !== TOP_PATH) finish();
          else setPhase('opening', now);
        } else if (elapsed >= MAX_WAIT_MS) {
          warnOnce(
            'room-exit-timeout',
            'トップページが出るのを待ちきれず、部屋を出る動きを終えます'
          );
          finish();
        }
        return;
      case 'opening': {
        const ms = Math.max(HOLD_MS, ENTRANCE_MS - elapsed * SPEED);
        drawAt(ms);
        if (ms === HOLD_MS) setPhase('waiting', now);
        return;
      }
      case 'waiting': {
        const rect = mascot?.querySelector('canvas')?.getBoundingClientRect();
        if (mascot?.dataset.state === 'ready' && rect?.width) {
          overlay.setMascot(rect);
          setPhase('walking', now);
        } else if (mascot?.dataset.state === 'unsupported' || elapsed >= MAX_WAIT_MS) finish();
        return;
      }
      case 'walking': {
        const ms = HOLD_MS - elapsed * SPEED;
        if (ms <= 0) finish();
        else drawAt(ms);
      }
    }
  };

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    if (!mascot) {
      mascot = document.querySelector<HTMLElement>('[data-mascot]');
      if (mascot) mascot.style.visibility = 'hidden';
    }
    try {
      step(now);
    } catch (error) {
      finish();
      throw error;
    }
  };

  playing = true;
  try {
    document.body.append(root);
    root.addEventListener('click', handleClick);
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('popstate', finish);
    window.addEventListener('resize', finish);
    drawAt(ENTRANCE_MS);
    overlay.startNavi();
    raf = requestAnimationFrame(tick);
  } catch (error) {
    finish();
    throw error;
  }
  push();
  return true;
}
