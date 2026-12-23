import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';
import { fitInRoom, type Point } from '@/src/features/room/libs/chatLogPlacement';

/** これより短い動きはクリック（開く・たたむ）として扱う（CSS px） */
const DRAG_START_PX = 4;
/** Shift+矢印キー 1 回で動かす幅（CSS px） */
const KEY_STEP_PX = 24;

const KEY_DIRECTIONS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** つかんだときのポインターの位置と、ログの左上 */
type Grab = { pointerId: number; from: Point; corner: Point; moved: boolean };

type ChatLogDragOptions = {
  logRef: RefObject<HTMLElement | null>;
  roomRef: RefObject<HTMLElement | null>;
  expanded: boolean;
};

/**
 * チャットログを、見出しをつかんで部屋の中だけで動かす。戻り値の handleProps を見出しのボタンに渡す。
 *
 * 位置は「部屋の左上から見た、ログの左上」で持つ（開閉や、下に積む案内の文の出入りで CSS の置き場所が動いても、見出しを動かさないため）。
 * 動かすたびに会話の行を描き直さないよう、state にせず transform を直接書く
 */
export function useChatLogDrag({ logRef, roomRef, expanded }: ChatLogDragOptions) {
  /** 置きたい左上。null なら CSS の置き場所（右下）のまま */
  const wantedRef = useRef<Point | null>(null);
  /** 部屋に収めた、今の左上 */
  const shownRef = useRef<Point>({ x: 0, y: 0 });
  /** 今書いてある transform */
  const offsetRef = useRef<Point>({ x: 0, y: 0 });
  const grabRef = useRef<Grab | null>(null);
  /** 最後に押してから動かしたか（離したあとの click で開閉しないため） */
  const draggedRef = useRef(false);
  const expandedRef = useRef(expanded);
  const placeRef = useRef(() => {
    const log = logRef.current;
    const room = roomRef.current?.getBoundingClientRect();
    if (!log || !room) return;
    const rect = log.getBoundingClientRect();
    const offset = offsetRef.current;
    // transform が無いときの左上（CSS の置き場所）
    const base = { x: rect.left - offset.x - room.left, y: rect.top - offset.y - room.top };
    const shown = fitInRoom(wantedRef.current ?? base, rect, room);
    shownRef.current = shown;
    const next = { x: shown.x - base.x, y: shown.y - base.y };
    if (next.x === offset.x && next.y === offset.y) return;
    offsetRef.current = next;
    log.style.transform = `translate(${next.x}px, ${next.y}px)`;
  });

  // 開閉で大きさが変わったら、描く前に置き直す（ナビが出てくる場所も、このあとログの位置を測って決める）
  useLayoutEffect(() => {
    // たたんだら、見出しを開いていたときの左上に残す
    if (expandedRef.current && !expanded) wantedRef.current = shownRef.current;
    expandedRef.current = expanded;
    placeRef.current();
  }, [expanded]);

  useEffect(() => {
    const observer = new ResizeObserver(() => placeRef.current());
    // 狭い画面では、下に積む案内の文の高さが変わると CSS の置き場所が動くので、入れ物（parentElement）も見る
    for (const el of [logRef.current, logRef.current?.parentElement, roomRef.current]) {
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [logRef, roomRef]);

  // 画面の向きが変わると、置いた場所がボタンなどに重なりうるので、CSS の置き場所（右下）に戻す
  useEffect(() => {
    const portrait = window.matchMedia('(orientation: portrait)');
    const reset = () => {
      // つかんでいる最中なら離す（続きの move が、向きが変わる前の場所へ戻さないように）
      grabRef.current = null;
      logRef.current
        ?.querySelector<HTMLElement>('[data-dragging]')
        ?.removeAttribute('data-dragging');
      wantedRef.current = null;
      placeRef.current();
    };
    portrait.addEventListener('change', reset);
    return () => portrait.removeEventListener('change', reset);
  }, [logRef]);

  const moveTo = (corner: Point) => {
    wantedRef.current = corner;
    placeRef.current();
  };

  const release = (event: PointerEvent<HTMLElement>) => {
    const grab = grabRef.current;
    if (grab?.pointerId !== event.pointerId) return;
    grabRef.current = null;
    // 部屋の外まで引っぱった分は捨てる（見えている場所に置いたことにする）
    if (grab.moved) wantedRef.current = shownRef.current;
    delete event.currentTarget.dataset.dragging;
  };

  const handleProps = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0 || !event.isPrimary) return;
      draggedRef.current = false;
      event.currentTarget.setPointerCapture(event.pointerId);
      grabRef.current = {
        pointerId: event.pointerId,
        from: { x: event.clientX, y: event.clientY },
        corner: shownRef.current,
        moved: false,
      };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const grab = grabRef.current;
      if (grab?.pointerId !== event.pointerId) return;
      // ウィンドウの切り替えなどで up が届かなかった。ボタンを離したまま付いてこないように終える
      if (event.buttons === 0) {
        release(event);
        return;
      }
      const dx = event.clientX - grab.from.x;
      const dy = event.clientY - grab.from.y;
      if (!grab.moved && Math.hypot(dx, dy) < DRAG_START_PX) return;
      grab.moved = true;
      draggedRef.current = true;
      event.currentTarget.dataset.dragging = 'true';
      moveTo({ x: grab.corner.x + dx, y: grab.corner.y + dy });
    },
    onPointerUp: release,
    onPointerCancel: release,
    onLostPointerCapture: release,
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const direction = KEY_DIRECTIONS[event.key];
      if (!direction || !event.shiftKey) return;
      // 部屋の矢印キー（ナビを歩かせる）には渡さない
      event.preventDefault();
      event.stopPropagation();
      const { x, y } = shownRef.current;
      moveTo({ x: x + direction.x * KEY_STEP_PX, y: y + direction.y * KEY_STEP_PX });
      wantedRef.current = shownRef.current;
    },
  };

  /** 動かしたあとに届く click か。キーボード・支援技術の click（detail が 0）は、いつも開閉として扱う */
  const isDragClick = (event: MouseEvent): boolean => event.detail > 0 && draggedRef.current;

  return { handleProps, isDragClick };
}
