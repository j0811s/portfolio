'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { whenIdle } from './whenIdle';

export { IDLE_FALLBACK_DELAY_MS } from './whenIdle';

const MascotDynamic = dynamic(() => import('./Mascot').then((m) => ({ default: m.Mascot })), {
  ssr: false,
});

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
