import { describe, expect, it } from 'vitest';
import { DRAG_START_PX, DragController } from '@/src/features/mascot/libs/drag';

const CANVAS = { x: 20, y: 20 };
const START = { x: 50, y: 60 };

function pressed() {
  const drag = new DragController();
  drag.down(0, START, CANVAS);
  return drag;
}

describe('DragController', () => {
  it('しきい値は 4px', () => {
    expect(DRAG_START_PX).toBe(4);
  });

  it('3px しか動かさずに離すとタップ', () => {
    const drag = pressed();
    expect(drag.move(10, { x: START.x + 3, y: START.y })).toBe(false);
    expect(drag.isDragging()).toBe(false);
    expect(drag.up(20)).toEqual({ kind: 'tap' });
  });

  it('動かさずに離してもタップ', () => {
    expect(pressed().up(10)).toEqual({ kind: 'tap' });
  });

  it('4px 動いた最初の move だけ true を返す', () => {
    const drag = pressed();
    expect(drag.move(10, { x: START.x + DRAG_START_PX, y: START.y })).toBe(true);
    expect(drag.isDragging()).toBe(true);
    expect(drag.move(20, { x: START.x + 30, y: START.y })).toBe(false);
    expect(drag.isDragging()).toBe(true);
  });

  it('いったんドラッグが始まれば、押した点に戻っても離すと置く', () => {
    const drag = pressed();
    drag.move(10, { x: START.x + 10, y: START.y });
    drag.move(20, START);
    expect(drag.up(30)).toEqual({ kind: 'place', at: CANVAS });
  });

  it('position はつまんだ点のずれを保つ', () => {
    const drag = pressed();
    drag.move(10, { x: 80, y: 30 });
    expect(drag.position()).toEqual({ x: 50, y: -10 });
  });

  it('rebase すると、つまんだときの位置を at に置き直し、押した点からの動きを足す', () => {
    const drag = pressed();
    drag.move(10, { x: START.x + 5, y: START.y });
    // 押してからドラッグが始まるまでに、マスコットが (300, 40) へ動いていた
    drag.rebase({ x: 300, y: 40 });
    expect(drag.position()).toEqual({ x: 305, y: 40 });
    drag.move(20, { x: START.x + 15, y: START.y + 10 });
    expect(drag.position()).toEqual({ x: 315, y: 50 });
    expect(drag.isDragging()).toBe(true);
  });

  it('押していないときの rebase は何もしない', () => {
    const drag = new DragController();
    drag.rebase({ x: 300, y: 40 });
    expect(drag.isDragging()).toBe(false);
    expect(drag.up(0)).toEqual({ kind: 'tap' });
  });

  it('画面の外まで動かしても position は制限しない', () => {
    const drag = pressed();
    drag.move(10, { x: -500, y: 5000 });
    expect(drag.position()).toEqual({ x: -530, y: 4960 });
  });

  it('離すと今の位置に置く', () => {
    const drag = pressed();
    drag.move(10, { x: 80, y: 30 });
    expect(drag.up(20)).toEqual({ kind: 'place', at: { x: 50, y: -10 } });
    expect(drag.isDragging()).toBe(false);
  });

  it('cancel は動いていれば place、動いていなければ tap', () => {
    const moved = pressed();
    moved.move(10, { x: 80, y: 30 });
    expect(moved.cancel(20)).toEqual({ kind: 'place', at: { x: 50, y: -10 } });
    expect(pressed().cancel(20)).toEqual({ kind: 'tap' });
  });

  it('離したあとの move は無視し、次の down でやり直せる', () => {
    const drag = pressed();
    drag.up(5);
    expect(drag.move(10, { x: 200, y: 200 })).toBe(false);
    drag.down(20, START, CANVAS);
    expect(drag.move(30, { x: START.x + 10, y: START.y })).toBe(true);
  });
});
