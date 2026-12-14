import type { DragController, StepBounds } from '@/src/features/mascot/libs/drag';
import type { Point } from '@/src/features/mascot/libs/placement';

export type BodyDragHandlers = {
  /** 今見えているキャンバスの左下（家 + 出かけている分 + フッターの持ち上げ）。つかんだ瞬間に家へ飛ばないように使う */
  canvasAt: () => Point;
  /** 動きを減らす設定か。離したときに読む（true なら投げずに置き、目も回さない） */
  reduced: () => boolean;
  /** 滑る範囲（キャンバスの左下が動ける 0〜maxX・0〜maxY）。滑るフレームごとに読む */
  bounds: () => StepBounds;
  /**
   * つままれた（1 回だけ）。4px 以上動いてドラッグが始まったとき、または滑っている最中に体を押したとき。
   * at はそのときのキャンバスの左下
   */
  onDragStart: (now: number, at: Point) => void;
  /** ドラッグ中・滑っている間の位置を書くフレーム。pointermove や滑りを rAF にまとめて呼ぶ */
  onFrame: (at: Point) => void;
  /** 4px 未満で離した（取り消しと、滑っている最中に押して離したときは含まない） */
  onTap: (now: number) => void;
  /** 速く払って離した。ここから滑る（at は離した位置） */
  onThrow: (at: Point, now: number) => void;
  /**
   * 置いた・滑って止まった・取り消された。at は収める前の位置。
   * dizzy は端に強くぶつかって止まったとき（動きを減らす設定では false）
   */
  onPlace: (at: Point, now: number, options: { dizzy: boolean }) => void;
  /** ドラッグ・滑りの途中で見張りをやめた（アンマウント・effect の再実行）。家は決めない */
  onAbort: (now: number) => void;
};

/** setPointerCapture が「今はつかめない」と断ったときの例外（押されていない・見つからない pointerId） */
const isCaptureRefusal = (error: unknown): boolean =>
  error instanceof DOMException &&
  (error.name === 'InvalidStateError' || error.name === 'NotFoundError');

/**
 * 体（.hit）のポインター操作を DragController に伝え、タップ・ドラッグ・投げ・置いたことを知らせる。
 * 座標は左下基準（x は左から、y は下から = innerHeight − clientY）にして渡す。
 * 位置の書き込みは、ドラッグ中と滑っている間だけ動く rAF にまとめる（15fps の描画に縛らない）。
 * 時刻は move・up・滑りのすべてで performance.now() を使う（投げの速さと滑りの刻みを同じ時計で測る）。
 *
 * 滑っている最中に体を押すと、その場でつかみ直して held にする（DragController.grab）。
 * そのまま 4px 未満で離したら、タップの反応（ジャンプ）はせず、その場で止めて家にする（押した瞬間に止めたのと同じ）。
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
  // 滑っている位置。滑っていない（家が決まった）ときは null
  let glideAt: Point | null = null;
  // 滑っている最中に押してつかみ直した位置。離したときにタップならここへ置く
  let grabbedAt: Point | null = null;

  const stopFrames = () => {
    if (raf !== null) cancelAnimationFrame(raf);
    raf = null;
  };
  const handleFrame = () => {
    raf = null;
    if (drag.isDragging()) handlers.onFrame(drag.position());
  };
  // 滑りを 1 刻み進める。刻みの上限（STEP_MAX_DT_MS）があるので、タブが隠れて rAF が止まっていても瞬間移動しない
  const handleGlide = () => {
    raf = null;
    const now = performance.now();
    // 滑っている途中で動きを減らす設定になったら、進めずにその場で止めて家にする（目は回さない）
    if (handlers.reduced() && glideAt) {
      const stoppedAt = glideAt;
      glideAt = null;
      drag.cancel(now);
      handlers.onPlace(stoppedAt, now, { dizzy: false });
      return;
    }
    const { at, done, hitHard } = drag.step(now, handlers.bounds());
    if (done) {
      // done のあとに step を呼ぶとポインターの座標を返すので、ここで滑りを終える
      glideAt = null;
      handlers.onPlace(at, now, { dizzy: hitHard && !handlers.reduced() });
      return;
    }
    glideAt = at;
    handlers.onFrame(at);
    raf = requestAnimationFrame(handleGlide);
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
    const now = performance.now();
    if (glideAt) {
      // 滑っている最中に押した: 滑りを止めて、その場でつかみ直す
      stopFrames();
      grabbedAt = glideAt;
      glideAt = null;
      drag.grab(now, fromBottomLeft(event));
      handlers.onDragStart(now, grabbedAt);
    } else {
      drag.down(now, fromBottomLeft(event), handlers.canvasAt());
    }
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
      // ことがあるので、今見えている位置からつまみ直す（始まった瞬間に押したときの位置へ飛ばないように）。
      // 滑っている最中につかみ直したときは、押したときにもう held にしてあり、位置も止めた場所のまま
      if (grabbedAt) {
        drag.rebase(grabbedAt);
      } else {
        drag.rebase(handlers.canvasAt());
        handlers.onDragStart(now, drag.position());
      }
    }
    if (drag.isDragging() && raf === null) raf = requestAnimationFrame(handleFrame);
  }

  const finish = (event: PointerEvent, cancelled: boolean) => {
    if (event.pointerId !== pressedId) return;
    pressedId = null;
    unlistenWindow();
    stopFrames();
    const now = performance.now();
    const grabbed = grabbedAt;
    grabbedAt = null;
    const result = cancelled ? drag.cancel(now) : drag.up(now, { reduced: handlers.reduced() });
    if (result.kind === 'throw') {
      glideAt = result.at;
      handlers.onThrow(result.at, now);
      raf = requestAnimationFrame(handleGlide);
      return;
    }
    if (result.kind === 'place') {
      handlers.onPlace(result.at, now, { dizzy: false });
      return;
    }
    // 滑っている最中に押して動かさずに離した: その場で止めて家にする（ジャンプはしない）
    if (grabbed) {
      handlers.onPlace(grabbed, now, { dizzy: false });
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
    // つままれている・滑っている途中なら、家を決めずに終える（滑りの rAF も止める）
    if (drag.isDragging() || glideAt !== null || grabbedAt !== null) {
      const now = performance.now();
      drag.cancel(now);
      handlers.onAbort(now);
    }
    glideAt = null;
    grabbedAt = null;
    pressedId = null;
    hit.removeEventListener('pointerdown', handleDown);
    hit.removeEventListener('lostpointercapture', handleCancel);
    unlistenWindow();
    stopFrames();
  };
}
