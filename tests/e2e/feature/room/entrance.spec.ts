import { expect, type Page, test } from '@playwright/test';

const overlay = (page: Page) => page.locator('[data-room-entrance]');
const room = (page: Page) => page.getByRole('region', { name: 'ナビの部屋' });

/** トップページを開いて、マスコットが出るまで待つ。WebGL2 が使えないブラウザでは skip する */
const openTop = async (page: Page) => {
  await page.goto('/');
  const mascot = page.locator('[data-mascot]');
  await expect(mascot).toHaveAttribute('data-state', /^(ready|unsupported)$/);
  test.skip(
    (await mascot.getAttribute('data-state')) === 'unsupported',
    'WebGL が使えないブラウザ'
  );
  await expect(mascot).toHaveAttribute('data-trip', /.+/);
};

const footerLink = (page: Page) =>
  page.getByRole('contentinfo').getByRole('link', { name: 'ナビの部屋' });

/** ナビが真ん中に立って待っている（机・ベッドではない）部屋に着き、重ね絵が残っていない */
const expectArrived = async (page: Page) => {
  await expect(page).toHaveURL(/\/room\/$/);
  await expect(overlay(page)).toHaveCount(0);
  await expect(room(page)).toHaveAttribute('data-navi', 'ready');
  await expect(room(page)).toHaveAttribute('data-room-state', 'idle');
};

test('フッターのリンクから、ナビがドアを通って部屋に入る', async ({ page }) => {
  await openTop(page);
  await footerLink(page).click();

  await expect(overlay(page)).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expectArrived(page);
});

test('メニューのリンクからでも、閉じてから始まる', async ({ page }) => {
  await openTop(page);
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'ナビの部屋' }).click();

  await expect(overlay(page)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expectArrived(page);
});

test('リンクを続けて押しても、動きは途中で切れない', async ({ page }) => {
  await openTop(page);
  await footerLink(page).dblclick();

  await expect(overlay(page)).toHaveAttribute('data-room-entrance', 'entering');
  await expect(page).toHaveURL(/\/$/);
  await expect(page).not.toHaveURL(/\/room\//);
  await expectArrived(page);
});

test('部屋の読み込みが遅いと、ナビがドアの前で待つ', async ({ page }) => {
  await openTop(page);
  // 動きのコードは先に読み込ませ、そのあとの部屋のコードだけを止める
  await footerLink(page).hover();
  await page.waitForLoadState('networkidle');
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/_next/static/chunks/**', async (route) => {
    await held;
    await route.continue();
  });
  await footerLink(page).click();

  await expect(overlay(page)).toHaveAttribute('data-room-entrance', 'waiting');
  release();
  await expectArrived(page);
});

for (const [name, skip] of [
  ['画面のクリック', (page: Page) => page.mouse.click(200, 300)],
  ['Escape', (page: Page) => page.keyboard.press('Escape')],
] as const) {
  test(`${name}で飛ばすと、すぐに部屋へ移る`, async ({ page }) => {
    await page.clock.install();
    await openTop(page);
    // 時計を止めてから押し、動きが自然に終わらないようにする
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 2000));
    await footerLink(page).click();
    await expect(overlay(page)).toHaveAttribute('data-room-entrance', 'walking');

    await skip(page);
    await expect(overlay(page)).toHaveAttribute('data-room-entrance', 'arrived');
    await page.clock.resume();
    await expectArrived(page);
  });
}

test('ブラウザの「戻る」で元のページに戻ると、重ね絵は残らない', async ({ page }) => {
  await openTop(page);
  await footerLink(page).click();
  await expectArrived(page);

  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(overlay(page)).toHaveCount(0);
  await expect(page.locator('[data-mascot]')).toBeVisible();
});

test.describe('動きを減らす設定', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('重ね絵を出さずに移る', async ({ page }) => {
    await openTop(page);
    await page.evaluate(() => {
      new MutationObserver(() => {
        if (document.querySelector('[data-room-entrance]')) {
          document.documentElement.dataset.sawEntrance = 'true';
        }
      }).observe(document.body, { childList: true });
    });
    await footerLink(page).click();

    await expect(page).toHaveURL(/\/room\/$/);
    await expect(room(page)).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-saw-entrance', 'true');
  });
});
