/** RGB の倍率（1 で元の色。表示の sRGB の値に掛ける） */
export type Gain = readonly [number, number, number];

/**
 * ナビの表示用キャンバスのドット (col, row)（左上から、表示の向き）に掛ける明かりの倍率。
 * ナビの部屋が、部屋の絵と同じ明かりから作る（左下のマスコットには無い）
 */
export type DotLight = (col: number, row: number) => Gain;

/** 暗い部屋でも体の形が見えるよう、明るさ（輝度）をこれより下げない */
export const SHADE_FLOOR = 0.4;

/** 倍率の輝度が floor より低ければ、色みを変えずに floor まで上げる */
export function floorGain(gain: Gain, floor = SHADE_FLOOR): Gain {
  const luma = 0.2126 * gain[0] + 0.7152 * gain[1] + 0.0722 * gain[2];
  if (luma >= floor) return gain;
  if (luma <= 0) return [floor, floor, floor];
  const k = floor / luma;
  return [gain[0] * k, gain[1] * k, gain[2] * k];
}

/**
 * RGBA の画素（1 ドット = pxPerDot × pxPerDot 画素）に、ドットごとの明かり（下限 SHADE_FLOOR）を掛ける。
 * 透明な画素（何も描いていない所）はそのままにし、明かりもそのドットに描いたものがあるときだけ求める
 */
export function shadeDots(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  pxPerDot: number,
  light: DotLight
): void {
  const cols = Math.ceil(width / pxPerDot);
  const rows = Math.ceil(height / pxPerDot);
  for (let row = 0; row < rows; row++) {
    const y1 = Math.min(height, (row + 1) * pxPerDot);
    for (let col = 0; col < cols; col++) {
      const x1 = Math.min(width, (col + 1) * pxPerDot);
      let gain: Gain | null = null;
      for (let y = row * pxPerDot; y < y1; y++) {
        for (let x = col * pxPerDot; x < x1; x++) {
          const i = (y * width + x) * 4;
          if (data[i + 3] === 0) continue;
          gain ??= floorGain(light(col, row));
          data[i] *= gain[0];
          data[i + 1] *= gain[1];
          data[i + 2] *= gain[2];
        }
      }
    }
  }
}

/**
 * 寝転んだ姿を写すときの変換（CanvasRenderingContext2D.setTransform の a〜f）。立った姿を描いたキャンバスを中心で −90 度回し
 * （頭が左）、shift ドット下げる。成分を整数にして、1 ドット = 整数デバイスピクセルのまま写す
 */
export const lieTransform = (
  cells: number,
  shift: number,
  pxPerDot: number
): [number, number, number, number, number, number] => [0, -1, 1, 0, 0, (cells + shift) * pxPerDot];

/**
 * 表示の向きの明かりを、寝転ぶ前の立った姿のドットで引けるようにする（lieTransform で写したときの表示のドットを引く）。
 * 立った姿の列 col は表示の行 cells + shift − 1 − col に、行 row は表示の列 row になる
 */
export const lyingLight =
  (light: DotLight, cells: number, shift: number): DotLight =>
  (col, row) =>
    light(row, cells + shift - 1 - col);
