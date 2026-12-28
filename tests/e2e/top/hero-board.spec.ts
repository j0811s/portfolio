import { expect, type Page, test } from '@playwright/test';

const board = (page: Page) => page.locator('canvas[data-hero-board]');

const drawsWithoutGpu = (page: Page) =>
  page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info
      ? /swiftshader|llvmpipe/i.test(gl?.getParameter(info.UNMASKED_RENDERER_WEBGL))
      : false;
  });

async function openTop(page: Page) {
  await page.goto('/');
  await expect(board(page)).toBeAttached();
  const supported = await page.evaluate(
    () => document.createElement('canvas').getContext('webgl2') !== null
  );
  test.skip(!supported, 'WebGL2 が使えないブラウザ');
  await expect(board(page)).not.toHaveAttribute('data-hero-board', 'unsupported');
}

test('ヒーローの盤面は画面の幅いっぱいに広がり、横スクロールを出さない', async ({ page }) => {
  await openTop(page);

  const { left, width, pageWidth, scrolledX } = await board(page).evaluate((canvas) => {
    const rect = canvas.getBoundingClientRect();
    window.scrollTo(100, 0);
    return {
      left: rect.left,
      width: rect.width,
      pageWidth: document.body.getBoundingClientRect().width,
      scrolledX: window.scrollX,
    };
  });
  expect(left).toBe(0);
  expect(width).toBeCloseTo(pageWidth, 0);
  expect(scrolledX).toBe(0);
});

test('ヒーローの盤面は、画面の外に出ると止まり、戻ると動く', async ({ page }) => {
  await openTop(page);
  test.skip(await drawsWithoutGpu(page), 'GPU の無い環境では静止する');
  await expect(board(page)).toHaveAttribute('data-hero-board', 'running');

  await page.locator('footer').scrollIntoViewIfNeeded();
  await expect(board(page)).toHaveAttribute('data-hero-board', 'paused');

  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(board(page)).toHaveAttribute('data-hero-board', 'running');
});

test('GPU の無い環境では、ヒーローの盤面は静止する', async ({ page }) => {
  await openTop(page);
  test.skip(!(await drawsWithoutGpu(page)), 'GPU で描ける環境');
  await expect(board(page)).toHaveAttribute('data-hero-board', 'still');
});

test('動きを減らす設定では、ヒーローの盤面は静止する', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openTop(page);
  await expect(board(page)).toHaveAttribute('data-hero-board', 'still');
});
