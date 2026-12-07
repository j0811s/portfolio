import { isValidDateString, jstYearOf } from '@/src/libs/date/formatJstDate';

/**
 * 公開年ごとの記事数を数える（公開日の無い・解釈できない記事は数えない）。
 * サイドメニューの年別アーカイブと、年別一覧のページ数の計算で共有する。
 * 年は日本時間で決める。microCMS の `publishedAt` は UTC で返るため、先頭 4 文字では
 * 日本時間の 1 月 1 日 0:00〜8:59 の記事が前年になる（#115）。年別一覧の取得（`buildYearFilter`）と同じ境界にする。
 */
export const countPostsByYear = (contents: Pick<Blog, 'publishedAt'>[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const post of contents) {
    if (!post.publishedAt || !isValidDateString(post.publishedAt)) continue;
    const year = jstYearOf(post.publishedAt);
    counts[year] = (counts[year] ?? 0) + 1;
  }
  return counts;
};

/**
 * URL の年が 1000〜9999 の 4 桁の数字か。`20` のような部分一致の値や、前年が負になる `0000` で
 * 壊れた filters を microCMS に送らないため。
 */
export const isValidYear = (year: string): boolean => /^[1-9]\d{3}$/.test(year);

/**
 * 日本時間のその年（1 月 1 日 0:00 以上、翌年 1 月 1 日 0:00 未満）に公開された記事を取る microCMS の filters。
 * 日時は UTC で指定し、`greater_than` / `less_than` は境界と同じ値を含まない（microCMS のドキュメント）ので、
 * 下限は日本時間の 1 月 1 日 0:00 の 1 ミリ秒前にする（`publishedAt` はミリ秒まで持つ）。
 * 日本時間は夏時間が無く常に UTC+9 なので、境界は文字列で組み立てる。`isValidYear` を通した年を渡す。
 *
 * @example buildYearFilter('2026')
 * // 'publishedAt[greater_than]2025-12-31T14:59:59.999Z[and]publishedAt[less_than]2026-12-31T15:00:00.000Z'
 */
export const buildYearFilter = (year: string): string =>
  `publishedAt[greater_than]${String(Number(year) - 1).padStart(4, '0')}-12-31T14:59:59.999Z[and]publishedAt[less_than]${year}-12-31T15:00:00.000Z`;
