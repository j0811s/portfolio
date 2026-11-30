import { test, expect } from '@playwright/test';

test('/blog/search?q=X は /blog/?q=X へリダイレクトされ結果が表示される', async ({ page }) => {
  await page.goto('/blog/search?q=Next.js');

  await expect(page).toHaveURL(/\/blog\/\?q=Next\.js/);
  await expect(page.getByRole('heading', { name: /Next\.js/, level: 1 })).toBeVisible();
});

test('空白区切りの複数語でも全語を含む記事が表示される', async ({ page }) => {
  await page.goto('/blog/?q=Next%20React');

  await expect(page.getByRole('heading', { name: /Next React/, level: 1 })).toBeVisible();
  await expect(page.getByText('に一致する記事が見つかりませんでした。')).toBeHidden();
  await expect(page.locator('a:has(article)').first()).toBeVisible();
});

test('/blog/search（キーワードなし）は /blog/ へリダイレクトされる', async ({ page }) => {
  await page.goto('/blog/search');

  await expect(page).toHaveURL('/blog/');
});

test('ページ番号のボタンを押すと、フォーカスが先頭の見出しに移り、Tab で検索欄へ進める', async ({ page }) => {
  await page.goto('/blog/');
  await page.locator('a:has(article)').first().waitFor();

  const nav = page.getByRole('navigation', { name: 'ページ送り' });
  const page2 = nav.getByRole('button', { name: '2', exact: true });
  await page2.focus();
  await page2.press('Enter');

  // 押したボタンは「今のページ」の表示に置き換わる
  await expect(nav.locator('[aria-current="page"]')).toHaveText('2');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

  await page.keyboard.press('Tab');
  await expect(page.getByRole('searchbox', { name: 'ブログ記事を検索' })).toBeFocused();
});
