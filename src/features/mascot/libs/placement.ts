/** 画面の左下を原点にした位置（CSS px）。家ではキャンバスの左端・下端までの距離 */
export type Point = { x: number; y: number };

/**
 * マスコットが動ける画面の大きさ（CSS px）。
 * h は画面の高さから上端のヘッダーに覆われた分（`headerInset`）を除いた高さ
 */
export type Viewport = { w: number; h: number };

/** 保存する家。横は画面の幅が変わっても同じ側に残るよう、動ける幅に対する割合で持つ */
export type StoredHome = { xRate: number; y: number };

/** 家の初期位置（左下） */
export const DEFAULT_HOME: Point = { x: 20, y: 20 };

/** 家を保存する localStorage のキー */
export const HOME_STORAGE_KEY = 'mascot-home';

const STORAGE_VERSION = 1;

/**
 * PageTop（右下の固定ボタン）の範囲。画面の右端・下端から測る。
 * 右端から 12〜76px、下端から 12〜76px（ボタン 48px + 余白）。
 * 家をここに置くとボタンを覆ってしまう（WCAG 2.4.11）ため避ける
 */
const PAGE_TOP_NEAR = 12;
const PAGE_TOP_FAR = 76;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * 画面の上端からヘッダー（sticky で常に上端にある）に覆われている高さ。
 * マスコットはヘッダーより下の重なり順（z-index）なので、ここに入ると裏に隠れる。
 * z-index を上げるとヘッダーのボタンを体が覆う（WCAG 2.4.11）ため、動ける範囲から外す。
 * ヘッダーが無ければ 0。小数は切り上げ、0〜画面の高さに収める
 *
 * @param headerBottom ヘッダーの下端（getBoundingClientRect().bottom）。無ければ null
 * @param viewportH 画面の高さ（innerHeight）
 */
export function headerInset(headerBottom: number | null, viewportH: number): number {
  if (headerBottom === null || !Number.isFinite(headerBottom)) return 0;
  return clamp(Math.ceil(headerBottom), 0, Math.max(0, viewportH));
}

/**
 * 家を画面の内側に収め、PageTop に重なるときは重ならない位置へずらす。
 * 画面の大きさが変わっても、ボタンの上に家が残らないようにするため。
 * ずらす向きは左か上のうち移動量が小さいほう。同じなら左。画面の外になる向き
 * （左で x < 0、上で y > h − size）は選ばない。どちらも外になるときは重なったままにする
 *
 * @param home 家の位置（左・下からの距離）
 * @param viewport 画面の大きさ
 * @param size マスコットのキャンバスの大きさ
 */
export function resolveHome(home: Point, viewport: Viewport, size: number): Point {
  const x = clamp(home.x, 0, Math.max(0, viewport.w - size));
  const y = clamp(home.y, 0, Math.max(0, viewport.h - size));

  const zoneLeft = viewport.w - PAGE_TOP_FAR;
  const zoneRight = viewport.w - PAGE_TOP_NEAR;

  // 接するだけ（端が同じ値）は重なりに数えない
  const overlaps =
    x + size > zoneLeft && x < zoneRight && y + size > PAGE_TOP_NEAR && y < PAGE_TOP_FAR;
  if (!overlaps) return { x, y };

  // 画面の内側に収まる候補だけを使う（背の低い画面で上へ出すと画面の外になるため）
  const leftX = zoneLeft - size;
  const canLeft = leftX >= 0;
  const canUp = PAGE_TOP_FAR <= viewport.h - size;
  const moveLeft = x - leftX;
  const moveUp = PAGE_TOP_FAR - y;

  if (canLeft && (!canUp || moveLeft <= moveUp)) return { x: leftX, y };
  if (canUp) return { x, y: PAGE_TOP_FAR };
  // どちらも画面の外になる極端に小さい画面では、PageTop に重なっても画面の内側を優先する
  return { x, y };
}

/**
 * localStorage の文字列を保存形式として読む。
 * 壊れた JSON・版の違い・範囲外や有限でない値は、保存が無いものとして null にする
 */
export function parseStoredHome(raw: string | null): StoredHome | null {
  if (raw === null) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const { v, xRate, y } = data as Record<string, unknown>;
  if (v !== STORAGE_VERSION) return null;
  if (typeof xRate !== 'number' || !Number.isFinite(xRate)) return null;
  if (xRate < 0 || xRate > 1) return null;
  if (typeof y !== 'number' || !Number.isFinite(y) || y < 0) return null;
  return { xRate, y };
}

/**
 * 保存された家を今の画面の位置にする。保存が無ければ既定の家。
 * 横は割合から戻すので、画面の幅が変わっても右寄り・左寄りが保たれる。
 * 最後に `resolveHome` で画面の内側・PageTop の外へ収める。
 * x は小数になりうるので、transform に書くときは呼び出し側でデバイスピクセルに丸める
 */
export function homeFromStored(stored: StoredHome | null, viewport: Viewport, size: number): Point {
  if (stored === null) return resolveHome(DEFAULT_HOME, viewport, size);
  const x = stored.xRate * Math.max(0, viewport.w - size);
  return resolveHome({ x, y: stored.y }, viewport, size);
}

/**
 * 家を localStorage に入れる文字列にする。
 * 横は動ける幅（画面の幅 − size）に対する割合。動ける幅が無ければ 0
 */
export function serializeHome(home: Point, viewport: Viewport, size: number): string {
  const range = viewport.w - size;
  const xRate = range <= 0 ? 0 : clamp(home.x / range, 0, 1);
  return JSON.stringify({ v: STORAGE_VERSION, xRate, y: Math.max(0, home.y) });
}
