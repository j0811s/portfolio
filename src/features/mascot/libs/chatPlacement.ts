import type { CSSProperties } from 'react';
import type { Viewport } from './placement';

/** チャット欄を置く元になる、マスコットの位置と画面の大きさ */
export type ChatAnchor = {
  /** キャンバスの左下。画面の左・下からの距離（CSS px。家 + フッターの持ち上げ） */
  x: number;
  y: number;
  /** キャンバスの CSS の大きさ */
  size: number;
  /** マスコットが動ける画面（幅はスクロールバーの溝を除き、高さはヘッダーに覆われた分を除く） */
  viewport: Viewport;
};

/** チャット欄の位置と大きさ（CSS px） */
export type ChatPlacement = {
  /** 画面の左からの距離 */
  left: number;
  width: number;
  maxHeight: number;
  /**
   * 縦の位置。y は画面の下からの距離。
   * bottom なら欄の下端を y に置いて上へ伸ばし、top なら欄の上端を y に置いて下へ伸ばす
   */
  edge: 'bottom' | 'top';
  y: number;
  /** マスコットの上に置いたとき、吹き出しのしっぽの位置（欄の左からの距離）。上でなければ null */
  tailX: number | null;
};

/** 画面の端からあける余白 */
export const CHAT_PANEL_MARGIN = 12;
/** マスコットとチャット欄のあいだ（上に置いたときは、吹き出しのしっぽが入る） */
const GAP = 12;
/** 欄の幅の上限（画面が狭いときは、左右の余白を除いた幅） */
const MAX_WIDTH = 320;
/** この高さが入るところを選ぶ（見出し・数件の発言・入力欄が見える高さ） */
const MIN_HEIGHT = 220;
/** しっぽを欄の角から離す距離（角丸にかからないように） */
const TAIL_INSET = 24;

/** 欄の幅の上限と、上に置くのに要る高さ */
export type ChatPanelSize = { maxWidth: number; minHeight: number };

const CHAT_PANEL_SIZE: ChatPanelSize = { maxWidth: MAX_WIDTH, minHeight: MIN_HEIGHT };

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

/**
 * チャット欄を置く場所を決める。
 *
 * マスコットの上（頭の上の吹き出し）に置き、minHeight が入らなければ横（右、入らなければ左）に、
 * それも入らなければ下に置く。どこにも minHeight が入らない（背の低い画面）ときは、いちばん高さのとれる場所にする。
 * 欄は画面の内側（ヘッダーの下）に収め、高さが足りない分は欄の中でスクロールする
 */
export function placeChatPanel(
  anchor: ChatAnchor,
  { maxWidth, minHeight }: ChatPanelSize = CHAT_PANEL_SIZE
): ChatPlacement {
  const { w, h } = anchor.viewport;
  const width = Math.max(0, Math.min(maxWidth, w - CHAT_PANEL_MARGIN * 2));
  const center = anchor.x + anchor.size / 2;
  const centeredLeft = clamp(center - width / 2, CHAT_PANEL_MARGIN, w - CHAT_PANEL_MARGIN - width);
  // マスコットの上端（画面の下から）
  const top = anchor.y + anchor.size;

  const aboveY = top + GAP;
  const above: ChatPlacement = {
    left: centeredLeft,
    width,
    maxHeight: Math.max(0, h - CHAT_PANEL_MARGIN - aboveY),
    edge: 'bottom',
    y: aboveY,
    tailX: clamp(center - centeredLeft, TAIL_INSET, width - TAIL_INSET),
  };

  // 横に置くときは、欄の上端をマスコットの上端にそろえて下へ伸ばす
  const besideY = Math.min(top, h - CHAT_PANEL_MARGIN);
  const besideLeft =
    anchor.x + anchor.size + GAP + width <= w - CHAT_PANEL_MARGIN
      ? anchor.x + anchor.size + GAP
      : anchor.x - GAP - width >= CHAT_PANEL_MARGIN
        ? anchor.x - GAP - width
        : null;
  const beside: ChatPlacement | null =
    besideLeft === null
      ? null
      : {
          left: besideLeft,
          width,
          maxHeight: Math.max(0, besideY - CHAT_PANEL_MARGIN),
          edge: 'top',
          y: besideY,
          tailX: null,
        };

  const belowY = Math.min(anchor.y - GAP, h - CHAT_PANEL_MARGIN);
  const below: ChatPlacement = {
    left: centeredLeft,
    width,
    maxHeight: Math.max(0, belowY - CHAT_PANEL_MARGIN),
    edge: 'top',
    y: belowY,
    tailX: null,
  };

  const candidates = [above, beside, below].filter((c): c is ChatPlacement => c !== null);
  return (
    candidates.find((c) => c.maxHeight >= minHeight) ??
    candidates.reduce((best, c) => (c.maxHeight > best.maxHeight ? c : best))
  );
}

/** 同じ位置・大きさか（同じなら React の state を置き換えない） */
export const sameChatAnchor = (a: ChatAnchor, b: ChatAnchor): boolean =>
  a.x === b.x &&
  a.y === b.y &&
  a.size === b.size &&
  a.viewport.w === b.viewport.w &&
  a.viewport.h === b.viewport.h;

/**
 * 位置をスタイルにする。top のときは、画面の下からの距離を上からの距離に直す（fixed の 100% は画面の高さ）。
 * チャット欄（MascotChat）とナビの部屋の吹き出し（RoomPanel）が使う
 */
export const placementStyle = (p: ChatPlacement): CSSProperties => ({
  left: `${p.left}px`,
  width: `${p.width}px`,
  maxHeight: `${p.maxHeight}px`,
  ...(p.edge === 'bottom' ? { bottom: `${p.y}px` } : { top: `calc(100% - ${p.y}px)` }),
  ...(p.tailX === null ? {} : { '--tail-x': `${p.tailX}px` }),
});
