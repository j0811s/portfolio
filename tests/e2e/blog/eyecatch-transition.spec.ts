import { expect, type Page, test } from '@playwright/test';

/** 動かないことを確かめる前に待つ時間。動きはページが切り替わった直後に始まるため、すぐに見ると取りこぼす */
const AFTER_SWITCH_MS = 300;

// 画像の最適化（初回は 1 枚に数秒かかる）を待たずに、記事の先読みが済むのを待てるようにする
test.beforeEach(({ page }) => page.route('**/_next/image/**', (route) => route.abort()));

/** 動いた部品の名前（view-transition-name）を、ページを移る前から記録する */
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

/** トップページの最初の記事を開く。戻り値は記事の ID */
async function openFirstPost(page: Page) {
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

  const id = await openFirstPost(page);

  await expect.poll(() => morphs(page)).toEqual([`eyecatch-${id}`, 'site-header']);

  // 開いたときの動きが終わってから、記録を消して戻る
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
  await page.waitForTimeout(AFTER_SWITCH_MS);
  expect(await morphs(page)).toEqual([]);
});

test.describe('動きを減らす設定', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('画像を動かさずに記事を開く', async ({ page }) => {
    await openFirstPost(page);
    await page.waitForTimeout(AFTER_SWITCH_MS);

    expect(await morphs(page)).toEqual([]);
  });
});
