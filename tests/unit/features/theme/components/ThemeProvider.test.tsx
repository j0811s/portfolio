import { act, render } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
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

  it('マウント後に atom が変わると data-theme と Cookie を更新する', () => {
    document.documentElement.dataset.theme = 'light';
    const store = renderProvider();

    act(() => store.set(themeAtom, 'dark'));

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.cookie).toContain('theme=dark');
  });
});
