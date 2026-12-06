import { test, expect } from '@playwright/test';

// 経歴の中身（会社名など）は実データのため、構造とコードで決まる見出し・Markdown の先頭行だけを検証する

test('職務経歴書の見出しが表示される', async ({ page }) => {
  await page.goto('/resume/');

  await expect(page.getByRole('heading', { level: 1, name: '職務経歴書' })).toBeVisible();
});

test('agent view へ移動し、view as human で戻れる', async ({ page }) => {
  await page.goto('/resume/');

  await page
    .getByRole('navigation', { name: '表示の切り替え' })
    .getByRole('link', { name: 'agent' })
    .click();
  await page.waitForURL('/resume/agent/');
  await expect(page.getByText('[ agent view ]')).toBeVisible();
  await expect(page.locator('pre')).toContainText('# 職務経歴書');

  await page.getByRole('link', { name: 'view as human' }).click();
  await page.waitForURL('/resume/');
  await expect(page.getByRole('heading', { level: 1, name: '職務経歴書' })).toBeVisible();
});

test('raw .md のリンクが /resume/index.md を指す', async ({ page }) => {
  await page.goto('/resume/agent/');

  await expect(page.getByRole('link', { name: 'raw .md' })).toHaveAttribute(
    'href',
    '/resume/index.md'
  );
});

test('/resume/index.md は text/markdown をリダイレクトなしで返す', async ({ page }) => {
  const res = await page.request.get('/resume/index.md', { maxRedirects: 0 });

  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('text/markdown');
  expect((await res.text()).startsWith('# 職務経歴書')).toBe(true);
});

test('copy markdown で Markdown 全文がクリップボードに入る', async ({
  page,
  context,
  browserName,
}) => {
  // clipboard-read の権限を付与できるのは Chromium だけ（WebKit は未対応）
  test.skip(browserName !== 'chromium', 'clipboard-read の権限付与が Chromium でのみ使える');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/resume/agent/');

  await page.getByRole('button', { name: 'copy markdown' }).click();

  await expect(page.getByRole('status')).toHaveText('コピーしました');
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  expect(clipboard.startsWith('# 職務経歴書')).toBe(true);
});
