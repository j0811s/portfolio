/** 顔の画面に出す表情の名前。 */
export type FaceName = 'eyes' | 'smile' | 'surprise' | 'loading' | 'check' | 'heart';

/** 固定の表情のビットマップ。'#' が点く。 */
export const FACE_BITMAPS: Record<Exclude<FaceName, 'eyes' | 'loading'>, readonly string[]> = {
  smile: ['.#.....#.', '#.#...#.#'],
  surprise: ['###.###', '#.#.#.#', '###.###'],
  heart: ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'],
  check: ['......#', '.....#.', '#...#..', '.#.#...', '..#....'],
};

/**
 * 読み込み中の 3 つの点のビットマップを返す。
 * 点いた点は '#'、ほかは暗く描くため 'o'。
 */
export function loadingBitmap(litIndex: 0 | 1 | 2 | 'all'): readonly string[] {
  const dots = [0, 1, 2].map((i) => (litIndex === 'all' || litIndex === i ? '#' : 'o'));
  return [dots.join('.')];
}
