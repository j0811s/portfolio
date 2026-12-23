import { describe, expect, it } from 'vitest';
import {
  bodyTurn,
  cellsFor,
  devicePxPerDot,
  eyeOffset,
  normalizePointer,
  sizeForViewport,
  TURN_RAD_PER_STEP,
  turnStep,
} from '@/src/features/mascot/libs/grid';

describe('grid', () => {
  it('幅 768px 以上は 80px、未満は 60px', () => {
    expect(sizeForViewport(true)).toBe(80);
    expect(sizeForViewport(false)).toBe(60);
  });
  it('1 ドット 2px でドット数を決める', () => {
    expect(cellsFor(80)).toBe(40);
    expect(cellsFor(60)).toBe(30);
  });
  it('1 ドットのデバイスピクセルは整数', () => {
    expect(devicePxPerDot(1)).toBe(2);
    expect(devicePxPerDot(2)).toBe(4);
    expect(devicePxPerDot(1.5)).toBe(3);
    expect(devicePxPerDot(1.25)).toBe(3);
    expect(devicePxPerDot(0.25)).toBe(1);
  });
  it('向きは 5 段階', () => {
    expect(turnStep(0)).toBe(0);
    expect(turnStep(0.24)).toBe(0);
    expect(turnStep(0.26)).toBe(1);
    expect(turnStep(-1)).toBe(-2);
    expect(turnStep(5)).toBe(2);
  });
  it('ポインターを −1〜1 に正規化する', () => {
    expect(normalizePointer(60, 700, { cx: 60, cy: 700 }, { w: 1200, h: 800 })).toEqual({
      nx: 0,
      ny: 0,
    });
    expect(normalizePointer(1200, 0, { cx: 60, cy: 700 }, { w: 1200, h: 800 })).toEqual({
      nx: 1,
      ny: -1,
    });
    expect(normalizePointer(5000, 700, { cx: 60, cy: 700 }, { w: 1200, h: 800 }).nx).toBe(1);
  });
  it('左右（上下）は、それぞれの側の画面の端までの距離で割る', () => {
    const rect = { cx: 60, cy: 700 };
    const viewport = { w: 1200, h: 800 };
    // 左端は −1（左を一番向く）
    expect(normalizePointer(0, 700, rect, viewport).nx).toBe(-1);
    expect(turnStep(normalizePointer(0, 700, rect, viewport).nx)).toBe(-2);
    // 中心から左へ cx の 30% → −1 段階
    expect(turnStep(normalizePointer(60 - 0.3 * 60, 700, rect, viewport).nx)).toBe(-1);
    // 右側は右端までの 1140px で割る
    expect(normalizePointer(630, 700, rect, viewport).nx).toBe(0.5);
    expect(turnStep(normalizePointer(1200, 700, rect, viewport).nx)).toBe(2);
    // 下側は下端までの 100px で割る
    expect(normalizePointer(60, 750, rect, viewport).ny).toBe(0.5);
    expect(normalizePointer(60, 800, rect, viewport).ny).toBe(1);
  });
  it('端までの距離が 0 の側は 0 にする（-0 にもしない）', () => {
    expect(normalizePointer(-10, 800, { cx: 0, cy: 800 }, { w: 1200, h: 800 })).toEqual({
      nx: 0,
      ny: 0,
    });
    // toBe は Object.is で比べるので -0 なら失敗する
    expect(normalizePointer(-10, 900, { cx: 0, cy: 800 }, { w: 1200, h: 800 }).nx).toBe(0);
    expect(normalizePointer(-10, 900, { cx: 0, cy: 800 }, { w: 1200, h: 800 }).ny).toBe(0);
  });
  it('目のずれ', () => {
    expect(eyeOffset(1, -1)).toEqual({ x: 0.045, y: 0.035 });
  });
});

describe('bodyTurn', () => {
  const front = { step: 0, rotY: 0, back: false };

  it('決まった向きが無ければ視線の方を向き、決まった向きはそのまま向く（左下のマスコットの向きは今までどおり）', () => {
    expect(bodyTurn({ facing: null, lying: false }, 0.6, false)).toEqual({
      step: 1,
      rotY: TURN_RAD_PER_STEP,
      back: false,
    });
    expect(bodyTurn({ facing: -2, lying: false }, 1, false)).toEqual({
      step: -2,
      rotY: -2 * TURN_RAD_PER_STEP,
      back: false,
    });
    expect(bodyTurn({ facing: 0, lying: false }, 1, false)).toEqual(front);
  });

  it('眠っている・動きを減らす設定（still）と、寝転ぶときは正面', () => {
    expect(bodyTurn({ facing: 2, lying: false }, 1, true)).toEqual(front);
    expect(bodyTurn({ facing: null, lying: false }, 1, true)).toEqual(front);
    expect(bodyTurn({ facing: 2, lying: true }, 1, false)).toEqual(front);
  });

  it("'back' は半回転して背中を見せ、動きを減らす設定でも同じ（寝転ぶときは正面）", () => {
    const back = { step: 0, rotY: Math.PI, back: true };
    expect(bodyTurn({ facing: 'back', lying: false }, 1, false)).toEqual(back);
    expect(bodyTurn({ facing: 'back', lying: false }, -1, true)).toEqual(back);
    expect(bodyTurn({ facing: 'back', lying: true }, 0, false)).toEqual(front);
  });
});
