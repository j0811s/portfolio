import { jstHourOf } from '@/src/libs/date/formatJstDate';

/** 窓の外の空。日本時間の時刻で決める */
export type TimeOfDay = 'day' | 'evening' | 'night';

/** 夕方が始まる時（日本時間）。17:00〜18:59 が夕方 */
const EVENING_FROM = 17;
/** 夜が始まる時。19:00〜翌 5:59 が夜 */
const NIGHT_FROM = 19;
/** 昼が始まる時。6:00〜16:59 が昼 */
const DAY_FROM = 6;

/** 日本時間の時（0〜23）から、窓の外の空を決める */
export function timeOfDayAt(hour: number): TimeOfDay {
  if (hour >= DAY_FROM && hour < EVENING_FROM) return 'day';
  if (hour >= EVENING_FROM && hour < NIGHT_FROM) return 'evening';
  return 'night';
}

/** 時刻（エポックミリ秒）の、日本時間での窓の外の空 */
export function timeOfDayOf(epochMs: number): TimeOfDay {
  return timeOfDayAt(jstHourOf(epochMs));
}
