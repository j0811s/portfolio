'use client';

import { useAtomValue } from 'jotai';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { FaceController } from '@/src/features/mascot/libs/faceController';
import { type MascotSize, sizeForViewport } from '@/src/features/mascot/libs/grid';
import { footerLift } from '@/src/features/mascot/libs/footerLift';
import { isInternalNavigationClick, shouldShowHeart } from '@/src/features/mascot/libs/triggers';
import { TripController, type TripPose } from '@/src/features/mascot/libs/trip';
import { RobotRenderer } from '@/src/features/mascot/renderer/RobotRenderer';
import styles from '@/src/features/mascot/styles/Mascot.module.css';
import { type Theme, themeAtom } from '@/src/features/theme';

const WIDE_QUERY = '(min-width: 768px)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** マウント時のテーマ。atom は ThemeProvider の同期前のことがあるため、themeInitScript が決めた data-theme を読む */
const initialTheme = (): Theme =>
  document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';

/** CSS px を整数のデバイスピクセルに丸める（ドットが画面のピクセルからずれてにじまないように） */
const toDevicePx = (css: number, dpr: number): number => Math.round(css * dpr) / dpr;

/** data-pose の値。CSS が寝転んだときの体の範囲（.hit）を切り替えるのに使う */
const poseName = (pose: TripPose): 'lie' | 'walk' | 'stand' =>
  pose.lying ? 'lie' : pose.walking ? 'walk' : 'stand';

type MascotProps = {
  /** 404 ページ用。最初に ? を出して見回す（迷子）。マウント時の値だけを使う */
  lost?: boolean;
};

/**
 * 左下に出すドット絵のロボット。
 * ブラウザのイベントを RobotRenderer・FaceController・TripController に伝える。
 * 表情・出かける流れの状態・位置は data-* と transform を直接書き換え、再レンダーしない。
 */
export function Mascot({ lost = false }: MascotProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hitRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<RobotRenderer | null>(null);
  const heartShownRef = useRef(false);
  const themeSyncedRef = useRef(false);
  const lastThemeRef = useRef<string | undefined>(undefined);
  const lastLocationRef = useRef<string | null>(null);
  const [faces] = useState(() => new FaceController());
  const [trip] = useState(() => new TripController(performance.now(), { lost }));
  const theme = useAtomValue(themeAtom);
  const pathname = usePathname();
  const search = useSearchParams().toString();

  // レンダラーとブラウザのイベント
  useEffect(() => {
    const wrapper = wrapperRef.current;
    const canvas = canvasRef.current;
    const hit = hitRef.current;
    if (!wrapper || !canvas || !hit) return;

    const wide = window.matchMedia(WIDE_QUERY);
    const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);
    let size: MascotSize = sizeForViewport(wide.matches);

    // 家の座標（画面の左下から、キャンバスの左下までの CSS px）。今は既定の位置で固定
    const home = { x: 20, y: 20 };
    // 入れ物は左下（left: 0; bottom: 0）に置き、位置は家 + 出かけている分のずれ（onTrip）+ フッターの持ち上げ（updateLift）を
    // 1 つの translate にまとめて書く（家にいるときも書く）
    let tripX = 0;
    let tripY = 0;
    let lift = 0;
    // レンダラーを作る前は null。作ったあとにだけ setBase を呼ぶ
    let baseTarget: RobotRenderer | null = null;
    const applyTransform = () => {
      const dpr = window.devicePixelRatio || 1;
      const x = toDevicePx(home.x + tripX, dpr);
      const y = toDevicePx(home.y + tripY + lift, dpr);
      wrapper.style.transform = `translate(${x}px, ${-y}px)`;
      // 中心の測り直しの前提がずれないよう、transform を書くのと同じ呼び出しで伝える
      baseTarget?.setBase(home.x, home.y);
    };

    const renderer = RobotRenderer.create(canvas, {
      size,
      theme: initialTheme(),
      reducedMotion: reducedMotion.matches,
      faces,
      trip,
      home: () => home,
      onFaceChange: (face) => {
        wrapper.dataset.face = face;
      },
      // RobotRenderer は次に位置を測るとき、入れ物がこの姿の分だけ動いている前提で差し引くため、同じ呼び出しの中で書く
      onTrip: (pose) => {
        if (pose.x !== tripX || pose.y !== tripY) {
          tripX = pose.x;
          tripY = pose.y;
          applyTransform();
        }
        if (wrapper.dataset.trip !== pose.state) wrapper.dataset.trip = pose.state;
        const name = poseName(pose);
        if (wrapper.dataset.pose !== name) wrapper.dataset.pose = name;
      },
    });
    if (!renderer) {
      wrapper.dataset.state = 'unsupported';
      return;
    }
    rendererRef.current = renderer;
    baseTarget = renderer;
    // 家にいるときも家の位置へ置く（CSS は左下の隅にある）
    applyTransform();
    renderer.start();

    const handleWide = () => {
      size = sizeForViewport(wide.matches);
      renderer.setSize(size);
    };
    const handleReducedMotion = () => renderer.setReducedMotion(reducedMotion.matches);

    // devicePixelRatio が変わる（ズーム・別のディスプレイへの移動）と、1 ドットのデバイスピクセル数を計算し直す
    let dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    const handleDpr = () => {
      renderer.setSize(size);
      dprQuery.removeEventListener('change', handleDpr);
      dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      dprQuery.addEventListener('change', handleDpr);
    };

    // 操作を伝える。距離は今のキャンバスの中心から最後のポインターまで（覗いているところを見つかったかの判定に使う）
    let pointer: { x: number; y: number } | null = null;
    const markActive = () => {
      let distance: number | null = null;
      if (pointer) {
        const { cx, cy } = renderer.centerOnScreen();
        distance = Math.hypot(pointer.x - cx, pointer.y - cy);
      }
      trip.activity(performance.now(), distance);
    };
    const handlePointer = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY };
      renderer.setPointer(event.clientX, event.clientY);
      markActive();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') markActive();
    };

    // ページの一番下でフッターが見えたら、キャンバスとフッターの上端のあいだに 20px 空くまで持ち上げる
    // （家がすでにそれより高い位置にあれば持ち上げない）。
    // 測り直すのは持ち上げが変わったときだけ（出かけている分のずれは RobotRenderer が差し引く）
    const updateLift = () => {
      const footer = document.querySelector('[data-global-footer]');
      const next = footerLift(
        footer ? footer.getBoundingClientRect().top : null,
        window.innerHeight,
        window.devicePixelRatio || 1,
        home.y
      );
      if (next === lift) return;
      lift = next;
      applyTransform();
      renderer.remeasure();
    };
    updateLift();

    let scrollRaf: number | null = null;
    const handleScroll = () => {
      markActive();
      // 持ち上げはスクロールと同じフレームで行う（次のフレームまで待つと、一瞬フッターに重なって見える）
      updateLift();
      if (scrollRaf !== null) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = null;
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

    const handleHitPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const now = performance.now();
      renderer.jump(now);
      faces.request('click', now);
    };

    const handleClick = (event: MouseEvent) => {
      if (!isInternalNavigationClick(event, window.location)) return;
      faces.request('navStart', performance.now());
    };

    wide.addEventListener('change', handleWide);
    dprQuery.addEventListener('change', handleDpr);
    reducedMotion.addEventListener('change', handleReducedMotion);
    window.addEventListener('pointermove', handlePointer, { passive: true });
    window.addEventListener('pointerdown', handlePointer, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('keydown', markActive);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('resize', updateLift);
    // ページの移動などで中身の高さが変わると、スクロールしなくてもフッターの位置が変わる
    const bodyObserver =
      typeof ResizeObserver === 'function' ? new ResizeObserver(updateLift) : null;
    bodyObserver?.observe(document.body);
    hit.addEventListener('pointerdown', handleHitPointerDown);
    document.addEventListener('click', handleClick, { capture: true });

    return () => {
      wide.removeEventListener('change', handleWide);
      reducedMotion.removeEventListener('change', handleReducedMotion);
      dprQuery.removeEventListener('change', handleDpr);
      window.removeEventListener('pointermove', handlePointer);
      window.removeEventListener('pointerdown', handlePointer);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('keydown', markActive);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('resize', updateLift);
      bodyObserver?.disconnect();
      hit.removeEventListener('pointerdown', handleHitPointerDown);
      document.removeEventListener('click', handleClick, { capture: true });
      if (scrollRaf !== null) cancelAnimationFrame(scrollRaf);
      renderer.dispose();
      rendererRef.current = null;
      // 再マウント（StrictMode・Fast Refresh）で新しいレンダラーが、ずれたままの位置を測らないように戻す
      wrapper.style.transform = '';
      delete wrapper.dataset.trip;
      delete wrapper.dataset.pose;
    };
  }, [faces, trip]);

  // テーマ: 最初の同期（ThemeProvider が data-theme を atom に移す）ではびっくりしない。
  // 同期前の atom は古い値のことがあるため、data-theme と一致するまでは色も変えない
  // （「最初の 1 回」で判定すると、StrictMode の再実行で古い atom がびっくりを起こす）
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
  }, [theme, faces]);

  // ページの移動が終わったら、読み込み中をチェックに変え、ハートをまた出せるようにする
  useEffect(() => {
    const location = `${pathname}?${search}`;
    const previous = lastLocationRef.current;
    lastLocationRef.current = location;
    if (previous === null || previous === location) return;
    heartShownRef.current = false;
    faces.request('navEnd', performance.now());
  }, [pathname, search, faces]);

  return (
    <div
      ref={wrapperRef}
      className={styles.container}
      aria-hidden="true"
      data-mascot
      data-face="eyes"
      data-state="ready"
    >
      <canvas ref={canvasRef} className={styles.canvas} />
      {/* 体の上だけクリックを受ける（キャンバスの透明な部分は下のリンクなどへ通す） */}
      <div ref={hitRef} className={styles.hit} data-mascot-hit />
    </div>
  );
}
