import {
  createCanvas,
  type PostOpenOverlay,
  type PostOpenResult,
  type PostOpenScene,
  playPostOpenOverlay,
} from '@/src/features/room/components/postOpenOverlay';
import { layoutRoom } from '@/src/features/room/libs/layout';
import {
  type Rect,
  SHARPEN_MS,
  sharpenFrame,
  TYPE_MS,
  ZOOM_MS,
  zoomFrame,
} from '@/src/features/room/libs/postOpenTimeline';
import {
  collectShapes,
  DotPage,
  type Paper,
  paintVeil,
  parseRgb,
} from '@/src/features/room/renderer/dotPage';
import { monitorScreenOf } from '@/src/features/room/renderer/paint';

const BLINK_MS = 400;
const COLUMN = { width: 800, margin: 20 };

type PostOpenTarget = {
  stage: HTMLElement;
  panel: HTMLElement;
  title: string;
  push: () => void;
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

const createMonitorScene = (
  { root, frame, room, area, view, scale }: PostOpenOverlay,
  panel: HTMLElement,
  title: string
): PostOpenScene | null => {
  const dot = scale.dotCss;
  const monitor = monitorScreenOf(layoutRoom(scale.width, scale.height));
  const screen: Rect = {
    x: (scale.originX + monitor.x) * dot,
    y: (scale.originY + monitor.y) * dot,
    width: monitor.width * dot,
    height: monitor.height * dot,
  };

  const veil = createCanvas(Math.ceil(view.width / dot), Math.ceil(view.height / dot));
  veil.style.width = `${veil.width * dot}px`;
  const page = createCanvas(view.width, view.height);
  const veilCtx = veil.getContext('2d');
  const pageCtx = page.getContext('2d');
  const layerCtx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!veilCtx || !pageCtx || !layerCtx) return null;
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

  room.style.transformOrigin = `${screen.x + screen.width / 2}px ${screen.y + screen.height / 2}px`;
  const panelBox = panel.getBoundingClientRect();
  const list = panel.cloneNode(true) as HTMLElement;
  list.inert = true;
  list.style.animation = 'none';
  list.style.transformOrigin = `${view.x + screen.x + screen.width / 2 - panelBox.left}px ${
    view.y + screen.y + screen.height / 2 - panelBox.top
  }px`;
  frame.append(veil, page);
  root.append(list);

  let shapes: ReturnType<typeof collectShapes> = [];

  return {
    leaving: {
      phase: 'zooming',
      ms: ZOOM_MS,
      draw: (ms) => {
        const next = zoomFrame(ms, view, screen);
        room.style.transform = `translate(${next.shiftX}px, ${next.shiftY}px) scale(${next.scale})`;
        list.style.transform = `scale(${next.panelScale})`;
        list.style.visibility = next.panelScale > 0 ? '' : 'hidden';
        if (next.veil > 0) paintVeil(veilCtx, next.veil, paper.back);
      },
    },
    leaveRoom: () => {
      list.remove();
      veil.remove();
      page.hidden = false;
    },
    covered: [
      {
        phase: 'typing',
        ms: TYPE_MS,
        draw: (ms) => dots.drawTyped(lines, Math.ceil((ms / TYPE_MS) * titleLength), true, place),
      },
    ],
    drawWaiting: (ms) =>
      dots.drawTyped(lines, titleLength, Math.floor(ms / BLINK_MS) % 2 === 0, place),
    reveal: {
      phase: 'sharpening',
      ms: SHARPEN_MS,
      prepare: (postPage) => {
        shapes = collectShapes(postPage, view);
      },
      draw: (ms) => {
        const next = sharpenFrame(ms);
        dots.drawShapes(shapes, next.dot, next.colored);
      },
    },
  };
};

export const playPostOpen = ({ stage, panel, title, push }: PostOpenTarget): PostOpenResult =>
  playPostOpenOverlay({
    stage,
    push,
    createScene: (overlay) => createMonitorScene(overlay, panel, title),
  });
