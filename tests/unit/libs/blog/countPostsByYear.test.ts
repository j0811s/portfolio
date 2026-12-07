import { describe, expect, it } from 'vitest';
import { buildYearFilter, countPostsByYear, isValidYear } from '@/src/libs/blog/countPostsByYear';

const count = (publishedAt: (string | undefined)[]) =>
  countPostsByYear(publishedAt.map((value) => ({ publishedAt: value })) as Pick<Blog, 'publishedAt'>[]);

describe('countPostsByYear', () => {
  it('公開年ごとに記事数を数え、公開日の無い・解釈できない記事は数えない', () => {
    expect(
      count([
        '2024-01-01T03:00:00.000Z',
        '2024-12-31T00:00:00.000Z',
        '2023-06-01T00:00:00.000Z',
        undefined,
        'invalid',
      ])
    ).toEqual({ '2024': 2, '2023': 1 });
  });

  it('日本時間の 1 月 1 日 0:00〜8:59（UTC では前年）の記事は、日本時間の年に数える（#115）', () => {
    expect(
      count([
        '2025-12-31T15:00:00.000Z', // JST 2026-01-01 00:00:00.000
        '2025-12-31T23:59:59.999Z', // JST 2026-01-01 08:59:59.999
      ])
    ).toEqual({ '2026': 2 });
  });

  it('日本時間の 12 月 31 日 23:59:59.999 の記事は、翌年に数えない', () => {
    expect(count(['2025-12-31T14:59:59.999Z'])).toEqual({ '2025': 1 });
  });
});

describe('isValidYear', () => {
  it.each([
    ['2024', true],
    ['1000', true],
    ['9999', true],
    ['0000', false],
    ['0999', false],
    ['20', false],
    ['20245', false],
    ['abcd', false],
  ])('%s → %s', (year, expected) => {
    expect(isValidYear(year)).toBe(expected);
  });
});

describe('buildYearFilter', () => {
  it('日本時間のその年の範囲を、UTC の greater_than / less_than で指定する', () => {
    // greater_than・less_than は境界と同じ値を含まないので、下限は JST 1/1 0:00 の 1 ミリ秒前、上限は翌年 JST 1/1 0:00
    expect(buildYearFilter('2026')).toBe(
      'publishedAt[greater_than]2025-12-31T14:59:59.999Z[and]publishedAt[less_than]2026-12-31T15:00:00.000Z'
    );
  });

  it('前年は 4 桁に 0 埋めする', () => {
    expect(buildYearFilter('1000')).toBe(
      'publishedAt[greater_than]0999-12-31T14:59:59.999Z[and]publishedAt[less_than]1000-12-31T15:00:00.000Z'
    );
  });

  it('countPostsByYear と同じ境界になる（境界の日時が、数える年と filters の範囲で一致する）', () => {
    // filters の範囲を JS で再現し、countPostsByYear の年と食い違わないことを確かめる
    const inRange = (iso: string, year: string) => {
      const [, lower, upper] =
        buildYearFilter(year).match(/greater_than\](.+?)\[and\].*less_than\](.+)$/) ?? [];
      // filters の書式が変わって取り出せなくなったら、ここで原因が分かるように失敗させる
      expect(lower).toBeDefined();
      expect(upper).toBeDefined();
      const t = Date.parse(iso);
      return t > Date.parse(lower) && t < Date.parse(upper);
    };
    for (const iso of [
      '2025-12-31T14:59:59.999Z',
      '2025-12-31T15:00:00.000Z',
      '2026-06-15T12:00:00.000Z',
      '2026-12-31T14:59:59.999Z',
      '2026-12-31T15:00:00.000Z',
    ]) {
      const [year] = Object.keys(count([iso]));
      expect(inRange(iso, year)).toBe(true);
      expect(inRange(iso, String(Number(year) - 1))).toBe(false);
      expect(inRange(iso, String(Number(year) + 1))).toBe(false);
    }
  });
});
