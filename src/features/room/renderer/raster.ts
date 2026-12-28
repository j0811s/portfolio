/** 0xRRGGBB の色 */
export type Color = number;

/** 長方形（ドット。右・下の端は含まない） */
export type Box = { x: number; y: number; width: number; height: number };

/**
 * 画素の種類。emissive（窓の空・画面・電球）は光るので、暗い部屋でも暗くしない。
 * creature（犬）は家具の手前にいて、暗い部屋でも形が見える明るさを残す
 */
export const SURFACE = { plain: 0, emissive: 1, creature: 2 } as const;
type Surface = (typeof SURFACE)[keyof typeof SURFACE];

const surfaceOf = (em: boolean): Surface => (em ? SURFACE.emissive : SURFACE.plain);

/** 部屋の絵を描く RGBA のバッファ（1 ドット = 1 画素）。キャンバスを使わずに描くので、jsdom のテストでも動く */
export class Raster {
  readonly data: Uint8ClampedArray;
  /** 画素ごとの SURFACE */
  readonly surface: Uint8Array;
  private clip: { x0: number; y0: number; x1: number; y1: number };

  constructor(
    readonly width: number,
    readonly height: number
  ) {
    this.data = new Uint8ClampedArray(width * height * 4);
    this.surface = new Uint8Array(width * height);
    this.clip = { x0: 0, y0: 0, x1: width, y1: height };
  }

  /** この長方形の外には描かない（毎フレーム描き直す範囲からはみ出さないように） */
  setClip(box: Box | null): void {
    this.clip = box
      ? {
          x0: Math.max(0, box.x),
          y0: Math.max(0, box.y),
          x1: Math.min(this.width, box.x + box.width),
          y1: Math.min(this.height, box.y + box.height),
        }
      : { x0: 0, y0: 0, x1: this.width, y1: this.height };
  }

  /** other の同じ範囲の画素とその種類を写す（毎フレーム、動く部分の下地に戻す） */
  copyFrom(other: Raster, box: Box): void {
    const x0 = Math.max(0, box.x);
    const x1 = Math.min(this.width, box.x + box.width);
    for (let y = Math.max(0, box.y); y < Math.min(this.height, box.y + box.height); y++) {
      const start = y * this.width + x0;
      const end = y * this.width + x1;
      this.data.set(other.data.subarray(start * 4, end * 4), start * 4);
      this.surface.set(other.surface.subarray(start, end), start);
    }
  }

  /** この画素に何か描いたか */
  isPainted(x: number, y: number): boolean {
    return this.data[(y * this.width + x) * 4 + 3] !== 0;
  }

  surfaceAt(x: number, y: number): number {
    return this.surface[y * this.width + x];
  }

  /** 画素の色（テスト用） */
  colorAt(x: number, y: number): Color {
    const i = (y * this.width + x) * 4;
    return (this.data[i] << 16) | (this.data[i + 1] << 8) | this.data[i + 2];
  }

  private fill(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    color: Color,
    surface: Surface
  ): void {
    const c = this.clip;
    const ax = Math.max(x0, c.x0);
    const ay = Math.max(y0, c.y0);
    const bx = Math.min(x1, c.x1);
    const by = Math.min(y1, c.y1);
    if (bx <= ax || by <= ay) return;
    const r = (color >> 16) & 0xff;
    const g = (color >> 8) & 0xff;
    const b = color & 0xff;
    for (let y = ay; y < by; y++) {
      let p = y * this.width + ax;
      for (let x = ax; x < bx; x++, p++) {
        const i = p * 4;
        this.data[i] = r;
        this.data[i + 1] = g;
        this.data[i + 2] = b;
        this.data[i + 3] = 255;
        this.surface[p] = surface;
      }
    }
  }

  /** 1 ドット（座標は整数） */
  dot(x: number, y: number, color: Color, surface: Surface): void {
    this.fill(x, y, x + 1, y + 1, color, surface);
  }

  /** 長方形。座標は小数でもよく、丸めて最低 1 ドットにする */
  rect(x: number, y: number, w: number, h: number, color: Color, em = false): void {
    if (w <= 0 || h <= 0) return;
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    let x1 = Math.round(x + w);
    let y1 = Math.round(y + h);
    if (x1 <= x0) x1 = x0 + 1;
    if (y1 <= y0) y1 = y0 + 1;
    this.fill(x0, y0, x1, y1, color, surfaceOf(em));
  }

  /** 角を rad ドット落とした長方形 */
  roundRect(x: number, y: number, w: number, h: number, color: Color, em = false, rad = 1): void {
    for (let i = 0; i < h; i++) {
      const inset = i < rad ? rad - i : i >= h - rad ? i - (h - rad) + 1 : 0;
      this.rect(x + inset, y + i, w - inset * 2, 1, color, em);
    }
  }

  /** 多角形（checker なら市松に 1 ドットおき） */
  poly(
    points: readonly (readonly [number, number])[],
    color: Color,
    em = false,
    checker = false
  ): void {
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const [, py] of points) {
      minY = Math.min(minY, py);
      maxY = Math.max(maxY, py);
    }
    for (let y = Math.floor(minY); y < Math.ceil(maxY); y++) {
      const sy = y + 0.5;
      const xs: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const [ax, ay] = points[i];
        const [bx, by] = points[(i + 1) % points.length];
        if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) {
          xs.push(ax + ((sy - ay) / (by - ay)) * (bx - ax));
        }
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const x0 = Math.round(xs[i]);
        const x1 = Math.round(xs[i + 1]);
        if (x1 <= x0) continue;
        if (!checker) {
          this.fill(x0, y, x1, y + 1, color, surfaceOf(em));
          continue;
        }
        for (let x = x0 + ((x0 + y) & 1); x < x1; x += 2) this.dot(x, y, color, surfaceOf(em));
      }
    }
  }

  /** 楕円 */
  ellipse(cx: number, cy: number, rx: number, ry: number, color: Color, em = false): void {
    for (let y = Math.floor(cy - ry); y < Math.ceil(cy + ry); y++) {
      const d = (y + 0.5 - cy) / ry;
      if (Math.abs(d) >= 1) continue;
      const half = rx * Math.sqrt(1 - d * d);
      this.fill(Math.round(cx - half), y, Math.round(cx + half), y + 1, color, surfaceOf(em));
    }
  }

  /** 1 ドットの線（ブレゼンハム） */
  line(x0: number, y0: number, x1: number, y1: number, color: Color): void {
    let x = Math.round(x0);
    let y = Math.round(y0);
    const tx = Math.round(x1);
    const ty = Math.round(y1);
    const dx = Math.abs(tx - x);
    const dy = -Math.abs(ty - y);
    const sx = x < tx ? 1 : -1;
    const sy = y < ty ? 1 : -1;
    let e = dx + dy;
    for (let i = 0; i < 4000; i++) {
      this.dot(x, y, color, SURFACE.plain);
      if (x === tx && y === ty) break;
      const e2 = 2 * e;
      if (e2 >= dy) {
        e += dy;
        x += sx;
      }
      if (e2 <= dx) {
        e += dx;
        y += sy;
      }
    }
  }
}

/** 同じ種からは同じ並びを返す疑似乱数（本の色・星・街の灯りの配置を毎回同じにする） */
export function seeded(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
