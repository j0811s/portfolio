// 日付は Asia/Tokyo（日本時間）で扱う。Vercel のサーバー（ビルド・ISR・Functions）は UTC で動くため、
// タイムゾーンを指定しないと日本時間の 0:00〜8:59 の日時が前日になり、ブラウザ（JST）で描画し直す
// Client Component ではサーバーの HTML と食い違う（#113）。人間向けページと Markdown で同じ関数を使う。

const jstDateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** `new Date()` で解釈できる日時の文字列か（不正な値を `formatJstDate` に渡す前の確認に使う） */
export const isValidDateString = (value: string): boolean => !Number.isNaN(Date.parse(value));

/**
 * ISO 8601 の日時を日本時間の日付 `YYYY{separator}MM{separator}DD` にする。
 * 解釈できない日時は `RangeError` を投げる（黙って壊れた文字列を返さない）。表示側で握りたいときは
 * 先に `isValidDateString` で確かめる。
 *
 * @example formatJstDate('2026-01-01T00:30:00+09:00', '/') // '2026/01/01'
 */
export const formatJstDate = (iso: string, separator: string): string => {
  const parts = jstDateFormatter.formatToParts(new Date(iso));
  const get = (type: Intl.DateTimeFormatPartTypes): string => {
    const value = parts.find((part) => part.type === type)?.value;
    if (!value) {
      throw new RangeError(`Missing ${type} in formatted date`);
    }
    return value;
  };
  return [get('year'), get('month'), get('day')].join(separator);
};

/** 2 つの日時が日本時間で同じ日か */
export const isSameJstDate = (a: string, b: string): boolean =>
  formatJstDate(a, '-') === formatJstDate(b, '-');
