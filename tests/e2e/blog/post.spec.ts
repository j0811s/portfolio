import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/blog/');
  await page.locator('a:has(article)').first().waitFor();
  const href = await page.locator('a:has(article)').first().getAttribute('href');
  await page.goto(href!);
});

test('パンくずリストは トップページ > 投稿 > 記事タイトル の順に並ぶ', async ({ page }) => {
  const breadcrumb = page.getByRole('navigation', { name: 'パンくずリスト' });
  const links = breadcrumb.getByRole('link');

  await expect(links).toHaveText(['トップページ', '投稿']);
  await expect(links.nth(1)).toHaveAttribute('href', '/blog/');
  const title = await page.getByRole('heading', { level: 1 }).first().textContent();
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText(title ?? '');
});

test('パンくずリストのトップページから、このサイトのトップへ移る', async ({ page }) => {
  const breadcrumb = page.getByRole('navigation', { name: 'パンくずリスト' });
  await breadcrumb.getByRole('link', { name: 'トップページ' }).click();

  await expect(page).toHaveURL('/');
});

test('「一覧へ戻る」ボタンが表示され、クリックすると /blog/ へ遷移する', async ({ page }) => {
  const backButton = page.getByRole('link', { name: '一覧へ戻る' });
  await expect(backButton).toBeVisible();

  await backButton.click();

  await page.waitForURL('/blog/');
  await expect(page.getByRole('heading', { name: '投稿' })).toBeVisible();
});

test('サイドバーが表示される', async ({ page }) => {
  await expect(page.getByText('カテゴリー')).toBeVisible();
});

// TableOfContents.module.css は feature 層にある。base 層の summary { display: block } や
// reset・base 層の ol の指定より強く効いていることを確かめる（#137）
test('目次のスタイルが効いている', async ({ page }) => {
  const toc = page.getByRole('navigation', { name: '目次' });
  test.skip((await toc.count()) === 0, '目次（h2・h3）の無い記事のため');

  await expect(toc).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(toc.locator('summary')).toHaveCSS('display', 'grid');
  await expect(toc.getByRole('list')).toHaveCSS('display', 'grid');

  // WCAG 2.5.8 の最小の大きさ（24px）
  const heights = await toc
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height));
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(24);
});
