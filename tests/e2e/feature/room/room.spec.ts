import { expect, type Locator, type Page, test } from '@playwright/test';
import { layoutRoom } from '@/src/features/room/libs/layout';
import { furnitureAt } from '@/src/features/room/libs/roomController';
import { roomScale } from '@/src/features/room/libs/roomScale';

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

/**
 * 部屋の大きさと位置（mountRoom と同じく roomScale で決める）と、その配置。
 * 部屋のドット（x, y）を押す画面の座標も返す（ドットの左上寄りを押す。真ん中だと四捨五入で隣のドットになる）
 */
const roomGeometry = async (page: Page, r: Locator) => {
  const box = await r.boundingBox();
  if (!box) throw new Error('部屋が無い');
  const dpr = await page.evaluate(() => window.devicePixelRatio || 1);
  const scale = roomScale(box.width, box.height, dpr);
  const layout = layoutRoom(scale.width, scale.height);
  const at = (x: number, y: number) => ({
    clientX: box.x + (scale.originX + x + 0.25) * scale.dotCss,
    clientY: box.y + (scale.originY + y + 0.25) * scale.dotCss,
  });
  return { layout, at };
};

/** 床の、調べる家具の無い場所。x は部屋のドット。家具が詰まっていて無ければ（スマホの縦向き）null */
const emptyFloor = async (page: Page, r: Locator) => {
  const { layout, at } = await roomGeometry(page, r);
  const free: number[] = [];
  for (let dot = layout.minX; dot <= layout.maxX; dot++) {
    if (furnitureAt(layout, dot) === null) free.push(dot);
  }
  if (free.length === 0) return null;
  const x = free[Math.floor(free.length / 2)];
  // ナビの足の線の少し下（床の帯の中。家具・ナビの体より下）を押す
  return { x, ...at(x, layout.walkY + 2) };
};

/** 条件を満たすまで時計を 100ms ずつ進める（時計は install のあとも実時間で進むため、時間を決め打ちしない） */
const advanceUntil = async (page: Page, done: () => Promise<boolean>, limitMs = 10_000) => {
  for (let elapsed = 0; elapsed < limitMs; elapsed += 100) {
    if (await done()) return;
    await page.clock.runFor(100);
  }
  expect(await done()).toBe(true);
};

test.describe('JavaScript が無いとき', () => {
  test.use({ javaScriptEnabled: false });

  test('操作のボタンと案内の文を、サーバーで描いて出す', async ({ page }) => {
    await page.goto('/room/');
    await expect(room(page).getByRole('button', { name: 'パソコンをのぞく' })).toBeVisible();
    await expect(room(page).getByText('上のボタンでも')).toBeVisible();
  });
});

test.describe('ページ', () => {
  test('サーバーの描画とブラウザの描画が食い違わない', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openRoom(page);
    await page.getByRole('button', { name: '本棚を眺める' }).click();
    await expect(room(page)).not.toHaveAttribute('data-room-state', 'visiting');
    expect(errors).toEqual([]);
  });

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

  test('操作の案内は、指ならタップの案内、マウスならキーボードの案内を出す', async ({ page }) => {
    await openRoom(page);
    const coarse = await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches);
    const hint = room(page).getByText(/上のボタンでも/);
    await expect(hint.getByText('←→ で歩く', { exact: false })).toBeVisible({ visible: !coarse });
    await expect(hint.getByText('タップすると', { exact: false })).toBeVisible({ visible: coarse });
  });

  test('昼は窓の外が昼で、ナビは机にいる', async ({ page }) => {
    await openRoom(page);
    const r = room(page);
    await expect(r).toHaveAttribute('data-time', 'day');
    await expect(r).toHaveAttribute('data-room-state', 'visiting');
  });

  test('昼は机の真ん中の椅子に座って背もたれに隠れ、歩き出すと隠れなくなる', async ({ page }) => {
    await openRoom(page);
    const r = room(page);
    const { layout } = await roomGeometry(page, r);
    const desk = layout.furniture.find((f) => f.id === 'desk');
    if (!desk) throw new Error('机が無い');
    expect(Math.abs((await naviX(r)) - (desk.x + desk.width / 2))).toBeLessThanOrEqual(1);
    // 座っているあいだは、ナビの入れ物の下（背もたれより下の体）を切り取る
    const navi = r.locator('canvas').nth(1).locator('..');
    await expect(navi).toHaveCSS('clip-path', /^inset\(/);

    await r.focus();
    await page.keyboard.press('ArrowRight');
    await page.clock.runFor(200);
    await expect(r).toHaveAttribute('data-room-state', 'idle');
    await expect(navi).toHaveCSS('clip-path', 'none');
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
    const button = page.getByRole('button', { name: 'パソコンをのぞく' });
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

    // フォーカスがボタンに戻ったままでも、矢印キーで歩く
    const before = await naviX(room(page));
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => naviX(room(page))).toBeGreaterThan(before);
    await expect(button).toBeFocused();
  });

  test('本棚: スキルの一覧が出て、閉じるボタンで閉じる', async ({ page }) => {
    await page.getByRole('button', { name: '本棚を眺める' }).click();

    const dialog = page.getByRole('dialog', { name: '本棚：スキル' });
    await expect(dialog).toBeVisible();
    expect(await dialog.getByRole('listitem').count()).toBeGreaterThan(0);

    await dialog.getByRole('button', { name: '閉じる' }).click();
    await expect(dialog).toHaveCount(0);
  });

  test('ベッド: 夢に過去の投稿が出て、閉じても眠ったまま。投稿を押すと記事へ移る', async ({
    page,
  }) => {
    const r = room(page);
    const button = page.getByRole('button', { name: 'ベッドで眠る' });
    // WebKit はクリックでボタンにフォーカスを移さないので、戻り先を確かめるためにキーボードで押す
    await button.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: '夢：過去の投稿' });
    await expect(dialog).toBeFocused();
    await expect(r).toHaveAttribute('data-room-panel', 'dream');

    const link = dialog.getByRole('link');
    const first = await link.getAttribute('href');
    await dialog.getByRole('button', { name: '別の夢を見る' }).click();
    await expect(link).not.toHaveAttribute('href', first ?? '');

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(r).toHaveAttribute('data-room-state', 'sleeping');

    await button.click();
    const href = (await link.getAttribute('href')) ?? '';
    expect(href).toMatch(/^\/blog\/[^/]+\/$/);
    await link.click();
    await page.waitForURL(`**${href}`);
  });

  test('ベッド: 眠り、矢印キーで歩かせると起きる', async ({ page }) => {
    const r = room(page);
    const button = page.getByRole('button', { name: 'ベッドで眠る' });
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(r).toHaveAttribute('data-room-state', 'sleeping');
    await expect(r.getByRole('status')).toHaveText(/眠っています/);

    await expect(page.getByRole('dialog', { name: '夢：過去の投稿' })).toBeFocused();
    await r.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(r).not.toHaveAttribute('data-room-state', 'sleeping');
    await expect(r.getByRole('status')).toHaveText('');
  });

  test('↑ で、立っている場所の家具を調べる（何も無ければ知らせる）', async ({ page }) => {
    const r = room(page);
    await page.getByRole('button', { name: '本棚を眺める' }).click();
    await page.keyboard.press('Escape');
    await r.focus();
    await page.keyboard.press('ArrowUp');
    await expect(page.getByRole('dialog', { name: '本棚：スキル' })).toBeVisible();
    await page.keyboard.press('Escape');

    const floor = await emptyFloor(page, r);
    if (!floor) return;
    await page.mouse.click(floor.clientX, floor.clientY);
    await expect(r).toHaveAttribute('data-navi-x', String(floor.x));
    await expect(r).toHaveAttribute('data-room-state', 'idle');
    await r.focus();
    await page.keyboard.press('ArrowUp');
    await expect(r.getByRole('status')).toHaveText(/調べるものがありません/);
  });
});

test.describe('調べられる家具の縁取り', () => {
  const near = (r: Locator) => r.locator('[data-near]');

  /** 家具の絵の真ん中の、画面の座標 */
  const centerOf = async (page: Page, r: Locator, id: string) => {
    const { layout, at } = await roomGeometry(page, r);
    const f = layout.furniture.find((item) => item.id === id);
    if (!f) throw new Error(`${id} が無い`);
    return { spotX: f.spotX, ...at(Math.round(f.x + f.width / 2), Math.round(f.y + f.height / 2)) };
  };

  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openRoom(page);
  });

  test('マウスを合わせた家具だけを縁取り、飾りと床では縁取らない', async ({ page, isMobile }) => {
    test.skip(isMobile, '指には「合わせる」が無い');
    const r = room(page);
    await expect(r).toHaveAttribute('data-room-highlight', 'none');
    const stage = r.locator('[data-pointing]');

    const bed = await centerOf(page, r, 'bed');
    await page.mouse.move(bed.clientX, bed.clientY);
    await expect(r).toHaveAttribute('data-room-highlight', 'bed');
    await expect(stage).toHaveCSS('cursor', 'pointer');

    const plant = await centerOf(page, r, 'plant');
    await page.mouse.move(plant.clientX, plant.clientY);
    await expect(r).toHaveAttribute('data-room-highlight', 'none');
    await expect(stage).not.toHaveCSS('cursor', 'pointer');

    await page.getByRole('button', { name: '本棚を眺める' }).hover();
    await expect(r).toHaveAttribute('data-room-highlight', 'shelf');

    // 部屋の外（ヘッダー）へ出たら、ボタンからでも家具からでも残らない
    await page.mouse.move(400, 5);
    await expect(r).toHaveAttribute('data-room-highlight', 'none');
    await page.mouse.move(bed.clientX, bed.clientY);
    await expect(r).toHaveAttribute('data-room-highlight', 'bed');
    await page.mouse.move(400, 5);
    await expect(r).toHaveAttribute('data-room-highlight', 'none');
  });

  test('ボタンを押して調べたあと、閉じて別の場所へ歩くと縁取りが残らない', async ({ page }) => {
    const r = room(page);
    await page.getByRole('button', { name: '本棚を眺める' }).click();
    const dialog = page.getByRole('dialog', { name: '本棚：スキル' });
    await dialog.getByRole('button', { name: '閉じる' }).click();
    await expect(dialog).toHaveCount(0);
    const floor = await emptyFloor(page, r);
    test.skip(floor === null, '調べる家具の無い床が無い');
    if (!floor) return;
    await page.mouse.click(floor.clientX, floor.clientY);
    await expect(r).toHaveAttribute('data-navi-x', String(floor.x));
    await expect(r).toHaveAttribute('data-room-highlight', 'none');
  });

  test('ひとりで机にいるあいだは出さず、歩かせて家具の前で止まると縁取りと調べ方を出す', async ({
    page,
    isMobile,
  }) => {
    const r = room(page);
    await expect(r).toHaveAttribute('data-room-state', 'visiting');
    await expect(near(r)).toHaveCount(0);

    // 机の前の床を押して立たせる
    const { layout, at } = await roomGeometry(page, r);
    const desk = await centerOf(page, r, 'desk');
    const floor = at(desk.spotX, layout.walkY + 2);
    await page.mouse.click(floor.clientX, floor.clientY);
    await expect(r).toHaveAttribute('data-room-state', 'idle');
    await expect(r).toHaveAttribute('data-room-highlight', 'desk');
    await expect(near(r).getByText(isMobile ? 'タップでのぞく' : '↑ のぞく')).toBeVisible();

    // 家具の無い床へ歩くと消える
    const empty = await emptyFloor(page, r);
    if (!empty) return;
    await page.mouse.click(empty.clientX, empty.clientY);
    await expect(r).toHaveAttribute('data-room-highlight', 'none');
    await expect(near(r)).toHaveCount(0);
  });

  test('調べ方の文字を押すと、その家具を調べる', async ({ page }) => {
    const r = room(page);
    const { layout, at } = await roomGeometry(page, r);
    const { spotX } = await centerOf(page, r, 'desk');
    const floor = at(spotX, layout.walkY + 2);
    await page.mouse.click(floor.clientX, floor.clientY);
    await near(r).click();
    await expect(page.getByRole('dialog', { name: 'パソコン：最新の投稿' })).toBeVisible();
    // 調べているあいだは、同じ家具を縁取らない
    await expect(near(r)).toHaveCount(0);
  });

  test('操作のボタンにキーボードでフォーカスすると、その家具を縁取る', async ({ page }) => {
    const r = room(page);
    await r.focus();
    // WebKit は既定では Tab でボタンに止まらないので、キー操作のあとに focus() して :focus-visible にする
    await page.keyboard.press('Shift');
    await page.getByRole('button', { name: 'ベッドで眠る' }).focus();
    await expect(r).toHaveAttribute('data-room-highlight', 'bed');
    await r.focus();
    await expect(r).toHaveAttribute('data-room-highlight', 'none');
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
    const { layout, at } = await roomGeometry(page, r);
    const target = Math.round(layout.width * 0.6);
    const point = at(target, layout.walkY + 2);
    await page.mouse.click(point.clientX, point.clientY);
    await advanceUntil(page, async () => (await r.getAttribute('data-room-state')) === 'idle');
    expect(Math.abs((await naviX(r)) - target)).toBeLessThanOrEqual(1);
  });
});

test.describe('話す', () => {
  const REPLY = 'ここはぼくの部屋だよ！';
  const chatLog = (page: Page) => page.getByRole('region', { name: 'ナビとのチャット' });
  const chatInput = (page: Page) => page.getByRole('textbox', { name: 'ナビに話しかける' });
  const chatToggle = (page: Page) => page.getByRole('button', { name: 'ナビとのチャット' });
  const isState = async (r: Locator, state: string) =>
    (await r.getAttribute('data-room-state')) === state;

  test.beforeEach(async ({ page, browserName }) => {
    await page.route(/\/api\/chat\/?$/, async (route) => {
      await route.fulfill({ status: 200, json: { reply: REPLY } });
    });
    await openRoom(page);
    await skipUnlessNavi(page, browserName);
  });

  test('ナビをクリックするとチャットログが開き、返事がログと頭の上の吹き出しに出る', async ({
    page,
    isMobile,
  }) => {
    const r = room(page);
    const navi = r.locator('canvas').nth(1);
    const box = await navi.boundingBox();
    if (!box) throw new Error('ナビが無い');
    await expect(chatToggle(page)).toHaveAttribute('aria-expanded', 'false');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

    await expect(chatToggle(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(chatInput(page)).toBeFocused();
    await advanceUntil(page, () => isState(r, 'chatting'));

    await chatInput(page).fill('こんにちは');
    await chatInput(page).press('Enter');
    const lines = chatLog(page).getByRole('listitem');
    await expect(lines.nth(-2)).toHaveText(/^\[12:0\d\] あなた: こんにちは$/);
    await expect(lines.last()).toHaveText(/^\[12:0\d\] ナビ: ここはぼくの部屋だよ！$/);

    const bubble = page.locator('[data-navi-bubble]');
    await expect(bubble).toHaveText(REPLY);
    // 狭い画面では、開いたログの見出しに重なるので、ログをたたんでいるあいだだけ見せる
    await expect(bubble).toBeVisible({ visible: !isMobile });
    await chatToggle(page).click();
    await expect(bubble).toBeVisible();
    await chatToggle(page).click();
    await advanceUntil(page, async () => (await bubble.count()) === 0);
    await expect(lines.last()).toContainText(REPLY);
  });

  test('スマホの横向きで開いても、上のボタンを隠さない。向きを戻すと右下に戻る', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, '画面の向きが変わるのはスマホ・タブレット');
    const portrait = page.viewportSize();
    if (!portrait) throw new Error('画面の大きさが無い');
    const before = await chatLog(page).boundingBox();

    await page.setViewportSize({ width: 750, height: 300 });
    await chatToggle(page).click();
    const button = await page.getByRole('button', { name: 'ナビと話す' }).boundingBox();
    const log = await chatLog(page).boundingBox();
    if (!before || !button || !log) throw new Error('ログ・ボタンのどれかが無い');
    expect(log.y).toBeGreaterThanOrEqual(button.y + button.height);

    await chatToggle(page).click();
    await page.setViewportSize(portrait);
    await expect
      .poll(async () => {
        const after = await chatLog(page).boundingBox();
        return after && Math.abs(after.x - before.x) + Math.abs(after.y - before.y);
      })
      .toBeLessThan(2);
  });

  test('広い画面では、ナビと吹き出しがチャットログに隠れない', async ({ page, isMobile }) => {
    test.skip(isMobile, '狭い画面では、ログが部屋の幅いっぱいに広がる');
    const r = room(page);
    // 右下のログに隠れるベッドで眠らせてから話しかける
    await page.getByRole('button', { name: 'ベッドで眠る' }).click();
    await advanceUntil(page, () => isState(r, 'sleeping'));
    await page.getByRole('button', { name: 'ナビと話す' }).click();
    await advanceUntil(page, () => isState(r, 'chatting'));
    await chatInput(page).fill('こんにちは');
    await chatInput(page).press('Enter');

    const log = await chatLog(page).boundingBox();
    const navi = await r.locator('canvas').nth(1).boundingBox();
    const bubble = await page.locator('[data-navi-bubble]').boundingBox();
    if (!log || !navi || !bubble) throw new Error('ログ・ナビ・吹き出しのどれかが無い');
    expect(navi.x + navi.width).toBeLessThanOrEqual(log.x);
    expect(bubble.x + bubble.width).toBeLessThanOrEqual(log.x);
  });

  test('チャットログは見出しをつかんで動かせ、部屋の外へは出ない。開いても部屋に収まる', async ({
    page,
  }) => {
    const r = room(page);
    const log = chatLog(page);
    const boxes = async () => {
      const [outer, inner] = [await r.boundingBox(), await log.boundingBox()];
      if (!outer || !inner) throw new Error('部屋かログが無い');
      return { outer, inner };
    };
    const dragTo = async (x: number, y: number) => {
      const handle = await chatToggle(page).boundingBox();
      if (!handle) throw new Error('見出しが無い');
      await page.mouse.move(handle.x + 20, handle.y + handle.height / 2);
      await page.mouse.down();
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.up();
    };
    const expectInside = async () => {
      const { outer, inner } = await boxes();
      expect(inner.x).toBeGreaterThanOrEqual(outer.x - 1);
      expect(inner.y).toBeGreaterThanOrEqual(outer.y - 1);
      expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width + 1);
      expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height + 1);
    };

    const before = (await boxes()).inner;
    const { outer } = await boxes();
    // 右下から始まる
    expect(before.x + before.width).toBeGreaterThan(outer.x + outer.width - 40);
    await dragTo(outer.x + outer.width / 4, outer.y + outer.height / 2);
    const moved = (await boxes()).inner;
    expect(moved.x).toBeLessThan(before.x - 50);
    expect(moved.y).toBeLessThan(before.y - 50);
    await expect(chatToggle(page)).toHaveAttribute('aria-expanded', 'false');

    // ヘッダーの上（画面の左上の隅）まで引っぱっても、部屋の左上で止まる。そこで開いても部屋に収まる
    await dragTo(0, 0);
    await expectInside();
    expect((await boxes()).inner.y).toBeLessThanOrEqual(outer.y + 1);
    await chatToggle(page).click();
    await expect(chatInput(page)).toBeVisible();
    await expectInside();
  });

  test('上の端へ動かしたチャットログは、下に案内の文が出ても部屋の外へずれない', async ({
    page,
  }) => {
    const r = room(page);
    const toggle = chatToggle(page);
    await toggle.focus();
    for (let i = 0; i < 40; i += 1) await page.keyboard.press('Shift+ArrowUp');
    const top = async () => (await chatLog(page).boundingBox())?.y ?? Number.NaN;
    const roomTop = (await r.boundingBox())?.y ?? Number.NaN;
    expect(Math.abs((await top()) - roomTop)).toBeLessThan(1);

    await page.getByRole('button', { name: 'ベッドで眠る' }).focus();
    await page.keyboard.press('Enter');
    await advanceUntil(page, () => isState(r, 'sleeping'));
    await expect(page.getByText('ナビは眠っています')).toBeVisible();
    await expect.poll(async () => Math.abs((await top()) - roomTop)).toBeLessThan(1);
  });

  test('チャットログはタッチでも動かせる', async ({ page, browserName, isMobile }) => {
    // Playwright の touchscreen はタップしか持たないため、CDP でタッチを送る（Chromium だけ）
    test.skip(browserName !== 'chromium' || !isMobile, 'CDP のタッチは Chromium のモバイルだけ');
    const before = await chatToggle(page).boundingBox();
    if (!before) throw new Error('見出しが無い');
    const from = { x: before.x + 20, y: before.y + before.height / 2 };
    const client = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
      });
    await touch('touchStart', from.x, from.y);
    for (let i = 1; i <= 8; i += 1) {
      await touch('touchMove', from.x - (100 * i) / 8, from.y - (200 * i) / 8);
    }
    await touch('touchEnd', from.x - 100, from.y - 200);

    const after = await chatToggle(page).boundingBox();
    expect(Math.abs((after?.x ?? 0) - (before.x - 100))).toBeLessThanOrEqual(1);
    expect(Math.abs((after?.y ?? 0) - (before.y - 200))).toBeLessThanOrEqual(1);
    await expect(chatToggle(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('右下で開いたチャットログをたたむと、見出しは開いていたときの左上に残る', async ({
    page,
  }) => {
    const corner = async () => {
      const box = await chatLog(page).boundingBox();
      if (!box) throw new Error('ログが無い');
      return { x: box.x, y: box.y };
    };
    await chatToggle(page).click();
    await expect(chatInput(page)).toBeVisible();
    const opened = await corner();
    await chatToggle(page).click();
    await expect(chatInput(page)).toHaveCount(0);
    const closed = await corner();
    expect(Math.abs(closed.x - opened.x)).toBeLessThan(1);
    expect(Math.abs(closed.y - opened.y)).toBeLessThan(1);
  });

  test('入力欄で打つキーではナビが動かず、部屋の操作ではログを開いたまま動く', async ({ page }) => {
    const r = room(page);
    await page.getByRole('button', { name: 'ナビと話す' }).click();
    await advanceUntil(page, () => isState(r, 'chatting'));
    const before = await naviX(r);

    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowUp']) {
      await page.keyboard.down(key);
      await page.clock.runFor(500);
      await page.keyboard.up(key);
    }
    await page.keyboard.type('add');
    await page.clock.runFor(500);
    await expect(chatInput(page)).toHaveValue('add');
    expect(await naviX(r)).toBe(before);
    await expect(r).toHaveAttribute('data-room-state', 'chatting');

    await r.focus();
    await page.keyboard.down('ArrowLeft');
    await advanceUntil(page, async () => (await naviX(r)) < before);
    await page.keyboard.up('ArrowLeft');
    await expect(chatToggle(page)).toHaveAttribute('aria-expanded', 'true');
  });

  test('キーボードで開き、Escape でたたむとフォーカスが戻る。たたんでも会話は残る', async ({
    page,
  }) => {
    const button = page.getByRole('button', { name: 'ナビと話す' });
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(chatInput(page)).toBeFocused();
    await page.keyboard.type('hello');
    await page.keyboard.press('Enter');
    await expect(chatLog(page).getByRole('listitem').last()).toContainText(REPLY);

    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
    await expect(chatToggle(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(chatInput(page)).toHaveCount(0);
    await advanceUntil(page, () => isState(room(page), 'idle'));

    await chatToggle(page).click();
    await expect(chatLog(page).getByRole('listitem').last()).toContainText(REPLY);
    await chatToggle(page).click();
    await expect(chatInput(page)).toHaveCount(0);
  });
});
