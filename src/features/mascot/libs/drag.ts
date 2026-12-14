import type { Point } from '@/src/features/mascot/libs/placement';

/** この距離（CSS px）以上ポインターが動いたら、タップではなくドラッグとみなす */
export const DRAG_START_PX = 4;

export type DragResult = { kind: 'tap' } | { kind: 'place'; at: Point };

/**
 * マスコットのタップとドラッグを区別する純粋な計算。
 * DOM・時計・タイマーを持たず、座標はすべて左下基準（x は左から、y は下から。CSS px）。
 * クライアント座標からの変換は呼び出し側（bindBodyDrag）が行う。
 * 使っていない `_now` 引数は、投げ（PR 3）で速さを測るために残している。
 * 位置を画面に収める処理は持たない（収めるのは `resolveHome`）。
 */
export class DragController {
  private pressed: { pointer: Point; canvasAt: Point } | null = null;
  private current: Point = { x: 0, y: 0 };
  private dragging = false;

  /**
   * ポインターを押した。
   * @param canvasAt 今見えているキャンバスの左下（家 + 出かけている分）。つまんだ点とのずれを保つために覚える
   */
  down(_now: number, pointer: Point, canvasAt: Point): void {
    this.pressed = { pointer, canvasAt };
    this.current = pointer;
    this.dragging = false;
  }

  /** ポインターが動いた。このときドラッグが始まったら true（始まるのは 1 回だけ） */
  move(_now: number, pointer: Point): boolean {
    if (!this.pressed) return false;
    this.current = pointer;
    if (this.dragging) return false;
    const dx = pointer.x - this.pressed.pointer.x;
    const dy = pointer.y - this.pressed.pointer.y;
    if (Math.hypot(dx, dy) < DRAG_START_PX) return false;
    // 一度始まったら、押した点に戻ってもドラッグのまま（タップに戻すと置いたつもりの操作が消える）
    this.dragging = true;
    return true;
  }

  /**
   * つまんだときのキャンバスの左下を at に置き直す（押した点からの動きはそのまま足す）。
   * 押してからドラッグが始まるまでのあいだに、マスコットが自分で動いた（覗いていて引っ込んだなど）とき、
   * 始まった瞬間に押したときの位置へ飛ばないよう、今見えている位置を渡す。押していなければ何もしない
   */
  rebase(at: Point): void {
    if (!this.pressed) return;
    this.pressed = { pointer: this.pressed.pointer, canvasAt: at };
  }

  isDragging(): boolean {
    return this.dragging;
  }

  /** 今のキャンバスの左下。つまんだ点のずれを保つ。画面の外へも制限しない */
  position(): Point {
    if (!this.pressed) return this.current;
    return {
      x: this.pressed.canvasAt.x + (this.current.x - this.pressed.pointer.x),
      y: this.pressed.canvasAt.y + (this.current.y - this.pressed.pointer.y),
    };
  }

  /** ポインターを離した。動いていなければタップ、ドラッグしていればその位置に置く */
  up(_now: number): DragResult {
    const result: DragResult = this.dragging
      ? { kind: 'place', at: this.position() }
      : { kind: 'tap' };
    this.pressed = null;
    this.dragging = false;
    return result;
  }

  /**
   * `pointercancel` など。`up` と同じ結果を返す（4px 未満なら tap）。
   * 呼び出し側（`bindBodyDrag`）は、取り消しの tap をタップとして扱わず何もしない（取り消された操作でジャンプしない）
   */
  cancel(now: number): DragResult {
    return this.up(now);
  }
}
