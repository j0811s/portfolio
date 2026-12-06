import { test, expect } from '@playwright/test';

// 職務経歴書・agent view・index.md は認証の対象のままで、未ログインでは /auth へリダイレクトされること
// （.md のパスも proxy の matcher から漏れていないことを確かめる）

const PROTECTED_PATHS = [
  '/resume/',
  '/resume/agent/',
  '/resume/index.md',
  '/blog/any-post/agent/',
  '/blog/any-post/index.md',
];

for (const path of PROTECTED_PATHS) {
  test(`未ログインで ${path} は /auth へリダイレクトされる`, async ({ request }) => {
    const res = await request.get(path, { maxRedirects: 0 });

    expect(res.status()).toBe(307);
    expect(res.headers().location).toContain('/auth');
  });
}
