import { test, expect, type Locator, type Page } from '@playwright/test';

// ターミナルの出力は wterm の DOM（.wterm 内の .term-row）に依存して検証する。
// wterm のメジャー更新で壊れた場合は、まずこのクラス名と入力欄の aria-label を確認する。

const NOT_FOUND_PATH = '/this-page-does-not-exist/';
const PROMPT_MARK = '❯';

async function openTerminal(page: Page) {
  const response = await page.goto(NOT_FOUND_PATH);
  expect(response?.status()).toBe(404);

  const terminal = page.locator('.wterm');
  // グリーティングが描画されれば BashShell の attach まで完了している
  await expect(terminal).toContainText('Available commands:');
  const input = page.getByRole('textbox', { name: 'Terminal' });
  return { terminal, input };
}

async function runCommand(input: Locator, command: string) {
  await input.focus();
  await input.pressSequentially(command);
  await input.press('Enter');
}

/** コマンドの出力が終わり、次のプロンプトが表示されるまで待つ */
async function waitForNextPrompt(terminal: Locator) {
  await expect(terminal.locator('.term-row').filter({ hasText: PROMPT_MARK })).toHaveCount(2);
}

/** main の中のターミナルの枠（TerminalFrame。CSS Modules のクラス名に window を含む） */
function terminalFrame(page: Page) {
  return page.getByRole('main').locator('[class*="window"]').first();
}

const HEADING_NAME = 'ページが見つかりませんでした';
const TOP_LINK_NAME = 'トップページへ戻る';

test('存在しないページで 404 のターミナルが表示される', async ({ page }) => {
  const { terminal } = await openTerminal(page);

  await expect(page.getByRole('heading', { name: HEADING_NAME })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('HTTP/2 404 Not Found');
  // 404 であることは上の行（サーバー描画）が伝えるため、端末は使い方だけを出す
  await expect(terminal).not.toContainText('HTTP 404');
});

test('見出しとトップページへのリンクがターミナルの中にある', async ({ page }) => {
  const { terminal } = await openTerminal(page);
  const frame = terminalFrame(page);

  const heading = frame.getByRole('heading', { level: 1, name: HEADING_NAME });
  await expect(heading).toBeVisible();
  await expect(heading).toContainText('404');
  await expect(frame.getByRole('link', { name: TOP_LINK_NAME })).toHaveAttribute('href', '/');
  // 端末（wterm）も同じ枠の中にある
  await expect(frame.locator('.wterm')).toHaveCount(1);
  await expect(terminal).toBeVisible();
});

test('ターミナルが main の幅いっぱいに広がる', async ({ page }) => {
  await openTerminal(page);

  const { mainWidth, frameWidth } = await page.evaluate(() => {
    const main = document.querySelector('main');
    const frame = main?.querySelector('[class*="window"]');
    if (!main || !frame) return { mainWidth: 0, frameWidth: -1 };
    const style = getComputedStyle(main);
    return {
      mainWidth: main.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      frameWidth: frame.getBoundingClientRect().width,
    };
  });
  expect(Math.abs(frameWidth - mainWidth)).toBeLessThanOrEqual(1);
});

test('端末から Esc → Shift+Tab でトップページへのリンクに戻れる', async ({ page, browserName }) => {
  // WebKit は既定の Tab / Shift+Tab でリンクに移らず（Alt を付けると wterm がシェルへの入力として扱う）、
  // この経路を再現できないため Chromium だけで確かめる
  test.skip(browserName === 'webkit', 'WebKit は既定の Tab 移動にリンクを含めない');
  const { input } = await openTerminal(page);
  const link = terminalFrame(page).getByRole('link', { name: TOP_LINK_NAME });

  // wterm は読み込み時に入力欄へフォーカスする。Tab は補完としてシェルに送られるため、Esc の後に Tab で抜ける
  await expect(input).toBeFocused();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+Tab');
  await expect(link).toBeFocused();

  await page.keyboard.press('Enter');
  await page.waitForURL('/');
});

test.describe('JavaScript が無いとき', () => {
  test.use({ javaScriptEnabled: false });

  test('端末が無くても見出しとトップページへのリンクが表示される', async ({ page }) => {
    const response = await page.goto(NOT_FOUND_PATH);
    expect(response?.status()).toBe(404);

    const frame = terminalFrame(page);
    await expect(frame.getByRole('heading', { level: 1, name: HEADING_NAME })).toBeVisible();
    await expect(frame.getByRole('link', { name: TOP_LINK_NAME })).toBeVisible();
    await expect(page.locator('.wterm')).toHaveCount(0);
  });

  test('トップページへのリンクに Tab でたどり着ける', async ({ page, browserName }) => {
    await page.goto(NOT_FOUND_PATH);
    const link = terminalFrame(page).getByRole('link', { name: TOP_LINK_NAME });

    // WebKit は既定の Tab でリンクに移らないため Alt+Tab を使う（端末が無いので wterm に横取りされない）
    const tabKey = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    let reached = false;
    for (let i = 0; i < 30 && !reached; i++) {
      await page.keyboard.press(tabKey);
      reached = await link.evaluate((el) => el === document.activeElement);
    }
    expect(reached).toBe(true);
  });
});

test('ターミナルが画面幅からはみ出さない', async ({ page }) => {
  await openTerminal(page);

  // innerWidth はモバイルで横にはみ出すと縮小表示に合わせて広がるため、layout viewport の幅（clientWidth）と比べる
  const { viewportWidth, documentWidth, windowRight } = await page.evaluate(() => {
    const terminalWindow = document.querySelector('.wterm')?.closest('[class*="window"]');
    return {
      viewportWidth: document.documentElement.clientWidth,
      documentWidth: document.documentElement.scrollWidth,
      windowRight: terminalWindow?.getBoundingClientRect().right ?? Number.POSITIVE_INFINITY,
    };
  });
  expect(windowRight).toBeLessThanOrEqual(viewportWidth);
  expect(documentWidth).toBeLessThanOrEqual(viewportWidth);
});

test('ls でファイル一覧が表示される', async ({ page }) => {
  const { terminal, input } = await openTerminal(page);

  await runCommand(input, 'ls');
  await waitForNextPrompt(terminal);

  // スクリプト名は最初のコマンドの一覧にも出るため、ls でしか出ない README.md で判定する
  await expect(terminal).toContainText('README.md');
});

test('cat README.md でファイルの中身が表示される', async ({ page }) => {
  const { terminal, input } = await openTerminal(page);

  await runCommand(input, 'cat README.md');

  await expect(terminal).toContainText('Welcome! This page does not exist.');
  await expect(terminal).toContainText('Available scripts:');
});

test('bash blog.sh で「/blog/」に遷移する', async ({ page }) => {
  const { terminal, input } = await openTerminal(page);

  await runCommand(input, 'bash blog.sh');

  await expect(terminal).toContainText('[OK] Redirecting To /blog/');
  // 出力が終わってから、遷移用のマーカーが画面に出ていないことを確認する（遷移は 1 秒後）
  await waitForNextPrompt(terminal);
  await expect(terminal).not.toContainText('WTERM_NAV:');
  await page.waitForURL('/blog/');
  await expect(page.getByRole('heading', { name: '投稿' })).toBeVisible();
});

// URL で意味を持つ + と # も、検索語のまま届く（以前は C++ が「C  」、c# が「c」になっていた）
for (const word of ['next js', 'C++', 'c#', '日本語']) {
  test(`bash search.sh ${word} でブログの検索結果（/blog/?q=）に遷移する`, async ({ page }) => {
    const { terminal, input } = await openTerminal(page);

    await runCommand(input, `bash search.sh ${word}`);

    await expect(terminal).toContainText(`[OK] Searching Blog For: ${word}`);
    await page.waitForURL((url) => url.pathname === '/blog/' && url.searchParams.get('q') === word);
  });
}

test('bash search.sh を語なしで実行すると使い方を出し、遷移しない', async ({ page }) => {
  const { terminal, input } = await openTerminal(page);

  await runCommand(input, 'bash search.sh');

  await expect(terminal).toContainText('usage: bash search.sh <word>');
  await waitForNextPrompt(terminal);
  expect(new URL(page.url()).pathname).toBe(NOT_FOUND_PATH);
});

test('bash resume.sh で「/resume/」に遷移する', async ({ page }) => {
  const { terminal, input } = await openTerminal(page);

  await runCommand(input, 'bash resume.sh');

  await expect(terminal).toContainText('[OK] Redirecting To /resume/');
  await page.waitForURL('/resume/');
});

test('bash back.sh で前のページに戻る', async ({ page }) => {
  await page.goto('/');
  const { terminal, input } = await openTerminal(page);

  await runCommand(input, 'bash back.sh');

  await expect(terminal).toContainText('[OK] Going Back');
  await page.waitForURL('/');
});
