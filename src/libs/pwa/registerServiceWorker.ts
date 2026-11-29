/**
 * Service Worker（`public/sw.js`）を登録するインラインスクリプト。`src/app/layout.tsx` が `<script>` として埋め込む。
 *
 * 登録に失敗しても（`/sw.js` が認証ミドルウェアでリダイレクトされた、構文エラーがある など）ページの表示は止めないが、
 * オフラインのフォールバックが効かない原因を追えるよう `console.warn` に残す（#85。以前は空の catch で握りつぶしていた）。
 * PWA が使えなくてもサイトの機能は使えるため、error ではなく warn にしている。
 */
export const swRegisterScript = `if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(e){console.warn('Service Worker の登録に失敗しました',e);});});}`;
