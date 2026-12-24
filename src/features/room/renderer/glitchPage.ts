import type { GlitchFrame } from '@/src/features/room/libs/postOpenTimeline';
import type { Rgb } from '@/src/features/room/renderer/dither';
import { paintShapes, type Shape } from '@/src/features/room/renderer/pageShapes';
import { seeded } from '@/src/features/room/renderer/raster';

export type Paper = { back: Rgb; ink: Rgb };

type Band = { y: number; height: number; shift: number };

const CHANNELS = ['#f00', '#0f0', '#00f'];
const STREAKS = ['#18b8c9', '#e0457b'];
export const MAX_SHIFT = 0.11;
const MAX_SPLIT = 0.012;
const STRIPS = 14;

/** 映像を上から帯に分け、いくつかを横へずらす。shift は幅に対する割合 */
export function glitchBands(power: number, height: number, seed: number): Band[] {
  const random = seeded(seed);
  const bands: Band[] = [];
  for (let y = 0; y < height; ) {
    const wanted = Math.round(height * (0.01 + random() * random() * 0.16));
    const bandHeight = Math.min(height - y, Math.max(1, wanted));
    const moved = random() < power * 0.75;
    const shift = (random() * 2 - 1) * MAX_SHIFT * power;
    bands.push({ y, height: bandHeight, shift: moved ? shift : 0 });
    y += bandHeight;
  }
  return bands;
}

/** まだ映っていない横長の区画。一度映った区画は、ちらつかないよう映したままにする */
export function hiddenStrips(shown: number): number[] {
  const random = seeded(41);
  return Array.from({ length: STRIPS }, (_, index) => ({ index, order: random() }))
    .sort((a, b) => a.order - b.order)
    .slice(Math.ceil(STRIPS * shown))
    .map(({ index }) => index);
}

const createLayer = (width: number, height: number): CanvasRenderingContext2D => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D のキャンバスを使えません');
  return ctx;
};

export class GlitchPage {
  private channels: HTMLCanvasElement[] = [];
  /** 横へずらしたときに端が欠けないよう、左右に足す地の色の幅 */
  private readonly margin: number;

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly paper: Paper,
    private readonly pixelRatio: number
  ) {
    this.margin = Math.ceil(ctx.canvas.width * (MAX_SHIFT + MAX_SPLIT)) + 1;
  }

  load(shapes: readonly Shape[]): void {
    const { margin, pixelRatio } = this;
    const { width, height } = this.ctx.canvas;
    const source = createLayer(width + margin * 2, height);
    source.fillStyle = `rgb(${this.paper.back})`;
    source.fillRect(0, 0, source.canvas.width, height);
    source.setTransform(pixelRatio, 0, 0, pixelRatio, margin, 0);
    paintShapes(source, shapes);
    this.channels = CHANNELS.map((color) => {
      const layer = createLayer(source.canvas.width, height);
      layer.drawImage(source.canvas, 0, 0);
      layer.globalCompositeOperation = 'multiply';
      layer.fillStyle = color;
      layer.fillRect(0, 0, layer.canvas.width, height);
      return layer.canvas;
    });
    // 大きなキャンバスのメモリを、GC を待たずに手放す
    source.canvas.width = 0;
  }

  draw({ shown, power }: GlitchFrame, seed: number): void {
    const { ctx, margin } = this;
    const { width, height } = ctx.canvas;
    const bands = glitchBands(power, height, seed);
    const split = Math.round(width * MAX_SPLIT * power);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'lighter';
    for (const [i, channel] of this.channels.entries()) {
      for (const band of bands) {
        const x = margin - Math.round(band.shift * width) - split * (1 - i);
        ctx.drawImage(channel, x, band.y, width, band.height, 0, band.y, width, band.height);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgb(${this.paper.back})`;
    for (const index of hiddenStrips(shown)) {
      const top = Math.floor((height * index) / STRIPS);
      ctx.fillRect(0, top, width, Math.floor((height * (index + 1)) / STRIPS) - top);
    }
    this.drawStreaks(power, seed);
  }

  drawBlank(power: number, seed: number): void {
    const { ctx } = this;
    ctx.fillStyle = `rgb(${this.paper.back})`;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    this.drawStreaks(power, seed);
  }

  private drawStreaks(power: number, seed: number): void {
    const { ctx, pixelRatio } = this;
    const { width, height } = ctx.canvas;
    const random = seeded(seed + 1000);
    const colors = [`rgb(${this.paper.ink})`, ...STREAKS];
    for (let i = 0; i < Math.round(power * 9); i++) {
      ctx.fillStyle = colors[i % colors.length];
      const x = Math.round(width * (random() - 0.1));
      const y = Math.round(height * random());
      const length = Math.round(width * (0.04 + random() * 0.2));
      ctx.fillRect(x, y, length, Math.round((2 + random() * 4) * pixelRatio));
    }
  }
}
