// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createMicroCMSError } from '../../helpers/microcms';

// unstable_cache は Next.js のサーバー外では動かない（incrementalCache が無い）ため、
// 渡された関数をそのまま返し、キャッシュの設定（キー・有効期間）だけを記録する
const { unstable_cache, notFound } = vi.hoisted(() => ({
  unstable_cache: vi.fn(
    (fn: (...args: unknown[]) => unknown, _keyParts?: string[], _options?: unknown) => fn
  ),
  notFound: vi.fn(),
}));
vi.mock('next/cache', () => ({ unstable_cache }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound,
}));

let blog: typeof import('@/src/libs/microcms/blog');
/** 読み込み時に unstable_cache へ渡された引数（テストの開始時には呼び出し履歴が消えているため、読み込み直後に控える） */
let cacheArgs: unknown[] | undefined;
/** 読み込み時に、タグ・カテゴリーの全件取得の unstable_cache へ渡された引数 */
let taxonomyCacheArgs: unknown[] | undefined;

beforeAll(async () => {
  // blog.ts は読み込み時に環境変数を確認するため、読み込む前に設定する
  vi.stubEnv('MICROCMS_SERVICE_DOMAIN', 'example');
  vi.stubEnv('MICROCMS_API_KEY', 'key');
  blog = await import('@/src/libs/microcms/blog');
  cacheArgs = unstable_cache.mock.calls.find(([, keyParts]) =>
    keyParts?.includes('microcms-blog-summary-all')
  );
  taxonomyCacheArgs = unstable_cache.mock.calls.find(([, keyParts]) =>
    keyParts?.includes('microcms-taxonomy-all')
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describe('fetchBlogList の並び順', () => {
  it.each([
    [
      '指定が無ければ、公開日の新しい順にする',
      { limit: 12 },
      { limit: 12, orders: '-publishedAt' },
    ],
    ['指定があれば、それに従う', { orders: 'title' }, { orders: 'title' }],
  ])('%s', async (_, queries, expected) => {
    const getList = vi.spyOn(blog.client, 'getList').mockResolvedValue({ contents: [] } as never);

    await blog.fetchBlogList('blog', queries);

    expect(getList).toHaveBeenCalledWith(expect.objectContaining({ queries: expected }));
  });
});

describe('fetchBlogSummaryAll', () => {
  it('ページの ISR と同じ 1 時間でキャッシュする', () => {
    expect(cacheArgs).toEqual([
      expect.any(Function),
      ['microcms-blog-summary-all'],
      { revalidate: 3600 },
    ]);
  });

  it('全記事の id・カテゴリ・タグ・公開日だけを取得する', async () => {
    const posts = [{ id: 'a' }, { id: 'b' }];
    const getAllContents = vi
      .spyOn(blog.client, 'getAllContents')
      .mockResolvedValue(posts as never);

    await expect(blog.fetchBlogSummaryAll()).resolves.toBe(posts);
    expect(getAllContents).toHaveBeenCalledWith({
      endpoint: 'blog',
      queries: { fields: 'id,category,tag,publishedAt' },
    });
  });

  it.each([{ status: 503 } as const, { status: 429 } as const, 'network-error' as const])(
    'microCMS の取得に失敗したら（%o）空の一覧にせず投げ直す',
    async (response) => {
      const error = await createMicroCMSError(response);
      vi.spyOn(blog.client, 'getAllContents').mockRejectedValue(error);

      await expect(blog.fetchBlogSummaryAll()).rejects.toBe(error);
    }
  );

  it.each([400, 404])(
    'microCMS が %i を返しても notFound() にせず投げ直す（サイドメニューのある全ページが 404 にならないように）',
    async (status) => {
      const error = await createMicroCMSError({ status });
      vi.spyOn(blog.client, 'getAllContents').mockRejectedValue(error);

      await expect(blog.fetchBlogSummaryAll()).rejects.toBe(error);
      expect(notFound).not.toHaveBeenCalled();
    }
  );
});

describe('fetchAllBlogId', () => {
  it('全記事の ID を返す', async () => {
    const getAllContentIds = vi
      .spyOn(blog.client, 'getAllContentIds')
      .mockResolvedValue(['a', 'b']);

    await expect(blog.fetchAllBlogId('blog')).resolves.toEqual(['a', 'b']);
    expect(getAllContentIds).toHaveBeenCalledWith({ endpoint: 'blog' });
  });

  it.each([
    { status: 400 } as const,
    { status: 404 } as const,
    { status: 503 } as const,
    'network-error' as const,
  ])('取得に失敗したら（%o）握りつぶさず、notFound() にもせず投げ直す', async (response) => {
    const error = await createMicroCMSError(response);
    vi.spyOn(blog.client, 'getAllContentIds').mockRejectedValue(error);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(blog.fetchAllBlogId('blog')).rejects.toBe(error);
    expect(notFound).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe('fetchTaxonomyAll', () => {
  it('ページの ISR と同じ 1 時間でキャッシュする', () => {
    expect(taxonomyCacheArgs).toEqual([
      expect.any(Function),
      ['microcms-taxonomy-all'],
      { revalidate: 3600 },
    ]);
  });

  it.each(['tags', 'categories'] as const)(
    '%s の id と名前だけを、すべて取得する',
    async (endpoint) => {
      const items = [{ id: 'a', name: 'A' }];
      const getAllContents = vi
        .spyOn(blog.client, 'getAllContents')
        .mockResolvedValue(items as never);

      await expect(blog.fetchTaxonomyAll(endpoint)).resolves.toBe(items);
      expect(getAllContents).toHaveBeenCalledWith({ endpoint, queries: { fields: 'id,name' } });
    }
  );

  it.each([{ status: 404 } as const, { status: 429 } as const, 'network-error' as const])(
    '取得に失敗したら（%o）空の一覧にも notFound() にもせず投げ直す',
    async (response) => {
      const error = await createMicroCMSError(response);
      vi.spyOn(blog.client, 'getAllContents').mockRejectedValue(error);

      await expect(blog.fetchTaxonomyAll('tags')).rejects.toBe(error);
      expect(notFound).not.toHaveBeenCalled();
    }
  );
});

describe('fetchTaxonomy', () => {
  it('全件のキャッシュにある id なら、1 件ずつの取得をしない', async () => {
    vi.spyOn(blog.client, 'getAllContents').mockResolvedValue([
      { id: 'react', name: 'React' },
      { id: 'vue', name: 'Vue' },
    ] as never);
    const getListDetail = vi.spyOn(blog.client, 'getListDetail');

    await expect(blog.fetchTaxonomy('tags', 'vue')).resolves.toEqual({ id: 'vue', name: 'Vue' });
    expect(getListDetail).not.toHaveBeenCalled();
  });

  it('キャッシュに無い id（キャッシュより後に作られたタグなど）なら、1 件を直接取得する', async () => {
    vi.spyOn(blog.client, 'getAllContents').mockResolvedValue([
      { id: 'react', name: 'React' },
    ] as never);
    const getListDetail = vi
      .spyOn(blog.client, 'getListDetail')
      .mockResolvedValue({ id: 'new', name: 'New' } as never);

    await expect(blog.fetchTaxonomy('categories', 'new')).resolves.toEqual({
      id: 'new',
      name: 'New',
    });
    expect(getListDetail).toHaveBeenCalledWith({
      endpoint: 'categories',
      contentId: 'new',
      queries: { fields: 'id,name' },
    });
  });

  it('タグとカテゴリーに同じ id があっても、指定したエンドポイントの名前を返す', async () => {
    vi.spyOn(blog.client, 'getAllContents').mockImplementation((async ({
      endpoint,
    }: {
      endpoint: string;
    }) => [
      { id: 'react', name: endpoint === 'tags' ? 'React（タグ）' : 'React（カテゴリー）' },
    ]) as never);

    await expect(blog.fetchTaxonomy('tags', 'react')).resolves.toEqual({
      id: 'react',
      name: 'React（タグ）',
    });
    await expect(blog.fetchTaxonomy('categories', 'react')).resolves.toEqual({
      id: 'react',
      name: 'React（カテゴリー）',
    });
  });

  it.each([{ status: 429 } as const, { status: 500 } as const, 'network-error' as const])(
    '全件の取得に失敗したら（%o）、1 件ずつの取得にも notFound() にもせず投げ直す（障害時にリクエストを増やさない）',
    async (response) => {
      notFound.mockClear();
      const error = await createMicroCMSError(response);
      vi.spyOn(blog.client, 'getAllContents').mockRejectedValue(error);
      const getListDetail = vi.spyOn(blog.client, 'getListDetail');

      await expect(blog.fetchTaxonomy('tags', 'vue')).rejects.toBe(error);
      expect(getListDetail).not.toHaveBeenCalled();
      expect(notFound).not.toHaveBeenCalled();
    }
  );

  it.each([{ status: 429 } as const, { status: 503 } as const])(
    'キャッシュに無い id の直接の取得が一時的に失敗したら（%o）、404 にせず投げ直す（#63）',
    async (response) => {
      notFound.mockClear();
      vi.spyOn(blog.client, 'getAllContents').mockResolvedValue([] as never);
      const error = await createMicroCMSError(response);
      vi.spyOn(blog.client, 'getListDetail').mockRejectedValue(error);

      await expect(blog.fetchTaxonomy('tags', 'new')).rejects.toBe(error);
      expect(notFound).not.toHaveBeenCalled();
    }
  );

  it('存在しない id なら、直接の取得で microCMS が返す 404 を notFound() にする', async () => {
    vi.spyOn(blog.client, 'getAllContents').mockResolvedValue([] as never);
    const error = await createMicroCMSError({ status: 404 });
    vi.spyOn(blog.client, 'getListDetail').mockRejectedValue(error);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    notFound.mockImplementationOnce(() => {
      throw new Error('notFound');
    });

    await expect(blog.fetchTaxonomy('tags', 'missing')).rejects.toThrow('notFound');
    expect(notFound).toHaveBeenCalled();
  });
});
