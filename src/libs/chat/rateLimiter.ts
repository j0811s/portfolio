export type RateLimiter = {
  /**
   * key（クライアントの IP など）のリクエストを 1 回数え、上限の内側なら true を返す。
   * 上限を超えたリクエストは数えない（拒否され続けても、窓の外へ出た分から順に通れるようになる）
   */
  check: (key: string, now: number) => boolean;
};

/**
 * 直近 windowMs のあいだに key ごとに limit 回までを通す、メモリ上のレート制限（スライディングウィンドウ）。
 *
 * 時刻は呼び出し側が渡す（DOM・時計を持たない純粋な計算）。窓の外の記録は、key を数えるときと、
 * windowMs ごとの全体の見直しで捨てる（来なくなった key がメモリに残り続けないように）。
 * 数えるのはこのインスタンスのメモリの中だけなので、サーバーが複数のインスタンスで動くと、それぞれが別々に数える
 */
export function createRateLimiter({
  limit,
  windowMs,
}: {
  limit: number;
  windowMs: number;
}): RateLimiter {
  // key ごとの、窓の中で通したリクエストの時刻（古い順）
  const hits = new Map<string, number[]>();
  let lastSweep = Number.NEGATIVE_INFINITY;

  const recent = (times: readonly number[], now: number): number[] =>
    times.filter((t) => now - t < windowMs);

  const sweep = (now: number) => {
    for (const [key, times] of hits) {
      const kept = recent(times, now);
      if (kept.length === 0) {
        hits.delete(key);
      } else {
        hits.set(key, kept);
      }
    }
    lastSweep = now;
  };

  return {
    check: (key, now) => {
      if (now - lastSweep >= windowMs) sweep(now);
      const times = recent(hits.get(key) ?? [], now);
      if (times.length >= limit) {
        hits.set(key, times);
        return false;
      }
      times.push(now);
      hits.set(key, times);
      return true;
    },
  };
}
