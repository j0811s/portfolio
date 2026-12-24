export type Rgb = readonly [number, number, number];

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export const ditherThreshold = (x: number, y: number): number =>
  (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16;

export function paintVeil(ctx: CanvasRenderingContext2D, amount: number, [r, g, b]: Rgb): void {
  const { width, height } = ctx.canvas;
  const image = ctx.createImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    if (ditherThreshold(i % width, Math.floor(i / width)) < amount)
      image.data.set([r, g, b, 255], i * 4);
  }
  ctx.putImageData(image, 0, 0);
}
