'use client';

import { useEffect, useRef, useState } from 'react';
import { bindBodyDrag } from '@/src/features/mascot/components/bodyDrag';
import { watchHeaderInset } from '@/src/features/mascot/components/headerInset';
import { MascotChat } from '@/src/features/mascot/components/MascotChat';
import { useMascotFaces } from '@/src/features/mascot/hooks/useMascotFaces';
import { type ChatAnchor, sameChatAnchor } from '@/src/features/mascot/libs/chatPlacement';
import { DragController } from '@/src/features/mascot/libs/drag';
import { footerLift } from '@/src/features/mascot/libs/footerLift';
import { type MascotSize, sizeForViewport } from '@/src/features/mascot/libs/grid';
import {
  HOME_STORAGE_KEY,
  homeFromStored,
  type Point,
  parseStoredHome,
  resolveHome,
  type StoredHome,
  serializeHome,
  type Viewport,
} from '@/src/features/mascot/libs/placement';
import { isInternalNavigationClick } from '@/src/features/mascot/libs/triggers';
import { TripController, type TripPose } from '@/src/features/mascot/libs/trip';
import { warnOnce } from '@/src/features/mascot/libs/warnOnce';
import { RobotRenderer } from '@/src/features/mascot/renderer/RobotRenderer';
import styles from '@/src/features/mascot/styles/Mascot.module.css';
import type { Theme } from '@/src/features/theme';

const WIDE_QUERY = '(min-width: 768px)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** マウント時のテーマ。atom は ThemeProvider の同期前のことがあるため、themeInitScript が決めた data-theme を読む */
const initialTheme = (): Theme =>
  document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';

/** CSS px を整数のデバイスピクセルに丸める（ドットが画面のピクセルからずれてにじまないように） */
const toDevicePx = (css: number, dpr: number): number => Math.round(css * dpr) / dpr;

/** 保存した家を読む。localStorage が使えない（例外）ときも、保存が無いものとして表示を止めない */
const loadStoredHome = (): StoredHome | null => {
  try {
    return parseStoredHome(window.localStorage.getItem(HOME_STORAGE_KEY));
  } catch (error) {
    warnOnce('loadHome', `保存した家を読めませんでした: ${String(error)}`);
    return null;
  }
};

/** 家を保存する。書けない（容量・プライベートモードなど）ときは握り、今の表示だけで続ける */
const saveHome = (value: string): void => {
  try {
    window.localStorage.setItem(HOME_STORAGE_KEY, value);
  } catch (error) {
    // 保存できなくても、このページの間は新しい家のまま動く
    warnOnce('saveHome', `家を保存できませんでした: ${String(error)}`);
  }
};

/** value が有限の正の数ならそれ、そうでなければ fallback（キャンバスの大きさを測れないときは名目の大きさにする） */
const positiveOr = (value: number | undefined, fallback: number): number =>
  value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;

/**
 * 置いた位置を画面の内側・PageTop の外に収めて家にし、保存する。
 * 保存した値（画面の大きさが変わったときに家を決め直す元）も返す
 */
const placeHome = (
  at: Point,
  size: number,
  viewport: Viewport
): { home: Point; stored: StoredHome | null } => {
  const home = resolveHome(at, viewport, size);
  const value = serializeHome(home, viewport, size);
  saveHome(value);
  return { home, stored: parseStoredHome(value) };
};

/** data-pose の値。CSS が寝転んだときの体の範囲（.hit）を切り替えるのに使う */
const poseName = (pose: TripPose): 'lie' | 'walk' | 'stand' =>
  pose.lying ? 'lie' : pose.walking ? 'walk' : 'stand';

type MascotProps = {
  /** 404 ページ用。最初に ? を出して見回す（迷子）。マウント時の値だけを使う */
  lost?: boolean;
};

/** チャット欄を開く・閉じる。位置の計算に使う家などはレンダラーの effect の中にあるため、effect が作って ref に置く */
type ChatControls = {
  open: () => void;
  /** restoreFocus: 開く前にフォーカスがあった要素へ戻す（Escape・閉じるボタン。ドラッグで閉じたときは戻さない） */
  close: (options: { restoreFocus: boolean }) => void;
};

/**
 * 左下に出すドット絵のロボット。
 * ブラウザのイベントを RobotRenderer・FaceController・TripController に伝える。
 * 表情・出かける流れの状態・位置は data-* と transform を直接書き換え、再レンダーしない。
 * 家で体をタップする（キーボードでは「マスコットと話す」ボタン）と、頭の上にチャット欄を開く（MascotChat）。
 * 再レンダーするのはチャット欄を開く・閉じる・欄の位置が変わるときだけ
 */
export function Mascot({ lost = false }: MascotProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hitRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<RobotRenderer | null>(null);
  const { faces, syncedThemeRef } = useMascotFaces(rendererRef);
  const [trip] = useState(() => new TripController(performance.now(), { lost }));
  // チャット欄を置く元（家の位置と画面の大きさ）。閉じているときは null
  const [chatAnchor, setChatAnchor] = useState<ChatAnchor | null>(null);
  // チャット欄が開いているか。effect の中で、欄の位置を伝えるかの判定に使う（開く・閉じるで chatAnchor と一緒に書く）
  const chatOpenRef = useRef(false);
  // 開く前にフォーカスがあった要素（閉じたときに戻す）
  const chatOpenerRef = useRef<HTMLElement | null>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const chatControlsRef = useRef<ChatControls | null>(null);

  // レンダラーとブラウザのイベント
  useEffect(() => {
    const wrapper = wrapperRef.current;
    const canvas = canvasRef.current;
    const hit = hitRef.current;
    if (!wrapper || !canvas || !hit) return;

    const wide = window.matchMedia(WIDE_QUERY);
    const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);
    let size: MascotSize = sizeForViewport(wide.matches);
    // ヘッダーに覆われた分を除いた画面の大きさ。ヘッダーの大きさが変わったら家と持ち上げを決め直す（つままれている・滑っている間は離したときに収める。通知は非同期なので updateHome・updateLift は定義済み）
    const header = watchHeaderInset(() => {
      if (free) return;
      updateHome();
      updateLift();
    });
    const currentViewport = header.viewport;

    // 保存した家（読めなければ null で既定の家）。画面の大きさが変わったら、これから家を決め直す（保存はし直さない）
    let stored = loadStoredHome();
    // 家の座標（画面の左下から、キャンバスの左下までの CSS px）。画面の内側・PageTop の外に収めた値
    let home: Point = homeFromStored(stored, currentViewport(), size);
    // 入れ物は左下（left: 0; bottom: 0）に置き、位置は家 + 出かけている分のずれ（onTrip）+ フッターの持ち上げ（updateLift）を
    // 1 つの translate にまとめて書く（家にいるときも書く）。つままれている・滑っている間だけは free の位置をそのまま書く
    let tripX = 0;
    let tripY = 0;
    let lift = 0;
    const drag = new DragController();
    // つままれている・滑っている間のキャンバスの左下（DragController の位置）。家にいる・出かけているときは null
    let free: Point | null = null;
    // レンダラーを作る前は null。作ったあとにだけ setBase を呼ぶ
    let baseTarget: RobotRenderer | null = null;
    const applyTransform = () => {
      const dpr = window.devicePixelRatio || 1;
      if (free) {
        // ドラッグ中・滑っている間はフッターの持ち上げを足さない（つまんだ点がポインターからずれないように）
        wrapper.style.transform = `translate(${toDevicePx(free.x, dpr)}px, ${-toDevicePx(free.y, dpr)}px)`;
        // RobotRenderer の中心は持ち上げを含めて測ってあるので、持ち上げの分を引いた位置を家の代わりに伝える
        baseTarget?.setBase(free.x, free.y - lift);
        return;
      }
      const x = toDevicePx(home.x + tripX, dpr);
      const y = toDevicePx(home.y + tripY + lift, dpr);
      wrapper.style.transform = `translate(${x}px, ${-y}px)`;
      // 中心の測り直しの前提がずれないよう、transform を書くのと同じ呼び出しで伝える
      baseTarget?.setBase(home.x, home.y);
      publishChatAnchor();
    };
    // 家を収める計算に使うキャンバスの大きさ。小数の dpr では名目の 80 / 60 と違う（dpr 1.25 では 96 / 72）ため、
    // レンダラーを作ったあとは実際の CSS の大きさを使う（名目の大きさで収めると、右・上の端からはみ出し、PageTop との重なりも見落とす）
    const canvasSize = (): number => positiveOr(baseTarget?.cssSize(), size);
    // チャット欄は家（+ フッターの持ち上げ）の上に置く。話しているあいだは家にいるため、出かけている分は足さない
    // （出かけているときにキーボードで開いたら、マスコットは欄の下の家へ歩いて帰ってくる）
    const chatAnchorNow = (): ChatAnchor => ({
      x: home.x,
      y: home.y + lift,
      size: canvasSize(),
      viewport: currentViewport(),
    });
    // チャット欄が開いているあいだ、家・持ち上げ・画面の大きさが変わったら欄の位置を伝える（同じなら再レンダーしない）
    const publishChatAnchor = () => {
      if (!chatOpenRef.current) return;
      const next = chatAnchorNow();
      setChatAnchor((previous) => (previous && sameChatAnchor(previous, next) ? previous : next));
    };
    // 画面の大きさ・キャンバスの大きさ（60/80px・dpr）が変わったら、保存した値から家を決め直す（保存はしない。
    // 元の大きさに戻ったときに元の位置へ戻れるように）
    const updateHome = () => {
      home = homeFromStored(stored, currentViewport(), canvasSize());
      applyTransform();
    };

    const renderer = RobotRenderer.create(canvas, {
      size,
      // useMascotFaces のテーマの effect はこの effect より先に動き、そのときはまだレンダラーが無いので、
      // 同期済みのテーマ（同期前なら data-theme）で始める
      theme: syncedThemeRef.current ?? initialTheme(),
      reducedMotion: reducedMotion.matches,
      faces,
      trip,
      home: () => home,
      viewportH: () => currentViewport().h,
      onFaceChange: (face) => {
        wrapper.dataset.face = face;
      },
      // RobotRenderer は次に位置を測るとき、入れ物がこの姿の分だけ動いている前提で差し引くため、同じ呼び出しの中で書く
      onTrip: (pose) => {
        if (pose.x !== tripX || pose.y !== tripY) {
          tripX = pose.x;
          tripY = pose.y;
          // ドラッグ中・滑っている間の位置は bindBodyDrag の rAF が書く（15fps の描画に位置の更新を縛らない）
          if (!free) applyTransform();
        }
        if (wrapper.dataset.trip !== pose.state) wrapper.dataset.trip = pose.state;
        const name = poseName(pose);
        if (wrapper.dataset.pose !== name) wrapper.dataset.pose = name;
      },
    });
    if (!renderer) {
      wrapper.dataset.state = 'unsupported';
      header.disconnect();
      return;
    }
    rendererRef.current = renderer;
    baseTarget = renderer;
    // 実際のキャンバスの大きさで家を決め直し、家にいるときも家の位置へ置く（CSS は左下の隅にある）
    updateHome();
    renderer.start();

    const handleWide = () => {
      size = sizeForViewport(wide.matches);
      renderer.setSize(size);
      updateHome();
      updateLift();
    };
    const handleReducedMotion = () => renderer.setReducedMotion(reducedMotion.matches);

    // devicePixelRatio が変わる（ズーム・別のディスプレイへの移動）と、1 ドットのデバイスピクセル数を計算し直す
    let dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    const handleDpr = () => {
      renderer.setSize(size);
      dprQuery.removeEventListener('change', handleDpr);
      dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      dprQuery.addEventListener('change', handleDpr);
      // キャンバスの CSS の大きさが変わりうるので、家を収め直す
      updateHome();
      updateLift();
    };

    // 操作を伝える。距離は今のキャンバスの中心から最後のポインターまで（覗いているところを見つかったかの判定に使う）
    let pointer: { x: number; y: number } | null = null;
    const markActive = () => {
      // つままれている・滑っている間は、ポインター・スクロール・キー・タブの表示のどれも操作として数えない
      // （出かける流れは held・thrown のまま止める）
      if (free) return;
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
      // ドラッグ中・滑っている間は持ち上げない。家が決まったら計算し直す
      if (free) return;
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

    // 一番下まで読んだときのハートは useMascotFaces が受け持つ
    const handleScroll = () => {
      markActive();
      trip.scroll(performance.now());
      // 持ち上げはスクロールと同じフレームで行う（次のフレームまで待つと、一瞬フッターに重なって見える）
      updateLift();
    };

    // チャット欄を開く。家にいれば話す姿になり、出かけていれば家へ帰ってきてから話す（TripController.talk）。
    // つままれている・滑っている間は開かない。もう開いていれば、入力欄へフォーカスを移すだけにする
    const openChat = () => {
      if (free) return;
      if (chatOpenRef.current) {
        chatInputRef.current?.focus();
        return;
      }
      trip.talk(performance.now());
      const active = document.activeElement;
      chatOpenerRef.current =
        active instanceof HTMLElement && active !== document.body ? active : null;
      chatOpenRef.current = true;
      setChatAnchor(chatAnchorNow());
    };
    // チャット欄を閉じる。話す姿をやめて家で数え直し（つままれて閉じたときは held のまま）、返事を待つ顔もやめる
    const closeChat = ({ restoreFocus }: { restoreFocus: boolean }) => {
      if (!chatOpenRef.current) return;
      const now = performance.now();
      chatOpenRef.current = false;
      trip.endTalk(now);
      faces.request('chatCancel', now);
      setChatAnchor(null);
      const opener = chatOpenerRef.current;
      chatOpenerRef.current = null;
      if (restoreFocus && opener?.isConnected) opener.focus();
    };
    chatControlsRef.current = { open: openChat, close: closeChat };

    // 体のタップ・ドラッグ・投げ
    const unbindDrag = bindBodyDrag(hit, drag, {
      canvasAt: () => free ?? { x: home.x + tripX, y: home.y + tripY + lift },
      reduced: () => reducedMotion.matches,
      // 滑るのはキャンバス全体が画面に入る範囲（止まった位置は placeHome が PageTop の外へ押し出す）
      bounds: () => ({
        maxX: currentViewport().w - canvasSize(),
        maxY: currentViewport().h - canvasSize(),
      }),
      onDragStart: (now, at) => {
        free = at;
        trip.hold(now);
        // つまむとチャット欄を閉じる（held のまま。フォーカスは戻さない）
        closeChat({ restoreFocus: false });
        // 描画を待たずに書く（つかんだ瞬間から grabbing のカーソルにし、held の姿（歩く足）にそろえる）
        wrapper.dataset.trip = 'held';
        wrapper.dataset.pose = 'walk';
      },
      onFrame: (at) => {
        free = at;
        applyTransform();
      },
      onTap: (now) => {
        renderer.jump(now);
        faces.request('click', now);
        // 家にいるとき（眠っていたら、押した pointerdown の操作で寝ぼけている）は話しかけられる。
        // 出かけている・話しているときは今までどおりの反応だけ
        if (trip.isHome()) openChat();
      },
      onThrow: (at, now) => {
        free = at;
        trip.throw(now);
        // 描画を待たずに held をやめる（grabbing のカーソルが残らないように）
        wrapper.dataset.trip = 'thrown';
        wrapper.dataset.pose = 'stand';
      },
      onPlace: (at, now, { dizzy }) => {
        free = null;
        ({ home, stored } = placeHome(at, canvasSize(), currentViewport()));
        trip.place(now, { dizzy });
        // 次の描画を待たずに held・thrown をやめる（grabbing のカーソルが残らないように）
        wrapper.dataset.trip = dizzy ? 'dizzy' : 'home';
        wrapper.dataset.pose = 'stand';
        // 次の描画を待たずに、置いた家の位置へ書く（held・thrown の姿の出かけている分は 0）
        tripX = 0;
        tripY = 0;
        applyTransform();
        updateLift();
      },
      // ドラッグ・滑りの途中で外れる（Fast Refresh・effect の再実行）と、trip は useState で残るため held・thrown のままになる。
      // 保存はせずに家へ戻す（次のマウントは前に保存した家を読む）
      onAbort: (now) => {
        free = null;
        trip.place(now);
      },
    });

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
    const handleResize = () => {
      header.remeasure();
      updateHome();
      updateLift();
    };
    window.addEventListener('resize', handleResize);
    // ページの移動などで中身の高さが変わると、スクロールしなくてもフッターの位置が変わる
    const bodyObserver =
      typeof ResizeObserver === 'function' ? new ResizeObserver(updateLift) : null;
    bodyObserver?.observe(document.body);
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
      window.removeEventListener('resize', handleResize);
      bodyObserver?.disconnect();
      header.disconnect();
      unbindDrag();
      chatControlsRef.current = null;
      document.removeEventListener('click', handleClick, { capture: true });
      renderer.dispose();
      rendererRef.current = null;
      // 再マウント（StrictMode・Fast Refresh）で新しいレンダラーが、ずれたままの位置を測らないように戻す
      wrapper.style.transform = '';
      delete wrapper.dataset.trip;
      delete wrapper.dataset.pose;
    };
  }, [faces, trip, syncedThemeRef]);

  return (
    <>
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
      {/* マスコット（aria-hidden の飾り）の外に置く、キーボード用の入り口。フォーカスしたときだけ見える。
          WebGL が使えずマスコットを出さないときは、CSS で一緒に隠す（.container の後ろの兄弟であること） */}
      <button
        type="button"
        className={styles.talkButton}
        onClick={() => chatControlsRef.current?.open()}
      >
        マスコットと話す
      </button>
      {chatAnchor && (
        <MascotChat
          anchor={chatAnchor}
          inputRef={chatInputRef}
          onFace={(event) => faces.request(event, performance.now())}
          onClose={() => chatControlsRef.current?.close({ restoreFocus: true })}
        />
      )}
    </>
  );
}
