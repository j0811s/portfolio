import { describe, expect, it } from 'vitest';
import { formatJstDate, isSameJstDate, isValidDateString, jstYearOf } from '@/src/libs/date/formatJstDate';

describe('formatJstDate', () => {
  it('日本時間の日付を指定した区切り文字で返す', () => {
    expect(formatJstDate('2026-03-05T12:00:00+09:00', '/')).toBe('2026/03/05');
    expect(formatJstDate('2026-03-05T12:00:00+09:00', '-')).toBe('2026-03-05');
  });

  it('日本時間の 0:00〜8:59（UTC では前日）を日本時間の日付にする', () => {
    // microCMS は UTC（Z）で返す
    expect(formatJstDate('2025-12-31T15:00:00.000Z', '/')).toBe('2026/01/01');
    expect(formatJstDate('2026-01-01T00:30:00+09:00', '/')).toBe('2026/01/01');
    expect(formatJstDate('2026-01-01T08:59:59+09:00', '/')).toBe('2026/01/01');
  });

  it('日本時間の 23:59 は翌日にしない', () => {
    expect(formatJstDate('2025-12-31T14:59:59.000Z', '/')).toBe('2025/12/31');
  });

  it('区切り文字が空でも年・月・日の順に並べる（ロケールの並び順に依存しない）', () => {
    expect(formatJstDate('2026-03-05T12:00:00+09:00', '')).toBe('20260305');
  });

  it('解釈できない日時は RangeError を投げる', () => {
    expect(() => formatJstDate('invalid', '/')).toThrow(RangeError);
  });
});

describe('isSameJstDate', () => {
  it('UTC では日付が違っても、日本時間で同じ日なら true', () => {
    expect(isSameJstDate('2025-12-31T15:30:00.000Z', '2026-01-01T03:00:00.000Z')).toBe(true);
  });

  it('UTC では同じ日でも、日本時間で日付が違えば false', () => {
    expect(isSameJstDate('2026-01-01T14:00:00.000Z', '2026-01-01T16:00:00.000Z')).toBe(false);
  });
});

describe('isValidDateString', () => {
  it('ISO 8601 の日時は true、解釈できない値は false', () => {
    expect(isValidDateString('2026-01-01T00:00:00.000Z')).toBe(true);
    expect(isValidDateString('invalid')).toBe(false);
  });
});

describe('jstYearOf', () => {
  it('日本時間の年を返す（UTC では前年の 12 月 31 日でも。#115）', () => {
    expect(jstYearOf('2025-12-31T15:00:00.000Z')).toBe('2026');
    expect(jstYearOf('2025-12-31T14:59:59.999Z')).toBe('2025');
  });

  it('解釈できない日時は RangeError を投げる', () => {
    expect(() => jstYearOf('invalid')).toThrow(RangeError);
  });
});
