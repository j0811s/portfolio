import {
  createCanvas,
  type PostOpenOverlay,
  type PostOpenResult,
  type PostOpenScene,
  playPostOpenOverlay,
} from '@/src/features/room/components/postOpenOverlay';
import {
  CLEAR_MS,
  COVER_MS,
  clearedAmount,
  dreamCloudFrame,
} from '@/src/features/room/libs/dreamOpenTimeline';
import { DreamCloud } from '@/src/features/room/renderer/dreamCloud';

/** 吹き出しの、枠の外へ出ている雲のふくらみ（ドット） */
const PUFF = { side: 3, top: 4, bottom: 3 };

type DreamOpenTarget = {
  stage: HTMLElement;
  panel: HTMLElement;
  push: () => void;
};

const createDreamScene = (
  { frame, view, scale: { dotCss: dot } }: PostOpenOverlay,
  panel: HTMLElement
): PostOpenScene | null => {
  const canvas = createCanvas(Math.ceil(view.width / dot), Math.ceil(view.height / dot));
  canvas.style.width = `${canvas.width * dot}px`;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const box = panel.getBoundingClientRect();
  const bubble = {
    x: (box.left - view.x) / dot - PUFF.side,
    y: (box.top - view.y) / dot - PUFF.top,
    width: box.width / dot + PUFF.side * 2,
    height: box.height / dot + PUFF.top + PUFF.bottom,
  };
  const cloud = new DreamCloud(ctx, bubble, document.documentElement.dataset.theme === 'dark');
  const full = dreamCloudFrame(COVER_MS);
  frame.append(canvas);

  return {
    leaving: {
      phase: 'covering',
      ms: COVER_MS,
      draw: (ms, clock) => cloud.draw(dreamCloudFrame(ms), clock),
    },
    cover: (clock) => cloud.draw(full, clock),
    covered: [],
    drawWaiting: (_, clock) => cloud.draw(full, clock),
    reveal: {
      phase: 'clearing',
      ms: CLEAR_MS,
      prepare: () => {
        frame.style.backgroundColor = 'transparent';
      },
      draw: (ms, clock) => cloud.draw(full, clock, clearedAmount(ms)),
    },
  };
};

export const playDreamOpen = ({ stage, panel, push }: DreamOpenTarget): PostOpenResult =>
  playPostOpenOverlay({
    stage,
    push,
    createScene: (overlay) => createDreamScene(overlay, panel),
  });
