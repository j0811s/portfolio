// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMIT } from '@/src/constants/blog';
import { createMicroCMSError, createNotFoundError } from '../../helpers/microcms';

const { fetchBlogList, getServerSession, authOptions } = vi.hoisted(() => ({
  fetchBlogList: vi.fn(async () => ({ contents: [], totalCount: 0, limit: 10, offset: 0 })),
  getServerSession: vi.fn(),
  // 認証の設定を渡していることを同じ参照で確かめるため、モジュールを読み込み直しても変わらない値にする
  authOptions: {},
}));

vi.mock('resend', () => ({ Resend: vi.fn() }));
vi.mock('next-auth', () => ({ getServerSession }));
vi.mock('next/headers', () => ({ cookies: vi.fn(), draftMode: vi.fn() }));
vi.mock('@/src/app/api/auth/[...nextauth]/route', () => ({ authOptions }));
vi.mock('@/src/libs/microcms/blog', () => ({ fetchBlogList }));

const get = async (path: string) => {
  const { GET } = await import('@/src/app/api/[[...route]]/route');
  return GET(new Request(`http://localhost${path}`));
};

const getBlogList = (query: string) => get(`/api/blog?${query}`);

// 認証以外のテストはログイン済みとして呼ぶ（未ログインのテストは「/api/blog の認証」で上書きする）。
// 各 describe の afterEach の clearAllMocks は戻り値を消さないため、ここで毎回ログイン済みに戻す
beforeEach(() => {
  getServerSession.mockResolvedValue({ user: { name: 'test' } });
});

describe('/api/blog の認証', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // 本文も検索対象のため、未ログインで呼べると一致の有無から本文を推測できる（#102）
  it.each([
    ['', null],
    ['q=Next', null],
    ['limit=abc', null],
    ['q=Next', undefined],
  ])(
    '未ログイン（%s、セッション %s）は検証や取得より前に 401 を返し、microCMS に問い合わせない',
    async (query, session) => {
      getServerSession.mockResolvedValue(session);

      const res = await getBlogList(query);

      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'Unauthorized' });
      expect(fetchBlogList).not.toHaveBeenCalled();
    }
  );

  it('ログイン済みなら 200 で一覧を返す', async () => {
    const res = await getBlogList('q=Next');

    expect(res.status).toBe(200);
    expect(getServerSession).toHaveBeenCalledWith(authOptions);
    expect(fetchBlogList).toHaveBeenCalledOnce();
  });
});

describe('GET /api/blog', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('q を語ごとの AND 条件の filters に変換し、q 自体は渡さない', async () => {
    const res = await getBlogList('q=Next%20React');

    expect(res.status).toBe(200);
    expect(fetchBlogList).toHaveBeenCalledWith(
      'blog',
      expect.objectContaining({
        filters:
          '(title[contains]Next[or]content[contains]Next)[and](title[contains]React[or]content[contains]React)',
      })
    );
    expect(fetchBlogList).toHaveBeenCalledWith(
      'blog',
      expect.not.objectContaining({ q: expect.anything() })
    );
  });

  // 一覧の表示に要らない記事の本文（content）は返さない（#99）
  it('取得するフィールドを一覧の表示に使うものだけに絞り、本文（content）は返さない', async () => {
    await getBlogList('q=Next');

    expect(fetchBlogList).toHaveBeenCalledWith(
      'blog',
      expect.objectContaining({ fields: 'id,title,eyecatch,publishedAt,updatedAt' })
    );
  });

  it.each(['', 'q=', 'q=%5B%5D()'])('有効な検索語が無い場合 (%s) は絞り込まない', async (query) => {
    await getBlogList(query);

    expect(fetchBlogList).toHaveBeenCalledWith(
      'blog',
      expect.objectContaining({ filters: undefined })
    );
  });
});

describe('GET /api/blog の limit・offset の検証', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['limit=1&offset=0', 1, 0],
    ['limit=100&offset=24', 100, 24],
    // 検索画面（SearchExperience）が送る値
    [`limit=${LIMIT}&offset=${LIMIT * 2}`, LIMIT, LIMIT * 2],
    ['offset=9007199254740991', undefined, Number.MAX_SAFE_INTEGER],
    // 同じキーが重なったら、Hono の c.req.query() は先の値を返す。検証した値と送る値が食い違わないことを固定する
    ['limit=1&limit=2', 1, undefined],
  ])('正しい値（%s）は数値にして渡す', async (query, limit, offset) => {
    const res = await getBlogList(query);

    expect(res.status).toBe(200);
    expect(fetchBlogList).toHaveBeenCalledWith('blog', expect.objectContaining({ limit, offset }));
  });

  it.each(['', 'limit=&offset='])(
    '未指定・空文字（%s）は渡さず、microCMS の既定値に任せる',
    async (query) => {
      const res = await getBlogList(query);

      expect(res.status).toBe(200);
      expect(fetchBlogList).toHaveBeenCalledWith(
        'blog',
        expect.objectContaining({ limit: undefined, offset: undefined })
      );
    }
  );

  it.each([
    'limit=abc',
    'limit=0',
    'limit=101',
    'limit=-1',
    'limit=1.5',
    'limit=1e2',
    'limit=01',
    'limit=%201',
    'offset=abc',
    'offset=-1',
    'offset=1.5',
    'offset=1e2',
    'offset=01',
    'offset=9007199254740992',
    'limit=%EF%BC%91',
  ])('不正な値（%s）は microCMS に送らず 400 を返す', async (query) => {
    const res = await getBlogList(query);

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid query' });
    expect(fetchBlogList).not.toHaveBeenCalled();
  });
});

describe('/api/blog の取得失敗', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('取得に成功したら 200 で返す', async () => {
    const res = await get('/api/blog');

    expect(res.status).toBe(200);
  });

  it('取得関数が notFound() を投げたら（microCMS の 400 / 404）404 を返し、ログは出さない', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchBlogList.mockRejectedValueOnce(createNotFoundError());

    const res = await get('/api/blog');

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Not found' });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('それ以外のエラー（microCMS の障害など）は 502 を返し、エンドポイントとエラーをログに出す', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchBlogList.mockRejectedValueOnce(await createMicroCMSError({ status: 503 }));

    const res = await get('/api/blog');

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'Failed to fetch' });
    expect(consoleError).toHaveBeenCalledWith(
      '[/api/blog] microCMS からの取得に失敗しました: fetch API response status: 503 message is `error`'
    );
  });
});

describe('/api/blog のログ', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('検索語をログに含めない', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    // SDK のエラーはリクエスト URL（検索語を含む filters）を url プロパティに持っている
    fetchBlogList.mockRejectedValueOnce(
      await createMicroCMSError({ status: 503 }, { filters: 'title[contains]secret-keyword' })
    );

    await getBlogList('q=secret-keyword');

    expect(consoleError).toHaveBeenCalledOnce();
    expect(String(consoleError.mock.calls[0]?.[0])).not.toContain('secret-keyword');
  });
});
