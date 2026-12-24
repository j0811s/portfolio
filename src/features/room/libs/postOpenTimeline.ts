/** モニターへ寄っていき、ページの地の色に変わるまで */
export const ZOOM_MS = 580;
/** 投稿の名前を打ち込む長さ */
export const TYPE_MS = 290;
/** 記事が粗いドットから本来の見え方に変わる長さ */
export const SHARPEN_MS = 580;

export type Size = { width: number; height: number };
export type Rect = Size & { x: number; y: number };

export type ZoomFrame = {
  /** 部屋の絵の縮尺と、ずらす量（CSS px）。基準の点はモニターの真ん中 */
  scale: number;
  shiftX: number;
  shiftY: number;
  /** 投稿の一覧の縮尺（モニターへ吸い込まれる）。0 なら出さない */
  panelScale: number;
  /** ページの地の色のドットで覆う割合 */
  veil: number;
};

export type SharpenFrame = {
  /** 1 ドットの CSS px */
  dot: number;
  /** 上からこの割合までは、本来の色で描く */
  colored: number;
};

const DOTS = [7, 5, 3, 2] as const;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const progress = (ms: number, from: number, to: number): number =>
  clamp01((ms - from) / (to - from));
const easeInOut = (t: number): number => t * t * (3 - 2 * t);

/** モニターの画面（screen）が、描く範囲（view）を覆うまで寄る */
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
