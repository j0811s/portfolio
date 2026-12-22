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

type JstDateParts = { year: string; month: string; day: string };

/** 日本時間の年・月・日（いずれも 0 埋め）。解釈できない日時は `RangeError` を投げる */
const toJstDateParts = (iso: string): JstDateParts => {
  const parts = jstDateFormatter.formatToParts(new Date(iso));
  const get = (type: Intl.DateTimeFormatPartTypes): string => {
    const value = parts.find((part) => part.type === type)?.value;
    if (!value) {
      throw new RangeError(`Missing ${type} in formatted date`);
    }
    return value;
  };
  return { year: get('year'), month: get('month'), day: get('day') };
};

/**
 * ISO 8601 の日時を日本時間の日付 `YYYY{separator}MM{separator}DD` にする。
 * 解釈できない日時は `RangeError` を投げる（黙って壊れた文字列を返さない）。表示側で握りたいときは
 * 先に `isValidDateString` で確かめる。
 *
 * @example formatJstDate('2026-01-01T00:30:00+09:00', '/') // '2026/01/01'
 */
export const formatJstDate = (iso: string, separator: string): string => {
  const { year, month, day } = toJstDateParts(iso);
  return [year, month, day].join(separator);
};

/**
 * ISO 8601 の日時の、日本時間の年（0 埋めしない。1000 年より前は 4 桁にならない）。年別アーカイブの年はこれで決める（#115）。
 * 解釈できない日時は `RangeError` を投げる。
 *
 * @example jstYearOf('2025-12-31T15:00:00.000Z') // '2026'
 */
export const jstYearOf = (iso: string): string => toJstDateParts(iso).year;

/** 2 つの日時が日本時間で同じ日か */
export const isSameJstDate = (a: string, b: string): boolean =>
  formatJstDate(a, '-') === formatJstDate(b, '-');

const jstClockFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Tokyo',
  hour: 'numeric',
  minute: 'numeric',
  hourCycle: 'h23',
});

/**
 * 時刻（エポックミリ秒）の、日本時間の時（0〜23）と分（0〜59）。ナビの部屋の窓の空と壁の時計に使う。
 * 解釈できない時刻は `RangeError` を投げる。
 *
 * @example jstClockOf(Date.parse('2026-01-01T15:04:00.000Z')) // { hour: 0, minute: 4 }
 */
export const jstClockOf = (epochMs: number): { hour: number; minute: number } => {
  const parts = jstClockFormatter.formatToParts(new Date(epochMs));
  const get = (type: 'hour' | 'minute'): number => {
    const value = parts.find((part) => part.type === type)?.value;
    if (!value) throw new RangeError(`Missing ${type} in formatted date`);
    return Number(value);
  };
  return { hour: get('hour'), minute: get('minute') };
};

/**
 * 時刻（エポックミリ秒）の、日本時間の `HH:MM`。ナビの部屋のチャットログの行に出す。
 * 解釈できない時刻は `RangeError` を投げる。
 *
 * @example formatJstClock(Date.parse('2026-01-01T15:04:00.000Z')) // '00:04'
 */
export const formatJstClock = (epochMs: number): string => {
  const { hour, minute } = jstClockOf(epochMs);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
};

/**
 * 時刻（エポックミリ秒）の、日本時間の時（0〜23）。ナビの部屋の窓の空（昼・夕方・夜）を決める。
 * 解釈できない時刻は `RangeError` を投げる。
 *
 * @example jstHourOf(Date.parse('2026-01-01T15:00:00.000Z')) // 0
 */
export const jstHourOf = (epochMs: number): number => jstClockOf(epochMs).hour;
