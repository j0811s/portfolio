import { test, expect } from '@playwright/test';

test('ドロワー内にナビゲーションリンクが表示される', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await expect(page.locator('dialog')).toBeVisible();

  const drawer = page.locator('dialog');
  await expect(drawer.getByRole('link', { name: /トップページ/ })).toBeVisible();
  await expect(drawer.getByRole('link', { name: /投稿/ })).toBeVisible();
  await expect(drawer.getByRole('link', { name: /ナビの部屋/ })).toHaveAttribute('href', '/room/');
  await expect(drawer.getByRole('link', { name: /GitHub/ })).toBeVisible();
});

test('「閉じる」ボタンをクリックするとドロワーが閉じる', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await expect(page.locator('dialog')).toBeVisible();

  await page.getByRole('button', { name: /閉じる/ }).click();

  await expect(page.locator('dialog')).not.toBeVisible();
});

test('ドロワーを閉じると、ページをまたスクロールできる', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Playwright はモバイルの端末でホイールのスクロールを送れない');
  await page.goto('/blog/');
  await page.locator('a:has(article)').first().waitFor();

  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await expect(page.locator('dialog')).toBeVisible();
  await page.getByRole('button', { name: /閉じる/ }).click();
  await expect(page.locator('dialog')).not.toBeVisible();

  await page.mouse.move(200, 400);
  await page.mouse.wheel(0, 600);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});

test('Escape キーでドロワーが閉じる', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await expect(page.locator('dialog')).toBeVisible();

  await page.keyboard.press('Escape');

  await expect(page.locator('dialog')).not.toBeVisible();
});

test('ドロワーのリンクをクリックするとページ遷移する', async ({ page }) => {
  await page.goto('/blog/');

  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await expect(page.locator('dialog')).toBeVisible();

  await page.locator('dialog').getByRole('link', { name: /トップページ/ }).click();

  await page.waitForURL('/');
});

test('ドロワーからナビの部屋へ移ると、移った先でドロワーが開き直さない', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await expect(page.locator('dialog')).toBeVisible();

  await page.locator('dialog').getByRole('link', { name: /ナビの部屋/ }).click();
  await expect(page).toHaveURL(/\/room\/$/);
  await expect(page.getByRole('button', { name: 'メニューを開く' })).toBeVisible();

  await page.waitForTimeout(1000);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
});

test('ナビの部屋からドロワーで他のページへ移ると、移った先でドロワーが開き直さない', async ({ page }) => {
  await page.goto('/room/');

  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await expect(page.locator('dialog')).toBeVisible();

  await page.locator('dialog').getByRole('link', { name: /投稿/ }).click();
  await expect(page).toHaveURL(/\/blog\/$/);
  await expect(page.getByRole('button', { name: 'メニューを開く' })).toBeVisible();

  await page.waitForTimeout(1000);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
});
