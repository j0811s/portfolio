import { describe, expect, it } from 'vitest';
import { createRateLimiter } from '@/src/libs/chat/rateLimiter';

describe('createRateLimiter', () => {
  it('窓の中で limit 回までは通し、次からは断る', () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 60_000 });

    expect([0, 1, 2].map((t) => limiter.check('a', t))).toEqual([true, true, true]);
    expect(limiter.check('a', 3)).toBe(false);
  });

  it('key ごとに数える', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });

    expect(limiter.check('a', 0)).toBe(true);
    expect(limiter.check('b', 0)).toBe(true);
    expect(limiter.check('a', 1)).toBe(false);
  });

  it('一番古いリクエストから windowMs たつと、また通す', () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
    limiter.check('a', 0);
    limiter.check('a', 30_000);

    expect(limiter.check('a', 59_999)).toBe(false);
    expect(limiter.check('a', 60_000)).toBe(true);
    // 30_000 の分はまだ窓の中
    expect(limiter.check('a', 60_001)).toBe(false);
  });

  it('断ったリクエストは数えない（断られ続けても、窓の外へ出た分から順に通れる）', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000 });
    limiter.check('a', 0);
    for (let t = 100; t < 1000; t += 100) expect(limiter.check('a', t)).toBe(false);

    expect(limiter.check('a', 1000)).toBe(true);
  });

  it('来なくなった key を見直したあとも、ほかの key を正しく数える', () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000 });
    limiter.check('old', 0);
    limiter.check('b', 1500);

    // 全体の見直し（old を捨てる）が走ったあとも、b の 1 回目は残っている
    expect(limiter.check('b', 2100)).toBe(true);
    expect(limiter.check('b', 2200)).toBe(false);
    expect(limiter.check('old', 2300)).toBe(true);
  });
});
