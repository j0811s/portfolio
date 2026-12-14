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
  /** ドラッグの途中で見張りをやめた（アンマウント・effect の再実行）。家は決めない */
  onAbort: (now: number) => void;
};

/** setPointerCapture が「今はつかめない」と断ったときの例外（押されていない・見つからない pointerId） */
const isCaptureRefusal = (error: unknown): boolean =>
  error instanceof DOMException &&
  (error.name === 'InvalidStateError' || error.name === 'NotFoundError');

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

  // move・up・cancel は押している間だけ window で受ける。つかめた（setPointerCapture）ときは体から window へ伝わり、
  // つかめなかったときも体の外で離した up を取りこぼさない（取りこぼすと held のまま残る）
  const listenWindow = () => {
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
  };
  const unlistenWindow = () => {
    window.removeEventListener('pointermove', handleMove);
    window.removeEventListener('pointerup', handleUp);
    window.removeEventListener('pointercancel', handleCancel);
  };

  const handleDown = (event: PointerEvent) => {
    if (event.button !== 0 || pressedId !== null) return;
    // 押した点から文字の選択やテキストのドラッグが始まらないように（クリックは今どおり起きる）
    event.preventDefault();
    pressedId = event.pointerId;
    drag.down(performance.now(), fromBottomLeft(event), handlers.canvasAt());
    listenWindow();
    try {
      hit.setPointerCapture?.(event.pointerId);
    } catch (error) {
      // 押されていない pointerId などで DOMException を投げることがある。つかめなくても window で move・up を受ける。
      // それ以外の例外はバグなので握らない（押している状態と window の見張りは済ませてあるので、離せば終わる）
      if (!isCaptureRefusal(error)) throw error;
    }
  };

  function handleMove(event: PointerEvent) {
    if (event.pointerId !== pressedId) return;
    // ボタンが押されていない move（ウィンドウの外で離した・Cmd/Alt+Tab などで up を取りこぼした）は、離したものとして終える。
    // 終えないと、ボタンを離したままポインターに付いてきて、次のクリックの場所に置かれてしまう
    if (event.buttons === 0) {
      finish(event, true);
      return;
    }
    const now = performance.now();
    if (drag.move(now, fromBottomLeft(event))) {
      // 押してから 4px 動くまでに、マスコットが自分で動いている（window の pointerdown で覗くのをやめて引っ込むなど）
      // ことがあるので、今見えている位置からつまみ直す（始まった瞬間に押したときの位置へ飛ばないように）
      drag.rebase(handlers.canvasAt());
      handlers.onDragStart(now);
    }
    if (drag.isDragging() && raf === null) raf = requestAnimationFrame(handleFrame);
  }

  const finish = (event: PointerEvent, cancelled: boolean) => {
    if (event.pointerId !== pressedId) return;
    pressedId = null;
    unlistenWindow();
    if (raf !== null) {
      cancelAnimationFrame(raf);
      raf = null;
    }
    const now = performance.now();
    const result = cancelled ? drag.cancel(now) : drag.up(now);
    // 投げは Task 9 が滑らせるまで、離した位置に置く
    if (result.kind === 'place' || result.kind === 'throw') {
      handlers.onPlace(result.at, now);
      return;
    }
    // 取り消された操作はタップとして扱わない
    if (!cancelled) handlers.onTap(now);
  };
  function handleUp(event: PointerEvent) {
    finish(event, false);
  }
  function handleCancel(event: PointerEvent) {
    finish(event, true);
  }

  hit.addEventListener('pointerdown', handleDown);
  hit.addEventListener('lostpointercapture', handleCancel);

  return () => {
    if (drag.isDragging()) {
      const now = performance.now();
      drag.cancel(now);
      handlers.onAbort(now);
    }
    pressedId = null;
    hit.removeEventListener('pointerdown', handleDown);
    hit.removeEventListener('lostpointercapture', handleCancel);
    unlistenWindow();
    if (raf !== null) cancelAnimationFrame(raf);
  };
}
