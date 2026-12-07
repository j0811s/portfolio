'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

const MascotDynamic = dynamic(() => import('./Mascot').then((m) => ({ default: m.Mascot })), {
  ssr: false,
});

/** ブラウザが空くのを待つ上限（ms）。忙しい状態が続いても、この時間が過ぎたら読み込む */
const IDLE_TIMEOUT_MS = 2000;

/** ブラウザが空いたときに callback を呼ぶ。戻り値で取り消せる（requestIdleCallback が無ければ setTimeout） */
function whenIdle(callback: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(callback, { timeout: IDLE_TIMEOUT_MS });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(callback, 1);
  return () => window.clearTimeout(id);
}

/**
 * マスコットをブラウザだけで読み込む（three と WebGL はサーバーで使えないため）。
 * three は大きいので、ページの表示と操作の反応を遅らせないよう、ブラウザが空いてから読み込む
 */
export function MascotClient() {
  const [ready, setReady] = useState(false);

  useEffect(() => whenIdle(() => setReady(true)), []);

  return ready ? <MascotDynamic /> : null;
}
