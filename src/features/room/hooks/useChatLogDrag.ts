import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';
import { fitInRoom, type Offset } from '@/src/features/room/libs/chatLogPlacement';

/** これより短い動きはクリック（開く・たたむ）として扱う（CSS px） */
const DRAG_START_PX = 4;
/** Shift+矢印キー 1 回で動かす幅（CSS px） */
const KEY_STEP_PX = 24;

const KEY_DIRECTIONS: Record<string, Offset> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

type Grab = { pointerId: number; from: Offset; start: Offset; moved: boolean };

type ChatLogDragOptions = {
  logRef: RefObject<HTMLElement | null>;
  roomRef: RefObject<HTMLElement | null>;
  expanded: boolean;
};

/**
 * チャットログを、見出しをつかんで部屋の中だけで動かす。戻り値の handleProps を見出しのボタンに渡す。
 *
 * 位置は CSS の置き場所（右下）からのずれで持ち、transform を直接書く（動かすたびに会話の行を描き直さないため）。
 * 置きたい位置（wanted）と、部屋に収めた位置（applied）を分けて持つ。開いて収まらなくなっても、たたむと置いた場所に戻る
 */
export function useChatLogDrag({ logRef, roomRef, expanded }: ChatLogDragOptions) {
  const wantedRef = useRef<Offset>({ x: 0, y: 0 });
  const appliedRef = useRef<Offset>({ x: 0, y: 0 });
  const grabRef = useRef<Grab | null>(null);
  /** 最後に押してから動かしたか（離したあとの click で開閉しないため） */
  const draggedRef = useRef(false);
  const applyRef = useRef(() => {
    const log = logRef.current;
    const room = roomRef.current;
    if (!log || !room) return;
    const now = log.getBoundingClientRect();
    const { x, y } = appliedRef.current;
    const base = {
      left: now.left - x,
      right: now.right - x,
      top: now.top - y,
      bottom: now.bottom - y,
    };
    const next = fitInRoom(wantedRef.current, base, room.getBoundingClientRect());
    if (next.x === x && next.y === y) return;
    appliedRef.current = next;
    log.style.transform = `translate(${next.x}px, ${next.y}px)`;
  });

  // 開くと上へ伸びるので、描く前に収め直す（ナビが出てくる場所も、このあとログの位置を測って決める）
  // biome-ignore lint/correctness/useExhaustiveDependencies: 開閉で大きさが変わったときに収め直す
  useLayoutEffect(() => applyRef.current(), [expanded]);

  useEffect(() => {
    const observer = new ResizeObserver(() => applyRef.current());
    for (const el of [logRef.current, roomRef.current]) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, [logRef, roomRef]);

  const moveTo = (offset: Offset) => {
    wantedRef.current = offset;
    applyRef.current();
  };

  const release = (event: PointerEvent<HTMLElement>) => {
    if (grabRef.current?.pointerId !== event.pointerId) return;
    grabRef.current = null;
    // 部屋の外まで引っぱった分は捨てる（見えている場所に置いたことにする）
    if (draggedRef.current) wantedRef.current = appliedRef.current;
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
        start: appliedRef.current,
        moved: false,
      };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const grab = grabRef.current;
      if (grab?.pointerId !== event.pointerId) return;
      const dx = event.clientX - grab.from.x;
      const dy = event.clientY - grab.from.y;
      if (!grab.moved && Math.hypot(dx, dy) < DRAG_START_PX) return;
      grab.moved = true;
      draggedRef.current = true;
      event.currentTarget.dataset.dragging = 'true';
      moveTo({ x: grab.start.x + dx, y: grab.start.y + dy });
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
      const { x, y } = appliedRef.current;
      moveTo({ x: x + direction.x * KEY_STEP_PX, y: y + direction.y * KEY_STEP_PX });
      wantedRef.current = appliedRef.current;
    },
  };

  /** 動かしたあとに届く click か。キーボード・支援技術の click（detail が 0）は、いつも開閉として扱う */
  const isDragClick = (event: MouseEvent): boolean => event.detail > 0 && draggedRef.current;

  return { handleProps, isDragClick };
}
