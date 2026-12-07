/** アルファがこの値より大きいピクセルを「体がある」とみなす */
const ALPHA_THRESHOLD = 8;

export type Silhouette = {
  width: number;
  height: number;
  /** (x, y) に体があるか。範囲外は false */
  filled(x: number, y: number): boolean;
  /** 列 x で最初に体がある行（なければ null） */
  topRow(x: number): number | null;
  /** 体がある一番下の行（なければ null） */
  bottomRow(): number | null;
  /** 行 y で体がある列の最小・最大（なければ null） */
  rowSpan(y: number): { min: number; max: number } | null;
};

/**
 * RGBA のバッファからシルエットを読み取る。
 * 列ごとのてっぺんと行ごとの範囲を最初に 1 回だけ計算して持つ。
 * 上を 0 行目にそろえたバッファを渡すこと（WebGL の読み出しは上下逆）。
 */
export function readSilhouette(rgba: Uint8ClampedArray, width: number, height: number): Silhouette {
  const tops: (number | null)[] = new Array(width).fill(null);
  const spans: ({ min: number; max: number } | null)[] = new Array(height).fill(null);
  let bottom: number | null = null;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] <= ALPHA_THRESHOLD) continue;
      if (tops[x] === null) tops[x] = y;
      const span = spans[y];
      if (span === null) spans[y] = { min: x, max: x };
      else span.max = x;
      bottom = y;
    }
  }

  const inside = (x: number, y: number) => x >= 0 && x < width && y >= 0 && y < height;
  return {
    width,
    height,
    filled: (x, y) => inside(x, y) && rgba[(y * width + x) * 4 + 3] > ALPHA_THRESHOLD,
    topRow: (x) => (x >= 0 && x < width ? tops[x] : null),
    bottomRow: () => bottom,
    rowSpan: (y) => {
      const span = y >= 0 && y < height ? spans[y] : null;
      return span ? { ...span } : null;
    },
  };
}

/**
 * 耳のボルトの左端の列を求める。
 * 正面は体の端にすき間なく付け、横向きは左右の丸め方をそろえて鏡に映した位置にする。
 */
export function boltX(args: {
  side: -1 | 1;
  turned: boolean;
  projectedX: number;
  cols: number;
  boltW: number;
  span: { min: number; max: number };
}): number {
  const { side, turned, projectedX, cols, boltW, span } = args;
  if (!turned) return side === 1 ? span.max + 1 : span.min - boltW;
  return side === 1
    ? Math.floor(projectedX) - Math.floor(boltW / 2)
    : cols - Math.floor(cols - projectedX) - Math.ceil(boltW / 2);
}
