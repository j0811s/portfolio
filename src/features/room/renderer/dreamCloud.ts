import type { DreamCloudFrame } from '@/src/features/room/libs/dreamOpenTimeline';
import { easeInOut, type Rect } from '@/src/features/room/libs/postOpenTimeline';
import { ditherThreshold, type Rgb } from '@/src/features/room/renderer/dotPage';
import { seeded } from '@/src/features/room/renderer/raster';

type CloudColors = { shade: Rgb; body: Rgb; rim: Rgb; far: Rgb };

const DAY: CloudColors = {
  shade: [0xc3, 0xbb, 0xef],
  body: [0xd9, 0xd4, 0xf7],
  rim: [0xf1, 0xef, 0xfe],
  far: [0xcf, 0xc9, 0xf4],
};
const DUSK: CloudColors = {
  shade: [0x37, 0x31, 0x6a],
  body: [0x46, 0x3f, 0x80],
  rim: [0x6a, 0x61, 0xab],
  far: [0x3e, 0x37, 0x74],
};

const EDGE = 6;
const DITHER_WIDTH = 0.35;
const LATTICE = 64;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 0〜1 の、なだらかなむら。低い所から先に晴れる */
export function createMist(width: number, height: number): Float32Array {
  const random = seeded(7);
  const lattice = Array.from({ length: LATTICE * LATTICE }, random);
  const at = (x: number, y: number) => lattice[(y % LATTICE) * LATTICE + (x % LATTICE)];
  const smooth = (x: number, y: number) => {
    const left = Math.floor(x);
    const top = Math.floor(y);
    const tx = easeInOut(x - left);
    const ty = easeInOut(y - top);
    return mix(
      mix(at(left, top), at(left + 1, top), tx),
      mix(at(left, top + 1), at(left + 1, top + 1), tx),
      ty
    );
  };
  return Float32Array.from({ length: width * height }, (_, i) => {
    const x = i % width;
    const y = Math.floor(i / width);
    return smooth(x / 34, y / 20) * 0.7 + smooth(x / 13 + 9, y / 9 + 9) * 0.3;
  });
}

export function clearMist(
  data: Uint8ClampedArray,
  mist: Float32Array,
  width: number,
  amount: number
): void {
  for (let i = 0; i < mist.length; i++) {
    const threshold = ditherThreshold(i % width, Math.floor(i / width)) * DITHER_WIDTH;
    if (amount * (1 + DITHER_WIDTH) > mist[i] + threshold) data[i * 4 + 3] = 0;
  }
}

export class DreamCloud {
  private readonly mist: Float32Array;

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly bubble: Rect,
    private readonly dark: boolean
  ) {
    this.mist = createMist(ctx.canvas.width, ctx.canvas.height);
  }

  draw({ spread, ridges, dusk }: DreamCloudFrame, clock: number, cleared = 0): void {
    const { ctx } = this;
    const { width, height } = ctx.canvas;
    const color = (name: keyof CloudColors): string => {
      const channels = DAY[name].map((value, i) =>
        Math.round(mix(value, DUSK[name][i], this.dark ? dusk : 0))
      );
      return `rgb(${channels.join(', ')})`;
    };
    ctx.clearRect(0, 0, width, height);
    if (spread < 1) this.drawBubble(spread, 3, color('shade'));
    this.drawBubble(spread, 0, color('body'));
    if (ridges > 0) this.drawRidges(ridges, clock, color('rim'), [color('far'), color('body')]);
    if (cleared > 0) {
      const image = ctx.getImageData(0, 0, width, height);
      clearMist(image.data, this.mist, width, cleared);
      ctx.putImageData(image, 0, 0);
    }
  }

  private drawPuff(cx: number, cy: number, radius: number, color: string): void {
    const { ctx } = this;
    const tall = radius * 0.8;
    ctx.fillStyle = color;
    for (let y = Math.round(cy - tall); y <= Math.round(cy + tall); y++) {
      const half = Math.sqrt(Math.max(0, 1 - ((y - cy) / tall) ** 2)) * radius;
      const left = Math.round(cx - half);
      ctx.fillRect(left, y, Math.round(cx + half) - left, 1);
    }
  }

  private drawBubble(spread: number, shiftY: number, color: string): void {
    const { ctx, bubble } = this;
    const random = seeded(21);
    const x = mix(bubble.x, -EDGE, spread);
    const y = mix(bubble.y, -EDGE, spread) + shiftY;
    const width = mix(bubble.width, ctx.canvas.width + EDGE * 2, spread);
    const height = mix(bubble.height, ctx.canvas.height + EDGE * 2, spread);
    const radius = mix(6, 34, Math.sin(spread * Math.PI * 0.6));
    const puff = (cx: number, cy: number) =>
      this.drawPuff(cx, cy, radius * (0.7 + random() * 0.6), color);
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
    for (let i = 0; i <= 8; i++) {
      puff(x + (width * i) / 8, y);
      puff(x + (width * i) / 8, y + height);
    }
    for (let i = 1; i < 4; i++) {
      puff(x, y + (height * i) / 4);
      puff(x + width, y + (height * i) / 4);
    }
  }

  private drawRidges(
    ridges: number,
    clock: number,
    rim: string,
    bodies: readonly [string, string]
  ): void {
    const { ctx } = this;
    const { width, height } = ctx.canvas;
    const gap = Math.max(26, height / 7);
    const rise = (1 - ridges) * 30;
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    for (let row = 0, y = -gap * 0.2; y < height + 30; row++, y += gap) {
      const random = seeded(31 + row);
      const drift = Math.sin(clock / 1100 + row * 1.7) * 5;
      const puffs: { x: number; y: number; radius: number }[] = [];
      for (let x = -30; x < width + 40; ) {
        const radius = 9 + random() * random() * 24;
        x += radius * 0.8;
        puffs.push({ x: x + drift, y: y + rise + random() * 5, radius });
        x += radius * 0.8;
      }
      const body = bodies[row % 2];
      for (const puff of puffs) this.drawPuff(puff.x, puff.y - 2, puff.radius, rim);
      for (const puff of puffs) this.drawPuff(puff.x, puff.y, puff.radius, body);
      ctx.fillStyle = body;
      ctx.fillRect(0, Math.round(y + rise + 2), width, height);
    }
    ctx.restore();
  }
}
