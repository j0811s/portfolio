import { useAtomValue } from 'jotai';
import { usePathname, useSearchParams } from 'next/navigation';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { FaceController } from '@/src/features/mascot/libs/faceController';
import type { RobotRenderer } from '@/src/features/mascot/renderer/RobotRenderer';
import { themeAtom } from '@/src/features/theme';

/**
 * マスコットの FaceController を作り、テーマの切り替えとページの移動に反応させる。
 *
 * - テーマ: 色をレンダラーに伝え、切り替えでびっくりする。最初の同期（ThemeProvider が data-theme を atom に移す）では
 *   びっくりしない。同期前の atom は古い値のことがあるため、data-theme と一致するまでは色も変えない
 *   （「最初の 1 回」で判定すると、StrictMode の再実行で古い atom がびっくりを起こす）
 * - ページの移動が終わったら、読み込み中をチェックに変え、ハートをまた出せるようにする（heartShownRef を false に戻す）
 *
 * @returns 表情の FaceController と、このページでハートを出したかの ref（スクロールで一番下まで読んだときに使う）
 */
export function useMascotFaces(rendererRef: RefObject<RobotRenderer | null>): {
  faces: FaceController;
  heartShownRef: RefObject<boolean>;
} {
  const [faces] = useState(() => new FaceController());
  const heartShownRef = useRef(false);
  const themeSyncedRef = useRef(false);
  const lastThemeRef = useRef<string | undefined>(undefined);
  const lastLocationRef = useRef<string | null>(null);
  const theme = useAtomValue(themeAtom);
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => {
    if (!themeSyncedRef.current) {
      const domTheme = document.documentElement.dataset.theme;
      // data-theme が無い（themeInitScript が止まった）ときは待たない
      if ((domTheme === 'light' || domTheme === 'dark') && theme !== domTheme) return;
      themeSyncedRef.current = true;
      lastThemeRef.current = theme;
      rendererRef.current?.setTheme(theme);
      return;
    }
    rendererRef.current?.setTheme(theme);
    if (theme === lastThemeRef.current) return;
    lastThemeRef.current = theme;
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

  return { faces, heartShownRef };
}
