import { expect, it } from 'vitest';
import { FACE_BITMAPS, loadingBitmap } from '@/src/features/mascot/libs/faces';

it('60px の画面（縁 1 ドットを除いて 13×9）に収まる', () => {
  for (const rows of [...Object.values(FACE_BITMAPS), loadingBitmap('all')]) {
    expect(rows.length).toBeLessThanOrEqual(9);
    for (const r of rows) expect(r.length).toBeLessThanOrEqual(13);
  }
});
it('読み込み中は 1 つずつ点く', () => {
  expect(loadingBitmap(0)).toEqual(['#.o.o']);
  expect(loadingBitmap(2)).toEqual(['o.o.#']);
  expect(loadingBitmap('all')).toEqual(['#.#.#']);
});
