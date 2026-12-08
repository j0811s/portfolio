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

test.describe('基本', () => {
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
});

// 出かける流れ。page.clock で時間を進める（実時間では 25 秒以上かかるため）。
// 時計は install のあとも実時間で進み続けるので、「何ミリ秒後」ではなく、data-* が目的の値になるまで少しずつ進めて確かめる
test.describe('出かける流れ', () => {
  const STEP_MS = 100;

  test.beforeEach(async ({ page }) => {
    await page.clock.install();
    await page.goto('/');
    await waitForMascot(page);
    const state = await mascot(page).getAttribute('data-state');
    test.skip(state === 'unsupported', 'WebGL が使えないブラウザ');
  });

  /** 時計を進めながら、ルート要素の属性が値になるのを待つ */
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

  const recorded = (page: Page) =>
    page.evaluate(
      () => (window as unknown as { __mascotLog: { key: string; t: number }[] }).__mascotLog
    );

  /** スクロールバーの溝を除いた画面の幅（RobotRenderer・PageTop と同じ） */
  const viewportWidth = (page: Page) => page.evaluate(() => document.documentElement.offsetWidth);

  const containerBox = async (page: Page) => {
    const box = await mascot(page).boundingBox();
    expect(box).not.toBeNull();
    return box as NonNullable<typeof box>;
  };

  test('操作が止まると出かけて右の端から覗き、右下で休んで寝転ぶ', async ({ page }) => {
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

    // 右の端から覗く: 入れ物の左端は画面の内側、右端は外。キャンバスの 5/8 が見え、下端は画面の下から 100px
    await advanceUntil(page, 'data-trip', 'peeking');
    const width = await viewportWidth(page);
    const peek = await containerBox(page);
    const viewportHeight = page.viewportSize()?.height ?? 0;
    expect(peek.x).toBeGreaterThan(0);
    expect(peek.x).toBeLessThan(width);
    expect(peek.x + peek.width).toBeGreaterThan(width);
    // 80px なら 50px、60px なら 38px（1 ドットに丸める。デバイスピクセルの丸めで ±3px）
    const revealed = width - peek.x;
    expect(Math.abs(revealed - Math.round((peek.width * 5) / 8 / 2) * 2)).toBeLessThanOrEqual(3);
    expect(Math.abs(viewportHeight - (peek.y + peek.height) - 100)).toBeLessThanOrEqual(1);

    // 右下で休む: キャンバスの右端が画面の右から 92px 以上離れる（PageTop に重ならない）
    await advanceUntil(page, 'data-trip', 'rest');
    const rest = await containerBox(page);
    expect(rest.x + rest.width).toBeLessThanOrEqual(width - 92 + 1);
    expect(Math.abs(viewportHeight - (rest.y + rest.height) - 20)).toBeLessThanOrEqual(1);

    // 最後の操作から 25 秒たつまでは寝転ばず、右下で休んでから寝転んで眠る
    await advanceUntil(page, 'data-pose', 'lie');
    await expect(m).toHaveAttribute('data-trip', 'rest');
    await expect(m).toHaveAttribute('data-face', 'sleep');
    const log = await recorded(page);
    const keys = log.map((entry) => entry.key);
    const lieAt = log.find((entry) => entry.key === 'data-pose:lie')?.t ?? Number.NaN;
    expect(lieAt - lastInputAt).toBeGreaterThanOrEqual(24_800);
    expect(keys.indexOf('data-trip:rest')).toBeGreaterThanOrEqual(0);
    expect(keys.indexOf('data-trip:rest')).toBeLessThan(keys.indexOf('data-pose:lie'));
  });

  test('覗いているところへポインターを近づけると、びっくりして帰る', async ({ page }) => {
    const m = mascot(page);
    await advanceUntil(page, 'data-trip', 'peeking');

    // 入れ物の中心から 100px 左（180px より近い）へポインターを動かす
    await startRecording(page);
    const box = await containerBox(page);
    await page.mouse.move(Math.max(box.x + box.width / 2 - 100, 1), box.y + box.height / 2);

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

    // 左下（left 20px, bottom 20px）に戻る
    const box = await containerBox(page);
    const viewportHeight = page.viewportSize()?.height ?? 0;
    expect(Math.abs(box.x - 20)).toBeLessThanOrEqual(1);
    expect(Math.abs(viewportHeight - (box.y + box.height) - 20)).toBeLessThanOrEqual(1);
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
