import { formatJstDate, isValidDateString } from '@/src/libs/date/formatJstDate';

/**
 * 日時を日本時間の `YYYY/MM/DD` で表示する。`dateTime` 属性には元の日時をそのまま入れる。
 * 空・解釈できない日時は何も出さない（1 件の不正な値で一覧のページ全体をエラーにしない）。
 */
function DateTime({ date }: { date: string }) {
  if (!date || !isValidDateString(date)) {
    return null;
  }

  return <time dateTime={date}>{formatJstDate(date, '/')}</time>;
}

export default DateTime;
