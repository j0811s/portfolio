import { test, expect } from '@playwright/test';

test('「投稿を見る」をクリックで「/blog/」に遷移する', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('link', { name: '投稿を見る' }).first().click();

  await page.waitForURL('/blog/');
  await expect(page.getByRole('heading', { name: '投稿' })).toBeVisible();
});

// スキル名は microCMS のデータなので書かず、どのタイルにも名前の文字が出ていることだけを確かめる（#132）
test('「経験」のスキルはアイコンの下に名前が表示される', async ({ page }) => {
  await page.goto('/');

  const items = page.locator('#skills li');
  await expect(items.first()).toBeAttached();
  const count = await items.count();
  for (let i = 0; i < count; i++) {
    const item = items.nth(i);
    // 名前は文字で出すので、アイコンは alt を空にしている
    await expect(item.locator('img')).toHaveAttribute('alt', '');
    // 文字があるだけでなく、表示されて高さがあること（display: none や、タイルの高さの固定で隠れていないこと）
    const label = item.locator('span');
    await expect(label).toBeVisible();
    await expect(label).not.toHaveText(/^\s*$/);
    expect((await label.boundingBox())?.height ?? 0).toBeGreaterThan(0);
  }
});
