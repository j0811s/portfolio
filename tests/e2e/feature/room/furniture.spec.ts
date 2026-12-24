import { expect, type Page, test } from '@playwright/test';

const room = (page: Page) => page.getByRole('region', { name: 'ナビの部屋' });
const overlay = (page: Page) => page.locator('[data-room-exit]');
const mascot = (page: Page) => page.locator('[data-mascot]');
const exitLink = (page: Page) => room(page).getByRole('link', { name: '部屋を出る' });

/** 部屋を開いて、ナビが出るまで待つ。WebGL2 が使えないブラウザでは skip する（Chromium では使えるはずなので落とす） */
const openRoom = async (page: Page, browserName: string) => {
  await page.goto('/room/');
  await expect(room(page)).toHaveAttribute('data-navi', /^(ready|unsupported)$/);
  const state = await room(page).getAttribute('data-navi');
  if (browserName === 'chromium') expect(state).toBe('ready');
  test.skip(state === 'unsupported', 'WebGL が使えないブラウザ');
};

/** 重ね絵の段階の変わり目を記録し始める。読むときは返した関数を呼ぶ */
const recordPhases = async (page: Page) => {
  await page.evaluate(() => {
    const phases: string[] = [];
    Object.assign(window, { exitPhases: phases });
    new MutationObserver(() => {
      const el = document.querySelector<HTMLElement>('[data-room-exit]');
      const phase = el?.dataset.roomExit ?? 'none';
      if (phase !== (phases.at(-1) ?? 'none')) phases.push(phase);
    }).observe(document.body, {
      childList: true,
      subtree: true,
      attributeFilter: ['data-room-exit'],
    });
  });
  return () => page.evaluate(() => (window as unknown as { exitPhases: string[] }).exitPhases);
};

const expectOutside = async (page: Page) => {
  await expect(page).toHaveURL('/', { timeout: 15_000 });
  await expect(overlay(page)).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole('contentinfo')).toBeVisible();
};

test.describe('出口のドア', () => {
  test('ナビがドアから出て、トップページの左下のマスコットに替わる', async ({
    page,
    browserName,
  }) => {
    await openRoom(page, browserName);
    const phases = await recordPhases(page);
    await exitLink(page).click();

    await expectOutside(page);
    expect(await phases()).toEqual(['leaving', 'opening', 'waiting', 'walking', 'none']);
    await expect(mascot(page)).toBeVisible();
    await expect(mascot(page)).toHaveAttribute('data-state', 'ready');
  });

  test('ドアから出ていく途中で部屋を押しても、取り消されずに出る', async ({
    page,
    browserName,
  }) => {
    await openRoom(page, browserName);
    await exitLink(page).click();
    await expect(room(page)).toHaveAttribute('data-room-state', 'leaving');
    await page.mouse.click(200, 300);
    await expectOutside(page);
  });

  test('クリックで飛ばせて、そのあとトップページを操作できる', async ({ page, browserName }) => {
    await openRoom(page, browserName);
    await exitLink(page).click();
    await expect(overlay(page)).toHaveAttribute('data-room-exit', 'opening');
    await page.mouse.click(200, 300);

    await expectOutside(page);
    await expect(mascot(page)).toBeVisible();
    await page.getByRole('contentinfo').getByRole('link', { name: '投稿', exact: true }).click();
    await expect(page).toHaveURL('/blog/');
  });

  test('トップページの応答が遅いあいだに飛ばしても、ナビのいない部屋を見せずに移る', async ({
    page,
    browserName,
  }) => {
    // 遅らせるのは移るときの取得だけ（先読みは止めて、押してから取りに行かせる）
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      (url) => url.pathname === '/' && url.searchParams.has('_rsc'),
      async (route) => {
        await held;
        await route.continue();
      }
    );
    await openRoom(page, browserName);
    await exitLink(page).click();
    await expect(overlay(page)).toHaveAttribute('data-room-exit', 'leaving');
    await page.mouse.click(200, 300);
    await expect(overlay(page)).toHaveCount(1);
    release();
    await expectOutside(page);
    await expect(mascot(page)).toBeVisible();
  });

  test('出たあとの「戻る」で部屋に戻り、もう一度出られる', async ({ page, browserName }) => {
    await openRoom(page, browserName);
    await exitLink(page).click();
    await expectOutside(page);

    await page.goBack();
    await expect(room(page)).toHaveAttribute('data-navi', 'ready');
    await exitLink(page).click();
    await expectOutside(page);
  });

  test.describe('動きを減らす設定', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } });

    test('重ね絵を出さずに移る', async ({ page, browserName }) => {
      await openRoom(page, browserName);
      const phases = await recordPhases(page);
      await exitLink(page).click();
      await expectOutside(page);
      expect(await phases()).toEqual([]);
    });
  });

  test.describe('JavaScript が無いとき', () => {
    test.use({ javaScriptEnabled: false });

    test('ふつうのリンクとして移る', async ({ page }) => {
      await page.goto('/room/');
      await exitLink(page).click();
      await expect(page).toHaveURL('/');
    });
  });
});

test('レコードの前に立って ↑ を押すとかかり、もう一度押すと止まる', async ({ page, isMobile }) => {
  test.skip(isMobile, 'スマホの縦向きでは、レコードが本棚の上に載る');
  await page.goto('/room/');
  await page.getByRole('button', { name: 'レコードをかける' }).click();
  await page.getByRole('button', { name: 'レコードを止める' }).click();
  await room(page).focus();
  await expect(room(page)).toHaveAttribute('data-room-highlight', 'record');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('button', { name: 'レコードを止める' })).toBeVisible();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('button', { name: 'レコードをかける' })).toBeVisible();
});

test('レコードをかけると鳴り続け、Escape で止まる', async ({ page, browserName }) => {
  await page.addInitScript(() => {
    const Original = window.AudioContext;
    const contexts: AudioContext[] = [];
    Object.assign(window, { roomContexts: contexts });
    window.AudioContext = class extends Original {
      constructor() {
        super();
        contexts.push(this);
      }
    };
  });
  const audio = () =>
    page.evaluate(() =>
      (window as unknown as { roomContexts: AudioContext[] }).roomContexts.map((c) => c.state)
    );
  await openRoom(page, browserName);
  expect(await audio()).toEqual([]);

  await page.getByRole('button', { name: 'レコードをかける' }).click();
  const stop = page.getByRole('button', { name: 'レコードを止める' });
  await expect(stop).toBeVisible();
  await expect(room(page)).toHaveAttribute('data-room-state', 'using');
  await expect.poll(audio).toEqual(['running']);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'レコードをかける' })).toBeVisible();
  await expect(room(page)).toHaveAttribute('data-room-state', 'idle');
});
