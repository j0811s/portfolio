// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SITE_URL } from '@/src/constants/site';

const { getAllContents } = vi.hoisted(() => ({ getAllContents: vi.fn() }));
vi.mock('@/src/libs/microcms/blog', () => ({ client: { getAllContents } }));

import sitemap from '@/src/app/sitemap';

/** エンドポイントごとの取得結果を返すように getAllContents を設定する（Error ならその取得を失敗させる） */
const respond = (results: Record<'blog' | 'categories' | 'tags', unknown[] | Error>) => {
  getAllContents.mockImplementation(async ({ endpoint }: { endpoint: keyof typeof results }) => {
    const result = results[endpoint];
    if (result instanceof Error) throw result;
    return result;
  });
};

afterEach(() => {
  vi.clearAllMocks();
});

describe('sitemap', () => {
  it('固定ページ・記事・カテゴリー・タグの URL を返し、記事の更新日時は updatedAt を使う', async () => {
    respond({
      blog: [{ id: 'post-1', updatedAt: '2024-05-01T00:00:00.000Z' }],
      categories: [{ id: 'frontend' }],
      tags: [{ id: 'react' }],
    });

    const entries = await sitemap();
    const urls = entries.map(({ url }) => url);

    // 固定ページ 5 件 + 記事・カテゴリー・タグ各 1 件（余分な URL や重複が混ざらないこと）
    expect(urls).toHaveLength(8);

    expect(urls).toEqual(
      expect.arrayContaining([
        `${SITE_URL}/`,
        `${SITE_URL}/blog/`,
        `${SITE_URL}/blog/post-1/`,
        `${SITE_URL}/blog/categories/frontend/`,
        `${SITE_URL}/blog/tags/react/`,
      ])
    );
    const post = entries.find(({ url }) => url === `${SITE_URL}/blog/post-1/`);
    expect(post?.lastModified).toEqual(new Date('2024-05-01T00:00:00.000Z'));
    expect(getAllContents).toHaveBeenCalledWith({
      endpoint: 'blog',
      queries: { fields: 'id,updatedAt' },
    });
  });

  it.each(['blog', 'categories', 'tags'] as const)(
    '%s の取得に失敗したら、空の一覧にせずエラーを投げる（抜けのある sitemap をキャッシュしない）',
    async (failing) => {
      const error = new Error('microCMS down');
      respond({ blog: [], categories: [], tags: [], [failing]: error });

      await expect(sitemap()).rejects.toBe(error);
    }
  );
});
