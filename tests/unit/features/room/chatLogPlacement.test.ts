import { describe, expect, it } from 'vitest';
import { fitInRoom, talkSpot } from '@/src/features/room/libs/chatLogPlacement';

describe('fitInRoom', () => {
  const room = { width: 1000, height: 600 };
  const log = { width: 440, height: 200 };

  it('部屋の内側なら、そのまま置く', () => {
    expect(fitInRoom({ x: 100, y: 50 }, log, room)).toEqual({ x: 100, y: 50 });
  });

  it('部屋の外へ出る分は、端で止める', () => {
    expect(fitInRoom({ x: -500, y: -5000 }, log, room)).toEqual({ x: 0, y: 0 });
    expect(fitInRoom({ x: 5000, y: 500 }, log, room)).toEqual({ x: 560, y: 400 });
  });

  it('部屋より大きければ、左上にそろえる', () => {
    expect(fitInRoom({ x: 50, y: 50 }, log, { width: 300, height: 100 })).toEqual({ x: 0, y: 0 });
  });
});

describe('talkSpot', () => {
  const input = {
    x: 60,
    minX: 20,
    maxX: 400,
    halfWidth: 20,
    top: 100,
    bottom: 220,
    bubble: { width: 80, min: 4, max: 416 },
    gap: 2,
    log: { left: 5, right: 150, top: 170, bottom: 240 },
  };

  it('ログに重なるなら、吹き出しも重ならないところまで出てくる', () => {
    expect(talkSpot(input)).toBe(192);
  });

  it('ログを右へ動かしたら、近いほうの左へ出てくる', () => {
    const log = { ...input.log, left: 200, right: 345 };
    expect(talkSpot({ ...input, x: 210, log })).toBe(158);
  });

  it('左の壁際では吹き出しが内側へ寄ってログに重なるので、遠くても右へ出てくる', () => {
    const log = { ...input.log, left: 80, right: 225 };
    expect(talkSpot({ ...input, x: 60, log })).toBe(267);
  });

  it('横に重ならない・ログが頭の上の吹き出しより上にあるなら、動かない', () => {
    expect(talkSpot({ ...input, x: 192 })).toBeNull();
    expect(talkSpot({ ...input, log: { ...input.log, top: 10, bottom: 80 } })).toBeNull();
  });

  it('部屋のどこにも出てくる場所が無ければ、動かない', () => {
    expect(talkSpot({ ...input, log: { ...input.log, right: 380 } })).toBeNull();
  });
});
