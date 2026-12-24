const LATEST_POSTS = 3;

export function splitPosts<T>(posts: readonly T[]): { latest: T[]; past: T[] } {
  return { latest: posts.slice(0, LATEST_POSTS), past: posts.slice(LATEST_POSTS) };
}

export function pickDream<T>(
  posts: readonly T[],
  current: T | null,
  random: () => number
): T | null {
  const others = posts.filter((post) => post !== current);
  const candidates = others.length > 0 ? others : posts;
  return candidates[Math.floor(random() * candidates.length)] ?? null;
}
