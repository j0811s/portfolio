import { describe, expect, it } from 'vitest';
import { hexToRgb } from '@/src/features/hero/libs/hexToRgb';
import { MAX_RIPPLES, Ripples } from '@/src/features/hero/libs/ripples';

const rows = (values: Float32Array) =>
  Array.from({ length: values.length / 4 }, (_, i) => [...values.slice(i * 4, i * 4 + 4)]);

describe('Ripples', () => {
  it('波が無ければ、すべて強さ 0 を渡す', () => {
    expect(rows(new Ripples().toUniform(5))).toEqual(Array(MAX_RIPPLES).fill([0, 0, 0, 0]));
  });

  it('位置・経過した秒・強さを渡す', () => {
    const ripples = new Ripples();
    ripples.add(10, 20, 0.5, 100);
    expect(rows(ripples.toUniform(101.5))[0]).toEqual([10, 20, 1.5, 0.5]);
  });

  it('描く時刻より後に始まった波は、始まったばかりとして渡す', () => {
    const ripples = new Ripples();
    ripples.add(10, 20, 1, 100.5);
    expect(rows(ripples.toUniform(100))[0]).toEqual([10, 20, 0, 1]);
  });

  it('消えた波は渡さない', () => {
    const ripples = new Ripples();
    ripples.add(1, 1, 1, 0);
    ripples.add(2, 2, 1, 2);
    expect(rows(ripples.toUniform(3))[0]).toEqual([2, 2, 1, 1]);
  });

  it('上限を超えたら、古い波から捨てる', () => {
    const ripples = new Ripples();
    for (let x = 0; x <= MAX_RIPPLES; x += 1) ripples.add(x, 0, 1, 0);
    expect(rows(ripples.toUniform(0)).map(([x]) => x)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('hexToRgb', () => {
  it.each([
    ['#ff0000', [1, 0, 0]],
    [' #FFF ', [1, 1, 1]],
    ['#036', [0, 0.2, 0.4]],
  ])('%s を 0〜1 の RGB にする', (css, expected) => {
    expect(hexToRgb(css)).toEqual(expected);
  });

  it.each(['', '#ffff', 'rgb(0 0 0)', '#12345g'])('16 進の色でない %s は null', (css) => {
    expect(hexToRgb(css)).toBeNull();
  });
});
