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
  // 「ページ目」は .sr-only（position: absolute でブロック扱い）なので、ブラウザの名前は「2 ページ目」と空白が入る
  const page2 = nav.getByRole('button', { name: /^2\s*ページ目$/ });
  await page2.focus();
  await page2.press('Enter');

  // 押したボタンは「今のページ」の表示に置き換わる
  await expect(nav.locator('[aria-current="page"]')).toHaveText('2ページ目');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

  await page.keyboard.press('Tab');
  await expect(page.getByRole('searchbox', { name: 'ブログ記事を検索' })).toBeFocused();
});

test('キーボードでフォーカスすると、検索欄はフォーム全体に、ボタンはそれ自身に文字色のリングが出る', async ({
  page,
  browserName,
}) => {
  await page.goto('/blog/');
  const form = page.getByRole('search');
  const searchbox = page.getByRole('searchbox', { name: 'ブログ記事を検索' });
  const submit = form.getByRole('button', { name: '検索' });

  // 文字色（--text-primary）。リングは --focus-ring でこの色にそろえる
  const textColor = await page.evaluate(() => getComputedStyle(document.body).color);
  const outlineOf = (locator: typeof form) =>
    locator.evaluate((el) => {
      const style = getComputedStyle(el);
      return { style: style.outlineStyle, width: style.outlineWidth, color: style.outlineColor };
    });

  await expect(form).toHaveCSS('outline-style', 'none');

  await searchbox.focus();
  expect(await outlineOf(form)).toEqual({ style: 'solid', width: '2px', color: textColor });

  // 検索欄 → 検索ボタンへ Tab で移ると、リングはボタンに移り、フォームからは消える
  // Safari（WebKit）は既定の設定では Tab でボタンに移らず、Option（Alt）+ Tab で移る
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(submit).toBeFocused();
  expect(await outlineOf(submit)).toEqual({ style: 'solid', width: '2px', color: textColor });
  // ボタンは普段 opacity: 0.6 なので、フォーカス中は不透明にしてリングを薄めない
  await expect(submit).toHaveCSS('opacity', '1');
  await expect(form).toHaveCSS('outline-style', 'none');
});
