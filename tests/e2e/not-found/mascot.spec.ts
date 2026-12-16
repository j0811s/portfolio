import { test, expect, type Page } from '@playwright/test';

const NOT_FOUND_PATH = '/this-page-does-not-exist/';
const mascot = (page: Page) => page.locator('[data-mascot]');

test('404 ではマスコットが迷子として ? を出して見回し、そのあと家に戻る', async ({
  page,
  browserName,
}) => {
  await page.goto(NOT_FOUND_PATH);
  await expect(mascot(page)).toBeAttached();
  // レンダラーの準備（キャンバスに大きさを書く）か、WebGL が使えないと分かるまで待つ
  await page.waitForFunction(() => {
    const el = document.querySelector<HTMLElement>('[data-mascot]');
    const canvas = el?.querySelector('canvas');
    return el?.dataset.state === 'unsupported' || (canvas?.style.width ?? '') !== '';
  });
  const state = await mascot(page).getAttribute('data-state');
  // Chromium では WebGL2 が使えるはずなので、skip せずに落とす
  if (browserName === 'chromium') expect(state).toBe('ready');
  test.skip(state === 'unsupported', 'WebGL が使えないブラウザ');

  await expect(mascot(page)).toHaveAttribute('aria-hidden', 'true');
  await expect(mascot(page)).toHaveAttribute('data-trip', 'lost');
  // 見回すのは 4 秒（LOST_MS）。終わると家で待つ
  await expect(mascot(page)).toHaveAttribute('data-trip', 'home', { timeout: 10_000 });
});
