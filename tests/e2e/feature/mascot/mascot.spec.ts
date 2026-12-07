import { test, expect, type Page } from '@playwright/test';

// 表情は WebGL の描画を読まずに、ルート要素の data-face で確かめる

const mascot = (page: Page) => page.locator('[data-mascot]');

/** レンダラーの準備（キャンバスに大きさを書く）か、WebGL が使えないと分かるまで待つ */
const waitForMascot = async (page: Page) => {
  await expect(mascot(page)).toBeAttached();
  await page.waitForFunction(() => {
    const el = document.querySelector<HTMLElement>('[data-mascot]');
    const canvas = el?.querySelector('canvas');
    return el?.dataset.state === 'unsupported' || (canvas?.style.width ?? '') !== '';
  });
};

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForMascot(page);
  const state = await mascot(page).getAttribute('data-state');
  test.skip(state === 'unsupported', 'WebGL が使えないブラウザ');
});

test('aria-hidden で左下に表示される', async ({ page }) => {
  const m = mascot(page);
  await expect(m).toHaveAttribute('aria-hidden', 'true');
  await expect(m).toBeVisible();

  // 1 ドットを整数のデバイスピクセルにするため、幅は 80px（768px 未満は 60px）を dpr で丸めた大きさになる
  // （dpr 1・1.5・2・3 ではちょうど 80 / 60。Pixel 7 の 2.625 では少し小さくなる）
  const { size, dpr, expected } = await page.evaluate(() => {
    const size = window.innerWidth >= 768 ? 80 : 60;
    const dpr = window.devicePixelRatio || 1;
    return { size, dpr, expected: ((size / 2) * Math.max(1, Math.round(2 * dpr))) / dpr };
  });
  if ([1, 1.5, 2, 3].includes(dpr)) expect(expected).toBe(size);
  const box = await m.boundingBox();
  expect(box).not.toBeNull();
  expect(box?.x).toBeLessThanOrEqual(24);
  expect(box?.width).toBeCloseTo(expected, 1);
  const viewport = page.viewportSize();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeGreaterThan((viewport?.height ?? 0) - 40);
});

test('テーマを切り替えるとびっくりする', async ({ page }) => {
  const m = mascot(page);
  await expect(m).toHaveAttribute('data-face', 'eyes');

  await page.getByRole('button', { name: 'テーマカラーを変更する' }).click();

  await expect(m).toHaveAttribute('data-face', 'surprise');
  await expect(m).toHaveAttribute('data-face', 'eyes');
});

test('サイト内のリンクで読み込み中になり、いつもの目に戻る', async ({ page }) => {
  const m = mascot(page);
  await expect(m).toHaveAttribute('data-face', 'eyes');

  // data-face の移り変わりを記録する（マスコットはレイアウトにあり、クライアント遷移では作り直されない）
  await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('[data-mascot]');
    if (!el) throw new Error('mascot not found');
    const faces: string[] = [];
    (window as unknown as { __mascotFaces: string[] }).__mascotFaces = faces;
    new MutationObserver(() => faces.push(el.dataset.face ?? '')).observe(el, {
      attributes: true,
      attributeFilter: ['data-face'],
    });
  });

  await page
    .getByRole('navigation', { name: 'フッターナビゲーション' })
    .getByRole('link', { name: '投稿' })
    .click();
  await expect(page).toHaveURL(/\/blog\/$/);

  // data-face は次の描画で変わるため、URL が変わった時点ではまだ 'eyes' のことがある。先に読み込み中かチェックを待つ
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __mascotFaces: string[] }).__mascotFaces)
    )
    .toContainEqual(expect.stringMatching(/^(loading|check)$/));
  await expect(m).toHaveAttribute('data-face', 'eyes', { timeout: 15000 });
});

test('動きを減らす設定でも表示される', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await waitForMascot(page);

  await expect(mascot(page)).toBeVisible();
  await expect(mascot(page)).toHaveAttribute('data-state', 'ready');
});

test('コンソールにエラーが出ない', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.reload();
  await waitForMascot(page);
  const m = mascot(page);

  await page.getByRole('button', { name: 'テーマカラーを変更する' }).click();
  await expect(m).toHaveAttribute('data-face', 'surprise');
  await page.getByRole('button', { name: 'テーマカラーを変更する' }).click();
  await expect(m).toHaveAttribute('data-face', 'eyes');

  expect(errors).toEqual([]);
});

test('一番下までスクロールすると、フッターに重ならない位置まで持ち上がる', async ({ page }) => {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const footer = page.locator('[data-global-footer]');
  await expect(footer).toBeInViewport();

  // スクロールの次のフレームで持ち上げるので、重ならなくなるまで待つ
  await expect
    .poll(async () => {
      const m = await mascot(page).boundingBox();
      const f = await footer.boundingBox();
      if (!m || !f) return Number.NaN;
      return f.y - (m.y + m.height);
    })
    .toBeGreaterThanOrEqual(0);
});

test('体の外（キャンバスの透明な部分）はクリックを下へ通す', async ({ page }) => {
  const box = await mascot(page).boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;
  // キャンバスの左上の角は透明（アンテナより左・頭より上）
  const hitTag = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.closest('[data-mascot]') === null,
    [box.x + 2, box.y + 2]
  );
  expect(hitTag).toBe(true);

  // 体の真ん中はマスコットがクリックを受ける
  const onBody = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.hasAttribute('data-mascot-hit') ?? false,
    [box.x + box.width / 2, box.y + box.height * 0.6]
  );
  expect(onBody).toBe(true);
});
