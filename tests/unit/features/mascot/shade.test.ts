import { describe, expect, it, vi } from 'vitest';
import {
  type DotLight,
  floorGain,
  type Gain,
  lieTransform,
  lyingLight,
  SHADE_FLOOR,
  shadeDots,
} from '@/src/features/mascot/libs/shade';

const luma = (g: Gain) => 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2];

describe('floorGain', () => {
  it('下限より明るい倍率はそのまま', () => {
    const gain: Gain = [0.6, 0.7, 1.1];
    expect(floorGain(gain)).toEqual(gain);
  });

  it('下限より暗い倍率は、色みを変えずに輝度を下限まで上げる（真っ黒にしない）', () => {
    const night: Gain = [0.16, 0.17, 0.24];
    const lifted = floorGain(night);
    expect(luma(lifted)).toBeCloseTo(SHADE_FLOOR);
    expect(lifted[2] / lifted[0]).toBeCloseTo(0.24 / 0.16);
    expect(floorGain([0, 0, 0])).toEqual([SHADE_FLOOR, SHADE_FLOOR, SHADE_FLOOR]);
  });
});

describe('shadeDots', () => {
  /** 2×2 ドット（1 ドット = 2×2 画素）の RGBA。左上のドットだけ透明 */
  const image = () => {
    const data = new Uint8ClampedArray(4 * 4 * 4);
    for (let p = 0; p < 16; p++) {
      const x = p % 4;
      const y = Math.floor(p / 4);
      if (x < 2 && y < 2) continue;
      data.set([200, 100, 50, 255], p * 4);
    }
    return data;
  };
  const pixel = (data: Uint8ClampedArray, x: number, y: number) =>
    Array.from(data.subarray((y * 4 + x) * 4, (y * 4 + x) * 4 + 4));

  it('ドットごとの倍率を、そのドットの画素すべてに掛ける。透明な画素は変えない', () => {
    const data = image();
    const light: DotLight = (col, row) => (col === 1 && row === 0 ? [0.5, 1, 1] : [1, 0.5, 1]);
    shadeDots(data, 4, 4, 2, light);
    expect(pixel(data, 0, 0)).toEqual([0, 0, 0, 0]);
    expect(pixel(data, 3, 1)).toEqual([100, 100, 50, 255]);
    expect(pixel(data, 1, 3)).toEqual([200, 50, 50, 255]);
  });

  it('暗すぎる明かりは下限まで上げて掛ける', () => {
    const data = image();
    shadeDots(data, 4, 4, 2, () => [0, 0, 0]);
    expect(pixel(data, 2, 2)).toEqual([
      Math.round(200 * SHADE_FLOOR),
      Math.round(100 * SHADE_FLOOR),
      Math.round(50 * SHADE_FLOOR),
      255,
    ]);
  });

  it('何も描いていないドットの明かりは求めない', () => {
    const light = vi.fn<DotLight>(() => [1, 1, 1]);
    shadeDots(image(), 4, 4, 2, light);
    expect(light.mock.calls).toHaveLength(3);
    expect(light).not.toHaveBeenCalledWith(0, 0);
  });
});

describe('lyingLight', () => {
  it('寝転んだ姿を写す変換（lieTransform）で立った姿のドットが行く、表示のドットの明かりを引く', () => {
    const cells = 40;
    const shift = -3;
    const s = 4;
    const [a, b, c, d, e, f] = lieTransform(cells, shift, s);
    const display = vi.fn<DotLight>(() => [1, 1, 1]);
    const lying = lyingLight(display, cells, shift);
    for (const [col, row] of [
      [0, 0],
      [5, 30],
      [39, 12],
    ]) {
      // 立った姿のドットの中心を変換して、表示のドットを求める
      const x = (col + 0.5) * s;
      const y = (row + 0.5) * s;
      const shownCol = Math.floor((a * x + c * y + e) / s);
      const shownRow = Math.floor((b * x + d * y + f) / s);
      lying(col, row);
      expect(display).toHaveBeenLastCalledWith(shownCol, shownRow);
    }
  });
});
