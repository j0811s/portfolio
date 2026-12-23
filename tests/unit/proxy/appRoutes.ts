import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const CODE = '\\.(?:tsx|ts|jsx|js)$';
const IMAGE = '\\.(?:ico|jpg|jpeg|png|svg|gif|tsx|ts|jsx|js)$';
/** URL の 1 区切り（raw なパスに現れる文字のうち `/` 以外） */
const SEGMENT = '[^/]+';

/** ファイル名と、そのファイルが公開する URL の最後の部分（正規表現）。どれにも当たらないファイルは URL を持たない */
const ROUTE_FILES: readonly [RegExp, string][] = [
  [new RegExp(`^(?:page|route)${CODE}`), ''],
  [new RegExp(`^sitemap(?:\\.xml$|${CODE})`), '/sitemap(?:/[^/]+)?\\.xml'],
  [new RegExp(`^robots(?:\\.txt$|${CODE})`), '/robots\\.txt'],
  [new RegExp(`^manifest(?:\\.(?:json|webmanifest)$|${CODE})`), '/manifest\\.(?:json|webmanifest)'],
  [/^favicon\.ico$/, '/favicon\\.ico'],
  [new RegExp(`^(?:icon|apple-icon)\\d?${IMAGE}`), '/(?:icon|apple-icon)[^/]*(?:/[^/]+)?'],
  [
    new RegExp(`^(?:opengraph-image|twitter-image)\\d?${IMAGE}`),
    '/(?:opengraph-image|twitter-image)[^/]*(?:/[^/]+)?',
  ],
];

/** App Router が同じページを RSC で返すときに URL の後ろへ付ける部分 */
const TRANSPORT = '(?:\\.rsc|\\.segments/.+\\.segment\\.rsc)?';

const escapeRegExp = (literal: string): string => literal.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');

const directoryPattern = (directory: string): string => {
  if (/^\([^.)][^)]*\)$/.test(directory)) return '';
  if (/^\[\[\.\.\.[^\]]+\]\]$/.test(directory)) return `(?:/${SEGMENT})*`;
  if (/^\[\.\.\.[^\]]+\]$/.test(directory)) return `(?:/${SEGMENT})+`;
  if (/^\[[^.\]]+\]$/.test(directory)) return `/${SEGMENT}`;
  if (/^[\w.~-]+$/.test(directory)) return `/${escapeRegExp(directory)}`;
  throw new Error(`URL への変換に対応していないフォルダー名です: ${directory}`);
};

/** `src/app` からの相対パスを、そのファイルが応答する URL の正規表現にする。URL を持たないファイルは null */
export const routePattern = (file: string): string | null => {
  const directories = file.split('/');
  const name = directories.pop() ?? '';
  const suffix = ROUTE_FILES.find(([pattern]) => pattern.test(name))?.[1];
  if (suffix === undefined || directories.some((directory) => directory.startsWith('_'))) {
    return null;
  }
  const path = directories.map(directoryPattern).join('') + suffix;
  // トップページは path が空で、URL は `/` だけになる
  return path === '' ? `^/(?:index${TRANSPORT})?$` : `^${path}${TRANSPORT}/?$`;
};

/** フォルダーの中の全ファイルの相対パス */
export const listFiles = (root: string, prefix = ''): string[] =>
  readdirSync(join(root, prefix), { withFileTypes: true }).flatMap((entry) => {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink()) throw new Error(`シンボリックリンクには対応していません: ${path}`);
    return entry.isDirectory() ? listFiles(root, path) : [path];
  });

/** `public/` のファイルの URL の正規表現。Next.js と同じく、区切りごとにエンコードした URL にする */
export const publicFilePattern = (file: string): string =>
  `^/${escapeRegExp(file.split('/').map(encodeURIComponent).join('/'))}$`;

/** URL の最初の区切りが動的なルートか（`[slug]`・`[...slug]` など。ルートグループは数えない） */
export const startsWithDynamicSegment = (file: string): boolean =>
  file
    .split('/')
    .find((directory) => !/^\(.*\)$/.test(directory))
    ?.startsWith('[') ?? false;
