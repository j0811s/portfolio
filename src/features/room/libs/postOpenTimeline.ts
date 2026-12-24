export const ZOOM_MS = 580;
export const GLITCH_MS = 500;

export type Size = { width: number; height: number };
export type Rect = Size & { x: number; y: number };

export type ZoomFrame = {
  scale: number;
  shiftX: number;
  shiftY: number;
  panelScale: number;
  veil: number;
};

export type GlitchFrame = {
  /** 記事が映った割合 */
  shown: number;
  /** 乱れの強さ */
  power: number;
};

const POWERS = [1, 0.9, 0.75, 0.85, 0.45, 0.6, 0.2, 0.3, 0.08] as const;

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

export function glitchFrame(ms: number): GlitchFrame {
  const passed = progress(ms, 0, GLITCH_MS);
  return {
    shown: clamp01(0.3 + passed * 1.3),
    power: POWERS[Math.min(POWERS.length - 1, Math.floor(passed * POWERS.length))],
  };
}
