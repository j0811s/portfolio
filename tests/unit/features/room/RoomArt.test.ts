import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetWarnOnce } from '@/src/features/mascot/libs/warnOnce';
import { type FurnitureId, layoutRoom } from '@/src/features/room/libs/layout';
import { OUTLINE_COLOR, RoomArt } from '@/src/features/room/renderer/RoomArt';

const layout = layoutRoom(320, 200);
const frame = { fullWidth: 320, fullHeight: 200, originX: 0, originY: 0 };
const clock = { hour: 12, minute: 0 };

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

  describe('家具の縁取り', () => {
    /** 今キャンバスに出ている縁取りの画素の数（部屋全体を写し直すと消える） */
    let outlined = 0;
    let color = '';
    const setup = () => {
      outlined = 0;
      vi.stubGlobal(
        'ImageData',
        class {
          data: Uint8ClampedArray;
          constructor(width: number, height: number) {
            this.data = new Uint8ClampedArray(width * height * 4);
          }
        }
      );
      const ctx = {
        fillStyle: '',
        putImageData: (...args: unknown[]) => {
          if (args.length === 3) outlined = 0;
        },
        fillRect: () => {
          outlined += 1;
          color = ctx.fillStyle;
        },
      };
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
        ctx as unknown as CanvasRenderingContext2D
      );
      const art = new RoomArt(document.createElement('canvas'));
      return (ids: FurnitureId[], theme: 'light' | 'dark' = 'light', t: number | null = null) =>
        art.draw(layout, frame, { theme, time: 'day' }, t, clock, ids);
    };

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
