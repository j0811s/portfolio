/**
 * 夢に出す投稿を 1 件選ぶ。今見ている夢（current）とは別の投稿にする（1 件しか無ければ同じもの）。
 * random は 0 以上 1 未満を返す（Math.random）
 */
export function pickDream<T>(
  posts: readonly T[],
  current: T | null,
  random: () => number
): T | null {
  const others = posts.filter((post) => post !== current);
  const candidates = others.length > 0 ? others : posts;
  return candidates[Math.floor(random() * candidates.length)] ?? null;
}
