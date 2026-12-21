'use client';

import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { MascotChatBridge } from '@/src/features/mascot/components/chatBridge';
import { MascotChat } from '@/src/features/mascot/components/MascotChat';
import { whenIdle } from '@/src/features/mascot/components/whenIdle';
import { useMascotFaces } from '@/src/features/mascot/hooks/useMascotFaces';
import { type ChatAnchor, sameChatAnchor } from '@/src/features/mascot/libs/chatPlacement';
import { devicePxPerDot } from '@/src/features/mascot/libs/grid';
import type { NaviPose } from '@/src/features/mascot/libs/pose';
import { warnOnce } from '@/src/features/mascot/libs/warnOnce';
import type { RobotRenderer } from '@/src/features/mascot/renderer/RobotRenderer';
import { RoomPanel } from '@/src/features/room/components/RoomPanel';
import { hitTest } from '@/src/features/room/libs/hitTest';
import { type FurnitureId, layoutRoom, type RoomLayout } from '@/src/features/room/libs/layout';
import { RoomController, type RoomPose } from '@/src/features/room/libs/roomController';
import { type TimeOfDay, timeOfDayAt } from '@/src/features/room/libs/timeOfDay';
import { RoomArt } from '@/src/features/room/renderer/RoomArt';
import styles from '@/src/features/room/styles/Room.module.css';
import type { RoomPost, RoomSkillGroup } from '@/src/features/room/types';
import type { Theme } from '@/src/features/theme';
import { jstHourOf } from '@/src/libs/date/formatJstDate';

/** ナビの絵の大きさ（CSS px の名目。部屋では画面の幅によらず 40 ドット） */
const NAVI_SIZE = 80;
/** ナビのキャンバスの 1 辺のドット数 */
const NAVI_CELLS = 40;
/** 部屋を進める間隔（15fps） */
const FRAME_MS = 1000 / 15;
const NOTHING_HERE = 'ここには調べるものがありません。家具の前で調べてください。';
const SLEEPING = 'ナビは眠っています。歩かせると起きます。';

type NaviState = 'loading' | 'ready' | 'unsupported';
type PanelState = { kind: 'pc' | 'skills'; anchor: ChatAnchor } | null;

type RoomProps = {
  posts: readonly RoomPost[];
  skillGroups: readonly RoomSkillGroup[];
};

const closedOnServer = () => null;

/** data-theme（themeInitScript・ThemeProvider が書く）のテーマ。無ければ OS の設定 */
const readTheme = (): Theme => {
  const theme = document.documentElement.dataset.theme;
  if (theme === 'light' || theme === 'dark') return theme;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

/** 矢印キー・A・D の向き */
const keyDir = (key: string): -1 | 1 | null => {
  if (key === 'ArrowLeft' || key === 'a' || key === 'A') return -1;
  if (key === 'ArrowRight' || key === 'd' || key === 'D') return 1;
  return null;
};

/** 部屋の姿を、レンダラーが描く姿にする（位置は Room が入れ物ごと動かすので、ずれは 0） */
const toNaviPose = (pose: RoomPose): NaviPose => ({
  x: 0,
  y: 0,
  facing: pose.facing,
  walking: pose.walking,
  struggling: false,
  asleep: pose.asleep,
  lying: pose.lying,
  lookAround: pose.lookAround,
  face: pose.face,
  mark: pose.mark,
});

/** 部屋のループが一度も進んでいないときの姿（立って正面を向く） */
const STILL_POSE: NaviPose = {
  x: 0,
  y: 0,
  facing: 0,
  walking: false,
  struggling: false,
  asleep: false,
  lying: false,
  lookAround: false,
  face: null,
  mark: null,
};

type ExamineDeps = {
  controller: RoomController;
  chat: MascotChatBridge;
  openerRef: RefObject<HTMLElement | null>;
  rootRef: RefObject<HTMLElement | null>;
  setStatus: Dispatch<SetStateAction<string>>;
};

/**
 * 家具を調べる（id が null なら、ナビが立っている位置の家具）。チャット欄を開いていれば閉じ、
 * 吹き出しを閉じたときにフォーカスを戻す先（今のフォーカス、無ければ部屋）を覚える
 */
function runExamine(deps: ExamineDeps, id: FurnitureId | null): void {
  if (deps.chat.getAnchor()) deps.chat.dismiss();
  const active = document.activeElement;
  deps.openerRef.current =
    active instanceof HTMLElement && active !== document.body ? active : deps.rootRef.current;
  const action = deps.controller.examine(id, performance.now());
  deps.setStatus(action === null ? NOTHING_HERE : '');
}

/**
 * ナビの部屋。横から見た部屋の断面にナビが住んでいて、歩かせたり家具を調べたり、話しかけたりできる。
 *
 * - 部屋の絵（RoomArt）と状態機械（RoomController）は、この effect の 15fps のループで進める
 * - ナビは RobotRenderer（マスコットと同じ）で描き、three はブラウザが空いてから読み込む。WebGL2 が使えなければナビを隠す
 * - 吹き出し（パソコン・本棚）とチャット欄は、ナビの頭の上に置く
 */
export function Room({ posts, skillGroups }: RoomProps) {
  const rootRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLCanvasElement>(null);
  const naviRef = useRef<HTMLDivElement>(null);
  const naviCanvasRef = useRef<HTMLCanvasElement>(null);
  const panelRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const rendererRef = useRef<RobotRenderer | null>(null);
  const { faces, syncedThemeRef } = useMascotFaces(rendererRef);
  const [controller] = useState(() => new RoomController(performance.now()));
  const [chat] = useState(() => new MascotChatBridge(controller, faces));
  const chatAnchor = useSyncExternalStore(chat.subscribe, chat.getAnchor, closedOnServer);
  const [navi, setNavi] = useState<NaviState>('loading');
  const [panel, setPanel] = useState<PanelState>(null);
  const [status, setStatus] = useState('');
  const hintId = useId();
  const panelKind = panel?.kind ?? null;

  // 吹き出しが開いたら、ダイアログへフォーカスを移す（見出しが読まれ、Tab でリンクへ進める）
  useEffect(() => {
    if (panelKind) panelRef.current?.focus();
  }, [panelKind]);

  useEffect(() => {
    const root = rootRef.current;
    const stage = stageRef.current;
    const artCanvas = artRef.current;
    const naviEl = naviRef.current;
    const naviCanvas = naviCanvasRef.current;
    if (!root || !stage || !artCanvas || !naviEl || !naviCanvas) return;

    const art = new RoomArt(artCanvas);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = reducedMotion.matches;
    let theme = readTheme();
    let renderer: RobotRenderer | null = null;
    let naviState: NaviState = 'loading';
    let disposed = false;
    let dpr = window.devicePixelRatio || 1;
    let dotCss = devicePxPerDot(dpr) / dpr;
    let layout: RoomLayout = layoutRoom(1, 1);
    let stageRect = stage.getBoundingClientRect();
    let pose: RoomPose | null = null;
    let naviLeft = Number.NaN;
    let naviTop = Number.NaN;
    let shownPanel: PanelState = null;
    let lastState = '';

    const measure = () => {
      dpr = window.devicePixelRatio || 1;
      dotCss = devicePxPerDot(dpr) / dpr;
      stageRect = stage.getBoundingClientRect();
      layout = layoutRoom(
        Math.max(1, Math.floor(stageRect.width / dotCss)),
        Math.max(1, Math.floor(stageRect.height / dotCss))
      );
      // 1 ドットを整数のデバイスピクセルにする（キャンバスは 1 ドット = 1 画素で、CSS で拡大する）
      artCanvas.style.width = `${layout.width * dotCss}px`;
      artCanvas.style.height = `${layout.height * dotCss}px`;
      naviLeft = Number.NaN;
    };

    /** ナビの入れ物を、足の線が床・座面・マットレスにそろう位置へ動かす（部屋のドットにそろえる） */
    const placeNavi = (p: RoomPose) => {
      const foot = renderer?.footLine() ?? Math.round(NAVI_CELLS * 0.9);
      const left = (p.x - NAVI_CELLS / 2) * dotCss;
      const top = (p.footY - foot) * dotCss;
      if (left === naviLeft && top === naviTop) return;
      naviLeft = left;
      naviTop = top;
      naviEl.style.transform = `translate(${left}px, ${top}px)`;
      renderer?.setBase(left, -top);
    };

    /** チャット欄・吹き出しを置く元（ナビのキャンバスの左下。画面の左・下から） */
    const anchorNow = (): ChatAnchor => {
      const size = NAVI_CELLS * dotCss;
      return {
        x: stageRect.left + naviLeft,
        y: window.innerHeight - (stageRect.top + naviTop + size),
        size,
        viewport: {
          w: document.documentElement.offsetWidth,
          h: window.innerHeight - Math.max(0, stageRect.top),
        },
      };
    };

    const step = (now: number) => {
      const epoch = Date.now();
      const hour = jstHourOf(epoch);
      const time: TimeOfDay = timeOfDayAt(hour);
      const p = controller.update(now, {
        layout,
        instant: reduced || naviState !== 'ready',
        night: time === 'night',
      });
      pose = p;
      placeNavi(p);
      const anchor = anchorNow();
      chat.publish({ x: anchor.x, y: anchor.y }, 0, anchor.size, anchor.viewport);

      if (root.dataset.roomState !== p.state) root.dataset.roomState = p.state;
      const x = String(p.x);
      if (root.dataset.naviX !== x) root.dataset.naviX = x;
      if (root.dataset.time !== time) root.dataset.time = time;
      if (p.state !== lastState) {
        if (p.state === 'sleeping') setStatus(SLEEPING);
        else if (lastState === 'sleeping') setStatus('');
        lastState = p.state;
      }

      const nextPanel: PanelState =
        p.panel === 'pc' || p.panel === 'skills' ? { kind: p.panel, anchor } : null;
      const changed =
        nextPanel?.kind !== shownPanel?.kind ||
        (nextPanel && shownPanel && !sameChatAnchor(nextPanel.anchor, shownPanel.anchor));
      if (changed) {
        // 操作で吹き出しが閉じたとき、フォーカスが中にあれば部屋へ戻す（body に落とさない）
        if (!nextPanel && panelRef.current?.contains(document.activeElement)) root.focus();
        shownPanel = nextPanel;
        setPanel(nextPanel);
      }
      const panelAttr = p.panel ?? 'none';
      if (root.dataset.roomPanel !== panelAttr) root.dataset.roomPanel = panelAttr;

      art.draw(layout, { theme, time }, reduced ? null : now / 1000, {
        hour,
        minute: new Date(epoch).getUTCMinutes(),
      });
    };

    let raf = 0;
    let last = Number.NEGATIVE_INFINITY;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < FRAME_MS - 1) return;
      last = now;
      step(now);
    };

    measure();
    step(performance.now());
    raf = requestAnimationFrame(tick);

    const deps: ExamineDeps = { controller, chat, openerRef, rootRef, setStatus };
    const leaveChat = () => {
      if (chat.getAnchor()) chat.dismiss();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const now = performance.now();
      controller.activity(now);
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
      // 部屋（か、何もフォーカスしていないとき）だけで受ける。ボタン・リンク・チャット欄の入力はそのまま
      if (event.target !== root && event.target !== document.body) return;
      const dir = keyDir(event.key);
      if (dir) {
        event.preventDefault();
        leaveChat();
        setStatus('');
        controller.press(dir, now);
        return;
      }
      if (event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (!event.repeat) runExamine(deps, null);
      }
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      const dir = keyDir(event.key);
      if (dir) controller.release(dir, performance.now());
    };
    const handleBlur = () => {
      const now = performance.now();
      controller.release(-1, now);
      controller.release(1, now);
    };
    const handlePointerMove = (event: PointerEvent) => {
      controller.activity(performance.now());
      renderer?.setPointer(event.clientX, event.clientY);
    };
    const handleClick = (event: MouseEvent) => {
      if (!pose) return;
      const rect = stage.getBoundingClientRect();
      const hit = hitTest(
        layout,
        pose,
        (event.clientX - rect.left) / dotCss,
        (event.clientY - rect.top) / dotCss,
        naviState === 'ready'
      );
      setStatus('');
      if (hit.kind === 'navi') {
        chat.open();
      } else if (hit.kind === 'examine') {
        runExamine(deps, hit.id);
      } else {
        leaveChat();
        controller.walkTo(hit.x, performance.now());
      }
    };
    const handleResize = () => {
      const previous = dpr;
      measure();
      if (renderer && (window.devicePixelRatio || 1) !== previous) renderer.setSize(NAVI_SIZE);
      if (pose) placeNavi(pose);
      renderer?.remeasure();
    };
    const handleReducedMotion = () => {
      reduced = reducedMotion.matches;
      renderer?.setReducedMotion(reduced);
    };
    const themeObserver = new MutationObserver(() => {
      theme = readTheme();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(stage);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('resize', handleResize);
    stage.addEventListener('click', handleClick);
    reducedMotion.addEventListener('change', handleReducedMotion);

    const setNaviState = (next: NaviState) => {
      naviState = next;
      root.dataset.navi = next;
      setNavi(next);
    };
    root.dataset.navi = 'loading';
    // three は大きいので、ブラウザが空いてから読み込む（部屋の絵とボタンは先に使える）
    const cancelIdle = whenIdle(() => {
      import('@/src/features/mascot/renderer/RobotRenderer')
        .then(({ RobotRenderer }) => {
          if (disposed) return;
          const created = RobotRenderer.create(naviCanvas, {
            size: NAVI_SIZE,
            theme: syncedThemeRef.current ?? readTheme(),
            reducedMotion: reduced,
            faces,
            onFaceChange: (face) => {
              naviEl.dataset.face = face;
            },
            // 状態機械を進めるのは部屋のループだけ。レンダラーは直近の姿を描く（マウント時に 1 回進めてあるので null にならない）
            pose: () => (pose ? toNaviPose(pose) : STILL_POSE),
          });
          if (!created) {
            setNaviState('unsupported');
            return;
          }
          renderer = created;
          rendererRef.current = created;
          // 入れ物を今の位置へ置いてから測り直す（測った中心と setBase の基準をそろえる）
          naviLeft = Number.NaN;
          if (pose) placeNavi(pose);
          created.remeasure();
          created.start();
          setNaviState('ready');
        })
        .catch((error: unknown) => {
          warnOnce('room-renderer', `ナビを読み込めなかったため表示しません: ${String(error)}`);
          if (!disposed) setNaviState('unsupported');
        });
    });

    return () => {
      disposed = true;
      cancelIdle();
      cancelAnimationFrame(raf);
      themeObserver.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleResize);
      stage.removeEventListener('click', handleClick);
      reducedMotion.removeEventListener('change', handleReducedMotion);
      chat.dismiss();
      renderer?.dispose();
      rendererRef.current = null;
    };
  }, [controller, chat, faces, syncedThemeRef]);

  const deps: ExamineDeps = { controller, chat, openerRef, rootRef, setStatus };
  const handleSleep = () => runExamine(deps, 'bed');
  const handleClosePanel = () => {
    controller.closePanel(performance.now());
    setPanel(null);
    const opener = openerRef.current;
    (opener?.isConnected ? opener : rootRef.current)?.focus();
  };

  return (
    <>
      <section
        ref={rootRef}
        className={styles.room}
        aria-label="ナビの部屋"
        aria-describedby={hintId}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: 矢印キーでナビを歩かせるため、部屋そのものがフォーカスを受ける
        tabIndex={0}
      >
        <div ref={stageRef} className={styles.stage} aria-hidden="true">
          <canvas ref={artRef} className={styles.art} />
          <div ref={naviRef} className={styles.navi}>
            <canvas ref={naviCanvasRef} className={styles.naviCanvas} />
          </div>
        </div>
        <fieldset className={styles.toolbar}>
          <legend className="sr-only">ナビへのお願い</legend>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.action}
              onClick={() => runExamine(deps, 'desk')}
            >
              パソコンを調べる
            </button>
            <button
              type="button"
              className={styles.action}
              onClick={() => runExamine(deps, 'shelf')}
            >
              本棚を調べる
            </button>
            <button type="button" className={styles.action} onClick={handleSleep}>
              ベッドで眠る
            </button>
            {navi !== 'unsupported' && (
              <button type="button" className={styles.action} onClick={chat.open}>
                ナビと話す
              </button>
            )}
          </div>
        </fieldset>
        <div className={styles.notes}>
          <p role="status" className={styles.status}>
            {status}
          </p>
          <p id={hintId} className={styles.hint}>
            ←→ で歩く・↑ で調べる・床や家具のクリックでも動きます
          </p>
        </div>
      </section>
      {panel && (
        <RoomPanel
          kind={panel.kind}
          anchor={panel.anchor}
          posts={posts}
          skillGroups={skillGroups}
          panelRef={panelRef}
          onClose={handleClosePanel}
        />
      )}
      {chatAnchor && (
        <MascotChat
          anchor={chatAnchor}
          inputRef={chat.inputRef}
          onFace={chat.face}
          onClose={chat.close}
        />
      )}
    </>
  );
}
