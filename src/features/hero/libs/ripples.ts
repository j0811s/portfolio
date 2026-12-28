export const MAX_RIPPLES = 6;

const RIPPLE_LIFE_S = 2.6;

type Ripple = { x: number; y: number; strength: number; startedAt: number };

/** 盤面を広がる波。古いものから捨て、同時に MAX_RIPPLES 個まで持つ */
export class Ripples {
  private items: Ripple[] = [];

  add(x: number, y: number, strength: number, nowS: number): void {
    this.items = [...this.items, { x, y, strength, startedAt: nowS }].slice(-MAX_RIPPLES);
  }

  clear(): void {
    this.items = [];
  }

  /** シェーダーへ渡す [x, y, 経過秒, 強さ] の並び。空きは強さ 0 */
  toUniform(nowS: number): Float32Array {
    this.items = this.items.filter((ripple) => nowS - ripple.startedAt <= RIPPLE_LIFE_S);
    const values = new Float32Array(MAX_RIPPLES * 4);
    this.items.forEach((ripple, i) => {
      const age = Math.max(0, nowS - ripple.startedAt);
      values.set([ripple.x, ripple.y, age, ripple.strength], i * 4);
    });
    return values;
  }
}
