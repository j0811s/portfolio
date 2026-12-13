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

/**
 * コメント・layer() 付きの @import・@layer の宣言と、@layer ブロック（入れ子の { } を含む）を除いた残り。
 * layer() の無い @import は中身がレイヤーの外に入るため残す。文字列の中の { } を数えないよう、文字列は空にしてから数える。
 * ブロックの名前は小文字とハイフンだけの前提（名前の無い @layer や @media で包んだ @layer は残り、テストが失敗する）
 */
const outsideLayers = (css: string): string => {
  const source = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""')
    .replace(/@import[^;]*layer\([^;]*;/g, '')
    .replace(/@layer[^;{]*;/g, '');
  let rest = '';
  let i = 0;
  while (i < source.length) {
    const match = /^@layer\s+[a-z-]+\s*\{/.exec(source.slice(i));
    if (!match) {
      rest += source[i];
      i += 1;
      continue;
    }
    // 対応する } まで読み飛ばす
    let depth = 0;
    i += match[0].length - 1;
    do {
      if (source[i] === '{') depth += 1;
      if (source[i] === '}') depth -= 1;
      i += 1;
    } while (depth > 0 && i < source.length);
  }
  return rest.trim();
};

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

  // レイヤーの外のスタイルはどのレイヤーよりも強く、className で上書きできない（#135・#137）。
  // コメント・@import・レイヤーの順番の宣言・@layer ブロックを取り除いて、何も残らないことを確かめる
  it.each(collectCss(SRC).map((path) => [path.slice(SRC.length + 1), path]))(
    '%s はスタイルをすべて @layer ブロックの中に置いている',
    (_name, path) => {
      expect(outsideLayers(readFileSync(path, 'utf8'))).toBe('');
    }
  );

  // 宣言に無い名前（以前の ContactForm.module.css の `features` など）は、最後のレイヤーとして足され、
  // overwrite より強くなってしまう。ブロックの名前は宣言した順番のどれかでなければならない（#132）
  const declared = order.replace(/^@layer /, '').split(', ');
  it.each(collectCss(SRC).map((path) => [path.slice(SRC.length + 1), path]))(
    '%s の @layer ブロックは宣言したレイヤーの名前だけを使う',
    (_name, path) => {
      const names = [...readFileSync(path, 'utf8').matchAll(/@layer\s+([a-z-]+)\s*\{/g)].map(
        (m) => m[1]
      );
      for (const name of names) {
        expect(declared).toContain(name);
      }
    }
  );
});
