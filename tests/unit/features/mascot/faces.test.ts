import { expect, it } from 'vitest';
import { FACE_BITMAPS, MARK_BITMAPS, loadingBitmap } from '@/src/features/mascot/libs/faces';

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
it('新しい表情のビットマップ', () => {
  expect(FACE_BITMAPS.wink).toEqual(['##.......', '##...###.', '##.......']);
  expect(FACE_BITMAPS.sleepy).toEqual(['###...###', '.#.....#.']);
  expect(FACE_BITMAPS.shy).toEqual(['#.......#', '.#.....#.', '#.......#']);
});
it('目を回す表情は幅 9・高さ 3 以内', () => {
  expect(FACE_BITMAPS.dizzy.length).toBeLessThanOrEqual(3);
  for (const r of FACE_BITMAPS.dizzy) expect(r.length).toBeLessThanOrEqual(9);
});
it('記号のビットマップ', () => {
  expect(MARK_BITMAPS).toEqual({
    note: ['.##', '.#.', '.#.', '##.', '##.'],
    bang: ['#', '#', '#', '.', '#'],
    question: ['.##.', '#..#', '..#.', '.#..', '....', '.#..'],
    sweat: ['.#.', '.#.', '###', '###', '.#.'],
    z: ['###', '..#', '.#.', '#..', '###'],
  });
});
it('どのビットマップも行の長さがそろっている', () => {
  for (const rows of [...Object.values(FACE_BITMAPS), ...Object.values(MARK_BITMAPS)]) {
    expect(new Set(rows.map((r) => r.length)).size).toBe(1);
  }
});
