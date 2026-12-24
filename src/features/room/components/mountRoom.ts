import {
  CHAT_PANEL_MARGIN,
  type ChatAnchor,
  type FaceController,
  type NaviPose,
  type RobotRenderer,
  sameChatAnchor,
  warnOnce,
  whenIdle,
} from '@/src/features/mascot';
import { BUBBLE_MAX_WIDTH, type NaviAnchorStore } from '@/src/features/room/components/naviAnchor';
import { talkSpot } from '@/src/features/room/libs/chatLogPlacement';
import { isEntering } from '@/src/features/room/libs/entrance';
import { highlightedFurniture } from '@/src/features/room/libs/highlight';
import { hitTest } from '@/src/features/room/libs/hitTest';
import { type FurnitureId, layoutRoom, type RoomLayout } from '@/src/features/room/libs/layout';
import type { RoomController, RoomPose } from '@/src/features/room/libs/roomController';
import { type RoomScale, roomScale } from '@/src/features/room/libs/roomScale';
import { type TimeOfDay, timeOfDayAt } from '@/src/features/room/libs/timeOfDay';
import type { ClockTime } from '@/src/features/room/renderer/paint';
import { RoomArt } from '@/src/features/room/renderer/RoomArt';
import type { Theme } from '@/src/features/theme';
import type { RoomPanelKind } from '@/src/features/room/types';
import { jstClockOf } from '@/src/libs/date/formatJstDate';

/** ナビの絵の大きさ（CSS px の名目。部屋では画面の幅によらず 40 ドットで、1 ドットは部屋と同じ大きさ） */
const NAVI_SIZE = 80;
/** ナビのキャンバスの 1 辺のドット数 */
export const NAVI_CELLS = 40;
/** 部屋を進める間隔（15fps） */
const FRAME_MS = 1000 / 15;
/** 時計の 1 分（日本時間の分の変わり目は、UTC の分の変わり目と同じ） */
const MINUTE_MS = 60_000;
/** 話すときに、チャットログとナビ・頭の上の吹き出しのあいだに空ける幅（CSS px） */
const TALK_GAP = 8;
/** 頭の上の吹き出しのために空けておく高さ（CSS px。5 行の返事としっぽが入る） */
const BUBBLE_ROOM = 150;
const SLEEPING = 'ナビは眠っています。歩かせると起きます。';
const LISTENING = 'レコードが流れています。もう一度押すと止まります。';

/** ナビを描けるか（three の読み込み待ち・描ける・WebGL2 が使えない） */
export type NaviState = 'loading' | 'ready' | 'unsupported';
export type PanelState = { kind: RoomPanelKind; anchor: ChatAnchor } | null;

/** ナビが前に立っている家具と、案内（「↑ のぞく」など）を出す位置（家具の上の真ん中。stage の左上からの CSS px） */
export type NearFurniture = { id: FurnitureId; x: number; y: number } | null;

export type RoomElements = {
  /** 部屋（フォーカスを受け、data-room-state などを書く） */
  root: HTMLElement;
  /** 部屋の絵とナビ。クリックを受ける */
  stage: HTMLElement;
  art: HTMLCanvasElement;
  navi: HTMLElement;
  naviCanvas: HTMLCanvasElement;
};

export type RoomHooks = {
  controller: RoomController;
  hasDreams: boolean;
  /** ナビの今の位置（頭の上の吹き出しが読む） */
  anchors: NaviAnchorStore;
  faces: FaceController;
  /** useMascotFaces が同期済みのテーマ（同期前は null） */
  syncedTheme: () => Theme | null;
  /** 開いている吹き出しの要素（閉じるときに中のフォーカスを部屋へ戻すため） */
  panel: () => HTMLElement | null;
  /** チャットログの要素（ナビがログの横へ出てくる・ナビを描けずに外すとき、中のフォーカスを部屋へ戻すため） */
  chatLog: () => HTMLElement | null;
  /** ナビに話しかける（チャットログを開いて、入力欄へフォーカスを移す） */
  openChat: () => void;
  /** 家具を調べる（null なら立っている場所の家具） */
  examine: (id: FurnitureId | null) => void;
  setStatus: (status: string) => void;
  setPanel: (panel: PanelState) => void;
  setNear: (near: NearFurniture) => void;
  setNavi: (navi: NaviState) => void;
  /** レコードをかけた・止めた */
  setPlaying: (playing: boolean) => void;
  /** ナビがドアから出ていった */
  leave: () => void;
  setRenderer: (renderer: RobotRenderer | null) => void;
};

export type MountedRoom = {
  /** ナビに話す姿をさせる（チャットログを開いた・入力欄を押した・打ち始めた・送った） */
  talk: () => void;
  dispose: () => void;
};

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

/** 部屋の姿を、レンダラーが描く姿にする（位置は入れ物ごと動かすので、ずれは 0） */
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

/** dataset の値が変わったときだけ書く */
const writeData = (el: HTMLElement, key: string, value: string) => {
  if (el.dataset[key] !== value) el.dataset[key] = value;
};

/**
 * 部屋を動かす。15fps のループで RoomController を進めて部屋の絵（RoomArt）とナビの位置を書き、
 * キー・クリック・ポインター・画面の大きさ・テーマ・動きを減らす設定の変化を受ける。
 * ナビ（RobotRenderer）は three が大きいので、ブラウザが空いてから読み込む
 */
export function mountRoom(el: RoomElements, hooks: RoomHooks): MountedRoom {
  const { root, stage } = el;
  const { controller } = hooks;
  const art = new RoomArt(el.art);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = reducedMotion.matches;
  let theme = readTheme();
  let renderer: RobotRenderer | null = null;
  let naviState: NaviState = 'loading';
  let disposed = false;
  // 1 ドットの大きさと部屋の大きさ・位置（roomScale）。大きい画面では、部屋のドットを増やさずに拡大する
  let dpr = window.devicePixelRatio || 1;
  let scale: RoomScale = roomScale(1, 1, dpr);
  let dotCss = scale.dotCss;
  let layout: RoomLayout = layoutRoom(1, 1);
  let stageRect = stage.getBoundingClientRect();
  // 画面の大きさ。毎フレーム transform を書いた直後に読むとレイアウトをやり直させるため、measure で覚えておく
  let viewportW = 0;
  let viewportH = 0;
  // 日本時間の時刻と時間帯。Intl での整形は重いので、分が変わったとき（とタブが見えるようになったとき）だけ読む
  let clock: ClockTime = { hour: 0, minute: 0 };
  let time: TimeOfDay = 'day';
  let nextMinuteAt = Number.NEGATIVE_INFINITY;
  let pose: RoomPose | null = null;
  let naviLeft = Number.NaN;
  let naviTop = Number.NaN;
  /** ナビのキャンバスの左上（部屋のドット）。部屋の明かりをナビのドットで引くため */
  let naviDot = { x: 0, y: 0 };
  /** 座っているときに切り取っている、ナビの入れ物の下の高さ（CSS px） */
  let naviCut = 0;
  let shownPanel: PanelState = null;
  let lastState = '';
  let playing = false;
  let gone = false;
  let shownNear: NearFurniture = null;
  /** 部屋の絵の上にあるマウスの位置（部屋のドット）。指すものは、ナビが動くので毎フレーム調べる */
  let mouseDot: { x: number; y: number } | null = null;
  /** マウス・フォーカスのある操作のボタンの家具 */
  let hoveredButton: FurnitureId | null = null;
  let focusedButton: FurnitureId | null = null;

  const measure = () => {
    stageRect = stage.getBoundingClientRect();
    viewportW = document.documentElement.offsetWidth;
    viewportH = window.innerHeight;
    scale = roomScale(stageRect.width, stageRect.height, window.devicePixelRatio || 1);
    dotCss = scale.dotCss;
    layout = layoutRoom(scale.width, scale.height);
    // 1 ドットを整数のデバイスピクセルにする（キャンバスは 1 ドット = 1 画素で、CSS で拡大する）。
    // キャンバスは描く範囲全体を覆い、部屋は真ん中（origin）に、まわりは断面の斜線で描く
    el.art.style.width = `${scale.fullWidth * dotCss}px`;
    el.art.style.height = `${scale.fullHeight * dotCss}px`;
    renderer?.setPxPerDot(scale.pxPerDot);
    naviLeft = Number.NaN;
    mouseDot = null;
  };

  /** 画面の座標を部屋のドットにする */
  const toDot = (event: MouseEvent, rect: DOMRect) => ({
    x: (event.clientX - rect.left) / dotCss - scale.originX,
    y: (event.clientY - rect.top) / dotCss - scale.originY,
  });

  /**
   * ナビの入れ物を、足の線が床・座面・マットレスにそろう位置へ動かす（部屋のドットにそろえる）。
   * 椅子に座っているときは、背もたれより下の体を切り取る（背もたれは部屋の絵にあるので、体の手前に見える）
   */
  const placeNavi = (p: RoomPose) => {
    const foot = renderer?.footLine() ?? Math.round(NAVI_CELLS * 0.9);
    naviDot = { x: p.x - NAVI_CELLS / 2, y: p.footY - foot };
    const left = (scale.originX + naviDot.x) * dotCss;
    const top = (scale.originY + naviDot.y) * dotCss;
    // キャンバスの下端から背もたれの上端まで
    const cut =
      p.coverY === null ? 0 : Math.max(0, p.footY - foot + NAVI_CELLS - p.coverY) * dotCss;
    if (cut !== naviCut) {
      naviCut = cut;
      el.navi.style.clipPath = cut > 0 ? `inset(0 0 ${cut}px 0)` : '';
    }
    if (left === naviLeft && top === naviTop) return;
    naviLeft = left;
    naviTop = top;
    el.navi.style.transform = `translate(${left}px, ${top}px)`;
    renderer?.setBase(left, -top);
  };

  /** 吹き出しを置く元（ナビのキャンバスの左下。画面の左・下から） */
  const anchorNow = (): ChatAnchor => {
    const size = NAVI_CELLS * dotCss;
    return {
      x: stageRect.left + naviLeft,
      y: viewportH - (stageRect.top + naviTop + size),
      size,
      viewport: { w: viewportW, h: viewportH - Math.max(0, stageRect.top) },
    };
  };

  /** ナビと頭の上の吹き出しが、チャットログ（動かせる）に重ならずに話せる x（部屋のドット）。今の場所で話すなら null */
  const clearOfChatLog = (): number | null => {
    const log = hooks.chatLog()?.getBoundingClientRect();
    if (!log || !pose) return null;
    const dotX = (css: number) => (css - stageRect.left) / dotCss - scale.originX;
    const dotY = (css: number) => (css - stageRect.top) / dotCss - scale.originY;
    return talkSpot({
      x: pose.x,
      minX: layout.minX,
      maxX: layout.maxX,
      top: layout.walkY - NAVI_CELLS - BUBBLE_ROOM / dotCss,
      bottom: layout.walkY,
      halfWidth: NAVI_CELLS / 2,
      bubble: {
        width: Math.min(BUBBLE_MAX_WIDTH, viewportW - CHAT_PANEL_MARGIN * 2) / dotCss,
        min: dotX(CHAT_PANEL_MARGIN),
        max: dotX(viewportW - CHAT_PANEL_MARGIN),
      },
      gap: TALK_GAP / dotCss,
      log: {
        left: dotX(log.left),
        right: dotX(log.right),
        top: dotY(log.top),
        bottom: dotY(log.bottom),
      },
    });
  };

  /** 状態の変わり目で、眠ったことを知らせる（起きたら消す） */
  const announce = (state: RoomPose['state']) => {
    if (state === lastState) return;
    if (state === 'sleeping') hooks.setStatus(SLEEPING);
    else if (lastState === 'sleeping' && !playing) hooks.setStatus('');
    lastState = state;
  };

  /** 吹き出しを開く・閉じる・ナビに付いて動かす */
  const syncPanel = (p: RoomPose, anchor: ChatAnchor) => {
    const next: PanelState = p.panel ? { kind: p.panel, anchor } : null;
    const changed =
      next?.kind !== shownPanel?.kind ||
      // 閉じるボタン・Escape は Room が先に閉じるので、次のフレームまでに調べ直すと shownPanel と実際がずれる
      (next && !hooks.panel()) ||
      (next && shownPanel && !sameChatAnchor(next.anchor, shownPanel.anchor));
    if (changed) {
      // 操作で吹き出しが閉じたとき、フォーカスが中にあれば部屋へ戻す（body に落とさない）
      if (!next && hooks.panel()?.contains(document.activeElement)) root.focus();
      shownPanel = next;
      hooks.setPanel(next);
    }
    writeData(root, 'roomPanel', p.panel ?? 'none');
  };

  /** 前に立っている家具の案内を出す・消す */
  const syncNear = (p: RoomPose) => {
    const f = layout.furniture.find((item) => item.id === p.near);
    const next: NearFurniture = f
      ? {
          id: f.id,
          x: (scale.originX + f.x + f.width / 2) * dotCss,
          y: (scale.originY + f.y) * dotCss,
        }
      : null;
    if (next?.id === shownNear?.id && next?.x === shownNear?.x && next?.y === shownNear?.y) return;
    shownNear = next;
    hooks.setNear(next);
  };

  const isNaviVisible = (p: RoomPose): boolean => naviState === 'ready' && !p.gone;

  /** マウスが指している家具。押せるもの（家具・ナビ）の上だけ、カーソルを指の形にする */
  const syncPointer = (p: RoomPose): FurnitureId | null => {
    const hit = mouseDot && hitTest(layout, p, mouseDot.x, mouseDot.y, isNaviVisible(p));
    writeData(stage, 'pointing', hit && hit.kind !== 'walk' ? 'true' : 'false');
    return hit?.kind === 'examine' ? hit.id : null;
  };

  /** レコードをかける・止める */
  const syncMusic = (p: RoomPose) => {
    const next = p.using === 'record';
    if (next === playing) return;
    playing = next;
    hooks.setPlaying(next);
    hooks.setStatus(next ? LISTENING : '');
  };

  /** ドアから出ていったら、ナビを隠してページを移る */
  const syncGone = (p: RoomPose) => {
    if (p.gone === gone) return;
    gone = p.gone;
    el.navi.style.visibility = gone ? 'hidden' : '';
    if (gone) hooks.leave();
  };

  const readClock = (epoch: number) => {
    clock = jstClockOf(epoch);
    time = timeOfDayAt(clock.hour);
    nextMinuteAt = epoch - (epoch % MINUTE_MS) + MINUTE_MS;
  };

  const step = (now: number) => {
    const epoch = Date.now();
    if (epoch >= nextMinuteAt) readClock(epoch);
    const p = controller.update(now, {
      layout,
      instant: reduced || naviState !== 'ready',
      night: time === 'night',
      hasDreams: hooks.hasDreams,
    });
    pose = p;
    placeNavi(p);
    const anchor = anchorNow();
    hooks.anchors.publish(anchor);
    writeData(root, 'roomState', p.state);
    writeData(root, 'naviX', String(p.x));
    writeData(root, 'time', time);
    syncMusic(p);
    announce(p.state);
    syncPanel(p, anchor);
    syncNear(p);
    const highlighted = highlightedFurniture(p, [syncPointer(p), hoveredButton, focusedButton]);
    writeData(root, 'roomHighlight', highlighted.join(' ') || 'none');
    syncGone(p);
    const live = { ...clock, playing, doorOpen: p.using === 'door' };
    art.draw(layout, scale, { theme, time }, reduced ? null : now / 1000, live, highlighted);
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

  const handleKeyDown = (event: KeyboardEvent) => {
    const now = performance.now();
    controller.activity(now);
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    // 部屋（か、何もフォーカスしていないとき）と、部屋の中のボタン（操作のボタンと、チャットログをたたむボタン。
    // 押したあと・吹き出しを閉じたあとにフォーカスが残る）で受ける。
    // ボタンとリンクの Enter・Space はそのまま。吹き出しの中のリンクや、チャットログの入力欄はそのまま
    const onRoom = event.target === root || event.target === document.body;
    const onButton =
      event.target instanceof Element &&
      event.target.matches('button, [data-examine]') &&
      root.contains(event.target);
    if (!onRoom && !onButton) return;
    if (event.key === 'Escape' && playing) {
      event.preventDefault();
      controller.closePanel(now);
      return;
    }
    const dir = keyDir(event.key);
    if (dir) {
      event.preventDefault();
      // すぐ移る（動きを減らす設定・ナビを描けない）ときは、押し続けても 1 回押すごとに 1 歩だけ動く
      if (event.repeat && (reduced || naviState !== 'ready')) return;
      hooks.setStatus('');
      controller.press(dir, now);
      return;
    }
    if (event.key === 'ArrowUp' || (onRoom && (event.key === 'Enter' || event.key === ' '))) {
      event.preventDefault();
      if (!event.repeat) hooks.examine(null);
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
  const handleStagePointerMove = (event: PointerEvent) => {
    // 指には「合わせる」が無い（タップのたびに一瞬光らせない）
    if (event.pointerType !== 'touch') mouseDot = toDot(event, stageRect);
  };
  const handleStagePointerLeave = () => {
    mouseDot = null;
  };
  /** 操作のボタン（data-examine）の家具 */
  const buttonFurniture = (target: EventTarget | null): FurnitureId | null => {
    const id = target instanceof HTMLElement ? target.dataset.examine : undefined;
    return layout.furniture.find((f) => f.id === id)?.id ?? null;
  };
  const handlePointerOver = (event: PointerEvent) => {
    hoveredButton = event.pointerType === 'touch' ? null : buttonFurniture(event.target);
  };
  const handlePointerLeave = () => {
    hoveredButton = null;
  };
  const handleFocusIn = (event: FocusEvent) => {
    // リングの出るフォーカスだけ（ボタンをクリックしたあとに縁取りを残さない）
    const visible = event.target instanceof Element && event.target.matches(':focus-visible');
    focusedButton = visible ? buttonFurniture(event.target) : null;
  };
  const handleFocusOut = () => {
    focusedButton = null;
  };
  const handleClick = (event: MouseEvent) => {
    // ドアから出ていく途中は受けない（素早い 2 回押しの 2 回目で、出るのを取り消さないように）
    if (!pose || (pose.state === 'leaving' && !pose.gone)) return;
    // 案内（「タップでのぞく」など）の文字は家具の外側（上）にあるので、当たり判定より先に見る
    if (shownNear && event.target instanceof Element && event.target.closest('[data-near]')) {
      hooks.examine(shownNear.id);
      return;
    }
    const dot = toDot(event, stage.getBoundingClientRect());
    const hit = hitTest(layout, pose, dot.x, dot.y, isNaviVisible(pose));
    hooks.setStatus('');
    if (hit.kind === 'navi') {
      hooks.openChat();
    } else if (hit.kind === 'examine') {
      hooks.examine(hit.id);
    } else {
      controller.walkTo(hit.x, performance.now());
    }
  };
  const handleResize = () => {
    const previousDpr = dpr;
    measure();
    // dpr が変わったら、ナビのキャンバスの CSS の大きさ（ドット × デバイスピクセル ÷ dpr）も決め直す
    dpr = window.devicePixelRatio || 1;
    if (renderer && dpr !== previousDpr) renderer.setSize(NAVI_SIZE);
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
  const handleVisibility = () => {
    if (document.visibilityState === 'visible') readClock(Date.now());
  };
  const resizeObserver = new ResizeObserver(handleResize);
  resizeObserver.observe(stage);

  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', handleBlur);
  window.addEventListener('pointermove', handlePointerMove, { passive: true });
  window.addEventListener('resize', handleResize);
  stage.addEventListener('click', handleClick);
  stage.addEventListener('pointermove', handleStagePointerMove, { passive: true });
  stage.addEventListener('pointerleave', handleStagePointerLeave);
  root.addEventListener('pointerover', handlePointerOver);
  root.addEventListener('pointerleave', handlePointerLeave);
  root.addEventListener('focusin', handleFocusIn);
  root.addEventListener('focusout', handleFocusOut);
  reducedMotion.addEventListener('change', handleReducedMotion);
  document.addEventListener('visibilitychange', handleVisibility);

  const setNaviState = (next: NaviState) => {
    naviState = next;
    root.dataset.navi = next;
    // 話す相手がいないので、チャットログは出さない。フォーカスが中にあれば部屋へ移す（body に落とさない）
    if (next === 'unsupported') {
      controller.endTalk(performance.now());
      if (hooks.chatLog()?.contains(document.activeElement)) root.focus();
    }
    hooks.setNavi(next);
  };
  root.dataset.navi = 'loading';
  const loadNavi = () => {
    // バレル（@/src/features/mascot）は型だけを出す。値を経由すると three が部屋のチャンクに入り、先に読み込まれるため、モジュールを直接 import() する
    import('@/src/features/mascot/renderer/RobotRenderer')
      .then(({ RobotRenderer }) => {
        if (disposed) return;
        const created = RobotRenderer.create(el.naviCanvas, {
          size: NAVI_SIZE,
          // 部屋と同じ大きさのドットで描く（部屋を拡大すると、ナビも同じだけ大きくなる）
          pxPerDot: scale.pxPerDot,
          theme: hooks.syncedTheme() ?? readTheme(),
          reducedMotion: reduced,
          faces: hooks.faces,
          onFaceChange: (face) => {
            el.navi.dataset.face = face;
          },
          // 状態機械を進めるのは部屋のループだけ。レンダラーは直近の姿を描く（マウント時に 1 回進めてあるので null にならない）
          pose: () => (pose ? toNaviPose(pose) : STILL_POSE),
          // ダークのテーマでは、ナビの体にも立っている場所の部屋の明かりを掛ける（部屋と同じ明かり・同じディザ）。
          // ライトのテーマは、部屋の夕方・夜の色みがあっても、ナビは今までどおりの明るさで描く
          light: () => {
            const sample = theme === 'dark' ? art.lightAt() : null;
            if (!sample) return null;
            const { x, y } = naviDot;
            return (col, row) => sample(x + col, y + row);
          },
        });
        if (!created) {
          setNaviState('unsupported');
          return;
        }
        renderer = created;
        hooks.setRenderer(created);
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
  };
  // three は大きいので、ブラウザが空いてから読み込む（部屋の絵とボタンは先に使える）。
  // ドアから入ったときは three を読み込み済みで、重ね絵がナビを待っているので、すぐに作る
  let cancelIdle = () => {};
  if (isEntering()) loadNavi();
  else cancelIdle = whenIdle(loadNavi);

  return {
    talk: () => controller.talk(performance.now(), clearOfChatLog()),
    dispose: () => {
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
      stage.removeEventListener('pointermove', handleStagePointerMove);
      stage.removeEventListener('pointerleave', handleStagePointerLeave);
      root.removeEventListener('pointerover', handlePointerOver);
      root.removeEventListener('pointerleave', handlePointerLeave);
      root.removeEventListener('focusin', handleFocusIn);
      root.removeEventListener('focusout', handleFocusOut);
      reducedMotion.removeEventListener('change', handleReducedMotion);
      document.removeEventListener('visibilitychange', handleVisibility);
      renderer?.dispose();
      hooks.setRenderer(null);
    },
  };
}
