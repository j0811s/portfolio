// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ルートはもう fetchBlogDetail・fetchSkillAll を import しないが、エンドポイントを戻したときに
// 「取得関数が呼ばれた」ことで検出できるよう、モックして呼ばれないことを確かめる
const { fetchBlogList, fetchBlogDetail, fetchSkillAll } = vi.hoisted(() => ({
  fetchBlogList: vi.fn(),
  fetchBlogDetail: vi.fn(),
  fetchSkillAll: vi.fn(),
}));

vi.mock('resend', () => ({ Resend: vi.fn() }));
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: vi.fn(), draftMode: vi.fn() }));
vi.mock('@/src/app/api/auth/[...nextauth]/route', () => ({ authOptions: {} }));
vi.mock('@/src/libs/microcms/blog', () => ({ fetchBlogList, fetchBlogDetail }));
vi.mock('@/src/libs/microcms/skill', () => ({ fetchSkillAll }));

const get = async (path: string) => {
  const { GET } = await import('@/src/app/api/[[...route]]/route');
  return GET(new Request(`http://localhost${path}`));
};

// API ルートはミドルウェア（src/proxy.ts）の認証の対象外で、ハンドラーが確かめない限り未ログインでも呼べる。
// 記事の本文やスキルの一覧を返していた使われていないエンドポイントは削除した（#99）。
describe('削除したエンドポイント', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    '/api/blog/post-1',
    '/api/blog/post-1/',
    '/api/skills',
    '/api/skills/',
  ])('%s は 404 を返し、microCMS から取得しない', async (path) => {
    const res = await get(path);

    expect(res.status).toBe(404);
    expect(fetchBlogList).not.toHaveBeenCalled();
    expect(fetchBlogDetail).not.toHaveBeenCalled();
    expect(fetchSkillAll).not.toHaveBeenCalled();
  });
});
