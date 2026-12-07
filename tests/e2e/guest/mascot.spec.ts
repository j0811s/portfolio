import { test, expect } from '@playwright/test';

test('ログイン画面には表示しない', async ({ page }) => {
  await page.goto('/auth/');
  // マスコットはブラウザだけで読み込む（dynamic の ssr: false）ため、読み込みが落ち着いてから確かめる
  await page.waitForLoadState('networkidle');

  await expect(page.locator('[data-mascot]')).toHaveCount(0);
});
