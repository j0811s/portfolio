import { test, expect } from '@playwright/test';

test.describe('記事の agent view', () => {
  let postPath: string;
  let title: string;

  test.beforeEach(async ({ page }) => {
    await page.goto('/blog/');
    await page.locator('a:has(article)').first().waitFor();
    postPath = (await page.locator('a:has(article)').first().getAttribute('href'))!;
    await page.goto(postPath);
    title = (await page.getByRole('heading', { level: 1 }).first().innerText()).trim();
  });

  test('記事ページから agent view へ移動すると、Markdown が # タイトルで始まる', async ({
    page,
  }) => {
    await page
      .getByRole('navigation', { name: '表示の切り替え' })
      .getByRole('link', { name: 'agent' })
      .click();

    await page.waitForURL(`${postPath}agent/`);
    const markdown = await page.locator('pre').first().innerText();
    expect(markdown.startsWith(`# ${title}`)).toBe(true);
  });

  test('index.md は text/markdown をリダイレクトなしで返す', async ({ page }) => {
    const res = await page.request.get(`${postPath}index.md`, { maxRedirects: 0 });

    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/markdown');
  });
});

test('存在しない記事の agent view は 404', async ({ page }) => {
  const res = await page.goto('/blog/__no_such_post__/agent/');

  expect(res?.status()).toBe(404);
});

test('存在しない記事の index.md は 404', async ({ page }) => {
  const res = await page.request.get('/blog/__no_such_post__/index.md', { maxRedirects: 0 });

  expect(res.status()).toBe(404);
});
