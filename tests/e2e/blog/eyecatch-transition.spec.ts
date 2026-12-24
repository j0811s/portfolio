import { expect, type Page, test } from '@playwright/test';

const NO_MOTION_WINDOW_MS = 300;

const skipImageOptimization = (page: Page) =>
  page.route('**/_next/image/**', (route) => route.abort());

test.beforeEach(({ page }) => skipImageOptimization(page));

async function recordMorphs(page: Page) {
  await page.evaluate(() => {
    const names = new Set<string>();
    Object.assign(window, { morphs: names });
    const watch = () => {
      for (const { effect } of document.getAnimations()) {
        const pseudo = effect instanceof KeyframeEffect ? effect.pseudoElement : null;
        const name = pseudo?.match(/^::view-transition-.+\((eyecatch-.+|site-header)\)$/)?.[1];
        if (name) names.add(name);
      }
      requestAnimationFrame(watch);
    };
    watch();
  });
}

const morphs = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { morphs: Set<string> }).morphs].sort());

async function openFirstPostAndGetId(page: Page) {
  await page.goto('/');
  const card = page.locator('a:has(article)').first();
  const href = await card.getAttribute('href');
  await card.scrollIntoViewIfNeeded();
  // 記事の先読みが済む前に押すと、読み込み表示を挟むため画像はつながらない
  await page.waitForLoadState('networkidle');
  await recordMorphs(page);
  await card.click();
  await page.waitForURL(`**${href}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  return href?.split('/')[2];
}

test('カードから記事を開くときだけ、その記事の画像がつながって動く', async ({ page }) => {
  await page.goto('/');
  const supported = await page.evaluate(() => CSS.supports('view-transition-class', 'a'));
  test.skip(!supported, 'view-transition-class に対応していないブラウザのため');

  const id = await openFirstPostAndGetId(page);

  await expect.poll(() => morphs(page)).toEqual([`eyecatch-${id}`, 'site-header']);

  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(({ effect }) => !(effect as KeyframeEffect).pseudoElement?.includes('view-transition'))
  );
  await page.evaluate(() => (window as unknown as { morphs: Set<string> }).morphs.clear());
  await page
    .getByRole('navigation', { name: 'パンくずリスト' })
    .getByRole('link', { name: 'トップページ' })
    .click();
  await page.waitForURL('/');
  await expect(page.locator('a:has(article)').first()).toBeVisible();
  await page.waitForTimeout(NO_MOTION_WINDOW_MS);
  expect(await morphs(page)).toEqual([]);
});

test.describe('動きを減らす設定', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('画像を動かさずに記事を開く', async ({ page }) => {
    await openFirstPostAndGetId(page);
    await page.waitForTimeout(NO_MOTION_WINDOW_MS);

    expect(await morphs(page)).toEqual([]);
  });
});
