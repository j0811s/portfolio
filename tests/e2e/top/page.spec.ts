import { test, expect } from '@playwright/test';

test('「投稿を見る」をクリックで「/blog/」に遷移する', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('link', { name: '投稿を見る' }).first().click();

  await page.waitForURL('/blog/');
  await expect(page.getByRole('heading', { name: '投稿' })).toBeVisible();
});

// 黒っぽいロゴが背景に溶けないよう、ダークでだけアイコンを白く縁取る（#134）。画素は読まず、計算後の filter で確かめる。
// ライトは、ダークの縁取りが漏れていないことを確かめる（変数ごと消えても none になるため、変数の削除はダークで検出する）
for (const [theme, expected] of [
  ['dark', /drop-shadow/],
  ['light', /^none$/],
] as const) {
  test(`スキルのアイコンの縁取り（${theme}）`, async ({ page, context, baseURL }) => {
    if (!baseURL) throw new Error('playwright.config.ts の baseURL が未設定');
    await context.addCookies([{ name: 'theme', value: theme, url: baseURL }]);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

    // 「経験」のアイコン（SkillSet）と、ヒーロー（最初の section）に浮かぶアイコン（HeroShapes）の両方
    await expect(page.locator('#skills li img').first()).toHaveCSS('filter', expected);
    await expect(page.locator('main section').first().locator('img').first()).toHaveCSS(
      'filter',
      expected
    );
  });
}

// スキル名は microCMS のデータなので書かず、どのタイルにも名前の文字が出ていることだけを確かめる（#132）
test('「経験」のスキルはアイコンの下に名前が表示される', async ({ page }) => {
  await page.goto('/');

  const items = page.locator('#skills li');
  await expect(items.first()).toBeAttached();
  const count = await items.count();
  for (let i = 0; i < count; i++) {
    const item = items.nth(i);
    // 名前は文字で出すので、アイコンは alt を空にしている
    await expect(item.locator('img')).toHaveAttribute('alt', '');
    // 文字があるだけでなく、表示されて高さがあること（display: none や、タイルの高さの固定で隠れていないこと）
    const label = item.locator('span');
    await expect(label).toBeVisible();
    await expect(label).not.toHaveText(/^\s*$/);
    expect((await label.boundingBox())?.height ?? 0).toBeGreaterThan(0);
  }
});
