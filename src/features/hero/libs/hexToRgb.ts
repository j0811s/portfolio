export type Rgb = [number, number, number];

/** CSS 変数の 16 進の色（3 桁・6 桁）を 0〜1 の RGB にする。読めなければ null */
export function hexToRgb(css: string): Rgb | null {
  const digits = css.trim().match(/^#([\da-f]{3}|[\da-f]{6})$/i)?.[1];
  if (!digits) return null;
  const size = digits.length / 3;
  const channel = (i: number) => {
    const part = digits.slice(i * size, (i + 1) * size);
    return Number.parseInt(size === 1 ? part + part : part, 16) / 255;
  };
  return [channel(0), channel(1), channel(2)];
}
