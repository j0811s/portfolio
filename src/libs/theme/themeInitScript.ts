/**
 * テーマを初期化するインラインスクリプト。`src/app/layout.tsx` が `<head>` の `<script>` として埋め込み、
 * React のハイドレーション前に `<html>` の `data-theme` をセットして FOUC（一瞬だけ違うテーマで表示される）を防ぐ。
 *
 * Cookie の `theme` が `light` / `dark` ならそれを使い、無い・不正な値なら OS の設定（`prefers-color-scheme`）に従う。
 * Cookie の読み取りなどで例外が起きてもページの表示は止めない（CSS の `prefers-color-scheme` のフォールバックが効く）。
 * ハイドレーション後は `ThemeProvider`（`src/features/theme/`）が同期する。テストから読み込めるよう、`layout.tsx` から切り出している（#96）。
 */
export const themeInitScript = `(function(){try{var c=document.cookie.split('; ').find(function(r){return r.startsWith('theme=')});var t=c?c.split('=')[1]:null;if(t!=='light'&&t!=='dark'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;
