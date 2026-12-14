import type { DragController } from '@/src/features/mascot/libs/drag';
import type { Point } from '@/src/features/mascot/libs/placement';

export type BodyDragHandlers = {
  /** 今見えているキャンバスの左下（家 + 出かけている分 + フッターの持ち上げ）。つかんだ瞬間に家へ飛ばないように使う */
  canvasAt: () => Point;
  /** 4px 以上動いてドラッグが始まった（1 回だけ） */
  onDragStart: (now: number) => void;
  /** ドラッグ中の位置を書くフレーム。pointermove を rAF にまとめて呼ぶ */
  onDragFrame: () => void;
  /** 4px 未満で離した（取り消しは含まない） */
  onTap: (now: number) => void;
  /** ドラッグして離した・取り消された。at は収める前の位置 */
  onPlace: (at: Point, now: number) => void;
};

/**
 * 体（.hit）のポインター操作を DragController に伝え、タップ・ドラッグ・置いたことを知らせる。
 * 座標は左下基準（x は左から、y は下から = innerHeight − clientY）にして渡す。
 * 位置の書き込みはドラッグ中だけ動く rAF にまとめる（15fps の描画に縛らない）。
 *
 * @returns 見張りをやめる関数
 */
export function bindBodyDrag(
  hit: HTMLElement,
  drag: DragController,
  handlers: BodyDragHandlers
): () => void {
  const fromBottomLeft = (event: PointerEvent): Point => ({
    x: event.clientX,
    y: window.innerHeight - event.clientY,
  });
  // 押している指・ボタンの pointerId。離したあとの lostpointercapture などを、もう一度数えないために持つ
  let pressedId: number | null = null;
  let raf: number | null = null;
  const handleFrame = () => {
    raf = null;
    if (drag.isDragging()) handlers.onDragFrame();
  };

  const handleDown = (event: PointerEvent) => {
    if (event.button !== 0 || pressedId !== null) return;
    // 押した点から文字の選択やテキストのドラッグが始まらないように（クリックは今どおり起きる）
    event.preventDefault();
    pressedId = event.pointerId;
    try {
      hit.setPointerCapture?.(event.pointerId);
    } catch {
      // 押されていない pointerId などで投げることがある。つかめなくても体の上の move・up は届く
    }
    drag.down(performance.now(), fromBottomLeft(event), handlers.canvasAt());
  };

  const handleMove = (event: PointerEvent) => {
    if (event.pointerId !== pressedId) return;
    const now = performance.now();
    if (drag.move(now, fromBottomLeft(event))) handlers.onDragStart(now);
    if (drag.isDragging() && raf === null) raf = requestAnimationFrame(handleFrame);
  };

  const finish = (event: PointerEvent, cancelled: boolean) => {
    if (event.pointerId !== pressedId) return;
    pressedId = null;
    if (raf !== null) {
      cancelAnimationFrame(raf);
      raf = null;
    }
    const now = performance.now();
    const result = cancelled ? drag.cancel(now) : drag.up(now);
    if (result.kind === 'place') {
      handlers.onPlace(result.at, now);
      return;
    }
    // 取り消された操作はタップとして扱わない
    if (!cancelled) handlers.onTap(now);
  };
  const handleUp = (event: PointerEvent) => finish(event, false);
  const handleCancel = (event: PointerEvent) => finish(event, true);

  hit.addEventListener('pointerdown', handleDown);
  hit.addEventListener('pointermove', handleMove);
  hit.addEventListener('pointerup', handleUp);
  hit.addEventListener('pointercancel', handleCancel);
  hit.addEventListener('lostpointercapture', handleCancel);

  return () => {
    hit.removeEventListener('pointerdown', handleDown);
    hit.removeEventListener('pointermove', handleMove);
    hit.removeEventListener('pointerup', handleUp);
    hit.removeEventListener('pointercancel', handleCancel);
    hit.removeEventListener('lostpointercapture', handleCancel);
    if (raf !== null) cancelAnimationFrame(raf);
  };
}
