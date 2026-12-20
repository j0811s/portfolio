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

/** WebGL2 が使えないブラウザでは skip する。Chromium では使えるはずなので、skip せずに落とす */
const skipUnlessWebGL = async (page: Page, browserName: string) => {
  const state = await mascot(page).getAttribute('data-state');
  if (browserName === 'chromium') expect(state).toBe('ready');
  test.skip(state === 'unsupported', 'WebGL が使えないブラウザ');
};

test.describe('基本', () => {
  test.beforeEach(async ({ page, browserName }) => {
    await page.goto('/');
    await waitForMascot(page);
    await skipUnlessWebGL(page, browserName);
  });

  test('aria-hidden で左下に表示される', async ({ page }) => {
    const m = mascot(page);
    await expect(m).toHaveAttribute('aria-hidden', 'true');
    await expect(m).toBeVisible();

    // 幅は 80px（768px 未満は 60px）で、1 ドット（名目 2px）が整数のデバイスピクセルになる。
    // dpr 1・1.5・2・3 ではちょうど 80 / 60 で、それ以外（Pixel 7 の 2.625 など）は少しずれる
    const { size, dpr } = await page.evaluate(() => ({
      size: window.innerWidth >= 768 ? 80 : 60,
      dpr: window.devicePixelRatio || 1,
    }));
    const box = await m.boundingBox();
    expect(box).not.toBeNull();
    const width = box?.width ?? 0;
    expect(box?.x).toBeLessThanOrEqual(24);
    if ([1, 1.5, 2, 3].includes(dpr)) expect(width).toBeCloseTo(size, 1);
    const devicePxPerDot = (width * dpr) / (size / 2);
    expect(devicePxPerDot).toBeCloseTo(Math.round(devicePxPerDot), 1);
    expect(Math.abs(width - size)).toBeLessThan(size / 4);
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
});

// 出かける流れ。page.clock で時間を進める（実時間では 25 秒以上かかるため）。
// 時計は install のあとも実時間で進み続けるので、「何ミリ秒後」ではなく、data-* が目的の値になるまで少しずつ進めて確かめる
const STEP_MS = 100;

/** 時計（page.clock）を進めながら、ルート要素の属性が値になるのを待つ */
const advanceUntil = async (
  page: Page,
  attribute: 'data-trip' | 'data-pose' | 'data-face',
  value: string,
  maxMs = 90_000
) => {
  for (let elapsed = 0; elapsed < maxMs; elapsed += STEP_MS) {
    if ((await mascot(page).getAttribute(attribute)) === value) return;
    await page.clock.runFor(STEP_MS);
  }
  await expect(mascot(page)).toHaveAttribute(attribute, value, { timeout: 1000 });
};

/** 入れ物の位置と大きさ（transform を含む） */
const containerBox = async (page: Page) => {
  const box = await mascot(page).boundingBox();
  expect(box).not.toBeNull();
  return box as NonNullable<typeof box>;
};

/**
 * data-trip・data-pose・data-face の変わり目を、時計の時刻つきで記録する。
 * びっくり（0.5 秒）や寝ぼけ（1.7 秒）は短く、時計が実時間でも進むため、遅いブラウザでは
 * 値を直接見る方法だと取りこぼす。記録を見れば、通ったかどうかをあとから確かめられる
 */
const startRecording = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('[data-mascot]');
    if (!el) throw new Error('mascot not found');
    const log: { key: string; t: number }[] = [];
    (window as unknown as { __mascotLog: typeof log }).__mascotLog = log;
    new MutationObserver((records) => {
      for (const r of records) {
        const name = r.attributeName ?? '';
        log.push({ key: `${name}:${el.getAttribute(name)}`, t: performance.now() });
      }
    }).observe(el, { attributes: true, attributeFilter: ['data-trip', 'data-pose', 'data-face'] });
  });

/** 少しだけスクロールし、scroll イベントが届くまで待つ（マスコットの listener が先に登録されているので、先に受け取る） */
const scrollOnce = async (page: Page) => {
  const before = await page.evaluate(() => window.scrollY);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.addEventListener('scroll', () => resolve(), { once: true });
        window.scrollBy(0, 200);
      })
  );
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
};

const recorded = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __mascotLog: { key: string; t: number }[] }).__mascotLog
  );

test.describe('出かける流れ', () => {
  test.beforeEach(async ({ page, browserName }) => {
    await page.clock.install();
    await page.goto('/');
    await waitForMascot(page);
    await skipUnlessWebGL(page, browserName);
  });

  test('操作が止まると出かけて左の端から覗き、家へ帰って寝転ぶ', async ({ page }) => {
    const m = mascot(page);
    await expect(m).toHaveAttribute('data-trip', 'home');
    await expect(m).toHaveAttribute('data-pose', 'stand');
    // 最後の操作の時刻を決める（ここから 10 秒で出かけ、25 秒で眠る）
    await startRecording(page);
    await page.keyboard.press('Shift');
    const lastInputAt = await page.evaluate(() => performance.now());

    // 最後の操作から 10 秒で歩き出す（にっこり）
    await advanceUntil(page, 'data-trip', 'walkOut');
    await expect(m).toHaveAttribute('data-face', 'smile');
    await expect(m).toHaveAttribute('data-pose', 'walk');

    // 既定の家は画面の左寄りなので、近い左の端から覗く: 入れ物の右端は画面の内側、左端は外。
    // キャンバスの 5/8 が見え、下端は画面の下から 100px（家の高さ 20px + 覗く高さ 80px）
    await advanceUntil(page, 'data-trip', 'peeking');
    const peek = await containerBox(page);
    const viewportHeight = page.viewportSize()?.height ?? 0;
    expect(peek.x).toBeLessThan(0);
    expect(peek.x + peek.width).toBeGreaterThan(0);
    // 80px なら 50px、60px なら 38px（1 ドットに丸める。デバイスピクセルの丸めで ±3px）
    const revealed = peek.x + peek.width;
    expect(Math.abs(revealed - Math.round((peek.width * 5) / 8 / 2) * 2)).toBeLessThanOrEqual(3);
    expect(Math.abs(viewportHeight - (peek.y + peek.height) - 100)).toBeLessThanOrEqual(1);

    // 歩いて家へ帰り、家（左下）で寝転ぶ。右下では休まない
    await advanceUntil(page, 'data-trip', 'walkHome');
    await advanceUntil(page, 'data-pose', 'lie');
    await expect(m).toHaveAttribute('data-trip', 'home');
    await expect(m).toHaveAttribute('data-face', 'sleep');
    const home = await containerBox(page);
    expect(Math.abs(home.x - 20)).toBeLessThanOrEqual(1);
    expect(Math.abs(viewportHeight - (home.y + home.height) - 20)).toBeLessThanOrEqual(1);

    const log = await recorded(page);
    const keys = log.map((entry) => entry.key);
    expect(keys).not.toContain('data-trip:rest');
    // 最後の操作から 25 秒たつまで、かつ家に着いてから 5 秒は寝転ばない（着いた瞬間に寝転ばない）
    const lieAt = log.find((entry) => entry.key === 'data-pose:lie')?.t ?? Number.NaN;
    const arrivedAt =
      [...log].reverse().find((entry) => entry.key === 'data-trip:home')?.t ?? Number.NaN;
    expect(lieAt - lastInputAt).toBeGreaterThanOrEqual(24_800);
    expect(lieAt - arrivedAt).toBeGreaterThanOrEqual(4_800);
    expect(keys.indexOf('data-trip:walkHome')).toBeLessThan(keys.indexOf('data-pose:lie'));
  });

  test('覗いているところへポインターを近づけると、びっくりして帰る', async ({ page }) => {
    const m = mascot(page);
    await advanceUntil(page, 'data-trip', 'peeking');

    // 入れ物の中心から 100px 右（180px より近い）へポインターを動かす
    await startRecording(page);
    const box = await containerBox(page);
    await page.mouse.move(box.x + box.width / 2 + 100, box.y + box.height / 2);

    // びっくりは 0.5 秒しか続かないので、記録で確かめる
    await advanceUntil(page, 'data-trip', 'walkHome');
    await expect(m).toHaveAttribute('data-face', 'shy');
    const keys = (await recorded(page)).map((entry) => entry.key);
    expect(keys).toContain('data-trip:caught');
    expect(keys).toContain('data-face:surprise');
    expect(keys.indexOf('data-trip:caught')).toBeLessThan(keys.indexOf('data-trip:walkHome'));

    await advanceUntil(page, 'data-trip', 'home');
  });

  test('寝ているときに操作すると寝ぼけてから、左下へ帰る', async ({ page }) => {
    const m = mascot(page);
    await advanceUntil(page, 'data-pose', 'lie');

    await startRecording(page);
    await page.keyboard.press('Shift');

    // 寝ぼけは短いので、記録で確かめる
    await advanceUntil(page, 'data-trip', 'walkHome');
    const keys = (await recorded(page)).map((entry) => entry.key);
    expect(keys).toContain('data-trip:wake');
    expect(keys).toContain('data-face:sleepy');
    expect(keys.indexOf('data-trip:wake')).toBeLessThan(keys.indexOf('data-trip:walkHome'));

    await advanceUntil(page, 'data-trip', 'home');

    // 家（左下。画面の左から 20px、下から 20px）に戻る
    const box = await containerBox(page);
    const viewportHeight = page.viewportSize()?.height ?? 0;
    expect(Math.abs(box.x - 20)).toBeLessThanOrEqual(1);
    expect(Math.abs(viewportHeight - (box.y + box.height) - 20)).toBeLessThanOrEqual(1);
  });

  test('スクロールすると家でその場で足踏みし、止めると立ち止まる', async ({ page }) => {
    const m = mascot(page);
    await expect(m).toHaveAttribute('data-trip', 'home');
    await expect(m).toHaveAttribute('data-pose', 'stand');
    await startRecording(page);

    await scrollOnce(page);
    // 足踏みは 300ms と短く、時計は実時間でも進むため、値を直接見ずに記録で確かめる
    await page.clock.runFor(1000);
    await expect(m).toHaveAttribute('data-pose', 'stand');

    // 出かけずに、家のまま足踏みしてから立ち止まった
    const keys = (await recorded(page)).map((entry) => entry.key);
    expect(keys.filter((key) => key.startsWith('data-pose:'))).toEqual([
      'data-pose:walk',
      'data-pose:stand',
    ]);
    expect(keys.filter((key) => key.startsWith('data-trip:'))).toEqual([]);
    const home = await containerBox(page);
    expect(Math.abs(home.x - 20)).toBeLessThanOrEqual(1);
  });

  test('動きを減らす設定では、スクロールしても足踏みしない', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await waitForMascot(page);
    await startRecording(page);

    await scrollOnce(page);
    await page.clock.runFor(1500);

    const keys = (await recorded(page)).map((entry) => entry.key);
    expect(keys).not.toContain('data-pose:walk');
    await expect(mascot(page)).toHaveAttribute('data-pose', 'stand');
  });

  test('動きを減らす設定では出かけない', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await waitForMascot(page);
    const m = mascot(page);

    await page.clock.runFor(30_000);

    await expect(m).toHaveAttribute('data-trip', 'home');
    await expect(m).toHaveAttribute('data-face', 'sleep');
    await expect(m).toHaveAttribute('data-pose', 'stand');
  });
});

// ドラッグして置いた場所が家になる。位置は入れ物の getBoundingClientRect で確かめ、画素は読まない
test.describe('ドラッグ', () => {
  test.beforeEach(async ({ page, browserName }) => {
    await page.clock.install();
    await page.goto('/');
    await waitForMascot(page);
    await skipUnlessWebGL(page, browserName);
  });

  /** 体の真ん中（.hit の中心）のクライアント座標 */
  const bodyCenter = async (page: Page) => {
    const box = await page.locator('[data-mascot-hit]').boundingBox();
    expect(box).not.toBeNull();
    const b = box as NonNullable<typeof box>;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };

  /** マウスで体をつまみ、(dx, dy) だけ動かして離す（dy が負なら上へ） */
  const dragBy = async (page: Page, dx: number, dy: number) => {
    const from = await bodyCenter(page);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + dx, from.y + dy, { steps: 8 });
    // 止めてから離す（離す直前 100ms の動きが速いと、置かずに投げになる）
    await page.clock.runFor(200);
    await page.mouse.up();
  };

  /** 位置を決める画面の大きさ（スクロールバーの溝を除いた幅。Mascot・PageTop と同じ基準） */
  const layoutViewport = (page: Page) =>
    page.evaluate(() => ({ w: document.documentElement.offsetWidth, h: window.innerHeight }));

  test('体をドラッグして離した位置が家になる', async ({ page }) => {
    const m = mascot(page);
    const before = await containerBox(page);

    await dragBy(page, 150, -120);

    await expect(m).toHaveAttribute('data-trip', 'home');
    const after = await containerBox(page);
    expect(Math.abs(after.x - (before.x + 150))).toBeLessThanOrEqual(1);
    expect(Math.abs(after.y - (before.y - 120))).toBeLessThanOrEqual(1);
  });

  test('体をクリックすると（動かさずに離すと）にっこりし、家は変わらない', async ({ page }) => {
    const m = mascot(page);
    const before = await containerBox(page);

    await page.locator('[data-mascot-hit]').click();

    await expect(m).toHaveAttribute('data-face', 'smile');
    const after = await containerBox(page);
    expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.y + after.height - (before.y + before.height))).toBeLessThanOrEqual(1);
  });

  test('再読み込みしても、置いた家に表示される', async ({ page }) => {
    await dragBy(page, 120, -100);
    await expect(mascot(page)).toHaveAttribute('data-trip', 'home');
    const placed = await containerBox(page);

    await page.reload();
    await waitForMascot(page);

    const reloaded = await containerBox(page);
    expect(Math.abs(reloaded.x - placed.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(reloaded.y - placed.y)).toBeLessThanOrEqual(1);
  });

  test('PageTop の位置で離すと、重ならない位置へ押し出される', async ({ page }) => {
    const before = await containerBox(page);
    const { w, h } = await layoutViewport(page);
    // キャンバスの右端を画面の右から 20px、下端は今のまま（下から 20px）にする。PageTop（右・下から 12〜76px）と重なる
    await dragBy(page, w - 20 - before.width - before.x, 0);
    await expect(mascot(page)).toHaveAttribute('data-trip', 'home');

    const box = await containerBox(page);
    const zone = { left: w - 76, right: w - 12, top: h - 76, bottom: h - 12 };
    const overlaps =
      box.x + box.width > zone.left &&
      box.x < zone.right &&
      box.y + box.height > zone.top &&
      box.y < zone.bottom;
    expect(overlaps).toBe(false);
    // 画面の内側に残る
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(w + 1);
  });

  test('ヘッダーの裏で離すと、ヘッダーの下端に置かれる', async ({ page }) => {
    const before = await containerBox(page);
    // キャンバスの上端を画面の上端より上へ出す（ヘッダーの裏）
    await dragBy(page, 0, -before.y - 40);
    await expect(mascot(page)).toHaveAttribute('data-trip', 'home');

    const header = await page.locator('[data-global-header]').boundingBox();
    expect(header).not.toBeNull();
    const { y: headerTop, height: headerHeight } = header as NonNullable<typeof header>;
    const headerBottom = headerTop + headerHeight;
    const box = await containerBox(page);
    // ヘッダーの下端にぴったり置く（ずっと下に落とさない）
    expect(box.y).toBeGreaterThanOrEqual(headerBottom - 1);
    expect(box.y).toBeLessThanOrEqual(headerBottom + 1);
  });

  test('家を右寄りに置くと、時間がたつと右の端から覗く', async ({ page }) => {
    const before = await containerBox(page);
    const { w } = await layoutViewport(page);
    // 右の端から 120px（PageTop より左）。下端は今のまま
    await dragBy(page, w - 120 - before.width - before.x, 0);
    await expect(mascot(page)).toHaveAttribute('data-trip', 'home');

    await advanceUntil(page, 'data-trip', 'peeking');
    const peek = await containerBox(page);
    // 入れ物の左端は画面の内側、右端は外
    expect(peek.x).toBeLessThan(w);
    expect(peek.x + peek.width).toBeGreaterThan(w);
  });

  /**
   * マウスで体をつまみ、(dx, dy) だけ速く払って、止めずに離す。
   * 時計を止めてから払う（押す・動かす・離すが同じ時刻になり、速さは距離 ÷ 下限の 16ms で決まる）。
   * 時計が実時間で進むままだと、遅い CI で動かしてから離すまでに 100ms 以上かかり、投げにならないことがある
   */
  const flingBy = async (page: Page, dx: number, dy: number) => {
    const from = await bodyCenter(page);
    await page.mouse.move(from.x, from.y);
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(now + 100);
    await page.mouse.down();
    await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 });
    await page.mouse.up();
  };

  test('速く払うと滑って（thrown）、画面の内側で止まって家になる', async ({ page }) => {
    await startRecording(page);

    await flingBy(page, 400, -200);

    // 端に強くぶつかると目を回してから（dizzy）home になる
    await advanceUntil(page, 'data-trip', 'home');
    const keys = (await recorded(page)).map((entry) => entry.key);
    expect(keys).toContain('data-trip:thrown');
    expect(keys.indexOf('data-trip:thrown')).toBeLessThan(keys.lastIndexOf('data-trip:home'));

    const box = await containerBox(page);
    const { w, h } = await layoutViewport(page);
    expect(box.x).toBeGreaterThanOrEqual(-1);
    expect(box.x + box.width).toBeLessThanOrEqual(w + 1);
    expect(box.y).toBeGreaterThanOrEqual(-1);
    expect(box.y + box.height).toBeLessThanOrEqual(h + 1);
  });

  test('動きを減らす設定では、速く払っても滑らずに離した位置が家になる', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await waitForMascot(page);
    const before = await containerBox(page);
    await startRecording(page);

    await flingBy(page, 150, -120);

    await expect(mascot(page)).toHaveAttribute('data-trip', 'home');
    const keys = (await recorded(page)).map((entry) => entry.key);
    expect(keys).not.toContain('data-trip:thrown');
    expect(keys).not.toContain('data-trip:dizzy');
    const after = await containerBox(page);
    expect(Math.abs(after.x - (before.x + 150))).toBeLessThanOrEqual(1);
    expect(Math.abs(after.y - (before.y - 120))).toBeLessThanOrEqual(1);
  });

  test('ドラッグしても文字が選択されない', async ({ page }) => {
    // 体から本文の上を通ってドラッグする
    await dragBy(page, 300, -300);

    const selected = await page.evaluate(() => window.getSelection()?.toString() ?? '');
    expect(selected).toBe('');
  });

  test('タッチでドラッグして離した位置が家になる', async ({ page, browserName, isMobile }) => {
    // Playwright の touchscreen はタップしか持たないため、CDP でタッチを送る（Chromium だけ）
    test.skip(browserName !== 'chromium' || !isMobile, 'CDP のタッチは Chromium のモバイルだけ');
    const m = mascot(page);
    const before = await containerBox(page);
    const from = await bodyCenter(page);
    const client = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
      });

    await touch('touchStart', from.x, from.y);
    for (let i = 1; i <= 8; i += 1) {
      await touch('touchMove', from.x + (100 * i) / 8, from.y - (80 * i) / 8);
    }
    // 止めてから離す（速いまま離すと投げになる）
    await page.clock.runFor(200);
    await touch('touchEnd', from.x + 100, from.y - 80);

    await expect(m).toHaveAttribute('data-trip', 'home');
    const after = await containerBox(page);
    expect(Math.abs(after.x - (before.x + 100))).toBeLessThanOrEqual(1);
    expect(Math.abs(after.y - (before.y - 80))).toBeLessThanOrEqual(1);
    // 体の上から始めたスワイプでページはスクロールしない
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
});

// チャット。/api/chat は page.route で差し替え、本物の Claude API は呼ばない（e2e のサーバーは ANTHROPIC_API_KEY が空）
test.describe('チャット', () => {
  const dialog = (page: Page) => page.getByRole('dialog', { name: 'マスコットとおしゃべり' });
  const chatInput = (page: Page) => page.getByRole('textbox', { name: 'マスコットに話しかける' });

  /** /api/chat に status と body で答え、届いたリクエストのボディを記録する（末尾の / の有無によらず差し替える） */
  const mockChat = async (page: Page, status: number, body: unknown) => {
    const requests: unknown[] = [];
    await page.route(/\/api\/chat\/?$/, async (route) => {
      requests.push(route.request().postDataJSON());
      await route.fulfill({ status, json: body });
    });
    return requests;
  };

  test.beforeEach(async ({ page, browserName }) => {
    await page.clock.install();
    await page.goto('/');
    await waitForMascot(page);
    await skipUnlessWebGL(page, browserName);
  });

  test('家で体をクリックするとチャット欄が開き、送った言葉に返事が出る', async ({ page }) => {
    const requests = await mockChat(page, 200, {
      reply: 'ブログは上のメニューの「投稿」から読めるよ！',
    });
    const m = mascot(page);
    await expect(m).toHaveAttribute('data-trip', 'home');

    await page.locator('[data-mascot-hit]').click();

    await expect(dialog(page)).toBeVisible();
    await expect(chatInput(page)).toBeFocused();
    await expect(m).toHaveAttribute('data-trip', 'talk');

    await chatInput(page).fill('ブログはどこ？');
    await page.getByRole('button', { name: '送る' }).click();

    await expect(
      dialog(page).getByRole('listitem').filter({ hasText: '「投稿」から読めるよ' })
    ).toBeVisible();
    expect(requests).toEqual([{ messages: [{ role: 'user', content: 'ブログはどこ？' }] }]);
    await expect(m).toHaveAttribute('data-face', 'smile');
    // 欄はマスコットより上にある
    const panel = await dialog(page).boundingBox();
    expect(panel).not.toBeNull();
    const p = panel as NonNullable<typeof panel>;
    const body = await containerBox(page);
    expect(p.y + p.height).toBeLessThanOrEqual(body.y);
  });

  test('Enter で送り、話しているあいだは出かけず、Escape で閉じると家に戻る', async ({ page }) => {
    await mockChat(page, 200, { reply: 'やあ、元気だよ！' });
    const m = mascot(page);
    await expect(m).toHaveAttribute('data-trip', 'home');
    await page.locator('[data-mascot-hit]').click();
    await expect(dialog(page)).toBeVisible();

    await chatInput(page).fill('やあ');
    await chatInput(page).press('Enter');
    await expect(
      dialog(page).getByRole('listitem').filter({ hasText: 'やあ、元気だよ！' })
    ).toBeVisible();

    // 出かけるまでの 10 秒を過ぎても話したまま
    await page.clock.runFor(15_000);
    await expect(m).toHaveAttribute('data-trip', 'talk');

    await chatInput(page).press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(m).toHaveAttribute('data-trip', 'home');
  });

  test('キーボードでは「マスコットと話す」ボタンから開き、閉じるとボタンへフォーカスが戻る', async ({
    page,
  }) => {
    await mockChat(page, 200, { reply: 'やあ、元気だよ！' });
    const button = page.getByRole('button', { name: 'マスコットと話す' });

    await button.focus();
    await expect(button).toBeVisible();
    await page.keyboard.press('Enter');

    await expect(dialog(page)).toBeVisible();
    await expect(chatInput(page)).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(button).toBeFocused();
  });

  test('使いすぎ（429）のときは、少し待ってほしいと知らせて、送った言葉を入力欄に戻す', async ({
    page,
  }) => {
    await mockChat(page, 429, { error: 'Too many requests' });
    await expect(mascot(page)).toHaveAttribute('data-trip', 'home');
    await page.locator('[data-mascot-hit]').click();

    await chatInput(page).fill('こんにちは');
    await chatInput(page).press('Enter');

    await expect(dialog(page).getByRole('status')).toContainText(
      'ちょっと待ってから、また話しかけて'
    );
    await expect(chatInput(page)).toHaveValue('こんにちは');
  });
});
