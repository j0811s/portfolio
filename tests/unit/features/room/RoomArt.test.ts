import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetWarnOnce } from '@/src/features/mascot/libs/warnOnce';
import { type FurnitureId, layoutRoom, type RoomLayout } from '@/src/features/room/libs/layout';
import { drawDog } from '@/src/features/room/renderer/dog';
import { furnitureOutline } from '@/src/features/room/renderer/paint';
import { OUTLINE_COLOR, RoomArt } from '@/src/features/room/renderer/RoomArt';
import { Raster } from '@/src/features/room/renderer/raster';

const layout = layoutRoom(320, 200);
const frame = { fullWidth: 320, fullHeight: 200, originX: 0, originY: 0 };
const clock = { hour: 12, minute: 0 };

class ImageDataStub {
  readonly data: Uint8ClampedArray;
  constructor(width: number, height: number) {
    this.data = new Uint8ClampedArray(width * height * 4);
  }
}

describe('RoomArt', () => {
  beforeEach(() => {
    resetWarnOnce();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('2D のキャンバスを使えなければ、1 回だけ警告して何も描かない（止めない）', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const canvas = document.createElement('canvas');
    const art = new RoomArt(canvas);
    new RoomArt(document.createElement('canvas'));

    expect(() =>
      art.draw(layout, frame, { theme: 'light', time: 'day' }, 0, clock, [])
    ).not.toThrow();
    expect(canvas.width).toBe(300);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/部屋の絵を描きません/);
  });

  describe('動く部分の描き直し', () => {
    /** putImageData で写した絵を覚えるキャンバス。部屋の画素だけを持つ */
    const setup = (room: RoomLayout) => {
      const { width, height } = room;
      const shown = new Uint8ClampedArray(width * height * 4);
      vi.stubGlobal('ImageData', ImageDataStub);
      const ctx = {
        putImageData: (image: ImageDataStub, ...[, , x, y, w, h]: number[]) => {
          const box = { x: x ?? 0, y: y ?? 0, width: w ?? width, height: h ?? height };
          for (let row = box.y; row < box.y + box.height; row++) {
            const start = (row * width + box.x) * 4;
            shown.set(image.data.subarray(start, start + box.width * 4), start);
          }
        },
      };
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValueOnce(
        ctx as unknown as CanvasRenderingContext2D
      );
      const art = new RoomArt(document.createElement('canvas'));
      const at = { fullWidth: width, fullHeight: height, originX: 0, originY: 0 };
      return (t: number) => {
        art.draw(room, at, { theme: 'light', time: 'day' }, t, clock, []);
        return shown;
      };
    };

    it.each([
      [320, 240],
      [422, 163],
      [187, 270],
    ])('%i×%i: 動かし続けても、その時刻に初めて描いた絵と同じ（残像が出ない）', (w, h) => {
      const room = layoutRoom(w, h);
      const running = setup(room);
      for (let t = 0; t < 70; t += 0.7) {
        const fresh = setup(room)(t);
        const left = running(t).filter((value, i) => value !== fresh[i]);
        expect(left.length, `${t} 秒`).toBe(0);
      }
    });
  });

  describe('家具の縁取り', () => {
    /** 今キャンバスに出ている縁取りの画素の数（部屋全体を写し直すと消える） */
    let outlined = 0;
    let color = '';
    /** 描いた縁取りの画素（キャンバスの座標） */
    let dots: { x: number; y: number }[] = [];
    const setup = () => {
      outlined = 0;
      dots = [];
      vi.stubGlobal('ImageData', ImageDataStub);
      const ctx = {
        fillStyle: '',
        putImageData: (...args: unknown[]) => {
          if (args.length !== 3) return;
          outlined = 0;
          dots = [];
        },
        fillRect: (x: number, y: number) => {
          outlined += 1;
          dots.push({ x, y });
          color = ctx.fillStyle;
        },
      };
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
        ctx as unknown as CanvasRenderingContext2D
      );
      const art = new RoomArt(document.createElement('canvas'));
      return (
        ids: FurnitureId[],
        theme: 'light' | 'dark' = 'light',
        t: number | null = null,
        room = layout,
        at = frame
      ) => art.draw(room, at, { theme, time: 'day' }, t, clock, ids);
    };

    it('部屋の位置（origin）だけずらして描き、部屋の大きさが変わったら新しい配置で縁取る', () => {
      const draw = setup();
      const shifted = (room: typeof layout, at: typeof frame) =>
        furnitureOutline(room, 'shelf').map((p) => ({ x: p.x + at.originX, y: p.y + at.originY }));
      const at = { fullWidth: 340, fullHeight: 230, originX: 10, originY: 15 };
      draw(['shelf'], 'light', null, layout, at);
      expect(dots).toEqual(shifted(layout, at));

      const small = layoutRoom(200, 180);
      const smallAt = { fullWidth: 210, fullHeight: 200, originX: 5, originY: 10 };
      draw(['shelf'], 'light', null, small, smallAt);
      expect(dots).toEqual(shifted(small, smallAt));
    });

    it('ベッドの前にいる犬には、ベッドの縁取りを重ねない', () => {
      const draw = setup();
      const room = layoutRoom(422, 163);
      const at = { fullWidth: 422, fullHeight: 163, originX: 0, originY: 0 };
      draw(['bed'], 'light', null, room, at);
      const dog = new Raster(422, 163);
      drawDog(dog, room.decor.dog, null, 'day');
      const hidden = furnitureOutline(room, 'bed').filter(({ x, y }) => dog.isPainted(x, y));
      expect(hidden.length).toBeGreaterThan(0);
      expect(dots.filter(({ x, y }) => dog.isPainted(x, y))).toEqual([]);
    });

    it('止まった絵（動きを減らす設定）でも、縁取りを付け外しする', () => {
      const draw = setup();
      draw([]);
      expect(outlined).toBe(0);
      draw(['shelf']);
      const shelf = outlined;
      expect(shelf).toBeGreaterThan(0);
      draw(['desk', 'shelf']);
      expect(outlined).toBeGreaterThan(shelf);
      draw([]);
      expect(outlined).toBe(0);
    });

    it('テーマごとの色で縁取り、動く絵では毎フレーム重ねる', () => {
      const draw = setup();
      draw(['bed'], 'light', 0);
      expect(color).toBe(OUTLINE_COLOR.light);
      const once = outlined;
      draw(['bed'], 'light', 0.1);
      expect(outlined).toBe(once * 2);
      draw(['bed'], 'dark', 0.2);
      expect(color).toBe(OUTLINE_COLOR.dark);
    });
  });
});
