import { useAtomValue } from 'jotai';
import { usePathname, useSearchParams } from 'next/navigation';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { FaceController } from '@/src/features/mascot/libs/faceController';
import { shouldShowHeart } from '@/src/features/mascot/libs/triggers';
import type { RobotRenderer } from '@/src/features/mascot/renderer/RobotRenderer';
import { type Theme, themeAtom } from '@/src/features/theme';

/**
 * マスコットの FaceController を作り、テーマの切り替えとページの移動に反応させる。
 *
 * - テーマ: 色をレンダラーに伝え、切り替えでびっくりする。最初の同期（ThemeProvider が data-theme を atom に移す）では
 *   びっくりしない。同期前の atom は古い値のことがあるため、data-theme と一致するまでは色も変えない
 *   （「最初の 1 回」で判定すると、StrictMode の再実行で古い atom がびっくりを起こす）
 * - ページの移動が終わったら、読み込み中をチェックに変え、ハートをまた出せるようにする
 * - 長いページを一番下までスクロールしたら、ハートを出す（ページごとに 1 回）
 *
 * この hook の effect は、呼び出し側（Mascot）のレンダラーを作る effect より先に動く（hook の呼び出しが先のため）。
 * 最初の同期ではまだレンダラーが無く setTheme が届かないので、同期したテーマを syncedThemeRef に残し、
 * レンダラーを作るときにその色で始めてもらう
 *
 * @returns 表情の FaceController と、同期済みのテーマ（同期前は null）
 */
export function useMascotFaces(rendererRef: RefObject<RobotRenderer | null>): {
  faces: FaceController;
  syncedThemeRef: RefObject<Theme | null>;
} {
  const [faces] = useState(() => new FaceController());
  const heartShownRef = useRef(false);
  // 同期したあとの最新のテーマ。null なら、まだ atom が data-theme と一致していない
  const syncedThemeRef = useRef<Theme | null>(null);
  const lastLocationRef = useRef<string | null>(null);
  const theme = useAtomValue(themeAtom);
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => {
    if (syncedThemeRef.current === null) {
      const domTheme = document.documentElement.dataset.theme;
      // data-theme が無い（themeInitScript が止まった）ときは待たない
      if ((domTheme === 'light' || domTheme === 'dark') && theme !== domTheme) return;
      syncedThemeRef.current = theme;
      rendererRef.current?.setTheme(theme);
      return;
    }
    rendererRef.current?.setTheme(theme);
    if (theme === syncedThemeRef.current) return;
    syncedThemeRef.current = theme;
    faces.request('theme', performance.now());
  }, [theme, faces, rendererRef]);

  useEffect(() => {
    const location = `${pathname}?${search}`;
    const previous = lastLocationRef.current;
    lastLocationRef.current = location;
    if (previous === null || previous === location) return;
    heartShownRef.current = false;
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

  return { faces, syncedThemeRef };
}
