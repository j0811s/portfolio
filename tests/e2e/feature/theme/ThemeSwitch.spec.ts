import { test, expect } from '@playwright/test';

test('テーマを切り替えると light ⇄ dark が入れ替わり、再読み込みしても残る', async ({ page }) => {
  await page.goto('/auth/?callbackUrl=%2F');
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-theme', /^(light|dark)$/);
  const before = await root.getAttribute('data-theme');
  const expected = before === 'light' ? 'dark' : 'light';

  await page.getByRole('button', { name: 'テーマカラーを変更する' }).click();
  await expect(root).toHaveAttribute('data-theme', expected);
  await page.reload();

  await expect(root).toHaveAttribute('data-theme', expected);
});
