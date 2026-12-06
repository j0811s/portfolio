import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '../../../src');
const INDEX_CSS = join(SRC, 'styles/index.css');

/** `src/` 以下の .css をすべて集める */
const collectCss = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return collectCss(path);
    return name.endsWith('.css') ? [path] : [];
  });

/** コメントを除いた最初の文 */
const firstStatement = (css: string): string =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@import[^;]*;/g, '')
    .trim()
    .split(/[;{]/)[0]
    .replace(/\s+/g, ' ')
    .trim();

describe('CSS のカスケードレイヤーの順番', () => {
  const order = firstStatement(readFileSync(INDEX_CSS, 'utf8'));

  it('index.css が先頭でレイヤーの順番を宣言している', () => {
    expect(order).toMatch(/^@layer reset, variables, base, components, feature, page, utilities, overwrite$/);
  });

  // 本番ビルドでは CSS がチャンクにまとめられ、CSS Modules が index.css より先に読み込まれることがある。
  // レイヤーの順番は最初に現れた @layer で決まるため、どのファイルが先に来ても同じ順番になるよう、
  // @layer を使うファイルはすべて先頭で同じ順番を宣言する
  it.each(
    collectCss(SRC)
      .filter((path) => path !== INDEX_CSS)
      .filter((path) => /@layer\s+[a-z-]+\s*\{/.test(readFileSync(path, 'utf8')))
      .map((path) => [path.slice(SRC.length + 1), path])
  )('%s は先頭でレイヤーの順番を宣言している', (_name, path) => {
    expect(firstStatement(readFileSync(path, 'utf8'))).toBe(order);
  });
});
