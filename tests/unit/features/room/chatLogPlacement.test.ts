import { describe, expect, it } from 'vitest';
import { fitInRoom, talkSpot } from '@/src/features/room/libs/chatLogPlacement';

describe('fitInRoom', () => {
  const room = { left: 0, top: 64, right: 1000, bottom: 664 };
  const base = { left: 16, top: 452, right: 456, bottom: 652 };

  it('部屋の内側なら、そのまま動かす', () => {
    expect(fitInRoom({ x: 100, y: -100 }, base, room)).toEqual({ x: 100, y: -100 });
  });

  it('部屋の外へ出る分は、端で止める', () => {
    expect(fitInRoom({ x: -500, y: -5000 }, base, room)).toEqual({ x: -16, y: -388 });
    expect(fitInRoom({ x: 5000, y: 500 }, base, room)).toEqual({ x: 544, y: 12 });
  });

  it('部屋より大きければ、左上にそろえる', () => {
    const small = { left: 0, top: 64, right: 300, bottom: 200 };
    expect(fitInRoom({ x: 0, y: 0 }, base, small)).toEqual({ x: -16, y: -388 });
  });
});

describe('talkSpot', () => {
  const input = {
    x: 60,
    minX: 20,
    maxX: 400,
    top: 100,
    bottom: 220,
    clearance: 40,
    log: { left: 5, right: 150, top: 170, bottom: 240 },
  };

  it('ログに重なるなら、重ならないところまで出てくる', () => {
    expect(talkSpot(input)).toBe(190);
  });

  it('ログを右へ動かしたら、近いほうの左へ出てくる', () => {
    const log = { ...input.log, left: 200, right: 345 };
    expect(talkSpot({ ...input, x: 210, log })).toBe(160);
  });

  it('横に重ならない・ログが頭の上の吹き出しより上にあるなら、動かない', () => {
    expect(talkSpot({ ...input, x: 190 })).toBeNull();
    expect(talkSpot({ ...input, log: { ...input.log, top: 10, bottom: 80 } })).toBeNull();
  });

  it('左右のどちらにも出てくる場所が無ければ、動かない', () => {
    expect(talkSpot({ ...input, log: { ...input.log, right: 380 } })).toBeNull();
  });
});
