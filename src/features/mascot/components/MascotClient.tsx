'use client';

import dynamic from 'next/dynamic';

const MascotDynamic = dynamic(() => import('./Mascot').then((m) => ({ default: m.Mascot })), {
  ssr: false,
});

/** マスコットをブラウザだけで読み込む（three と WebGL はサーバーで使えないため） */
export function MascotClient() {
  return <MascotDynamic />;
}
