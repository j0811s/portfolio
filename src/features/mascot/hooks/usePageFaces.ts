import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import type { FaceController } from '@/src/features/mascot/libs/faceController';
import { shouldShowHeart } from '@/src/features/mascot/libs/triggers';

/**
 * 左下のマスコットの表情を、ページの移動とスクロールに反応させる。
 *
 * - ページの移動が終わったら、読み込み中をチェックに変え、ハートをまた出せるようにする
 * - 長いページを一番下までスクロールしたら、ハートを出す（ページごとに 1 回）
 *
 * useSearchParams を使うので、サーバーで描く部品（ナビの部屋）からは呼ばない（静的なページでは、まるごとブラウザだけの描画になる）
 */
export function usePageFaces(faces: FaceController): void {
  const heartShownRef = useRef(false);
  const lastLocationRef = useRef<string | null>(null);
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => {
    const location = `${pathname}?${search}`;
    const previous = lastLocationRef.current;
    lastLocationRef.current = location;
    if (previous === null || previous === location) return;
    heartShownRef.current = false;
    // react-doctor-disable-next-line react-doctor/no-pass-data-to-parent -- faces は親の state ではなく、表情を切り替える命令を受けるオブジェクト。再レンダーは起きない
    faces.request('navEnd', performance.now());
  }, [pathname, search, faces]);

  // 長いページを一番下まで読んだらハートを出す（ページごとに 1 回）。判定はスクロールの次のフレームにまとめる
  useEffect(() => {
    let raf: number | null = null;
    const handleScroll = () => {
      if (raf !== null) return;
      raf = requestAnimationFrame(() => {
        raf = null;
        const show = shouldShowHeart({
          scrollY: window.scrollY,
          innerHeight: window.innerHeight,
          scrollHeight: document.documentElement.scrollHeight,
          alreadyShown: heartShownRef.current,
        });
        if (!show) return;
        heartShownRef.current = true;
        faces.request('readEnd', performance.now());
      });
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, [faces]);
}
