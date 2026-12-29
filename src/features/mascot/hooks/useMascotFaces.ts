import { useStore } from 'jotai';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { FaceController } from '@/src/features/mascot/libs/faceController';
import type { RobotRenderer } from '@/src/features/mascot/renderer/RobotRenderer';
import { type Theme, themeAtom } from '@/src/features/theme';

/**
 * ナビの FaceController を作り、テーマの切り替えに反応させる（ナビの部屋と共有）。
 *
 * 色をレンダラーに伝え、切り替えでびっくりする。最初の同期（ThemeProvider が data-theme を atom に移す）では
 * びっくりしない。同期前の atom は古い値のことがあるため、data-theme と一致するまでは色も変えない
 * （「最初の 1 回」で判定すると、StrictMode の再実行で古い atom がびっくりを起こす）
 *
 * テーマは描画に使わないので、useAtomValue ではなく store を購読する（呼び出し側の Mascot・Room を再レンダーしない）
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
  // 同期したあとの最新のテーマ。null なら、まだ atom が data-theme と一致していない
  const syncedThemeRef = useRef<Theme | null>(null);
  const store = useStore();

  useEffect(() => {
    const syncTheme = () => {
      const theme = store.get(themeAtom);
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
    };
    // 購読を始めただけでは呼ばれないので、今のテーマは自分で 1 回反映する
    syncTheme();
    return store.sub(themeAtom, syncTheme);
  }, [store, faces, rendererRef]);

  return { faces, syncedThemeRef };
}
