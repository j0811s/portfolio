import { expect, test } from '@playwright/test';

test('ログインしていなければ、ナビの部屋はログイン画面へ転送する', async ({ page }) => {
  await page.goto('/room/');
  await expect(page).toHaveURL(/\/auth\/?\?callbackUrl=/);
});
