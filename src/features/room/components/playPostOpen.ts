import {
  createCanvas,
  type PostOpenOverlay,
  type PostOpenResult,
  type PostOpenScene,
  type PostOpenTarget,
  playPostOpenOverlay,
} from '@/src/features/room/components/postOpenOverlay';
import { layoutRoom } from '@/src/features/room/libs/layout';
import {
  GLITCH_MS,
  glitchFrame,
  type Rect,
  ZOOM_MS,
  zoomFrame,
} from '@/src/features/room/libs/postOpenTimeline';
import { paintVeil } from '@/src/features/room/renderer/dither';
import { GlitchPage, type Paper } from '@/src/features/room/renderer/glitchPage';
import { collectShapes, parseRgb } from '@/src/features/room/renderer/pageShapes';
import { monitorScreenOf } from '@/src/features/room/renderer/paint';

const WAITING_STREAK_MS = 160;
const WAITING_POWER = 0.3;
const MAX_CANVAS_WIDTH = 2560;

const readPaper = (): Paper => {
  const { backgroundColor, color } = getComputedStyle(document.body);
  return {
    back: parseRgb(backgroundColor) ?? [255, 255, 255],
    ink: parseRgb(color) ?? [0, 0, 0],
  };
};

const createMonitorScene = (
  { root, frame, room, view, scale }: PostOpenOverlay,
  panel: HTMLElement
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
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2, MAX_CANVAS_WIDTH / view.width);
  const page = createCanvas(
    Math.round(view.width * pixelRatio),
    Math.round(view.height * pixelRatio)
  );
  Object.assign(page.style, {
    width: `${view.width}px`,
    height: `${view.height}px`,
    imageRendering: 'auto',
  });
  const veilCtx = veil.getContext('2d');
  const pageCtx = page.getContext('2d');
  if (!veilCtx || !pageCtx) return null;
  page.hidden = true;

  const paper = readPaper();
  const glitch = new GlitchPage(pageCtx, paper, pixelRatio);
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
    drawWaiting: (ms) => glitch.drawBlank(WAITING_POWER, Math.floor(ms / WAITING_STREAK_MS)),
    reveal: {
      phase: 'glitching',
      ms: GLITCH_MS,
      prepare: (postPage) => glitch.load(collectShapes(postPage, view)),
      draw: (ms) => glitch.draw(glitchFrame(ms), ms),
    },
  };
};

export const playPostOpen = ({ stage, panel, push }: PostOpenTarget): PostOpenResult =>
  playPostOpenOverlay({
    stage,
    push,
    createScene: (overlay) => createMonitorScene(overlay, panel),
  });
