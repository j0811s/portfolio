import { expect, type Page, test } from '@playwright/test';

const room = (page: Page) => page.getByRole('region', { name: 'ナビの部屋' });
const overlay = (page: Page) => page.locator('[data-post-open]');
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

const lookAtComputer = async (page: Page) => {
  await expect(room(page)).toHaveAttribute('data-navi', /^(ready|unsupported)$/);
  await page.getByRole('button', { name: 'パソコンをのぞく' }).click();
  const link = page.getByRole('dialog', { name: 'パソコン：最新の投稿' }).getByRole('link').first();
  await expect(link).toBeVisible();
  return {
    link,
    href: (await link.getAttribute('href')) ?? '',
    title: (await link.textContent()) ?? '',
  };
};

const fallAsleep = async (page: Page) => {
  await expect(room(page)).toHaveAttribute('data-navi', /^(ready|unsupported)$/);
  await page.getByRole('button', { name: 'ベッドで眠る' }).click();
  const link = page.getByRole('dialog', { name: '夢：過去の投稿' }).getByRole('link');
  await expect(link).toBeVisible();
  return {
    link,
    href: (await link.getAttribute('href')) ?? '',
    title: (await link.textContent()) ?? '',
  };
};

const recordPhases = async (page: Page) => {
  await page.evaluate(() => {
    const phases: string[] = [];
    Object.assign(window, { postOpenPhases: phases });
    new MutationObserver(() => {
      const el = document.querySelector<HTMLElement>('[data-post-open]');
      const phase = el?.dataset.postOpen ?? 'none';
      if (phase !== (phases.at(-1) ?? 'none')) phases.push(phase);
    }).observe(document.body, {
      childList: true,
      subtree: true,
      attributeFilter: ['data-post-open'],
    });
  });
  return () =>
    page.evaluate(() => (window as unknown as { postOpenPhases: string[] }).postOpenPhases);
};

const expectPost = async (page: Page, { href, title }: { href: string; title: string }) => {
  await expect(page).toHaveURL(href, { timeout: 15_000 });
  await expect(overlay(page)).toHaveCount(0, { timeout: 15_000 });
  await expect(heading(page)).toHaveText(title);
};

const holdPosts = async (page: Page) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => /^\/blog\/[^/]+\/$/.test(url.pathname) && url.searchParams.has('_rsc'),
    async (route) => {
      await held;
      await route.continue();
    }
  );
  return () => release();
};

const collectWarnings = (page: Page) => {
  const warnings: string[] = [];
  page.on('console', (message) => {
    if (message.text().includes('投稿を開く動き')) warnings.push(message.text());
  });
  return warnings;
};

test.describe('パソコンから投稿を開く動き', () => {
  test('画面に入り、名前を打ち込み、ドットの記事が本来の記事に変わる', async ({ page }) => {
    const warnings = collectWarnings(page);
    await page.goto('/room/');
    const post = await lookAtComputer(page);
    const phases = await recordPhases(page);
    await post.link.click();
    await expectPost(page, post);
    expect(await phases()).toEqual(['zooming', 'typing', 'waiting', 'sharpening', 'none']);
    expect(warnings).toEqual([]);
  });

  test('記事が届くまで覆ったまま待つ', async ({ page }) => {
    const release = await holdPosts(page);
    await page.goto('/room/');
    const post = await lookAtComputer(page);
    const phases = await recordPhases(page);
    await post.link.click();
    await expect(overlay(page)).toHaveAttribute('data-post-open', 'waiting');
    release();
    await expectPost(page, post);
    expect(await phases()).toContain('sharpening');
  });

  test('クリックで飛ばすと、ドットを見せずに記事が出る', async ({ page }) => {
    const release = await holdPosts(page);
    await page.goto('/room/');
    const post = await lookAtComputer(page);
    const phases = await recordPhases(page);
    await post.link.click();
    await expect(overlay(page)).toHaveCount(1);
    await page.mouse.click(200, 300);
    release();
    await expectPost(page, post);
    expect(await phases()).not.toContain('sharpening');
  });

  for (const key of ['Escape', 'Enter', 'Space']) {
    test(`${key} で飛ばせる`, async ({ page }) => {
      const release = await holdPosts(page);
      await page.goto('/room/');
      const post = await lookAtComputer(page);
      const phases = await recordPhases(page);
      await post.link.click();
      await expect(overlay(page)).toHaveCount(1);
      await page.keyboard.press(key);
      release();
      await expectPost(page, post);
      expect(await phases()).not.toContain('sharpening');
    });
  }

  test('画像を読み込めなくても、ドットの記事を見せて記事が出る', async ({ page }) => {
    const warnings = collectWarnings(page);
    await page.route('**/_next/image/**', (route) => route.abort());
    await page.goto('/room/');
    const post = await lookAtComputer(page);
    const phases = await recordPhases(page);
    await post.link.click();
    await expectPost(page, post);
    expect(await phases()).toContain('sharpening');
    expect(warnings).toEqual([]);
  });

  test('記事が届かなければ動きを終え、部屋をまた操作できる', async ({ page }) => {
    const warnings = collectWarnings(page);
    const release = await holdPosts(page);
    await page.goto('/room/');
    const post = await lookAtComputer(page);
    await post.link.click();
    await expect(overlay(page)).toHaveCount(1);
    await expect(overlay(page)).toHaveCount(0, { timeout: 15_000 });
    expect(warnings).toHaveLength(1);
    await page.getByRole('button', { name: '閉じる' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    release();
    await expectPost(page, post);
  });

  test('画面の大きさが変わったら動きを終え、記事が出る', async ({ page }) => {
    const release = await holdPosts(page);
    await page.goto('/room/');
    const post = await lookAtComputer(page);
    const phases = await recordPhases(page);
    await post.link.click();
    await expect(overlay(page)).toHaveCount(1);
    await page.setViewportSize({ width: 700, height: 700 });
    await expect(overlay(page)).toHaveCount(0);
    release();
    await expectPost(page, post);
    expect(await phases()).not.toContain('sharpening');
  });

  test('動きの途中で「戻る」と、すぐに部屋を操作できる', async ({ page }) => {
    await page.goto('/room/');
    const post = await lookAtComputer(page);
    await page.evaluate(() => {
      const observer = new MutationObserver(() => {
        if (!document.querySelector('[data-post-open="sharpening"]')) return;
        observer.disconnect();
        window.history.back();
      });
      observer.observe(document.body, { subtree: true, attributeFilter: ['data-post-open'] });
    });
    await post.link.click();
    await expect(page).toHaveURL('/room/');
    await expect(overlay(page)).toHaveCount(0);
    await lookAtComputer(page);
  });

  test('ログインの期限が切れていたら、覆わずにログイン画面を見せる', async ({ page }) => {
    await page.goto('/room/');
    await expect(room(page)).toHaveAttribute('data-navi', /^(ready|unsupported)$/);
    await page.context().clearCookies();
    const post = await lookAtComputer(page);
    await post.link.click();
    await expect(page).toHaveURL(/\/auth/, { timeout: 15_000 });
    await expect(overlay(page)).toHaveCount(0);
  });

  test('「戻る」で部屋に戻り、もう一度開ける', async ({ page }) => {
    await page.goto('/room/');
    const post = await lookAtComputer(page);
    await post.link.click();
    await expectPost(page, post);

    await page.goBack();
    const again = await lookAtComputer(page);
    const phases = await recordPhases(page);
    await again.link.click();
    await expectPost(page, again);
    expect(await phases()).toContain('sharpening');
  });

  test.describe('動きを減らす設定', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } });

    test('重ね絵を出さずに移る', async ({ page }) => {
      await page.goto('/room/');
      const post = await lookAtComputer(page);
      const phases = await recordPhases(page);
      await post.link.click();
      await expectPost(page, post);
      expect(await phases()).toEqual([]);
    });
  });
});

test.describe('夢から投稿を開く動き', () => {
  test('雲が画面を覆い、晴れると記事が出る', async ({ page }) => {
    const warnings = collectWarnings(page);
    await page.goto('/room/');
    const post = await fallAsleep(page);
    const phases = await recordPhases(page);
    await post.link.click();
    await expectPost(page, post);
    expect(await phases()).toEqual(['covering', 'waiting', 'clearing', 'none']);
    expect(warnings).toEqual([]);
  });

  test('記事が届くまで雲で覆ったまま待つ', async ({ page }) => {
    const release = await holdPosts(page);
    await page.goto('/room/');
    const post = await fallAsleep(page);
    const phases = await recordPhases(page);
    await post.link.click();
    await expect(overlay(page)).toHaveAttribute('data-post-open', 'waiting');
    release();
    await expectPost(page, post);
    expect(await phases()).toContain('clearing');
  });

  test('クリックで飛ばすと、雲が晴れるのを見せずに記事が出る', async ({ page }) => {
    const release = await holdPosts(page);
    await page.goto('/room/');
    const post = await fallAsleep(page);
    const phases = await recordPhases(page);
    await post.link.click();
    await expect(overlay(page)).toHaveCount(1);
    await page.mouse.click(200, 300);
    release();
    await expectPost(page, post);
    expect(await phases()).not.toContain('clearing');
  });

  test.describe('動きを減らす設定', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } });

    test('重ね絵を出さずに移る', async ({ page }) => {
      await page.goto('/room/');
      const post = await fallAsleep(page);
      const phases = await recordPhases(page);
      await post.link.click();
      await expectPost(page, post);
      expect(await phases()).toEqual([]);
    });
  });
});
