import { describe, expect, it } from 'vitest';
import {
  CLEAR_MS,
  COVER_MS,
  clearedAmount,
  dreamCloudFrame,
} from '@/src/features/room/libs/dreamOpenTimeline';
import { clearMist, createMist } from '@/src/features/room/renderer/dreamCloud';

const WIDTH = 195;
const HEIGHT = 386;

const visibleDots = (amount: number): number => {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(255);
  clearMist(data, createMist(WIDTH, HEIGHT), WIDTH, amount);
  return data.filter((value, i) => i % 4 === 3 && value > 0).length;
};

describe('夢の雲の時間割', () => {
  it('吹き出しの大きさから始まり、覆い終わりには画面全体に広がりきっている', () => {
    expect(dreamCloudFrame(0)).toEqual({ spread: 0, ridges: 0, dusk: 0 });
    expect(dreamCloudFrame(COVER_MS)).toEqual({ spread: 1, ridges: 1, dusk: 1 });
  });

  it('晴れ始めは覆ったままで、最後に晴れきる', () => {
    expect(clearedAmount(0)).toBe(0);
    expect(clearedAmount(CLEAR_MS)).toBe(1);
  });
});

describe('clearMist', () => {
  it('晴れ始めは 1 ドットも消さず、最後は 1 ドットも残さない', () => {
    expect(visibleDots(0)).toBe(WIDTH * HEIGHT);
    expect(visibleDots(1)).toBe(0);
  });

  it('進むほど見えるドットが減る', () => {
    const counts = [0, 0.25, 0.5, 0.75, 1].map(visibleDots);
    expect(counts).toEqual([...new Set(counts)].sort((a, b) => b - a));
  });
});
