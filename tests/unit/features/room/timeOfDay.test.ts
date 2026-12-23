import { describe, expect, it } from 'vitest';
import { timeOfDayAt, timeOfDayOf } from '@/src/features/room/libs/timeOfDay';
import { formatJstClock, jstClockOf, jstHourOf } from '@/src/libs/date/formatJstDate';

describe('jstClockOf', () => {
  it('日本時間の時と分を返す', () => {
    expect(jstClockOf(Date.parse('2026-01-01T15:04:59.999Z'))).toEqual({ hour: 0, minute: 4 });
    expect(jstClockOf(Date.parse('2026-01-01T14:59:00.000Z'))).toEqual({ hour: 23, minute: 59 });
  });

  it('解釈できない時刻は RangeError を投げる', () => {
    expect(() => jstClockOf(Number.NaN)).toThrow(RangeError);
  });
});

describe('formatJstClock', () => {
  it('日本時間の時と分を、0 埋めの HH:MM にする', () => {
    expect(formatJstClock(Date.parse('2026-01-01T15:04:59.999Z'))).toBe('00:04');
    expect(formatJstClock(Date.parse('2026-01-01T14:59:00.000Z'))).toBe('23:59');
  });
});

describe('jstHourOf', () => {
  it('日本時間の時を返す（UTC 15:00 は翌日の 0 時）', () => {
    expect(jstHourOf(Date.parse('2026-01-01T15:00:00.000Z'))).toBe(0);
    expect(jstHourOf(Date.parse('2026-01-01T14:59:59.999Z'))).toBe(23);
    expect(jstHourOf(Date.parse('2026-07-01T03:30:00.000Z'))).toBe(12);
  });

  it('解釈できない時刻は RangeError を投げる', () => {
    expect(() => jstHourOf(Number.NaN)).toThrow(RangeError);
  });
});

describe('timeOfDayAt', () => {
  it('6:00〜16:59 は昼、17:00〜18:59 は夕方、19:00〜5:59 は夜', () => {
    expect(timeOfDayAt(5)).toBe('night');
    expect(timeOfDayAt(6)).toBe('day');
    expect(timeOfDayAt(16)).toBe('day');
    expect(timeOfDayAt(17)).toBe('evening');
    expect(timeOfDayAt(18)).toBe('evening');
    expect(timeOfDayAt(19)).toBe('night');
    expect(timeOfDayAt(0)).toBe('night');
  });
});

describe('timeOfDayOf', () => {
  it('日本時間で決める（UTC の 21:00 は日本の朝 6 時で昼）', () => {
    expect(timeOfDayOf(Date.parse('2026-03-01T20:59:59.999Z'))).toBe('night');
    expect(timeOfDayOf(Date.parse('2026-03-01T21:00:00.000Z'))).toBe('day');
    expect(timeOfDayOf(Date.parse('2026-03-01T08:00:00.000Z'))).toBe('evening');
    expect(timeOfDayOf(Date.parse('2026-03-01T10:00:00.000Z'))).toBe('night');
  });
});
