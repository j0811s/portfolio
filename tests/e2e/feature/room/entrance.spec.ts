import { expect, type Page, test } from '@playwright/test';
import { entranceX } from '@/src/features/room/libs/entrance';
import { ENTRANCE_MS } from '@/src/features/room/libs/entranceTimeline';
import { layoutRoom } from '@/src/features/room/libs/layout';
import { roomScale } from '@/src/features/room/libs/roomScale';

const overlay = (page: Page) => page.locator('[data-room-entrance]');
const room = (page: Page) => page.getByRole('region', { name: 'ナビの部屋' });
const footer = (page: Page) => page.getByRole('contentinfo');
const roomLink = (page: Page) => footer(page).getByRole('link', { name: 'ナビの部屋' });

/** マスコットが出るまで待つ。WebGL2 が使えないブラウザでは skip する（Chromium では使えるはずなので落とす） */
const waitForMascot = async (page: Page, browserName: string) => {
  const mascot = page.locator('[data-mascot]');
  await expect(mascot).toHaveAttribute('data-state', /^(ready|unsupported)$/);
  const state = await mascot.getAttribute('data-state');
  if (browserName === 'chromium') expect(state).toBe('ready');
  test.skip(state === 'unsupported', 'WebGL が使えないブラウザ');
  await expect(mascot).toHaveAttribute('data-trip', /.+/);
};

/** 重ね絵の段階が変わったときの、時刻・パス・モーダルのメニューが開いているか */
type Step = { phase: string; at: number; path: string; modal: boolean };

/** 重ね絵の段階の変わり目を記録し始める（一瞬の段階を見落とさないように）。読むときは返した関数を呼ぶ */
const recordSteps = async (page: Page) => {
  await page.evaluate(() => {
    const steps: Step[] = [];
    Object.assign(window, { entranceSteps: steps });
    new MutationObserver(() => {
      const el = document.querySelector<HTMLElement>('[data-room-entrance]');
      const phase = el?.dataset.roomEntrance ?? 'none';
      if (phase === (steps.at(-1)?.phase ?? 'none')) return;
      steps.push({
        phase,
        at: performance.now(),
        path: window.location.pathname,
        modal: document.querySelector('dialog:modal') !== null,
      });
    }).observe(document.body, {
      childList: true,
      subtree: true,
      attributeFilter: ['data-room-entrance'],
    });
  });
  return () => page.evaluate(() => (window as unknown as { entranceSteps: Step[] }).entranceSteps);
};

/** 動きが飛ばされずに最後まで再生され、そのあとで部屋へ移ったことを確かめる */
const expectPlayedFrom = (steps: Step[], path: string) => {
  expect(steps[0]).toMatchObject({ phase: 'walking', path, modal: false });
  const arrived = steps.find((step) => step.phase === 'arrived');
  expect(arrived?.path).toBe(path);
  expect((arrived?.at ?? 0) - steps[0].at).toBeGreaterThan(ENTRANCE_MS - 200);
};

/** ナビが、ドアから入った場所（部屋の真ん中）に立って待っている。重ね絵は残っていない */
const expectArrived = async (page: Page) => {
  await expect(page).toHaveURL('/room/', { timeout: 15_000 });
  await expect(overlay(page)).toHaveCount(0);
  await expect(room(page)).toHaveAttribute('data-navi', 'ready');
  await expect(room(page)).toHaveAttribute('data-room-state', 'idle');
  const box = await room(page).boundingBox();
  if (!box) throw new Error('部屋が無い');
  const dpr = await page.evaluate(() => window.devicePixelRatio);
  const { width, height } = roomScale(box.width, box.height, dpr);
  const x = Number(await room(page).getAttribute('data-navi-x'));
  expect(Math.abs(x - entranceX(layoutRoom(width, height)))).toBeLessThanOrEqual(1);
};

/** リンクにポインターを置いて、動きのコードを読み込み終える */
const preloadEntrance = async (page: Page) => {
  let started = 0;
  let pending = 0;
  const isChunk = (url: string) => url.includes('/_next/static/chunks/');
  page.on('request', (request) => {
    if (!isChunk(request.url())) return;
    started++;
    pending++;
  });
  const settle = (request: { url: () => string }) => {
    if (isChunk(request.url())) pending--;
  };
  page.on('requestfinished', settle);
  page.on('requestfailed', settle);
  await roomLink(page).hover();
  await expect.poll(() => started > 0 && pending === 0).toBe(true);
};

/** これから読み込む JavaScript を止める。返した関数で再開する */
const holdChunks = async (page: Page) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/_next/static/chunks/**', async (route) => {
    await held;
    await route.continue();
  });
  return release;
};

test('フッターのリンクから、ナビがドアを通って部屋に入る', async ({ page, browserName }) => {
  await page.goto('/');
  await waitForMascot(page, browserName);
  const steps = await recordSteps(page);
  await roomLink(page).click();

  await expectArrived(page);
  expectPlayedFrom(await steps(), '/');
});

test('メニューのリンクからは、メニューが閉じてから始まる', async ({ page, browserName }) => {
  await page.goto('/');
  await waitForMascot(page, browserName);
  const steps = await recordSteps(page);
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'ナビの部屋' }).click();

  await expectArrived(page);
  expectPlayedFrom(await steps(), '/');
});

test('ダブルクリックしても、動きは途中で切れない', async ({ page, browserName }) => {
  await page.goto('/');
  await waitForMascot(page, browserName);
  await preloadEntrance(page);
  const steps = await recordSteps(page);
  await roomLink(page).click();
  await expect(overlay(page)).toBeVisible();
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });

  await expectArrived(page);
  expectPlayedFrom(await steps(), '/');
});

test('部屋の読み込みが遅いと、ナビがドアの前で待つ', async ({ page, browserName }) => {
  await page.goto('/');
  await waitForMascot(page, browserName);
  await preloadEntrance(page);
  const release = await holdChunks(page);
  await roomLink(page).click();

  await expect(overlay(page)).toHaveAttribute('data-room-entrance', 'waiting');
  release();
  await expectArrived(page);
});

test('部屋が読み込めないままでも、重ね絵は外れる', async ({ page, browserName }) => {
  await page.goto('/');
  await waitForMascot(page, browserName);
  await preloadEntrance(page);
  const release = await holdChunks(page);
  await roomLink(page).click();

  await expect(overlay(page)).toBeVisible();
  await expect(overlay(page)).toHaveCount(0, { timeout: 15_000 });
  release();
});

for (const [name, skip] of [
  ['画面のクリック', (page: Page) => page.mouse.click(200, 300)],
  ['Escape', (page: Page) => page.keyboard.press('Escape')],
] as const) {
  test(`${name}で飛ばすと、すぐに部屋へ移る`, async ({ page, browserName }) => {
    await page.clock.install();
    await page.goto('/');
    await waitForMascot(page, browserName);
    // 時計を止めてから押し、動きが自然に終わらないようにする
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 2000));
    await roomLink(page).click();
    await expect(overlay(page)).toHaveAttribute('data-room-entrance', 'walking');

    await skip(page);
    await expect(overlay(page)).toHaveAttribute('data-room-entrance', 'arrived');
    await page.clock.resume();
    await expectArrived(page);
  });
}

test('動きの途中で「戻る」を押すと、前のページに戻り、部屋へは移らない', async ({
  page,
  browserName,
}) => {
  await page.clock.install();
  await page.goto('/blog/');
  await footer(page).getByRole('link', { name: 'トップページ' }).click();
  await expect(page).toHaveURL('/');
  await waitForMascot(page, browserName);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 2000));
  await roomLink(page).click();
  await expect(overlay(page)).toHaveAttribute('data-room-entrance', 'walking');

  await page.goBack();
  await page.clock.resume();
  await expect(page).toHaveURL('/blog/');
  await expect(overlay(page)).toHaveCount(0);
  await expect(page.locator('[data-mascot]')).toBeVisible();
  await page.clock.runFor(ENTRANCE_MS * 2);
  await expect(page).toHaveURL('/blog/');
});

test('部屋から「戻る」で戻ったあとも、もう一度入れる', async ({ page, browserName }) => {
  await page.goto('/');
  await waitForMascot(page, browserName);
  await roomLink(page).click();
  await expectArrived(page);

  await page.goBack();
  await expect(page).toHaveURL('/');
  await waitForMascot(page, browserName);
  await expect(page.locator('[data-mascot]')).toBeVisible();
  const steps = await recordSteps(page);
  await roomLink(page).click();
  await expectArrived(page);
  expectPlayedFrom(await steps(), '/');
});

test.describe('動きを減らす設定', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('重ね絵を出さずに移る', async ({ page, browserName }) => {
    await page.goto('/');
    await waitForMascot(page, browserName);
    const steps = await recordSteps(page);
    await roomLink(page).click();

    await expect(page).toHaveURL('/room/');
    await expect(room(page)).toBeVisible();
    expect(await steps()).toEqual([]);
  });
});
