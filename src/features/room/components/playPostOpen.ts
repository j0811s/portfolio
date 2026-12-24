import { warnOnce } from '@/src/features/mascot/libs/warnOnce';
import { layoutRoom } from '@/src/features/room/libs/layout';
import { isPageShown } from '@/src/features/room/libs/pageShown';
import {
  type Rect,
  SHARPEN_MS,
  sharpenFrame,
  TYPE_MS,
  ZOOM_MS,
  zoomFrame,
} from '@/src/features/room/libs/postOpenTimeline';
import { roomScale } from '@/src/features/room/libs/roomScale';
import {
  collectShapes,
  DotPage,
  type Paper,
  paintVeil,
  parseRgb,
} from '@/src/features/room/renderer/dotPage';
import { monitorScreenOf } from '@/src/features/room/renderer/paint';
import styles from '@/src/features/room/styles/PostOpen.module.css';

const FRAME_MS = 50;
const BLINK_MS = 400;
const MAX_WAIT_MS = 3000;
const SKIP_KEYS = ['Escape', 'Enter', ' '];
const COLUMN = { width: 800, margin: 20 };

type Phase = 'zooming' | 'typing' | 'waiting' | 'sharpening';

type PostOpenTarget = {
  stage: HTMLElement;
  panel: HTMLElement;
  title: string;
  push: () => void;
};

type PostOpenResult = 'started' | 'alreadyPlaying' | 'unsupported';

const isRepeatedClick = (event: MouseEvent): boolean => event.detail > 1;

const findPostPage = (): HTMLElement | null => {
  const main = document.querySelector('main');
  return main?.querySelector('article h1') ? main : null;
};

let playing = false;

const createCanvas = (width: number, height: number, className: string): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.className = className;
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

const readPaper = (): Paper => {
  const { backgroundColor, color } = getComputedStyle(document.body);
  return {
    back: parseRgb(backgroundColor) ?? [255, 255, 255],
    ink: parseRgb(color) ?? [0, 0, 0],
  };
};

const wrapTitle = (ctx: CanvasRenderingContext2D, title: string, width: number): string[] => {
  const lines = [''];
  for (const char of title) {
    const line = lines[lines.length - 1];
    if (line !== '' && ctx.measureText(line + char).width > width) lines.push(char);
    else lines[lines.length - 1] = line + char;
  }
  return lines;
};

export function playPostOpen({ stage, panel, title, push }: PostOpenTarget): PostOpenResult {
  if (playing) return 'alreadyPlaying';
  const area = stage.getBoundingClientRect();
  const view: Rect = {
    x: area.left,
    y: area.top,
    width: Math.ceil(area.width),
    height: Math.ceil(Math.max(area.height, window.innerHeight - area.top)),
  };
  const scale = roomScale(area.width, area.height, window.devicePixelRatio || 1);
  const dot = scale.dotCss;
  const monitor = monitorScreenOf(layoutRoom(scale.width, scale.height));
  const screen: Rect = {
    x: (scale.originX + monitor.x) * dot,
    y: (scale.originY + monitor.y) * dot,
    width: monitor.width * dot,
    height: monitor.height * dot,
  };

  const veil = createCanvas(
    Math.ceil(view.width / dot),
    Math.ceil(view.height / dot),
    styles.canvas
  );
  veil.style.width = `${veil.width * dot}px`;
  const page = createCanvas(view.width, view.height, styles.canvas);
  const veilCtx = veil.getContext('2d');
  const pageCtx = page.getContext('2d');
  const layerCtx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!veilCtx || !pageCtx || !layerCtx) return 'unsupported';
  page.hidden = true;

  const paper = readPaper();
  const dots = new DotPage(pageCtx, layerCtx, paper);
  const size = Math.min(36, Math.max(28, 24.7 + document.documentElement.clientWidth * 0.00884));
  const font = `700 ${size}px ${getComputedStyle(document.body).fontFamily}`;
  const column = Math.min(COLUMN.width, view.width - COLUMN.margin * 2);
  pageCtx.font = font;
  const lines = wrapTitle(pageCtx, title, column - size);
  const titleLength = lines.join('').length;
  const lineHeight = size * 1.3;
  const place = {
    x: (view.width - column) / 2,
    y: area.height / 2 - (lineHeight * (lines.length - 1)) / 2,
    size,
    lineHeight,
    font,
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
  room.style.transformOrigin = `${screen.x + screen.width / 2}px ${screen.y + screen.height / 2}px`;
  room.append(cloneWithPixels(stage));
  room.querySelector('[data-near]')?.remove();
  const panelBox = panel.getBoundingClientRect();
  const list = panel.cloneNode(true) as HTMLElement;
  list.inert = true;
  list.style.animation = 'none';
  list.style.transformOrigin = `${view.x + screen.x + screen.width / 2 - panelBox.left}px ${
    view.y + screen.y + screen.height / 2 - panelBox.top
  }px`;
  frame.append(room, veil, page);
  root.append(frame, list);

  let phase: Phase = 'zooming';
  let phaseAt = performance.now();
  let shapes: ReturnType<typeof collectShapes> = [];
  let lastStep = -1;
  let raf = 0;
  let skipped = false;

  const setPhase = (next: Phase, now: number) => {
    phase = next;
    phaseAt = now;
    lastStep = -1;
    root.dataset.postOpen = next;
  };

  const finish = () => {
    cancelAnimationFrame(raf);
    playing = false;
    window.removeEventListener('keydown', handleKeyDown, { capture: true });
    window.removeEventListener('popstate', finish);
    window.removeEventListener('resize', finish);
    root.remove();
  };

  const leaveRoom = () => {
    list.remove();
    room.remove();
    veil.remove();
    page.hidden = false;
  };

  const skip = () => {
    if (phase === 'sharpening') {
      finish();
      return;
    }
    skipped = true;
    if (phase === 'zooming') leaveRoom();
    if (phase !== 'waiting') setPhase('waiting', performance.now());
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

  const drawZoom = (ms: number) => {
    const next = zoomFrame(ms, view, screen);
    room.style.transform = `translate(${next.shiftX}px, ${next.shiftY}px) scale(${next.scale})`;
    list.style.transform = `scale(${next.panelScale})`;
    list.style.visibility = next.panelScale > 0 ? '' : 'hidden';
    if (next.veil > 0) paintVeil(veilCtx, next.veil, paper.back);
  };

  const step = (now: number) => {
    const elapsed = now - phaseAt;
    const index = Math.floor(elapsed / FRAME_MS);
    const changed = index !== lastStep;
    lastStep = index;
    const ms = index * FRAME_MS;
    switch (phase) {
      case 'zooming':
        if (elapsed >= ZOOM_MS) {
          leaveRoom();
          setPhase('typing', now);
          dots.drawTyped(lines, 0, true, place);
        } else if (changed) drawZoom(ms);
        return;
      case 'typing':
        if (elapsed >= TYPE_MS) setPhase('waiting', now);
        else if (changed)
          dots.drawTyped(lines, Math.ceil((ms / TYPE_MS) * titleLength), true, place);
        return;
      case 'waiting': {
        if (isPageShown()) {
          const postPage = findPostPage();
          if (skipped || !postPage) {
            finish();
            return;
          }
          shapes = collectShapes(postPage, view);
          setPhase('sharpening', now);
          const { dot: coarse, colored } = sharpenFrame(0);
          dots.drawShapes(shapes, coarse, colored);
          return;
        }
        if (elapsed >= MAX_WAIT_MS) {
          warnOnce('post-open-timeout', '記事が出るのを待ちきれず、投稿を開く動きを終えます');
          finish();
          return;
        }
        if (changed) dots.drawTyped(lines, titleLength, Math.floor(ms / BLINK_MS) % 2 === 0, place);
        return;
      }
      case 'sharpening': {
        if (elapsed >= SHARPEN_MS) {
          finish();
          return;
        }
        if (!changed) return;
        const next = sharpenFrame(ms);
        dots.drawShapes(shapes, next.dot, next.colored);
      }
    }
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
    setPhase('zooming', phaseAt);
    drawZoom(0);
    raf = requestAnimationFrame(tick);
  } catch (error) {
    finish();
    throw error;
  }
  push();
  return 'started';
}
