import { describe, expect, it } from 'vitest';
import { frequencyOf, TUNE, TUNE_BEATS } from '@/src/features/room/libs/tune';

describe('レコードの曲', () => {
  it('始まる順に並び、曲の長さの中で終わる（くり返しの継ぎ目で音が重ならない）', () => {
    for (let i = 1; i < TUNE.length; i++) expect(TUNE[i].at).toBeGreaterThanOrEqual(TUNE[i - 1].at);
    for (const note of TUNE) expect(note.at + note.length).toBeLessThanOrEqual(TUNE_BEATS);
  });

  it('音の高さを周波数にする', () => {
    expect(frequencyOf(69)).toBe(440);
    expect(frequencyOf(57)).toBe(220);
  });
});
