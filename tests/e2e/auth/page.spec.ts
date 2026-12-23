import { test, expect, type Page } from '@playwright/test';

test('誤ったIDとパスワードを入力するとエラーメッセージが表示される', async ({ page }) => {
  await page.goto('/auth/?callbackUrl=%2F');
  await page.getByRole('textbox', { name: 'ID' }).click();
  await page.getByRole('textbox', { name: 'ID' }).fill('aa');
  await page.getByRole('textbox', { name: 'パスワード' }).click();
  await page.getByRole('textbox', { name: 'パスワード' }).fill('aa');
  await page.getByRole('button', { name: 'ログイン' }).click();

  // Next.js のルートアナウンサーも role="alert" を持つため、エラー文言で特定する
  await expect(
    page.getByRole('alert').filter({ hasText: 'IDまたはパスワードが間違っています' })
  ).toBeVisible();
});

// 入力欄は影だけでは境界が背景に対して 3:1 に届かないため、下の辺に線を付けている。
// FormInput の CSS が他の層に負けて線が消えないことを、本番ビルドで確かめる
test('入力欄の下の辺に線がある', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/auth/?callbackUrl=%2F');
  const input = page.getByRole('textbox', { name: 'ID' });
  await expect(input).toHaveCSS('border-bottom-width', '1px');
  await expect(input).toHaveCSS('border-bottom-style', 'solid');
  // ライトの --input-border（#7d808a）
  await expect(input).toHaveCSS('border-bottom-color', 'rgb(125, 128, 138)');
});

test('正しいIDとパスワードを入力するとTOPに遷移する', async ({ page }) => {
  await page.goto('/auth/?callbackUrl=%2F');
  await page.getByRole('textbox', { name: 'ID' }).click();
  await page.getByRole('textbox', { name: 'ID' }).fill(process.env.AUTH_USERNAME ?? '');
  await page.getByRole('textbox', { name: 'パスワード' }).click();
  await page.getByRole('textbox', { name: 'パスワード' }).fill(process.env.AUTH_PASSWORD ?? '');
  await page.getByRole('button', { name: 'ログイン' }).click();

  await page.waitForURL('/');
  await expect(page.getByRole('heading', { name: '投稿' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '経験' })).toBeVisible();
});

// next-auth/react の signIn は送信のたびに providers・csrf・callback を直列に取得し、trailingSlash: true のため
// それぞれに 308 が挟まっていた。本番では関数の起動待ちと重なってログインが遅くなるため、送信時は callback の POST だけにする
test('ログインの送信では callback の POST だけを行い、providers の取得や 308 のリダイレクトを挟まない', async ({
  page,
}) => {
  // 表示時の CSRF トークンの先読みが終わってから送信する
  const csrfPrefetch = page.waitForResponse(
    (res) => new URL(res.url()).pathname === '/api/auth/csrf/'
  );
  await page.goto('/auth/?callbackUrl=%2F');
  await csrfPrefetch;
  await page.getByRole('textbox', { name: 'ID' }).fill(process.env.AUTH_USERNAME ?? '');
  await page.getByRole('textbox', { name: 'パスワード' }).fill(process.env.AUTH_PASSWORD ?? '');

  const authResponses: string[] = [];
  page.on('response', (res) => {
    const { pathname } = new URL(res.url());
    if (pathname.startsWith('/api/auth/')) {
      authResponses.push(`${res.request().method()} ${res.status()} ${pathname}`);
    }
  });
  await page.getByRole('button', { name: 'ログイン' }).click();
  await page.waitForURL('/');
  await expect(page.getByRole('heading', { name: '投稿' })).toBeVisible();

  expect(authResponses).toEqual(['POST 200 /api/auth/callback/credentials/']);
});

const loginWithCallbackUrl = async (page: Page, callbackUrl: string) => {
  const csrfPrefetch = page.waitForResponse(
    (res) => new URL(res.url()).pathname === '/api/auth/csrf/'
  );
  await page.goto(`/auth/?callbackUrl=${callbackUrl}`);
  await csrfPrefetch;
  await page.getByRole('textbox', { name: 'ID' }).fill(process.env.AUTH_USERNAME ?? '');
  await page.getByRole('textbox', { name: 'パスワード' }).fill(process.env.AUTH_PASSWORD ?? '');
  await page.getByRole('button', { name: 'ログイン' }).click();
};

test('callbackUrl が外部のオリジンでも、ログイン後は同一オリジンのトップページに遷移する', async ({
  page,
}) => {
  await loginWithCallbackUrl(page, 'https%3A%2F%2Fevil.example');

  await page.waitForURL('/');
  expect(new URL(page.url()).origin).not.toContain('evil.example');
  await expect(page.getByRole('heading', { name: '投稿' })).toBeVisible();
});

test('callbackUrl のクエリは、ログイン後の遷移先にも保たれる', async ({ page }) => {
  await loginWithCallbackUrl(page, '%2Fblog%2F%3Fq%3Dx');

  await page.waitForURL('/blog/?q=x');
  expect(new URL(page.url()).search).toBe('?q=x');
});
