import { act, render } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ThemeProvider from '@/src/features/theme/components/ThemeProvider';
import { themeAtom } from '@/src/features/theme/stores/atoms';

const clearThemeCookie = () => {
  // biome-ignore lint/suspicious/noDocumentCookie: テストの後片付け
  document.cookie = 'theme=;path=/;max-age=0';
};

const renderProvider = () => {
  const store = createStore();
  render(
    <Provider store={store}>
      <ThemeProvider />
    </Provider>
  );
  return store;
};

describe('ThemeProvider', () => {
  afterEach(() => {
    delete document.documentElement.dataset.theme;
    clearThemeCookie();
    vi.unstubAllGlobals();
  });

  it('themeInitScript が設定した data-theme を atom に引き継ぎ、Cookie にも保存する', () => {
    document.documentElement.dataset.theme = 'dark';
    const store = renderProvider();

    expect(store.get(themeAtom)).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.cookie).toContain('theme=dark');
  });

  it('data-theme が無いときは OS の設定（prefers-color-scheme）に従う', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true }))
    );
    const store = renderProvider();

    expect(store.get(themeAtom)).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.cookie).toContain('theme=dark');
  });

  it('StrictMode（開発時の effect の再実行）でも data-theme と Cookie を atom の既定値（light）で上書きしない', () => {
    document.documentElement.dataset.theme = 'dark';
    const store = createStore();
    render(
      <StrictMode>
        <Provider store={store}>
          <ThemeProvider />
        </Provider>
      </StrictMode>
    );

    expect(store.get(themeAtom)).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.cookie).toContain('theme=dark');

    // 再実行の後も同期が止まっていない（テーマの切り替えが data-theme と Cookie に反映される）
    act(() => store.set(themeAtom, 'light'));

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.cookie).toContain('theme=light');
  });

  it('外れたあとは、atom が変わっても data-theme と Cookie を書き換えない', () => {
    document.documentElement.dataset.theme = 'light';
    const store = createStore();
    const { unmount } = render(
      <Provider store={store}>
        <ThemeProvider />
      </Provider>
    );

    unmount();
    store.set(themeAtom, 'dark');

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.cookie).toContain('theme=light');
  });

  it('マウント後に atom が変わると data-theme と Cookie を更新する', () => {
    document.documentElement.dataset.theme = 'light';
    const store = renderProvider();

    act(() => store.set(themeAtom, 'dark'));

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.cookie).toContain('theme=dark');
  });
});
