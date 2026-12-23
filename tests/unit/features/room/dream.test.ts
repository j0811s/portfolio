import { describe, expect, it } from 'vitest';
import { pickDream, splitPosts } from '@/src/features/room/libs/dream';

const posts = ['a', 'b', 'c'];

describe('splitPosts', () => {
  it('最新の 3 件はパソコン、それより前の投稿は夢に分ける', () => {
    expect(splitPosts([1, 2, 3, 4, 5])).toEqual({ latest: [1, 2, 3], past: [4, 5] });
    expect(splitPosts([1, 2])).toEqual({ latest: [1, 2], past: [] });
  });
});

describe('pickDream', () => {
  it('乱数に応じて、どの投稿も選ばれうる', () => {
    expect([0, 0.34, 0.99].map((r) => pickDream(posts, null, () => r))).toEqual(['a', 'b', 'c']);
  });

  it('今見ている夢とは別の投稿を選ぶ', () => {
    for (const r of [0, 0.5, 0.99]) expect(pickDream(posts, 'b', () => r)).not.toBe('b');
  });

  it('1 件しか無ければ同じ投稿、無ければ null', () => {
    expect(pickDream(['a'], 'a', () => 0.5)).toBe('a');
    expect(pickDream([], null, () => 0)).toBeNull();
  });
});
