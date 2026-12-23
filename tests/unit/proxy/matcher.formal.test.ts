// @vitest-environment node
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import nextConfig from '@/next.config.js';
import { config } from '@/src/proxy';
import { listFiles, publicFilePattern, routePattern, startsWithDynamicSegment } from './appRoutes';
import {
  accepts,
  complement,
  examplesOutside,
  intersect,
  languageOf,
  type PathLanguage,
  union,
} from './pathLanguage';

// 性質: 認証を通らずに届くパスは、下の一覧に書いたものだけである（パスの長さに上限なし）。
// 使い方・失敗の読み方・対象外は .claude/skills/verify-auth-boundary/SKILL.md

/** 未ログインで届いてよいパス。directory はそのものと配下すべて */
const PUBLIC_PATHS = {
  files: [
    '/robots.txt',
    '/manifest.webmanifest',
    '/icon-192.png',
    '/icon-maskable-512.png',
    '/logo.png',
    '/sw.js',
    '/favicon.ico',
  ],
  directories: ['/api', '/auth', '/offline', '/_next/image'],
  contentsOnly: ['/_next/static'],
};

/** 未ログインで届いてよい `src/app` のファイル。ここに無いルートは、すべて認証が要るものとして調べる */
const PUBLIC_ROUTES = [
  '(logout)/auth/page.tsx',
  // 認証はハンドラーの中で確かめる（この検証の対象外）
  'api/[[...route]]/route.ts',
  'api/auth/[...nextauth]/route.ts',
  'favicon.ico',
  'manifest.ts',
  'offline/page.tsx',
  'robots.ts',
];

const PUBLIC_FILES = ['icon-192.png', 'icon-maskable-512.png', 'logo.png', 'sw.js'];

const ROOT = join(__dirname, '../../..');
const APP_FILES = listFiles(join(ROOT, 'src/app'));
const STATIC_FILES = listFiles(join(ROOT, 'public')).filter((file) => !file.endsWith('.DS_Store'));

const nextRequire = createRequire(import.meta.url);
const { getMiddlewareMatchers } = nextRequire('next/dist/build/analysis/get-page-static-info');
const { getMiddlewareRouteMatcher } = nextRequire(
  'next/dist/shared/lib/router/utils/middleware-route-matcher'
);

const { createValidFileMatcher } = nextRequire('next/dist/server/lib/find-page-file');

const compile = (source: unknown): { regexp: string }[] => {
  if (typeof source !== 'string') {
    throw new Error('matcher が 1 つの文字列ではありません。検証を新しい形に合わせてください');
  }
  return getMiddlewareMatchers(source, nextConfig);
};

/** HTTP のリクエスト行に現れるパス。空白・制御文字・`?`・`#` は含まない */
const REQUEST_PATHS = languageOf('^/[^\\s\\x00-\\x1f\\x7f?#]*$');

/** proxy が動かないパス。Next.js はデコードしたパスとも照合し、どちらかが一致すれば proxy を動かす */
const bypassOf = (source: unknown): PathLanguage =>
  compile(source)
    .map(({ regexp }) => complement(languageOf(regexp)))
    .reduce(intersect, REQUEST_PATHS);

const literal = (path: string) => path.replace(/[.]/g, '\\.');
const ALLOWED = intersect(
  REQUEST_PATHS,
  [
    ...PUBLIC_PATHS.files.map((path) => `^${literal(path)}$`),
    ...PUBLIC_PATHS.directories.map((path) => `^${literal(path)}(?:/.*)?$`),
    ...PUBLIC_PATHS.contentsOnly.map((path) => `^${literal(path)}/.*$`),
  ]
    .map(languageOf)
    .reduce(union)
);

/**
 * 公開するルートとファイルの URL。どれも最初の区切りが固定なので、Next.js は先頭が動的なルートより優先する。
 * 先頭が固定の非公開ルートからは引かない（`/api/[[...route]]` の下に置いた非公開ルートを隠してしまうため）
 */
const SERVED_BY_PUBLIC = [
  ...PUBLIC_ROUTES.map((file) => routePattern(file) ?? ''),
  ...PUBLIC_FILES.map(publicFilePattern),
]
  .map(languageOf)
  .reduce(union);

/** 認証が要るのに proxy を通らずに届くルートと、その URL の例 */
const exposedRoutes = (bypass: PathLanguage, appFiles: string[], staticFiles: string[] = []) => {
  const routes = [
    ...appFiles
      .filter((file) => !PUBLIC_ROUTES.includes(file))
      .map((file) => [file, routePattern(file)] as const),
    ...staticFiles
      .filter((file) => !PUBLIC_FILES.includes(file))
      .map((file) => [`public/${file}`, publicFilePattern(file)] as const),
  ];
  return routes.flatMap(([file, pattern]) => {
    if (pattern === null) return [];
    const urls = intersect(REQUEST_PATHS, languageOf(pattern));
    if (urls.isEmpty) throw new Error(`URL を求められません: ${file}`);
    const paths = startsWithDynamicSegment(file)
      ? intersect(urls, complement(SERVED_BY_PUBLIC))
      : urls;
    const [example] = examplesOutside(paths, complement(bypass), 1);
    return example === undefined ? [] : [{ file, example }];
  });
};

const bypass = bypassOf(config.matcher);

describe('認証の境界（src/proxy.ts の matcher。すべてのパスを調べる）', () => {
  it('proxy を通らないパスは、公開してよいパスだけ', () => {
    expect(examplesOutside(bypass, ALLOWED)).toEqual([]);
  });

  it('公開するパスは、どれも proxy を通らない（ログイン画面が自分へ転送され続けない）', () => {
    expect(examplesOutside(ALLOWED, bypass)).toEqual([]);
  });

  it('認証が要るルートとファイルは、どの URL でも proxy を通る', () => {
    expect(exposedRoutes(bypass, APP_FILES, STATIC_FILES)).toEqual([]);
  });

  it('公開するルートとファイルの一覧は、実在するものだけ', () => {
    expect(PUBLIC_ROUTES.filter((file) => !APP_FILES.includes(file))).toEqual([]);
    expect(PUBLIC_FILES.filter((file) => !STATIC_FILES.includes(file))).toEqual([]);
  });
});

describe('検証の前提', () => {
  it('Next.js がルートと認めるファイルは、すべて URL に変換できる', () => {
    const { isAppRouterPage } = createValidFileMatcher(
      ['tsx', 'ts', 'jsx', 'js'],
      join(ROOT, 'src/app')
    );
    const routes = APP_FILES.filter((file) => isAppRouterPage(join(ROOT, 'src/app', file)));

    expect(routes).toContain('(login)/page.tsx');
    expect(routes.filter((file) => routePattern(file) === null)).toEqual([]);
  });

  it('ルートは src/app だけにある（Pages Router を使わない）', () => {
    const others = ['app', 'pages', 'src/pages'].filter((path) => existsSync(join(ROOT, path)));

    expect(others).toEqual([]);
  });

  it('next.config.js はオブジェクトを export する（関数だと、下の設定を読めない）', () => {
    expect(typeof nextConfig).toBe('object');
  });

  it('rewrites を使わない（書き換えた先のパスは matcher と照合されない）', () => {
    expect(nextConfig).not.toHaveProperty('rewrites');
  });

  it('pageExtensions を変えない（ts が外れると src/proxy.ts が読み込まれず、全ページの認証が外れる）', () => {
    expect(nextConfig).not.toHaveProperty('pageExtensions');
  });
});

describe('検証の正しさ', () => {
  it('Next.js の照合と同じ結果になる', () => {
    const matches = getMiddlewareRouteMatcher(compile(config.matcher));
    const tokens = [
      ...['/', '.', 'x', '-', '%2e', 'api', 'auth', 'offline', 'blog', 'index.md'],
      ...['robots.txt', 'robotsxtxt', 'sw.js', 'logo.png', 'favicon.ico', 'icon-192.png'],
      ...['manifest.webmanifest', 'icon-maskable-512.png', '_next', 'static', 'image', 'data'],
      ...['.json', '.rsc', '.segments/', '.segment.rsc'],
    ];
    const paths = tokens.flatMap((a) => [
      `/${a}`,
      ...tokens.flatMap((b) => [`/${a}${b}`, ...tokens.map((c) => `/${a}${b}${c}`)]),
      ...tokens.flatMap((b) => tokens.map((c) => `/_next/${a}/${b}${c}`)),
    ]);

    const different = paths.filter((path) => accepts(bypass, path) === matches(path, {}, {}));

    expect(different).toEqual([]);
  });

  const source = config.matcher;
  it.each([
    ['ディレクトリの区切りを外す', source.replace('api/|api$', 'api'), '/apix'],
    ['終端の $ を外す', source.replace('sw\\.js$', 'sw\\.js'), '/sw.jsx'],
    ['. のエスケープを外す', source.replace('logo\\.png', 'logo.png'), '/logoxpng'],
    ['拡張子のあるパスをまとめて外す', source.replace('(?!', '(?!.*\\.md$|'), '/resume/index.md'],
  ])('%s と、公開範囲の拡大を検出する', (_, mutant, leaked) => {
    expect(mutant).not.toBe(source);
    const broken = bypassOf(mutant);

    expect(examplesOutside(broken, ALLOWED)).not.toEqual([]);
    expect(accepts(broken, leaked)).toBe(true);
    expect(accepts(ALLOWED, leaked)).toBe(false);
  });

  it('matcher から除外を消すと、公開するパスが塞がることを検出する', () => {
    const broken = bypassOf(source.replace('auth/|auth$|', ''));

    expect(examplesOutside(ALLOWED, broken)).toContain('/auth');
  });

  it('公開するパスの下に置いた認証の要るページを検出する', () => {
    const files = [
      '(login)/auth/settings/page.tsx',
      '(login)/offline/[id]/page.tsx',
      '(login)/api/private/route.ts',
      '(login)/auth/opengraph-image.tsx',
      '(login)/auth/icon.png',
      '(login)/auth/sitemap.ts',
      '(login)/[...slug]/page.tsx',
      '(login)/[slug]/[id]/page.tsx',
    ];

    expect(exposedRoutes(bypass, files).map(({ file }) => file)).toEqual(files);
  });

  it('先頭が動的な 1 区切りのルートは、公開するパスと重なっても固定のルートが優先される', () => {
    expect(exposedRoutes(bypass, ['(login)/[slug]/page.tsx'])).toEqual([]);
  });

  it('公開するパスの下に置いた public/ のファイルを、エンコードした URL で検出する', () => {
    expect(exposedRoutes(bypass, [], ['auth/my file.pdf', 'offline/a#b.pdf', 'cv.pdf'])).toEqual([
      { file: 'public/auth/my file.pdf', example: '/auth/my%20file.pdf' },
      { file: 'public/offline/a#b.pdf', example: '/offline/a%23b.pdf' },
    ]);
  });

  it('記事の Markdown を外す matcher では、そのルートを名指しで検出する', () => {
    const broken = bypassOf(source.replace('(?!', '(?!.*\\.md$|'));

    expect(exposedRoutes(broken, APP_FILES).map(({ file }) => file)).toEqual(
      expect.arrayContaining([
        '(login)/blog/[postId]/index.md/route.ts',
        '(login)/resume/index.md/route.ts',
      ])
    );
  });
});
