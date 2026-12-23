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
import {
  MascotChat,
  MascotChatBridge,
  type RobotRenderer,
  useMascotFaces,
} from '@/src/features/mascot';
import {
  closeChat,
  mountRoom,
  type NaviState,
  type PanelState,
} from '@/src/features/room/components/mountRoom';
import { RoomPanel } from '@/src/features/room/components/RoomPanel';
import type { FurnitureId } from '@/src/features/room/libs/layout';
import { RoomController } from '@/src/features/room/libs/roomController';
import styles from '@/src/features/room/styles/Room.module.css';
import type { RoomPost, RoomSkillGroup } from '@/src/features/room/types';

const NOTHING_HERE = 'ここには調べるものがありません。家具の前で調べてください。';

type RoomProps = {
  posts: readonly RoomPost[];
  skillGroups: readonly RoomSkillGroup[];
};

const closedOnServer = () => null;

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
 * - 部屋の絵（RoomArt）と状態機械（RoomController）は、mountRoom の 15fps のループで進める
 * - ナビは RobotRenderer（マスコットと同じ）で描き、three はブラウザが空いてから読み込む。WebGL2 が使えなければナビを隠す
 * - 吹き出し（パソコン・本棚）とチャット欄は、ナビの頭の上に置く
 */
export function Room({ posts, skillGroups }: RoomProps) {
  const rootRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLFieldSetElement>(null);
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
    const toolbar = toolbarRef.current;
    const art = artRef.current;
    const navi = naviRef.current;
    const naviCanvas = naviCanvasRef.current;
    if (!root || !stage || !toolbar || !art || !navi || !naviCanvas) return;
    const deps: ExamineDeps = { controller, chat, openerRef, rootRef, setStatus };
    return mountRoom(
      { root, stage, toolbar, art, navi, naviCanvas },
      {
        controller,
        chat,
        faces,
        syncedTheme: () => syncedThemeRef.current,
        panel: () => panelRef.current,
        examine: (id) => runExamine(deps, id),
        setStatus,
        setPanel,
        setNavi,
        setRenderer: (renderer) => {
          rendererRef.current = renderer;
        },
      }
    );
  }, [controller, chat, faces, syncedThemeRef]);

  const deps: ExamineDeps = { controller, chat, openerRef, rootRef, setStatus };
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
        <fieldset ref={toolbarRef} className={styles.toolbar}>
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
            <button type="button" className={styles.action} onClick={() => runExamine(deps, 'bed')}>
              ベッドで眠る
            </button>
            {/* ナビが出るまでは押せない（場所だけ取っておき、出たときにボタンの並びを動かさない）。描けなければ出さない */}
            {navi !== 'unsupported' && (
              <button
                type="button"
                className={styles.action}
                disabled={navi !== 'ready'}
                onClick={chat.open}
              >
                ナビと話す
              </button>
            )}
          </div>
        </fieldset>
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
          onClose={() => closeChat(chat, rootRef.current ?? document.body)}
        />
      )}
    </>
  );
}
