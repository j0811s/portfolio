import { expect, it } from 'vitest';
import { IDLE_MS, IdleTracker } from '@/src/features/mascot/libs/idle';

it('60 秒操作が無いと眠り、操作で起きる', () => {
  const t = new IdleTracker(0);
  expect(t.isAsleep(IDLE_MS - 1)).toBe(false);
  expect(t.isAsleep(IDLE_MS)).toBe(true);
  t.markActive(IDLE_MS + 10);
  expect(t.isAsleep(IDLE_MS + 11)).toBe(false);
});
