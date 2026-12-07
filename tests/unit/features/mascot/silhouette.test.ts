import { describe, expect, it } from 'vitest';
import { boltX, readSilhouette } from '@/src/features/mascot/libs/silhouette';

/** '#' を不透明にした RGBA を作る */
function rgba(rows: string[]) {
  const h = rows.length;
  const w = rows[0].length;
  const data = new Uint8ClampedArray(w * h * 4);
  rows.forEach((r, y) => {
    [...r].forEach((c, x) => {
      if (c === '#') data[(y * w + x) * 4 + 3] = 255;
    });
  });
  return { data, w, h };
}

describe('readSilhouette', () => {
  const { data, w, h } = rgba(['......', '..##..', '.####.', '.####.', '......']);
  const s = readSilhouette(data, w, h);
  it('てっぺん・下端・行の範囲', () => {
    expect(s.topRow(2)).toBe(1);
    expect(s.topRow(1)).toBe(2);
    expect(s.topRow(0)).toBeNull();
    expect(s.bottomRow()).toBe(3);
    expect(s.rowSpan(2)).toEqual({ min: 1, max: 4 });
    expect(s.rowSpan(0)).toBeNull();
  });
  it('範囲外は空', () => {
    expect(s.filled(-1, 2)).toBe(false);
    expect(s.filled(6, 2)).toBe(false);
  });
});

describe('boltX', () => {
  it('正面では体の端にすき間なく付く', () => {
    const span = { min: 4, max: 35 };
    expect(boltX({ side: 1, turned: false, projectedX: 0, cols: 40, boltW: 1, span })).toBe(36);
    expect(boltX({ side: -1, turned: false, projectedX: 0, cols: 40, boltW: 1, span })).toBe(3);
  });
  it('横向きでは左右の丸め方がそろう（鏡に映した位置）', () => {
    const span = { min: 0, max: 0 };
    const right = boltX({ side: 1, turned: true, projectedX: 33.4, cols: 40, boltW: 1, span });
    const left = boltX({ side: -1, turned: true, projectedX: 40 - 33.4, cols: 40, boltW: 1, span });
    expect(right).toBe(33);
    expect(left).toBe(40 - 1 - 33);
  });
});
