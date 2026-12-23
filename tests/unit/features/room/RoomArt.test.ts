import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetWarnOnce } from '@/src/features/mascot/libs/warnOnce';
import { layoutRoom } from '@/src/features/room/libs/layout';
import { RoomArt } from '@/src/features/room/renderer/RoomArt';

describe('RoomArt', () => {
  beforeEach(() => {
    resetWarnOnce();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('2D のキャンバスを使えなければ、1 回だけ警告して何も描かない（止めない）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const canvas = document.createElement('canvas');
    const art = new RoomArt(canvas);
    new RoomArt(document.createElement('canvas'));

    const frame = { fullWidth: 320, fullHeight: 200, originX: 0, originY: 0 };
    expect(() =>
      art.draw(layoutRoom(320, 200), frame, { theme: 'light', time: 'day' }, 0, {
        hour: 12,
        minute: 0,
      })
    ).not.toThrow();
    expect(canvas.width).toBe(300);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/部屋の絵を描きません/);
  });
});
