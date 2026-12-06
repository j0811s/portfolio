// @vitest-environment node
import { notFound } from 'next/navigation';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { fetchBlogDetail, fetchAllBlogId } = vi.hoisted(() => ({
  fetchBlogDetail: vi.fn(),
  fetchAllBlogId: vi.fn(),
}));
vi.mock('@/src/libs/microcms/blog', () => ({ fetchBlogDetail, fetchAllBlogId }));

import {
  GET,
  generateStaticParams,
  revalidate,
} from '@/src/app/(login)/blog/[postId]/index.md/route';
import { blogPostToMarkdown } from '@/src/libs/markdown/blogPostToMarkdown';

const post = {
  id: 'abc',
  title: '記事タイトル',
  content: '<p>本文</p>',
  category: [],
  tag: [],
} as unknown as Blog;
const context = { params: Promise.resolve({ postId: 'abc' }) };

afterEach(() => {
  vi.clearAllMocks();
});

describe('GET /blog/[postId]/index.md', () => {
  it('blogPostToMarkdown の結果を text/markdown で返す', async () => {
    fetchBlogDetail.mockResolvedValue(post);

    const response = await GET(new Request('http://localhost/blog/abc/index.md'), context);

    expect(fetchBlogDetail).toHaveBeenCalledWith('blog', 'abc');
    expect(response.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
    expect(await response.text()).toBe(blogPostToMarkdown(post));
  });

  it('notFound() のエラーは握りつぶさずそのまま投げる', async () => {
    fetchBlogDetail.mockImplementation(() => notFound());

    await expect(GET(new Request('http://localhost/'), context)).rejects.toMatchObject({
      digest: expect.stringContaining('NEXT_HTTP_ERROR_FALLBACK;404'),
    });
  });

  it('その他のエラーも握りつぶさず投げる', async () => {
    fetchBlogDetail.mockRejectedValue(new Error('microCMS down'));

    await expect(GET(new Request('http://localhost/'), context)).rejects.toThrow('microCMS down');
  });

  it('記事詳細と同じ ID の一覧で静的生成し、1 時間ごとに再生成する', async () => {
    fetchAllBlogId.mockResolvedValue(['a', 'b']);

    expect(await generateStaticParams()).toEqual([{ postId: 'a' }, { postId: 'b' }]);
    expect(fetchAllBlogId).toHaveBeenCalledWith('blog');
    expect(revalidate).toBe(3600);
  });
});
