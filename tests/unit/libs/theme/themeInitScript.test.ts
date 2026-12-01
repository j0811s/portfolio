import { afterEach, describe, expect, it, vi } from 'vitest';
import { themeInitScript } from '@/src/libs/theme/themeInitScript';

/** layout.tsx が埋め込む文字列そのものを実行する */
const runScript = () => new Function(themeInitScript)();

/** OS の設定（prefers-color-scheme: dark に一致するか）を差し替える */
const stubPrefersDark = (matches: boolean) => {
  const matchMedia = vi.fn((query: string) => ({ matches, media: query }));
  vi.stubGlobal('matchMedia', matchMedia);
  return matchMedia;
};

const setCookie = (value: string) => {
  vi.spyOn(document, 'cookie', 'get').mockReturnValue(value);
};

const theme = () => document.documentElement.getAttribute('data-theme');

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-theme');
});

describe('themeInitScript', () => {
  it.each(['light', 'dark'])('Cookie の theme が %s なら、OS の設定に関係なくそのテーマにする', (value) => {
    const matchMedia = stubPrefersDark(value === 'light');
    setCookie(`foo=1; theme=${value}; bar=2`);

    runScript();

    expect(theme()).toBe(value);
    expect(matchMedia).not.toHaveBeenCalled();
  });

  it.each([
    ['Cookie が無い', '', true, 'dark'],
    ['Cookie が無い', '', false, 'light'],
    ['theme が不正な値', 'theme=blue', true, 'dark'],
    ['theme が不正な値', 'theme=blue', false, 'light'],
    ['名前が theme で始まる別の Cookie だけ', 'themeColor=dark', false, 'light'],
  ])('%s（%s）なら OS の設定に従う（dark: %s → %s）', (_, cookie, prefersDark, expected) => {
    const matchMedia = stubPrefersDark(prefersDark);
    setCookie(cookie);

    runScript();

    expect(matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
    expect(theme()).toBe(expected);
  });

  it('Cookie の読み取りで例外が起きても外に投げず、data-theme も付けない（CSS の prefers-color-scheme に任せる）', () => {
    stubPrefersDark(true);
    vi.spyOn(document, 'cookie', 'get').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    });

    expect(runScript).not.toThrow();
    expect(theme()).toBeNull();
  });
});
