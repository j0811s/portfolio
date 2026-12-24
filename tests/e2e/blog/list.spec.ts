import { test, expect } from '@playwright/test';

test('パンくずリストは トップページ > 投稿 の順に並び、投稿が今のページ', async ({ page }) => {
  await page.goto('/blog/');
  const breadcrumb = page.getByRole('navigation', { name: 'パンくずリスト' });

  await expect(breadcrumb.getByRole('link')).toHaveText(['トップページ']);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText('投稿');

  await breadcrumb.getByRole('link', { name: 'トップページ' }).click();
  await expect(page).toHaveURL('/');
});

test('読み込み表示から一覧に替わるとき、フッターが動いて見えない', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', '表示のずれ（layout-shift）を記録できるのは Chromium だけ');
  await page.addInitScript(() => {
    const moved: string[] = [];
    Object.assign(window, { movedElements: moved });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        sources: { node: Node | null }[];
      })[]) {
        for (const { node } of entry.sources) {
          const element = node instanceof Element ? node : node?.parentElement;
          if (element?.closest('[data-global-footer]')) moved.push(element.outerHTML.slice(0, 80));
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });

  await page.goto('/blog/');
  await expect(page.locator('a:has(article)').first()).toBeVisible();
  // ずれは次の描画のあとに記録される
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 100)))
  );

  expect(await page.evaluate(() => Reflect.get(window, 'movedElements'))).toEqual([]);
});

test('記事カードの見出しは、/blog/ では h2、トップでは h3 になる', async ({ page }) => {
  const cards = page.locator('a:has(article)');

  await page.goto('/blog/');
  await expect(cards.first().getByRole('heading', { level: 2 })).toBeVisible();

  await page.goto('/');
  await expect(cards.first().getByRole('heading', { level: 3 })).toBeVisible();
});

test('サイドバーのカテゴリー一覧が表示される', async ({ page }) => {
  await page.goto('/blog/');

  await expect(page.getByText('カテゴリー')).toBeVisible();
});

test('サイドバーのタグ一覧が表示される', async ({ page }) => {
  await page.goto('/blog/');

  await expect(page.locator('aside').getByText('タグ')).toBeVisible();
});

test('記事カードをクリックすると記事詳細ページへ遷移する', async ({ page }) => {
  await page.goto('/blog/');

  const articleLink = page.locator('a:has(article)').first();
  await articleLink.waitFor();
  await Promise.all([
    page.waitForURL(/\/blog\/.+\//, { timeout: 15000 }),
    articleLink.evaluate((el) => (el as HTMLAnchorElement).click()),
  ]);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
});

test('検索キーワードを入力すると結果が絞り込まれる', async ({ page }) => {
  await page.goto('/blog/');
  await expect(page.getByRole('heading', { name: '投稿' })).toBeVisible();
  await page.waitForLoadState('networkidle');

  const input = page.getByPlaceholder('キーワードで検索');
  await input.fill('Next.js');

  await expect(page).toHaveURL(/\/blog\/\?q=Next\.js/);
  await expect(page.getByRole('heading', { name: /Next\.js/, level: 1 })).toBeVisible();
});

test('0件になるキーワードを入力すると空メッセージが表示される', async ({ page }) => {
  await page.goto('/blog/');
  await page.waitForLoadState('networkidle');

  const input = page.getByPlaceholder('キーワードで検索');
  await input.fill('zzzzzzzzzz-nonexistent-keyword-zzzzzzzzzz');

  await expect(page.getByText('に一致する記事が見つかりませんでした。')).toBeVisible();
});

test('ページ番号をクリックすると遷移せず次のページが表示される', async ({ page }) => {
  await page.goto('/blog/');
  await expect(page.getByRole('heading', { name: '投稿' })).toBeVisible();
  await page.waitForLoadState('networkidle');

  await page.getByRole('button', { name: /^2\s*ページ目$/ }).click();

  await expect(page).toHaveURL(/\/blog\/\?page=2/);
});

test('/blog/page/2/ は /blog/?page=2 へリダイレクトされる', async ({ page }) => {
  await page.goto('/blog/page/2/');

  await expect(page).toHaveURL(/\/blog\/\?page=2/);
});
