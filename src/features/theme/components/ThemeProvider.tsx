'use client';

import { useStore } from 'jotai';
import { useEffect } from 'react';
import { themeAtom } from '@/src/features/theme/stores/atoms';
import type { Theme } from '@/src/features/theme';

const COOKIE_KEY = 'theme';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

const persistTheme = (theme: Theme) => {
  document.documentElement.dataset.theme = theme;
  // biome-ignore lint/suspicious/noDocumentCookie: テーマ永続化のための意図的なcookie操作
  document.cookie = `${COOKIE_KEY}=${theme};path=/;max-age=${COOKIE_MAX_AGE};SameSite=Lax`;
};

/**
 * `themeAtom` を `<html>` の `data-theme` と Cookie に同期する。
 * 初期テーマは `themeInitScript`（`src/libs/theme/`）がハイドレーション前に `data-theme` へ決めているので、
 * ここではそれを読むだけにする（Cookie と `prefers-color-scheme` の判定を二重に持たない）。
 */
export default function ThemeProvider() {
  const store = useStore();

  useEffect(() => {
    const current = document.documentElement.dataset.theme;
    // インラインスクリプトが例外で止まり data-theme が無い場合だけ、OS の設定に従う
    const initial: Theme =
      current === 'light' || current === 'dark'
        ? current
        : window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
    persistTheme(initial);
    store.set(themeAtom, initial);
    return store.sub(themeAtom, () => persistTheme(store.get(themeAtom)));
  }, [store]);

  return null;
}
