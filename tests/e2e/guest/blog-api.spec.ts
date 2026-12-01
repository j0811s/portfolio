import { test, expect } from '@playwright/test';

// /api/blog は本文も検索対象のため、未ログインで呼べると一致の有無から本文を推測できる（#102）。
// API はミドルウェアの認証の対象外なので、ハンドラーがセッションを確かめていることを本番ビルドで確かめる
for (const path of ['/api/blog', '/api/blog?q=Next', '/api/blog?limit=1&offset=0']) {
  test(`未ログインで ${path} を呼ぶと 401 になり、記事の一覧を返さない`, async ({ request }) => {
    const res = await request.get(path);

    expect(res.status()).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
  });
}
