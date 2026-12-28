import { describe, expect, it } from 'vitest';
import { layoutRoom, overlaps, type RoomLayout } from '@/src/features/room/libs/layout';
import {
  applyLighting,
  gainMap,
  lightingFor,
  lightSampler,
} from '@/src/features/room/renderer/lighting';
import { dogBox, drawDog } from '@/src/features/room/renderer/dog';
import { animatedParts, paintStatic } from '@/src/features/room/renderer/paint';
import { Raster, SURFACE } from '@/src/features/room/renderer/raster';

const SIZES = [
  [195, 390],
  [384, 480],
  [640, 368],
] as const;
const clock = { hour: 10, minute: 30 };
const ADDED = ['door', 'record', 'tank'];
const has = (layout: RoomLayout, id: string) => layout.furniture.some((f) => f.id === id);

describe('paintStatic・animatedParts', () => {
  it.each(SIZES)('%i×%i: 部屋全体を描き、窓・画面・電球の明かりを返す', (w, h) => {
    const layout = layoutRoom(w, h);
    const r = new Raster(w, h);
    const lights = paintStatic(r, layout, 'night');
    // すべての画素を塗る（透明な隙間が無い）
    for (let i = 3; i < r.data.length; i += 4) expect(r.data[i]).toBe(255);
    expect(lights.map((l) => l.kind)).toEqual(expect.arrayContaining(['win', 'mon', 'lamp']));
  });

  it.each(SIZES)('%i×%i: 動く部分は部屋の中に収まり、互いに重ならない', (w, h) => {
    const layout = layoutRoom(w, h);
    const parts = animatedParts(layout, 'day');
    for (const { box } of parts) {
      expect(box.x).toBeGreaterThanOrEqual(layout.wallLeft);
      expect(box.x + box.width).toBeLessThanOrEqual(layout.wallRight);
      expect(box.y).toBeGreaterThanOrEqual(layout.wallTop);
      expect(box.y + box.height).toBeLessThanOrEqual(layout.walkY + 5);
    }
    for (let i = 0; i < parts.length; i++) {
      for (let j = i + 1; j < parts.length; j++) {
        const a = parts[i].box;
        const b = parts[j].box;
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        expect(apart).toBe(true);
      }
    }
  });

  it('ドア・レコード・水槽・犬の動く部分は、高さ 120 ドット以上の部屋ならほかの動く部分に重ならない', () => {
    const overlapped: string[] = [];
    for (let w = 130; w <= 480; w += 5) {
      for (let h = 120; h <= 270; h += 5) {
        const layout = layoutRoom(w, h);
        const boxes = animatedParts(layout, 'day').map((part) => part.box);
        const added = boxes.slice(boxes.length - 1 - ADDED.filter((id) => has(layout, id)).length);
        for (const a of added) {
          for (const b of boxes) {
            if (a !== b && overlaps(a, b)) overlapped.push(`${w}×${h}`);
          }
        }
      }
    }
    expect(overlapped).toEqual([]);
  });

  it('レコードをかける・ドアを開けると、その家具の絵だけが変わる', () => {
    const layout = layoutRoom(640, 368);
    const paint = (live: { playing?: boolean; doorOpen?: boolean }) => {
      const r = new Raster(640, 368);
      for (const part of animatedParts(layout, 'day')) {
        r.setClip(part.box);
        part.paint(r, null, { ...clock, ...live });
      }
      return r;
    };
    const still = paint({});
    for (const [id, live] of [
      ['record', { playing: true }],
      ['door', { doorOpen: true }],
    ] as const) {
      const f = layout.furniture.find((item) => item.id === id);
      if (!f) throw new Error(`${id} が無い`);
      const changed = paint(live);
      let count = 0;
      let outside = 0;
      for (let y = 0; y < 368; y++) {
        for (let x = 0; x < 640; x++) {
          if (still.colorAt(x, y) === changed.colorAt(x, y)) continue;
          count++;
          if (x < f.x || x >= f.x + f.width || y < f.y || y >= f.y + f.height) outside++;
        }
      }
      expect(count).toBeGreaterThan(0);
      expect(outside).toBe(0);
    }
  });

  it('動く部分は、止まった絵（null）なら何度描いても同じ', () => {
    const layout = layoutRoom(640, 368);
    const a = new Raster(640, 368);
    const b = new Raster(640, 368);
    for (const part of animatedParts(layout, 'night')) {
      part.paint(a, null, clock);
      part.paint(b, null, clock);
    }
    expect(a.data).toEqual(b.data);
  });
});

describe('applyLighting', () => {
  const layout = layoutRoom(640, 368);
  const r = new Raster(640, 368);
  const lights = paintStatic(r, layout, 'night');
  for (const part of animatedParts(layout, 'night')) part.paint(r, null, clock);
  const box = { x: 0, y: 0, width: 640, height: 368 };
  const lit = (theme: 'light' | 'dark') => {
    const out = new Uint8ClampedArray(r.data.length);
    applyLighting(r, out, box, gainMap(r.width, r.height, lightingFor(theme, 'night'), lights));
    return out;
  };
  const brightness = (data: Uint8ClampedArray, x: number, y: number) => {
    const i = (y * 640 + x) * 4;
    return data[i] + data[i + 1] + data[i + 2];
  };

  it('ライトの昼は色を変えない', () => {
    const out = new Uint8ClampedArray(r.data.length);
    applyLighting(r, out, box, gainMap(r.width, r.height, lightingFor('light', 'day'), lights));
    expect(out).toEqual(r.data);
  });

  it('ダークの夜は、明かりから遠い壁を暗くし、光る画素（窓の空）はそのまま', () => {
    const dark = lit('dark');
    const light = lit('light');
    // 明かりの無い壁（右上の隅の近く）
    const x = layout.wallRight - 20;
    const y = layout.wallTop + 40;
    expect(brightness(dark, x, y)).toBeLessThan(brightness(light, x, y) / 2);
    const win = layout.furniture.find((f) => f.id === 'window');
    if (!win) throw new Error('窓が無い');
    const wx = win.x + Math.floor(win.width / 4);
    const wy = win.y + Math.floor(win.height / 4);
    expect(r.surfaceAt(wx, wy)).toBe(SURFACE.emissive);
    expect(brightness(dark, wx, wy)).toBe(brightness(r.data, wx, wy));
  });

  describe.each([
    { place: '明かりの遠く', w: 640, h: 368, time: 'night', ratio: 2 },
    { place: 'スタンドの近く', w: 450, h: 192, time: 'day', ratio: 1.2 },
  ] as const)('暗い部屋の犬（$place）', ({ w, h, time, ratio }) => {
    const layout = layoutRoom(w, h);
    const r = new Raster(w, h);
    const lights = paintStatic(r, layout, time);
    drawDog(r, layout.decor.dog, null, time);
    const area = dogBox(layout.decor.dog);
    const dark = new Uint8ClampedArray(r.data.length);
    applyLighting(r, dark, area, gainMap(w, h, lightingFor('dark', time), lights));
    const brightnessAt = (x: number, y: number) => {
      const i = (y * w + x) * 4;
      return dark[i] + dark[i + 1] + dark[i + 2];
    };
    const isWhiteCoat = (x: number, y: number) =>
      r.surfaceAt(x, y) === SURFACE.creature && r.colorAt(x, y) === 0xffffff;
    const dots = Array.from({ length: area.width * area.height }, (_, i) => ({
      x: area.x + (i % area.width),
      y: area.y + Math.floor(i / area.width),
    }));
    const coat = dots.filter(({ x, y }) => isWhiteCoat(x, y));

    it(`白い体は、まわりの床の ${ratio} 倍より明るい`, () => {
      const floor = dots.filter(({ x, y }) => r.surfaceAt(x, y) === SURFACE.plain);
      const average = floor.reduce((sum, { x, y }) => sum + brightnessAt(x, y), 0) / floor.length;
      expect(coat.length).toBeGreaterThan(50);
      for (const { x, y } of coat) expect(brightnessAt(x, y)).toBeGreaterThan(average * ratio);
    });

    it('白い体は網点にならず、隣のドットとほとんど同じ明るさになる', () => {
      for (const { x, y } of coat.filter((dot) => isWhiteCoat(dot.x + 1, dot.y))) {
        const step = Math.abs(brightnessAt(x + 1, y) - brightnessAt(x, y));
        expect(step).toBeLessThan(brightnessAt(x, y) * 0.1);
      }
    });
  });
});

describe('lightSampler', () => {
  const layout = layoutRoom(640, 368);
  const r = new Raster(640, 368);
  const lights = paintStatic(r, layout, 'night');
  const box = { x: 0, y: 0, width: 640, height: 368 };

  it('部屋の絵（applyLighting）が各画素に掛けるのと同じ倍率を返す', () => {
    const lit = lightingFor('dark', 'night');
    const out = new Uint8ClampedArray(r.data.length);
    applyLighting(r, out, box, gainMap(r.width, r.height, lit, lights));
    const sample = lightSampler(lit, lights);
    let checked = 0;
    for (let y = 0; y < 368; y += 7) {
      for (let x = 0; x < 640; x += 5) {
        const p = y * 640 + x;
        if (r.surfaceAt(x, y) !== SURFACE.plain) continue;
        const gain = sample(x, y);
        for (let c = 0; c < 3; c++) {
          const expected = Math.min(255, r.data[p * 4 + c] * gain[c]);
          expect(Math.abs(out[p * 4 + c] - expected)).toBeLessThanOrEqual(0.5);
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('ダークの夜は明かりから遠い所を暗く、デスクライトの近くを明るくする。ライトの昼は 1', () => {
    const sample = lightSampler(lightingFor('dark', 'night'), lights);
    const lamp = lights.find((l) => l.kind === 'lamp' && l.r > 100);
    if (!lamp) throw new Error('デスクライトが無い');
    const far = sample(layout.wallRight - 20, layout.wallTop + 40);
    const near = sample(Math.floor(lamp.x), Math.floor(lamp.y) + 4);
    expect(far[0] + far[1] + far[2]).toBeLessThan(1);
    expect(near[0]).toBeGreaterThan(far[0] * 2);
    expect(lightSampler(lightingFor('light', 'day'), lights)(100, 100)).toEqual([1, 1, 1]);
  });
});
