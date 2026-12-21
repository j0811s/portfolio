import { expect, type Locator, type Page, test } from '@playwright/test';

// 部屋の状態は WebGL・キャンバスの描画を読まずに、部屋の要素の data-room-state・data-navi-x・data-navi・data-time で確かめる

/** 日本時間の昼と夜（窓の外の空と、ナビが眠っているかが決まる） */
const DAY = new Date('2026-06-01T12:00:00+09:00');
const NIGHT = new Date('2026-06-01T23:00:00+09:00');

const room = (page: Page) => page.getByRole('region', { name: 'ナビの部屋' });

/** 部屋を開いて、ナビを描けるか（three の読み込み）が決まるまで待つ */
const openRoom = async (page: Page, time = DAY) => {
  await page.clock.install({ time });
  await page.goto('/room/');
  await expect(room(page)).toHaveAttribute('data-navi', /^(ready|unsupported)$/);
};

/** WebGL2 が使えないブラウザでは skip する。Chromium では使えるはずなので、skip せずに落とす */
const skipUnlessNavi = async (page: Page, browserName: string) => {
  const state = await room(page).getAttribute('data-navi');
  if (browserName === 'chromium') expect(state).toBe('ready');
  test.skip(state === 'unsupported', 'WebGL が使えないブラウザ');
};

const naviX = async (r: Locator) => Number(await r.getAttribute('data-navi-x'));

/** 条件を満たすまで時計を 100ms ずつ進める（時計は install のあとも実時間で進むため、時間を決め打ちしない） */
const advanceUntil = async (page: Page, done: () => Promise<boolean>, limitMs = 10_000) => {
  for (let elapsed = 0; elapsed < limitMs; elapsed += 100) {
    if (await done()) return;
    await page.clock.runFor(100);
  }
  expect(await done()).toBe(true);
};

test.describe('ページ', () => {
  test('ヘッダーだけを出し、フッターと左下のマスコットは出さず、スクロールしない', async ({
    page,
  }) => {
    await openRoom(page);
    await expect(page.locator('[data-global-header]')).toBeVisible();
    await expect(page.locator('[data-global-footer]')).toHaveCount(0);
    // マスコットはブラウザが空くまで（最大 2 秒）読み込まないため、その先まで進める
    await page.clock.runFor(3000);
    await expect(page.locator('[data-mascot]')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'ナビの部屋' })).toBeAttached();

    const { scrollHeight, innerHeight } = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(scrollHeight).toBeLessThanOrEqual(innerHeight);
    // 部屋はヘッダーの下から画面の下まで広がる
    const box = await room(page).boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeCloseTo(innerHeight, 0);
  });

  test('昼は窓の外が昼で、ナビは机にいる', async ({ page }) => {
    await openRoom(page);
    const r = room(page);
    await expect(r).toHaveAttribute('data-time', 'day');
    await expect(r).toHaveAttribute('data-room-state', 'visiting');
  });

  test('夜（日本時間）は窓の外が夜で、ナビはベッドで眠っている', async ({ page }) => {
    await openRoom(page, NIGHT);
    const r = room(page);
    await expect(r).toHaveAttribute('data-time', 'night');
    await expect(r).toHaveAttribute('data-room-state', 'sleeping');
    await expect(r.getByRole('status')).toHaveText(/眠っています/);
  });
});

test.describe('調べる', () => {
  // 歩く時間を待たないよう、動きを減らす設定（すぐに着く）で確かめる
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openRoom(page);
  });

  test('パソコン: 最新の投稿 3 件へのリンクが出て、Escape で閉じるとボタンへフォーカスが戻る', async ({
    page,
  }) => {
    const button = page.getByRole('button', { name: 'パソコンを調べる' });
    await button.focus();
    await page.keyboard.press('Enter');

    const dialog = page.getByRole('dialog', { name: 'パソコン：最新の投稿' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toBeFocused();
    await expect(room(page)).toHaveAttribute('data-room-state', 'using');
    const links = dialog.getByRole('link');
    await expect(links).toHaveCount(3);
    for (const href of await links.evaluateAll((as) => as.map((a) => a.getAttribute('href')))) {
      expect(href).toMatch(/^\/blog\/[^/]+\/$/);
    }

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(room(page)).toHaveAttribute('data-room-state', 'idle');
  });

  test('本棚: スキルの一覧が出て、閉じるボタンで閉じる', async ({ page }) => {
    await page.getByRole('button', { name: '本棚を調べる' }).click();

    const dialog = page.getByRole('dialog', { name: '本棚：スキル' });
    await expect(dialog).toBeVisible();
    expect(await dialog.getByRole('listitem').count()).toBeGreaterThan(0);

    await dialog.getByRole('button', { name: '閉じる' }).click();
    await expect(dialog).toHaveCount(0);
  });

  test('ベッド: 眠り、矢印キーで歩かせると起きる', async ({ page }) => {
    const r = room(page);
    const button = page.getByRole('button', { name: 'ベッドで眠る' });
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(r).toHaveAttribute('data-room-state', 'sleeping');
    await expect(r.getByRole('status')).toHaveText(/眠っています/);

    await r.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(r).not.toHaveAttribute('data-room-state', 'sleeping');
    await expect(r.getByRole('status')).toHaveText('');
  });

  test('↑ で、立っている場所の家具を調べる（何も無ければ知らせる）', async ({ page }) => {
    const r = room(page);
    await page.getByRole('button', { name: '本棚を調べる' }).click();
    await page.keyboard.press('Escape');
    await r.focus();
    await page.keyboard.press('ArrowUp');
    await expect(page.getByRole('dialog', { name: '本棚：スキル' })).toBeVisible();
    await page.keyboard.press('Escape');

    // 部屋の真ん中（窓の前）には調べるものが無い
    const box = await r.boundingBox();
    if (!box) throw new Error('部屋が無い');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height - 30);
    await expect(r).toHaveAttribute('data-room-state', 'idle');
    await r.focus();
    await page.keyboard.press('ArrowUp');
    await expect(r.getByRole('status')).toHaveText(/調べるものがありません/);
  });
});

test.describe('歩く', () => {
  test.beforeEach(async ({ page }) => {
    await openRoom(page);
  });

  test('→ を押しているあいだ右へ歩く', async ({ page }) => {
    const r = room(page);
    await r.focus();
    const before = await naviX(r);
    await page.keyboard.down('ArrowRight');
    await advanceUntil(page, async () => (await naviX(r)) > before + 8);
    await page.keyboard.up('ArrowRight');
    await expect(r).toHaveAttribute('data-room-state', 'idle');
  });

  test('床をクリックすると、その場所まで歩いて立つ', async ({ page }) => {
    const r = room(page);
    const box = await r.boundingBox();
    if (!box) throw new Error('部屋が無い');
    const dotCss = await page.evaluate(() => {
      const dpr = window.devicePixelRatio || 1;
      return Math.max(1, Math.round(2 * dpr)) / dpr;
    });
    const clickX = box.width * 0.6;
    await page.mouse.click(box.x + clickX, box.y + box.height - 30);
    const target = Math.round(clickX / dotCss);
    await advanceUntil(page, async () => (await r.getAttribute('data-room-state')) === 'idle');
    expect(Math.abs((await naviX(r)) - target)).toBeLessThanOrEqual(1);
  });
});

test.describe('話す', () => {
  test.beforeEach(async ({ page, browserName }) => {
    await page.route(/\/api\/chat\/?$/, async (route) => {
      await route.fulfill({ status: 200, json: { reply: 'ここはぼくの部屋だよ！' } });
    });
    await openRoom(page);
    await skipUnlessNavi(page, browserName);
  });

  test('ナビをクリックするとチャット欄が開き、話しているあいだはその場にいる', async ({ page }) => {
    const r = room(page);
    const navi = r.locator('canvas').nth(1);
    const box = await navi.boundingBox();
    if (!box) throw new Error('ナビが無い');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

    const dialog = page.getByRole('dialog', { name: 'ナビとおしゃべり' });
    await expect(dialog).toBeVisible();
    await expect(r).toHaveAttribute('data-room-state', 'chatting');
    await expect(dialog.getByRole('textbox')).toBeFocused();
    await dialog.getByRole('textbox').fill('こんにちは');
    await dialog.getByRole('textbox').press('Enter');
    await expect(dialog.getByText('ここはぼくの部屋だよ！', { exact: true })).toBeVisible();
    await expect(r).toHaveAttribute('data-room-state', 'chatting');

    await dialog.getByRole('textbox').press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(r).toHaveAttribute('data-room-state', 'idle');
  });

  test('キーボードでは「ナビと話す」ボタンから開ける', async ({ page }) => {
    const button = page.getByRole('button', { name: 'ナビと話す' });
    await button.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'ナビとおしゃべり' });
    await expect(dialog.getByRole('textbox')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
  });
});
