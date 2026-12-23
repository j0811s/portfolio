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
 * 置きたい位置（wanted）と、部屋に収めた位置（applied）を分けて持つ（部屋が狭くなって寄せても、広くなれば戻る）。
 * 開閉は左上を基準にする。たたむと、見出しは開いていたときの左上に残る
 */
export function useChatLogDrag({ logRef, roomRef, expanded }: ChatLogDragOptions) {
  const wantedRef = useRef<Offset>({ x: 0, y: 0 });
  const appliedRef = useRef<Offset>({ x: 0, y: 0 });
  const grabRef = useRef<Grab | null>(null);
  /** 最後に押してから動かしたか（離したあとの click で開閉しないため） */
  const draggedRef = useRef(false);
  /** 最後に置いたときの、部屋の左上から見たログの左上 */
  const cornerRef = useRef<Offset>({ x: 0, y: 0 });
  const expandedRef = useRef(expanded);
  /** 置きたい位置を部屋に収めて書く。keepCorner なら、最後の左上をそのまま置きたい位置にする */
  const applyRef = useRef((keepCorner = false) => {
    const log = logRef.current;
    const room = roomRef.current?.getBoundingClientRect();
    if (!log || !room) return;
    const now = log.getBoundingClientRect();
    const { x, y } = appliedRef.current;
    const base = {
      left: now.left - x,
      right: now.right - x,
      top: now.top - y,
      bottom: now.bottom - y,
    };
    if (keepCorner) {
      const corner = cornerRef.current;
      wantedRef.current = {
        x: room.left + corner.x - base.left,
        y: room.top + corner.y - base.top,
      };
    }
    const next = fitInRoom(wantedRef.current, base, room);
    cornerRef.current = { x: base.left + next.x - room.left, y: base.top + next.y - room.top };
    if (next.x === x && next.y === y) return;
    appliedRef.current = next;
    log.style.transform = `translate(${next.x}px, ${next.y}px)`;
  });

  // 開閉で大きさが変わったら、描く前に置き直す（ナビが出てくる場所も、このあとログの位置を測って決める）。
  // まだ動かしていないログを開くときだけは、CSS の置き場所（右下）のまま開く
  useLayoutEffect(() => {
    const toggled = expandedRef.current !== expanded;
    expandedRef.current = expanded;
    const untouched = appliedRef.current.x === 0 && appliedRef.current.y === 0;
    applyRef.current(toggled && !(expanded && untouched));
  }, [expanded]);

  useEffect(() => {
    const observer = new ResizeObserver(() => applyRef.current());
    // 狭い画面では、ログの下に積む案内の高さが変わるとログも動くので、入れ物（parentElement）も見る
    for (const el of [logRef.current, logRef.current?.parentElement, roomRef.current]) {
      if (el) observer.observe(el);
    }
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
