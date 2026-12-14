const warnedKeys = new Set<string>();

/**
 * 種類（key）ごとに 1 回だけ `console.warn` に出す。
 * 飾りのマスコットは失敗しても表示を止めないが、原因を追えるように最初の 1 回だけ残す
 * （毎フレーム・毎操作で同じ警告を出し続けないため）
 *
 * @param key 警告の種類。同じ key は 2 回目以降出さない
 * @param message `[mascot]` に続けて出す文
 */
export function warnOnce(key: string, message: string): void {
  if (warnedKeys.has(key)) return;
  warnedKeys.add(key);
  console.warn(`[mascot] ${message}`);
}

/** テスト用。出した種類を忘れる */
export function resetWarnOnce(): void {
  warnedKeys.clear();
}
