/** ブラウザが空くのを待つ上限（ms）。忙しい状態が続いても、この時間が過ぎたら読み込む */
const IDLE_TIMEOUT_MS = 2000;

/**
 * requestIdleCallback が無いブラウザ（Safari などの WebKit）で、load の後に待つ時間（ms）。
 * この effect はレイアウトのハイドレーション時に動き、ページ本体のハイドレーションはまだ終わっていない。
 * すぐに読み込むと、three のチャンクの読み込み中にページのハイドレーションが止まり、
 * その間の入力（検索欄など）が React に届かずに失われていた
 */
export const IDLE_FALLBACK_DELAY_MS = 1000;

/**
 * ブラウザが空いたときに callback を呼ぶ。戻り値で取り消せる（マスコット・ナビの部屋が three を読み込む前に待つ）。
 * requestIdleCallback が無ければ、load を待ってから IDLE_FALLBACK_DELAY_MS 後に呼ぶ
 */
export function whenIdle(callback: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(callback, { timeout: IDLE_TIMEOUT_MS });
    return () => window.cancelIdleCallback(id);
  }
  let timer: number | undefined;
  const schedule = () => {
    timer = window.setTimeout(callback, IDLE_FALLBACK_DELAY_MS);
  };
  if (document.readyState === 'complete') {
    schedule();
  } else {
    window.addEventListener('load', schedule, { once: true });
  }
  return () => {
    window.removeEventListener('load', schedule);
    window.clearTimeout(timer);
  };
}
