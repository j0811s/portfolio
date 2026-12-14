import { describe, expect, it } from 'vitest';
import { DRAG_START_PX, DragController, THROW_FRICTION } from '@/src/features/mascot/libs/drag';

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

  it('rebase の前に自分で動いた分は、離したときの速さに入れない', () => {
    const drag = pressed();
    // 押した直後に 2px だけ動かす（まだドラッグではない）
    drag.move(10, { x: START.x + 2, y: START.y });
    // その間にマスコットが自分で 300px 右へ引っ込んでいた
    drag.rebase({ x: CANVAS.x + 300, y: CANVAS.y });
    // ポインターは 10ms で 4px 目まで動いてドラッグが始まり、すぐ離す（ポインターの速さは遅い）
    drag.move(50, { x: START.x + 4, y: START.y });
    // 自分で動いた 300px を速さに入れると 300 / 0.05 = 6000px/秒で投げになる
    expect(drag.up(60)).toEqual({ kind: 'place', at: { x: CANVAS.x + 304, y: CANVAS.y } });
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
    expect(drag.up(1000)).toEqual({ kind: 'place', at: { x: 50, y: -10 } });
    expect(drag.isDragging()).toBe(false);
  });

  it('cancel は動いていれば place、動いていなければ tap', () => {
    const moved = pressed();
    moved.move(10, { x: 80, y: 30 });
    expect(moved.cancel(1000)).toEqual({ kind: 'place', at: { x: 50, y: -10 } });
    expect(pressed().cancel(20)).toEqual({ kind: 'tap' });
  });

  it('離したあとの move は無視し、次の down でやり直せる', () => {
    const drag = pressed();
    drag.up(5);
    expect(drag.move(10, { x: 200, y: 200 })).toBe(false);
    drag.down(20, START, CANVAS);
    expect(drag.move(30, { x: START.x + 10, y: START.y })).toBe(true);
  });

  describe('投げ', () => {
    const BOUNDS = { maxX: 600, maxY: 400 };

    /** 100ms かけて右へ dx px 動かして離す。ポインターの速さは dx / 0.1 px/秒 */
    function flingRight(dx: number, reduced = false) {
      const drag = pressed();
      drag.move(50, { x: START.x + dx / 2, y: START.y });
      drag.move(100, { x: START.x + dx, y: START.y });
      const result = drag.up(100, { reduced });
      return { drag, result };
    }

    /** 終わるまで 16ms 刻みで進めて、通った x・hitHard を返す */
    function glideToEnd(drag: DragController, from: number) {
      const xs: number[] = [];
      let hitHard = false;
      let t = from;
      for (let i = 0; i < 2000; i++) {
        t += 16;
        const r = drag.step(t, BOUNDS);
        xs.push(r.at.x);
        hitHard = r.hitHard;
        if (r.done) return { xs, hitHard };
      }
      throw new Error('止まらなかった');
    }

    it('100ms で 60px 動かして離すと throw（at は離した位置）', () => {
      expect(flingRight(60).result).toEqual({ kind: 'throw', at: { x: 80, y: 20 } });
    });

    it('100ms で 20px しか動かさずに離すと place', () => {
      expect(flingRight(20).result).toEqual({ kind: 'place', at: { x: 40, y: 20 } });
    });

    it('動きを減らす設定では速くても place', () => {
      expect(flingRight(60, true).result.kind).toBe('place');
    });

    it('options を省略しても投げられる', () => {
      const drag = pressed();
      drag.move(50, { x: START.x + 30, y: START.y });
      drag.move(100, { x: START.x + 60, y: START.y });
      expect(drag.up(100).kind).toBe('throw');
    });

    it('止まってから離したら、直前の速さに関わらず place', () => {
      const drag = pressed();
      drag.move(50, { x: START.x + 300, y: START.y });
      expect(drag.up(500).kind).toBe('place');
    });

    it('cancel は速くても throw にしない', () => {
      const drag = pressed();
      drag.move(50, { x: START.x + 30, y: START.y });
      drag.move(100, { x: START.x + 60, y: START.y });
      expect(drag.cancel(100).kind).toBe('place');
    });

    it('右へ投げると maxX で跳ね返って左へ戻り、範囲の外に出ずに止まる', () => {
      const { drag } = flingRight(150);
      const { xs } = glideToEnd(drag, 100);
      const peak = Math.max(...xs);
      expect(peak).toBeGreaterThan(BOUNDS.maxX - 1);
      expect(xs[xs.length - 1]).toBeLessThan(peak);
      for (const x of xs) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(BOUNDS.maxX);
      }
    });

    it('強い投げで端に当たると hitHard、弱いと false', () => {
      expect(glideToEnd(flingRight(300).drag, 100).hitHard).toBe(true);
      expect(glideToEnd(flingRight(60).drag, 100).hitHard).toBe(false);
    });

    it('1 回の step で 5 秒進めても範囲の内側（刻みは 250ms で打ち切る）', () => {
      const { drag } = flingRight(300);
      const r = drag.step(5100, BOUNDS);
      expect(r.at.x).toBeGreaterThanOrEqual(0);
      expect(r.at.x).toBeLessThanOrEqual(BOUNDS.maxX);
      expect(r.done).toBe(false);
      // 250ms で進む距離は 3000 * (1 - e^-0.75) / 3 = 約 528px。5 秒分は進まない
      const far = { maxX: 100000, maxY: 400 };
      const again = flingRight(300).drag.step(5100, far);
      expect(again.at.x - 320).toBeCloseTo(1000 * (1 - Math.exp(-THROW_FRICTION * 0.25)), 0);
    });

    it('上限より速く払っても 3000px/秒で滑る（約 1000px）', () => {
      const drag = pressed();
      drag.move(50, { x: START.x + 2000, y: START.y });
      drag.move(100, { x: START.x + 4000, y: START.y }); // 40000px/秒
      const result = drag.up(100);
      if (result.kind !== 'throw') throw new Error('throw のはず');
      const bounds = { maxX: 100000, maxY: 400 };
      let r = { at: result.at, done: false, hitHard: false };
      for (let t = 116; !r.done && t < 60000; t += 16) r = drag.step(t, bounds);
      expect(r.at.x - result.at.x).toBeGreaterThan(900);
      expect(r.at.x - result.at.x).toBeLessThan(1000);
    });

    it('刻みの細かさによらず同じ軌跡（フレームレート非依存）', () => {
      const a = flingRight(120).drag;
      const b = flingRight(120).drag;
      const far = { maxX: 100000, maxY: 400 };
      let ra = a.step(116, far);
      let rb = b.step(108, far);
      for (let t = 132; t <= 600; t += 16) ra = a.step(t, far);
      for (let t = 116; t <= 600; t += 8) rb = b.step(t, far);
      expect(ra.at.x).toBeCloseTo(rb.at.x, 3);
    });

    it('範囲の外で離すと、最初の step で端に寄せ、反対側へ飛ばず、強くぶつかった扱いにもしない', () => {
      const drag = new DragController();
      // 左の端の外（x = −200）で、下へ速く払って離す
      drag.down(0, { x: 0, y: 300 }, { x: -200, y: 300 });
      drag.move(50, { x: 0, y: 250 });
      drag.move(100, { x: 0, y: 200 });
      expect(drag.up(100).kind).toBe('throw');

      const first = drag.step(116, BOUNDS);
      // 折り返すと x = 200 へ飛んでいた。端の 0 に寄せるだけ
      expect(first.at.x).toBe(0);
      // y は 1 刻み分（1000px/秒 × 約 16ms）だけ進む
      expect(200 - first.at.y).toBeGreaterThan(10);
      expect(200 - first.at.y).toBeLessThan(20);
      expect(first.hitHard).toBe(false);
    });

    it('外へ向かって範囲の外にいるときは、外向きの速さを 0 にして端に沿って滑る', () => {
      const drag = new DragController();
      // 右の端の外（x = 700 > maxX 600）で、さらに右へ 3000px/秒で払う
      drag.down(0, { x: 0, y: 0 }, { x: 400, y: 200 });
      drag.move(100, { x: 300, y: 0 });
      expect(drag.up(100).kind).toBe('throw');

      const r = drag.step(116, BOUNDS);
      expect(r.at).toEqual({ x: 600, y: 200 });
      expect(r.hitHard).toBe(false);
      // 横の速さは 0 なので、すぐ止まる
      expect(r.done).toBe(true);
    });

    it('滑っている間に範囲が縮むと、飛ばずに新しい端に寄る', () => {
      const { drag } = flingRight(150);
      let at = drag.step(116, BOUNDS).at;
      for (let t = 132; t <= 300; t += 16) at = drag.step(t, BOUNDS).at;
      expect(at.x).toBeGreaterThan(300);
      // 画面が狭くなった（maxX 600 → 200）
      const shrunk = drag.step(316, { maxX: 200, maxY: 400 });
      expect(shrunk.at.x).toBe(200);
      expect(shrunk.hitHard).toBe(false);
    });

    it('滑りの最中に grab すると、その位置から down と同じ', () => {
      const { drag } = flingRight(150);
      const at = drag.step(200, BOUNDS).at;
      drag.grab(200, { x: 300, y: 100 });
      expect(drag.position()).toEqual(at);
      expect(drag.move(210, { x: 320, y: 100 })).toBe(true);
      expect(drag.position()).toEqual({ x: at.x + 20, y: at.y });
      expect(drag.step(220, BOUNDS).done).toBe(true);
    });
  });
});
