import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { type AddressInfo, createServer } from 'node:net';
import path from 'node:path';
import { type BrowserContext, chromium, expect, test as base } from '@playwright/test';
import lighthouse, { type Result } from 'lighthouse';

const STORAGE_STATE = 'playwright/.auth/storageState.json';

/** 分類ごとの合格ライン（100 点満点）。1 つでも下回ると npm run lighthouse が失敗する */
const PASS_SCORES = {
  performance: 90,
  accessibility: 100,
  'best-practices': 100,
  seo: 100,
};
type Category = keyof typeof PASS_SCORES;
const CATEGORIES = Object.keys(PASS_SCORES) as Category[];

interface Target {
  /** レポートのファイル名 */
  name: string;
  path: string | ((baseURL: string) => Promise<string>);
  loggedIn: boolean;
  /** このページだけの合格ライン。減点の理由を audit で説明できるものだけを書く */
  passScores?: Partial<Record<Category, number>>;
}

const TARGETS: Target[] = [
  {
    name: 'top',
    path: '/',
    loggedIn: true,
    // color-contrast（見出しに添えた飾りの番号）と、image-aspect-ratio（スキルのアイコン）
    passScores: { accessibility: 96, 'best-practices': 96 },
  },
  {
    name: 'blog',
    path: '/blog/',
    loggedIn: true,
    // Performance は、最初のサムネイルの遅延読み込み（LCP）と、読み込み中の表示から一覧に替わるときのずれ（CLS）。
    // リクエストのたびに microCMS の応答を待つため、ほかのページより揺れる（70〜75 点）。
    // Accessibility は、color-contrast（パンくずリスト）と heading-order
    passScores: { performance: 65, accessibility: 95 },
  },
  {
    name: 'post',
    path: findFirstPostPath,
    loggedIn: true,
    // 最新の記事が入れ替わっても落ちないよう、公開中の全記事を測った最低点（順に 79・92・61）から決める。
    // Performance は、アイキャッチのある記事だけ、その遅延読み込みが LCP になって下がる（揺れの分も下げておく）。
    // Accessibility は color-contrast（パンくずリスト）と target-size（目次）、SEO は noindex と link-text（本文のリンク）
    passScores: { performance: 75, accessibility: 92, seo: 61 },
  },
  // ここから下の SEO は、noindex（is-crawlable）の分だけ下がる
  { name: 'contact', path: '/contact/', loggedIn: true, passScores: { seo: 66 } },
  {
    name: 'room',
    path: '/room/',
    loggedIn: true,
    // Performance は、部屋をブラウザだけで描くために JavaScript の実行を待つ LCP
    passScores: { performance: 80, seo: 66 },
  },
  { name: 'auth', path: '/auth/', loggedIn: false, passScores: { seo: 66 } },
];

// 計測するブラウザのキャッシュを温めないよう、別のブラウザで調べて閉じる
async function findFirstPostPath(baseURL: string) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ baseURL, storageState: STORAGE_STATE });
    await page.goto('/blog/');
    const href = await page.locator('a:has(article)').first().getAttribute('href');
    if (!href) throw new Error('/blog/ に記事へのリンクがありません');
    return href;
  } finally {
    await browser.close();
  }
}

function findFreePort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

const test = base.extend<{ chrome: { context: BrowserContext; port: number } }>({
  // Lighthouse は既定のコンテキストにタブを開く。newContext に入れた Cookie は見えないため、
  // 既定のコンテキストを使える launchPersistentContext で起動する
  chrome: async ({ playwright }, use) => {
    const port = await findFreePort();
    const context = await playwright.chromium.launchPersistentContext('', {
      // 既定の headless shell は WebGL を CPU で描くため、three を使うページのスコアが本物の Chrome より下がる
      channel: 'chromium',
      args: [`--remote-debugging-port=${port}`],
      // Playwright の既定の引数。残すと、どのページも bf-cache を使えないとレポートに出る
      ignoreDefaultArgs: ['--disable-back-forward-cache'],
      // 書かないと Playwright の既定値と config の use が引き継がれる。画面の大きさは Lighthouse の
      // モバイルの模擬に任せ、Service Worker は利用者のブラウザと同じく登録させる
      viewport: null,
      serviceWorkers: 'allow',
    });
    await use({ context, port });
    await context.close();
  },
});

// macOS は GPU のシェーダーのコンパイル結果をプロファイルの外に保存する。まだ無い状態で測ると、その回だけ
// コンパイルを待って TBT が跳ねる（/ の Performance が 100 点から 71 点になる）ため、別のブラウザで 1 度開いておく
test.beforeAll(async ({ baseURL }) => {
  const browser = await chromium.launch({ channel: 'chromium' });
  try {
    const page = await browser.newPage({ baseURL, storageState: STORAGE_STATE });
    for (const { path: pathname, loggedIn } of TARGETS) {
      if (typeof pathname === 'string' && loggedIn) {
        await page.goto(pathname, { waitUntil: 'networkidle' });
      }
    }
  } finally {
    await browser.close();
  }
});

for (const target of TARGETS) {
  test(target.name, async ({ chrome, baseURL }) => {
    if (!baseURL) throw new Error('baseURL が設定されていません');
    const pathname = typeof target.path === 'string' ? target.path : await target.path(baseURL);

    if (target.loggedIn) {
      const { cookies } = JSON.parse(readFileSync(STORAGE_STATE, 'utf8'));
      await chrome.context.addCookies(cookies);
    }

    const result = await lighthouse(new URL(pathname, baseURL).href, {
      port: chrome.port,
      output: ['html', 'json'],
      onlyCategories: CATEGORIES,
    });
    if (!result) throw new Error('Lighthouse が結果を返しませんでした');
    const { lhr, report } = result;

    for (const warning of lhr.runWarnings) console.warn(`${pathname}: ${warning}`);
    expect(lhr.runtimeError).toBeUndefined();
    // ログインできていないと /auth/ へ転送され、ログイン画面のスコアが出てしまう
    expect(new URL(lhr.finalDisplayedUrl).pathname).toBe(pathname);
    for (const id of CATEGORIES) expect(lhr.categories[id].score, id).not.toBeNull();

    const { outputDir } = test.info().project;
    mkdirSync(outputDir, { recursive: true });
    const [html, json] = report;
    writeFileSync(path.join(outputDir, `${target.name}.html`), html);
    writeFileSync(path.join(outputDir, `${target.name}.json`), json);
  });
}

// 計測と分けておくと、合格ラインを下回るページがあっても残りを測り、全ページの表を 1 回で出せる
test('合格ライン', () => {
  const { outputDir } = test.info().project;
  const table: Record<string, Record<string, number | string>> = {};
  const failures: string[] = [];

  for (const { name, passScores } of TARGETS) {
    const file = path.join(outputDir, `${name}.json`);
    if (!existsSync(file)) {
      table[name] = {};
      failures.push(`${name} を計測できませんでした`);
      continue;
    }
    const lhr: Result = JSON.parse(readFileSync(file, 'utf8'));
    const { pathname } = new URL(lhr.finalDisplayedUrl);
    const lines = { ...PASS_SCORES, ...passScores };
    table[pathname] = {};
    for (const id of CATEGORIES) {
      const { title, score } = lhr.categories[id];
      const points = Math.round((score ?? 0) * 100);
      const passed = points >= lines[id];
      table[pathname][title] = passed ? points : `✗ ${points} < ${lines[id]}`;
      if (!passed) {
        failures.push(`${pathname} の ${title} が ${points} 点（合格ライン ${lines[id]} 点）`);
      }
    }
  }

  console.table(table);
  console.log(`レポート: ${path.relative(process.cwd(), outputDir)}/`);
  expect(failures).toEqual([]);
});
