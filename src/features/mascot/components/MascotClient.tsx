'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

const MascotDynamic = dynamic(() => import('./Mascot').then((m) => ({ default: m.Mascot })), {
  ssr: false,
});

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
 * ブラウザが空いたときに callback を呼ぶ。戻り値で取り消せる。
 * requestIdleCallback が無ければ、load を待ってから IDLE_FALLBACK_DELAY_MS 後に呼ぶ
 */
function whenIdle(callback: () => void): () => void {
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

/**
 * マスコットをブラウザだけで読み込む（three と WebGL はサーバーで使えないため）。
 * three は大きいので、ページの表示と操作の反応を遅らせないよう、ブラウザが空いてから読み込む。
 * lost は 404 ページ用（最初に ? を出して見回す）
 */
export function MascotClient({ lost = false }: { lost?: boolean }) {
  const [ready, setReady] = useState(false);

  useEffect(() => whenIdle(() => setReady(true)), []);

  return ready ? <MascotDynamic lost={lost} /> : null;
}
