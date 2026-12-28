import { describe, expect, it } from 'vitest';
import { type DogPose, dogPoseAt } from '@/src/features/room/libs/dogRoutine';
import { DOG, layoutRoom } from '@/src/features/room/libs/layout';
import { dogBox, drawDogPose } from '@/src/features/room/renderer/dog';
import { Raster } from '@/src/features/room/renderer/raster';

const GROUNDS = [
  { name: '広い部屋', ground: layoutRoom(421, 243).decor.dog },
  { name: 'スマホの部屋', ground: layoutRoom(187, 270).decor.dog },
  { name: '床の浅い部屋', ground: layoutRoom(422, 163).decor.dog },
];
/** 部屋の絵と同じ 15fps */
const FRAME_S = 1 / 15;
const FRAMES = Array.from({ length: 15 * 300 }, (_, i) => i * FRAME_S);
/** ページを開いたまま 3 日たった時刻 */
const LONG_AFTER = 3 * 24 * 60 * 60;

describe.each(GROUNDS)('dogPoseAt（$name）', ({ ground }) => {
  const daytime = FRAMES.map((t) => dogPoseAt(t, 'day', ground));
  const steps = daytime.slice(1).map((after, i) => ({ before: daytime[i], after }));

  it('いつでも、歩ける範囲の中にいる', () => {
    for (const { x } of [
      ...daytime,
      ...FRAMES.map((t) => dogPoseAt(LONG_AFTER + t, 'day', ground)),
    ]) {
      expect(x).toBeGreaterThanOrEqual(ground.minX);
      expect(x).toBeLessThanOrEqual(ground.maxX);
      expect(Number.isInteger(x)).toBe(true);
    }
  });

  it('1 コマで 1 ドットより多く動かず、動くのは歩いているときだけ', () => {
    for (const { before, after } of steps) {
      expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(1);
      if (after.x !== before.x) expect([before.kind, after.kind]).toContain('walk');
    }
  });

  it('歩くあいだは進む向きを向き、向きは止まってから変える', () => {
    for (const { before, after } of steps) {
      if (before.kind === 'walk' && after.x !== before.x)
        expect(before.facing).toBe(after.x > before.x ? 'right' : 'left');
      if (before.facing !== after.facing) {
        expect(before.kind).not.toBe('walk');
        expect(after.kind).not.toBe('walk');
      }
    }
  });

  it('左右どちらへも歩き、歩くのは全体の 4 分の 1 より短い。残りは座るか立っている', () => {
    const walking = daytime.filter((pose) => pose.kind === 'walk');
    expect(new Set(walking.map((pose) => pose.facing))).toEqual(new Set(['left', 'right']));
    expect(walking.length).toBeLessThan(daytime.length / 4);
    expect(new Set(daytime.map((pose) => pose.kind))).toEqual(new Set(['sit', 'stand', 'walk']));
  });

  it('夕方も昼と同じようにすごす', () => {
    expect(FRAMES.map((t) => dogPoseAt(t, 'evening', ground))).toEqual(daytime);
  });

  it('夜は同じ場所で眠り、歩かない', () => {
    const asleep = dogPoseAt(null, 'night', ground);
    expect(asleep.kind).toBe('sleep');
    for (const t of FRAMES) expect(dogPoseAt(t, 'night', ground)).toEqual(asleep);
  });

  it('動きを減らす設定では、歩ける範囲の中で座っている', () => {
    const { kind, x } = dogPoseAt(null, 'day', ground);
    expect(kind).toBe('sit');
    expect(x).toBeGreaterThanOrEqual(ground.minX);
    expect(x).toBeLessThanOrEqual(ground.maxX);
  });
});

describe('drawDogPose', () => {
  const ground = { y: 40, minX: 30, maxX: 50 };
  const WIDTH = 80;
  const HEIGHT = 60;
  /** しっぽ・まばたき・寝息のすべてのコマが出る時刻 */
  const TIMES = [null, ...Array.from({ length: 120 }, (_, i) => i * 0.1)];
  const posesAt = (x: number, facing: 'left' | 'right'): DogPose[] => [
    { kind: 'sit', x, facing },
    { kind: 'stand', x, facing },
    { kind: 'sleep', x, facing },
    ...[0, 1, 2, 3].map((steps) => ({ kind: 'walk', x, facing, steps }) as const),
  ];
  const draw = (pose: DogPose, t: number | null) => {
    const r = new Raster(WIDTH, HEIGHT);
    drawDogPose(r, pose, ground.y, t);
    return r;
  };
  const paintedDots = (r: Raster) => {
    const dots: { x: number; y: number }[] = [];
    for (let y = 0; y < HEIGHT; y++)
      for (let x = 0; x < WIDTH; x++) if (r.isPainted(x, y)) dots.push({ x, y });
    return dots;
  };

  it('範囲の端で、どの姿がどちらを向いても、描き直す範囲からはみ出さず、足は床に着く', () => {
    const box = dogBox(ground);
    for (const x of [ground.minX, ground.maxX]) {
      for (const pose of [...posesAt(x, 'left'), ...posesAt(x, 'right')]) {
        for (const t of TIMES) {
          const dots = paintedDots(draw(pose, t));
          const outside = dots.filter(
            (dot) =>
              dot.x < box.x ||
              dot.x >= box.x + box.width ||
              dot.y < box.y ||
              dot.y >= box.y + box.height
          );
          expect(outside, JSON.stringify({ pose, t })).toEqual([]);
          expect(Math.max(...dots.map((dot) => dot.y))).toBe(ground.y - 1);
        }
      }
    }
  });

  it('左向きは、右向きを裏返した絵になる', () => {
    const x = 40;
    const right = posesAt(x, 'right');
    posesAt(x, 'left').forEach((pose, i) => {
      const a = draw(pose, null);
      const b = draw(right[i], null);
      for (let y = 0; y < HEIGHT; y++)
        for (let dx = 0; dx < DOG.width / 2; dx++) {
          expect(a.colorAt(x - 1 - dx, y)).toBe(b.colorAt(x + dx, y));
          expect(a.colorAt(x + dx, y)).toBe(b.colorAt(x - 1 - dx, y));
        }
    });
  });

  it('歩く 4 コマは、足の運びがすべて違う', () => {
    const strides = [0, 1, 2, 3].map((steps) =>
      draw({ kind: 'walk', x: 40, facing: 'right', steps }, null).data.join()
    );
    expect(new Set(strides).size).toBe(4);
  });
});
