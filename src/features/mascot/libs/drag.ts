import type { Point } from '@/src/features/mascot/libs/placement';

/** この距離（CSS px）以上ポインターが動いたら、タップではなくドラッグとみなす */
export const DRAG_START_PX = 4;

/** この速さ（CSS px/秒）以上で離すと、置かずに投げる */
export const THROW_MIN_SPEED = 300;
/** 投げの速さの上限（CSS px/秒）。これより速く払っても、この速さで滑る */
export const THROW_MAX_SPEED = 3000;
/** 離す直前のこの時間（ms）の位置の記録から速さを求める */
export const THROW_WINDOW_MS = 100;
/** 速さを求めるときの時間の下限（ms）。離す直前のごく短い動きから巨大な速さが出るのを防ぐ */
const THROW_MIN_DT_MS = 16;
/**
 * 滑るときの減り方の係数（1/秒）。速さは `v0 * exp(-k * t)` で減り、滑る距離の合計は `v0 / k`。
 * k = 3 なら 3000px/秒で投げて約 1000px 滑る
 */
export const THROW_FRICTION = 3;
/** 端で跳ね返ったあとに残る速さの割合 */
export const BOUNCE_RESTITUTION = 0.6;
/** 端にぶつかったときの速さがこれ（CSS px/秒）以上なら強いぶつかり（hitHard） */
export const HARD_HIT_SPEED = 600;
/** 滑りが終わる速さ（CSS px/秒）。これ未満で done */
export const THROW_STOP_SPEED = 20;
/** 1 回の `step` で進める時間の上限（ms）。タブが止まっていたあとの飛びすぎを防ぐ */
export const STEP_MAX_DT_MS = 250;

export type DragResult =
  | { kind: 'tap' }
  | { kind: 'place'; at: Point }
  /** 速さを付けて離した。`at` は離した位置で、滑りはここから `step` で進める */
  | { kind: 'throw'; at: Point };

export type StepBounds = { maxX: number; maxY: number };
export type StepResult = { at: Point; done: boolean; hitHard: boolean };

/** `pos` を 0〜max に折り返し、折り返した回数を返す */
function reflect(pos: number, max: number): { pos: number; bounces: number } {
  if (max <= 0) return { pos: 0, bounces: pos === 0 ? 0 : 1 };
  let p = pos;
  let bounces = 0;
  // 1 回の刻みで進む距離には上限があるので、通常は数回で収まる。念のため回数を打ち切って最後は収める
  while ((p < 0 || p > max) && bounces < 16) {
    p = p < 0 ? -p : 2 * max - p;
    bounces += 1;
  }
  return { pos: Math.min(Math.max(p, 0), max), bounces };
}

/** 0〜max の外にいる位置を端へ寄せ、外へ向かう速さを 0 にする（跳ね返りではないので速さは減らさない） */
function clampAxis(pos: number, v: number, max: number): { pos: number; v: number } {
  const limit = Math.max(max, 0);
  if (pos < 0) return { pos: 0, v: Math.max(v, 0) };
  if (pos > limit) return { pos: limit, v: Math.min(v, 0) };
  return { pos, v };
}

/**
 * マスコットのタップとドラッグ、投げを扱う純粋な計算。
 * DOM・時計・タイマーを持たず、座標はすべて左下基準（x は左から、y は下から。CSS px）。
 * クライアント座標からの変換は呼び出し側（bindBodyDrag）が行う。
 * `now`（ms）は投げの速さの計測と滑りの進行に使う。
 * 位置を画面に収める処理は持たない（収めるのは `resolveHome`）。
 */
export class DragController {
  private pressed: { pointer: Point; canvasAt: Point } | null = null;
  private current: Point = { x: 0, y: 0 };
  private dragging = false;
  /** 離す直前の位置の記録（時刻 ms と左下基準の位置） */
  private samples: { t: number; at: Point }[] = [];
  /** 滑っている最中の状態。滑っていなければ null */
  private glide: { at: Point; vx: number; vy: number; lastT: number; hitHard: boolean } | null =
    null;

  /**
   * ポインターを押した。
   * @param canvasAt 今見えているキャンバスの左下（家 + 出かけている分）。つまんだ点とのずれを保つために覚える
   */
  down(now: number, pointer: Point, canvasAt: Point): void {
    this.pressed = { pointer, canvasAt };
    this.current = pointer;
    this.dragging = false;
    this.glide = null;
    this.samples = [{ t: now, at: this.position() }];
  }

  /** ポインターが動いた。このときドラッグが始まったら true（始まるのは 1 回だけ） */
  move(now: number, pointer: Point): boolean {
    if (!this.pressed) return false;
    this.current = pointer;
    this.samples.push({ t: now, at: this.position() });
    // 窓より古い記録は使わないので捨てる（長く押し続けても増えない）
    while (this.samples.length > 1 && now - (this.samples[0]?.t ?? now) > THROW_WINDOW_MS * 2) {
      this.samples.shift();
    }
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
   * 始まった瞬間に押したときの位置へ飛ばないよう、今見えている位置を渡す。押していなければ何もしない。
   * 速さの記録も同じだけずらす（自分で動いた分を、離したときの速さに入れない。入れると引っ込む速さなどで誤って投げになる）
   */
  rebase(at: Point): void {
    if (!this.pressed) return;
    const dx = at.x - this.pressed.canvasAt.x;
    const dy = at.y - this.pressed.canvasAt.y;
    this.pressed = { pointer: this.pressed.pointer, canvasAt: at };
    this.samples = this.samples.map((sample) => ({
      t: sample.t,
      at: { x: sample.at.x + dx, y: sample.at.y + dy },
    }));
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

  /**
   * ポインターを離した。動いていなければタップ。ドラッグしていれば、直前 100ms の速さが
   * 300px/秒以上なら投げ（上限 3000px/秒）、そうでなければその位置に置く。
   * `reduced`（動きを減らす設定）のときは滑らせず、いつも置く。省略は false
   */
  up(now: number, options: { reduced: boolean } = { reduced: false }): DragResult {
    let result: DragResult = { kind: 'tap' };
    this.glide = null;
    if (this.dragging) {
      const at = this.position();
      const velocity = this.releaseVelocity(now, at);
      const speed = Math.hypot(velocity.x, velocity.y);
      if (!options.reduced && speed >= THROW_MIN_SPEED) {
        const scale = speed > THROW_MAX_SPEED ? THROW_MAX_SPEED / speed : 1;
        this.glide = {
          at,
          vx: velocity.x * scale,
          vy: velocity.y * scale,
          lastT: now,
          hitHard: false,
        };
        result = { kind: 'throw', at };
      } else {
        result = { kind: 'place', at };
      }
    }
    this.pressed = null;
    this.dragging = false;
    this.samples = [];
    return result;
  }

  /** 離す直前 100ms の記録のうち一番古いものから、離した位置までの速さ（CSS px/秒） */
  private releaseVelocity(now: number, at: Point): Point {
    const oldest = this.samples.find((sample) => now - sample.t <= THROW_WINDOW_MS);
    if (!oldest) return { x: 0, y: 0 };
    const dt = Math.max(now - oldest.t, THROW_MIN_DT_MS) / 1000;
    return { x: (at.x - oldest.at.x) / dt, y: (at.y - oldest.at.y) / dt };
  }

  /**
   * 投げたあとを `now` まで進める。刻みは最大 250ms（それ以上空いても 250ms 分だけ進む）。
   * 速さは指数的に減り（`THROW_FRICTION`）、0〜maxX・0〜maxY の端で跳ね返って 0.6 倍になる。
   * 端にぶつかったときの速さが 600px/秒以上なら、その投げの間 `hitHard` が true のまま。
   * 範囲の外にいるときは、進める前に端へ寄せる（跳ね返りではない。外へ向かう速さだけ 0 にする）。
   * 20px/秒未満で `done`。滑っていなければ、位置は今の位置で `done` を返す。
   * 時計に依存せず、`now` の列だけで結果が決まる
   */
  step(now: number, bounds: StepBounds): StepResult {
    const glide = this.glide;
    if (!glide) return { at: this.position(), done: true, hitHard: false };
    const dt = Math.min(Math.max(now - glide.lastT, 0), STEP_MAX_DT_MS) / 1000;
    glide.lastT = now;
    // 範囲の外から滑り始めた（画面の端の外で離した）・滑っている間に範囲が縮んだ（画面の大きさの変化・回転）ときは、
    // 先に端へ寄せる。折り返すと外にいた分だけ反対側へ瞬間移動し、強くぶつかった扱い（目を回す）にもなるため。
    // 寄せるのは跳ね返りではないので、速さは減らさず hitHard にもしない。外へ向かう速さだけ 0 にする（端に張り付いて滑る）
    const cx = clampAxis(glide.at.x, glide.vx, bounds.maxX);
    const cy = clampAxis(glide.at.y, glide.vy, bounds.maxY);
    glide.at = { x: cx.pos, y: cy.pos };
    glide.vx = cx.v;
    glide.vy = cy.v;
    const decay = Math.exp(-THROW_FRICTION * dt);
    // 速さ v0 * exp(-k t) を t=0〜dt で積分した距離。刻みの大きさによらず同じ軌跡になる
    const travel = (1 - decay) / THROW_FRICTION;
    const x = reflect(glide.at.x + glide.vx * travel, bounds.maxX);
    const y = reflect(glide.at.y + glide.vy * travel, bounds.maxY);
    glide.at = { x: x.pos, y: y.pos };
    glide.vx *= decay;
    glide.vy *= decay;
    if (x.bounces % 2 === 1) glide.vx = -glide.vx;
    if (y.bounces % 2 === 1) glide.vy = -glide.vy;
    const bounces = x.bounces + y.bounces;
    if (bounces > 0) {
      if (Math.hypot(glide.vx, glide.vy) >= HARD_HIT_SPEED) glide.hitHard = true;
      const factor = BOUNCE_RESTITUTION ** bounces;
      glide.vx *= factor;
      glide.vy *= factor;
    }
    const done = Math.hypot(glide.vx, glide.vy) < THROW_STOP_SPEED;
    const result = { at: glide.at, done, hitHard: glide.hitHard };
    if (done) this.glide = null;
    return result;
  }

  /** 滑っている最中につかみ直した。その位置から `down` と同じ */
  grab(now: number, pointer: Point): void {
    const at = this.glide?.at ?? this.current;
    this.down(now, pointer, at);
  }

  /**
   * `pointercancel` など。`up` と同じ結果を返す（4px 未満なら tap）が、取り消しは投げではないので
   * 速くても滑らせず place にする。
   * 呼び出し側（`bindBodyDrag`）は、取り消しの tap をタップとして扱わず何もしない（取り消された操作でジャンプしない）
   */
  cancel(now: number): DragResult {
    return this.up(now, { reduced: true });
  }
}
