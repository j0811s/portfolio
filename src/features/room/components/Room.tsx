'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
// react-doctor-disable-next-line react-doctor/no-flush-sync -- ログの大きさを測る・タップの処理の中で入力欄にフォーカスするには、先に描く必要がある。View Transitions は使っていない
import { flushSync } from 'react-dom';
import { type RobotRenderer, useMascotFaces, warnOnce } from '@/src/features/mascot';
import {
  mountRoom,
  type NaviState,
  type NearFurniture,
  type PanelState,
} from '@/src/features/room/components/mountRoom';
import { NaviAnchorStore } from '@/src/features/room/components/naviAnchor';
import { playDreamOpen } from '@/src/features/room/components/playDreamOpen';
import { playPostOpen } from '@/src/features/room/components/playPostOpen';
import { RoomChatLog } from '@/src/features/room/components/RoomChatLog';
import { RoomPanel } from '@/src/features/room/components/RoomPanel';
import { RoomMusic } from '@/src/features/room/components/roomMusic';
import { isEntering } from '@/src/features/room/libs/entrance';
import type { FurnitureId } from '@/src/features/room/libs/layout';
import { RoomController } from '@/src/features/room/libs/roomController';
import styles from '@/src/features/room/styles/Room.module.css';
import type { RoomPost, RoomSkillGroup } from '@/src/features/room/types';

const NOTHING_HERE = 'ここには調べるものがありません。家具の前で調べてください。';
const NO_SOUND = 'このブラウザでは音を鳴らせませんでした。';
const TOP_PATH = '/';
/** これより長くかかるなら、出ていく動きを見せずに移る */
const MAX_PREPARE_MS = 1000;

const loadExit = () => import('@/src/features/room/components/playRoomExit');

const warnExit = (error: unknown) =>
  warnOnce('room-exit', `部屋を出る動きを見せずに移ります: ${String(error)}`);

const isReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const preloadExit = () => {
  if (!isReducedMotion()) loadExit().catch(warnExit);
};

/** 部屋を出て、トップページへ移る。動きを見せられなければ、そのまま移る */
async function leaveRoom(root: HTMLElement | null, push: () => void): Promise<void> {
  let played = false;
  if (!isReducedMotion() && root?.dataset.navi === 'ready') {
    try {
      const timeout = new Promise<null>((resolve) => setTimeout(resolve, MAX_PREPARE_MS, null));
      const exit = await Promise.race([loadExit(), timeout]);
      if (!exit) warnOnce('room-exit-slow', '部屋を出る動きが間に合わないので、見せずに移ります');
      // 読み込みを待つあいだに、ほかのページへ移っていたら何もしない
      if (!root.isConnected) return;
      played = exit?.playRoomExit(push) ?? false;
    } catch (error) {
      warnExit(error);
    }
  }
  if (!played && root?.isConnected) push();
}

type RoomProps = {
  posts: readonly RoomPost[];
  pastPosts: readonly RoomPost[];
  skillGroups: readonly RoomSkillGroup[];
};

type ExamineDeps = {
  controller: RoomController;
  music: RoomMusic;
  openerRef: RefObject<HTMLElement | null>;
  rootRef: RefObject<HTMLElement | null>;
  setStatus: Dispatch<SetStateAction<string>>;
};

/**
 * 家具を調べる（id が null なら、ナビが立っている位置の家具）。
 * 吹き出しを閉じたときにフォーカスを戻す先（今のフォーカス、無ければ部屋）を覚える
 */
function runExamine(deps: ExamineDeps, id: FurnitureId | null): void {
  const active = document.activeElement;
  deps.openerRef.current =
    active instanceof HTMLElement && active !== document.body ? active : deps.rootRef.current;
  const action = deps.controller.examine(id, performance.now());
  if (action === 'music') deps.music.unlock();
  if (action === 'leave') preloadExit();
  deps.setStatus(action === null ? NOTHING_HERE : '');
}

type OpenChatDeps = {
  /** ナビに話す姿をさせる（mountRoom の talk） */
  talkRef: RefObject<() => void>;
  chatInputRef: RefObject<HTMLInputElement | null>;
  setChatExpanded: Dispatch<SetStateAction<boolean>>;
};

/**
 * チャットログを開き、ナビに話す姿をさせる。ナビは開いたログの大きさを見て横へ出てくるので、先に描いておく
 */
function runExpandChat({ talkRef, setChatExpanded }: OpenChatDeps): void {
  flushSync(() => setChatExpanded(true));
  talkRef.current();
}

/**
 * ナビに話しかける（ナビのクリック・「ナビと話す」）。チャットログを開いて、入力欄へフォーカスを移す
 * （iOS は、操作の処理の中で focus() しないとキーボードを出さない）
 */
function runOpenChat(deps: OpenChatDeps): void {
  runExpandChat(deps);
  deps.chatInputRef.current?.focus();
}

/** 家具の上の案内に出す動詞。上のボタンの文言とそろえる */
const NEAR_VERBS: Partial<Record<FurnitureId, string>> = {
  desk: 'のぞく',
  shelf: '眺める',
  record: '聴く',
  door: '出る',
  bed: '眠る',
};

/** ナビが前に立っている家具の上に出す、調べ方の案内。キーボードとタッチの文を両方置き、CSS で片方だけ出す */
function NearLabel({ near }: { near: NonNullable<NearFurniture> }) {
  const verb = NEAR_VERBS[near.id] ?? '調べる';
  return (
    <span className={styles.near} style={{ left: `${near.x}px`, top: `${near.y}px` }} data-near>
      <span className={styles.hintFine}>↑ {verb}</span>
      <span className={styles.hintCoarse}>タップで{verb}</span>
    </span>
  );
}

/**
 * ナビの部屋。横から見た部屋の断面にナビが住んでいて、歩かせたり家具を調べたり、話しかけたりできる。
 *
 * - ボタンと案内の文はサーバーで描き、JavaScript を待たずに出す
 * - 部屋の絵（RoomArt）と状態機械（RoomController）は、mountRoom の 15fps のループで進める
 * - ナビは RobotRenderer（マスコットと同じ）で描き、three はブラウザが空いてから読み込む。WebGL2 が使えなければナビを隠す
 */
export function Room({ posts, pastPosts, skillGroups }: RoomProps) {
  const rootRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLCanvasElement>(null);
  const naviRef = useRef<HTMLDivElement>(null);
  const naviCanvasRef = useRef<HTMLCanvasElement>(null);
  const panelRef = useRef<HTMLDialogElement>(null);
  const chatLogRef = useRef<HTMLElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const rendererRef = useRef<RobotRenderer | null>(null);
  const { faces, syncedThemeRef } = useMascotFaces(rendererRef);
  const [controller] = useState(() => new RoomController(performance.now(), isEntering()));
  const [anchors] = useState(() => new NaviAnchorStore());
  const [music] = useState(() => new RoomMusic());
  const [playing, setPlaying] = useState(false);
  const router = useRouter();
  const talkRef = useRef<() => void>(() => {});
  // たたんで始める。右の壁際のベッドにかかる大きさなので、開いて始めると、夜はベッドで眠るナビが最初から隠れてしまう
  // （話しかけると、ナビがログの横へ出てくる）
  const [chatExpanded, setChatExpanded] = useState(false);
  const [navi, setNavi] = useState<NaviState>('loading');
  const [panel, setPanel] = useState<PanelState>(null);
  const [near, setNear] = useState<NearFurniture>(null);
  const [status, setStatus] = useState('');
  const hintId = useId();
  const panelKind = panel?.kind ?? null;
  const hasDreams = pastPosts.length > 0;

  // 吹き出しが開いたら、ダイアログへフォーカスを移す（見出しが読まれ、Tab でリンクへ進める）
  useEffect(() => {
    if (panelKind) panelRef.current?.focus();
  }, [panelKind]);

  useEffect(() => {
    const root = rootRef.current;
    const stage = stageRef.current;
    const art = artRef.current;
    const navi = naviRef.current;
    const naviCanvas = naviCanvasRef.current;
    if (!root || !stage || !art || !navi || !naviCanvas) return;
    const deps: ExamineDeps = { controller, music, openerRef, rootRef, setStatus };
    const mounted = mountRoom(
      { root, stage, art, navi, naviCanvas },
      {
        controller,
        hasDreams,
        anchors,
        faces,
        syncedTheme: () => syncedThemeRef.current,
        panel: () => panelRef.current,
        chatLog: () => chatLogRef.current,
        openChat: () => runOpenChat({ talkRef, chatInputRef, setChatExpanded }),
        examine: (id) => runExamine(deps, id),
        setStatus,
        setPanel,
        setNear,
        setNavi,
        setPlaying,
        leave: () => leaveRoom(root, () => router.push(TOP_PATH)),
        setRenderer: (renderer) => {
          rendererRef.current = renderer;
        },
      }
    );
    talkRef.current = mounted.talk;
    return mounted.dispose;
  }, [controller, music, hasDreams, anchors, faces, syncedThemeRef, router]);

  useEffect(() => {
    if (!playing) return;
    music.start(() => setStatus(NO_SOUND));
    const handleVisibility = () => music.setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      music.stop();
    };
  }, [playing, music]);

  useEffect(() => () => music.dispose(), [music]);

  const deps: ExamineDeps = { controller, music, openerRef, rootRef, setStatus };
  const handleClosePanel = () => {
    controller.closePanel(performance.now());
    setPanel(null);
    const opener = openerRef.current;
    (opener?.isConnected ? opener : rootRef.current)?.focus();
  };

  const takeOverPostNavigation = (post: RoomPost): boolean => {
    const stage = stageRef.current;
    const panel = panelRef.current;
    if (!stage || !panel || isReducedMotion()) return false;
    try {
      const push = () => router.push(`/blog/${post.id}/`);
      const result =
        panelKind === 'dream'
          ? playDreamOpen({ stage, panel, push })
          : playPostOpen({ stage, panel, title: post.title, push });
      return result !== 'unsupported';
    } catch (error) {
      warnOnce('post-open-start', `投稿を開く動きを見せずに移ります: ${String(error)}`);
      return false;
    }
  };

  const chatDeps: OpenChatDeps = { talkRef, chatInputRef, setChatExpanded };
  const handleChatExpandedChange = (expanded: boolean) => {
    if (expanded) {
      runExpandChat(chatDeps);
      return;
    }
    setChatExpanded(false);
    // たたんだら、ナビは話す姿をやめる（会話は続く。待っている返事も届く）
    controller.endTalk(performance.now());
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
          {near && <NearLabel near={near} />}
        </div>
        <fieldset className={styles.toolbar}>
          <legend className="sr-only">ナビへのお願い</legend>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.action}
              data-examine="desk"
              onClick={() => runExamine(deps, 'desk')}
            >
              パソコンをのぞく
            </button>
            <button
              type="button"
              className={styles.action}
              data-examine="shelf"
              onClick={() => runExamine(deps, 'shelf')}
            >
              本棚を眺める
            </button>
            <button
              type="button"
              className={styles.action}
              data-examine="bed"
              onClick={() => runExamine(deps, 'bed')}
            >
              ベッドで眠る
            </button>
            <button
              type="button"
              className={styles.action}
              data-examine="record"
              onClick={() => runExamine(deps, 'record')}
            >
              {playing ? 'レコードを止める' : 'レコードをかける'}
            </button>
            {/* ナビが出るまでは押せない（場所だけ取っておき、出たときにボタンの並びを動かさない）。描けなければ出さない */}
            {navi !== 'unsupported' && (
              <button
                type="button"
                className={styles.action}
                disabled={navi !== 'ready'}
                onClick={() => runOpenChat(chatDeps)}
              >
                ナビと話す
              </button>
            )}
            <Link
              className={styles.action}
              href={TOP_PATH}
              data-examine="door"
              onNavigate={(event) => {
                if (navi !== 'ready' || isReducedMotion()) return;
                event.preventDefault();
                // ドアを付けられない狭い部屋では、歩かずに出る
                if (controller.examine('door', performance.now()) === null)
                  leaveRoom(rootRef.current, () => router.push(TOP_PATH));
                else preloadExit();
              }}
            >
              部屋を出る
            </Link>
          </div>
        </fieldset>
        <div
          className={clsx(
            styles.hud,
            chatExpanded && navi !== 'unsupported' && styles.chatExpanded
          )}
        >
          {navi !== 'unsupported' && (
            <RoomChatLog
              ready={navi === 'ready'}
              expanded={chatExpanded}
              onExpandedChange={handleChatExpandedChange}
              onTalk={() => talkRef.current()}
              onFace={(event) => faces.request(event, performance.now())}
              anchors={anchors}
              panelOpen={panel !== null}
              logRef={chatLogRef}
              inputRef={chatInputRef}
              roomRef={rootRef}
            />
          )}
          <div className={styles.notes}>
            <p role="status" className={styles.status}>
              {status}
            </p>
            {/* キーボード・マウスの案内とタッチの案内を両方置き、CSS（pointer: coarse）で片方だけ出す（読み込み後に文が変わって動かない） */}
            <p id={hintId} className={styles.hint}>
              <span className={styles.hintFine}>
                ←→ で歩く・↑ で調べる・床や家具のクリックでも動きます。
              </span>
              <span className={styles.hintCoarse}>
                床や家具をタップすると、歩いて行って調べます。
              </span>
              {navi === 'unsupported'
                ? '上のボタンでも家具を調べられます'
                : '上のボタンでも、家具を調べたりナビと話したりできます'}
            </p>
          </div>
        </div>
      </section>
      {panel && (
        <RoomPanel
          kind={panel.kind}
          anchor={panel.anchor}
          posts={posts}
          pastPosts={pastPosts}
          skillGroups={skillGroups}
          panelRef={panelRef}
          takeOverPostNavigation={takeOverPostNavigation}
          onClose={handleClosePanel}
        />
      )}
    </>
  );
}
