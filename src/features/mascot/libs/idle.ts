/** 最後の操作からこの時間（ミリ秒）が経つとマスコットは眠る */
export const IDLE_MS = 60_000;

/** 最後の操作の時刻を覚えて、眠るかどうかを判定する */
export class IdleTracker {
  private lastActiveAt: number;

  constructor(now: number) {
    this.lastActiveAt = now;
  }

  /** 操作があったことを記録する */
  markActive(now: number): void {
    this.lastActiveAt = now;
  }

  /** 最後の操作から IDLE_MS 以上経っていれば true */
  isAsleep(now: number): boolean {
    return now - this.lastActiveAt >= IDLE_MS;
  }
}
