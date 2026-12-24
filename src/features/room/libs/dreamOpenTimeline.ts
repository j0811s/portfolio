import { easeInOut, progress } from '@/src/features/room/libs/postOpenTimeline';

export const COVER_MS = 450;
export const CLEAR_MS = 450;

export type DreamCloudFrame = {
  /** 0 = 吹き出しの大きさ、1 = 画面全体 */
  spread: number;
  /** 重なる雲の峰が出そろった割合 */
  ridges: number;
  /** 暗いテーマで、夜の色へ沈んだ割合 */
  dusk: number;
};

export function dreamCloudFrame(ms: number): DreamCloudFrame {
  return {
    spread: easeInOut(progress(ms, 20, 400)),
    ridges: progress(ms, 150, 415),
    dusk: progress(ms, 110, 430),
  };
}

export const clearedAmount = (ms: number): number => progress(ms, 0, CLEAR_MS);
