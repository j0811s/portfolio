import { test, expect } from '@playwright/test';

test('ログイン画面には表示しない', async ({ page }) => {
  await page.clock.install();
  await page.goto('/auth/');
  await page.waitForLoadState('load');
  // マスコットはブラウザが空くまで（最大 2 秒）、WebKit では load の 1 秒後まで読み込まないため、その先まで進める
  await page.clock.runFor(3000);
  await page.waitForLoadState('networkidle');

  await expect(page.locator('[data-mascot]')).toHaveCount(0);
});
