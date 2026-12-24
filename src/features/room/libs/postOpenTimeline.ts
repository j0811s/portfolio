export const ZOOM_MS = 580;
export const TYPE_MS = 290;
export const SHARPEN_MS = 580;

export type Size = { width: number; height: number };
export type Rect = Size & { x: number; y: number };

export type ZoomFrame = {
  scale: number;
  shiftX: number;
  shiftY: number;
  panelScale: number;
  veil: number;
};

export type SharpenFrame = {
  dot: number;
  colored: number;
};

const DOTS = [7, 5, 3, 2] as const;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
export const progress = (ms: number, from: number, to: number): number =>
  clamp01((ms - from) / (to - from));
export const easeInOut = (t: number): number => t * t * (3 - 2 * t);

export function zoomFrame(ms: number, view: Size, screen: Rect): ZoomFrame {
  const cover = Math.max(1, view.width / screen.width, view.height / screen.height) * 1.35;
  const near = easeInOut(progress(ms, 100, ZOOM_MS));
  const sucked = progress(ms, 75, 250) ** 3;
  return {
    scale: cover ** near,
    shiftX: (view.width / 2 - (screen.x + screen.width / 2)) * near,
    shiftY: (view.height / 2 - (screen.y + screen.height / 2)) * near,
    panelScale: sucked < 1 ? 1 - sucked * 0.9 : 0,
    veil: progress(ms, 450, ZOOM_MS),
  };
}

export function sharpenFrame(ms: number): SharpenFrame {
  const index = Math.floor(clamp01(ms / SHARPEN_MS) * DOTS.length);
  return {
    dot: DOTS[Math.min(index, DOTS.length - 1)],
    colored: easeInOut(progress(ms, SHARPEN_MS * 0.42, SHARPEN_MS * 0.74)),
  };
}
