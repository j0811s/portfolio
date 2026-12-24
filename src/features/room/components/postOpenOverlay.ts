import { warnOnce } from '@/src/features/mascot/libs/warnOnce';
import { isPageShown } from '@/src/features/room/libs/pageShown';
import type { Rect } from '@/src/features/room/libs/postOpenTimeline';
import { type RoomScale, roomScale } from '@/src/features/room/libs/roomScale';
import styles from '@/src/features/room/styles/PostOpen.module.css';

const FRAME_MS = 50;
const MAX_WAIT_MS = 3000;
const SKIP_KEYS = ['Escape', 'Enter', ' '];

/** ms はこの段に入ってからの時間、clock は動きを始めてからの時間 */
type Draw = (ms: number, clock: number) => void;
type Step<Phase extends string> = { phase: Phase; ms: number; draw: Draw };

export type PostOpenScene = {
  /** 部屋の絵が見えているあいだの段 */
  leaving: Step<'zooming' | 'covering'>;
  /** 部屋の絵を外すときに片付ける。直後に描く次の段が、画面全体を覆う */
  leaveRoom?: () => void;
  covered: readonly Step<'typing'>[];
  drawWaiting: Draw;
  reveal: Step<'sharpening' | 'clearing'> & { prepare: (postPage: HTMLElement) => void };
};

export type PostOpenOverlay = {
  root: HTMLElement;
  frame: HTMLElement;
  room: HTMLElement;
  area: DOMRect;
  view: Rect;
  scale: RoomScale;
};

export type PostOpenResult = 'started' | 'alreadyPlaying' | 'unsupported';

type PostOpenRequest = {
  stage: HTMLElement;
  push: () => void;
  createScene: (overlay: PostOpenOverlay) => PostOpenScene | null;
};

let playing = false;

const isRepeatedClick = (event: MouseEvent): boolean => event.detail > 1;

const findPostPage = (): HTMLElement | null => {
  const main = document.querySelector('main');
  return main?.querySelector('article h1') ? main : null;
};

export const createCanvas = (width: number, height: number): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.className = styles.canvas;
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

/** 今の絵のまま複製する（cloneNode はキャンバスの中身を写さない） */
const cloneWithPixels = (source: HTMLElement): HTMLElement => {
  const copy = source.cloneNode(true) as HTMLElement;
  const originals = source.querySelectorAll('canvas');
  for (const [i, canvas] of copy.querySelectorAll('canvas').entries()) {
    const original = originals[i];
    if (original.width > 0 && original.height > 0)
      canvas.getContext('2d')?.drawImage(original, 0, 0);
  }
  return copy;
};

const createOverlay = (stage: HTMLElement): PostOpenOverlay => {
  const area = stage.getBoundingClientRect();
  const view: Rect = {
    x: area.left,
    y: area.top,
    width: Math.ceil(area.width),
    height: Math.ceil(Math.max(area.height, window.innerHeight - area.top)),
  };
  const root = document.createElement('div');
  root.className = styles.overlay;
  root.setAttribute('aria-hidden', 'true');
  const frame = document.createElement('div');
  frame.className = styles.view;
  Object.assign(frame.style, {
    left: `${view.x}px`,
    top: `${view.y}px`,
    width: `${view.width}px`,
    height: `${view.height}px`,
  });
  const room = document.createElement('div');
  room.className = styles.room;
  room.style.height = `${area.height}px`;
  room.append(cloneWithPixels(stage));
  room.querySelector('[data-near]')?.remove();
  frame.append(room);
  root.append(frame);
  const scale = roomScale(area.width, area.height, window.devicePixelRatio || 1);
  return { root, frame, room, area, view, scale };
};

export function playPostOpenOverlay({ stage, push, createScene }: PostOpenRequest): PostOpenResult {
  if (playing) return 'alreadyPlaying';
  const overlay = createOverlay(stage);
  const scene = createScene(overlay);
  if (!scene) return 'unsupported';
  const { root, room } = overlay;
  const { leaving, covered, reveal } = scene;
  const waiting = { phase: 'waiting', ms: MAX_WAIT_MS, draw: scene.drawWaiting } as const;
  const steps = [leaving, ...covered, waiting, reveal];

  const startedAt = performance.now();
  let current: (typeof steps)[number] = leaving;
  let currentAt = startedAt;
  let lastFrame = 0;
  let raf = 0;
  let skipped = false;

  const enter = (next: (typeof steps)[number], now: number) => {
    const clock = now - startedAt;
    if (current === leaving && next !== leaving) {
      room.remove();
      scene.leaveRoom?.();
    }
    current = next;
    currentAt = now;
    lastFrame = 0;
    root.dataset.postOpen = next.phase;
    next.draw(0, clock);
  };

  const finish = () => {
    cancelAnimationFrame(raf);
    playing = false;
    window.removeEventListener('keydown', handleKeyDown, { capture: true });
    window.removeEventListener('popstate', finish);
    window.removeEventListener('resize', finish);
    root.remove();
  };

  const skip = () => {
    if (current === reveal) {
      finish();
      return;
    }
    skipped = true;
    if (current !== waiting) enter(waiting, performance.now());
  };

  const handleClick = (event: MouseEvent) => {
    if (!isRepeatedClick(event)) skip();
  };

  function handleKeyDown(event: KeyboardEvent): void {
    event.stopImmediatePropagation();
    if (!SKIP_KEYS.includes(event.key)) return;
    event.preventDefault();
    if (!event.repeat) skip();
  }

  const revealPost = (now: number) => {
    const postPage = findPostPage();
    if (skipped || !postPage) {
      finish();
      return;
    }
    reveal.prepare(postPage);
    enter(reveal, now);
  };

  const step = (now: number) => {
    if (current === waiting && isPageShown()) {
      revealPost(now);
      return;
    }
    const elapsed = Math.max(0, now - currentAt);
    if (elapsed >= current.ms) {
      if (current === waiting)
        warnOnce('post-open-timeout', '記事が出るのを待ちきれず、投稿を開く動きを終えます');
      if (current === waiting || current === reveal) finish();
      else enter(steps[steps.indexOf(current) + 1], now);
      return;
    }
    const frame = Math.floor(elapsed / FRAME_MS);
    if (frame === lastFrame) return;
    lastFrame = frame;
    current.draw(frame * FRAME_MS, now - startedAt);
  };

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    try {
      step(now);
    } catch (error) {
      finish();
      warnOnce('post-open', `投稿を開く動きを途中で終えます: ${String(error)}`);
    }
  };

  playing = true;
  try {
    document.body.append(root);
    root.addEventListener('click', handleClick);
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('popstate', finish);
    window.addEventListener('resize', finish);
    enter(leaving, startedAt);
    raf = requestAnimationFrame(tick);
  } catch (error) {
    finish();
    throw error;
  }
  push();
  return 'started';
}
